export type SearchSourceState<T = any> = {
  hasNext: boolean;
  isActive: boolean;
  isLoading: boolean;
  items: T[] | undefined;
  searchQuery: string;
  lastQueryError?: Error;
  next?: string | null;
  offset?: number;
  /**
   * True during the typing pause: `search(text)` scheduled a query that has not run yet. A UI shows
   * loading from here, before the request goes out.
   */
  isQueryScheduled?: boolean;
  /**
   * The warning the latest answered page came with (see {@link QueryReturnValue.warning}), such as
   * a note that the results may be incomplete. Cleared by a new search query.
   */
  lastQueryWarning?: string;
};

export type SearchSourceOptions = {
  /** Debounce interval for short and long queries, unless overridden by the options below. */
  debounceMs?: number;
  /**
   * Debounce interval for queries no longer than `shortQueryMaxLength` (low selectivity, expensive
   * server-side). Defaults to `debounceMs`, else 500ms.
   */
  shortQueryDebounceMs?: number;
  /** Debounce interval for longer queries. Defaults to `debounceMs`, else 300ms. */
  longQueryDebounceMs?: number;
  /** Query length (inclusive) that still counts as short. Defaults to 2. */
  shortQueryMaxLength?: number;
  pageSize?: number;
  /** Allows queries with an empty search string. Defaults to `false`. */
  allowEmptySearchString?: boolean;
  /** Clears loaded items when a new search query starts. Defaults to `true`. */
  resetOnNewSearchQuery?: boolean;
  /**
   * The longest query the source searches, in code points, counted after trimming. The text is sent
   * trimmed, and a longer one is not sent. Unset by default: no limit, and the text is not trimmed.
   */
  maxQueryLength?: number;
};

export type SearchSourceType = 'channels' | 'users' | 'messages' | (string & {});
export type QueryReturnValue<T> = {
  items: T[];
  next?: string | null;
  /** A warning the server returned with this page. Copied to `SearchSourceState.lastQueryWarning`. */
  warning?: string;
};
