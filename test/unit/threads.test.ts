import { generateChannel } from './test-utils/generateChannel';
import { generateMsg } from './test-utils/generateMessage';
import { generateThreadResponse } from './test-utils/generateThreadResponse';
import { getClientWithUser } from './test-utils/getClient';
import { formatMessage, generateUUIDv4 as uuidv4 } from '../../src/utils';
import { chatLoggerSystem } from '../../src/logger';

import sinon from 'sinon';
import {
  Channel,
  type ChannelMemberResponse,
  ChannelResponse,
  ChannelWatchStatus,
  MessageRequest,
  MessageResponse,
  StreamChat,
  Thread,
  ThreadManager,
  ThreadStateResponse,
  THREAD_MANAGER_INITIAL_STATE,
} from '../../src';

import { describe, it, beforeEach, expect, afterEach, onTestFinished, vi } from 'vitest';
import { dateToNs, msToNs, nowNs } from '../../src/utils/time';
import { convertDateToTimestamp } from './test-utils/time';
import { MockOfflineDB } from './offline-support/MockOfflineDB';

const TEST_USER_ID = 'observer';

describe('Threads 2.0', () => {
  let client: StreamChat;
  let channelResponse: ChannelResponse;
  let channel: Channel;
  let parentMessageResponse: MessageResponse;
  let threadManager: ThreadManager;

  function createTestThread({
    channelOverrides = {},
    parentMessageOverrides = {},
    ...overrides
  }: Partial<ThreadStateResponse> & {
    channelOverrides?: Partial<ChannelResponse>;
    parentMessageOverrides?: Partial<MessageResponse>;
  } = {}) {
    return new Thread({
      client,
      threadData: generateThreadResponse(
        { ...channelResponse, ...channelOverrides },
        { ...parentMessageResponse, ...parentMessageOverrides },
        overrides,
      ),
    });
  }

  // What `client.getThread` answers, for stubbing `Thread.reload()`.
  function createGetThreadResponse({
    parentMessageOverrides = {},
    ...overrides
  }: Partial<ThreadStateResponse> & {
    parentMessageOverrides?: Partial<MessageResponse>;
  } = {}) {
    return {
      thread: generateThreadResponse(
        channelResponse,
        { ...parentMessageResponse, ...parentMessageOverrides },
        overrides,
      ),
    };
  }

  function createMinimalThread({
    parentMessageOverrides = {},
    draft,
  }: {
    parentMessageOverrides?: Partial<MessageResponse>;
    draft?: {
      channel_cid: string;
      created_at: string;
      message: { id: string; text: string; parent_id?: string };
      parent_id?: string;
    };
  } = {}) {
    return new Thread({
      client,
      channel,
      parentMessage: { ...parentMessageResponse, ...parentMessageOverrides },
      draft,
    });
  }

  // Threads get client events through `client.threads`, as polls do through `client.polls`.
  function subscribeThread(thread: Thread) {
    client.threads.registerSubscriptions();
    client.threads.register(thread);
  }

  // The messagePaginator is the sole reply source (Thread.state.replies was removed).
  const repliesOf = (thread: Thread) =>
    thread.messagePaginator.state.getLatestValue().items ?? [];

  // A realistic reply carries a cid + parent_id so it passes the reply paginator's client-side
  // filter ({ cid, parent_id }) and shows up in messagePaginator.state.items (the rendered list).
  // Without cid, ingestItem indexes the message but the filter excludes it from state.items.
  const makeReply = (overrides: Partial<MessageResponse> = {}) =>
    generateMsg({
      cid: channel.cid,
      parent_id: parentMessageResponse.id,
      ...overrides,
    }) as MessageResponse;

  beforeEach(() => {
    client = new StreamChat('apiKey');
    client._setUser({ id: TEST_USER_ID });
    channelResponse = generateChannel({
      channel: { id: uuidv4(), members: [], custom: { name: 'Test channel' } },
    }).channel as ChannelResponse;
    channel = client.channelManager.ensure({
      type: channelResponse.type,
      id: channelResponse.id,
    });
    channel.initialized = true;
    parentMessageResponse = generateMsg() as MessageResponse;
    threadManager = new ThreadManager({ client });
  });

  describe('Thread', () => {
    it("applies the thread channel's server config to a channel never queried", () => {
      const thread = createTestThread({
        channelOverrides: {
          config: { mark_types: ['played'] } as ChannelResponse['config'],
        },
      });

      expect(thread.channel.config.markTypes).to.deep.equal(['played']);
    });

    it('initializes properly', () => {
      const threadResponse = generateThreadResponse(
        channelResponse,
        parentMessageResponse,
      );
      // mimic pre-cached channel with existing members
      channel._hydrateMembers({ members: [{ user: { id: TEST_USER_ID } }] });
      const thread = new Thread({ client, threadData: threadResponse });
      const state = thread.state.getLatestValue();

      expect(threadResponse.channel.members).to.have.lengthOf(0);
      expect(threadResponse.read).to.have.lengthOf(0);
      expect(state.read).to.have.keys([TEST_USER_ID]);

      expect(thread.channel.state.members).to.have.keys([TEST_USER_ID]);
      expect(thread.id).to.equal(parentMessageResponse.id);
      // @ts-expect-error `name` is a custom property
      expect(thread.channel.data?.name).to.equal(channelResponse.name);
      expect(thread.messagePaginator.sort).to.deep.equal([
        { field: 'created_at', direction: -1 },
      ]);
      expect(thread.messagePaginator.requestSort).to.deep.equal([
        { field: 'created_at', direction: -1 },
      ]);
      expect(thread.messagePaginator.itemOrder).to.deep.equal([
        { field: 'created_at', direction: 1 },
      ]);
      expect(thread.messagePaginator.pageSize).to.equal(50);
    });

    it('seeds the reply paginator from latest_replies (complete window -> no older to load)', () => {
      const reply1 = generateMsg({
        parent_id: parentMessageResponse.id,
      }) as MessageResponse;
      const reply2 = generateMsg({
        parent_id: parentMessageResponse.id,
      }) as MessageResponse;
      const thread = createTestThread({
        latest_replies: [reply1, reply2],
        reply_count: 2,
      });

      const paginatorState = thread.messagePaginator.state.getLatestValue();
      expect(paginatorState.items).to.have.lengthOf(2);
      expect(paginatorState.items?.map((reply) => reply.id)).to.have.members([
        reply1.id,
        reply2.id,
      ]);
      // latest_replies already held every reply, so there is nothing older to fetch
      expect(paginatorState.hasMoreTail).to.be.false;
    });

    it('seeds the reply paginator and keeps hasMoreTail for a partial latest_replies window', () => {
      const reply1 = generateMsg({
        parent_id: parentMessageResponse.id,
      }) as MessageResponse;
      const reply2 = generateMsg({
        parent_id: parentMessageResponse.id,
      }) as MessageResponse;
      const thread = createTestThread({
        latest_replies: [reply1, reply2],
        reply_count: 10,
      });

      const paginatorState = thread.messagePaginator.state.getLatestValue();
      expect(paginatorState.items).to.have.lengthOf(2);
      // older replies exist beyond the most-recent window -> still paginable
      expect(paginatorState.hasMoreTail).to.be.true;
      // seeding records a query shape (isInitialized) so the first paginate continues from this
      // page instead of first-page-resetting (wiping items + re-fetching page 1).
      expect(thread.messagePaginator.isInitialized).to.be.true;
    });

    it('leaves the reply paginator unseeded (items undefined, not initialized) with no latest_replies', () => {
      const thread = createTestThread({ latest_replies: [], reply_count: 0 });
      expect(thread.messagePaginator.state.getLatestValue().items).to.be.undefined;
      expect(thread.messagePaginator.isInitialized).to.be.false;
    });

    it('sets the reply paginator queried latestMessageAt from the thread last_message_at', () => {
      const thread = createTestThread({
        latest_replies: [],
        reply_count: 0,
        last_message_at: convertDateToTimestamp('2030-01-01T00:00:00.000Z'),
      });
      // The server floor seeds the sort key even with no replies loaded to display.
      expect(thread.messagePaginator.latestMessageAt).to.equal(
        convertDateToTimestamp('2030-01-01T00:00:00.000Z'),
      );
      expect(thread.messagePaginator.latestMessage).to.be.null;
    });

    it('sets the queried latestMessageAt from each hydrated response, also an earlier one', () => {
      const thread = createTestThread({
        latest_replies: [],
        reply_count: 0,
        last_message_at: convertDateToTimestamp('2030-01-01T00:00:00.000Z'),
      });

      // the newest reply was hard-deleted: the response's earlier time replaces the known one
      thread.hydrateState(
        createGetThreadResponse({
          latest_replies: [],
          reply_count: 0,
          last_message_at: convertDateToTimestamp('2029-01-01T00:00:00.000Z'),
        }).thread,
        { reconcile: {} },
      );
      expect(thread.messagePaginator.latestMessageAt).to.equal(
        convertDateToTimestamp('2029-01-01T00:00:00.000Z'),
      );

      // also when hydrated without reconcile options, which replaces the loaded replies
      thread.hydrateState(
        createGetThreadResponse({
          latest_replies: [],
          reply_count: 0,
          last_message_at: convertDateToTimestamp('2028-01-01T00:00:00.000Z'),
        }).thread,
      );
      expect(thread.messagePaginator.latestMessageAt).to.equal(
        convertDateToTimestamp('2028-01-01T00:00:00.000Z'),
      );
    });

    it('initializes properly without threadData', () => {
      const thread = createMinimalThread();
      const state = thread.state.getLatestValue();

      expect(thread.id).to.equal(parentMessageResponse.id);
      expect(thread.channel.cid).to.equal(channel.cid);
      expect(state.parentMessage.id).to.equal(parentMessageResponse.id);
      expect(repliesOf(thread)).to.deep.equal([]);
      expect(state.participants).to.deep.equal([]);
      expect(state.custom).to.deep.equal({});
      expect(state.read).to.have.keys([TEST_USER_ID]);
      expect(thread.messagePaginator.sort).to.deep.equal([
        { field: 'created_at', direction: -1 },
      ]);
      expect(thread.messagePaginator.requestSort).to.deep.equal([
        { field: 'created_at', direction: -1 },
      ]);
      expect(thread.messagePaginator.itemOrder).to.deep.equal([
        { field: 'created_at', direction: 1 },
      ]);
      expect(thread.messagePaginator.pageSize).to.equal(50);
    });

    it('throws if minimal init parent message id is missing', () => {
      expect(() =>
        createMinimalThread({
          parentMessageOverrides: { id: '' },
        }),
      ).to.throw();
    });

    it('accepts draft in minimal init path', () => {
      const draftId = uuidv4();
      const thread = createMinimalThread({
        draft: {
          channel_cid: channel.cid,
          created_at: nowNs(),
          message: {
            id: draftId,
            text: 'draft text',
            parent_id: parentMessageResponse.id,
          },
          parent_id: parentMessageResponse.id,
        },
      });

      expect(thread.messageComposer.draftId).to.equal(draftId);
    });

    describe('Methods', () => {
      describe('upsertReplyLocally', () => {
        it('prevents inserting a new message that does not belong to the associated thread', () => {
          const thread = createTestThread();
          const message = generateMsg() as MessageResponse;
          expect(() => thread.upsertReplyLocally({ message })).to.throw();
        });

        it('inserts a new message that belongs to the associated thread', () => {
          const thread = createTestThread();
          const message = makeReply({ parent_id: thread.id });
          expect(repliesOf(thread)).to.have.lengthOf(0);

          thread.upsertReplyLocally({ message });

          const replies = repliesOf(thread);
          expect(replies).to.have.lengthOf(1);
          expect(replies[0].id).to.equal(message.id);
        });

        it('updates existing message', () => {
          const message = makeReply({ text: 'aaa' });
          const thread = createTestThread({ latest_replies: [message], reply_count: 1 });
          const udpatedMessage = { ...message, text: 'bbb' };

          const repliesBefore = repliesOf(thread);
          expect(repliesBefore).to.have.lengthOf(1);
          expect(repliesBefore[0].id).to.equal(message.id);
          expect(repliesBefore[0].text).to.not.equal(udpatedMessage.text);

          thread.upsertReplyLocally({ message: udpatedMessage });

          const repliesAfter = repliesOf(thread);
          expect(repliesAfter).to.have.lengthOf(1);
          expect(repliesAfter[0].text).to.equal(udpatedMessage.text);
        });

        it('updates optimistically added message', () => {
          const optimisticMessage = makeReply({
            text: 'aaa',
            created_at: convertDateToTimestamp(new Date('2020-01-01T00:00:00Z')),
          }) as MessageResponse;

          const message = makeReply({
            text: 'bbb',
            created_at: convertDateToTimestamp(new Date('2020-01-01T00:00:10Z')),
          }) as MessageResponse;

          const thread = createTestThread({
            latest_replies: [optimisticMessage, message],
            reply_count: 2,
          });
          const updatedMessage: MessageResponse = {
            ...optimisticMessage,
            text: 'ccc',
            created_at: convertDateToTimestamp(new Date('2020-01-01T00:00:20Z')),
          };

          const repliesBefore = repliesOf(thread);
          expect(repliesBefore).to.have.lengthOf(2);
          expect(repliesBefore[0].id).to.equal(optimisticMessage.id);
          expect(repliesBefore[0].text).to.equal('aaa');
          expect(repliesBefore[1].id).to.equal(message.id);

          thread.upsertReplyLocally({ message: updatedMessage, timestampChanged: true });

          // Updating the optimistic reply with a newer created_at repositions it after `message`.
          const repliesAfter = repliesOf(thread);
          expect(repliesAfter).to.have.lengthOf(2);
          expect(repliesAfter[0].id).to.equal(message.id);
          expect(repliesAfter[1].id).to.equal(optimisticMessage.id);
          expect(repliesAfter[1].text).to.equal('ccc');
        });
      });

      describe('updateParentMessageLocally', () => {
        // A parent message lists only the users who replied; the thread also counts its author.
        it('keeps participants the parent message does not list', () => {
          const thread = createTestThread({
            thread_participants: [
              { user_id: 'parent-author', user: { id: 'parent-author' } },
              { user_id: 'replier', user: { id: 'replier' } },
            ] as ThreadStateResponse['thread_participants'],
          });
          thread.registerSubscriptions();

          thread.updateParentMessageLocally({
            message: generateMsg({
              id: parentMessageResponse.id,
              thread_participants: [{ id: 'replier' }, { id: 'new-replier' }],
            }) as MessageResponse,
          });

          expect(
            thread.state.getLatestValue().participants?.map((p) => p.user_id),
          ).to.deep.equal(['parent-author', 'replier', 'new-replier']);
        });

        it('prevents updating a parent message if the ids do not match', () => {
          const thread = createTestThread();
          const message = generateMsg() as MessageResponse;
          expect(() => thread.updateParentMessageLocally({ message })).to.throw();
        });

        it('updates parent message and related top-level properties', () => {
          const thread = createTestThread();
          // `state.parentMessage` is a projection of the client-global message store; the update
          // reflects through the store subscription registered here.
          thread.registerSubscriptions();

          const stateBefore = thread.state.getLatestValue();
          expect(stateBefore.deletedAt).to.be.null;
          expect(stateBefore.replyCount).to.equal(0);
          expect(stateBefore.parentMessage.text).to.equal(parentMessageResponse.text);

          const nextParticipants = [
            { id: 'participant-1' },
          ] as unknown as ThreadResponse['thread_participants'];
          const updatedMessage = generateMsg({
            deleted_at: convertDateToTimestamp(new Date()),
            id: parentMessageResponse.id,
            reply_count: 10,
            text: 'aaa',
            thread_participants: nextParticipants,
          }) as MessageResponse;

          thread.updateParentMessageLocally({ message: updatedMessage });

          const stateAfter = thread.state.getLatestValue();
          expect(stateAfter.deletedAt).to.be.not.null;
          expect(stateAfter.deletedAt).to.equal(updatedMessage.deleted_at);
          expect(stateAfter.replyCount).to.equal(updatedMessage.reply_count);
          expect(stateAfter.participants).to.have.lengthOf(1);
          expect(stateAfter.participants?.[0].user_id).to.equal('participant-1');
          expect(stateAfter.parentMessage.text).to.equal(updatedMessage.text);
        });
      });

      describe('updateParentMessageOrReplyLocally', () => {
        it('updates reply if the message has a matching parent id', () => {
          const thread = createTestThread();
          const message = generateMsg({ parent_id: thread.id }) as MessageResponse;
          const upsertReplyLocallyStub = sinon.stub(thread, 'upsertReplyLocally');
          const updateParentMessageLocallyStub = sinon.stub(
            thread,
            'updateParentMessageLocally',
          );

          thread.updateParentMessageOrReplyLocally(message);

          expect(upsertReplyLocallyStub.called).to.be.true;
          expect(updateParentMessageLocallyStub.called).to.be.false;
        });

        it('updates parent message if the message has a matching id and is not a reply', () => {
          const thread = createTestThread();
          const message = generateMsg({ id: thread.id }) as MessageResponse;
          const upsertReplyLocallyStub = sinon.stub(thread, 'upsertReplyLocally');
          const updateParentMessageLocallyStub = sinon.stub(
            thread,
            'updateParentMessageLocally',
          );

          thread.updateParentMessageOrReplyLocally(message);

          expect(upsertReplyLocallyStub.called).to.be.false;
          expect(updateParentMessageLocallyStub.called).to.be.true;
        });

        it('does nothing if the message is unrelated to the thread', () => {
          const thread = createTestThread();
          const message = generateMsg() as MessageResponse;
          const upsertReplyLocallyStub = sinon.stub(thread, 'upsertReplyLocally');
          const updateParentMessageLocallyStub = sinon.stub(
            thread,
            'updateParentMessageLocally',
          );

          thread.updateParentMessageOrReplyLocally(message);

          expect(upsertReplyLocallyStub.called).to.be.false;
          expect(updateParentMessageLocallyStub.called).to.be.false;
        });
      });

      describe('hydrateState', () => {
        it('prevents hydrating state from a response for another thread', () => {
          const thread = createTestThread();
          const otherThreadData = createGetThreadResponse({
            parentMessageOverrides: { id: uuidv4() },
          }).thread;

          expect(thread.id).to.not.equal(otherThreadData.parent_message_id);
          expect(() => thread.hydrateState(otherThreadData)).to.throw();
        });

        it('seeds a reply window that holds every reply as the last page, with soft-deleted replies counted out', () => {
          // The parent's `reply_count` includes a soft-deleted reply the server does not return;
          // the top-level one does not, as for the constructor.
          const thread = createMinimalThread();
          const replies = ['2020-01-01T00:00:01.000Z', '2020-01-01T00:00:02.000Z'].map(
            (createdAt) =>
              generateMsg({
                parent_id: parentMessageResponse.id,
                created_at: convertDateToTimestamp(createdAt),
              }) as MessageResponse,
          );

          thread.hydrateState(
            createGetThreadResponse({
              latest_replies: replies,
              parentMessageOverrides: { reply_count: 3 },
              reply_count: 2,
            }).thread,
          );

          expect(thread.messagePaginator.state.getLatestValue().hasMoreTail).to.be.false;
        });

        it('seeds the reply window when the thread has never loaded one', () => {
          // A thread opened from a message (channel + parentMessage, no server payload) has never
          // held a reply window. `reconcileNewestMessages` has nothing loaded to reconcile there
          // and does nothing, so hydrating through it would drop the replies `Thread.reload()`
          // just fetched, and the panel would stay empty until something else queried them.
          const thread = createMinimalThread();
          expect(thread.messagePaginator.state.getLatestValue().items).to.be.undefined;

          const reply = generateMsg({
            parent_id: parentMessageResponse.id,
            created_at: convertDateToTimestamp('2020-01-01T00:00:00.000Z'),
          }) as MessageResponse;
          const threadData = createGetThreadResponse({
            latest_replies: [reply],
            // The count that matters is the parent message's — the thread endpoint's top-level
            // `reply_count` excludes soft-deleted replies, so the LLC reads the parent's.
            parentMessageOverrides: { reply_count: 1 },
            reply_count: 1,
          }).thread;

          thread.hydrateState(threadData);

          const paginatorState = thread.messagePaginator.state.getLatestValue();
          expect(paginatorState.items?.map((item) => item.id)).to.deep.equal([reply.id]);
          // Every reply is in hand, so there is nothing older to fetch.
          expect(paginatorState.hasMoreTail).to.be.false;
        });

        it('continues from the oldest hydrated reply when a thread opened from a message loads', async () => {
          // The seed has to carry the cursor a query would have set. Without it the first toTail()
          // refetches the newest page, and RN, which pages once per list length, never asks again.
          const thread = createMinimalThread();
          const newer = generateMsg({
            parent_id: parentMessageResponse.id,
            created_at: convertDateToTimestamp('2020-01-04T00:00:00.000Z'),
          }) as MessageResponse;
          const older = generateMsg({
            parent_id: parentMessageResponse.id,
            created_at: convertDateToTimestamp('2020-01-03T00:00:00.000Z'),
          }) as MessageResponse;
          const threadData = createGetThreadResponse({
            latest_replies: [newer, older],
            parentMessageOverrides: { reply_count: 5 },
            reply_count: 5,
          }).thread;

          thread.hydrateState(threadData);
          const getRepliesStub = sinon
            .stub(thread.channel.getClient(), 'getReplies')
            .resolves({ messages: [], duration: '' } as unknown as ReturnType<
              StreamChat['getReplies']
            >);

          await thread.messagePaginator.toTail();

          expect(getRepliesStub.firstCall.args[1]?.id_lt).to.equal(older.id);
        });

        it('takes the state of a response for the same thread', () => {
          const thread = createTestThread();
          const threadData = createGetThreadResponse({
            parentMessageOverrides: { text: 'edited-on-server' },
            thread_participants: [
              { user_id: 'u1' },
            ] as ThreadStateResponse['thread_participants'],
            title: 'renamed',
          }).thread;
          thread.hydrateState(threadData);

          const stateAfter = thread.state.getLatestValue();

          expect(stateAfter.title).to.equal('renamed');
          expect(stateAfter.participants).to.equal(threadData.thread_participants);
          expect(stateAfter.parentMessage.text).to.equal('edited-on-server');
        });

        it('retains failed replies after hydration', () => {
          const thread = createTestThread();
          const threadData = createGetThreadResponse({
            latest_replies: [
              makeReply({
                created_at: convertDateToTimestamp('2020-01-01T00:00:01.000Z'),
              }),
            ],
            reply_count: 1,
          }).thread;

          // Pinned, failed reply NEWEST: `makeReply()` reads `created_at` from the clock, so implicit
          // timestamps landed in random order and an older-than-window reply sits below it, not in
          // view — ~50% flaky. A just-attempted send is the newest thing anyway.
          const failedMessage = makeReply({
            created_at: convertDateToTimestamp('2020-01-01T00:00:09.000Z'),
            status: 'failed',
          });
          thread.upsertReplyLocally({ message: failedMessage });

          thread.hydrateState(threadData);

          // The failed reply survives the hydrate (it is re-ingested into the paginator).
          expect(repliesOf(thread).map((reply) => reply.id)).to.include(failedMessage.id);
        });

        it('re-derives a paginatable reply cursor over a stale window (Thread.reload stays paginatable offline)', () => {
          const existingReply = generateMsg({
            parent_id: parentMessageResponse.id,
            created_at: convertDateToTimestamp('2020-01-01T00:00:00.000Z'),
          }) as MessageResponse;
          // Head-anchored, older replies still to load (reply_count > loaded).
          const thread = createTestThread({
            latest_replies: [existingReply],
            reply_count: 10,
          });
          // Simulate a reply window preloaded with a stale/"complete" cursor (offline DB): "load older
          // replies" is dead if the reconnect hydrate PRESERVES it instead of re-deriving.
          thread.messagePaginator.state.partialNext({
            hasMoreTail: false,
            cursor: { tailward: null, headward: null },
          });
          expect(thread.messagePaginator.state.getLatestValue().hasMoreTail).to.be.false;

          // Reconnect hydrate (Thread.reload → hydrateState → reconcileNewestMessages) must
          // RE-DERIVE the cursor from the merged reply window so pagination works again.
          const threadData = createGetThreadResponse({
            latest_replies: [existingReply],
            reply_count: 10,
          }).thread;
          thread.hydrateState(threadData, {
            reconcile: { headIntervalItemIdsAtRequest: new Set([existingReply.id]) },
          });

          expect(thread.messagePaginator.state.getLatestValue().hasMoreTail).to.be.true;
        });

        it('merges the incoming newest reply window into the reply paginator', () => {
          const existingReply = generateMsg({
            parent_id: parentMessageResponse.id,
            created_at: convertDateToTimestamp('2020-01-01T00:00:00.000Z'),
            text: 'original',
          }) as MessageResponse;
          // Head-anchored, with older replies still to load (reply_count > loaded).
          const thread = createTestThread({
            latest_replies: [existingReply],
            reply_count: 10,
          });
          expect(thread.messagePaginator.state.getLatestValue().hasMoreTail).to.be.true;

          // A fresh hydrate (as produced by reload/ThreadManager on reconnect): the existing reply
          // edited + a brand-new reply that arrived while the connection was dropped.
          const editedReply = generateMsg({
            id: existingReply.id,
            parent_id: parentMessageResponse.id,
            created_at: convertDateToTimestamp('2020-01-01T00:00:00.000Z'),
            text: 'edited',
          }) as MessageResponse;
          const newReply = generateMsg({
            parent_id: parentMessageResponse.id,
            created_at: convertDateToTimestamp('2020-01-02T00:00:00.000Z'),
          }) as MessageResponse;
          const threadData = createGetThreadResponse({
            latest_replies: [editedReply, newReply],
            reply_count: 11,
          }).thread;

          thread.hydrateState(threadData, {
            reconcile: { headIntervalItemIdsAtRequest: new Set([existingReply.id]) },
          });

          const paginatorState = thread.messagePaginator.state.getLatestValue();
          expect(paginatorState.items?.map((reply) => reply.id)).to.deep.equal([
            existingReply.id,
            newReply.id,
          ]);
          expect(thread.messagePaginator.getItem(existingReply.id)?.text).to.equal(
            'edited',
          );
          // Merging a partial newest window must not clear "load older".
          expect(paginatorState.hasMoreTail).to.be.true;
        });

        it('replaces the loaded replies when hydrated without reconcile options', () => {
          const replyAt = (second: number, overrides: Partial<MessageResponse> = {}) =>
            makeReply({
              created_at: convertDateToTimestamp(`2020-01-01T00:00:0${second}.000Z`),
              ...overrides,
            });
          const older = replyAt(1);
          const kept = replyAt(2, { text: 'original' });
          const hardDeleted = replyAt(3);
          const thread = createTestThread({
            latest_replies: [older, kept, hardDeleted],
            reply_count: 5,
          });
          // The page a list query brings: only the newest replies, fetched without a snapshot.
          const threadData = createGetThreadResponse({
            latest_replies: [{ ...kept, text: 'edited' }],
            reply_count: 4,
          }).thread;

          thread.hydrateState(threadData);

          expect(repliesOf(thread).map((reply) => reply.id)).to.deep.equal([kept.id]);
          expect(thread.messagePaginator.getItem(kept.id)?.text).to.equal('edited');
          expect(thread.messagePaginator.getItem(older.id)).to.be.undefined;
          expect(thread.messagePaginator.state.getLatestValue().hasMoreTail).to.be.true;
        });

        it('refreshes the store parent so the projection is not clobbered by a stale copy', () => {
          const thread = createTestThread();
          thread.registerSubscriptions();
          // registering seeds the store with the parent the thread currently holds
          expect(client.messageStore.get(thread.id)?.text).to.equal(
            parentMessageResponse.text,
          );

          // A fresh re-query (reload / reconnect) carries an edited parent.
          const threadData = createGetThreadResponse({
            parentMessageOverrides: { text: 'edited-on-server' },
          }).thread;
          thread.hydrateState(threadData);

          // Both the projection AND the store's canonical copy are the hydrated parent (no
          // divergence). Regression: hydrateState used to update only state.parentMessage, leaving
          // the store on the pre-hydrate copy, so the next store write for this id would fan the
          // stale parent back over the edit.
          expect(thread.state.getLatestValue().parentMessage.text).to.equal(
            'edited-on-server',
          );
          expect(client.messageStore.get(thread.id)?.text).to.equal('edited-on-server');
        });
      });

      describe('unregisterSubscriptions', () => {
        it('releases the reply paginator hold on the shared message store', () => {
          const reply = makeReply();
          const thread = createTestThread();
          thread.registerSubscriptions();
          thread.upsertReplyLocally({ message: reply });

          // the reply is held in the client-global store by the reply paginator
          expect(client.messageStore.has(reply.id)).to.be.true;

          thread.unregisterSubscriptions();

          // Regression: a removed thread used to keep its reply paginator linked as a store
          // subscriber, pinning it (and its replies) forever. With no other holder the store GCs
          // the reply and the paginator no longer holds it.
          expect(client.messageStore.has(reply.id)).to.be.false;
          expect(thread.messagePaginator.getItem(reply.id)).to.be.undefined;
        });

        // Behavioral characterization of the store's refcount/reclaim contract via the PUBLIC read
        // API (messageStore.has) — a dual-homed message must survive one holder leaving and only be
        // reclaimed when the LAST holder releases it. This pins the contract independently of how the
        // store implements routing/refcount internally (so it survives a store rearchitecture).
        it('keeps a message a sibling collection still holds after the thread is torn down (dual-home refcount)', () => {
          const thread = createTestThread();
          // The channel list also holds the parent message (it is a normal channel message), so
          // ingesting it links it into the shared store under the channel paginator. It has to
          // carry the channel's cid to pass that paginator's filter — a message the list does not
          // accept is no longer registered as a holder.
          channel.messagePaginator.ingestItem(
            formatMessage({ ...parentMessageResponse, cid: channel.cid }),
          );
          expect(client.messageStore.has(thread.id)).to.be.true;

          // Opening the thread adds a SECOND holder (its parent-message store subscription).
          thread.registerSubscriptions();
          expect(client.messageStore.has(thread.id)).to.be.true;

          // Tearing down the thread releases ITS hold — but the channel still holds the message, so
          // (unlike the pure-reply case above) it must NOT be reclaimed from the store.
          thread.unregisterSubscriptions();
          expect(client.messageStore.has(thread.id)).to.be.true;

          // Only once the last holder (the channel) drops it is the canonical copy reclaimed.
          channel.messagePaginator.removeItem({ id: thread.id });
          expect(client.messageStore.has(thread.id)).to.be.false;
        });
      });

      describe('reload', () => {
        it('sizes getThread reply_limit to the loaded window, but never below a page', async () => {
          const stub = sinon.stub(client, 'getThread').resolves({
            thread: generateThreadResponse(channelResponse, parentMessageResponse),
          });

          // Unloaded (minimal) thread → a page.
          const minimalThread = createMinimalThread();
          expect(minimalThread.messagePaginator.state.getLatestValue().items).to.be
            .undefined;
          await minimalThread.reload();
          expect(stub.firstCall.args[1]?.reply_limit).to.equal(
            minimalThread.messagePaginator.pageSize,
          );

          // Loaded window LARGER than a page → sized to it, so the whole window reconciles.
          const pageSize = minimalThread.messagePaginator.pageSize;
          const wide = createTestThread({
            latest_replies: Array.from(
              { length: pageSize + 7 },
              () =>
                generateMsg({ parent_id: parentMessageResponse.id }) as MessageResponse,
            ),
            reply_count: pageSize + 20,
          });
          await wide.reload();
          expect(stub.secondCall.args[1]?.reply_limit).to.equal(pageSize + 7);

          // ⚠️ Loaded window SMALLER than a page → still a page. Regression guard: a thread created in
          // the current session holds exactly one reply (the one just sent), and sizing the request to
          // that asks the server for one reply — so replies added while offline can never be
          // discovered, and the single reply that comes back is disjoint from the loaded window, so
          // the fold rebuilds and drops the user's own reply too.
          const narrow = createTestThread({
            latest_replies: [
              generateMsg({ parent_id: parentMessageResponse.id }) as MessageResponse,
            ],
            reply_count: 40,
          });
          await narrow.reload();
          expect(stub.thirdCall.args[1]?.reply_limit).to.equal(pageSize);
        });

        it('applies the fetched replies to a registered thread', async () => {
          // Stubs the raw `getThread`, so the reload runs against a thread `client.threads` holds:
          // the registered instance must apply the response to itself.
          const r1 = makeReply({
            id: 'r1',
            created_at: convertDateToTimestamp('2020-01-01T00:00:01.000Z'),
          });
          const r2 = makeReply({
            id: 'r2',
            created_at: convertDateToTimestamp('2020-01-01T00:00:02.000Z'),
          });
          const thread = createTestThread({ latest_replies: [r1], reply_count: 1 });
          subscribeThread(thread);
          const release = thread.activate();
          sinon.stub(client, 'getThread').resolves({
            thread: generateThreadResponse(
              channelResponse,
              { ...parentMessageResponse, reply_count: 2 },
              { latest_replies: [r1, r2], reply_count: 2 },
            ),
          });

          await thread.reload();

          expect(repliesOf(thread).map((reply) => reply.id)).to.eql(['r1', 'r2']);
          expect(client.threads.get(thread.id)).to.equal(thread);
          expect(client.messageStore.holderNames('r2')).to.have.length(1);
          release();
          thread.unregisterSubscriptions();
        });

        it('merges the fetched page into a thread whose only reply was ingested live', async () => {
          // A thread created this session has an EMPTY first reply page, so nothing anchors its
          // window and the sent reply lands in a LOGICAL head. Reconciling on reconnect must still
          // take in every reply the server returns: re-entering the thread would not heal a dropped
          // page, since the instance is reused with `items` already defined.
          const thread = createMinimalThread();
          expect(thread.messagePaginator.state.getLatestValue().items).to.be.undefined;

          // The sent reply — live-ingested, no page behind it.
          const mine = formatMessage(
            makeReply({
              id: 'mine',
              created_at: convertDateToTimestamp('2020-01-01T00:00:01.000Z'),
            }),
          );
          thread.messagePaginator.ingestItem(mine);
          expect(repliesOf(thread).map((r) => r.id)).to.eql(['mine']);

          // Two replies from someone else while offline; the server returns all three.
          const peer1 = makeReply({
            id: 'peer1',
            created_at: convertDateToTimestamp('2020-01-01T00:00:02.000Z'),
          });
          const peer2 = makeReply({
            id: 'peer2',
            created_at: convertDateToTimestamp('2020-01-01T00:00:03.000Z'),
          });
          sinon.stub(client, 'getThread').resolves(
            createGetThreadResponse({
              latest_replies: [
                makeReply({
                  id: 'mine',
                  created_at: convertDateToTimestamp('2020-01-01T00:00:01.000Z'),
                }),
                peer1,
                peer2,
              ],
              reply_count: 3,
            }),
          );

          await thread.reload();

          expect(repliesOf(thread).map((r) => r.id)).to.eql(['mine', 'peer1', 'peer2']);
        });

        it('anchors the fetched page without yanking the view when the caller has jumped away', async () => {
          // Same rule as the jumped-away branch: anchor for later, never switch the active window
          // out from under someone reading an older island.
          const thread = createMinimalThread();
          thread.activate();
          const mine = formatMessage(
            makeReply({
              id: 'mine',
              created_at: convertDateToTimestamp('2020-01-01T00:00:05.000Z'),
            }),
          );
          thread.messagePaginator.ingestItem(mine);

          // Simulate a jump: an older, separately-anchored island that is the active window.
          const older = [
            makeReply({
              id: 'old1',
              created_at: convertDateToTimestamp('2019-01-01T00:00:01.000Z'),
            }),
            makeReply({
              id: 'old2',
              created_at: convertDateToTimestamp('2019-01-01T00:00:02.000Z'),
            }),
          ].map((r) => formatMessage(r));
          const jumped = thread.messagePaginator.ingestPage({
            page: older,
            isHead: false,
            setActive: true,
          });
          expect(jumped).to.not.equal(undefined);
          const activeBefore = repliesOf(thread).map((r) => r.id);
          expect(activeBefore).to.eql(['old1', 'old2']);

          sinon.stub(client, 'getThread').resolves(
            createGetThreadResponse({
              latest_replies: [
                makeReply({
                  id: 'mine',
                  created_at: convertDateToTimestamp('2020-01-01T00:00:05.000Z'),
                }),
                makeReply({
                  id: 'peer1',
                  created_at: convertDateToTimestamp('2020-01-01T00:00:06.000Z'),
                }),
              ],
              reply_count: 2,
            }),
          );

          await thread.reload();

          // Still reading the old island — not relocated to the newest page.
          expect(repliesOf(thread).map((r) => r.id)).to.eql(activeBefore);
        });

        it('resolves quietly when the thread does not exist yet', async () => {
          // Opening a parent that has no replies means there is no server-side thread, so `getThread`
          // answers DoesNotExist (16). That is an expected answer, not a failed refresh: rethrowing it
          // would make every caller report a failure just for opening a brand-new thread.
          const thread = createTestThread({ latest_replies: [], reply_count: 0 });
          const notFound = Object.assign(
            new Error('Request failed with status code 404'),
            {
              code: 16,
              StatusCode: 404,
            },
          );
          sinon.stub(client, 'getThread').rejects(notFound);

          // Resolves rather than rejecting: nothing to reload is not a failure, and rethrowing would
          // make every caller log "reload failed" on a brand-new thread.
          await expect(thread.reload()).resolves.toBeUndefined();
        });

        it('treats a bare 404 as not-found even without the Stream code', async () => {
          // The guard must not hinge on the API choosing code 16 — a 404 from `getThread` means the
          // thread is not there whatever the body says.
          const thread = createTestThread({ latest_replies: [], reply_count: 0 });
          const notFound = Object.assign(
            new Error('Request failed with status code 404'),
            {
              status: 404,
            },
          );
          sinon.stub(client, 'getThread').rejects(notFound);

          await expect(thread.reload()).resolves.toBeUndefined();
        });

        it('rethrows when a thread we HAD comes back not-found', async () => {
          // Deleted while we were offline: the `message.deleted` event was missed, so `deletedAt` is
          // still null and the 404 is the only signal we get. `replyCount > 0` says we had something,
          // so this is a real failure to refresh, not a thread that never existed.
          const thread = createTestThread({
            latest_replies: [
              makeReply({
                created_at: convertDateToTimestamp('2020-01-01T00:00:01.000Z'),
              }),
            ],
            // `replyCount` is read off the PARENT message, not the thread response's own count.
            parentMessageOverrides: { reply_count: 4 },
          });
          expect(thread.state.getLatestValue().replyCount).to.equal(4);
          expect(thread.state.getLatestValue().deletedAt).to.equal(null);
          const notFound = Object.assign(
            new Error('Request failed with status code 404'),
            {
              code: 16,
              StatusCode: 404,
              status: 404,
            },
          );
          sinon.stub(client, 'getThread').rejects(notFound);

          await expect(thread.reload()).rejects.toThrow(notFound);
        });

        it('still rethrows a real failure', async () => {
          const thread = createTestThread({ latest_replies: [], reply_count: 0 });
          const failure = Object.assign(new Error('boom'), { code: 9, StatusCode: 500 });
          sinon.stub(client, 'getThread').rejects(failure);

          await expect(thread.reload()).rejects.toThrow(failure);
        });

        it('falls back to the server default when the paginator has no page size', async () => {
          // `pageSize` is optional on the paginator config. Guarding it matters: `Math.max(n,
          // undefined)` is NaN, and a zero page size would ask for no replies at all.
          const stub = sinon.stub(client, 'getThread').resolves({
            thread: generateThreadResponse(channelResponse, parentMessageResponse),
          });
          const thread = createTestThread({
            latest_replies: [],
            reply_count: 0,
          });
          thread.messagePaginator.updateConfig({ pageSize: undefined });

          await thread.reload();

          const limit = stub.firstCall.args[1]?.reply_limit;
          expect(limit).to.equal(undefined);
          expect(Number.isNaN(limit as number)).to.equal(false);
        });

        it('removes a reply hard-deleted while offline and keeps one that arrived during the fetch', async () => {
          // End-to-end through the REAL reload orchestration (not a hand-built snapshot): this is what
          // proves the snapshot-before-await guarantee — the thing the paginator-level tests assume.
          const r1 = makeReply({
            id: 'r1',
            created_at: convertDateToTimestamp('2020-01-01T00:00:01.000Z'),
          });
          const r2 = makeReply({
            id: 'r2',
            created_at: convertDateToTimestamp('2020-01-01T00:00:02.000Z'),
          });
          // r3 is the newest loaded reply — hard-deleted by someone else while we were offline.
          const r3 = makeReply({
            id: 'r3',
            created_at: convertDateToTimestamp('2020-01-01T00:00:03.000Z'),
          });
          const thread = createTestThread({
            latest_replies: [r1, r2, r3],
            reply_count: 3,
          });
          expect(repliesOf(thread).map((reply) => reply.id)).to.eql(['r1', 'r2', 'r3']);

          // A brand-new reply that lands via WS DURING the reload fetch — after reload() snapshots the
          // loaded ids, before hydrateState runs. Like the r3 ghost it is absent from the server page,
          // so a naive "loaded − serverPage" would wrongly drop it; the pre-fetch snapshot must save it.
          const r4 = makeReply({
            id: 'r4',
            created_at: convertDateToTimestamp('2020-01-01T00:00:04.000Z'),
          });

          // The server's authoritative page (computed before r4 existed) has r3 hard-deleted, no r4.
          const getThreadResponse = createGetThreadResponse({
            latest_replies: [r1, r2],
            reply_count: 2,
          });

          sinon.stub(client, 'getThread').callsFake(async () => {
            thread.messagePaginator.ingestItem(formatMessage(r4)); // live arrival during the await
            return getThreadResponse;
          });

          await thread.reload();

          // r3 (in the pre-fetch snapshot, absent from the server page) → hard-delete, removed.
          // r4 (arrived AFTER the snapshot) → not in the snapshot → kept.
          expect(repliesOf(thread).map((reply) => reply.id)).to.eql(['r1', 'r2', 'r4']);
        });

        it('shows the reloaded page past a gap with the failed (unsent) reply', async () => {
          // A thread constructed directly and never registered, as the React Native SDK does: its
          // failed reply lives only in the reply paginator.
          const r1 = makeReply({
            id: 'r1',
            created_at: convertDateToTimestamp('2020-01-01T00:00:01.000Z'),
          });
          const thread = createTestThread({ latest_replies: [r1], reply_count: 1 });
          expect(thread.hasSubscriptions).to.equal(false);

          // A reply the user sent while offline, which failed. It only exists locally, and like any
          // just-attempted send it is the newest thing in the thread.
          const failed = formatMessage(
            makeReply({
              id: 'failed-1',
              created_at: convertDateToTimestamp('2021-06-01T00:00:09.000Z'),
            }),
          );
          failed.status = 'failed';
          thread.messagePaginator.ingestItem(failed);
          expect(repliesOf(thread).map((reply) => reply.id)).to.contain('failed-1');

          // a full page of 2 does not prove the thread start: sharing no reply, it is past a gap
          thread.messagePaginator.pageSize = 2;
          const far1 = makeReply({
            id: 'far1',
            created_at: convertDateToTimestamp('2021-06-01T00:00:01.000Z'),
          });
          const far2 = makeReply({
            id: 'far2',
            created_at: convertDateToTimestamp('2021-06-01T00:00:02.000Z'),
          });
          const getThreadResponse = createGetThreadResponse({
            latest_replies: [far1, far2],
            reply_count: 2,
          });
          sinon.stub(client, 'getThread').resolves(getThreadResponse);

          await thread.reload();

          // the page replaces the loaded window and keeps the failed reply
          expect(repliesOf(thread).map((reply) => reply.id)).to.eql([
            'far1',
            'far2',
            'failed-1',
          ]);
          expect(
            thread.messagePaginator.anchoredHeadItems.map((reply) => reply.id),
          ).to.eql(['far1', 'far2', 'failed-1']);
          expect(thread.messagePaginator.getItem('r1')).to.equal(undefined);
        });

        it('keeps the jumped-to older reply window of an open, registered thread active when the reloaded page is past a gap', async () => {
          const reply = (n: number) =>
            makeReply({
              id: `r${n}`,
              created_at: convertDateToTimestamp(
                `2020-01-01T00:00:${String(n).padStart(2, '0')}.000Z`,
              ),
            });
          const thread = createTestThread({
            latest_replies: [reply(8), reply(9), reply(10)],
            reply_count: 10,
          });
          subscribeThread(thread);
          const release = thread.activate();
          expect(client.threads.get(thread.id)).to.equal(thread);
          const paginator = thread.messagePaginator;
          paginator.pageSize = 3;
          const getReplies = sinon.stub(thread.channel.getClient(), 'getReplies');
          getReplies.resolves({
            messages: [reply(1), reply(2), reply(3)],
            duration: '',
          } as unknown as ReturnType<StreamChat['getReplies']>);
          await paginator.jumpToMessage('r2');
          // r11–r14 arrived while offline: a full page of the newest 3 shares nothing with r8–r10
          sinon.stub(client, 'getThread').resolves(
            createGetThreadResponse({
              latest_replies: [reply(12), reply(13), reply(14)],
              reply_count: 14,
            }),
          );

          await thread.reload();

          expect(repliesOf(thread).map((r) => r.id)).to.eql(['r1', 'r2', 'r3']);
          expect(paginator.hasMoreHead).to.equal(true);
          expect(paginator.anchoredHeadItems.map((r) => r.id)).to.eql([
            'r12',
            'r13',
            'r14',
          ]);
          expect(paginator.getItem('r9')).to.equal(undefined);

          // the stored page is shown on a jump to the latest reply, without a request
          getReplies.resetHistory();
          await paginator.jumpToTheLatestMessage();
          expect(repliesOf(thread).map((r) => r.id)).to.eql(['r12', 'r13', 'r14']);
          expect(getReplies.called).to.equal(false);
          release();
          thread.unregisterSubscriptions();
        });

        it('shows the reloaded page past a gap when the thread is not active, its channel is', async () => {
          const reply = (n: number) =>
            makeReply({
              id: `r${n}`,
              created_at: convertDateToTimestamp(
                `2020-01-01T00:00:${String(n).padStart(2, '0')}.000Z`,
              ),
            });
          const thread = createTestThread({
            latest_replies: [reply(8), reply(9), reply(10)],
            reply_count: 10,
          });
          // the channel being open says nothing about the thread: only the thread's own flag counts
          thread.channel.activate();
          const paginator = thread.messagePaginator;
          paginator.pageSize = 3;
          sinon.stub(thread.channel.getClient(), 'getReplies').resolves({
            messages: [reply(1), reply(2), reply(3)],
            duration: '',
          } as unknown as ReturnType<StreamChat['getReplies']>);
          await paginator.jumpToMessage('r2');
          sinon.stub(client, 'getThread').resolves(
            createGetThreadResponse({
              latest_replies: [reply(12), reply(13), reply(14)],
              reply_count: 14,
            }),
          );

          await thread.reload();

          expect(repliesOf(thread).map((r) => r.id)).to.eql(['r12', 'r13', 'r14']);
        });

        it('puts back a failed reply the placement of the reloaded page lost, without an offline DB', async () => {
          const r1 = makeReply({
            id: 'r1',
            created_at: convertDateToTimestamp('2020-01-01T00:00:01.000Z'),
          });
          const thread = createTestThread({ latest_replies: [r1], reply_count: 1 });
          const failed = formatMessage(
            makeReply({
              id: 'failed-1',
              created_at: convertDateToTimestamp('2020-01-01T00:00:02.000Z'),
            }),
          );
          failed.status = 'failed';
          thread.messagePaginator.ingestItem(failed);
          // a placement that loses the unsent reply, which no offline DB could restore
          const paginator = thread.messagePaginator;
          const reconcile = paginator.reconcileNewestMessages;
          vi.spyOn(paginator, 'reconcileNewestMessages').mockImplementation(
            (page, options) => {
              reconcile(page, options);
              paginator.removeItem({ id: 'failed-1' });
            },
          );
          sinon
            .stub(client, 'getThread')
            .resolves(createGetThreadResponse({ latest_replies: [r1], reply_count: 1 }));

          await thread.reload();

          expect(repliesOf(thread).map((reply) => reply.id)).to.eql(['r1', 'failed-1']);
        });

        it('keeps a failed reply resent and confirmed above the reloaded page during the reload', async () => {
          const r1 = makeReply({
            id: 'r1',
            created_at: convertDateToTimestamp('2020-01-01T00:00:01.000Z'),
          });
          const thread = createTestThread({ latest_replies: [r1], reply_count: 1 });
          const failed = formatMessage(
            makeReply({
              id: 'failed-1',
              created_at: convertDateToTimestamp('2020-01-01T00:00:02.000Z'),
            }),
          );
          failed.status = 'failed';
          thread.messagePaginator.ingestItem(failed);
          const offlineDb = new MockOfflineDB({ client });
          client.setOfflineDBApi(offlineDb);
          vi.spyOn(offlineDb, 'getFailedMessages').mockResolvedValue([failed]);
          const hardDeleteMessages = vi
            .spyOn(offlineDb, 'hardDeleteMessages')
            .mockResolvedValue(undefined);
          sinon.stub(client, 'getThread').callsFake(async () => {
            // resent while the reload runs, confirmed after the server produced the page
            thread.messagePaginator.ingestItem({
              ...failed,
              status: 'received',
              created_at: convertDateToTimestamp('2020-01-01T00:00:03.000Z'),
            });
            return createGetThreadResponse({ latest_replies: [r1], reply_count: 1 });
          });

          await thread.reload();

          expect(repliesOf(thread).map((reply) => reply.id)).to.eql(['r1', 'failed-1']);
          expect(thread.messagePaginator.getItem('failed-1')?.status).to.equal(
            'received',
          );
          expect(hardDeleteMessages).not.toHaveBeenCalled();
        });

        it('puts back a failed reply the offline DB holds and memory does not', async () => {
          const r1 = makeReply({
            id: 'r1',
            created_at: convertDateToTimestamp('2020-01-01T00:00:01.000Z'),
          });
          const thread = createTestThread({ latest_replies: [r1], reply_count: 1 });
          const failed = formatMessage(
            makeReply({
              id: 'failed-1',
              created_at: convertDateToTimestamp('2020-01-01T00:00:02.000Z'),
            }),
          );
          failed.status = 'failed';
          const otherThreadReply = formatMessage(
            makeReply({ id: 'other-thread', parent_id: 'another-parent' }),
          );
          otherThreadReply.status = 'failed';
          const offlineDb = new MockOfflineDB({ client });
          client.setOfflineDBApi(offlineDb);
          vi.spyOn(offlineDb, 'getFailedMessages').mockResolvedValue([
            failed,
            otherThreadReply,
          ]);
          sinon
            .stub(client, 'getThread')
            .resolves(createGetThreadResponse({ latest_replies: [r1], reply_count: 1 }));

          await thread.reload();

          expect(offlineDb.getFailedMessages).toHaveBeenCalledWith({
            cid: channel.cid,
          });
          expect(repliesOf(thread).map((reply) => reply.id)).to.eql(['r1', 'failed-1']);
          // the channel's rows include other threads' replies, which this list does not take
          expect(
            thread.messagePaginator
              .getFailedMessagesToRestore([failed, otherThreadReply])
              .map((reply) => reply.id),
          ).to.eql(['failed-1']);
        });

        it('reloads when the offline DB fails to read the failed replies', async () => {
          const r1 = makeReply({
            id: 'r1',
            created_at: convertDateToTimestamp('2020-01-01T00:00:01.000Z'),
          });
          const r2 = makeReply({
            id: 'r2',
            created_at: convertDateToTimestamp('2020-01-01T00:00:02.000Z'),
          });
          const thread = createTestThread({ latest_replies: [r1], reply_count: 1 });
          const offlineDb = new MockOfflineDB({ client });
          client.setOfflineDBApi(offlineDb);
          vi.spyOn(offlineDb, 'getFailedMessages').mockRejectedValue(
            new Error('db read failed'),
          );
          sinon
            .stub(client, 'getThread')
            .resolves(
              createGetThreadResponse({ latest_replies: [r1, r2], reply_count: 2 }),
            );

          await thread.reload();

          expect(repliesOf(thread).map((reply) => reply.id)).to.eql(['r1', 'r2']);
        });

        it('rethrows a reload failure and releases isLoading', async () => {
          const thread = createTestThread({ latest_replies: [], reply_count: 0 });
          const failure = new Error('thread reload failed');
          const stub = sinon.stub(client, 'getThread').rejects(failure);

          await expect(thread.reload()).rejects.toThrow(failure);
          // Not left mid-flight — otherwise the isLoading guard would swallow every later reload.
          expect(thread.state.getLatestValue().isLoading).to.equal(false);

          // Which is exactly what a later reload proves: it must reach the client again.
          stub.restore();
          const succeeding = sinon
            .stub(client, 'getThread')
            .resolves(createGetThreadResponse({ latest_replies: [], reply_count: 0 }));
          await thread.reload();
          expect(succeeding.calledOnce).to.equal(true);
        });
      });

      describe('deleteReplyLocally', () => {
        it('deletes appropriate message', () => {
          const createdAt = new Date().getTime();
          // five messages "created" second apart
          const messages = Array.from(
            { length: 5 },
            (_, i) =>
              generateMsg({
                created_at: convertDateToTimestamp(new Date(createdAt + 1000 * i)),
              }) as MessageResponse,
          );
          const thread = createTestThread({ latest_replies: messages });

          const repliesBefore = repliesOf(thread);
          expect(repliesBefore).to.have.lengthOf(5);

          const messageToDelete = generateMsg({
            created_at: messages[2].created_at,
            id: messages[2].id,
          }) as MessageResponse;

          thread.deleteReplyLocally({ message: messageToDelete });

          const repliesAfter = repliesOf(thread);
          expect(repliesAfter).to.not.equal(repliesBefore);
          expect(repliesAfter).to.have.lengthOf(4);
          expect(repliesAfter.find((reply) => reply.id === messageToDelete.id)).to.be
            .undefined;
        });
      });

      describe('markRead', () => {
        let stubbedChannelMarkRead: sinon.SinonStub<
          Parameters<Channel['markRead']>,
          ReturnType<Channel['markRead']>
        >;

        beforeEach(() => {
          // A read request goes out only in a channel the user is a member of.
          channel.state.membership = {
            user: { id: TEST_USER_ID },
            user_id: TEST_USER_ID,
          } as ChannelMemberResponse;
          stubbedChannelMarkRead = sinon.stub(channel, 'markRead').resolves();
        });

        it('does nothing if unread count of the current user is zero', async () => {
          const thread = createTestThread();
          expect(thread.ownUnreadCount).to.equal(0);

          await thread.markRead();

          expect(stubbedChannelMarkRead.notCalled).to.be.true;
        });

        it('calls channel.markRead if unread count of the current user is greater than zero', async () => {
          const thread = createTestThread({
            read: [
              {
                last_read: nowNs(),
                user: { id: TEST_USER_ID },
                unread_messages: 42,
              },
            ],
          });

          expect(thread.ownUnreadCount).to.equal(42);

          await thread.markRead();

          expect(stubbedChannelMarkRead.calledOnceWith({ thread_id: thread.id })).to.be
            .true;
        });

        it('is still reachable through the deprecated markAsRead alias', async () => {
          const thread = createTestThread({
            read: [
              {
                last_read: nowNs(),
                user: { id: TEST_USER_ID },
                unread_messages: 42,
              },
            ],
          });

          await thread.markAsRead();

          expect(stubbedChannelMarkRead.calledOnceWith({ thread_id: thread.id })).to.be
            .true;
        });
      });

      // Reply pagination now flows through the instance's messagePaginator (toTail = older,
      // toHead = newer) — the replacement for the removed Thread.loadNextPage/loadPrevPage. The
      // paginator's own suite covers the query-shape/cursor mechanics; these assert the end-to-end
      // wiring through a real Thread (seeded from latest_replies) which the paginator suite doesn't.
      describe('reply pagination (messagePaginator)', () => {
        it('continues from the oldest seeded reply on the first toTail() (id_lt), not from the newest page', async () => {
          // Seeded out of order on purpose: the cursor is the oldest by created_at, not latest_replies[0].
          const newest = makeReply({
            created_at: convertDateToTimestamp('2020-01-04T00:00:00.000Z'),
          });
          const oldestSeeded = makeReply({
            created_at: convertDateToTimestamp('2020-01-03T00:00:00.000Z'),
          });
          const thread = createTestThread({
            latest_replies: [newest, oldestSeeded],
            reply_count: 5,
          });
          const getRepliesStub = sinon
            .stub(thread.channel.getClient(), 'getReplies')
            .resolves({ messages: [], duration: '' } as unknown as ReturnType<
              StreamChat['getReplies']
            >);

          await thread.messagePaginator.toTail();

          expect(getRepliesStub.firstCall.args[1]?.id_lt).to.equal(oldestSeeded.id);
        });

        it('seeds no tailward cursor when latest_replies already holds every reply', () => {
          const thread = createTestThread({
            latest_replies: [makeReply(), makeReply()],
            reply_count: 2,
          });
          expect(thread.messagePaginator.cursor?.tailward).to.be.null;
        });

        it('loads older replies via toTail() and scopes the request to the thread parent', async () => {
          // Seeded newest window with older replies still to load (reply_count > loaded).
          const newest = makeReply({
            created_at: convertDateToTimestamp('2020-01-03T00:00:00.000Z'),
          });
          const thread = createTestThread({ latest_replies: [newest], reply_count: 3 });
          expect(thread.messagePaginator.state.getLatestValue().hasMoreTail).to.be.true;

          const older = makeReply({
            created_at: convertDateToTimestamp('2020-01-02T00:00:00.000Z'),
          });
          const getRepliesStub = sinon
            .stub(thread.channel.getClient(), 'getReplies')
            .resolves({ messages: [older], duration: '' } as unknown as ReturnType<
              StreamChat['getReplies']
            >);

          await thread.messagePaginator.toTail();

          // The fetched older reply is now in the rendered reply list...
          expect(repliesOf(thread).map((reply) => reply.id)).to.include(older.id);
          // ...and the request was made against this thread's parent (the replies endpoint).
          expect(getRepliesStub.calledOnce).to.be.true;
          expect(getRepliesStub.firstCall.args[0].parent_id).to.equal(thread.id);
        });

        it('clears hasMoreTail once toTail() reaches the start of the reply list', async () => {
          const newest = makeReply({
            created_at: convertDateToTimestamp('2020-01-03T00:00:00.000Z'),
          });
          const thread = createTestThread({ latest_replies: [newest], reply_count: 2 });
          expect(thread.messagePaginator.state.getLatestValue().hasMoreTail).to.be.true;

          const older = makeReply({
            created_at: convertDateToTimestamp('2020-01-02T00:00:00.000Z'),
          });
          sinon
            .stub(thread.channel.getClient(), 'getReplies')
            .resolves({ messages: [older], duration: '' } as unknown as ReturnType<
              StreamChat['getReplies']
            >);

          await thread.messagePaginator.toTail();

          expect(thread.messagePaginator.state.getLatestValue().hasMoreTail).to.be.false;
        });
      });
    });

    describe('Subscription and Event Handlers', () => {
      it('marks active channel as read', () => {
        const clock = sinon.useFakeTimers();

        const thread = createTestThread({
          read: [
            {
              last_read: nowNs(),
              user: { id: TEST_USER_ID },
              unread_messages: 42,
            },
          ],
        });
        subscribeThread(thread);

        const stateBefore = thread.state.getLatestValue();
        const stubbedMarkRead = sinon
          .stub(client.messageDeliveryReporter, 'throttledMarkRead')
          .returns(undefined);
        expect(stateBefore.active).to.be.false;
        expect(thread.ownUnreadCount).to.equal(42);
        expect(stubbedMarkRead.called).to.be.false;

        thread.activate();
        clock.runAll();

        const stateAfter = thread.state.getLatestValue();
        expect(stateAfter.active).to.be.true;
        expect(stubbedMarkRead.calledOnce).to.be.true;

        client.dispatchEvent({
          type: 'message.new',
          message: generateMsg({
            parent_id: thread.id,
            user: { id: 'bob' },
          }) as MessageResponse,
          user: { id: 'bob' },
        });
        clock.runAll();

        expect(stubbedMarkRead.calledTwice).to.be.true;

        thread.unregisterSubscriptions();
        clock.restore();
      });

      it('reloads stale state when thread is active', async () => {
        const initialReply = makeReply({
          created_at: convertDateToTimestamp('2020-03-01T00:00:00.000Z'),
        });
        const thread = createTestThread({
          latest_replies: [initialReply],
          reply_count: 1,
        });
        subscribeThread(thread);

        const reloadedReply = makeReply({
          created_at: convertDateToTimestamp('2020-03-01T00:00:01.000Z'),
        });
        const stubbedGetThread = sinon.stub(client, 'getThread').resolves(
          createGetThreadResponse({
            latest_replies: [initialReply, reloadedReply],
            reply_count: 2,
          }),
        );

        thread.state.partialNext({ isStateStale: true });

        expect(thread.hasStaleState).to.be.true;
        expect(stubbedGetThread.called).to.be.false;

        thread.activate();

        expect(stubbedGetThread.calledOnce).to.be.true;
        await stubbedGetThread.firstCall.returnValue;
        expect(repliesOf(thread).map((reply) => reply.id)).to.include(reloadedReply.id);

        thread.unregisterSubscriptions();
      });

      describe('Event: thread.updated', () => {
        it('ignores incoming event if the data do not match (parent_message_id)', () => {
          const thread = createTestThread({ title: 'A' });
          subscribeThread(thread);

          const stateBefore = thread.state.getLatestValue();
          expect(stateBefore.title).to.eq('A');

          client.dispatchEvent({
            type: 'thread.updated',
            thread: generateThreadResponse(channelResponse, generateMsg(), {
              title: 'B',
            }),
          });

          const stateAfter = thread.state.getLatestValue();
          expect(stateAfter.title).to.eq('A');
        });

        it('correctly updates thread-level properties', () => {
          const thread = createTestThread({ title: 'A' });
          subscribeThread(thread);

          const stateBefore = thread.state.getLatestValue();
          expect(stateBefore.title).to.eq('A');

          client.dispatchEvent({
            type: 'thread.updated',
            thread: generateThreadResponse(
              channelResponse,
              generateMsg({ id: parentMessageResponse.id }),
              {
                title: 'B',
              },
            ),
          });

          const stateAfter = thread.state.getLatestValue();
          expect(stateAfter.title).to.eq('B');
        });

        it('properly handles custom data', () => {
          const customKey1 = uuidv4();
          const customKey2 = uuidv4();

          const thread = createTestThread({
            custom: { [customKey1]: 1, [customKey2]: { key: 1 } },
          });
          subscribeThread(thread);

          const stateBefore = thread.state.getLatestValue();

          expect(stateBefore.custom).to.have.keys([customKey1, customKey2]);
          expect(stateBefore.custom[customKey1]).to.equal(1);

          client.dispatchEvent({
            type: 'thread.updated',
            thread: generateThreadResponse(
              channelResponse,
              generateMsg({ id: parentMessageResponse.id }),
              {
                custom: { [customKey1]: 2 },
              },
            ),
          });

          const stateAfter = thread.state.getLatestValue();

          expect(stateAfter.custom).to.not.have.property(customKey2);
          expect(stateAfter.custom[customKey1]).to.equal(2);
        });
      });

      describe('Event: channel.rewound', () => {
        const at = (minute: number) =>
          convertDateToTimestamp(new Date(Date.UTC(2020, 0, 1, 0, minute, 0)));
        // the rewind kept the channel up to minute 2 and hid everything after it, up to minute 5
        const rewoundEvent = (
          type: 'channel.rewound' | 'notification.channel_rewound',
        ) => ({
          type,
          cid: channel.cid,
          channel: { last_message_at: at(2) },
          rewind: {
            id: 'rewind-id',
            message_id: 'target',
            inclusive: false,
            hidden_count_at_rewind: 1,
            created_at: at(5),
          },
          hidden_ranges: [
            { from: at(0), to: at(0.5), from_inclusive: true },
            { from: at(2), to: at(5), from_inclusive: false },
          ],
        });
        const threadWith = ({
          parentAt,
          lastReplyAt,
          channelOverrides,
        }: {
          parentAt: number;
          lastReplyAt: number;
          channelOverrides?: Partial<ChannelResponse>;
        }) =>
          createTestThread({
            channelOverrides,
            latest_replies: [],
            last_message_at: at(lastReplyAt),
            parentMessageOverrides: { id: uuidv4(), created_at: at(parentAt) },
          });
        const isStale = (thread: Thread) => thread.state.getLatestValue().isStateStale;
        const register = (...threads: Thread[]) => {
          client.threads.registerSubscriptions();
          threads.forEach((thread) => client.threads.register(thread));
        };

        it('flags a thread stale when it has a reply newer than the kept messages', () => {
          const thread = threadWith({ parentAt: 1, lastReplyAt: 3 });
          register(thread);

          client.dispatchEvent(rewoundEvent('channel.rewound'));

          expect(isStale(thread)).toBe(true);
        });

        it('removes the loaded replies in the hidden ranges', () => {
          const parentId = uuidv4();
          const reply = (id: string, minute: number) =>
            generateMsg({
              id,
              cid: channel.cid,
              parent_id: parentId,
              created_at: at(minute),
            }) as MessageResponse;
          const thread = createTestThread({
            latest_replies: [reply('r1', 1.5), reply('r3', 3)],
            last_message_at: at(3),
            parentMessageOverrides: { id: parentId, created_at: at(1) },
          });
          register(thread);

          client.dispatchEvent(rewoundEvent('channel.rewound'));

          expect(thread.messagePaginator.items?.map(({ id }) => id)).toEqual(['r1']);
          expect(isStale(thread)).toBe(true);
        });

        it('does the same for a member who is not watching', () => {
          const thread = threadWith({ parentAt: 1, lastReplyAt: 3 });
          register(thread);

          client.dispatchEvent(rewoundEvent('notification.channel_rewound'));

          expect(isStale(thread)).toBe(true);
        });

        it('flags a thread stale when its latest reply came after the rewind', () => {
          const thread = threadWith({ parentAt: 1, lastReplyAt: 6 });
          register(thread);

          client.dispatchEvent(rewoundEvent('channel.rewound'));

          expect(isStale(thread)).toBe(true);
        });

        it('records parentHiddenAt when an earlier range hid the parent', () => {
          const thread = threadWith({ parentAt: 0, lastReplyAt: 1 });
          register(thread);

          client.dispatchEvent(rewoundEvent('channel.rewound'));

          expect(thread.state.getLatestValue().parentHiddenAt).toBe(at(5));
        });

        it('leaves a thread whose replies are all among the kept messages', () => {
          const thread = threadWith({ parentAt: 1, lastReplyAt: 2 });
          register(thread);

          client.dispatchEvent(rewoundEvent('channel.rewound'));

          expect(isStale(thread)).toBe(false);
        });

        it('records parentHiddenAt, without flagging stale, when the rewind hid the parent', () => {
          const thread = threadWith({ parentAt: 3, lastReplyAt: 4 });
          register(thread);

          client.dispatchEvent(rewoundEvent('notification.channel_rewound'));

          expect(thread.state.getLatestValue().parentHiddenAt).toBe(at(5));
          expect(isStale(thread)).toBe(false);
        });

        it('leaves the parent of a thread started after the rewind', () => {
          const thread = threadWith({ parentAt: 6, lastReplyAt: 7 });
          register(thread);

          client.dispatchEvent(rewoundEvent('channel.rewound'));

          expect(thread.state.getLatestValue().parentHiddenAt).toBeNull();
        });

        it('takes a thread whose parent the rewind hid out of the list', () => {
          const hidden = threadWith({ parentAt: 3, lastReplyAt: 4 });
          const kept = threadWith({ parentAt: 1, lastReplyAt: 2 });
          client.threads.registerSubscriptions();
          client.threads.paginator.setItems({
            isFirstPage: true,
            isLastPage: true,
            valueOrFactory: [hidden, kept],
          });

          client.dispatchEvent(rewoundEvent('channel.rewound'));

          expect(client.threads.paginator.items).toEqual([kept]);
        });

        it('keeps parentHiddenAt through a reload response that predates the rewind', async () => {
          const thread = threadWith({ parentAt: 3, lastReplyAt: 4 });
          register(thread);
          let respond: (
            value: ReturnType<typeof createGetThreadResponse>,
          ) => void = () => {};
          sinon.stub(client, 'getThread').returns(
            new Promise((resolve) => {
              respond = resolve;
            }) as never,
          );
          const reloading = thread.reload();

          client.dispatchEvent(rewoundEvent('channel.rewound'));
          respond(
            createGetThreadResponse({
              parentMessageOverrides: { id: thread.id, created_at: at(3) },
            }),
          );
          await reloading;

          expect(thread.state.getLatestValue().parentHiddenAt).toBe(at(5));
        });

        it('does not reload a thread whose parent the rewind hid', async () => {
          const thread = threadWith({ parentAt: 3, lastReplyAt: 4 });
          register(thread);
          const stub = sinon.stub(client, 'getThread');
          client.dispatchEvent(rewoundEvent('channel.rewound'));

          await thread.reload();

          expect(stub.called).toBe(false);
        });

        describe('during a reload', () => {
          const reloadInFlight = (thread: Thread) => {
            let respond: () => void = () => {};
            sinon.stub(client, 'getThread').returns(
              new Promise((resolve) => {
                respond = () =>
                  resolve(
                    createGetThreadResponse({
                      parentMessageOverrides: { id: thread.id, created_at: at(1) },
                    }) as never,
                  );
              }) as never,
            );
            const reloading = thread.reload();
            return async () => {
              respond();
              await reloading;
            };
          };

          it('flags the thread stale again after a reload the rewind landed during', async () => {
            const thread = threadWith({ parentAt: 1, lastReplyAt: 3 });
            register(thread);
            thread.state.partialNext({ isStateStale: true });
            const finishReload = reloadInFlight(thread);

            client.dispatchEvent(rewoundEvent('channel.rewound'));
            await finishReload();

            expect(isStale(thread)).toBe(true);
          });

          it('leaves the thread fresh after a reload no rewind landed during', async () => {
            const thread = threadWith({ parentAt: 1, lastReplyAt: 3 });
            register(thread);
            thread.state.partialNext({ isStateStale: true });
            const finishReload = reloadInFlight(thread);

            await finishReload();

            expect(isStale(thread)).toBe(false);
          });
        });

        it('leaves the threads of other channels', () => {
          const otherId = uuidv4();
          const thread = threadWith({
            parentAt: 1,
            lastReplyAt: 3,
            channelOverrides: { id: otherId, cid: `${channelResponse.type}:${otherId}` },
          });
          register(thread);

          client.dispatchEvent(rewoundEvent('channel.rewound'));

          expect(isStale(thread)).toBe(false);
        });
      });

      describe('channel watch status', () => {
        // What sets `watchStatus` (stopWatching, a dropped connection) is pinned in channel.test.js.
        it('marks the thread stale when this client stops watching its channel', () => {
          const thread = createTestThread();
          subscribeThread(thread);
          thread.channel.watchStatus = ChannelWatchStatus.Watching;

          thread.channel.watchStatus = ChannelWatchStatus.NotWatching;

          expect(thread.hasStaleState).to.be.true;
          thread.unregisterSubscriptions();
        });

        it('leaves a dropped connection to recovery, which reloads open threads itself', () => {
          const thread = createTestThread();
          subscribeThread(thread);
          thread.channel.watchStatus = ChannelWatchStatus.Watching;

          thread.channel.watchStatus = ChannelWatchStatus.WasWatching;

          expect(thread.hasStaleState).to.be.false;
          thread.unregisterSubscriptions();
        });

        it("ignores another channel's watch ending", () => {
          const thread = createTestThread();
          subscribeThread(thread);
          const other = client.channelManager.ensure({ type: 'messaging', id: uuidv4() });
          other.watchStatus = ChannelWatchStatus.Watching;

          other.watchStatus = ChannelWatchStatus.NotWatching;

          expect(thread.hasStaleState).to.be.false;
          thread.unregisterSubscriptions();
        });
      });

      describe('Event: message.read', () => {
        it('does not update read state with events from other threads', () => {
          const thread = createTestThread({
            read: [
              {
                last_read: nowNs(),
                user: { id: 'bob' },
                unread_messages: 42,
              },
            ],
          });
          subscribeThread(thread);

          const stateBefore = thread.state.getLatestValue();
          expect(stateBefore.read['bob']?.unreadMessageCount).to.equal(42);

          client.dispatchEvent({
            type: 'message.read',
            user: { id: 'bob' },
            thread: generateThreadResponse(
              channelResponse,
              generateMsg(),
            ) as ThreadStateResponse,
          });

          const stateAfter = thread.state.getLatestValue();
          expect(stateAfter.read['bob']?.unreadMessageCount).to.equal(42);
        });

        it('correctly updates read information for user', () => {
          const lastReadAt = new Date();
          const thread = createTestThread({
            read: [
              {
                last_read: dateToNs(lastReadAt),
                last_read_message_id: '',
                unread_messages: 42,
                user: { id: 'bob' },
              },
            ],
          });
          subscribeThread(thread);

          const stateBefore = thread.state.getLatestValue();
          expect(stateBefore.read['bob']?.unreadMessageCount).to.equal(42);
          const createdAt = new Date();

          client.dispatchEvent({
            type: 'message.read',
            user: { id: 'bob' },
            thread: generateThreadResponse(
              channelResponse,
              generateMsg({ id: parentMessageResponse.id }),
            ) as ThreadStateResponse,
            created_at: dateToNs(createdAt),
          });

          const stateAfter = thread.state.getLatestValue();
          expect(stateAfter.read['bob']?.unreadMessageCount).to.equal(0);
          expect(stateAfter.read['bob']?.lastReadAt).to.equal(dateToNs(createdAt));

          thread.unregisterSubscriptions();
        });
      });

      describe('Event: notification.mark_unread', () => {
        it('ignores event from a different thread', () => {
          const thread = createTestThread({
            read: [
              {
                last_read: nowNs(),
                user: { id: TEST_USER_ID },
                unread_messages: 0,
              },
            ],
          });
          subscribeThread(thread);
          const stateBefore = thread.state.getLatestValue();

          client.dispatchEvent({
            type: 'notification.mark_unread',
            user: { id: TEST_USER_ID },
            created_at: nowNs(),
            thread_id: uuidv4(),
            unread_messages: 7,
          });

          const stateAfter = thread.state.getLatestValue();
          expect(stateAfter).to.equal(stateBefore);
        });

        it('updates read state for the user when marked unread', () => {
          const lastReadMessageId = uuidv4();
          const thread = createTestThread({
            read: [
              {
                last_read: nowNs(),
                user: { id: TEST_USER_ID },
                unread_messages: 0,
                last_read_message_id: lastReadMessageId,
              },
            ],
          });
          subscribeThread(thread);

          const lastReadAt = new Date();
          const createdAt = new Date(Date.now() - 5000);
          const firstUnreadMessageId = uuidv4();

          client.dispatchEvent({
            type: 'notification.mark_unread',
            user: { id: TEST_USER_ID },
            created_at: dateToNs(createdAt),
            last_read_at: dateToNs(lastReadAt),
            thread_id: thread.id,
            first_unread_message_id: firstUnreadMessageId,
            unread_messages: 3,
          });

          const stateAfter = thread.state.getLatestValue();
          expect(stateAfter.read[TEST_USER_ID]?.unreadMessageCount).to.equal(3);
          expect(stateAfter.read[TEST_USER_ID]?.firstUnreadMessageId).to.equal(
            firstUnreadMessageId,
          );
          expect(stateAfter.read[TEST_USER_ID]?.lastReadAt).to.equal(
            dateToNs(lastReadAt),
          );
          expect(stateAfter.read[TEST_USER_ID]?.lastReadMessageId).to.equal(
            lastReadMessageId,
          );
        });

        it('creates a read entry for a user that did not have one previously', () => {
          const thread = createTestThread();
          subscribeThread(thread);

          const otherUserId = 'bob';
          const createdAt = new Date();

          client.dispatchEvent({
            type: 'notification.mark_unread',
            user: { id: otherUserId },
            created_at: dateToNs(createdAt),
            thread_id: thread.id,
            unread_messages: 4,
          });

          const stateAfter = thread.state.getLatestValue();
          expect(stateAfter.read[otherUserId]?.unreadMessageCount).to.equal(4);
          expect(stateAfter.read[otherUserId]?.user.id).to.equal(otherUserId);
          expect(stateAfter.read[otherUserId]?.lastReadAt).to.equal(dateToNs(createdAt));
        });
      });

      describe('Event: message.new', () => {
        it('ignores a reply if it does not belong to the associated thread', () => {
          const thread = createTestThread();
          subscribeThread(thread);
          const stateBefore = thread.state.getLatestValue();

          client.dispatchEvent({
            type: 'message.new',
            message: generateMsg({ parent_id: uuidv4() }) as MessageResponse,
            user: { id: TEST_USER_ID },
          });

          const stateAfter = thread.state.getLatestValue();
          expect(stateBefore).to.equal(stateAfter);

          thread.unregisterSubscriptions();
        });

        it('prevents handling a reply if the state of the thread is stale', () => {
          const thread = createTestThread();
          subscribeThread(thread);
          thread.state.partialNext({ isStateStale: true });
          const stateBefore = thread.state.getLatestValue();

          client.dispatchEvent({
            type: 'message.new',
            message: generateMsg({ parent_id: uuidv4() }) as MessageResponse,
            user: { id: TEST_USER_ID },
          });

          const stateAfter = thread.state.getLatestValue();
          expect(stateBefore).to.equal(stateAfter);

          thread.unregisterSubscriptions();
        });

        it('increments unread count if the reply does not belong to current user', () => {
          const thread = createTestThread({
            read: [
              {
                last_read: nowNs(),
                user: { id: TEST_USER_ID },
                unread_messages: 0,
              },
            ],
          });
          subscribeThread(thread);

          const newMessage = makeReply({ user: { id: 'bob' } });
          client.dispatchEvent({
            type: 'message.new',
            message: newMessage,
            user: { id: 'bob' },
          });

          expect(repliesOf(thread).map((reply) => reply.id)).to.include(newMessage.id);
          expect(thread.ownUnreadCount).to.equal(1);

          thread.unregisterSubscriptions();
        });

        it('tracks reply_count from the authoritative parent update, not a local increment on new reply', () => {
          const thread = createTestThread({
            reply_count: 0,
            read: [
              {
                last_read: nowNs(),
                user: { id: TEST_USER_ID },
                unread_messages: 0,
              },
            ],
          });
          subscribeThread(thread);

          const newMessage = generateMsg({
            parent_id: thread.id,
            user: { id: 'bob' },
          }) as MessageResponse;

          // A received reply must NOT locally bump replyCount. The count is kept authoritative by
          // the parent's server-driven reply_count (below); a local increment double-counted
          // received replies on top of that re-sync (see subscribeNewReplies).
          client.dispatchEvent({
            type: 'message.new',
            message: newMessage,
            user: { id: 'bob' },
          });
          expect(thread.state.getLatestValue().replyCount).to.equal(0);

          // The server delivers the authoritative reply_count via the parent's message.updated.
          client.dispatchEvent({
            type: 'message.updated',
            message: { ...parentMessageResponse, reply_count: 1 } as MessageResponse,
            user: { id: 'bob' },
          });

          const stateAfter = thread.state.getLatestValue();
          expect(stateAfter.replyCount).to.equal(1);
          expect(stateAfter.parentMessage.reply_count).to.equal(1);

          thread.unregisterSubscriptions();
        });

        it('does not change local reply_count on message.new (parent-message-driven, so duplicates are harmless)', () => {
          const existingReply = generateMsg({
            parent_id: parentMessageResponse.id,
            user: { id: 'bob' },
          }) as MessageResponse;
          const thread = createTestThread({
            latest_replies: [existingReply],
            reply_count: 1,
            parentMessageOverrides: { reply_count: 1 },
            read: [
              {
                user: { id: TEST_USER_ID },
                last_read: nowNs(),
                unread_messages: 0,
              },
            ],
          });
          subscribeThread(thread);

          // reply_count is sourced from the parent message, so it starts at 1.
          expect(thread.state.getLatestValue().replyCount).to.equal(1);

          // A message.new (here a duplicate of an already-loaded reply) must not locally change the
          // count — the authoritative reply_count comes from the parent message, so this is a no-op.
          client.dispatchEvent({
            type: 'message.new',
            message: existingReply,
            user: { id: 'bob' },
          });

          const stateAfter = thread.state.getLatestValue();
          expect(stateAfter.replyCount).to.equal(1);
          expect(stateAfter.parentMessage.reply_count).to.equal(1);

          thread.unregisterSubscriptions();
        });

        it('handles receiving a reply that was previously optimistically added', () => {
          const thread = createTestThread({
            latest_replies: [makeReply()],
            reply_count: 1,
            read: [
              {
                user: { id: TEST_USER_ID },
                last_read: nowNs(),
                unread_messages: 0,
              },
            ],
          });
          const message = makeReply({ user: { id: TEST_USER_ID } });
          thread.upsertReplyLocally({ message });

          expect(repliesOf(thread)).to.have.length(2);
          expect(thread.ownUnreadCount).to.equal(0);

          client.dispatchEvent({
            type: 'message.new',
            message,
            user: { id: TEST_USER_ID },
          });

          // Receiving the same reply over the WS must not duplicate it.
          expect(repliesOf(thread)).to.have.length(2);
          expect(thread.ownUnreadCount).to.equal(0);
        });
      });

      it('resets unread count when new message is by the current user', () => {
        const thread = createTestThread({
          read: [
            {
              last_read: nowNs(),
              user: { id: TEST_USER_ID },
              unread_messages: 42,
            },
          ],
        });
        subscribeThread(thread);

        expect(thread.ownUnreadCount).to.equal(42);

        client.dispatchEvent({
          type: 'message.new',
          message: generateMsg({
            parent_id: thread.id,
            user: { id: TEST_USER_ID },
          }) as MessageResponse,
          user: { id: TEST_USER_ID },
        });

        expect(thread.ownUnreadCount).to.equal(0);

        thread.unregisterSubscriptions();
      });

      it('does not increment unread count in an active thread', () => {
        const thread = createTestThread({
          read: [
            {
              last_read: nowNs(),
              user: { id: TEST_USER_ID },
              unread_messages: 0,
            },
          ],
        });
        subscribeThread(thread);
        thread.activate();

        client.dispatchEvent({
          type: 'message.new',
          message: generateMsg({
            parent_id: thread.id,
            user: { id: 'bob' },
          }) as MessageResponse,
          user: { id: 'bob' },
        });

        expect(thread.ownUnreadCount).to.equal(0);

        thread.unregisterSubscriptions();
      });

      describe('Event: message.deleted', () => {
        it('deletes reply from local store if it was hard-deleted', () => {
          const createdAt = new Date().getTime();
          // five messages "created" second apart
          const messages = Array.from(
            { length: 5 },
            (_, i) =>
              generateMsg({
                parent_id: parentMessageResponse.id,
                created_at: convertDateToTimestamp(new Date(createdAt + 1000 * i)),
              }) as MessageResponse,
          );
          const thread = createTestThread({ latest_replies: messages });
          subscribeThread(thread);

          const messageToDelete = messages[2];

          client.dispatchEvent({
            type: 'message.deleted',
            hard_delete: true,
            message: messageToDelete,
          });

          const replies = repliesOf(thread);
          expect(replies).to.have.lengthOf(4);
          expect(replies.find((reply) => reply.id === messageToDelete.id)).to.be
            .undefined;

          thread.unregisterSubscriptions();
        });

        it('updates deleted_at property of the reply if it was soft deleted', () => {
          const createdAt = new Date().getTime();
          // five messages "created" second apart
          const messages = Array.from({ length: 5 }, (_, i) =>
            makeReply({ created_at: msToNs(createdAt + 1000 * i) }),
          );
          const thread = createTestThread({ latest_replies: messages, reply_count: 5 });
          subscribeThread(thread);

          const messageToDelete = messages[2];

          expect(messageToDelete.deleted_at).to.be.undefined;

          const deletedAt = new Date();
          client.dispatchEvent({
            type: 'message.deleted',
            message: {
              ...messageToDelete,
              type: 'deleted',
              deleted_at: deletedAt,
            },
          });

          // Soft delete routes through upsertReplyLocally, so the reply is retained (marked) in place.
          const replies = repliesOf(thread);
          expect(replies).to.have.lengthOf(5);
          expect(replies[2].id).to.equal(messageToDelete.id);
          expect(replies[2]).to.not.equal(messageToDelete);
          expect(replies[2].deleted_at).to.be.a('date');
          expect(replies[2].deleted_at!.toISOString()).to.equal(deletedAt.toISOString());
          expect(replies[2].type).to.equal('deleted');

          thread.unregisterSubscriptions();
        });

        it('handles deletion of the thread (updates deleted_at and parentMessage properties)', () => {
          const thread = createTestThread();
          subscribeThread(thread);

          const stateBefore = thread.state.getLatestValue();

          const parentMessage = generateMsg({
            id: thread.id,
            deleted_at: convertDateToTimestamp(new Date()),
            type: 'deleted',
          }) as MessageResponse;

          expect(thread.id).to.equal(parentMessage.id);
          expect(stateBefore.deletedAt).to.be.null;

          client.dispatchEvent({ type: 'message.deleted', message: parentMessage });

          const stateAfter = thread.state.getLatestValue();

          expect(stateAfter.deletedAt).to.be.a('number');
          expect(stateAfter.deletedAt).to.equal(parentMessage.deleted_at);
          expect(stateAfter.parentMessage.deleted_at).to.be.a('number');
          expect(stateAfter.parentMessage.deleted_at).to.equal(parentMessage.deleted_at);
        });

        it('reflects quoted_message updates in messagePaginator cache', () => {
          const thread = createTestThread();
          subscribeThread(thread);

          // Another reply in the same thread: quoted-message updates stay within it, as on `master`.
          const quotedMessage = generateMsg({
            id: uuidv4(),
            parent_id: thread.id,
            text: 'before delete',
          }) as MessageResponse;
          const quoteCarrier = generateMsg({
            id: uuidv4(),
            parent_id: thread.id,
            quoted_message_id: quotedMessage.id,
            quoted_message: quotedMessage,
          }) as MessageResponse;

          thread.messagePaginator.setItems({
            valueOrFactory: [quoteCarrier].map(formatMessage),
            isFirstPage: true,
            isLastPage: true,
          });

          client.dispatchEvent({
            type: 'message.deleted',
            message: {
              ...quotedMessage,
              type: 'deleted',
              deleted_at: convertDateToTimestamp(new Date().toISOString()),
            },
          });

          expect(
            thread.messagePaginator.getItem(quoteCarrier.id)?.quoted_message?.type,
          ).to.equal('deleted');

          thread.unregisterSubscriptions();
        });
      });

      describe('Events: message.updated, reaction.new, reaction.deleted', () => {
        // Reaction events are routed through messagePaginator.reflectReaction (see the "ingests"
        // tests below); only message-update events go through updateParentMessageOrReplyLocally.
        (['message.updated', 'message.undeleted'] as const).forEach((eventType) => {
          it(`updates reply or parent message on "${eventType}"`, () => {
            const thread = createTestThread();
            const updateParentMessageOrReplyLocallySpy = sinon.spy(
              thread,
              'updateParentMessageOrReplyLocally',
            );
            subscribeThread(thread);

            client.dispatchEvent({
              type: eventType,
              message: generateMsg({ parent_id: thread.id }) as MessageResponse,
            });

            expect(updateParentMessageOrReplyLocallySpy.calledOnce).to.be.true;

            thread.unregisterSubscriptions();
          });
        });

        it("preserves the current user's own_reactions on a cross-user reaction to a reply", () => {
          const thread = createTestThread();
          subscribeThread(thread);
          const messageId = uuidv4();
          // Seed a reply that already carries the current user's own reaction.
          thread.messagePaginator.ingestItem(
            formatMessage(
              generateMsg({
                cid: thread.channel.cid,
                id: messageId,
                parent_id: thread.id,
                own_reactions: [
                  { type: 'love', user_id: TEST_USER_ID, message_id: messageId },
                ],
              }) as MessageResponse,
            ),
          );

          // A different user reacts; the WS event message carries own_reactions: [].
          client.dispatchEvent({
            type: 'reaction.new',
            message: generateMsg({
              id: messageId,
              parent_id: thread.id,
              own_reactions: [],
            }) as MessageResponse,
            reaction: {
              type: 'like',
              user_id: 'other-user',
              message_id: messageId,
              created_at: nowNs(),
            },
          });

          const own = thread.messagePaginator.getItem(messageId)?.own_reactions ?? [];
          expect(own.some((r) => r.type === 'love' && r.user_id === TEST_USER_ID)).to.be
            .true;
          // The other user's reaction is not added to the current user's own_reactions.
          expect(own.some((r) => r.user_id === 'other-user')).to.be.false;

          thread.unregisterSubscriptions();
        });

        it('preserves mark_groups and own_marks of a reply on "message.updated"', () => {
          const thread = createTestThread();
          subscribeThread(thread);
          const messageId = uuidv4();
          const mark_groups = {
            played: {
              count: 1,
              latest_by: [{ user_id: 'other-user', created_at: nowNs() }],
            },
          };
          const own_marks = [{ type: 'played', created_at: nowNs() }];
          thread.messagePaginator.ingestItem(
            formatMessage(
              generateMsg({
                cid: thread.channel.cid,
                id: messageId,
                parent_id: thread.id,
                mark_groups,
                own_marks,
              }) as MessageResponse,
            ),
          );

          // Events don't carry marks.
          client.dispatchEvent({
            type: 'message.updated',
            message: generateMsg({
              id: messageId,
              parent_id: thread.id,
              own_reactions: [],
            }) as MessageResponse,
          });

          const reply = thread.messagePaginator.getItem(messageId);
          expect(reply?.mark_groups).to.deep.equal(mark_groups);
          expect(reply?.own_marks).to.deep.equal(own_marks);

          thread.unregisterSubscriptions();
        });

        (['user.messages.deleted', 'user.deleted'] as const).forEach((eventType) => {
          it(`soft-deletes a banned user's replies in the thread paginator on "${eventType}"`, () => {
            const thread = createTestThread();
            subscribeThread(thread);
            const bannedUserId = 'banned-user';
            const replyId = uuidv4();
            thread.messagePaginator.ingestPage({
              page: [
                formatMessage(
                  generateMsg({
                    id: replyId,
                    parent_id: thread.id,
                    user: { id: bannedUserId },
                  }) as MessageResponse,
                ),
              ],
              isHead: true,
              isTail: true,
              setActive: true,
            });

            client.dispatchEvent({
              type: eventType,
              user: {
                id: bannedUserId,
                deleted_at: convertDateToTimestamp(new Date().toISOString()),
              },
              created_at: nowNs(),
            });

            expect(thread.messagePaginator.getItem(replyId)?.type).to.equal('deleted');

            thread.unregisterSubscriptions();
          });
        });

        it('replaces an updated user in the thread paginator\'s replies on "user.updated"', () => {
          const thread = createTestThread();
          subscribeThread(thread);
          const authorId = 'renamed-user';
          const replyId = uuidv4();
          thread.messagePaginator.ingestPage({
            page: [
              formatMessage(
                generateMsg({
                  id: replyId,
                  parent_id: thread.id,
                  user: { id: authorId, name: 'Old name' },
                }) as MessageResponse,
              ),
            ],
            isHead: true,
            isTail: true,
            setActive: true,
          });

          client.dispatchEvent({
            type: 'user.updated',
            user: { id: authorId, name: 'New name' },
            created_at: nowNs(),
          });

          expect(thread.messagePaginator.getItem(replyId)?.user?.name).to.equal(
            'New name',
          );
          expect(
            thread.messagePaginator.items?.find((reply) => reply.id === replyId)?.user
              ?.name,
          ).to.equal('New name');

          thread.unregisterSubscriptions();
        });

        it('replaces an updated user in the parent message on "user.updated" when no channel paginator holds it', () => {
          const authorId = 'renamed-parent-author';
          const thread = createTestThread({
            parentMessageOverrides: { user: { id: authorId, name: 'Old name' } },
          });
          subscribeThread(thread);
          expect(channel.messagePaginator.getItem(thread.id)).to.be.undefined;
          expect(thread.state.getLatestValue().parentMessage.user?.name).to.equal(
            'Old name',
          );

          client.dispatchEvent({
            type: 'user.updated',
            user: { id: authorId, name: 'New name' },
            created_at: nowNs(),
          });

          expect(thread.state.getLatestValue().parentMessage.user?.name).to.equal(
            'New name',
          );

          thread.unregisterSubscriptions();
        });

        it('applies "reaction.new" to a reply the thread paginator already holds', () => {
          const thread = createTestThread();
          subscribeThread(thread);
          const message = generateMsg({
            id: uuidv4(),
            parent_id: thread.id,
            own_reactions: [],
          }) as MessageResponse;
          thread.messagePaginator.ingestPage({
            page: [formatMessage(message)],
            isHead: true,
            isTail: true,
            setActive: true,
          });

          client.dispatchEvent({
            type: 'reaction.new',
            cid: thread.channel.cid,
            message,
            reaction: {
              type: 'love',
              user_id: TEST_USER_ID,
              message_id: message.id,
              created_at: nowNs(),
            },
          });

          const item = thread.messagePaginator.getItem(message.id);
          expect(item?.own_reactions?.some((r) => r.type === 'love')).to.be.true;

          thread.unregisterSubscriptions();
        });

        it('ignores "reaction.new" message in thread messagePaginator when parent_id does not match thread.id', () => {
          const thread = createTestThread();
          subscribeThread(thread);
          const message = generateMsg({
            id: uuidv4(),
            parent_id: uuidv4(),
          }) as MessageResponse;

          client.dispatchEvent({
            type: 'reaction.new',
            message,
            reaction: {
              type: 'love',
              user_id: TEST_USER_ID,
              message_id: message.id,
              created_at: nowNs(),
            },
          });

          expect(thread.messagePaginator.getItem(message.id)).to.be.undefined;

          thread.unregisterSubscriptions();
        });

        (['reaction.deleted', 'reaction.updated'] as const).forEach((eventType) => {
          it(`applies "${eventType}" to a reply the thread paginator already holds`, () => {
            const thread = createTestThread();
            subscribeThread(thread);
            const message = generateMsg({
              id: uuidv4(),
              parent_id: thread.id,
            }) as MessageResponse;
            thread.messagePaginator.ingestPage({
              page: [formatMessage(message)],
              isHead: true,
              isTail: true,
              setActive: true,
            });

            client.dispatchEvent({
              type: eventType,
              cid: thread.channel.cid,
              message,
              reaction: {
                type: 'love',
                user_id: TEST_USER_ID,
                message_id: message.id,
                created_at: nowNs(),
              },
            });

            expect(thread.messagePaginator.getItem(message.id)?.id).to.equal(message.id);

            thread.unregisterSubscriptions();
          });

          it(`ignores "${eventType}" message in thread messagePaginator when parent_id does not match thread.id`, () => {
            const thread = createTestThread();
            subscribeThread(thread);
            const message = generateMsg({
              id: uuidv4(),
              parent_id: uuidv4(),
            }) as MessageResponse;

            client.dispatchEvent({
              type: eventType,
              message,
              reaction: {
                type: 'love',
                user_id: TEST_USER_ID,
                message_id: message.id,
                created_at: nowNs(),
              },
            });

            expect(thread.messagePaginator.getItem(message.id)).to.be.undefined;

            thread.unregisterSubscriptions();
          });
        });

        it('reflects quoted_message updates in messagePaginator on "message.updated"', () => {
          const thread = createTestThread();
          subscribeThread(thread);

          // Another reply in the same thread: quoted-message updates stay within it, as on `master`.
          const quotedMessage = generateMsg({
            id: uuidv4(),
            parent_id: thread.id,
            text: 'before update',
          }) as MessageResponse;
          const quoteCarrier = generateMsg({
            id: uuidv4(),
            parent_id: thread.id,
            quoted_message_id: quotedMessage.id,
            quoted_message: quotedMessage,
          }) as MessageResponse;

          thread.messagePaginator.setItems({
            valueOrFactory: [quoteCarrier].map(formatMessage),
            isFirstPage: true,
            isLastPage: true,
          });

          client.dispatchEvent({
            type: 'message.updated',
            message: { ...quotedMessage, text: 'after update' },
          });

          expect(
            thread.messagePaginator.getItem(quoteCarrier.id)?.quoted_message?.text,
          ).to.equal('after update');

          thread.unregisterSubscriptions();
        });

        it('reflects quoted_message updates in messagePaginator on "message.undeleted"', () => {
          const thread = createTestThread();
          subscribeThread(thread);

          // Another reply in the same thread: quoted-message updates stay within it, as on `master`.
          const quotedMessage = generateMsg({
            id: uuidv4(),
            parent_id: thread.id,
            text: 'before undelete',
            type: 'deleted',
          }) as MessageResponse;
          const quoteCarrier = generateMsg({
            id: uuidv4(),
            parent_id: thread.id,
            quoted_message_id: quotedMessage.id,
            quoted_message: quotedMessage,
          }) as MessageResponse;

          thread.messagePaginator.setItems({
            valueOrFactory: [quoteCarrier].map(formatMessage),
            isFirstPage: true,
            isLastPage: true,
          });

          client.dispatchEvent({
            type: 'message.undeleted',
            message: { ...quotedMessage, type: 'regular', text: 'after undelete' },
          });

          expect(
            thread.messagePaginator.getItem(quoteCarrier.id)?.quoted_message?.text,
          ).to.equal('after undelete');
          expect(
            thread.messagePaginator.getItem(quoteCarrier.id)?.quoted_message?.type,
          ).to.equal('regular');

          thread.unregisterSubscriptions();
        });
      });
    });
  });

  describe('message operations', () => {
    // The thread's MessageOperations is built by `createMessageOperations`, which both Channel and
    // Thread share. Two things are thread-specific about that wiring and nothing else covered them:
    // the `parent_id` stamp, and the fact that a thread resolves its request handlers from the
    // PARENT CHANNEL's config (`ThreadConfig.requestHandlers` carries only `markReadRequest`).
    const captureOutgoingSend = (onSend: (message: MessageRequest) => void) =>
      channel.configState.partialNext({
        requestHandlers: {
          sendMessageRequest: async ({ message }) => {
            onSend(message as MessageRequest);
            return { message: generateMsg({ id: message?.id }) as MessageResponse };
          },
        },
      });

    // `createMessageOperations` reads both off the paginator. Pinned here because getting either
    // wrong sends a channel message as a reply, or a reply to the wrong parent, with no type error.
    it('exposes the channel and parent message id the operations are built from', () => {
      const thread = createTestThread();

      expect(channel.messagePaginator.channel).toBe(channel);
      expect(channel.messagePaginator.parentMessageId).toBeUndefined();
      expect(thread.messagePaginator.channel).toBe(thread.channel);
      expect(thread.messagePaginator.parentMessageId).toBe(thread.id);
    });

    it('stamps parent_id on a reply sent through the thread', async () => {
      const thread = createTestThread();
      let sent: MessageRequest | undefined;
      captureOutgoingSend((message) => {
        sent = message;
      });

      const localMessage = formatMessage(makeReply({ parent_id: undefined }));
      await thread.messageOperations.send({ localMessage });

      expect(sent?.parent_id).to.equal(thread.id);
    });

    it('hands a request handler only the documented fields', async () => {
      const sendMessageRequest = vi.fn(async ({ message }) => ({
        message: generateMsg({ id: message?.id }) as MessageResponse,
      }));
      const updateMessageRequest = vi.fn(async ({ localMessage }) => ({
        message: generateMsg({ id: localMessage.id }) as MessageResponse,
      }));
      channel.configState.partialNext({
        requestHandlers: { sendMessageRequest, updateMessageRequest },
      });

      const localMessage = formatMessage(
        generateMsg({ cid: channel.cid }) as MessageResponse,
      );
      const sendParams = { localMessage, stray: true };
      await channel.messageOperations.send(sendParams);
      const updateParams = { localMessage, stray: true };
      await channel.messageOperations.update(updateParams);

      expect(Object.keys(sendMessageRequest.mock.calls[0][0]).sort()).toEqual([
        'localMessage',
        'message',
        'options',
      ]);
      expect(Object.keys(updateMessageRequest.mock.calls[0][0]).sort()).toEqual([
        'localMessage',
        'options',
      ]);
    });

    it('stops the channel typing indicator on a channel send', async () => {
      const stopTyping = vi.spyOn(channel, 'stopTyping').mockResolvedValue(undefined);
      captureOutgoingSend(() => undefined);

      await channel.messageOperations.send({
        localMessage: formatMessage(generateMsg({ cid: channel.cid }) as MessageResponse),
      });

      expect(stopTyping).toHaveBeenCalledTimes(1);
      expect(stopTyping).toHaveBeenCalledWith(undefined);
    });

    it('stops the thread typing indicator on a thread reply', async () => {
      const thread = createTestThread();
      const stopTyping = vi.spyOn(channel, 'stopTyping').mockResolvedValue(undefined);
      captureOutgoingSend(() => undefined);

      await thread.messageOperations.send({
        localMessage: formatMessage(makeReply({ parent_id: undefined })),
      });

      expect(stopTyping).toHaveBeenCalledTimes(1);
      expect(stopTyping).toHaveBeenCalledWith(thread.id);
    });

    it('does not stop typing on a thread reply when its composer publishes no typing events', async () => {
      const thread = createTestThread();
      const stopTyping = vi.spyOn(channel, 'stopTyping').mockResolvedValue(undefined);
      thread.messageComposer.updateConfig({ text: { publishTypingEvents: false } });
      captureOutgoingSend(() => undefined);

      await thread.messageOperations.send({
        localMessage: formatMessage(makeReply({ parent_id: undefined })),
      });

      expect(stopTyping).not.toHaveBeenCalled();
    });

    it('does not stop typing when the composer publishes no typing events', async () => {
      const stopTyping = vi.spyOn(channel, 'stopTyping').mockResolvedValue(undefined);
      channel.messageComposer.updateConfig({ text: { publishTypingEvents: false } });
      captureOutgoingSend(() => undefined);

      await channel.messageOperations.send({
        localMessage: formatMessage(generateMsg({ cid: channel.cid }) as MessageResponse),
      });

      expect(stopTyping).not.toHaveBeenCalled();
    });

    it('lets a registered handler send through the default request', async () => {
      const wire = vi.spyOn(channel, 'sendMessage').mockImplementation(
        async ({ message }) =>
          ({
            message: generateMsg({ id: message.id }) as MessageResponse,
          }) as never,
      );
      channel.configState.partialNext({
        requestHandlers: {
          sendMessageRequest: (params, defaultRequest) =>
            defaultRequest({
              ...params,
              message: { ...params.message, text: 'via default' },
            }),
        },
      });

      await channel.messageOperations.send({
        localMessage: formatMessage(generateMsg({ cid: channel.cid }) as MessageResponse),
      });

      expect(wire).toHaveBeenCalledWith(
        expect.objectContaining({
          message: expect.objectContaining({ text: 'via default' }),
        }),
      );
    });

    it('sends a channel message without a parent_id for comparison', async () => {
      let sent: MessageRequest | undefined;
      captureOutgoingSend((message) => {
        sent = message;
      });

      const localMessage = formatMessage(
        generateMsg({ cid: channel.cid }) as MessageResponse,
      );
      await channel.messageOperations.send({ localMessage });

      expect(sent?.parent_id).to.equal(undefined);
    });

    it('resolves its request handlers from the parent channel', async () => {
      const thread = createTestThread();
      let handlerRan = false;
      captureOutgoingSend(() => {
        handlerRan = true;
      });

      await thread.messageOperations.send({
        localMessage: formatMessage(makeReply()),
      });

      expect(handlerRan).to.equal(true);
    });
  });

  describe('ThreadManager', () => {
    const listOf = (manager: ThreadManager) => manager.paginator.items ?? [];
    /** Fills an empty list, as a loaded first page would. */
    const setList = (manager: ThreadManager, threads: Thread[], next?: string) =>
      manager.paginator.setItems({
        cursor: next ? { headward: undefined, tailward: next } : undefined,
        isFirstPage: true,
        isLastPage: !next,
        valueOrFactory: threads,
      });
    /** Fills the list through a real (stubbed) query, the path the SDK itself uses. */
    const loadList = async (manager: ThreadManager, threads: Thread[]) => {
      vi.spyOn(client, 'queryThreadsAndHydrate').mockResolvedValueOnce({
        next: undefined,
        threads,
      });
      await manager.paginator.reload();
    };
    /**
     * Serves the next thread query from what the server answers, through the real
     * `queryThreadsAndHydrate`, so registered threads are matched as in the SDK.
     */
    const respondFromServer = (threads: ThreadStateResponse[], next?: string) => {
      vi.spyOn(client, 'queryThreads').mockResolvedValueOnce({ threads, next } as never);
      vi.spyOn(client, 'queryThreadsAndHydrate').mockImplementationOnce((...args) =>
        StreamChat.prototype.queryThreadsAndHydrate.apply(client, args),
      );
    };
    const threadResponse = (
      overrides: Parameters<typeof createGetThreadResponse>[0] = {},
    ) => createGetThreadResponse(overrides).thread as ThreadStateResponse;
    /** Replaces a loaded list through a real reload. */
    const replaceList = async (manager: ThreadManager, threads: Thread[]) => {
      const fetchQueryResponse = sinon
        // @ts-expect-error stubbing the protected fetching step
        .stub(manager.paginator, 'fetchQueryResponse')
        .resolves({ items: threads });
      await manager.paginator.reload();
      fetchQueryResponse.restore();
    };
    /** The unsubscribe of every disposal listener the manager opens on `channel`. */
    const trackDisposalListeners = (channel: Channel) => {
      const { state } = channel;
      const unsubscribes: Array<ReturnType<typeof vi.fn>> = [];
      const original = state.subscribeWithSelector.bind(state);
      vi.spyOn(state, 'subscribeWithSelector').mockImplementation((selector, handler) => {
        const unsubscribe = vi.fn(original(selector, handler));
        // Only the manager's disposal listener selects exactly `pendingDisposal` and
        // `hiddenMessagesCutoff`.
        const keys = Object.keys(selector(state.getLatestValue())).sort().join();
        if (keys === 'hiddenMessagesCutoff,pendingDisposal')
          unsubscribes.push(unsubscribe);
        return unsubscribe;
      });
      return unsubscribes;
    };

    it('initializes properly', () => {
      const state = threadManager.state.getLatestValue();
      expect(state.unseenThreadIds).to.be.empty;
      expect(threadManager.paginator.items).to.be.undefined;
      expect(threadManager.paginator.isLoading).to.be.false;
      expect(threadManager.paginator.isInitialized).to.be.false;
    });

    describe('resetState', () => {
      it('resets the state properly', async () => {
        setList(threadManager, [
          createTestThread({ parentMessageOverrides: { id: uuidv4() } }),
          createTestThread({ parentMessageOverrides: { id: uuidv4() } }),
        ]);
        threadManager.state.partialNext({ unseenThreadIds: ['1', '2'] });
        threadManager.registerSubscriptions();
        expect(listOf(threadManager)).to.have.lengthOf(2);
        expect(threadManager.state.getLatestValue().unseenThreadIds).to.have.lengthOf(2);
        threadManager.resetState();
        expect(threadManager.state.getLatestValue()).to.be.deep.equal(
          THREAD_MANAGER_INITIAL_STATE,
        );
        expect(threadManager.paginator.items).to.be.undefined;
        expect(threadManager.registeredThreads).to.be.empty;
      });
    });

    it('resets the thread state on disconnect', async () => {
      const clientWithUser = await getClientWithUser({ id: 'user1' });
      const thread = createTestThread();
      setList(clientWithUser.threads, [thread]);
      clientWithUser.threads.registerSubscriptions();

      expect(listOf(clientWithUser.threads)).to.deep.equal([thread]);
      expect(clientWithUser.threads.state.getLatestValue().unseenThreadIds).to.be.empty;

      await clientWithUser.disconnectUser();

      expect(listOf(clientWithUser.threads)).to.have.lengthOf(0);
      expect(
        clientWithUser.threads.state.getLatestValue().unseenThreadIds,
      ).to.have.lengthOf(0);
    });

    describe('Subscription and Event Handlers', () => {
      beforeEach(() => {
        threadManager.registerSubscriptions();
      });

      afterEach(() => {
        threadManager.unregisterSubscriptions();
        sinon.restore();
      });

      (
        [
          ['health.check', 2],
          ['notification.mark_read', 1],
          ['notification.mark_unread', 5],
          ['notification.thread_message_new', 8],
          ['notification.channel_deleted', 11],
        ] as const
      ).forEach(([eventType, expectedUnreadCount]) => {
        it(`updates unread thread count on "${eventType}"`, () => {
          client.dispatchEvent({
            type: eventType,
            unread_threads: expectedUnreadCount,
          });

          const { unreadThreadCount } = threadManager.state.getLatestValue();
          expect(unreadThreadCount).to.equal(expectedUnreadCount);
        });
      });

      // The client's handler disposes the channel, and the manager's disposal listener releases its threads.
      (
        [
          'channel.deleted',
          'notification.channel_deleted',
          'notification.removed_from_channel',
        ] as const
      ).forEach((type) => {
        it(`removes a channel's threads from the list on ${type}`, async () => {
          const thread = createTestThread({ parentMessageOverrides: { id: uuidv4() } });
          const toBeRemoved = [
            createTestThread({
              channelOverrides: { id: 'channel1' },
              parentMessageOverrides: { id: uuidv4() },
            }),
            createTestThread({
              channelOverrides: { id: 'channel1' },
              parentMessageOverrides: { id: uuidv4() },
            }),
            createTestThread({
              channelOverrides: { id: 'channel2' },
              parentMessageOverrides: { id: uuidv4() },
            }),
          ];
          await loadList(client.threads, [thread, ...toBeRemoved]);
          expect(listOf(client.threads)).to.have.lengthOf(4);

          client.dispatchEvent({ cid: 'messaging:channel1', type });
          client.dispatchEvent({ cid: 'messaging:channel2', type });

          expect(listOf(client.threads)).to.deep.equal([thread]);
          toBeRemoved.forEach(({ id }) => expect(client.threads.get(id)).to.be.undefined);
        });
      });

      describe('channel disposal', () => {
        const threadOn = (channelId: string) =>
          createTestThread({
            channelOverrides: { id: channelId },
            parentMessageOverrides: { id: uuidv4() },
          });

        it('drops a queried thread whose channel is already disposed', async () => {
          client.threads.registerSubscriptions();
          const alive = threadOn('alive');
          const dead = threadOn('dead');
          dead.channel.disconnect();

          await loadList(client.threads, [alive, dead]);

          expect(listOf(client.threads)).to.deep.equal([alive]);
          expect(client.threads.get(dead.id)).to.be.undefined;
          expect(dead.hasSubscriptions).to.be.false;
          expect(alive.hasSubscriptions).to.be.true;
          client.threads.unregisterSubscriptions();
        });

        it("releases a disposed channel's threads with no event, listed and opened", async () => {
          const listed = threadOn('dead');
          const opened = threadOn('dead');
          const other = threadOn('alive');
          const unsubscribes = trackDisposalListeners(listed.channel);
          await loadList(client.threads, [listed, other]);
          opened.activate();
          expect(unsubscribes).to.have.lengthOf(1);

          listed.channel.disconnect();

          expect(unsubscribes[0]).toHaveBeenCalledOnce();
          expect(listOf(client.threads)).to.deep.equal([other]);
          expect(client.threads.get(listed.id)).to.be.undefined;
          expect(client.threads.get(opened.id)).to.be.undefined;
          expect(client.threads.get(other.id)).to.equal(other);
        });

        it('releases a thread activated after its channel was disposed, leaving no listener', () => {
          const thread = threadOn('dead');
          thread.channel.disconnect();
          const unsubscribes = trackDisposalListeners(thread.channel);

          thread.activate();

          expect(client.threads.get(thread.id)).to.be.undefined;
          unsubscribes.forEach((unsubscribe) => expect(unsubscribe).toHaveBeenCalled());
        });

        it('keeps one disposal listener per channel instance until it is disposed or reset', async () => {
          const first = threadOn('shared');
          const second = threadOn('shared');
          expect(second.channel).to.equal(first.channel);
          const unsubscribes = trackDisposalListeners(first.channel);

          await loadList(client.threads, [first]);
          second.activate();

          expect(unsubscribes).to.have.lengthOf(1);
          await replaceList(client.threads, []);
          expect(unsubscribes[0]).not.toHaveBeenCalled();
          client.threads.resetState();
          expect(unsubscribes[0]).toHaveBeenCalledOnce();
        });

        it('tracks a re-created channel as a new instance', () => {
          const old = threadOn('recreated');
          old.activate();
          old.channel.disconnect();
          expect(client.threads.get(old.id)).to.be.undefined;

          const fresh = threadOn('recreated');
          expect(fresh.channel).not.to.equal(old.channel);
          fresh.activate();

          expect(client.threads.get(fresh.id)).to.equal(fresh);
          fresh.channel.disconnect();
          expect(client.threads.get(fresh.id)).to.be.undefined;
        });
      });

      it('drops and unsubscribes a listed and opened thread when its channel is torn down', () => {
        client.threads.registerSubscriptions();
        const thread = createTestThread({
          channelOverrides: { id: 'channel1' },
          parentMessageOverrides: { id: uuidv4() },
        });
        const unregisterSpy = sinon.spy(thread, 'unregisterSubscriptions');
        setList(client.threads, [thread]);
        thread.activate();

        client.dispatchEvent({ cid: 'messaging:channel1', type: 'channel.deleted' });

        expect(listOf(client.threads)).to.be.empty;
        expect(client.threads.get(thread.id)).to.be.undefined;
        expect(unregisterSpy.calledOnce).to.be.true;
        client.threads.unregisterSubscriptions();
      });

      describe('Event: notification.thread_message_new', () => {
        it('ignores notification.thread_message_new before anything was loaded', () => {
          client.dispatchEvent({
            type: 'notification.thread_message_new',
            message: generateMsg({ parent_id: uuidv4() }) as MessageResponse,
          });

          expect(threadManager.state.getLatestValue().unseenThreadIds).to.be.empty;
        });

        it('tracks new unseen threads', () => {
          setList(threadManager, [createTestThread()]);

          client.dispatchEvent({
            type: 'notification.thread_message_new',
            message: generateMsg({ parent_id: uuidv4() }) as MessageResponse,
          });

          expect(threadManager.state.getLatestValue().unseenThreadIds).to.have.lengthOf(
            1,
          );
        });

        it('tracks new unseen threads once an empty first page has landed', async () => {
          // An empty page records no query shape, so `isInitialized` stays false; the list is loaded.
          await loadList(threadManager, []);

          client.dispatchEvent({
            type: 'notification.thread_message_new',
            message: generateMsg({ parent_id: uuidv4() }) as MessageResponse,
          });

          expect(threadManager.state.getLatestValue().unseenThreadIds).to.have.lengthOf(
            1,
          );
        });

        it('deduplicates unseen threads', () => {
          setList(threadManager, [createTestThread()]);
          const parentMessageId = uuidv4();

          client.dispatchEvent({
            received_at: nowNs(),
            type: 'notification.thread_message_new',
            message: generateMsg({ parent_id: parentMessageId }) as MessageResponse,
          });

          client.dispatchEvent({
            received_at: nowNs(),
            type: 'notification.thread_message_new',
            message: generateMsg({ parent_id: parentMessageId }) as MessageResponse,
          });

          expect(threadManager.state.getLatestValue().unseenThreadIds).to.have.lengthOf(
            1,
          );
        });

        it('tracks thread order becoming stale', () => {
          const thread = createTestThread();
          setList(threadManager, [thread]);

          const stateBefore = threadManager.state.getLatestValue();
          expect(stateBefore.isThreadOrderStale).to.be.false;
          expect(stateBefore.unseenThreadIds).to.be.empty;

          client.dispatchEvent({
            received_at: nowNs(),
            type: 'notification.thread_message_new',
            message: generateMsg({ parent_id: thread.id }) as MessageResponse,
          });

          const stateAfter = threadManager.state.getLatestValue();
          expect(stateAfter.isThreadOrderStale).to.be.true;
          expect(stateAfter.unseenThreadIds).to.be.empty;
        });
      });

      it('reloads on connection.recovered if the thread list was activated at least once', () => {
        const thread = createTestThread();
        setList(threadManager, [thread]);
        threadManager.state.partialNext({ wasActivatedAtLeastOnce: true });
        threadManager.registerSubscriptions();
        const stub = sinon.stub(client, 'queryThreads').resolves({
          threads: [],
          next: undefined,
        });
        const clock = sinon.useFakeTimers();

        // No `connection.changed { online: false }` first, deliberately — this is the regression.
        // `connection.recovered` is dispatched on every reconnect path, so it already implies a drop
        // happened, and requiring a preceding drop event is the bug this replaced. It bit hardest on
        // `closeConnection()` → `openConnection()`, the documented mobile background/foreground path,
        // which marks the socket down without announcing it (pinned in
        // `test/unit/wsConnection/WSConnection.test.ts`), so a backgrounded app came back to a stale
        // thread list.
        client.dispatchEvent({ type: 'connection.recovered' });
        clock.runAll();

        expect(stub.calledOnce).to.be.true;

        threadManager.unregisterSubscriptions();
        clock.restore();
      });

      it('collapses several recoveries in one window into a single reload', () => {
        const thread = createTestThread();
        setList(threadManager, [thread]);
        threadManager.state.partialNext({ wasActivatedAtLeastOnce: true });
        threadManager.registerSubscriptions();
        const stub = sinon.stub(client, 'queryThreads').resolves({
          threads: [],
          next: undefined,
        });
        const clock = sinon.useFakeTimers();

        for (let i = 0; i < 5; i++) {
          client.dispatchEvent({ type: 'connection.recovered' });
        }
        clock.runAll();

        expect(stub.calledOnce).to.be.true;

        threadManager.unregisterSubscriptions();
        clock.restore();
      });

      it('does not reload after connection drop if the thread list was never activated', () => {
        const thread = createTestThread();
        setList(threadManager, [thread]);
        threadManager.registerSubscriptions();
        const stub = sinon.stub(client, 'queryThreadsAndHydrate').resolves({
          threads: [],
          next: undefined,
        });
        const clock = sinon.useFakeTimers();

        client.dispatchEvent({ type: 'connection.recovered' });
        clock.runAll();

        expect(stub.called).to.be.false;

        threadManager.unregisterSubscriptions();
        clock.restore();
      });

      it('reloads list on activation', () => {
        const stub = sinon.stub(threadManager, 'reload').resolves();
        threadManager.activate();
        expect(stub.called).to.be.true;
      });

      it('manages subscriptions when threads are added to and removed from the list', async () => {
        const createTestThreadAndSpySubscriptions = () => {
          const thread = createTestThread({ parentMessageOverrides: { id: uuidv4() } });
          const registerSubscriptionsSpy = sinon.spy(thread, 'registerSubscriptions');
          const unregisterSubscriptionsSpy = sinon.spy(thread, 'unregisterSubscriptions');
          return [thread, registerSubscriptionsSpy, unregisterSubscriptionsSpy] as const;
        };
        const [thread1, registerThread1, unregisterThread1] =
          createTestThreadAndSpySubscriptions();
        const [thread2, registerThread2, unregisterThread2] =
          createTestThreadAndSpySubscriptions();
        const [thread3, registerThread3, unregisterThread3] =
          createTestThreadAndSpySubscriptions();

        setList(threadManager, [thread1, thread2]);

        expect(registerThread1.calledOnce).to.be.true;
        expect(registerThread2.calledOnce).to.be.true;

        await replaceList(threadManager, [thread2, thread3]);

        expect(unregisterThread1.calledOnce).to.be.true;
        expect(registerThread3.calledOnce).to.be.true;

        threadManager.unregisterSubscriptions();

        expect(unregisterThread1.calledOnce).to.be.true;
        expect(unregisterThread2.calledOnce).to.be.true;
        expect(unregisterThread3.calledOnce).to.be.true;
      });

      it('unsubscribes a thread removed with removeItem, which publishes before unlinking', () => {
        const thread = createTestThread({ parentMessageOverrides: { id: uuidv4() } });
        const unregisterSpy = sinon.spy(thread, 'unregisterSubscriptions');
        setList(threadManager, [thread]);

        threadManager.paginator.removeItem({ id: thread.id });

        expect(unregisterSpy.calledOnce).to.be.true;
        expect(threadManager.get(thread.id)).to.be.undefined;
      });
    });

    describe('Methods & Getters', () => {
      let stubbedQueryThreads: sinon.SinonStub<
        Parameters<StreamChat['queryThreads']>,
        ReturnType<StreamChat['queryThreads']>
      >;

      beforeEach(() => {
        stubbedQueryThreads = sinon.stub(client, 'queryThreadsAndHydrate').resolves({
          threads: [],
          next: undefined,
        });
      });

      describe('thread registry', () => {
        const createThreadWithId = (id = uuidv4()) =>
          createTestThread({ parentMessageOverrides: { id } });

        it('resolves listed threads', async () => {
          const thread1 = createThreadWithId();
          const thread2 = createThreadWithId();
          const thread3 = createThreadWithId();

          setList(threadManager, [thread1, thread2]);

          expect(threadManager.get(thread1.id)).to.equal(thread1);
          expect(threadManager.paginator.getItem(thread2.id)).to.equal(thread2);

          await replaceList(threadManager, [thread3]);

          expect(threadManager.get(thread1.id)).to.be.undefined;
          expect(threadManager.paginator.getItem(thread1.id)).to.be.undefined;
          expect(threadManager.get(thread3.id)).to.equal(thread3);
          expect(threadManager.registeredThreads).to.deep.equal([thread3]);
        });

        it('ensure builds and registers a missing thread, which a later list query resolves to', async () => {
          const parentMessage = { ...parentMessageResponse, id: uuidv4() };

          const thread = client.threads.ensure({ channel, parentMessage });

          expect(client.threads.get(parentMessage.id)).to.equal(thread);
          expect(client.threads.ensure({ channel, parentMessage })).to.equal(thread);
          respondFromServer([
            threadResponse({ parentMessageOverrides: { id: parentMessage.id } }),
          ]);
          await client.threads.paginator.reload();
          expect(listOf(client.threads)).to.have.lengthOf(1);
          expect(listOf(client.threads)[0]).to.equal(thread);
        });

        it('ensure marks a thread it builds stale, so it loads its data once when opened', () => {
          client.threads.registerSubscriptions();
          const parentMessage = {
            ...parentMessageResponse,
            id: uuidv4(),
            reply_count: 2,
          };

          const thread = client.threads.ensure({ channel, parentMessage });
          const reload = vi.spyOn(thread, 'reload').mockResolvedValue(undefined);

          expect(thread.hasStaleState).to.be.true;
          thread.activate();
          expect(reload).toHaveBeenCalledOnce();
          client.threads.unregisterSubscriptions();
        });

        it('ensure builds a thread with no replies in a watched channel up to date, so opening it sends no request', () => {
          client.threads.registerSubscriptions();
          channel.watchStatus = ChannelWatchStatus.Watching;
          const parentMessage = {
            ...parentMessageResponse,
            id: uuidv4(),
            reply_count: 0,
          };

          const thread = client.threads.ensure({ channel, parentMessage });
          const reload = vi.spyOn(thread, 'reload').mockResolvedValue(undefined);
          thread.activate();

          // there is no server-side thread yet: getThread would answer 404
          expect(thread.hasStaleState).to.be.false;
          expect(reload).not.toHaveBeenCalled();
          client.threads.unregisterSubscriptions();
        });

        it('ensure builds a thread in a channel that is not watched stale, as its reply count may miss replies', () => {
          client.threads.registerSubscriptions();
          channel.watchStatus = ChannelWatchStatus.NotWatching;
          const parentMessage = {
            ...parentMessageResponse,
            id: uuidv4(),
            reply_count: 0,
          };

          const thread = client.threads.ensure({ channel, parentMessage });
          const reload = vi.spyOn(thread, 'reload').mockResolvedValue(undefined);
          thread.activate();

          expect(thread.hasStaleState).to.be.true;
          expect(reload).toHaveBeenCalledTimes(1);
          client.threads.unregisterSubscriptions();
        });

        it('new Thread() follows the same rule as ensure', () => {
          const build = (watchStatus: string, reply_count: number) => {
            channel.watchStatus = watchStatus as never;
            return new Thread({
              channel,
              client,
              parentMessage: { ...parentMessageResponse, id: uuidv4(), reply_count },
            });
          };

          expect(build(ChannelWatchStatus.Watching, 0).hasStaleState).to.be.false;
          expect(build(ChannelWatchStatus.Watching, 2).hasStaleState).to.be.true;
          expect(build(ChannelWatchStatus.NotWatching, 0).hasStaleState).to.be.true;
          expect(build(ChannelWatchStatus.WasWatching, 0).hasStaleState).to.be.true;
        });

        it('ensure leaves a stored thread as it is, so opening a listed one does not reload', async () => {
          client.threads.registerSubscriptions();
          const listed = createThreadWithId();
          await loadList(client.threads, [listed]);
          const reload = vi.spyOn(listed, 'reload').mockResolvedValue(undefined);

          const thread = client.threads.ensure({
            channel,
            parentMessage: { ...parentMessageResponse, id: listed.id },
          });
          thread.activate();

          expect(thread).to.equal(listed);
          expect(listed.hasStaleState).to.be.false;
          expect(reload).not.toHaveBeenCalled();
          client.threads.unregisterSubscriptions();
        });

        it('ensure has no further effect when it, or activate(), registers the same thread again', () => {
          const sink = vi.fn();
          chatLoggerSystem.configureLoggers({
            'thread-manager': { level: 'warn', sink },
          });
          onTestFinished(() => chatLoggerSystem.restoreDefaults());
          client.threads.registerSubscriptions();
          const disposalListeners = trackDisposalListeners(channel);
          const countClientListeners = () =>
            [...client.listeners.values()].reduce(
              (sum, handlers) => sum + handlers.size,
              0,
            );
          const parentMessage = { ...parentMessageResponse, id: uuidv4() };
          const thread = client.threads.ensure({ channel, parentMessage });
          // Opening a thread `ensure` built loads its data once; not what this test is about.
          vi.spyOn(thread, 'reload').mockResolvedValue(undefined);
          const listenersAfterFirstCall = countClientListeners();

          client.threads.ensure({ channel, parentMessage });
          thread.activate();

          expect(countClientListeners()).to.equal(listenersAfterFirstCall);
          expect(disposalListeners).to.have.lengthOf(1);
          expect(sink).not.toHaveBeenCalled();
          // Still a single hold: one release on disposal removes it and unsubscribes the thread.
          channel.disconnect();
          expect(client.threads.get(thread.id)).to.be.undefined;
          expect(thread.hasSubscriptions).to.be.false;
          client.threads.unregisterSubscriptions();
        });

        it("replaces a stale listed thread's replies with the reloaded list's", async () => {
          const id = uuidv4();
          const reply = (second: number) =>
            generateMsg({
              cid: channel.cid,
              parent_id: id,
              created_at: convertDateToTimestamp(`2020-01-01T00:00:0${second}.000Z`),
            }) as MessageResponse;
          const [older, kept, hardDeleted] = [reply(1), reply(2), reply(3)];
          const listed = createTestThread({
            latest_replies: [older, kept, hardDeleted],
            parentMessageOverrides: { id },
            reply_count: 3,
          });
          await loadList(client.threads, [listed]);
          listed.state.partialNext({ isStateStale: true });

          respondFromServer([
            threadResponse({
              latest_replies: [kept],
              parentMessageOverrides: { id },
              reply_count: 2,
            }),
          ]);
          await client.threads.paginator.reload();

          expect(listOf(client.threads)[0]).to.equal(listed);
          expect(repliesOf(listed).map((r) => r.id)).to.deep.equal([kept.id]);
          expect(listed.hasStaleState).to.be.false;
        });

        it('leaves an open stale listed thread to reload itself', async () => {
          const id = uuidv4();
          const reply = (second: number) =>
            generateMsg({
              cid: channel.cid,
              parent_id: id,
              created_at: convertDateToTimestamp(`2020-01-01T00:00:0${second}.000Z`),
            }) as MessageResponse;
          const [older, kept] = [reply(1), reply(2)];
          const listed = createTestThread({
            latest_replies: [older, kept],
            parentMessageOverrides: { id },
            reply_count: 2,
          });
          vi.spyOn(listed, 'reload').mockResolvedValue(undefined);
          await loadList(client.threads, [listed]);
          listed.activate();
          listed.state.partialNext({ isStateStale: true });

          respondFromServer([
            threadResponse({
              latest_replies: [kept],
              parentMessageOverrides: { id },
              reply_count: 2,
            }),
          ]);
          await client.threads.paginator.reload();

          expect(listOf(client.threads)[0]).to.equal(listed);
          expect(repliesOf(listed).map((r) => r.id)).to.deep.equal([older.id, kept.id]);
          expect(listed.hasStaleState).to.be.true;
        });

        it('ensure returns the stored instance and registers it, so it outlives the list', async () => {
          const listed = createThreadWithId();
          await loadList(client.threads, [listed]);

          const thread = client.threads.ensure({
            channel,
            parentMessage: { ...parentMessageResponse, id: listed.id },
          });
          await replaceList(client.threads, []);

          expect(thread).to.equal(listed);
          expect(client.threads.get(listed.id)).to.equal(listed);
        });

        it('registers an active thread the list does not hold', () => {
          const thread = createThreadWithId();

          thread.activate();

          expect(client.threads.get(thread.id)).to.equal(thread);
          expect(client.threads.paginator.getItem(thread.id)).to.be.undefined;
        });

        it('subscribes an active unlisted thread while the manager is registered', () => {
          client.threads.registerSubscriptions();
          const thread = createThreadWithId();
          const registerSpy = sinon.spy(thread, 'registerSubscriptions');

          thread.activate();

          expect(registerSpy.calledOnce).to.be.true;
          client.threads.unregisterSubscriptions();
        });

        it('keeps an opened thread registered and subscribed after it is deactivated', () => {
          client.threads.registerSubscriptions();
          const thread = createThreadWithId();
          const unregisterSpy = sinon.spy(thread, 'unregisterSubscriptions');

          const release = thread.activate();

          release();

          expect(client.threads.get(thread.id)).to.equal(thread);
          expect(unregisterSpy.called).to.be.false;
          client.threads.unregisterSubscriptions();
        });

        it('stays active until every activation is released, each release ending only its own', () => {
          const thread = createThreadWithId();

          const releaseFirst = thread.activate();
          const releaseSecond = thread.activate();
          releaseFirst();
          releaseFirst();

          expect(thread.state.getLatestValue().active).to.be.true;

          releaseSecond();

          expect(thread.state.getLatestValue().active).to.be.false;
        });

        it('keeps an opened thread registered when the list evicts it', async () => {
          client.threads.registerSubscriptions();
          const thread = createThreadWithId();
          const unregisterSpy = sinon.spy(thread, 'unregisterSubscriptions');
          setList(client.threads, [thread]);
          const release = thread.activate();
          release();

          await replaceList(client.threads, []);

          expect(client.threads.get(thread.id)).to.equal(thread);
          expect(client.threads.paginator.getItem(thread.id)).to.be.undefined;
          expect(unregisterSpy.called).to.be.false;
          client.threads.unregisterSubscriptions();
        });

        it('forgets opened threads when their channel is torn down', () => {
          client.threads.registerSubscriptions();
          const thread = createThreadWithId();
          const unregisterSpy = sinon.spy(thread, 'unregisterSubscriptions');
          thread.activate();

          client.dispatchEvent({
            cid: thread.channel.cid,
            type: 'notification.channel_deleted',
          });

          expect(client.threads.get(thread.id)).to.be.undefined;
          expect(unregisterSpy.calledOnce).to.be.true;
          client.threads.unregisterSubscriptions();
        });

        it('forgets opened threads on resetState', () => {
          const thread = createThreadWithId();
          thread.activate();

          client.threads.resetState();

          expect(client.threads.get(thread.id)).to.be.undefined;
        });

        it('keeps a listed thread registered after it is deactivated', () => {
          const thread = createThreadWithId();
          setList(client.threads, [thread]);

          const release = thread.activate();

          release();

          expect(client.threads.get(thread.id)).to.equal(thread);
        });

        it('reuses an active instance when a reload returns its thread', async () => {
          const thread = createThreadWithId();
          thread.activate();
          respondFromServer([
            threadResponse({ parentMessageOverrides: { id: thread.id } }),
          ]);

          await client.threads.reload({ force: true });

          expect(listOf(client.threads)).to.deep.equal([thread]);
        });

        it('reuses an active instance when the next page returns its thread', async () => {
          const listed = createThreadWithId();
          const thread = createThreadWithId();
          thread.activate();
          setList(client.threads, [listed], 'cursor');
          respondFromServer([
            threadResponse({ parentMessageOverrides: { id: thread.id } }),
          ]);

          await client.threads.paginator.toTail();

          expect(listOf(client.threads)).to.deep.equal([listed, thread]);
        });

        it('reopens an opened thread without a fetch, and reloads it only once it went stale', async () => {
          client.threads.registerSubscriptions();
          const thread = createThreadWithId();
          const getThread = sinon
            .stub(client, 'getThread')
            .resolves(
              createGetThreadResponse({ parentMessageOverrides: { id: thread.id } }),
            );

          const releaseFirst = thread.activate();
          releaseFirst();
          const releaseSecond = thread.activate();
          releaseSecond();

          expect(getThread.called).to.be.false;

          // What a recovery pass does to an opened thread nobody is displaying.
          thread.state.partialNext({ isStateStale: true });
          thread.activate();

          await vi.waitFor(() => expect(getThread.calledOnce).to.be.true);
          client.threads.unregisterSubscriptions();
        });

        it('leaves a second instance of a registered thread unregistered', () => {
          const thread = createThreadWithId();
          const other = createThreadWithId(thread.id);
          setList(client.threads, [thread]);

          other.activate();

          expect(client.threads.get(thread.id)).to.equal(thread);
        });
      });

      describe('registerSubscriptions', () => {
        it('properly initiates unreadThreadCount on subscribeUnreadThreadsCountChange call', () => {
          client._setUser({ id: TEST_USER_ID, unread_threads: 4 });

          const stateBefore = threadManager.state.getLatestValue();
          expect(stateBefore.unreadThreadCount).to.equal(0);

          threadManager.registerSubscriptions();

          const stateAfter = threadManager.state.getLatestValue();
          expect(stateAfter.unreadThreadCount).to.equal(4);
        });
      });

      describe('reload', () => {
        it('loads the first page with the default limit', async () => {
          await threadManager.reload();
          expect(stubbedQueryThreads.firstCall.calledWithMatch({ limit: 25 })).to.be.true;
        });

        it('skips reload if there were no updates since the latest reload', async () => {
          setList(threadManager, [createTestThread()]);
          await threadManager.reload();
          expect(stubbedQueryThreads.notCalled).to.be.true;
        });

        it('reloads if thread list order is stale', async () => {
          setList(threadManager, [createTestThread()]);
          threadManager.state.partialNext({ isThreadOrderStale: true });

          await threadManager.reload();

          expect(threadManager.state.getLatestValue().isThreadOrderStale).to.be.false;
          expect(stubbedQueryThreads.calledOnce).to.be.true;
        });

        it('reloads if there are new unseen threads', async () => {
          setList(threadManager, [createTestThread()]);
          threadManager.state.partialNext({ unseenThreadIds: [uuidv4()] });

          await threadManager.reload();

          expect(threadManager.state.getLatestValue().unseenThreadIds).to.be.empty;
          expect(stubbedQueryThreads.calledOnce).to.be.true;
        });

        it('picks correct limit when reloading', async () => {
          setList(threadManager, [createTestThread()]);
          threadManager.state.partialNext({ unseenThreadIds: [uuidv4()] });

          await threadManager.reload();

          expect(stubbedQueryThreads.calledWithMatch({ limit: 2 })).to.be.true;
        });

        it('adds new thread instances to the list', async () => {
          const thread = createTestThread();
          setList(threadManager, [
            createTestThread({ parentMessageOverrides: { id: uuidv4() } }),
          ]);
          threadManager.state.partialNext({ unseenThreadIds: [thread.id] });
          stubbedQueryThreads.resolves({
            threads: [thread],
            next: undefined,
          });

          await threadManager.reload();

          const threads = listOf(threadManager);
          const { unseenThreadIds } = threadManager.state.getLatestValue();

          expect(threads).to.contain(thread);
          expect(unseenThreadIds).to.be.empty;
        });

        it('reuses existing thread instances', async () => {
          const existingThread = createTestThread({
            parentMessageOverrides: { id: uuidv4() },
          });
          const newThread = createTestThread({
            parentMessageOverrides: { id: uuidv4() },
          });
          setList(threadManager, [existingThread]);
          threadManager.state.partialNext({
            unseenThreadIds: [newThread.id],
          });
          stubbedQueryThreads.resolves({
            threads: [newThread, existingThread],
            next: undefined,
          });

          await threadManager.reload();

          const threads = listOf(threadManager);

          expect(threads[0]).to.equal(newThread);
          expect(threads[1]).to.equal(existingThread);
        });

        it('hydrates existing stale threads when reloading', async () => {
          // `client.threads`: queried threads are matched against the client's registry.
          const existingThread = createTestThread();
          existingThread.state.partialNext({ isStateStale: true });
          setList(client.threads, [existingThread]);
          client.threads.state.partialNext({
            unseenThreadIds: [existingThread.id],
          });
          respondFromServer([
            threadResponse({
              thread_participants: [
                { user_id: 'u1' },
              ] as ThreadStateResponse['thread_participants'],
            }),
          ]);

          await client.threads.reload();

          const threads = listOf(client.threads);

          expect(threads).to.have.lengthOf(1);
          expect(threads).to.contain(existingThread);
          expect(existingThread.state.getLatestValue().participants).to.have.lengthOf(1);
        });

        it('reorders threads according to the response order', async () => {
          const existingThread = createTestThread({
            parentMessageOverrides: { id: uuidv4() },
          });
          const newThread1 = createTestThread({
            parentMessageOverrides: { id: uuidv4() },
          });
          const newThread2 = createTestThread({
            parentMessageOverrides: { id: uuidv4() },
          });
          setList(threadManager, [existingThread]);
          threadManager.state.partialNext({
            unseenThreadIds: [newThread1.id, newThread2.id],
          });
          stubbedQueryThreads.resolves({
            threads: [newThread1, existingThread, newThread2],
            next: undefined,
          });

          await threadManager.reload();

          const threads = listOf(threadManager);

          expect(threads[1]).to.equal(existingThread);
        });
      });

      describe('next page (paginator.toTail)', () => {
        it('does nothing before the first load', async () => {
          await threadManager.paginator.toTail();

          expect(stubbedQueryThreads.called).to.be.false;
        });

        it('does nothing if there is no next page to load', async () => {
          setList(threadManager, [createTestThread()]);

          await threadManager.paginator.toTail();

          expect(stubbedQueryThreads.called).to.be.false;
        });

        it('prevents loading next page if already loading', async () => {
          setList(threadManager, [createTestThread()], 'cursor');
          threadManager.paginator.state.partialNext({ isLoading: true });

          await threadManager.paginator.toTail();

          expect(stubbedQueryThreads.called).to.be.false;
        });

        it('forms correct request when loading next page', async () => {
          setList(threadManager, [createTestThread()], 'cursor');

          await threadManager.paginator.toTail();

          expect(
            stubbedQueryThreads.calledWithMatch({
              limit: 25,
              participant_limit: 10,
              reply_limit: 10,
              next: 'cursor',
              watch: true,
            }),
          ).to.be.true;
        });

        it('keeps the loaded threads visible while the next page loads', async () => {
          const existingThread = createTestThread();
          setList(threadManager, [existingThread], 'cursor');
          const spy = sinon.spy();
          threadManager.paginator.state.subscribeWithSelector(
            (nextValue) => ({ isLoading: nextValue.isLoading, items: nextValue.items }),
            spy,
          );
          spy.resetHistory();

          await threadManager.paginator.toTail();

          expect(spy.firstCall.args[0].isLoading).to.be.true;
          expect(spy.firstCall.args[0].items).to.deep.equal([existingThread]);
          expect(spy.lastCall.args[0].isLoading).to.be.false;
        });

        it('updates thread list and pagination', async () => {
          const existingThread = createTestThread({
            parentMessageOverrides: { id: uuidv4() },
          });
          const newThread = createTestThread({
            parentMessageOverrides: { id: uuidv4() },
          });
          setList(threadManager, [existingThread], 'cursor1');
          stubbedQueryThreads.resolves({
            threads: [newThread],
            next: 'cursor2',
          });

          await threadManager.paginator.toTail();

          const threads = listOf(threadManager);

          expect(threads).to.have.lengthOf(2);
          expect(threads[1]).to.equal(newThread);
          expect(threadManager.paginator.cursor?.tailward).to.equal('cursor2');
        });
      });
    });
  });

  describe('event routing', () => {
    const openThread = (parentId: string) => {
      const thread = createMinimalThread({ parentMessageOverrides: { id: parentId } });
      subscribeThread(thread);
      return thread;
    };
    const dispatchReply = (thread: Thread, text: string) =>
      client.dispatchEvent({
        type: 'message.new',
        message: generateMsg({
          cid: channel.cid,
          parent_id: thread.id,
          text,
        }) as MessageResponse,
        user: { id: 'bob' },
      });
    const replyTexts = (thread: Thread) => repliesOf(thread).map((m) => m.text);

    it('delivers a reply only to its own thread', () => {
      const first = openThread(uuidv4());
      const second = openThread(uuidv4());
      const secondHandler = vi.spyOn(second, 'handleNewReply');

      dispatchReply(first, 'for first');

      expect(replyTexts(first)).to.deep.equal(['for first']);
      expect(secondHandler).not.toHaveBeenCalled();
    });

    it('delivers a message event to the thread it replies in and the thread it starts, only', () => {
      const [inReply, started, unrelated] = [uuidv4(), uuidv4(), uuidv4()].map(
        openThread,
      );
      const handlers = [inReply, started, unrelated].map((thread) =>
        vi.spyOn(thread, 'handleMessageUpdated'),
      );

      client.dispatchEvent({
        type: 'message.updated',
        message: generateMsg({
          cid: channel.cid,
          parent_id: inReply.id,
        }) as MessageResponse,
        user: { id: 'bob' },
      });
      client.dispatchEvent({
        type: 'message.updated',
        message: { ...parentMessageResponse, id: started.id, text: 'edited parent' },
        user: { id: 'bob' },
      });

      expect(handlers.map((handler) => handler.mock.calls.length)).to.deep.equal([
        1, 1, 0,
      ]);
    });

    it("delivers a user's message deletion to every stored thread", () => {
      const threads = [uuidv4(), uuidv4()].map(openThread);
      const handlers = threads.map((thread) =>
        vi.spyOn(thread, 'handleUserMessagesDeleted'),
      );

      client.dispatchEvent({ type: 'user.messages.deleted', user: { id: 'bob' } });

      handlers.forEach((handler) => expect(handler).toHaveBeenCalledTimes(1));
    });

    it('gives nothing to a thread the manager does not hold, even one subscribed by hand', () => {
      client.threads.registerSubscriptions();
      const thread = createMinimalThread({ parentMessageOverrides: { id: uuidv4() } });
      thread.registerSubscriptions();

      dispatchReply(thread, 'unheard');

      expect(client.threads.get(thread.id)).to.be.undefined;
      expect(replyTexts(thread)).to.deep.equal([]);
    });

    it('routes nothing until the manager is subscribed, and nothing after it unsubscribes', () => {
      const thread = client.threads.ensure({
        channel,
        parentMessage: { ...parentMessageResponse, id: uuidv4() },
      });

      dispatchReply(thread, 'before');
      client.threads.registerSubscriptions();
      dispatchReply(thread, 'during');
      client.threads.unregisterSubscriptions();
      dispatchReply(thread, 'after');

      expect(replyTexts(thread)).to.deep.equal(['during']);
    });

    it('adds no client listeners for the threads it holds', () => {
      client.threads.registerSubscriptions();
      const listenerCount = () =>
        [...client.listeners.values()].reduce((sum, set) => sum + set.size, 0);
      const before = listenerCount();

      [uuidv4(), uuidv4(), uuidv4()].forEach(openThread);

      expect(listenerCount()).to.equal(before);
    });
  });

  describe('watch status from thread queries', () => {
    // The server watches a thread's channel for a query sent with `watch: true`.
    const threadResponse = () =>
      generateThreadResponse(
        channelResponse,
        parentMessageResponse,
      ) as ThreadStateResponse;

    it('getThreadAndHydrate marks the channel watched, unless asked not to watch', async () => {
      vi.spyOn(client, 'getThread').mockResolvedValue({
        thread: threadResponse(),
      } as never);

      await client.getThreadAndHydrate(
        { message_id: parentMessageResponse.id },
        { watch: false },
      );
      expect(channel.watchStatus).to.equal(ChannelWatchStatus.NotWatching);

      await client.getThreadAndHydrate({ message_id: parentMessageResponse.id });
      expect(channel.watchStatus).to.equal(ChannelWatchStatus.Watching);
    });

    it('getThreadAndHydrate returns a registered thread as it is, unless it is stale and closed', async () => {
      const r1 = makeReply({
        id: 'r1',
        created_at: convertDateToTimestamp('2020-01-01T00:00:01.000Z'),
      });
      const r2 = makeReply({
        id: 'r2',
        created_at: convertDateToTimestamp('2020-01-01T00:00:02.000Z'),
      });
      const thread = createTestThread({ latest_replies: [r1], reply_count: 1 });
      subscribeThread(thread);
      const { replyCount } = thread.state.getLatestValue();
      const answer = createGetThreadResponse({
        latest_replies: [r1, r2],
        parentMessageOverrides: { reply_count: 2 },
        reply_count: 2,
        thread_participants: [
          { user_id: 'p1' },
        ] as ThreadStateResponse['thread_participants'],
      });
      vi.spyOn(client, 'getThread').mockResolvedValue(answer as never);

      const release = thread.activate();
      vi.spyOn(thread, 'reload').mockResolvedValue(undefined);
      thread.state.partialNext({ isStateStale: true });
      const open = await client.getThreadAndHydrate({ message_id: thread.id });

      // Open: it reloads itself.
      expect(open).to.equal(thread);
      expect(thread.state.getLatestValue().replyCount).to.equal(replyCount);
      expect(repliesOf(thread).map((reply) => reply.id)).to.eql(['r1']);
      expect(thread.hasStaleState).to.equal(true);

      release();
      thread.state.partialNext({ isStateStale: false });
      await client.getThreadAndHydrate({ message_id: thread.id });

      // Current: events keep it so, and an older answer would roll it back.
      expect(thread.state.getLatestValue().replyCount).to.equal(replyCount);
      expect(thread.state.getLatestValue().participants).to.eql([]);
      expect(repliesOf(thread).map((reply) => reply.id)).to.eql(['r1']);

      thread.state.partialNext({ isStateStale: true });
      const stale = await client.getThreadAndHydrate({ message_id: thread.id });

      expect(stale).to.equal(thread);
      expect(thread.state.getLatestValue().replyCount).to.equal(2);
      expect(repliesOf(thread).map((reply) => reply.id)).to.eql(['r1', 'r2']);
      expect(thread.hasStaleState).to.equal(false);
      thread.unregisterSubscriptions();
    });

    it('getThreadAndHydrate applies the channel members and custom data to a registered thread it leaves as it is', async () => {
      const thread = createTestThread();
      subscribeThread(thread);
      const answer = createGetThreadResponse({
        channel: {
          ...channelResponse,
          custom: { name: 'Renamed' },
          members: [{ user: { id: 'member' }, user_id: 'member' }],
        } as ThreadStateResponse['channel'],
      });
      vi.spyOn(client, 'getThread').mockResolvedValue(answer as never);

      await client.getThreadAndHydrate({ message_id: thread.id });

      expect(thread.channel.state.members).to.have.property('member');
      expect(thread.channel.data?.custom).to.deep.include({ name: 'Renamed' });
      thread.unregisterSubscriptions();
    });

    it('queryThreadsAndHydrate marks the threads’ channels watched, unless asked not to watch', async () => {
      vi.spyOn(client, 'queryThreads').mockResolvedValue({
        threads: [threadResponse()],
      } as never);

      await client.queryThreadsAndHydrate({ watch: false });
      expect(channel.watchStatus).to.equal(ChannelWatchStatus.NotWatching);

      await client.queryThreadsAndHydrate();
      expect(channel.watchStatus).to.equal(ChannelWatchStatus.Watching);
    });
  });
});
