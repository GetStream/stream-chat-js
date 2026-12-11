import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Thread } from '../../src';
import type { Channel, MessageResponse, StreamChat } from '../../src';
import { generateChannel } from './test-utils/generateChannel';
import { generateMsg } from './test-utils/generateMessage';
import { getClientWithUser } from './test-utils/getClient';
import { convertDateToTimestamp } from './test-utils/time';
import { MockOfflineDB } from './offline-support/MockOfflineDB';

/**
 * Hiding a channel with `clear_history` (#1777) sets a per-member cutoff on the server. Responses
 * carry it as `hide_messages_before` and never return older messages, but a client that already holds
 * them (from the offline DB, or from before the clear on another device) has to drop them itself.
 */
describe('cleared history (hide_messages_before)', () => {
  const type = 'messaging';
  const id = 'cleared';
  const cid = `${type}:${id}`;
  const cutoff = convertDateToTimestamp('2026-06-01T12:00:00Z');
  const minutes = (n: number) => convertDateToTimestamp(cutoff + n * 60_000_000_000);

  const msg = (msgId: string, offsetMinutes: number): MessageResponse =>
    generateMsg({ id: msgId, cid, date: minutes(offsetMinutes) });

  const oldMessages = [msg('old-1', -30), msg('old-2', -20), msg('old-3', -10)];
  const newMessages = [msg('new-1', 5), msg('new-2', 10)];

  let client: StreamChat;
  let request: ReturnType<typeof vi.fn>;

  const loadedIds = (channel: Channel) =>
    channel.messagePaginator.items?.map((m) => m.id) ?? [];
  /** Held anywhere in the paginator: the shown interval or a stored one a scroll can reach. */
  const heldOldIds = (channel: Channel) =>
    oldMessages
      .map((m) => m.id)
      .filter((msgId) => channel.messagePaginator.getItem(msgId));

  /** The channel as the offline DB restores it: holding the messages from before the clear. */
  const restoreFromOfflineDb = () => {
    const [channel] = client.hydrateChannels(
      [generateChannel({ channel: { id, type }, messages: oldMessages })],
      { offlineMode: true },
    );
    return channel;
  };

  const respondWith = (data: unknown) => request.mockResolvedValue({ data });

  beforeEach(async () => {
    client = (await getClientWithUser({ id: 'me' })) as StreamChat;
    request = vi.fn();
    vi.spyOn(client.axiosInstance, 'request').mockImplementation(request as never);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('in memory', () => {
    it('queryChannelsAndHydrate drops loaded messages older than the cutoff', async () => {
      const channel = restoreFromOfflineDb();
      expect(loadedIds(channel)).toEqual(['old-1', 'old-2', 'old-3']);

      // A full page after the cutoff: nothing in it says the older loaded messages are gone.
      respondWith({
        channels: [
          generateChannel({
            channel: { id, type },
            hide_messages_before: cutoff,
            messages: newMessages,
          }),
        ],
      });
      await client.queryChannelsAndHydrate({ message_limit: 2 });

      expect(loadedIds(channel)).toEqual(['new-1', 'new-2']);
      expect(heldOldIds(channel)).toEqual([]);
    });

    it('queryChannelsAndHydrate drops them when the page is smaller than the limit', async () => {
      const channel = restoreFromOfflineDb();

      respondWith({
        channels: [
          generateChannel({
            channel: { id, type },
            hide_messages_before: cutoff,
            messages: newMessages,
          }),
        ],
      });
      await client.queryChannelsAndHydrate({ message_limit: 25 });

      expect(loadedIds(channel)).toEqual(['new-1', 'new-2']);
      expect(heldOldIds(channel)).toEqual([]);
    });

    it('queryChannelsAndHydrate drops them when the page is empty', async () => {
      const channel = restoreFromOfflineDb();

      respondWith({
        channels: [
          generateChannel({ channel: { id, type }, hide_messages_before: cutoff }),
        ],
      });
      await client.queryChannelsAndHydrate({});

      expect(heldOldIds(channel)).toEqual([]);
    });

    it('a channel query drops loaded messages older than the cutoff', async () => {
      const channel = restoreFromOfflineDb();

      respondWith(
        generateChannel({
          channel: { id, type },
          hide_messages_before: cutoff,
          messages: newMessages,
        }),
      );
      await channel.watch({ messages: { limit: 2 } });

      expect(loadedIds(channel)).toEqual(['new-1', 'new-2']);
      expect(heldOldIds(channel)).toEqual([]);
    });

    it('also reads the cutoff from the channel data', () => {
      const [channel] = client.hydrateChannels(
        [
          generateChannel({
            channel: { id, type, hide_messages_before: cutoff },
            messages: oldMessages,
          }),
        ],
        { offlineMode: true },
      );

      expect(heldOldIds(channel)).toEqual([]);
    });

    it('drops a message created exactly at the cutoff, as the server hides it', () => {
      const [channel] = client.hydrateChannels([
        generateChannel({
          channel: { id, type },
          hide_messages_before: cutoff,
          messages: [msg('at-cutoff', 0), ...newMessages],
        }),
      ]);

      expect(loadedIds(channel)).toEqual(['new-1', 'new-2']);
    });

    it('keeps the channel’s last_message_at, the channel-list sort key', async () => {
      const channel = restoreFromOfflineDb();
      // Cleared, then shown again: no message since the clear, so nothing loaded is left.
      const lastMessageAt = minutes(-10);

      respondWith({
        channels: [
          generateChannel({
            channel: { id, type, last_message_at: lastMessageAt },
            hide_messages_before: cutoff,
          }),
        ],
      });
      await client.queryChannelsAndHydrate({});

      expect(heldOldIds(channel)).toEqual([]);
      expect(channel.messagePaginator.latestMessageAt).toBe(lastMessageAt);
    });

    it('a channel.truncated cutoff still keeps a message created exactly at it', () => {
      const [channel] = client.hydrateChannels([
        generateChannel({
          channel: { id, type },
          messages: [msg('at-cutoff', 0), ...newMessages],
        }),
      ]);

      channel.messagePaginator.truncate({ truncatedAt: cutoff as never });

      expect(loadedIds(channel)).toEqual(['at-cutoff', 'new-1', 'new-2']);
    });
  });

  describe('offline DB', () => {
    let offlineDb: MockOfflineDB;

    beforeEach(() => {
      offlineDb = new MockOfflineDB({ client });
      client.setOfflineDBApi(offlineDb);
      offlineDb.state.partialNext({ userId: 'me', initialized: true });
      offlineDb.upsertChannelData.mockResolvedValue(['UPDATE channels']);
      offlineDb.deleteMessagesForChannel.mockResolvedValue(['DELETE messages']);
      offlineDb.upsertChannels.mockResolvedValue([]);
      offlineDb.executeSqlBatch.mockResolvedValue(undefined);
    });

    it('channel.hidden with clear_history deletes the stored messages up to the event', async () => {
      const event = {
        type: 'channel.hidden' as const,
        cid,
        channel_id: id,
        channel_type: type,
        clear_history: true,
        created_at: cutoff,
        channel: { id, type, cid } as never,
      };

      const queries = await offlineDb.handleChannelVisibilityEvent({
        event: event as never,
        execute: true,
      });

      expect(offlineDb.deleteMessagesForChannel).toHaveBeenCalledWith({
        cid,
        truncated_at: cutoff,
        execute: false,
      });
      expect(offlineDb.upsertChannelData).toHaveBeenCalledWith({
        channel: { id, type, cid, hidden: true },
        execute: false,
      });
      expect(queries).toEqual(['UPDATE channels', 'DELETE messages']);
      expect(offlineDb.executeSqlBatch).toHaveBeenCalledWith(queries);
    });

    it('channel.hidden without clear_history deletes nothing', async () => {
      const event = {
        type: 'channel.hidden' as const,
        cid,
        clear_history: false,
        created_at: cutoff,
        channel: { id, type, cid } as never,
      };

      await offlineDb.handleChannelVisibilityEvent({ event: event as never });

      expect(offlineDb.deleteMessagesForChannel).not.toHaveBeenCalled();
    });

    it('queryChannelsAndHydrate deletes stored messages older than each channel’s cutoff', async () => {
      respondWith({
        channels: [
          generateChannel({
            channel: { id, type },
            hide_messages_before: cutoff,
            messages: newMessages,
          }),
          generateChannel({ channel: { id: 'untouched', type } }),
        ],
      });

      await client.queryChannelsAndHydrate({});

      await vi.waitFor(() =>
        expect(offlineDb.executeSqlBatch).toHaveBeenCalledWith(['DELETE messages']),
      );
      expect(offlineDb.deleteMessagesForChannel).toHaveBeenCalledTimes(1);
      expect(offlineDb.deleteMessagesForChannel).toHaveBeenCalledWith({
        cid,
        truncated_at: cutoff,
        execute: false,
      });
    });

    it('a failed cleanup does not fail queryChannelsAndHydrate', async () => {
      offlineDb.deleteMessagesForChannel.mockRejectedValue(new Error('SQLITE_BUSY'));
      respondWith({
        channels: [
          generateChannel({
            channel: { id, type },
            hide_messages_before: cutoff,
            messages: newMessages,
          }),
        ],
      });

      const channels = await client.queryChannelsAndHydrate({});

      expect(channels.map((c) => c.cid)).toEqual([cid]);
      await vi.waitFor(() =>
        expect(offlineDb.deleteMessagesForChannel).toHaveBeenCalled(),
      );
    });

    it('a channel query deletes stored messages older than the cutoff', async () => {
      const channel = client.channelManager.ensure({ type, id });
      respondWith(
        generateChannel({
          channel: { id, type },
          hide_messages_before: cutoff,
          messages: newMessages,
        }),
      );

      await channel.watch();
      await vi.waitFor(() =>
        expect(offlineDb.deleteMessagesForChannel).toHaveBeenCalledWith({
          cid,
          truncated_at: cutoff,
          execute: false,
        }),
      );
    });
  });

  /**
   * The server drops a thread whose parent was created at or before the cutoff: `queryThreads` leaves
   * it out and `getThread` answers 404. So the thread list and the thread store let it go too.
   */
  describe('threads', () => {
    const threadOn = (channel: Channel, parentId: string, offsetMinutes: number) =>
      new Thread({ channel, client, parentMessage: msg(parentId, offsetMinutes) });
    const listedIds = () =>
      client.threads.paginator.items?.map((thread) => thread.id) ?? [];
    const storedIds = () =>
      ['t-before', 't-at', 't-after', 't-opened'].filter((threadId) =>
        client.threads.get(threadId),
      );

    /** Listed threads before, at and after the cutoff, and an opened (unlisted) one before it. */
    const setUp = () => {
      const channel = client.channelManager.ensure({ type, id });
      client.threads.paginator.setItems({
        isFirstPage: true,
        isLastPage: true,
        valueOrFactory: [
          threadOn(channel, 't-before', -10),
          threadOn(channel, 't-at', 0),
          threadOn(channel, 't-after', 5),
        ],
      });
      client.threads.ensure({ channel, parentMessage: msg('t-opened', -5) });
      expect(listedIds()).toEqual(['t-before', 't-at', 't-after']);
      expect(storedIds()).toEqual(['t-before', 't-at', 't-after', 't-opened']);
      return channel;
    };

    const hiddenEvent = (clearHistory: boolean) =>
      ({
        type: 'channel.hidden',
        cid,
        channel_id: id,
        channel_type: type,
        clear_history: clearHistory,
        created_at: cutoff,
        channel: { id, type, cid },
      }) as never;

    it('a channel response with a cutoff removes the threads of parents at or before it', async () => {
      const channel = setUp();
      respondWith(
        generateChannel({
          channel: { id, type },
          hide_messages_before: cutoff,
          messages: newMessages,
        }),
      );

      await channel.watch();

      expect(listedIds()).toEqual(['t-after']);
      expect(storedIds()).toEqual(['t-after']);
    });

    it('channel.hidden with clear_history removes the threads of parents up to the event', () => {
      setUp();

      client.dispatchEvent(hiddenEvent(true));

      expect(listedIds()).toEqual(['t-after']);
      expect(storedIds()).toEqual(['t-after']);
    });

    it('channel.hidden without clear_history removes no thread', () => {
      setUp();

      client.dispatchEvent(hiddenEvent(false));

      expect(listedIds()).toEqual(['t-before', 't-at', 't-after']);
      expect(storedIds()).toEqual(['t-before', 't-at', 't-after', 't-opened']);
    });

    it('a channel response without a cutoff removes no thread', async () => {
      const channel = setUp();
      respondWith(generateChannel({ channel: { id, type }, messages: newMessages }));

      await channel.watch();

      expect(listedIds()).toEqual(['t-before', 't-at', 't-after']);
      expect(storedIds()).toEqual(['t-before', 't-at', 't-after', 't-opened']);
    });
  });
});
