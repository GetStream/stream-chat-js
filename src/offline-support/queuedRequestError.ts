const queuedRequestErrors = new WeakSet<object>();

/** @internal */
export const markQueuedRequestError = (error: unknown) => {
  if (typeof error === 'object' && error !== null) queuedRequestErrors.add(error);
};

/**
 * Whether an operation rejected with this error while its request waits in the offline queue, which
 * sends it once the client is back online. Scheduled message operations mark their errors this way.
 */
export const isQueuedRequestError = (error: unknown) =>
  typeof error === 'object' && error !== null && queuedRequestErrors.has(error);
