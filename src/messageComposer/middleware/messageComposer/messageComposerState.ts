import type {
  MessageComposerMiddlewareState,
  MessageCompositionMiddleware,
  MessageDraftComposerMiddlewareValueState,
  MessageDraftCompositionMiddleware,
} from './types';
import type { MessageComposer } from '../../messageComposer';
import type { LocalMessage } from '../../../types';
import type { MiddlewareHandlerParams } from '../../../middleware';

/**
 * The edited message's resolved collections that the composed references keep. A reference added in
 * this composition has no entry until the server answers, which `getMessageCollections` reads as pending.
 */
const pickResolvedCollections = (
  collections: LocalMessage['collections'],
  collectionRefs: string[],
): NonNullable<LocalMessage['collections']> =>
  Object.fromEntries(
    collectionRefs.flatMap((ref) =>
      collections?.[ref] ? [[ref, collections[ref]]] : [],
    ),
  );

export const createMessageComposerStateCompositionMiddleware = (
  composer: MessageComposer,
): MessageCompositionMiddleware => ({
  id: 'stream-io/message-composer-middleware/own-state',
  handlers: {
    compose: ({
      state,
      next,
    }: MiddlewareHandlerParams<MessageComposerMiddlewareState>) => {
      const payload: Pick<
        LocalMessage,
        'collection_refs' | 'poll_id' | 'quoted_message_id' | 'show_in_channel'
      > = {};
      if (composer.quotedMessage) {
        payload.quoted_message_id = composer.quotedMessage.id;
      }
      if (composer.pollId) {
        payload.poll_id = composer.pollId;
      }

      if (composer.showReplyInChannel) {
        payload.show_in_channel = true;
      }

      // An edit that removed every reference sends the empty list, so the edited copy drops them too.
      const sendsCollectionRefs =
        composer.collectionRefs.length > 0 ||
        !!composer.editedMessage?.collection_refs?.length;
      if (sendsCollectionRefs) {
        payload.collection_refs = composer.collectionRefs;
      }

      return next({
        ...state,
        localMessage: {
          ...state.localMessage,
          ...payload,
          ...(sendsCollectionRefs
            ? {
                collections: pickResolvedCollections(
                  composer.editedMessage?.collections,
                  composer.collectionRefs,
                ),
              }
            : {}),
          quoted_message: composer.quotedMessage ?? undefined,
        },
        message: {
          ...state.message,
          ...payload,
        },
      });
    },
  },
});

export const createDraftMessageComposerStateCompositionMiddleware = (
  composer: MessageComposer,
): MessageDraftCompositionMiddleware => ({
  id: 'stream-io/message-composer-middleware/draft-own-state',
  handlers: {
    compose: ({
      state,
      next,
    }: MiddlewareHandlerParams<MessageDraftComposerMiddlewareValueState>) => {
      const payload: Pick<
        LocalMessage,
        'collection_refs' | 'poll_id' | 'quoted_message_id' | 'show_in_channel'
      > = {};
      if (composer.quotedMessage) {
        payload.quoted_message_id = composer.quotedMessage.id;
      }
      if (composer.pollId) {
        payload.poll_id = composer.pollId;
      }

      if (composer.showReplyInChannel) {
        payload.show_in_channel = true;
      }

      if (composer.collectionRefs.length) {
        payload.collection_refs = composer.collectionRefs;
      }

      return next({
        ...state,
        draft: {
          ...state.draft,
          ...payload,
        },
      });
    },
  },
});
