import type { AxiosRequestConfig } from 'axios';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ChannelPaginator, ChannelWatchStatus, Thread } from '../../src';
import type { Channel, MessageResponse, StreamChat } from '../../src';
// @ts-expect-error - untyped test helper
import { generateChannel } from './test-utils/generateChannel';
import { generateMsg } from './test-utils/generateMessage';
// @ts-expect-error - untyped test helper
import { getClientWithUser } from './test-utils/getClient';

type RequestKind = 'channels' | 'other' | 'query' | 'stop' | 'thread' | 'watch';

type SentRequest = {
  kind: RequestKind;
  fail: () => void;
  /** The server handles the request, unless it did already, and its response arrives. */
  respond: () => void;
};

/**
 * `stopWatching()` against the watches around it. The transport is a small server that keeps watches
 * by connection ID and applies requests in the order it handles them, which the tests choose: what
 * matters is not only what the channel reports but whether the server still watches it.
 */
describe('Channel.stopWatching', () => {
  const cid = 'messaging:watched';
  let client: StreamChat;
  let channel: Channel;
  let sent: SentRequest[];
  /** Whether each request is handled and answered as soon as it is sent. */
  let answersAtOnce: boolean;
  let watchedBy: Set<string>;

  const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
  const kinds = () => sent.map(({ kind }) => kind);
  const find = (kind: RequestKind) => {
    const request = sent.find((candidate) => candidate.kind === kind);
    if (!request) throw new Error(`No ${kind} request was sent: ${kinds().join(', ')}`);
    return request;
  };
  const watch = () => ({
    server: watchedBy.has(client.connectionIdManager.getConnectionId() as string),
    status: channel.watchStatus,
  });
  const WATCHED = { server: true, status: ChannelWatchStatus.Watching };
  const NOT_WATCHED = { server: false, status: ChannelWatchStatus.NotWatching };

  /** Answers every request in the order it was sent, those sent meanwhile included. */
  const answerInOrder = async () => {
    for (let index = 0; index < sent.length; index += 1) {
      sent[index].respond();
      await flush();
    }
  };

  const loseConnection = () => {
    client.wsConnection._setStatus({ isHealthy: false });
    client.channelManager.markChannelsWatchInterrupted();
    client.connectionIdManager.reset();
    watchedBy.clear();
  };
  const reconnect = async (connectionId = 'connection-2') => {
    client.connectionIdManager.arm();
    client.connectionIdManager.resolveConnectionId(connectionId);
    client.wsConnection._setStatus({ isHealthy: true });
    await flush();
  };

  const channelResponse = () =>
    generateChannel({
      channel: { cid, id: 'watched', type: 'messaging' },
      messages: [generateMsg({ id: 'message' })],
    });
  const threadResponse = () => ({
    channel: channelResponse().channel,
    channel_cid: cid,
    created_at: 1,
    latest_replies: [],
    parent_message: generateMsg({ id: 'message', reply_count: 1 }),
    parent_message_id: 'message',
    read: [],
    reply_count: 1,
    thread_participants: [],
    title: '',
    updated_at: 1,
  });

  const createThread = () =>
    new Thread({
      channel,
      client,
      parentMessage: channel.state.formatMessage(
        generateMsg({ cid, id: 'message', reply_count: 1 }) as MessageResponse,
      ),
    });

  const request = ({ data: body, params, url = '' }: AxiosRequestConfig) => {
    const watches = !!(body?.watch || params?.watch || params?.payload?.watch);
    const connectionId: string = params?.connection_id ?? body?.connection_id;
    let kind: RequestKind = 'other';
    if (url.endsWith('/stop-watching')) kind = 'stop';
    else if (url.includes('/threads/')) kind = 'thread';
    else if (url.endsWith('/chat/channels')) kind = 'channels';
    else if (url.endsWith('/query')) kind = watches ? 'watch' : 'query';

    return new Promise((resolve, reject) => {
      const respond = () => {
        if (kind === 'stop') watchedBy.delete(connectionId);
        else if (watches) watchedBy.add(connectionId);
        let data = {};
        if (kind === 'channels') data = { channels: [channelResponse()] };
        if (kind === 'thread') data = { thread: threadResponse() };
        if (kind === 'watch' || kind === 'query') data = channelResponse();
        resolve({ data, headers: {}, status: 200 });
      };
      sent.push({ fail: () => reject(new Error('Network Error')), kind, respond });
      if (answersAtOnce) respond();
    });
  };

  beforeEach(() => {
    client = getClientWithUser({ id: 'me' });
    client.connectionIdManager.resolveConnectionId('connection-1');
    sent = [];
    answersAtOnce = true;
    watchedBy = new Set();
    vi.spyOn(client.axiosInstance, 'request').mockImplementation(request as never);
    channel = client.channelManager.ensure({ id: 'watched', type: 'messaging' });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('while a request that watches is in flight', () => {
    beforeEach(() => {
      answersAtOnce = false;
    });

    it('is sent after a watch() that is still in flight', async () => {
      const watching = channel.watch();
      await flush();

      const stopping = channel.stopWatching();
      await flush();
      expect(kinds()).toEqual(['watch']);

      await answerInOrder();
      await Promise.all([watching, stopping]);
      expect(kinds()).toEqual(['watch', 'stop']);
      expect(watch()).toEqual(NOT_WATCHED);
    });

    it('is sent after a reload() that is still in flight', async () => {
      channel.initialized = true;
      const reloading = channel.reload();
      await flush();

      const stopping = channel.stopWatching();
      await flush();
      expect(kinds()).not.toContain('stop');

      await answerInOrder();
      await Promise.all([reloading, stopping]);
      expect(kinds()).toEqual(['watch', 'stop']);
      expect(watch()).toEqual(NOT_WATCHED);
    });

    it('is sent after a jump that watches and is still in flight', async () => {
      const jumping = channel.messagePaginator.jumpToMessage('message', {
        watchChannel: true,
      });
      await flush();

      const stopping = channel.stopWatching();
      await flush();
      expect(kinds()).not.toContain('stop');

      await answerInOrder();
      await Promise.all([jumping, stopping]);
      expect(kinds()).toEqual(['watch', 'stop']);
      expect(watch()).toEqual(NOT_WATCHED);
    });

    it('is sent after a thread reload that is still in flight', async () => {
      const thread = createThread();
      const reloading = thread.reload();
      await flush();

      const stopping = channel.stopWatching();
      await flush();
      expect(kinds()).not.toContain('stop');

      await answerInOrder();
      await Promise.all([reloading, stopping]);
      expect(kinds()).toEqual(['thread', 'stop']);
      expect(watch()).toEqual(NOT_WATCHED);
    });

    it('is still sent when that watch fails', async () => {
      const watching = channel.watch();
      await flush();
      const stopping = channel.stopWatching();

      find('watch').fail();
      await expect(watching).rejects.toThrow('Network Error');
      await flush();
      find('stop').respond();

      await stopping;
      expect(watch()).toEqual(NOT_WATCHED);
    });

    it('does not wait for a query that does not watch', async () => {
      void channel.query({ watch: false });
      await flush();

      void channel.stopWatching();
      await flush();

      expect(kinds()).toEqual(['query', 'stop']);
    });

    it('sends nothing when the caller aborts while it waits', async () => {
      const watching = channel.watch();
      await flush();
      const controller = new AbortController();
      const stopping = channel.stopWatching({}, { signal: controller.signal });
      controller.abort();

      await expect(stopping).rejects.toThrow();
      await answerInOrder();

      await watching;
      expect(kinds()).toEqual(['watch']);
      expect(watch()).toEqual(WATCHED);
    });

    it('is not undone by a reload a rewind asked for during that query', async () => {
      const watching = channel.watch();
      await flush();
      client.dispatchEvent({
        channel: channelResponse().channel,
        channel_id: 'watched',
        channel_type: 'messaging',
        cid,
        created_at: 1,
        hidden_ranges: [],
        rewind: { created_at: 1 },
        type: 'channel.rewound',
      } as never);

      const stopping = channel.stopWatching();
      await answerInOrder();

      await Promise.all([watching, stopping]);
      expect(kinds().filter((kind) => kind === 'watch')).toHaveLength(1);
      expect(watch()).toEqual(NOT_WATCHED);
    });
  });

  describe('followed by a watch()', () => {
    it('leaves the channel watched when watch() is called before the stop is answered', async () => {
      await channel.watch();
      answersAtOnce = false;
      sent = [];

      const stopping = channel.stopWatching();
      const watching = channel.watch();
      await flush();
      expect(kinds()).toEqual(['stop']);

      await answerInOrder();
      await Promise.all([stopping, watching]);
      expect(kinds()).toEqual(['stop', 'watch']);
      expect(watch()).toEqual(WATCHED);
    });

    it('does not let that watch() join the one sent before the stop', async () => {
      answersAtOnce = false;
      const mounted = channel.watch();
      await flush();
      const unmounted = channel.stopWatching();
      const remounted = channel.watch();

      await answerInOrder();

      await Promise.all([mounted, unmounted, remounted]);
      expect(kinds()).toEqual(['watch', 'stop', 'watch']);
      expect(watch()).toEqual(WATCHED);
    });

    it('waits for every stop in flight', async () => {
      await channel.watch();
      answersAtOnce = false;
      sent = [];
      const stops = [channel.stopWatching(), channel.stopWatching()];
      const watching = channel.watch();
      await flush();

      sent[1].respond();
      await flush();
      expect(kinds()).toEqual(['stop', 'stop']);
      sent[0].respond();
      await flush();
      find('watch').respond();

      await Promise.all([...stops, watching]);
      expect(watch()).toEqual(WATCHED);
    });

    it('sends the watch also when the stop fails', async () => {
      await channel.watch();
      answersAtOnce = false;
      sent = [];
      const stopping = channel.stopWatching();
      const watching = channel.watch();
      await flush();

      find('stop').fail();
      await expect(stopping).rejects.toThrow('Network Error');
      await flush();
      find('watch').respond();

      await watching;
      expect(watch()).toEqual(WATCHED);
    });

    it('does not send that watch() when its caller aborts while it waits', async () => {
      await channel.watch();
      answersAtOnce = false;
      sent = [];
      const stopping = channel.stopWatching();
      const controller = new AbortController();
      const watching = channel.watch({}, { signal: controller.signal });
      controller.abort();
      await expect(watching).rejects.toThrow();

      await answerInOrder();

      await stopping;
      expect(kinds()).toEqual(['stop']);
      expect(watch()).toEqual(NOT_WATCHED);
    });

    it('keeps the channel counted as queried while its watch waits for the stop', async () => {
      await channel.watch();
      answersAtOnce = false;
      sent = [];
      void channel.stopWatching();
      const watching = channel.watch();
      await flush();

      expect(channel.isQueryingChannel).toBe(true);

      await answerInOrder();
      await watching;
    });
  });

  describe('then a reconnect', () => {
    it('refreshes an active channel without watching it again', async () => {
      await channel.watch();
      channel.activate();
      await channel.stopWatching();
      sent = [];

      loseConnection();
      await reconnect();
      expect(kinds()).toEqual(['query']);
      expect(watch()).toEqual(NOT_WATCHED);

      loseConnection();
      await reconnect('connection-3');
      expect(kinds()).toEqual(['query', 'query']);
      expect(watch()).toEqual(NOT_WATCHED);
    });

    it('does not restore a watch stopped while the connection was closed', async () => {
      await channel.watch();
      channel.activate();
      loseConnection();

      await expect(channel.stopWatching()).rejects.toThrow('No connection id');
      expect(channel.watchStatus).toBe(ChannelWatchStatus.NotWatching);

      await reconnect();
      expect(watch()).toEqual(NOT_WATCHED);
    });

    it('does not restore a watch whose stop failed', async () => {
      await channel.watch();
      channel.activate();
      answersAtOnce = false;
      sent = [];
      const stopping = channel.stopWatching();
      await flush();
      find('stop').fail();
      await expect(stopping).rejects.toThrow('Network Error');
      // the server still watches, so the status says so until the connection ends
      expect(watch()).toEqual(WATCHED);

      answersAtOnce = true;
      loseConnection();
      await reconnect();
      expect(watch()).toEqual(NOT_WATCHED);
    });

    it.each<[string, () => Promise<unknown>]>([
      ['watch()', () => channel.watch()],
      ['query({ watch: true })', () => channel.query({ watch: true })],
      ['reload()', () => channel.reload()],
    ])('watches again after a later %s', async (_, watchAgain) => {
      await channel.watch();
      channel.activate();
      await channel.stopWatching();
      await watchAgain();

      loseConnection();
      await reconnect();

      expect(watch()).toEqual(WATCHED);
    });

    it('watches again after a watch() that followed a failed stop and sent nothing', async () => {
      await channel.watch();
      channel.activate();
      answersAtOnce = false;
      sent = [];
      const stopping = channel.stopWatching();
      await flush();
      find('stop').fail();
      await expect(stopping).rejects.toThrow('Network Error');
      answersAtOnce = true;
      await channel.watch();

      loseConnection();
      await reconnect();

      expect(watch()).toEqual(WATCHED);
    });

    it('watches again a channel whose watch the connection ended', async () => {
      await channel.watch();
      channel.activate();

      loseConnection();
      await reconnect();

      expect(watch()).toEqual(WATCHED);
    });

    it('watches a channel opened while offline', async () => {
      channel.offlineMode = true;
      channel.activate();

      loseConnection();
      await reconnect();

      expect(watch()).toEqual(WATCHED);
    });

    it('watches the channel again for an open thread of it', async () => {
      await channel.watch();
      const thread = createThread();
      thread.activate();
      await channel.stopWatching();
      sent = [];

      loseConnection();
      await reconnect();

      // the thread on screen needs the channel's events for its replies
      expect(kinds()).toEqual(['thread']);
      expect(watch()).toEqual(WATCHED);
    });

    it('watches the channel again through a list that holds it', async () => {
      const paginator = new ChannelPaginator({ client });
      client.channelManager.insertPaginator({ paginator });
      await paginator.toTail();
      await channel.stopWatching();

      loseConnection();
      await reconnect();
      expect(watch()).toEqual(WATCHED);

      // the list asked for this watch, so it is restored like any other
      client.channelManager.removePaginator(paginator);
      channel.activate();
      loseConnection();
      expect(channel.watchStatus).toBe(ChannelWatchStatus.WasWatching);
      await reconnect('connection-3');
      expect(watch()).toEqual(WATCHED);
    });
  });

  describe('called off before it is sent', () => {
    it('leaves the watch to be restored when aborted while a watch is in flight', async () => {
      answersAtOnce = false;
      const watching = channel.watch();
      await flush();
      channel.activate();
      const controller = new AbortController();
      const stopping = channel.stopWatching({}, { signal: controller.signal });
      controller.abort();
      await expect(stopping).rejects.toThrow();
      await answerInOrder();
      await watching;

      answersAtOnce = true;
      loseConnection();
      expect(channel.watchStatus).toBe(ChannelWatchStatus.WasWatching);
      await reconnect();

      expect(watch()).toEqual(WATCHED);
    });

    it('leaves the watch to be restored when aborted while the socket reconnects', async () => {
      await channel.watch();
      channel.activate();
      loseConnection();
      client.connectionIdManager.arm();
      const controller = new AbortController();
      const stopping = channel.stopWatching({}, { signal: controller.signal });
      await flush();
      controller.abort();
      await expect(stopping).rejects.toThrow();

      await reconnect();

      expect(kinds()).not.toContain('stop');
      expect(watch()).toEqual(WATCHED);
    });

    it('does nothing when aborted already', async () => {
      await channel.watch();
      const controller = new AbortController();
      controller.abort();

      await expect(
        channel.stopWatching({}, { signal: controller.signal }),
      ).rejects.toThrow();

      expect(kinds()).toEqual(['watch']);
      loseConnection();
      expect(channel.watchStatus).toBe(ChannelWatchStatus.WasWatching);
    });

    it('does not call off another stop', async () => {
      answersAtOnce = false;
      const watching = channel.watch();
      await flush();
      const controller = new AbortController();
      const aborted = channel.stopWatching({}, { signal: controller.signal });
      const stopping = channel.stopWatching();
      controller.abort();
      await expect(aborted).rejects.toThrow();

      expect(channel.isWatchStopped).toBe(true);
      await answerInOrder();
      await Promise.all([watching, stopping]);
      expect(watch()).toEqual(NOT_WATCHED);
    });

    it('sends nothing for an instance disposed while it waits', async () => {
      answersAtOnce = false;
      const watching = channel.watch().catch(() => undefined);
      await flush();
      const stopping = channel.stopWatching();
      client.channelManager.removeChannel(cid);
      channel = client.channelManager.ensure({ id: 'watched', type: 'messaging' });
      const watchingAgain = channel.watch();
      await flush();
      sent[1].respond();
      await watchingAgain;

      sent[0].respond();
      await expect(stopping).rejects.toThrow('pending disposal');
      await watching;
      await answerInOrder();

      expect(kinds()).toEqual(['watch', 'watch']);
      expect(watch()).toEqual(WATCHED);
    });
  });

  it('is remembered when the watch() that followed it was aborted before it was sent', async () => {
    await channel.watch();
    channel.activate();
    answersAtOnce = false;
    sent = [];
    const stopping = channel.stopWatching();
    const controller = new AbortController();
    const watching = channel.watch({}, { signal: controller.signal });
    controller.abort();
    await expect(watching).rejects.toThrow();
    await answerInOrder();
    await stopping;

    answersAtOnce = true;
    loseConnection();
    await reconnect();

    expect(watch()).toEqual(NOT_WATCHED);
  });

  describe('and a reload() that is dropped for one in flight', () => {
    beforeEach(async () => {
      await channel.watch();
      await channel.stopWatching();
      answersAtOnce = false;
      sent = [];
    });

    it('watches again when the one in flight does not', async () => {
      const refreshing = channel.reload({ watch: false });
      await flush();
      const reloading = channel.reload();

      await answerInOrder();

      await Promise.all([refreshing, reloading]);
      expect(kinds()).toEqual(['query', 'watch']);
      expect(watch()).toEqual(WATCHED);
    });

    it('watches again when a stop followed the one in flight', async () => {
      const first = channel.reload();
      await flush();
      const stopping = channel.stopWatching();
      const second = channel.reload();

      await answerInOrder();

      await Promise.all([first, stopping, second]);
      expect(kinds()).toEqual(['watch', 'stop', 'watch']);
      expect(watch()).toEqual(WATCHED);
    });

    it('ends up stopped when a stop follows that reload()', async () => {
      const refreshing = channel.reload({ watch: false });
      await flush();
      const reloading = channel.reload();
      const stopping = channel.stopWatching();

      await answerInOrder();

      await Promise.all([refreshing, reloading, stopping]);
      expect(watch()).toEqual(NOT_WATCHED);
    });

    it('sends nothing more when the one in flight watches', async () => {
      const first = channel.reload();
      await flush();
      const second = channel.reload();

      await answerInOrder();

      await Promise.all([first, second]);
      expect(kinds()).toEqual(['watch']);
      expect(watch()).toEqual(WATCHED);
    });
  });

  describe('and a jump that watches', () => {
    it('is sent after the retries of a jump in flight', async () => {
      vi.useFakeTimers();
      try {
        const settle = () => vi.advanceTimersByTimeAsync(0);
        answersAtOnce = false;
        channel.messagePaginator.updateConfig({ retryCount: 1 });
        const jumping = channel.messagePaginator.jumpToMessage('message', {
          watchChannel: true,
        });
        await settle();
        const stopping = channel.stopWatching();
        find('watch').fail();
        await settle();
        expect(kinds()).toEqual(['watch']);

        await vi.advanceTimersByTimeAsync(5000);
        expect(kinds()).toEqual(['watch', 'watch']);
        sent[1].respond();
        await settle();
        find('stop').respond();

        await Promise.all([jumping, stopping]);
        expect(kinds()).toEqual(['watch', 'watch', 'stop']);
        expect(watch()).toEqual(NOT_WATCHED);
      } finally {
        vi.useRealTimers();
      }
    });

    it('is followed by the watch of a jump called before it is answered', async () => {
      await channel.watch();
      answersAtOnce = false;
      sent = [];
      const stopping = channel.stopWatching();
      const jumping = channel.messagePaginator.jumpToMessage('message', {
        watchChannel: true,
      });

      await flush();
      await answerInOrder();

      await Promise.all([stopping, jumping]);
      expect(kinds()).toEqual(['stop', 'watch']);
      expect(watch()).toEqual(WATCHED);
    });

    it('is forgotten when it failed and a jump asks to watch', async () => {
      await channel.watch();
      channel.activate();
      answersAtOnce = false;
      sent = [];
      const stopping = channel.stopWatching();
      await flush();
      find('stop').fail();
      await expect(stopping).rejects.toThrow('Network Error');
      answersAtOnce = true;
      await channel.messagePaginator.jumpToMessage('message', { watchChannel: true });

      loseConnection();
      await reconnect();

      expect(watch()).toEqual(WATCHED);
    });
  });

  describe('held for a watch in flight, with a list or thread query', () => {
    const queries: [string, RequestKind, () => Promise<unknown>][] = [
      ['channel list', 'channels', () => client.queryChannelsAndHydrate({ watch: true })],
      ['thread', 'thread', () => client.getThreadAndHydrate({ message_id: 'message' })],
    ];

    it.each(queries)(
      'watches again for a %s query sent after it',
      async (_, kind, query) => {
        answersAtOnce = false;
        const watching = channel.watch();
        await flush();
        const stopping = channel.stopWatching();
        const querying = query();
        await flush();
        find(kind).respond();
        await querying;

        find('watch').respond();
        await flush();
        find('stop').respond();
        await Promise.all([watching, stopping]);
        await flush();
        sent[sent.length - 1].respond();
        await flush();

        expect(kinds()).toEqual(['watch', kind, 'stop', 'watch']);
        expect(watch()).toEqual(WATCHED);
        expect(channel.isWatchStopped).toBe(false);
      },
    );

    it.each(queries)(
      'stays stopped for a %s query sent before it',
      async (_, kind, query) => {
        answersAtOnce = false;
        const watching = channel.watch();
        const querying = query();
        await flush();
        const stopping = channel.stopWatching();
        find(kind).respond();
        await querying;

        find('watch').respond();
        await flush();
        find('stop').respond();
        await Promise.all([watching, stopping]);
        await flush();

        expect(kinds().filter((sentKind) => sentKind === 'watch')).toHaveLength(1);
        expect(watch()).toEqual(NOT_WATCHED);
      },
    );

    it('sends no extra watch when a watch() waits for the stop already', async () => {
      answersAtOnce = false;
      const watching = channel.watch();
      await flush();
      const stopping = channel.stopWatching();
      const querying = client.queryChannelsAndHydrate({ watch: true });
      const watchingAgain = channel.watch({ presence: true });
      await flush();
      find('channels').respond();
      await querying;

      await answerInOrder();

      await Promise.all([watching, stopping, watchingAgain]);
      expect(kinds()).toEqual(['watch', 'channels', 'stop', 'watch']);
      expect(watch()).toEqual(WATCHED);
    });
  });

  it('leaves an open thread to the recovery when the connection drops after it failed', async () => {
    await channel.watch();
    const thread = createThread();
    thread.registerSubscriptions();
    thread.activate();
    await flush();
    answersAtOnce = false;
    sent = [];
    const stopping = channel.stopWatching();
    await flush();
    find('stop').fail();
    await expect(stopping).rejects.toThrow('Network Error');
    const reload = vi.spyOn(thread, 'reload');

    loseConnection();

    expect(channel.watchStatus).toBe(ChannelWatchStatus.NotWatching);
    expect(reload).not.toHaveBeenCalled();
    expect(channel.isWatchStopped).toBe(true);
  });

  const ensureProvisional = () =>
    client.channelManager.ensure({
      members: [{ user_id: 'me' }, { user_id: 'ann' }],
      type: 'messaging',
    });

  it('stops the watch of an instance that takes this one over while the stop waits', async () => {
    answersAtOnce = false;
    const provisional = ensureProvisional();
    const watching = provisional.watch();
    await flush();
    const stopping = provisional.stopWatching();

    await answerInOrder();

    await Promise.all([watching, stopping]);
    expect(provisional.supersededBy).toBe(channel);
    expect(watch()).toEqual(NOT_WATCHED);
  });

  it('stops the watch of the instance that took this one over', async () => {
    const provisional = ensureProvisional();
    await provisional.watch();
    expect(provisional.supersededBy).toBe(channel);
    expect(watch()).toEqual(WATCHED);

    await provisional.stopWatching();

    expect(watch()).toEqual(NOT_WATCHED);
  });

  it('hands a watch() that waits for it to the instance that takes this one over', async () => {
    answersAtOnce = false;
    const provisional = ensureProvisional();
    const mounted = provisional.watch();
    await flush();
    const unmounted = provisional.stopWatching();
    const remounted = provisional.watch();

    await answerInOrder();

    await Promise.all([mounted, unmounted]);
    expect(await remounted).toBe(channel);
    expect(kinds()).toEqual(['watch', 'stop', 'watch']);
    expect(watch()).toEqual(WATCHED);
    expect(channel.isWatchStopped).toBe(false);
  });
});
