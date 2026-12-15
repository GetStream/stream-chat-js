import type { SearchSource } from './BaseSearchSource';
import type { SearchController } from './SearchController';
import {
  RETRYABLE_UNIFIED_SEARCH_ERROR_CODES,
  UnifiedSearchError,
} from './unifiedSearch/UnifiedSearchError';
import { isAPIError, isErrorRetryable, isTransportFailure } from '../errors';

/** What a UI draws for one search source; see {@link getSearchSourceStatus}. */
export type SearchSourceStatus =
  | { status: 'idle' | 'loading' | 'results' | 'empty' | 'unavailable' }
  | { status: 'failed'; error: Error; retryable: boolean };

/** What a UI draws for the whole search; see {@link getSearchStatus}. */
export type SearchStatus =
  | { status: 'idle' | 'loading' | 'sections' | 'no_results' }
  | { status: 'failed'; error: Error; retryable: boolean };

/** A source status that keeps the error of an `unavailable` source, which `getSearchStatus` needs. */
type SourceStatusWithError =
  | { status: 'idle' | 'loading' | 'results' | 'empty' }
  | { status: 'unavailable'; error: Error }
  | { status: 'failed'; error: Error; retryable: boolean };

/**
 * The base retry rule: an API error is retryable when its code is (see `APIErrorCodes`) or when the
 * request never got an answer (offline, a network failure); any other error is retryable. Any error
 * with a `code` counts as an API error, so a `UnifiedSearchError` is final here: its sections
 * override `isRetryableError()`.
 *
 * @internal
 */
export const isRetryableSearchError = (error: unknown): boolean => {
  if (typeof error !== 'object' || error === null) return true;
  if (!isAPIError(error as Error)) return true;
  return isErrorRetryable(error as Error & { code: number }) || isTransportFailure(error);
};

/**
 * The HTTP status of a failed request, read from the error or its response.
 *
 * @internal
 */
export const getHttpStatus = (error: Error) => {
  const { response, status } = error as {
    response?: { status?: unknown };
    status?: unknown;
  };
  return status ?? response?.status;
};

/**
 * Whether a final error says the source can't be searched at all, so a UI hides it rather than
 * drawing a failure: a section code that no new query fixes, or HTTP 403.
 */
const isUnavailableError = (error: Error) =>
  error instanceof UnifiedSearchError
    ? !RETRYABLE_UNIFIED_SEARCH_ERROR_CODES.has(error.code)
    : getHttpStatus(error) === 403;

const acceptsQuery = (source: SearchSource, text: string) => {
  if (source.acceptsQuery) return source.acceptsQuery(text);
  // The check a source had before `acceptsQuery()`.
  const { allowEmptySearchString } = source as { allowEmptySearchString?: unknown };
  return !!text || !!allowEmptySearchString;
};

const isRetryableError = (source: SearchSource, error: Error) =>
  source.isRetryableError
    ? source.isRetryableError(error)
    : isRetryableSearchError(error);

const resolveSearchSourceStatus = (
  searchController: SearchController,
  source: SearchSource,
): SourceStatusWithError => {
  const text = searchController.searchQuery ?? '';
  const { isLoading, isQueryScheduled, items, lastQueryError, searchQuery } =
    source.state.getLatestValue();

  if (!acceptsQuery(source, text)) return { status: 'idle' };
  if (isQueryScheduled || (isLoading && !items?.length)) return { status: 'loading' };
  // Rows the source has for another text are not results for this one.
  if (searchQuery !== text) return { status: 'idle' };
  if (items?.length) return { status: 'results' };
  if (lastQueryError) {
    const retryable = isRetryableError(source, lastQueryError);
    if (!retryable && isUnavailableError(lastQueryError)) {
      return { status: 'unavailable', error: lastQueryError };
    }
    return { status: 'failed', error: lastQueryError, retryable };
  }
  if (Array.isArray(items)) return { status: 'empty' };
  return { status: 'idle' };
};

/**
 * What a UI draws for one search source, for the controller's current text:
 *
 * - `idle`: the source doesn't search this text, or hasn't searched it (yet);
 * - `loading`: the typing pause, or the first page is loading;
 * - `results`: the source has rows. A next page that is loading or failed keeps this status;
 * - `unavailable`: the source failed with an error that says it can't be searched (a unified search
 *   section code no query fixes, or HTTP 403). A UI hides it;
 * - `failed`: the first page failed. `retryable` comes from `source.isRetryableError()`;
 * - `empty`: the source answered with no rows.
 *
 * @param searchController - The controller whose `searchQuery` is the text being searched.
 * @param source - The source to describe, usually one of the controller's sources.
 */
export function getSearchSourceStatus(
  searchController: SearchController,
  source: SearchSource,
): SearchSourceStatus {
  const resolved = resolveSearchSourceStatus(searchController, source);
  return resolved.status === 'unavailable' ? { status: 'unavailable' } : resolved;
}

/**
 * What a UI draws for the whole search, from the statuses of the controller's active sources
 * (see {@link getSearchSourceStatus}). Sources that are `idle` don't count.
 *
 * - `idle`: no active source searches the text;
 * - `sections`: some source has rows, or a source failed next to sources that are empty or
 *   unavailable. A UI draws each source that isn't hidden;
 * - `loading`: no source has rows yet and some are loading;
 * - `failed`: every source failed or is unavailable. `retryable` when any of them is, and `error`
 *   from a retryable one if there is one, else from the first;
 * - `no_results`: every source is empty or unavailable.
 *
 * @param searchController - The controller to describe.
 */
export function getSearchStatus(searchController: SearchController): SearchStatus {
  const statuses = searchController.activeSources
    .map((source) => resolveSearchSourceStatus(searchController, source))
    .filter(({ status }) => status !== 'idle');

  if (!statuses.length) return { status: 'idle' };
  if (statuses.some(({ status }) => status === 'results')) return { status: 'sections' };
  if (statuses.some(({ status }) => status === 'loading')) return { status: 'loading' };

  const failures = statuses.filter(
    (s): s is Extract<SourceStatusWithError, { error: Error }> =>
      s.status === 'failed' || s.status === 'unavailable',
  );
  if (failures.length === statuses.length) {
    const retryableFailure = failures.find((s) => s.status === 'failed' && s.retryable);
    return {
      status: 'failed',
      error: (retryableFailure ?? failures[0]).error,
      retryable: !!retryableFailure,
    };
  }

  if (statuses.every(({ status }) => status === 'empty' || status === 'unavailable')) {
    return { status: 'no_results' };
  }
  return { status: 'sections' };
}
