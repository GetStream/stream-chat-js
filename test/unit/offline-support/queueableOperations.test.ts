import { describe, expect, it, vi } from 'vitest';
import { chatLoggerSystem } from '../../../src/logger';
import {
  isQueuedForReplay,
  QUEUEABLE_OPERATIONS,
  queueOrRun,
  runQueueableOperation,
} from '../../../src/offline-support/queueableOperations';
import { formatMessage, StreamChat, Thread } from '../../../src';
import type { MessageResponse, PendingTask, PendingTaskTypes } from '../../../src';
import { generateMsg } from '../test-utils/generateMessage';

/**
 * `queueOrRun` resolves BOTH paths — queued and direct — through {@link QUEUEABLE_OPERATIONS}, so a
 * first attempt and a replay cannot describe different requests. These tests drive it through the
 * registry rather than a hand-supplied call, which is the point of the registry existing.
 */
const task = {
  channelId: 'general',
  channelType: 'messaging',
  messageId: 'm1',
  payload: [{ id: 'm1' }],
  type: 'delete-message',
} as unknown as PendingTask;

const makeClient = ({
  deleteMessage = vi.fn(async () => ({ message: { id: 'm1' } })),
  offlineDb,
}: {
  deleteMessage?: () => Promise<unknown>;
  offlineDb?: unknown;
} = {}) => ({ deleteMessage, offlineDb }) as unknown as StreamChat;

const dbThatQueues = (result: unknown) => ({ queueTask: vi.fn(async () => result) });

const dbThatRejects = (error = new Error('offline')) => ({
  queueTask: vi.fn(async () => {
    throw error;
  }),
});

describe('QUEUEABLE_OPERATIONS', () => {
  it('has a resolver for every queueable task type', () => {
    // The mapped type makes a missing entry a compile error; this guards the other direction, i.e. a
    // resolver quietly dropped from the object.
    const declared: Array<PendingTaskTypes[keyof PendingTaskTypes]> = [
      'create-draft',
      'delete-draft',
      'delete-message',
      'delete-reaction',
      'delete-scheduled-message',
      'schedule-message',
      'send-message',
      'send-message-mark',
      'send-reaction',
      'send-scheduled-message-now',
      'update-message',
      'update-scheduled-message',
    ];

    expect(Object.keys(QUEUEABLE_OPERATIONS).sort()).toEqual([...declared].sort());
    for (const type of declared) {
      expect(typeof QUEUEABLE_OPERATIONS[type].run).toBe('function');
    }
  });

  it('marks exactly the operations whose replay looks the channel up', () => {
    const needingChannel = Object.entries(QUEUEABLE_OPERATIONS)
      .filter(([, operation]) => operation.needsChannel)
      .map(([type]) => type)
      .sort();

    expect(needingChannel).toEqual([
      'create-draft',
      'delete-draft',
      'schedule-message',
      'send-message',
    ]);
  });

  it('declares replay-only follow-up work for the sends alone', () => {
    // A first attempt has an optimistic layer above it that settles local state; a replay does not.
    const withOnReplay = Object.entries(QUEUEABLE_OPERATIONS)
      .filter(([, operation]) => operation.onReplay)
      .map(([type]) => type)
      .sort();

    expect(withOnReplay).toEqual(['schedule-message', 'send-message']);
  });
});

describe('send-message replay', () => {
  it('reaches an open thread the list does not hold', () => {
    const client = new StreamChat('apiKey');
    client.user = { id: 'me' };
    const channel = client.channelManager.ensure({ type: 'messaging', id: 'general' });
    const thread = new Thread({
      channel,
      client,
      parentMessage: generateMsg({ cid: channel.cid }) as MessageResponse,
    });
    thread.activate();
    const upsertReply = vi.spyOn(thread, 'upsertReplyLocally');
    const message = generateMsg({ cid: channel.cid, parent_id: thread.id });

    QUEUEABLE_OPERATIONS['send-message'].onReplay?.({
      client,
      result: { message },
      task: { ...task, type: 'send-message' },
    } as never);

    expect(upsertReply).toHaveBeenCalledWith(expect.objectContaining({ message }));
  });

  describe('rejected with "already exists"', () => {
    const alreadyExists = () =>
      Object.assign(
        new Error('SendMessage failed with error: "message already exists"'),
        {
          code: 4,
        },
      );

    const setup = () => {
      const client = new StreamChat('apiKey');
      client.user = { id: 'me' };
      const channel = client.channelManager.ensure({ type: 'messaging', id: 'general' });
      return { channel, client };
    };

    it('marks the failed message received, since the server has it', () => {
      const { channel, client } = setup();
      channel.messagePaginator.ingestItem(
        formatMessage({
          ...generateMsg({ cid: channel.cid, id: 'm1' }),
          error: { code: 16, message: 'timeout' },
          status: 'failed',
        } as never),
      );

      QUEUEABLE_OPERATIONS['send-message'].onReplayRejected?.({
        client,
        error: alreadyExists(),
        task: { ...task, type: 'send-message' },
      } as never);

      expect(channel.messagePaginator.getItem('m1')?.status).toBe('received');
      expect(channel.messagePaginator.getItem('m1')?.error).toBeUndefined();
    });

    it('marks a failed reply received in its thread', () => {
      const { channel, client } = setup();
      const thread = new Thread({
        channel,
        client,
        parentMessage: generateMsg({ cid: channel.cid }) as MessageResponse,
      });
      thread.messagePaginator.ingestItem(
        formatMessage({
          ...generateMsg({ cid: channel.cid, id: 'm1', parent_id: thread.id }),
          status: 'failed',
        } as never),
      );

      QUEUEABLE_OPERATIONS['send-message'].onReplayRejected?.({
        client,
        error: alreadyExists(),
        task: { ...task, type: 'send-message' },
      } as never);

      expect(thread.messagePaginator.getItem('m1')?.status).toBe('received');
    });

    it('leaves a message that is no longer failed alone', () => {
      const { channel, client } = setup();
      // Already settled, e.g. by the user's retry.
      channel.messagePaginator.ingestItem(
        formatMessage({
          ...generateMsg({ cid: channel.cid, id: 'm1', text: 'retried' }),
          status: 'received',
        } as never),
      );
      const before = channel.messagePaginator.getItem('m1');

      QUEUEABLE_OPERATIONS['send-message'].onReplayRejected?.({
        client,
        error: alreadyExists(),
        task: { ...task, type: 'send-message' },
      } as never);

      expect(channel.messagePaginator.getItem('m1')).toBe(before);
    });

    it("persists the received message under the task's channel", () => {
      const { channel, client } = setup();
      const upsertMessageWithChannelGuard = vi.fn(async () => []);
      client.offlineDb = {
        executeQuerySafely: (query: (db: unknown) => unknown) =>
          query({ upsertMessageWithChannelGuard }),
      } as never;
      channel.messagePaginator.ingestItem(
        formatMessage({
          ...generateMsg({ cid: channel.cid, id: 'm1' }),
          status: 'failed',
        } as never),
      );

      QUEUEABLE_OPERATIONS['send-message'].onReplayRejected?.({
        client,
        error: alreadyExists(),
        task: { ...task, type: 'send-message' },
      } as never);

      expect(upsertMessageWithChannelGuard).toHaveBeenCalledWith({
        message: expect.objectContaining({
          cid: 'messaging:general',
          error: undefined,
          id: 'm1',
          status: 'received',
        }),
      });
    });

    it('does nothing for a message that is not loaded', () => {
      const { client } = setup();
      const upsertMessageWithChannelGuard = vi.fn(async () => []);
      client.offlineDb = {
        executeQuerySafely: (query: (db: unknown) => unknown) =>
          query({ upsertMessageWithChannelGuard }),
      } as never;
      const upsert = vi.spyOn(client.messageStore, 'upsert');

      expect(() =>
        QUEUEABLE_OPERATIONS['send-message'].onReplayRejected?.({
          client,
          error: alreadyExists(),
          task: { ...task, type: 'send-message' },
        } as never),
      ).not.toThrow();

      expect(upsert).not.toHaveBeenCalled();
      expect(upsertMessageWithChannelGuard).not.toHaveBeenCalled();
    });

    it('leaves the message failed for any other rejection', () => {
      const { channel, client } = setup();
      channel.messagePaginator.ingestItem(
        formatMessage({
          ...generateMsg({ cid: channel.cid, id: 'm1' }),
          status: 'failed',
        } as never),
      );

      QUEUEABLE_OPERATIONS['send-message'].onReplayRejected?.({
        client,
        error: Object.assign(new Error('forbidden'), { code: 17 }),
        task: { ...task, type: 'send-message' },
      } as never);

      expect(channel.messagePaginator.getItem('m1')?.status).toBe('failed');
    });
  });
});

describe('runQueueableOperation', () => {
  it('resolves the task to its operation and runs it with the payload', async () => {
    const deleteMessage = vi.fn(async () => ({ message: { id: 'm1' } }));
    const client = makeClient({ deleteMessage });

    await runQueueableOperation({ client, task });

    expect(deleteMessage).toHaveBeenCalledWith({ id: 'm1' });
  });

  it('throws for a task type it has no resolver for', async () => {
    await expect(
      runQueueableOperation({
        client: makeClient(),
        task: { ...task, type: 'not-a-task' } as unknown as PendingTask,
      }),
    ).rejects.toThrow(/invalid pending task type/);
  });
});

/**
 * Which channel instance an operation runs on.
 *
 * `client.channelManager.ensure()` returns the stored instance only while it is in the channel store and not
 * `pendingDisposal` — otherwise it CONSTRUCTS one, paginators and subscriptions included. A first
 * attempt always has the real instance in hand, so it must never go through that lookup.
 */
describe('channel resolution', () => {
  const sendTask = {
    channelId: 'general',
    channelType: 'messaging',
    messageId: 'm1',
    payload: [{ message: { id: 'm1', text: 'hi' } }],
    type: 'send-message',
  } as unknown as PendingTask;

  it("runs on the caller's own channel instance, without looking one up", async () => {
    const callerChannel = { sendMessage: vi.fn(async () => ({})) };
    const lookup = vi.fn();
    const client = { channelManager: { ensure: lookup } } as unknown as StreamChat;

    await runQueueableOperation({
      channel: callerChannel as never,
      client,
      task: sendTask,
    });

    expect(callerChannel.sendMessage).toHaveBeenCalledWith({
      message: { id: 'm1', text: 'hi' },
    });
    expect(lookup).not.toHaveBeenCalled();
  });

  it('resolves the channel from the task when there is no caller instance (a replay)', async () => {
    const resolved = { sendMessage: vi.fn(async () => ({})) };
    const lookup = vi.fn(() => resolved);
    const client = { channelManager: { ensure: lookup } } as unknown as StreamChat;

    await runQueueableOperation({ client, task: sendTask });

    expect(lookup).toHaveBeenCalledWith({ type: 'messaging', id: 'general' });
    expect(resolved.sendMessage).toHaveBeenCalledTimes(1);
  });

  it("still runs when the task carries no channel id, as long as the caller's instance is given", async () => {
    // A `Channel` with no id yet cannot key a task, but a direct send on it has always worked.
    const callerChannel = { sendMessage: vi.fn(async () => ({})) };
    const client = { channelManager: { ensure: vi.fn() } } as unknown as StreamChat;

    await runQueueableOperation({
      channel: callerChannel as never,
      client,
      task: { ...sendTask, channelId: undefined } as unknown as PendingTask,
    });

    expect(callerChannel.sendMessage).toHaveBeenCalledTimes(1);
  });

  it('throws for a replay of a channel-scoped task with no channel to resolve', async () => {
    await expect(
      runQueueableOperation({
        client: { channelManager: { ensure: vi.fn() } } as unknown as StreamChat,
        task: { ...sendTask, channelId: undefined } as unknown as PendingTask,
      }),
    ).rejects.toThrow(/without a channel type and id/);
  });

  it('runs a reaction on the client, which needs no channel', async () => {
    const sendReaction = vi.fn(async () => ({}));
    const lookup = vi.fn();
    const client = {
      channelManager: { ensure: lookup },
      sendReaction,
    } as unknown as StreamChat;

    await runQueueableOperation({
      client,
      task: {
        ...sendTask,
        payload: [{ id: 'm1', reaction: { type: 'love' } }],
        type: 'send-reaction',
      } as unknown as PendingTask,
    });

    expect(sendReaction).toHaveBeenCalledWith({ id: 'm1', reaction: { type: 'love' } });
    expect(lookup).not.toHaveBeenCalled();
  });

  it('runs a mark on the client, which needs no channel', async () => {
    const createMessageMark = vi.fn(async () => ({ created: true }));
    const lookup = vi.fn();
    const client = {
      channelManager: { ensure: lookup },
      createMessageMark,
    } as unknown as StreamChat;

    await runQueueableOperation({
      client,
      task: {
        ...sendTask,
        payload: [{ id: 'm1' }, { type: 'played' }],
        type: 'send-message-mark',
      } as unknown as PendingTask,
    });

    expect(createMessageMark).toHaveBeenCalledWith({ id: 'm1' }, { type: 'played' });
    expect(lookup).not.toHaveBeenCalled();
  });
});

describe('queueOrRun', () => {
  it('returns the queued result and never runs the operation directly', async () => {
    const deleteMessage = vi.fn(async () => ({ message: { id: 'm1' } }));
    const offlineDb = dbThatQueues('from queue');

    await expect(
      queueOrRun({
        client: makeClient({ deleteMessage, offlineDb }),
        task,
      }),
    ).resolves.toBe('from queue');
    expect(deleteMessage).not.toHaveBeenCalled();
  });

  it('runs the operation directly when there is no offline DB', async () => {
    const deleteMessage = vi.fn(async () => ({ message: { id: 'm1' } }));

    await queueOrRun({
      client: makeClient({ deleteMessage }),
      task,
    });

    expect(deleteMessage).toHaveBeenCalledTimes(1);
  });

  it('runs the operation without queueing when the task cannot be queued', async () => {
    // A send with no message id: it still has to go out, it just cannot be keyed in the queue.
    const deleteMessage = vi.fn(async () => ({ message: { id: 'm1' } }));
    const offlineDb = dbThatQueues('from queue');

    await queueOrRun({
      client: makeClient({ deleteMessage, offlineDb }),
      queue: false,
      task,
    });

    expect(offlineDb.queueTask).not.toHaveBeenCalled();
    expect(deleteMessage).toHaveBeenCalledTimes(1);
  });

  describe('tasks that need their channel to be replayed', () => {
    const sendTask = {
      channelId: 'general',
      channelType: 'messaging',
      messageId: 'm1',
      payload: [{ message: { id: 'm1', text: 'hi' } }],
      type: 'send-message',
    } as unknown as PendingTask;

    it('does not queue one without a channel id, and runs it on the given channel instead', async () => {
      // The channel's own request is what reports the missing id, so nothing unreplayable is stored.
      const offlineDb = dbThatQueues('from queue');
      const callerChannel = {
        sendMessage: vi.fn(async () => {
          throw new Error("This channel isn't yet created on Stream");
        }),
      };

      await expect(
        queueOrRun({
          channel: callerChannel as never,
          client: makeClient({ offlineDb }),
          task: { ...sendTask, channelId: undefined } as unknown as PendingTask,
        }),
      ).rejects.toThrow(/isn't yet created/);
      expect(offlineDb.queueTask).not.toHaveBeenCalled();
      expect(callerChannel.sendMessage).toHaveBeenCalledTimes(1);
    });

    it('queues one that carries its channel', async () => {
      const offlineDb = dbThatQueues('from queue');

      await expect(
        queueOrRun({ client: makeClient({ offlineDb }), task: sendTask }),
      ).resolves.toBe('from queue');
      expect(offlineDb.queueTask).toHaveBeenCalledWith({ task: sendTask });
    });
  });

  it('queues a task that runs on the client even when it has no channel id', async () => {
    const offlineDb = dbThatQueues('from queue');
    const clientTask = { ...task, channelId: undefined, channelType: undefined };

    await expect(
      queueOrRun({
        client: makeClient({ offlineDb }),
        task: clientTask as unknown as PendingTask,
      }),
    ).resolves.toBe('from queue');
    expect(offlineDb.queueTask).toHaveBeenCalledTimes(1);
  });

  it('logs the queued failure as the operation declares, then runs it directly', async () => {
    const error = new Error('offline');
    const deleteMessage = vi.fn(async () => ({ message: { id: 'm1' } }));
    const sink = vi.fn();
    chatLoggerSystem.configureLoggers({ default: { level: 'trace', sink } });

    try {
      await queueOrRun({
        client: makeClient({ deleteMessage, offlineDb: dbThatRejects(error) }),
        task,
      });
    } finally {
      chatLoggerSystem.restoreDefaults();
    }

    // Wording comes off `QUEUEABLE_OPERATIONS['delete-message'].logFailureAs`, not the caller.
    expect(sink).toHaveBeenCalledWith(
      'error',
      expect.stringContaining('Deleting the message failed.'),
      { error },
    );
    expect(deleteMessage).toHaveBeenCalledTimes(1);
  });

  it('propagates the direct attempt error, unlike the queued one', async () => {
    const directError = new Error('still offline');

    await expect(
      queueOrRun({
        client: makeClient({
          deleteMessage: async () => {
            throw directError;
          },
          offlineDb: dbThatRejects(),
        }),
        task,
      }),
    ).rejects.toBe(directError);
  });
});

describe('isQueuedForReplay', () => {
  const clientWith = (pending: unknown, initialized = true) =>
    ({
      offlineDb: {
        getPendingTasks: vi.fn(async () => pending),
        state: { getLatestValue: () => ({ initialized }) },
      },
    }) as unknown as StreamChat;

  it('is queued when the table holds a task of one of the given types', async () => {
    const client = clientWith([{ id: 1, type: 'update-message' }]);

    await expect(isQueuedForReplay(client, 'm1', ['update-message'])).resolves.toBe(true);
    expect(client.offlineDb?.getPendingTasks).toHaveBeenCalledWith({ messageId: 'm1' });
  });

  // Every task type shares the `messageId` column, so the table answering "yes, something" says
  // nothing about whether THIS operation was queued. A reaction the user made moments earlier would
  // otherwise report a refused edit as pending — and nothing would ever replay it.
  it('is NOT queued when the only task for the message belongs to another operation', async () => {
    const client = clientWith([{ id: 1, type: 'send-reaction' }]);

    await expect(isQueuedForReplay(client, 'm1', ['update-message'])).resolves.toBe(
      false,
    );
  });

  it('picks its own task out of a mixed queue', async () => {
    const client = clientWith([
      { id: 1, type: 'send-reaction' },
      { id: 2, type: 'delete-message' },
    ]);

    await expect(isQueuedForReplay(client, 'm1', ['delete-message'])).resolves.toBe(true);
    await expect(isQueuedForReplay(client, 'm1', ['update-message'])).resolves.toBe(
      false,
    );
  });

  it('is NOT queued when the table holds nothing — regardless of how retryable the error looked', async () => {
    // The case the old inference got wrong: the queue declined the task (an `update-message` still
    // pointing at a local attachment URL), so the edit must settle as a genuine failure.
    await expect(
      isQueuedForReplay(clientWith([]), 'm1', ['update-message']),
    ).resolves.toBe(false);
  });

  it('reports not-queued when there is no initialized offline DB to queue into', async () => {
    await expect(
      isQueuedForReplay({} as StreamChat, 'm1', ['update-message']),
    ).resolves.toBe(false);
    await expect(
      isQueuedForReplay(clientWith([{ id: 1, type: 'update-message' }], false), 'm1', [
        'update-message',
      ]),
    ).resolves.toBe(false);
  });

  it('tolerates an implementation that returns nothing', async () => {
    await expect(
      isQueuedForReplay(clientWith(undefined), 'm1', ['update-message']),
    ).resolves.toBe(false);
  });
});
