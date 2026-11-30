import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  PendingTask,
  ScheduledMessagePaginator,
  ScheduledMessageResponse,
  StreamChat,
} from '../../../src';
import { QUEUEABLE_OPERATIONS } from '../../../src/offline-support/queueableOperations';
import { msToNs, nowNs } from '../../../src/utils/time';
import { getClientWithUser } from '../test-utils/getClient';
import { generateAPIError } from '../test-utils/generateAPIError';
import { mockChannelQueryResponse } from '../test-utils/mockChannelQueryResponse';
import { MockOfflineDB } from '../offline-support/MockOfflineDB';

const { id: channelId, type: channelType } = mockChannelQueryResponse.channel;
const cid = mockChannelQueryResponse.channel.cid;

const generateScheduledMessage = (
  data: Partial<ScheduledMessageResponse> = {},
): ScheduledMessageResponse =>
  ({
    cid,
    created_at: nowNs(),
    id: `sm-${Math.random().toString(36).slice(2)}`,
    message: { custom: {}, text: 'see you tomorrow' },
    scheduled_at: msToNs(Date.now() + 60 * 60 * 1000),
    status: 'scheduled',
    updated_at: nowNs(),
    user: { id: 'user1' },
    ...data,
  }) as ScheduledMessageResponse;

const inHours = (hours: number) => new Date(Date.now() + hours * 60 * 60 * 1000);

const deferred = <T>() => {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, reject, resolve };
};

/** An offline DB whose pending task table lives in memory, as the integrator's DB keeps it. */
const setup = () => {
  const client = getClientWithUser({ id: 'user1' }) as StreamChat;
  const channel = client.channelManager.ensure({ id: channelId, type: channelType });
  const db = new MockOfflineDB({ client });
  client.setOfflineDBApi(db);
  db.state.partialNext({ initialized: true, userId: 'user1' });

  const tasks: PendingTask[] = [];
  let nextTaskId = 1;
  db.addPendingTask.mockImplementation(async (task: PendingTask) => {
    tasks.push({ ...task, id: nextTaskId++ });
    return async () => undefined;
  });
  db.getPendingTasks.mockImplementation(
    async ({ messageId }: { messageId?: string } = {}) =>
      tasks.filter((task) => !messageId || task.messageId === messageId),
  );
  db.updatePendingTask.mockImplementation(
    async ({ id, task }: { id: number; task: PendingTask }) => {
      tasks[tasks.findIndex((queued) => queued.id === id)] = { ...task, id };
    },
  );
  db.deletePendingTask.mockImplementation(async ({ id }: { id: number }) => {
    tasks.splice(
      tasks.findIndex((queued) => queued.id === id),
      1,
    );
  });
  db.dropPendingTasks.mockImplementation(async ({ messageId }: { messageId: string }) => {
    for (let i = tasks.length - 1; i >= 0; i--) {
      if (tasks[i].messageId === messageId) tasks.splice(i, 1);
    }
    return [];
  });
  db.upsertScheduledMessages.mockResolvedValue([]);
  db.deleteScheduledMessages.mockResolvedValue([]);
  db.getScheduledMessages.mockResolvedValue([]);
  db.executeSqlBatch.mockResolvedValue(undefined);

  const goOffline = () => client.wsConnection._setStatus({ isHealthy: false });

  return { channel, client, db, goOffline, tasks };
};

/** Lets the detached offline DB writes run. */
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

const listed = (paginator: ScheduledMessagePaginator) => paginator.items ?? [];

describe('scheduled messages with offline support', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  describe('changed while offline', () => {
    /** Schedules `sm-1` while offline, so its schedule waits in the queue. */
    const scheduleOffline = async (context: ReturnType<typeof setup>) => {
      const { channel, goOffline } = context;
      channel.scheduledMessagesPaginator.hydrate([]);
      goOffline();
      const scheduledAt = inHours(1);
      await expect(
        channel.messageOperations.scheduleMessage({
          message: { id: 'sm-1', text: 'later' },
          options: { scheduled_at: scheduledAt },
        }),
      ).rejects.toThrow();
      await flush();
      return { scheduledAt };
    };

    it('queues a schedule and keeps its pending copy, stored for a restart', async () => {
      const context = setup();
      const { channel, db, tasks } = context;
      const { scheduledAt } = await scheduleOffline(context);

      expect(tasks).toEqual([
        expect.objectContaining({
          channelId,
          channelType,
          messageId: 'sm-1',
          payload: [
            { message: { id: 'sm-1', text: 'later' }, scheduled_at: scheduledAt },
          ],
          type: 'schedule-message',
        }),
      ]);
      expect(listed(channel.scheduledMessagesPaginator)).toEqual([
        expect.objectContaining({
          id: 'sm-1',
          pending: true,
          requestState: 'queued',
          status: 'scheduled',
        }),
      ]);
      const stored = db.upsertScheduledMessages.mock.lastCall?.[0].scheduledMessages;
      expect(stored).toEqual([
        expect.objectContaining({
          id: 'sm-1',
          message: expect.objectContaining({ text: 'later' }),
        }),
      ]);
      expect(stored[0]).not.toHaveProperty('pending');
      expect(stored[0]).not.toHaveProperty('requestState');
    });

    it('folds an edit of a queued schedule into it', async () => {
      const context = setup();
      const { channel, db, tasks } = context;
      await scheduleOffline(context);
      const later = inHours(3);

      await expect(
        channel.messageOperations.updateScheduledMessage('sm-1', {
          request: { message: { text: 'edited' }, scheduled_at: later },
        }),
      ).rejects.toThrow();
      await flush();

      expect(tasks).toHaveLength(1);
      expect(tasks[0]).toEqual(
        expect.objectContaining({
          payload: [{ message: { id: 'sm-1', text: 'edited' }, scheduled_at: later }],
          type: 'schedule-message',
        }),
      );
      expect(listed(channel.scheduledMessagesPaginator)).toEqual([
        expect.objectContaining({
          id: 'sm-1',
          message: expect.objectContaining({ text: 'edited' }),
          pending: true,
          scheduled_at: msToNs(later.getTime()),
        }),
      ]);
      expect(db.upsertScheduledMessages.mock.lastCall?.[0].scheduledMessages).toEqual([
        expect.objectContaining({ message: expect.objectContaining({ text: 'edited' }) }),
      ]);
    });

    it('takes a field out of the queued schedule when an offline edit leaves it out', async () => {
      const { channel, goOffline, tasks } = setup();
      channel.scheduledMessagesPaginator.hydrate([]);
      goOffline();
      const scheduledAt = inHours(1);
      await expect(
        channel.messageOperations.scheduleMessage({
          message: { id: 'sm-q', quoted_message_id: 'q1', text: 'quoting' },
          options: { scheduled_at: scheduledAt },
        }),
      ).rejects.toThrow();

      await expect(
        channel.messageOperations.updateScheduledMessage('sm-q', {
          request: { message: { text: 'no quote' } },
        }),
      ).rejects.toThrow();
      await flush();

      expect(tasks).toEqual([
        expect.objectContaining({
          payload: [
            { message: { id: 'sm-q', text: 'no quote' }, scheduled_at: scheduledAt },
          ],
          type: 'schedule-message',
        }),
      ]);
    });

    it('sends a queued schedule now by moving its time to now', async () => {
      const context = setup();
      const { channel, tasks } = context;
      await scheduleOffline(context);
      vi.useFakeTimers({ toFake: ['Date'] });
      const now = new Date(Date.UTC(2030, 0, 1, 12));
      vi.setSystemTime(now);

      await expect(
        channel.messageOperations.sendScheduledMessageNow('sm-1'),
      ).rejects.toThrow();
      vi.useRealTimers();
      await flush();

      expect(tasks).toHaveLength(1);
      expect(tasks[0]).toEqual(
        expect.objectContaining({
          payload: [{ message: { id: 'sm-1', text: 'later' }, scheduled_at: now }],
          type: 'schedule-message',
        }),
      );
      expect(listed(channel.scheduledMessagesPaginator)).toEqual([
        expect.objectContaining({ id: 'sm-1', pending: true, status: 'sending' }),
      ]);
    });

    it('cancels a queued schedule by dropping it and queueing the cancel in its place', async () => {
      const context = setup();
      const { channel, client, db, tasks } = context;
      await scheduleOffline(context);

      await expect(
        channel.messageOperations.deleteScheduledMessage('sm-1'),
      ).rejects.toThrow();
      await flush();

      expect(tasks).toEqual([
        expect.objectContaining({
          messageId: 'sm-1',
          payload: [{ id: 'sm-1' }],
          type: 'delete-scheduled-message',
        }),
      ]);
      expect(listed(channel.scheduledMessagesPaginator)).toEqual([]);
      expect(client.scheduledMessageStore.get('sm-1')).toBeUndefined();
      expect(db.deleteScheduledMessages).toHaveBeenLastCalledWith({ ids: ['sm-1'] });
    });

    it('queues an edit of a message the server has and folds the next one into it', async () => {
      const { channel, db, goOffline, tasks } = setup();
      const sm = generateScheduledMessage({ id: 'sm-2' });
      channel.scheduledMessagesPaginator.hydrate([sm]);
      goOffline();
      const later = inHours(4);

      await expect(
        channel.messageOperations.updateScheduledMessage('sm-2', {
          request: { message: { text: 'first edit' } },
        }),
      ).rejects.toThrow();
      await expect(
        channel.messageOperations.updateScheduledMessage('sm-2', {
          request: { scheduled_at: later },
        }),
      ).rejects.toThrow();
      await flush();

      expect(tasks).toEqual([
        expect.objectContaining({
          messageId: 'sm-2',
          payload: [
            { id: 'sm-2' },
            { message: { text: 'first edit' }, scheduled_at: later },
          ],
          type: 'update-scheduled-message',
        }),
      ]);
      expect(listed(channel.scheduledMessagesPaginator)).toEqual([
        expect.objectContaining({
          message: expect.objectContaining({ text: 'first edit' }),
          scheduled_at: msToNs(later.getTime()),
        }),
      ]);
      expect(db.upsertScheduledMessages.mock.lastCall?.[0].scheduledMessages).toEqual([
        expect.objectContaining({ id: 'sm-2', scheduled_at: msToNs(later.getTime()) }),
      ]);
    });

    it("replaces a queued edit's message with the next edit's, keeping its time", async () => {
      const { channel, goOffline, tasks } = setup();
      channel.scheduledMessagesPaginator.hydrate([
        generateScheduledMessage({ id: 'sm-e' }),
      ]);
      goOffline();
      const later = inHours(4);

      await expect(
        channel.messageOperations.updateScheduledMessage('sm-e', {
          request: {
            message: { quoted_message_id: 'q1', text: 'first edit' },
            scheduled_at: later,
          },
        }),
      ).rejects.toThrow();
      await expect(
        channel.messageOperations.updateScheduledMessage('sm-e', {
          request: { message: { text: 'second edit' } },
        }),
      ).rejects.toThrow();
      await flush();

      expect(tasks).toEqual([
        expect.objectContaining({
          payload: [
            { id: 'sm-e' },
            { message: { text: 'second edit' }, scheduled_at: later },
          ],
          type: 'update-scheduled-message',
        }),
      ]);
    });

    it('queues a cancel in place of the edits queued for that message', async () => {
      const { channel, db, goOffline, tasks } = setup();
      const sm = generateScheduledMessage({ id: 'sm-3' });
      channel.scheduledMessagesPaginator.hydrate([sm]);
      goOffline();

      await expect(
        channel.messageOperations.updateScheduledMessage('sm-3', {
          request: { message: { text: 'edit' } },
        }),
      ).rejects.toThrow();
      await expect(
        channel.messageOperations.deleteScheduledMessage('sm-3'),
      ).rejects.toThrow();
      await flush();

      expect(tasks).toEqual([
        expect.objectContaining({
          messageId: 'sm-3',
          payload: [{ id: 'sm-3' }],
          type: 'delete-scheduled-message',
        }),
      ]);
      expect(listed(channel.scheduledMessagesPaginator)).toEqual([]);
      expect(db.deleteScheduledMessages).toHaveBeenLastCalledWith({ ids: ['sm-3'] });
    });

    it('keeps a send now of a message the server has as sending', async () => {
      const { channel, db, goOffline, tasks } = setup();
      channel.scheduledMessagesPaginator.hydrate([
        generateScheduledMessage({ id: 'sm-4' }),
      ]);
      goOffline();

      await expect(
        channel.messageOperations.sendScheduledMessageNow('sm-4'),
      ).rejects.toThrow();
      await flush();

      expect(tasks).toEqual([
        expect.objectContaining({
          payload: [{ id: 'sm-4' }],
          type: 'send-scheduled-message-now',
        }),
      ]);
      expect(listed(channel.scheduledMessagesPaginator)).toEqual([
        expect.objectContaining({
          id: 'sm-4',
          requestState: 'queued',
          status: 'sending',
        }),
      ]);
      expect(db.upsertScheduledMessages.mock.lastCall?.[0].scheduledMessages).toEqual([
        expect.objectContaining({ id: 'sm-4', status: 'sending' }),
      ]);
    });

    describe('whose queued schedule already reached the server', () => {
      // `queueOrRun` runs a request after queueing it, so a schedule can land with its task queued.
      const landedSchedule = (context: ReturnType<typeof setup>, id: string) => {
        const { channel, goOffline, tasks } = context;
        channel.scheduledMessagesPaginator.hydrate([generateScheduledMessage({ id })]);
        tasks.push({
          channelId,
          channelType,
          id: 1,
          messageId: id,
          payload: [{ message: { id, text: 'later' }, scheduled_at: inHours(1) }],
          type: 'schedule-message',
        });
        goOffline();
      };

      it('queues an edit after the schedule instead of folding it in', async () => {
        const context = setup();
        const { channel, tasks } = context;
        landedSchedule(context, 'sm-6');

        await expect(
          channel.messageOperations.updateScheduledMessage('sm-6', {
            request: { message: { text: 'edited' } },
          }),
        ).rejects.toThrow();
        await flush();

        expect(tasks.map(({ type }) => type)).toEqual([
          'schedule-message',
          'update-scheduled-message',
        ]);
        expect(tasks[0].payload).toEqual([
          { message: { id: 'sm-6', text: 'later' }, scheduled_at: expect.any(Date) },
        ]);
      });

      it('drops the schedule and queues the cancel, which then cancels it', async () => {
        const context = setup();
        const { channel, tasks } = context;
        landedSchedule(context, 'sm-7');

        await expect(
          channel.messageOperations.deleteScheduledMessage('sm-7'),
        ).rejects.toThrow();
        await flush();

        expect(tasks.map(({ type }) => type)).toEqual(['delete-scheduled-message']);
        expect(listed(channel.scheduledMessagesPaginator)).toEqual([]);
      });
    });

    it('reverts a rejected edit and stores the copy before it', async () => {
      const { channel, client, db, tasks } = setup();
      const sm = generateScheduledMessage({ id: 'sm-5' });
      channel.scheduledMessagesPaginator.hydrate([sm]);
      vi.spyOn(client, 'updateScheduledMessage').mockRejectedValue(generateAPIError(4));

      await expect(
        channel.messageOperations.updateScheduledMessage('sm-5', {
          request: { message: { text: 'rejected' } },
        }),
      ).rejects.toThrow();
      await flush();

      expect(tasks).toEqual([]);
      expect(listed(channel.scheduledMessagesPaginator)).toEqual([sm]);
      expect(db.upsertScheduledMessages.mock.lastCall?.[0].scheduledMessages).toEqual([
        sm,
      ]);
    });
  });

  describe('replayed from the queue', () => {
    const queuedSchedule = (context: ReturnType<typeof setup>) => {
      const { channel, client } = context;
      const pending = { ...generateScheduledMessage({ id: 'sm-r' }), pending: true };
      channel.scheduledMessagesPaginator.hydrate([pending]);
      const task: PendingTask = {
        channelId,
        channelType,
        id: 1,
        messageId: 'sm-r',
        payload: [{ message: { id: 'sm-r', text: 'later' }, scheduled_at: inHours(1) }],
        type: 'schedule-message',
      };
      return { client, pending, task };
    };

    it('leaves an accepted schedule to its created event', async () => {
      const context = setup();
      const { channel, db } = context;
      const { client, pending, task } = queuedSchedule(context);
      const server = generateScheduledMessage({ id: 'sm-r' });

      QUEUEABLE_OPERATIONS['schedule-message'].onReplay?.({
        client,
        result: { duration: '', message: {}, scheduled_message: server } as never,
        task: task as never,
      });
      await flush();

      expect(listed(channel.scheduledMessagesPaginator)).toEqual([pending]);
      expect(db.deleteScheduledMessages).not.toHaveBeenCalled();

      client.dispatchEvent({
        cid,
        created_at: nowNs(),
        scheduled_message: server,
        type: 'scheduled_message.created',
      } as never);
      await flush();

      expect(listed(channel.scheduledMessagesPaginator)).toEqual([server]);
      expect(db.upsertScheduledMessages).toHaveBeenLastCalledWith({
        execute: true,
        scheduledMessages: [server],
      });
    });

    it("keeps a copy the server's own already replaced", async () => {
      const { channel, client, db } = setup();
      const server = generateScheduledMessage({ id: 'sm-r' });
      channel.scheduledMessagesPaginator.hydrate([server]);

      QUEUEABLE_OPERATIONS['schedule-message'].onReplayRejected?.({
        client,
        error: generateAPIError(4),
        task: {
          channelId,
          channelType,
          messageId: 'sm-r',
          payload: [{ message: { id: 'sm-r' }, scheduled_at: inHours(1) }],
          type: 'schedule-message',
        } as never,
      });
      await flush();

      expect(listed(channel.scheduledMessagesPaginator)).toEqual([server]);
      expect(db.deleteScheduledMessages).not.toHaveBeenCalled();
    });

    it('withdraws the pending copy when the server sent the message at once', async () => {
      const context = setup();
      const { channel, db } = context;
      const { client, task } = queuedSchedule(context);

      QUEUEABLE_OPERATIONS['schedule-message'].onReplay?.({
        client,
        result: { duration: '', message: {} } as never,
        task: task as never,
      });
      await flush();

      expect(listed(channel.scheduledMessagesPaginator)).toEqual([]);
      expect(db.deleteScheduledMessages).toHaveBeenLastCalledWith({ ids: ['sm-r'] });
    });

    it('withdraws the pending copy when the server rejected it', async () => {
      const context = setup();
      const { channel, db } = context;
      const { client, task } = queuedSchedule(context);

      QUEUEABLE_OPERATIONS['schedule-message'].onReplayRejected?.({
        client,
        error: generateAPIError(4),
        task: task as never,
      });
      await flush();

      expect(listed(channel.scheduledMessagesPaginator)).toEqual([]);
      expect(db.deleteScheduledMessages).toHaveBeenLastCalledWith({ ids: ['sm-r'] });
    });

    it('withdraws the stored pending copy that no list holds', async () => {
      const { client, db } = setup();

      QUEUEABLE_OPERATIONS['schedule-message'].onReplay?.({
        client,
        result: { duration: '', message: {} } as never,
        task: {
          channelId,
          channelType,
          messageId: 'sm-gone',
          payload: [{ message: { id: 'sm-gone' }, scheduled_at: inHours(1) }],
          type: 'schedule-message',
        } as never,
      });
      await flush();

      expect(db.deleteScheduledMessages).toHaveBeenLastCalledWith({ ids: ['sm-gone'] });
    });

    it('deletes the stored copy of a schedule replayed at startup, before the DB reports initialized', async () => {
      const client = getClientWithUser({ id: 'user1' }) as StreamChat;
      const channel = client.channelManager.ensure({ id: channelId, type: channelType });
      vi.spyOn(channel, 'sendMessage').mockResolvedValue({
        duration: '',
        message: { id: 'sm-start', text: 'sent at once' },
      } as never);
      vi.spyOn(client, 'sync').mockResolvedValue({ events: [] } as never);
      const db = new MockOfflineDB({ client });
      db.getPendingTasks.mockResolvedValue([
        {
          channelId,
          channelType,
          id: 1,
          messageId: 'sm-start',
          payload: [{ message: { id: 'sm-start' }, scheduled_at: inHours(-1) }],
          type: 'schedule-message',
        },
      ]);
      db.getAllChannelCids.mockResolvedValue([]);
      db.getLastSyncedAt.mockResolvedValue(new Date().toString());
      db.initializeDB.mockResolvedValue(true);
      const initializedAtDelete: boolean[] = [];
      db.deleteScheduledMessages.mockImplementation(async () => {
        initializedAtDelete.push(db.state.getLatestValue().initialized);
        return [];
      });
      client.setOfflineDBApi(db);

      await db.init('user1');
      await flush();

      expect(db.deleteScheduledMessages).toHaveBeenCalledWith({ ids: ['sm-start'] });
      expect(initializedAtDelete).toEqual([false]);
    });

    describe('rejected by the server', () => {
      /**
       * Replays `task` on a reconnect through the real path: the offline sync replays the queue, and
       * the recovery it then hands over to reloads the loaded lists.
       */
      const reconnectAndReplay = async (task: PendingTask) => {
        const client = getClientWithUser({ id: 'user1' }) as StreamChat;
        const db = new MockOfflineDB({ client });
        const tasks: PendingTask[] = [{ ...task, id: 1 }];
        db.getPendingTasks.mockImplementation(async () => [...tasks]);
        db.deletePendingTask.mockImplementation(async () => {
          tasks.length = 0;
        });
        db.getAllChannelCids.mockResolvedValue([]);
        db.getLastSyncedAt.mockResolvedValue(new Date().toString());
        db.initializeDB.mockResolvedValue(true);
        db.upsertScheduledMessages.mockResolvedValue([]);
        db.deleteScheduledMessages.mockResolvedValue([]);
        db.getScheduledMessages.mockResolvedValue([]);
        db.executeSqlBatch.mockResolvedValue(undefined);
        client.setOfflineDBApi(db);
        // Offline at start, so nothing replays before the reconnect.
        client.wsConnection._setStatus({ isHealthy: false });
        await db.init('user1');
        vi.spyOn(client, 'sync').mockResolvedValue({ events: [] } as never);
        return { client, db, tasks };
      };

      const reconnect = (client: StreamChat) =>
        client.wsConnection._setStatus({ connectionId: 'back', isHealthy: true });

      it.each([
        [
          'update-scheduled-message',
          'updateScheduledMessage',
          [{ id: 'sm-x' }, { message: { text: 'edited offline' } }],
        ],
        ['delete-scheduled-message', 'deleteScheduledMessage', [{ id: 'sm-x' }]],
        ['send-scheduled-message-now', 'sendScheduledMessageNow', [{ id: 'sm-x' }]],
      ] as const)(
        'leaves a refused %s to the recovery that follows the replay',
        async (type, method, payload) => {
          const order: string[] = [];
          const server = generateScheduledMessage({ id: 'sm-x' });
          const { client, tasks } = await reconnectAndReplay({
            channelId,
            channelType,
            messageId: 'sm-x',
            payload,
            type,
          } as PendingTask);
          const list = new ScheduledMessagePaginator({ client });
          // What the change left while offline: an edit, or the message gone for a cancel or send now.
          list.hydrate(
            type === 'update-scheduled-message'
              ? [{ ...server, message: { custom: {}, text: 'edited offline' } }]
              : [],
          );
          client.scheduledMessagePaginators.insertPaginator({ paginator: list });
          vi.spyOn(client, method).mockImplementation(async () => {
            order.push('replay');
            throw generateAPIError(4);
          });
          vi.spyOn(client, 'queryScheduledMessages').mockImplementation(async () => {
            order.push('reload');
            return { duration: '', scheduled_messages: [server] } as never;
          });

          reconnect(client);

          await vi.waitFor(() => expect(listed(list)).toEqual([server]));
          expect(order).toEqual(['replay', 'reload']);
          expect(tasks).toEqual([]);
        },
      );

      it('drops the cancel of a schedule the server never had, which replays into a 404', async () => {
        const { client, tasks } = await reconnectAndReplay({
          channelId,
          channelType,
          messageId: 'sm-never',
          payload: [{ id: 'sm-never' }],
          type: 'delete-scheduled-message',
        } as PendingTask);
        const list = new ScheduledMessagePaginator({ client });
        list.hydrate([]);
        client.scheduledMessagePaginators.insertPaginator({ paginator: list });
        const cancel = vi
          .spyOn(client, 'deleteScheduledMessage')
          .mockRejectedValue(generateAPIError(16, undefined, 404));
        vi.spyOn(client, 'queryScheduledMessages').mockResolvedValue({
          duration: '',
          scheduled_messages: [],
        } as never);

        reconnect(client);

        await vi.waitFor(() => expect(cancel).toHaveBeenCalledOnce());
        await vi.waitFor(() => expect(tasks).toEqual([]));
        expect(listed(list)).toEqual([]);
      });
    });
  });

  describe('the offline DB', () => {
    it.each([
      'scheduled_message.created',
      'scheduled_message.updated',
      'scheduled_message.failed',
    ])('stores the scheduled message of %s', async (type) => {
      const { client, db } = setup();
      const sm = generateScheduledMessage({
        status: type === 'scheduled_message.failed' ? 'failed' : 'scheduled',
      });

      await db.handleEvent({ event: { scheduled_message: sm, type } as never });

      expect(db.upsertScheduledMessages).toHaveBeenCalledWith({
        execute: true,
        scheduledMessages: [sm],
      });
      expect(db.deleteScheduledMessages).not.toHaveBeenCalled();
      expect(client).toBeDefined();
    });

    it.each(['scheduled_message.deleted', 'scheduled_message.sent'])(
      'deletes the scheduled message of %s',
      async (type) => {
        const { db } = setup();
        const sm = generateScheduledMessage();

        await db.handleEvent({ event: { scheduled_message: sm, type } as never });

        expect(db.deleteScheduledMessages).toHaveBeenCalledWith({
          execute: true,
          ids: [sm.id],
        });
        expect(db.upsertScheduledMessages).not.toHaveBeenCalled();
      },
    );
  });
});
