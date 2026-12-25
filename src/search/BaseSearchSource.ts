import { StateStore } from '@stream-io/state-store';
import { debounce, type DebouncedFunc } from '../utils';
import type {
  QueryReturnValue,
  SearchSourceOptions,
  SearchSourceState,
  SearchSourceType,
} from './types';
import { isRetryableSearchError } from './searchStatus';

/**
 * Passed to a search source's `query()`. A source that issues requests forwards it as the request
 * options; one that resolves from local data may ignore the signal.
 */
export type SearchQueryOptions = {
  /** Aborted once a newer query supersedes this one. */
  signal?: AbortSignal;
};

export type DebounceOptions = {
  /** Applies to both short and long queries unless overridden by the options below. */
  debounceMs?: number;
  shortQueryDebounceMs?: number;
  longQueryDebounceMs?: number;
  shortQueryMaxLength?: number;
};

interface ISearchSource<T = any> {
  /**
   * Whether the source searches this text. Sending a query and the `idle` status both use it.
   * Without it, a source searches any non-empty text, or the empty one too with
   * `allowEmptySearchString`.
   */
  acceptsQuery?(text: string): boolean;

  activate(): void;

  canExecuteQuery(newSearchString?: string): boolean;

  deactivate(): void;

  /** Releases what the source holds outside itself. */
  dispose?(): void;

  /**
   * Whether a new query can fix this error: a UI offers "Try again" for it, and loading more stops
   * after an error that isn't. Without it, the base rule applies (see
   * {@link BaseSearchSource.isRetryableError}).
   */
  isRetryableError?(error: Error): boolean;

  /**
   * Whether this error says the source can't be searched at all, so a UI hides the source instead of
   * drawing a failure. Without it, no error does.
   */
  isUnavailableError?(error: Error): boolean;

  readonly hasNext: boolean;
  readonly hasResults: boolean;
  readonly initialState: SearchSourceState<T>;
  readonly isActive: boolean;
  readonly isLoading: boolean;
  readonly items: T[] | undefined;
  readonly lastQueryError: Error | undefined;
  /** The longest query the source searches, in code points after trimming. Unset: no limit. */
  readonly maxQueryLength?: number;
  readonly next: string | undefined | null;
  readonly offset: number | undefined;

  /** Takes again what {@link ISearchSource.dispose} released. */
  registerSubscriptions?(): void;

  resetState(): void;

  readonly searchQuery: string;

  readonly state: StateStore<SearchSourceState<T>>;
  readonly type: SearchSourceType;
}

export interface SearchSource<T = any> extends ISearchSource<T> {
  cancelScheduledQuery(): void;
  setDebounceOptions(options: DebounceOptions): void;
  search(text?: string): Promise<void> | undefined;
}

export interface SearchSourceSync<T = any> extends ISearchSource<T> {
  cancelScheduledQuery(): void;
  setDebounceOptions(options: DebounceOptions): void;
  search(text?: string): void;
}

// Debounce defaults are resolved by resolveDebounceOptions, not here.
const DEFAULT_SEARCH_SOURCE_OPTIONS: Required<
  Omit<SearchSourceOptions, keyof DebounceOptions | 'maxQueryLength'>
> = {
  pageSize: 10,
  allowEmptySearchString: false,
  resetOnNewSearchQuery: true,
} as const;

/**
 * How long loading more pauses after a failed query. A list that loads more by itself asks again
 * right after the failure (its content changed) and would repeat the request; a later scroll loads
 * the page.
 */
const LOAD_MORE_PAUSE_MS = 2000;

/** An explicit `debounceMs` applies to both buckets. The 500/300 defaults apply only without it. */
const resolveDebounceOptions = ({
  debounceMs,
  shortQueryDebounceMs,
  longQueryDebounceMs,
  shortQueryMaxLength,
}: DebounceOptions) => ({
  shortQueryDebounceMs: shortQueryDebounceMs ?? debounceMs ?? 500,
  longQueryDebounceMs: longQueryDebounceMs ?? debounceMs ?? 300,
  shortQueryMaxLength: shortQueryMaxLength ?? 2,
});

abstract class BaseSearchSourceBase<
  T,
  R extends void | Promise<void>,
> implements ISearchSource<T> {
  state: StateStore<SearchSourceState<T>>;
  pageSize: number;
  /** The longest query the source searches, in code points after trimming. Unset: no limit. */
  maxQueryLength?: number;
  protected allowEmptySearchString: boolean;
  protected resetOnNewSearchQuery: boolean;
  // assigned by setDebounceOptions, which the constructor always calls
  protected shortQueryDebounceMs!: number;
  protected longQueryDebounceMs!: number;
  protected shortQueryMaxLength!: number;
  protected searchDebounced!: DebouncedFunc<(searchString?: string) => R>;
  private lastQueryFailedAt = 0;
  abstract readonly type: SearchSourceType;

  protected constructor(options?: SearchSourceOptions) {
    const { pageSize, allowEmptySearchString, maxQueryLength, resetOnNewSearchQuery } = {
      ...DEFAULT_SEARCH_SOURCE_OPTIONS,
      ...options,
    };
    this.pageSize = pageSize;
    this.maxQueryLength = maxQueryLength;
    this.allowEmptySearchString = allowEmptySearchString;
    this.resetOnNewSearchQuery = resetOnNewSearchQuery;
    this.state = new StateStore<SearchSourceState<T>>(this.initialState);
    // `setDebounceOptions` is a field initializer, so it is already assigned here.
    this.setDebounceOptions(options ?? {});
  }

  abstract executeQuery(newSearchString?: string): R;

  setDebounceOptions = (options: DebounceOptions = {}) => {
    const resolved = resolveDebounceOptions(options);
    this.shortQueryDebounceMs = resolved.shortQueryDebounceMs;
    this.longQueryDebounceMs = resolved.longQueryDebounceMs;
    this.shortQueryMaxLength = resolved.shortQueryMaxLength;
    this.searchDebounced = debounce(
      (searchString?: string) => {
        const result = this.executeQuery(searchString);
        // The base `executeQuery()` has cleared it already; an override that doesn't call it hasn't.
        this.clearQueryScheduled();
        return result;
      },
      (searchString) => this.getDebounceMs(searchString),
    );
  };

  /**
   * Short queries match too much and are slow server-side, so they get a longer debounce.
   * Resolved per call, so the interval switches as the user keeps typing.
   */
  protected getDebounceMs = (searchString?: string) => {
    const { length } = searchString ?? this.searchQuery;
    return length <= this.shortQueryMaxLength
      ? this.shortQueryDebounceMs
      : this.longQueryDebounceMs;
  };

  /**
   * A new search query preempts an in-flight one; pagination waits for it to finish
   * and needs a next page to fetch.
   */
  protected canDispatchQuery(hasNewSearchQuery: boolean) {
    return hasNewSearchQuery || (!this.isLoading && this.hasNext);
  }

  /**
   * Schedules a query for `searchQuery` after the typing pause, or without it, loads the next page
   * of the current query. Loading more does nothing during the pause, so it can neither send the
   * old text nor replace the new one, and for 2 seconds after a failed query. A "Try again" button
   * calls `executeQuery()`, which retries at once.
   */
  search = (searchQuery?: string) => {
    if (typeof searchQuery === 'undefined') {
      if (!this.canLoadMore()) return undefined;
    } else if (!this.isQueryScheduled) {
      this.state.partialNext({ isQueryScheduled: true });
    }
    return this.searchDebounced(searchQuery);
  };

  /** Whether `search()` without a text loads the next page now, see {@link LOAD_MORE_PAUSE_MS}. */
  protected canLoadMore() {
    const failedRecently =
      !!this.lastQueryError && Date.now() - this.lastQueryFailedAt < LOAD_MORE_PAUSE_MS;
    return !this.isQueryScheduled && !failedRecently;
  }

  /**
   * Whether the source searches this text: a non-empty text, or the empty one too with
   * `allowEmptySearchString`. With `maxQueryLength` set, the text is trimmed first and may be at
   * most `maxQueryLength` code points long.
   *
   * @param text - The text to check.
   */
  acceptsQuery(text: string) {
    const queryText = this.getQueryText(text);
    if (!queryText) return this.allowEmptySearchString;
    return (
      typeof this.maxQueryLength === 'undefined' ||
      Array.from(queryText).length <= this.maxQueryLength
    );
  }

  /** The text a query sends for the typed one: trimmed when `maxQueryLength` is set. */
  protected getQueryText(text: string) {
    return typeof this.maxQueryLength === 'undefined' ? text : text.trim();
  }

  /**
   * Whether a new query can fix this error, so a UI offers "Try again". For an API error, when its
   * code is retryable or the request got no answer (offline, a network failure); for any other error,
   * always. After an error that isn't retryable, loading more stops; after a retryable one it only
   * pauses (see `search()`).
   *
   * @param error - The error a query failed with.
   */
  isRetryableError(error: Error) {
    return isRetryableSearchError(error);
  }

  /** Clears `isQueryScheduled`: a query runs now, or the scheduled one is dropped. */
  protected clearQueryScheduled() {
    if (this.isQueryScheduled) this.state.partialNext({ isQueryScheduled: false });
  }

  /** Drops the scheduled query, if any, and clears `isQueryScheduled`. */
  protected cancelScheduledRun() {
    this.searchDebounced.cancel();
    this.clearQueryScheduled();
  }

  protected get isQueryScheduled() {
    return !!this.state.getLatestValue().isQueryScheduled;
  }

  get lastQueryError() {
    return this.state.getLatestValue().lastQueryError;
  }

  get hasNext() {
    return this.state.getLatestValue().hasNext;
  }

  get hasResults() {
    return Array.isArray(this.state.getLatestValue().items);
  }

  get isActive() {
    return this.state.getLatestValue().isActive;
  }

  get isLoading() {
    return this.state.getLatestValue().isLoading;
  }

  get initialState(): SearchSourceState<T> {
    return {
      hasNext: true,
      isActive: false,
      isLoading: false,
      items: undefined,
      lastQueryError: undefined,
      next: undefined,
      offset: 0,
      searchQuery: '',
    };
  }

  get items() {
    return this.state.getLatestValue().items;
  }

  get next() {
    return this.state.getLatestValue().next;
  }

  get offset() {
    return this.state.getLatestValue().offset;
  }

  get searchQuery() {
    return this.state.getLatestValue().searchQuery;
  }

  activate = () => {
    if (this.isActive) return;
    this.state.partialNext({ isActive: true });
  };

  deactivate = () => {
    if (!this.isActive) return;
    this.state.partialNext({ isActive: false });
  };

  canExecuteQuery = (newSearchString?: string) => {
    const hasNewSearchQuery = typeof newSearchString !== 'undefined';
    const searchString = newSearchString ?? this.searchQuery;
    return !!(
      this.isActive &&
      this.canDispatchQuery(hasNewSearchQuery) &&
      this.acceptsQuery(searchString)
    );
  };

  protected getStateBeforeFirstQuery(newSearchString: string): SearchSourceState<T> {
    const initialState = this.initialState;
    const oldItems = this.items;
    const items = this.resetOnNewSearchQuery ? initialState.items : oldItems;
    return {
      ...initialState,
      items,
      isActive: this.isActive,
      isLoading: this.resetOnNewSearchQuery ? true : !oldItems,
      searchQuery: newSearchString,
    };
  }

  protected getStateAfterQuery(
    stateUpdate: Partial<SearchSourceState<T>>,
    isFirstPage: boolean,
  ): SearchSourceState<T> {
    const current = this.state.getLatestValue();
    return {
      ...current,
      lastQueryError: undefined, // cleared unless `stateUpdate` sets it
      ...stateUpdate,
      isLoading: false,
      items: isFirstPage
        ? stateUpdate.items
        : [...(this.items ?? []), ...(stateUpdate.items || [])],
    };
  }

  protected prepareStateForQuery(newSearchString?: string) {
    const hasNewSearchQuery = typeof newSearchString !== 'undefined';
    const searchString = newSearchString ?? this.searchQuery;

    // A query runs now, so `isQueryScheduled` is cleared in the same update.
    if (hasNewSearchQuery) {
      const { isQueryScheduled: _isQueryScheduled, ...stateBeforeFirstQuery } =
        this.getStateBeforeFirstQuery(newSearchString ?? '');
      this.state.next(stateBeforeFirstQuery);
    } else {
      this.state.partialNext(
        this.isQueryScheduled
          ? { isLoading: true, isQueryScheduled: false }
          : { isLoading: true },
      );
    }

    return { searchString: this.getQueryText(searchString), hasNewSearchQuery };
  }

  /**
   * Copies the page's warning into `lastQueryWarning`. A source that never returns one keeps the
   * field unset.
   */
  protected updateWarningStateFromQuery(
    result: QueryReturnValue<T>,
    stateUpdate: Partial<SearchSourceState<T>>,
  ) {
    if (
      typeof result.warning !== 'undefined' ||
      typeof this.state.getLatestValue().lastQueryWarning !== 'undefined'
    ) {
      stateUpdate.lastQueryWarning = result.warning;
    }
  }

  /** Stores a failed query's error, and pauses or stops loading more. */
  protected updateErrorStateFromQuery(
    error: Error,
    stateUpdate: Partial<SearchSourceState<T>>,
  ) {
    stateUpdate.lastQueryError = error;
    if (!this.isRetryableError(error)) stateUpdate.hasNext = false;

    this.lastQueryFailedAt = Date.now();
    // Loading more asked for while the page was loading would repeat it. A typed text stays.
    if (!this.isQueryScheduled) this.searchDebounced.cancel();
  }

  protected updatePaginationStateFromQuery(result: QueryReturnValue<T>) {
    const { items, next } = result;

    const stateUpdate: Partial<SearchSourceState<T>> = {};
    if (Object.prototype.hasOwnProperty.call(result, 'next')) {
      stateUpdate.next = next;
      stateUpdate.hasNext = !!next;
    } else {
      stateUpdate.offset = (this.offset ?? 0) + items.length;
      stateUpdate.hasNext = items.length === this.pageSize;
    }

    return stateUpdate;
  }

  resetState() {
    this.state.next(this.initialState);
  }

  resetStateAndActivate() {
    this.resetState();
    this.activate();
  }
}

export abstract class BaseSearchSource<T>
  extends BaseSearchSourceBase<T, Promise<void>>
  implements SearchSource<T>
{
  /** The query in flight, aborted when a newer one is dispatched. */
  protected queryAbortController: AbortController | null = null;

  protected abstract query(
    searchQuery: string,
    options?: SearchQueryOptions,
  ): Promise<QueryReturnValue<T>>;

  protected abstract filterQueryResults(items: T[]): T[] | Promise<T[]>;

  /**
   * Whether a request is running. `isLoading` stays false while a new text is searched with
   * `resetOnNewSearchQuery: false`.
   */
  protected get isQueryInFlight() {
    return !!this.queryAbortController;
  }

  protected canDispatchQuery(hasNewSearchQuery: boolean) {
    return (
      super.canDispatchQuery(hasNewSearchQuery) &&
      (hasNewSearchQuery || !this.isQueryInFlight)
    );
  }

  /** Returns true when a request was aborted. */
  protected abortInFlightQuery() {
    if (!this.queryAbortController) return false;
    this.queryAbortController.abort();
    this.queryAbortController = null;
    return true;
  }

  resetState() {
    // otherwise an in-flight response would repopulate the state we just cleared
    this.abortInFlightQuery();
    super.resetState();
  }

  async executeQuery(newSearchString?: string) {
    // Checked first, so the abort below always has a successor that clears `isLoading`.
    if (!this.canExecuteQuery(newSearchString)) {
      this.clearQueryScheduled();
      return;
    }

    this.abortInFlightQuery();
    const { signal } = (this.queryAbortController = new AbortController());

    const { hasNewSearchQuery, searchString } =
      this.prepareStateForQuery(newSearchString);

    let stateUpdate: Partial<SearchSourceState<T>> = {};
    try {
      const results = await this.query(searchString, { signal });
      if (!results) return;

      const { items } = results;
      stateUpdate = this.updatePaginationStateFromQuery(results);
      this.updateWarningStateFromQuery(results, stateUpdate);
      stateUpdate.items = await this.filterQueryResults(items);
    } catch (e) {
      if (!signal.aborted) this.updateErrorStateFromQuery(e as Error, stateUpdate);
    } finally {
      // A newer query owns the state: publishing here would overwrite it with a stale result.
      if (!signal.aborted) {
        this.queryAbortController = null;
        this.state.next(this.getStateAfterQuery(stateUpdate, hasNewSearchQuery));
      }
    }
  }

  cancelScheduledQuery() {
    this.cancelScheduledRun();
    // No successor will clear `isLoading`, and the aborted query's `finally` skips the write.
    if (this.abortInFlightQuery() && this.isLoading) {
      this.state.partialNext({ isLoading: false });
    }
  }
}

// Queries resolve locally: nothing to cancel, only the debounce applies.
export abstract class BaseSearchSourceSync<T>
  extends BaseSearchSourceBase<T, void>
  implements SearchSourceSync<T>
{
  protected abstract query(searchQuery: string): QueryReturnValue<T>;

  protected abstract filterQueryResults(items: T[]): T[];

  executeQuery(newSearchString?: string) {
    if (!this.canExecuteQuery(newSearchString)) {
      this.clearQueryScheduled();
      return;
    }

    const { hasNewSearchQuery, searchString } =
      this.prepareStateForQuery(newSearchString);

    let stateUpdate: Partial<SearchSourceState<T>> = {};
    try {
      const results = this.query(searchString);
      if (!results) return;

      const { items } = results;
      stateUpdate = this.updatePaginationStateFromQuery(results);
      this.updateWarningStateFromQuery(results, stateUpdate);
      stateUpdate.items = this.filterQueryResults(items);
    } catch (e) {
      this.updateErrorStateFromQuery(e as Error, stateUpdate);
    } finally {
      this.state.next(this.getStateAfterQuery(stateUpdate, hasNewSearchQuery));
    }
  }

  cancelScheduledQuery() {
    this.cancelScheduledRun();
  }
}
