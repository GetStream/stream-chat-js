import { SCHEDULED_MESSAGE_ACTIVE_STATUSES } from './constants';
import type { AbstractOfflineDB } from '../offline-support/offline_support_api';
import type { DBGetScheduledMessagesType, QueueableType } from '../offline-support/types';
import type { ScheduledMessageResponse } from '../gen/models';
import type { ChannelStateResponseFields } from '../types';
import type { LocalScheduledMessage } from './types';

const SCHEDULED_MESSAGE_TASK_TYPES: readonly QueueableType[] = [
  'delete-scheduled-message',
  'schedule-message',
  'send-scheduled-message-now',
  'update-scheduled-message',
];

/** The stored form of a scheduled message, without the fields describing this session's request. */
export const toStoredScheduledMessage = ({
  pending: _pending,
  requestState: _requestState,
  ...scheduledMessage
}: LocalScheduledMessage): ScheduledMessageResponse => scheduledMessage;

/** Whether any list shows a scheduled message in this status: sent and canceled ones are gone. */
export const isListedScheduledMessage = ({ status }: ScheduledMessageResponse) =>
  (SCHEDULED_MESSAGE_ACTIVE_STATUSES as string[]).includes(status);

/** Stores the scheduled message, or deletes it once no list shows it. */
export const persistScheduledMessage = (
  db: AbstractOfflineDB,
  scheduledMessage: LocalScheduledMessage,
) =>
  isListedScheduledMessage(scheduledMessage)
    ? db.upsertScheduledMessages({
        scheduledMessages: [toStoredScheduledMessage(scheduledMessage)],
      })
    : db.deleteScheduledMessages({ ids: [scheduledMessage.id] });

/**
 * The IDs of the scheduled messages with a request in the offline queue, and of those among them
 * the server does not have yet.
 */
export const getQueuedScheduledMessageIds = async (db: AbstractOfflineDB) => {
  const queued = new Set<string>();
  const unsent = new Set<string>();
  for (const { messageId, type } of (await db.getPendingTasks()) ?? []) {
    if (!messageId || !SCHEDULED_MESSAGE_TASK_TYPES.includes(type)) continue;
    queued.add(messageId);
    if (type === 'schedule-message') unsent.add(messageId);
  }
  return { queued, unsent };
};

/** Replaces the stored scheduled messages `filter` matches with `scheduledMessages`. */
export const replaceStoredScheduledMessages = async (
  db: AbstractOfflineDB,
  filter: DBGetScheduledMessagesType,
  scheduledMessages: LocalScheduledMessage[],
) => {
  const stored = (await db.getScheduledMessages(filter)) ?? [];
  const ids = new Set(scheduledMessages.map(({ id }) => id));
  const goneIds = stored.filter(({ id }) => !ids.has(id)).map(({ id }) => id);
  const queries = await db.upsertScheduledMessages({
    execute: false,
    scheduledMessages: scheduledMessages.map(toStoredScheduledMessage),
  });
  if (goneIds.length) {
    queries.push(...(await db.deleteScheduledMessages({ execute: false, ids: goneIds })));
  }
  return await db.executeSqlBatch(queries);
};

/** Replaces the stored scheduled messages of each queried channel that came with them. */
export const storeQueriedChannelsScheduledMessages = (
  db: AbstractOfflineDB,
  channels: ChannelStateResponseFields[],
) =>
  Promise.all(
    channels.flatMap(({ channel, scheduled_messages }) =>
      channel && scheduled_messages
        ? [replaceStoredScheduledMessages(db, { cid: channel.cid }, scheduled_messages)]
        : [],
    ),
  );
