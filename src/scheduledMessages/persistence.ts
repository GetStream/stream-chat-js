import { SCHEDULED_MESSAGE_ACTIVE_STATUSES } from './constants';
import type { AbstractOfflineDB } from '../offline-support/offline_support_api';
import type { ScheduledMessageResponse } from '../gen/models';
import type { LocalScheduledMessage } from './types';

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
