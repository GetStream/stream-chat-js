/**
 * The codes of a section failure that a new query can fix. Every other code, an unknown one
 * included, is final.
 *
 * @internal
 */
export const RETRYABLE_UNIFIED_SEARCH_ERROR_CODES: ReadonlySet<string> = new Set([
  'backend_timeout',
  'backend_unavailable',
  'not_returned',
]);

/**
 * One section of a unified search failed while the request itself may have succeeded. `code` is the
 * section's error code from the server (`backend_timeout`, `backend_unavailable`, `unsupported`,
 * `internal_error`, …), or `not_returned` when the answer left the section out.
 */
export class UnifiedSearchError extends Error {
  readonly code: string;

  constructor(code: string, message?: string) {
    super(message ?? `Unified search section failed: ${code}`);
    this.name = 'UnifiedSearchError';
    this.code = code;
  }
}
