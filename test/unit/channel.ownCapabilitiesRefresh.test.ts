import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getClientWithUser } from './test-utils/getClient';
import { generateMsg } from './test-utils/generateMessage';
import { formatMessage } from '../../src/utils';
import type { Channel, ChannelMemberResponse, Event, StreamChat } from '../../src';

// The server grants `read-events` to everyone in a channel type with read events on, and
// `mark-read` only to active members. `mark-read` is not in the generated
// `ChannelOwnCapability` union yet.
const NON_MEMBER = ['read-events'];
const MEMBER = ['read-events', 'mark-read'];

const ownUser = { id: 'user' };
const otherUser = { id: 'other' };

const member = (overrides: Partial<ChannelMemberResponse> = {}) =>
  ({
    banned: false,
    channel_role: 'channel_member',
    created_at: 1,
    notifications_muted: false,
    shadow_banned: false,
    updated_at: 1,
    user: ownUser,
    user_id: ownUser.id,
    ...overrides,
  }) as ChannelMemberResponse;

/** Lets the detached refresh, and a newer one, run to the end. */
const settle = async () => {
  for (let i = 0; i < 5; i++) await new Promise((resolve) => setTimeout(resolve, 0));
};

describe('Channel own capabilities refresh on a membership change', () => {
  let client: StreamChat;
  let channel: Channel;

  const respondWith = (ownCapabilities: string[], membership = member()) =>
    vi.spyOn(channel, 'getOrCreate').mockResolvedValue({
      channel: {
        ...channel.data,
        cid: channel.cid,
        id: channel.id,
        own_capabilities: ownCapabilities,
      },
      duration: '',
      members: [],
      membership,
      messages: [],
      pinned_messages: [],
    } as never);

  const dispatch = (event: Partial<Event>) =>
    client.dispatchEvent({ cid: channel.cid, created_at: 1, ...event } as Event);

  beforeEach(() => {
    client = getClientWithUser(ownUser);
    channel = client.channelManager.ensure({ type: 'livestream', id: 'live' });
    channel.initialized = true;
    channel.data = { ...channel.data, own_capabilities: NON_MEMBER } as never;
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each([
    ['member.added', { member: member(), type: 'member.added' }],
    [
      'notification.added_to_channel',
      { member: member(), type: 'notification.added_to_channel' },
    ],
    [
      'notification.invite_accepted',
      {
        member: member({ invite_accepted_at: 2, invited: true }),
        type: 'notification.invite_accepted',
      },
    ],
  ])(
    'a user who joins through %s gets markReadEnabled without a reload',
    async (_, event) => {
      const getOrCreate = respondWith(MEMBER);
      expect(channel.markReadEnabled).toBe(false);

      dispatch(event as Partial<Event>);
      await settle();

      expect(getOrCreate).toHaveBeenCalledTimes(1);
      expect(getOrCreate.mock.calls[0][0]).toMatchObject({
        presence: false,
        state: false,
        watch: false,
      });
      expect(channel.markReadEnabled).toBe(true);
      expect(channel.state.membership).toEqual(member());
    },
  );

  it('turns markReadEnabled off for a user who rejects an invite', async () => {
    channel.data = { ...channel.data, own_capabilities: MEMBER } as never;
    channel.state.membership = member({ invited: true });
    const rejected = member({ invite_rejected_at: 2, invited: true });
    respondWith(NON_MEMBER, rejected);

    dispatch({ member: rejected, type: 'notification.invite_rejected' });
    await settle();

    expect(channel.markReadEnabled).toBe(false);
  });

  it('keeps the messages, pagination, members, pinned messages and read state', async () => {
    const message = formatMessage(generateMsg({ cid: channel.cid, user: otherUser }));
    channel.messagePaginator.ingestPage({ page: [message], setActive: true });
    channel.pinnedMessagesPaginator.placeExternalQueryPage(
      [formatMessage(generateMsg({ cid: channel.cid, pinned: true, user: otherUser }))],
      channel.pinnedMessagesPaginator.pageSize,
    );
    channel.state.members = {
      [otherUser.id]: member({ user: otherUser, user_id: otherUser.id }),
    };
    const membersBefore = channel.state.members;
    const pinnedBefore = channel.pinnedMessagesPaginator.state.getLatestValue().items;
    channel.state.read = {
      [ownUser.id]: { last_read: 5, unread_messages: 3, user: ownUser },
    } as never;
    const itemsBefore = channel.messagePaginator.state.getLatestValue().items;
    respondWith(MEMBER);

    dispatch({ member: member(), type: 'member.added' });
    await settle();

    expect(channel.messagePaginator.state.getLatestValue().items).toBe(itemsBefore);
    expect(channel.pinnedMessagesPaginator.state.getLatestValue().items).toBe(
      pinnedBefore,
    );
    expect(pinnedBefore).toHaveLength(1);
    // the own user joins `members` from the event, the rest stays
    expect(channel.state.members[otherUser.id]).toBe(membersBefore[otherUser.id]);
    expect(channel.state.read[ownUser.id]).toMatchObject({
      last_read: 5,
      unread_messages: 3,
    });
  });

  it('sends one query for the events one membership change brings', async () => {
    const getOrCreate = respondWith(MEMBER);

    dispatch({ member: member(), type: 'member.added' });
    dispatch({ member: member(), type: 'notification.added_to_channel' });
    await settle();
    // the same change arriving after the query finished
    dispatch({ member: member(), type: 'member.updated' });
    await settle();

    expect(getOrCreate).toHaveBeenCalledTimes(1);
  });

  it('runs one more query for a change during the query and applies only the newest response', async () => {
    const responses: Array<(value: unknown) => void> = [];
    const getOrCreate = vi.spyOn(channel, 'getOrCreate').mockImplementation(
      () =>
        new Promise((resolve) => {
          responses.push(resolve);
        }) as never,
    );
    const moderator = member({ channel_role: 'channel_moderator' });

    dispatch({ member: member({ invited: true }), type: 'member.added' });
    dispatch({
      member: member({ invite_accepted_at: 2, invited: true }),
      type: 'member.updated',
    });
    dispatch({ member: moderator, type: 'member.updated' });
    expect(getOrCreate).toHaveBeenCalledTimes(1);

    // the superseded query finishes: its response is dropped and the newest call runs
    responses[0]({
      channel: { cid: channel.cid, id: channel.id, own_capabilities: MEMBER },
      membership: member({ invited: true }),
    });
    await settle();
    expect(getOrCreate).toHaveBeenCalledTimes(2);
    expect(channel.data?.own_capabilities).toEqual(NON_MEMBER);
    expect(channel.state.membership).toEqual(moderator);

    const newest = member({ channel_role: 'channel_moderator', invite_accepted_at: 2 });
    responses[1]({
      channel: { cid: channel.cid, id: channel.id, own_capabilities: MEMBER },
      membership: newest,
    });
    await settle();

    expect(getOrCreate).toHaveBeenCalledTimes(2);
    expect(channel.markReadEnabled).toBe(true);
    expect(channel.state.membership).toEqual(newest);
  });

  it('keeps the refreshes of two clients on the same channel apart', async () => {
    const otherClient = getClientWithUser(otherUser);
    const otherChannel = otherClient.channelManager.ensure({
      type: 'livestream',
      id: 'live',
    });
    otherChannel.initialized = true;
    otherChannel.data = { ...otherChannel.data, own_capabilities: NON_MEMBER } as never;
    respondWith(MEMBER);
    vi.spyOn(otherChannel, 'getOrCreate').mockResolvedValue({
      channel: { cid: otherChannel.cid, id: otherChannel.id, own_capabilities: MEMBER },
      membership: member({ user: otherUser, user_id: otherUser.id }),
    } as never);

    dispatch({ member: member(), type: 'member.added' });
    otherClient.dispatchEvent({
      cid: otherChannel.cid,
      created_at: 1,
      member: member({ user: otherUser, user_id: otherUser.id }),
      type: 'member.added',
    } as Event);
    await settle();

    expect(channel.markReadEnabled).toBe(true);
    expect(otherChannel.markReadEnabled).toBe(true);
  });

  it('sends no query for a member update that cannot change the capabilities', async () => {
    channel.state.membership = member();
    const getOrCreate = respondWith(MEMBER);

    dispatch({ member: member({ pinned_at: 2 }), type: 'member.updated' });
    dispatch({
      member: member({ archived_at: 3, notifications_muted: true }),
      type: 'member.updated',
    });
    await settle();

    expect(getOrCreate).not.toHaveBeenCalled();
  });

  it("sends no query for another user's membership", async () => {
    const getOrCreate = respondWith(MEMBER);

    dispatch({
      member: member({ user: otherUser, user_id: otherUser.id }),
      type: 'member.added',
    });
    await settle();

    expect(getOrCreate).not.toHaveBeenCalled();
  });

  it('applies nothing when the channel is disposed while the query is in flight', async () => {
    let resolve: (value: unknown) => void = () => undefined;
    vi.spyOn(channel, 'getOrCreate').mockReturnValue(
      new Promise((r) => {
        resolve = r;
      }) as never,
    );

    dispatch({ member: member(), type: 'member.added' });
    channel.disconnect();
    resolve({
      channel: { cid: channel.cid, id: channel.id, own_capabilities: MEMBER },
      membership: member({ channel_role: 'channel_moderator' }),
    });
    await settle();

    expect(channel.data?.own_capabilities).toEqual(NON_MEMBER);
    expect(channel.state.membership).toEqual(member());
  });

  it('sends no newer query once the channel is disposed while an older one runs', async () => {
    const responses: Array<(value: unknown) => void> = [];
    const getOrCreate = vi.spyOn(channel, 'getOrCreate').mockImplementation(
      () =>
        new Promise((resolve) => {
          responses.push(resolve);
        }) as never,
    );

    dispatch({ member: member({ invited: true }), type: 'member.added' });
    dispatch({
      member: member({ invite_accepted_at: 2, invited: true }),
      type: 'member.updated',
    });
    channel.disconnect();
    responses[0]({
      channel: { cid: channel.cid, id: channel.id, own_capabilities: MEMBER },
      membership: member({ invited: true }),
    });
    await settle();

    expect(getOrCreate).toHaveBeenCalledTimes(1);
    expect(channel.data?.own_capabilities).toEqual(NON_MEMBER);
  });

  it('refreshes again on the next change after a failed query', async () => {
    const getOrCreate = respondWith(MEMBER);
    getOrCreate.mockRejectedValueOnce(new Error('offline'));

    dispatch({ member: member({ invited: true }), type: 'member.added' });
    await settle();
    expect(channel.markReadEnabled).toBe(false);

    dispatch({
      member: member({ invite_accepted_at: 2, invited: true }),
      type: 'member.updated',
    });
    await settle();

    expect(getOrCreate).toHaveBeenCalledTimes(2);
    expect(channel.markReadEnabled).toBe(true);
  });

  it('sends no query for a channel that is not initialized yet', async () => {
    channel.initialized = false;
    const getOrCreate = respondWith(MEMBER);

    dispatch({ member: member(), type: 'notification.added_to_channel' });
    await settle();

    expect(getOrCreate).not.toHaveBeenCalled();
  });
});
