import { isTransportFailure } from '../../errors';
import type {
  ChannelResponse,
  ChannelStateResponseFields,
  FullUserResponse,
  SearchResultMessage,
} from '../../types';
import {
  BaseSearchSource,
  type DebounceOptions,
  type SearchQueryOptions,
} from '../BaseSearchSource';
import { getHttpStatus } from '../searchStatus';
import type { QueryReturnValue } from '../types';
import type { UnifiedSearch } from './UnifiedSearch';
import {
  RETRYABLE_UNIFIED_SEARCH_ERROR_CODES,
  UnifiedSearchError,
} from './UnifiedSearchError';

export type UnifiedSearchSectionType = 'channels' | 'messages' | 'users';

/** The server refuses a longer query (after trimming, in code points). */
const MAX_QUERY_LENGTH = 80;

/** HTTP statuses of a whole-request failure that a new query can fix: rate limit, overload. */
const RETRYABLE_HTTP_STATUSES = new Set([429, 503]);

/** Rows on a first page when the request sends no `limit`. */
const SERVER_DEFAULT_PAGE_SIZE = 10;

/**
 * How many more pages the channels section loads, one after another, when a page comes back empty
 * but with a cursor.
 */
const MAX_EMPTY_CHANNEL_PAGE_REFETCHES = 3;

/**
 * One section of a {@link UnifiedSearch}: an ordinary search source whose typing pause and request
 * are shared with the other sections. Loading more sends this section's request alone.
 */
abstract class UnifiedSearchSource<T> extends BaseSearchSource<T> {
  abstract readonly type: UnifiedSearchSectionType;
  protected readonly unifiedSearch: UnifiedSearch;

  protected constructor(unifiedSearch: UnifiedSearch) {
    super({
      maxQueryLength: MAX_QUERY_LENGTH,
      pageSize: unifiedSearch.pageSize ?? SERVER_DEFAULT_PAGE_SIZE,
    });
    this.unifiedSearch = unifiedSearch;
  }

  get client() {
    return this.unifiedSearch.client;
  }

  /**
   * Hands the text to the shared typing pause, or without text, loads this section's next page.
   * Loading more does nothing during the pause.
   */
  search = (searchQuery?: string) => {
    if (typeof searchQuery === 'undefined') {
      if (this.isQueryScheduled) return undefined;
      return this.searchDebounced(undefined);
    }
    // a pending load-more would page the old text
    this.searchDebounced.cancel();
    if (!this.isQueryScheduled) this.state.partialNext({ isQueryScheduled: true });
    this.unifiedSearch.scheduleQuery(this, searchQuery);
    return undefined;
  };

  /** Sets the pause shared by every section of the {@link UnifiedSearch}. */
  setDebounceOptions = (options?: DebounceOptions) =>
    this.unifiedSearch.setDebounceOptions(options);

  /** A load-more waits as long as the shared typing pause would, for the text it pages. */
  protected getDebounceMs = (searchQuery?: string) =>
    this.unifiedSearch.getDebounceMs(searchQuery ?? this.searchQuery);

  cancelScheduledQuery() {
    this.unifiedSearch.cancelScheduledQuery(this);
    super.cancelScheduledQuery();
  }

  /**
   * Retryable: a section's `backend_timeout`, `backend_unavailable` or `not_returned`, offline or a
   * network failure, HTTP 429 and 503. Everything else is final, HTTP 500 included: the server
   * answers 500 only when no section can succeed on retry.
   *
   * @param error - The error a query failed with.
   */
  isRetryableError(error: Error) {
    if (error instanceof UnifiedSearchError) {
      return RETRYABLE_UNIFIED_SEARCH_ERROR_CODES.has(error.code);
    }
    if (isTransportFailure(error)) return true;
    const status = getHttpStatus(error);
    return typeof status === 'number' && RETRYABLE_HTTP_STATUSES.has(status);
  }

  /** What identifies an item, for dropping repeats. */
  protected abstract itemKey(item: T): string;

  /**
   * Drops items already loaded and repeats within the page: a result can move to a later page
   * between two requests, and would show twice.
   */
  protected filterDuplicates(items: T[]): T[] {
    const seen = new Set((this.items ?? []).map((item) => this.itemKey(item)));
    return items.filter((item) => {
      const key = this.itemKey(item);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }

  /**
   * Asks the {@link UnifiedSearch} for this section's part of a request: the first page of
   * `searchQuery`, or the next page with `cursor` (this section's own by default).
   */
  protected requestPart<K extends UnifiedSearchSectionType>(
    type: K,
    searchQuery: string,
    { signal }: SearchQueryOptions,
    cursor: string | undefined = this.next || undefined,
  ) {
    return this.unifiedSearch.requestSection(
      type,
      { next: cursor, query: searchQuery },
      signal ?? new AbortController().signal,
    );
  }
}

/**
 * The people section of a {@link UnifiedSearch}. Keeps the current user when their name matches: what
 * opening that row does is the UI's choice.
 */
export class UnifiedSearchUserSource extends UnifiedSearchSource<FullUserResponse> {
  readonly type = 'users';

  /**
   * Read `UnifiedSearch.users` instead.
   *
   * @internal
   */
  constructor(unifiedSearch: UnifiedSearch) {
    super(unifiedSearch);
  }

  protected async query(
    searchQuery: string,
    options: SearchQueryOptions = {},
  ): Promise<QueryReturnValue<FullUserResponse>> {
    const { next, users } = await this.requestPart('users', searchQuery, options);
    return { items: this.filterDuplicates(users ?? []), next };
  }

  protected itemKey(user: FullUserResponse) {
    return user.id;
  }

  protected filterQueryResults(items: FullUserResponse[]) {
    return items;
  }
}

/** Each channel result's data, with its first members in `members`; skips one with no channel. */
const toChannelItems = (results: ChannelStateResponseFields[] | undefined) => {
  const items: ChannelResponse[] = [];
  for (const { channel, members } of results ?? []) {
    if (!channel) continue;
    items.push(members?.length ? { ...channel, members } : channel);
  }
  return items;
};

/**
 * The channels section of a {@link UnifiedSearch}. Each item is the result's channel data, with the
 * result's first members in `members`. Nothing is put in the channel store: opening a result gets its
 * `Channel` then (`client.channel(type, id)`).
 *
 * The server can answer a page with no channels (or only ones already loaded) and a cursor for more.
 * The section then loads the next page, up to 3 times in a row, so a list never gets an empty page
 * with more to load.
 */
export class UnifiedSearchChannelSource extends UnifiedSearchSource<ChannelResponse> {
  readonly type = 'channels';

  /**
   * Read `UnifiedSearch.channels` instead.
   *
   * @internal
   */
  constructor(unifiedSearch: UnifiedSearch) {
    super(unifiedSearch);
  }

  protected async query(
    searchQuery: string,
    options: SearchQueryOptions = {},
  ): Promise<QueryReturnValue<ChannelResponse>> {
    let answer = await this.requestPart('channels', searchQuery, options);
    let items = this.filterDuplicates(toChannelItems(answer.channels));
    for (
      let refetches = 0;
      !items.length && answer.next && refetches < MAX_EMPTY_CHANNEL_PAGE_REFETCHES;
      refetches++
    ) {
      answer = await this.requestPart('channels', searchQuery, options, answer.next);
      items = this.filterDuplicates(toChannelItems(answer.channels));
    }
    return { items, next: answer.next };
  }

  protected itemKey(channel: ChannelResponse) {
    return channel.cid;
  }

  protected filterQueryResults(items: ChannelResponse[]) {
    return items;
  }
}

/**
 * The messages section of a {@link UnifiedSearch}. Each item's `channel` is the channel's data, with
 * its first members. The server's note that only part of the user's channels were searched is kept in
 * `lastQueryWarning`.
 */
export class UnifiedSearchMessageSource extends UnifiedSearchSource<SearchResultMessage> {
  readonly type = 'messages';

  /**
   * Read `UnifiedSearch.messages` instead.
   *
   * @internal
   */
  constructor(unifiedSearch: UnifiedSearch) {
    super(unifiedSearch);
  }

  protected async query(
    searchQuery: string,
    options: SearchQueryOptions = {},
  ): Promise<QueryReturnValue<SearchResultMessage>> {
    const {
      next,
      results,
      results_warning: resultsWarning,
    } = await this.requestPart('messages', searchQuery, options);
    const items = (results ?? [])
      .map(({ message }) => message)
      .filter((message): message is SearchResultMessage => !!message);
    return {
      items: this.filterDuplicates(items),
      next,
      warning: resultsWarning?.warning_description,
    };
  }

  protected itemKey(message: SearchResultMessage) {
    return message.id;
  }

  protected filterQueryResults(items: SearchResultMessage[]) {
    return items;
  }
}
