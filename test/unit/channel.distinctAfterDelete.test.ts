import { AxiosError } from 'axios';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ChannelWatchStatus } from '../../src';
import type { Channel, StreamChat } from '../../src';
import { generateChannel } from './test-utils/generateChannel';
import { generateMember } from './test-utils/generateMember';
import { generateMsg } from './test-utils/generateMessage';
import { generateUser } from './test-utils/generateUser';
import { getClientWithUser } from './test-utils/getClient';

const RESERVED_ID_MESSAGE =
  'GetOrCreateChannel failed with error: "Cannot create a channel with a \'!\' in the ID, this is a reserved character."';

const apiError = (message: string) => {
  const response = { status: 400, data: { code: 4, message, StatusCode: 400 } };
  return new AxiosError(
    'Request failed with status code 400',
    'ERR_BAD_REQUEST',
    undefined,
    undefined,
    response as never,
  );
};

type Config = {
  data?: { data?: { members?: unknown }; messages?: unknown };
  method: string;
  url: string;
};

/**
 * GetStream/stream-chat-js#1098: a distinct channel (`!members-` ID) deleted without this client
 * hearing of it stayed cached, so asking for it again by the same members queried it by ID, which
 * the server refuses for a `!` ID. It creates a distinct channel again only when asked by members.
 */
describe('distinct channel asked for again after it was deleted', () => {
  const distinctId = '!members-hash';
  const distinctCid = `messaging:${distinctId}`;
  const members = ['ann', 'bob'];
  const deletedAt = 1_700_000_000_000_000_000;
  let client: StreamChat;
  let request: ReturnType<typeof vi.fn>;
  /** The server no longer has the channel. */
  let deleted: boolean;
  /** What a by-ID query of the missing channel fails with. */
  let byIdError: string;
  /** The channel whose distinct request is in flight, and its ID then. */
  let tracked: Channel | undefined;
  let idDuringDistinctRequest: string | undefined;

  const response = (
    messages: ReturnType<typeof generateMsg>[] = [],
    truncated_at?: number,
  ) =>
    generateChannel({
      channel: { id: distinctId, truncated_at, type: 'messaging' },
      members: members.map((id) => generateMember({ user: generateUser({ id }) })),
      messages,
    });

  const calls = () =>
    request.mock.calls.map(([config]: [Config]) => {
      const path = config.url.replace(/^.*\/api\/v2\/chat/, '');
      return `${config.method.toUpperCase()} ${decodeURIComponent(path)}`;
    });
  const body = (index: number) => (request.mock.calls[index][0] as Config).data;

  beforeEach(() => {
    client = getClientWithUser({ id: 'ann' }) as StreamChat;
    deleted = false;
    byIdError = RESERVED_ID_MESSAGE;
    tracked = undefined;
    idDuringDistinctRequest = undefined;
    request = vi.fn().mockImplementation(async (config: Config) => {
      const url = decodeURIComponent(config.url);
      if (config.method.toLowerCase() === 'delete') {
        const cid = url.replace(/^.*\/channels\/([^/]+)\/([^/?]+).*$/, '$1:$2');
        return { data: { channel: { cid, deleted_at: deletedAt }, duration: '' } };
      }
      const byId = url.includes(`/channels/messaging/${distinctId}/`);
      if (byId && deleted) throw apiError(byIdError);
      if (!byId) idDuringDistinctRequest = tracked?.id;
      // A channel created again starts empty, truncated at the deletion.
      return {
        data: deleted
          ? response([], deletedAt)
          : response([generateMsg({ id: 'old', text: 'before the delete' })]),
        status: 201,
      };
    });
    vi.spyOn(client.axiosInstance, 'request').mockImplementation(request as never);
  });

  /** A distinct channel created by members, with a message loaded. */
  const createFromMembers = async () => {
    const channel = client.channel('messaging', { members });
    await channel.watch();
    request.mockClear();
    tracked = channel;
    return channel;
  };

  /** A distinct channel loaded by ID, as a channel list holds it: never asked for by members. */
  const loadById = async () => {
    const channel = client.channel('messaging', distinctId);
    await channel.watch();
    request.mockClear();
    return channel;
  };

  const deletionEvent = (cid: string, deleted_at: number) =>
    ({
      channel: { cid, deleted_at },
      cid,
      type: 'channel.deleted',
    }) as never;

  describe('when it was deleted elsewhere (no channel.deleted event)', () => {
    it('creates it again through the distinct endpoint, keeping its ID meanwhile', async () => {
      const first = await createFromMembers();
      deleted = true;

      const second = client.channel('messaging', { members });
      expect(second).toBe(first);
      await expect(second.create()).resolves.toBeDefined();

      expect(calls()).toEqual([
        `POST /channels/messaging/${distinctId}/query`,
        'POST /channels/messaging/query',
      ]);
      expect(body(1)?.data?.members).toEqual(['ann', 'bob']);
      expect(idDuringDistinctRequest).toBe(distinctId);
      expect(second.id).toBe(distinctId);
      expect(client.channelManager.get(distinctCid)).toBe(second);
    });

    it("drops the deleted channel's messages when watching it again", async () => {
      const channel = await createFromMembers();
      expect(channel.messagePaginator.getItem('old')).toBeDefined();
      deleted = true;
      // as after a dropped connection: the watch is sent again
      channel.watchStatus = ChannelWatchStatus.WasWatching;

      await channel.watch();

      expect(calls()).toEqual([
        `POST /channels/messaging/${distinctId}/query`,
        'POST /channels/messaging/query',
      ]);
      expect(channel.messagePaginator.getItem('old')).toBeUndefined();
      expect(channel.watchStatus).toBe(ChannelWatchStatus.Watching);
    });

    it('drops the deleted channel from the offline DB', async () => {
      const channel = await createFromMembers();
      const executeQuerySafely = vi.fn();
      client.offlineDb = { executeQuerySafely } as never;
      deleted = true;

      await channel.query({});

      expect(executeQuerySafely).toHaveBeenCalledWith(expect.any(Function), {
        method: 'deleteChannel',
      });
    });

    it("leaves out the deleted channel's message cursors", async () => {
      const channel = await createFromMembers();
      deleted = true;

      await channel.query({ messages: { id_lt: 'old', limit: 5 } });

      expect(body(0)?.messages).toEqual({ id_lt: 'old', limit: 5 });
      expect(body(1)?.messages).toEqual({ limit: 5 });
    });

    it('sends by ID again afterwards, with its own data', async () => {
      const channel = await createFromMembers();
      deleted = true;
      await channel.query({});
      deleted = false;
      request.mockClear();

      await channel.query({});

      expect(calls()).toEqual([`POST /channels/messaging/${distinctId}/query`]);
      expect(body(0)?.data).toEqual({ members: ['ann', 'bob'] });
    });

    it('creates it again by the members a list instance was last asked for by', async () => {
      const listed = await loadById();
      expect(client.channel('messaging', { members: ['bob', 'ann'] })).toBe(listed);
      deleted = true;

      await listed.query({});

      expect(body(1)?.data?.members).toEqual(['bob', 'ann']);
    });

    it('does not create again a channel never asked for by members', async () => {
      const listed = await loadById();
      deleted = true;

      await expect(listed.query({})).rejects.toThrow("'!' in the ID");

      expect(calls()).toEqual([`POST /channels/messaging/${distinctId}/query`]);
    });

    it('does not create it again on a reload (reconnect)', async () => {
      const channel = await createFromMembers();
      deleted = true;

      await expect(channel.reload()).rejects.toThrow("'!' in the ID");

      expect(calls()).toEqual([`POST /channels/messaging/${distinctId}/query`]);
      expect(channel.messagePaginator.getItem('old')).toBeDefined();
    });

    it('keeps its ID when creating it again fails too', async () => {
      const channel = await createFromMembers();
      deleted = true;
      request.mockImplementationOnce(async () => {
        throw apiError(RESERVED_ID_MESSAGE);
      });
      request.mockImplementationOnce(async () => {
        throw apiError('GetOrCreateChannel failed with error: "not allowed"');
      });

      await expect(channel.query({})).rejects.toThrow('not allowed');

      expect(channel.id).toBe(distinctId);
      expect(channel.isProvisional).toBe(false);
    });

    it('does not retry any other error', async () => {
      const channel = await createFromMembers();
      deleted = true;
      byIdError = 'GetOrCreateChannel failed with error: "something else"';

      await expect(channel.query({})).rejects.toThrow('something else');

      expect(calls()).toEqual([`POST /channels/messaging/${distinctId}/query`]);
    });

    it('does not retry a channel with an ID of its own', async () => {
      const channel = client.channel('messaging', 'general');
      request.mockImplementationOnce(async () => {
        throw apiError(RESERVED_ID_MESSAGE);
      });

      await expect(channel.query({})).rejects.toThrow("'!' in the ID");

      expect(calls()).toEqual(['POST /channels/messaging/general/query']);
    });
  });

  describe('when this client deleted it', () => {
    it('hands out a fresh instance for the same members, created by members', async () => {
      const first = await createFromMembers();

      await first.delete();
      deleted = true;

      expect(first.pendingDisposal).toBe(true);
      expect(client.channelManager.get(distinctCid)).toBeUndefined();

      const second = client.channel('messaging', { members });
      expect(second).not.toBe(first);
      request.mockClear();
      await second.create();

      expect(calls()).toEqual(['POST /channels/messaging/query']);
      expect(client.channelManager.get(distinctCid)).toBe(second);
    });

    it('drops the stored instance when deleted through one it superseded', async () => {
      const stored = await loadById();
      const provisional = client.channel('messaging', { members: ['carl', 'dan'] });
      // the server answers with the cid `stored` holds, so `stored` takes over
      expect(await provisional.watch()).toBe(stored);
      expect(provisional.supersededBy).toBe(stored);

      await provisional.delete();

      expect(stored.pendingDisposal).toBe(true);
      expect(client.channelManager.get(distinctCid)).toBeUndefined();
      expect(client.channel('messaging', { members })).not.toBe(stored);
    });

    it('hands out a fresh instance for the same ID', async () => {
      const first = client.channel('messaging', 'general');

      await first.delete();

      expect(client.channel('messaging', 'general')).not.toBe(first);
    });

    it('drops it from the offline DB', async () => {
      const channel = await createFromMembers();
      const executeQuerySafely = vi.fn();
      client.offlineDb = { executeQuerySafely } as never;

      await channel.delete();

      expect(executeQuerySafely).toHaveBeenCalledWith(expect.any(Function), {
        method: 'deleteChannel',
      });
    });

    it('keeps the instance when the delete fails', async () => {
      const channel = await createFromMembers();
      request.mockImplementationOnce(async () => {
        throw apiError('not allowed');
      });

      await expect(channel.delete()).rejects.toThrow('not allowed');

      expect(channel.pendingDisposal).toBe(false);
      expect(client.channelManager.get(distinctCid)).toBe(channel);
    });

    describe("and the deletion's event arrives before the response", () => {
      /** The server sends `channel.deleted` first, then answers the delete request. */
      const sendEventBeforeResponse = () =>
        request.mockImplementationOnce(async () => {
          client.dispatchEvent(deletionEvent(distinctCid, deletedAt));
          deleted = true;
          return {
            data: { channel: { cid: distinctCid, deleted_at: deletedAt }, duration: '' },
          };
        });

      it('resolves with the response, with the channel dropped', async () => {
        const channel = await createFromMembers();
        const executeQuerySafely = vi.fn();
        client.offlineDb = { executeQuerySafely } as never;
        sendEventBeforeResponse();

        await expect(channel.delete()).resolves.toMatchObject({
          channel: { cid: distinctCid },
        });

        expect(channel.pendingDisposal).toBe(true);
        expect(client.channelManager.get(distinctCid)).toBeUndefined();
        expect(executeQuerySafely).toHaveBeenCalledWith(expect.any(Function), {
          method: 'deleteChannel',
        });
      });

      it('leaves an instance a listener asked for meanwhile alone', async () => {
        const channel = await createFromMembers();
        let again: Channel | undefined;
        client.on('channel.deleted', () => {
          again = client.channel('messaging', distinctId);
        });
        const executeQuerySafely = vi.fn();
        client.offlineDb = { executeQuerySafely } as never;
        sendEventBeforeResponse();

        await channel.delete();

        expect(again).not.toBe(channel);
        expect(again?.pendingDisposal).toBe(false);
        expect(client.channelManager.get(distinctCid)).toBe(again);
        // its rows may be stored already
        expect(executeQuerySafely).not.toHaveBeenCalledWith(expect.any(Function), {
          method: 'deleteChannel',
        });
      });
    });

    it('drops an instance that replaced it during the request without a deletion event', async () => {
      const channel = client.channel('messaging', 'general');
      const executeQuerySafely = vi.fn();
      client.offlineDb = { executeQuerySafely } as never;
      let replacement: Channel | undefined;
      request.mockImplementationOnce(async () => {
        client.channelManager.releaseUnusedChannels();
        replacement = client.channel('messaging', 'general');
        return { data: { duration: '' } };
      });

      await channel.delete();

      expect(replacement).not.toBe(channel);
      expect(replacement?.pendingDisposal).toBe(true);
      expect(client.channelManager.get('messaging:general')).toBeUndefined();
      expect(executeQuerySafely).toHaveBeenCalledWith(expect.any(Function), {
        method: 'deleteChannel',
      });
    });

    it('drops the channel when only disconnected during the request', async () => {
      const channel = await createFromMembers();
      request.mockImplementationOnce(async () => {
        channel.disconnect();
        return { data: { duration: '' } };
      });

      await channel.delete();

      expect(client.channelManager.get(distinctCid)).toBeUndefined();
    });

    it('is refused on a disposed instance before the request goes out', async () => {
      const channel = await createFromMembers();
      channel.disconnect();

      await expect(channel.delete()).rejects.toThrow(/pending disposal/);

      expect(request).not.toHaveBeenCalled();
    });

    describe("and the deletion's event arrives late", () => {
      /** Deleted with `channel.delete()`, then created again by the same members. */
      const createAgain = async () => {
        const first = await createFromMembers();
        await first.delete();
        deleted = true;
        const again = client.channel('messaging', { members });
        await again.create();
        return again;
      };

      it('leaves the instance created again alone, telling listeners still', async () => {
        const again = await createAgain();
        const clientListener = vi.fn();
        const channelListener = vi.fn();
        client.on('channel.deleted', clientListener);
        again.on('channel.deleted', channelListener);
        const executeQuerySafely = vi.fn();
        client.offlineDb = { executeQuerySafely } as never;

        client.dispatchEvent(deletionEvent(distinctCid, deletedAt));

        expect(again.pendingDisposal).toBe(false);
        expect(client.channelManager.get(distinctCid)).toBe(again);
        expect(clientListener).toHaveBeenCalledTimes(1);
        expect(channelListener).toHaveBeenCalledTimes(1);
        // the offline DB judges it itself (`handleEvent`)
        expect(executeQuerySafely).toHaveBeenCalledWith(expect.any(Function), {
          method: 'handleEvent;channel.deleted',
        });
      });

      it('still applies a later deletion of the channel created again', async () => {
        const again = await createAgain();

        client.dispatchEvent(deletionEvent(distinctCid, deletedAt + 1_000_000_000));

        expect(again.pendingDisposal).toBe(true);
        expect(client.channelManager.get(distinctCid)).toBeUndefined();
      });
    });
  });

  describe('when another client deleted it', () => {
    it('applies the deletion', async () => {
      const channel = await createFromMembers();

      client.dispatchEvent(deletionEvent(distinctCid, deletedAt));

      expect(channel.pendingDisposal).toBe(true);
      expect(client.channelManager.get(distinctCid)).toBeUndefined();
    });

    it('applies it to a channel truncated before', async () => {
      const channel = await createFromMembers();
      channel.data = {
        ...channel.data,
        truncated_at: (deletedAt - 1_000_000_000) as never,
      };

      client.dispatchEvent(deletionEvent(distinctCid, deletedAt));

      expect(channel.pendingDisposal).toBe(true);
    });
  });
});
