import type { ItemLocation } from '../sortCompiler';
import { deepFreezeConfig } from '../../configuration/utils/deepFreezeConfig';
import { binarySearch } from '../sortCompiler';
import { itemMatchesFilter } from '../filterCompiler';
import { isPatch, StateStore, type ValueOrPatch } from '@stream-io/state-store';
import { debounce, type DebouncedFunc, generateUUIDv4, sleep } from '../../utils';
import { throttle, type Throttled } from '../../utils/throttling/throttle';
import { isStateThrottlingEnabled } from './stateThrottling';
import type { FieldToDataResolver } from '../types.normalization';
import { ComparisonResult } from '../types.normalization';
import type { ItemIndexApi } from '../ItemIndex';
import { StoreBackedItemIndex } from '../../entityStore/StoreBackedItemIndex';
import { isEqual } from '../../utils/mergeWith/mergeWithCore';
import { ConfigController } from '../../configuration/ConfigController';
import { DEFAULT_QUERY_CHANNELS_MS_BETWEEN_RETRIES } from '../../constants';

const noOrderChange = () => 0;

export const LOGICAL_HEAD_INTERVAL_ID = '__logical_head__';
export const LOGICAL_TAIL_INTERVAL_ID = '__logical_tail__';

type IntervalSortBounds<T> = { start: T; end: T };
type IntervalPaginationEdges<T> = { head: T; tail: T };

export type LogicalInterval = {
  itemIds: string[];
  id: typeof LOGICAL_HEAD_INTERVAL_ID | typeof LOGICAL_TAIL_INTERVAL_ID;
};

export type Interval = {
  hasMoreHead: boolean;
  hasMoreTail: boolean;
  itemIds: string[];
  id: string;
  /** Reaches the dataset head (cursor: `headward === null`, offset: `offset === 0`). */
  isHead: boolean;
  /** Reaches the dataset tail (cursor: `tailward === null`, offset: a short page). */
  isTail: boolean;
};

export type AnyInterval = Interval | LogicalInterval;

export type IntervalMergePolicy = 'auto' | 'strict-overlap-only';

type ItemIntervalCoordinates = ItemLocation & {
  interval: Interval | LogicalInterval;
};

export type ItemCoordinates = {
  /** Location inside state.items (visible list) */
  state?: ItemLocation;
  /** Location inside an interval (anchored or logical) */
  interval?: ItemIntervalCoordinates;
};

export const isLiveHeadInterval = (interval: AnyInterval): interval is LogicalInterval =>
  interval.id === LOGICAL_HEAD_INTERVAL_ID;

export const isLiveTailInterval = (interval: AnyInterval): interval is LogicalInterval =>
  interval.id === LOGICAL_TAIL_INTERVAL_ID;

export const isLogicalInterval = (interval: AnyInterval): interval is LogicalInterval =>
  isLiveHeadInterval(interval) || isLiveTailInterval(interval);

function cloneInterval(interval: Interval): Interval {
  return {
    ...interval,
    itemIds: [...interval.itemIds],
  };
}

export type MakeIntervalParams<T> = {
  page: T[];
  isHead?: boolean;
  isTail?: boolean;
};

export type SetPaginatorItemsParams<T> = {
  valueOrFactory: ValueOrPatch<T[]>;
  cursor?: PaginatorCursor;
  /** The page is the head interval: items beyond its head bound merge into it. */
  isFirstPage?: boolean;
  /** The page is the tail interval: items beyond its tail bound merge into it. */
  isLastPage?: boolean;
};

type MergeIntervalsResult = {
  logicalHead: LogicalInterval | null;
  merged: Interval | null;
  logicalTail: LogicalInterval | null;
};

/**
 * `headward` moves toward page 0, `tailward` away from it. New items are added at the head,
 * retrieved pages are appended at the tail.
 */
export type PaginationDirection = 'headward' | 'tailward';

export type CursorDeriveContext<T, Q> = {
  /** Current cursor, merged with the derived one to keep the direction not paginated. */
  cursor: PaginatorCursor | undefined;
  /** Direction just paginated in. Undefined for non-directional queries (jump-to, `*_around`). */
  direction: PaginationDirection | undefined;
  hasMoreTail: boolean;
  hasMoreHead: boolean;
  interval: Interval;
  /** The page received, after filtering. */
  page: T[];
  queryShape: Q | undefined;
  requestedPageSize: number;
};

export type PaginationFlags = {
  hasMoreHead: boolean;
  hasMoreTail: boolean;
};

export type CursorDeriveResult = PaginationFlags & {
  cursor: PaginatorCursor | undefined;
};

export type CursorDerivator<T, Q> = (
  ctx: CursorDeriveContext<T, Q>,
) => CursorDeriveResult;
/**
 * string - there is a next page in the given direction
 * null - pagination in the given direction has been exhausted
 * undefined - no page has been requested in the given pagination direction
 */
export type PaginatorCursor = {
  tailward: string | null | undefined;
  headward: string | null | undefined;
};
export const ZERO_PAGE_CURSOR: PaginatorCursor = {
  tailward: undefined,
  headward: undefined,
};

type StateResetPolicy = 'auto' | 'yes' | 'no' | (string & {});

export type PaginationQueryShapeChangeIdentifier<S> = (
  toHeadQueryShape?: S,
  toTailQueryShape?: S,
) => boolean;

export type PaginationQueryParams<Q> = {
  /**
   * Whether the query claims the active interval (see `BasePaginator.claimActiveInterval`): after
   * a later claim, its page is only stored and the result reports `isSuperseded`. Default: see
   * `BasePaginator.decidesActiveInterval`.
   */
  claimsActiveInterval?: boolean;
  direction?: PaginationDirection;
  /**
   * Keeps loaded items (and cursor/flags) visible during a first-page query instead of resetting;
   * `placeQueryPage` merges the fetched page into the active interval.
   */
  keepPreviousItems?: boolean;
  /** Data that define the query (filters, sort, ...) */
  queryShape?: Q;
  /** Per-call override: 'yes' forces a first page, 'no' continues, else the query shape decides. */
  reset?: StateResetPolicy;
  /**
   * Request options outside the query shape, so they never make the query a new first page. Each
   * paginator reads the ones it documents. Resent on retries.
   */
  requestOptions?: Record<string, unknown>;
  /** Number of retries after a failure. Overrides `PaginatorOptions.retryCount`. */
  retryCount?: number;
  /**
   * Skips the `isLoading: true` publish for a non-first-page or `keepPreviousItems` query
   * (background refresh). A first page without `keepPreviousItems` still surfaces loading.
   */
  silent?: boolean;
  /**
   * Whether the page's interval becomes the active one and the state is published. Default: true.
   * With `false` the page is only stored. It is still published when it lands in the active
   * interval, or when it is an empty first page of a list without items (not at a caller's
   * `queryShape`, not superseded by a later claim). With `true` the paginator's own page can still
   * be only stored (see `BasePaginator.isPageOnlyStored`).
   */
  updateState?: boolean;
};

/**
 * How a query's page is placed: what `BasePaginator.placeQueryPage` takes besides the page itself.
 * The last step of the query pipeline gets it too (see `BasePaginator.applyQueryResponseRest`).
 */
export type QueryPagePlacement<Q> = Pick<
  PaginationQueryParams<Q>,
  'direction' | 'queryShape' | 'updateState' | 'keepPreviousItems'
> & {
  /**
   * The query's claim on the active interval, for a query that claims it (see
   * `PaginationQueryParams.claimsActiveInterval`). After a later claim, the page is only stored.
   */
  activeIntervalClaim?: number;
  /**
   * Whether the page starts a separate interval, merged only with intervals it overlaps, as its
   * place relative to the active interval is unknown (queried elsewhere, or at a caller's shape).
   * Otherwise it continues the active interval. Default: `false`, except for jump queries.
   */
  startsSeparateInterval?: boolean;
  /**
   * The interval active when a query from the paginator's own cursor was prepared. The page
   * continues it only while it is still active (see `BasePaginator.isPageOnlyStored`).
   */
  continuesIntervalId?: string;
  isFirstPage: boolean;
  /** The position a refresh keeping the items reset, restored when it places no page. */
  positionBeforeReset?: Pick<PaginatorState<unknown>, 'cursor' | 'offset'>;
  requestedPageSize: number;
};

export type PlaceQueryPageParams<T, Q> = QueryPagePlacement<Q> & {
  /** The page to place; `null` only ends the query. */
  results: PaginationQueryReturnValue<T> | null;
};

type EmptyCompleteFirstPagePlacement = {
  isFirstPage: boolean;
  isHead: boolean;
  isTail: boolean;
  isSeparateInterval: boolean;
  keepPreviousItems: boolean;
  updateState: boolean;
};

/**
 * What the preparing step of the query pipeline hands to the next ones (see
 * `BasePaginator.executeQuery`): the parameters for fetching and for placing the page, and the
 * offline preload a first page waits for before it is fetched, when there is one.
 */
type PreparedQuery<Q> = {
  fetchParams: PaginationQueryParams<Q>;
  offlinePreloadPromise?: Promise<void>;
  placeParams: QueryPagePlacement<Q>;
  /** Whether `resetState()` ran while the query ran (see `BasePaginator.makeStateResetWatcher`). */
  checkWasStateResetDuringQuery: () => boolean;
};

export type ExecuteQueryReturnValue<T> = {
  /**
   * State from the placing step (see `BasePaginator.placeQueryPage`), committed when `updateState`
   * is true.
   */
  stateCandidate: Partial<PaginatorState<T>>;
  /** The interval the page was merged into, when items are kept in intervals. */
  targetInterval: AnyInterval | null;
  /**
   * Set by `BasePaginator.executeQuery`: whether a later claim on the active interval overtook the
   * query's own (see `PaginationQueryParams.claimsActiveInterval`).
   */
  isSuperseded?: boolean;
};

/**
 * What a paginator's custom `doRequest` resolves to: a page of items, and its cursor with cursor
 * pagination (see `BasePaginatorConfig.doRequest`).
 */
export type DoRequestResponse<T> = { items: T[]; cursor?: PaginatorCursor };

export type PaginationQueryReturnValue<T> = { items: T[] } & {
  /**
   * The cursor to the next page towards the head.
   *
   * - `null`: the page reaches the head of the dataset, so there is none. This holds for every
   *   paginator, including one that derives its cursors (`deriveCursor`).
   * - `undefined` depends on where the paginator takes its cursors from. One that derives them reads it
   *   as not reported (a page queried towards the tail says nothing about the head side) and derives
   *   the cursor itself. One that takes them from the query reads it as no next page, as an API leaves
   *   out the cursor at the end.
   */
  headward?: string | null;
  /**
   * The cursor to the next page towards the tail; `null` and `undefined` as for {@link headward}, with
   * `null` meaning the page reaches the tail of the dataset.
   */
  tailward?: string | null;
};
export type PaginatorDebounceOptions = {
  debounceMs: number;
};
type DebouncedExecQueryFunction<Q> = DebouncedFunc<
  (params: PaginationQueryParams<Q>) => Promise<void>
>;

export type PaginatorState<T> = {
  hasMoreHead: boolean;
  hasMoreTail: boolean;
  isLoading: boolean;
  /**
   * The direction of the running query while it loads a page at an edge of the loaded items
   * (`toHead()`, `toTail()`). `undefined` while no query runs, and for a query that loads no such
   * page: a first page, a refresh, or a page at a query shape the caller gives (a jump).
   */
  loadingDirection?: PaginationDirection;
  items: T[] | undefined;
  lastQueryError?: Error;
  cursor?: PaginatorCursor;
  offset?: number;
};

/**
 * Projections of fixed-identity intervals, published independently of `state` (which tracks only
 * the active interval; see {@link BasePaginator.intervalViews}). A field is rewritten only when its
 * own interval changes. One-shot reads: {@link BasePaginator.anchoredHeadItems},
 * {@link BasePaginator.logicalHeadItems}, {@link BasePaginator.logicalTailItems}.
 */
export type PaginatorIntervalViews<T> = {
  /**
   * Out-of-order items above the loaded interval. With no page loaded (before the first one, or after
   * every loaded item left the list) the logical head can itself be the active interval, and then
   * `state.items` lists the same items: a UI rendering both shows them twice.
   */
  logicalHead: T[];
  /** Out-of-order items below the loaded interval; can be the active interval too, as above. */
  logicalTail: T[];
  /** The loaded page bounded at the dataset head (`isHead`); empty when the head is not loaded. */
  anchoredHead: T[];
};

// todo: think whether plugins are necessary. Maybe we could just document how to add

export type PaginatorItemsChangeProcessor<T> = (params: {
  nextItems: T[] | undefined;
  previousItems: T[] | undefined;
}) => T[] | undefined;

export interface PaginatorPlugin<T> {
  /**
   * Runs before `items` are emitted, only when the array changed by reference. Return a new array
   * to replace `nextState.items`, or `undefined` to keep it. Runs in registration order.
   */
  onBeforeItemsEmitted?: PaginatorItemsChangeProcessor<T>;

  // future hooks (examples)
  // onQueryStart?(ctx: { params: PaginationQueryParams<Q>; paginator: BasePaginator<T, Q> }): void | Promise<void>;
  // onQuerySuccess?(ctx: { state: PaginatorState<T>; results: PaginationQueryReturnValue<T>; paginator: BasePaginator<T, Q> }): void | Promise<void>;
  // onQueryError?(ctx: { error: unknown; paginator: BasePaginator<T, Q> }): void | Promise<void>;
}

// Plugins hook into the paginator lifecycle and run in array order.
// plugins?: PaginatorPlugin<T, Q>[];

/**
 * The value-level subset of paginator options that `client.config` can supply declaratively.
 * Structural inputs (`itemIndex`, `createItemIndex`) and subclass overrides (`doRequest`,
 * `itemOrderComparator`, `deriveCursor`) are excluded. Declared standalone to avoid a circular type
 * with `PaginatorOptions`.
 */
export type DeclarativePaginatorConfig = {
  debounceMs?: number;
  hasPaginationQueryShapeChanged?: PaginationQueryShapeChangeIdentifier<any>;
  initialCursor?: PaginatorCursor;
  initialOffset?: number;
  lockItemOrder?: boolean;
  maxLoadedItems?: number;
  pageSize?: number;
  retryCount?: number;
  stateThrottleMs?: number;
  throwErrors?: boolean;
};

export type PaginatorOptions<T, Q> = {
  /**
   * Declarative values from `client.config`, kept apart so a reset (`initializeConfig` with a fresh
   * slice) drops them but keeps injected options. Not part of {@link BasePaginatorConfig}.
   */
  declarativeConfig?: DeclarativePaginatorConfig;
  /** Debounce of the search query in milliseconds. Defaults to 300. */
  debounceMs?: number;
  /**
   * Coalesces the paginator's own live `state.items` publishes to one per `stateThrottleMs`
   * (leading and trailing edge). Pagination, jump and query publishes stay immediate. Disabled
   * under test runners. Unset: no throttle.
   */
  stateThrottleMs?: number;
  /**
   * Decides whether the next query is a first-page query. It should be when filters, sort or
   * options (the query params except page size) changed.
   */
  hasPaginationQueryShapeChanged?: PaginationQueryShapeChangeIdentifier<any>;
  /**
   * Derives the cursor and `hasMore` flags from the ingested interval. Without it, the cursor comes
   * from the query response (`headward`/`tailward`, falsy meaning exhausted).
   */
  deriveCursor?: CursorDerivator<T, Q>;
  /**
   * Custom function to retrieve items pages and optionally return a cursor in case of cursor
   * pagination. A `null` cursor side tells that the page reaches that end of the dataset; an
   * `undefined` side is read as {@link PaginationQueryReturnValue.headward} describes for this
   * paginator.
   */
  doRequest?: (queryParams: Q) => Promise<DoRequestResponse<T>>;
  initialCursor?: PaginatorCursor;
  initialOffset?: number;
  /** Shared item index: a single source of data for all consumers. */
  itemIndex?: ItemIndexApi<T>;
  /**
   * Builds the item index from the paginator (`owner`), for adapters that need it (e.g. a
   * client-global store). Runs in the base constructor, before subclass fields are initialized.
   * Ignored when `itemIndex` is supplied.
   */
  createItemIndex?: (owner: BasePaginator<T, Q, unknown>) => ItemIndexApi<T>;
  /**
   * Orders items in memory for interval math and the visible list. Defaults to `sortComparator`.
   */
  itemOrderComparator?: (a: T, b: T) => number;
  /**
   * An already visible item keeps its relative position in the current items array when updated.
   * Does not hold across interval changes or page jumps.
   */
  lockItemOrder?: boolean;
  /**
   * Where a newly ingested item lands in a loaded list that is already empty and complete. When the
   * sort order follows arrival (recency lists: messages by `created_at`, channels by
   * `last_message_at`), a new item is the newest and waits in the logical head, leaving the list
   * re-queryable — so this stays `false`. When the sort order is independent of arrival (scheduled
   * messages, by `scheduled_at`), completeness makes its slot known, so it anchors a real interval
   * there instead; such paginators set this `true`. Defaults to `false`.
   */
  newItemsAnchorBySortPosition?: boolean;
  /**
   * Caps the loaded items: when the head interval exceeds it, the oldest are released as new ones
   * arrive and the tailward edge re-opens, so scrolling back re-fetches. Unset: unbounded. Values
   * below `pageSize` are clamped up to it. See {@link BasePaginator.pruneTailToLimit}.
   */
  maxLoadedItems?: number;
  /** Items requested per page. Defaults to 10. */
  pageSize?: number;
  /**
   * Retries after a failed request (`retryCount + 1` attempts),
   * `DEFAULT_QUERY_CHANNELS_MS_BETWEEN_RETRIES` apart. Defaults to 0.
   * `PaginationQueryParams.retryCount` overrides it per call.
   */
  retryCount?: number;
  /** Rethrows errors from pagination execution instead of swallowing them. Defaults to false. */
  throwErrors?: boolean;
};

type OptionalPaginatorConfigFields =
  | 'stateThrottleMs'
  | 'maxLoadedItems'
  | 'deriveCursor'
  | 'doRequest'
  | 'initialCursor'
  | 'initialOffset'
  | 'itemOrderComparator'
  | 'throwErrors';

/**
 * Options minus the construction-only inputs: the constructor resolves `itemIndex` and
 * `createItemIndex` once into {@link BasePaginator._itemIndex}, so they are not config.
 */
type ResolvedPaginatorOptions<T, Q> = Omit<
  PaginatorOptions<T, Q>,
  'createItemIndex' | 'declarativeConfig' | 'itemIndex'
>;

export type BasePaginatorConfig<T, Q> = Pick<
  ResolvedPaginatorOptions<T, Q>,
  OptionalPaginatorConfigFields
> &
  Required<Omit<ResolvedPaginatorOptions<T, Q>, OptionalPaginatorConfigFields>>;

const baseHasPaginationQueryShapeChanged: PaginationQueryShapeChangeIdentifier<
  unknown
> = (prevQueryShape, nextQueryShape) => !isEqual(prevQueryShape, nextQueryShape);

export const DEFAULT_PAGINATION_OPTIONS: BasePaginatorConfig<any, any> = deepFreezeConfig(
  {
    debounceMs: 300,
    lockItemOrder: false,
    newItemsAnchorBySortPosition: false,
    pageSize: 10,
    hasPaginationQueryShapeChanged: baseHasPaginationQueryShapeChanged,
    retryCount: 0,
    throwErrors: false,
  } as const,
);

/**
 * Loads a sorted dataset page by page and keeps what it loaded as intervals.
 *
 * Terms used across the paginators, their names and their docs:
 * - **interval**: a contiguous run of loaded items, with nothing missing between them
 *   ({@link Interval}). A page that connects to a loaded interval merges into it
 *   ({@link IntervalMergePolicy}); one that does not is kept as an interval of its own, so several
 *   intervals can be loaded at once.
 * - **head / tail**: the two ends of the dataset in its sort order, and the matching ends of an
 *   interval. "Headward" and "tailward" are the directions toward them.
 * - **active interval**: the interval whose items `state.items` exposes. The paginator's own
 *   navigation (loading toward the head or tail, jumping to an item) moves it; a page placed from
 *   outside moves it only where a subclass's placement rules say so.
 * - **anchored head interval**: the loaded interval that reaches the head of the dataset
 *   (`isHead`); see {@link BasePaginator.anchoredHeadItems}. An interval reached by a jump is not
 *   anchored until it loads up to the head.
 * - **logical head / tail interval**: items that arrived beyond the loaded head or tail and wait
 *   there until a page covers them ({@link LogicalInterval}).
 *
 * Say "interval", never "window": "window" is kept for the browser global and for time spans.
 */
export abstract class BasePaginator<T, Q, R = PaginationQueryReturnValue<T>> {
  state: StateStore<PaginatorState<T>>;
  /**
   * Projections of specific intervals ({@link PaginatorIntervalViews}). Unlike `state`, a field is
   * rewritten whenever its own interval changes, active or not.
   */
  intervalViews: StateStore<PaginatorIntervalViews<T>>;

  private readonly configController: ConfigController<BasePaginatorConfig<T, Q>>;
  get configState(): StateStore<BasePaginatorConfig<T, Q>> {
    return this.configController.state;
  }

  /** Constructor options minus the declarative slice, for `initializeConfig` to rebuild from. */
  private readonly explicitOptions: Omit<
    PaginatorOptions<T, Q>,
    'createItemIndex' | 'declarativeConfig' | 'itemIndex'
  >;

  /** Throttle for the active-interval `state.items` publish. Set only with `stateThrottleMs`. */
  private _activeIntervalPublishThrottle?: Throttled<[]>;

  /**
   * Throttle for interval-view publishes. Independent of {@link _activeIntervalPublishThrottle} so
   * a view refresh lands on its own trailing edge even when `state.items` is quiet. Created with it.
   */
  private _viewPublishThrottle?: Throttled<[]>;

  /** Changed IDs buffered since the last {@link flushIntervalViewPublish} (throttled only). */
  private _pendingViewChangedIds = new Set<string>();

  /**
   * Depth of active {@link batch} `coalesce` scopes. While > 0, `ingestItem`/`removeItem` record
   * the changed interval ({@link _staleActiveIntervalState}) instead of publishing.
   */
  private _activeIntervalPublishSuspendDepth = 0;
  /**
   * The interval a prune just shortened. Its `hasMoreTail` and `cursor` ride on the next
   * `state.items` publish, which can be a throttle interval late, so
   * {@link consumePendingPrunePaginationState} rereads them from the interval by ID when it fires.
   */
  private _prunedIntervalId?: string;
  /** The state shown when a suspended op last changed the active interval (see {@link batch}). */
  private _staleActiveIntervalState?: PaginatorState<T>;

  /** Disconnected ranges of items, e.g. after jumping to non-sequential pages. */
  protected _itemIntervals: Map<string, AnyInterval> = new Map();
  protected _activeIntervalId: string | undefined;
  /** How many claims on the active interval were made; the latest one decides it. */
  private _activeIntervalClaimCount = 0;

  /** Canonical, ID-addressable item storage: the single source of truth outside the paginator. */
  protected _itemIndex: ItemIndexApi<T>;

  protected _executeQueryDebounced!: DebouncedExecQueryFunction<Q>;
  /** How many times `resetState()` ran, which tells the work started before a reset apart. */
  private _stateResetCount = 0;
  /** Last effective query shape produced by the subclass for the most recent request. */
  protected _lastQueryShape?: Q;
  /** Set by `setItems`, which loads a page (even an empty one) without a query. */
  private _pageSetWithoutQuery = false;
  /**
   * The IDs of the offline database's page (see {@link preloadFirstPageFromOfflineDb}) that no live
   * event has touched since, until a page from the server takes their place.
   */
  private _offlineOnlyItemIds: Set<string> | undefined;

  /**
   * Stable, purely data-driven comparison (age, timestamps, ...). Default for
   * `itemOrderComparator`, which orders items and intervals and breaks `boostComparator` ties.
   * Intervals never use the boost order: boosting a boundary item would boost its whole interval.
   */
  sortComparator: (a: T, b: T) => number;
  protected _filterFieldToDataResolvers: FieldToDataResolver<T>[];

  protected boosts = new Map<string, { until: number; seq: number }>();
  protected _maxBoostSeq = 0;

  /**
   * Whether `itemIds[0]` (true) or the last ID (false) is the pagination head edge. Defaults to
   * true. `itemIds` stay in `itemOrderComparator` order either way.
   */
  protected get intervalItemIdsAreHeadFirst(): boolean {
    return true;
  }

  /**
   * Order of intervals relative to each other, comparing head edges under `itemOrderComparator`.
   * Independent of the `itemIds` order and of `intervalItemIdsAreHeadFirst`.
   */
  protected get intervalSortDirection(): 'asc' | 'desc' {
    return 'asc';
  }

  /**
   * @param options - What the integrator passed. Outranks the declarative `client.config` tree.
   * @param builtInDefaults - What the SDK supplies on the instance's behalf (a subclass's or an
   *   owner's defaults). A `client.config.set()` overrides these.
   */
  protected constructor(
    {
      declarativeConfig,
      initialCursor,
      initialOffset,
      itemIndex,
      createItemIndex,
      ...options
    }: PaginatorOptions<T, Q> = {},
    builtInDefaults: Partial<BasePaginatorConfig<T, Q>> = {},
  ) {
    this.explicitOptions = { initialCursor, initialOffset, ...options };
    this.configController = new ConfigController<BasePaginatorConfig<T, Q>>({
      defaults: DEFAULT_PAGINATION_OPTIONS as BasePaginatorConfig<T, Q>,
      builtInDefaults,
      constructorOptions: this.explicitOptions as Partial<BasePaginatorConfig<T, Q>>,
      initialSlice: declarativeConfig as Partial<BasePaginatorConfig<T, Q>> | undefined,
      getBehaviourOverrides: () => this.getBehaviourOverrides(),
      // Both values are captured in closures, so a change must rebuild them.
      onChanged: (next, previous) => {
        if (next.debounceMs !== previous.debounceMs) {
          this.setDebounceOptions({ debounceMs: next.debounceMs });
        }
        if (next.stateThrottleMs !== previous.stateThrottleMs) {
          this.rebuildStatePublishThrottles(next.stateThrottleMs);
        }
      },
    });
    const { debounceMs } = this.config;
    this.state = new StateStore<PaginatorState<T>>({
      ...this.initialState,
      // Seeded from the resolved config (subclass defaults, declarative values), not the raw
      // argument.
      cursor: this.config.initialCursor,
      offset: this.config.initialOffset ?? 0,
    });
    // A query has a loading direction only while it loads: every path that ends a query clears it.
    this.state.addPreprocessor((next) => {
      if (!next.isLoading && next.loadingDirection !== undefined) {
        next.loadingDirection = undefined;
      }
    });
    // Called directly: `onChanged` fires on changes, not on the initial build.
    this.rebuildStatePublishThrottles(this.config.stateThrottleMs);
    this.intervalViews = new StateStore<PaginatorIntervalViews<T>>({
      logicalHead: [],
      logicalTail: [],
      anchoredHead: [],
    });
    this.setDebounceOptions({ debounceMs });
    this.sortComparator = noOrderChange;
    this._filterFieldToDataResolvers = [];
    this._itemIndex =
      itemIndex ??
      createItemIndex?.(this) ??
      new StoreBackedItemIndex({
        getEntityId: this.getItemId.bind(this),
        holderName: 'base-paginator',
      });
  }

  get lastQueryError() {
    return this.state.getLatestValue().lastQueryError;
  }

  get hasMoreTail() {
    return this.state.getLatestValue().hasMoreTail;
  }

  get hasMoreHead() {
    return this.state.getLatestValue().hasMoreHead;
  }

  get hasResults() {
    return Array.isArray(this.state.getLatestValue().items);
  }

  get isLoading() {
    return this.state.getLatestValue().isLoading;
  }

  /** See {@link PaginatorState.loadingDirection}. */
  get loadingDirection() {
    return this.state.getLatestValue().loadingDirection;
  }

  /**
   * True once a query has run or a non-empty interval was loaded without one (`setItems`, or a
   * subclass calling `recordLoadedIntervalQueryShape`). Cleared by `resetState`.
   */
  get isInitialized() {
    return typeof this._lastQueryShape !== 'undefined';
  }

  /**
   * True once a page was loaded: by a query, or by `setItems`, including an empty page (e.g. a
   * catch-all list seeded so it never runs its own query). Items that live events ingested into a
   * never-queried list are not a loaded page, although they make `items` defined: a UI deciding
   * whether to run the first query reads this, not `items === undefined`. Unlike `isInitialized`,
   * an empty `setItems` page counts, so connection recovery (which re-runs initialized lists'
   * queries) still skips such a list. Cleared by `resetState`.
   */
  get hasLoadedPage() {
    return this._pageSetWithoutQuery || this.isInitialized;
  }

  private get isLoadedEmptyAndComplete() {
    const { hasMoreHead, hasMoreTail } = this.state.getLatestValue();
    return (
      this.hasLoadedPage &&
      !hasMoreHead &&
      !hasMoreTail &&
      this.itemIntervals.every((itv) => isLogicalInterval(itv) || !itv.itemIds.length)
    );
  }

  private placeEmptyCompleteFirstPage({
    isFirstPage,
    isHead,
    isTail,
    isSeparateInterval,
    keepPreviousItems,
    updateState,
  }: EmptyCompleteFirstPagePlacement): Interval | null {
    const placesEmptyCompleteFirstPage =
      this.config.newItemsAnchorBySortPosition &&
      updateState &&
      isFirstPage &&
      !isSeparateInterval &&
      !keepPreviousItems &&
      isHead &&
      isTail;

    if (!placesEmptyCompleteFirstPage) return null;

    const page = [...this.logicalHeadItems, ...this.logicalTailItems].sort(
      this.sortComparator,
    );
    return this.ingestPage({ page, isHead: true, isTail: true });
  }

  get isOfflineSupportEnabled() {
    return false;
  }

  get isCursorPagination() {
    return !!this.cursor;
  }

  get initialState(): PaginatorState<T> {
    return {
      hasMoreHead: true,
      hasMoreTail: true,
      isLoading: false,
      loadingDirection: undefined,
      items: undefined,
      lastQueryError: undefined,
      cursor: this.config.initialCursor,
      offset: this.config.initialOffset ?? 0,
    };
  }

  get items() {
    return this.state.getLatestValue().items;
  }

  get cursor() {
    return this.state.getLatestValue().cursor;
  }

  get offset() {
    return this.state.getLatestValue().offset;
  }

  get config(): Readonly<BasePaginatorConfig<T, Q>> {
    return this.configState.getLatestValue();
  }

  /**
   * Merges a partial configuration into the resolved config. The next `initializeConfig` discards
   * it.
   *
   * @param config - The fields to merge.
   */
  updateConfig(config: Partial<BasePaginatorConfig<T, Q>>) {
    this.configController.patch(config);
  }

  get pageSize() {
    return this.config.pageSize;
  }

  set pageSize(size: number) {
    this.updateConfig({ pageSize: size });
  }

  set initialCursor(cursor: PaginatorCursor) {
    this.updateConfig({ initialCursor: cursor });
  }

  set initialOffset(offset: number) {
    this.updateConfig({ initialOffset: offset });
  }

  /** The boost-aware comparator to use for ordering items. */
  get effectiveComparator() {
    return this.boostComparator;
  }

  protected get itemOrderComparator() {
    return this.config.itemOrderComparator ?? this.sortComparator;
  }

  get intervalComparator() {
    return (a: AnyInterval, b: AnyInterval) => {
      const aEdges = this.getIntervalPaginationEdges(a);
      const bEdges = this.getIntervalPaginationEdges(b);
      if (!aEdges && !bEdges) return 0;
      if (!aEdges) return 1;
      if (!bEdges) return -1;
      return this.compareIntervalHeadEdges(aEdges.head, bEdges.head);
    };
  }

  get maxBoostSeq() {
    return this._maxBoostSeq;
  }

  protected get itemIntervals(): AnyInterval[] {
    return Array.from(this._itemIntervals.values());
  }

  protected get liveHeadLogical(): LogicalInterval | undefined {
    const itv = this._itemIntervals.get(LOGICAL_HEAD_INTERVAL_ID);
    return itv && isLiveHeadInterval(itv) ? itv : undefined;
  }

  protected get liveTailLogical(): LogicalInterval | undefined {
    const itv = this._itemIntervals.get(LOGICAL_TAIL_INTERVAL_ID);
    return itv && isLiveTailInterval(itv) ? itv : undefined;
  }

  /** `intervalViews.logicalHead`: out-of-order items above the loaded interval. */
  get logicalHeadItems(): T[] {
    return this.intervalViews.getLatestValue().logicalHead;
  }

  /** `intervalViews.logicalTail`: out-of-order items below the loaded interval. */
  get logicalTailItems(): T[] {
    return this.intervalViews.getLatestValue().logicalTail;
  }

  /**
   * The anchored head interval: the loaded interval that reaches the head of the dataset (`isHead`).
   * `undefined` while that interval is not loaded, for example when only an interval reached by a
   * jump is.
   */
  protected get anchoredHeadInterval(): Interval | undefined {
    for (const interval of this._itemIntervals.values()) {
      if (!isLogicalInterval(interval) && interval.isHead) return interval;
    }
    return undefined;
  }

  /**
   * The items of the anchored head interval; empty while it is not loaded (an interval reached by a
   * jump never counts). Reactive counterpart: `intervalViews.anchoredHead`.
   */
  get anchoredHeadItems(): T[] {
    const head = this.anchoredHeadInterval;
    return head ? this.intervalToItems(head) : [];
  }

  /**
   * The item at the head edge of the anchored head interval (see {@link anchoredHeadItems}).
   * `undefined` while that interval is not loaded, including once an interval is known to lack items
   * toward the head (see {@link unmarkHead}). A loaded interval always holds an item, so this also
   * tells whether it is loaded.
   */
  get anchoredHeadItem(): T | undefined {
    const head = this.anchoredHeadInterval;
    return head ? (this.getIntervalPaginationEdges(head)?.head ?? undefined) : undefined;
  }

  /**
   * Commits an interval to storage and republishes its {@link intervalViews} field when tracked.
   * Use it instead of writing `_itemIntervals` (bulk re-sorting goes through {@link setIntervals}).
   */
  protected commitInterval(interval: AnyInterval) {
    this._itemIntervals.set(interval.id, interval);
    this.publishIntervalViewFor(interval);
  }

  /** Drops an interval from storage, republishing its {@link intervalViews} field if tracked. */
  protected dropInterval(id: string) {
    const removed = this._itemIntervals.get(id);
    this._itemIntervals.delete(id);
    if (removed) this.publishIntervalViewFor(removed, { removed: true });
  }

  /**
   * Republishes the {@link intervalViews} field backed by the interval (untracked ones change
   * nothing). Placing a page also publishes the anchored head when `isHead` flips (see
   * {@link publishAsAnchoredHead}).
   */
  private publishIntervalViewFor(interval: AnyInterval, { removed = false } = {}) {
    if (interval.id === LOGICAL_HEAD_INTERVAL_ID) {
      this.intervalViews.partialNext({
        logicalHead: this.intervalItemsOrEmpty(this.liveHeadLogical),
      });
    } else if (interval.id === LOGICAL_TAIL_INTERVAL_ID) {
      this.intervalViews.partialNext({
        logicalTail: this.intervalItemsOrEmpty(this.liveTailLogical),
      });
    } else if ((interval as Interval).isHead) {
      // On removal the head page is gone (no other interval is `isHead`): clear it.
      this.publishAsAnchoredHead(removed ? undefined : interval);
    }
  }

  /** Publishes `interval` as the anchored head, or `undefined` to clear it. */
  protected publishAsAnchoredHead(interval: AnyInterval | undefined) {
    this.intervalViews.partialNext({ anchoredHead: this.intervalItemsOrEmpty(interval) });
  }

  /**
   * Keeps `anchoredHead` in sync after `isHead` was recomputed while a page was placed (`wasHead`
   * is the previous value): publishes the page on becoming the head, clears it on losing that.
   */
  protected syncAnchoredHeadAfterHeadFlip(interval: Interval, wasHead: boolean) {
    if (interval.isHead === wasHead) return;
    this.publishAsAnchoredHead(interval.isHead ? interval : undefined);
  }

  /**
   * Clears the head mark of `interval`: it no longer reaches the head of the dataset, which holds
   * more items toward the head. It stops being the anchored head ({@link anchoredHeadItem} is then
   * `undefined`) and can load toward the head, which the paginator state reflects when it is the
   * active interval.
   */
  protected unmarkHead(interval: Interval) {
    this.clearHeadMark(interval);
    this.syncAnchoredHeadAfterHeadFlip(interval, true);
  }

  /** {@link unmarkHead} without touching the anchored head view. */
  private clearHeadMark(interval: Interval) {
    interval.isHead = false;
    interval.hasMoreHead = true;
    if (this.isActiveInterval(interval)) {
      this.state.partialNext({
        hasMoreHead: true,
        cursor: this.getCursorFromInterval(interval),
      });
    }
  }

  /**
   * Makes `interval`, marked as the head and proven to reach it, the only head: two separate
   * intervals cannot both reach it. Other heads lose the mark and can load toward the head, up to
   * `interval`, except one reaching further headward, which contradicts the proof: it keeps the
   * mark and is published as the anchored head (see {@link anchoredHeadInterval}).
   */
  protected makeOnlyHead(interval: Interval) {
    let keptOtherHead = false;
    for (const other of this.itemIntervals) {
      if (other.id === interval.id || isLogicalInterval(other) || !other.isHead) continue;
      if (this.reachesFurtherHeadwardThan(other, interval)) keptOtherHead = true;
      else this.clearHeadMark(other);
    }
    if (keptOtherHead) this.publishAsAnchoredHead(this.anchoredHeadInterval);
  }

  /** The ids of the anchored intervals marked as reaching the head of the dataset. */
  private getHeadIntervalIds(): string[] {
    const ids: string[] = [];
    for (const interval of this._itemIntervals.values()) {
      if (!isLogicalInterval(interval) && interval.isHead) ids.push(interval.id);
    }
    return ids;
  }

  /**
   * Whether `interval` reaches the head because a headward page joined it to the head interval:
   * it is, or merged, one of `headIntervalIds` (the intervals marked as the head before the page
   * was placed). Only where cursors are derived from the interval (`config.deriveCursor`): a
   * cursor a response returned stays as sent.
   */
  private inheritsHeadMark(
    interval: Interval,
    direction: PaginationDirection | undefined,
    headIntervalIds: string[],
  ): boolean {
    if (!this.config.deriveCursor || direction !== 'headward') return false;
    // an interval merged into another one is dropped
    return headIntervalIds.some(
      (id) => id === interval.id || !this._itemIntervals.has(id),
    );
  }

  /** Whether `a`'s head edge (see {@link getServerKnownEdges}) is further headward than `b`'s. */
  private reachesFurtherHeadwardThan(a: Interval, b: Interval): boolean {
    const aHeadEdge = this.getServerKnownEdges(a).head;
    const bHeadEdge = this.getServerKnownEdges(b).head;
    return !!aHeadEdge && !!bHeadEdge && this.aIsMoreHeadwardThanB(aHeadEdge, bHeadEdge);
  }

  private intervalItemsOrEmpty(interval: AnyInterval | undefined): T[] {
    return interval ? this.intervalToItems(interval) : [];
  }

  /**
   * Drops every loaded interval and item without publishing `state`, so the next ingest starts from
   * empty storage while `state.items` keeps showing the previous interval until the caller
   * publishes.
   */
  protected clearItemStorage() {
    this._offlineOnlyItemIds = undefined;
    this.setIntervals([]);
    this.setActiveInterval(undefined);
    this._itemIndex.clear();
    this.clearIntervalViews();
  }

  /** Empties every {@link intervalViews} field, bypassing `commitInterval`/`dropInterval`. */
  protected clearIntervalViews() {
    this._pendingViewChangedIds.clear();
    const { logicalHead, logicalTail, anchoredHead } =
      this.intervalViews.getLatestValue();
    // Skip when all views are already empty: fresh `[]` refs would wake selectors for nothing.
    const alreadyEmpty =
      logicalHead.length === 0 && logicalTail.length === 0 && anchoredHead.length === 0;
    if (alreadyEmpty) return;
    this.intervalViews.partialNext({
      logicalHead: [],
      logicalTail: [],
      anchoredHead: [],
    });
  }

  /**
   * The fetching step of the query pipeline (see {@link executeQuery}): requests the page that
   * `params.queryShape` describes (`executeQuery` always prepares it, and a retry sends it again)
   * and returns the response. What the response carries besides the page is applied in the last
   * step ({@link applyQueryResponseRest}).
   */
  protected abstract fetchQueryResponse(params: PaginationQueryParams<Q>): Promise<R>;

  /**
   * The extracting step of the query pipeline (see {@link executeQuery}): the page in a response,
   * its items and cursors. A paginator whose response is the page returns it as it is.
   */
  protected abstract extractQueryPage(
    response: R,
    params: PaginationQueryParams<Q>,
  ): PaginationQueryReturnValue<T>;

  /**
   * The last step of the query pipeline (see {@link executeQuery}): applies what a response holds
   * besides its page, once the page is placed with `placeParams`. Runs once for every response that
   * arrived, also when placing its page failed or a reset made it ignored (see
   * {@link executeQuery}). Does nothing by default.
   */
  protected applyQueryResponseRest(
    _response: R,
    _placeParams: QueryPagePlacement<Q>,
  ): void {
    // a response is its page by default, with nothing else to apply
  }

  /**
   * Filters a fetched page's items before the page is placed, synchronously, as placing runs in a
   * single tick. Keeps every item by default; a paginator that drops some overrides it.
   */
  filterQueryResults(items: T[]): T[] {
    return items;
  }

  /** Subclasses must override it and return the query shape. */
  protected getNextQueryShape(
    _params: Pick<PaginationQueryParams<Q>, 'direction'> & { pageSize?: number } = {},
  ): Q {
    throw new Error('Paginator.getNextQueryShape() is not implemented');
  }

  /**
   * Filters that `matchesFilter` applies locally, not the ones sent to the server; a subclass whose
   * backend query is filtered builds those separately. `null`: no filters.
   */
  protected buildMatchFilters(): object | null {
    return null;
  }

  matchesFilter(item: T): boolean {
    const filters = this.buildMatchFilters();
    if (filters == null) return true;
    return itemMatchesFilter<T>(item, filters, {
      resolvers: this._filterFieldToDataResolvers,
    });
  }

  setFilterResolvers(resolvers: FieldToDataResolver<T>[]) {
    this._filterFieldToDataResolvers = resolvers;
  }

  /**
   * Adds rules ahead of the existing ones. The first rule that matches a field resolves it, so an
   * added rule takes precedence over a built-in one, including a catch-all.
   */
  addFilterResolvers(resolvers: FieldToDataResolver<T>[]) {
    this._filterFieldToDataResolvers = [
      ...resolvers,
      ...this._filterFieldToDataResolvers,
    ];
  }

  getItemId(item: T): string {
    return (item as { id: string }).id;
  }

  getItem(id: string | undefined): T | undefined {
    return typeof id === 'string' ? this._itemIndex?.get(id) : undefined;
  }

  /**
   * Whether live `state.items` publishes are throttled: `stateThrottleMs` is set, throttling is not
   * disabled (tests) and item order is not locked (its emit is not a re-projection).
   */
  protected get isStateThrottled(): boolean {
    return (
      isStateThrottlingEnabled() &&
      !!this._activeIntervalPublishThrottle &&
      !this.config.lockItemOrder
    );
  }

  protected get isActiveIntervalPublishSuspended(): boolean {
    return this._activeIntervalPublishSuspendDepth > 0;
  }

  /** Re-projects the items of the active interval; `undefined` when none is active. */
  private projectActiveInterval(): T[] | undefined {
    if (!this._activeIntervalId) return undefined;
    const active = this._itemIntervals.get(this._activeIntervalId);
    return active ? this.intervalToItems(active) : undefined;
  }

  /**
   * Publishes the active interval to `state`, re-projected at call time. Clears the shown interval
   * when the active interval is gone.
   */
  private flushActiveIntervalPublish(): void {
    const items = this.projectActiveInterval();
    if (items) {
      this.state.partialNext({ items, ...this.consumePendingPrunePaginationState() });
      return;
    }
    if ((this.state.getLatestValue().items?.length ?? 0) > 0) {
      this.state.partialNext({ items: [], ...this.consumePendingPrunePaginationState() });
    }
  }

  /**
   * Publishes the active interval's items with `state` and any pending prune changes, at once.
   * Inside a coalescing {@link batch}, call it after the batch's last interval change: the batch
   * then publishes nothing more.
   */
  protected publishActiveInterval(state: Partial<PaginatorState<T>> = {}) {
    this.state.partialNext({
      items: this.projectActiveInterval(),
      ...this.consumePendingPrunePaginationState(),
      ...state,
    });
  }

  /**
   * Schedules a throttled (leading and trailing) active-interval publish. Live mutations call it
   * instead of publishing inline when {@link isStateThrottled}. Repeated calls coalesce.
   */
  protected scheduleActiveIntervalPublish(): void {
    this._activeIntervalPublishThrottle?.throttledFn();
  }

  /**
   * Runs `fn` with active-interval publishes suspended and emits once on exit (a replace is
   * remove-then-insert, which would emit twice), unless the interval was published after its last
   * change. Only the outermost scope emits. `exit: 'auto'` rides the throttle when there is one,
   * `'sync'` always flushes ({@link batch}). Skipped for `lockItemOrder` lists, whose emit
   * republishes the last array and must not be re-derived from the interval.
   */
  protected withSingleActiveIntervalPublish(
    fn: () => void,
    { exit = 'auto' }: { exit?: 'auto' | 'sync' } = {},
  ): void {
    if (this.config.lockItemOrder) {
      fn();
      return;
    }
    const isOutermost = this._activeIntervalPublishSuspendDepth === 0;
    this._activeIntervalPublishSuspendDepth += 1;
    try {
      fn();
    } finally {
      this._activeIntervalPublishSuspendDepth -= 1;
    }
    const staleState = this._staleActiveIntervalState;
    if (!isOutermost || !staleState) return;
    this._staleActiveIntervalState = undefined;
    // the interval was published after its last change
    if (this.items !== staleState.items) return;
    if (exit === 'auto' && this.isStateThrottled) this.scheduleActiveIntervalPublish();
    else this.flushActiveIntervalPublish();
  }

  /** Immediately flushes the pending throttled active-interval and interval-view publishes. */
  protected flushPendingPublishes(): void {
    this._activeIntervalPublishThrottle?.flush();
    this._viewPublishThrottle?.flush();
  }

  /**
   * Whether pruning is on hold, e.g. while the user reads near the tail edge, where a prune drops
   * items. False: the configured cap always applies.
   */
  protected get isPruningSuspended(): boolean {
    return false;
  }

  /**
   * Whether the server knows `item`, so its ID is safe as a cursor. Prunes drop and anchor on such
   * items only. Subclasses holding locally-created items narrow it.
   */
  protected isPaginationAnchorable(item: T | undefined): boolean {
    return !!item;
  }

  /**
   * The interval cap, or `undefined` when unbounded. Clamped up to `pageSize`: a smaller cap would
   * prune each tailward page as it lands and `onEndReached` would refetch it in a loop.
   */
  protected get effectiveMaxLoadedItems(): number | undefined {
    const { maxLoadedItems, pageSize } = this.config;
    if (typeof maxLoadedItems !== 'number' || maxLoadedItems <= 0) return undefined;
    return Math.max(maxLoadedItems, pageSize);
  }

  /**
   * Drops the oldest items from `interval` until at most `maxLoadedItems` remain, releasing them
   * from the item index. Returns whether anything was pruned.
   *
   * Runs from `ingestItem` on the uncommitted interval copy, so the following `commitInterval` and
   * publish carry it (see {@link _prunedIntervalId}). No-op unless a cap is set, pruning is not
   * suspended ({@link isPruningSuspended}) and the interval is the anchored, active head interval
   * and over the cap. Assumes cursor pagination (`removeItem` is bypassed, so
   * {@link shrinkOffsetAfterRemoval} never runs). Items the server does not know
   * ({@link isPaginationAnchorable}) are skipped, so the interval may sit a few items above the cap.
   */
  protected pruneTailToLimit(interval: AnyInterval): boolean {
    const limit = this.effectiveMaxLoadedItems;
    if (typeof limit === 'undefined' || this.isPruningSuspended) return false;

    // Anchored intervals only: a logical interval has no pagination provenance, so pruned items
    // could not be refetched. Also narrows the type for the field reads below.
    if (isLogicalInterval(interval)) return false;

    if (
      !interval.isHead ||
      this._activeIntervalId !== interval.id ||
      interval.itemIds.length <= limit
    )
      return false;

    const ids = interval.itemIds;
    // The tail (oldest) edge is index 0 unless the interval stores IDs head-first.
    const tailEdgeIsFirst = !this.intervalItemIdsAreHeadFirst;
    const step = tailEdgeIsFirst ? 1 : -1;
    const dropped = new Set<string>();

    let remaining = ids.length - limit;
    for (
      let i = tailEdgeIsFirst ? 0 : ids.length - 1;
      remaining > 0 && i >= 0 && i < ids.length;
      i += step
    ) {
      const id = ids[i];
      const item = this._itemIndex.get(id);
      if (item && !this.isPaginationAnchorable(item)) continue;
      dropped.add(id);
      remaining -= 1;
    }

    if (!dropped.size) return false;

    // Rebuild rather than splice: skipped local items leave the dropped IDs non-contiguous.
    interval.itemIds = ids.filter((id) => !dropped.has(id));

    // One transaction so sibling holders re-project once. `remove` releases only this paginator's
    // reference: content still held elsewhere survives.
    this._itemIndex.batch(() => {
      for (const id of dropped) this._itemIndex.remove(id);
    });

    // Older items exist on the server again: re-open the tail edge, even if the interval had reached
    // it (a stale `isTail` would also mislead interval merging).
    interval.isTail = false;
    interval.hasMoreTail = true;

    // Only the ID is recorded: the `state` fields are derived at publish time.
    this._prunedIntervalId = interval.id;

    return true;
  }

  /**
   * The interval's outermost items the server knows about (see {@link isPaginationAnchorable}), at
   * its head and tail; `undefined` where it holds none. Items the server never saw do not count:
   * they cannot continue its pagination as a cursor, nor be reached by a page the server returns.
   */
  protected getServerKnownEdges(interval: AnyInterval): {
    head: T | undefined;
    tail: T | undefined;
  } {
    const items = interval.itemIds.map((id) => this._itemIndex.get(id));
    const known = items.filter((item): item is T => this.isPaginationAnchorable(item));
    return this.getPagePaginationEdges(known);
  }

  /** Keeps the `items` that are members of `interval`, in order. */
  private retainIntervalMembers(items: T[], interval: AnyInterval): T[] {
    const members = new Set(interval.itemIds);
    return items.filter((item) => members.has(this.getItemId(item)));
  }

  /**
   * Returns the `state` pagination fields a prune moved, derived from the committed active interval
   * at call time, and clears the pending prune. Publishes of the active interval spread it in. Only
   * changed fields are returned, so an unchanged `cursor` keeps its identity. Left alone: another
   * interval than the pruned one, `cursor.headward` (a `deriveCursor` verdict survives), and a null
   * tail edge (every item is locally created: `null` would read as exhausted, so the cursor stays).
   */
  private consumePendingPrunePaginationState(): Partial<PaginatorState<T>> {
    const prunedIntervalId = this._prunedIntervalId;
    if (!prunedIntervalId) return {};
    this._prunedIntervalId = undefined;

    if (this._activeIntervalId !== prunedIntervalId) return {};

    const active = this._itemIntervals.get(prunedIntervalId);
    if (!active || isLogicalInterval(active)) return {};

    const current = this.state.getLatestValue();
    const next: Partial<PaginatorState<T>> = {};

    // Read from the interval, not the prune's `true`: this publish can be a throttle interval late
    // and a `toTail()` in between may have loaded the rest of the history.
    if (current.hasMoreTail !== active.hasMoreTail) next.hasMoreTail = active.hasMoreTail;

    if (this.isCursorPagination) {
      const { tail } = this.getServerKnownEdges(active);
      const tailward = tail ? this.getItemId(tail) : null;
      if (tailward !== null && current.cursor?.tailward !== tailward) {
        next.cursor = { headward: current.cursor?.headward, tailward };
      }
    }

    return next;
  }

  /** {@link _viewPublishThrottle} boundary: applies the buffered interval-view changes. */
  private flushIntervalViewPublish(): void {
    if (!this._pendingViewChangedIds.size) return;
    this.refreshIntervalViewsForChangedIds(this._pendingViewChangedIds);
    this._pendingViewChangedIds.clear();
  }

  /**
   * Refreshes the tracked {@link intervalViews} fields holding one of `changedIds`. A sibling
   * holder writing through the shared item store swaps the item objects the views reference, and
   * only this paginator's own ingest/remove republishes them. Immediate unless throttled, then from
   * {@link flushIntervalViewPublish}.
   */
  private refreshIntervalViewsForChangedIds(changedIds: ReadonlySet<string>): void {
    const head = this.liveHeadLogical;
    if (head && this.intervalHoldsAnyChangedId(head, changedIds)) {
      this.intervalViews.partialNext({ logicalHead: this.intervalToItems(head) });
    }
    const tail = this.liveTailLogical;
    if (tail && this.intervalHoldsAnyChangedId(tail, changedIds)) {
      this.intervalViews.partialNext({ logicalTail: this.intervalToItems(tail) });
    }
    let anchored: Interval | undefined;
    for (const itv of this._itemIntervals.values()) {
      if (!isLogicalInterval(itv) && itv.isHead) {
        anchored = itv;
        break;
      }
    }
    if (anchored && this.intervalHoldsAnyChangedId(anchored, changedIds)) {
      this.publishAsAnchoredHead(anchored);
    }
  }

  private intervalHoldsAnyChangedId(
    interval: AnyInterval,
    changedIds: ReadonlySet<string>,
  ): boolean {
    for (const id of interval.itemIds) if (changedIds.has(id)) return true;
    return false;
  }

  /**
   * Reconciles the active interval and interval views after another holder swapped the shared item
   * objects they reference: refreshes views holding a changed ID and re-projects (or slot-swaps) the
   * active interval, coalesced through the publish throttles when throttling is on.
   */
  protected reconcileChangedIds(changedIds: ReadonlySet<string>): void {
    // Views refresh independently of the active interval (they can hold IDs it does not). Throttled:
    // buffer the IDs so refreshes coalesce.
    if (this.isStateThrottled) {
      for (const id of changedIds) this._pendingViewChangedIds.add(id);
      this._viewPublishThrottle?.throttledFn();
    } else {
      this.refreshIntervalViewsForChangedIds(changedIds);
    }

    if (!this._activeIntervalId) return;
    const activeInterval = this._itemIntervals.get(this._activeIntervalId);
    if (!activeInterval) return;

    // Throttled: `this.items` lags the intervals, so no slot swap. Schedule a re-projection, but
    // only if something changed (a sibling may have written the object the interval already shows).
    if (this.isStateThrottled) {
      const currentItems = this.items;
      if (!currentItems || currentItems.length !== activeInterval.itemIds.length) {
        // Positions only line up when the lengths match: gate on membership alone.
        if (this.intervalHoldsAnyChangedId(activeInterval, changedIds)) {
          this.scheduleActiveIntervalPublish();
        }
        return;
      }
      for (let i = 0; i < currentItems.length; i++) {
        const id = this.getItemId(currentItems[i]);
        if (!changedIds.has(id)) continue;
        const updated = this._itemIndex.get(id);
        if (!updated || updated !== currentItems[i]) {
          this.scheduleActiveIntervalPublish();
          return;
        }
      }
      return;
    }

    // Fast path: an in-place update keeps membership and order, so when the interval lines up with
    // the interval, swap only the changed slots (unchanged item references survive). Skipped when a
    // boost is active: it can reorder the interval, which the full projection below applies.
    const currentItems = this.items;
    this.clearExpiredBoosts();
    if (
      currentItems &&
      currentItems.length === activeInterval.itemIds.length &&
      (this.config.lockItemOrder || this.boosts.size === 0)
    ) {
      let next: T[] | undefined;
      let needsFullProjection = false;
      for (let i = 0; i < currentItems.length; i++) {
        const id = this.getItemId(currentItems[i]);
        if (!changedIds.has(id)) continue;
        const updated = this._itemIndex.get(id);
        if (!updated) {
          // The ID left the store (a removal): resync via a full projection.
          needsFullProjection = true;
          break;
        }
        if (updated === currentItems[i]) continue;
        if (!next) next = currentItems.slice();
        next[i] = updated;
      }
      if (!needsFullProjection) {
        if (next) this.state.partialNext({ items: next });
        return;
      }
    }

    // Fallback (membership or order drifted, no interval to patch, or a boost is active): re-project
    // only if a changed ID is in the active interval.
    if (this.intervalHoldsAnyChangedId(activeInterval, changedIds)) {
      this.state.partialNext({ items: this.intervalToItems(activeInterval) });
    }
  }

  protected clearExpiredBoosts(now = Date.now()) {
    for (const [id, b] of this.boosts) if (now > b.until) this.boosts.delete(id);
    this._maxBoostSeq = Math.max(
      ...Array.from(this.boosts.values()).map((boost) => boost.seq),
      0,
    );
  }

  /** Boosted items first (higher `seq` first), then `itemOrderComparator`. */
  protected boostComparator = (a: T, b: T): number => {
    const now = Date.now();
    this.clearExpiredBoosts(now);

    const idA = this.getItemId(a);
    const idB = this.getItemId(b);
    const boostA = this.getBoost(idA);
    const boostB = this.getBoost(idB);

    const aIsBoosted = !!(boostA && now <= boostA.until);
    const bIsBoosted = !!(boostB && now <= boostB.until);

    if (aIsBoosted && !bIsBoosted) return -1;
    if (!aIsBoosted && bIsBoosted) return 1;

    if (aIsBoosted && bIsBoosted) {
      const seqDistance = (boostB.seq ?? 0) - (boostA.seq ?? 0);
      if (seqDistance !== 0) return seqDistance > 0 ? 1 : -1;
    }
    return this.itemOrderComparator(a, b);
  };

  /**
   * Raises the item's priority in `effectiveComparator`. Affects position inside an interval, not
   * interval boundaries.
   *
   * @param itemId - ID of the item to boost.
   * @param opts - Boost options: `until` (or `ttlMs` from now) sets the expiry and `seq` orders
   *   concurrent boosts. Expiry defaults to 15s from now; `seq` defaults to 0.
   */
  boost(itemId: string, opts?: { ttlMs?: number; until?: number; seq?: number }) {
    const now = Date.now();
    const until = opts?.until ?? (opts?.ttlMs != null ? now + opts.ttlMs : now + 15000);

    if (typeof opts?.seq === 'number' && opts.seq > this._maxBoostSeq) {
      this._maxBoostSeq = opts.seq;
    }

    const seq = opts?.seq ?? 0;
    this.boosts.set(itemId, { until, seq });
  }

  getBoost(id: string) {
    return this.boosts.get(id);
  }

  removeBoost(id: string) {
    this.boosts.delete(id);
    this._maxBoostSeq = Math.max(
      ...Array.from(this.boosts.values()).map((boost) => boost.seq),
      0,
    );
  }

  isBoosted(id: string) {
    const boost = this.getBoost(id);
    return !!(boost && Date.now() <= boost.until);
  }

  generateIntervalId(_page: (T | string)[]): string {
    return `interval-${generateUUIDv4()}`;
  }

  intervalToItems(interval: Interval | LogicalInterval): T[] {
    const items = interval.itemIds
      .map((id) => this._itemIndex?.get(id))
      .filter((item): item is T => !!item);

    // A locked order ignores boosts.
    if (this.config.lockItemOrder) {
      return items;
    }

    // `itemIds` are already in item order: only an active boost can reorder, so skip the re-sort
    // otherwise.
    this.clearExpiredBoosts();
    if (this.boosts.size === 0) {
      return items;
    }

    return items.sort(this.effectiveComparator.bind(this));
  }

  makeInterval({ page, isHead, isTail }: MakeIntervalParams<T>): Interval {
    const sorted = [...page].sort((a, b) => this.itemOrderComparator(a, b));
    return {
      id: this.generateIntervalId(page),
      // A known global head/tail has no more data that way, otherwise assume more until a query
      // proves not.
      hasMoreHead: isHead ? false : true,
      hasMoreTail: isTail ? false : true,
      itemIds: sorted.map(this.getItemId.bind(this)),
      isHead: !!isHead,
      isTail: !!isTail,
    };
  }

  /**
   * The cursor continuing `interval` where it has more items (by default, per its own flags), at
   * its outermost items the server knows about (see {@link getServerKnownEdges}).
   */
  protected getCursorFromInterval(
    interval: Interval,
    { hasMoreHead, hasMoreTail }: PaginationFlags = interval,
  ): PaginatorCursor {
    const { head, tail } = this.getServerKnownEdges(interval);
    return {
      headward: hasMoreHead && head ? this.getItemId(head) : null,
      tailward: hasMoreTail && tail ? this.getItemId(tail) : null,
    };
  }

  isActiveInterval(interval: AnyInterval): boolean {
    return this._activeIntervalId === interval.id;
  }

  /** Whether the active (shown) interval is the loaded one reaching the head of the dataset. */
  get isActiveIntervalAtHead(): boolean {
    const head = this.getHeadIntervalFromSortedIntervals(this.itemIntervals);
    return (
      !!head &&
      !isLogicalInterval(head) &&
      !!(head as Interval).isHead &&
      this.isActiveInterval(head)
    );
  }

  /**
   * Claims the active interval for a call that decides it, and returns the claim; a query claims
   * it as `claimsActiveInterval` says (see {@link decidesActiveInterval}). The latest claim wins: a
   * page arriving after a later claim is only stored.
   */
  protected claimActiveInterval(): number {
    this._activeIntervalClaimCount += 1;
    return this._activeIntervalClaimCount;
  }

  /** Whether no claim on the active interval followed `claim` (see {@link claimActiveInterval}). */
  protected isLatestActiveIntervalClaim(claim: number): boolean {
    return claim === this._activeIntervalClaimCount;
  }

  setActiveInterval(interval: AnyInterval | undefined, opts?: { updateState?: boolean }) {
    this._activeIntervalId = interval?.id;

    // Activating an anchored interval immediately reflects its pagination flags in `state`. Callers
    // inside a transactional `state.next()` pass `{ updateState: false }` and project the flags
    // themselves.
    if (opts?.updateState === false) return;
    if (!interval || isLogicalInterval(interval)) return;

    this.state.partialNext({
      items: this.intervalToItems(interval),
      hasMoreHead: interval.hasMoreHead,
      hasMoreTail: interval.hasMoreTail,
    });
  }

  protected getIntervalSortBounds(
    interval: Interval | LogicalInterval,
  ): IntervalSortBounds<T> | null {
    const ids = interval.itemIds;
    if (!this._itemIndex || ids.length === 0) return null;
    const start = this._itemIndex?.get?.(ids[0]);
    const end = this._itemIndex?.get?.(ids[ids.length - 1]);
    return { start, end } as IntervalSortBounds<T>;
  }

  /**
   * The items at the head and tail edges of a page given in item order (`sortComparator` order), as
   * {@link getIntervalPaginationEdges} gives them for an interval. Both `undefined` for an empty page.
   */
  protected getPagePaginationEdges(page: T[]): {
    head: T | undefined;
    tail: T | undefined;
  } {
    const [first, last] = [page[0], page[page.length - 1]];
    return this.intervalItemIdsAreHeadFirst
      ? { head: first, tail: last }
      : { head: last, tail: first };
  }

  /**
   * Pagination head/tail edges of an interval, taken from its sort bounds.
   * `intervalItemIdsAreHeadFirst` decides which bound is the head: where new items appear, not
   * necessarily the min under `itemOrderComparator`.
   */
  protected getIntervalPaginationEdges(
    interval: Interval | LogicalInterval,
  ): IntervalPaginationEdges<T> | null {
    const bounds = this.getIntervalSortBounds(interval);
    if (!bounds) return null;
    return this.intervalItemIdsAreHeadFirst
      ? { head: bounds.start, tail: bounds.end }
      : { head: bounds.end, tail: bounds.start };
  }

  protected compareIntervalHeadEdges(a: T, b: T): number {
    const cmp = this.itemOrderComparator(a, b);
    return this.intervalSortDirection === 'asc' ? cmp : -cmp;
  }

  protected aIsMoreHeadwardThanB(a: T, b: T): boolean {
    return this.intervalItemIdsAreHeadFirst
      ? this.itemOrderComparator(a, b) === ComparisonResult.A_PRECEDES_B
      : this.itemOrderComparator(b, a) === ComparisonResult.A_PRECEDES_B;
  }

  protected aIsMoreTailwardThanB(a: T, b: T): boolean {
    return this.intervalItemIdsAreHeadFirst
      ? this.itemOrderComparator(b, a) === ComparisonResult.A_PRECEDES_B
      : this.itemOrderComparator(a, b) === ComparisonResult.A_PRECEDES_B;
  }

  protected getHeadIntervalFromSortedIntervals(
    intervals: AnyInterval[],
  ): AnyInterval | undefined {
    if (intervals.length === 0) return undefined;
    if (intervals.length === 1) return intervals[0];

    const headIsLowerSortValue = this.intervalItemIdsAreHeadFirst;
    const intervalsSortedAsc = this.intervalSortDirection === 'asc';

    const headIndex =
      headIsLowerSortValue === intervalsSortedAsc ? 0 : intervals.length - 1;
    return intervals[headIndex];
  }

  protected getTailIntervalFromSortedIntervals(
    intervals: AnyInterval[],
  ): AnyInterval | undefined {
    if (intervals.length === 0) return undefined;
    if (intervals.length === 1) return intervals[0];

    const headIsLowerSortValue = this.intervalItemIdsAreHeadFirst;
    const intervalsSortedAsc = this.intervalSortDirection === 'asc';

    const tailIndex =
      headIsLowerSortValue === intervalsSortedAsc ? intervals.length - 1 : 0;
    return intervals[tailIndex];
  }

  protected sortIntervals<I extends AnyInterval>(intervals: I[]): I[] {
    const intervalsCopy = [...intervals];
    intervalsCopy.sort(this.intervalComparator.bind(this));
    return intervalsCopy;
  }

  protected setIntervals(intervals: AnyInterval[]) {
    this._itemIntervals = new Map(intervals.map((i) => [i.id, i]));
  }

  /**
   * The span pages and items are matched against: from the interval's outermost items the server
   * knows about (see {@link isPaginationAnchorable}), or its sort bounds when it holds none. An
   * item the server never saw does not stretch it, as its sort key may come from the client.
   */
  protected getIntervalSpan(interval: AnyInterval): IntervalSortBounds<T> | null {
    const ids = interval.itemIds;
    const knownItemAt = (index: number) => {
      const item = this._itemIndex.get(ids[index]);
      return this.isPaginationAnchorable(item) ? item : undefined;
    };
    let start: T | undefined;
    let end: T | undefined;
    for (let index = 0; index < ids.length && !start; index++) start = knownItemAt(index);
    for (let index = ids.length - 1; index >= 0 && !end; index--)
      end = knownItemAt(index);
    return start && end ? { start, end } : this.getIntervalSortBounds(interval);
  }

  /** The head and tail edges of the interval's span (see {@link getIntervalSpan}). */
  private getIntervalSpanEdges(interval: AnyInterval): IntervalPaginationEdges<T> | null {
    const span = this.getIntervalSpan(interval);
    if (!span) return null;
    return this.intervalItemIdsAreHeadFirst
      ? { head: span.start, tail: span.end }
      : { head: span.end, tail: span.start };
  }

  protected intervalsStrictlyOverlap(a: AnyInterval, b: AnyInterval): boolean {
    const aBounds = this.getIntervalSpan(a);
    const bBounds = this.getIntervalSpan(b);
    if (!aBounds || !bBounds) return false;
    return (
      this.itemOrderComparator(aBounds.start, bBounds.end) <= 0 &&
      this.itemOrderComparator(bBounds.start, aBounds.end) <= 0
    );
  }

  /**
   * Whether intervals A and B should be merged: they strictly overlap in `itemOrderComparator` order
   * (`A.min <= B.max && B.min <= A.max`) or, under policy 'auto' only, one is marked
   * `isHead`/`isTail` and the other extends beyond its pagination head/tail edge.
   */
  protected intervalsOverlap(
    a: AnyInterval,
    b: AnyInterval,
    policy: IntervalMergePolicy = 'auto',
  ): boolean {
    const aBounds = this.getIntervalSpan(a);
    const bBounds = this.getIntervalSpan(b);
    if (!aBounds || !bBounds) return false;

    if (
      this.itemOrderComparator(aBounds.start, bBounds.end) <= 0 &&
      this.itemOrderComparator(bBounds.start, aBounds.end) <= 0
    )
      return true;

    if (policy === 'strict-overlap-only') return false;

    const aIsHead = (a as Interval).isHead;
    const bIsHead = (b as Interval).isHead;
    const aIsTail = (a as Interval).isTail;
    const bIsTail = (b as Interval).isTail;

    const aEdges = this.getIntervalSpanEdges(a);
    const bEdges = this.getIntervalSpanEdges(b);
    if (!aEdges || !bEdges) return false;

    if (bIsHead && this.aIsMoreHeadwardThanB(aEdges.head, bEdges.head)) return true;
    if (aIsHead && this.aIsMoreHeadwardThanB(bEdges.head, aEdges.head)) return true;
    if (bIsTail && this.aIsMoreTailwardThanB(aEdges.tail, bEdges.tail)) return true;
    if (aIsTail && this.aIsMoreTailwardThanB(bEdges.tail, aEdges.tail)) return true;

    return false;
  }

  /**
   * Whether `item` belongs in `interval`: within its span (see {@link getIntervalSpan}), or beyond
   * the edge of a head or tail interval. An item the server never saw stays in the interval holding
   * it, so updating it does not move it.
   */
  protected belongsToInterval(item: T, interval: AnyInterval): boolean {
    if (
      !this.isPaginationAnchorable(item) &&
      interval.itemIds.includes(this.getItemId(item))
    )
      return true;
    const span = this.getIntervalSpan(interval);
    if (!span) return false;
    const { start, end } = span;
    if (
      this.itemOrderComparator(start, item) <= 0 &&
      this.itemOrderComparator(item, end) <= 0
    )
      return true;

    const edges = this.getIntervalSpanEdges(interval);
    if (!edges) return false;

    // Items beyond the edge of a head/tail page belong to it.
    if ((interval as Interval).isHead && this.aIsMoreHeadwardThanB(item, edges.head))
      return true;

    return (interval as Interval).isTail && this.aIsMoreTailwardThanB(item, edges.tail);
  }

  protected mergeTwoAnchoredIntervals(
    preceding: Interval,
    following: Interval,
  ): Interval {
    const mergeIds = (a: string[], b: string[]): string[] => {
      const itemIndex = this._itemIndex;
      if (!itemIndex) return a;

      const seen = new Set<string>();
      const merged: T[] = [];
      const mergedIds: string[] = [];

      const pushId = (id: string) => {
        if (seen.has(id)) return;
        const item = itemIndex.get(id);
        if (!item) return;
        seen.add(id);
        const { insertionIndex } = binarySearch({
          needle: item,
          length: merged.length,
          getItemAt: (index: number) => merged[index],
          itemIdentityEquals: (item1, item2) =>
            this.getItemId(item1) === this.getItemId(item2),
          // Inter-interval operations use the base comparator.
          compare: this.itemOrderComparator.bind(this),
        });
        if (insertionIndex > -1) {
          merged.splice(insertionIndex, 0, item);
          mergedIds.splice(insertionIndex, 0, this.getItemId(item));
        }
      };

      a.forEach(pushId);
      b.forEach(pushId);

      return mergedIds;
    };

    const mergedItemIds = mergeIds(preceding.itemIds, following.itemIds);

    const precedingEdges = this.getIntervalPaginationEdges(preceding);
    const followingEdges = this.getIntervalPaginationEdges(following);

    const isHead = preceding.isHead || following.isHead;
    const isTail = preceding.isTail || following.isTail;

    // Conservative default: "no more" in either interval stays "no more".
    let hasMoreHead = preceding.hasMoreHead && following.hasMoreHead;
    let hasMoreTail = preceding.hasMoreTail && following.hasMoreTail;

    if (precedingEdges && followingEdges) {
      const headMost = this.aIsMoreHeadwardThanB(precedingEdges.head, followingEdges.head)
        ? preceding
        : following;
      const tailMost = this.aIsMoreTailwardThanB(precedingEdges.tail, followingEdges.tail)
        ? preceding
        : following;

      hasMoreHead = headMost.hasMoreHead;
      hasMoreTail = tailMost.hasMoreTail;
    }

    return {
      ...preceding,
      itemIds: mergedItemIds,
      // Boundary intervals stay boundaries even when forced merges shift their edge.
      hasMoreHead: isHead ? false : hasMoreHead,
      hasMoreTail: isTail ? false : hasMoreTail,
      isHead,
      isTail,
    };
  }

  /** Merges anchored intervals; `null` when there are none. */
  protected mergeAnchoredIntervals(
    intervals: Interval[],
    baseInterval?: Interval,
  ): Interval | null {
    if (intervals.length === 0) return null;

    const intervalsCopy = this.sortIntervals(intervals);

    let acc = cloneInterval(baseInterval ?? intervalsCopy[0]);
    for (let i = baseInterval ? 0 : 1; i < intervalsCopy.length; i++) {
      const next = intervalsCopy[i];
      acc = this.mergeTwoAnchoredIntervals(acc, next);
    }

    return acc;
  }

  protected locateIntervalIndex(interval: Interval): number {
    const intervals = this.itemIntervals.filter(
      (i) => !isLogicalInterval(i),
    ) as Interval[];
    if (intervals.length === 0) return -1;
    if (intervals.length === 1) return interval.id === intervals[0].id ? 0 : -1;

    return binarySearch({
      needle: interval,
      length: intervals.length,
      // eslint-disable-next-line
      getItemAt: (index: number) => {
        return intervals[index];
      },
      itemIdentityEquals: (item1, item2) => item1.id === item2.id,
      compare: this.intervalComparator.bind(this),
      plateauScan: true,
    }).currentIndex;
  }
  protected locateByItemInInterval({
    item,
    interval,
    plateauScan = true,
  }: {
    item: T;
    interval: Interval | LogicalInterval;
    /** Walk the interval for an item the binary search missed. Off when it cannot be there. */
    plateauScan?: boolean;
  }): ItemLocation | null {
    const ids = interval.itemIds;

    return binarySearch({
      needle: item,
      length: ids.length,
      getItemAt: (index: number) => this.getItem(ids[index]),
      itemIdentityEquals: (item1, item2) =>
        this.getItemId(item1) === this.getItemId(item2),
      // Interval items are not sorted by `effectiveComparator`.
      compare: this.itemOrderComparator.bind(this),
      plateauScan,
    });
  }

  protected locateIntervalForItem(item: T): AnyInterval | undefined {
    if (this._itemIntervals.size === 0) return undefined;

    for (const itv of this.itemIntervals) {
      if (this.belongsToInterval(item, itv)) {
        return itv;
      }
    }
    return undefined;
  }

  /** The interval whose `itemIds` lists this ID, regardless of where the item sorts. */
  protected findIntervalHoldingItem(item: T): AnyInterval | undefined {
    const id = this.getItemId(item);
    for (const interval of this.itemIntervals) {
      if (interval.itemIds.includes(id)) return interval;
    }
    return undefined;
  }

  protected locateByItemInIntervals(item: T): ItemCoordinates['interval'] | undefined {
    const locateIn = (interval: AnyInterval | undefined, plateauScan?: boolean) => {
      const location =
        interval && this.locateByItemInInterval({ item, interval, plateauScan });
      return interval && location ? { interval, ...location } : undefined;
    };
    const boundsInterval = this.locateIntervalForItem(item);
    // Not held by this list, so in no interval: locate where it would go.
    if (!this._itemIndex.has(this.getItemId(item)))
      return locateIn(boundsInterval, false);
    // Held and unmoved: its sort value points at the interval, no scan needed.
    const inBounds = locateIn(boundsInterval);
    if (inBounds && inBounds.currentIndex > -1) return inBounds;
    // Held but moved: scan all intervals for it.
    const holdingInterval = this.findIntervalHoldingItem(item);
    return holdingInterval ? locateIn(holdingInterval) : inBounds;
  }

  /** Position of the item in `state.items` and its insertion index under `effectiveComparator`. */
  protected locateItemInState(item: T): ItemLocation | null {
    const items = [...(this.items ?? [])];

    return binarySearch({
      needle: item,
      length: items.length,
      getItemAt: (index: number) => items[index],
      itemIdentityEquals: (item1, item2) =>
        this.getItemId(item1) === this.getItemId(item2),
      compare: this.effectiveComparator.bind(this),
      plateauScan: true,
    });
  }

  locateByItem = (item: T): ItemCoordinates => {
    const result: ItemCoordinates = {};

    const stateLoc = this.locateItemInState(item);
    if (stateLoc) {
      result.state = stateLoc;
    }

    const intervalLoc = this.locateByItemInIntervals(item);
    if (intervalLoc) {
      result.interval = intervalLoc;
    }

    return result;
  };

  protected removeItemIdFromInterval({
    interval,
    ...itemLocation
  }: ItemIntervalCoordinates): ItemIntervalCoordinates {
    if (
      itemLocation.currentIndex >= 0 &&
      itemLocation.currentIndex === itemLocation.insertionIndex
    )
      return { interval, ...itemLocation };

    const itemIds = [...interval.itemIds];

    // `insertionIndex` was computed with the item still in the array: shift it when removing before
    // it.
    let insertionIndex = itemLocation.insertionIndex;
    if (
      itemLocation.currentIndex >= 0 &&
      itemLocation.insertionIndex > itemLocation.currentIndex
    ) {
      insertionIndex--;
    }

    if (itemLocation.currentIndex >= 0) {
      itemIds.splice(itemLocation.currentIndex, 1);
    }
    return {
      interval: { ...interval, itemIds },
      currentIndex: itemLocation.currentIndex,
      insertionIndex,
    };
  }

  /** Inserts the item ID at its sorted position; no-op when none can be determined. */
  protected insertItemIdIntoInterval<I extends Interval | LogicalInterval>(
    interval: I,
    item: T,
  ): I {
    const itemLocation = this.locateByItemInInterval({ item, interval });
    let insertionIndex = itemLocation?.insertionIndex;
    let itemIds = [...interval.itemIds];

    if (itemLocation && itemLocation.insertionIndex > -1) {
      const removal = this.removeItemIdFromInterval({ interval, ...itemLocation });
      insertionIndex = removal.insertionIndex;
      itemIds = removal.interval.itemIds;
    }

    const id = this.getItemId(item);

    if (typeof insertionIndex !== 'undefined' && insertionIndex > -1) {
      itemIds.splice(insertionIndex, 0, id);
    }

    return {
      ...interval,
      itemIds,
    };
  }

  /**
   * Re-evaluates what the logical (live head/tail) intervals hold against a freshly ingested page
   * and returns the resulting anchored interval. Live updates park items there before any page
   * exists; once a page covers one, leaving it gives the same ID two homes (a duplicated row).
   * Unlike the `ingestPage` merge, whose heuristics fire only sometimes, this pass is unconditional
   * and idempotent.
   */
  protected reconcileLogicalIntervalsAgainst(anchored: Interval): Interval {
    let merged = anchored;

    for (const logical of [this.liveHeadLogical, this.liveTailLogical]) {
      if (!logical?.itemIds.length) continue;

      const { mergedAnchored, remainingLogical } = this.mergeItemsFromLogicalInterval(
        logical,
        merged,
      );
      merged = mergedAnchored;

      if (!remainingLogical) {
        this.dropInterval(logical.id);
        continue;
      }
      if (remainingLogical.itemIds.length !== logical.itemIds.length) {
        this.commitInterval(remainingLogical);
      }
      this.moveMisfiledItemsToOppositeSide(remainingLogical, merged);
    }

    return merged;
  }

  /**
   * Moves items the loaded interval proves are parked on the wrong side: an item in the live head
   * that sorts past the tail edge of everything loaded belongs to the live tail, and vice versa.
   * Compared against the outermost anchored interval, not the page just ingested: an item between
   * two loaded pages is a gap item and stays.
   */
  protected moveMisfiledItemsToOppositeSide(
    logical: LogicalInterval,
    ingested: Interval,
  ) {
    const isHeadSide = isLiveHeadInterval(logical);
    const anchoredIntervals = this.sortIntervals([
      ...this.itemIntervals.filter(
        (itv) => !isLogicalInterval(itv) && itv.id !== ingested.id,
      ),
      ingested,
    ]) as Interval[];
    const outermost = isHeadSide
      ? this.getTailIntervalFromSortedIntervals(anchoredIntervals)
      : this.getHeadIntervalFromSortedIntervals(anchoredIntervals);
    const edges = outermost ? this.getIntervalPaginationEdges(outermost) : null;
    if (!edges) return;

    const stayIds: string[] = [];
    const movedIds: string[] = [];
    for (const id of logical.itemIds) {
      const item = this.getItem(id);
      const isBeyondOutermostEdge =
        !!item &&
        (isHeadSide
          ? this.aIsMoreTailwardThanB(item, edges.tail)
          : this.aIsMoreHeadwardThanB(item, edges.head));
      (isBeyondOutermostEdge ? movedIds : stayIds).push(id);
    }
    if (!movedIds.length) return;

    const oppositeId = isHeadSide ? LOGICAL_TAIL_INTERVAL_ID : LOGICAL_HEAD_INTERVAL_ID;
    let opposite: LogicalInterval = (isHeadSide
      ? this.liveTailLogical
      : this.liveHeadLogical) ?? { id: oppositeId, itemIds: [] };
    for (const id of movedIds) {
      const item = this.getItem(id);
      opposite = item
        ? this.insertItemIdIntoInterval(opposite, item)
        : { ...opposite, itemIds: [...opposite.itemIds, id] };
    }

    this.commitInterval(opposite);
    if (stayIds.length) this.commitInterval({ ...logical, itemIds: stayIds });
    else this.dropInterval(logical.id);
  }

  /** Merges the logical interval's items that belong to `anchored` into it; the rest stay. */
  protected mergeItemsFromLogicalInterval(
    logical: LogicalInterval,
    anchored: Interval,
  ): { mergedAnchored: Interval; remainingLogical: LogicalInterval | null } {
    const mergeIds: string[] = [];
    const keepIds: string[] = [];

    for (const id of logical.itemIds) {
      const item = this.getItem(id);
      if (!item) {
        keepIds.push(id);
        continue;
      }

      if (this.belongsToInterval(item, anchored)) mergeIds.push(id);
      else keepIds.push(id);
    }

    let merged = anchored;
    for (const id of mergeIds) {
      const item = this.getItem(id);
      if (!item) continue;
      merged = this.insertItemIdIntoInterval(merged, item);
    }

    return {
      mergedAnchored: merged,
      remainingLogical: keepIds.length > 0 ? { ...logical, itemIds: keepIds } : null,
    };
  }

  /**
   * Merges the anchored intervals and folds in the logical head/tail items that belong to the
   * result. Returns the merged interval (`null` if none) and the possibly reduced logical
   * intervals.
   */
  protected mergeIntervals(
    intervals: AnyInterval[],
    baseInterval?: Interval,
  ): MergeIntervalsResult {
    let logicalHead: LogicalInterval | null = null;
    let logicalTail: LogicalInterval | null = null;

    if (intervals.length <= 1 && !baseInterval)
      return { logicalHead, merged: null, logicalTail };

    const anchored: Interval[] = [];

    for (const itv of intervals) {
      if (isLiveHeadInterval(itv)) logicalHead = itv;
      else if (isLiveTailInterval(itv)) logicalTail = itv;
      else anchored.push(itv);
    }

    if (anchored.length === 0 && logicalHead && logicalTail) {
      return { logicalHead, merged: null, logicalTail };
    }

    const mergedAnchored = this.mergeAnchoredIntervals(anchored, baseInterval);

    if (!mergedAnchored) {
      return { logicalHead, merged: null, logicalTail };
    }

    let merged = mergedAnchored;

    if (logicalHead) {
      const { mergedAnchored, remainingLogical } = this.mergeItemsFromLogicalInterval(
        logicalHead,
        merged,
      );
      merged = mergedAnchored;
      logicalHead = remainingLogical;
    }

    if (logicalTail) {
      const { mergedAnchored, remainingLogical } = this.mergeItemsFromLogicalInterval(
        logicalTail,
        merged,
      );
      merged = mergedAnchored;
      logicalTail = remainingLogical;
    }

    return { logicalHead, merged, logicalTail };
  }

  /** Ingests the page into intervals; returns the resulting anchored interval (`null` if empty). */
  ingestPage({
    page,
    policy = 'auto',
    isHead,
    isTail,
    targetIntervalId,
    setActive,
  }: {
    page: T[];
    /**
     * 'auto' merges overlapping intervals. 'strict-overlap-only' merges only strictly overlapping
     * ones, e.g. when jumping to a specific item. Defaults to 'auto'.
     */
    policy?: IntervalMergePolicy;
    isHead?: boolean;
    isTail?: boolean;
    targetIntervalId?: string;
    setActive?: boolean;
  }): Interval | null {
    if (!page?.length) return null;

    const pageInterval = this.makeInterval({
      page,
      isHead,
      isTail,
    });

    // One flush for the whole page: subscribing paginators wake once, not per item.
    this._itemIndex.batch(() => {
      for (const item of page) {
        this._itemIndex.setOne(item);
      }
    });

    const targetInterval = targetIntervalId
      ? this._itemIntervals.get(targetIntervalId)
      : undefined;

    // Base interval, in order of preference: an anchored target interval, an overlapping active
    // anchored interval, the single overlapping anchored interval.
    let baseInterval: Interval | undefined;

    const overlappingAnchored: Interval[] = [];
    const overlappingLogical: LogicalInterval[] = [];
    for (const itv of this.itemIntervals) {
      // The target interval is the base.
      if (targetInterval?.id === itv.id) continue;
      if (this.intervalsOverlap(pageInterval, itv, policy)) {
        if (this.isActiveInterval(itv) && !isLogicalInterval(itv)) {
          baseInterval = itv;
        } else {
          if (!isLogicalInterval(itv)) overlappingAnchored.push(itv);
          else overlappingLogical.push(itv);
        }
      } else if (
        (isHead && isLiveHeadInterval(itv)) ||
        (isTail && isLiveTailInterval(itv))
      ) {
        overlappingLogical.push(itv);
      }
    }

    // An anchored target interval is always the merge base: whether that is valid is the caller's
    // call (linear pagination never overlaps the previous page).
    if (targetInterval && !isLogicalInterval(targetInterval)) {
      baseInterval = targetInterval;
    } else if (!baseInterval && overlappingAnchored.length === 1) {
      baseInterval = overlappingAnchored[0];
      overlappingAnchored.length = 0;
    }

    const toMerge: AnyInterval[] = [
      ...overlappingLogical,
      ...overlappingAnchored,
      pageInterval,
    ];

    const { logicalHead, merged, logicalTail } = this.mergeIntervals(
      toMerge,
      baseInterval,
    );

    let resultingInterval = pageInterval;
    if (merged) {
      resultingInterval = merged;
      for (const itv of toMerge) {
        if (merged.id === itv.id) continue;
        this.dropInterval(itv.id);
      }
    }

    if (logicalHead) {
      // Leftovers that do not belong to the first page become a separate anchored interval.
      if (merged?.isHead) {
        const convertedInterval = {
          id: this.generateIntervalId(logicalHead.itemIds),
          hasMoreHead: true,
          hasMoreTail: true,
          itemIds: logicalHead.itemIds,
          isHead: false,
          isTail: false,
        };
        this.commitInterval(convertedInterval);
      } else {
        this.commitInterval(logicalHead);
      }
    }

    if (logicalTail) {
      // Leftovers that do not belong to the last page become a separate anchored interval.
      if (merged?.isTail) {
        const convertedInterval = {
          id: this.generateIntervalId(logicalTail.itemIds),
          hasMoreHead: true,
          hasMoreTail: true,
          itemIds: logicalTail.itemIds,
          isHead: false,
          isTail: false,
        };
        this.commitInterval(convertedInterval);
      } else {
        this.commitInterval(logicalTail);
      }
    }

    resultingInterval = this.reconcileLogicalIntervalsAgainst(resultingInterval);

    this.commitInterval(resultingInterval);
    this.setIntervals(this.sortIntervals(this.itemIntervals));

    if (
      resultingInterval &&
      setActive // || this.isActiveInterval(resultingInterval)
    ) {
      this.setActiveInterval(resultingInterval, { updateState: false });
      this.state.partialNext({
        items: this.intervalToItems(resultingInterval),
        hasMoreHead: resultingInterval.hasMoreHead,
        hasMoreTail: resultingInterval.hasMoreTail,
      });
    }

    return resultingInterval;
  }

  /**
   * Ingests a single live-updated item: updates the item index, inserts the item into the anchored
   * interval whose sort bounds contain it, and re-emits `state.items` when that interval is active.
   */
  ingestItem(ingestedItem: T): boolean {
    // A live event confirms the item: it outlives the offline page it may belong to.
    this._offlineOnlyItemIds?.delete(this.getItemId(ingestedItem));
    let ingested = false;
    this.withSingleActiveIntervalPublish(() => {
      ingested = this.applyItemIngestion(ingestedItem);
    });
    return ingested;
  }

  private applyItemIngestion(ingestedItem: T): boolean {
    const id = this.getItemId(ingestedItem);
    const previousItem = this._itemIndex.get(id);

    // Capture the previous coordinates before any mutation.
    const previousCoords = this.locateByItem(previousItem || ingestedItem);

    const originalIndexInState = previousCoords?.state?.currentIndex ?? -1;
    const keepOrderInState = this.config.lockItemOrder && originalIndexInState >= 0;

    const activeIntervalIdBeforeRemoval = this._activeIntervalId;
    let removedItemCoordinates: ItemCoordinates | undefined;
    if (previousCoords) {
      removedItemCoordinates = this.removeItemAtCoordinates(previousCoords);
    }
    const itemHasBeenRemoved =
      !!removedItemCoordinates?.state && removedItemCoordinates.state.currentIndex > -1;

    // Stored only if already present or it matches the paginator's filter.
    if (this._itemIndex.has(id) || this.matchesFilter(ingestedItem)) {
      this._itemIndex.setOne(ingestedItem);
    }

    // No longer matches the filter: it was removed above.
    if (!this.matchesFilter(ingestedItem)) {
      // It left the result set, not just this list.
      this.shrinkOffsetAfterRemoval(removedItemCoordinates);
      // Throttled: the removal deferred its emit, so publish the settled interval once. Suspended
      // (coalescing batch): `removeItemAtCoordinates` recorded it and `batch()` emits on exit.
      if (
        !this.isActiveIntervalPublishSuspended &&
        this.isStateThrottled &&
        itemHasBeenRemoved
      )
        this.scheduleActiveIntervalPublish();
      return itemHasBeenRemoved;
    }

    const previousInterval = previousCoords?.interval?.interval;

    const onlyLogicalIntervals =
      this.itemIntervals.length <= 2 &&
      this.itemIntervals.every((itv) => isLogicalInterval(itv));
    // Decide with the old bounds whether the new snapshot still belongs to the same interval.
    const stillBelongsToPreviousAnchoredInterval =
      previousInterval &&
      // Only logical intervals exist and the item was in one: keep it there so it does not
      // disappear on update.
      ((onlyLogicalIntervals && isLogicalInterval(previousInterval)) ||
        // Anchored: reuse only while the new snapshot is within the interval's sort bounds.
        (!isLogicalInterval(previousInterval) &&
          this.belongsToInterval(ingestedItem, previousInterval)));

    let targetInterval = stillBelongsToPreviousAnchoredInterval
      ? previousInterval
      : this.locateIntervalForItem(ingestedItem);

    const { liveHeadLogical, liveTailLogical } = this;

    if (!targetInterval) {
      // No anchored interval contains the new snapshot: place it relative to the loaded intervals
      // (logical head or tail, the head-anchored interval it slid out of, or nowhere if its page is
      // unloaded).
      if (this._itemIntervals.size === 0) {
        // No pages yet: keep it in the logical head.
        targetInterval =
          this.config.newItemsAnchorBySortPosition && this.isLoadedEmptyAndComplete
            ? this.makeInterval({ page: [ingestedItem], isHead: true, isTail: true })
            : {
                id: LOGICAL_HEAD_INTERVAL_ID,
                itemIds: [this.getItemId(ingestedItem)],
              };
        if (!this._activeIntervalId) {
          this.setActiveInterval(targetInterval, { updateState: false });
        }
      } else {
        const intervals = this.itemIntervals;
        const headInterval = this.getHeadIntervalFromSortedIntervals(intervals);
        const tailInterval = this.getTailIntervalFromSortedIntervals(intervals);
        const headEdges = headInterval && this.getIntervalPaginationEdges(headInterval);
        const tailEdges = tailInterval && this.getIntervalPaginationEdges(tailInterval);

        if (headEdges && this.aIsMoreHeadwardThanB(ingestedItem, headEdges.head)) {
          // Before the loaded head: logical head.
          targetInterval = liveHeadLogical
            ? this.insertItemIdIntoInterval(liveHeadLogical, ingestedItem)
            : {
                id: LOGICAL_HEAD_INTERVAL_ID,
                itemIds: [this.getItemId(ingestedItem)],
              };
        } else if (tailEdges && this.aIsMoreTailwardThanB(ingestedItem, tailEdges.tail)) {
          // After the loaded tail: normally the item moved to an unloaded page, so it waits in the
          // logical tail. Not when it slid out of a head-anchored interval (the "first N items"): it
          // is still one of them, and exiling it looked like a deletion. Its rank is approximate
          // until the next page settles it.
          const slidOutOfHeadAnchoredInterval =
            !!previousInterval &&
            !isLogicalInterval(previousInterval) &&
            previousInterval.isHead &&
            previousInterval.id === tailInterval?.id &&
            (previousCoords?.interval?.currentIndex ?? -1) > -1;

          targetInterval = slidOutOfHeadAnchoredInterval
            ? this.insertItemIdIntoInterval(previousInterval, ingestedItem)
            : liveTailLogical
              ? this.insertItemIdIntoInterval(liveTailLogical, ingestedItem)
              : {
                  id: LOGICAL_TAIL_INTERVAL_ID,
                  itemIds: [this.getItemId(ingestedItem)],
                };
        } else {
          // Inside the global bounds but on an unloaded page: it stays invisible until that page is
          // fetched.
          if (
            !this.isActiveIntervalPublishSuspended &&
            this.isStateThrottled &&
            itemHasBeenRemoved
          )
            this.scheduleActiveIntervalPublish();
          return itemHasBeenRemoved;
        }
      }
    } else {
      targetInterval = this.insertItemIdIntoInterval(targetInterval, ingestedItem);
    }

    // Removing the previous snapshot may have dropped the (now empty) active interval. Re-adding
    // the item into it restores it as active: the emit below is gated on `_activeIntervalId`.
    const removedIntervalId = removedItemCoordinates?.interval?.interval.id;
    if (
      !this._activeIntervalId &&
      !!activeIntervalIdBeforeRemoval &&
      activeIntervalIdBeforeRemoval === removedIntervalId &&
      targetInterval.id === removedIntervalId
    ) {
      this.setActiveInterval(
        targetInterval,
        this.isActiveIntervalPublishSuspended ? { updateState: false } : undefined,
      );
    }

    // Prune before committing: `targetInterval` is still the uncommitted copy, so the
    // `commitInterval` below stores the pruned interval (see {@link pruneTailToLimit}).
    const prunedNow = this.pruneTailToLimit(targetInterval);

    const addedNewInterval = !this._itemIntervals.has(targetInterval.id);
    this.commitInterval(targetInterval);

    if (addedNewInterval) {
      this.setIntervals(this.sortIntervals(this.itemIntervals));
    }

    if (
      this._activeIntervalId &&
      [targetInterval.id, removedItemCoordinates?.interval?.interval.id].includes(
        this._activeIntervalId,
      )
    ) {
      if (this.isActiveIntervalPublishSuspended) {
        // Coalescing batch: record the change; batch() emits the settled interval once on exit.
        this._staleActiveIntervalState = this.state.getLatestValue();
      } else if (this.isStateThrottled) {
        this.scheduleActiveIntervalPublish();
      } else {
        const items = this.items ?? [];
        // With `lockItemOrder`, `state.items` can keep an item the intervals moved elsewhere, so
        // switching the active interval then shows a different list.
        if (keepOrderInState) {
          // The item was visible: reinsert it at its old index.
          const nextView = items.slice();
          const insertAt = Math.min(originalIndexInState, nextView.length);
          nextView.splice(insertAt, 0, ingestedItem);
          this.state.partialNext({
            // This branch republishes the last published array rather than re-projecting, so IDs a
            // prune just removed would resurrect: drop them, keeping survivors' relative positions.
            items: prunedNow
              ? this.retainIntervalMembers(nextView, targetInterval)
              : nextView,
            ...this.consumePendingPrunePaginationState(),
          });
        } else {
          // Derive from the active interval (the one the item left, or the target).
          this.state.partialNext({
            items: this.intervalToItems(
              this._activeIntervalId === removedItemCoordinates?.interval?.interval.id &&
                this._activeIntervalId !== targetInterval.id
                ? removedItemCoordinates.interval.interval
                : targetInterval,
            ),
            ...this.consumePendingPrunePaginationState(),
          });
        }
      }
    }

    return true;
  }

  /**
   * Runs `fn` as one batched mutation: per-item store notifications fold into one flush, so sibling
   * holders of the same IDs re-project once. With `coalesce: true` the active interval also emits
   * exactly once on exit ({@link flushActiveIntervalPublish}), independent of throttling: for
   * one-shot operations. Omit it in WS event handlers so events ride the throttle. If `fn`
   * publishes the interval after its last change (see {@link publishActiveInterval}), `batch`
   * publishes nothing.
   */
  batch(fn: () => void, { coalesce = false }: { coalesce?: boolean } = {}): void {
    if (!coalesce) {
      this._itemIndex.batch(fn);
      return;
    }
    this.withSingleActiveIntervalPublish(() => this._itemIndex.batch(fn), {
      exit: 'sync',
    });
  }

  protected removeItemAtCoordinates(coords: ItemCoordinates): ItemCoordinates {
    const { state: stateLocation, interval: intervalLocation } = coords;

    const result: ItemCoordinates = {
      state: { currentIndex: -1, insertionIndex: -1 },
    };

    if (intervalLocation && intervalLocation.currentIndex > -1) {
      const updatedInterval = this.removeItemIdFromInterval(intervalLocation);
      const { interval } = updatedInterval;
      if (interval.itemIds.length === 0) {
        this.dropInterval(interval.id);

        if (this.isActiveInterval(interval)) {
          this.setActiveInterval(undefined);
        }
      } else {
        this.commitInterval(updatedInterval.interval);
      }
      result.interval = updatedInterval;
    }

    if (stateLocation && stateLocation.currentIndex > -1) {
      if (this.isActiveIntervalPublishSuspended) {
        this._staleActiveIntervalState = this.state.getLatestValue();
      } else if (!this.isStateThrottled) {
        const newItems = [...(this.items ?? [])];
        newItems.splice(stateLocation.currentIndex, 1);
        this.state.partialNext({ items: newItems });
      }

      // Keep `insertionIndex` consistent after the removal.
      if (stateLocation.insertionIndex > stateLocation.currentIndex) {
        stateLocation.insertionIndex--;
      }

      result.state = stateLocation;
    }

    return result;
  }

  /**
   * Keeps `offset` addressing the same position in the *server's* result set after an item left the
   * loaded interval.
   */
  protected shrinkOffsetAfterRemoval(coordinates?: ItemCoordinates) {
    // cursor pagination does not address items by position, so nothing can drift
    if (this.isCursorPagination) return;
    // not part of the loaded interval, so no page ever counted it
    if ((coordinates?.state?.currentIndex ?? -1) < 0) return;

    const { offset } = this.state.getLatestValue();
    if (typeof offset !== 'number') return;

    this.state.partialNext({ offset: Math.max(0, offset - 1) });
  }

  /**
   * In the returned coordinates `currentIndex === -1` means not found and `insertionIndex === -1`
   * that none was determined. Removing the last item of the active interval does not activate
   * another one: the UI is expected to load pages to repopulate it.
   */
  removeItem({ id, item: inputItem }: { id?: string; item?: T }): ItemCoordinates {
    const noAction = { state: { currentIndex: -1, insertionIndex: -1 } };
    if (!id && !inputItem) return noAction;

    const item = inputItem ?? this.getItem(id);

    if (item) {
      const coords = this.locateByItem(item);
      if (!coords.state && !coords.interval) return noAction;
      const result = this.removeItemAtCoordinates(coords);
      this._itemIndex.remove(this.getItemId(item));
      this.shrinkOffsetAfterRemoval(result);
      // Throttled: the removal deferred its emit, so publish the settled interval once.
      if (!this.isActiveIntervalPublishSuspended && this.isStateThrottled)
        this.scheduleActiveIntervalPublish();
      return result;
    }

    return noAction;
  }

  /** Sets the items in the state, ingesting them so the active interval is updated. */
  setItems({
    valueOrFactory,
    cursor,
    isFirstPage,
    isLastPage,
  }: SetPaginatorItemsParams<T>) {
    this.state.next((current) => {
      const { items: currentItems = [] } = current;
      const newItems = isPatch(valueOrFactory)
        ? valueOrFactory(currentItems)
        : valueOrFactory;

      if (currentItems === newItems) {
        return current;
      }
      const newState = { ...current, items: newItems };

      if (cursor) {
        newState.cursor = cursor;
      } else {
        newState.offset = newItems.length;
      }

      const interval = this.ingestPage({
        page: newItems,
        isHead: isFirstPage,
        isTail: isLastPage,
      });
      if (interval) {
        this.setActiveInterval(interval, { updateState: false });
        newState.hasMoreHead = interval.hasMoreHead;
        newState.hasMoreTail = interval.hasMoreTail;
      } else if (isFirstPage && isLastPage) {
        newState.hasMoreHead = false;
        newState.hasMoreTail = false;
      }

      // Before the publish below: subscribers read `hasLoadedPage` from inside it.
      this._pageSetWithoutQuery = true;
      return newState;
    });

    this.recordLoadedIntervalQueryShape();
  }

  /**
   * Records the query shape of the loaded interval so the next pagination continues it. Data that
   * arrives without the paginator's own query (`setItems`, a page from a query it did not run, a
   * subclass reconciling a loaded interval) would otherwise make the next query a first page that
   * publishes `items: undefined` first, and an empty response then loses the interval. Needs items:
   * an empty interval has no shape to continue from.
   */
  protected recordLoadedIntervalQueryShape() {
    if (
      typeof this._lastQueryShape === 'undefined' &&
      (this.state.getLatestValue().items?.length ?? 0) > 0
    ) {
      this._lastQueryShape = this.getNextQueryShape({});
    }
  }

  setDebounceOptions = ({ debounceMs }: PaginatorDebounceOptions) => {
    this._executeQueryDebounced = debounce(this.executeQuery.bind(this), debounceMs);
  };

  /** Changes `stateThrottleMs` at runtime. The config controller rebuilds the throttles. */
  setStateThrottleOptions = ({ stateThrottleMs }: { stateThrottleMs?: number }) => {
    this.updateConfig({ stateThrottleMs } as Partial<BasePaginatorConfig<T, Q>>);
  };

  /**
   * Rebuilds the state-publish throttles for a new interval, or drops them when it is unset.
   * Pending publishes are flushed first so a swap cannot swallow a scheduled trailing-edge emit.
   */
  private rebuildStatePublishThrottles(stateThrottleMs?: number) {
    this.flushPendingPublishes();

    this._activeIntervalPublishThrottle = undefined;
    this._viewPublishThrottle = undefined;

    if (!stateThrottleMs) return;

    // The trailing edge re-projects the active interval, so a burst emits about once per throttle
    // interval.
    this._activeIntervalPublishThrottle = throttle(
      () => this.flushActiveIntervalPublish(),
      stateThrottleMs,
      {
        leading: true,
        trailing: true,
      },
    );
    this._viewPublishThrottle = throttle(
      () => this.flushIntervalViewPublish(),
      stateThrottleMs,
      { leading: true, trailing: true },
    );
  }

  /**
   * Rebuilds the configuration from defaults, options and the declarative slice, dropping earlier
   * `updateConfig` changes.
   *
   * @param declarativeConfig - The declarative slice. Leave it out to rebuild without one.
   */
  initializeConfig(declarativeConfig?: DeclarativePaginatorConfig): void {
    this.configController.initialize(
      declarativeConfig as Partial<BasePaginatorConfig<T, Q>> | undefined,
    );
  }

  /**
   * Behaviour a subclass installs that options cannot express (a comparator, `deriveCursor` or
   * `doRequest` closed over `this`). Applied last in `initializeConfig`. Must return stable
   * references (memoize them), or every derivation republishes. Called only after construction.
   */
  protected getBehaviourOverrides(): Partial<BasePaginatorConfig<T, Q>> {
    return {};
  }

  protected shouldResetStateBeforeQuery(
    prevQueryShape: unknown | undefined,
    nextQueryShape: unknown | undefined,
  ): boolean {
    return (
      typeof prevQueryShape === 'undefined' ||
      this.config.hasPaginationQueryShapeChanged(prevQueryShape, nextQueryShape)
    );
  }

  protected canExecuteQuery = ({
    direction,
    reset,
  }: { direction?: PaginationDirection } & Pick<PaginationQueryParams<Q>, 'reset'>) =>
    !this.isLoading &&
    (reset === 'yes' ||
      // No direction: a jump query.
      typeof direction === 'undefined' ||
      (direction === 'tailward' && this.hasMoreTail) ||
      (direction === 'headward' && this.hasMoreHead));

  isFirstPageQuery = (
    params: { queryShape?: unknown } & Pick<PaginationQueryParams<Q>, 'reset'>,
  ): boolean => {
    // No loaded interval: first page. Items without a loaded page (a live event ingested one into a
    // never-queried list) have no recorded query shape, so `shouldResetStateBeforeQuery` reports a
    // first page for them too.
    if (typeof this.items === 'undefined') return true;
    if (params.reset === 'yes') return true;
    if (params.reset === 'no') return false;

    return this.shouldResetStateBeforeQuery(this._lastQueryShape, params.queryShape);
  };

  protected getStateBeforeFirstQuery(): PaginatorState<T> {
    const state: PaginatorState<T> = {
      ...this.initialState,
      isLoading: true,
    };
    // Offset pagination: the head is loaded exactly when the interval starts at offset 0, so
    // `hasMoreHead` is anchored here, not re-derived per page (the growing offset would read as
    // "more headward"). Cursor pagination learns it from the response.
    if (!this.isCursorPagination) {
      state.hasMoreHead = (this.config.initialOffset ?? 0) > 0;
    }
    return state;
  }

  isJumpQueryShape(_queryShape: Q): boolean {
    return false;
  }

  /**
   * Whether a first page queried with this shape is the dataset's head page. True unless the shape
   * starts the page elsewhere, such as at a cursor.
   */
  protected isHeadPageQueryShape(_queryShape: Q | undefined): boolean {
    return true;
  }

  /**
   * Whether a page's `tailward` cursor says it reaches the dataset tail: `null` always, and
   * `undefined` too where the cursors come from the query, which leaves out the cursor on its last
   * page (see `PaginationQueryReturnValue.tailward`).
   */
  private pageCursorReachesTail(tailward: string | null | undefined): boolean {
    if (tailward === null) return true;
    const takesCursorsFromQuery = this.isCursorPagination && !this.config.deriveCursor;
    return tailward === undefined && takesCursorsFromQuery;
  }

  /**
   * Whether a fetched page reaches the head of the dataset, whatever query fetched it — for example a
   * page around an item that turns out to include the headmost one. Consulted when the query result
   * does not say (a `null` {@link PaginationQueryReturnValue.headward} does), with the page sorted in
   * item order, before it is ingested.
   *
   * - `true`: the page reaches the head; the interval it lands in is marked as the head.
   * - `false`: the page does not reach the head.
   * - `undefined` (the default): not known.
   *
   * Only `true` acts. On `false` or `undefined` the query shape and the cursor derivation decide, so a
   * interval they mark as the head stays marked — for example a newest page that a live item joins.
   */
  protected pageReachesHead(_page: T[], _queryShape: Q | undefined): boolean | undefined {
    return undefined;
  }

  /** The page size a query's results are measured against when deriving the head/tail flags. */
  protected getRequestedPageSize(_queryShape: Q | undefined): number {
    return this.pageSize;
  }

  protected getStateAfterQuery(
    stateUpdate: Partial<PaginatorState<T>>,

    _isFirstPage: boolean,
  ): PaginatorState<T> {
    const current = this.state.getLatestValue();
    return {
      ...current,
      lastQueryError: undefined,
      ...stateUpdate,
      isLoading: false,
      items: stateUpdate.items,
    };
  }

  /**
   * The offline database's copy of the first page, shown while the first query of a paginator not
   * initialized yet runs. It is stored like a page, so live items join it. The first page from the
   * server takes the place of its items no live event touched, as the copy can be arbitrarily old,
   * and merges with the rest, as a loaded page would. A failed query leaves it shown. `undefined`
   * (the default) shows nothing until the server answers.
   */
  preloadFirstPageFromOfflineDb = (
    _params: PaginationQueryParams<Q>,
  ): Promise<T[] | undefined> | T[] | undefined => undefined;

  /** Whether the shown items are the offline database's page, not yet replaced by the server's. */
  protected get showsOfflinePage() {
    return typeof this._offlineOnlyItemIds !== 'undefined';
  }

  /**
   * Stores the offline database's page as the head interval and returns its items, ordered. Without
   * an interval behind them, the next live item would rebuild `state.items` without them.
   */
  private storeOfflinePage(page: T[]): T[] {
    const interval = this.ingestPage({ page, isHead: true });
    if (!interval) return page;
    this._offlineOnlyItemIds = new Set(page.map((item) => this.getItemId(item)));
    this.setActiveInterval(interval, { updateState: false });
    return this.intervalToItems(interval);
  }

  /**
   * Shows the offline database's page without a query, for a subclass that defers its first query
   * (see `ChannelPaginator.executeQuery`). Like the page of {@link preloadFirstPageFromOfflineDb},
   * the first page from the server takes its place.
   */
  protected setItemsFromOfflineDb(items: T[]) {
    this.setItems({ valueOrFactory: items, isFirstPage: true });
    this._offlineOnlyItemIds = new Set(items.map((item) => this.getItemId(item)));
  }

  /**
   * Takes the offline database's items no live event touched out of storage, without publishing:
   * the server's page placed next publishes the list once.
   */
  private removeOfflineOnlyItems() {
    const ids = this._offlineOnlyItemIds;
    this._offlineOnlyItemIds = undefined;
    if (!ids?.size) return;
    for (const interval of this.itemIntervals) {
      const itemIds = interval.itemIds.filter((id) => !ids.has(id));
      if (itemIds.length === interval.itemIds.length) continue;
      if (itemIds.length) {
        this.commitInterval({ ...interval, itemIds });
        continue;
      }
      this.dropInterval(interval.id);
      if (this.isActiveInterval(interval)) {
        this.setActiveInterval(undefined, { updateState: false });
      }
    }
    ids.forEach((id) => this._itemIndex.remove(id));
  }

  populateOfflineDbAfterQuery = (_params: {
    items: T[] | undefined;
    queryShape: Q | undefined;
  }): Promise<T[] | undefined> | T[] | undefined => undefined;

  /**
   * {@link fetchQueryResponse} with the paginator's retries. Once every attempt failed, the last
   * error is reported (see {@link reportFailedFetch}). After a `resetState()`
   * (`checkWasStateResetDuringQuery`), it stops retrying and returns `null` without reporting.
   */
  protected async fetchQueryResponseWithRetries(
    params: PaginationQueryParams<Q> = {},
    {
      checkWasStateResetDuringQuery = () => false,
    }: { checkWasStateResetDuringQuery?: () => boolean } = {},
  ): Promise<R | null> {
    let remainingRetries = params.retryCount ?? 0;
    while (true) {
      try {
        return await this.fetchQueryResponse({ ...params, retryCount: remainingRetries });
      } catch (e) {
        // the attempt belongs to the state the reset cleared, and so would a retry
        if (checkWasStateResetDuringQuery()) return null;
        if (remainingRetries > 0) {
          remainingRetries -= 1;
          await sleep(DEFAULT_QUERY_CHANNELS_MS_BETWEEN_RETRIES);
          if (checkWasStateResetDuringQuery()) return null;
          continue;
        }
        return this.reportFailedFetch(e as Error);
      }
    }
  }

  /**
   * Handles a query whose attempts all failed: sets `lastQueryError` (unless offline support is on
   * and items are loaded). With `throwErrors`, ends loading and throws; otherwise returns `null`
   * and the caller ends the query.
   */
  private reportFailedFetch(e: Error): null {
    const isOfflineSupportEnabledWithItems =
      this.isOfflineSupportEnabled && (this.items ?? []).length > 0;
    if (!isOfflineSupportEnabledWithItems) {
      this.state.partialNext({ lastQueryError: e });
    }

    if (this.config.throwErrors) {
      this.state.partialNext({ isLoading: false });
      throw e;
    }
    return null;
  }

  /**
   * Runs one query through the query pipeline, step by step:
   *
   * 1. {@link prepareQuery}: the query shape, read from the paginator state, and the loading flag.
   *    A first page of a paginator not initialized yet shows what the offline database holds,
   *    before the request is sent.
   * 2. {@link fetchQueryResponse}, retried as configured: the response.
   * 3. {@link extractQueryPage}: the page in the response.
   * 4. {@link placeQueryPage}: the page placed (shown unless only stored) and the query ended;
   *    when fetching, extracting or placing failed, only the query ended.
   * 5. {@link applyQueryResponseRest}: the response's data besides its page, once that is placed.
   *
   * A failed fetch skips the steps after it; any other failed step skips none. Either is recorded
   * as `lastQueryError` (a failed fetch not while offline support is on and items are loaded), and
   * rejects the call only with `throwErrors` set.
   *
   * If `resetState()` runs while the query runs, the query is ignored: it places no page, records
   * no error and throws nothing, also with `throwErrors`. The queries started after the reset own
   * the state. Its response's other data is still applied ({@link applyQueryResponseRest}).
   *
   * Resolves to `undefined` when the query cannot run now (see {@link canExecuteQuery}) or its
   * results were ignored, and to what the placing step returned otherwise, whose `targetInterval`
   * is `null` when no page was placed, with `isSuperseded`.
   *
   * @param params - Query parameters.
   * @param params.claimsActiveInterval - Whether the query claims the active interval.
   * @param params.direction - Direction to paginate in (headward or tailward).
   * @param params.keepPreviousItems - Keep already-loaded items instead of clearing them on a
   *   first-page query.
   * @param params.queryShape - Explicit query shape overriding the one derived from current state.
   *   Its page starts a separate interval (see `QueryPagePlacement.startsSeparateInterval`).
   * @param params.requestOptions - Request options outside the query shape.
   * @param params.reset - 'yes' forces a first page, 'no' continues, else the query shape decides.
   * @param params.retryCount - Number of retries after a failure.
   * @param params.silent - Skip the `isLoading: true` publish of a non-first-page or
   *   `keepPreviousItems` query.
   * @param params.updateState - Whether the page's interval becomes the active one.
   */
  async executeQuery(
    params: PaginationQueryParams<Q> = {},
  ): Promise<ExecuteQueryReturnValue<T> | void> {
    const prepared = this.prepareQuery(params);
    if (!prepared) return;
    const result = await this.runPreparedQuery(prepared);
    // read once the query ended: a claim made while it ran overtakes the query's own
    const isSuperseded = this.claimIsSuperseded(prepared.placeParams);
    return result && { ...result, isSuperseded };
  }

  /** The steps after {@link prepareQuery} of the query pipeline (see {@link executeQuery}). */
  private async runPreparedQuery({
    fetchParams,
    offlinePreloadPromise,
    placeParams,
    checkWasStateResetDuringQuery,
  }: PreparedQuery<Q>): Promise<ExecuteQueryReturnValue<T> | undefined> {
    if (offlinePreloadPromise) await offlinePreloadPromise;
    if (checkWasStateResetDuringQuery()) return undefined;

    const response = await this.fetchQueryResponseWithRetries(fetchParams, {
      checkWasStateResetDuringQuery,
    });
    if (checkWasStateResetDuringQuery()) {
      if (response !== null) this.applyResponseRestOfIgnoredQuery(response, placeParams);
      return undefined;
    }
    if (response === null) return this.placeQueryPage({ ...placeParams, results: null });

    // Every step after the fetch runs, whichever fails: the rest of a response that arrived is
    // always applied. The first error is reported once they all ran.
    const errors: unknown[] = [];
    const runStep = <V>(step: () => V): V | undefined => {
      try {
        return step();
      } catch (error) {
        errors.push(error);
        return undefined;
      }
    };
    const page = runStep(() => this.extractQueryPage(response, fetchParams));
    let placed =
      page && runStep(() => this.placeQueryPage({ ...placeParams, results: page }));
    // a page that could not be extracted or placed ends the query without one
    placed ??= runStep(() => this.placeQueryPage({ ...placeParams, results: null }));
    runStep(() => this.applyQueryResponseRest(response, placeParams));
    return errors.length > 0 ? this.reportQueryError(errors[0], placed) : placed;
  }

  /**
   * {@link applyQueryResponseRest} for a query a reset made ignored (see {@link executeQuery}).
   * An ignored query reports nothing, so an error here is swallowed.
   */
  private applyResponseRestOfIgnoredQuery(
    response: R,
    placeParams: QueryPagePlacement<Q>,
  ) {
    try {
      this.applyQueryResponseRest(response, placeParams);
    } catch {
      // reported neither in the state nor to the caller
    }
  }

  /**
   * Ends a query whose step after the fetch failed: records the error as `lastQueryError` and
   * throws it with `throwErrors` set (see {@link executeQuery}). Otherwise returns what the query
   * placed with the error in its state, so a caller committing that state keeps the error.
   */
  private reportQueryError(
    error: unknown,
    placed: ExecuteQueryReturnValue<T> | undefined,
  ): ExecuteQueryReturnValue<T> {
    const stateUpdate = { isLoading: false, lastQueryError: error as Error };
    this.state.partialNext(stateUpdate);
    if (this.config.throwErrors) throw error;
    return {
      stateCandidate: { ...placed?.stateCandidate, ...stateUpdate },
      targetInterval: placed?.targetInterval ?? null,
    };
  }

  /**
   * Returns a function telling whether `resetState()` ran since this call. Work started before a
   * reset uses it to ignore its results instead of writing them into the reset state.
   */
  protected makeStateResetWatcher(): () => boolean {
    const resetCount = this._stateResetCount;
    return () => resetCount !== this._stateResetCount;
  }

  /**
   * Whether a query claims the active interval by default (see
   * `PaginationQueryParams.claimsActiveInterval`, which overrides it):
   * - a reload (`reset: 'yes'`);
   * - a query at a shape the caller gave, unless `updateState` is `false`.
   */
  private decidesActiveInterval({
    queryShape,
    reset,
    updateState,
  }: Pick<PaginationQueryParams<Q>, 'queryShape' | 'reset' | 'updateState'>): boolean {
    const isReload = reset === 'yes';
    const showsPageAtCallersShape = !!queryShape && updateState !== false;
    return isReload || showsPageAtCallersShape;
  }

  /**
   * The preparing step of the query pipeline (see {@link executeQuery}): resets the state when
   * asked, builds the query shape from the paginator state and publishes the loading flag. A first
   * page of a paginator not initialized yet also starts loading what the offline database holds,
   * returned as `offlinePreloadPromise`. `undefined` when the query cannot run now (see
   * {@link canExecuteQuery}).
   */
  private prepareQuery({
    claimsActiveInterval,
    direction,
    keepPreviousItems,
    queryShape: forcedQueryShape,
    requestOptions,
    reset,
    retryCount = this.config.retryCount,
    silent,
    updateState = true,
  }: PaginationQueryParams<Q>): PreparedQuery<Q> | undefined {
    if (!this.canExecuteQuery({ direction, reset })) return undefined;
    const checkWasStateResetDuringQuery = this.makeStateResetWatcher();
    const claims =
      claimsActiveInterval ??
      this.decidesActiveInterval({ queryShape: forcedQueryShape, reset, updateState });
    const activeIntervalClaim = claims ? this.claimActiveInterval() : undefined;

    // Reset before the query shape is built: `getNextQueryShape()` reads the position (offset,
    // cursor) from state, so a `reload()` at offset 20 would otherwise fetch the third page.
    // A forced reset also clears the loaded intervals, so the page cannot merge into stale ones.
    // Other first pages keep them: with cursors every page looks like a first page, and filter or
    // sort changes clear the intervals themselves (`resetState()`).
    const isForcedReset = reset === 'yes' && !keepPreviousItems;
    let positionBeforeReset: QueryPagePlacement<Q>['positionBeforeReset'];
    if (isForcedReset) {
      this.clearItemStorage();
      this.state.next(this.getStateBeforeFirstQuery());
    } else if (reset === 'yes' && !forcedQueryShape) {
      // A refresh keeping the items (reconnect, pull-to-refresh) restarts from the first page but
      // leaves the list visible until that page arrives: only the position is reset.
      positionBeforeReset = { cursor: this.cursor, offset: this.offset };
      this.state.partialNext({
        cursor: this.config.initialCursor,
        offset: this.config.initialOffset ?? 0,
      });
    }

    // A refresh keeping the items fetches as much of the loaded list as the server returns at once.
    const isRefresh = reset === 'yes' && keepPreviousItems && !forcedQueryShape;
    const pageSize = isRefresh
      ? Math.max(this.pageSize, this.items?.length ?? 0)
      : this.pageSize;
    const queryShape =
      forcedQueryShape ?? this.getNextQueryShape({ direction, pageSize });

    const isFirstPage = this.isFirstPageQuery({ queryShape, reset });

    let offlinePreloadPromise: Promise<void> | undefined;
    if (isFirstPage && !keepPreviousItems) {
      const stateBeforeFirstQuery = this.getStateBeforeFirstQuery();
      // The loading flag goes out now, before anything is awaited: `canExecuteQuery` checks it, and
      // a second call in the same tick would otherwise send the same first-page request again (an
      // empty list calls `toTail()` and `toHead()` together, being at both ends at once).
      // Only the flag: the rest of `stateBeforeFirstQuery` would blank the items the offline
      // database is about to fill. A forced reset has published all of it already.
      if (!isForcedReset) {
        this.state.partialNext({ isLoading: true });
      }
      const publishStateBeforeFirstQuery = (items: T[] | undefined) => {
        // after a forced reset this state is published already, so only offline items are news
        if (!isForcedReset || items !== undefined) {
          this.state.next({ ...stateBeforeFirstQuery, items });
        }
      };
      if (this.isInitialized) {
        publishStateBeforeFirstQuery(undefined);
      } else {
        offlinePreloadPromise = (async () => {
          let items: T[] | undefined;
          try {
            items = await this.preloadFirstPageFromOfflineDb({
              direction,
              queryShape,
              reset,
              retryCount,
            });
          } catch (error) {
            if (checkWasStateResetDuringQuery()) return;
            throw error;
          }
          // the page of a query started before a reset must not reach the reset storage
          if (checkWasStateResetDuringQuery()) return;
          publishStateBeforeFirstQuery(
            items ? this.storeOfflinePage(items) : stateBeforeFirstQuery.items,
          );
        })();
      }
    } else if (!silent) {
      // A next page, or a refresh keeping the items: loading shows without blanking the list, and
      // the page merges into the loaded intervals in `placeQueryPage`. Only a next page loads at an
      // edge of the loaded items; a page at the caller's shape has no known place.
      const loadsAtEdge = !isFirstPage && !forcedQueryShape;
      this.state.partialNext({
        isLoading: true,
        loadingDirection: loadsAtEdge ? direction : undefined,
      });
    }

    // a page at the caller's shape has no known place relative to the active interval
    const isAtCallersShape = !!forcedQueryShape;
    const continuesOwnCursor = !isFirstPage && !isAtCallersShape;

    return {
      fetchParams: { direction, queryShape, requestOptions, reset, retryCount },
      offlinePreloadPromise,
      placeParams: {
        activeIntervalClaim,
        startsSeparateInterval: isAtCallersShape,
        continuesIntervalId: continuesOwnCursor ? this._activeIntervalId : undefined,
        direction,
        isFirstPage,
        keepPreviousItems,
        positionBeforeReset,
        queryShape,
        requestedPageSize: this.getRequestedPageSize(queryShape),
        updateState,
      },
      checkWasStateResetDuringQuery,
    };
  }

  /**
   * The placing step of the query pipeline (see {@link executeQuery}): places the page (see
   * {@link placePage}), shown unless only stored (see {@link isPageOnlyStored}), and ends the
   * query. Without a page (`results: null`), it only ends the query.
   */
  placeQueryPage(params: PlaceQueryPageParams<T, Q>): ExecuteQueryReturnValue<T> {
    this._lastQueryShape = params.queryShape;
    const { results } = params;
    if (results && this.showsOfflinePage) {
      // The server's page takes the place of the offline database's, which can be arbitrarily old,
      // as a first page. That holds for the next query after a failed one too, which continues the
      // offline page's position. Live items ingested meanwhile stay and the page merges with them.
      this.removeOfflineOnlyItems();
      params = {
        ...params,
        continuesIntervalId: undefined,
        isFirstPage: true,
        keepPreviousItems: false,
      };
    }
    if (!results) {
      const stateUpdate: Partial<PaginatorState<T>> = {
        isLoading: false,
        ...params.positionBeforeReset,
      };
      this.state.partialNext(stateUpdate);
      return { stateCandidate: stateUpdate, targetInterval: null };
    }
    if (this.isPageOnlyStored(params)) {
      return this.placePage(
        { ...params, results, startsSeparateInterval: true, updateState: false },
        { endsQuery: true },
      );
    }
    return this.placePage({ ...params, results }, { endsQuery: true });
  }

  /**
   * Whether the page is only stored, leaving the active interval as it is, rather than shown:
   * - the interval it continues is no longer active (see {@link continuedIntervalIsInactive});
   * - a later claim on the active interval was made (see {@link claimIsSuperseded}).
   */
  private isPageOnlyStored(params: QueryPagePlacement<Q>): boolean {
    return this.continuedIntervalIsInactive(params) || this.claimIsSuperseded(params);
  }

  /**
   * Whether the interval the page continues stopped being active while the request ran, leaving
   * the page with no known place relative to the active interval.
   */
  private continuedIntervalIsInactive({
    continuesIntervalId,
  }: QueryPagePlacement<Q>): boolean {
    return (
      continuesIntervalId !== undefined && continuesIntervalId !== this._activeIntervalId
    );
  }

  /**
   * Whether an empty page (from the server or after `filterQueryResults`) keeps the loaded items
   * instead of blanking them: on a `keepPreviousItems` refresh or a next page, when `items` is
   * defined (`hasResults`). With `items` undefined there is nothing to keep, so the page sets `[]`.
   */
  private emptyPageKeepsLoadedItems({
    isFirstPage,
    keepPreviousItems,
  }: Pick<QueryPagePlacement<Q>, 'isFirstPage' | 'keepPreviousItems'>): boolean {
    return this.hasResults && (!!keepPreviousItems || !isFirstPage);
  }

  /**
   * Whether placing a page publishes its whole state: with `updateState`, or when the paginator's
   * own `updateState: false` query settles a list without items
   * ({@link emptyPageSettlesListWithoutItems}). Otherwise {@link publishStoredPage} publishes only
   * what the stored page changed.
   */
  private commitsPlacedState(
    placement: QueryPagePlacement<Q>,
    page: T[],
    { endsQuery }: { endsQuery: boolean },
  ): boolean {
    return (
      placement.updateState !== false ||
      (endsQuery && this.emptyPageSettlesListWithoutItems(placement, page))
    );
  }

  /**
   * Whether an empty, only-stored first page sets a list without items (`items` undefined) to
   * `[]`. Storing an empty page leaves nothing a later publish could show, so it is published now.
   * Not for a page at the caller's shape (`startsSeparateInterval`): it says nothing about the
   * list's own first page. Not for a superseded claim ({@link claimIsSuperseded}): the later claim
   * owns the list.
   */
  private emptyPageSettlesListWithoutItems(
    placement: QueryPagePlacement<Q>,
    page: T[],
  ): boolean {
    return (
      placement.isFirstPage &&
      page.length === 0 &&
      !this.hasResults &&
      !placement.startsSeparateInterval &&
      !this.claimIsSuperseded(placement)
    );
  }

  /** Whether a claim on the active interval followed the query's own (`activeIntervalClaim`). */
  private claimIsSuperseded({ activeIntervalClaim }: QueryPagePlacement<Q>): boolean {
    return (
      activeIntervalClaim !== undefined &&
      !this.isLatestActiveIntervalClaim(activeIntervalClaim)
    );
  }

  /**
   * Places a page in the paginator's intervals — in the interval it continues, or in an interval of
   * its own merged with the intervals it overlaps — and derives the cursors and the more-pages
   * flags. With `updateState` (the default), its interval becomes the shown one and the state is
   * published. Without it, the page is only stored, and published only if it landed in the active
   * interval, so the shown items never go stale. A page proven to reach the head of the dataset
   * makes its interval the only head (see {@link makeOnlyHead}). Where cursors are derived from the
   * interval (`config.deriveCursor`), an interval a headward page joins to the head interval
   * reaches the head, whatever the page says (see {@link inheritsHeadMark}).
   *
   * `endsQuery` says the page comes from the paginator's own query, which placing it ends: the
   * loading flag goes off, the last query error is cleared, and a first page goes to the offline
   * database. A page from a query the paginator did not run is placed without any of that, as one
   * of the paginator's own queries may still be running.
   */
  protected placePage(
    placement: QueryPagePlacement<Q> & { results: PaginationQueryReturnValue<T> },
    { endsQuery }: { endsQuery: boolean },
  ): ExecuteQueryReturnValue<T> {
    const {
      startsSeparateInterval,
      direction,
      isFirstPage,
      keepPreviousItems,
      queryShape,
      requestedPageSize,
      results,
      updateState = true,
    } = placement;
    const stateUpdate: Partial<PaginatorState<T>> = endsQuery
      ? { isLoading: false, lastQueryError: undefined }
      : {};

    const { items, headward, tailward } = results;
    // Filtering is a synchronous local predicate (see filterQueryResults), so placing the page
    // runs in a single tick. A subclass placing a page outside its own queries relies on this:
    // the page is in place as soon as this returns.
    const filteredItems = this.filterQueryResults(items);
    stateUpdate.items = filteredItems;

    const isJumpQuery = !!queryShape && this.isJumpQueryShape(queryShape);
    const isSeparateInterval = isJumpQuery || !!startsSeparateInterval;
    // Asked before the ingest, which may itself advance what the paginator knows about the head.
    const reachesHead =
      headward === null || this.pageReachesHead(items, queryShape) === true;
    const reachesTail = this.pageCursorReachesTail(tailward);
    // A non-destructive refresh merges page 1 into the interval it kept, so the ids that interval
    // held have to be read before the ingest below adds the page to it.
    const keptItemIds =
      isFirstPage && keepPreviousItems && !this.isCursorPagination && this.items?.length
        ? new Set(this.items.map((item) => this.getItemId(item)))
        : undefined;
    // Read before the ingest, which may merge them into the page's interval.
    const headIntervalIds = this.getHeadIntervalIds();
    // a first page is the head unless its query started it elsewhere (at a cursor)
    const isHead = reachesHead
      ? true
      : isJumpQuery
        ? undefined //head/tail doesn't apply / is unknown for this ingestion
        : (isFirstPage && this.isHeadPageQueryShape(queryShape)) ||
          (direction === 'headward' ? requestedPageSize > items.length : undefined);
    // even though the page is first, we have to compare the requested vs returned page size;
    // a first page queried towards the head says nothing about the tail
    const isTail = reachesTail
      ? true
      : isJumpQuery
        ? undefined //head/tail doesn't apply / is unknown for this ingestion
        : (isFirstPage && direction !== 'headward') || direction === 'tailward'
          ? requestedPageSize > items.length
          : undefined;
    const interval =
      this.ingestPage({
        page: stateUpdate.items,
        policy: isSeparateInterval ? 'strict-overlap-only' : 'auto',
        isHead,
        isTail,
        targetIntervalId: isSeparateInterval ? undefined : this._activeIntervalId,
      }) ??
      this.placeEmptyCompleteFirstPage({
        isFirstPage,
        isHead: !!isHead,
        isTail: !!isTail,
        isSeparateInterval,
        keepPreviousItems: !!keepPreviousItems,
        updateState,
      });
    const intervalReachesHead =
      reachesHead ||
      (!!interval && this.inheritsHeadMark(interval, direction, headIntervalIds));
    if (interval && updateState) {
      this.setActiveInterval(interval, { updateState: false });
      stateUpdate.items = this.intervalToItems(interval);
    } else if (
      updateState &&
      !filteredItems.length &&
      this.emptyPageKeepsLoadedItems({ isFirstPage, keepPreviousItems })
    ) {
      // `ingestPage` returns no interval for an empty page, so the loaded items are carried over.
      stateUpdate.items = this.items;
    }

    // The cursor comes from `config.deriveCursor` (derived from the ingested interval) or from the
    // extracted page (`headward`/`tailward`, `null` meaning the edge was hit).
    // The flags the derivation starts from. A page in the active interval continues that interval's
    // flags; a page in an interval of its own (a jump, or a page whose place relative to the active
    // interval is unknown) starts from that interval's own, as the active interval says nothing
    // about it.
    const continuesActiveIntervalFlags =
      !isSeparateInterval || (!!interval && this.isActiveInterval(interval));
    const knownFlags =
      continuesActiveIntervalFlags || !interval
        ? {
            cursor: this.cursor,
            hasMoreHead: this.hasMoreHead,
            hasMoreTail: this.hasMoreTail,
          }
        : {
            cursor: undefined,
            hasMoreHead: interval.hasMoreHead,
            hasMoreTail: interval.hasMoreTail,
          };
    if (this.isCursorPagination) {
      if (this.config.deriveCursor && interval) {
        const { cursor, hasMoreTail, hasMoreHead } = this.config.deriveCursor({
          direction,
          interval,
          queryShape,
          page: results.items,
          requestedPageSize,
          ...knownFlags,
        });
        stateUpdate.cursor = cursor;
        stateUpdate.hasMoreTail = hasMoreTail;
        stateUpdate.hasMoreHead = hasMoreHead;
      } else if (this.config.deriveCursor && direction && !isFirstPage) {
        // Nothing was ingested, so there is no interval to derive from: only the direction
        // paginated in is resolved and the other side keeps its cursor.
        stateUpdate.cursor =
          direction === 'headward'
            ? {
                headward: headward || null,
                tailward: this.cursor?.tailward ?? null,
              }
            : {
                headward: this.cursor?.headward ?? null,
                tailward: tailward || null,
              };
        if (direction === 'headward') stateUpdate.hasMoreHead = !!headward;
        else stateUpdate.hasMoreTail = !!tailward;
      } else {
        stateUpdate.cursor = {
          tailward: tailward || null,
          headward: headward || null,
        };
        stateUpdate.hasMoreTail = !!tailward;
        stateUpdate.hasMoreHead = !!headward;
      }
      if (interval && (intervalReachesHead || reachesTail)) {
        // The interval reaches an end of the dataset, whatever the derivation guessed from the
        // page's shape and size.
        const cursor = stateUpdate.cursor ?? this.cursor;
        stateUpdate.cursor = {
          headward: intervalReachesHead ? null : (cursor?.headward ?? null),
          tailward: reachesTail ? null : (cursor?.tailward ?? null),
        };
        if (intervalReachesHead) stateUpdate.hasMoreHead = false;
        if (reachesTail) stateUpdate.hasMoreTail = false;
      }
    } else {
      // todo: we could keep the offset in two directions (initial tailward offset would be taken from config.initialOffset)
      const startOffset = this.offset ?? 0;
      stateUpdate.offset = startOffset + items.length;
      // After a `keepPreviousItems` refresh whose page connects to the kept interval, continue from
      // the interval's end instead of re-fetching it.
      const lastPageItem = items[items.length - 1];
      if (
        interval &&
        keptItemIds &&
        lastPageItem &&
        keptItemIds.has(this.getItemId(lastPageItem))
      ) {
        stateUpdate.offset = Math.max(
          stateUpdate.offset,
          startOffset + this.intervalToItems(interval).length,
        );
      }
      // Only `hasMoreTail` depends on the page result: `hasMoreHead` was anchored at the reset
      // ({@link getStateBeforeFirstQuery}).
      stateUpdate.hasMoreTail = items.length >= this.pageSize;
      // A `keepPreviousItems` first page never publishes `getStateBeforeFirstQuery()`, so anchor
      // its `hasMoreHead` from the start offset here.
      if (isFirstPage) stateUpdate.hasMoreHead = (this.config.initialOffset ?? 0) > 0;
    }

    if (interval) {
      const resolvedHasMoreHead =
        typeof stateUpdate.hasMoreHead === 'boolean'
          ? stateUpdate.hasMoreHead
          : knownFlags.hasMoreHead;
      const resolvedHasMoreTail =
        typeof stateUpdate.hasMoreTail === 'boolean'
          ? stateUpdate.hasMoreTail
          : knownFlags.hasMoreTail;

      const wasHead = interval.isHead;
      interval.hasMoreHead = resolvedHasMoreHead;
      interval.hasMoreTail = resolvedHasMoreTail;
      interval.isHead = resolvedHasMoreHead === false;
      interval.isTail = resolvedHasMoreTail === false;
      // `isHead` is decided here, not at ingest: reflect a flip in `anchoredHead`.
      this.syncAnchoredHeadAfterHeadFlip(interval, wasHead);
      if (reachesHead && interval.isHead) this.makeOnlyHead(interval);
    } else if (!items.length && direction && !isSeparateInterval) {
      // An empty directional response continuing the active interval means the dataset edge was
      // reached, but `ingestPage` returns no interval for an empty page: flag the active interval,
      // or its `isHead`/`isTail` stay stale and the head never reads as loaded. An empty page whose
      // place relative to the active interval is unknown says nothing about it.
      const activeInterval = this._activeIntervalId
        ? this._itemIntervals.get(this._activeIntervalId)
        : undefined;
      if (activeInterval && !isLogicalInterval(activeInterval)) {
        if (direction === 'headward') {
          const wasHead = activeInterval.isHead;
          activeInterval.isHead = true;
          activeInterval.hasMoreHead = false;
          this.syncAnchoredHeadAfterHeadFlip(activeInterval, wasHead);
        } else if (direction === 'tailward') {
          activeInterval.isTail = true;
          activeInterval.hasMoreTail = false;
        }
      }
    }

    const state = endsQuery
      ? this.getStateAfterQuery(stateUpdate, isFirstPage)
      : { ...this.state.getLatestValue(), ...stateUpdate };
    // Committing the results is `commitsPlacedState`'s call; ending the query is not: an
    // uncommitted page still clears the `isLoading` that `executeQuery` published.
    if (this.commitsPlacedState(placement, filteredItems, { endsQuery })) {
      this.state.next(state);
    } else this.publishStoredPage({ endsQuery, interval, state });
    // Only the first page of the paginator's own query is cached; a later page cannot change it.
    if (endsQuery && isFirstPage) {
      this.populateOfflineDbAfterQuery({ items: state.items, queryShape });
    }

    return {
      stateCandidate: state,
      targetInterval: interval,
    };
  }

  /**
   * Publishes what placing an only-stored page changed (see {@link placePage}): the active interval
   * if the page landed in it, and the end of the query with `endsQuery`.
   */
  private publishStoredPage({
    endsQuery,
    interval,
    state,
  }: {
    endsQuery: boolean;
    interval: Interval | null;
    state: PaginatorState<T>;
  }) {
    const endsLoading = endsQuery && (this.isLoading || !!this.lastQueryError);
    const queryEnd = endsLoading ? { isLoading: false, lastQueryError: undefined } : {};
    if (interval && this.isActiveInterval(interval)) {
      const { cursor, hasMoreHead, hasMoreTail } = state;
      this.publishActiveInterval({ ...queryEnd, cursor, hasMoreHead, hasMoreTail });
    } else if (endsLoading) {
      this.state.partialNext(queryEnd);
    }
  }

  cancelScheduledQuery() {
    this._executeQueryDebounced.cancel();
  }

  /**
   * Returns the paginator to "never queried" (`items: undefined`). A query running meanwhile is
   * ignored (see {@link executeQuery}); a debounced query stays scheduled.
   */
  resetState() {
    this._stateResetCount++;
    // Nothing is loaded, so the next query is a first page again. A stale shape would make a
    // re-query with an unchanged shape a continuation, ingested without `isHead`. Cleared before
    // the publish below, whose subscribers read `isInitialized` / `hasLoadedPage`.
    this._lastQueryShape = undefined;
    this._pageSetWithoutQuery = false;
    this._offlineOnlyItemIds = undefined;
    this.state.next(this.initialState);
    this.setIntervals([]);
    this.setActiveInterval(undefined);
    this.clearIntervalViews();
  }

  /**
   * Releases this paginator's hold on its item content (unlinks every member ID from the shared
   * store, which otherwise pins a discarded owner) and cancels pending throttled publishes. A
   * teardown, not a reset: the owner is not reused.
   */
  dispose(): void {
    this._activeIntervalPublishThrottle?.cancelTimer();
    this._viewPublishThrottle?.cancelTimer();
    this._pendingViewChangedIds.clear();
    this._itemIndex.clear();
  }

  toTail = (params: Omit<PaginationQueryParams<Q>, 'direction' | 'queryShape'> = {}) =>
    this.executeQuery({ direction: 'tailward', ...params });

  toHead = (params: Omit<PaginationQueryParams<Q>, 'direction' | 'queryShape'> = {}) =>
    this.executeQuery({ direction: 'headward', ...params });

  toTailDebounced = (
    params: Omit<PaginationQueryParams<Q>, 'direction' | 'queryShape'> = {},
  ) => {
    this._executeQueryDebounced({ direction: 'tailward', ...params });
  };

  toHeadDebounced = (
    params: Omit<PaginationQueryParams<Q>, 'direction' | 'queryShape'> = {},
  ) => {
    this._executeQueryDebounced({ direction: 'headward', ...params });
  };

  reload = async () => {
    await this.toTail({ reset: 'yes' });
  };
}
