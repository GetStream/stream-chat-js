import type { EnrichedCollectionResponse } from '../gen/models';
import type { LocalMessage, MessageResponse } from '../types';

/**
 * - `resolved`: the server returned the collection.
 * - `not-found`: the collection does not exist, was deleted, or is owned by a user.
 * - `pending`: the reference was added on this device and the server has not answered yet.
 * - `unavailable`: the server could not look the collections up for this copy, or the request that
 *   added the reference failed; a later read or a retry can resolve it. A scheduled message is never
 *   resolved, so each of its references reads as `unavailable` until the message is sent.
 */
export type MessageCollectionState = 'resolved' | 'not-found' | 'pending' | 'unavailable';

export type MessageCollection = {
  /** The reference as the message carries it, `name:id`. */
  ref: string;
  state: MessageCollectionState;
  /** Present when the server returned an entry for the reference, whatever its `status`. */
  collection?: EnrichedCollectionResponse;
};

type MessageWithCollections = Pick<
  LocalMessage | MessageResponse,
  'collection_refs' | 'collections'
> & { status?: LocalMessage['status'] };

/**
 * The collections a message references, in the order of its `collection_refs`.
 *
 * The server resolves every reference of a copy it sends, so a reference with no entry was added
 * by a send or edit on this device, or comes from a copy whose lookup failed, which carries no
 * `collections` at all. The reference is pending while that request is in flight.
 *
 * Scheduled messages carry no `collections`, so their references read as `unavailable`. Show them
 * as unresolved rather than as an error, since no retry resolves them before the message is sent.
 */
export const getMessageCollections = (
  message: MessageWithCollections | null | undefined,
): MessageCollection[] => {
  if (!message?.collection_refs?.length) return [];

  const { collection_refs: refs, collections, status } = message;

  return refs.map((ref) => {
    const collection = collections?.[ref];
    if (collection) {
      const state: MessageCollectionState =
        collection.status === 'ok'
          ? 'resolved'
          : collection.status === 'notfound'
            ? 'not-found'
            : 'unavailable';
      return { collection, ref, state };
    }
    const pending = status !== 'failed' && (!!collections || status === 'sending');
    return { ref, state: pending ? 'pending' : 'unavailable' };
  });
};
