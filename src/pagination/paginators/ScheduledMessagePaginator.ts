import type {
  PaginationQueryParams,
  PaginationQueryReturnValue,
  PaginatorOptions,
} from './BasePaginator';
import { BasePaginator, ZERO_PAGE_CURSOR } from './BasePaginator';
import { StoreBackedItemIndex } from '../../entityStore/StoreBackedItemIndex';
import type { EntityStore, EntityStoreChangeBatch } from '../../entityStore/EntityStore';
import type { StreamChat } from '../../client';
import type {
  QueryScheduledMessagesRequest,
  ScheduledMessagesFilter,
} from '../../gen/models';
import type { LocalScheduledMessage } from '../../scheduledMessages/types';
import { SCHEDULED_MESSAGE_ACTIVE_STATUSES } from '../../scheduledMessages/constants';
import { withLocalMetadata } from '../../scheduledMessages/composition';
import {
  getQueuedScheduledMessageIds,
  replaceStoredScheduledMessages,
} from '../../scheduledMessages/persistence';
import { generateUUIDv4 } from '../../utils';
import { chatLoggerSystem } from '../../logger';

export type ScheduledMessagePaginatorOptions = {
  client: StreamChat;
  /**
   * The query filter, also deciding which ingested messages the list takes. `status` defaults to all
   * the query accepts. Changed later through the `filter` setter.
   */
  filter?: ScheduledMessagesFilter;
  /** Generated when omitted. */
  id?: string;
  paginatorOptions?: PaginatorOptions<
    LocalScheduledMessage,
    QueryScheduledMessagesRequest
  >;
  /** Defaults to `client.scheduledMessageStore`. */
  store?: EntityStore<LocalScheduledMessage>;
};

const SCHEDULED_MESSAGES_PAGE_SIZE = 100;

const getScheduledMessageId = ({ id }: LocalScheduledMessage) => id;

const compareValues = <TValue extends number | string>(first: TValue, second: TValue) =>
  first < second ? -1 : first > second ? 1 : 0;

// Earliest first. Failed messages need no rule of their own: they failed at their send time, so they
// precede the pending ones. Ties break on `created_at` then `id`, both stable under edits.
const defaultScheduledMessagesComparator = (
  first: LocalScheduledMessage,
  second: LocalScheduledMessage,
) =>
  compareValues<number>(first.scheduled_at, second.scheduled_at) ||
  compareValues<number>(first.created_at, second.created_at) ||
  compareValues(first.id, second.id);

const isOlderCopy = (incoming: LocalScheduledMessage, held: LocalScheduledMessage) =>
  incoming.updated_at < held.updated_at;

/** The current user's scheduled messages, earliest `scheduled_at` first. */
export class ScheduledMessagePaginator extends BasePaginator<
  LocalScheduledMessage,
  QueryScheduledMessagesRequest
> {
  private readonly client: StreamChat;
  private readonly store: EntityStore<LocalScheduledMessage>;
  private readonly _id: string;
  private _filter: ScheduledMessagesFilter;

  constructor({
    client,
    filter = {},
    id,
    paginatorOptions,
    store,
  }: ScheduledMessagePaginatorOptions) {
    const entityStore = store ?? client.scheduledMessageStore;
    super(
      {
        initialCursor: ZERO_PAGE_CURSOR,
        createItemIndex: (owner) =>
          new StoreBackedItemIndex<LocalScheduledMessage>({
            getEntityId: getScheduledMessageId,
            holderName: 'scheduled-message-paginator',
            owner: owner as ScheduledMessagePaginator,
            store: entityStore,
          }),
        ...paginatorOptions,
      },
      { newItemsAnchorBySortPosition: true, pageSize: SCHEDULED_MESSAGES_PAGE_SIZE },
    );

    this.client = client;
    this.store = entityStore;
    this._id = id ?? `scheduled-message-paginator-${generateUUIDv4()}`;
    this._filter = filter;
    this.sortComparator = defaultScheduledMessagesComparator;
  }

  get id() {
    return this._id;
  }

  /** The query filter, sent as given: without a `status` the server lists all it lists. */
  get filter(): ScheduledMessagesFilter {
    return this._filter;
  }

  /** Replaces the filter and resets the list; load it again with `reload()`. */
  set filter(filter: ScheduledMessagesFilter) {
    this._filter = filter;
    this.resetState();
  }

  get cid() {
    return this.filter.cid;
  }

  public getItemId(item: LocalScheduledMessage): string {
    return getScheduledMessageId(item);
  }

  protected getNextQueryShape(): QueryScheduledMessagesRequest {
    return { filter: this.filter, limit: this.pageSize };
  }

  /**
   * The query filter, with the server's default statuses when it names none: matching on `status`
   * is what takes sent and canceled messages out of the list. The matcher reads the array as any of
   * them.
   */
  protected buildMatchFilters(): ScheduledMessagesFilter {
    const { cid, status } = this.filter;
    const statuses = status?.length ? status : SCHEDULED_MESSAGE_ACTIVE_STATUSES;

    // an undefined `cid` would match nothing
    return cid ? { cid, status: statuses } : { status: statuses };
  }

  protected override fetchQueryResponse = async ({
    direction,
    queryShape,
  }: PaginationQueryParams<QueryScheduledMessagesRequest>): Promise<
    PaginationQueryReturnValue<LocalScheduledMessage>
  > => {
    const cursor = direction === 'tailward' ? this.cursor?.tailward : undefined;
    const request: QueryScheduledMessagesRequest = {
      ...(queryShape ?? this.getNextQueryShape()),
      ...(cursor ? { next: cursor } : {}),
    };

    const { next, scheduled_messages: items } =
      await this.client.queryScheduledMessages(request);

    return { headward: null, items, tailward: next || null };
  };

  protected override extractQueryPage(
    response: PaginationQueryReturnValue<LocalScheduledMessage>,
  ) {
    return response;
  }

  public filterQueryResults(items: LocalScheduledMessage[]) {
    const latestItems = items.map((item) => this.getLatestCopy(item));

    return latestItems.filter((item) => this.matchesFilter(item));
  }

  public ingestItem(item: LocalScheduledMessage): boolean {
    const latest = this.getLatestCopy(item);

    // the list already holds this copy and placed it when it was stored (`onEntitiesChanged` places
    // copies other lists store): nothing to place
    if (this.getItem(latest.id) === latest) return false;

    return this.placeItem(latest);
  }

  public updateItem(item: LocalScheduledMessage): boolean {
    if (!this._itemIndex.has(item.id)) return false;

    return this.ingestItem(item);
  }

  private getLatestCopy(item: LocalScheduledMessage) {
    const stored = this.store.get(item.id);
    const latest = stored && isOlderCopy(item, stored) ? stored : item;

    return latest;
  }

  private filterPageRequestedAt(
    items: LocalScheduledMessage[],
    itemIdsAtRequest: ReadonlySet<string>,
  ) {
    const removedSinceRequest = (id: string) =>
      itemIdsAtRequest.has(id) && !this._itemIndex.has(id);
    const currentItems = items.filter(({ id }) => !removedSinceRequest(id));

    return this.filterQueryResults(currentItems);
  }

  /** Places `item` by the list's filter and order: moves it, or takes it out when it no longer matches. */
  private placeItem(item: LocalScheduledMessage) {
    const changed = super.ingestItem(item);

    if (!this.matchesFilter(item)) this._itemIndex.remove(item.id);

    return changed;
  }

  /** Whether a query response without this item means the server no longer has it. */
  private isServerConfirmedItem(id: string) {
    return !this.getItem(id)?.localMetadata?.pending;
  }

  /** The IDs the list holds. */
  public getItemIds(): ReadonlySet<string> {
    return new Set(this._itemIndex.values().map(getScheduledMessageId));
  }

  /** A page loaded and nothing more to load either way: the list holds every message it matches. */
  private get holdsCompleteList() {
    const { hasMoreHead, hasMoreTail } = this.state.getLatestValue();
    return this.hasLoadedPage && !hasMoreHead && !hasMoreTail;
  }

  /**
   * Applies a complete set (e.g. a channel query's `scheduled_messages`) through the paginator's own
   * operations: removes what was held at `itemIdsAtRequest` and is missing, and ingests the rest. A
   * list that does not hold a complete set yet is replaced by it instead. Messages taken since the
   * snapshot stay. Publishes once.
   */
  public hydrate(
    scheduledMessages: LocalScheduledMessage[],
    itemIdsAtRequest: ReadonlySet<string> = new Set(),
  ) {
    const snapshot = this.filterPageRequestedAt(scheduledMessages, itemIdsAtRequest);

    if (!this.holdsCompleteList) {
      this.replaceWithFirstPage({ itemIdsAtRequest, page: snapshot, tailward: null });
      return;
    }

    const snapshotIds = new Set(snapshot.map(getScheduledMessageId));
    this.batch(
      () => {
        // held when the request went out and missing from the response: gone on the server
        itemIdsAtRequest.forEach((id) => {
          if (!snapshotIds.has(id) && this.isServerConfirmedItem(id)) {
            this.removeItem({ id });
          }
        });
        snapshot.forEach((item) => this.ingestItem(item));
      },
      { coalesce: true },
    );
  }

  /**
   * Re-queries the first page and applies it in place: the current messages stay until the response
   * lands, unlike the base `reload()`, which empties the list first. A complete response is applied
   * as {@link hydrate} does; a longer list is replaced by its first page. Messages taken by events
   * while the request was out stay. A failed query keeps the list and records `lastQueryError`; a
   * success clears it. Only the first load publishes `isLoading`. A call while one is in flight
   * joins it.
   */
  reload = async (): Promise<void> => {
    if (!this.hasLoadedPage) {
      await this.toTail();
      return;
    }
    if (!this.reloadInFlight) {
      const inFlight = this.reloadFirstPage().finally(() => {
        if (this.reloadInFlight === inFlight) this.reloadInFlight = undefined;
      });
      this.reloadInFlight = inFlight;
    }
    return this.reloadInFlight;
  };

  private reloadInFlight?: Promise<void>;
  private reloadGeneration = 0;

  private reloadWasSuperseded(generation: number) {
    return generation !== this.reloadGeneration;
  }

  private reloadFirstPage = async () => {
    const generation = this.reloadGeneration;
    const isFirstLoad = !this.hasLoadedPage;
    const itemIdsAtRequest = this.getItemIds();
    if (isFirstLoad) this.state.partialNext({ isLoading: true });
    let applied = false;
    try {
      const fetchParams = {
        queryShape: this.getNextQueryShape(),
        retryCount: this.config.retryCount,
      };
      const response = await this.fetchQueryResponseWithRetries(fetchParams);
      if (!response || this.reloadWasSuperseded(generation)) return;
      const { items, tailward } = this.extractQueryPage(response);
      if (tailward) {
        this.replaceWithFirstPage({
          itemIdsAtRequest,
          page: this.filterPageRequestedAt(items, itemIdsAtRequest),
          tailward,
        });
      } else {
        this.hydrate(items, itemIdsAtRequest);
      }
      applied = true;
      this.populateOfflineDbAfterQuery({ items: this.items });
    } finally {
      if (!this.reloadWasSuperseded(generation)) {
        const clearError = applied && this.lastQueryError;
        if (isFirstLoad || clearError) {
          this.state.partialNext({
            ...(isFirstLoad ? { isLoading: false } : {}),
            ...(clearError ? { lastQueryError: undefined } : {}),
          });
        }
      }
    }
  };

  override get isOfflineSupportEnabled() {
    return !!this.client.offlineDb;
  }

  /**
   * The stored messages the list matches, up to a page. One whose request waits in the offline queue
   * is `queued`, and `pending` too when the server does not have it yet. Their channels missing from
   * state are put there from the offline DB, in no channel list.
   */
  override preloadFirstPageFromOfflineDb = async (): Promise<
    LocalScheduledMessage[] | undefined
  > => {
    const { channelManager, offlineDb, userID } = this.client;
    if (!offlineDb || !userID) return undefined;
    const wasStateReset = this.makeStateResetWatcher();
    try {
      const { cid, status } = this.buildMatchFilters();
      const [stored, { queued, unsent }] = await Promise.all([
        offlineDb.getScheduledMessages({ cid, limit: this.pageSize, statuses: status }),
        getQueuedScheduledMessageIds(offlineDb),
      ]);
      if (!stored?.length) return undefined;
      const cids = [...new Set(stored.map(({ cid }) => cid))].filter(
        (cid) => !channelManager.get(cid),
      );
      if (cids.length) {
        const channels = await offlineDb.getChannels({ cids, userId: userID });
        // a channel may have been queried while the DB was read
        const missing = (channels ?? []).filter(
          ({ channel }) => channel && !channelManager.get(channel.cid),
        );
        if (missing.length && !wasStateReset()) {
          this.client.hydrateChannels(missing, { offlineMode: true });
        }
      }
      return stored.map((scheduledMessage) =>
        queued.has(scheduledMessage.id)
          ? withLocalMetadata(scheduledMessage, {
              requestState: 'queued',
              ...(unsent.has(scheduledMessage.id) ? { pending: true } : {}),
            })
          : scheduledMessage,
      );
    } catch (error) {
      chatLoggerSystem
        .getLogger('offline-db')
        .warn('Reading the stored scheduled messages failed.', { error });
      return undefined;
    }
  };

  /** Replaces the stored messages the list matches with its first page. */
  override populateOfflineDbAfterQuery = ({
    items,
  }: {
    items: LocalScheduledMessage[] | undefined;
  }) => {
    const { offlineDb } = this.client;
    if (!offlineDb || !items) return undefined;
    const { cid, status } = this.buildMatchFilters();
    offlineDb.executeQuerySafely(
      (db) => replaceStoredScheduledMessages(db, { cid, statuses: status }, items),
      { method: 'replaceStoredScheduledMessages' },
    );
    return undefined;
  };

  /**
   * Replaces the list with `page` as its first page. Messages taken by events since the request went
   * out (held now, not at `itemIdsAtRequest`) stay; the others the page leaves out go. Publishes once.
   */
  private replaceWithFirstPage({
    itemIdsAtRequest,
    page,
    tailward,
  }: {
    itemIdsAtRequest: ReadonlySet<string>;
    page: LocalScheduledMessage[];
    tailward: string | null | undefined;
  }) {
    const pageIds = new Set(page.map(getScheduledMessageId));
    const takenSinceRequest = this._itemIndex
      .values()
      .filter(
        ({ id }) =>
          !pageIds.has(id) &&
          (!itemIdsAtRequest.has(id) || !this.isServerConfirmedItem(id)),
      );
    this.batch(
      () => {
        this.clearItemStorage();
        this.setItems({
          cursor: tailward
            ? { headward: null, tailward }
            : { headward: null, tailward: null },
          isFirstPage: true,
          isLastPage: !tailward,
          valueOrFactory: [...page, ...takenSinceRequest].sort(this.sortComparator),
        });
      },
      { coalesce: true },
    );
  }

  /**
   * Another list stored a newer copy of items this one holds. A change can move a scheduled message
   * (`scheduled_at`) or take it out of this list (`status`), so each changed item is placed by this
   * list's filter and order.
   */
  public onEntitiesChanged({ changedIds }: EntityStoreChangeBatch) {
    this.batch(
      () => {
        changedIds.forEach((id) => {
          const item = this.getItem(id);
          if (item) this.placeItem(item);
        });
      },
      { coalesce: true },
    );
  }

  public onEntityRemoved(id: string, item: unknown) {
    this.removeItem({ id, item: item as LocalScheduledMessage });
  }

  public flushState() {
    this.flushPendingPublishes();
  }

  public resetState() {
    super.resetState();
    this._itemIndex.clear();
    this.reloadInFlight = undefined;
    this.reloadGeneration += 1;
  }
}
