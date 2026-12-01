import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  Channel,
  EventType,
  LocalMessage,
  MessageResponse,
  ScheduledMessagePaginator,
  ScheduledMessageResponse,
  StreamChat,
  Thread,
} from '../../../src';
import { msToNs, nowNs } from '../../../src/utils/time';
import { getClientWithUser } from '../test-utils/getClient';
import { generateAPIError } from '../test-utils/generateAPIError';
import { generateMsg } from '../test-utils/generateMessage';
import { mockChannelQueryResponse } from '../test-utils/mockChannelQueryResponse';

const { id: channelId, type: channelType } = mockChannelQueryResponse.channel;
const cid = mockChannelQueryResponse.channel.cid;

const scheduledMessageLimits = {
  scheduled_messages_max_lead_time_seconds: 120 * 24 * 60 * 60,
  scheduled_messages_max_per_channel: 10,
  scheduled_messages_max_per_user: 100,
  scheduled_messages_min_lead_time_seconds: 60,
};

const generateScheduledMessage = (
  data: Partial<ScheduledMessageResponse> = {},
): ScheduledMessageResponse =>
  ({
    id: `sm-${Math.random().toString(36).slice(2)}`,
    cid,
    user: { id: 'user1' },
    message: { text: 'see you tomorrow' },
    scheduled_at: msToNs(Date.now() + 60 * 60 * 1000),
    status: 'scheduled',
    created_at: nowNs(),
    updated_at: nowNs(),
    ...data,
  }) as ScheduledMessageResponse;

const at = (second: number) => msToNs(Date.UTC(2030, 0, 1, 0, 0, second));

const generateEvent = (type: EventType, scheduled_message: ScheduledMessageResponse) =>
  ({
    type,
    cid: scheduled_message.cid,
    created_at: nowNs(),
    user: scheduled_message.user,
    scheduled_message,
  }) as never;

/** A channel query response of an app that has scheduled messages. */
const channelState = (
  scheduled_messages?: ScheduledMessageResponse[],
  channelId_ = channelId,
) => ({
  ...mockChannelQueryResponse,
  channel: {
    ...mockChannelQueryResponse.channel,
    cid: `${channelType}:${channelId_}`,
    config: { ...mockChannelQueryResponse.channel.config, ...scheduledMessageLimits },
    id: channelId_,
  },
  ...(scheduled_messages ? { scheduled_messages } : {}),
});

const deferred = <T>() => {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
};

const queryResponse = (scheduled_messages: ScheduledMessageResponse[]) =>
  ({ scheduled_messages, duration: '' }) as never;

const setup = () => {
  const client = getClientWithUser({ id: 'user1' }) as StreamChat;
  const channel = client.channelManager.ensure({ id: channelId, type: channelType });
  const getOrCreate = vi
    .spyOn(channel, 'getOrCreate')
    .mockResolvedValue(channelState([]) as never);
  const queryScheduledMessages = vi
    .spyOn(client, 'queryScheduledMessages')
    .mockResolvedValue(queryResponse([]));
  return { channel, client, getOrCreate, queryScheduledMessages };
};

const listed = (channel: Channel) => channel.scheduledMessagesPaginator.items ?? [];

const lastRequest = (getOrCreate: ReturnType<typeof setup>['getOrCreate']) =>
  getOrCreate.mock.lastCall?.[0];

describe("a channel's scheduled messages", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('channel.scheduledMessagesPaginator', () => {
    it('is created with the channel, limited to it', () => {
      const { channel } = setup();

      const paginator = channel.scheduledMessagesPaginator;

      expect(paginator).toBeInstanceOf(ScheduledMessagePaginator);
      expect(paginator.cid).toBe(cid);
      expect(channel.scheduledMessagesPaginator).toBe(paginator);
    });

    it('keeps its messages in the client store', () => {
      const { channel, client } = setup();
      const sm = generateScheduledMessage();

      channel.scheduledMessagesPaginator.hydrate([sm]);

      expect(client.scheduledMessageStore.get(sm.id)).toBe(sm);
    });

    it('is not registered with client.scheduledMessagePaginators', () => {
      const { client } = setup();

      expect(client.scheduledMessagePaginators.paginators).toEqual([]);
    });

    it('lists thread replies with the channel messages', () => {
      const { channel } = setup();
      const inChannel = generateScheduledMessage({ scheduled_at: at(10) });
      const reply = generateScheduledMessage({
        message: { parent_id: 'parent', text: 'reply' },
        scheduled_at: at(20),
      });

      channel.scheduledMessagesPaginator.hydrate([reply, inChannel]);

      expect(listed(channel)).toEqual([inChannel, reply]);
    });

    it('follows the cid a channel created from its members gets from its first query', async () => {
      const { client } = setup();
      const channel = client.channelManager.ensure({
        data: { members: ['user1', 'user2'] },
        type: 'messaging',
      });
      const paginator = channel.scheduledMessagesPaginator;
      const sm = generateScheduledMessage({ cid: `messaging:distinct` });
      vi.spyOn(client, 'getOrCreateDistinctChannel').mockResolvedValue(
        channelState([sm], 'distinct') as never,
      );

      await channel.query();

      expect(paginator.cid).toBe('messaging:distinct');
      expect(listed(channel)).toEqual([sm]);
    });

    it('releases its messages when the channel is disposed', () => {
      const { channel, client } = setup();
      const sm = generateScheduledMessage();
      channel.scheduledMessagesPaginator.hydrate([sm]);

      channel.disconnect();

      expect(client.scheduledMessageStore.get(sm.id)).toBeUndefined();
    });
  });

  describe('filled by the channel query', () => {
    it('asks for the scheduled messages on query() and watch()', async () => {
      const { channel, getOrCreate } = setup();

      await channel.query();
      expect(lastRequest(getOrCreate)).toEqual(
        expect.objectContaining({ include_scheduled_messages: true }),
      );

      await channel.watch();
      expect(lastRequest(getOrCreate)).toEqual(
        expect.objectContaining({ include_scheduled_messages: true }),
      );
    });

    it('does not ask when scheduled messages are turned off for the channel', async () => {
      const { channel, client, getOrCreate } = setup();
      client.config.set({ channel: { scheduledMessages: { enabled: false } } });

      await channel.query();

      expect(lastRequest(getOrCreate)).not.toHaveProperty('include_scheduled_messages');
    });

    it('does not ask once a response shows the app has no scheduled messages', async () => {
      const { channel, getOrCreate } = setup();
      getOrCreate.mockResolvedValue(mockChannelQueryResponse as never);
      await channel.query();

      await channel.query();

      expect(lastRequest(getOrCreate)).not.toHaveProperty('include_scheduled_messages');
    });

    it('lets a caller opt out of asking', async () => {
      const { channel, getOrCreate } = setup();

      await channel.query({ include_scheduled_messages: false });

      expect(lastRequest(getOrCreate)).toEqual(
        expect.objectContaining({ include_scheduled_messages: false }),
      );
    });

    it('fills the list, sorted and complete, so it does not query', async () => {
      const { channel, getOrCreate, queryScheduledMessages } = setup();
      const sooner = generateScheduledMessage({ scheduled_at: at(10) });
      const later = generateScheduledMessage({ scheduled_at: at(20) });
      getOrCreate.mockResolvedValue(channelState([later, sooner]) as never);

      await channel.query();
      await channel.scheduledMessagesPaginator.toTail();

      expect(listed(channel)).toEqual([sooner, later]);
      expect(channel.scheduledMessagesPaginator.hasMoreTail).toBe(false);
      expect(queryScheduledMessages).not.toHaveBeenCalled();
    });

    it('marks an empty list complete and lists messages added to it', async () => {
      const { channel, client } = setup();
      await channel.query();
      const sooner = generateScheduledMessage({ scheduled_at: at(10) });
      const later = generateScheduledMessage({ scheduled_at: at(20) });

      expect(channel.scheduledMessagesPaginator.items).toEqual([]);
      expect(channel.scheduledMessagesPaginator.hasMoreHead).toBe(false);
      expect(channel.scheduledMessagesPaginator.hasMoreTail).toBe(false);

      client.dispatchEvent(generateEvent('scheduled_message.created', later));
      client.dispatchEvent(generateEvent('scheduled_message.created', sooner));

      expect(listed(channel)).toEqual([sooner, later]);
    });

    it('replaces the list with the response', async () => {
      const { channel, getOrCreate } = setup();
      const stale = generateScheduledMessage();
      getOrCreate.mockResolvedValueOnce(channelState([stale]) as never);
      await channel.query();
      const fresh = generateScheduledMessage();
      getOrCreate.mockResolvedValueOnce(channelState([fresh]) as never);

      await channel.query();

      expect(listed(channel)).toEqual([fresh]);
    });

    it('publishes the list once per response', () => {
      const { channel } = setup();
      const paginator = channel.scheduledMessagesPaginator;
      paginator.hydrate([generateScheduledMessage(), generateScheduledMessage()]);
      const publish = vi.fn();
      const unsubscribe = paginator.state.subscribeWithSelector(
        ({ items }) => ({ items }),
        publish,
      );
      publish.mockClear();
      const fresh = Array.from({ length: 20 }, () => generateScheduledMessage());

      paginator.hydrate(fresh, paginator.getItemIds());
      unsubscribe();

      expect(publish).toHaveBeenCalledTimes(1);
      expect(listed(channel)).toHaveLength(fresh.length);
    });

    it('publishes the first fill once', () => {
      const { channel } = setup();
      const paginator = channel.scheduledMessagesPaginator;
      const gone = generateScheduledMessage({ scheduled_at: at(1) });
      paginator.ingestItem(gone);
      const itemIdsAtRequest = paginator.getItemIds();
      const waiting = generateScheduledMessage({ scheduled_at: at(2) });
      paginator.ingestItem(waiting);
      const publish = vi.fn();
      const unsubscribe = paginator.state.subscribeWithSelector(
        ({ items }) => ({ items }),
        publish,
      );
      publish.mockClear();
      const fresh = [3, 4, 5].map((second) =>
        generateScheduledMessage({ scheduled_at: at(second) }),
      );

      paginator.hydrate(fresh, itemIdsAtRequest);
      unsubscribe();

      expect(publish).toHaveBeenCalledTimes(1);
      expect(listed(channel)).toEqual([waiting, ...fresh]);
      expect(paginator.logicalHeadItems).toEqual([]);
    });

    it('keeps a message that arrived while the query was in flight', async () => {
      const { channel, client, getOrCreate } = setup();
      const gone = generateScheduledMessage({ scheduled_at: at(10) });
      getOrCreate.mockResolvedValueOnce(channelState([gone]) as never);
      await channel.query();
      const response = deferred<unknown>();
      getOrCreate.mockReturnValueOnce(response.promise as never);

      const querying = channel.query();
      await vi.waitFor(() => expect(getOrCreate).toHaveBeenCalledTimes(2));
      const fresh = generateScheduledMessage({ scheduled_at: at(20) });
      client.dispatchEvent(generateEvent('scheduled_message.created', fresh));
      response.resolve(channelState([]));
      await querying;

      expect(listed(channel)).toEqual([fresh]);
    });

    it('does not list a sent message again from a late response', async () => {
      const { channel, client, getOrCreate } = setup();
      const sm = generateScheduledMessage();
      getOrCreate.mockResolvedValueOnce(channelState([sm]) as never);
      await channel.query();
      const response = deferred<unknown>();
      getOrCreate.mockReturnValueOnce(response.promise as never);

      const querying = channel.query();
      await vi.waitFor(() => expect(getOrCreate).toHaveBeenCalledTimes(2));
      client.dispatchEvent(generateEvent('scheduled_message.sent', sm));
      response.resolve(channelState([sm]));
      await querying;

      expect(listed(channel)).toEqual([]);
    });

    it('does not bring back a message canceled while the query was in flight', async () => {
      const { channel, client, getOrCreate } = setup();
      const sm = generateScheduledMessage({ updated_at: at(0) });
      getOrCreate.mockResolvedValueOnce(channelState([sm]) as never);
      await channel.query();
      const response = deferred<unknown>();
      getOrCreate.mockReturnValueOnce(response.promise as never);

      const querying = channel.query();
      await vi.waitFor(() => expect(getOrCreate).toHaveBeenCalledTimes(2));
      client.dispatchEvent(
        generateEvent('scheduled_message.deleted', { ...sm, updated_at: at(10) }),
      );
      response.resolve(channelState([sm]));
      await querying;

      expect(listed(channel)).toEqual([]);
    });

    it('does not store sent or canceled scheduled messages of the response', async () => {
      const { channel, client, getOrCreate } = setup();
      const sent = generateScheduledMessage({ status: 'sent' });
      getOrCreate.mockResolvedValue(channelState([sent]) as never);

      await channel.query();

      expect(listed(channel)).toEqual([]);
      expect(client.scheduledMessageStore.get(sent.id)).toBeUndefined();
    });

    it('keeps a message that arrived while the first query was in flight', async () => {
      const { channel, client, getOrCreate } = setup();
      const response = deferred<unknown>();
      getOrCreate.mockReturnValueOnce(response.promise as never);

      const querying = channel.query();
      await vi.waitFor(() => expect(getOrCreate).toHaveBeenCalledTimes(1));
      const fresh = generateScheduledMessage();
      client.dispatchEvent(generateEvent('scheduled_message.created', fresh));
      response.resolve(channelState([]));
      await querying;

      expect(listed(channel)).toEqual([fresh]);
      expect(channel.scheduledMessagesPaginator.logicalHeadItems).toEqual([]);
    });

    it('does not ask from the queries that only probe the channel', async () => {
      const { channel, client, getOrCreate } = setup();
      await channel.query();
      getOrCreate.mockClear();

      client.dispatchEvent({
        channel: { ...channel.data, frozen: !channel.data?.frozen },
        cid,
        type: 'channel.updated',
      } as never);

      await vi.waitFor(() => expect(getOrCreate).toHaveBeenCalled());
      expect(lastRequest(getOrCreate)).toEqual(
        expect.objectContaining({ include_scheduled_messages: false }),
      );
    });

    it('ignores a response that lands after the channel was disposed', async () => {
      const { channel, client, getOrCreate } = setup();
      const sm = generateScheduledMessage();
      const response = deferred<unknown>();
      getOrCreate.mockReturnValueOnce(response.promise as never);

      const querying = channel.query();
      await vi.waitFor(() => expect(getOrCreate).toHaveBeenCalledTimes(1));
      channel.disconnect();
      response.resolve(channelState([sm]));
      await querying.catch(() => undefined);

      expect(client.scheduledMessageStore.get(sm.id)).toBeUndefined();
    });

    describe('when the response leaves them out', () => {
      it('leaves a list that never loaded unloaded', async () => {
        const { channel, getOrCreate, queryScheduledMessages } = setup();
        getOrCreate.mockResolvedValue(channelState() as never);

        await channel.query();

        expect(channel.scheduledMessagesPaginator.items).toBeUndefined();
        expect(queryScheduledMessages).not.toHaveBeenCalled();
      });

      it('reloads a list that had loaded', async () => {
        const { channel, getOrCreate, queryScheduledMessages } = setup();
        await channel.query();
        const known = generateScheduledMessage();
        queryScheduledMessages.mockResolvedValue(queryResponse([known]));
        getOrCreate.mockResolvedValue(channelState() as never);

        await channel.query();

        await vi.waitFor(() => expect(listed(channel)).toEqual([known]));
        expect(queryScheduledMessages).toHaveBeenCalledWith({
          filter: { cid },
          limit: 100,
        });
      });
    });

    it('loads the list itself when asked and the channel query left them out', async () => {
      const { channel, queryScheduledMessages } = setup();
      const sm = generateScheduledMessage();
      queryScheduledMessages.mockResolvedValue(queryResponse([sm]));

      await channel.scheduledMessagesPaginator.toTail();

      expect(listed(channel)).toEqual([sm]);
    });
  });

  describe('filled by queryChannels', () => {
    const mockQueryChannels = (client: StreamChat, channels: unknown[]) =>
      vi
        .spyOn(client, 'queryChannels')
        .mockResolvedValue({ channels, duration: '' } as never);

    it('asks for the scheduled messages', async () => {
      const { client } = setup();
      const querySpy = mockQueryChannels(client, []);

      await client.queryChannelsAndHydrate({});

      expect(querySpy).toHaveBeenCalledWith(
        expect.objectContaining({ include_scheduled_messages: true }),
        undefined,
      );
    });

    it('does not ask when scheduled messages are turned off for channels', async () => {
      const { client } = setup();
      client.config.set({ channel: { scheduledMessages: { enabled: false } } });
      const querySpy = mockQueryChannels(client, []);

      await client.queryChannelsAndHydrate({});

      expect(querySpy.mock.lastCall?.[0]).not.toHaveProperty(
        'include_scheduled_messages',
      );
    });

    it("fills each channel's list", async () => {
      const { client } = setup();
      const inA = generateScheduledMessage({ cid: 'messaging:a' });
      mockQueryChannels(client, [channelState([inA], 'a'), channelState([], 'b')]);

      await client.queryChannelsAndHydrate({});

      expect(listed(client.channel('messaging', 'a'))).toEqual([inA]);
      expect(client.channel('messaging', 'b').scheduledMessagesPaginator.items).toEqual(
        [],
      );
    });

    it('keeps a message an event brought while the request was out', async () => {
      const { client } = setup();
      const channel = client.channelManager.ensure({ id: 'a', type: 'messaging' });
      const held = generateScheduledMessage({ cid: 'messaging:a', id: 'held' });
      channel.scheduledMessagesPaginator.hydrate([held]);
      const fresh = generateScheduledMessage({ cid: 'messaging:a', id: 'fresh' });
      const response = deferred<unknown>();
      vi.spyOn(client, 'queryChannels').mockReturnValue(response.promise as never);

      const querying = client.queryChannelsAndHydrate({});
      client.scheduledMessagePaginators.ingest(fresh);
      channel.scheduledMessagesPaginator.ingestItem(fresh);
      response.resolve({ channels: [channelState([], 'a')], duration: '' });
      await querying;

      expect(listed(channel).map(({ id }) => id)).toEqual(['fresh']);
    });

    it('fills no list when the integrator turned scheduled messages off', async () => {
      const { client } = setup();
      const channel = client.channelManager.ensure({ id: 'a', type: 'messaging' });
      client.config.set({ channel: { scheduledMessages: { enabled: false } } });
      mockQueryChannels(client, [
        channelState([generateScheduledMessage({ cid: 'messaging:a' })], 'a'),
      ]);

      await client.queryChannelsAndHydrate({});

      expect(channel.scheduledMessagesPaginator.items).toBeUndefined();
    });

    it('keeps the lists when the response leaves them out', async () => {
      const { client, queryScheduledMessages } = setup();
      const known = generateScheduledMessage({ cid: 'messaging:a' });
      client.channel('messaging', 'a').scheduledMessagesPaginator.hydrate([known]);
      mockQueryChannels(client, [channelState(undefined, 'a')]);

      await client.queryChannelsAndHydrate({});

      expect(listed(client.channel('messaging', 'a'))).toEqual([known]);
      expect(queryScheduledMessages).not.toHaveBeenCalled();
    });

    it('accepts a response without channels', async () => {
      const { client } = setup();
      vi.spyOn(client, 'queryChannels').mockResolvedValue({ duration: '' } as never);

      await expect(client.queryChannelsAndHydrate({})).resolves.toEqual([]);
    });

    it('keeps a message that arrived while the query was in flight', async () => {
      const { client } = setup();
      const channel = client.channelManager.ensure({ id: 'a', type: 'messaging' });
      channel.scheduledMessagesPaginator.hydrate([]);
      const response = deferred<unknown>();
      vi.spyOn(client, 'queryChannels').mockReturnValue(response.promise as never);

      const querying = client.queryChannelsAndHydrate({});
      const fresh = generateScheduledMessage({ cid: 'messaging:a' });
      client.dispatchEvent(generateEvent('scheduled_message.created', fresh));
      response.resolve({ channels: [channelState([], 'a')], duration: '' });
      await querying;

      expect(listed(channel)).toEqual([fresh]);
    });
  });

  describe('events', () => {
    const setupLoaded = () => {
      const context = setup();
      context.channel.scheduledMessagesPaginator.hydrate([]);
      return context;
    };

    it('lists the message of scheduled_message.created', () => {
      const { channel, client } = setupLoaded();
      const sm = generateScheduledMessage();

      client.dispatchEvent(generateEvent('scheduled_message.created', sm));

      expect(listed(channel)).toEqual([sm]);
    });

    it('updates a listed message from scheduled_message.updated', () => {
      const { channel, client } = setupLoaded();
      const sm = generateScheduledMessage({ updated_at: at(0) });
      client.dispatchEvent(generateEvent('scheduled_message.created', sm));
      const updated = { ...sm, message: { text: 'edited' }, updated_at: at(10) };

      client.dispatchEvent(generateEvent('scheduled_message.updated', updated));

      expect(listed(channel)).toEqual([updated]);
    });

    it('does not list the message of scheduled_message.updated the list does not hold', () => {
      const { channel, client } = setupLoaded();
      const sm = generateScheduledMessage();

      client.dispatchEvent(generateEvent('scheduled_message.updated', sm));

      expect(listed(channel)).toEqual([]);
    });

    it('keeps a failed message, in its place by time', () => {
      const { channel, client } = setupLoaded();
      const failing = generateScheduledMessage({
        scheduled_at: at(10),
        updated_at: at(0),
      });
      const pending = generateScheduledMessage({ scheduled_at: at(20) });
      [failing, pending].forEach((sm) =>
        client.dispatchEvent(generateEvent('scheduled_message.created', sm)),
      );

      client.dispatchEvent(
        generateEvent('scheduled_message.failed', {
          ...failing,
          failure_reason: 'channel_frozen',
          status: 'failed',
          updated_at: at(5),
        }),
      );

      expect(listed(channel)).toEqual([
        expect.objectContaining({ id: failing.id, status: 'failed' }),
        pending,
      ]);
    });

    it.each(['scheduled_message.sent', 'scheduled_message.deleted'] as EventType[])(
      'removes the message on %s',
      (type) => {
        const { channel, client } = setupLoaded();
        const sm = generateScheduledMessage();
        client.dispatchEvent(generateEvent('scheduled_message.created', sm));

        client.dispatchEvent(generateEvent(type, sm));

        expect(listed(channel)).toEqual([]);
      },
    );

    it('lists a canceled message scheduled again under the same ID', () => {
      const { channel, client } = setupLoaded();
      const sm = generateScheduledMessage({ updated_at: at(0) });
      client.dispatchEvent(generateEvent('scheduled_message.created', sm));
      client.dispatchEvent(
        generateEvent('scheduled_message.deleted', { ...sm, updated_at: at(10) }),
      );
      const scheduledAgain = { ...sm, message: { text: 'again' }, updated_at: at(20) };

      client.dispatchEvent(generateEvent('scheduled_message.created', scheduledAgain));

      expect(listed(channel)).toEqual([scheduledAgain]);
    });

    it('lists a deleted failed message scheduled again under the same ID', () => {
      const { channel, client } = setupLoaded();
      const failed = generateScheduledMessage({ status: 'failed', updated_at: at(10) });
      client.dispatchEvent(generateEvent('scheduled_message.failed', failed));
      client.dispatchEvent(generateEvent('scheduled_message.deleted', failed));
      expect(listed(channel)).toEqual([]);
      const scheduledAgain = {
        ...failed,
        status: 'scheduled' as const,
        updated_at: at(20),
      };

      client.dispatchEvent(generateEvent('scheduled_message.created', scheduledAgain));

      expect(listed(channel)).toEqual([scheduledAgain]);
    });

    it('does not bring back a deleted failed message from a response requested before the delete', () => {
      const { channel, client } = setupLoaded();
      const failed = generateScheduledMessage({ status: 'failed', updated_at: at(10) });
      client.dispatchEvent(generateEvent('scheduled_message.failed', failed));
      const itemIdsAtRequest = channel.scheduledMessagesPaginator.getItemIds();
      client.dispatchEvent(generateEvent('scheduled_message.deleted', failed));

      channel.scheduledMessagesPaginator.hydrate([failed], itemIdsAtRequest);

      expect(listed(channel)).toEqual([]);
    });

    it('ignores a newer copy arriving before an older one', () => {
      const { channel, client } = setupLoaded();
      const sm = generateScheduledMessage({ updated_at: at(0) });
      client.dispatchEvent(generateEvent('scheduled_message.created', sm));
      const newer = { ...sm, message: { text: 'newer' }, updated_at: at(20) };

      client.dispatchEvent(generateEvent('scheduled_message.updated', newer));
      client.dispatchEvent(
        generateEvent('scheduled_message.updated', { ...sm, updated_at: at(10) }),
      );

      expect(listed(channel)).toEqual([newer]);
    });

    it('does not republish the list for a stale copy of a message it holds', () => {
      const { channel } = setupLoaded();
      const paginator = channel.scheduledMessagesPaginator;
      const sm = generateScheduledMessage({ updated_at: at(20) });
      paginator.ingestItem(sm);
      const items = paginator.items;
      const publish = vi.fn();
      const unsubscribe = paginator.state.subscribeWithSelector(
        ({ items }) => ({ items }),
        publish,
      );
      publish.mockClear();

      const changed = paginator.ingestItem({ ...sm, updated_at: at(10) });
      unsubscribe();

      expect(changed).toBe(false);
      expect(publish).not.toHaveBeenCalled();
      expect(paginator.items).toBe(items);
    });

    it('takes a message before the list loaded and leaves the next channel query to decide', async () => {
      const { channel, client, getOrCreate } = setup();
      const kept = generateScheduledMessage({ scheduled_at: at(10) });
      const gone = generateScheduledMessage({ scheduled_at: at(20) });

      client.dispatchEvent(generateEvent('scheduled_message.created', kept));
      client.dispatchEvent(generateEvent('scheduled_message.created', gone));

      expect(channel.scheduledMessagesPaginator.hasLoadedPage).toBe(false);
      // Sent after both events, so the response is newer: what it leaves out is gone.
      getOrCreate.mockResolvedValue(channelState([kept]) as never);
      await channel.query();
      expect(listed(channel)).toEqual([kept]);
    });

    it("does not list another channel's messages", () => {
      const { channel, client } = setupLoaded();
      client.channelManager.ensure({ id: 'other', type: 'messaging' });

      client.dispatchEvent(
        generateEvent(
          'scheduled_message.created',
          generateScheduledMessage({ cid: 'messaging:other' }),
        ),
      );

      expect(listed(channel)).toEqual([]);
    });
  });

  describe('channel requests', () => {
    it('schedules through the channel send endpoint', async () => {
      const { channel, client } = setup();
      const sm = generateScheduledMessage();
      const scheduledAt = new Date(Date.now() + 60 * 60 * 1000);
      const response = {
        duration: '',
        message: { id: sm.id, text: 'see you tomorrow' },
        scheduled_message: sm,
      };
      const sendSpy = vi
        .spyOn(client, 'sendMessage')
        .mockResolvedValue(response as never);

      const result = await channel.scheduleMessage({
        message: { id: sm.id, text: 'see you tomorrow' },
        scheduled_at: scheduledAt,
      });

      expect(sendSpy).toHaveBeenCalledWith(
        { id: channel.id, type: channel.type },
        expect.objectContaining({
          message: expect.objectContaining({ id: sm.id, text: 'see you tomorrow' }),
          scheduled_at: scheduledAt,
        }),
        undefined,
      );
      expect(result).toBe(response);
    });

    it.each([
      ['updateScheduledMessage', { scheduled_at: new Date(Date.now() + 60 * 1000) }],
      ['deleteScheduledMessage', undefined],
      ['sendScheduledMessageNow', undefined],
    ] as const)('passes %s straight to the client', async (method, request) => {
      const { channel, client } = setup();
      const response = { duration: '', scheduled_message: generateScheduledMessage() };
      const clientSpy = vi.spyOn(client, method).mockResolvedValue(response as never);

      const result = await channel[method]({ id: 'sm-1' }, request as never);

      expect(clientSpy).toHaveBeenCalledWith({ id: 'sm-1' }, request);
      expect(result).toBe(response);
    });
  });

  describe('actions', () => {
    const setupWithMessage = () => {
      const context = setup();
      const sm = generateScheduledMessage({ updated_at: at(0) });
      context.channel.scheduledMessagesPaginator.hydrate([sm]);
      return { ...context, sm };
    };

    it('lists the message of a scheduled send', async () => {
      const { channel, client } = setup();
      channel.scheduledMessagesPaginator.hydrate([]);
      const sm = generateScheduledMessage();
      vi.spyOn(client, 'sendMessage').mockResolvedValue({
        duration: '',
        message: { id: sm.id, text: 'see you tomorrow' },
        scheduled_message: sm,
      } as never);

      await channel.messageOperations.scheduleMessage({
        message: { id: sm.id, text: 'see you tomorrow' },
        options: { scheduled_at: new Date(Date.now() + 60 * 60 * 1000) },
      });

      expect(listed(channel)).toEqual([sm]);
      expect(channel.messagePaginator.items ?? []).toHaveLength(0);
    });

    it('stores nothing when a scheduled send is sent at once', async () => {
      const { channel, client } = setup();
      channel.scheduledMessagesPaginator.hydrate([]);
      vi.spyOn(client, 'sendMessage').mockResolvedValue({
        duration: '',
        message: { id: 'm-1', text: 'too late to schedule' },
      } as never);

      await channel.messageOperations.scheduleMessage({
        message: { id: 'm-1', text: 'too late to schedule' },
        options: { scheduled_at: new Date(Date.now() - 60 * 1000) },
      });

      expect(client.scheduledMessageStore.values()).toEqual([]);
    });

    it('updates a scheduled message and lists the result', async () => {
      const { channel, client, sm } = setupWithMessage();
      const updated = { ...sm, scheduled_at: at(30), updated_at: at(10) };
      const spy = vi
        .spyOn(client, 'updateScheduledMessage')
        .mockResolvedValue({ duration: '', scheduled_message: updated });

      await channel.messageOperations.updateScheduledMessage(sm.id, {
        request: { message: { text: 'edited' } },
      });

      expect(spy).toHaveBeenCalledWith({ id: sm.id }, { message: { text: 'edited' } });
      expect(listed(channel)).toEqual([updated]);
    });

    it('deletes a scheduled message and removes it from the list', async () => {
      const { channel, client, sm } = setupWithMessage();
      vi.spyOn(client, 'deleteScheduledMessage').mockResolvedValue({
        duration: '',
        scheduled_message: sm,
      });

      await channel.messageOperations.deleteScheduledMessage(sm.id);

      expect(listed(channel)).toEqual([]);
      expect(client.scheduledMessageStore.get(sm.id)).toBeUndefined();
    });

    it('reschedules a pending message by moving its time', async () => {
      const { channel, client, sm } = setupWithMessage();
      const scheduledAt = new Date(Date.now() + 2 * 60 * 60 * 1000);
      const updated = { ...sm, updated_at: at(10) };
      const update = vi
        .spyOn(client, 'updateScheduledMessage')
        .mockResolvedValue({ duration: '', scheduled_message: updated });
      const send = vi.spyOn(client, 'sendMessage');

      const result = await channel.messageOperations.rescheduleScheduledMessage(
        sm,
        scheduledAt,
      );

      expect(update).toHaveBeenCalledWith({ id: sm.id }, { scheduled_at: scheduledAt });
      expect(send).not.toHaveBeenCalled();
      expect(result).toEqual(updated);
    });

    it('reschedules a failed message as a new one with all its content, then deletes it', async () => {
      const { channel, client } = setup();
      const failed = generateScheduledMessage({
        message: {
          attachments: [{ type: 'image', image_url: 'https://example.com/a.png' }],
          custom: { mood: 'happy' },
          html: '<p>hi @team</p>',
          mentioned_group_ids: ['group-1'],
          mentioned_roles: ['admin'],
          mentioned_users: ['user2'],
          parent_id: 'parent-1',
          pin_expires: at(50),
          pinned: true,
          quoted_message_id: 'quoted-1',
          restricted_visibility: ['user2'],
          silent: true,
          text: 'hi @team',
          type: 'regular',
        } as never,
        status: 'failed',
        updated_at: at(0),
      });
      channel.scheduledMessagesPaginator.hydrate([failed]);
      const replacement = generateScheduledMessage({ updated_at: at(10) });
      const send = vi.spyOn(client, 'sendMessage').mockResolvedValue({
        duration: '',
        message: { id: 'm-1', text: 'hi @team' },
        scheduled_message: replacement,
      } as never);
      const remove = vi.spyOn(client, 'deleteScheduledMessage').mockResolvedValue({
        duration: '',
        scheduled_message: failed,
      });
      const scheduledAt = new Date(Date.now() + 2 * 60 * 60 * 1000);

      const result = await channel.messageOperations.rescheduleScheduledMessage(
        failed,
        scheduledAt,
      );

      expect(send).toHaveBeenCalledTimes(1);
      const [, request] = send.mock.calls[0] as unknown as [
        unknown,
        Record<string, unknown>,
      ];
      expect(request.scheduled_at).toEqual(scheduledAt);
      expect(request.message).toEqual({
        id: expect.any(String),
        attachments: [{ type: 'image', image_url: 'https://example.com/a.png' }],
        custom: { mood: 'happy' },
        mentioned_group_ids: ['group-1'],
        mentioned_roles: ['admin'],
        mentioned_users: ['user2'],
        parent_id: 'parent-1',
        pin_expires: new Date(Date.UTC(2030, 0, 1, 0, 0, 50)),
        pinned: true,
        quoted_message_id: 'quoted-1',
        restricted_visibility: ['user2'],
        silent: true,
        text: 'hi @team',
      });
      expect(remove).toHaveBeenCalledWith({ id: failed.id });
      expect(result).toEqual(replacement);
      expect(listed(channel)).toEqual([replacement]);
    });

    it('reschedules a failed live location with the same sharing duration', async () => {
      const { channel, client } = setup();
      const failed = generateScheduledMessage({
        message: {
          shared_location: {
            created_by_device_id: 'device-1',
            end_at: at(40),
            latitude: 52.37,
            longitude: 4.89,
          },
          text: '',
        } as never,
        scheduled_at: at(10),
        status: 'failed',
        updated_at: at(0),
      });
      channel.scheduledMessagesPaginator.hydrate([failed]);
      const send = vi.spyOn(client, 'sendMessage').mockResolvedValue({
        duration: '',
        message: { id: 'm-1', text: '' },
        scheduled_message: generateScheduledMessage({ updated_at: at(10) }),
      } as never);
      vi.spyOn(client, 'deleteScheduledMessage').mockResolvedValue({
        duration: '',
        scheduled_message: failed,
      });
      const scheduledAt = new Date(Date.UTC(2030, 0, 2));

      await channel.messageOperations.rescheduleScheduledMessage(failed, scheduledAt);

      const [, request] = send.mock.calls[0] as unknown as [
        unknown,
        { message: Record<string, unknown> },
      ];
      expect(request.message.shared_location).toEqual({
        created_by_device_id: 'device-1',
        end_at: new Date(scheduledAt.getTime() + 30 * 1000),
        latitude: 52.37,
        longitude: 4.89,
      });
    });

    it('keeps the failed message when scheduling its replacement fails', async () => {
      const { channel, client } = setup();
      const failed = generateScheduledMessage({ status: 'failed', updated_at: at(0) });
      channel.scheduledMessagesPaginator.hydrate([failed]);
      vi.spyOn(client, 'sendMessage').mockRejectedValue(generateAPIError(4, 'nope'));
      const remove = vi.spyOn(client, 'deleteScheduledMessage');

      await expect(
        channel.messageOperations.rescheduleScheduledMessage(
          failed,
          new Date(Date.now() + 1e7),
        ),
      ).rejects.toThrow();

      expect(remove).not.toHaveBeenCalled();
      expect(listed(channel)).toEqual([failed]);
    });

    it('resolves with the new message even when deleting the failed one fails', async () => {
      const { channel, client } = setup();
      const failed = generateScheduledMessage({ status: 'failed', updated_at: at(0) });
      channel.scheduledMessagesPaginator.hydrate([failed]);
      const replacement = generateScheduledMessage({ updated_at: at(10) });
      vi.spyOn(client, 'sendMessage').mockResolvedValue({
        duration: '',
        message: { id: 'm-1', text: 'see you tomorrow' },
        scheduled_message: replacement,
      } as never);
      vi.spyOn(client, 'deleteScheduledMessage').mockRejectedValue(
        generateAPIError(4, 'nope'),
      );

      const result = await channel.messageOperations.rescheduleScheduledMessage(
        failed,
        new Date(Date.now() + 1e7),
      );

      expect(result).toEqual(replacement);
    });

    it('sends a scheduled message now and lists the result', async () => {
      const { channel, client, sm } = setupWithMessage();
      const sending = { ...sm, status: 'sending' as const, updated_at: at(10) };
      vi.spyOn(client, 'sendScheduledMessageNow').mockResolvedValue({
        duration: '',
        scheduled_message: sending,
      });

      await channel.messageOperations.sendScheduledMessageNow(sm.id);

      expect(listed(channel)).toEqual([sending]);
    });

    it('updates the registered lists too', async () => {
      const { channel, client, sm } = setupWithMessage();
      const all = new ScheduledMessagePaginator({ client });
      all.hydrate([sm]);
      client.scheduledMessagePaginators.insertPaginator({ paginator: all });
      const updated = { ...sm, updated_at: at(10) };
      vi.spyOn(client, 'updateScheduledMessage').mockResolvedValue({
        duration: '',
        scheduled_message: updated,
      });

      await channel.messageOperations.updateScheduledMessage(sm.id, {
        request: { message: { text: 'edited' } },
      });

      expect(all.items).toEqual([updated]);
    });

    it('does not list a sent message again when a late edit response still says scheduled', async () => {
      const { channel, client, sm } = setupWithMessage();
      const response = deferred<unknown>();
      vi.spyOn(client, 'updateScheduledMessage').mockReturnValue(
        response.promise as never,
      );

      const updating = channel.messageOperations.updateScheduledMessage(sm.id, {
        request: { message: { text: 'edited' } },
      });
      client.dispatchEvent(
        generateEvent('scheduled_message.sent', { ...sm, updated_at: at(20) }),
      );
      response.resolve({
        scheduled_message: { ...sm, message: { text: 'edited' }, updated_at: at(30) },
      });
      await updating;

      expect(listed(channel)).toEqual([]);
    });

    it('does not list a sent message again when a late send-now response arrives', async () => {
      const { channel, client, sm } = setupWithMessage();
      const response = deferred<unknown>();
      vi.spyOn(client, 'sendScheduledMessageNow').mockReturnValue(
        response.promise as never,
      );

      const sending = channel.messageOperations.sendScheduledMessageNow(sm.id);
      client.dispatchEvent(
        generateEvent('scheduled_message.sent', { ...sm, updated_at: at(20) }),
      );
      response.resolve({
        scheduled_message: { ...sm, status: 'sending', updated_at: at(10) },
      });
      await sending;

      expect(listed(channel)).toEqual([]);
    });

    it('keeps a failed message failed when the send-now response arrives after the failed event', async () => {
      const { channel, client, sm } = setupWithMessage();
      const response = deferred<unknown>();
      vi.spyOn(client, 'sendScheduledMessageNow').mockReturnValue(
        response.promise as never,
      );

      const sending = channel.messageOperations.sendScheduledMessageNow(sm.id);
      client.dispatchEvent(
        generateEvent('scheduled_message.failed', {
          ...sm,
          failure_reason: 'channel_frozen',
          status: 'failed',
          updated_at: at(20),
        }),
      );
      response.resolve({
        scheduled_message: { ...sm, scheduled_at: at(10), updated_at: at(10) },
      });
      await sending;

      expect(listed(channel)).toEqual([expect.objectContaining({ status: 'failed' })]);
    });

    describe('a scheduled message the server no longer has', () => {
      const notFoundError = generateAPIError(16, undefined, 404);

      it.each([
        [
          'updateScheduledMessage',
          (channel: Channel, id: string) =>
            channel.messageOperations.updateScheduledMessage(id, {
              request: { message: { text: 'late edit' } },
            }),
        ],
        [
          'deleteScheduledMessage',
          (channel: Channel, id: string) =>
            channel.messageOperations.deleteScheduledMessage(id),
        ],
      ] as const)('is removed from the lists when %s gets a 404', async (method, act) => {
        const { channel, client, sm } = setupWithMessage();
        vi.spyOn(client, method).mockRejectedValue(notFoundError);

        await expect(act(channel, sm.id)).rejects.toBe(notFoundError);

        expect(listed(channel)).toEqual([]);
      });

      it('is not brought back by a late event', async () => {
        const { channel, client, sm } = setupWithMessage();
        vi.spyOn(client, 'deleteScheduledMessage').mockRejectedValue(notFoundError);

        await expect(
          channel.messageOperations.deleteScheduledMessage(sm.id),
        ).rejects.toBe(notFoundError);
        client.dispatchEvent(generateEvent('scheduled_message.updated', sm));

        expect(listed(channel)).toEqual([]);
      });

      it('stays listed when sendScheduledMessageNow gets a 404', async () => {
        const { channel, client, sm } = setupWithMessage();
        vi.spyOn(client, 'sendScheduledMessageNow').mockRejectedValue(notFoundError);

        await expect(
          channel.messageOperations.sendScheduledMessageNow(sm.id),
        ).rejects.toBe(notFoundError);

        expect(listed(channel)).toEqual([sm]);
      });

      it('stays listed when the request fails for another reason', async () => {
        const { channel, client, sm } = setupWithMessage();
        const sendingError = generateAPIError(121, 'scheduled_message_sending', 409);
        vi.spyOn(client, 'sendScheduledMessageNow').mockRejectedValue(sendingError);

        await expect(
          channel.messageOperations.sendScheduledMessageNow(sm.id),
        ).rejects.toBe(sendingError);

        expect(listed(channel)).toEqual([sm]);
      });
    });

    describe('while a send of the channel is in flight', () => {
      const holdSend = async (channel: Channel, client: StreamChat) => {
        channel.messageComposer.updateConfig({
          attachments: { pendingUploadsEnabled: true },
        });
        let releaseSend: () => void = () => undefined;
        const sendSpy = vi.spyOn(client, 'sendMessage').mockImplementationOnce(
          () =>
            new Promise((resolve) => {
              releaseSend = () =>
                resolve({ duration: '', message: { id: 'm-1', text: 'first' } } as never);
            }) as never,
        );
        channel.messageComposer.textComposer.setText('first');
        const sending = channel.messageComposer.send();
        await vi.waitFor(() => expect(sendSpy).toHaveBeenCalledOnce());
        return { releaseSend: () => releaseSend(), sending, sendSpy };
      };

      it('schedules after the send', async () => {
        const { channel, client } = setup();
        channel.scheduledMessagesPaginator.hydrate([]);
        const { releaseSend, sending, sendSpy } = await holdSend(channel, client);
        const sm = generateScheduledMessage();
        sendSpy.mockResolvedValueOnce({
          duration: '',
          message: { id: sm.id, text: 'later' },
          scheduled_message: sm,
        } as never);

        const scheduling = channel.messageOperations.scheduleMessage({
          message: { id: sm.id, text: 'later' },
          options: { scheduled_at: new Date(Date.now() + 60 * 60 * 1000) },
        });
        await new Promise((resolve) => setTimeout(resolve, 0));

        expect(sendSpy).toHaveBeenCalledOnce();
        expect(listed(channel)).toEqual([
          expect.objectContaining({
            id: sm.id,
            localMetadata: expect.objectContaining({ pending: true }),
          }),
        ]);

        releaseSend();
        await Promise.all([sending, scheduling]);

        expect(sendSpy).toHaveBeenCalledTimes(2);
        expect(listed(channel)).toEqual([sm]);
      });

      it.each([
        [
          'updateScheduledMessage',
          (channel: Channel, id: string) =>
            channel.messageOperations.updateScheduledMessage(id, {
              request: { message: { text: 'edited' } },
            }),
        ],
        [
          'deleteScheduledMessage',
          (channel: Channel, id: string) =>
            channel.messageOperations.deleteScheduledMessage(id),
        ],
        [
          'sendScheduledMessageNow',
          (channel: Channel, id: string) =>
            channel.messageOperations.sendScheduledMessageNow(id),
        ],
      ] as const)('does not hold %s behind the send', async (method, act) => {
        const { channel, client, sm } = setupWithMessage();
        const { releaseSend, sending } = await holdSend(channel, client);
        const request = vi
          .spyOn(client, method)
          .mockResolvedValue({ duration: '', scheduled_message: sm });

        await act(channel, sm.id);

        expect(request).toHaveBeenCalledOnce();

        releaseSend();
        await sending;
      });
    });
  });

  describe('lists holding the same message', () => {
    const setupTwoLists = (
      filter?: ConstructorParameters<typeof ScheduledMessagePaginator>[0]['filter'],
    ) => {
      const context = setup();
      const { channel, client } = context;
      const registered = new ScheduledMessagePaginator({ client, filter });
      client.scheduledMessagePaginators.insertPaginator({ paginator: registered });
      client.scheduledMessagePaginators.registerSubscriptions();
      channel.scheduledMessagesPaginator.hydrate([]);
      registered.hydrate([]);
      return { ...context, registered };
    };

    /** Dispatches an event and waits for the manager's pipelines, which run asynchronously. */
    const dispatch = async (client: StreamChat, event: never) => {
      client.dispatchEvent(event);
      await Promise.all(
        [...client.scheduledMessagePaginators.pipelines.values()].map((pipeline) =>
          pipeline.drain(),
        ),
      );
    };

    afterEach(() => {
      vi.restoreAllMocks();
    });

    it.each(['scheduled_message.deleted', 'scheduled_message.sent'] as const)(
      'all drop a message on %s',
      async (type) => {
        const { channel, client, registered } = setupTwoLists();
        const sm = generateScheduledMessage({ updated_at: at(0) });
        await dispatch(client, generateEvent('scheduled_message.created', sm));
        expect(listed(channel)).toEqual([sm]);
        expect(registered.items).toEqual([sm]);

        await dispatch(client, generateEvent(type, { ...sm, updated_at: at(1) }));

        expect(listed(channel)).toEqual([]);
        expect(registered.items).toEqual([]);
        client.scheduledMessagePaginators.unregisterSubscriptions();
      },
    );

    it('all drop a message deleted through the channel', async () => {
      const { channel, client, registered } = setupTwoLists();
      const sm = generateScheduledMessage({ updated_at: at(0) });
      await dispatch(client, generateEvent('scheduled_message.created', sm));
      vi.spyOn(client, 'deleteScheduledMessage').mockResolvedValue({
        duration: '',
        scheduled_message: { ...sm, updated_at: at(1) },
      } as never);

      await channel.messageOperations.deleteScheduledMessage(sm.id);

      expect(listed(channel)).toEqual([]);
      expect(registered.items).toEqual([]);
      client.scheduledMessagePaginators.unregisterSubscriptions();
    });

    it('takes a failed message out of a list of pending ones', async () => {
      const { channel, client, registered } = setupTwoLists({ status: ['scheduled'] });
      const sm = generateScheduledMessage({ updated_at: at(0) });
      await dispatch(client, generateEvent('scheduled_message.created', sm));
      const failed = {
        ...sm,
        failure_reason: 'channel_frozen',
        status: 'failed',
        updated_at: at(1),
      } as ScheduledMessageResponse;

      await dispatch(client, generateEvent('scheduled_message.failed', failed));

      expect(listed(channel)).toEqual([failed]);
      expect(registered.items).toEqual([]);
      client.scheduledMessagePaginators.unregisterSubscriptions();
    });

    it('moves a rescheduled message in every list', async () => {
      const { channel, client, registered } = setupTwoLists();
      const first = generateScheduledMessage({ scheduled_at: at(10), updated_at: at(0) });
      const second = generateScheduledMessage({
        scheduled_at: at(20),
        updated_at: at(0),
      });
      await dispatch(client, generateEvent('scheduled_message.created', first));
      await dispatch(client, generateEvent('scheduled_message.created', second));
      const moved = { ...second, scheduled_at: at(5), updated_at: at(1) };

      await dispatch(client, generateEvent('scheduled_message.updated', moved));

      expect(listed(channel)).toEqual([moved, first]);
      expect(registered.items).toEqual([moved, first]);
      client.scheduledMessagePaginators.unregisterSubscriptions();
    });

    it('moves a message in a list that another list changed in the store', async () => {
      const { channel, client, registered } = setupTwoLists();
      const first = generateScheduledMessage({ scheduled_at: at(10), updated_at: at(0) });
      const second = generateScheduledMessage({
        scheduled_at: at(20),
        updated_at: at(0),
      });
      await dispatch(client, generateEvent('scheduled_message.created', first));
      await dispatch(client, generateEvent('scheduled_message.created', second));
      const moved = { ...second, scheduled_at: at(5), updated_at: at(1) };

      // a channel query response reaches only the channel's list
      channel.hydrateScheduledMessages(
        [first, moved],
        channel.scheduledMessagesPaginator.getItemIds(),
      );

      expect(registered.items).toEqual([moved, first]);
      client.scheduledMessagePaginators.unregisterSubscriptions();
    });
  });

  describe('reload', () => {
    it('keeps the list until the response lands', async () => {
      const { channel, queryScheduledMessages } = setup();
      const kept = generateScheduledMessage({ scheduled_at: at(1), updated_at: at(0) });
      const gone = generateScheduledMessage({ scheduled_at: at(2), updated_at: at(0) });
      channel.scheduledMessagesPaginator.hydrate([kept, gone]);
      const response = deferred<never>();
      queryScheduledMessages.mockReturnValueOnce(response.promise);

      const reloading = channel.scheduledMessagesPaginator.reload();
      expect(listed(channel)).toEqual([kept, gone]);
      response.resolve(queryResponse([kept]));
      await reloading;

      expect(listed(channel)).toEqual([kept]);
    });

    it('keeps a message that arrived while the request was out', async () => {
      const { channel, client, queryScheduledMessages } = setup();
      channel.scheduledMessagesPaginator.hydrate([]);
      const response = deferred<never>();
      queryScheduledMessages.mockReturnValueOnce(response.promise);

      const reloading = channel.scheduledMessagesPaginator.reload();
      const arrived = generateScheduledMessage();
      client.dispatchEvent(generateEvent('scheduled_message.created', arrived));
      response.resolve(queryResponse([]));
      await reloading;

      expect(listed(channel)).toEqual([arrived]);
    });

    it('places the first page of a longer list and keeps its cursor', async () => {
      const { channel, queryScheduledMessages } = setup();
      const old = generateScheduledMessage({ scheduled_at: at(1), updated_at: at(0) });
      channel.scheduledMessagesPaginator.hydrate([old]);
      const firstPage = generateScheduledMessage({
        scheduled_at: at(2),
        updated_at: at(0),
      });
      queryScheduledMessages.mockResolvedValueOnce({
        ...(queryResponse([firstPage]) as object),
        next: 'page-2',
      } as never);

      await channel.scheduledMessagesPaginator.reload();

      expect(listed(channel)).toEqual([firstPage]);
      expect(channel.scheduledMessagesPaginator.hasMoreTail).toBe(true);
    });

    it('joins a reload already in flight', async () => {
      const { channel, queryScheduledMessages } = setup();
      channel.scheduledMessagesPaginator.hydrate([]);

      await Promise.all([
        channel.scheduledMessagesPaginator.reload(),
        channel.scheduledMessagesPaginator.reload(),
      ]);

      expect(queryScheduledMessages).toHaveBeenCalledTimes(1);
    });

    it('leaves a registered list that loaded empty to be recovered', async () => {
      const { client, queryScheduledMessages } = setup();
      const registered = new ScheduledMessagePaginator({ client });
      client.scheduledMessagePaginators.insertPaginator({ paginator: registered });

      await registered.reload();
      await client.scheduledMessagePaginators.recover();

      expect(registered.hasLoadedPage).toBe(true);
      expect(queryScheduledMessages).toHaveBeenCalledTimes(2);
    });

    it('keeps the list and records the error when the request fails', async () => {
      const { channel, queryScheduledMessages } = setup();
      const sm = generateScheduledMessage();
      channel.scheduledMessagesPaginator.hydrate([sm]);
      const error = new Error('offline');
      queryScheduledMessages.mockRejectedValueOnce(error);

      await channel.scheduledMessagesPaginator.reload();

      expect(listed(channel)).toEqual([sm]);
      expect(channel.scheduledMessagesPaginator.lastQueryError).toBe(error);
    });
  });

  describe('loaded when a thread opens', () => {
    const registerThread = (client: StreamChat, channel: Channel, parentId: string) => {
      const thread = new Thread({
        client,
        channel,
        parentMessage: { id: parentId, text: 'parent' } as MessageResponse,
      });
      thread.registerSubscriptions();
      return thread;
    };

    const setupThread = () => {
      const context = setup();
      vi.spyOn(context.client, 'getThread').mockReturnValue(new Promise(() => undefined));
      return context;
    };

    it("loads the channel's list, with the thread's replies, when a thread is activated", async () => {
      const { channel, client, queryScheduledMessages } = setupThread();
      const reply = generateScheduledMessage({
        message: { parent_id: 'parent', text: 'reply' },
      });
      queryScheduledMessages.mockResolvedValue(queryResponse([reply]));
      const thread = registerThread(client, channel, 'parent');

      thread.activate();

      await vi.waitFor(() =>
        expect(thread.scheduledMessages.state.getLatestValue().items).toEqual([reply]),
      );
      expect(queryScheduledMessages).toHaveBeenCalledOnce();
      expect(queryScheduledMessages).toHaveBeenCalledWith({
        filter: { cid },
        limit: 100,
      });
    });

    it('does not load for a registered thread that is not active', () => {
      const { channel, client, queryScheduledMessages } = setupThread();

      registerThread(client, channel, 'parent');

      expect(queryScheduledMessages).not.toHaveBeenCalled();
    });

    it('does not load a list the channel query already filled', async () => {
      const { channel, client, queryScheduledMessages } = setupThread();
      await channel.query();
      const thread = registerThread(client, channel, 'parent');

      thread.activate();

      expect(queryScheduledMessages).not.toHaveBeenCalled();
    });

    it('loads once when several threads of the channel open while it loads', async () => {
      const { channel, client, queryScheduledMessages } = setupThread();
      queryScheduledMessages.mockReturnValue(new Promise(() => undefined));

      registerThread(client, channel, 'first').activate();
      registerThread(client, channel, 'second').activate();
      await new Promise((resolve) => setTimeout(resolve, 0));

      expect(queryScheduledMessages).toHaveBeenCalledOnce();
    });

    it('does not load when scheduled messages are turned off for the channel', () => {
      const { channel, client, queryScheduledMessages } = setupThread();
      client.config.set({ channel: { scheduledMessages: { enabled: false } } });
      const thread = registerThread(client, channel, 'parent');

      thread.activate();

      expect(queryScheduledMessages).not.toHaveBeenCalled();
    });

    it('does not load when the user cannot schedule messages in the channel', () => {
      const { channel, client, queryScheduledMessages } = setupThread();
      channel.data = { ...channel.data, own_capabilities: ['send-message'] } as never;
      const thread = registerThread(client, channel, 'parent');

      thread.activate();

      expect(queryScheduledMessages).not.toHaveBeenCalled();
    });
  });
});

describe('optimistic scheduled message operations', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  const inAnHour = () => new Date(Date.now() + 60 * 60 * 1000);

  /** A list registered with `client.scheduledMessagePaginators`, as an app-wide screen keeps one. */
  const registerList = (client: StreamChat, items: ScheduledMessageResponse[] = []) => {
    const list = new ScheduledMessagePaginator({ client });
    list.hydrate(items);
    client.scheduledMessagePaginators.insertPaginator({ paginator: list });
    return list;
  };

  const setupWithMessage = () => {
    const context = setup();
    const sm = generateScheduledMessage({ updated_at: at(0) });
    context.channel.scheduledMessagesPaginator.hydrate([sm]);
    const all = registerList(context.client, [sm]);
    return { ...context, all, sm };
  };

  /** Holds `client[method]` until `resolve` or `reject` is called. */
  const holdRequest = (
    client: StreamChat,
    method:
      | 'sendMessage'
      | 'updateScheduledMessage'
      | 'deleteScheduledMessage'
      | 'sendScheduledMessageNow',
  ) => {
    const held: {
      reject: (error: unknown) => void;
      resolve: (response: unknown) => void;
    } = { reject: () => undefined, resolve: () => undefined };
    const promise = new Promise((resolve, reject) => {
      held.resolve = resolve;
      held.reject = reject;
    });
    const spy = vi.spyOn(client, method).mockReturnValue(promise as never);
    return { ...held, spy };
  };

  const uploadingAttachment = (id = 'upload-1') => ({
    localMetadata: {
      file: new File([''], `${id}.png`, { type: 'image/png' }),
      id,
      uploadState: 'uploading' as const,
    },
    type: 'image',
  });

  const uploadedAttachment = {
    image_url: 'https://example.com/photo.png',
    type: 'image',
  };

  /** The composer's local message, as `MessageComposer.compose` hands it over. */
  const composedMessage = (
    client: StreamChat,
    data: Parameters<typeof generateMsg>[0] = {},
  ) =>
    generateMsg({
      cid,
      status: 'sending',
      user: client.user,
      ...data,
    }) as unknown as LocalMessage;

  /** The exact copy the client lists while the message is being scheduled. */
  const pendingCopy = (
    client: StreamChat,
    {
      id,
      message,
      scheduledAt,
    }: { id: string; message: Record<string, unknown>; scheduledAt: Date },
  ) => ({
    cid,
    created_at: expect.any(Number),
    id,
    message: { custom: {}, text: '', ...message },
    localMetadata: { pending: true, requestState: 'inFlight' },
    scheduled_at: msToNs(scheduledAt.getTime()),
    status: 'scheduled',
    updated_at: expect.any(Number),
    user: client.user,
  });

  describe('scheduling', () => {
    it('lists the client copy in every list until the server confirms it', async () => {
      const { channel, client } = setup();
      channel.scheduledMessagesPaginator.hydrate([]);
      const all = registerList(client);
      const request = holdRequest(client, 'sendMessage');
      const scheduledAt = inAnHour();

      const scheduling = channel.messageOperations.scheduleMessage({
        message: { id: 'sm-1', text: 'later' },
        options: { scheduled_at: scheduledAt },
      });

      const expected = pendingCopy(client, {
        id: 'sm-1',
        message: { text: 'later' },
        scheduledAt,
      });
      expect(listed(channel)).toEqual([expected]);
      expect(all.items).toEqual([expected]);
      expect(client.scheduledMessageStore.get('sm-1')).toBe(listed(channel)[0]);

      const sm = generateScheduledMessage({ id: 'sm-1' });
      request.resolve({ duration: '', message: { id: 'sm-1' }, scheduled_message: sm });
      await scheduling;

      expect(listed(channel)).toEqual([sm]);
      expect(all.items).toEqual([sm]);
    });

    it("takes the server's copy over the client copy with a device clock ahead of the server", async () => {
      const { channel, client } = setup();
      channel.scheduledMessagesPaginator.hydrate([]);
      const all = registerList(client);
      const request = holdRequest(client, 'sendMessage');

      const scheduling = channel.messageOperations.scheduleMessage({
        message: { id: 'sm-1', text: 'later' },
        options: { scheduled_at: inAnHour() },
      });
      const sm = generateScheduledMessage({
        id: 'sm-1',
        updated_at: msToNs(Date.now() - 60 * 1000),
      });
      request.resolve({ duration: '', message: { id: 'sm-1' }, scheduled_message: sm });
      await scheduling;

      expect(listed(channel)).toEqual([sm]);
      expect(all.items).toEqual([sm]);
    });

    it("takes the server's answer to an edit with a device clock ahead of the server", async () => {
      const { channel, client } = setup();
      const sm = generateScheduledMessage({
        updated_at: msToNs(Date.now() - 120 * 1000),
      });
      channel.scheduledMessagesPaginator.hydrate([sm]);
      const request = holdRequest(client, 'updateScheduledMessage');

      const updating = channel.messageOperations.updateScheduledMessage(sm.id, {
        request: { message: { text: 'edited' } },
      });
      const updated = {
        ...sm,
        message: { ...sm.message, text: 'edited' },
        updated_at: msToNs(Date.now() - 60 * 1000),
      };
      request.resolve({ duration: '', scheduled_message: updated });
      await updating;

      expect(listed(channel)).toEqual([updated]);
    });

    it('removes the client copy from every list when the request fails', async () => {
      const { channel, client } = setup();
      channel.scheduledMessagesPaginator.hydrate([]);
      const all = registerList(client);
      const request = holdRequest(client, 'sendMessage');
      const error = generateAPIError(4, undefined, 400);

      const scheduling = channel.messageOperations.scheduleMessage({
        message: { id: 'sm-1', text: 'later' },
        options: { scheduled_at: inAnHour() },
      });
      request.reject(error);

      await expect(scheduling).rejects.toBe(error);
      expect(listed(channel)).toEqual([]);
      expect(all.items).toEqual([]);
      expect(client.scheduledMessageStore.get('sm-1')).toBeUndefined();
    });

    it('keeps a server copy that arrived while the failed request was open', async () => {
      const { channel, client } = setup();
      channel.scheduledMessagesPaginator.hydrate([]);
      const request = holdRequest(client, 'sendMessage');
      const error = generateAPIError(4, undefined, 500);

      const scheduling = channel.messageOperations.scheduleMessage({
        message: { id: 'sm-1', text: 'later' },
        options: { scheduled_at: inAnHour() },
      });
      const fromEvent = generateScheduledMessage({ id: 'sm-1' });
      client.dispatchEvent(generateEvent('scheduled_message.created', fromEvent));
      request.reject(error);

      await expect(scheduling).rejects.toBe(error);
      expect(listed(channel)).toEqual([fromEvent]);
    });

    it('carries the thread of a reply and lists it in the thread at once', async () => {
      const { channel, client } = setup();
      channel.scheduledMessagesPaginator.hydrate([]);
      const thread = new Thread({
        channel,
        client,
        parentMessage: { id: 'parent', text: 'parent' } as MessageResponse,
      });
      thread.registerSubscriptions();
      const request = holdRequest(client, 'sendMessage');
      const scheduledAt = inAnHour();

      const scheduling = thread.messageOperations.scheduleMessage({
        message: { id: 'sm-1', parent_id: 'parent', text: 'reply' },
        options: { scheduled_at: scheduledAt },
      });

      const expected = pendingCopy(client, {
        id: 'sm-1',
        message: { parent_id: 'parent', text: 'reply' },
        scheduledAt,
      });
      expect(thread.scheduledMessages.state.getLatestValue().items).toEqual([expected]);
      expect(request.spy.mock.lastCall?.[1]?.message?.parent_id).toBe('parent');

      const sm = generateScheduledMessage({
        id: 'sm-1',
        message: { parent_id: 'parent', text: 'reply' },
      });
      request.resolve({ duration: '', message: { id: 'sm-1' }, scheduled_message: sm });
      await scheduling;

      expect(thread.scheduledMessages.state.getLatestValue().items).toEqual([sm]);
    });

    it('carries the quoted message of a reply', async () => {
      const { channel, client } = setup();
      channel.scheduledMessagesPaginator.hydrate([]);
      const request = holdRequest(client, 'sendMessage');
      const scheduledAt = inAnHour();
      const quoted = generateMsg({ cid, id: 'quoted-1', text: 'quoted' });

      const scheduling = channel.messageOperations.scheduleMessage({
        localMessage: composedMessage(client, {
          id: 'sm-1',
          quoted_message: quoted,
          quoted_message_id: 'quoted-1',
          text: 'answer',
        }),
        message: { id: 'sm-1', quoted_message_id: 'quoted-1', text: 'answer' },
        options: { scheduled_at: scheduledAt },
      });

      expect(listed(channel)).toEqual([
        pendingCopy(client, {
          id: 'sm-1',
          message: {
            attachments: [],
            quoted_message: quoted,
            quoted_message_id: 'quoted-1',
            text: 'answer',
          },
          scheduledAt,
        }),
      ]);

      request.resolve({
        duration: '',
        message: { id: 'sm-1' },
        scheduled_message: generateScheduledMessage({ id: 'sm-1' }),
      });
      await scheduling;
    });

    it('shows the uploads in flight, then their URLs, and sends only the URLs', async () => {
      const { channel, client } = setup();
      channel.scheduledMessagesPaginator.hydrate([]);
      const upload = deferred<{ file: string }>();
      vi.spyOn(client.uploadManager, 'upload').mockReturnValue(upload.promise as never);
      const request = holdRequest(client, 'sendMessage');
      const uploading = uploadingAttachment();

      const scheduling = channel.messageOperations.scheduleMessage({
        localMessage: composedMessage(client, {
          attachments: [uploading],
          id: 'sm-1',
          text: '',
        }),
        message: { id: 'sm-1', text: '' },
        options: { scheduled_at: inAnHour() },
      });

      expect(listed(channel)[0].message.attachments).toEqual([uploading]);
      expect(request.spy).not.toHaveBeenCalled();

      upload.resolve({ file: uploadedAttachment.image_url });
      await vi.waitFor(() => expect(request.spy).toHaveBeenCalledOnce());

      expect(listed(channel)[0]).toEqual(
        expect.objectContaining({
          message: expect.objectContaining({ attachments: [uploadedAttachment] }),
          localMetadata: expect.objectContaining({ pending: true }),
        }),
      );
      expect(request.spy.mock.lastCall?.[1]?.message?.attachments).toEqual([
        uploadedAttachment,
      ]);

      const sm = generateScheduledMessage({ id: 'sm-1' });
      request.resolve({ duration: '', message: { id: 'sm-1' }, scheduled_message: sm });
      await scheduling;

      expect(listed(channel)).toEqual([sm]);
    });

    it('removes the client copy when the request fails after the uploads finished', async () => {
      const { channel, client } = setup();
      channel.scheduledMessagesPaginator.hydrate([]);
      vi.spyOn(client.uploadManager, 'upload').mockResolvedValue({
        file: uploadedAttachment.image_url,
      } as never);
      const error = generateAPIError(4, undefined, 500);
      vi.spyOn(client, 'sendMessage').mockRejectedValue(error);

      await expect(
        channel.messageOperations.scheduleMessage({
          localMessage: composedMessage(client, {
            attachments: [uploadingAttachment()],
            id: 'sm-1',
            text: '',
          }),
          message: { id: 'sm-1', text: '' },
          options: { scheduled_at: inAnHour() },
        }),
      ).rejects.toBe(error);

      expect(listed(channel)).toEqual([]);
      expect(client.scheduledMessageStore.get('sm-1')).toBeUndefined();
    });

    it('removes the client copy and sends nothing when an upload fails', async () => {
      const { channel, client } = setup();
      channel.scheduledMessagesPaginator.hydrate([]);
      const uploadError = new Error('upload failed');
      vi.spyOn(client.uploadManager, 'upload').mockRejectedValue(uploadError);
      const send = vi.spyOn(client, 'sendMessage');

      await expect(
        channel.messageOperations.scheduleMessage({
          localMessage: composedMessage(client, {
            attachments: [uploadingAttachment()],
            id: 'sm-1',
            text: '',
          }),
          message: { id: 'sm-1', text: '' },
          options: { scheduled_at: inAnHour() },
        }),
      ).rejects.toBe(uploadError);

      expect(send).not.toHaveBeenCalled();
      expect(listed(channel)).toEqual([]);
      expect(client.scheduledMessageStore.get('sm-1')).toBeUndefined();
    });

    it('removes the client copy when the server sends the message at once', async () => {
      const { channel, client } = setup();
      channel.scheduledMessagesPaginator.hydrate([]);
      const request = holdRequest(client, 'sendMessage');

      const scheduling = channel.messageOperations.scheduleMessage({
        message: { id: 'sm-1', text: 'now' },
        options: { scheduled_at: inAnHour() },
      });
      request.resolve({ duration: '', message: { id: 'sm-1' } });
      await scheduling;

      expect(listed(channel)).toEqual([]);
      expect(client.scheduledMessageStore.get('sm-1')).toBeUndefined();
    });

    it('replaces the client copy when the server keys the message differently', async () => {
      const { channel, client } = setup();
      channel.scheduledMessagesPaginator.hydrate([]);
      const request = holdRequest(client, 'sendMessage');

      const scheduling = channel.messageOperations.scheduleMessage({
        message: { id: 'sm-1', text: 'later' },
        options: { scheduled_at: inAnHour() },
      });
      const sm = generateScheduledMessage({ id: 'sm-server' });
      request.resolve({ duration: '', message: { id: 'sm-1' }, scheduled_message: sm });
      await scheduling;

      expect(listed(channel)).toEqual([sm]);
      expect(client.scheduledMessageStore.get('sm-1')).toBeUndefined();
    });

    it('lists nothing for a message without a send time until the server answers', async () => {
      const { channel, client } = setup();
      channel.scheduledMessagesPaginator.hydrate([]);
      const request = holdRequest(client, 'sendMessage');

      const scheduling = channel.messageOperations.scheduleMessage({
        message: { id: 'sm-1', text: 'later' },
      });

      expect(listed(channel)).toEqual([]);
      expect(client.scheduledMessageStore.get('sm-1')).toBeUndefined();

      const sm = generateScheduledMessage({ id: 'sm-1' });
      request.resolve({ duration: '', message: { id: 'sm-1' }, scheduled_message: sm });
      await scheduling;

      expect(listed(channel)).toEqual([sm]);
    });

    it('lists nothing for a message without an ID until the server answers', async () => {
      const { channel, client } = setup();
      channel.scheduledMessagesPaginator.hydrate([]);
      const request = holdRequest(client, 'sendMessage');

      const scheduling = channel.messageOperations.scheduleMessage({
        message: { text: 'later' },
        options: { scheduled_at: inAnHour() },
      });

      expect(listed(channel)).toEqual([]);

      const sm = generateScheduledMessage();
      request.resolve({ duration: '', message: { id: sm.id }, scheduled_message: sm });
      await scheduling;

      expect(listed(channel)).toEqual([sm]);
    });
  });

  describe('updating', () => {
    it('shows the changes in every list until the server confirms them', async () => {
      const { all, channel, client, sm } = setupWithMessage();
      const request = holdRequest(client, 'updateScheduledMessage');
      // Later than the generated message's own send time, so the assertion sees the change.
      const scheduledAt = new Date(Date.now() + 5 * 60 * 60 * 1000);

      const updating = channel.messageOperations.updateScheduledMessage(sm.id, {
        request: { message: { text: 'edited' }, scheduled_at: scheduledAt },
      });

      const expected = {
        ...sm,
        message: { ...sm.message, custom: {}, text: 'edited' },
        localMetadata: { requestState: 'inFlight' },
        scheduled_at: msToNs(scheduledAt.getTime()),
        updated_at: expect.any(Number),
      };
      expect(listed(channel)).toEqual([expected]);
      expect(all.items).toEqual([expected]);

      const updated = { ...sm, message: { text: 'edited' }, updated_at: at(10) };
      request.resolve({ duration: '', scheduled_message: updated });
      await updating;

      expect(listed(channel)).toEqual([updated]);
      expect(all.items).toEqual([updated]);
    });

    it('takes off a field the edit leaves out, as the server does', async () => {
      const { channel, client } = setup();
      const quoted = generateMsg({ cid, id: 'q1' }) as MessageResponse;
      const sm = generateScheduledMessage({
        message: {
          custom: {},
          quoted_message: quoted,
          quoted_message_id: 'q1',
          text: 'quoting',
        },
      });
      channel.scheduledMessagesPaginator.hydrate([sm]);
      const request = holdRequest(client, 'updateScheduledMessage');

      const updating = channel.messageOperations.updateScheduledMessage(sm.id, {
        request: { message: { text: 'no quote' } },
      });

      expect(listed(channel)[0].message).toEqual({ custom: {}, text: 'no quote' });

      request.resolve({ duration: '', scheduled_message: { ...sm, updated_at: at(10) } });
      await updating;
    });

    it('keeps the quoted message while the edit still quotes it', async () => {
      const { channel, client } = setup();
      const quoted = generateMsg({ cid, id: 'q1' }) as MessageResponse;
      const sm = generateScheduledMessage({
        message: {
          custom: {},
          quoted_message: quoted,
          quoted_message_id: 'q1',
          text: 'quoting',
        },
      });
      channel.scheduledMessagesPaginator.hydrate([sm]);
      const request = holdRequest(client, 'updateScheduledMessage');

      const updating = channel.messageOperations.updateScheduledMessage(sm.id, {
        request: { message: { quoted_message_id: 'q1', text: 'still quoting' } },
      });

      expect(listed(channel)[0].message).toEqual({
        custom: {},
        quoted_message: quoted,
        quoted_message_id: 'q1',
        text: 'still quoting',
      });

      request.resolve({ duration: '', scheduled_message: { ...sm, updated_at: at(10) } });
      await updating;
    });

    it('shows the uploads of an edit in flight, then their URLs, and sends only the URLs', async () => {
      const { channel, client, sm } = setupWithMessage();
      const upload = deferred<{ file: string }>();
      vi.spyOn(client.uploadManager, 'upload').mockReturnValue(upload.promise as never);
      const request = holdRequest(client, 'updateScheduledMessage');
      const uploading = uploadingAttachment();

      const updating = channel.messageOperations.updateScheduledMessage(sm.id, {
        localMessage: composedMessage(client, {
          attachments: [uploading],
          id: sm.id,
          text: 'edited',
        }),
        request: { message: { text: 'edited' } },
      });

      expect(listed(channel)[0].message.attachments).toEqual([uploading]);
      expect(request.spy).not.toHaveBeenCalled();

      upload.resolve({ file: uploadedAttachment.image_url });
      await vi.waitFor(() => expect(request.spy).toHaveBeenCalledOnce());

      expect(listed(channel)[0].message.attachments).toEqual([uploadedAttachment]);
      expect(request.spy.mock.lastCall?.[1]?.message?.attachments).toEqual([
        uploadedAttachment,
      ]);

      request.resolve({ duration: '', scheduled_message: { ...sm, updated_at: at(10) } });
      await updating;
    });

    it('restores the previous copy in every list when the request fails', async () => {
      const { all, channel, client, sm } = setupWithMessage();
      const request = holdRequest(client, 'updateScheduledMessage');
      const error = generateAPIError(4, undefined, 400);

      const updating = channel.messageOperations.updateScheduledMessage(sm.id, {
        request: { message: { text: 'edited' } },
      });
      request.reject(error);

      await expect(updating).rejects.toBe(error);
      expect(listed(channel)).toEqual([sm]);
      expect(all.items).toEqual([sm]);
    });

    it('keeps a copy written while the failed request was open', async () => {
      const { channel, client, sm } = setupWithMessage();
      const request = holdRequest(client, 'updateScheduledMessage');
      const error = generateAPIError(4, undefined, 400);

      const updating = channel.messageOperations.updateScheduledMessage(sm.id, {
        request: { message: { text: 'edited' } },
      });
      const fromEvent = {
        ...sm,
        message: { text: 'from another device' },
        updated_at: at(20),
      };
      client.dispatchEvent(generateEvent('scheduled_message.updated', fromEvent));
      request.reject(error);

      await expect(updating).rejects.toBe(error);
      expect(listed(channel)).toEqual([fromEvent]);
    });
  });

  describe('canceling', () => {
    it('takes the message out of every list at once and releases it on success', async () => {
      const { all, channel, client, sm } = setupWithMessage();
      const request = holdRequest(client, 'deleteScheduledMessage');

      const canceling = channel.messageOperations.deleteScheduledMessage(sm.id);

      expect(listed(channel)).toEqual([]);
      expect(all.items).toEqual([]);

      request.resolve({ duration: '', scheduled_message: sm });
      await canceling;

      expect(listed(channel)).toEqual([]);
      expect(all.items).toEqual([]);
      expect(client.scheduledMessageStore.get(sm.id)).toBeUndefined();
    });

    it('lists it again in every list when the request fails', async () => {
      const { all, channel, client, sm } = setupWithMessage();
      const request = holdRequest(client, 'deleteScheduledMessage');
      const error = generateAPIError(4, undefined, 500);

      const canceling = channel.messageOperations.deleteScheduledMessage(sm.id);
      request.reject(error);

      await expect(canceling).rejects.toBe(error);
      expect(listed(channel)).toEqual([sm]);
      expect(all.items).toEqual([sm]);
    });
  });

  describe('sending now', () => {
    it('shows the message as sending in every list until the server answers', async () => {
      const { all, channel, client, sm } = setupWithMessage();
      const request = holdRequest(client, 'sendScheduledMessageNow');

      const sending = channel.messageOperations.sendScheduledMessageNow(sm.id);

      const sendingCopy = {
        ...sm,
        localMetadata: { requestState: 'inFlight' },
        status: 'sending',
      };
      expect(listed(channel)).toEqual([sendingCopy]);
      expect(all.items).toEqual([sendingCopy]);

      request.resolve({ duration: '', scheduled_message: { ...sm, status: 'sent' } });
      await sending;

      expect(listed(channel)).toEqual([]);
      expect(all.items).toEqual([]);
    });

    it('restores it in every list when the request fails', async () => {
      const { all, channel, client, sm } = setupWithMessage();
      const request = holdRequest(client, 'sendScheduledMessageNow');
      const error = generateAPIError(4, undefined, 500);

      const sending = channel.messageOperations.sendScheduledMessageNow(sm.id);
      request.reject(error);

      await expect(sending).rejects.toBe(error);
      expect(listed(channel)).toEqual([sm]);
      expect(all.items).toEqual([sm]);
    });
  });

  describe('a list query while a message is being scheduled', () => {
    it('keeps the pending copy and still removes what the server no longer has', async () => {
      const { channel, client } = setup();
      const gone = generateScheduledMessage({ scheduled_at: at(5) });
      channel.scheduledMessagesPaginator.hydrate([gone]);
      const request = holdRequest(client, 'sendMessage');
      const scheduledAt = inAnHour();

      const scheduling = channel.messageOperations.scheduleMessage({
        message: { id: 'sm-1', text: 'later' },
        options: { scheduled_at: scheduledAt },
      });
      channel.scheduledMessagesPaginator.hydrate(
        [],
        channel.scheduledMessagesPaginator.getItemIds(),
      );

      expect(listed(channel)).toEqual([
        pendingCopy(client, { id: 'sm-1', message: { text: 'later' }, scheduledAt }),
      ]);

      request.resolve({
        duration: '',
        message: { id: 'sm-1' },
        scheduled_message: generateScheduledMessage({ id: 'sm-1' }),
      });
      await scheduling;
    });

    it('keeps the pending copy when a list reloads its first page', async () => {
      const { client, queryScheduledMessages } = setup();
      const channel = client.channelManager.ensure({ id: channelId, type: channelType });
      const all = new ScheduledMessagePaginator({ client });
      client.scheduledMessagePaginators.insertPaginator({ paginator: all });
      await all.reload();
      const request = holdRequest(client, 'sendMessage');
      const scheduledAt = inAnHour();

      const scheduling = channel.messageOperations.scheduleMessage({
        message: { id: 'sm-1', text: 'later' },
        options: { scheduled_at: scheduledAt },
      });
      await all.reload();

      expect(queryScheduledMessages).toHaveBeenCalledTimes(2);
      expect(all.items).toEqual([
        pendingCopy(client, { id: 'sm-1', message: { text: 'later' }, scheduledAt }),
      ]);

      request.resolve({
        duration: '',
        message: { id: 'sm-1' },
        scheduled_message: generateScheduledMessage({ id: 'sm-1' }),
      });
      await scheduling;
    });
  });

  describe('rescheduling a failed message', () => {
    it('lists the new message at once with the content and the new time, and deletes the failed one after', async () => {
      const { channel, client } = setup();
      const failed = generateScheduledMessage({
        message: { text: 'try again' },
        status: 'failed',
      });
      channel.scheduledMessagesPaginator.hydrate([failed]);
      const send = holdRequest(client, 'sendMessage');
      const remove = vi.spyOn(client, 'deleteScheduledMessage').mockResolvedValue({
        duration: '',
        scheduled_message: failed,
      });
      const scheduledAt = inAnHour();

      const rescheduling = channel.messageOperations.rescheduleScheduledMessage(
        failed,
        scheduledAt,
      );

      const pending = listed(channel).find((item) => item.localMetadata?.pending);
      expect(pending).toEqual(
        pendingCopy(client, {
          id: expect.any(String) as unknown as string,
          message: { text: 'try again' },
          scheduledAt,
        }),
      );
      expect(pending?.id).not.toBe(failed.id);
      expect(listed(channel)).toContain(failed);
      expect(remove).not.toHaveBeenCalled();

      const sm = generateScheduledMessage({ id: pending?.id });
      send.resolve({ duration: '', message: { id: sm.id }, scheduled_message: sm });
      await rescheduling;

      expect(remove).toHaveBeenCalledWith({ id: failed.id });
      expect(listed(channel)).toEqual([sm]);
    });
  });
});
