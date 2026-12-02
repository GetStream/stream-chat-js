import { SCHEDULED_MESSAGE_STATUS } from './constants';
import {
  toEditedScheduledMessageContent,
  toLocalScheduledMessage,
  withLocalMetadata,
} from './composition';
import { isScheduledMessageNotFoundError } from './errors';
import { dateToNs } from '../utils/time';
import type { LocalMessage, MessageRequest, UserResponse } from '../types';
import type { QueueableType } from '../offline-support/types';
import type {
  LocalScheduledMessage,
  ScheduledMessageIdRequestParams,
  ScheduleMessageParams,
  UpdateScheduledMessageParams,
} from './types';

export type ScheduledMessageOperationKind = 'schedule' | 'update' | 'cancel' | 'sendNow';

/** The params of each scheduled message operation, as `OperationParams` are for a message. */
export type ScheduledMessageOperationParams = {
  schedule: ScheduleMessageParams;
  update: UpdateScheduledMessageParams & ScheduledMessageIdRequestParams;
  cancel: ScheduledMessageIdRequestParams;
  sendNow: ScheduledMessageIdRequestParams;
};

/**
 * The queued tasks that mean a failed request is still pending, so its optimistic state stays. An
 * edit or send now of a message whose schedule is queued is folded into that schedule.
 */
export const SCHEDULED_PENDING_WHEN_QUEUED: Record<
  ScheduledMessageOperationKind,
  readonly QueueableType[]
> = {
  cancel: ['delete-scheduled-message'],
  schedule: ['schedule-message'],
  sendNow: ['send-scheduled-message-now', 'schedule-message'],
  update: ['update-scheduled-message', 'schedule-message'],
};

/** The ID an operation acts on, and the composed message whose uploads it settles. */
export type ScheduledOperationMessage = {
  id?: string;
  localMessage?: LocalMessage;
  message?: MessageRequest;
};

const OPERATION_MESSAGES: {
  [K in ScheduledMessageOperationKind]: (
    params: ScheduledMessageOperationParams[K],
  ) => ScheduledOperationMessage;
} = {
  schedule: ({ localMessage, message }) => ({
    id: localMessage?.id ?? message.id,
    localMessage,
    message,
  }),
  update: ({ id, localMessage, request }) => ({
    id,
    localMessage,
    message: request.message,
  }),
  cancel: ({ id }) => ({ id }),
  sendNow: ({ id }) => ({ id }),
};

export const getScheduledOperationMessage = <K extends ScheduledMessageOperationKind>(
  kind: K,
  params: ScheduledMessageOperationParams[K],
): ScheduledOperationMessage => OPERATION_MESSAGES[kind](params);

export type ScheduledMessageStatePolicyContext = {
  ingest: (scheduledMessage: LocalScheduledMessage) => void;
  /** Replaces the copy the lists hold, and lists nothing they no longer hold. */
  update: (scheduledMessage: LocalScheduledMessage) => void;
  get: (id: string) => LocalScheduledMessage | undefined;
  remove: (id: string) => void;
  /** Mirrors a scheduled message into the offline DB, which deletes one no list shows. */
  persist: (scheduledMessage: LocalScheduledMessage) => void;
  /** Whether a task of `types` waits in the offline queue for this scheduled message. */
  isQueued: (id: string, types: readonly QueueableType[]) => Promise<boolean>;
  getCid: () => string;
  /** The connected user, the author of every message the client schedules. */
  getUser: () => UserResponse | undefined;
};

/** What the optimistic step wrote, so the later phases can tell whether to revert. */
export type ScheduledMessageOptimisticOutcome = {
  /** The copy the optimistic step wrote. While `get(id) === applied`, nothing has replaced it. */
  applied?: LocalScheduledMessage;
  /** The copy held before, which a revert restores. */
  previous?: LocalScheduledMessage;
};

/** Closes each phase's branches on the kind, so a new kind fails to compile until it is handled. */
const unhandledKind = (kind: never): never => {
  throw new Error(`Unhandled scheduled message operation kind: ${String(kind)}`);
};

/**
 * Decides what each scheduled message operation shows before its request settles, and what it keeps
 * or reverts afterwards.
 */
export class ScheduledMessageStatePolicy {
  private ctx: ScheduledMessageStatePolicyContext;

  constructor(ctx: ScheduledMessageStatePolicyContext) {
    this.ctx = ctx;
  }

  optimistic<K extends ScheduledMessageOperationKind>(
    kind: K,
    params: ScheduledMessageOperationParams[K],
  ): ScheduledMessageOptimisticOutcome {
    const { id } = getScheduledOperationMessage(kind, params);
    if (!id) return {};
    const previous = this.ctx.get(id);

    if (kind === 'schedule') {
      const { localMessage, message, options } =
        params as ScheduledMessageOperationParams['schedule'];
      const user = this.ctx.getUser();
      if (!options?.scheduled_at || !user) return { previous };

      const applied = withLocalMetadata(
        toLocalScheduledMessage({
          cid: this.ctx.getCid(),
          id,
          localMessage,
          message,
          scheduledAt: new Date(options.scheduled_at),
          user,
        }),
        { requestState: 'inFlight' },
      );
      this.ctx.ingest(applied);
      return { applied, previous };
    }

    if (!previous) return {};

    if (kind === 'update') {
      const { localMessage, request } =
        params as ScheduledMessageOperationParams['update'];
      const applied = withLocalMetadata(
        {
          ...previous,
          ...(request.scheduled_at
            ? { scheduled_at: dateToNs(new Date(request.scheduled_at)) }
            : {}),
          message: request.message
            ? toEditedScheduledMessageContent(
                previous.message,
                request.message,
                localMessage?.attachments,
              )
            : previous.message,
        },
        { requestState: 'inFlight' },
      );
      this.ctx.ingest(applied);
      return { applied, previous };
    }

    if (kind === 'cancel' || kind === 'sendNow') {
      const applied = withLocalMetadata(
        {
          ...previous,
          status:
            kind === 'cancel'
              ? SCHEDULED_MESSAGE_STATUS.Canceled
              : SCHEDULED_MESSAGE_STATUS.Sending,
        },
        { requestState: 'inFlight' },
      );
      this.ctx.ingest(applied);
      return { applied, previous };
    }

    return unhandledKind(kind);
  }

  success({
    kind,
    optimistic = {},
    scheduledMessageFromResponse: scheduledMessage,
  }: {
    kind: ScheduledMessageOperationKind;
    optimistic?: ScheduledMessageOptimisticOutcome;
    scheduledMessageFromResponse: LocalScheduledMessage | undefined;
  }) {
    if (!scheduledMessage) {
      // No scheduled message comes back when the server sent it at once.
      if (kind === 'schedule') this.revert(optimistic);
      return;
    }

    if (kind === 'cancel') {
      this.store({ ...scheduledMessage, status: SCHEDULED_MESSAGE_STATUS.Canceled });
      return;
    }

    if (kind === 'update' || kind === 'sendNow') {
      // A late response must not bring back a message sent or canceled meanwhile, in a list or in
      // the offline DB.
      this.ctx.update(scheduledMessage);
      const held = this.ctx.get(scheduledMessage.id);
      if (held) this.ctx.persist(held);
      return;
    }

    if (kind === 'schedule') {
      // If the server stored it under another ID, the pending copy would stay listed next to it.
      if (optimistic.applied?.id !== scheduledMessage.id) {
        this.revert(optimistic);
      }
      this.store(scheduledMessage);
      return;
    }

    return unhandledKind(kind);
  }

  /** Resolves with whether the request waits in the offline queue. */
  async failure({
    error,
    kind,
    optimistic = {},
    scheduledMessageId: id,
  }: {
    error: unknown;
    kind: ScheduledMessageOperationKind;
    optimistic?: ScheduledMessageOptimisticOutcome;
    scheduledMessageId: string | undefined;
  }): Promise<boolean> {
    // A request waiting in the offline queue has not failed: the optimistic state stays.
    if (id && (await this.ctx.isQueued(id, SCHEDULED_PENDING_WHEN_QUEUED[kind]))) {
      const { applied } = optimistic;
      // The offline DB keeps what the queue will send, so it shows after a restart too.
      if (applied && this.ctx.get(applied.id) === applied) {
        this.store(withLocalMetadata(applied, { requestState: 'queued' }));
      }
      return true;
    }

    if (kind === 'schedule' || kind === 'sendNow') {
      this.revert(optimistic);
      return false;
    }

    if (kind === 'update' || kind === 'cancel') {
      if (!id || !isScheduledMessageNotFoundError(error)) {
        this.revert(optimistic);
        return false;
      }

      const stored = this.ctx.get(id);
      if (stored) {
        this.store({ ...stored, status: SCHEDULED_MESSAGE_STATUS.Canceled });
      }
      return false;
    }

    return unhandledKind(kind);
  }

  /** Restores the previous copy or removes the pending one, unless the optimistic copy was replaced. */
  private revert({ applied, previous }: ScheduledMessageOptimisticOutcome) {
    if (!applied || this.ctx.get(applied.id) !== applied) return;

    if (previous) {
      this.store(previous);
    } else {
      // An optimistic copy reaches the offline DB only once its request is queued, and the queue
      // settles a queued schedule itself, so there is no row to delete.
      this.ctx.remove(applied.id);
    }
  }

  /** Shows a copy and stores it in the offline DB. */
  private store(scheduledMessage: LocalScheduledMessage) {
    this.ctx.ingest(scheduledMessage);
    this.ctx.persist(scheduledMessage);
  }
}
