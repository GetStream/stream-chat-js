import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { getClientWithUser } from '../test-utils/getClient';
import { generateChannel } from '../test-utils/generateChannel';
import { generateMsg } from '../test-utils/generateMessage';
import { generateThreadResponse } from '../test-utils/generateThreadResponse';
import {
  type APIError,
  Channel,
  type ChannelOwnCapability,
  type CustomMarkReadRequestFn,
  Event,
  formatMessage,
  MarkDeliveredResponse,
  MarkReadResponse,
  type ChannelMemberResponse,
  StreamAPIError,
  StreamChat,
  StreamResponse,
  Thread,
} from '../../../src';
import type { AxiosResponse } from 'axios';
import { stubServerConfig } from '../test-utils/stubServerConfig';
import { convertDateToTimestamp } from '../test-utils/time';

const channelType = 'messaging';
const channelId = 'channelId';
const ownUser = {
  id: 'me',
  privacy_settings: { delivery_receipts: { enabled: true } },
};

const otherUser = {
  id: 'otherUser',
};
const mkMsg = (id: string, at: string | number | Date) =>
  ({ id, created_at: convertDateToTimestamp(new Date(at)) }) as any;

// The delivery reporter takes the newest message from `channel.messagePaginator.latestMessage`,
// which ingesting a page advances, so tests seed the paginator's newest window instead of assigning
// `channel.state.latestMessages`.
const setLatest = (channel: Channel, msgs: ReturnType<typeof mkMsg>[]) => {
  channel.messagePaginator.clearStateAndCache();
  if (msgs.length) {
    channel.messagePaginator.ingestPage({
      page: msgs,
      isHead: true,
      isTail: true,
      setActive: true,
    });
  }
};

// An initialized channel the user is a member of, as a channel query leaves it: the response
// carries the user's membership.
const initializeAsMember = (target: Channel) => {
  target.initialized = true;
  target.state.membership = {
    user: ownUser,
    user_id: ownUser.id,
  } as ChannelMemberResponse;
};

describe('MessageDeliveryReporter', () => {
  let client: StreamChat;
  let channel: Channel;

  beforeEach(async () => {
    vi.useFakeTimers();
    client = getClientWithUser(ownUser);
    // Rebuild privacy_settings on each run — `client.user` is the shared `ownUser` reference, so a
    // fresh object keeps tests isolated (e.g. read_receipts set in one test can't leak into others).
    (client as any).user.privacy_settings = { delivery_receipts: { enabled: undefined } };

    channel = client.channelManager.ensure({ type: channelType, id: channelId });
    initializeAsMember(channel);
    client.channelServerConfigs[channel.cid] = {
      created_at: '',
      delivery_events: true,
      read_events: false,
      reminders: false,
      updated_at: '',
    };
  });

  afterEach(() => {
    vi.runOnlyPendingTimers();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('makes the newest message of the page a jump loads the delivery candidate', async () => {
    const at = (minute: number) => new Date(Date.UTC(2020, 0, 1, 0, minute));
    const msg = (minute: number) =>
      generateMsg({
        cid: channel.cid,
        date: at(minute),
        id: `m${minute}`,
        user: otherUser,
      });
    // an older window is loaded, not the newest messages
    channel.messagePaginator.ingestPage({
      page: [msg(1), msg(2)].map(formatMessage),
      setActive: true,
    });
    vi.spyOn(channel, 'getOrCreate').mockResolvedValue(
      generateChannel({
        channel: {
          id: channelId,
          last_message_at: convertDateToTimestamp(at(9)),
          type: channelType,
        },
        config: { delivery_events: true } as never,
        messages: [msg(8), msg(9)],
        // the user has read up to m1
        read: [
          {
            last_read: convertDateToTimestamp(at(1)),
            unread_messages: 3,
            user: ownUser,
          },
        ],
      }) as never,
    );

    // the paginator places the page, then the channel applies the rest of the response
    await channel.messagePaginator.jumpToMessage('m9');

    // @ts-expect-error accessing protected property deliveryReportCandidates
    expect(client.messageDeliveryReporter.deliveryReportCandidates.get(channel.cid)).toBe(
      'm9',
    );
  });

  it('announces delivery after the buffer window', async () => {
    const markDeliveredSpy = vi
      .spyOn(client, 'markDelivered')
      .mockResolvedValue({ ok: true } as any);

    // last_read < latest message
    setLatest(channel, [mkMsg('m1', '2025-01-01T10:00:00Z')]);
    (channel.state as any).read['me'] = {
      last_read: convertDateToTimestamp(new Date('2025-01-01T09:00:00Z')),
    };

    client.syncDeliveredCandidates([channel]);
    expect(markDeliveredSpy).not.toHaveBeenCalled();

    // throttle window (MessageDeliveryReporter uses 1000ms)
    vi.advanceTimersByTime(1000);
    // trailing request is not triggered as there are no delivery candidates to report
    expect(markDeliveredSpy).toHaveBeenCalledTimes(1);
    expect(markDeliveredSpy).toHaveBeenCalledWith({
      latest_delivered_messages: [
        {
          cid: channel.cid,
          id: 'm1',
        },
      ],
    });
  });

  it('announces a message received live while only an older window is loaded', async () => {
    const markDeliveredSpy = vi
      .spyOn(client, 'markDelivered')
      .mockResolvedValue({ ok: true } as any);

    channel.messagePaginator.clearStateAndCache();
    // a window reached by a jump, older than anything unread
    channel.messagePaginator.ingestPage({
      page: [mkMsg('old', '2025-01-01T08:00:00Z')],
      setActive: true,
    });
    // received live while the reader sits in that window
    channel.messagePaginator.ingestItem({
      ...mkMsg('live', '2025-01-01T10:00:00Z'),
      cid: channel.cid,
    });
    (channel.state as any).read['me'] = {
      last_read: convertDateToTimestamp(new Date('2025-01-01T09:00:00Z')),
    };

    client.syncDeliveredCandidates([channel]);
    vi.advanceTimersByTime(1000);

    expect(markDeliveredSpy).toHaveBeenCalledWith({
      latest_delivered_messages: [{ cid: channel.cid, id: 'live' }],
    });
  });

  it('announces at max 100 candidates per request', async () => {
    const markDeliveredSpy = vi
      .spyOn(client, 'markDelivered')
      .mockResolvedValue({ ok: true } as any);

    // last_read < latest message
    const channels = Array.from({ length: 110 }, (_, i) => {
      const channel = client.channelManager.ensure({
        type: channelType,
        id: i.toString(),
      });
      initializeAsMember(channel);
      setLatest(channel, [mkMsg('m1', '2025-01-01T10:00:00Z')]);
      (channel.state as any).read['me'] = {
        last_read: convertDateToTimestamp(new Date('2025-01-01T09:00:00Z')),
      };
      return channel;
    });
    channels.forEach((ch) => {
      client.channelServerConfigs[ch.cid] = {
        created_at: '',
        delivery_events: true,
        read_events: false,
        reminders: false,
        updated_at: '',
      };
    });

    client.syncDeliveredCandidates(channels);
    vi.advanceTimersByTime(1000);
    // trailing request is not triggered as there are no delivery candidates to report
    expect(markDeliveredSpy).toHaveBeenCalledTimes(1);
    expect(markDeliveredSpy.mock.calls[0][0].latest_delivered_messages.length).toBe(100);
    // @ts-expect-error accessing protected property deliveryReportCandidates
    expect(client.messageDeliveryReporter.deliveryReportCandidates.size).toBe(10);
    expect(
      // @ts-expect-error accessing protected property deliveryReportCandidates
      Array.from(client.messageDeliveryReporter.deliveryReportCandidates.keys()),
    ).toEqual(channels.slice(100).map((channel) => channel.cid));

    await Promise.resolve();
    vi.advanceTimersByTime(1000);
    expect(markDeliveredSpy).toHaveBeenCalledTimes(2);
    expect(markDeliveredSpy.mock.calls[1][0].latest_delivered_messages.length).toBe(10);
    // @ts-expect-error accessing protected property deliveryReportCandidates
    expect(client.messageDeliveryReporter.deliveryReportCandidates.size).toBe(0);
  });

  it('does nothing when delivery receipts are disabled', async () => {
    (client as any).user.privacy_settings.delivery_receipts.enabled = false;
    const markDeliveredSpy = vi
      .spyOn(client, 'markDelivered')
      .mockResolvedValue({ ok: true } as any);

    setLatest(channel, [mkMsg('m1', '2025-01-01T10:00:00Z')]);
    (channel.state as any).read['me'] = {
      last_read: convertDateToTimestamp(new Date('2025-01-01T09:00:00Z')),
    };

    client.syncDeliveredCandidates([channel]);
    vi.advanceTimersByTime(1000);

    expect(markDeliveredSpy).not.toHaveBeenCalled();
  });

  it('does nothing when delievry events are disabled in channel config', async () => {
    // Through the store, not by mutating `channelServerConfigs`: the flag is reconciled into
    // `channel.config.deliveryEvents` by the channel's own derivation, and the store write is what
    // triggers it. A direct mutation changes the raw record and nothing else.
    stubServerConfig(channel, {
      created_at: '',
      delivery_events: false,
      read_events: false,
      reminders: false,
      updated_at: '',
    });
    const markDeliveredSpy = vi
      .spyOn(client, 'markDelivered')
      .mockResolvedValue({ ok: true } as any);

    setLatest(channel, [mkMsg('m1', '2025-01-01T10:00:00Z')]);
    (channel.state as any).read['me'] = {
      last_read: convertDateToTimestamp(new Date('2025-01-01T09:00:00Z')),
    };

    client.syncDeliveredCandidates([channel]);
    vi.advanceTimersByTime(1000);

    expect(markDeliveredSpy).not.toHaveBeenCalled();
  });

  it('does not report if latest message is older than last_delivered_at in read state', async () => {
    const markDeliveredSpy = vi
      .spyOn(client, 'markDelivered')
      .mockResolvedValue({ ok: true } as any);

    setLatest(channel, [mkMsg('m1', '2025-01-01T10:00:00Z')]);
    (channel.state as any).read['me'] = {
      last_read: convertDateToTimestamp(new Date('2025-01-01T09:00:00Z')),
      last_delivered_at: convertDateToTimestamp(new Date('2025-01-01T11:00:00Z')),
    };

    client.syncDeliveredCandidates([channel]);

    vi.advanceTimersByTime(1000);
    expect(markDeliveredSpy).not.toHaveBeenCalled();
  });

  it('does not report delivery for threads (unsupported; branch early-returns)', () => {
    const markDeliveredSpy = vi
      .spyOn(client, 'markDelivered')
      .mockResolvedValue({ ok: true } as any);

    const parent = mkMsg('parent', '2025-01-01T10:00:00Z');
    const channelResponse = generateChannel({
      channel: { id: 'thread-channel', members: [] },
    }).channel;
    const thread = new Thread({
      client,
      threadData: generateThreadResponse(channelResponse, parent),
    });
    initializeAsMember(thread.channel);
    // Grant delivery permission so we exercise the thread branch of
    // `getNextDeliveryReportCandidate`, not the earlier permission gate.
    client.channelServerConfigs[thread.channel.cid] = {
      created_at: '',
      delivery_events: true,
      read_events: false,
      reminders: false,
      updated_at: '',
    };
    // Seed the thread's head window with a newest reply that — on a channel — would be reported as a
    // delivery candidate (see the channel tests above).
    thread.messagePaginator.ingestPage({
      page: [mkMsg('t1', '2025-01-01T11:00:00Z')],
      isHead: true,
      isTail: true,
      setActive: true,
    });

    client.messageDeliveryReporter.syncDeliveredCandidates([thread]);
    vi.advanceTimersByTime(1000);

    // Thread delivery reporting is not yet supported: the thread branch returns before producing a
    // candidate, so nothing is announced. (When enabled, it reads the thread's newest reply,
    // `messagePaginator.latestMessage`, mirroring the channel branch.)
    expect(markDeliveredSpy).not.toHaveBeenCalled();
  });

  it('coalesces multiple announceDeliveryBuffered calls into a single request', async () => {
    const markDeliveredSpy = vi
      .spyOn(client, 'markDelivered')
      .mockResolvedValue({} as any);

    setLatest(channel, [mkMsg('m1', 1000)]);
    (channel.state as any).read['me'] = {
      last_read: convertDateToTimestamp(new Date(0)),
    };

    client.syncDeliveredCandidates([channel]);

    client.messageDeliveryReporter.announceDeliveryBuffered();
    client.messageDeliveryReporter.announceDeliveryBuffered();
    client.messageDeliveryReporter.announceDeliveryBuffered();

    vi.advanceTimersByTime(1000);
    expect(markDeliveredSpy).toHaveBeenCalledTimes(1);
  });

  it('updates the candidate to the newest message before the throttle fires', async () => {
    const markDeliveredSpy = vi
      .spyOn(client, 'markDelivered')
      .mockResolvedValue({} as any);

    (channel.state as any).read['me'] = {
      last_read: convertDateToTimestamp(new Date('2025-01-01T09:00:00Z')),
    };
    setLatest(channel, [mkMsg('m1', '2025-01-01T10:00:00Z')]);

    client.syncDeliveredCandidates([channel]);

    // newer message arrives before throttle fires
    setLatest(channel, [
      mkMsg('m1', '2025-01-01T10:00:00Z'),
      mkMsg('m2', '2025-01-01T10:05:00Z'),
    ]);
    client.syncDeliveredCandidates([channel]);

    vi.advanceTimersByTime(1000);

    expect(markDeliveredSpy).toHaveBeenCalledWith({
      latest_delivered_messages: [
        {
          cid: channel.cid,
          id: 'm2',
        },
      ],
    });
  });

  it('does not start a second request while one is in-flight; queues new candidate for after', async () => {
    // first call stays in-flight until we resolve it
    let resolveFirstMarkDelivered!: (
      value:
        | StreamResponse<MarkDeliveredResponse>
        | PromiseLike<StreamResponse<MarkDeliveredResponse> | undefined>
        | undefined,
    ) => void;
    const markDeliveredSpy = vi
      .spyOn(client, 'markDelivered')
      .mockImplementationOnce(() => new Promise((r) => (resolveFirstMarkDelivered = r)))
      .mockResolvedValueOnce({ ok: true } as any); // second request

    const ch1 = client.channelManager.ensure({ type: 'messaging', id: 'ch1' });
    initializeAsMember(ch1);
    (ch1.state as any).read['me'] = { last_read: convertDateToTimestamp(new Date(0)) };
    setLatest(ch1, [mkMsg('m1', 1000)]);

    const ch2 = client.channelManager.ensure({ type: 'messaging', id: 'ch2' });
    initializeAsMember(ch2);

    client.channelServerConfigs[ch1.cid] = {
      created_at: '',
      delivery_events: true,
      read_events: false,
      reminders: false,
      updated_at: '',
    };

    client.channelServerConfigs[ch2.cid] = {
      created_at: '',
      delivery_events: true,
      read_events: false,
      reminders: false,
      updated_at: '',
    };
    client.syncDeliveredCandidates([ch1]);
    vi.advanceTimersByTime(1000);

    expect(markDeliveredSpy).toHaveBeenCalledTimes(1);
    expect(markDeliveredSpy).toHaveBeenCalledWith({
      latest_delivered_messages: [
        {
          cid: 'messaging:ch1',
          id: 'm1',
        },
      ],
    });

    // While request is in-flight, a new candidate (different channel) arrives.
    (ch2.state as any).read['me'] = { last_read: convertDateToTimestamp(new Date(0)) };
    setLatest(ch2, [mkMsg('n1', 2000)]);
    client.syncDeliveredCandidates([ch2]);

    // Trying to announce during in-flight should be a no-op for sending
    vi.advanceTimersByTime(1000);
    expect(markDeliveredSpy).toHaveBeenCalledTimes(1);

    // Settle the first request
    resolveFirstMarkDelivered({ ok: true } as any);
    await Promise.resolve();

    // Now announce again; the queued candidate should be sent
    client.messageDeliveryReporter.announceDeliveryBuffered();
    vi.advanceTimersByTime(1000);

    expect(markDeliveredSpy).toHaveBeenCalledTimes(2);
    expect(markDeliveredSpy).toHaveBeenCalledWith({
      latest_delivered_messages: [
        {
          cid: 'messaging:ch2',
          id: 'n1',
        },
      ],
    });
  });

  // Read receipt privacy is enforced by the backend, which stops broadcasting the read to other
  // users but still advances the caller's own last_read. Skipping the request client-side left the
  // channel permanently unread for those users.
  it('sends the read request when the user disabled read receipts', async () => {
    (client as any).user.privacy_settings = { read_receipts: { enabled: false } };
    const response = { event: {} } as any;
    const markReadSpy = vi.spyOn(channel, 'markRead').mockResolvedValue(response);

    const result = await channel.markReadViaReporter();

    expect(markReadSpy).toHaveBeenCalledTimes(1);
    expect(result).toBe(response);
  });

  it('sends the thread read request when the user disabled read receipts', async () => {
    (client as any).user.privacy_settings = { read_receipts: { enabled: false } };
    const response = { event: {} } as any;
    const markReadSpy = vi.spyOn(channel, 'markRead').mockResolvedValue(response);
    const thread = new Thread({
      client,
      threadData: generateThreadResponse(
        { type: channelType, id: channelId, cid: channel.cid },
        mkMsg('parent', 1000),
      ),
    });

    const result = await client.messageDeliveryReporter.markRead(thread);

    expect(markReadSpy).toHaveBeenCalledWith({ thread_id: thread.id });
    expect(result).toBe(response);
  });

  it('removes the pending delivery candidate upon channel.markReadViaReporter', async () => {
    const markDeliveredSpy = vi
      .spyOn(client, 'markDelivered')
      .mockResolvedValue({} as any);
    vi.spyOn(channel, 'markRead').mockResolvedValue({} as any);

    (channel.state as any).read['me'] = {
      last_read: convertDateToTimestamp(new Date(0)),
    };
    setLatest(channel, [mkMsg('m1', 1000)]);

    client.syncDeliveredCandidates([channel]);

    await channel.markReadViaReporter();

    vi.advanceTimersByTime(1000);
    expect(markDeliveredSpy).not.toHaveBeenCalled();
  });

  describe('channel with read events disabled', () => {
    let localChannel: Channel;

    const enableLocalUnreadCount = () =>
      localChannel.configState.partialNext({
        readEvents: { ...localChannel.config.readEvents, localUnreadCountEnabled: true },
      });

    beforeEach(() => {
      // The server config has to be in place before the channel is built - it is folded into the
      // channel's own configuration at construction, not consulted per call.
      client.channelServerConfigs[`${channelType}:noReadEvents`] = {
        created_at: '',
        delivery_events: true,
        read_events: false,
        reminders: false,
        updated_at: '',
      };
      localChannel = client.channelManager.ensure({
        type: channelType,
        id: 'noReadEvents',
      });
      initializeAsMember(localChannel);
    });

    it('clears the unread count without a request when unread is counted locally', async () => {
      enableLocalUnreadCount();
      const markReadSpy = vi.spyOn(localChannel, 'markRead');
      client.dispatchEvent({
        cid: localChannel.cid,
        message: { ...mkMsg('m1', 1000), user: otherUser },
        type: 'message.new',
        user: otherUser,
      } as any);
      // Without the opt-in the channel would not have counted this at all.
      expect(localChannel.countUnread()).toBe(1);

      await expect(localChannel.markReadViaReporter()).resolves.toBeNull();

      expect(markReadSpy).not.toHaveBeenCalled();
      expect(localChannel.countUnread()).toBe(0);
    });

    it('sends no request when no local unread count was configured', async () => {
      const markReadSpy = vi.spyOn(localChannel, 'markRead').mockResolvedValue({} as any);

      await expect(localChannel.markReadViaReporter()).resolves.toBeNull();

      expect(markReadSpy).not.toHaveBeenCalled();
    });

    it('sends no thread request and leaves the local count alone, since a thread read is not the channel read', async () => {
      enableLocalUnreadCount();
      const markReadSpy = vi.spyOn(localChannel, 'markRead').mockResolvedValue({} as any);
      const markReadLocallySpy = vi.spyOn(localChannel, 'markReadLocally');
      const thread = new Thread({
        client,
        threadData: generateThreadResponse(
          { type: channelType, id: 'noReadEvents', cid: localChannel.cid },
          mkMsg('parent', 1000),
        ),
      });

      await expect(client.messageDeliveryReporter.markRead(thread)).resolves.toBeNull();

      expect(markReadLocallySpy).not.toHaveBeenCalled();
      expect(markReadSpy).not.toHaveBeenCalled();
    });

    it('calls no custom markReadRequest handler and still resets the local count', async () => {
      enableLocalUnreadCount();
      const markReadLocallySpy = vi.spyOn(localChannel, 'markReadLocally');
      const handler = vi.fn(async () => ({ event: {} }) as any);
      localChannel.configState.partialNext({
        requestHandlers: { markReadRequest: handler },
      });

      await expect(localChannel.markReadViaReporter()).resolves.toBeNull();

      expect(handler).not.toHaveBeenCalled();
      expect(markReadLocallySpy).toHaveBeenCalledTimes(1);
    });
  });

  describe('user without the mark-read capability (e.g. a non-member)', () => {
    let nonMemberChannel: Channel;

    beforeEach(() => {
      client.channelServerConfigs[`${channelType}:nonMember`] = {
        created_at: '',
        delivery_events: true,
        read_events: true,
        reminders: false,
        updated_at: '',
      };
      nonMemberChannel = client.channelManager.ensure({
        type: channelType,
        id: 'nonMember',
      });
      nonMemberChannel.initialized = true;
      // The server grants `read-events` to everyone in a channel type with read events on, and
      // `mark-read` only to active members.
      nonMemberChannel.data = {
        ...nonMemberChannel.data,
        own_capabilities: ['read-events'],
      };
    });

    it('sends no channel request', async () => {
      const markReadSpy = vi
        .spyOn(nonMemberChannel, 'markRead')
        .mockResolvedValue({} as any);

      expect(nonMemberChannel.readEventsEnabled).toBe(true);
      await expect(nonMemberChannel.markReadViaReporter()).resolves.toBeNull();

      expect(markReadSpy).not.toHaveBeenCalled();
    });

    it('sends no thread request', async () => {
      const markReadSpy = vi
        .spyOn(nonMemberChannel, 'markRead')
        .mockResolvedValue({} as any);
      const thread = new Thread({
        client,
        threadData: generateThreadResponse(
          { type: channelType, id: 'nonMember', cid: nonMemberChannel.cid },
          mkMsg('parent', 1000),
        ),
      });

      await expect(client.messageDeliveryReporter.markRead(thread)).resolves.toBeNull();

      expect(markReadSpy).not.toHaveBeenCalled();
    });

    it('calls no custom markReadRequest handler for the channel', async () => {
      const handler = vi.fn(async () => ({ event: {} }) as any);
      nonMemberChannel.configState.partialNext({
        requestHandlers: { markReadRequest: handler },
      });

      await expect(nonMemberChannel.markReadViaReporter()).resolves.toBeNull();

      expect(handler).not.toHaveBeenCalled();
    });

    it('calls no custom markReadRequest handler for a thread', async () => {
      const handler = vi.fn(async () => ({ event: {} }) as any);
      const thread = new Thread({
        client,
        threadData: generateThreadResponse(
          { type: channelType, id: 'nonMember', cid: nonMemberChannel.cid },
          mkMsg('parent', 1000),
        ),
      });
      thread.configState.partialNext({ requestHandlers: { markReadRequest: handler } });

      await expect(client.messageDeliveryReporter.markRead(thread)).resolves.toBeNull();

      expect(handler).not.toHaveBeenCalled();
    });

    it('calls the custom markReadRequest handler once the user has mark-read', async () => {
      nonMemberChannel.data = {
        ...nonMemberChannel.data,
        own_capabilities: ['read-events', 'mark-read' as ChannelOwnCapability],
      };
      const response = { event: {} } as any;
      const handler = vi.fn(async () => response);
      nonMemberChannel.configState.partialNext({
        requestHandlers: { markReadRequest: handler },
      });

      await expect(nonMemberChannel.markReadViaReporter()).resolves.toBe(response);

      expect(handler).toHaveBeenCalledWith({ channel: nonMemberChannel, options: {} });
    });

    it('marks read once the user has mark-read', async () => {
      nonMemberChannel.data = {
        ...nonMemberChannel.data,
        // `mark-read` is not in the generated `ChannelOwnCapability` union yet.
        own_capabilities: ['read-events', 'mark-read' as ChannelOwnCapability],
      };
      const response = { event: {} } as any;
      const markReadSpy = vi
        .spyOn(nonMemberChannel, 'markRead')
        .mockResolvedValue(response);

      await expect(nonMemberChannel.markReadViaReporter()).resolves.toBe(response);

      expect(markReadSpy).toHaveBeenCalledTimes(1);
    });

    it('marks a thread read once the user has mark-read', async () => {
      nonMemberChannel.data = {
        ...nonMemberChannel.data,
        own_capabilities: ['read-events', 'mark-read' as ChannelOwnCapability],
      };
      const response = { event: {} } as any;
      const markReadSpy = vi
        .spyOn(nonMemberChannel, 'markRead')
        .mockResolvedValue(response);
      const thread = new Thread({
        client,
        threadData: generateThreadResponse(
          { type: channelType, id: 'nonMember', cid: nonMemberChannel.cid },
          mkMsg('parent', 1000),
        ),
      });

      await expect(client.messageDeliveryReporter.markRead(thread)).resolves.toBe(
        response,
      );

      expect(markReadSpy).toHaveBeenCalledWith({ thread_id: thread.id });
    });
  });

  // `CustomMarkReadRequestFn` returns `Promise<Partial<StreamResponse<MarkReadResponse>> | null>`.
  // The `Partial<>` is what lets a handler delegate straight to `channel.markRead` — that resolves
  // to `StreamResponse<MarkReadResponse>` whose `event` is optional, so a stricter
  // `{ event: MarkReadResponseEvent }` return type would reject the delegation at compile time.
  describe('custom markReadRequest handler', () => {
    const markReadEvent = {
      channel_id: channelId,
      channel_type: channelType,
      cid: `${channelType}:${channelId}`,
      created_at: convertDateToTimestamp(new Date()),
      type: 'message.read',
    };

    it('accepts a handler that delegates straight to channel.markRead', async () => {
      const response = {
        duration: '0.1ms',
        event: markReadEvent,
      } as StreamResponse<MarkReadResponse>;
      const markReadSpy = vi.spyOn(channel, 'markRead').mockResolvedValue(response);

      const markReadRequest: CustomMarkReadRequestFn = ({ channel, options }) =>
        channel.markRead(options);
      const handler = vi.fn(markReadRequest);
      channel.configState.partialNext({ requestHandlers: { markReadRequest: handler } });

      const result = await channel.markReadViaReporter({ thread_id: 'threadId' });

      expect(handler).toHaveBeenCalledWith({
        channel,
        options: { thread_id: 'threadId' },
      });
      expect(markReadSpy).toHaveBeenCalledWith({ thread_id: 'threadId' });
      expect(result).toBe(response);
    });

    it('accepts a handler that returns only an event, without a duration', async () => {
      const markReadSpy = vi.spyOn(channel, 'markRead');
      const handler = vi.fn(async () => ({ event: markReadEvent }));
      channel.configState.partialNext({ requestHandlers: { markReadRequest: handler } });

      const result = await channel.markReadViaReporter();

      expect(handler).toHaveBeenCalled();
      // the handler replaces the request entirely — the SDK must not also issue one
      expect(markReadSpy).not.toHaveBeenCalled();
      expect(result).toEqual({ event: markReadEvent });
    });

    it('normalizes a nullish handler result to null', async () => {
      const handler = vi.fn(async () => undefined);
      channel.configState.partialNext({ requestHandlers: { markReadRequest: handler } });

      await expect(channel.markReadViaReporter()).resolves.toBeNull();
    });
  });

  const receiveMessages = (count: number, startId = 0) => {
    // last_read < latest message
    const channels = Array.from({ length: count }, (_, i) => {
      const channel = client.channelManager.ensure({
        type: channelType,
        id: (i + startId).toString(),
      });
      initializeAsMember(channel);
      setLatest(channel, [mkMsg('m1', '2025-01-01T10:00:00Z')]);
      (channel.state as any).read['me'] = {
        last_read: convertDateToTimestamp(new Date('2025-01-01T09:00:00Z')),
      };
      return channel;
    });
    channels.forEach((ch) => {
      client.channelServerConfigs[ch.cid] = {
        created_at: '',
        delivery_events: true,
        read_events: false,
        reminders: false,
        updated_at: '',
      };
    });
    client.syncDeliveredCandidates(channels);
    return channels;
  };

  const retryableError = new StreamAPIError<APIError>('X', {
    code: -1,
    response: {} as AxiosResponse,
    status: 400,
  });

  const notRetryableError = new StreamAPIError<APIError>('X', {
    code: 2,
    response: {} as AxiosResponse,
    status: 400,
  });

  it('re-queues failed markChannelsDelivered request payloads', async () => {
    const markDeliveredSpy = vi.spyOn(client, 'markDelivered');

    markDeliveredSpy.mockRejectedValue(retryableError);
    const channels1 = receiveMessages(110);
    // @ts-expect-error accessing protected property deliveryReportCandidates
    expect(client.messageDeliveryReporter.deliveryReportCandidates.size).toBe(110);
    // @ts-expect-error accessing protected property nextDeliveryReportCandidates
    expect(client.messageDeliveryReporter.nextDeliveryReportCandidates.size).toBe(0);

    // =======================================================//
    // trigger mark delivered request that will fail
    vi.advanceTimersByTime(1000);
    await Promise.resolve();
    expect(markDeliveredSpy).toHaveBeenCalledTimes(1);
    // all the candidates have been returned back to deliveryReportCandidates
    // @ts-expect-error accessing protected property deliveryReportCandidates
    expect(client.messageDeliveryReporter.deliveryReportCandidates.size).toBe(110);
    // @ts-expect-error accessing protected property nextDeliveryReportCandidates
    expect(client.messageDeliveryReporter.nextDeliveryReportCandidates.size).toBe(0);

    // =======================================================//
    // retry - start mark delivered request that will again fail
    vi.advanceTimersByTime(2000);
    // receive new channels during the request
    const channels2 = receiveMessages(110, channels1.length);

    // the first 100 retried channels are in a sendBuffer - local scope
    // @ts-expect-error accessing protected property deliveryReportCandidates
    expect(client.messageDeliveryReporter.deliveryReportCandidates.size).toBe(10);
    expect(
      // @ts-expect-error accessing protected property deliveryReportCandidates
      Array.from(client.messageDeliveryReporter.deliveryReportCandidates.keys()),
    ).toEqual(channels1.slice(100).map((channel) => channel.cid));

    // newly arrived channels2 present in nextDeliveryReportCandidates
    // @ts-expect-error accessing protected property nextDeliveryReportCandidates
    expect(client.messageDeliveryReporter.nextDeliveryReportCandidates.size).toBe(110);
    expect(
      // @ts-expect-error accessing protected property deliveryReportCandidates
      Array.from(client.messageDeliveryReporter.nextDeliveryReportCandidates.keys()),
    ).toEqual(channels2.slice(0).map((channel) => channel.cid));

    // finish mark delivered request
    await Promise.resolve();
    expect(markDeliveredSpy).toHaveBeenCalledTimes(2);
    // all the candidates together now
    // @ts-expect-error accessing protected property deliveryReportCandidates
    expect(client.messageDeliveryReporter.deliveryReportCandidates.size).toBe(220);
    expect(
      // @ts-expect-error accessing protected property deliveryReportCandidates
      Array.from(client.messageDeliveryReporter.deliveryReportCandidates.keys()),
    ).toEqual([
      ...channels1.slice(0).map((channel) => channel.cid),
      ...channels2.slice(0).map((channel) => channel.cid),
    ]);

    // @ts-expect-error accessing protected property nextDeliveryReportCandidates
    expect(client.messageDeliveryReporter.nextDeliveryReportCandidates.size).toBe(0);

    // =======================================================//
    // retry - start mark delivered request that will again fail
    vi.advanceTimersByTime(4000);

    // the first 100 retried channels are in a sendBuffer - local scope
    // @ts-expect-error accessing protected property deliveryReportCandidates
    expect(client.messageDeliveryReporter.deliveryReportCandidates.size).toBe(120);
    expect(
      // @ts-expect-error accessing protected property deliveryReportCandidates
      Array.from(client.messageDeliveryReporter.deliveryReportCandidates.keys()),
    ).toEqual([
      ...channels1.slice(100).map((channel) => channel.cid),
      ...channels2.slice(0).map((channel) => channel.cid),
    ]);

    // newly arrived channels2 present in nextDeliveryReportCandidates
    // @ts-expect-error accessing protected property nextDeliveryReportCandidates
    expect(client.messageDeliveryReporter.nextDeliveryReportCandidates.size).toBe(0);

    // finish mark delivered request
    await Promise.resolve();
    // all the candidates together now
    // @ts-expect-error accessing protected property deliveryReportCandidates
    expect(client.messageDeliveryReporter.deliveryReportCandidates.size).toBe(220);
    expect(
      // @ts-expect-error accessing protected property deliveryReportCandidates
      Array.from(client.messageDeliveryReporter.deliveryReportCandidates.keys()),
    ).toEqual([
      ...channels1.slice(0).map((channel) => channel.cid),
      ...channels2.slice(0).map((channel) => channel.cid),
    ]);

    // @ts-expect-error accessing protected property nextDeliveryReportCandidates
    expect(client.messageDeliveryReporter.nextDeliveryReportCandidates.size).toBe(0);

    vi.advanceTimersByTime(8000);
    // finish mark delivered request
    await Promise.resolve();
    expect(markDeliveredSpy).toHaveBeenCalledTimes(4);

    // success resets the interval
    markDeliveredSpy.mockResolvedValueOnce({ ok: true } as any);
    // the timeout does not increase anymore from the fourth failed retry
    vi.advanceTimersByTime(8000);
    // finish mark delivered request
    await Promise.resolve();
    expect(markDeliveredSpy).toHaveBeenCalledTimes(5);

    // after the previous success we are back to the base timeout
    vi.advanceTimersByTime(1000);
    // finish mark delivered request
    await Promise.resolve();
    expect(markDeliveredSpy).toHaveBeenCalledTimes(6);

    // @ts-expect-error accessing protected property deliveryReportCandidates
    expect(client.messageDeliveryReporter.deliveryReportCandidates.size).toBe(120);
    expect(
      // @ts-expect-error accessing protected property deliveryReportCandidates
      Array.from(client.messageDeliveryReporter.deliveryReportCandidates.keys()),
    ).toEqual([
      ...channels1.slice(100).map((channel) => channel.cid),
      ...channels2.slice(0).map((channel) => channel.cid),
    ]);

    // @ts-expect-error accessing protected property nextDeliveryReportCandidates
    expect(client.messageDeliveryReporter.nextDeliveryReportCandidates.size).toBe(0);
  });

  it('non retryable error does not schedule retry', async () => {
    const markDeliveredSpy = vi.spyOn(client, 'markDelivered');

    markDeliveredSpy.mockRejectedValue(notRetryableError);
    const channels1 = receiveMessages(110);
    // @ts-expect-error accessing protected property deliveryReportCandidates
    expect(client.messageDeliveryReporter.deliveryReportCandidates.size).toBe(110);
    // @ts-expect-error accessing protected property nextDeliveryReportCandidates
    expect(client.messageDeliveryReporter.nextDeliveryReportCandidates.size).toBe(0);

    // =======================================================//
    // trigger mark delivered request that will fail
    vi.advanceTimersByTime(1000);
    await Promise.resolve();
    expect(markDeliveredSpy).toHaveBeenCalledTimes(1);

    // will not retry
    vi.advanceTimersByTime(2000);
    await Promise.resolve();
    expect(markDeliveredSpy).toHaveBeenCalledTimes(1);
  });

  it('does not remove the pending delivery candidate after failed markRead request', async () => {
    const markDeliveredSpy = vi.spyOn(client, 'markDelivered');
    vi.spyOn(channel, 'markRead').mockRejectedValue({} as any);

    (channel.state as any).read['me'] = {
      last_read: convertDateToTimestamp(new Date(0)),
    };
    setLatest(channel, [mkMsg('m1', 1000)]);

    client.syncDeliveredCandidates([channel]);

    try {
      await channel.markRead();
    } catch (error) {}

    vi.advanceTimersByTime(1000);
    expect(markDeliveredSpy).toHaveBeenCalledWith({
      latest_delivered_messages: [
        {
          cid: channel.cid,
          id: 'm1',
        },
      ],
    });
  });

  it('swallows rejections from the throttled (auto) markRead so they do not leak as unhandled rejections', async () => {
    // Reproduces the fire-and-forget path: an active thread/channel auto-marks-read via
    // `throttledMarkRead`, but `channel.markRead` rejects (e.g. read events disabled). The throttled
    // wrapper must absorb it — otherwise it surfaces as an unhandled rejection and fails the run.
    const markReadSpy = vi
      .spyOn(channel, 'markRead')
      .mockRejectedValue(new Error('Read events are disabled for this application'));

    expect(() => client.messageDeliveryReporter.throttledMarkRead(channel)).not.toThrow();

    // Let the rejected markRead settle; the `.catch` in the throttled wrapper absorbs it.
    // (1000ms === the reporter's MARK_AS_READ_THROTTLE_TIMEOUT.)
    await vi.advanceTimersByTimeAsync(1000);
    expect(markReadSpy).toHaveBeenCalledTimes(1);
  });

  it('handles message.new via channel event: schedules and sends delivered for newest', async () => {
    const markDeliveredSpy = vi
      .spyOn(client, 'markDelivered')
      .mockResolvedValue({} as any);

    (channel.state as any).read['me'] = {
      last_read: convertDateToTimestamp(new Date(0)),
    };
    setLatest(channel, []);

    // simulate incoming message.new event
    const ev: Event = {
      type: 'message.new',
      created_at: convertDateToTimestamp(new Date('2025-01-01T10:00:00Z')),
      user: otherUser,
      // cid must match the paginator filter so message.new ingests into an interval
      message: { ...mkMsg('m1', '2025-01-01T10:00:00Z'), cid: channel.cid } as any,
    };

    channel._handleChannelEvent(ev);

    vi.advanceTimersByTime(1000);

    expect(markDeliveredSpy).toHaveBeenCalledTimes(1);
    expect(markDeliveredSpy).toHaveBeenCalledWith({
      latest_delivered_messages: [
        {
          cid: channel.cid,
          id: 'm1',
        },
      ],
    });
  });

  it('prevents tracking own new messages', async () => {
    const markDeliveredSpy = vi
      .spyOn(client, 'markDelivered')
      .mockResolvedValue({} as any);

    (channel.state as any).read['me'] = {
      last_read: convertDateToTimestamp(new Date(0)),
    };
    setLatest(channel, []);

    // simulate incoming message.new event
    const ev: Event = {
      type: 'message.new',
      created_at: convertDateToTimestamp(new Date('2025-01-01T10:00:00Z')),
      user: ownUser,
      message: mkMsg('m1', '2025-01-01T10:00:00Z') as any,
    };

    channel._handleChannelEvent(ev);

    vi.advanceTimersByTime(1000);

    expect(markDeliveredSpy).not.toHaveBeenCalled();
  });

  it('syncs delivery candidates upon own message.read event and prevents reporting delivery', async () => {
    const markDeliveredSpy = vi
      .spyOn(client, 'markDelivered')
      .mockResolvedValue({} as any);

    (channel.state as any).read['me'] = {
      last_read: convertDateToTimestamp(new Date(0)),
    };
    setLatest(channel, [mkMsg('m1', '2025-01-01T10:00:00Z')]);

    client.syncDeliveredCandidates([channel]);

    const ev: Event = {
      type: 'message.read',
      created_at: convertDateToTimestamp(new Date('2025-01-01T10:00:00Z')),
      last_read_message_id: 'm1',
      message: mkMsg('m1', '2025-01-01T10:00:00Z') as any,
      user: ownUser,
    };

    channel._handleChannelEvent(ev);

    vi.advanceTimersByTime(1000);

    expect(markDeliveredSpy).not.toHaveBeenCalled();
  });

  it('does not sync delivery candidates upon other user message.read event and reports delivery', async () => {
    const markDeliveredSpy = vi
      .spyOn(client, 'markDelivered')
      .mockResolvedValue({} as any);

    (channel.state as any).read['me'] = {
      last_read: convertDateToTimestamp(new Date(0)),
    };
    setLatest(channel, [mkMsg('m1', '2025-01-01T10:00:00Z')]);

    client.syncDeliveredCandidates([channel]);

    const ev: Event = {
      type: 'message.read',
      created_at: convertDateToTimestamp(new Date('2025-01-01T10:00:00Z')),
      last_read_message_id: 'm1',
      message: mkMsg('m1', '2025-01-01T10:00:00Z') as any,
      user: otherUser,
    };

    channel._handleChannelEvent(ev);

    vi.advanceTimersByTime(1000);

    expect(markDeliveredSpy).toHaveBeenCalledTimes(1);
    expect(markDeliveredSpy).toHaveBeenCalledWith({
      latest_delivered_messages: [
        {
          cid: channel.cid,
          id: 'm1',
        },
      ],
    });
  });

  it('throttles markRead (leading + trailing: fires immediately, then once more on the trailing edge)', async () => {
    const spy = vi.spyOn(channel, 'markRead').mockResolvedValue({} as any);

    // burst
    client.messageDeliveryReporter.throttledMarkRead(channel);
    client.messageDeliveryReporter.throttledMarkRead(channel);
    client.messageDeliveryReporter.throttledMarkRead(channel);

    expect(spy).toHaveBeenCalledTimes(1); // leading edge fires immediately
    vi.advanceTimersByTime(1000);
    expect(spy).toHaveBeenCalledTimes(2); // trailing edge coalesces the remaining calls into one more
  });

  it('marks read immediately on a single throttledMarkRead call (leading edge)', async () => {
    const spy = vi.spyOn(channel, 'markRead').mockResolvedValue({} as any);

    // A single call is the common case (e.g. scrolling to the bottom once). With `leading: true` it
    // fires immediately on the leading edge — no delay — and a lone call schedules no extra trailing
    // invocation. (The lone-call-drop regression for `leading: false` is covered by the `throttle`
    // unit tests in utils.test.ts.)
    client.messageDeliveryReporter.throttledMarkRead(channel);

    expect(spy).toHaveBeenCalledTimes(1); // leading edge fires immediately
    vi.advanceTimersByTime(1000);
    expect(spy).toHaveBeenCalledTimes(1); // no extra trailing for a solitary call
  });

  describe('throttles each collection separately', () => {
    const markedCollections = (spy: { mock: { calls: unknown[][] } }) =>
      spy.mock.calls.map(([collection]) => collection);

    it('marks a thread read when its channel is marked inside the same window', () => {
      const reporter = client.messageDeliveryReporter;
      const spy = vi.spyOn(reporter, 'markRead').mockResolvedValue(null);
      const thread = new Thread({
        client,
        threadData: generateThreadResponse(
          { type: channelType, id: channelId, cid: channel.cid },
          mkMsg('parent', 1000),
        ),
      });

      reporter.throttledMarkRead(channel);
      reporter.throttledMarkRead(thread);
      reporter.throttledMarkRead(channel);
      vi.advanceTimersByTime(1000);

      expect(markedCollections(spy)).toEqual([channel, thread, channel]);
    });

    it('marks another channel read when the first is marked again inside the same window', () => {
      const reporter = client.messageDeliveryReporter;
      const spy = vi.spyOn(reporter, 'markRead').mockResolvedValue(null);
      const otherChannel = client.channelManager.ensure({
        type: channelType,
        id: 'other-channel',
      });

      reporter.throttledMarkRead(channel);
      reporter.throttledMarkRead(otherChannel);
      reporter.throttledMarkRead(channel);
      vi.advanceTimersByTime(1000);

      expect(markedCollections(spy)).toEqual([channel, otherChannel, channel]);
    });

    it('still throttles repeated calls for one collection', () => {
      const reporter = client.messageDeliveryReporter;
      const spy = vi.spyOn(reporter, 'markRead').mockResolvedValue(null);
      const otherChannel = client.channelManager.ensure({
        type: channelType,
        id: 'other-channel',
      });

      reporter.throttledMarkRead(channel);
      reporter.throttledMarkRead(otherChannel);
      reporter.throttledMarkRead(channel);
      reporter.throttledMarkRead(channel);

      expect(markedCollections(spy)).toEqual([channel, otherChannel]);
      vi.advanceTimersByTime(1000);
      expect(markedCollections(spy)).toEqual([channel, otherChannel, channel]);
    });
  });

  // The server answers mark-delivered from a user with no active membership in the channel with a
  // 200 that stores nothing, so no delivery report goes out for them. Mark-read follows the
  // `mark-read` capability instead, which the server grants only to active members.
  describe('user without an active membership', () => {
    const makeThread = () =>
      new Thread({
        client,
        threadData: generateThreadResponse(
          { type: channelType, id: channelId, cid: channel.cid },
          mkMsg('parent', 1000),
        ),
      });

    const spyOnMarkRead = () =>
      vi.spyOn(channel, 'markRead').mockResolvedValue({} as any);

    // What the server sends a user without `mark-read`: `read-events` only.
    const withoutMarkRead = () => {
      channel.data = { ...channel.data, own_capabilities: ['read-events'] };
    };

    const ensureMemberOrNot = (id: string, isMember: boolean) => {
      client.channelServerConfigs[`${channelType}:${id}`] = {
        created_at: '',
        delivery_events: true,
        read_events: true,
        reminders: false,
        updated_at: '',
      };
      const ensured = client.channelManager.ensure({ type: channelType, id });
      if (isMember) initializeAsMember(ensured);
      else ensured.initialized = true;
      (ensured.state as any).read['me'] = {
        last_read: convertDateToTimestamp(new Date(0)),
      };
      setLatest(ensured, [mkMsg(`${id}-m1`, 1000)]);
      return ensured;
    };

    describe('sends no read request without the mark-read capability', () => {
      it('for an anonymous user', async () => {
        // What `client.connectAnonymousUser()` sets up: an anonymous user has no membership.
        await client.tokenManager.setTokenOrProvider('', { anon: true, id: 'me' });
        channel.state.membership = {} as ChannelMemberResponse;
        withoutMarkRead();
        const markReadSpy = spyOnMarkRead();

        expect(client.anonymous).toBe(true);
        expect(channel.readEventsEnabled).toBe(true);
        await expect(channel.markReadViaReporter()).resolves.toBeNull();

        expect(markReadSpy).not.toHaveBeenCalled();
      });

      it('for a signed-in user who is not a member', async () => {
        channel.state.membership = {} as ChannelMemberResponse;
        withoutMarkRead();
        const markReadSpy = spyOnMarkRead();

        expect(client.anonymous).toBe(false);
        await expect(channel.markReadViaReporter()).resolves.toBeNull();

        expect(markReadSpy).not.toHaveBeenCalled();
      });

      it('for a user who rejected the invite', async () => {
        channel.state.membership = {
          invite_rejected_at: convertDateToTimestamp(new Date(1000)),
          invited: true,
          user: ownUser,
          user_id: ownUser.id,
        } as ChannelMemberResponse;
        withoutMarkRead();
        const markReadSpy = spyOnMarkRead();

        await expect(channel.markReadViaReporter()).resolves.toBeNull();

        expect(markReadSpy).not.toHaveBeenCalled();
      });

      it('for a thread of a channel the user is not a member of', async () => {
        channel.state.membership = {} as ChannelMemberResponse;
        withoutMarkRead();
        const markReadSpy = spyOnMarkRead();

        await expect(
          client.messageDeliveryReporter.markRead(makeThread()),
        ).resolves.toBeNull();

        expect(markReadSpy).not.toHaveBeenCalled();
      });

      it('from the throttled mark-read', async () => {
        channel.state.membership = {} as ChannelMemberResponse;
        withoutMarkRead();
        const markReadSpy = spyOnMarkRead();

        client.messageDeliveryReporter.throttledMarkRead(channel);
        await vi.advanceTimersByTimeAsync(1000);

        expect(markReadSpy).not.toHaveBeenCalled();
      });

      it('through a registered markReadRequest handler', async () => {
        channel.state.membership = {} as ChannelMemberResponse;
        withoutMarkRead();
        const handler = vi.fn(async () => ({ event: {} }) as any);
        channel.configState.partialNext({
          requestHandlers: { markReadRequest: handler },
        });

        await expect(channel.markReadViaReporter()).resolves.toBeNull();

        expect(handler).not.toHaveBeenCalled();
      });
    });

    it('reports delivery only for the channels the user is a member of', async () => {
      const markDeliveredSpy = vi
        .spyOn(client, 'markDelivered')
        .mockResolvedValue({} as any);
      const memberChannel = ensureMemberOrNot('member', true);
      const nonMemberChannel = ensureMemberOrNot('nonMember', false);

      client.syncDeliveredCandidates([memberChannel, nonMemberChannel]);
      await vi.advanceTimersByTimeAsync(1100);

      expect(markDeliveredSpy).toHaveBeenCalledTimes(1);
      expect(markDeliveredSpy).toHaveBeenCalledWith({
        latest_delivered_messages: [{ cid: memberChannel.cid, id: 'member-m1' }],
      });
    });

    it('reports no delivery for a user who rejected the invite', async () => {
      const markDeliveredSpy = vi
        .spyOn(client, 'markDelivered')
        .mockResolvedValue({} as any);
      const rejectedChannel = ensureMemberOrNot('rejected', true);
      rejectedChannel.state.membership = {
        ...rejectedChannel.state.membership,
        invite_rejected_at: convertDateToTimestamp(new Date(500)),
        invited: true,
      };

      client.syncDeliveredCandidates([rejectedChannel]);
      await vi.advanceTimersByTimeAsync(1100);

      expect(markDeliveredSpy).not.toHaveBeenCalled();
    });

    it('drops a buffered delivery candidate once the user is no longer a member', async () => {
      const markDeliveredSpy = vi
        .spyOn(client, 'markDelivered')
        .mockResolvedValue({} as any);
      const leftChannel = ensureMemberOrNot('left', true);
      client.syncDeliveredCandidates([leftChannel]);

      leftChannel.state.membership = {} as ChannelMemberResponse;
      client.syncDeliveredCandidates([leftChannel]);
      await vi.advanceTimersByTimeAsync(1100);

      expect(markDeliveredSpy).not.toHaveBeenCalled();
    });

    it('still reports delivery for a channel not initialized yet', async () => {
      const markDeliveredSpy = vi
        .spyOn(client, 'markDelivered')
        .mockResolvedValue({} as any);
      const pendingChannel = ensureMemberOrNot('pending', false);
      pendingChannel.initialized = false;

      client.syncDeliveredCandidates([pendingChannel]);
      await vi.advanceTimersByTimeAsync(1100);

      expect(markDeliveredSpy).toHaveBeenCalledWith({
        latest_delivered_messages: [{ cid: pendingChannel.cid, id: 'pending-m1' }],
      });
    });

    it('counts a membership that carries only user_id as a member', async () => {
      const markDeliveredSpy = vi
        .spyOn(client, 'markDelivered')
        .mockResolvedValue({} as any);
      const userIdOnlyChannel = ensureMemberOrNot('userIdOnly', false);
      userIdOnlyChannel.state.membership = {
        user_id: ownUser.id,
      } as ChannelMemberResponse;

      client.syncDeliveredCandidates([userIdOnlyChannel]);
      await vi.advanceTimersByTimeAsync(1100);

      expect(markDeliveredSpy).toHaveBeenCalledWith({
        latest_delivered_messages: [{ cid: userIdOnlyChannel.cid, id: 'userIdOnly-m1' }],
      });
    });

    it('sends no mark-delivered request for an anonymous user', async () => {
      await client.tokenManager.setTokenOrProvider('', { anon: true, id: 'me' });
      channel.state.membership = {} as ChannelMemberResponse;
      const markDeliveredSpy = vi
        .spyOn(client, 'markDelivered')
        .mockResolvedValue({} as any);
      vi.spyOn(channel, 'markRead').mockResolvedValue({} as any);
      setLatest(channel, [mkMsg('m0', 1000)]);

      for (const [index, at] of [2000, 3000].entries()) {
        client.dispatchEvent({
          cid: channel.cid,
          message: { ...mkMsg(`m${index + 1}`, at), user: otherUser },
          type: 'message.new',
          user: otherUser,
        } as any);
        await channel.markReadViaReporter();
        await vi.advanceTimersByTimeAsync(1100);
      }

      expect(markDeliveredSpy).not.toHaveBeenCalled();
    });

    it('still marks read locally when the channel counts unread locally', async () => {
      client.channelServerConfigs[`${channelType}:nonMemberLocal`] = {
        created_at: '',
        delivery_events: true,
        read_events: false,
        reminders: false,
        updated_at: '',
      };
      const localChannel = client.channelManager.ensure({
        type: channelType,
        id: 'nonMemberLocal',
      });
      localChannel.initialized = true;
      localChannel.configState.partialNext({
        readEvents: { ...localChannel.config.readEvents, localUnreadCountEnabled: true },
      });
      const markReadSpy = vi.spyOn(localChannel, 'markRead');
      client.dispatchEvent({
        cid: localChannel.cid,
        message: { ...mkMsg('m1', 1000), user: otherUser },
        type: 'message.new',
        user: otherUser,
      } as any);
      expect(localChannel.countUnread()).toBe(1);

      await expect(localChannel.markReadViaReporter()).resolves.toBeNull();

      expect(markReadSpy).not.toHaveBeenCalled();
      expect(localChannel.countUnread()).toBe(0);
    });
  });

  // What the reporter queued belongs to the user connected at the time. A user switch must not send
  // it under the next user's auth.
  describe('after disconnectUser', () => {
    const ensureChannel = (id: string) => {
      client.channelServerConfigs[`${channelType}:${id}`] = {
        created_at: '',
        delivery_events: true,
        read_events: true,
        reminders: false,
        updated_at: '',
      };
      const ensured = client.channelManager.ensure({ type: channelType, id });
      initializeAsMember(ensured);
      return ensured;
    };

    const seedCandidate = (target: Channel, messageId: string, at: number) => {
      (target.state as any).read['me'] = {
        last_read: convertDateToTimestamp(new Date(0)),
      };
      setLatest(target, [mkMsg(messageId, at)]);
      client.syncDeliveredCandidates([target]);
    };

    it('drops a scheduled delivery report', async () => {
      const markDeliveredSpy = vi
        .spyOn(client, 'markDelivered')
        .mockResolvedValue({} as any);
      seedCandidate(channel, 'm1', 1000);

      await client.disconnectUser();
      await vi.advanceTimersByTimeAsync(1100);

      expect(markDeliveredSpy).not.toHaveBeenCalled();
    });

    it('neither retries a report in flight at disconnect nor sends what queued behind it', async () => {
      let rejectInFlight!: (error: unknown) => void;
      const markDeliveredSpy = vi
        .spyOn(client, 'markDelivered')
        .mockImplementationOnce(
          () => new Promise((_resolve, reject) => (rejectInFlight = reject)),
        )
        .mockResolvedValue({} as any);
      seedCandidate(channel, 'm1', 1000);
      await vi.advanceTimersByTimeAsync(1000);
      expect(markDeliveredSpy).toHaveBeenCalledTimes(1);
      // Arrives while the request is in flight, so it waits in the next buffer.
      seedCandidate(ensureChannel('queued'), 'q1', 2000);

      await client.disconnectUser();
      rejectInFlight({ status: 500 });
      await vi.advanceTimersByTimeAsync(10_000);

      expect(markDeliveredSpy).toHaveBeenCalledTimes(1);
    });

    it('lets the next user report delivery while the previous request is still in flight', async () => {
      const markDeliveredSpy = vi
        .spyOn(client, 'markDelivered')
        .mockImplementationOnce(() => new Promise(() => undefined))
        .mockResolvedValue({} as any);
      seedCandidate(channel, 'm1', 1000);
      await vi.advanceTimersByTimeAsync(1000);

      await client.disconnectUser();
      (client as any).connectUser();
      const next = ensureChannel('next');
      seedCandidate(next, 'n1', 2000);
      await vi.advanceTimersByTimeAsync(1000);

      expect(markDeliveredSpy).toHaveBeenCalledTimes(2);
      expect(markDeliveredSpy).toHaveBeenLastCalledWith({
        latest_delivered_messages: [{ cid: next.cid, id: 'n1' }],
      });
    });

    it("keeps the next user's queue when the previous user's report succeeds late", async () => {
      let resolvePrevious!: (value: unknown) => void;
      let resolveNext!: (value: unknown) => void;
      const markDeliveredSpy = vi
        .spyOn(client, 'markDelivered')
        .mockImplementationOnce(
          () => new Promise((resolve) => (resolvePrevious = resolve)),
        )
        .mockImplementationOnce(() => new Promise((resolve) => (resolveNext = resolve)))
        .mockResolvedValue({} as any);
      seedCandidate(channel, 'm1', 1000);
      await vi.advanceTimersByTimeAsync(1000);

      await client.disconnectUser();
      (client as any).connectUser();
      seedCandidate(ensureChannel('next'), 'n1', 2000);
      await vi.advanceTimersByTimeAsync(1000);
      // Arrives while the next user's report is in flight, so it waits in the next buffer.
      const queued = ensureChannel('queued');
      seedCandidate(queued, 'q1', 3000);

      resolvePrevious({});
      await vi.advanceTimersByTimeAsync(1000);
      expect(markDeliveredSpy).toHaveBeenCalledTimes(2);

      resolveNext({});
      await vi.advanceTimersByTimeAsync(1000);
      expect(markDeliveredSpy).toHaveBeenCalledTimes(3);
      expect(markDeliveredSpy).toHaveBeenLastCalledWith({
        latest_delivered_messages: [{ cid: queued.cid, id: 'q1' }],
      });
    });

    it("keeps the next user's candidate when the previous user's mark-read resolves late", async () => {
      let resolveMarkRead!: (value: unknown) => void;
      const previous = ensureChannel('shared');
      vi.spyOn(previous, 'markRead').mockImplementation(
        () => new Promise((resolve) => (resolveMarkRead = resolve)) as any,
      );
      const markDeliveredSpy = vi
        .spyOn(client, 'markDelivered')
        .mockResolvedValue({} as any);
      const markRead = client.messageDeliveryReporter.markRead(previous);

      await client.disconnectUser();
      (client as any).connectUser();
      const next = ensureChannel('shared');
      seedCandidate(next, 'n1', 2000);
      resolveMarkRead({ event: {} });
      await markRead;
      await vi.advanceTimersByTimeAsync(1000);

      expect(markDeliveredSpy).toHaveBeenCalledWith({
        latest_delivered_messages: [{ cid: next.cid, id: 'n1' }],
      });
    });

    it('drops a pending trailing mark-read', async () => {
      const target = ensureChannel('throttled');
      const markReadSpy = vi.spyOn(target, 'markRead').mockResolvedValue({} as any);
      client.messageDeliveryReporter.throttledMarkRead(target);
      client.messageDeliveryReporter.throttledMarkRead(target);
      expect(markReadSpy).toHaveBeenCalledTimes(1);

      await client.disconnectUser();
      await vi.advanceTimersByTimeAsync(1000);

      expect(markReadSpy).toHaveBeenCalledTimes(1);
    });
  });
});
