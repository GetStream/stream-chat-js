import { SCHEDULED_MESSAGE_STATUS } from './constants';
import { toLocalScheduledMessage, toScheduledMessageContent } from './composition';
import { isScheduledMessageNotFoundError } from './errors';
import { dateToNs, nowNs } from '../utils/time';
import type { LocalMessage, MessageRequest, UserResponse } from '../types';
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
  get: (id: string) => LocalScheduledMessage | undefined;
  remove: (id: string) => void;
  getCid: () => string;
  /** The author of a message scheduled without a local copy. */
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
      const user = localMessage?.user ?? this.ctx.getUser();
      if (!options?.scheduled_at || !user) return { previous };

      const applied = toLocalScheduledMessage({
        cid: this.ctx.getCid(),
        id,
        localMessage,
        message,
        scheduledAt: new Date(options.scheduled_at),
        user,
      });
      this.ctx.ingest(applied);
      return { applied, previous };
    }

    if (!previous) return {};

    if (kind === 'update') {
      const { localMessage, request } =
        params as ScheduledMessageOperationParams['update'];
      const applied: LocalScheduledMessage = {
        ...previous,
        ...(request.scheduled_at
          ? { scheduled_at: dateToNs(new Date(request.scheduled_at)) }
          : {}),
        message: request.message
          ? {
              ...previous.message,
              ...toScheduledMessageContent(request.message, localMessage?.attachments),
            }
          : previous.message,
        updated_at: nowNs(),
      };
      this.ctx.ingest(applied);
      return { applied, previous };
    }

    if (kind === 'cancel' || kind === 'sendNow') {
      const applied: LocalScheduledMessage = {
        ...previous,
        status:
          kind === 'cancel'
            ? SCHEDULED_MESSAGE_STATUS.Canceled
            : SCHEDULED_MESSAGE_STATUS.Sending,
      };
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
      this.ctx.ingest({ ...scheduledMessage, status: SCHEDULED_MESSAGE_STATUS.Canceled });
      return;
    }

    if (kind === 'schedule' || kind === 'update' || kind === 'sendNow') {
      // If the server stored it under another ID, the pending copy would stay listed next to it.
      if (kind === 'schedule' && optimistic.applied?.id !== scheduledMessage.id) {
        this.revert(optimistic);
      }
      this.ctx.ingest(scheduledMessage);
      return;
    }

    return unhandledKind(kind);
  }

  failure({
    error,
    kind,
    optimistic = {},
    scheduledMessageId: id,
  }: {
    error: unknown;
    kind: ScheduledMessageOperationKind;
    optimistic?: ScheduledMessageOptimisticOutcome;
    scheduledMessageId: string | undefined;
  }) {
    if (kind === 'schedule' || kind === 'sendNow') {
      this.revert(optimistic);
      return;
    }

    if (kind === 'update' || kind === 'cancel') {
      if (!id || !isScheduledMessageNotFoundError(error)) {
        this.revert(optimistic);
        return;
      }

      const stored = this.ctx.get(id);
      if (stored) {
        this.ctx.ingest({ ...stored, status: SCHEDULED_MESSAGE_STATUS.Canceled });
      }
      return;
    }

    return unhandledKind(kind);
  }

  /** Restores the previous copy or removes the pending one, unless the optimistic copy was replaced. */
  private revert({ applied, previous }: ScheduledMessageOptimisticOutcome) {
    if (!applied || this.ctx.get(applied.id) !== applied) return;

    if (previous) {
      this.ctx.ingest(previous);
    } else {
      this.ctx.remove(applied.id);
    }
  }
}
