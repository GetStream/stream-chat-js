import type { StreamChat } from '../../client';
import type {
  SearchAllChannelsSection,
  SearchAllMessagesSection,
  SearchAllRequest,
  SearchAllUsersSection,
} from '../../types';
import { debounce } from '../../utils';
import type { DebounceOptions } from '../BaseSearchSource';
import { UnifiedSearchError } from './UnifiedSearchError';
import {
  UnifiedSearchChannelSource,
  UnifiedSearchMessageSource,
  type UnifiedSearchSectionType,
  UnifiedSearchUserSource,
} from './UnifiedSearchSources';

export type UnifiedSearchOptions = {
  /**
   * Rows on each section's first page, 1–30 (the server's range); clamped into it. Unset, no `limit`
   * is sent and the server returns 10.
   */
  pageSize?: number;
  /** Rows on each next page ("See all"), 1–30; clamped into it. Defaults to 30. */
  loadMorePageSize?: number;
  /**
   * Also finds a channel when one of its members' names starts with the query, not only its own name.
   * Off by default. The current user's own name then matches every channel they are in.
   */
  channelsMatchMemberNames?: boolean;
} & DebounceOptions;

/** Each section's part of a `client.searchAll()` answer. */
type SectionAnswers = {
  channels: SearchAllChannelsSection;
  messages: SearchAllMessagesSection;
  users: SearchAllUsersSection;
};

/** A section waiting for the typing pause to end. */
type WaitingSection = { executeQuery(searchQuery?: string): Promise<void> };

type SectionPart = {
  type: UnifiedSearchSectionType;
  signal: AbortSignal;
  resolve: (answer: SectionAnswers[UnifiedSearchSectionType]) => void;
  reject: (error: unknown) => void;
  settled: boolean;
};

/** The parts that go out as one request: one text, and at most one cursor. */
type Batch = {
  query: string;
  /** Set for a next page, which goes out alone. */
  next?: { type: UnifiedSearchSectionType; cursor: string };
  parts: SectionPart[];
  controller?: AbortController;
};

const MIN_PAGE_SIZE = 1;
const MAX_PAGE_SIZE = 30;
const DEFAULT_LOAD_MORE_PAGE_SIZE = MAX_PAGE_SIZE;

/** Clamps a page size into the server's range; `undefined` when none is given. */
const clampPageSize = (pageSize: number | undefined) => {
  if (typeof pageSize !== 'number' || Number.isNaN(pageSize)) return undefined;
  return Math.min(MAX_PAGE_SIZE, Math.max(MIN_PAGE_SIZE, Math.floor(pageSize)));
};

/** Settles a part once: an abort may come before or after its answer. */
const settle = (part: SectionPart, run: () => void) => {
  if (part.settled) return;
  part.settled = true;
  run();
};

const abortError = (signal: AbortSignal) =>
  signal.reason ?? new Error('The unified search query was aborted');

/**
 * Searches people, channels and messages with `client.searchAll()`: one request for every section
 * that searches, after one typing pause. Results are data only: nothing is put in the channel
 * store. Each section is an ordinary search source, created on first read, for a
 * `SearchController`:
 *
 * ```ts
 * const unifiedSearch = new UnifiedSearch(client);
 * const searchController = new SearchController({
 *   client,
 *   sources: [unifiedSearch.channels, unifiedSearch.messages],
 *   config: { keepSingleActiveSource: false },
 * });
 * ```
 *
 * Loading more of one section sends a request for that section alone, with its cursor.
 */
export class UnifiedSearch {
  /** The client every section searches with and stores result channels in. */
  readonly client: StreamChat;
  /**
   * Rows on each section's first page; `undefined` sends no `limit`, and the server returns 10. One
   * value for every section: the server takes one `limit` per request.
   */
  readonly pageSize: number | undefined;
  /** Rows on each next page. A next page goes out alone, so it can ask for more than a first page. */
  readonly loadMorePageSize: number;
  /** Whether a channel is also found by its members' names. */
  readonly channelsMatchMemberNames: boolean;

  // assigned by setDebounceOptions, which the constructor always calls
  /** The pause, in ms, for a text of up to `shortQueryMaxLength` characters. */
  private shortQueryDebounceMs!: number;
  /** The pause, in ms, for a longer text. */
  private longQueryDebounceMs!: number;
  /** The longest text, in characters, that gets the short-query pause. */
  private shortQueryMaxLength!: number;
  /** The sections waiting for the typing pause to end. */
  private readonly waitingSections = new Set<WaitingSection>();
  /** The requests not sent yet, by text (first pages) or by a unique key (next pages). */
  private readonly pendingBatches = new Map<string, Batch>();
  /** Makes each next-page key unique, so a next page always goes out alone. */
  private batchKeyCount = 0;
  /** Created on the first read of `users`. */
  private usersSource?: UnifiedSearchUserSource;
  /** Created on the first read of `channels`. */
  private channelsSource?: UnifiedSearchChannelSource;
  /** Created on the first read of `messages`. */
  private messagesSource?: UnifiedSearchMessageSource;

  /** One timer for every section; the interval is resolved per call, from the latest text. */
  private readonly searchDebounced = debounce(
    (searchQuery: string) => this.runScheduledQueries(searchQuery),
    (searchQuery: string) => this.getDebounceMs(searchQuery),
  );

  constructor(client: StreamChat, options: UnifiedSearchOptions = {}) {
    const { channelsMatchMemberNames, loadMorePageSize, pageSize, ...debounceOptions } =
      options;
    this.client = client;
    this.pageSize = clampPageSize(pageSize);
    this.loadMorePageSize =
      clampPageSize(loadMorePageSize) ?? DEFAULT_LOAD_MORE_PAGE_SIZE;
    this.channelsMatchMemberNames = !!channelsMatchMemberNames;
    this.setDebounceOptions(debounceOptions);
  }

  /** People, by name or username. The current user included. */
  get users(): UnifiedSearchUserSource {
    return (this.usersSource ??= new UnifiedSearchUserSource(this));
  }

  /**
   * Channels the user is a member of, by name, and by their members' names with
   * `channelsMatchMemberNames`.
   */
  get channels(): UnifiedSearchChannelSource {
    return (this.channelsSource ??= new UnifiedSearchChannelSource(this));
  }

  /** Messages, newest first, each with its channel's data. */
  get messages(): UnifiedSearchMessageSource {
    return (this.messagesSource ??= new UnifiedSearchMessageSource(this));
  }

  /**
   * Sets the pause every section shares, for typing and for loading more: 500 ms up to 2 characters
   * and 300 ms after, unless overridden. A section's `setDebounceOptions()` calls this.
   */
  setDebounceOptions = ({
    debounceMs,
    longQueryDebounceMs,
    shortQueryDebounceMs,
    shortQueryMaxLength,
  }: DebounceOptions = {}) => {
    this.shortQueryDebounceMs = shortQueryDebounceMs ?? debounceMs ?? 500;
    this.longQueryDebounceMs = longQueryDebounceMs ?? debounceMs ?? 300;
    this.shortQueryMaxLength = shortQueryMaxLength ?? 2;
  };

  /**
   * How long the pause lasts for `searchQuery`. A section's load-more pause reads it too, so every
   * pause follows `setDebounceOptions()`.
   *
   * @internal
   */
  getDebounceMs = (searchQuery: string) =>
    searchQuery.length <= this.shortQueryMaxLength
      ? this.shortQueryDebounceMs
      : this.longQueryDebounceMs;

  /**
   * Adds a section to the typing pause, which restarts for `searchQuery`. When the pause ends, every
   * waiting section searches the latest text, in one request.
   *
   * @internal
   */
  scheduleQuery(section: WaitingSection, searchQuery: string) {
    this.waitingSections.add(section);
    this.searchDebounced(searchQuery);
  }

  /**
   * Takes a section out of the typing pause; the pause stops when no section is left in it.
   *
   * @internal
   */
  cancelScheduledQuery(section: WaitingSection) {
    this.waitingSections.delete(section);
    if (!this.waitingSections.size) this.searchDebounced.cancel();
  }

  /**
   * Asks for one section's part of a request. Parts asked for in the same task, for the same text
   * and without a cursor, go out together in one request; a part with a cursor goes out alone. The
   * request is aborted only when every part in it was aborted.
   *
   * @internal
   */
  requestSection<T extends UnifiedSearchSectionType>(
    type: T,
    { next, query }: { query: string; next?: string },
    signal: AbortSignal,
  ): Promise<SectionAnswers[T]> {
    return new Promise<SectionAnswers[T]>((resolve, reject) => {
      if (signal.aborted) {
        reject(abortError(signal));
        return;
      }
      const trimmedQuery = query.trim();
      const key = next ? `next:${++this.batchKeyCount}` : `query:${trimmedQuery}`;
      let batch = this.pendingBatches.get(key);
      if (!batch) {
        batch = {
          query: trimmedQuery,
          next: next ? { cursor: next, type } : undefined,
          parts: [],
        };
        this.pendingBatches.set(key, batch);
        if (this.pendingBatches.size === 1) queueMicrotask(() => this.sendBatches());
      }
      const part: SectionPart = {
        type,
        signal,
        resolve: resolve as SectionPart['resolve'],
        reject,
        settled: false,
      };
      // A section asks again only after aborting its previous query.
      batch.parts = [...batch.parts.filter((p) => p.type !== type), part];

      const sentBatch = batch;
      signal.addEventListener(
        'abort',
        () => {
          settle(part, () => reject(abortError(signal)));
          if (sentBatch.controller && sentBatch.parts.every((p) => p.signal.aborted)) {
            sentBatch.controller.abort();
          }
        },
        { once: true },
      );
    });
  }

  private runScheduledQueries(searchQuery: string) {
    const sections = [...this.waitingSections];
    this.waitingSections.clear();
    // Each `executeQuery()` asks for its part before its first `await`, so the parts of this loop
    // go out as one request.
    for (const section of sections) void section.executeQuery(searchQuery);
  }

  private sendBatches() {
    const batches = [...this.pendingBatches.values()];
    this.pendingBatches.clear();
    for (const batch of batches) void this.sendBatch(batch);
  }

  private async sendBatch(batch: Batch) {
    const parts = batch.parts.filter((part) => !part.signal.aborted);
    batch.parts = parts;
    if (!parts.length) return;

    const controller = (batch.controller = new AbortController());
    const limit = batch.next ? this.loadMorePageSize : this.pageSize;
    const entities = parts.map((part) => part.type);
    const request: SearchAllRequest = {
      entities,
      query: batch.query,
      ...(limit !== undefined ? { limit } : {}),
      ...(batch.next ? { next: { [batch.next.type]: batch.next.cursor } } : {}),
      // a message row shows its channel, which needs the channel's members (L11)
      ...(entities.includes('messages') ? { messages_include_members: true } : {}),
      ...(this.channelsMatchMemberNames && entities.includes('channels')
        ? { channels_match_member_names: true }
        : {}),
    };

    let response: Awaited<ReturnType<StreamChat['searchAll']>>;
    try {
      response = await this.client.searchAll(request, { signal: controller.signal });
    } catch (error) {
      // the whole request failed: every section in it gets the error as it came
      for (const part of parts) settle(part, () => part.reject(error));
      return;
    }

    for (const part of parts) {
      const answer = response[part.type];
      if (!answer) {
        settle(part, () =>
          part.reject(
            new UnifiedSearchError(
              'not_returned',
              `The ${part.type} section was missing from the answer`,
            ),
          ),
        );
      } else if (answer.error) {
        const { code, message } = answer.error;
        settle(part, () => part.reject(new UnifiedSearchError(code, message)));
      } else {
        settle(part, () => part.resolve(answer));
      }
    }
  }
}
