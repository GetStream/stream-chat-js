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
