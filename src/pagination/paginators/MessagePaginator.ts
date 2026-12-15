import type { BasePaginatorConfig, Interval, QueryPagePlacement } from './BasePaginator';
import { isLogicalInterval } from './BasePaginator';
import {
  type MessagePaginatorOptions as BaseMessagePaginatorOptions,
  getMessageCreatedAtTimestamp,
  isBeforeCutoff,
  type JumpToMessageOptions,
  MessageIntervalPaginator,
  type MessageQueryResponse,
  type MessageQueryShape,
} from './MessageIntervalPaginator';
import type { LocalMessage, TimestampNS, UserResponse } from '../../types';
import type { EntityStoreChangeBatch } from '../../entityStore/EntityStore';
import { asTimestampNS, nsToDate } from '../../utils/time';
import { isServerConfirmedMessage, isThreadOnlyReply } from '../../utils';
import { StateStore } from '@stream-io/state-store';

export type {
  JumpToMessageOptions,
  MessageFocusReason,
  MessageFocusSignal,
  MessageFocusSignalState,
  MessagePaginatorFilter,
  MessagePaginatorSort,
  MessagePaginatorState,
  MessageQueryShape,
  PreparedExternalQuery,
  ReconcileNewestMessagesOptions,
} from './MessageIntervalPaginator';
export { MessageIntervalPaginator } from './MessageIntervalPaginator';

/**
 * Whole-collection aggregates, independent of the active pagination interval. `latestMessageAt` is
 * the time of the channel's latest message and orders the channel list
 * (`channel.messagePaginator.latestMessageAt`): the later of
 * {@link MessagePaginatorAggregateState.latestMessage}'s `created_at` and the `last_message_at` of
 * the latest channel or thread response.
 */
export type MessagePaginatorAggregateState = {
  /**
   * The newest message the client holds that counts as the channel's latest, from any loaded
   * interval or from an event. Not necessarily the server's latest message: when the client does
   * not hold that one, {@link MessagePaginator.latestMessageAt} is later than its `created_at` (see
   * {@link MessagePaginator.latestMessage}). For display (latest-message preview, latest-reply
   * avatar). A live reference: it advances to a strictly newer message, is refreshed in place on
   * edit, soft-delete or reaction, and is recomputed when hard-removed. Follows
   * `shouldAdvanceLatestMessage` (skips `error` and `ephemeral` messages and thread-only replies).
   * `null` until one is ingested.
   *
   * It lives outside pagination `state`, which only emits when the active interval is affected: a
   * message landing in the head interval while an older interval is active would go stale there.
   */
  latestMessage: LocalMessage | null;
  /**
   * The `last_message_at` of the latest channel or thread query result (`ChannelResponse` or
   * `ThreadStateResponse`). It comes with the channel or thread data rather than with a message, so
   * the message it refers to may not be loaded. Each query result that carries it replaces it (see
   * {@link MessagePaginator.setQueriedLatestMessageAt}); events never set it, as a new message from
   * an event updates {@link latestMessage} instead. When the newest message is hard-deleted, it
   * moves back to the previous loaded message; a truncation clears it. `null` when the query
   * reported no messages.
   *
   * {@link MessagePaginator.latestMessageAt} is the later of this and {@link latestMessage}'s
   * `created_at`, so it can be later than the message shown as the latest.
   */
  queriedLatestMessageAt: TimestampNS | null;
};

export type MessagePaginatorOptions = BaseMessagePaginatorOptions & {
  /**
   * Where `jumpToTheFirstUnreadMessage()` reads the unread reference from: `'snapshot'`
   * prefers `unreadStateSnapshot`, `'read-state-only'` uses only `channel.state.read[...]`.
   * Defaults to `'snapshot'`.
   */
  unreadReferencePolicy?: 'snapshot' | 'read-state-only';
};

export type UnreadSnapshotState = {
  lastReadAt: TimestampNS | null;
  unreadCount: number;
  /**
   * First unread message ID. Decoupled from `channel.state.read[...]` because apps may mark the
   * channel read on open yet still want UI that jumps to the previously unread location.
   */
  firstUnreadMessageId: string | null;
  /** Last read message ID, a fallback when the first unread is unknown. */
  lastReadMessageId: string | null;
};

/**
 * Set by the owning SDK (the state layer has no viewport): `true` while the user views the latest
 * messages (app foregrounded and newest message on screen). While live, an incoming message does
 * not bump the unread count or snapshot. Defaults to `false`.
 */
export type LiveViewState = {
  isViewingLive: boolean;
};

/**
 * Adds the unread snapshot, the UI-driven live-view signal and "jump to first unread" navigation to
 * {@link MessageIntervalPaginator}.
 */
export class MessagePaginator extends MessageIntervalPaginator {
  protected get holderName() {
    return 'message-paginator';
  }
  private unreadReferencePolicy: 'snapshot' | 'read-state-only';
  /**
   * Unread reference state, independent of `channel.state.read`. Seeded on each first page;
   * consumers may also set it before `markRead`.
   */
  readonly unreadStateSnapshot: StateStore<UnreadSnapshotState>;
  /**
   * The "viewing the latest messages" signal ({@link LiveViewState}), set via {@link setViewingLive}
   * and read by the channel to gate the unread bump on `message.new`.
   */
  readonly liveViewState: StateStore<LiveViewState>;
  /**
   * {@link MessagePaginatorAggregateState}, in a store apart from `state` so `latestMessage` can
   * advance from inside a `state.next` updater (`ingestPage`) and subscribers only see aggregate
   * changes.
   */
  readonly aggregateState: StateStore<MessagePaginatorAggregateState>;

  constructor(
    { unreadReferencePolicy = 'snapshot', ...options }: MessagePaginatorOptions,
    builtInDefaults: Partial<BasePaginatorConfig<LocalMessage, MessageQueryShape>> = {},
  ) {
    super(options, {
      // Coalesce live `state.items` publishes to one per 500ms (leading + trailing). Optimistic
      // (local-user) writes bypass it via `EntityStore.flushSubscribers`. A default, so
      // `stateThrottleMs` options and declarative registrations override it and a re-derivation
      // restores it.
      stateThrottleMs: 500,
      ...builtInDefaults,
    });
    this.unreadReferencePolicy = unreadReferencePolicy;
    this.unreadStateSnapshot = new StateStore<UnreadSnapshotState>({
      lastReadAt: null,
      firstUnreadMessageId: null,
      lastReadMessageId: null,
      unreadCount: 0,
    });
    this.liveViewState = new StateStore<LiveViewState>({
      isViewingLive: false,
    });
    this.aggregateState = new StateStore<MessagePaginatorAggregateState>({
      latestMessage: null,
      queriedLatestMessageAt: null,
    });
  }

  /**
   * The time of the channel's latest message as far as the client knows: the later of
   * {@link latestMessage}'s `created_at` and the `last_message_at` of the latest response (see
   * {@link setQueriedLatestMessageAt}). Later than {@link latestMessage} when the server has newer
   * messages the client does not hold. The channel-list sort key. **Derived** (never stored) so it
   * cannot drift from {@link latestMessage}. A system message that does not move `last_message_at`
   * (see {@link isSkippedSystemMessage}) does not count: the newest loaded message that does is
   * used instead. `null` until a query sets it or a message is ingested.
   */
  get latestMessageAt(): TimestampNS | null {
    return this.latestMessageAtIncluding(this.latestMessageAtSource);
  }

  /** The newest loaded message that moves `last_message_at`, which {@link latestMessageAt} reads. */
  private get latestMessageAtSource(): LocalMessage | null {
    const { latestMessage } = this.aggregateState.getLatestValue();
    return this.isSkippedSystemMessage(latestMessage)
      ? this.recomputeLatestMessage({ counts: this.movesLastMessageAt })
      : latestMessage;
  }

  /**
   * {@link latestMessageAt} as the server knows it (see {@link pageReachesHead}): an unsent latest
   * message carries the device's clock, so the latest server-known message counts in its place.
   */
  private get latestServerMessageAt(): TimestampNS | null {
    const { latestMessage } = this.aggregateState.getLatestValue();
    const isUnsent = !!latestMessage && !isServerConfirmedMessage(latestMessage);
    return this.latestMessageAtIncluding(
      isUnsent || this.isSkippedSystemMessage(latestMessage)
        ? this.recomputeLatestMessage({
            counts: this.movesLastMessageAt,
            serverConfirmedOnly: true,
          })
        : latestMessage,
    );
  }

  /** The later of `message`'s `created_at` and the queried `last_message_at`. */
  private latestMessageAtIncluding(message: LocalMessage | null): TimestampNS | null {
    const { queriedLatestMessageAt } = this.aggregateState.getLatestValue();
    const fromMessage = getMessageCreatedAtTimestamp(message);
    if (fromMessage !== null && queriedLatestMessageAt !== null) {
      return asTimestampNS(Math.max(fromMessage, queriedLatestMessageAt));
    }
    return fromMessage ?? queriedLatestMessageAt;
  }

  /**
   * The newest message the client holds that counts as the channel's latest (see
   * {@link shouldAdvanceLatestMessage}), from any loaded interval or from an event. Not necessarily
   * the server's latest message: {@link latestMessageAt} is later than its `created_at` when the
   * server has newer messages the client does not hold. `null` until a message is ingested (a
   * `last_message_at` from a query sets {@link latestMessageAt} but leaves this `null`).
   * Convenience read of {@link aggregateState}; subscribe to `aggregateState` for reactivity.
   *
   * It differs from {@link anchoredHeadItem}, the newest message of the interval known to reach the
   * server's latest message, in two ways:
   * - It skips messages that do not count: an `error` message can be `anchoredHeadItem` but never
   *   `latestMessage`.
   * - It does not need that interval. A channel opened at its first unread message loads m40–m60
   *   while the server's newest is m95: `latestMessage` is m60, `latestMessageAt` is m95's time and
   *   `anchoredHeadItem` is `undefined`.
   */
  get latestMessage(): LocalMessage | null {
    return this.aggregateState.getLatestValue().latestMessage;
  }

  /**
   * The newest server-confirmed message of the interval that reaches the newest message (see
   * {@link anchoredHeadItems}). Any message the interval holds counts, system messages included, but
   * not an unsent one: its id is local. `undefined` while that interval is not loaded or holds no
   * server-confirmed message.
   *
   * @internal
   */
  get anchoredHeadServerConfirmedItem(): LocalMessage | undefined {
    const head = this.anchoredHeadInterval;
    return head ? this.getServerKnownEdges(head).head : undefined;
  }

  /**
   * Whether `message` counts as the channel's latest message: not shadowed, not an `error` or
   * `ephemeral` message (only the current user sees those, e.g. a failed command or a giphy preview)
   * and, in the main list, not a thread-only reply. A reply list (`parentMessageId` set) holds only
   * thread replies, so the thread-only rule does not apply there.
   */
  protected shouldAdvanceLatestMessage(message: LocalMessage): boolean {
    if (message.shadowed) return false;
    if (message.type === 'error' || message.type === 'ephemeral') return false;
    if (this.parentMessageId) return true;
    return !isThreadOnlyReply(message);
  }

  /**
   * Whether `message` is a main-list system message that, with
   * `skip_last_msg_update_for_system_msgs`, does not move the channel's `last_message_at` on the
   * server. It is still shown as the {@link latestMessage}, but {@link latestMessageAt} skips it.
   */
  private isSkippedSystemMessage(message: LocalMessage | null): boolean {
    return (
      !!message &&
      !this.parentMessageId &&
      message.type === 'system' &&
      !!this.channel.serverConfig?.skip_last_msg_update_for_system_msgs
    );
  }

  /** Whether `message` counts for {@link latestMessageAt}. */
  private movesLastMessageAt = (message: LocalMessage) =>
    this.shouldAdvanceLatestMessage(message) && !this.isSkippedSystemMessage(message);

  /**
   * Advances {@link latestMessage} (and so {@link latestMessageAt}) to `message` when it is newer
   * and {@link shouldAdvanceLatestMessage} permits. Writes {@link aggregateState} only, so it is
   * safe inside a `state.next` updater (`ingestPage`). Returns `true` when the value moved. Public
   * for callers that advance it without an in-interval ingest, e.g. offline pending-message replay.
   */
  trackLatestMessage(message: LocalMessage): boolean {
    const current = this.aggregateState.getLatestValue().latestMessage;
    if (!this.shouldAdvanceLatestMessage(message)) {
      if (current?.id !== message.id) return false;
      this.aggregateState.partialNext({
        latestMessage: this.recomputeLatestMessage({ excludeId: message.id }),
      });
      return true;
    }
    const incoming = getMessageCreatedAtTimestamp(message);
    if (incoming === null) return false;
    // An edit, soft-delete, reaction or quote update re-ingests the current latest (same ID and
    // `created_at`): refresh it in place so `latestMessage` stays live.
    if (current && current.id === message.id) {
      this.aggregateState.partialNext({ latestMessage: message });
      return true;
    }
    // Otherwise only a strictly newer message advances. Compare against the current message's own
    // timestamp, not `latestMessageAt`: a queried `last_message_at` newer than the loaded interval
    // would reject the message.
    const currentTs = current ? getMessageCreatedAtTimestamp(current) : null;
    if (currentTs !== null && incoming <= currentTs) return false;
    this.aggregateState.partialNext({ latestMessage: message });
    return true;
  }

  /**
   * Sets {@link MessagePaginatorAggregateState.queriedLatestMessageAt} from a query result's
   * `last_message_at` (a channel's, or a thread's for a reply list), which {@link latestMessageAt}
   * then takes into account. Each result replaces the previous value, even with an earlier one:
   * the newest message may have been hard-deleted, which no event reports with the new value. A
   * message ingested after the result was produced, such as a new one from an event, still counts,
   * through {@link latestMessage}. `null` clears it (no messages); `undefined` (not in the result)
   * leaves it.
   */
  setQueriedLatestMessageAt(value: TimestampNS | null | undefined) {
    if (value === undefined) return;
    const next = value !== null && Number.isFinite(value) ? value : null;
    if (next === this.aggregateState.getLatestValue().queriedLatestMessageAt) return;
    this.aggregateState.partialNext({ queriedLatestMessageAt: next });
  }

  /**
   * Clears the head mark of the head interval when it is stale (see {@link unmarkHead}). It is stale
   * when its newest message is older than the `last_message_at` the latest query returned (see
   * {@link setQueriedLatestMessageAt}): the channel has newer messages the interval lacks. The
   * interval then stops being the head interval ({@link anchoredHeadItem} becomes `undefined`) and
   * can load newer messages, and a message that then arrives from an event starts a separate head
   * interval instead of joining it across the gap. Messages that exist only locally, such as a
   * failed send, are left out of the comparison: they carry the device's clock.
   *
   * For example, the interval holds m1–m20 and the channel is not watched while m21–m25 are sent. A
   * query returns m25's time: the interval can now load m21–m25, and m26 from an event does not land
   * right after m20.
   *
   * Call it with each response that does not bring the newest messages up to date, before any page
   * the response carries is placed: a page that reaches the newest message marks its own interval as
   * the head. Call it only when no events were arriving before the response and nothing else
   * brings the newest messages: while the channel is watched, a message the interval lacks is still
   * on its way, and a re-watch that places the newest page settles the interval itself.
   */
  unmarkStaleHead() {
    const head = this.anchoredHeadInterval;
    const { queriedLatestMessageAt } = this.aggregateState.getLatestValue();
    if (!head || queriedLatestMessageAt === null) return;
    let headNewestAt: TimestampNS | null = null;
    for (const message of this.intervalToItems(head)) {
      if (!isServerConfirmedMessage(message)) continue;
      const createdAt = getMessageCreatedAtTimestamp(message);
      if (createdAt !== null && (headNewestAt === null || createdAt > headNewestAt))
        headNewestAt = createdAt;
    }
    if (headNewestAt !== null && headNewestAt >= queriedLatestMessageAt) return;
    this.unmarkHead(head);
  }

  /**
   * A page reaches the newest message when its newest message is at or after
   * {@link latestServerMessageAt}, as known before the page is ingested; one older than that is not
   * the newest. That value comes from the latest response (`ChannelResponse` for a channel,
   * `ThreadStateResponse` for a reply list, through {@link setQueriedLatestMessageAt}) and from the
   * messages ingested since, such as new ones from events. `undefined` while it is not known.
   */
  protected override pageReachesHead(page: LocalMessage[]): boolean | undefined {
    const latestServerMessageAt = this.latestServerMessageAt;
    if (latestServerMessageAt === null) return undefined;
    // the page's newest message is at its head edge
    const createdAt = getMessageCreatedAtTimestamp(
      this.getPagePaginationEdges(page).head,
    );
    return createdAt !== null && createdAt >= latestServerMessageAt;
  }

  /**
   * Ingests a single message, from an event or an operation such as a send. A message that starts
   * the newest interval is placed by {@link ingestAsNewestInterval}. Any other goes into the
   * interval it belongs to and the active interval stays active, except for the current user's new
   * send (see {@link isOwnSendWhileOlderIntervalIsActive}): the newest interval holding it is
   * shown, so the user sees what they sent.
   */
  ingestItem(item: LocalMessage): boolean {
    // Only items passing the filter advance the aggregate (`ingestItem` also removes the others).
    if (this.matchesFilter(item)) {
      if (this.isNewNewestMessage(item)) return this.ingestAsNewestInterval(item);
      this.trackLatestMessage(item);
    }
    // judged before ingesting, while the message is not held yet
    const showsNewestInterval = this.isOwnSendWhileOlderIntervalIsActive(item);
    const ingested = super.ingestItem(item);
    const newest = this.anchoredHeadInterval;
    if (ingested && showsNewestInterval && newest?.itemIds.includes(item.id)) {
      this.showIntervalOfOwnSend(newest);
    }
    return ingested;
  }

  /**
   * Whether `message` is the current user's own send (see {@link isOwnSend}) that the paginator
   * does not hold yet, while the newest interval is loaded but another interval is active. A message
   * already held (a retry of a failed send, a replayed send, its server confirmation) is not new.
   */
  private isOwnSendWhileOlderIntervalIsActive(message: LocalMessage): boolean {
    const newest = this.anchoredHeadInterval;
    return (
      !!newest &&
      !this.isActiveInterval(newest) &&
      !this.getItem(message.id) &&
      this.isOwnSend(message)
    );
  }

  /**
   * Shows the interval holding the current user's own send. The send decides the interval shown, so
   * it claims the active interval as a jump does: a page a query claimed earlier is then only
   * stored.
   */
  private showIntervalOfOwnSend(interval: Interval) {
    this.claimActiveInterval();
    this.showLoadedInterval(interval);
  }

  /**
   * A message the paginator does not hold yet, at or after {@link latestMessageAt} (as known before
   * it arrives), while no loaded interval reaches the newest message. It is then the newest message,
   * so it starts the newest interval, as a page holding it would (see {@link pageReachesHead}). In a
   * channel whose newest page was loaded empty, with no newest message time known, any message is
   * the newest.
   */
  private isNewNewestMessage(message: LocalMessage): boolean {
    if (this.anchoredHeadItem !== undefined || this.getItem(message.id)) return false;
    const latestMessageAt = this.latestMessageAt;
    if (latestMessageAt === null) {
      return this.items?.length === 0 && !this.hasMoreHead;
    }
    const createdAt = getMessageCreatedAtTimestamp(message);
    return createdAt !== null && createdAt >= latestMessageAt;
  }

  /**
   * The logical-head items (ingested one by one, usually from events, rather than as part of a
   * page) not older than `queriedLatestMessageAt`, the `last_message_at` of the latest channel or
   * thread response; all of them when no response has set it. They were ingested after that
   * response, one after another, so nothing is missing between them. Items older than that, such as
   * a message arriving out of order, are left out.
   */
  private get logicalHeadItemsSinceQueriedLatestMessageAt(): LocalMessage[] {
    const { queriedLatestMessageAt } = this.aggregateState.getLatestValue();
    return this.logicalHeadItems.filter((item) => {
      const createdAt = getMessageCreatedAtTimestamp(item);
      return (
        queriedLatestMessageAt === null ||
        (createdAt !== null && createdAt >= queriedLatestMessageAt)
      );
    });
  }

  /**
   * Starts the newest interval with `message`, together with the
   * {@link logicalHeadItemsSinceQueriedLatestMessageAt} ingested before it. It can load older
   * messages unless none are left to load (see {@link hasNoMessagesBeforeLiveMessages}). It becomes
   * the active interval when no interval was active, when the logical head it takes items from was,
   * or when `message` is the current user's own send (see {@link isOwnSend}), as every own send
   * shows the newest interval (see {@link ingestItem}).
   */
  private ingestAsNewestInterval(message: LocalMessage): boolean {
    const liveHead = this.liveHeadLogical;
    const interval = this.ingestPage({
      page: [...this.logicalHeadItemsSinceQueriedLatestMessageAt, message],
      isHead: true,
      isTail: this.hasNoMessagesBeforeLiveMessages,
      setActive: false,
    });
    if (!interval) return false;

    if (this.isOwnSend(message)) {
      this.showIntervalOfOwnSend(interval);
    } else if (
      !this._activeIntervalId ||
      (!!liveHead && this.isActiveInterval(liveHead))
    ) {
      this.showLoadedInterval(interval);
    }
    return true;
  }

  /**
   * Whether no message older than the live messages is left to load: no interval of queried messages
   * is loaded and the list reports no older messages, as after a newest page that came back empty.
   * A list never queried, or one holding an interval (a jumped-to one, or one whose head mark was
   * cleared), has older messages to load.
   */
  private get hasNoMessagesBeforeLiveMessages(): boolean {
    return (
      this.hasMoreTail === false &&
      this.itemIntervals.every((interval) => isLogicalInterval(interval))
    );
  }

  /**
   * Whether `message` is one the current user is sending from this device: status `sending` and
   * authored by the client's user. The same user's message from another device arrives
   * server-confirmed and is not one.
   */
  private isOwnSend(message: LocalMessage): boolean {
    return message.status === 'sending' && this.isOwnMessage(message);
  }

  /** Whether the client's user wrote `message`; never for a paginator without a client. */
  private isOwnMessage(message: LocalMessage): boolean {
    const userId = this.channel.getClient?.()?.userId;
    return !!userId && message.user?.id === userId;
  }

  ingestPage(
    params: Parameters<MessageIntervalPaginator['ingestPage']>[0],
  ): Interval | null {
    const interval = super.ingestPage(params);
    if (params.page?.length) {
      for (const item of params.page) this.trackLatestMessage(item);
    }
    return interval;
  }

  onEntitiesChanged(batch: EntityStoreChangeBatch) {
    super.onEntitiesChanged(batch);
    const { latestMessage } = this.aggregateState.getLatestValue();
    if (!latestMessage || !batch.changedIds.has(latestMessage.id)) return;
    const stored = this.getItem(latestMessage.id);
    if (!stored) return;
    this.aggregateState.partialNext({
      latestMessage: this.shouldAdvanceLatestMessage(stored)
        ? stored
        : this.recomputeLatestMessage({ excludeId: stored.id }),
    });
  }

  reflectUserUpdate(user: UserResponse) {
    super.reflectUserUpdate(user);
    const { latestMessage } = this.aggregateState.getLatestValue();
    if (latestMessage?.user?.id !== user.id) return;
    this.aggregateState.partialNext({ latestMessage: { ...latestMessage, user } });
  }

  removeItem(
    params: Parameters<MessageIntervalPaginator['removeItem']>[0],
  ): ReturnType<MessageIntervalPaginator['removeItem']> {
    const removedId =
      params.id ?? (params.item ? this.getItemId(params.item) : undefined);
    const { latestMessage, queriedLatestMessageAt } =
      this.aggregateState.getLatestValue();
    const wasLatest = !!removedId && latestMessage?.id === removedId;
    // A skipped system message can be the latest without moving `last_message_at`, so the message
    // that did can be another one.
    const latestMessageAtSource = removedId ? this.latestMessageAtSource : null;
    const wasLatestMessageAtSource =
      !!removedId && latestMessageAtSource?.id === removedId;
    const result = super.removeItem(params);
    if (!wasLatest && !wasLatestMessageAtSource) return result;
    // A tracked message was hard-removed; fall back to the newest still-loaded message that counts,
    // which `trackLatestMessage` cannot do (it only advances).
    const previousAt = wasLatestMessageAtSource
      ? getMessageCreatedAtTimestamp(
          this.recomputeLatestMessage({ counts: this.movesLastMessageAt }),
        )
      : null;
    const removedAt = getMessageCreatedAtTimestamp(latestMessageAtSource);
    const isQueriedFromRemovedMessage =
      wasLatestMessageAtSource &&
      queriedLatestMessageAt !== null &&
      removedAt !== null &&
      queriedLatestMessageAt <= removedAt;
    // The server moves `last_message_at` back to the previous message without sending it, so the
    // queried value takes the previous loaded message's time. With none loaded the new value is
    // unknown, and it stays.
    this.aggregateState.partialNext({
      latestMessage: wasLatest ? this.recomputeLatestMessage() : latestMessage,
      queriedLatestMessageAt:
        isQueriedFromRemovedMessage && previousAt !== null
          ? previousAt
          : queriedLatestMessageAt,
    });
    return result;
  }

  /**
   * See {@link MessageIntervalPaginator.truncate}. Also moves {@link latestMessage} back to the newest
   * message left, and clears {@link MessagePaginatorAggregateState.queriedLatestMessageAt} when it falls
   * before the cutoff, as the server moves the channel's `last_message_at` on a truncation.
   *
   * `keepsQueriedLatestMessageAt` keeps it instead, for a cutoff that hides messages from this user
   * only (a cleared history): the channel's `last_message_at`, the channel-list sort key, is unchanged.
   */
  truncate(
    params: Parameters<MessageIntervalPaginator['truncate']>[0] & {
      keepsQueriedLatestMessageAt?: boolean;
    },
  ) {
    super.truncate(params);
    const { latestMessage, queriedLatestMessageAt } =
      this.aggregateState.getLatestValue();
    const isTruncated = (timestamp: TimestampNS | null) =>
      isBeforeCutoff(timestamp, params);
    const isLatestMessageTruncated = isTruncated(
      getMessageCreatedAtTimestamp(latestMessage),
    );
    const isQueriedLatestMessageAtTruncated =
      !params.keepsQueriedLatestMessageAt && isTruncated(queriedLatestMessageAt);
    if (!isLatestMessageTruncated && !isQueriedLatestMessageAtTruncated) return;
    this.aggregateState.partialNext({
      latestMessage: isLatestMessageTruncated
        ? this.recomputeLatestMessage()
        : latestMessage,
      queriedLatestMessageAt: isQueriedLatestMessageAtTruncated
        ? null
        : queriedLatestMessageAt,
    });
  }

  /**
   * Keeps the unread snapshot for the messages that remain after `removed` were taken out of the
   * list: an ID pointing at a removed message is cleared, and the count loses the removed messages
   * it counted (newer than `lastReadAt` and counted as unread by the channel's rule, soft-deleted
   * ones aside, as for the own unread count).
   */
  forgetInUnreadSnapshot(removed: LocalMessage[]) {
    if (!removed.length) return;
    const { firstUnreadMessageId, lastReadAt, lastReadMessageId, unreadCount } =
      this.unreadStateSnapshot.getLatestValue();
    const removedIds = new Set(removed.map(({ id }) => id));
    const removedUnread =
      lastReadAt == null
        ? 0
        : removed.filter(
            (message) =>
              message.type !== 'deleted' &&
              message.created_at > lastReadAt &&
              this.channel._countMessageAsUnread(message),
          ).length;
    this.setUnreadSnapshot({
      firstUnreadMessageId:
        firstUnreadMessageId && removedIds.has(firstUnreadMessageId)
          ? null
          : firstUnreadMessageId,
      lastReadMessageId:
        lastReadMessageId && removedIds.has(lastReadMessageId) ? null : lastReadMessageId,
      unreadCount: Math.max(0, unreadCount - removedUnread),
    });
  }

  /**
   * The still-loaded message with the greatest `created_at` that `counts` (by default
   * {@link shouldAdvanceLatestMessage}), from the interval that reaches the newest message and the
   * {@link logicalHeadItemsSinceQueriedLatestMessageAt}. An interval reached by a jump is not
   * searched, nor an out-of-order older message: neither is the channel's previous message. Used to
   * recompute the tracked latest after the current one is removed or stops counting;
   * `serverConfirmedOnly` skips unsent messages and `excludeId` skips that message. `null` when
   * nothing loaded qualifies. It compares timestamps rather than positions, so it holds for any
   * `itemOrder` / `requestSort`.
   */
  private recomputeLatestMessage({
    counts = (message) => this.shouldAdvanceLatestMessage(message),
    excludeId,
    serverConfirmedOnly = false,
  }: {
    counts?: (message: LocalMessage) => boolean;
    excludeId?: string;
    serverConfirmedOnly?: boolean;
  } = {}): LocalMessage | null {
    let latest: LocalMessage | null = null;
    let latestTimestamp = -Infinity;
    for (const item of [
      ...this.anchoredHeadItems,
      ...this.logicalHeadItemsSinceQueriedLatestMessageAt,
    ]) {
      if (item.id === excludeId || !counts(item)) continue;
      if (serverConfirmedOnly && !isServerConfirmedMessage(item)) continue;
      const timestamp = getMessageCreatedAtTimestamp(item);
      if (timestamp === null || timestamp <= latestTimestamp) continue;
      latest = item;
      latestTimestamp = timestamp;
    }
    return latest;
  }

  /**
   * (Re)seeds the unread snapshot from the own read state. Runs once a first page and the rest of
   * its response are in (the paginator's own first-page queries, `watch()` and the channel-list
   * hydrate, when these place one), and the SDK calls it again when a channel is reopened from a
   * cached paginator (no first-page query), so the separator, unread count and jump target follow
   * the current read boundary.
   *
   * `firstUnreadMessageId` is reset to `null`: it holds only an explicit mark-unread
   * (`notification.mark_unread`), and a computed value would suppress auto-mark-read.
   */
  seedUnreadSnapshot = () => {
    // The query awaits the network before this runs: the channel may be pending disposal by then,
    // and `getClient()` throws.
    if (this.channel.pendingDisposal) return;
    const ownUserId = this.channel.getClient().user?.id;
    const ownReadState = ownUserId ? this.channel.state.read[ownUserId] : undefined;
    if (!ownReadState) return;
    this.setUnreadSnapshot({
      firstUnreadMessageId: null,
      lastReadAt: ownReadState.last_read ?? null,
      lastReadMessageId: ownReadState.last_read_message_id ?? null,
      unreadCount: ownReadState.unread_messages ?? 0,
    });
  };

  /**
   * Applies the rest of the response, then takes the unread snapshot after a first-page query, from
   * the read state the response brought. A viewed channel is marked read right after it opens, so
   * the snapshot keeps the unread state from before, for unread UI indicators.
   */
  protected override applyQueryResponseRest(
    response: MessageQueryResponse,
    placeParams: QueryPagePlacement<MessageQueryShape>,
  ) {
    super.applyQueryResponseRest(response, placeParams);
    if (placeParams.isFirstPage) this.seedUnreadSnapshot();
  }

  /**
   * Jumps to the unread reference message. It does not rely on `channel.state.read` alone, since
   * apps may mark a channel read on open yet keep "jump to unread" UI alive from the snapshot.
   *
   * Resolution order:
   * 1. an explicit first-unread ID (snapshot or read state): jump to it;
   * 2. the last-read timestamp: infer the first unread message from the loaded interval, or from a
   *    `created_at_around` query when the interval does not straddle the boundary, and jump to it;
   * 3. the last-read ID, when no timestamp is known.
   *
   * The inference is not written to the snapshot: `firstUnreadMessageId` is reserved for an explicit
   * mark-unread (it would suppress auto-mark-read).
   */
  jumpToTheFirstUnreadMessage = async (options?: JumpToMessageOptions) => {
    const ownUserId = this.channel.getClient().user?.id;
    if (!ownUserId) return false;

    const unreadSnapshot =
      this.unreadReferencePolicy === 'snapshot'
        ? this.unreadStateSnapshot.getLatestValue()
        : { firstUnreadMessageId: null, lastReadAt: null, lastReadMessageId: null };
    const firstUnreadFromSnapshot = unreadSnapshot.firstUnreadMessageId;
    const lastReadAtFromSnapshot = unreadSnapshot.lastReadAt;
    const lastReadIdFromSnapshot = unreadSnapshot.lastReadMessageId;

    const ownReadState = this.channel.state.read[ownUserId];
    const firstUnreadFromReadState = ownReadState?.first_unread_message_id ?? null;
    const lastReadAtFromReadState = ownReadState?.last_read ?? null;
    const lastReadIdFromReadState = ownReadState?.last_read_message_id ?? null;

    const firstUnreadMessageId = firstUnreadFromSnapshot ?? firstUnreadFromReadState;
    if (firstUnreadMessageId) {
      return await this.jumpToMessage(firstUnreadMessageId, {
        ...options,
        focusReason: 'jump-to-first-unread',
      });
    }

    const lastReadMessageId = lastReadIdFromSnapshot ?? lastReadIdFromReadState;
    // The snapshot timestamp wins over the read state's: the snapshot is the frozen boundary the
    // "N new" banner renders from, while mark-read on open advances the read state to ~now, so a
    // banner tap would infer nothing unread and jump to the latest message.
    const lastReadAt = lastReadAtFromSnapshot ?? lastReadAtFromReadState;

    const lastReadBoundary =
      lastReadAt != null && Number.isFinite(lastReadAt) ? lastReadAt : null;

    if (lastReadBoundary !== null) {
      let {
        firstUnreadMessageId: inferredFirstUnreadMessageId,
        lastReadMessageId: inferredLastReadMessageId,
      } = this.resolveUnreadBoundaryIdsByTimestamp({
        lastReadAt: lastReadBoundary,
        messages: this.state.getLatestValue().items ?? [],
      });

      if (!inferredLastReadMessageId) {
        const checkWasStateResetDuringQuery = this.makeStateResetWatcher();
        const result = await this.executeQuery({
          claimsActiveInterval: true,
          queryShape: {
            // `created_at_around` is a request field and still takes a `Date`.
            created_at_around: nsToDate(lastReadBoundary),
            limit: options?.pageSize ?? this.pageSize,
          },
          updateState: false,
        });
        // a later claim decides the active interval, and the page stays stored
        if (result?.isSuperseded) return false;
        // a reset ignored the query: not a failed jump
        if (checkWasStateResetDuringQuery()) return false;
        if (result) {
          ({
            firstUnreadMessageId: inferredFirstUnreadMessageId,
            lastReadMessageId: inferredLastReadMessageId,
          } = this.resolveUnreadBoundaryIdsByTimestamp({
            lastReadAt: lastReadBoundary,
            messages: result.stateCandidate.items ?? [],
          }));
        }
      }

      const targetMessageId =
        inferredFirstUnreadMessageId ?? inferredLastReadMessageId ?? lastReadMessageId;
      if (targetMessageId) {
        return await this.jumpToMessage(targetMessageId, {
          ...options,
          focusReason: 'jump-to-first-unread',
        });
      }
    }

    if (lastReadMessageId) {
      return await this.jumpToMessage(lastReadMessageId, {
        ...options,
        focusReason: 'jump-to-first-unread',
      });
    }

    return false;
  };

  setUnreadSnapshot = (next: Partial<UnreadSnapshotState>): UnreadSnapshotState => {
    this.unreadStateSnapshot.partialNext(next);
    return this.unreadStateSnapshot.getLatestValue();
  };

  get isViewingLive(): boolean {
    return this.liveViewState.getLatestValue().isViewingLive;
  }

  /**
   * Sets the live-view signal ({@link LiveViewState}). Not reset by `clearStateAndCache`: it is an
   * external input owned by the SDK.
   */
  setViewingLive = (isViewingLive: boolean) => {
    if (this.isViewingLive === isViewingLive) return;
    this.liveViewState.next({ isViewingLive });
  };

  clearUnreadSnapshot = () => {
    this.unreadStateSnapshot.next({
      firstUnreadMessageId: null,
      lastReadMessageId: null,
      lastReadAt: null,
      unreadCount: 0,
    });
  };

  clearStateAndCache() {
    super.clearStateAndCache();
    this.clearUnreadSnapshot();
    this.aggregateState.next({ latestMessage: null, queriedLatestMessageAt: null });
  }
}
