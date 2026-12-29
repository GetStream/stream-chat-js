import { generateChannel } from './test-utils/generateChannel';
import { generateMember } from './test-utils/generateMember';
import { generateMsg } from './test-utils/generateMessage';
import { generateUser } from './test-utils/generateUser';
import { getClientWithUser } from './test-utils/getClient';
import { getOrCreateChannelApi } from './test-utils/getOrCreateChannelApi';
import sinon from 'sinon';
import { mockChannelQueryResponse } from './test-utils/mockChannelQueryResponse';

import { Channel, ChannelState, ChannelWatchStatus, StreamChat } from '../../src';
import { StateStore } from '@stream-io/state-store';
import { StableWSConnection } from '../../src/connection';
import {
	DEFAULT_QUERY_CHANNEL_MESSAGE_LIST_PAGE_SIZE,
	DEFAULT_QUERY_CHANNELS_MS_BETWEEN_RETRIES,
} from '../../src/constants';
import { MockOfflineDB } from './offline-support/MockOfflineDB';
import { formatMessage, generateUUIDv4 as uuidv4 } from '../../src/utils';

import { describe, beforeEach, afterEach, it, expect, vi } from 'vitest';
import { convertDateToTimestamp } from './test-utils/time';
import { msToNs } from '../../src/utils/time';
import { chatLoggerSystem } from '../../src/logger';

// Seed the channel's messagePaginator "latest" (head) window from raw generated messages. The
// unread/latest-message readers now source from
// `messagePaginator.anchoredHeadItems`/`anchoredHeadItem`, so tests populate the paginator
// (formatted) rather than the legacy `state.addMessagesSorted`.
const seedLatestWindow = (channel, messages) =>
	channel.messagePaginator.ingestPage({
		page: messages.map((m) => formatMessage(m)),
		isHead: true,
		isTail: true,
		setActive: true,
	});

// The own unread count is derived from `read[ownUserId].unread_messages` (there is no separate
// counter to assign), so seed it through the own read row.
const seedOwnUnreadCount = (channel, unread_messages) => {
	const ownUser = channel.getClient().user;
	channel.state.read = {
		...channel.state.read,
		[ownUser.id]: {
			last_read: convertDateToTimestamp(new Date(0)),
			user: ownUser,
			...channel.state.read[ownUser.id],
			unread_messages,
		},
	};
};

describe('Channel count unread', function () {
	let lastRead;
	let ignoredMessages;
	let user;
	let channel;
	let client;
	beforeEach(() => {
		user = { id: 'user' };
		lastRead = convertDateToTimestamp('2020-01-01T00:00:00');
		const channelResponse = generateChannel();

		client = new StreamChat('apiKey');
		client.user = user;
		client.user = { id: 'user' };
		client.userMuteStatus = (targetId) => targetId.startsWith('mute');

		channel = client.channelManager.ensure({
			type: channelResponse.channel.type,
			id: channelResponse.channel.id,
		});
		channel.initialized = true;
		channel.lastRead = () => lastRead;
		channel.data.own_capabilities = ['mark-delivered', 'mark-read', 'read-events'];

		ignoredMessages = [
			generateMsg({ date: '2018-01-01T00:00:00', mentioned_users: [user] }),
			generateMsg({ date: '2019-01-01T00:00:00' }),
			generateMsg({ date: '2020-01-01T00:00:00' }),
			generateMsg({
				date: '2023-01-01T00:00:00',
				shadowed: true,
				mentioned_users: [user],
			}),
			generateMsg({
				date: '2024-01-01T00:00:00',
				silent: true,
				mentioned_users: [user],
			}),
			generateMsg({
				date: '2025-01-01T00:00:00',
				user: { id: 'mute1' },
				mentioned_users: [user],
			}),
		];
	});

	it('_countMessageAsUnread should return false shadowed or silent messages', function () {
		expect(channel._countMessageAsUnread({ shadowed: true })).not.to.be.ok;
		expect(channel._countMessageAsUnread({ silent: true })).not.to.be.ok;
	});

	it('_countMessageAsUnread should return false for current user messages', function () {
		expect(channel._countMessageAsUnread({ user })).not.to.be.ok;
	});

	it('_countMessageAsUnread should return true for system messages', function () {
		expect(channel._countMessageAsUnread({ type: 'system' })).to.be.true;
	});

	it('_countMessageAsUnread should return false for muted user', function () {
		expect(channel._countMessageAsUnread({ user: { id: 'mute1' } })).not.to.be.ok;
	});

	it('_countMessageAsUnread should return false for channel with read_events off', function () {
		const channel = client.channelManager.ensure({
			type: 'messaging',
			data: {
				members: ['tommaso'],
				own_capabilities: [],
			},
		});
		expect(channel._countMessageAsUnread({ user: { id: 'random' } })).not.to.be.ok;
	});

	it('_countUnreadAmong counts the messages after the last read that count as unread', function () {
		const other = { id: 'other' };
		const messages = [
			{ id: 'before', user: other, created_at: 1, type: 'regular' },
			{ id: 'after', user: other, created_at: 3, type: 'regular' },
			{ id: 'own', user, created_at: 3, type: 'regular' },
			{ id: 'deleted', user: other, created_at: 3, type: 'deleted' },
			{ id: 'muted', user: { id: 'mute1' }, created_at: 3, type: 'regular' },
		];
		expect(channel._countUnreadAmong(messages, 2)).toBe(1);
	});

	it('_countMessageAsUnread should return true for unmuted user', function () {
		expect(channel._countMessageAsUnread({ user: { id: 'unmute' } })).to.be.ok;
	});

	it('_countMessageAsUnread should return false for muted channel', function () {
		client.mutedChannels = [{ user, channel }];
		expect(channel._countMessageAsUnread({ user: { id: 'unmute' } })).not.to.be.ok;
	});

	it('_countMessageAsUnread should return true for unmuted channel', function () {
		client.mutedChannels = [];
		expect(channel._countMessageAsUnread({ user: { id: 'unmute' } })).to.be.ok;
	});

	it('_countMessageAsUnread should return true for other messages', function () {
		expect(
			channel._countMessageAsUnread({
				shadowed: false,
				silent: false,
				user: { id: 'random' },
			}),
		).to.be.ok;
	});

	it('countUnread should return state.unreadCount without lastRead', function () {
		expect(channel.countUnread()).to.be.equal(channel.state.unreadCount);
		seedOwnUnreadCount(channel, 10);
		expect(channel.countUnread()).to.be.equal(10);
		seedOwnUnreadCount(channel, 0);
	});

	it('countUnread should return correct count', function () {
		expect(channel.countUnread(lastRead)).to.be.equal(0);
		// ignoredMessages (shadowed/silent/muted/at-or-before lastRead) must not be counted
		seedLatestWindow(channel, [
			...ignoredMessages,
			generateMsg({ date: '2021-01-01T00:00:00' }),
			generateMsg({ date: '2022-01-01T00:00:00' }),
		]);
		expect(channel.countUnread(lastRead)).to.be.equal(2);
	});

	it('countUnread should count from the epoch when lastRead is 0, not fall back to the cache', function () {
		// `0` is the epoch sentinel the read-state seeding writes for a channel with no own read row
		// ("nothing has been read"). A truthiness guard here reads it as "no argument supplied" and
		// returns the cached aggregate instead of counting — so a channel opened uninitialized or with
		// `state: false` reports the wrong unread count.
		seedOwnUnreadCount(channel, 99);
		seedLatestWindow(channel, [
			...ignoredMessages,
			generateMsg({ date: '2021-01-01T00:00:00' }),
			generateMsg({ date: '2022-01-01T00:00:00' }),
		]);

		// Against the epoch every countable message is newer, so the three date-excluded ones join the
		// two added here (5); only the shadowed/silent/muted three stay out. Crucially the answer is a
		// real count, not the seeded 99 the cache would have returned.
		expect(channel.countUnread(0)).to.be.equal(5);
		expect(channel.countUnread(0)).not.to.be.equal(99);
		seedOwnUnreadCount(channel, 0);
	});

	it('countUnread should read the latest window, not the active one', () => {
		expect(channel.countUnread(lastRead)).to.be.equal(0);
		// latest (head) window
		channel.messagePaginator.ingestPage({
			page: [
				...ignoredMessages,
				generateMsg({ date: '2026-01-01T00:00:00' }),
				generateMsg({ date: '2026-02-01T00:00:00' }),
			].map((m) => formatMessage(m)),
			isHead: true,
			setActive: false,
		});
		// a separate, older window becomes the active (current) one
		channel.messagePaginator.ingestPage({
			page: [formatMessage(generateMsg({ date: '2006-01-01T00:00:00' }))],
			setActive: true,
		});

		expect(channel.countUnread(lastRead)).to.be.equal(2);
	});

	it('countUnreadMentions should return correct count', function () {
		expect(channel.countUnreadMentions()).to.be.equal(0);
		seedLatestWindow(channel, [
			...ignoredMessages,
			generateMsg({
				date: '2021-01-01T00:00:00',
				mentioned_users: [user, { id: 'random' }],
			}),
			generateMsg({
				date: '2022-01-01T00:00:00',
				mentioned_users: [{ id: 'random' }],
			}),
		]);
		expect(channel.countUnreadMentions()).to.be.equal(1);
	});

	it('countUnreadMentions should read the latest window, not the active one', () => {
		expect(channel.countUnreadMentions()).to.be.equal(0);
		// latest (head) window contains the mention
		channel.messagePaginator.ingestPage({
			page: [
				...ignoredMessages,
				generateMsg({
					date: '2021-01-01T00:00:00',
					mentioned_users: [user, { id: 'random' }],
				}),
				generateMsg({ date: '2022-01-01T00:00:00' }),
			].map((m) => formatMessage(m)),
			isHead: true,
			setActive: false,
		});
		// a separate, older window becomes the active (current) one
		channel.messagePaginator.ingestPage({
			page: [formatMessage(generateMsg({ date: '2010-01-01T00:00:00' }))],
			setActive: true,
		});

		expect(channel.countUnreadMentions()).to.be.equal(1);
	});

	describe('channel.lastRead', () => {
		let channelResponse;
		beforeEach(() => {
			channelResponse = generateChannel();
			channel = client.channelManager.ensure({
				type: channelResponse.channel.type,
				id: channelResponse.channel.id,
			});
			channel.initialized = true;
		});

		it('should return null if no last read message', () => {
			expect(channel.lastRead()).to.eq(null);
		});

		it('should return last read message date', () => {
			const last_read = new Date();
			const messages = [generateMsg()];
			channel.state.read[user.id] = {
				last_read,
				last_read_message_id: messages[0].id,
				user: user,
				unread_messages: 0,
			};
			expect(channel.lastRead()).to.eq(last_read);
		});

		it('should return undefined if client user is not set (server-side client)', () => {
			// client.channelManager.ensure() now requires a connected user, so create the channel with the user
			// set, then clear it to model a client with no connected user (userId undefined).
			channel = client.channelManager.ensure({
				type: channelResponse.channel.type,
				id: channelResponse.channel.id,
			});
			channel.initialized = true;
			client.user = undefined;
			expect(channel.lastRead()).to.be.undefined;
		});
	});
});

describe('Channel isViewingLive (unread bump gating)', function () {
	const user = { id: 'user' };
	const otherUser = { id: 'other-user' };

	const setupChannel = () => {
		const client = new StreamChat('apiKey');
		client.user = user;
		client.user = { id: user.id };
		client.userMuteStatus = () => false;
		const channel = client.channelManager.ensure({
			type: 'messaging',
			id: 'live-mode-id',
		});
		channel.initialized = true;
		channel.data = { ...channel.data, own_capabilities: ['read-events', 'mark-read'] };
		return { channel };
	};

	const dispatchNewMessageFromOther = (channel) =>
		channel._handleChannelEvent({
			type: 'message.new',
			user: otherUser,
			message: generateMsg({ user: otherUser }),
		});

	it('does not bump the unread count or snapshot on a new message while viewing live', () => {
		const { channel } = setupChannel();
		channel.messagePaginator.setViewingLive(true);

		dispatchNewMessageFromOther(channel);

		expect(channel.countUnread()).to.be.equal(0);
		expect(
			channel.messagePaginator.unreadStateSnapshot.getLatestValue().unreadCount,
		).to.be.equal(0);
	});

	it('bumps the unread count and snapshot on a new message when not viewing live', () => {
		const { channel } = setupChannel();
		// isViewingLive defaults to false

		dispatchNewMessageFromOther(channel);

		expect(channel.countUnread()).to.be.equal(1);
		expect(
			channel.messagePaginator.unreadStateSnapshot.getLatestValue().unreadCount,
		).to.be.equal(1);
	});

	it('adds new messages to the snapshot count after the channel was marked read on open', () => {
		const { channel } = setupChannel();
		// Opened with 14 unread and marked read: the read state is at 0, the snapshot keeps 14.
		channel.state.read = {
			[user.id]: {
				last_read: convertDateToTimestamp(new Date(Date.UTC(2020, 0, 1))),
				unread_messages: 0,
				user,
			},
		};
		channel.messagePaginator.setUnreadSnapshot({ unreadCount: 14 });

		dispatchNewMessageFromOther(channel);
		dispatchNewMessageFromOther(channel);

		expect(channel.countUnread()).to.be.equal(2);
		expect(
			channel.messagePaginator.unreadStateSnapshot.getLatestValue().unreadCount,
		).to.be.equal(16);
	});

	it('setViewingLive no-ops when the value is unchanged', () => {
		const { channel } = setupChannel();
		let emissions = 0;
		channel.messagePaginator.liveViewState.subscribe(() => (emissions += 1));
		emissions = 0; // ignore the immediate subscribe callback

		channel.messagePaginator.setViewingLive(false); // already false
		expect(emissions).to.be.equal(0);

		channel.messagePaginator.setViewingLive(true);
		expect(emissions).to.be.equal(1);
	});
});

describe('Channel watch status (channel.state.watchStatus)', function () {
	const user = { id: 'user' };
	let client;
	let channel;

	// Stubbed at the transport rather than at `client.api.sendRequest`, so the request layer's own
	// gate on a connection id still runs — that gate is what half this suite is about.
	let request;

	const mockQueryResponse = (channelResponse) => {
		request = sinon.stub(client.axiosInstance, 'request').resolves({
			data: getOrCreateChannelApi(channelResponse).response.data,
			status: 200,
			headers: {},
		});
	};

	beforeEach(() => {
		client = new StreamChat('apiKey');
		client.user = user;
		client.user = { id: user.id };
		client.wsPromise = Promise.resolve();
		client.tokenManager.getToken = () => 'mock-token';
		client.tokenManager.tokenReady = () => Promise.resolve();
		// A connection id is what makes a watch possible at all: the request layer holds any request
		// that watches or subscribes to presence until one exists.
		client.wsConnection._setStatus({ isHealthy: true });
		client.connectionIdManager.resolveConnectionId('connection-id');
		channel = client.channelManager.ensure({ type: 'messaging', id: 'watching-id' });
		client.channelManager.getOrCreateChannel(channel.cid, () => channel);
		mockQueryResponse(generateChannel({ channel: { id: 'watching-id' } }));
	});

	it('starts out NotWatching', () => {
		expect(channel.watchStatus).to.equal(ChannelWatchStatus.NotWatching);
		expect(channel.state.getLatestValue().watchStatus).to.equal(
			ChannelWatchStatus.NotWatching,
		);
	});

	it('is Watching after watch() resolves', async () => {
		await channel.watch();

		expect(channel.watchStatus).to.equal(ChannelWatchStatus.Watching);
	});

	it('is reactive via the store', async () => {
		const seen = [];
		const unsubscribe = channel.state.subscribeWithSelector(
			(s) => ({ watchStatus: s.watchStatus }),
			({ watchStatus }) => seen.push(watchStatus),
		);

		await channel.watch();
		unsubscribe();

		expect(seen).to.eql([ChannelWatchStatus.NotWatching, ChannelWatchStatus.Watching]);
	});

	it('stays NotWatching for a query that does not ask to watch', async () => {
		await channel.query({ watch: false });

		expect(channel.watchStatus).to.equal(ChannelWatchStatus.NotWatching);
	});

	it('is NOT demoted by a later non-watching query (a watch:false query does not unwatch)', async () => {
		await channel.watch();

		await channel.query({ watch: false });

		expect(channel.watchStatus).to.equal(ChannelWatchStatus.Watching);
	});

	/** A socket that dropped: the id is invalidated and a fresh deferred armed for the reconnect. */
	const socketDown = () => {
		const socket = new StableWSConnection({ wsConnection: client.wsConnection });
		client.wsConnection.connection = socket;
		socket._setHealth(true);
		socket._setHealth(false);
		return socket;
	};

	it('rejects at once when nothing is being opened, rather than waiting', async () => {
		// No socket, and none being opened, so no amount of waiting would produce an id. The error says
		// what to do about it instead.
		client.wsConnection.connection = null;
		client.connectionIdManager.reset();

		await expect(channel.watch()).rejects.toThrow(/No connection id is available/);

		expect(channel.watchStatus).to.equal(ChannelWatchStatus.NotWatching);
	});

	it('holds the watch rather than downgrading while the socket is down', async () => {
		// Asserted on the transport, not on `channel.query`: the hold lives in the request layer, so
		// the query is entered and then waits inside it. The status is left untouched meanwhile,
		// rather than recorded as Watching against a dead connection.
		socketDown();

		void channel.watch();
		await Promise.resolve();

		expect(request.called).to.be.false;
		expect(channel.watchStatus).to.equal(ChannelWatchStatus.NotWatching);
	});

	it('abandons the wait for a socket when the caller aborts', async () => {
		// The abort reaches the wait for a connection id, not only the request it precedes: the
		// query stops counting as in flight although no socket came up.
		socketDown();
		const controller = new AbortController();

		const watching = channel.watch({}, { signal: controller.signal });
		expect(channel.isQueryingChannel).toBe(true);
		controller.abort();

		await expect(watching).rejects.toThrow();
		await vi.waitFor(() => expect(channel.isQueryingChannel).toBe(false));
	});

	it('does not wait for a socket when the caller asked for no watch and no presence', async () => {
		// A plain read needs no connection id, so an explicit `watch: false` must not be made to wait
		// for one — which is what would make it unusable offline.
		socketDown();
		const getOrCreate = sinon
			.stub(channel, 'getOrCreate')
			.resolves(generateChannel({ channel: { id: channel.id, type: channel.type } }));

		await channel.watch({ watch: false, presence: false });

		expect(getOrCreate.calledOnce).to.be.true;
		expect(getOrCreate.firstCall.args[0]).to.include({ watch: false });
	});

	it('rejects at once after a deliberate closeConnection', async () => {
		// The mobile backgrounding path. The absence of a socket is intentional there, so opening a
		// channel must fail immediately rather than wait for a reconnect that is not coming.
		const socket = new StableWSConnection({ wsConnection: client.wsConnection });
		socket.isDisconnected = true;
		client.wsConnection.connection = socket;
		client.connectionIdManager.reset();

		await expect(channel.watch()).rejects.toThrow(/No connection id is available/);
	});

	it('issues exactly one watched request once a connection id arrives', async () => {
		socketDown();

		const watching = channel.watch();
		await Promise.resolve();
		expect(request.called).to.be.false;

		client.connectionIdManager.resolveConnectionId('reconnected-id');
		await watching;

		// One request, watched, carrying the id that arrived — not one unwatched then one watched.
		expect(request.calledOnce).to.be.true;
		expect(request.firstCall.args[0].data).to.include({ watch: true });
		expect(request.firstCall.args[0].params.connection_id).to.equal('reconnected-id');
		expect(channel.watchStatus).to.equal(ChannelWatchStatus.Watching);
	});

	it('goes to NotWatching on stopWatching() — a deliberate stop is not restored', async () => {
		await channel.watch();

		await channel.stopWatching();

		expect(channel.watchStatus).to.equal(ChannelWatchStatus.NotWatching);
	});

	it('goes to NotWatching on teardown', async () => {
		await channel.watch();

		channel.disconnect();

		expect(channel.state.getLatestValue().watchStatus).to.equal(
			ChannelWatchStatus.NotWatching,
		);
	});

	it('demotes Watching to WasWatching when the connection is interrupted', async () => {
		await channel.watch();

		client.channelManager.markChannelsWatchInterrupted();

		expect(channel.watchStatus).to.equal(ChannelWatchStatus.WasWatching);
	});

	it('leaves a deliberately-stopped channel NotWatching when the connection is interrupted', async () => {
		await channel.watch();
		await channel.stopWatching();

		client.channelManager.markChannelsWatchInterrupted();

		// the whole point of the third state: a reconnect must not resurrect this watch
		expect(channel.watchStatus).to.equal(ChannelWatchStatus.NotWatching);
	});

	it('leaves a never-watched channel NotWatching when the connection is interrupted', () => {
		client.channelManager.markChannelsWatchInterrupted();

		expect(channel.watchStatus).to.equal(ChannelWatchStatus.NotWatching);
	});

	it('does not demote WasWatching any further on a second interruption', async () => {
		await channel.watch();
		client.channelManager.markChannelsWatchInterrupted();

		client.channelManager.markChannelsWatchInterrupted();

		expect(channel.watchStatus).to.equal(ChannelWatchStatus.WasWatching);
	});

	it('returns to Watching when a re-watch succeeds after an interruption', async () => {
		await channel.watch();
		client.channelManager.markChannelsWatchInterrupted();
		expect(channel.watchStatus).to.equal(ChannelWatchStatus.WasWatching);

		await channel.watch();

		expect(channel.watchStatus).to.equal(ChannelWatchStatus.Watching);
	});

	it('is demoted across every active channel at once', async () => {
		await channel.watch();
		const other = client.channelManager.ensure({ type: 'messaging', id: 'other-id' });
		client.channelManager.getOrCreateChannel(other.cid, () => other);
		other.watchStatus = ChannelWatchStatus.Watching;

		client.channelManager.markChannelsWatchInterrupted();

		expect(channel.watchStatus).to.equal(ChannelWatchStatus.WasWatching);
		expect(other.watchStatus).to.equal(ChannelWatchStatus.WasWatching);
	});

	it('is set by channel-list hydration, which watches by default', () => {
		const response = generateChannel({ channel: { id: 'hydrated-id' } });

		const [hydrated] = client.hydrateChannels([response]);

		expect(hydrated.watchStatus).to.equal(ChannelWatchStatus.Watching);
	});

	it('is NOT set by hydration when the caller opted out of watching', () => {
		const response = generateChannel({ channel: { id: 'unwatched-id' } });

		const [hydrated] = client.hydrateChannels([response], {}, { watch: false });

		expect(hydrated.watchStatus).to.equal(ChannelWatchStatus.NotWatching);
	});

	it('leaves WasWatching intact when hydration does not watch', async () => {
		await channel.watch();
		client.channelManager.markChannelsWatchInterrupted();
		const response = generateChannel({ channel: { id: 'watching-id' } });

		client.hydrateChannels([response], {}, { watch: false });

		// a non-watching hydrate neither starts nor ends a watch
		expect(channel.watchStatus).to.equal(ChannelWatchStatus.WasWatching);
	});

	it('is NOT set by hydration while the socket is down', () => {
		client.wsConnection._setStatus({ isHealthy: false });
		const response = generateChannel({ channel: { id: 'no-connection-id' } });

		const [hydrated] = client.hydrateChannels([response]);

		expect(hydrated.watchStatus).to.equal(ChannelWatchStatus.NotWatching);
	});

	it('is NOT set by offline hydration (state without a live watch)', () => {
		const response = generateChannel({ channel: { id: 'offline-id' } });

		const [hydrated] = client.hydrateChannels([response], { offlineMode: true });

		expect(hydrated.watchStatus).to.equal(ChannelWatchStatus.NotWatching);
		expect(hydrated.offlineMode).to.equal(true);
	});

	it('is demoted via closeConnection (deliberate shutdown never reaches _setHealth)', async () => {
		await channel.watch();

		await client.closeConnection();

		expect(channel.watchStatus).to.equal(ChannelWatchStatus.WasWatching);
	});

	it('is demoted when the WS connection reports itself unhealthy', async () => {
		await channel.watch();
		const sweep = vi.spyOn(client.channelManager, 'markChannelsWatchInterrupted');
		const connection = new StableWSConnection({ wsConnection: client.wsConnection });
		connection.isHealthy = true;

		connection._setHealth(false);

		expect(sweep).toHaveBeenCalledTimes(1);
	});

	it('skips channels pending disposal when sweeping', async () => {
		await channel.watch();
		channel.disconnect();

		expect(() => client.channelManager.markChannelsWatchInterrupted()).not.to.throw();
		expect(channel.state.getLatestValue().watchStatus).to.equal(
			ChannelWatchStatus.NotWatching,
		);
	});
});

describe('Channel.watch', () => {
	let client;
	let channel;
	// each watch query gets its own pending result, settled by the test
	let pending;

	// what a watch query leaves behind: the channel watched, its state and a page of messages
	// (here an empty channel's empty newest page) loaded
	const loadAsWatched = () => {
		channel.watchStatus = ChannelWatchStatus.Watching;
		channel.initialized = true;
		channel.messagePaginator.placeExternalQueryPage([], 25);
	};

	beforeEach(() => {
		client = getClientWithUser({ id: 'ann' });
		channel = client.channelManager.ensure({ type: 'messaging', id: 'general' });
		pending = [];
		vi.spyOn(channel, 'runWatchQuery').mockImplementation(
			() =>
				new Promise((resolve, reject) => {
					pending.push({
						reject,
						resolve: () => {
							loadAsWatched();
							resolve({});
						},
					});
				}),
		);
	});

	it('sends one request for calls made while its watch is in flight', async () => {
		const first = channel.watch();
		const second = channel.watch();

		expect(channel.runWatchQuery).toHaveBeenCalledTimes(1);
		pending[0].resolve();
		await Promise.all([first, second]);
		expect(channel.watchStatus).to.equal(ChannelWatchStatus.Watching);
	});

	it('sends nothing for a channel already watched and loaded', async () => {
		loadAsWatched();

		await channel.watch();

		expect(channel.runWatchQuery).not.toHaveBeenCalled();
	});

	it('loads a channel watched without its state, as a thread query leaves it', async () => {
		channel.watchStatus = ChannelWatchStatus.Watching;

		const watching = channel.watch();

		expect(channel.runWatchQuery).toHaveBeenCalledTimes(1);
		pending[0].resolve();
		expect(await watching).toBe(channel);
		expect(channel.initialized).toBe(true);
	});

	it('loads the messages of a watched channel whose state alone was loaded, as query() leaves it', async () => {
		channel.watchStatus = ChannelWatchStatus.Watching;
		channel.initialized = true;

		const watching = channel.watch();

		expect(channel.runWatchQuery).toHaveBeenCalledTimes(1);
		pending[0].resolve();
		expect(await watching).toBe(channel);
	});

	it('loads the state of a watched channel whose messages alone were loaded, as a custom doRequest leaves it', async () => {
		channel.watchStatus = ChannelWatchStatus.Watching;
		channel.messagePaginator.placeExternalQueryPage([], 25);

		const watching = channel.watch();

		expect(channel.runWatchQuery).toHaveBeenCalledTimes(1);
		pending[0].resolve();
		expect(await watching).toBe(channel);
	});

	it('rejects a signal aborted already, also for a channel watched and loaded', async () => {
		loadAsWatched();
		const controller = new AbortController();
		controller.abort();

		await expect(
			channel.watch(undefined, { signal: controller.signal }),
		).rejects.toMatchObject({ name: 'AbortError' });
	});

	it('resolves with the channel, whether it watched, joined a watch or sent nothing', async () => {
		const watching = channel.watch();
		const joining = channel.watch();
		pending[0].resolve();

		expect(await watching).toBe(channel);
		expect(await joining).toBe(channel);
		expect(await channel.watch()).toBe(channel);
	});

	it('joins a watch with the same options in another key order', () => {
		void channel.watch({
			messages: { id_around: 'm1', limit: 20 },
			presence: true,
		});
		void channel.watch({
			presence: true,
			messages: { limit: 20, id_around: 'm1' },
		});

		expect(channel.runWatchQuery).toHaveBeenCalledTimes(1);
	});

	it('does not join a watch with other options', () => {
		void channel.watch();
		void channel.watch({ messages: { id_around: 'm1' } });

		expect(channel.runWatchQuery).toHaveBeenCalledTimes(2);
		expect(channel.runWatchQuery).toHaveBeenLastCalledWith(
			{ messages: { id_around: 'm1' } },
			expect.objectContaining({ signal: expect.any(AbortSignal) }),
			{ recreateDistinct: true },
		);
	});

	it('joins each of two watches with different options that are in flight at once', async () => {
		const newest = channel.watch();
		const around = channel.watch({ messages: { id_around: 'm1' } });
		const newestAgain = channel.watch();
		const aroundAgain = channel.watch({ messages: { id_around: 'm1' } });

		expect(channel.runWatchQuery).toHaveBeenCalledTimes(2);
		pending[0].resolve();
		pending[1].resolve();
		expect(await Promise.all([newest, around, newestAgain, aroundAgain])).toEqual([
			channel,
			channel,
			channel,
			channel,
		]);
	});

	it('leaves reload() as it is: a reload of a watched channel still sends its own request', async () => {
		const watching = channel.watch();
		pending[0].resolve();
		await watching;

		const reloading = channel.reload();
		expect(channel.runWatchQuery).toHaveBeenCalledTimes(2);
		pending[1].resolve();
		await reloading;
	});

	it('rejects every caller waiting for a failed watch, and the next call sends a new request', async () => {
		const first = channel.watch();
		const second = channel.watch();
		pending[0].reject(new Error('watch failed'));

		await expect(first).rejects.toThrow('watch failed');
		await expect(second).rejects.toThrow('watch failed');

		const retry = channel.watch();
		expect(channel.runWatchQuery).toHaveBeenCalledTimes(2);
		pending[1].resolve();
		await retry;
	});

	describe('on a channel watched and loaded', () => {
		beforeEach(() => {
			loadAsWatched();
		});

		it('sends nothing when called without options', async () => {
			expect(await channel.watch()).toBe(channel);
			expect(await channel.watch({})).toBe(channel);

			expect(channel.runWatchQuery).not.toHaveBeenCalled();
		});

		it('sends a query for options the last watch did not ask for', async () => {
			const watching = channel.watch({ presence: true });

			expect(channel.runWatchQuery).toHaveBeenCalledTimes(1);
			pending[0].resolve();
			expect(await watching).toBe(channel);
		});

		it('sends nothing for the options of the last successful watch, and nothing without options', async () => {
			const watching = channel.watch({ presence: true });
			pending[0].resolve();
			await watching;

			await channel.watch({ presence: true });
			await channel.watch();

			expect(channel.runWatchQuery).toHaveBeenCalledTimes(1);
		});

		it('sends again for the same options once the watch they were sent with has ended', async () => {
			const watching = channel.watch({ presence: true });
			pending[0].resolve();
			await watching;
			// the socket dropped and recovery watched the channel again
			channel.watchStatus = ChannelWatchStatus.WasWatching;
			channel.watchStatus = ChannelWatchStatus.Watching;

			const rewatching = channel.watch({ presence: true });

			expect(channel.runWatchQuery).toHaveBeenCalledTimes(2);
			pending[1].resolve();
			await rewatching;
		});

		it('does not remember the options of a failed watch', async () => {
			const failing = channel.watch({ presence: true });
			pending[0].reject(new Error('network'));
			await expect(failing).rejects.toThrow('network');

			const retry = channel.watch({ presence: true });

			expect(channel.runWatchQuery).toHaveBeenCalledTimes(2);
			pending[1].resolve();
			await retry;
		});
	});

	it('sends its own query while a watch with other options is in flight', async () => {
		// a page around a message would not load the newest one a plain watch() must leave behind
		const around = channel.watch({ messages: { id_around: 'm1' } });
		const plain = channel.watch();

		expect(channel.runWatchQuery).toHaveBeenCalledTimes(2);
		pending[0].resolve();
		pending[1].resolve();
		expect(await Promise.all([around, plain])).toEqual([channel, channel]);
	});

	it('compares with the options as they were passed, not as the caller changed them later', async () => {
		const options = { presence: true };
		const watching = channel.watch(options);
		pending[0].resolve();
		await watching;
		options.members = { limit: 50 };

		void channel.watch(options);

		expect(channel.runWatchQuery).toHaveBeenCalledTimes(2);
	});

	it('does not remember the options of a query that left the channel unwatched', async () => {
		vi.mocked(channel.runWatchQuery).mockImplementationOnce(() => {
			channel.initialized = true;
			channel.messagePaginator.placeExternalQueryPage([], 25);
			return Promise.resolve();
		});
		await channel.watch({ watch: false });
		channel.watchStatus = ChannelWatchStatus.Watching;

		void channel.watch({ watch: false });

		expect(channel.runWatchQuery).toHaveBeenCalledTimes(2);
	});

	describe('request options', () => {
		// Stubbed below `runWatchQuery`, at the request it sends: each request stays pending until the
		// test settles it, and rejects as axios does when its signal aborts.
		let requests;

		beforeEach(() => {
			channel.runWatchQuery.mockRestore();
			requests = [];
			vi.spyOn(channel, 'getOrCreate').mockImplementation(
				(request, requestOptions) =>
					new Promise((resolve, reject) => {
						requests.push({
							requestOptions,
							resolve: () =>
								resolve(
									generateChannel({ channel: { id: channel.id, type: channel.type } }),
								),
						});
						requestOptions?.signal?.addEventListener('abort', () =>
							reject(requestOptions.signal.reason),
						);
					}),
			);
		});

		it('cancels the request and rejects when its only caller aborts', async () => {
			const controller = new AbortController();
			const watching = channel.watch(undefined, { signal: controller.signal });
			await vi.waitFor(() => expect(requests).toHaveLength(1));

			controller.abort();

			await expect(watching).rejects.toMatchObject({ name: 'AbortError' });
			expect(requests[0].requestOptions.signal.aborted).toBe(true);
			expect(channel.watchStatus).to.equal(ChannelWatchStatus.NotWatching);
		});

		it('rejects only the caller that aborted while another caller waits for the request', async () => {
			const controller = new AbortController();
			const aborting = channel.watch(undefined, { signal: controller.signal });
			const waiting = channel.watch();
			await vi.waitFor(() => expect(requests).toHaveLength(1));

			controller.abort();

			await expect(aborting).rejects.toMatchObject({ name: 'AbortError' });
			expect(requests[0].requestOptions.signal.aborted).toBe(false);
			requests[0].resolve();
			expect(await waiting).toBe(channel);
			expect(channel.watchStatus).to.equal(ChannelWatchStatus.Watching);
		});

		it('cancels the request once every caller waiting for it aborted', async () => {
			const first = new AbortController();
			const second = new AbortController();
			const watching = channel.watch(undefined, { signal: first.signal });
			const joining = channel.watch(undefined, { signal: second.signal });
			await vi.waitFor(() => expect(requests).toHaveLength(1));

			first.abort();
			await expect(watching).rejects.toMatchObject({ name: 'AbortError' });
			expect(requests[0].requestOptions.signal.aborted).toBe(false);

			second.abort();
			await expect(joining).rejects.toMatchObject({ name: 'AbortError' });
			expect(requests[0].requestOptions.signal.aborted).toBe(true);
		});

		it('sends a new request for a watch after every caller of the previous one aborted', async () => {
			const controller = new AbortController();
			const aborted = channel.watch(undefined, { signal: controller.signal });
			await vi.waitFor(() => expect(requests).toHaveLength(1));
			controller.abort();
			// at once, while the cancelled request has not settled yet
			const watching = channel.watch();
			await expect(aborted).rejects.toMatchObject({ name: 'AbortError' });

			await vi.waitFor(() => expect(requests).toHaveLength(2));
			requests[1].resolve();

			expect(await watching).toBe(channel);
			expect(channel.watchStatus).to.equal(ChannelWatchStatus.Watching);
		});

		it('rejects with the reason the caller aborted with', async () => {
			const controller = new AbortController();
			const watching = channel.watch(undefined, { signal: controller.signal });
			const reason = new Error('left the channel');

			controller.abort(reason);

			await expect(watching).rejects.toBe(reason);
		});

		it('rejects and sends nothing for a signal aborted already', async () => {
			const controller = new AbortController();
			controller.abort();

			await expect(
				channel.watch(undefined, { signal: controller.signal }),
			).rejects.toMatchObject({ name: 'AbortError' });

			expect(channel.getOrCreate).not.toHaveBeenCalled();
		});

		it('leaves out the request options of a caller that joins a request in flight', async () => {
			const watching = channel.watch(undefined, { timeout: 1234 });
			const joining = channel.watch(undefined, { timeout: 99 });
			await vi.waitFor(() => expect(requests).toHaveLength(1));

			requests[0].resolve();
			await Promise.all([watching, joining]);

			expect(requests).toHaveLength(1);
			expect(requests[0].requestOptions).toMatchObject({ timeout: 1234 });
		});

		it('passes a timeout to the request it sends', async () => {
			const watching = channel.watch(undefined, { timeout: 1234 });
			await vi.waitFor(() => expect(requests).toHaveLength(1));

			requests[0].resolve();
			await watching;

			expect(requests[0].requestOptions).toMatchObject({ timeout: 1234 });
		});
	});
});

describe('Channel AI indicator state (channel.state.aiState)', function () {
	const setupChannel = () => {
		const client = new StreamChat('apiKey');
		client.user = { id: 'user' };
		// `reload()` re-watches, and `watch()` waits for a live socket.
		client.wsConnection._setStatus({ isHealthy: true, connectionId: 'connection-id' });
		const channel = client.channelManager.ensure({
			type: 'messaging',
			id: 'ai-state-id',
		});
		channel.initialized = true;
		return { channel };
	};

	it('defaults to AI_STATE_IDLE', () => {
		const { channel } = setupChannel();
		expect(channel.state.getLatestValue().aiState).to.equal('AI_STATE_IDLE');
	});

	it('reflects ai_indicator.update into channel.state.aiState', () => {
		const { channel } = setupChannel();
		channel._handleChannelEvent({
			type: 'ai_indicator.update',
			ai_state: 'AI_STATE_GENERATING',
		});
		expect(channel.state.getLatestValue().aiState).to.equal('AI_STATE_GENERATING');
	});

	it('resets to Idle on ai_indicator.clear', () => {
		const { channel } = setupChannel();
		channel._handleChannelEvent({
			type: 'ai_indicator.update',
			ai_state: 'AI_STATE_THINKING',
		});
		channel._handleChannelEvent({ type: 'ai_indicator.clear' });
		expect(channel.state.getLatestValue().aiState).to.equal('AI_STATE_IDLE');
	});

	it('sets AI_STATE_STOP on ai_indicator.stop', () => {
		const { channel } = setupChannel();
		channel._handleChannelEvent({
			type: 'ai_indicator.update',
			ai_state: 'AI_STATE_GENERATING',
		});
		channel._handleChannelEvent({ type: 'ai_indicator.stop' });
		expect(channel.state.getLatestValue().aiState).to.equal('AI_STATE_STOP');
	});

	it('is reactive via subscribeWithSelector', () => {
		const { channel } = setupChannel();
		const seen = [];
		channel.state.subscribeWithSelector(
			(s) => ({ aiState: s.aiState }),
			({ aiState }) => seen.push(aiState),
		);
		channel._handleChannelEvent({
			type: 'ai_indicator.update',
			ai_state: 'AI_STATE_THINKING',
		});
		expect(seen).to.include('AI_STATE_THINKING');
	});

	it('clean() resets aiState to Idle when the WS connection is down', () => {
		const { channel } = setupChannel();
		channel.getClient().wsConnection = { isHealthy: false };
		channel._handleChannelEvent({
			type: 'ai_indicator.update',
			ai_state: 'AI_STATE_GENERATING',
		});
		expect(channel.state.getLatestValue().aiState).to.equal('AI_STATE_GENERATING');

		channel.clean();

		expect(channel.state.getLatestValue().aiState).to.equal('AI_STATE_IDLE');
	});

	it('clean() leaves a live aiState untouched while the WS connection is healthy', () => {
		const { channel } = setupChannel();
		channel.getClient().wsConnection = { isHealthy: true };
		channel._handleChannelEvent({
			type: 'ai_indicator.update',
			ai_state: 'AI_STATE_GENERATING',
		});

		channel.clean();

		expect(channel.state.getLatestValue().aiState).to.equal('AI_STATE_GENERATING');
	});

	it('closeConnection resets aiState to Idle across active channels', async () => {
		const { channel } = setupChannel();
		const client = channel.getClient();
		client.channelManager.getOrCreateChannel(channel.cid, () => channel);
		channel._handleChannelEvent({
			type: 'ai_indicator.update',
			ai_state: 'AI_STATE_GENERATING',
		});
		expect(channel.state.getLatestValue().aiState).to.equal('AI_STATE_GENERATING');

		await client.closeConnection();

		expect(channel.state.getLatestValue().aiState).to.equal('AI_STATE_IDLE');
	});

	it('resetAIState() is a no-op (no notify) when already Idle', () => {
		const { channel } = setupChannel();
		const seen = [];
		channel.state.subscribeWithSelector(
			(s) => ({ aiState: s.aiState }),
			({ aiState }) => seen.push(aiState),
		);
		seen.length = 0; // drop the initial subscribe emission

		channel.state.resetAIState();

		expect(seen).to.have.length(0);
	});

	it('falls back to Idle when ai_indicator.update carries no ai_state', () => {
		const { channel } = setupChannel();
		channel._handleChannelEvent({ type: 'ai_indicator.update' });
		expect(channel.state.getLatestValue().aiState).to.equal('AI_STATE_IDLE');
	});
});

describe('Channel local unread count (readEvents.localUnreadCountEnabled)', function () {
	const user = { id: 'user' };
	const otherUser = { id: 'other-user' };

	// own_capabilities without 'read-events' models a channel with read events disabled (livestream).
	const setupChannel = ({ localUnreadCountEnabled }) => {
		const client = new StreamChat('apiKey');
		client.user = user;
		client.user = { id: user.id };
		client.userMuteStatus = () => false;
		// client-level, so the channel built below derives it
		client.config.setConfig('channel', { readEvents: { localUnreadCountEnabled } });
		const channel = client.channelManager.ensure({ type: 'messaging', id: 'live-id' });
		channel.initialized = true;
		channel.data = { ...channel.data, own_capabilities: [] };
		return { client, channel };
	};

	it('_countMessageAsUnread returns true with read events off when the flag is set', function () {
		const { channel } = setupChannel({ localUnreadCountEnabled: true });
		expect(channel._countMessageAsUnread({ user: otherUser })).to.be.ok;
	});

	it('_countMessageAsUnread returns false with read events off when the flag is not set', function () {
		const { channel } = setupChannel({ localUnreadCountEnabled: false });
		expect(channel._countMessageAsUnread({ user: otherUser })).not.to.be.ok;
	});

	it('message.new increments the unread count with read events off when the flag is set', function () {
		const { channel } = setupChannel({ localUnreadCountEnabled: true });

		channel._handleChannelEvent({
			type: 'message.new',
			user: otherUser,
			message: generateMsg({ user: otherUser }),
		});
		expect(channel.countUnread()).to.be.equal(1);

		channel._handleChannelEvent({
			type: 'message.new',
			user: otherUser,
			message: generateMsg({ user: otherUser }),
		});
		expect(channel.countUnread()).to.be.equal(2);
	});

	it('seeds the own read row when a message counts as unread and the channel has none yet', function () {
		const { channel } = setupChannel({ localUnreadCountEnabled: true });
		expect(channel.state.read[user.id]).to.be.undefined;

		channel._handleChannelEvent({
			type: 'message.new',
			user: otherUser,
			message: generateMsg({ user: otherUser }),
		});

		// the count lives in the read row, so the row has to exist for it to be counted at all
		expect(channel.state.read[user.id]).to.be.ok;
		expect(channel.state.read[user.id].unread_messages).to.be.equal(1);
		expect(channel.state.read[user.id].user.id).to.be.equal(user.id);
		expect(channel.state.read[user.id].last_read).to.be.equal(0);
	});

	it('message.new does not increment the unread count with read events off when the flag is not set', function () {
		const { channel } = setupChannel({ localUnreadCountEnabled: false });

		channel._handleChannelEvent({
			type: 'message.new',
			user: otherUser,
			message: generateMsg({ user: otherUser }),
		});
		expect(channel.countUnread()).to.be.equal(0);
	});

	it('markReadLocally resets the count and emits a message.read-shaped message.read_locally event', function () {
		const { client, channel } = setupChannel({ localUnreadCountEnabled: true });
		// markReadLocally is purely local; assert it performs no HTTP request via the api seam.
		const sendRequest = vi
			.spyOn(client.api, 'sendRequest')
			.mockResolvedValue({ metadata: {} });
		const lastMsg = generateMsg({ user: otherUser });
		seedLatestWindow(channel, [lastMsg]);
		channel.state.read[user.id] = {
			last_read: convertDateToTimestamp(new Date('2020-01-01T00:00:00')),
			unread_messages: 5,
			user,
		};

		const onLocalRead = vi.fn();
		channel.on('message.read_locally', onLocalRead);

		const returned = channel.markReadLocally();

		expect(channel.countUnread()).to.be.equal(0);
		expect(channel.state.read[user.id].unread_messages).to.be.equal(0);
		expect(channel.state.read[user.id].last_read_message_id).to.be.equal(lastMsg.id);
		expect(sendRequest.mock.calls.length).to.be.equal(0);

		expect(onLocalRead.mock.calls.length).to.be.equal(1);
		const event = onLocalRead.mock.calls[0][0];
		expect(event.type).to.be.equal('message.read_locally');
		expect(event.cid).to.be.equal(channel.cid);
		expect(event.channel_id).to.be.equal(channel.id);
		expect(event.channel_type).to.be.equal(channel.type);
		expect(event.user.id).to.be.equal(user.id);
		expect(event.last_read_message_id).to.be.equal(lastMsg.id);
		// markReadLocally builds the event with a wire `created_at` (unix nanoseconds), matching the
		// server `message.read` it is shaped after.
		expect(event.created_at).to.be.a('number');

		// markReadLocally returns the same dispatched event so callers (e.g. the RN SDK) can sync
		// their own unread UI from that read info instead of re-deriving it.
		expect(returned).to.equal(event);
		expect(returned.last_read_message_id).to.be.equal(lastMsg.id);
		expect(returned.created_at).to.be.a('number');
	});

	describe('markReadLocally marks read up to the newest server-confirmed message', () => {
		const at = (minute) => new Date(Date.UTC(2020, 0, 1, 0, minute, 0));
		const msgAt = (id, minute, overrides = {}) =>
			generateMsg({ id, date: at(minute), user: otherUser, ...overrides });

		it('a system message', function () {
			const { client, channel } = setupChannel({ localUnreadCountEnabled: true });
			// the system message then does not move the channel's `last_message_at`
			client._addChannelConfig({
				cid: channel.cid,
				config: { skip_last_msg_update_for_system_msgs: true },
			});
			seedLatestWindow(channel, [msgAt('m1', 1), msgAt('system', 2, { type: 'system' })]);
			expect(channel.messagePaginator.latestMessageAt).toBe(
				convertDateToTimestamp(at(1).toISOString()),
			);

			const event = channel.markReadLocally();

			expect(event.last_read_message_id).toBe('system');
			expect(channel.state.read[user.id].last_read_message_id).toBe('system');
		});

		it.each([['sending'], ['failed']])(
			'before an own message that is %s',
			function (status) {
				const { channel } = setupChannel({ localUnreadCountEnabled: true });
				seedLatestWindow(channel, [
					msgAt('m1', 1),
					msgAt('m2', 2),
					msgAt('local-id', 3, { status, user }),
				]);

				const event = channel.markReadLocally();

				expect(event.last_read_message_id).toBe('m2');
				expect(channel.state.read[user.id].last_read_message_id).toBe('m2');
			},
		);

		it('none while the window holding the newest messages is not loaded', function () {
			const { channel } = setupChannel({ localUnreadCountEnabled: true });
			// only a window reached by a jump: its newest message is not the channel's
			channel.messagePaginator.ingestPage({
				page: [msgAt('old1', 1), msgAt('old2', 2)].map((m) => formatMessage(m)),
				setActive: true,
			});
			seedOwnUnreadCount(channel, 3);

			const event = channel.markReadLocally();

			expect(event.last_read_message_id).toBeUndefined();
			// the read covers everything up to the event's time
			expect(channel.state.read[user.id].last_read).toBe(event.created_at);
			expect(channel.state.read[user.id].last_read_message_id).toBeUndefined();
			expect(channel.countUnread()).toBe(0);
		});
	});

	describe('while only a window reached by a jump is loaded', () => {
		const at = (minute) => new Date(Date.UTC(2020, 0, 1, 0, minute, 0));
		const msgIn = (channel, id, minute) =>
			formatMessage(
				generateMsg({ id, cid: channel.cid, date: at(minute), user: otherUser }),
			);
		const loadOlderWindowAndLiveMessage = (channel) => {
			channel.messagePaginator.ingestPage({
				page: [msgIn(channel, 'old1', 1), msgIn(channel, 'old2', 2)],
				setActive: true,
			});
			// received live while the reader sits in the older window
			channel.messagePaginator.ingestItem(msgIn(channel, 'live', 30));
		};

		it('markReadLocally marks the channel read up to its newest message', function () {
			const { channel } = setupChannel({ localUnreadCountEnabled: true });
			loadOlderWindowAndLiveMessage(channel);

			const event = channel.markReadLocally();

			expect(event.last_read_message_id).to.be.equal('live');
		});

		it('countUnread counts the newest messages, not the older window', function () {
			const { channel } = setupChannel({ localUnreadCountEnabled: true });
			loadOlderWindowAndLiveMessage(channel);

			expect(channel.countUnread(convertDateToTimestamp(at(0)))).to.be.equal(1);
		});
	});

	it('markReadLocally returns undefined and dispatches nothing when there is no connected user', function () {
		const { client, channel } = setupChannel({ localUnreadCountEnabled: true });
		client.user = undefined;
		const onLocalRead = vi.fn();
		channel.on('message.read_locally', onLocalRead);

		const returned = channel.markReadLocally();

		expect(returned).to.be.undefined;
		expect(onLocalRead.mock.calls.length).to.be.equal(0);
	});

	it('markReadLocally resets the count and creates the own read row when none exists yet (fresh livestream)', function () {
		const { client, channel } = setupChannel({ localUnreadCountEnabled: true });
		const sendRequest = vi
			.spyOn(client.api, 'sendRequest')
			.mockResolvedValue({ metadata: {} });
		const lastMsg = generateMsg({ user: otherUser });
		seedLatestWindow(channel, [lastMsg]);
		delete channel.state.read[user.id];

		channel.markReadLocally();

		expect(channel.countUnread()).to.be.equal(0);
		expect(channel.state.read[user.id]).to.be.ok;
		expect(channel.state.read[user.id].unread_messages).to.be.equal(0);
		expect(channel.state.read[user.id].last_read_message_id).to.be.equal(lastMsg.id);
		expect(sendRequest.mock.calls.length).to.be.equal(0);
	});
});

describe('Channel _handleChannelEvent', function () {
	const user = { id: 'user' };
	const otherUser = { id: 'other-user' };
	let client;
	let channel;

	beforeEach(() => {
		client = new StreamChat('apiKey');
		client.user = user;
		client.user = { id: user.id };
		client.userMuteStatus = (targetId) => targetId.startsWith('mute');
		channel = client.channelManager.ensure({ type: 'messaging', id: 'id' });
		channel.data.own_capabilities = ['mark-delivered', 'mark-read', 'read-events'];
		channel.initialized = true;
	});

	const makePinned = (id, dateISO, overrides = {}) =>
		generateMsg({
			id,
			cid: channel.cid,
			pinned: true,
			pinned_at: dateISO,
			date: dateISO,
			...overrides,
		});

	const seedPinned = (messages) =>
		channel.pinnedMessagesPaginator.ingestPage({
			page: messages.map(formatMessage),
			isHead: true,
			isTail: true,
			setActive: true,
		});

	const pinnedIds = () => channel.pinnedMessagesPaginator.items?.map((m) => m.id) ?? [];

	describe('member.added / member.updated / member.removed', () => {
		it('member.updated/member.added are being handled properly (ChannelState.membership & ChannelState.members)', () => {
			expect(channel.state.members).to.be.empty;
			expect(channel.state.membership).to.be.empty;

			// as the API sends it: the sync fills a missing `notifications_muted`
			const currentMember = generateMember({
				user,
				notifications_muted: false,
				pinned_at: convertDateToTimestamp(new Date().toISOString()),
				archived_at: new Date().toISOString(),
			});

			const otherMember = generateMember({
				user: { id: 'user-other' },
			});

			channel._handleChannelEvent({
				type: 'member.added',
				user,
				member: currentMember,
			});

			expect(channel.state.members).to.have.property(user.id);
			expect(channel.state.members[user.id]).to.deep.equal(currentMember);
			expect(channel.state.membership).to.deep.equal(currentMember);

			channel._handleChannelEvent({
				type: 'member.added',
				user,
				member: otherMember,
			});

			expect(channel.state.members).to.have.keys([user.id, otherMember.user.id]);
			expect(channel.state.members[otherMember.user.id]).to.deep.equal(otherMember);
			expect(channel.state.members[user.id]).to.deep.equal(currentMember);
			expect(channel.state.membership).to.deep.equal(currentMember);

			const currentMemberUpdated = generateMember({
				user,
				pinned_at: null,
				archived_at: null,
			});

			channel._handleChannelEvent({
				type: 'member.updated',
				user,
				member: currentMemberUpdated,
			});

			expect(channel.state.membership).to.not.have.keys(['pinned_at', 'archived_at']);
			expect(channel.state.membership).to.equal(channel.state.members[user.id]);
		});

		it('does not change channel.data.member_count on member.added or member.removed', () => {
			channel.data = { member_count: 5 };

			const newMember = generateMember({ user: { id: 'user-new' } });

			channel._handleChannelEvent({
				type: 'member.added',
				user: newMember.user,
				member: newMember,
			});

			expect(channel.data.member_count).to.equal(5);

			channel._handleChannelEvent({
				type: 'member.removed',
				user: newMember.user,
				member: newMember,
			});

			expect(channel.data.member_count).to.equal(5);
		});

		it('member.removed for the current user clears ChannelState.membership', () => {
			const currentMember = generateMember({ user, notifications_muted: false });
			const otherMember = generateMember({ user: otherUser });
			channel._handleChannelEvent({ type: 'member.added', user, member: currentMember });
			channel._handleChannelEvent({
				type: 'member.added',
				user: otherUser,
				member: otherMember,
			});

			channel._handleChannelEvent({
				type: 'member.removed',
				user: otherUser,
				member: otherMember,
			});
			expect(channel.state.membership).to.deep.equal(currentMember);

			channel._handleChannelEvent({
				type: 'member.removed',
				user,
				member: currentMember,
			});
			expect(channel.state.members).to.be.empty;
			expect(channel.state.membership).to.be.empty;
		});

		it('member.removed removes event.member, not an event.user who removed them', () => {
			const currentMember = generateMember({ user, notifications_muted: false });
			const otherMember = generateMember({ user: otherUser });
			channel._handleChannelEvent({ type: 'member.added', user, member: currentMember });
			channel._handleChannelEvent({
				type: 'member.added',
				user: otherUser,
				member: otherMember,
			});

			channel._handleChannelEvent({ type: 'member.removed', user, member: otherMember });

			expect(channel.state.members).to.have.keys([user.id]);
			expect(channel.state.membership).to.deep.equal(currentMember);
		});

		it('member.removed falls back to event.user without event.member', () => {
			channel._handleChannelEvent({
				type: 'member.added',
				user: otherUser,
				member: generateMember({ user: otherUser }),
			});

			channel._handleChannelEvent({ type: 'member.removed', user: otherUser });

			expect(channel.state.members).to.be.empty;
		});

		it('member.removed drops the removed member from the read state and the receipts', () => {
			const lastRead = convertDateToTimestamp(new Date('2026-01-02T00:00:00.000Z'));
			channel._initializeState({
				members: [generateMember({ user }), generateMember({ user: otherUser })],
				read: [
					{ last_read: lastRead, unread_messages: 0, user },
					{ last_read: lastRead, unread_messages: 0, user: otherUser },
				],
			});
			expect(channel.messageReceiptsTracker.getUserProgress(otherUser.id)).toBeTruthy();

			channel._handleChannelEvent({
				type: 'member.removed',
				user,
				member: generateMember({ user: otherUser }),
			});

			expect(channel.state.read).to.have.keys([user.id]);
			expect(channel.messageReceiptsTracker.getUserProgress(otherUser.id)).toBeNull();
			expect(channel.messageReceiptsTracker.getUserProgress(user.id)).toBeTruthy();
		});
	});

	describe('watchers and members publish a new reference', () => {
		const subscribeTo = (key) => {
			const handler = vi.fn();
			channel.state.subscribeWithSelector((state) => ({ [key]: state[key] }), handler);
			handler.mockClear();
			return handler;
		};

		it('notifies watchers subscribers on user.watching.start and user.watching.stop', () => {
			const handler = subscribeTo('watchers');

			channel._handleChannelEvent({ type: 'user.watching.start', user: otherUser });
			expect(handler).toHaveBeenCalledTimes(1);
			expect(channel.state.watchers).to.deep.equal({ [otherUser.id]: otherUser });

			channel._handleChannelEvent({ type: 'user.watching.stop', user: otherUser });
			expect(handler).toHaveBeenCalledTimes(2);
			expect(channel.state.watchers).to.be.empty;
		});

		it('notifies watchers subscribers on user.updated for a watcher', () => {
			channel._handleChannelEvent({ type: 'user.watching.start', user: otherUser });
			const handler = subscribeTo('watchers');
			const renamed = { ...otherUser, name: 'Renamed' };

			channel._handleChannelEvent({ type: 'user.updated', user: renamed });

			expect(handler).toHaveBeenCalledTimes(1);
			expect(channel.state.watchers[otherUser.id]).to.equal(renamed);
		});

		it('does not notify watchers subscribers on user.watching.stop for a user who was not watching', () => {
			const handler = subscribeTo('watchers');

			channel._handleChannelEvent({ type: 'user.watching.stop', user: otherUser });

			expect(handler).not.toHaveBeenCalled();
		});

		it('notifies members subscribers on user.banned and user.unbanned', () => {
			channel._handleChannelEvent({
				type: 'member.added',
				user: otherUser,
				member: generateMember({ user: otherUser }),
			});
			const handler = subscribeTo('members');

			channel._handleChannelEvent({ type: 'user.banned', user: otherUser });
			expect(handler).toHaveBeenCalledTimes(1);
			expect(channel.state.members[otherUser.id].banned).to.be.true;

			channel._handleChannelEvent({ type: 'user.unbanned', user: otherUser });
			expect(handler).toHaveBeenCalledTimes(2);
			expect(channel.state.members[otherUser.id].banned).to.be.false;
		});

		it('notifies membership subscribers when the current user is removed', () => {
			channel._handleChannelEvent({
				type: 'member.added',
				user,
				member: generateMember({ user }),
			});
			const handler = subscribeTo('membership');

			channel._handleChannelEvent({ type: 'member.removed', user });

			expect(handler).toHaveBeenCalledTimes(1);
		});

		it('does not notify membership subscribers when another member is removed', () => {
			channel._handleChannelEvent({
				type: 'member.added',
				user,
				member: generateMember({ user }),
			});
			channel._handleChannelEvent({
				type: 'member.added',
				user: otherUser,
				member: generateMember({ user: otherUser }),
			});
			const handler = subscribeTo('membership');

			channel._handleChannelEvent({ type: 'member.removed', user: otherUser });

			expect(handler).not.toHaveBeenCalled();
		});
	});

	describe('message.new', () => {
		it('message.new does not reset the unreadCount for current user messages', function () {
			seedOwnUnreadCount(channel, 100);
			channel._handleChannelEvent({
				type: 'message.new',
				user,
				message: generateMsg(),
			});

			expect(channel.state.unreadCount).to.be.equal(100);
		});

		it('message.new does not reset the unreadCount for own thread replies', function () {
			seedOwnUnreadCount(channel, 100);
			channel._handleChannelEvent({
				type: 'message.new',
				user,
				message: generateMsg({
					parent_id: 'parentId',
					type: 'reply',
					user,
				}),
			});

			expect(channel.state.unreadCount).to.be.equal(100);
		});

		it('message.new does not reset the unreadCount for others thread replies', function () {
			seedOwnUnreadCount(channel, 100);
			channel._handleChannelEvent({
				type: 'message.new',
				user: { id: 'id' },
				message: generateMsg({
					parent_id: 'parentId',
					type: 'reply',
					user: { id: 'id' },
				}),
			});

			expect(channel.state.unreadCount).to.be.equal(100);
		});

		it('message.new ingests message into messagePaginator even for own messages', function () {
			const message = generateMsg({ cid: channel.cid, id: 'own-message-id', user });

			channel._handleChannelEvent({
				type: 'message.new',
				user,
				message,
			});

			expect(channel.messagePaginator.getItem(message.id)?.id).to.equal(message.id);
		});

		it('message.new ignores thread replies in messagePaginator', function () {
			const message = generateMsg({
				id: 'thread-reply-message-id',
				parent_id: 'parent-message-id',
				user: { id: 'another-user' },
			});

			channel._handleChannelEvent({
				type: 'message.new',
				user: message.user,
				message,
			});

			expect(channel.messagePaginator.getItem(message.id)).to.be.undefined;
		});

		it('message.new increment unreadCount properly', function () {
			seedOwnUnreadCount(channel, 20);
			channel._handleChannelEvent({
				type: 'message.new',
				user: { id: 'id' },
				message: generateMsg({ user: { id: 'id' } }),
			});
			expect(channel.state.unreadCount).to.be.equal(21);
			channel._handleChannelEvent({
				type: 'message.new',
				user: { id: 'id2' },
				message: generateMsg({ user: { id: 'id2' } }),
			});
			expect(channel.state.unreadCount).to.be.equal(22);
		});

		it('message.new skip increment for silent/shadowed/muted messages', function () {
			seedOwnUnreadCount(channel, 30);
			channel._handleChannelEvent({
				type: 'message.new',
				user: { id: 'id' },
				message: generateMsg({ silent: true }),
			});
			expect(channel.state.unreadCount).to.be.equal(30);
			channel._handleChannelEvent({
				type: 'message.new',
				user: { id: 'id2' },
				message: generateMsg({ shadowed: true }),
			});
			expect(channel.state.unreadCount).to.be.equal(30);
			channel._handleChannelEvent({
				type: 'message.new',
				user: { id: 'mute1' },
				message: generateMsg({ user: { id: 'mute1' } }),
			});
			expect(channel.state.unreadCount).to.be.equal(30);
		});

		it('should include unread_messages for message events from another user', () => {
			channel.state.read['id'] = {
				unread_messages: 2,
			};

			const message = generateMsg();

			const events = [
				'message.read',
				'message.deleted',
				'message.new',
				'message.updated',
				'member.added',
				'member.updated',
			];

			for (const event of events) {
				channel.state.read['id'].unread_messages = 2;
				channel._handleChannelEvent({
					type: event,
					user: { id: 'id' },
					message,
				});
				expect(
					channel.state.read['id'].unread_messages,
					`${event} should not be undefined`,
				).not.to.be.undefined;
			}
		});

		it('should include unread_messages for message events from the current user', () => {
			channel.state.read[client.user.id] = {
				unread_messages: 2,
			};

			const message = generateMsg({ user: { id: client.userId } });

			const events = [
				'message.read',
				'message.deleted',
				'message.new',
				'message.updated',
				'member.added',
				'member.updated',
			];

			for (const event of events) {
				channel.state.read['id'] = {
					unread_messages: 2,
				};

				channel._handleChannelEvent({
					type: event,
					user: { id: client.user.id },
					message,
				});
				expect(
					channel.state.read[client.user.id].unread_messages,
					`${event} should not be undefined`,
				).not.to.be.undefined;
			}
		});

		// Also covers the message.updated unpin path: a pinned message unpinned via
		// message.updated is removed from the pinnedMessagesPaginator.
		it('feeds the pinnedMessagesPaginator on pin and unpin events', () => {
			const existing = generateMsg({
				id: 'pinned-existing',
				cid: channel.cid,
				pinned: true,
				pinned_at: convertDateToTimestamp(
					new Date('2020-01-01T00:00:00.001Z').toISOString(),
				),
			});
			channel.pinnedMessagesPaginator.ingestPage({
				page: [formatMessage(existing)],
				isHead: true,
				isTail: true,
				setActive: true,
			});
			expect(channel.pinnedMessagesPaginator.items?.map((m) => m.id)).to.eql([
				'pinned-existing',
			]);

			// A newly pinned message arrives → auto-added.
			const newlyPinned = generateMsg({
				id: 'pinned-new',
				cid: channel.cid,
				pinned: true,
				pinned_at: convertDateToTimestamp(
					new Date('2020-01-01T00:00:00.002Z').toISOString(),
				),
			});
			channel._handleChannelEvent({ type: 'message.new', message: newlyPinned, user });
			expect(channel.pinnedMessagesPaginator.items?.map((m) => m.id)).to.include(
				'pinned-new',
			);

			// The existing message is unpinned via message.updated → auto-removed.
			channel._handleChannelEvent({
				type: 'message.updated',
				message: { ...existing, pinned: false, pinned_at: null },
			});
			expect(channel.pinnedMessagesPaginator.items?.map((m) => m.id)).to.not.include(
				'pinned-existing',
			);
		});

		it('adds a thread reply to the pinned list on pin and removes it on unpin', () => {
			seedPinned([]);
			const reply = generateMsg({
				id: 'pinned-reply',
				cid: channel.cid,
				parent_id: 'parent-id',
				pinned: true,
				pinned_at: convertDateToTimestamp(
					new Date('2020-01-01T00:00:00.001Z').toISOString(),
				),
			});

			channel._handleChannelEvent({ type: 'message.updated', message: reply });
			expect(pinnedIds()).to.eql(['pinned-reply']);
			// The channel's own list still leaves thread-only replies to the thread.
			expect(channel.messagePaginator.getItem(reply.id)).to.be.undefined;

			channel._handleChannelEvent({
				type: 'message.updated',
				message: { ...reply, pinned: false, pinned_at: null },
			});
			expect(pinnedIds()).to.eql([]);
		});
	});

	describe('message.updated', () => {
		it('message.updated syncs reply metadata into messagePaginator', function () {
			const parentMessage = generateMsg({
				cid: channel.cid,
				id: 'parent-message-id',
				reply_count: 1,
				thread_participants: [{ id: 'user-1' }],
			});

			channel.messagePaginator.ingestItem(parentMessage);

			channel._handleChannelEvent({
				type: 'message.updated',
				message: {
					...parentMessage,
					reply_count: 29,
					thread_participants: [{ id: 'user-1' }, { id: 'user-2' }],
				},
			});

			const parentFromPaginator = channel.messagePaginator.getItem(parentMessage.id);
			expect(parentFromPaginator?.reply_count).to.be.equal(29);
			expect(parentFromPaginator?.thread_participants).to.have.length(2);
		});

		it('message.updated ignores thread replies in messagePaginator', function () {
			const parentMessage = generateMsg({ id: 'thread-parent-id' });
			const threadReply = generateMsg({
				id: 'thread-reply-id',
				parent_id: parentMessage.id,
				text: 'before update',
			});

			channel.messagePaginator.ingestItem(parentMessage);
			channel._handleChannelEvent({
				type: 'message.updated',
				message: { ...threadReply, text: 'after update' },
			});

			expect(channel.messagePaginator.getItem(threadReply.id)).to.be.undefined;
		});

		it('message.updated applies an edit of a reply shown in the channel', function () {
			const parentMessage = generateMsg({ id: 'shown-reply-parent-id' });
			const shownReply = generateMsg({
				id: 'shown-reply-id',
				parent_id: parentMessage.id,
				show_in_channel: true,
				text: 'before update',
			});
			seedLatestWindow(channel, [parentMessage, shownReply]);

			channel._handleChannelEvent({
				type: 'message.updated',
				message: { ...shownReply, text: 'after update' },
			});

			expect(channel.messagePaginator.getItem(shownReply.id)?.text).to.equal(
				'after update',
			);
		});

		it('message.updated syncs quoted_message references in messagePaginator', function () {
			const quotedMessage = generateMsg({
				id: 'quoted-message-id',
				text: 'before update',
			});
			const quoteCarrier = generateMsg({
				id: 'quote-carrier-id',
				quoted_message_id: quotedMessage.id,
				quoted_message: quotedMessage,
			});

			channel.messagePaginator.setItems({
				valueOrFactory: [quotedMessage, quoteCarrier],
				isFirstPage: true,
				isLastPage: true,
			});

			channel._handleChannelEvent({
				type: 'message.updated',
				message: {
					...quotedMessage,
					text: 'after update',
				},
			});

			expect(
				channel.messagePaginator.getItem(quoteCarrier.id)?.quoted_message?.text,
			).to.equal('after update');
		});

		// Also covers message.deleted (both event payloads are enriched with own_reactions).
		it('should extend "message.updated" and "message.deleted" event payloads with "own_reactions"', () => {
			const own_reactions = [
				{
					created_at: convertDateToTimestamp(new Date().toISOString()),
					updated_at: convertDateToTimestamp(new Date().toISOString()),
					type: 'wow',
				},
			];
			// Thread-reply own_reactions preservation is owned by the Thread object (covered in
			// threads.test.ts); at the channel level only the paginator-backed message list is enriched.
			const message = generateMsg({ own_reactions });
			seedLatestWindow(channel, [message]);

			['message.updated', 'message.deleted'].forEach((eventType) => {
				let receivedEvent;
				channel.on(eventType, (e) => (receivedEvent = e));

				const event = {
					type: eventType,
					// own_reactions is always [] in WS events
					message: { ...message, own_reactions: [] },
				};
				channel._handleChannelEvent(event);
				channel._callChannelListeners(event);

				const stored = channel.messagePaginator.getItem(message.id);
				expect(stored.own_reactions.length).to.equal(own_reactions.length);
				expect(receivedEvent.message.own_reactions.length).to.equal(own_reactions.length);
			});
		});

		// Also covers message.deleted (quoted_message references update on both events).
		it('should update quoted_message references on "message.updated" and "message.deleted" event', () => {
			// Thread-reply quoted-message updates are owned by the Thread object (Thread.messagePaginator
			// .reflectQuotedMessageUpdate); this exercises the channel's paginator-backed message list.
			const originalText = 'XX';
			const updatedText = 'YY';
			const quoted_message = generateMsg({
				date: new Date(2).toISOString(),
				id: 'quoted-message',
				text: originalText,
			});
			const quotingMessage = generateMsg({
				date: new Date(3).toISOString(),
				id: 'quoting-message',
				quoted_message,
				quoted_message_id: quoted_message.id,
			});
			const updatedQuotedMessage = { ...quoted_message, text: updatedText };
			['message.updated', 'message.deleted'].forEach((eventType) => {
				seedLatestWindow(channel, [quoted_message, quotingMessage]);
				const event = { type: eventType, message: updatedQuotedMessage };
				channel._handleChannelEvent(event);
				const stored = channel.messagePaginator.getItem(quotingMessage.id);
				expect(stored.quoted_message.text).to.equal(updatedQuotedMessage.text);
				channel.messagePaginator.clearStateAndCache();
			});
		});
	});

	describe('message.undeleted', () => {
		it('message.undeleted ignores thread replies in messagePaginator', function () {
			const parentMessage = generateMsg({ id: 'thread-parent-id-2' });
			const threadReply = generateMsg({
				id: 'thread-reply-id-2',
				parent_id: parentMessage.id,
				text: 'undeleted reply',
			});

			channel.messagePaginator.ingestItem(parentMessage);
			channel._handleChannelEvent({
				type: 'message.undeleted',
				message: threadReply,
			});

			expect(channel.messagePaginator.getItem(threadReply.id)).to.be.undefined;
		});

		it('message.undeleted restores a reply shown in the channel', function () {
			const parentMessage = generateMsg({ id: 'shown-reply-parent-id-2' });
			const shownReply = generateMsg({
				id: 'shown-reply-id-2',
				parent_id: parentMessage.id,
				show_in_channel: true,
				text: 'restored reply',
			});
			seedLatestWindow(channel, [
				parentMessage,
				{ ...shownReply, type: 'deleted', text: '' },
			]);

			channel._handleChannelEvent({ type: 'message.undeleted', message: shownReply });

			const stored = channel.messagePaginator.getItem(shownReply.id);
			expect(stored?.type).to.equal(shownReply.type);
			expect(stored?.text).to.equal('restored reply');
		});

		it('message.undeleted syncs quoted_message references in messagePaginator', function () {
			const quotedMessage = generateMsg({
				id: 'quoted-message-id-undeleted',
				type: 'deleted',
				text: 'before undelete',
			});
			const quoteCarrier = generateMsg({
				id: 'quote-carrier-id-undeleted',
				quoted_message_id: quotedMessage.id,
				quoted_message: quotedMessage,
			});

			channel.messagePaginator.setItems({
				valueOrFactory: [quotedMessage, quoteCarrier],
				isFirstPage: true,
				isLastPage: true,
			});

			channel._handleChannelEvent({
				type: 'message.undeleted',
				message: {
					...quotedMessage,
					type: 'regular',
					text: 'after undelete',
				},
			});

			expect(
				channel.messagePaginator.getItem(quoteCarrier.id)?.quoted_message?.text,
			).to.equal('after undelete');
			expect(
				channel.messagePaginator.getItem(quoteCarrier.id)?.quoted_message?.type,
			).to.equal('regular');
		});
	});

	describe('channel.truncated', () => {
		it('message.truncate removes all messages if "truncated_at" is "now"', function () {
			const messages = [
				{ created_at: convertDateToTimestamp('2021-01-01T00:01:00') },
				{ created_at: convertDateToTimestamp('2021-01-01T00:02:00') },
				{ created_at: convertDateToTimestamp('2021-01-01T00:03:00') },
			].map(generateMsg);

			seedLatestWindow(channel, messages);
			expect(channel.messagePaginator.anchoredHeadItems.length).to.be.equal(3);

			channel._handleChannelEvent({
				type: 'channel.truncated',
				user: { id: 'id' },
				channel: {
					truncated_at: convertDateToTimestamp(),
				},
			});

			expect(channel.messagePaginator.anchoredHeadItems.length).to.be.equal(0);
		});

		it('resets read[userId].unread_messages together with unreadCount so the badge does not go stale (#29)', function () {
			const userId = client.user.id;
			channel.state.read = {
				[userId]: {
					unread_messages: 5,
					last_read: convertDateToTimestamp(new Date('2021-01-01T00:00:00.000Z')),
					user: { id: userId },
				},
			};

			channel._handleChannelEvent({
				type: 'channel.truncated',
				user: { id: userId },
				channel: {},
			});

			expect(channel.state.unreadCount).to.equal(0);
			// the badge reads read[userId].unread_messages — it must not stay at the stale 5
			expect(channel.state.read[userId].unread_messages).to.equal(0);
		});

		it('message.truncate clears messagePaginator unread snapshot', function () {
			const cachedMessage = generateMsg({
				date: '2020-01-01T00:00:00.000Z',
				id: 'truncate-cached-message-id',
			});
			channel.messagePaginator.setItems({
				valueOrFactory: [cachedMessage],
				isFirstPage: true,
				isLastPage: true,
			});
			channel.messagePaginator.setUnreadSnapshot({
				firstUnreadMessageId: 'm-1',
				lastReadAt: new Date('2021-01-01T00:00:00.000Z'),
				lastReadMessageId: 'm-0',
				unreadCount: 7,
			});

			channel._handleChannelEvent({
				type: 'channel.truncated',
				user: { id: 'id' },
				channel: {
					truncated_at: convertDateToTimestamp(),
				},
			});

			expect(channel.messagePaginator.unreadStateSnapshot.getLatestValue()).toEqual({
				firstUnreadMessageId: null,
				lastReadAt: null,
				lastReadMessageId: null,
				unreadCount: 0,
			});
			// Partial truncate (truncated_at in the past) prunes the older-than-cutoff message; the
			// emptied active window resolves to an empty item list.
			expect(channel.messagePaginator.items ?? []).toEqual([]);
			expect(channel.messagePaginator.getItem(cachedMessage.id)).toBeUndefined();
		});

		it('message.truncate removes messages up to specified date', function () {
			const messages = [
				{ created_at: convertDateToTimestamp('2021-01-01T00:01:00') },
				{ created_at: convertDateToTimestamp('2021-01-01T00:02:00') },
				{ created_at: convertDateToTimestamp('2021-01-01T00:03:00') },
			].map(generateMsg);

			seedLatestWindow(channel, messages);
			expect(channel.messagePaginator.anchoredHeadItems.length).to.be.equal(3);

			channel._handleChannelEvent({
				type: 'channel.truncated',
				user: { id: 'id' },
				channel: {
					truncated_at: messages[1].created_at,
				},
			});

			expect(channel.messagePaginator.anchoredHeadItems.length).to.be.equal(2);
		});

		it('prunes pinned messages older than the cutoff on a partial channel.truncated', () => {
			seedPinned([
				makePinned('old', '2020-01-01T00:00:00.000Z'),
				makePinned('new', '2020-03-01T00:00:00.000Z'),
			]);
			expect(pinnedIds()).to.eql(['old', 'new']);

			channel._handleChannelEvent({
				type: 'channel.truncated',
				channel: { truncated_at: convertDateToTimestamp('2020-02-01T00:00:00.000Z') },
			});

			expect(pinnedIds()).to.eql(['new']);
		});

		it('clears pinned messages on a full channel.truncated', () => {
			seedPinned([makePinned('p', '2020-01-01T00:00:00.000Z')]);

			channel._handleChannelEvent({ type: 'channel.truncated', channel: {} });

			expect(pinnedIds()).to.eql([]);
		});

		it('takes the channel data from the event and keeps the fields it leaves out', () => {
			channel.data = { ...channel.data, hidden: false, updated_at: 1 };
			const updatedAt = convertDateToTimestamp('2020-02-01T00:00:00.000Z');

			channel._handleChannelEvent({
				type: 'channel.truncated',
				channel: { truncated_at: updatedAt, updated_at: updatedAt },
			});

			expect(channel.data.updated_at).to.equal(updatedAt);
			expect(channel.data.truncated_at).to.equal(updatedAt);
			expect(channel.data.hidden).to.equal(false);
		});
	});

	describe('channel.rewound', () => {
		const at = (minute) => new Date(Date.UTC(2020, 0, 1, 0, minute, 0));
		const msg = (id, minute, overrides = {}) =>
			generateMsg({ id, cid: channel.cid, date: at(minute), ...overrides });
		const ids = () => channel.messagePaginator.items.map((m) => m.id);
		const range = (from, to, fromInclusive = false) => ({
			from: convertDateToTimestamp(at(from)),
			to: convertDateToTimestamp(at(to)),
			from_inclusive: fromInclusive,
		});
		// the rewind kept the channel up to minute 2 and hid everything after it, up to minute 5
		const rewoundEvent = ({ rewind = {}, ...overrides } = {}) => ({
			type: 'channel.rewound',
			cid: channel.cid,
			channel: { last_message_at: convertDateToTimestamp(at(2)) },
			rewind: {
				id: 'rewind-id',
				message_id: 'm2',
				inclusive: false,
				hidden_count_at_rewind: 2,
				created_at: convertDateToTimestamp(at(5)),
				...rewind,
			},
			hidden_ranges: [range(2, 5)],
			...overrides,
		});

		const reloadResponse = (messages) =>
			generateChannel({ channel: { id: channel.id, type: channel.type }, messages });

		beforeEach(() => {
			// a reload re-watches, and a watch waits for a live socket
			client.wsConnection._setStatus({ isHealthy: true, connectionId: 'connection-id' });
			// a reload the test does not look at stays pending
			vi.spyOn(channel, 'getOrCreate').mockReturnValue(new Promise(() => {}));
		});

		afterEach(() => {
			vi.restoreAllMocks();
		});

		it('removes the hidden messages without a request while the newest page keeps one from the server', () => {
			seedLatestWindow(channel, [msg('m1', 1), msg('m2', 2), msg('m3', 3), msg('m4', 4)]);
			const getOrCreate = vi.spyOn(channel, 'getOrCreate');

			channel._handleChannelEvent(rewoundEvent());

			expect(ids()).toEqual(['m1', 'm2']);
			expect(channel.messagePaginator.latestMessage?.id).toBe('m2');
			expect(channel.messagePaginator.latestMessageAt).toBe(
				convertDateToTimestamp(at(2)),
			);
			expect(getOrCreate).not.toHaveBeenCalled();
		});

		it('reloads the newest page when the rewind hid every server message of it', async () => {
			seedLatestWindow(channel, [msg('m3', 3), msg('m4', 4)]);
			const getOrCreate = vi
				.spyOn(channel, 'getOrCreate')
				.mockResolvedValue(reloadResponse([msg('m1', 1), msg('m2', 2)]));

			channel._handleChannelEvent(rewoundEvent());

			expect(ids()).toEqual([]);
			expect(getOrCreate).toHaveBeenCalledTimes(1);
			await vi.waitFor(() => expect(ids()).toEqual(['m1', 'm2']));
		});

		it('does not reload when the server has no message left', () => {
			seedLatestWindow(channel, [msg('m3', 3), msg('m4', 4)]);
			const getOrCreate = vi.spyOn(channel, 'getOrCreate');

			channel._handleChannelEvent(rewoundEvent({ channel: { last_message_at: null } }));

			expect(ids()).toEqual([]);
			expect(getOrCreate).not.toHaveBeenCalled();
		});

		it('routes the channel through the lists again once the reload settles', async () => {
			seedLatestWindow(channel, [msg('m3', 3), msg('m4', 4)]);
			let respond = () => {};
			vi.spyOn(channel, 'getOrCreate').mockReturnValue(
				new Promise((resolve) => {
					respond = () => resolve(reloadResponse([msg('m1', 1), msg('m2', 2)]));
				}),
			);
			const ingestChannel = vi.spyOn(client.channelManager, 'ingestChannel');

			channel._handleChannelEvent(rewoundEvent());
			expect(ingestChannel).not.toHaveBeenCalled();

			respond();
			await vi.waitFor(() => expect(ingestChannel).toHaveBeenCalledWith(channel));
			expect(ids()).toEqual(['m1', 'm2']);
		});

		it('does not route the channel again when the reload fails', async () => {
			seedLatestWindow(channel, [msg('m3', 3), msg('m4', 4)]);
			const getOrCreate = vi
				.spyOn(channel, 'getOrCreate')
				.mockRejectedValue(new Error('offline'));
			const ingestChannel = vi.spyOn(client.channelManager, 'ingestChannel');

			channel._handleChannelEvent(rewoundEvent());
			await vi.waitFor(() => expect(getOrCreate).toHaveBeenCalled());
			await new Promise((resolve) => setTimeout(resolve, 0));

			expect(ingestChannel).not.toHaveBeenCalled();
		});

		it('does not reload when the rewind hid none of the newest loaded messages', () => {
			seedLatestWindow(channel, [msg('m1', 1), msg('m2', 2)]);
			const getOrCreate = vi.spyOn(channel, 'getOrCreate');

			channel._handleChannelEvent(rewoundEvent());

			expect(ids()).toEqual(['m1', 'm2']);
			expect(getOrCreate).not.toHaveBeenCalled();
		});

		it('reloads once more after a reload that was running when the rewind arrived', async () => {
			seedLatestWindow(channel, [msg('m1', 1), msg('m2', 2)]);
			const resolvers = [];
			const getOrCreate = vi.spyOn(channel, 'getOrCreate').mockImplementation(
				() =>
					new Promise((resolve) => {
						resolvers.push(resolve);
					}),
			);
			const running = channel.reload();
			expect(getOrCreate).toHaveBeenCalledTimes(1);

			// two rewinds during the running reload share the one reload queued after it
			const toM1 = rewoundEvent({
				channel: { last_message_at: convertDateToTimestamp(at(1)) },
				rewind: { message_id: 'm1' },
				hidden_ranges: [range(1, 5)],
			});
			channel._handleChannelEvent(toM1);
			channel._handleChannelEvent(toM1);
			expect(ids()).toEqual(['m1']);
			expect(getOrCreate).toHaveBeenCalledTimes(1);

			// the running request predates the rewind and brings m2 back
			resolvers[0](reloadResponse([msg('m1', 1), msg('m2', 2)]));
			await running;
			expect(ids()).toEqual(['m1', 'm2']);
			await vi.waitFor(() => expect(getOrCreate).toHaveBeenCalledTimes(2));
			resolvers[1](reloadResponse([msg('m1', 1)]));
			await vi.waitFor(() => expect(ids()).toEqual(['m1']));
			expect(getOrCreate).toHaveBeenCalledTimes(2);
		});

		it('reloads once more after a running reload even when no loaded message was hidden', async () => {
			seedLatestWindow(channel, [msg('m1', 1)]);
			const resolvers = [];
			const getOrCreate = vi.spyOn(channel, 'getOrCreate').mockImplementation(
				() =>
					new Promise((resolve) => {
						resolvers.push(resolve);
					}),
			);
			const running = channel.reload();

			// m2 is not loaded yet, so the rewind hides nothing loaded
			channel._handleChannelEvent(
				rewoundEvent({
					channel: { last_message_at: convertDateToTimestamp(at(1)) },
					hidden_ranges: [range(1, 5)],
				}),
			);

			// the running request predates the rewind and brings m2
			resolvers[0](reloadResponse([msg('m1', 1), msg('m2', 2)]));
			await running;
			await vi.waitFor(() => expect(getOrCreate).toHaveBeenCalledTimes(2));
			resolvers[1](reloadResponse([msg('m1', 1)]));
			await vi.waitFor(() => expect(ids()).toEqual(['m1']));
		});

		it('reloads after a first watch that was in flight when the rewind arrived', async () => {
			const resolvers = [];
			const getOrCreate = vi.spyOn(channel, 'getOrCreate').mockImplementation(
				() =>
					new Promise((resolve) => {
						resolvers.push(resolve);
					}),
			);
			const watching = channel.watch();
			await vi.waitFor(() => expect(getOrCreate).toHaveBeenCalledTimes(1));

			// nothing is loaded yet, so the rewind removes nothing and cannot reload at once
			channel._handleChannelEvent(rewoundEvent());
			expect(getOrCreate).toHaveBeenCalledTimes(1);

			// the watch was read before the rewind and places the hidden m3
			resolvers[0](reloadResponse([msg('m1', 1), msg('m2', 2), msg('m3', 3)]));
			await watching;
			await vi.waitFor(() => expect(getOrCreate).toHaveBeenCalledTimes(2));
			const ingestChannel = vi.spyOn(client.channelManager, 'ingestChannel');
			resolvers[1](reloadResponse([msg('m1', 1), msg('m2', 2)]));
			await vi.waitFor(() => expect(ids()).toEqual(['m1', 'm2']));
			await vi.waitFor(() => expect(ingestChannel).toHaveBeenCalledWith(channel));
		});

		it('reloads after any query of the channel that was in flight, such as loading older messages', async () => {
			seedLatestWindow(channel, [msg('m1', 1), msg('m2', 2)]);
			const getOrCreate = vi.spyOn(channel, 'getOrCreate');
			let settleQuery = () => {};
			const query = channel.runTrackedQuery(
				() =>
					new Promise((resolve) => {
						settleQuery = resolve;
					}),
			);

			channel._handleChannelEvent(rewoundEvent());
			expect(getOrCreate).not.toHaveBeenCalled();

			settleQuery();
			await query;
			expect(getOrCreate).toHaveBeenCalledTimes(1);
		});

		it('does not reload after a query when no rewind arrived during it', async () => {
			seedLatestWindow(channel, [msg('m1', 1), msg('m2', 2)]);
			const getOrCreate = vi.spyOn(channel, 'getOrCreate');

			await channel.runTrackedQuery(() => Promise.resolve());

			expect(getOrCreate).not.toHaveBeenCalled();
		});

		it('takes the latest message time from the event when that message is not loaded', () => {
			seedLatestWindow(channel, [msg('m3', 3), msg('m4', 4)]);

			channel._handleChannelEvent(rewoundEvent());

			expect(ids()).toEqual([]);
			expect(channel.messagePaginator.latestMessageAt).toBe(
				convertDateToTimestamp(at(2)),
			);
		});

		it('takes no latest message time when the rewind hid every message', () => {
			seedLatestWindow(channel, [msg('m3', 3), msg('m4', 4)]);
			channel.messagePaginator.setQueriedLatestMessageAt(convertDateToTimestamp(at(4)));

			channel._handleChannelEvent(rewoundEvent({ channel: { last_message_at: null } }));

			expect(ids()).toEqual([]);
			expect(channel.messagePaginator.latestMessageAt).toBeNull();
		});

		it('removes the target too when the rewind is inclusive', () => {
			seedLatestWindow(channel, [msg('m1', 1), msg('m2', 2), msg('m3', 3)]);

			channel._handleChannelEvent(
				rewoundEvent({
					channel: { last_message_at: convertDateToTimestamp(at(1)) },
					rewind: { inclusive: true },
					hidden_ranges: [range(2, 5, true)],
				}),
			);

			expect(ids()).toEqual(['m1']);
		});

		it('ignores a rewind older than the one already applied', () => {
			seedLatestWindow(channel, [msg('m1', 1), msg('m2', 2), msg('m3', 3), msg('m4', 4)]);

			channel._handleChannelEvent(
				rewoundEvent({
					channel: { name: 'newer', last_message_at: convertDateToTimestamp(at(1)) },
					rewind: { created_at: convertDateToTimestamp(at(6)) },
					hidden_ranges: [range(1, 5)],
				}),
			);
			channel._handleChannelEvent(
				rewoundEvent({
					channel: { name: 'older', last_message_at: convertDateToTimestamp(at(2)) },
				}),
			);

			expect(ids()).toEqual(['m1']);
			expect(channel.data.name).toBe('newer');
			expect(channel.messagePaginator.latestMessageAt).toBe(
				convertDateToTimestamp(at(1)),
			);
		});

		it('removes the messages of every hidden range and keeps those between them', () => {
			seedLatestWindow(channel, [msg('m1', 1), msg('m2', 2), msg('m3', 3), msg('m4', 4)]);

			channel._handleChannelEvent(
				rewoundEvent({ hidden_ranges: [range(0, 1, true), range(3, 5)] }),
			);

			expect(ids()).toEqual(['m2', 'm3']);
		});

		it('keeps a message sent while the rewind ran, after its range', () => {
			seedLatestWindow(channel, [msg('m1', 1), msg('m2', 2), msg('m3', 3), msg('m4', 4)]);

			// the racing send moved `last_message_at` past the hidden messages
			channel._handleChannelEvent(
				rewoundEvent({
					channel: { last_message_at: convertDateToTimestamp(at(4)) },
					hidden_ranges: [range(2, 3)],
				}),
			);

			expect(ids()).toEqual(['m1', 'm2', 'm4']);
		});

		it('keeps failed messages and messages created after the rewind', () => {
			seedLatestWindow(channel, [
				msg('m1', 1),
				msg('m2', 2),
				msg('m3', 3),
				msg('failed', 4, { status: 'failed' }),
				msg('m6', 6),
			]);

			channel._handleChannelEvent(rewoundEvent());

			expect(ids()).toEqual(['m1', 'm2', 'failed', 'm6']);
		});

		it('removes hidden pinned messages', () => {
			seedLatestWindow(channel, [msg('m1', 1), msg('m2', 2), msg('m3', 3)]);
			seedPinned([
				makePinned('m1', at(1).toISOString()),
				makePinned('m3', at(3).toISOString()),
			]);

			channel._handleChannelEvent(rewoundEvent());

			expect(pinnedIds()).toEqual(['m1']);
		});

		it('lowers the own unread count by the hidden unread messages', () => {
			seedLatestWindow(channel, [msg('m1', 1), msg('m2', 2), msg('m3', 3), msg('m4', 4)]);
			channel.state.read = {
				[user.id]: {
					user: { id: user.id },
					last_read: convertDateToTimestamp(at(1)),
					unread_messages: 3,
				},
			};

			channel._handleChannelEvent(rewoundEvent());

			expect(channel.state.read[user.id].unread_messages).toBe(1);
		});

		it('keeps the unread snapshot for the messages the rewind did not hide', () => {
			seedLatestWindow(channel, [msg('m0', 0), msg('m1', 1), msg('m2', 2), msg('m3', 3)]);
			channel.state.read = {
				[user.id]: {
					user: { id: user.id },
					last_read: convertDateToTimestamp(at(3)),
					last_read_message_id: 'm3',
					unread_messages: 0,
				},
			};
			// opened with 3 unread, then marked read
			channel.messagePaginator.setUnreadSnapshot({
				firstUnreadMessageId: null,
				lastReadAt: convertDateToTimestamp(at(0)),
				lastReadMessageId: 'm0',
				unreadCount: 3,
			});

			channel._handleChannelEvent(rewoundEvent());

			expect(channel.messagePaginator.unreadStateSnapshot.getLatestValue()).toEqual({
				firstUnreadMessageId: null,
				lastReadAt: convertDateToTimestamp(at(0)),
				lastReadMessageId: 'm0',
				unreadCount: 2,
			});
		});

		it('clears snapshot IDs that point at a hidden message', () => {
			seedLatestWindow(channel, [msg('m1', 1), msg('m2', 2), msg('m3', 3)]);
			channel.messagePaginator.setUnreadSnapshot({
				firstUnreadMessageId: 'm3',
				lastReadAt: convertDateToTimestamp(at(2)),
				lastReadMessageId: 'm2',
				unreadCount: 1,
			});

			channel._handleChannelEvent(rewoundEvent());

			expect(channel.messagePaginator.unreadStateSnapshot.getLatestValue()).toEqual({
				firstUnreadMessageId: null,
				lastReadAt: convertDateToTimestamp(at(2)),
				lastReadMessageId: 'm2',
				unreadCount: 0,
			});
		});

		it('does not count soft-deleted hidden messages out of the unread snapshot', () => {
			seedLatestWindow(channel, [
				msg('m1', 1),
				msg('m2', 2),
				msg('m3', 3, { type: 'deleted', deleted_at: at(3).toISOString() }),
				msg('m4', 4),
			]);
			channel.messagePaginator.setUnreadSnapshot({
				firstUnreadMessageId: null,
				lastReadAt: convertDateToTimestamp(at(1)),
				lastReadMessageId: 'm1',
				unreadCount: 2,
			});

			channel._handleChannelEvent(rewoundEvent());

			// m2 and m4 were the unread ones; only m4 is hidden
			expect(
				channel.messagePaginator.unreadStateSnapshot.getLatestValue().unreadCount,
			).toBe(1);
		});

		it('takes the channel data from the event and keeps the fields it leaves out', () => {
			channel.data = { ...channel.data, hidden: false };
			const lastMessageAt = convertDateToTimestamp(at(2));

			channel._handleChannelEvent(rewoundEvent());

			expect(channel.data.last_message_at).to.equal(lastMessageAt);
			expect(channel.data.hidden).to.equal(false);
		});
	});

	describe('notification.channel_rewound', () => {
		const at = (minute) => new Date(Date.UTC(2020, 0, 1, 0, minute, 0));
		const msg = (id, minute) => generateMsg({ id, cid: channel.cid, date: at(minute) });
		const notificationEvent = (overrides = {}) => ({
			type: 'notification.channel_rewound',
			cid: channel.cid,
			channel: { last_message_at: convertDateToTimestamp(at(2)) },
			rewind: {
				id: 'rewind-id',
				message_id: 'm2',
				inclusive: false,
				hidden_count_at_rewind: 2,
				created_at: convertDateToTimestamp(at(5)),
			},
			hidden_ranges: [
				{
					from: convertDateToTimestamp(at(2)),
					to: convertDateToTimestamp(at(5)),
					from_inclusive: false,
				},
			],
			// the user's total unread count across channels
			unread_count: 41,
			...overrides,
		});

		it('queries the newest page without watching when every loaded message was hidden', async () => {
			seedLatestWindow(channel, [msg('m3', 3), msg('m4', 4)]);
			const getOrCreate = vi.spyOn(channel, 'getOrCreate').mockResolvedValue(
				generateChannel({
					channel: { id: channel.id, type: channel.type },
					messages: [msg('m1', 1), msg('m2', 2)],
				}),
			);

			channel._handleChannelEvent(notificationEvent());

			expect(getOrCreate).toHaveBeenCalledTimes(1);
			expect(getOrCreate.mock.calls[0][0]).toMatchObject({ state: true, watch: false });
			await vi.waitFor(() =>
				expect(channel.messagePaginator.items.map((m) => m.id)).toEqual(['m1', 'm2']),
			);
			expect(channel.messagePaginator.latestMessage?.id).toBe('m2');
		});

		it('queries the newest page, keeping the unsent message, when only it is left', async () => {
			seedLatestWindow(channel, [
				msg('m3', 3),
				{ ...msg('failed', 4), status: 'failed' },
			]);
			const getOrCreate = vi.spyOn(channel, 'getOrCreate').mockResolvedValue(
				generateChannel({
					channel: { id: channel.id, type: channel.type },
					messages: [msg('m1', 1), msg('m2', 2)],
				}),
			);

			channel._handleChannelEvent(notificationEvent());

			expect(getOrCreate).toHaveBeenCalledTimes(1);
			await vi.waitFor(() =>
				expect(channel.messagePaginator.items.map((m) => m.id)).toEqual([
					'm1',
					'm2',
					'failed',
				]),
			);
		});

		it('queries the newest page without watching after a query that was in flight', async () => {
			seedLatestWindow(channel, [msg('m1', 1), msg('m2', 2)]);
			const getOrCreate = vi
				.spyOn(channel, 'getOrCreate')
				.mockReturnValue(new Promise(() => {}));
			let settleQuery = () => {};
			const query = channel.runTrackedQuery(
				() =>
					new Promise((resolve) => {
						settleQuery = resolve;
					}),
			);

			channel._handleChannelEvent(notificationEvent());
			expect(getOrCreate).not.toHaveBeenCalled();

			settleQuery();
			await query;
			expect(getOrCreate).toHaveBeenCalledTimes(1);
			expect(getOrCreate.mock.calls[0][0]).toMatchObject({ state: true, watch: false });
		});

		it('does not query when the rewind left no visible message', () => {
			seedLatestWindow(channel, [msg('m3', 3), msg('m4', 4)]);
			const getOrCreate = vi.spyOn(channel, 'getOrCreate');

			channel._handleChannelEvent(notificationEvent({ channel: {} }));

			expect(channel.messagePaginator.items).toEqual([]);
			expect(getOrCreate).not.toHaveBeenCalled();
		});

		it('removes the hidden messages without querying the channel', () => {
			seedLatestWindow(channel, [msg('m1', 1), msg('m2', 2), msg('m3', 3), msg('m4', 4)]);
			const getOrCreate = vi.spyOn(channel, 'getOrCreate');

			channel._handleChannelEvent(notificationEvent());

			expect(channel.messagePaginator.items.map((m) => m.id)).toEqual(['m1', 'm2']);
			expect(channel.messagePaginator.latestMessage?.id).toBe('m2');
			expect(channel.data.last_message_at).to.equal(convertDateToTimestamp(at(2)));
			expect(getOrCreate).not.toHaveBeenCalled();
			getOrCreate.mockRestore();
		});

		it("does not take the user's total unread count as the channel's", () => {
			seedLatestWindow(channel, [msg('m1', 1), msg('m2', 2), msg('m3', 3), msg('m4', 4)]);
			channel.state.read = {
				[user.id]: {
					user: { id: user.id },
					last_read: convertDateToTimestamp(at(1)),
					unread_messages: 3,
				},
			};

			channel._handleChannelEvent(notificationEvent());

			// m3 and m4 were unread and are hidden; m2 stays unread
			expect(channel.state.read[user.id].unread_messages).to.equal(1);
		});

		it("takes the channel's unread count from the event when it carries one", () => {
			// lowering by the loaded hidden messages alone would leave 1
			seedLatestWindow(channel, [msg('m1', 1), msg('m2', 2), msg('m3', 3), msg('m4', 4)]);
			channel.state.read = {
				[user.id]: {
					user: { id: user.id },
					last_read: convertDateToTimestamp(at(1)),
					unread_messages: 3,
				},
			};

			channel._handleChannelEvent(notificationEvent({ unread_messages: 0 }));

			expect(channel.state.read[user.id].unread_messages).to.equal(0);
		});

		it('leaves the own unread count alone when the event carries no rewind', () => {
			seedOwnUnreadCount(channel, 4);

			channel._handleChannelEvent(notificationEvent({ rewind: undefined }));

			expect(channel.state.read[user.id].unread_messages).to.equal(4);
		});
	});

	describe('message.deleted', () => {
		it('message.delete removes quoted messages references', function () {
			const originalMessage = generateMsg({ cid: channel.cid, silent: true });
			channel._handleChannelEvent({
				type: 'message.new',
				user: { id: 'id' },
				message: originalMessage,
			});

			const quotingMessage = generateMsg({
				cid: channel.cid,
				silent: true,
				quoted_message: originalMessage,
				quoted_message_id: originalMessage.id,
			});

			channel._handleChannelEvent({
				type: 'message.new',
				user: { id: 'id2' },
				message: quotingMessage,
			});

			channel._handleChannelEvent({
				type: 'message.deleted',
				user: { id: 'id' },
				message: {
					...originalMessage,
					deleted_at: convertDateToTimestamp(new Date().toISOString()),
				},
			});

			expect(
				channel.messagePaginator.getItem(quotingMessage.id).quoted_message.deleted_at,
			).to.be.ok;
		});

		it('message.deleted hard delete removes message from messagePaginator', function () {
			const message = generateMsg({
				cid: channel.cid,
				id: 'hard-delete-message-id',
				silent: true,
			});
			channel.messagePaginator.ingestItem(message);
			expect(channel.messagePaginator.getItem(message.id)?.id).to.equal(message.id);

			channel._handleChannelEvent({
				type: 'message.deleted',
				user: { id: 'id' },
				hard_delete: true,
				message,
			});

			expect(
				channel.messagePaginator.items?.find((m) => m.id === message.id),
			).toBeUndefined();
		});

		it('message.deleted hard delete of an unread message lowers the own unread count', function () {
			const message = generateMsg({ cid: channel.cid, user: otherUser });
			channel.messagePaginator.ingestItem(message);
			seedOwnUnreadCount(channel, 2);

			channel._handleChannelEvent({
				type: 'message.deleted',
				user: otherUser,
				hard_delete: true,
				message,
			});

			expect(channel.state.unreadCount).to.equal(1);
		});

		it('message.deleted soft delete lowers the own unread count once, a later hard delete does not', function () {
			const message = generateMsg({ cid: channel.cid, user: otherUser });
			channel.messagePaginator.ingestItem(message);
			seedOwnUnreadCount(channel, 2);
			const deletedMessage = {
				...message,
				type: 'deleted',
				deleted_at: convertDateToTimestamp(),
			};

			channel._handleChannelEvent({
				type: 'message.deleted',
				user: otherUser,
				message: deletedMessage,
			});
			expect(channel.state.unreadCount).to.equal(1);

			channel._handleChannelEvent({
				type: 'message.deleted',
				user: otherUser,
				hard_delete: true,
				message: deletedMessage,
			});
			expect(channel.state.unreadCount).to.equal(1);
		});

		it('message.deleted does not lower the own unread count for a message already read', function () {
			const message = generateMsg({ cid: channel.cid, user: otherUser });
			channel.messagePaginator.ingestItem(message);
			seedOwnUnreadCount(channel, 2);
			channel.state.read = {
				...channel.state.read,
				[user.id]: {
					...channel.state.read[user.id],
					last_read: convertDateToTimestamp(),
				},
			};

			channel._handleChannelEvent({
				type: 'message.deleted',
				user: otherUser,
				hard_delete: true,
				message,
			});

			expect(channel.state.unreadCount).to.equal(2);
		});

		it("user.messages.deleted hard delete lowers the own unread count by the user's unread messages", function () {
			const thirdUser = { id: 'third-user' };
			channel.messagePaginator.ingestItem(
				generateMsg({ cid: channel.cid, user: otherUser }),
			);
			channel.messagePaginator.ingestItem(
				generateMsg({ cid: channel.cid, user: thirdUser }),
			);
			channel.messagePaginator.ingestItem(
				generateMsg({ cid: channel.cid, user: otherUser }),
			);
			seedOwnUnreadCount(channel, 3);

			channel._handleChannelEvent({
				type: 'user.messages.deleted',
				cid: channel.cid,
				user: otherUser,
				hard_delete: true,
			});

			expect(channel.state.unreadCount).to.equal(1);
		});

		it('user.messages.deleted hard delete counts unread messages outside the newest interval', function () {
			// e.g. a channel opened at its first unread message: the loaded interval does not reach the
			// newest message
			channel.messagePaginator.ingestPage({
				page: [
					generateMsg({ cid: channel.cid, user: otherUser }),
					generateMsg({ cid: channel.cid, user: otherUser }),
				],
				isHead: false,
				isTail: false,
				setActive: true,
			});
			expect(channel.messagePaginator.anchoredHeadItem).toBeUndefined();
			seedOwnUnreadCount(channel, 5);

			channel._handleChannelEvent({
				type: 'user.messages.deleted',
				cid: channel.cid,
				user: otherUser,
				hard_delete: true,
			});

			expect(channel.state.unreadCount).to.equal(3);
		});

		it('user.messages.deleted soft delete keeps the own unread count, as the server does', function () {
			channel.messagePaginator.ingestItem(
				generateMsg({ cid: channel.cid, user: otherUser }),
			);
			channel.messagePaginator.ingestItem(
				generateMsg({ cid: channel.cid, user: otherUser }),
			);
			seedOwnUnreadCount(channel, 2);

			channel._handleChannelEvent({
				type: 'user.messages.deleted',
				cid: channel.cid,
				user: otherUser,
				soft_delete: true,
			});

			expect(channel.state.unreadCount).to.equal(2);
		});

		it('message.deleted soft delete updates message in messagePaginator', function () {
			const message = generateMsg({
				cid: channel.cid,
				id: 'soft-delete-message-id',
				text: 'before delete',
			});
			channel.messagePaginator.ingestItem(message);

			const deletedAt = convertDateToTimestamp();
			channel._handleChannelEvent({
				type: 'message.deleted',
				user: { id: 'id' },
				message: { ...message, deleted_at: deletedAt },
			});

			const itemFromPaginator = channel.messagePaginator.getItem(message.id);
			expect(itemFromPaginator?.deleted_at).to.equal(deletedAt);
		});

		it('message.deleted (soft) ignores thread replies in messagePaginator', function () {
			const parentMessage = generateMsg({ id: 'thread-parent-id-on-delete' });
			const threadReply = generateMsg({
				id: 'thread-reply-id-on-delete',
				parent_id: parentMessage.id,
			});

			channel.messagePaginator.ingestItem(parentMessage);
			channel._handleChannelEvent({
				type: 'message.deleted',
				user: { id: 'id' },
				message: {
					...threadReply,
					deleted_at: convertDateToTimestamp(new Date().toISOString()),
				},
			});

			// A pure thread reply must never leak a "deleted" placeholder into the channel list.
			expect(channel.messagePaginator.getItem(threadReply.id)).to.be.undefined;
		});

		it('message.deleted (hard) ignores thread replies in messagePaginator', function () {
			const parentMessage = generateMsg({
				cid: channel.cid,
				id: 'thread-parent-id-on-hard-delete',
			});
			const threadReply = generateMsg({
				cid: channel.cid,
				id: 'thread-reply-id-on-hard-delete',
				parent_id: parentMessage.id,
			});

			channel.messagePaginator.ingestItem(parentMessage);
			channel._handleChannelEvent({
				type: 'message.deleted',
				user: { id: 'id' },
				hard_delete: true,
				message: threadReply,
			});

			expect(channel.messagePaginator.getItem(parentMessage.id)?.id).to.equal(
				parentMessage.id,
			);
			expect(channel.messagePaginator.getItem(threadReply.id)).to.be.undefined;
		});

		it('message.deleted syncs quoted_message references in messagePaginator', function () {
			const quotedMessage = generateMsg({
				id: 'quoted-message-id-on-delete',
				text: 'before delete',
			});
			const quoteCarrier = generateMsg({
				id: 'quote-carrier-id-on-delete',
				quoted_message_id: quotedMessage.id,
				quoted_message: quotedMessage,
			});

			channel.messagePaginator.setItems({
				valueOrFactory: [quotedMessage, quoteCarrier],
				isFirstPage: true,
				isLastPage: true,
			});

			channel._handleChannelEvent({
				type: 'message.deleted',
				user: { id: 'id' },
				message: {
					...quotedMessage,
					type: 'deleted',
					text: 'after delete',
					deleted_at: convertDateToTimestamp(new Date().toISOString()),
				},
			});

			expect(
				channel.messagePaginator.getItem(quoteCarrier.id)?.quoted_message?.type,
			).to.equal('deleted');
		});

		it('removes a pinned message on hard delete', () => {
			const msg = makePinned('p', '2020-01-01T00:00:00.000Z');
			seedPinned([msg]);

			channel._handleChannelEvent({
				type: 'message.deleted',
				message: msg,
				hard_delete: true,
			});

			expect(pinnedIds()).to.not.include('p');
		});
	});

	describe('reaction.new', () => {
		it('reaction.new applies to a message the paginator already holds', function () {
			const message = generateMsg({
				id: 'reaction-channel-message-id',
				own_reactions: [],
			});
			channel.messagePaginator.ingestPage({
				page: [formatMessage(message)],
				isHead: true,
				isTail: true,
				setActive: true,
			});

			channel._handleChannelEvent({
				type: 'reaction.new',
				message,
				reaction: {
					type: 'love',
					user_id: user.id,
					message_id: message.id,
					created_at: convertDateToTimestamp(new Date().toISOString()),
				},
			});

			const item = channel.messagePaginator.getItem(message.id);
			expect(item?.own_reactions?.some((r) => r.type === 'love')).to.be.true;
		});

		it('reaction.new does NOT pull in a message no collection holds', function () {
			// A reaction reports that a message's counts changed; it is not a signal to start
			// displaying a message that was never loaded. The reflect is a single store write
			// addressed by id, so with nothing holding it there is nothing to update.
			const message = generateMsg({ id: 'reaction-unheld-message-id' });

			channel._handleChannelEvent({
				type: 'reaction.new',
				message,
				reaction: {
					type: 'love',
					user_id: 'user-1',
					message_id: message.id,
					created_at: convertDateToTimestamp(new Date().toISOString()),
				},
			});

			expect(channel.messagePaginator.getItem(message.id)).to.be.undefined;
		});

		it('reaction.new ignores thread replies in messagePaginator', function () {
			const message = generateMsg({
				id: 'reaction-thread-message-id',
				parent_id: 'thread-parent-id',
			});

			channel._handleChannelEvent({
				type: 'reaction.new',
				message,
				reaction: {
					type: 'love',
					user_id: 'user-1',
					message_id: message.id,
					created_at: convertDateToTimestamp(new Date().toISOString()),
				},
			});

			expect(channel.messagePaginator.getItem(message.id)).to.be.undefined;
		});

		it('reflects a reaction on a pinned message', () => {
			const msg = makePinned('p', '2020-01-01T00:00:00.000Z', { own_reactions: [] });
			seedPinned([msg]);

			channel._handleChannelEvent({
				type: 'reaction.new',
				message: { ...msg, own_reactions: [] },
				reaction: {
					type: 'like',
					user_id: user.id,
					message_id: 'p',
					created_at: convertDateToTimestamp(new Date().toISOString()),
				},
			});

			const item = channel.pinnedMessagesPaginator.getItem('p');
			expect(item?.own_reactions?.some((r) => r.type === 'like')).to.be.true;
		});
	});

	describe('reaction.deleted', () => {
		// The parametrized cases also cover reaction.updated.
		['reaction.deleted', 'reaction.updated'].forEach((eventType) => {
			it(`${eventType} applies to a message the paginator already holds`, function () {
				const message = generateMsg({ id: `${eventType}-channel-message-id` });
				channel.messagePaginator.ingestPage({
					page: [formatMessage(message)],
					isHead: true,
					isTail: true,
					setActive: true,
				});

				channel._handleChannelEvent({
					type: eventType,
					message,
					reaction: {
						type: 'love',
						user_id: 'user-1',
						message_id: message.id,
						created_at: convertDateToTimestamp(new Date().toISOString()),
					},
				});

				expect(channel.messagePaginator.getItem(message.id)?.id).to.equal(message.id);
			});

			it(`${eventType} ignores thread replies in messagePaginator`, function () {
				const message = generateMsg({
					id: `${eventType}-thread-message-id`,
					parent_id: 'thread-parent-id',
				});

				channel._handleChannelEvent({
					type: eventType,
					message,
					reaction: {
						type: 'love',
						user_id: 'user-1',
						message_id: message.id,
						created_at: convertDateToTimestamp(new Date().toISOString()),
					},
				});

				expect(channel.messagePaginator.getItem(message.id)).to.be.undefined;
			});
		});
	});

	describe('user.messages.deleted', () => {
		const bannedUser = { id: 'banned-user' };
		const otherUser = { id: 'other-user' };

		it('updates messagePaginator items on soft delete', () => {
			const deletedAt = convertDateToTimestamp('2025-02-01T14:01:30.000Z');
			const bannedMessage = generateMsg({ id: 'mp-soft-banned', user: bannedUser });
			const quoteCarrier = generateMsg({
				id: 'mp-soft-quote-carrier',
				quoted_message: bannedMessage,
				quoted_message_id: bannedMessage.id,
				user: otherUser,
			});
			channel.messagePaginator.setItems({
				valueOrFactory: [bannedMessage, quoteCarrier],
				isFirstPage: true,
				isLastPage: true,
			});

			channel._handleChannelEvent({
				type: 'user.messages.deleted',
				cid: channel.cid,
				channel_type: channel.type,
				channel_id: channel.id,
				user: bannedUser,
				soft_delete: true,
				created_at: deletedAt,
			});

			const deletedFromPaginator = channel.messagePaginator.getItem(bannedMessage.id);
			expect(deletedFromPaginator?.type).to.equal('deleted');
			expect(deletedFromPaginator?.deleted_at).to.equal(deletedAt);

			const quoteCarrierFromPaginator = channel.messagePaginator.getItem(quoteCarrier.id);
			expect(quoteCarrierFromPaginator?.quoted_message?.type).to.equal('deleted');
			expect(quoteCarrierFromPaginator?.quoted_message?.deleted_at).to.equal(deletedAt);
		});

		it('updates messagePaginator items on hard delete', () => {
			const deletedAt = convertDateToTimestamp('2025-02-01T14:01:30.000Z');
			const bannedMessage = generateMsg({ id: 'mp-hard-banned', user: bannedUser });
			const quoteCarrier = generateMsg({
				id: 'mp-hard-quote-carrier',
				quoted_message: bannedMessage,
				quoted_message_id: bannedMessage.id,
				user: otherUser,
			});
			channel.messagePaginator.setItems({
				valueOrFactory: [bannedMessage, quoteCarrier],
				isFirstPage: true,
				isLastPage: true,
			});

			channel._handleChannelEvent({
				type: 'user.messages.deleted',
				cid: channel.cid,
				channel_type: channel.type,
				channel_id: channel.id,
				user: bannedUser,
				hard_delete: true,
				created_at: deletedAt,
			});

			expect(
				channel.messagePaginator.items?.find((m) => m.id === bannedMessage.id),
			).toBeUndefined();
			const quoteCarrierFromPaginator = channel.messagePaginator.getItem(quoteCarrier.id);
			expect(quoteCarrierFromPaginator?.quoted_message?.type).to.equal('deleted');
			expect(quoteCarrierFromPaginator?.quoted_message?.deleted_at).to.equal(deletedAt);
		});

		// Pinned-message deletion for a banned user (moved from the pinnedMessagesPaginator suite).
		it("marks a banned user's pinned messages deleted on user.messages.deleted (soft)", () => {
			seedPinned([makePinned('p', '2020-01-01T00:00:00.000Z', { user: bannedUser })]);

			channel._handleChannelEvent({
				type: 'user.messages.deleted',
				user: bannedUser,
				soft_delete: true,
				created_at: convertDateToTimestamp('2025-01-01T00:00:00.000Z'),
			});

			expect(channel.pinnedMessagesPaginator.getItem('p')?.type).to.equal('deleted');
		});

		it("removes a banned user's pinned messages on user.messages.deleted (hard)", () => {
			seedPinned([
				makePinned('p', '2020-01-01T00:00:00.000Z', { user: bannedUser }),
				makePinned('other', '2020-01-02T00:00:00.000Z', { user: otherUser }),
			]);

			channel._handleChannelEvent({
				type: 'user.messages.deleted',
				user: bannedUser,
				hard_delete: true,
				created_at: convertDateToTimestamp('2025-01-01T00:00:00.000Z'),
			});

			expect(channel.pinnedMessagesPaginator.items?.map((m) => m.id)).to.eql(['other']);
		});
	});

	// Regression coverage for GetStream/stream-chat-js#1736 at the per-channel event entry point
	// (channel.ts → _handleChannelEvent → messagePaginator.applyMessageDeletionForUser). Mirrors
	// the global-event regression suite in client.test.js but exercises the channel-scoped
	// user.messages.deleted event (one carrying a cid).
	describe('user.messages.deleted — quoted_message regression (#1736)', () => {
		const bannedUser = { id: 'banned-user' };

		it('does not throw on channel-scoped hard-delete when channel contains a same-user self-quote', () => {
			const m1 = generateMsg({
				created_at: convertDateToTimestamp('2020-01-01T00:00:01.000Z'),
				user: bannedUser,
			});
			const m2 = generateMsg({
				created_at: convertDateToTimestamp('2020-01-01T00:00:02.000Z'),
				user: bannedUser,
				quoted_message: m1,
				quoted_message_id: m1.id,
			});
			channel.messagePaginator.setItems({
				valueOrFactory: [m1, m2],
				isFirstPage: true,
				isLastPage: true,
			});

			const event = {
				type: 'user.messages.deleted',
				cid: channel.cid,
				channel_type: channel.type,
				channel_id: channel.id,
				user: bannedUser,
				hard_delete: true,
				created_at: convertDateToTimestamp('2025-02-01T14:01:30.000Z'),
			};

			expect(() => channel._handleChannelEvent(event)).not.to.throw();

			// Both messages belong to the banned user, so a hard delete drops both from the
			// active window. The point of the regression is that the self-quote (m2 → m1) does
			// not throw while doing so.
			const items = channel.messagePaginator.items ?? [];
			expect(items.find((m) => m.id === m1.id)).to.equal(undefined);
			expect(items.find((m) => m.id === m2.id)).to.equal(undefined);
		});
	});

	describe('notification.mark_unread', () => {
		let initialCountUnread;
		let initialReadState;
		let notificationMarkUnreadEvent;
		beforeEach(() => {
			initialCountUnread = 0;
			initialReadState = {
				last_read: convertDateToTimestamp(),
				last_read_message_id: '6',
				user,
				unread_messages: initialCountUnread,
				last_delivered_at: msToNs(1000),
				last_delivered_message_id: 'delivered-msg-id',
			};
			notificationMarkUnreadEvent = {
				type: 'notification.mark_unread',
				created_at: convertDateToTimestamp(),
				cid: channel.cid,
				channel_id: channel.id,
				channel_type: channel.type,
				channel: null,
				user,
				first_unread_message_id: '2',
				last_read_at: initialReadState.last_read - msToNs(1000),
				last_read_message_id: '1',
				unread_messages: 5,
				unread_count: 6,
				total_unread_count: 6,
				unread_channels: 2,
			};
		});

		it('should update channel read state produced for current user', () => {
			channel.state.read[user.id] = initialReadState;
			const event = notificationMarkUnreadEvent;

			channel._handleChannelEvent(event);

			expect(channel.state.unreadCount).to.be.equal(event.unread_messages);
			expect(channel.state.read[user.id].last_read).to.be.equal(event.last_read_at);
			expect(channel.state.read[user.id].last_read_message_id).to.be.equal(
				event.last_read_message_id,
			);
			expect(channel.state.read[user.id].unread_messages).to.be.equal(
				event.unread_messages,
			);
			expect(channel.state.read[user.id].last_delivered_at).toBe(
				initialReadState.last_delivered_at,
			);
			expect(channel.state.read[user.id].last_delivered_message_id).toBe(
				initialReadState.last_delivered_message_id,
			);
			expect(
				channel.messageReceiptsTracker.getUserProgress(user.id)?.lastReadRef.msgId,
			).toBe(event.last_read_message_id);
			expect(channel.messagePaginator.unreadStateSnapshot.getLatestValue()).toEqual({
				firstUnreadMessageId: event.first_unread_message_id,
				lastReadAt: event.last_read_at,
				lastReadMessageId: event.last_read_message_id,
				unreadCount: event.unread_messages,
			});
		});

		it('should reconcile tracker with metadata patch for notification.mark_unread', () => {
			channel.state.read[user.id] = initialReadState;
			const reconcileSpy = vi.spyOn(
				channel.messageReceiptsTracker,
				'reconcileFromReadStore',
			);

			channel._handleChannelEvent(notificationMarkUnreadEvent);

			expect(reconcileSpy).toHaveBeenCalledTimes(1);
			expect(reconcileSpy.mock.calls[0][0].meta).toEqual({
				changedUserIds: [user.id],
			});
		});

		it('should not update channel read state produced for another user or user is missing', () => {
			channel.state.read[user.id] = initialReadState;
			const { user: excludedUser, ...eventMissingUser } = notificationMarkUnreadEvent;
			const eventWithAnotherUser = {
				...notificationMarkUnreadEvent,
				user: { id: 'another-user' },
			};

			[eventWithAnotherUser, eventMissingUser].forEach((event) => {
				channel._handleChannelEvent(event);

				expect(channel.state.unreadCount).to.be.equal(initialCountUnread);
				expect(channel.state.read[user.id].last_read).to.be.equal(
					initialReadState.last_read,
				);
				expect(channel.state.read[user.id].last_read_message_id).to.be.equal(
					initialReadState.last_read_message_id,
				);
				expect(channel.state.read[user.id].unread_messages).to.be.equal(
					initialReadState.unread_messages,
				);
			});
		});
	});

	describe('message.read', () => {
		let initialCountUnread;
		let initialReadState;
		let messageReadEvent;

		beforeEach(() => {
			initialCountUnread = 100;
			initialReadState = {
				last_read: msToNs(1500),
				last_read_message_id: '6',
				first_unread_message_id: 'first-unread-msg-id',
				user,
				unread_messages: initialCountUnread,
				last_delivered_at: msToNs(1000),
				last_delivered_message_id: 'delivered-msg-id',
			};
			messageReadEvent = {
				type: 'message.read',
				created_at: msToNs(2000),
				cid: channel.cid,
				channel_member_count: 100,
				channel_type: channel.type,
				channel_id: channel.id,
				user,
				last_read_message_id: '6b1006ad-7a6d-49d1-82d9-5ee5e8167e49',
			};
		});

		it('should update channel read state produced for current user', () => {
			channel.state.read[user.id] = initialReadState;
			const event = messageReadEvent;

			channel._handleChannelEvent(event);

			expect(channel.state.unreadCount).toBe(0);
			expect(channel.state.read[user.id].last_read).toBe(messageReadEvent.created_at);
			expect(channel.state.read[user.id].last_read_message_id).toBe(
				event.last_read_message_id,
			);
			expect(channel.state.read[user.id].first_unread_message_id).toBeUndefined();
			expect(channel.state.read[user.id].unread_messages).toBe(0);
			expect(channel.state.read[user.id].last_delivered_at).toBe(
				messageReadEvent.created_at,
			);
			expect(channel.state.read[user.id].last_delivered_message_id).toBe(
				event.last_read_message_id,
			);
			expect(
				channel.messageReceiptsTracker.getUserProgress(user.id)?.lastReadRef.msgId,
			).toBe(event.last_read_message_id);
		});

		it('should update channel read state produced for another user', () => {
			const anotherUser = { id: 'another-user' };
			seedOwnUnreadCount(channel, initialCountUnread);
			channel.state.read[anotherUser.id] = initialReadState;
			const event = { ...messageReadEvent, user: anotherUser };

			channel._handleChannelEvent(event);

			expect(channel.state.unreadCount).toBe(initialCountUnread);
			expect(channel.state.read[anotherUser.id].last_read).toBe(
				messageReadEvent.created_at,
			);
			expect(channel.state.read[anotherUser.id].last_read_message_id).toBe(
				event.last_read_message_id,
			);
			expect(channel.state.read[anotherUser.id].first_unread_message_id).toBeUndefined();
			expect(channel.state.read[anotherUser.id].unread_messages).toBe(0);
			expect(channel.state.read[anotherUser.id].last_delivered_at).toBe(
				messageReadEvent.created_at,
			);
			expect(channel.state.read[anotherUser.id].last_delivered_message_id).toBe(
				event.last_read_message_id,
			);
		});

		it('should emit readStore subscription updates for single-user message.read events', () => {
			channel.state.read[user.id] = initialReadState;
			const changes = [];
			const unsubscribe = channel.state.subscribeWithSelector(
				(s) => ({ read: s.read }),
				(next, prev) => {
					if (!prev) return;
					changes.push({
						next: next.read[user.id],
						prev: prev.read[user.id],
					});
				},
			);

			channel._handleChannelEvent(messageReadEvent);
			unsubscribe();

			expect(changes).to.have.length(1);
			expect(changes[0].next).to.not.equal(changes[0].prev);
			expect(changes[0].next.last_read).toBe(messageReadEvent.created_at);
		});

		// Tests against this issue: https://github.com/GetStream/stream-chat-js/issues/1676
		it('should not touch channel read state for a thread read', () => {
			seedOwnUnreadCount(channel, initialCountUnread);
			channel.state.read[user.id] = initialReadState;
			const onMessageRead = vi.spyOn(channel.messageReceiptsTracker, 'onMessageRead');

			channel._handleChannelEvent({
				...messageReadEvent,
				thread: { parent_message_id: 'parent-message-id' },
			});

			expect(channel.state.unreadCount).toBe(initialCountUnread);
			expect(channel.state.read[user.id].last_read).toBe(initialReadState.last_read);
			expect(channel.state.read[user.id].last_read_message_id).toBe(
				initialReadState.last_read_message_id,
			);
			expect(channel.state.read[user.id].unread_messages).toBe(initialCountUnread);
			expect(onMessageRead).not.toHaveBeenCalled();
		});

		it('should not touch channel read state for another user\u2019s thread read', () => {
			const anotherUser = { id: 'another-user' };
			seedOwnUnreadCount(channel, initialCountUnread);
			channel.state.read[anotherUser.id] = initialReadState;
			const onMessageRead = vi.spyOn(channel.messageReceiptsTracker, 'onMessageRead');

			channel._handleChannelEvent({
				...messageReadEvent,
				user: anotherUser,
				thread: { parent_message_id: 'parent-message-id' },
			});

			expect(channel.state.unreadCount).toBe(initialCountUnread);
			expect(channel.state.read[anotherUser.id].last_read).toBe(
				initialReadState.last_read,
			);
			expect(channel.state.read[anotherUser.id].last_read_message_id).toBe(
				initialReadState.last_read_message_id,
			);
			expect(channel.state.read[anotherUser.id].unread_messages).toBe(initialCountUnread);
			expect(onMessageRead).not.toHaveBeenCalled();
		});

		// Skipping the case also skips the delivery sync at its tail. Pinned because it is a
		// deliberate behaviour change, not an oversight: the next `message.new` /
		// `message.delivered` / channel query supersedes the report anyway.
		it('should not sync delivery report candidates on a thread read', () => {
			const syncDeliveredCandidates = vi.spyOn(client, 'syncDeliveredCandidates');

			channel._handleChannelEvent({
				...messageReadEvent,
				thread: { parent_message_id: 'parent-message-id' },
			});

			expect(syncDeliveredCandidates).not.toHaveBeenCalled();
		});
	});

	describe('notification.mark_read', () => {
		let markReadEvent;

		beforeEach(() => {
			channel.state.read[user.id] = {
				last_read: msToNs(1500),
				last_read_message_id: '6',
				first_unread_message_id: 'first-unread-msg-id',
				user,
				unread_messages: 100,
			};
			markReadEvent = {
				type: 'notification.mark_read',
				created_at: msToNs(2000),
				cid: channel.cid,
				channel_type: channel.type,
				channel_id: channel.id,
				user,
				last_read_message_id: '6b1006ad-7a6d-49d1-82d9-5ee5e8167e49',
				unread_channels: 3,
			};
		});

		// the only read signal for a channel the user is not watching, which is most of a long list
		it('should reset the unread count of a channel read elsewhere', () => {
			channel._handleChannelEvent(markReadEvent);

			expect(channel.state.read[user.id].unread_messages).toBe(0);
			expect(channel.state.unreadCount).toBe(0);
			expect(channel.state.read[user.id].last_read).toBe(markReadEvent.created_at);
			expect(channel.state.read[user.id].last_read_message_id).toBe(
				markReadEvent.last_read_message_id,
			);
			expect(channel.state.read[user.id].first_unread_message_id).toBeUndefined();
		});

		it('should leave the channel read state untouched when a thread was read', () => {
			channel._handleChannelEvent({ ...markReadEvent, thread_id: 'thread-1' });

			expect(channel.state.read[user.id].unread_messages).toBe(100);
			expect(channel.state.read[user.id].last_read).toBe(msToNs(1500));
		});
	});

	describe('message.delivered', () => {
		let initialCountUnread;
		let initialReadState;
		let messageDeliveredEvent;

		beforeEach(() => {
			initialCountUnread = 100;
			initialReadState = {
				last_read: msToNs(1500),
				last_read_message_id: '6',
				user,
				unread_messages: initialCountUnread,
				last_delivered_at: msToNs(1000),
				last_delivered_message_id: 'delivered-msg-id',
			};
			messageDeliveredEvent = {
				type: 'message.delivered',
				created_at: msToNs(2000),
				cid: channel.cid,
				channel_member_count: 100,
				channel_type: channel.type,
				channel_id: channel.id,
				user,
				last_delivered_message_id: 'fd403be5-9207-48db-8bd7-13bd65ffbea6',
				last_delivered_at: msToNs(2000),
			};
		});

		it('should update channel read state produced for current user', () => {
			channel.state.read[user.id] = initialReadState;

			channel._handleChannelEvent(messageDeliveredEvent);

			expect(channel.state.unreadCount).toBe(initialReadState.unread_messages);
			expect(channel.state.read[user.id].last_read).toBe(initialReadState.last_read);
			expect(channel.state.read[user.id].last_read_message_id).toBe(
				initialReadState.last_read_message_id,
			);
			expect(channel.state.read[user.id].unread_messages).toBe(
				initialReadState.unread_messages,
			);
			expect(channel.state.read[user.id].last_delivered_at).toBe(
				messageDeliveredEvent.last_delivered_at,
			);
			expect(channel.state.read[user.id].last_delivered_message_id).toBe(
				messageDeliveredEvent.last_delivered_message_id,
			);
		});

		it('should not move canonical delivered state backwards on out-of-order events', () => {
			channel.state.read[user.id] = {
				...initialReadState,
				last_delivered_at: msToNs(3000),
				last_delivered_message_id: 'newer-message-id',
			};
			const olderDeliveryEvent = {
				...messageDeliveredEvent,
				created_at: msToNs(2000),
				last_delivered_at: msToNs(2000),
				last_delivered_message_id: 'older-message-id',
			};

			channel._handleChannelEvent(olderDeliveryEvent);

			expect(channel.state.read[user.id].last_delivered_at).toBe(msToNs(3000));
			expect(channel.state.read[user.id].last_delivered_message_id).toBe(
				'newer-message-id',
			);
		});

		it('should update channel read state produced for another user', () => {
			const anotherUser = { id: 'another-user' };
			seedOwnUnreadCount(channel, initialCountUnread);
			channel.state.read[anotherUser.id] = initialReadState;
			const event = { ...messageDeliveredEvent, user: anotherUser };

			channel._handleChannelEvent(event);

			expect(channel.state.unreadCount).toBe(initialCountUnread);
			expect(channel.state.read[anotherUser.id].last_read).toBe(
				initialReadState.last_read,
			);
			expect(channel.state.read[anotherUser.id].last_read_message_id).toBe(
				initialReadState.last_read_message_id,
			);
			expect(channel.state.read[anotherUser.id].unread_messages).toBe(
				initialReadState.unread_messages,
			);
			expect(channel.state.read[anotherUser.id].last_delivered_at).toBe(
				event.last_delivered_at,
			);
			expect(channel.state.read[anotherUser.id].last_delivered_message_id).toBe(
				event.last_delivered_message_id,
			);
		});

		it('prevents reporting delivery just reported', () => {
			// enable delivery events
			client._addChannelConfig({
				type: channel.type,
				config: { ...channel.serverConfig, delivery_events: true },
			});
			channel.state.read[user.id] = initialReadState;

			channel._handleChannelEvent({
				type: 'message.new',
				user: otherUser,
				message: generateMsg({
					cid: channel.cid,
					id: messageDeliveredEvent.last_delivered_message_id,
					date: messageDeliveredEvent.last_delivered_at,
				}),
			});
			expect(client.messageDeliveryReporter.deliveryReportCandidates.size).toBe(1);
			expect(
				client.messageDeliveryReporter.deliveryReportCandidates.get(channel.cid),
			).toBe(messageDeliveredEvent.last_delivered_message_id);

			channel._handleChannelEvent(messageDeliveredEvent);
			expect(client.messageDeliveryReporter.deliveryReportCandidates.size).toBe(0);
		});

		it('keeps reporting delivery if having newer deliveries', () => {
			// enable delivery events
			client._addChannelConfig({
				type: channel.type,
				config: { ...channel.serverConfig, delivery_events: true },
			});
			channel.state.read[user.id] = initialReadState;
			const newerMessage = generateMsg({
				cid: channel.cid,
				id: 'some-other-id',
				date: new Date(3000).toISOString(),
			});
			channel._handleChannelEvent({
				type: 'message.new',
				user: otherUser,
				message: newerMessage,
			});

			expect(client.messageDeliveryReporter.deliveryReportCandidates.size).toBe(1);
			expect(
				client.messageDeliveryReporter.deliveryReportCandidates.get(channel.cid),
			).toBe(newerMessage.id);

			// event refers to a message delivered 1000ms earlier than newerMessage - still want to report the newerMessage
			channel._handleChannelEvent(messageDeliveredEvent);
			expect(client.messageDeliveryReporter.deliveryReportCandidates.size).toBe(1);
			expect(
				client.messageDeliveryReporter.deliveryReportCandidates.get(channel.cid),
			).toBe(newerMessage.id);
		});

		it("does not sync the delivery buffer upon other user's delivery confirmation", () => {
			// enable delivery events
			client._addChannelConfig({
				type: channel.type,
				config: { ...channel.serverConfig, delivery_events: true },
			});
			channel.state.read[user.id] = initialReadState;

			channel._handleChannelEvent({
				type: 'message.new',
				user: otherUser,
				message: generateMsg({
					cid: channel.cid,
					id: messageDeliveredEvent.last_delivered_message_id,
					date: messageDeliveredEvent.last_delivered_at,
				}),
			});
			expect(client.messageDeliveryReporter.deliveryReportCandidates.size).toBe(1);
			expect(
				client.messageDeliveryReporter.deliveryReportCandidates.get(channel.cid),
			).toBe(messageDeliveredEvent.last_delivered_message_id);

			channel._handleChannelEvent({ ...messageDeliveredEvent, user: otherUser });
			expect(client.messageDeliveryReporter.deliveryReportCandidates.size).toBe(1);
			// the originally planned message id is kept to be reported
			expect(
				client.messageDeliveryReporter.deliveryReportCandidates.get(channel.cid),
			).toBe(messageDeliveredEvent.last_delivered_message_id);
		});

		it('does not override the delivery information in the read status', () => {});
	});

	describe('channel.visible', () => {
		it('should mark channel visible on channel.visible event', () => {
			const channelVisibleEvent = {
				channel: {
					blocked: false,
				},
				type: 'channel.visible',
				cid: 'messaging:id',
				channel_id: 'id',
				channel_type: 'messaging',
				user: {
					id: 'admin',
					role: 'admin',
					created_at: convertDateToTimestamp('2022-03-08T09:46:56.840739Z'),
					updated_at: convertDateToTimestamp('2022-03-15T08:30:09.796926Z'),
					last_active: convertDateToTimestamp('2023-05-24T09:20:31.041292724Z'),
					banned: false,
					online: true,
				},
				created_at: convertDateToTimestamp('2023-05-24T09:20:43.986615426Z'),
			};
			channel.data.hidden = true;
			channel.data.blocked = true;

			channel._handleChannelEvent(channelVisibleEvent);
			expect(channel.data.hidden).eq(false);
			expect(channel.data.blocked).eq(false);
		});

		it('should treat blocked separately from hidden on channel.visible event', () => {
			const channelVisibleEvent = {
				channel: {
					blocked: true,
				},
				type: 'channel.visible',
				cid: 'messaging:id',
				channel_id: 'id',
				channel_type: 'messaging',
				user: {
					id: 'admin',
					role: 'admin',
					created_at: convertDateToTimestamp('2022-03-08T09:46:56.840739Z'),
					updated_at: convertDateToTimestamp('2022-03-15T08:30:09.796926Z'),
					last_active: convertDateToTimestamp('2023-05-24T09:20:31.041292724Z'),
					banned: false,
					online: true,
				},
				created_at: convertDateToTimestamp('2023-05-24T09:20:43.986615426Z'),
			};
			channel.data.hidden = true;
			channel.data.blocked = true;

			channel._handleChannelEvent(channelVisibleEvent);
			expect(channel.data.hidden).eq(false);
			expect(channel.data.blocked).eq(true);
		});
	});

	describe('channel.hidden', () => {
		it('should mark channel hidden on channel.hidden event', () => {
			const channelVisibleEvent = {
				channel: {
					blocked: true,
				},
				type: 'channel.hidden',
			};
			channel.data.hidden = false;
			channel.data.blocked = false;

			channel._handleChannelEvent(channelVisibleEvent);
			expect(channel.data.hidden).eq(true);
			expect(channel.data.blocked).eq(true);
		});

		it('should treat blocked separately from hidden on channel.hidden event', () => {
			const channelVisibleEvent = {
				channel: {
					blocked: false,
				},
				type: 'channel.hidden',
			};
			channel.data.hidden = false;
			channel.data.blocked = false;

			channel._handleChannelEvent(channelVisibleEvent);
			expect(channel.data.hidden).eq(true);
			expect(channel.data.blocked).eq(false);
		});
	});

	describe('channel.updated', () => {
		it('should update the frozen flag and reload channel state when frozen changes', () => {
			const event = {
				channel: { frozen: true },
				type: 'channel.updated',
			};
			channel.data.frozen = false;
			const channelQuerySpy = vi.spyOn(channel, 'query');

			channel._handleChannelEvent(event);
			expect(channel.data.frozen).eq(true);
			expect(channelQuerySpy).toHaveBeenCalledTimes(1);

			channel._handleChannelEvent(event);
			expect(channelQuerySpy).toHaveBeenCalledTimes(1);

			// Make sure that we don't wipe out any data
		});

		it('channel.updated updates member_count from the event channel data', () => {
			channel.data = { member_count: 5 };

			channel._handleChannelEvent({
				type: 'channel.updated',
				channel: { member_count: 10 },
			});

			expect(channel.data.member_count).to.equal(10);
		});

		it('preserves member_count on channel.updated when event payload omits member_count', () => {
			channel.data.member_count = 3;
			channel.data.frozen = false;
			channel._handleChannelEvent({
				channel: { frozen: false },
				type: 'channel.updated',
			});

			expect(channel.data.member_count).to.equal(3);
			expect(channel.state.member_count).to.equal(3);
		});

		it(`should make sure that state reload doesn't wipe out existing data`, async () => {
			sinon
				.stub(client.api, 'sendRequest')
				.resolves({ ...mockChannelQueryResponse, metadata: {} });

			channel.state.members = {
				user: { id: 'user' },
			};
			channel.state.watchers = {
				user: { id: 'user' },
			};
			channel.state.read = {
				user: { id: 'user' },
			};
			seedLatestWindow(channel, [generateMsg()]);
			channel.state.watcher_count = 5;

			await channel.query();

			expect(Object.keys(channel.state.members).length).to.be.eq(1);
			expect(Object.keys(channel.state.watchers).length).to.be.eq(1);
			expect(Object.keys(channel.state.read).length).to.be.eq(1);
			expect(channel.messagePaginator.anchoredHeadItems.length).to.be.eq(1);
			expect(channel.state.watcher_count).to.be.eq(5);
		});
	});

	describe('user.banned / user.unbanned', () => {
		it('should update channel member ban state on user.banned and user.unbanned events', () => {
			const user = { id: 'user_id' };
			const shadowBanEvent = {
				type: 'user.banned',
				shadow: true,
				user,
			};
			const shadowUnbanEvent = {
				type: 'user.unbanned',
				shadow: true,
				user,
			};
			const banEvent = {
				type: 'user.banned',
				user,
			};
			const unbanEvent = {
				type: 'user.unbanned',
				user,
			};

			[
				[
					shadowBanEvent,
					banEvent,
					{ shadow_banned: true, banned: false },
					{ shadow_banned: false, banned: true },
				],
				[
					shadowBanEvent,
					shadowUnbanEvent,
					{ shadow_banned: true, banned: false },
					{ shadow_banned: false, banned: false },
				],
				[
					shadowBanEvent,
					unbanEvent,
					{ shadow_banned: true, banned: false },
					{ shadow_banned: false, banned: false },
				],
				[
					banEvent,
					shadowBanEvent,
					{ shadow_banned: false, banned: true },
					{ shadow_banned: true, banned: false },
				],
				[
					banEvent,
					shadowUnbanEvent,
					{ shadow_banned: false, banned: true },
					{ shadow_banned: false, banned: false },
				],
				[
					banEvent,
					unbanEvent,
					{ shadow_banned: false, banned: true },
					{ shadow_banned: false, banned: false },
				],
			].forEach(([firstEvent, secondEvent, expectAfterFirst, expectAfterSecond]) => {
				channel._handleChannelEvent(firstEvent);
				expect(channel.state.members[user.id].banned).eq(expectAfterFirst.banned);
				expect(channel.state.members[user.id].shadow_banned).eq(
					expectAfterFirst.shadow_banned,
				);
				channel._handleChannelEvent(secondEvent);
				expect(channel.state.members[user.id].banned).eq(expectAfterSecond.banned);
				expect(channel.state.members[user.id].shadow_banned).eq(
					expectAfterSecond.shadow_banned,
				);
			});
		});
	});
});

describe('Uninitialized Channel', () => {
	const user = { id: 'user' };
	const otherUser = { id: 'other-user' };
	let client;
	let channel;

	beforeEach(() => {
		client = new StreamChat('apiKey');
		client.user = user;
		client.user = { id: user.id };
		client.userMuteStatus = (targetId) => targetId.startsWith('mute');
		channel = client.channelManager.ensure({ type: 'messaging', id: 'id' });
		channel.initialized = false;
		channel.offlineMode = false;
	});

	it('returns 0 mentions in unread messages', () => {
		expect(channel.countUnreadMentions()).to.eq(0);
	});

	it('reports no lastRead data', () => {
		expect(channel.lastRead()).to.eq(null);
	});

	// Regression coverage for https://github.com/GetStream/stream-chat-js/issues/1732
	// `client.channelManager.ensure({ type, id })` registers the channel in the channel store with
	// `initialized = false`. Before the fix, a `message.new` arriving in that
	// window went dispatchEvent → _handleChannelEvent → _countMessageAsUnread →
	// muteStatus() → _checkInitialized() and threw, aborting the rest of the
	// dispatch cycle (client listeners, channel listeners, offlineDb).
	describe('regression #1732: dispatchEvent on an uninitialized channel', () => {
		const buildMessageNewEvent = () => ({
			type: 'message.new',
			cid: channel.cid,
			channel_type: channel.type,
			channel_id: channel.id,
			user: otherUser,
			message: generateMsg({ user: otherUser }),
			created_at: convertDateToTimestamp(new Date().toISOString()),
		});

		it('does not throw and still updates channel state on message.new', () => {
			expect(() => client.dispatchEvent(buildMessageNewEvent())).not.to.throw();
			expect(channel.state.unreadCount).to.equal(1);
		});

		it('does not throw for channels left uninitialized by query({ watch: false })', () => {
			// Production path called out in the issue: screens that fetch via
			// `query({ watch: false, state: false })` leave the channel in
			// the channel store with initialized=false indefinitely. We simulate
			// that final state — `initialized` is never flipped to true.
			expect(channel.initialized).to.be.false;
			expect(() => client.dispatchEvent(buildMessageNewEvent())).not.to.throw();
		});

		it('still invokes client and channel listeners (dispatch cycle is not aborted)', () => {
			const clientListener = vi.fn();
			const channelListener = vi.fn();
			client.on('message.new', clientListener);
			channel.on('message.new', channelListener);

			client.dispatchEvent(buildMessageNewEvent());

			expect(clientListener).toHaveBeenCalledOnce();
			expect(channelListener).toHaveBeenCalledOnce();
		});

		it('respects client mute state via _countMessageAsUnread without throwing', () => {
			expect(() => channel._countMessageAsUnread({ user: otherUser })).not.to.throw();
			expect(channel._countMessageAsUnread({ user: otherUser })).to.be.true;

			client.mutedChannels = [{ user, channel }];
			expect(channel._countMessageAsUnread({ user: otherUser })).to.be.false;
		});

		// muteStatus() is now gated on the channel having an id rather than on loaded state:
		// `client.mutedChannels` is populated at connect (`connection.ok`/`health.check`), not by
		// `watch()`, so the answer is already correct here. What it cannot answer for is a channel
		// with no id, whose `cid` reads `"<type>:undefined"` and matches no mute.
		it('public muteStatus() answers for an id-ful channel that was never watched', () => {
			expect(() => channel.muteStatus()).not.to.throw();
			expect(channel.muteStatus().muted).to.be.false;

			client.mutedChannels = [{ user, channel }];
			expect(channel.muteStatus().muted).to.be.true;
		});

		it('public muteStatus() throws for a channel with no id yet', () => {
			const distinct = client.channelManager.ensure({
				type: 'messaging',
				data: {
					members: [user.id, otherUser.id],
				},
			});
			expect(() => distinct.muteStatus()).to.throw(/isn't yet created/);
		});
	});
});

describe('reactive channel mute status', () => {
	let client;
	let channel;

	beforeEach(() => {
		client = new StreamChat('apiKey');
		client.user = { id: 'me' };
		channel = client.channelManager.ensure({ type: 'messaging', id: 'mute-reactivity' });
	});

	it('seeds state.muteStatus from client.mutedChannels at construction', () => {
		const preMutedClient = new StreamChat('apiKey');
		preMutedClient.user = { id: 'me' };
		preMutedClient.mutedChannels = [
			{
				channel: { cid: 'messaging:premuted' },
				created_at: convertDateToTimestamp('2024-01-01T00:00:00.000Z'),
			},
		];

		const preMuted = preMutedClient.channelManager.ensure({
			type: 'messaging',
			id: 'premuted',
		});

		expect(preMuted.state.getLatestValue().muteStatus.muted).to.be.true;
	});

	it('reactively reflects notification.channel_mutes_updated into state.muteStatus', () => {
		expect(channel.state.getLatestValue().muteStatus.muted).to.be.false;

		const seen = [];
		const unsubscribe = channel.state.subscribeWithSelector(
			(s) => ({ muted: s.muteStatus.muted }),
			({ muted }) => {
				seen.push(muted);
			},
		);

		client.dispatchEvent({
			type: 'notification.channel_mutes_updated',
			me: {
				channel_mutes: [
					{
						channel: { cid: channel.cid },
						created_at: convertDateToTimestamp('2024-01-01T00:00:00.000Z'),
					},
				],
			},
		});
		expect(channel.state.getLatestValue().muteStatus.muted).to.be.true;

		client.dispatchEvent({
			type: 'notification.channel_mutes_updated',
			me: { channel_mutes: [] },
		});
		unsubscribe();

		expect(channel.state.getLatestValue().muteStatus.muted).to.be.false;
		// the selector only fires on real transitions — no health.check churn
		expect(seen).to.eql([false, true, false]);
	});

	// https://github.com/GetStream/stream-chat-js/issues/1463: the server computes a member's
	// `notifications_muted` from the same channel mutes and sends no member event when they change.
	describe('membership.notifications_muted', () => {
		const ownMember = (notificationsMuted) => ({
			user_id: 'me',
			user: { id: 'me' },
			channel_role: 'channel_member',
			notifications_muted: notificationsMuted,
		});
		const muteThisChannel = () =>
			client.dispatchEvent({
				type: 'notification.channel_mutes_updated',
				me: {
					channel_mutes: [
						{
							channel: { cid: channel.cid },
							created_at: convertDateToTimestamp('2024-01-01T00:00:00.000Z'),
						},
					],
				},
			});

		it('follows notification.channel_mutes_updated on the membership and own member entry', () => {
			channel.state.partialNext({
				membership: ownMember(false),
				members: {
					me: ownMember(false),
					other: { user_id: 'other', user: { id: 'other' } },
				},
			});

			muteThisChannel();

			expect(channel.state.membership.notifications_muted).to.be.true;
			expect(channel.state.members.me.notifications_muted).to.be.true;
			expect(channel.state.members.other.notifications_muted).to.be.undefined;

			client.dispatchEvent({
				type: 'notification.channel_mutes_updated',
				me: { channel_mutes: [] },
			});

			expect(channel.state.membership.notifications_muted).to.be.false;
			expect(channel.state.members.me.notifications_muted).to.be.false;
		});

		it('corrects a query response that left the server before the mute landed', () => {
			muteThisChannel();

			channel._initializeState({
				membership: ownMember(false),
				members: [ownMember(false)],
			});

			expect(channel.state.membership.notifications_muted).to.be.true;
			expect(channel.state.members.me.notifications_muted).to.be.true;
		});

		const channelResponse = (notificationsMuted) =>
			generateChannel({
				channel: { id: 'mute-reactivity' },
				membership: ownMember(notificationsMuted),
				members: [ownMember(notificationsMuted)],
			});
		const timedMute = (expires) => ({
			channel: { cid: channel.cid },
			created_at: convertDateToTimestamp('2024-01-01T00:00:00.000Z'),
			expires,
		});

		it('keeps the stored value of an offline restore, which runs before connection.ok', () => {
			client.hydrateChannels([channelResponse(true)], { offlineMode: true });

			expect(client.mutedChannels).to.eql([]);
			expect(channel.offlineMode).to.be.true;
			expect(channel.state.membership.notifications_muted).to.be.true;
			expect(channel.state.members.me.notifications_muted).to.be.true;
		});

		it('corrects the first live response for a channel restored offline', () => {
			client.hydrateChannels([channelResponse(false)], { offlineMode: true });
			muteThisChannel();

			// `offlineMode` is still true while the live response is applied
			channel.applyChannelStateFromResponse(channelResponse(false), {
				isLatestMessageSet: true,
			});

			expect(channel.offlineMode).to.be.false;
			expect(channel.state.membership.notifications_muted).to.be.true;
			expect(channel.state.members.me.notifications_muted).to.be.true;
		});

		it('keeps the server value of a timed mute from a query response', () => {
			// The device clock says the mute ended, the server (with its own clock) says it has not.
			client.mutedChannels = [timedMute(msToNs(Date.now() - 1000))];

			channel._initializeState({
				membership: ownMember(true),
				members: [ownMember(true)],
			});

			expect(channel.state.getLatestValue().muteStatus.muted).to.be.false;
			expect(channel.state.membership.notifications_muted).to.be.true;
			expect(channel.state.members.me.notifications_muted).to.be.true;
		});

		it('fills a timed mute from the mutes when the response leaves the field out', () => {
			client.mutedChannels = [timedMute(msToNs(Date.now() + 60_000))];
			const { notifications_muted, ...member } = ownMember(false);

			channel._initializeState({ membership: member, members: [member] });

			expect(notifications_muted).to.be.false;
			expect(channel.state.membership.notifications_muted).to.be.true;
			expect(channel.state.members.me.notifications_muted).to.be.true;
		});

		it('corrects a member.updated for the current user that predates the mute', () => {
			channel.state.partialNext({
				membership: ownMember(false),
				members: { me: ownMember(false) },
			});
			muteThisChannel();

			channel._handleChannelEvent({
				type: 'member.updated',
				cid: channel.cid,
				member: {
					...ownMember(false),
					pinned_at: convertDateToTimestamp('2024-01-02T00:00:00.000Z'),
				},
			});

			expect(channel.state.membership.pinned_at).to.not.be.undefined;
			expect(channel.state.membership.notifications_muted).to.be.true;
			expect(channel.state.members.me.notifications_muted).to.be.true;
		});

		it('applies the mutes in the mute() response before the event lands', async () => {
			channel.state.partialNext({
				membership: ownMember(false),
				members: { me: ownMember(false) },
			});
			vi.spyOn(client.api, 'sendRequest').mockResolvedValue({
				duration: '1ms',
				own_user: {
					id: 'me',
					channel_mutes: [
						{
							channel: { cid: channel.cid },
							created_at: convertDateToTimestamp('2024-01-01T00:00:00.000Z'),
						},
					],
				},
			});

			await channel.mute();
			// a query response read before the event lands
			channel._initializeState({
				membership: ownMember(true),
				members: [ownMember(true)],
			});

			expect(client.mutedChannels.map((mute) => mute.channel.cid)).to.eql([channel.cid]);
			expect(channel.state.getLatestValue().muteStatus.muted).to.be.true;
			expect(channel.state.membership.notifications_muted).to.be.true;
			expect(channel.state.members.me.notifications_muted).to.be.true;
		});

		it('removes the unmuted channels from the mutes after unmute()', async () => {
			const other = { channel: { cid: 'messaging:other' }, created_at: 1 };
			client.dispatchEvent({
				type: 'notification.channel_mutes_updated',
				me: { channel_mutes: [timedMute(undefined), other] },
			});
			channel.state.partialNext({
				membership: ownMember(true),
				members: { me: ownMember(true) },
			});
			vi.spyOn(client.api, 'sendRequest').mockResolvedValue({ duration: '1ms' });

			await channel.unmute();
			// a query response read before the event lands
			channel._initializeState({
				membership: ownMember(false),
				members: [ownMember(false)],
			});

			expect(client.mutedChannels).to.eql([other]);
			expect(channel.state.getLatestValue().muteStatus.muted).to.be.false;
			expect(channel.state.membership.notifications_muted).to.be.false;
			expect(channel.state.members.me.notifications_muted).to.be.false;
		});

		it('leaves the membership of a channel the user is not a member of empty', () => {
			muteThisChannel();

			expect(channel.state.getLatestValue().muteStatus.muted).to.be.true;
			expect(channel.state.membership).to.eql({});
		});

		it('keeps the membership and members objects when they already match', () => {
			channel.state.partialNext({
				membership: ownMember(true),
				members: { me: ownMember(true) },
			});
			const { membership, members } = channel.state.getLatestValue();

			muteThisChannel();

			expect(channel.state.getLatestValue().muteStatus.muted).to.be.true;
			expect(channel.state.membership).to.equal(membership);
			expect(channel.state.members).to.equal(members);
		});

		it('publishes nothing on a repeated mute update that changes nothing', () => {
			channel.state.partialNext({
				membership: ownMember(false),
				members: { me: ownMember(false) },
			});
			muteThisChannel();

			const publishes = vi.fn();
			const unsubscribe = channel.state.subscribe(publishes);
			publishes.mockClear(); // subscribe() calls the listener once with the current value
			muteThisChannel();
			unsubscribe();

			expect(publishes).not.toHaveBeenCalled();
		});
	});
});

describe('Channels - Constructor', function () {
	const client = new StreamChat('key');
	// client.channelManager.ensure() now requires a connected user (userId derives from client.user).
	client.user = { id: 'thierry' };

	it('canonical form', function () {
		const channel = client.channelManager.ensure({
			type: 'messaging',
			id: '123',
			data: { cool: true },
		});
		expect(channel.cid).to.eql('messaging:123');
		expect(channel.id).to.eql('123');
		expect(channel.data.cool).to.eql(true);
	});

	it('custom data merges to the right with current data', function () {
		let channel = client.channelManager.ensure({
			type: 'messaging',
			id: 'brand_new_123',
			data: { cool: true },
		});
		expect(channel.cid).to.eql('messaging:brand_new_123');
		expect(channel.id).to.eql('brand_new_123');
		expect(channel.data.cool).to.eql(true);
		// Re-fetching a cached channel now merges only the reserved `custom` payload onto existing
		// data (ensure), leaving previously-set top-level data untouched.
		channel = client.channelManager.ensure({
			type: 'messaging',
			id: 'brand_new_123',
			data: {
				custom: { custom_cool: true },
			},
		});
		expect(channel.data.cool).to.eql(true);
		expect(channel.data.custom.custom_cool).to.eql(true);
	});

	it('default options', function () {
		const channel = client.channelManager.ensure({ type: 'messaging', id: '123' });
		expect(channel.cid).to.eql('messaging:123');
		expect(channel.id).to.eql('123');
	});

	it('null ID no options', function () {
		const channel = client.channelManager.ensure({ type: 'messaging' });
		expect(channel.id).to.eq(undefined);
	});

	it('undefined ID no options', function () {
		const channel = client.channelManager.ensure({ type: 'messaging' });
		expect(channel.id).to.eql(undefined);
		// own_capabilities stays undefined ("not yet loaded") until the channel is hydrated,
		// and no fields are fabricated onto an empty channel's data.
		expect(channel.data.own_capabilities).to.be.undefined;
		expect(Object.keys(channel.data)).to.eql([]);
	});

	it('short version with options', function () {
		const channel = client.channelManager.ensure({
			type: 'messaging',
			data: { members: ['tommaso', 'thierry'] },
		});
		expect(channel.data.members).to.eql(['tommaso', 'thierry']);
		expect(channel.id).to.eql(undefined);
	});

	it('null ID with options', function () {
		const channel = client.channelManager.ensure({
			type: 'messaging',
			data: {
				members: ['tommaso', 'thierry'],
			},
		});
		expect(channel.data.members).to.eql(['tommaso', 'thierry']);
		expect(channel.id).to.eql(undefined);
	});

	it('empty ID  with options', function () {
		const channel = client.channelManager.ensure({
			type: 'messaging',
			data: {
				members: ['tommaso', 'thierry'],
			},
		});
		expect(channel.data.members).to.eql(['tommaso', 'thierry']);
		expect(channel.id).to.eql(undefined);
	});

	it('empty ID  with options', function () {
		const channel = client.channelManager.ensure({
			type: 'messaging',
			data: {
				members: ['tommaso', 'thierry'],
			},
		});
		expect(channel.data.members).to.eql(['tommaso', 'thierry']);
		expect(channel.id).to.eql(undefined);
	});
});

describe('Ensure single channel per cid in the channel store', () => {
	const clientVish = new StreamChat('', '');
	const user = { id: 'user' };
	const channelType = 'messaging';

	clientVish.connectUser = () => {
		clientVish.user = user;
		clientVish.user = { id: user.id };
		clientVish.wsPromise = Promise.resolve();
		// A connected client has a live socket; `watch()` waits for one.
		clientVish.wsConnection._setStatus({
			isHealthy: true,
			connectionId: 'connection-id',
		});
	};

	clientVish.connectUser();

	it('channel created using id - case 1', async () => {
		clientVish.channelManager.clearChannels();

		const channelVishId = uuidv4();
		const mockedChannelResponse = generateChannel({
			channel: {
				id: channelVishId,
			},
		});

		// to mock the channel.watch call
		clientVish.api.sendRequest = () =>
			Promise.resolve({
				...getOrCreateChannelApi(mockedChannelResponse).response.data,
				metadata: {},
			});
		const channelVish_copy1 = clientVish.channelManager.ensure({
			type: 'messaging',
			id: channelVishId,
		});

		const cid = `${channelType}:${channelVishId}`;

		expect(clientVish.channelManager.get(cid)).to.not.be.undefined;
		expect(clientVish.channelManager.get(cid)).to.contain(channelVish_copy1);

		await channelVish_copy1.watch();
		const channelVish_copy2 = clientVish.channelManager.ensure({
			type: 'messaging',
			id: channelVishId,
		});
		await channelVish_copy2.watch();
		expect(channelVish_copy1).to.be.equal(channelVish_copy2);
	});
	it('channel created using id - case 2', async () => {
		clientVish.channelManager.clearChannels();

		const channelVishId = uuidv4();
		const mockedChannelResponse = generateChannel({
			channel: {
				id: channelVishId,
			},
		});

		// to mock the channel.watch call
		clientVish.api.sendRequest = () =>
			Promise.resolve({
				...getOrCreateChannelApi(mockedChannelResponse).response.data,
				metadata: {},
			});

		const channelVish_copy1 = clientVish.channelManager.ensure({
			type: 'messaging',
			id: channelVishId,
		});

		const cid = `${channelType}:${channelVishId}`;

		expect(clientVish.channelManager.get(cid)).to.not.be.undefined;
		expect(clientVish.channelManager.get(cid)).to.contain(channelVish_copy1);

		const channelVish_copy2 = clientVish.channelManager.ensure({
			type: 'messaging',
			id: channelVishId,
		});

		expect(clientVish.channelManager.get(cid)).to.not.be.undefined;
		expect(clientVish.channelManager.get(cid)).to.contain(channelVish_copy1);

		await channelVish_copy1.watch();
		await channelVish_copy2.watch();

		expect(channelVish_copy1).to.be.equal(channelVish_copy2);
	});

	/** Mocks `watch()` answering with the channel the server creates for these members. */
	const mockDistinctChannel = (users) => {
		const mockedChannelResponse = generateChannel({
			members: users.map((user) => generateMember({ user })),
		});
		clientVish.api.sendRequest = () =>
			Promise.resolve({
				...getOrCreateChannelApi(mockedChannelResponse).response.data,
				metadata: {},
			});
	};
	const tempCidOf = (users) =>
		`${channelType}:!members-${users
			.map((user) => user.id)
			.sort()
			.join(',')}`;

	it('channel created using member list moves to its real cid once watched', async () => {
		clientVish.channelManager.clearChannels();
		const userVish = generateUser();
		const userAmin = generateUser();
		mockDistinctChannel([userVish, userAmin]);
		const tmpCid = tempCidOf([userVish, userAmin]);

		const channelVish_copy1 = clientVish.channelManager.ensure({
			type: 'messaging',
			data: { members: [userAmin.id, userVish.id] },
		});
		expect(clientVish.channelManager.get(tmpCid)).to.equal(channelVish_copy1);

		await channelVish_copy1.watch();

		// the temporary cid is replaced by the real one
		expect(clientVish.channelManager.get(tmpCid)).to.be.undefined;
		expect(clientVish.channelManager.get(channelVish_copy1.cid)).to.equal(
			channelVish_copy1,
		);

		// found by its loaded members, so the temporary cid isn't stored again
		const channelVish_copy2 = clientVish.channelManager.ensure({
			type: 'messaging',
			data: { members: [userVish.id, userAmin.id] },
		});
		expect(clientVish.channelManager.get(tmpCid)).to.be.undefined;
		await channelVish_copy2.watch();
		expect(channelVish_copy2).to.equal(channelVish_copy1);
	});

	it('channel created using member list is one instance for the same members before it exists', async () => {
		clientVish.channelManager.clearChannels();
		const userVish = generateUser();
		const userAmin = generateUser();
		mockDistinctChannel([userVish, userAmin]);

		const channelVish_copy1 = clientVish.channelManager.ensure({
			type: 'messaging',
			data: { members: [userAmin.id, userVish.id] },
		});
		const channelVish_copy2 = clientVish.channelManager.ensure({
			type: 'messaging',
			data: { members: [userVish.id, userAmin.id] },
		});
		expect(channelVish_copy2).to.equal(channelVish_copy1);

		await channelVish_copy1.watch();
		await channelVish_copy2.watch();

		expect(clientVish.channelManager.values()).to.deep.equal([channelVish_copy1]);
	});

	it('channel created using type only', async () => {
		clientVish.channelManager.clearChannels();
		const mockedChannelResponse = generateChannel();
		clientVish.api.sendRequest = () =>
			Promise.resolve({
				...getOrCreateChannelApi(mockedChannelResponse).response.data,
				metadata: {},
			});

		const channelVish_copy1 = clientVish.channelManager.ensure({
			type: 'messaging',
			data: { custom: 'X' },
		});
		const channelVish_copy2 = clientVish.channelManager.ensure({
			type: 'messaging',
			data: { custom: 'X' },
		});
		// neither an id nor members: stored only once the server answers
		expect(channelVish_copy1).not.to.equal(channelVish_copy2);
		expect(clientVish.channelManager.values()).to.deep.equal([]);

		await channelVish_copy1.watch();
		await channelVish_copy2.watch();

		// the first to get the cid keeps it; the second is left unstored, not torn down
		expect(channelVish_copy1.cid).to.equal(channelVish_copy2.cid);
		expect(clientVish.channelManager.get(channelVish_copy1.cid)).to.equal(
			channelVish_copy1,
		);
		expect(channelVish_copy1.pendingDisposal).to.be.false;
		expect(channelVish_copy2.pendingDisposal).to.be.false;
	});
});

describe('event subscription and unsubscription', () => {
	it('channel.on should return unsubscribe handler', async () => {
		const client = await getClientWithUser();
		const channel = client.channelManager.ensure({ type: 'messaging', id: uuidv4() });

		const { unsubscribe: unsubscribe1 } = channel.on('message.new', () => {});
		const { unsubscribe: unsubscribe2 } = channel.on(() => {});

		// channel.listeners is now a Map<key, Set<handler>>; unsubscribing the last handler for a
		// key deletes the key entirely.
		expect(channel.listeners.size).to.be.equal(2);

		unsubscribe1();
		expect(channel.listeners.get('message.new')?.size ?? 0).to.be.equal(0);
		unsubscribe2();
		expect(channel.listeners.get('all')?.size ?? 0).to.be.equal(0);
	});
});
describe('Message search', async () => {
	const client = await getClientWithUser();

	// `client.search()` was removed - it forwarded to `client.search()` without scoping the query
	// to the channel, so it was a delegate with a misleading name. Search takes a single request
	// object `{ payload }` and forwards the payload straight to the generated ChatApi.search
	// (GET /search) via client.api.sendRequest. Sort normalization is not done inside search, so
	// the caller passes the already-shaped `{ field, direction }`.
	it('search with sorting by defined field', async () => {
		const sendRequest = vi
			.spyOn(client.api, 'sendRequest')
			.mockResolvedValue({ metadata: {} });
		const payload = { query: 'query', sort: [{ field: 'updated_at', direction: -1 }] };
		await client.search({ payload });
		expect(sendRequest).toHaveBeenCalledWith(
			'GET',
			'/api/v2/chat/search',
			undefined,
			{ payload },
			undefined,
			undefined,
			undefined,
		);
	});
	it('search with sorting by custom field', async () => {
		const sendRequest = vi
			.spyOn(client.api, 'sendRequest')
			.mockResolvedValue({ metadata: {} });
		const payload = { query: 'query', sort: [{ field: 'custom_field', direction: -1 }] };
		await client.search({ payload });
		expect(sendRequest).toHaveBeenCalledWith(
			'GET',
			'/api/v2/chat/search',
			undefined,
			{ payload },
			undefined,
			undefined,
			undefined,
		);
	});
	it('sorting and offset works', async () => {
		vi.spyOn(client.api, 'sendRequest').mockResolvedValue({ metadata: {} });
		await expect(
			client.search({
				payload: {
					query: 'query',
					offset: 1,
					sort: [{ field: 'custom_field', direction: -1 }],
				},
			}),
		).resolves.toBeDefined();
	});
	it('next and offset fails', async () => {
		await expect(
			client.search({ payload: { query: 'query', offset: 1, next: 'next' } }),
		).rejects.toThrow();
	});
});

describe('Channel latestMessage', async () => {
	let channel;
	let client;
	beforeEach(async () => {
		client = await getClientWithUser();
		channel = client.channelManager.ensure({ type: 'messaging', id: uuidv4() });
		client._addChannelConfig({ type: channel.type, config: {} });
	});

	it('should return the latest message - messages are in order', () => {
		channel.state = new ChannelState(channel);
		const latestMessageDate = '2018-01-01T00:13:24';
		seedLatestWindow(channel, [
			generateMsg({ date: '2018-01-01T00:00:00' }),
			generateMsg({ date: '2018-01-01T00:02:00' }),
			generateMsg({ date: latestMessageDate }),
		]);

		expect(channel.messagePaginator.anchoredHeadItem.created_at).to.be.equal(
			convertDateToTimestamp(latestMessageDate),
		);
	});

	it('should return the latest message - messages are out of order', () => {
		channel.state = new ChannelState(channel);
		const latestMessageDate = '2018-01-01T00:13:24';
		seedLatestWindow(channel, [
			generateMsg({ date: latestMessageDate }),
			generateMsg({ date: '2018-01-01T00:02:00' }),
			generateMsg({ date: '2018-01-01T00:00:00' }),
		]);

		expect(channel.messagePaginator.anchoredHeadItem.created_at).to.be.equal(
			convertDateToTimestamp(latestMessageDate),
		);
	});

	it('should return the latest message - state has more message sets loaded', () => {
		channel.state = new ChannelState(channel);
		const latestMessageDate = '2018-01-01T00:13:24';
		const latestMessages = [
			generateMsg({ date: latestMessageDate }),
			generateMsg({ date: '2018-01-01T00:02:00' }),
			generateMsg({ date: '2018-01-01T00:00:00' }),
		];
		const otherMessages = [
			generateMsg({ date: '2017-11-21T00:05:33' }),
			generateMsg({ date: '2017-11-21T00:05:35' }),
		];
		// latest (head) window + a separate, older window
		seedLatestWindow(channel, latestMessages);
		channel.messagePaginator.ingestPage({
			page: otherMessages.map((m) => formatMessage(m)),
			setActive: false,
		});

		expect(channel.messagePaginator.anchoredHeadItem.created_at).to.be.equal(
			convertDateToTimestamp(latestMessageDate),
		);
	});

	it('should return the latest message - system message is ignored when skip_last_msg_update_for_system_msgs: true', () => {
		client._addChannelConfig({
			cid: channel.cid,
			config: { skip_last_msg_update_for_system_msgs: true },
		});
		channel.state = new ChannelState(channel);
		const latestMessages = [
			generateMsg({ date: '2018-01-01T00:13:24', type: 'system' }),
			generateMsg({ date: '2018-01-01T00:02:00' }),
			generateMsg({ date: '2018-01-01T00:00:00' }),
		];
		// ingestion advances the tracked latest, skipping the newest (system) message per config.
		seedLatestWindow(channel, latestMessages);

		expect(channel.messagePaginator.latestMessageAt).toBe(latestMessages[1].created_at);
	});
});

describe('Channel last_message_at', () => {
	let channel;
	let client;
	beforeEach(async () => {
		client = await getClientWithUser();
		channel = client.channelManager.ensure({ type: 'messaging', id: uuidv4() });
		client._addChannelConfig({ type: channel.type, config: {} });
		channel.state = new ChannelState(channel);
	});

	const track = (msg) => channel.messagePaginator.trackLatestMessage(formatMessage(msg));

	it('advances monotonically as messages are tracked', () => {
		expect(channel.messagePaginator.latestMessageAt).to.be.null;
		track(generateMsg({ id: '0', date: '2020-01-01T00:00:00.000Z' }));
		expect(channel.messagePaginator.latestMessageAt).to.be.equal(
			convertDateToTimestamp('2020-01-01T00:00:00.000Z'),
		);
		track(generateMsg({ id: '1', date: '2019-01-01T00:00:00.000Z' }));
		expect(channel.messagePaginator.latestMessageAt).to.be.equal(
			convertDateToTimestamp('2020-01-01T00:00:00.000Z'),
		);

		track(generateMsg({ id: '2', date: '2020-01-01T00:00:00.001Z' }));
		expect(channel.messagePaginator.latestMessageAt).to.be.equal(
			convertDateToTimestamp('2020-01-01T00:00:00.001Z'),
		);
	});

	it('is not advanced by a thread-only reply', () => {
		track(
			generateMsg({ id: 'reply', date: '2020-01-01T00:00:00.000Z', parent_id: 'parent' }),
		);

		expect(channel.messagePaginator.latestMessageAt).to.be.null;
	});

	it('is null when nothing has been tracked or seeded', () => {
		expect(channel.messagePaginator.latestMessageAt).to.be.null;
	});

	it('takes the queried last_message_at', () => {
		// A channel surfaced by the channel-list query: latestMessageAt comes from the query's
		// `last_message_at`, so it sorts correctly even before its message paginator loads a page.
		channel.messagePaginator.setQueriedLatestMessageAt(
			convertDateToTimestamp('2023-05-03T11:12:53.993Z'),
		);
		expect(channel.messagePaginator.latestMessageAt).to.be.equal(
			convertDateToTimestamp('2023-05-03T11:12:53.993Z'),
		);
	});

	it('advances past the queried value when a newer message is tracked (monotonic max)', () => {
		channel.messagePaginator.setQueriedLatestMessageAt(
			convertDateToTimestamp('2020-01-01T00:00:00.000Z'),
		);
		track(generateMsg({ id: '0', date: '2021-06-01T00:00:00.000Z' }));
		expect(channel.messagePaginator.latestMessageAt).to.be.equal(
			convertDateToTimestamp('2021-06-01T00:00:00.000Z'),
		);
	});
});

describe('Channel _initializeState', () => {
	it('publishes a new watchers reference, keeping watchers already in state', async () => {
		const client = await getClientWithUser();
		const channel = client.channelManager.ensure({ type: 'messaging', id: uuidv4() });
		const alice = { id: 'alice' };
		const bob = { id: 'bob' };
		channel.state.watchers = { [alice.id]: alice };
		const previousWatchers = channel.state.watchers;
		const handler = vi.fn();
		channel.state.subscribeWithSelector(
			(state) => ({ watchers: state.watchers }),
			handler,
		);
		handler.mockClear();

		channel._initializeState({ watchers: [bob] });

		expect(handler).toHaveBeenCalledTimes(1);
		expect(channel.state.watchers).to.not.equal(previousWatchers);
		expect(channel.state.watchers).to.deep.equal({ [alice.id]: alice, [bob.id]: bob });
		expect(previousWatchers).to.deep.equal({ [alice.id]: alice });
	});

	it('should not keep members that have unwatched since last watch', async () => {
		const client = await getClientWithUser();
		const channel = client.channelManager.ensure({ type: 'messaging', id: uuidv4() });

		const firstState = {
			members: [
				{
					user: {
						id: 'alice',
					},
				},
				{
					user: {
						id: 'bob',
					},
				},
			],
		};

		channel._initializeState(firstState);

		expect(Object.keys(channel.state.members)).deep.to.be.equal(['alice', 'bob']);

		const secondState = {
			members: [
				{
					user: {
						id: 'alice',
					},
				},
			],
		};

		channel._initializeState(secondState);

		expect(Object.keys(channel.state.members)).deep.to.be.equal(['alice']);
	});

	it('should merge read state without overwriting existing users', async () => {
		const client = await getClientWithUser();
		const channel = client.channelManager.ensure({ type: 'messaging', id: uuidv4() });
		const existingUser = { id: 'existing-user' };
		const newUser = { id: 'new-user' };
		channel.messageReceiptsTracker.setPendingReadStoreReconcileMeta({
			changedUserIds: [existingUser.id],
		});
		channel.state.read = {
			[existingUser.id]: {
				last_read: convertDateToTimestamp(new Date('2026-01-01T00:00:00.000Z')),
				unread_messages: 1,
				user: existingUser,
			},
		};

		channel._initializeState({
			read: [
				{
					last_delivered_at: new Date('2026-01-02T00:00:00.000Z').toISOString(),
					last_delivered_message_id: 'delivered-message-id',
					last_read: convertDateToTimestamp(
						new Date('2026-01-02T00:00:00.000Z').toISOString(),
					),
					last_read_message_id: 'read-message-id',
					unread_messages: 0,
					user: newUser,
				},
			],
		});

		expect(channel.state.read[existingUser.id]).toBeDefined();
		expect(channel.state.read[newUser.id]).toBeDefined();
		expect(channel.state.read[newUser.id].last_read_message_id).toBe('read-message-id');
		expect(channel.messageReceiptsTracker.getUserProgress(existingUser.id)).toBeTruthy();
		expect(channel.messageReceiptsTracker.getUserProgress(newUser.id)).toBeTruthy();
	});
});

describe('Channel.query', async () => {
	it('places the full newest page on watch', async () => {
		const client = await getClientWithUser();
		const channel = client.channelManager.ensure({ type: 'messaging', id: uuidv4() });
		const mockedChannelQueryResponse = {
			...mockChannelQueryResponse,
			messages: Array.from(
				{ length: DEFAULT_QUERY_CHANNEL_MESSAGE_LIST_PAGE_SIZE },
				generateMsg,
			),
		};
		const stub = sinon
			.stub(client.api, 'sendRequest')
			.resolves({ ...mockedChannelQueryResponse, metadata: {} });
		await channel.watch();
		// Opening the channel places the returned page in the message paginator.
		expect(channel.messagePaginator.items).to.have.length(
			DEFAULT_QUERY_CHANNEL_MESSAGE_LIST_PAGE_SIZE,
		);
		expect(channel.messagePaginator.anchoredHeadItem).to.not.equal(undefined);
		stub.restore();
	});

	it('places a partial newest page on watch', async () => {
		const client = await getClientWithUser();
		const channel = client.channelManager.ensure({ type: 'messaging', id: uuidv4() });
		const mockedChannelQueryResponse = {
			...mockChannelQueryResponse,
			messages: Array.from(
				{ length: DEFAULT_QUERY_CHANNEL_MESSAGE_LIST_PAGE_SIZE - 1 },
				generateMsg,
			),
		};
		const stub = sinon
			.stub(client.api, 'sendRequest')
			.resolves({ ...mockedChannelQueryResponse, metadata: {} });
		await channel.watch();
		expect(channel.messagePaginator.items).to.have.length(
			DEFAULT_QUERY_CHANNEL_MESSAGE_LIST_PAGE_SIZE - 1,
		);
		stub.restore();
	});

	it('places no messages on create, which asks for no channel state', async () => {
		const client = await getClientWithUser();
		const channel = client.channelManager.ensure({ type: 'messaging', id: uuidv4() });
		const stub = sinon.stub(client.api, 'sendRequest').resolves({
			...mockChannelQueryResponse,
			messages: [],
			metadata: {},
		});
		await channel.create();
		expect(channel.messagePaginator.items).to.equal(undefined);
		stub.restore();
	});

	it('marks the window watched around a message as the newest when it holds the newest message, without showing it', async () => {
		const client = await getClientWithUser();
		const channel = client.channelManager.ensure({ type: 'messaging', id: uuidv4() });
		const at = (minute) => new Date(Date.UTC(2020, 0, 1, 0, minute, 0));
		const messages = [1, 2, 3].map((minute) =>
			generateMsg({ id: `m${minute}`, cid: channel.cid, date: at(minute) }),
		);
		vi.spyOn(channel, 'getOrCreate').mockResolvedValue(
			generateChannel({
				channel: {
					id: channel.id,
					type: channel.type,
					last_message_at: convertDateToTimestamp(at(3)),
				},
				messages,
			}),
		);

		// A full page around a message near the newest: from its shape alone, newer messages could
		// exist. Showing it is the paginator's own methods' job (`jumpToMessage()`).
		await channel.watch({ messages: { id_around: 'm2', limit: 3 } });

		expect(channel.messagePaginator.anchoredHeadItem?.id).to.equal('m3');
		expect(channel.messagePaginator.items).to.equal(undefined);
	});

	it('places no messages on a plain query', async () => {
		const client = await getClientWithUser();
		const channel = client.channelManager.ensure({ type: 'messaging', id: uuidv4() });
		const stub = sinon.stub(client.api, 'sendRequest').resolves({
			...mockChannelQueryResponse,
			messages: Array.from({ length: 3 }, generateMsg),
			metadata: {},
		});
		await channel.query({});
		expect(channel.messagePaginator.items).to.equal(undefined);
		stub.restore();
	});

	it('does not add the paginator page size to a plain query', async () => {
		const client = await getClientWithUser();
		const channel = client.channelManager.ensure({ type: 'messaging', id: uuidv4() });
		const getOrCreate = vi
			.spyOn(channel, 'getOrCreate')
			.mockResolvedValue(
				generateChannel({ channel: { id: channel.id, type: channel.type } }),
			);
		await channel.query({});
		expect(getOrCreate.mock.calls[0][0].messages).toBeUndefined();
	});

	describe('reports whether the queried page is the latest message set', () => {
		const queriedFlags = async (run) => {
			const client = await getClientWithUser();
			const channel = client.channelManager.ensure({ type: 'messaging', id: uuidv4() });
			vi.spyOn(channel, 'getOrCreate').mockResolvedValue(
				generateChannel({ channel: { id: channel.id, type: channel.type } }),
			);
			const upsertChannels = vi.fn();
			client.offlineDb = {
				executeQuerySafely: (fn, { method }) =>
					method === 'upsertChannels'
						? fn({ deleteHiddenMessages: vi.fn(), upsertChannels })
						: undefined,
			};
			const events = [];
			client.on('channels.queried', (event) => events.push(event));
			await run(channel);
			client.offlineDb = undefined;
			return {
				event: events[0].queriedChannels.isLatestMessageSet,
				offline: upsertChannels.mock.calls[0][0].isLatestMessagesSet,
			};
		};

		it('as latest for watch', async () => {
			expect(await queriedFlags((channel) => channel.watch())).toEqual({
				event: true,
				offline: true,
			});
		});

		it('as not latest for create, which asks for no channel state', async () => {
			expect(await queriedFlags((channel) => channel.create())).toEqual({
				event: false,
				offline: false,
			});
		});

		it('as not latest for watch around a message', async () => {
			expect(
				await queriedFlags((channel) =>
					channel.watch({ messages: { id_around: 'm1', limit: 25 } }),
				),
			).toEqual({ event: false, offline: false });
		});

		it('as not latest for a plain query', async () => {
			expect(await queriedFlags((channel) => channel.query({}))).toEqual({
				event: false,
				offline: false,
			});
		});

		it('as not latest for watch at a cursor', async () => {
			expect(
				await queriedFlags((channel) =>
					channel.watch({ messages: { id_lt: 'm1', limit: 25 } }),
				),
			).toEqual({ event: false, offline: false });
		});
	});

	describe('watch places the page it queries', () => {
		const at = (minute) => new Date(Date.UTC(2020, 0, 1, 0, minute, 0));
		const setup = async () => {
			const client = await getClientWithUser();
			const channel = client.channelManager.ensure({ type: 'messaging', id: uuidv4() });
			channel.messagePaginator.pageSize = 3;
			const msgIn = (minute) =>
				generateMsg({ id: `m${minute}`, cid: channel.cid, date: at(minute) });
			const respond = (minutes, lastMinute = minutes[minutes.length - 1]) =>
				vi.spyOn(channel, 'getOrCreate').mockResolvedValue(
					generateChannel({
						channel: {
							id: channel.id,
							type: channel.type,
							last_message_at: convertDateToTimestamp(at(lastMinute)),
						},
						messages: minutes.map(msgIn),
					}),
				);
			const ids = (items) => (items ?? []).map((m) => m.id);
			return { channel, respond, ids };
		};

		it('stores a page watched at a cursor, keeping the shown window', async () => {
			const { channel, respond, ids } = await setup();
			respond([8, 9, 10]);
			await channel.watch();

			respond([1, 2, 3], 10);
			await channel.runWatchQuery({ messages: { id_lt: 'm4', limit: 3 } });

			expect(ids(channel.messagePaginator.items)).toEqual(['m8', 'm9', 'm10']);
			expect(channel.messagePaginator.getItem('m1')).toBeDefined();
			expect(ids(channel.messagePaginator.anchoredHeadItems)).toEqual([
				'm8',
				'm9',
				'm10',
			]);

			// the stored page is no newest window, so loading older does not join it across m4
			respond([5, 6, 7], 10);
			await channel.messagePaginator.toTail();
			expect(ids(channel.messagePaginator.items)).toEqual([
				'm5',
				'm6',
				'm7',
				'm8',
				'm9',
				'm10',
			]);
		});

		it('keeps the shown window able to load older after an empty page watched at a cursor', async () => {
			const { channel, respond } = await setup();
			respond([8, 9, 10]);
			await channel.watch();
			expect(channel.messagePaginator.hasMoreTail).toBe(true);

			respond([], 10);
			await channel.runWatchQuery({ messages: { id_lt: 'm1', limit: 3 } });

			// the window's own flags, as showing it again publishes them
			await channel.messagePaginator.jumpToMessage('m9');
			expect(channel.messagePaginator.hasMoreTail).toBe(true);
		});

		it('keeps live messages shown when a page watched around a message takes them in', async () => {
			const { channel, respond, ids } = await setup();
			const live = (minute) =>
				formatMessage(
					generateMsg({ id: `m${minute}`, cid: channel.cid, date: at(minute) }),
				);
			channel.messagePaginator.ingestItem(live(50));
			expect(ids(channel.messagePaginator.items)).toEqual(['m50']);

			respond([48, 49, 50], 50);
			await channel.watch({ messages: { id_around: 'm49', limit: 3 } });
			expect(ids(channel.messagePaginator.items)).toEqual(['m48', 'm49', 'm50']);

			channel.messagePaginator.ingestItem(live(51));
			expect(ids(channel.messagePaginator.items)).toEqual(['m48', 'm49', 'm50', 'm51']);
		});

		it('keeps the shown window when watching around a message', async () => {
			const { channel, respond, ids } = await setup();
			respond([8, 9, 10]);
			await channel.watch();

			respond([4, 5, 6], 10);
			await channel.runWatchQuery({ messages: { id_around: 'm5', limit: 3 } });

			expect(ids(channel.messagePaginator.items)).toEqual(['m8', 'm9', 'm10']);
			expect(channel.messagePaginator.getItem('m5')).toBeDefined();
		});

		it('only stores a page watched around a message before anything is shown, for a jump to show it', async () => {
			const { channel, respond, ids } = await setup();
			const getOrCreate = respond([4, 5, 6], 10);

			await channel.watch({ messages: { id_around: 'm5', limit: 3 } });
			expect(channel.messagePaginator.items).toBeUndefined();

			await channel.messagePaginator.jumpToMessage('m5');

			expect(ids(channel.messagePaginator.items)).toEqual(['m4', 'm5', 'm6']);
			expect(getOrCreate).toHaveBeenCalledTimes(1);

			// loading older continues the shown window, and an empty page keeps it
			respond([], 10);
			await channel.messagePaginator.toTail();
			expect(ids(channel.messagePaginator.items)).toEqual(['m4', 'm5', 'm6']);
		});

		it('leaves a running paginator query its window when watching around a message meanwhile', async () => {
			const { channel, respond, ids } = await setup();
			const getOrCreate = respond([8, 9, 10]);
			await channel.watch();
			const response = (minutes) =>
				generateChannel({
					channel: {
						id: channel.id,
						type: channel.type,
						last_message_at: convertDateToTimestamp(at(10)),
					},
					messages: minutes.map((minute) =>
						generateMsg({ id: `m${minute}`, cid: channel.cid, date: at(minute) }),
					),
				});
			let respondOlder = () => {};
			getOrCreate.mockImplementationOnce(
				() =>
					new Promise((resolve) => {
						respondOlder = () => resolve(response([5, 6, 7]));
					}),
			);
			const older = channel.messagePaginator.toTail();
			await new Promise((resolve) => setTimeout(resolve, 0));

			getOrCreate.mockResolvedValueOnce(response([1, 2, 3]));
			await channel.runWatchQuery({ messages: { id_around: 'm2', limit: 3 } });
			expect(channel.messagePaginator.isLoading).toBe(true);

			respondOlder();
			await older;

			expect(ids(channel.messagePaginator.items)).toEqual([
				'm5',
				'm6',
				'm7',
				'm8',
				'm9',
				'm10',
			]);
			expect(channel.messagePaginator.getItem('m2')).toBeDefined();
			expect(channel.messagePaginator.isLoading).toBe(false);
		});

		it('continues the window that stopped being the newest from its newest sent message', async () => {
			const { channel, respond, ids } = await setup();
			const paginator = channel.messagePaginator;
			respond([38, 39, 40]);
			await channel.watch();
			paginator.ingestItem(
				formatMessage(
					generateMsg({ id: 'failed', cid: channel.cid, date: at(41), status: 'failed' }),
				),
			);

			// a page past the shown window that reaches the newest message
			respond([42, 43, 44]);
			await channel.runWatchQuery({ messages: { id_gt: 'm41', limit: 3 } });

			expect(ids(paginator.items)).toEqual(['m38', 'm39', 'm40', 'failed']);
			expect(paginator.hasMoreHead).toBe(true);
			expect(paginator.cursor?.headward).toBe('m40');
			expect(ids(paginator.intervalViews.getLatestValue().anchoredHead)).toEqual([
				'm42',
				'm43',
				'm44',
			]);
		});

		it('grows the shown window with a watched page that overlaps it', async () => {
			const { channel, respond, ids } = await setup();
			respond([8, 9, 10]);
			await channel.watch();

			respond([7, 8, 9], 10);
			await channel.runWatchQuery({ messages: { id_lt: 'm10', limit: 3 } });

			expect(ids(channel.messagePaginator.items)).toEqual(['m7', 'm8', 'm9', 'm10']);
			expect(channel.messagePaginator.hasMoreTail).toBe(true);
			expect(channel.messagePaginator.cursor?.tailward).toBe('m7');
		});

		it('stores a running paginator query page apart when a jump showed another window meanwhile', async () => {
			const { channel, respond, ids } = await setup();
			respond([8, 9, 10]);
			await channel.watch();
			// a page watched at a cursor is stored, for a jump to show later
			const getOrCreate = respond([1, 2, 3], 10);
			await channel.runWatchQuery({ messages: { id_lt: 'm4', limit: 3 } });
			const response = (minutes) =>
				generateChannel({
					channel: {
						id: channel.id,
						type: channel.type,
						last_message_at: convertDateToTimestamp(at(10)),
					},
					messages: minutes.map((minute) =>
						generateMsg({ id: `m${minute}`, cid: channel.cid, date: at(minute) }),
					),
				});
			let respondOlder = () => {};
			getOrCreate.mockImplementationOnce(
				() =>
					new Promise((resolve) => {
						respondOlder = () => resolve(response([5, 6, 7]));
					}),
			);
			const older = channel.messagePaginator.toTail();
			await new Promise((resolve) => setTimeout(resolve, 0));

			// the jump shows the stored window, without a request, while "load older" is running
			await channel.messagePaginator.jumpToMessage('m2');
			expect(ids(channel.messagePaginator.items)).toEqual(['m1', 'm2', 'm3']);
			// an error recorded meanwhile, which the query's success replaces
			channel.messagePaginator.state.partialNext({
				lastQueryError: new Error('offline'),
			});

			respondOlder();
			await older;

			expect(ids(channel.messagePaginator.items)).toEqual(['m1', 'm2', 'm3']);
			expect(channel.messagePaginator.getItem('m6')).toBeDefined();
			expect(channel.messagePaginator.isLoading).toBe(false);
			expect(channel.messagePaginator.lastQueryError).toBeUndefined();
		});

		it('leaves the loaded messages alone when watching for no messages', async () => {
			const { channel, respond, ids } = await setup();
			respond([8, 9, 10]);
			await channel.watch();

			respond([], 10);
			await channel.runWatchQuery({ messages: { limit: 0 } });

			expect(ids(channel.messagePaginator.items)).toEqual(['m8', 'm9', 'm10']);
		});

		it('asks for the page size when watching around a message without a limit', async () => {
			const { channel, respond } = await setup();
			const getOrCreate = respond([4, 5, 6], 10);

			await channel.watch({ messages: { id_around: 'm5' } });

			expect(getOrCreate.mock.calls[0][0].messages).toEqual({
				id_around: 'm5',
				limit: 3,
			});
		});
	});

	describe('paginator queries while other intervals are loaded', () => {
		const at = (minute) => new Date(Date.UTC(2020, 0, 1, 0, minute, 0));
		const createChannel = async () => {
			const client = await getClientWithUser();
			const channel = client.channelManager.ensure({ type: 'messaging', id: uuidv4() });
			channel.messagePaginator.pageSize = 3;
			const response = (minutes, lastMinute = 40) =>
				generateChannel({
					channel: {
						id: channel.id,
						type: channel.type,
						last_message_at: convertDateToTimestamp(at(lastMinute)),
					},
					messages: minutes.map((minute) =>
						generateMsg({ id: `m${minute}`, cid: channel.cid, date: at(minute) }),
					),
				});
			const getOrCreate = vi.spyOn(channel, 'getOrCreate');
			const respond = (minutes, lastMinute) =>
				getOrCreate.mockResolvedValueOnce(response(minutes, lastMinute));
			// the next request stays pending until the returned function answers it
			const respondLater = (minutes, lastMinute) => {
				let answer = () => {};
				getOrCreate.mockImplementationOnce(
					() =>
						new Promise((resolve) => {
							answer = () => resolve(response(minutes, lastMinute));
						}),
				);
				return () => answer();
			};
			const ids = (items) => (items ?? []).map((m) => m.id);
			const addError = vi.spyOn(client.notifications, 'addError');
			return { addError, at, channel, getOrCreate, ids, respond, respondLater };
		};
		const setup = async () => {
			const loaded = await createChannel();
			// the newest messages are shown, and m1–m3 are stored for a jump to show
			loaded.respond([38, 39, 40]);
			await loaded.channel.watch();
			loaded.respond([1, 2, 3]);
			await loaded.channel.runWatchQuery({ messages: { id_lt: 'm4', limit: 3 } });
			return loaded;
		};
		const nextTick = () => new Promise((resolve) => setTimeout(resolve, 0));

		describe('the latest claim decides the active interval', () => {
			it('keeps the window of a later jump when an earlier jump’s page arrives', async () => {
				const { addError, channel, getOrCreate, ids, respondLater } = await setup();
				const paginator = channel.messagePaginator;
				const answerJump = respondLater([19, 20, 21]);
				const jump = paginator.jumpToMessage('m20');
				await nextTick();

				await paginator.jumpToMessage('m2');
				expect(ids(paginator.items)).toEqual(['m1', 'm2', 'm3']);

				answerJump();
				expect(await jump).toBe(false);

				expect(ids(paginator.items)).toEqual(['m1', 'm2', 'm3']);
				expect(paginator.isLoading).toBe(false);
				expect(addError).not.toHaveBeenCalled();
				// the page stays stored, so jumping to it again needs no request
				const requests = getOrCreate.mock.calls.length;
				await paginator.jumpToMessage('m20');
				expect(ids(paginator.items)).toEqual(['m19', 'm20', 'm21']);
				expect(getOrCreate).toHaveBeenCalledTimes(requests);
			});

			it('lets a running jump show its page when a later jump is refused', async () => {
				const { addError, channel, ids, respondLater } = await setup();
				const paginator = channel.messagePaginator;
				const answerJump = respondLater([19, 20, 21]);
				const jump = paginator.jumpToMessage('m20');
				await nextTick();

				// a second tap while the first jump's request runs is refused
				expect(await paginator.jumpToMessage('m20')).toBe(false);
				expect(addError).toHaveBeenCalledTimes(1);

				answerJump();
				expect(await jump).toBe(true);
				expect(ids(paginator.items)).toEqual(['m19', 'm20', 'm21']);
			});

			it('keeps the window the reader returned to when an earlier jump’s page arrives', async () => {
				const { channel, ids, respondLater } = await setup();
				const paginator = channel.messagePaginator;
				const answerJump = respondLater([19, 20, 21]);
				const jump = paginator.jumpToMessage('m20');
				await nextTick();

				// away and back to the window shown when the jump started
				await paginator.jumpToMessage('m2');
				await paginator.jumpToTheLatestMessage();
				expect(ids(paginator.items)).toEqual(['m38', 'm39', 'm40']);

				answerJump();
				expect(await jump).toBe(false);

				expect(ids(paginator.items)).toEqual(['m38', 'm39', 'm40']);
				expect(paginator.getItem('m20')).toBeDefined();
			});

			it('keeps the window of a jump made while a reload keeping the items runs', async () => {
				const { channel, ids, respondLater } = await setup();
				const paginator = channel.messagePaginator;
				const answerReload = respondLater([39, 40, 41]);
				const reload = paginator.executeQuery({ keepPreviousItems: true, reset: 'yes' });
				await nextTick();

				await paginator.jumpToMessage('m2');
				expect(ids(paginator.items)).toEqual(['m1', 'm2', 'm3']);

				answerReload();
				await reload;

				expect(ids(paginator.items)).toEqual(['m1', 'm2', 'm3']);
				expect(paginator.getItem('m41')).toBeDefined();
				expect(paginator.isLoading).toBe(false);
			});

			it('keeps the window of a jump made while jumping to the latest message loads it', async () => {
				const { addError, channel, ids, respond, respondLater } = await setup();
				const paginator = channel.messagePaginator;
				// another stored window, and a newer latest message than the newest window holds
				respond([10, 11, 12], 42);
				await channel.runWatchQuery({ messages: { id_around: 'm11', limit: 3 } });
				paginator.unmarkStaleHead();
				await paginator.jumpToMessage('m2');
				const answerNewest = respondLater([41, 42], 42);
				const toLatest = paginator.jumpToTheLatestMessage();
				await nextTick();

				await paginator.jumpToMessage('m11');
				expect(ids(paginator.items)).toEqual(['m10', 'm11', 'm12']);

				answerNewest();
				expect(await toLatest).toBe(false);

				expect(ids(paginator.items)).toEqual(['m10', 'm11', 'm12']);
				expect(addError).not.toHaveBeenCalled();
				// the newest page is stored as the newest window, apart from the window shown
				await paginator.jumpToMessage('m42');
				expect(ids(paginator.items)).toEqual(['m41', 'm42']);
			});

			it('keeps the window of a jump made while jumping to the first unread message loads it', async () => {
				const { channel, ids, respondLater } = await setup();
				const paginator = channel.messagePaginator;
				// read up to minute 20, before every shown message
				paginator.setUnreadSnapshot({
					firstUnreadMessageId: null,
					lastReadAt: convertDateToTimestamp(at(20)),
					lastReadMessageId: null,
				});
				const answerUnread = respondLater([19, 20, 21]);
				const toUnread = paginator.jumpToTheFirstUnreadMessage();
				await nextTick();

				await paginator.jumpToMessage('m2');
				expect(ids(paginator.items)).toEqual(['m1', 'm2', 'm3']);

				answerUnread();
				expect(await toUnread).toBe(false);

				expect(ids(paginator.items)).toEqual(['m1', 'm2', 'm3']);
				expect(paginator.getItem('m21')).toBeDefined();
			});

			it('lets a running jump show its page when jumping to the latest message is refused', async () => {
				const { channel, ids, respond, respondLater } = await setup();
				const paginator = channel.messagePaginator;
				// the newest window no longer marked as the newest, so jumping to it needs a query
				respond([10, 11, 12], 42);
				await channel.runWatchQuery({ messages: { id_around: 'm11', limit: 3 } });
				paginator.unmarkStaleHead();
				const answerJump = respondLater([19, 20, 21], 42);
				const jump = paginator.jumpToMessage('m20');
				await nextTick();

				// refused while the jump's request runs
				expect(await paginator.jumpToTheLatestMessage()).toBe(false);

				answerJump();
				expect(await jump).toBe(true);
				expect(ids(paginator.items)).toEqual(['m19', 'm20', 'm21']);
			});

			it('lets a running jump show its page when jumping to the first unread message is refused', async () => {
				// nothing shown yet, so finding the first unread message needs a query
				const { channel, ids, respondLater } = await createChannel();
				const paginator = channel.messagePaginator;
				paginator.setUnreadSnapshot({
					firstUnreadMessageId: null,
					lastReadAt: convertDateToTimestamp(at(30)),
					lastReadMessageId: null,
				});
				const answerJump = respondLater([19, 20, 21]);
				const jump = paginator.jumpToMessage('m20');
				await nextTick();

				// refused while the jump's request runs
				expect(await paginator.jumpToTheFirstUnreadMessage()).toBe(false);

				answerJump();
				expect(await jump).toBe(true);
				expect(ids(paginator.items)).toEqual(['m19', 'm20', 'm21']);
			});
		});

		describe('a page that is only stored', () => {
			it('shows what it adds to the window being read, for a superseded jump', async () => {
				const { channel, ids, respondLater } = await setup();
				const paginator = channel.messagePaginator;
				const answerJump = respondLater([36, 37, 38]);
				const jump = paginator.jumpToMessage('m37');
				await nextTick();

				await paginator.jumpToMessage('m39');
				answerJump();
				expect(await jump).toBe(false);

				// the page overlaps the window being read, which grew
				expect(ids(paginator.items)).toEqual(['m36', 'm37', 'm38', 'm39', 'm40']);
			});

			it('shows what it adds to the window being read, for a load-older whose window was left', async () => {
				const { channel, ids, respond, respondLater } = await setup();
				const paginator = channel.messagePaginator;
				respond([34, 35, 36]);
				await channel.runWatchQuery({ messages: { id_lt: 'm37', limit: 3 } });
				const answerOlder = respondLater([35, 36, 37]);
				const older = paginator.toTail();
				await nextTick();

				await paginator.jumpToMessage('m35');
				answerOlder();
				await older;

				// the page continued m38–m40, which is no longer shown, and overlaps m34–m36
				expect(ids(paginator.items)).toEqual(['m34', 'm35', 'm36', 'm37']);
				expect(paginator.isLoading).toBe(false);
			});

			it('makes its window the only newest window when it reaches the newest message', async () => {
				const { channel, ids, respondLater } = await setup();
				const paginator = channel.messagePaginator;
				const answerReload = respondLater([42, 43, 44], 44);
				const reload = paginator.executeQuery({ keepPreviousItems: true, reset: 'yes' });
				await nextTick();

				await paginator.jumpToMessage('m2');
				answerReload();
				await reload;

				expect(ids(paginator.items)).toEqual(['m1', 'm2', 'm3']);
				expect(ids(paginator.anchoredHeadItems)).toEqual(['m42', 'm43', 'm44']);
				// the window that was the newest can load newer messages, up to the newest window
				await paginator.jumpToMessage('m39');
				expect(paginator.hasMoreHead).toBe(true);
			});
		});

		describe('a query at a shape the caller gives', () => {
			it('stores its page apart from the active interval, and shows it', async () => {
				const { channel, ids, respond } = await setup();
				const paginator = channel.messagePaginator;
				respond([10, 11, 12]);

				await paginator.executeQuery({ queryShape: { id_lt: 'm13', limit: 3 } });

				expect(ids(paginator.items)).toEqual(['m10', 'm11', 'm12']);
				// the newest interval stays apart, across the messages between them
				await paginator.jumpToMessage('m39');
				expect(ids(paginator.items)).toEqual(['m38', 'm39', 'm40']);
			});

			it('stores its page apart from an interval loaded without a query', async () => {
				const { at, channel, ids, respond } = await createChannel();
				const paginator = channel.messagePaginator;
				paginator.ingestPage({
					page: [38, 39, 40].map((minute) =>
						formatMessage(
							generateMsg({ id: `m${minute}`, cid: channel.cid, date: at(minute) }),
						),
					),
					isHead: true,
					setActive: true,
				});
				respond([10, 11, 12]);

				await paginator.executeQuery({ queryShape: { id_lt: 'm13', limit: 3 } });

				expect(ids(paginator.items)).toEqual(['m10', 'm11', 'm12']);
				await paginator.jumpToMessage('m39');
				expect(ids(paginator.items)).toEqual(['m38', 'm39', 'm40']);
			});

			it('claims the active interval, so a jump made while it runs wins', async () => {
				const { channel, ids, respondLater } = await setup();
				const paginator = channel.messagePaginator;
				const answer = respondLater([10, 11, 12]);
				const query = paginator.executeQuery({ queryShape: { id_lt: 'm13', limit: 3 } });
				await nextTick();

				await paginator.jumpToMessage('m2');
				answer();
				await query;

				expect(ids(paginator.items)).toEqual(['m1', 'm2', 'm3']);
				expect(paginator.getItem('m11')).toBeDefined();
				expect(paginator.isLoading).toBe(false);
			});

			it('shows its page when the active interval changed meanwhile without a claim', async () => {
				const { channel, ids, respondLater } = await setup();
				const paginator = channel.messagePaginator;
				const answer = respondLater([10, 11, 12]);
				const query = paginator.executeQuery({ queryShape: { id_lt: 'm13', limit: 3 } });
				await nextTick();

				paginator.setActiveInterval(
					paginator.itemIntervals.find((interval) => interval.itemIds.includes('m2')),
				);
				expect(ids(paginator.items)).toEqual(['m1', 'm2', 'm3']);
				answer();
				await query;

				expect(ids(paginator.items)).toEqual(['m10', 'm11', 'm12']);
			});
		});
	});

	it(`update the messageComposer config`, async () => {
		const client = await getClientWithUser();
		const channel = client.channelManager.ensure({ type: 'messaging', id: uuidv4() });
		expect(channel.messageComposer.config.location.enabled).toBe(true);

		const sendRequestStub = sinon.stub(client.api, 'sendRequest');
		// `cid`/`id` are overridden to the channel under test: the server config cache is keyed by cid,
		// so a response describing a different channel would land under that channel's key instead.
		sendRequestStub.onFirstCall().resolves({
			...mockChannelQueryResponse,
			channel: {
				...mockChannelQueryResponse.channel,
				cid: channel.cid,
				id: channel.id,
				config: { ...mockChannelQueryResponse.channel.config, shared_locations: false },
			},
			metadata: {},
		});

		sendRequestStub.onSecondCall().resolves({
			...mockChannelQueryResponse,
			channel: {
				...mockChannelQueryResponse.channel,
				cid: channel.cid,
				id: channel.id,
				config: { ...mockChannelQueryResponse.channel.config, shared_locations: true },
			},
			metadata: {},
		});

		await channel.query();
		expect(channel.messageComposer.config.location.enabled).toBe(false);

		await channel.query();
		expect(channel.messageComposer.config.location.enabled).toBe(true);
	});
});

describe('send reaction flow', () => {
	const messageId = 'msg-456';
	const reaction = { type: 'love' };
	const options = { enforce_unique: true, skip_push: true };
	// Reactions are sent as sendReaction(pathParams, request).
	const pathParams = { id: messageId };
	const request = { reaction, ...options };

	let client;
	let channel;
	let queueTaskSpy;

	beforeEach(async () => {
		client = await getClientWithUser();
		const offlineDb = new MockOfflineDB({ client });

		client.setOfflineDBApi(offlineDb);
		await client.offlineDb.init(client.userId);

		channel = client.channelManager.ensure({ type: 'messaging', id: 'test' });

		queueTaskSpy = vi.spyOn(client.offlineDb, 'queueTask').mockResolvedValue({});
	});

	afterEach(() => {
		vi.resetAllMocks();
	});

	describe('the full add (messageOperations.addReaction) queues through the offline DB', () => {
		const add = () =>
			channel.messageOperations.addReaction({ messageId, options, reaction });

		beforeEach(() => {
			vi.spyOn(client, 'sendReaction').mockResolvedValue({});
		});

		afterEach(() => {
			vi.resetAllMocks();
		});

		it('queues task if offlineDb exists', async () => {
			await add();

			expect(queueTaskSpy).toHaveBeenCalledTimes(1);

			const taskArg = queueTaskSpy.mock.calls[0][0];
			expect(taskArg).to.deep.equal({
				task: {
					channelId: 'test',
					channelType: 'messaging',
					messageId,
					payload: [pathParams, request],
					type: 'send-reaction',
				},
			});

			expect(client.sendReaction).not.toHaveBeenCalled();
		});

		it('sends the request directly if offlineDb throws', async () => {
			client.offlineDb.queueTask.mockRejectedValue(new Error('Offline failure'));

			await add();

			expect(client.sendReaction).toHaveBeenCalledTimes(1);
			expect(client.sendReaction).toHaveBeenCalledWith(pathParams, request);
		});

		it('sends the request directly if offlineDb is undefined', async () => {
			client.offlineDb = undefined;

			await add();

			expect(client.sendReaction).toHaveBeenCalledTimes(1);
			expect(client.sendReaction).toHaveBeenCalledWith(pathParams, request);
		});

		it('still queues on a channel that has no id yet, since the reaction runs on the client', async () => {
			const distinct = client.channel('messaging', undefined, {
				members: ['user-abc', 'other-user'],
			});

			await distinct.messageOperations.addReaction({ messageId, options, reaction });

			expect(queueTaskSpy).toHaveBeenCalledWith({
				task: {
					channelId: undefined,
					channelType: 'messaging',
					messageId,
					payload: [pathParams, request],
					type: 'send-reaction',
				},
			});
		});
	});

	describe('client.sendReaction (the HTTP request)', () => {
		it('sends the reaction to the correct endpoint with reaction and options', async () => {
			const sendRequestSpy = vi
				.spyOn(client.api, 'sendRequest')
				.mockResolvedValue({ metadata: {} });

			await client.sendReaction(pathParams, request);

			expect(queueTaskSpy).not.toHaveBeenCalled();
			expect(sendRequestSpy).toHaveBeenCalledTimes(1);
			expect(sendRequestSpy).toHaveBeenCalledWith(
				'POST',
				'/api/v2/chat/messages/{id}/reaction',
				{ id: messageId },
				undefined,
				{ reaction, enforce_unique: true, skip_push: true },
				'application/json',
				undefined,
			);
		});

		it('returns the response from the underlying call', async () => {
			vi.spyOn(client.api, 'sendRequest').mockResolvedValue({
				message: { id: messageId },
				metadata: {},
			});

			const result = await client.sendReaction(pathParams, request);

			expect(result.message).toMatchObject({ id: messageId });
		});
	});

	describe('channel.sendReaction (a pass-through to client.sendReaction)', () => {
		it('forwards every argument to client.sendReaction and returns its response', async () => {
			const response = { message: { id: messageId } };
			const clientSendReaction = vi
				.spyOn(client, 'sendReaction')
				.mockResolvedValue(response);
			const requestOptions = { signal: new AbortController().signal };

			const result = await channel.sendReaction(pathParams, request, requestOptions);

			expect(clientSendReaction).toHaveBeenCalledTimes(1);
			expect(clientSendReaction).toHaveBeenCalledWith(
				pathParams,
				request,
				requestOptions,
			);
			expect(result).toBe(response);
			expect(queueTaskSpy).not.toHaveBeenCalled();
		});

		it('does not need the channel to have an id, since a reaction is addressed by message', async () => {
			const clientSendReaction = vi.spyOn(client, 'sendReaction').mockResolvedValue({});
			const distinct = client.channel('messaging', undefined, {
				members: ['user-abc', 'other-user'],
			});

			await distinct.sendReaction(pathParams, request);

			expect(clientSendReaction).toHaveBeenCalledWith(pathParams, request);
		});
	});
});

describe('delete reaction flow', () => {
	const messageId = 'msg-123';
	const reactionType = 'love';
	const user_id = 'user-abc';

	// Reactions are now deleted with a single request object: deleteReaction({ id, type, user_id? }).
	const request = { id: messageId, type: reactionType };

	let client;
	let channel;
	let queueTaskSpy;
	let deleteReactionSpy;

	beforeEach(async () => {
		client = await getClientWithUser({ id: user_id });
		const offlineDb = new MockOfflineDB({ client });

		client.setOfflineDBApi(offlineDb);
		await client.offlineDb.init(client.userId);

		channel = client.channelManager.ensure({ type: 'messaging', id: 'test' });
		// trick the channel into being initialized
		channel.initialized = true;

		// Add a fake message to the paginator for reaction-deletion optimistic update in the db
		// (the local reaction change reaches only a message something holds).
		channel.messagePaginator.ingestItem({ id: messageId });

		queueTaskSpy = vi.spyOn(client.offlineDb, 'queueTask').mockResolvedValue({});
		deleteReactionSpy = vi.spyOn(client.offlineDb, 'deleteReaction').mockResolvedValue();
	});

	afterEach(() => {
		vi.resetAllMocks();
	});

	describe('the full delete (messageOperations.deleteReaction) queues through the offline DB', () => {
		beforeEach(() => {
			vi.spyOn(client, 'deleteReaction').mockResolvedValue({});
		});

		afterEach(() => {
			vi.resetAllMocks();
		});

		it('queues task if offlineDb exists', async () => {
			await channel.messageOperations.deleteReaction({ messageId, type: reactionType });

			expect(queueTaskSpy).toHaveBeenCalledTimes(1);
			expect(queueTaskSpy).toHaveBeenCalledWith({
				task: {
					channelId: 'test',
					channelType: 'messaging',
					messageId,
					payload: [request],
					type: 'delete-reaction',
				},
			});

			expect(client.deleteReaction).not.toHaveBeenCalled();
		});

		it('skips calling offlineDb.deleteReaction if the message does not exist in the state, but still queues the task', async () => {
			const unknownId = 'some-unknown-message-id';
			await channel.messageOperations.deleteReaction({
				messageId: unknownId,
				type: reactionType,
			});

			expect(deleteReactionSpy).not.toHaveBeenCalled();
			expect(queueTaskSpy).toHaveBeenCalledTimes(1);
			expect(queueTaskSpy).toHaveBeenCalledWith({
				task: {
					channelId: 'test',
					channelType: 'messaging',
					messageId: unknownId,
					payload: [{ id: unknownId, type: reactionType }],
					type: 'delete-reaction',
				},
			});
			expect(client.deleteReaction).not.toHaveBeenCalled();
		});

		it('sends the request directly if offlineDb throws', async () => {
			queueTaskSpy.mockRejectedValue(new Error('Offline failure'));

			await channel.messageOperations.deleteReaction({ messageId, type: reactionType });

			expect(client.deleteReaction).toHaveBeenCalledTimes(1);
			expect(client.deleteReaction).toHaveBeenCalledWith(request);
		});

		it('sends the request directly if offlineDb is undefined', async () => {
			client.offlineDb = undefined;

			await channel.messageOperations.deleteReaction({ messageId, type: reactionType });

			expect(client.deleteReaction).toHaveBeenCalledTimes(1);
			expect(client.deleteReaction).toHaveBeenCalledWith(request);
		});
	});

	describe('client.deleteReaction (the HTTP request)', () => {
		it('returns the response from the underlying call, without queueing', async () => {
			vi.spyOn(client.api, 'sendRequest').mockResolvedValue({
				message: { id: messageId },
				metadata: {},
			});

			const result = await client.deleteReaction(request);

			expect(queueTaskSpy).not.toHaveBeenCalled();
			expect(result.message).toMatchObject({ id: messageId });
		});
	});

	describe('channel.deleteReaction (a pass-through to client.deleteReaction)', () => {
		it('forwards every argument to client.deleteReaction and returns its response', async () => {
			const response = { message: { id: messageId } };
			const clientDeleteReaction = vi
				.spyOn(client, 'deleteReaction')
				.mockResolvedValue(response);
			const requestOptions = { signal: new AbortController().signal };

			const result = await channel.deleteReaction(request, undefined, requestOptions);

			expect(clientDeleteReaction).toHaveBeenCalledTimes(1);
			expect(clientDeleteReaction).toHaveBeenCalledWith(
				request,
				undefined,
				requestOptions,
			);
			expect(result).toBe(response);
			expect(queueTaskSpy).not.toHaveBeenCalled();
			expect(deleteReactionSpy).not.toHaveBeenCalled();
		});
	});
});

describe('message sending flow', () => {
	let client;
	let channel;
	let queueTaskSpy;

	const message = {
		id: 'msg-123',
		text: 'Hello world',
		user: { id: 'user-abc' },
	};

	// Messages are now sent as a single request object: sendMessage({ message, ...flags }).
	const request = { message, skip_push: true };

	beforeEach(async () => {
		client = await getClientWithUser({ id: 'user-abc' });
		const offlineDb = new MockOfflineDB({ client });

		client.setOfflineDBApi(offlineDb);
		await client.offlineDb.init(client.userId);

		channel = client.channelManager.ensure({ type: 'messaging', id: 'test' });

		queueTaskSpy = vi.spyOn(client.offlineDb, 'queueTask').mockResolvedValue({});
	});

	afterEach(() => {
		vi.resetAllMocks();
	});

	describe('sendMessage attachment sanitization', () => {
		let sendRequestSpy;
		let sink;

		const sentMessage = () => sendRequestSpy.mock.calls[0][4].message;

		beforeEach(() => {
			sendRequestSpy = vi
				.spyOn(client.api, 'sendRequest')
				.mockResolvedValue({ metadata: {} });
			sink = vi.fn();
			chatLoggerSystem.configureLoggers({ utils: { sink, level: 'trace' } });
		});

		afterEach(() => {
			chatLoggerSystem.restoreDefaults();
		});

		// Sanitization lives in the HTTP request because every path converges there - the full send
		// and the offline replay of a queued task alike.
		it('strips composer-internal localMetadata from outgoing attachments', async () => {
			await channel.sendMessage({
				message: {
					...message,
					attachments: [
						{
							asset_url: 'https://cdn.example.com/f.pdf',
							localMetadata: { file: {}, id: 'a1', uploadState: 'finished' },
							type: 'file',
						},
					],
				},
			});

			const sent = sentMessage();
			expect(sent.attachments).toHaveLength(1);
			expect(sent.attachments[0]).not.toHaveProperty('localMetadata');
			expect(sent.attachments[0].asset_url).toBe('https://cdn.example.com/f.pdf');
		});

		it('drops an attachment whose upload never resolved, and warns', async () => {
			// Reachable when something bypasses the send path that awaits the uploads: without
			// this the API would store an attachment pointing at nothing.
			await channel.sendMessage({
				message: {
					...message,
					attachments: [
						{ asset_url: 'https://cdn.example.com/ok.pdf', type: 'file' },
						{
							localMetadata: { file: {}, id: 'a2', uploadState: 'uploading' },
							type: 'file',
						},
					],
				},
			});

			const sent = sentMessage();
			expect(sent.attachments).toHaveLength(1);
			expect(sent.attachments[0].asset_url).toBe('https://cdn.example.com/ok.pdf');
			expect(sink).toHaveBeenCalledWith(
				'warn',
				expect.stringContaining('Dropped 1 attachment(s)'),
				expect.objectContaining({ attachments: expect.any(Array) }),
			);
		});

		it('keeps a scraped-link attachment that has no asset_url', async () => {
			// og_scrape_url / title_link are valid sources; only a missing source counts as unresolved.
			await channel.sendMessage({
				message: {
					...message,
					attachments: [
						{
							localMetadata: { id: 'a3', uploadState: 'finished' },
							og_scrape_url: 'https://example.com',
							type: 'image',
						},
					],
				},
			});

			expect(sentMessage().attachments).toHaveLength(1);
		});

		it('leaves a message without attachments untouched', async () => {
			await channel.sendMessage({ message });

			expect(sentMessage()).toBe(message);
		});
	});

	describe('the full send (messageOperations.send) queues through the offline DB', () => {
		const send = (wireMessage = message) =>
			channel.messageOperations.send({
				localMessage: formatMessage({ ...message, created_at: Date.now() }),
				message: wireMessage,
				options: { skip_push: true },
			});

		beforeEach(() => {
			vi.spyOn(channel, 'sendMessage').mockResolvedValue({});
		});

		afterEach(() => {
			vi.resetAllMocks();
		});

		it('queues task if offlineDb exists and message has ID', async () => {
			await send();

			expect(queueTaskSpy).toHaveBeenCalledTimes(1);
			expect(queueTaskSpy).toHaveBeenCalledWith({
				task: {
					channelId: 'test',
					channelType: 'messaging',
					messageId: 'msg-123',
					payload: [request],
					type: 'send-message',
				},
			});

			expect(channel.sendMessage).not.toHaveBeenCalled();
		});

		it('sends the request directly if offlineDb is missing', async () => {
			client.offlineDb = undefined;

			await send();

			expect(channel.sendMessage).toHaveBeenCalledTimes(1);
			expect(channel.sendMessage).toHaveBeenCalledWith(request);
		});

		it('sends the request directly if message.id is missing', async () => {
			const noIdMessage = { ...message, id: undefined };

			await send(noIdMessage);

			expect(queueTaskSpy).not.toHaveBeenCalled();
			expect(channel.sendMessage).toHaveBeenCalledWith({
				message: noIdMessage,
				skip_push: true,
			});
		});

		it('throws before queueing on a channel that has no id yet', async () => {
			const distinct = client.channel('messaging', undefined, {
				members: ['user-abc', 'other-user'],
			});
			const sendRequestSpy = vi.spyOn(client.api, 'sendRequest');

			await expect(
				distinct.messageOperations.send({
					localMessage: formatMessage({ ...message, created_at: Date.now() }),
					message,
				}),
			).rejects.toThrow(/isn't yet created/);
			expect(queueTaskSpy).not.toHaveBeenCalled();
			expect(sendRequestSpy).not.toHaveBeenCalled();
		});

		it('queues with the id a channel gets once it has been created', async () => {
			const distinct = client.channel('messaging', undefined, {
				members: ['user-abc', 'other-user'],
			});
			// What `watch()` does when the server creates the channel.
			distinct.id = 'created-later';

			await distinct.messageOperations.send({
				localMessage: formatMessage({ ...message, created_at: Date.now() }),
				message,
			});

			expect(queueTaskSpy).toHaveBeenCalledWith({
				task: expect.objectContaining({
					channelId: 'created-later',
					channelType: 'messaging',
					type: 'send-message',
				}),
			});
		});

		it('sends the request directly if offlineDb throws', async () => {
			queueTaskSpy.mockRejectedValue(new Error('Queue failed'));

			await send();

			expect(channel.sendMessage).toHaveBeenCalledWith(request);
		});
	});

	describe('sendMessage (the HTTP request)', () => {
		it('sends the message to the correct endpoint with options', async () => {
			const sendRequestSpy = vi
				.spyOn(client.api, 'sendRequest')
				.mockResolvedValue({ metadata: {} });

			await channel.sendMessage(request);

			expect(queueTaskSpy).not.toHaveBeenCalled();
			expect(sendRequestSpy).toHaveBeenCalledTimes(1);
			expect(sendRequestSpy).toHaveBeenCalledWith(
				'POST',
				'/api/v2/chat/channels/{type}/{id}/message',
				{ type: 'messaging', id: 'test' },
				undefined,
				{
					message,
					include_channel_context: undefined,
					include_mentioned_members: undefined,
					keep_channel_hidden: undefined,
					skip_enrich_url: undefined,
					skip_push: true,
				},
				'application/json',
				undefined,
			);
		});

		it('works without options', async () => {
			const sendRequestSpy = vi
				.spyOn(client.api, 'sendRequest')
				.mockResolvedValue({ metadata: {} });

			await channel.sendMessage({ message });

			expect(sendRequestSpy).toHaveBeenCalledWith(
				'POST',
				'/api/v2/chat/channels/{type}/{id}/message',
				{ type: 'messaging', id: 'test' },
				undefined,
				{
					message,
					include_channel_context: undefined,
					include_mentioned_members: undefined,
					keep_channel_hidden: undefined,
					skip_enrich_url: undefined,
					skip_push: undefined,
				},
				'application/json',
				undefined,
			);
		});
	});
});

describe('share location', () => {
	const userId = 'user-id';
	const staticLocation = {
		created_by_device_id: 'created_by_device_id',
		latitude: 1,
		longitude: 2,
		message_id: 'staticLocation_message_id',
	};
	const liveLocation = {
		created_by_device_id: 'created_by_device_id',
		end_at: 'end_at',
		latitude: 1,
		longitude: 2,
		message_id: 'liveLocation_message_id',
	};

	const setup = async () => {
		const client = await getClientWithUser({ id: 'user-abc' });
		const channel = client.channelManager.ensure({ type: 'messaging', id: 'test' });
		const sendMessageSpy = vi.spyOn(channel, 'sendMessage').mockResolvedValue({});
		const dispatchEventSpy = vi.spyOn(client, 'dispatchEvent').mockResolvedValue({});
		// stopLiveLocationSharing now goes through the generated client.updateLiveLocation.
		const updateLiveLocationSpy = vi
			.spyOn(client, 'updateLiveLocation')
			.mockResolvedValue({});
		return {
			channel,
			client,
			dispatchEventSpy,
			sendMessageSpy,
			updateLiveLocationSpy,
		};
	};

	it('forwards the location object', async () => {
		const { channel, sendMessageSpy } = await setup();

		// sendSharedLocation now forwards a single-object sendMessage request wrapping the location.
		await channel.sendSharedLocation(staticLocation);
		expect(sendMessageSpy).toHaveBeenCalledWith({
			message: { id: staticLocation.message_id, shared_location: staticLocation },
		});

		await channel.sendSharedLocation(liveLocation);
		expect(sendMessageSpy).toHaveBeenCalledWith({
			message: { id: liveLocation.message_id, shared_location: liveLocation },
		});
	});

	it('queues the send for offline replay when an offline DB is registered', async () => {
		const { channel, client } = await setup();
		client.setOfflineDBApi(new MockOfflineDB({ client }));
		await client.offlineDb.init(client.userId);
		const queueTask = vi.spyOn(client.offlineDb, 'queueTask').mockResolvedValue({});

		await channel.sendSharedLocation(liveLocation);

		expect(queueTask).toHaveBeenCalledWith({
			task: {
				channelId: 'test',
				channelType: 'messaging',
				messageId: liveLocation.message_id,
				payload: [
					{ message: { id: liveLocation.message_id, shared_location: liveLocation } },
				],
				type: 'send-message',
			},
		});
	});

	it('does not inject a user into the request payload', async () => {
		// The `userId`/`user` injection was dropped in the OpenAPI-client migration:
		// sendSharedLocation takes only the location and forwards no user object.
		const { channel, sendMessageSpy } = await setup();

		await channel.sendSharedLocation(staticLocation, userId);
		const sentArg = sendMessageSpy.mock.calls[0][0];
		expect(sentArg).to.deep.equal({
			message: { id: staticLocation.message_id, shared_location: staticLocation },
		});
		expect(sentArg.message.user).to.be.undefined;
	});
	it('emits live_location_sharing.started local event', async () => {
		const { channel, dispatchEventSpy, sendMessageSpy } = await setup();

		sendMessageSpy.mockResolvedValueOnce({ message: { id: staticLocation.message_id } });
		await channel.sendSharedLocation(staticLocation);
		expect(dispatchEventSpy).not.toHaveBeenCalled();

		sendMessageSpy.mockResolvedValueOnce({ message: { id: liveLocation.message_id } });
		await channel.sendSharedLocation(liveLocation);
		expect(dispatchEventSpy).toHaveBeenCalledWith({
			message: { id: liveLocation.message_id },
			type: 'live_location_sharing.started',
		});
	});

	it('stops live location sharing', async () => {
		const { channel, dispatchEventSpy, updateLiveLocationSpy } = await setup();

		updateLiveLocationSpy.mockResolvedValueOnce(staticLocation);
		await channel.stopLiveLocationSharing(staticLocation);
		expect(dispatchEventSpy).toHaveBeenCalledWith({
			live_location: expect.objectContaining(staticLocation),
			type: 'live_location_sharing.stopped',
		});

		updateLiveLocationSpy.mockResolvedValueOnce(liveLocation);
		await channel.stopLiveLocationSharing(liveLocation);
		expect(dispatchEventSpy).toHaveBeenCalledWith({
			live_location: expect.objectContaining(liveLocation),
			type: 'live_location_sharing.stopped',
		});
	});

	it('emits the local events when the channel is disposed during the request', async () => {
		const started = await setup();
		started.sendMessageSpy.mockImplementationOnce(async () => {
			started.channel.disconnect();
			return { message: { id: liveLocation.message_id } };
		});
		await started.channel.sendSharedLocation(liveLocation);
		expect(started.dispatchEventSpy).toHaveBeenCalledWith({
			message: { id: liveLocation.message_id },
			type: 'live_location_sharing.started',
		});

		const stopped = await setup();
		stopped.updateLiveLocationSpy.mockImplementationOnce(async () => {
			stopped.channel.disconnect();
			return liveLocation;
		});
		await stopped.channel.stopLiveLocationSharing(liveLocation);
		expect(stopped.dispatchEventSpy).toHaveBeenCalledWith({
			live_location: expect.objectContaining(liveLocation),
			type: 'live_location_sharing.stopped',
		});
	});

	it('stops sharing with only the request fields, whatever the location carries', async () => {
		const { channel, updateLiveLocationSpy } = await setup();

		// The request is sent as given, so the location's other fields would reach the server.
		await channel.stopLiveLocationSharing({
			...liveLocation,
			channel_cid: 'messaging:test',
		});

		expect(updateLiveLocationSpy).toHaveBeenCalledWith(
			{
				end_at: expect.any(Date),
				latitude: liveLocation.latitude,
				longitude: liveLocation.longitude,
				message_id: liveLocation.message_id,
			},
			undefined,
		);
	});
});

describe('Channel.query — initial page size', () => {
	let client;
	let channel;

	beforeEach(() => {
		client = new StreamChat('apiKey');
		client.user = { id: 'user' };
		// `reload()` re-watches, and `watch()` waits for a live socket.
		client.wsConnection._setStatus({ isHealthy: true, connectionId: 'connection-id' });
		const channelResponse = generateChannel();
		channel = client.channelManager.ensure({
			type: channelResponse.channel.type,
			id: channelResponse.channel.id,
		});
		channel.initialized = true;
	});

	afterEach(() => {
		vi.restoreAllMocks();
	});

	it('honors the paginator pageSize for the INITIAL open, not the server default', async () => {
		channel.messagePaginator.pageSize = 25;
		const getOrCreate = vi
			.spyOn(channel, 'getOrCreate')
			.mockResolvedValue(
				generateChannel({ channel: { id: channel.id, type: channel.type } }),
			);

		await channel.watch();

		// The initial open asks the server for exactly pageSize messages (not its larger default).
		// The request carries the signal `watch()` cancels it with.
		expect(getOrCreate).toHaveBeenCalledWith(
			expect.objectContaining({ messages: { limit: 25 } }),
			{ signal: expect.any(AbortSignal) },
		);
	});

	it('respects an explicit messages.limit (reconnect sizes it to the loaded window)', async () => {
		channel.messagePaginator.pageSize = 25;
		const getOrCreate = vi
			.spyOn(channel, 'getOrCreate')
			.mockResolvedValue(
				generateChannel({ channel: { id: channel.id, type: channel.type } }),
			);

		// e.g. channel.reload → runWatchQuery({ messages: { limit: items.length } }) — passed through
		// as-is.
		await channel.runWatchQuery({ messages: { limit: 80 } });

		expect(getOrCreate).toHaveBeenCalledWith(
			expect.objectContaining({ messages: { limit: 80 } }),
			undefined,
		);
	});
});

describe('Channel.reload', () => {
	let client;
	let channel;

	const at = (minute) => new Date(Date.UTC(2020, 0, 1, 0, minute, 0));
	// Messages need the channel cid so the main-list paginator's ingestItem filter ({ cid }) accepts them.
	const msg = (id, minute, overrides = {}) =>
		generateMsg({ id, cid: channel.cid, date: at(minute), ...overrides });

	beforeEach(() => {
		client = new StreamChat('apiKey');
		client.user = { id: 'user' };
		// `watch()` waits for a live socket; a connected client has one.
		client.wsConnection._setStatus({ isHealthy: true, connectionId: 'connection-id' });
		const channelResponse = generateChannel();
		channel = client.channelManager.ensure({
			type: channelResponse.channel.type,
			id: channelResponse.channel.id,
		});
		channel.initialized = true;
	});

	afterEach(() => {
		vi.restoreAllMocks();
	});

	it('reconciles a message hard-deleted while offline and keeps one that arrived during the fetch', async () => {
		// m3 (newest loaded) is the one hard-deleted while offline.
		seedLatestWindow(channel, [msg('m1', 1), msg('m2', 2), msg('m3', 3)]);
		expect(channel.messagePaginator.items.map((m) => m.id)).toEqual(['m1', 'm2', 'm3']);

		// reload() is a watch query with the full-window limit: the newest page reconciles the loaded newest
		// messages (reconcileNewestMessages, shared with the channel-list re-hydrate and connection
		// recovery). The loaded ids are read BEFORE this fetch, so a
		// brand-new message that lands via WS DURING it (below) — absent from the server page — must
		// survive. This exercises the whole read-before-await + reconcile chain end to end, not the
		// paginator in isolation.
		vi.spyOn(channel, 'getOrCreate').mockImplementation(async () => {
			channel.messagePaginator.ingestItem(formatMessage(msg('m4', 4)));
			return generateChannel({
				channel: { id: channel.id, type: channel.type },
				messages: [msg('m1', 1), msg('m2', 2)],
			});
		});

		await channel.reload();

		// m3 (in the pre-fetch snapshot, absent from the page) removed; m4 (arrived after) kept.
		expect(channel.messagePaginator.items.map((m) => m.id)).toEqual(['m1', 'm2', 'm4']);
	});

	it('requests the full loaded window when it is larger than a page', async () => {
		const wide = channel.messagePaginator.pageSize + 7;
		const loaded = Array.from({ length: wide }, (_, i) => msg(`m${i}`, i));
		seedLatestWindow(channel, loaded);
		const watchSpy = vi
			.spyOn(channel, 'runWatchQuery')
			.mockResolvedValue({ messages: loaded });

		await channel.reload();

		// Larger than pageSize, so the whole loaded window refreshes rather than just a page.
		expect(watchSpy).toHaveBeenCalledWith({ messages: { limit: wide } });
	});

	it('requests at least a page when the loaded window is smaller, so new messages are discoverable', async () => {
		// Regression guard. Sizing the request to the loaded count alone means asking the server for
		// exactly what we already hold: messages that arrived while offline can never come back.
		seedLatestWindow(channel, [msg('m1', 1), msg('m2', 2), msg('m3', 3)]);
		const watchSpy = vi
			.spyOn(channel, 'runWatchQuery')
			.mockResolvedValue({ messages: [msg('m1', 1), msg('m2', 2), msg('m3', 3)] });

		await channel.reload();

		expect(watchSpy).toHaveBeenCalledWith({
			messages: { limit: channel.messagePaginator.pageSize },
		});
	});

	it('shows a reloaded page past a gap with the failed (unsent) message, also to a reader', async () => {
		channel.activate();
		seedLatestWindow(channel, [
			msg('m1', 1),
			msg('m3', 3),
			// A just-attempted send that failed is the NEWEST thing in the channel — position it that
			// way, or the scenario is not one that can actually occur.
			msg('failed', 10, { status: 'failed' }),
		]);
		// a limit of 3 above the page size of 2 cannot prove the channel start: past a gap
		channel.messagePaginator.pageSize = 2;
		vi.spyOn(channel, 'getOrCreate').mockImplementation(async () =>
			generateChannel({
				channel: { id: channel.id, type: channel.type },
				messages: [msg('n8', 8), msg('n9', 9)],
			}),
		);

		await channel.reload();

		// the page replaces the loaded window and keeps the unsent message
		expect(channel.messagePaginator.items.map((m) => m.id)).toEqual([
			'n8',
			'n9',
			'failed',
		]);
		expect(channel.messagePaginator.anchoredHeadItems.map((m) => m.id)).toEqual([
			'n8',
			'n9',
			'failed',
		]);
		expect(channel.messagePaginator.getItem('m1')).toBeUndefined();
	});

	describe('with an own unsent message at the bottom', () => {
		// The device clock dates the unsent message; a live message the server dates earlier must
		// still be shown, before it.
		const loadWithOwnUnsentMessage = async (status) => {
			channel.activate();
			vi.spyOn(channel, 'getOrCreate').mockResolvedValueOnce(
				generateChannel({
					channel: { id: channel.id, type: channel.type },
					messages: [10, 11, 12].map((n) => msg(`m${n}`, n)),
				}),
			);
			await channel.watch();
			channel.messagePaginator.ingestItem(formatMessage(msg('mine', 20, { status })));
		};
		const ids = () => channel.messagePaginator.items.map((m) => m.id);

		it('shows a live message that arrives while it is sending', async () => {
			await loadWithOwnUnsentMessage('sending');

			channel.messagePaginator.ingestItem(formatMessage(msg('m15', 15)));

			expect(ids()).toEqual(['m10', 'm11', 'm12', 'm15', 'mine']);
		});

		it('shows live messages that arrive after it failed', async () => {
			await loadWithOwnUnsentMessage('failed');

			channel.messagePaginator.ingestItem(formatMessage(msg('m16', 16)));
			channel.messagePaginator.ingestItem(formatMessage(msg('m17', 17)));

			expect(ids()).toEqual(['m10', 'm11', 'm12', 'm16', 'm17', 'mine']);
		});
	});

	describe('after a reconnect across a gap', () => {
		// The channel is open at the bottom on m036–m060, one page of 25. While offline, m061–m100
		// arrive, m050 is hard-deleted on the server, and a message the user sends fails. The
		// reconnect reload returns the newest 25, m076–m100: it shares nothing with the loaded window.
		const id = (n) => `m${String(n).padStart(3, '0')}`;
		const range = (from, to) =>
			Array.from({ length: to - from + 1 }, (_, i) => msg(id(from + i), from + i));
		const respondWith = (messages) =>
			vi
				.spyOn(channel, 'getOrCreate')
				.mockResolvedValueOnce(
					generateChannel({ channel: { id: channel.id, type: channel.type }, messages }),
				);
		const ids = () => channel.messagePaginator.items.map((m) => m.id);

		const reconnectAcrossGap = async () => {
			channel.messagePaginator.pageSize = 25;
			channel.activate();
			respondWith(range(36, 60));
			await channel.watch();
			channel.messagePaginator.ingestItem(
				formatMessage(
					msg('failed', 70, {
						date: new Date(at(70).getTime() + 30_000),
						status: 'failed',
					}),
				),
			);
			respondWith(range(76, 100));
			await channel.reload();
		};

		it('shows the newest page, with the message that failed while offline', async () => {
			await reconnectAcrossGap();

			expect(ids()).toEqual(['failed', ...range(76, 100).map((m) => m.id)]);
			expect(channel.messagePaginator.hasMoreHead).toBe(false);
			expect(channel.messagePaginator.hasMoreTail).toBe(true);
		});

		it('shows a message sent right after the reconnect', async () => {
			await reconnectAcrossGap();

			channel.messagePaginator.ingestItem(formatMessage(msg('mine', 101)));

			expect(ids().at(-1)).toBe('mine');
		});

		it('does not bring back a message deleted on the server while offline', async () => {
			await reconnectAcrossGap();
			const getOrCreate = respondWith(range(51, 75));

			await channel.messagePaginator.toTail();

			expect(getOrCreate).toHaveBeenLastCalledWith(
				expect.objectContaining({ messages: expect.objectContaining({ id_lt: 'm076' }) }),
				undefined,
			);
			expect(ids()[0]).toBe('m051');
			expect(channel.messagePaginator.getItem('m050')).toBeUndefined();
		});

		it('keeps a page jumped to in the gap apart from the newest page, despite the failed message', async () => {
			await reconnectAcrossGap();
			const newest = ['failed', ...range(76, 100).map((m) => m.id)];
			respondWith(range(49, 73));

			await channel.messagePaginator.jumpToMessage('m061');

			// the failed message carries the device's clock, older than the newest page: the jumped
			// page must not merge across m074–m075 into it
			expect(ids()).toEqual(range(49, 73).map((m) => m.id));
			expect(channel.messagePaginator.hasMoreHead).toBe(true);
			expect(channel.messagePaginator.anchoredHeadItems.map((m) => m.id)).toEqual(newest);
		});

		it('does not show an update of a message in the gap', async () => {
			await reconnectAcrossGap();
			const shown = ids();

			channel._handleChannelEvent({
				type: 'message.updated',
				cid: channel.cid,
				message: msg('m072', 72, { text: 'edited' }),
			});

			expect(ids()).toEqual(shown);
		});

		it('keeps a retried failed message in the newest window, not in a page jumped to in the gap', async () => {
			await reconnectAcrossGap();
			const newest = channel.messagePaginator.anchoredHeadItems.map((m) => m.id);
			respondWith(range(49, 73));
			await channel.messagePaginator.jumpToMessage('m061');
			const failed = channel.messagePaginator.getItem('failed');

			channel.messagePaginator.ingestItem({ ...failed, status: 'sending' });

			expect(channel.messagePaginator.anchoredHeadItems.map((m) => m.id)).toEqual(newest);
			expect(ids()).toEqual(range(49, 73).map((m) => m.id));
			expect(channel.messagePaginator.getItem('failed')?.status).toBe('sending');
		});

		describe('with a message the newest page shares only since the request went out', () => {
			// Answers the reload's request with the newest 25, m077–m100 and `newest`, while
			// `duringRequest` runs before the response arrives.
			const reloadWhile = async (newest, duringRequest) => {
				vi.spyOn(channel, 'getOrCreate').mockImplementationOnce(async () => {
					duringRequest();
					return generateChannel({
						channel: { id: channel.id, type: channel.type },
						messages: [...range(77, 100), newest],
					});
				});
				await channel.reload();
			};
			const loadWindow = async () => {
				channel.messagePaginator.pageSize = 25;
				channel.activate();
				respondWith(range(36, 60));
				await channel.watch();
			};
			const newestPageIds = (newestId) => [...range(77, 100).map((m) => m.id), newestId];

			it('keeps the missed messages loadable when a live message arrives during the reload', async () => {
				await loadWindow();
				const live = msg('m101', 101);

				await reloadWhile(live, () =>
					channel.messagePaginator.ingestItem(formatMessage(live)),
				);

				// m061–m076 were missed: the page is not welded onto the old window across them
				expect(ids()).toEqual(newestPageIds('m101'));
				expect(channel.messagePaginator.hasMoreTail).toBe(true);
				const getOrCreate = respondWith(range(52, 76));
				await channel.messagePaginator.toTail();
				expect(getOrCreate).toHaveBeenLastCalledWith(
					expect.objectContaining({
						messages: expect.objectContaining({ id_lt: 'm077' }),
					}),
					undefined,
				);
				expect(ids()[0]).toBe('m052');
			});

			it('does not join the windows over a queued send delivered during the reload', async () => {
				await loadWindow();
				// sent while offline, so queued
				channel.messagePaginator.ingestItem(
					formatMessage(msg('hello', 70, { status: 'sending' })),
				);
				const delivered = msg('hello', 101);

				await reloadWhile(delivered, () =>
					channel.messagePaginator.ingestItem(formatMessage(delivered)),
				);

				expect(ids()).toEqual(newestPageIds('hello'));
				expect(channel.messagePaginator.getItem('m060')).toBeUndefined();
				expect(channel.messagePaginator.hasMoreTail).toBe(true);
			});
		});

		it('only stores a page older messages bring once the reload replaced the windows', async () => {
			channel.messagePaginator.pageSize = 25;
			channel.activate();
			respondWith(range(36, 60));
			await channel.watch();
			let respondOlder;
			vi.spyOn(channel, 'getOrCreate').mockImplementationOnce(
				() =>
					new Promise((resolve) => {
						respondOlder = () =>
							resolve(
								generateChannel({
									channel: { id: channel.id, type: channel.type },
									messages: range(11, 35),
								}),
							);
					}),
			);
			const loadingOlder = channel.messagePaginator.toTail();
			respondWith(range(76, 100));
			await channel.reload();

			respondOlder();
			await loadingOlder;

			expect(ids()).toEqual(range(76, 100).map((m) => m.id));
			expect(channel.messagePaginator.isLoading).toBe(false);
			expect(channel.messagePaginator.getItem('m011')).toBeDefined();
		});
	});

	describe("with the user's own messages shared by the newest page", () => {
		const own = { id: 'user' };
		const id = (n) => `m${String(n).padStart(3, '0')}`;
		const range = (from, to) =>
			Array.from({ length: to - from + 1 }, (_, i) => msg(id(from + i), from + i));
		const ids = () => channel.messagePaginator.items.map((m) => m.id);
		// The server's messages, oldest first. Answers each query as the server would: the newest
		// `limit` messages, older than `id_lt` when given.
		let serverMessages;
		const serveChannel = () =>
			vi.spyOn(channel, 'getOrCreate').mockImplementation(async (payload) => {
				const { limit, id_lt } = payload?.messages ?? {};
				const end = id_lt
					? serverMessages.findIndex((m) => m.id === id_lt)
					: serverMessages.length;
				return generateChannel({
					channel: { id: channel.id, type: channel.type },
					messages: serverMessages.slice(Math.max(0, end - limit), end),
				});
			});
		const openAtNewest = async (messages) => {
			channel.messagePaginator.pageSize = 100;
			channel.activate();
			serverMessages = messages;
			serveChannel();
			await channel.watch();
		};

		describe('after a reconnect with a message sent while offline', () => {
			// The reader is at the bottom of m001–m100. Offline, they send "hello" (queued) while
			// m101–m210 arrive on the server. On reconnect the offline queue replays before the newest
			// page is requested: the server accepts "hello", the newest message, and its message.new
			// confirms it. Both the loaded window and the newest page then hold it.
			const hello = (overrides) => msg('hello', 211, { user: own, ...overrides });
			const sendWhileOffline = async () => {
				await openAtNewest(range(1, 100));
				client.channelManager.markChannelsWatchInterrupted();
				channel.messagePaginator.ingestItem(
					formatMessage(
						hello({ date: new Date(at(100).getTime() + 30_000), status: 'sending' }),
					),
				);
				serverMessages = [...range(1, 210), hello()];
			};
			const confirmHello = () =>
				client.dispatchEvent({
					type: 'message.new',
					cid: channel.cid,
					message: hello(),
					user: own,
				});
			// every message the server holds is loaded in one window, "hello" once
			const expectNothingMissingFrom = (oldestId) => {
				const oldest = serverMessages.findIndex((m) => m.id === oldestId);
				expect(ids()).toEqual(serverMessages.slice(oldest).map((m) => m.id));
			};

			it('shows the newest page and loads the messages missed while offline', async () => {
				await sendWhileOffline();
				confirmHello();

				await channel.reload();

				// the reload asks for the 101 loaded messages: m111–m210 and "hello"
				expect(ids()[0]).toBe('m111');
				expectNothingMissingFrom('m111');
				expect(channel.messagePaginator.getItem('m100')).toBeUndefined();
				expect(channel.messagePaginator.hasMoreTail).toBe(true);
				await channel.messagePaginator.toTail();
				expectNothingMissingFrom('m011');
			});

			it('shows the newest page the watch restored by the confirmation loads', async () => {
				const unsubscribe = client.channelManager.registerSubscriptions();
				await sendWhileOffline();

				confirmHello();

				// a page of 100: m112–m210 and "hello"; the restored watch lands asynchronously
				await vi.waitFor(() => expect(ids()[0]).toBe('m112'), { timeout: 5000 });
				expect(channel.watchStatus).toBe(ChannelWatchStatus.Watching);
				expectNothingMissingFrom('m112');
				expect(channel.messagePaginator.getItem('m100')).toBeUndefined();
				await channel.messagePaginator.toTail();
				expectNothingMissingFrom('m012');
				unsubscribe();
			});
		});

		// m100, the newest loaded message, is the user's own; m099 is another user's
		const openWithOwnNewestMessage = () =>
			openAtNewest([...range(1, 99), msg('m100', 100, { user: own })]);

		it("merges a newest page that also shares another user's message", async () => {
			await openWithOwnNewestMessage();
			// the reload of 100 returns m099–m198
			serverMessages = [...serverMessages, ...range(101, 198)];

			await channel.reload();

			expect(ids()).toEqual(range(1, 198).map((m) => m.id));
		});

		it('merges a newest page starting at an own message the window held', async () => {
			// The same shape as a send replayed from the offline queue with exactly 99 messages sent
			// after it: the page and the window cannot tell the two apart, so it merges.
			await openWithOwnNewestMessage();
			// the reload of 100 returns m100–m199
			serverMessages = [...serverMessages, ...range(101, 199)];

			await channel.reload();

			expect(ids()).toEqual(range(1, 199).map((m) => m.id));
		});

		it('keeps older messages loaded when only own messages overlap after a reconnect', async () => {
			// One page of 25 is loaded, m076–m100, and the user wrote the last 10. While offline,
			// others send m101–m120. The reload of 25 returns m096–m120: it shares only the user's
			// m096–m100 with the window, and nothing was missed.
			const mine = (n) => msg(id(n), n, { user: own });
			channel.messagePaginator.pageSize = 25;
			channel.activate();
			serverMessages = [
				...range(1, 90),
				...Array.from({ length: 10 }, (_, i) => mine(91 + i)),
			];
			serveChannel();
			await channel.watch();
			client.channelManager.markChannelsWatchInterrupted();
			serverMessages = [...serverMessages, ...range(101, 120)];

			await channel.reload();

			expect(ids()).toEqual(range(76, 120).map((m) => m.id));
			expect(channel.messagePaginator.itemIntervals).toHaveLength(1);
			expect(channel.messagePaginator.hasMoreTail).toBe(true);
		});
	});

	it('does not put a failed thread-only reply from the offline DB into the channel list', async () => {
		seedLatestWindow(channel, [msg('m1', 1), msg('m2', 2)]);
		const offlineDb = new MockOfflineDB({ client });
		client.setOfflineDBApi(offlineDb);
		offlineDb.upsertChannels.mockResolvedValue([]);
		const reply = formatMessage(msg('reply', 3, { parent_id: 'm1', status: 'failed' }));
		vi.spyOn(offlineDb, 'getFailedMessages').mockResolvedValue([reply]);
		vi.spyOn(channel, 'getOrCreate').mockResolvedValue(
			generateChannel({
				channel: { id: channel.id, type: channel.type },
				messages: [msg('m1', 1), msg('m2', 2)],
			}),
		);

		await channel.reload();

		expect(channel.messagePaginator.items.map((m) => m.id)).toEqual(['m1', 'm2']);
		expect(channel.messagePaginator.getItem('reply')).toBeUndefined();
	});

	it('reloads when the offline DB fails to read the failed messages', async () => {
		seedLatestWindow(channel, [msg('m1', 1), msg('m2', 2)]);
		const offlineDb = new MockOfflineDB({ client });
		client.setOfflineDBApi(offlineDb);
		offlineDb.upsertChannels.mockResolvedValue([]);
		vi.spyOn(offlineDb, 'getFailedMessages').mockRejectedValue(
			new Error('db read failed'),
		);
		vi.spyOn(channel, 'getOrCreate').mockResolvedValue(
			generateChannel({
				channel: { id: channel.id, type: channel.type },
				messages: [msg('m1', 1), msg('m2', 2), msg('m3', 3)],
			}),
		);

		await expect(channel.reload()).resolves.toBeUndefined();

		expect(channel.messagePaginator.items.map((m) => m.id)).toEqual(['m1', 'm2', 'm3']);
	});

	it('puts back a failed message the placement of the reloaded page lost, without an offline DB', async () => {
		seedLatestWindow(channel, [
			msg('m1', 1),
			msg('m2', 2),
			msg('failed', 3, { status: 'failed' }),
		]);
		const paginator = channel.messagePaginator;
		// a placement that loses the unsent message, which no offline DB could restore
		const reconcile = paginator.reconcileNewestMessages;
		vi.spyOn(paginator, 'reconcileNewestMessages').mockImplementation((page, options) => {
			reconcile(page, options);
			paginator.removeItem({ id: 'failed' });
		});
		vi.spyOn(channel, 'getOrCreate').mockResolvedValue(
			generateChannel({
				channel: { id: channel.id, type: channel.type },
				messages: [msg('m1', 1), msg('m2', 2)],
			}),
		);

		await channel.reload();

		expect(paginator.items.map((m) => m.id)).toEqual(['m1', 'm2', 'failed']);
		expect(paginator.getItem('failed')?.status).toBe('failed');
	});

	it('does not put back the failed copy of a message resent during the reload', async () => {
		channel.activate();
		const paginator = channel.messagePaginator;
		const unsent = msg('unsent', 10, { status: 'failed' });
		paginator.ingestPage({
			page: [msg('m8', 8), msg('m9', 9), unsent].map((m) => formatMessage(m)),
			isHead: true,
			setActive: true,
		});
		// the reader jumped to an older window, so the head window is not shown
		paginator.ingestPage({
			page: [msg('m1', 1), msg('m2', 2)].map((m) => formatMessage(m)),
			setActive: true,
		});
		vi.spyOn(channel, 'getOrCreate').mockImplementation(async () => {
			// the user resends it while the reload runs
			paginator.ingestItem(formatMessage({ ...unsent, status: 'received' }));
			return generateChannel({
				channel: { id: channel.id, type: channel.type },
				messages: [msg('m8', 8), msg('m9', 9), msg('unsent', 10)],
			});
		});

		await channel.reload();

		expect(paginator.items.map((m) => m.id)).toEqual(['m1', 'm2']);
		expect(paginator.getItem('unsent')?.status).toBe('received');
	});

	it('recovers a failed message from the offline DB when memory no longer holds it', async () => {
		// The cold-boot / evicted case: the offline DB holds a failed message no loaded window does.
		seedLatestWindow(channel, [msg('m1', 1), msg('m2', 2)]);
		const unsent = formatMessage(msg('unsent', 10, { status: 'failed' }));
		client.setOfflineDBApi(new MockOfflineDB({ client }));
		client.offlineDb.state.partialNext({ initialized: true, userId: 'user' });
		// `query()` persists its result through `executeQuerySafely`, which hands the returned promise to
		// `runDetached` — a bare `vi.fn()` returns undefined and blows up there.
		client.offlineDb.upsertChannels.mockResolvedValue([]);
		vi.spyOn(client.offlineDb, 'getFailedMessages').mockResolvedValue([unsent]);
		vi.spyOn(channel, 'getOrCreate').mockImplementation(async () =>
			generateChannel({
				channel: { id: channel.id, type: channel.type },
				messages: [msg('m1', 1), msg('m2', 2)],
			}),
		);

		await channel.reload();

		expect(client.offlineDb.getFailedMessages).toHaveBeenCalledWith({ cid: channel.cid });
		expect(channel.messagePaginator.items.map((m) => m.id)).toContain('unsent');
	});

	it('shows a failed message stored between two windows once a reload joins them', async () => {
		// only an older window is loaded, someone reads it, and the offline DB holds a message sent
		// in between
		channel.activate();
		channel.messagePaginator.ingestPage({
			page: [msg('m1', 1), msg('m2', 2), msg('m3', 3)].map((m) => formatMessage(m)),
			isHead: false,
			isTail: true,
			setActive: true,
		});
		const unsent = formatMessage(msg('unsent', 30, { status: 'failed' }));
		client.setOfflineDBApi(new MockOfflineDB({ client }));
		client.offlineDb.state.partialNext({ initialized: true, userId: 'user' });
		client.offlineDb.upsertChannels.mockResolvedValue([]);
		vi.spyOn(client.offlineDb, 'getFailedMessages').mockResolvedValue([unsent]);
		const getOrCreate = vi.spyOn(channel, 'getOrCreate');
		const respond = (minutes) =>
			getOrCreate.mockResolvedValueOnce(
				generateChannel({
					channel: { id: channel.id, type: channel.type },
					messages: minutes.map((minute) => msg(`m${minute}`, minute)),
				}),
			);

		// the newest window loads apart, and the message lands between the two, in neither
		respond([50, 51, 52]);
		await channel.reload();
		expect(channel.messagePaginator.getItem('unsent')).toBeDefined();
		expect(channel.messagePaginator.items.map((m) => m.id)).not.toContain('unsent');

		// a page overlapping both windows joins them, and the message is ingested into the joined one
		respond([3, 50, 51, 52]);
		await channel.reload();
		expect(channel.messagePaginator.items.map((m) => m.id)).toContain('unsent');
	});

	it('does not duplicate a failed message held both in memory and in the offline DB', async () => {
		const unsent = msg('unsent', 10, { status: 'failed' });
		seedLatestWindow(channel, [msg('m1', 1), unsent]);
		client.setOfflineDBApi(new MockOfflineDB({ client }));
		client.offlineDb.state.partialNext({ initialized: true, userId: 'user' });
		client.offlineDb.upsertChannels.mockResolvedValue([]);
		vi.spyOn(client.offlineDb, 'getFailedMessages').mockResolvedValue([
			formatMessage(unsent),
		]);
		vi.spyOn(channel, 'getOrCreate').mockImplementation(async () =>
			generateChannel({
				channel: { id: channel.id, type: channel.type },
				messages: [msg('m1', 1)],
			}),
		);

		await channel.reload();

		expect(channel.messagePaginator.items.filter((m) => m.id === 'unsent')).toHaveLength(
			1,
		);
	});

	it('keeps a failed message resent during the reload as sent, not as its offline-DB copy', async () => {
		const unsent = msg('unsent', 10, { status: 'failed' });
		seedLatestWindow(channel, [msg('m1', 1), unsent]);
		client.setOfflineDBApi(new MockOfflineDB({ client }));
		client.offlineDb.state.partialNext({ initialized: true, userId: 'user' });
		client.offlineDb.upsertChannels.mockResolvedValue([]);
		vi.spyOn(client.offlineDb, 'getFailedMessages').mockResolvedValue([
			formatMessage(unsent),
		]);
		vi.spyOn(channel, 'getOrCreate').mockImplementation(async () => {
			// the user resends it while the reload runs
			channel.messagePaginator.ingestItem(
				formatMessage({ ...unsent, status: 'received' }),
			);
			return generateChannel({
				channel: { id: channel.id, type: channel.type },
				messages: [msg('m1', 1), msg('unsent', 10)],
			});
		});

		await channel.reload();

		expect(channel.messagePaginator.getItem('unsent')?.status).toBe('received');
	});

	it('keeps a failed message resent and confirmed above the reloaded page during the reload', async () => {
		const unsent = msg('unsent', 10, { status: 'failed' });
		seedLatestWindow(channel, [msg('m1', 1), msg('m2', 2), unsent]);
		client.setOfflineDBApi(new MockOfflineDB({ client }));
		client.offlineDb.state.partialNext({ initialized: true, userId: 'user' });
		client.offlineDb.upsertChannels.mockResolvedValue([]);
		vi.spyOn(client.offlineDb, 'getFailedMessages').mockResolvedValue([
			formatMessage(unsent),
		]);
		const hardDeleteMessages = vi
			.spyOn(client.offlineDb, 'hardDeleteMessages')
			.mockResolvedValue(undefined);
		vi.spyOn(channel, 'getOrCreate').mockImplementation(async () => {
			// resent while the reload runs, confirmed after the server produced the page
			channel.messagePaginator.ingestItem(formatMessage(msg('unsent', 11)));
			return generateChannel({
				channel: { id: channel.id, type: channel.type },
				messages: [msg('m1', 1), msg('m2', 2)],
			});
		});

		await channel.reload();

		expect(channel.messagePaginator.items.map((m) => m.id)).toEqual([
			'm1',
			'm2',
			'unsent',
		]);
		expect(channel.messagePaginator.getItem('unsent')?.status).toBe('received');
		expect(hardDeleteMessages).not.toHaveBeenCalled();
	});

	it('joins a reloaded page sharing a message loaded before the request, keeping the reader', async () => {
		channel.activate();
		const paginator = channel.messagePaginator;
		paginator.pageSize = 3;
		paginator.ingestPage({
			page: [msg('m8', 8), msg('m9', 9), msg('m10', 10)].map((m) => formatMessage(m)),
			isHead: true,
			setActive: true,
		});
		// the reader jumped to an older window
		paginator.ingestPage({
			page: [msg('m1', 1), msg('m2', 2)].map((m) => formatMessage(m)),
			setActive: true,
		});
		vi.spyOn(channel, 'getOrCreate').mockImplementation(async () => {
			paginator.ingestItem(formatMessage(msg('m13', 13)));
			return generateChannel({
				channel: { id: channel.id, type: channel.type },
				messages: [msg('m10', 10), msg('m11', 11), msg('m12', 12), msg('m13', 13)],
			});
		});

		await channel.reload();

		expect(paginator.items.map((m) => m.id)).toEqual(['m1', 'm2']);
		expect(paginator.anchoredHeadItems.map((m) => m.id)).toEqual([
			'm8',
			'm9',
			'm10',
			'm11',
			'm12',
			'm13',
		]);
	});

	it('reloads without consulting the DB when offline support is disabled', async () => {
		seedLatestWindow(channel, [msg('m1', 1)]);
		vi.spyOn(channel, 'runWatchQuery').mockResolvedValue({ messages: [msg('m1', 1)] });

		// Guards the `offlineDb ? ... : []` branch: no offline DB must not mean a crash or a stray await.
		await expect(channel.reload()).resolves.toBeUndefined();
	});

	it('merges the fetched page into a channel whose only message was ingested live', async () => {
		// The thread defect from the channel side: a brand-new channel has an EMPTY first page, so the
		// sent message lands in a LOGICAL head and `reload()` used to discard the server's page whole.
		// `reload()` bails unless the channel is initialized; a real one is by the time it renders.
		channel.initialized = true;
		const mine = msg('mine', 1);
		channel.messagePaginator.ingestItem(channel.state.formatMessage(mine));
		expect(channel.messagePaginator.items.map((m) => m.id)).toEqual(['mine']);

		// Mock the transport, not `runWatchQuery`: mocking it skips reconciling the page, so no fold runs.
		vi.spyOn(channel, 'getOrCreate').mockImplementation(async () =>
			generateChannel({
				channel: { id: channel.id, type: channel.type },
				messages: [mine, msg('peer1', 2), msg('peer2', 3)],
			}),
		);

		await channel.reload();

		expect(channel.messagePaginator.items.map((m) => m.id)).toEqual([
			'mine',
			'peer1',
			'peer2',
		]);
	});

	it('ignores a re-entrant reload while one is already in flight', async () => {
		seedLatestWindow(channel, [msg('m1', 1)]);
		let resolveWatch;
		const watchSpy = vi.spyOn(channel, 'runWatchQuery').mockReturnValue(
			new Promise((resolve) => {
				resolveWatch = () => resolve({ messages: [msg('m1', 1)] });
			}),
		);

		const inFlight = channel.reload();
		await channel.reload(); // guarded — returns immediately, must not send another watch query
		resolveWatch();
		await inFlight;

		expect(watchSpy).toHaveBeenCalledTimes(1);
	});

	// `watch()` and `reload()` both reject rather than recording anything: a load failure is the
	// caller's to handle, and the one caller that cannot handle it — `ConnectionRecoveryManager`,
	// which reloads inside a `Promise.allSettled` — deliberately does not surface it.
	describe('load failures', () => {
		// The case the UI SDKs used to hold local state for: opening a channel while offline. No reload
		// is involved — `watch()` itself is what throws.
		it('rethrows a failed watch()', async () => {
			vi.spyOn(channel, 'getOrCreate').mockRejectedValue(new Error('watch failed'));

			await expect(channel.watch()).rejects.toThrow('watch failed');
		});

		it('rethrows a failed reload()', async () => {
			seedLatestWindow(channel, [msg('m1', 1)]);
			vi.spyOn(channel, 'getOrCreate').mockRejectedValue(new Error('watch failed'));

			await expect(channel.reload()).rejects.toThrow('watch failed');
		});

		it('releases the re-entrancy guard when a reload fails', async () => {
			// Without the `finally`, one failure would wedge `reload()` for the channel's lifetime — no
			// later reconnect could ever refresh it again.
			seedLatestWindow(channel, [msg('m1', 1)]);
			const watchSpy = vi
				.spyOn(channel, 'runWatchQuery')
				.mockRejectedValueOnce(new Error('watch failed'));
			await expect(channel.reload()).rejects.toThrow();

			watchSpy.mockResolvedValue({ messages: [msg('m1', 1)] });
			await channel.reload();

			expect(watchSpy).toHaveBeenCalledTimes(2);
		});
	});
});

describe('A newest page from a query the message list did not run', () => {
	let client;
	let channel;
	let getOrCreate;

	const at = (minute) => new Date(Date.UTC(2020, 0, 1, 0, minute, 0));
	const ids = (items) => (items ?? []).map((m) => m.id);
	const response = (minutes) =>
		generateChannel({
			channel: { id: channel.id, type: channel.type },
			messages: minutes.map((minute) =>
				generateMsg({ id: `m${minute}`, cid: channel.cid, date: at(minute) }),
			),
		});
	const respond = (minutes) => getOrCreate.mockResolvedValueOnce(response(minutes));

	beforeEach(() => {
		client = new StreamChat('apiKey');
		client.user = { id: 'user' };
		// `watch()` waits for a live socket; a connected client has one.
		client.wsConnection._setStatus({ isHealthy: true, connectionId: 'connection-id' });
		channel = client.channelManager.ensure({ type: 'messaging', id: uuidv4() });
		// a full page of 3 does not prove the channel start, so m1–m3 and m8–m10 have a gap
		channel.messagePaginator.pageSize = 3;
		getOrCreate = vi.spyOn(channel, 'getOrCreate');
	});

	afterEach(() => {
		vi.restoreAllMocks();
	});

	it('shows a reconnect page past a gap when nobody reads the channel', async () => {
		const paginator = channel.messagePaginator;
		respond([1, 2, 3]);
		await channel.watch();
		respond([8, 9, 10]);

		await channel.reload();

		expect(ids(paginator.items)).toEqual(['m8', 'm9', 'm10']);
		expect(paginator.hasMoreHead).toBe(false);
		// the window shown before is dropped, not stored
		expect(paginator.getItem('m2')).toBeUndefined();
	});

	it('moves the reader to a reconnect page past a gap', async () => {
		const paginator = channel.messagePaginator;
		channel.activate();
		respond([1, 2, 3]);
		await channel.watch();
		respond([8, 9, 10]);

		await channel.reload();

		expect(ids(paginator.items)).toEqual(['m8', 'm9', 'm10']);
		expect(paginator.hasMoreHead).toBe(false);
		expect(paginator.hasMoreTail).toBe(true);
		expect(ids(paginator.anchoredHeadItems)).toEqual(['m8', 'm9', 'm10']);
		expect(paginator.getItem('m2')).toBeUndefined();
	});

	describe('with a jumped-to older window active and a reconnect page past a gap', () => {
		const message = (minute, overrides = {}) =>
			generateMsg({ id: `m${minute}`, cid: channel.cid, date: at(minute), ...overrides });
		// The reader jumped to m2, away from the newest window m8–m10. While offline, m11–m14 arrive,
		// so the reconnect's newest page m12–m14 shares nothing with m8–m10.
		const reconnectWhileReadingOlderWindow = async () => {
			const paginator = channel.messagePaginator;
			channel.activate();
			respond([8, 9, 10]);
			await channel.watch();
			respond([1, 2, 3]);
			await paginator.jumpToMessage('m2');
			respond([12, 13, 14]);
			await channel.reload();
			// the reader is still on the window they jumped to
			expect(ids(paginator.items)).toEqual(['m1', 'm2', 'm3']);
			return paginator;
		};

		it('keeps the jumped-to window active and stores the page as the newest window', async () => {
			const paginator = await reconnectWhileReadingOlderWindow();

			expect(ids(paginator.items)).toEqual(['m1', 'm2', 'm3']);
			expect(paginator.hasMoreHead).toBe(true);
			expect(paginator.isActiveIntervalAtHead).toBe(false);
			expect(ids(paginator.anchoredHeadItems)).toEqual(['m12', 'm13', 'm14']);
			// the newest window nothing brought up to date is gone
			expect(paginator.getItem('m9')).toBeUndefined();
		});

		it('shows the stored page on a jump to the latest message, without a request', async () => {
			const paginator = await reconnectWhileReadingOlderWindow();
			getOrCreate.mockClear();

			await paginator.jumpToTheLatestMessage();

			expect(ids(paginator.items)).toEqual(['m12', 'm13', 'm14']);
			expect(paginator.hasMoreHead).toBe(false);
			expect(getOrCreate).not.toHaveBeenCalled();
		});

		it('loads newer messages from the window read until it joins the newest window', async () => {
			const paginator = await reconnectWhileReadingOlderWindow();
			respond([4, 5, 6]);
			await paginator.toHead();
			respond([7, 8, 9]);
			await paginator.toHead();
			expect(paginator.hasMoreHead).toBe(true);
			respond([10, 11, 12]);

			await paginator.toHead();

			expect(getOrCreate).toHaveBeenLastCalledWith(
				expect.objectContaining({ messages: expect.objectContaining({ id_gt: 'm9' }) }),
				undefined,
			);
			expect(ids(paginator.items)).toEqual(
				[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14].map((n) => `m${n}`),
			);
			expect(paginator.itemIntervals).toHaveLength(1);
			expect(paginator.isActiveIntervalAtHead).toBe(true);
			expect(paginator.hasMoreHead).toBe(false);
		});

		it('shows the newest window for a message the user sends', async () => {
			const paginator = await reconnectWhileReadingOlderWindow();
			const mine = message(15, { id: 'mine', user: { id: 'user' } });
			vi.spyOn(channel, 'sendMessage').mockResolvedValue({ message: mine });

			await channel.messageOperations.send({
				localMessage: formatMessage({ ...mine, status: 'sending' }),
			});

			expect(ids(paginator.items)).toEqual(['m12', 'm13', 'm14', 'mine']);
			expect(paginator.isActiveIntervalAtHead).toBe(true);
		});

		it('adds a message that arrives live to the newest window', async () => {
			const paginator = await reconnectWhileReadingOlderWindow();

			// as a `message.new` event ingests it
			paginator.ingestItem(formatMessage(message(15, { user: { id: 'other' } })));

			expect(ids(paginator.items)).toEqual(['m1', 'm2', 'm3']);
			expect(ids(paginator.anchoredHeadItems)).toEqual(['m12', 'm13', 'm14', 'm15']);
		});
	});

	it('shows a reconnect page past a gap to a channel left on an older window', async () => {
		const paginator = channel.messagePaginator;
		const release = channel.activate();
		respond([8, 9, 10]);
		await channel.watch();
		respond([1, 2, 3]);
		await paginator.jumpToMessage('m2');
		release();
		respond([12, 13, 14]);

		await channel.reload();

		expect(ids(paginator.items)).toEqual(['m12', 'm13', 'm14']);
		expect(paginator.isActiveIntervalAtHead).toBe(true);
		expect(paginator.getItem('m2')).toBeUndefined();
		expect(paginator.getItem('m9')).toBeUndefined();
	});

	it('keeps a reader who jumped to an older message on their window when a reconnect page joins the head window', async () => {
		const paginator = channel.messagePaginator;
		channel.activate();
		respond([8, 9, 10]);
		await channel.watch();
		respond([1, 2, 3]);
		await paginator.jumpToMessage('m2');
		respond([9, 10, 11]);

		await channel.reload();

		expect(ids(paginator.items)).toEqual(['m1', 'm2', 'm3']);
		expect(ids(paginator.anchoredHeadItems)).toEqual(['m8', 'm9', 'm10', 'm11']);
	});

	it('makes the reader window the head window once a newer page joins it to the head window', async () => {
		const paginator = channel.messagePaginator;
		channel.activate();
		respond([6, 7, 8]);
		await channel.watch();
		// the reader jumps to an older window: m4 and m5 separate it from the head window m6–m8
		respond([1, 2, 3]);
		await paginator.jumpToMessage('m2');
		expect(ids(paginator.items)).toEqual(['m1', 'm2', 'm3']);
		// a full page of newer messages that does not reach the newest message, but overlaps the head window
		respond([4, 5, 6]);

		await paginator.toHead();

		expect(ids(paginator.items)).toEqual([
			'm1',
			'm2',
			'm3',
			'm4',
			'm5',
			'm6',
			'm7',
			'm8',
		]);
		expect(paginator.itemIntervals).toHaveLength(1);
		expect(paginator.itemIntervals[0].isHead).toBe(true);
		expect(paginator.hasMoreHead).toBe(false);
		expect(paginator.cursor?.headward).toBeNull();
		expect(ids(paginator.anchoredHeadItems)).toEqual(ids(paginator.items));

		// a live message joins the shown window rather than starting a head window of its own
		paginator.ingestItem(
			formatMessage(generateMsg({ id: 'm9', cid: channel.cid, date: at(9) })),
		);

		expect(ids(paginator.items)).toEqual([
			'm1',
			'm2',
			'm3',
			'm4',
			'm5',
			'm6',
			'm7',
			'm8',
			'm9',
		]);
		expect(paginator.itemIntervals).toHaveLength(1);
	});

	it('shows the newest window of a channel left on an older window', async () => {
		const paginator = channel.messagePaginator;
		const release = channel.activate();
		respond([8, 9, 10]);
		await channel.watch();
		respond([1, 2, 3]);
		await paginator.jumpToMessage('m2');
		release();
		respond([9, 10, 11]);

		await channel.reload();

		expect(ids(paginator.items)).toEqual(['m8', 'm9', 'm10', 'm11']);
		expect(paginator.hasMoreHead).toBe(false);
	});

	it('shows a channel-list page past a gap when nobody reads the channel', async () => {
		const paginator = channel.messagePaginator;
		respond([1, 2, 3]);
		await channel.watch();

		client.hydrateChannels([response([8, 9, 10])], {}, { message_limit: 3 });

		expect(ids(paginator.items)).toEqual(['m8', 'm9', 'm10']);
		// the window shown before is dropped, not stored
		expect(paginator.getItem('m2')).toBeUndefined();
	});

	it('shows a channel-list page to a channel left on an older window', async () => {
		const paginator = channel.messagePaginator;
		const release = channel.activate();
		respond([8, 9, 10]);
		await channel.watch();
		respond([1, 2, 3]);
		await paginator.jumpToMessage('m2');
		release();

		client.hydrateChannels([response([9, 10, 11])], {}, { message_limit: 3 });

		expect(ids(paginator.items)).toEqual(['m8', 'm9', 'm10', 'm11']);
		expect(paginator.hasMoreHead).toBe(false);
		// the window shown before stays stored
		await paginator.jumpToMessage('m2');
		expect(ids(paginator.items)).toEqual(['m1', 'm2', 'm3']);
		expect(getOrCreate).toHaveBeenCalledTimes(2);
	});

	it('leaves an active channel to its own reload on a channel-list page', async () => {
		const paginator = channel.messagePaginator;
		channel.activate();
		respond([8, 9, 10]);
		await channel.watch();
		respond([1, 2, 3]);
		await paginator.jumpToMessage('m2');

		client.hydrateChannels([response([9, 10, 11])], {}, { message_limit: 3 });

		expect(ids(paginator.items)).toEqual(['m1', 'm2', 'm3']);
		expect(paginator.getItem('m11')).toBeUndefined();
	});

	it('marks a new head window reaching the channel start as the tail', async () => {
		const paginator = channel.messagePaginator;
		// only a window reached by a jump is loaded: the channel has newer messages
		const jumped = response([1, 2, 3]);
		jumped.channel.last_message_at = convertDateToTimestamp(at(5));
		getOrCreate.mockResolvedValueOnce(jumped);
		await paginator.jumpToMessage('m2');
		expect(paginator.anchoredHeadItem).toBeUndefined();
		// a short page reaches the channel start, and proves m2 was hard-deleted
		respond([1, 3]);

		await channel.watch();

		expect(ids(paginator.items)).toEqual(['m1', 'm3']);
		expect(paginator.hasMoreTail).toBe(false);
		const head = paginator.itemIntervals.find((interval) => interval.isHead);
		expect(head?.isTail).toBe(true);
		expect(head?.hasMoreTail).toBe(false);
	});
});

describe('Channel responses reporting newer messages than the newest window holds', () => {
	let client;
	let channel;

	const at = (minute) => new Date(Date.UTC(2020, 0, 1, 0, minute, 0));
	const msg = (id, minute) => generateMsg({ id, cid: channel.cid, date: at(minute) });
	const respondWith = ({ lastMessageMinute, messages = [] }) =>
		vi.spyOn(channel, 'getOrCreate').mockImplementation(async () =>
			generateChannel({
				channel: {
					id: channel.id,
					type: channel.type,
					last_message_at: convertDateToTimestamp(at(lastMessageMinute)),
				},
				messages,
			}),
		);

	beforeEach(() => {
		client = new StreamChat('apiKey');
		client.user = { id: 'user' };
		// `watch()` waits for a live socket; a connected client has one.
		client.wsConnection._setStatus({ isHealthy: true, connectionId: 'connection-id' });
		const channelResponse = generateChannel();
		channel = client.channelManager.ensure({
			type: channelResponse.channel.type,
			id: channelResponse.channel.id,
		});
		channel.initialized = true;
		seedLatestWindow(channel, [msg('m1', 1), msg('m2', 2)]);
	});

	afterEach(() => {
		vi.restoreAllMocks();
	});

	const ids = () => channel.messagePaginator.items.map((m) => m.id);
	// a page older than m1, with the channel's latest message at `lastMessageMinute`
	// the reader at the bottom of m1–m2, the newest page, with older messages to load
	const openAtNewest = async () => {
		channel.activate();
		channel.messagePaginator.pageSize = 2;
		respondWith({ lastMessageMinute: 2, messages: [msg('m1', 1), msg('m2', 2)] });
		await channel.messagePaginator.reload();
	};
	// a page older than m1, with the channel's latest message at `lastMessageMinute`
	const loadOlder = async (lastMessageMinute) => {
		respondWith({ lastMessageMinute, messages: [msg('m0', 0)] });
		await channel.messagePaginator.toTail();
	};

	it('stops treating the window as the newest when the channel was not watched', async () => {
		expect(channel.watchStatus).toBe(ChannelWatchStatus.NotWatching);
		respondWith({ lastMessageMinute: 5 });

		await channel.query();

		expect(channel.messagePaginator.anchoredHeadItem).toBeUndefined();
		expect(channel.messagePaginator.hasMoreHead).toBe(true);
	});

	it('keeps the window after a dropped connection: the re-watch that follows brings the newer messages', async () => {
		await openAtNewest();
		channel.watchStatus = ChannelWatchStatus.WasWatching;

		await loadOlder(5);

		expect(channel.messagePaginator.anchoredHeadItem?.id).toBe('m2');
		// a message that arrives once the socket is back lands where the reader is
		channel.messagePaginator.ingestItem(formatMessage(msg('m6', 6)));
		expect(ids()).toEqual(['m0', 'm1', 'm2', 'm6']);
	});

	it('stops treating the window as the newest when a query watches again after a dropped connection', async () => {
		// a channel nobody reads, opened at an older message from a search result
		channel.watchStatus = ChannelWatchStatus.WasWatching;
		// a full page: messages exist on both sides of it
		channel.messagePaginator.pageSize = 3;
		respondWith({
			lastMessageMinute: 30,
			messages: [msg('o1', -5), msg('o2', -4), msg('o3', -3)],
		});

		await channel.messagePaginator.jumpToMessage('o2', { watchChannel: true });
		expect(channel.watchStatus).toBe(ChannelWatchStatus.Watching);
		channel.messagePaginator.ingestItem(formatMessage(msg('m31', 31)));

		// m3–m30 are missing: m31 starts a window of its own rather than joining m1–m2
		expect(channel.messagePaginator.anchoredHeadItems.map((m) => m.id)).toEqual(['m31']);
		expect(channel.messagePaginator.getItem('m2')).toBeDefined();
	});

	it('shows a message the user sends after the window stopped being the newest', async () => {
		await openAtNewest();
		await loadOlder(5);
		expect(channel.messagePaginator.anchoredHeadItem).toBeUndefined();
		const mine = generateMsg({
			id: 'mine',
			cid: channel.cid,
			date: at(10),
			user: { id: 'user' },
		});
		vi.spyOn(channel, 'sendMessage').mockResolvedValue({ message: mine });

		// as the composer hands it over
		const sending = channel.messageOperations.send({
			localMessage: formatMessage({ ...mine, status: 'sending' }),
		});

		expect(ids()).toEqual(['mine']);
		await sending;
		expect(ids()).toEqual(['mine']);
		expect(channel.messagePaginator.anchoredHeadItem?.id).toBe('mine');
		// the messages between it and the older window load as the reader scrolls up
		expect(channel.messagePaginator.hasMoreTail).toBe(true);
	});

	it('shows a reloaded page across a gap from it after the unsent message it ended with is deleted', async () => {
		await openAtNewest();
		channel.messagePaginator.ingestItem(
			formatMessage(
				generateMsg({ id: 'failed', cid: channel.cid, date: at(3), status: 'failed' }),
			),
		);
		await loadOlder(30);
		expect(ids()).toEqual(['m0', 'm1', 'm2', 'failed']);
		channel.messagePaginator.removeItem({ id: 'failed' });
		respondWith({
			lastMessageMinute: 34,
			messages: [30, 31, 32, 33, 34].map((minute) => msg(`m${minute}`, minute)),
		});

		await channel.reload();

		expect(ids()).toEqual(['m30', 'm31', 'm32', 'm33', 'm34']);
		expect(channel.messagePaginator.getItem('m1')).toBeUndefined();
	});

	it('shows a reloaded page across a gap from the window that stopped being the newest', async () => {
		await openAtNewest();
		await loadOlder(30);
		channel.messagePaginator.ingestItem(
			formatMessage(
				generateMsg({
					id: 'failed',
					cid: channel.cid,
					date: new Date(at(1).getTime() + 30_000),
					status: 'failed',
				}),
			),
		);
		expect(ids()).toEqual(['m0', 'm1', 'failed', 'm2']);
		const page = [30, 31, 32, 33, 34].map((minute) => msg(`m${minute}`, minute));
		respondWith({ lastMessageMinute: 34, messages: page });

		await channel.reload();

		// the page replaces the loaded windows and keeps the unsent message
		expect(ids()).toEqual(['failed', 'm30', 'm31', 'm32', 'm33', 'm34']);
		expect(channel.messagePaginator.anchoredHeadItems.map((m) => m.id)).toEqual(ids());
		expect(channel.messagePaginator.getItem('m1')).toBeUndefined();
		expect(channel.messagePaginator.hasMoreHead).toBe(false);
		expect(channel.messagePaginator.hasMoreTail).toBe(true);
	});

	it('keeps the window while the channel is watched: the newer messages are still arriving as events', async () => {
		channel.watchStatus = ChannelWatchStatus.Watching;
		respondWith({ lastMessageMinute: 5 });

		await channel.query();

		expect(channel.messagePaginator.anchoredHeadItem?.id).toBe('m2');
	});

	it('keeps the newest page it placed, even when last_message_at is later', async () => {
		// the server still reports the time of m5, hard-deleted while no events arrived
		respondWith({
			lastMessageMinute: 5,
			messages: [msg('m1', 1), msg('m2', 2), msg('m4', 4)],
		});

		await channel.watch();

		expect(channel.messagePaginator.anchoredHeadItem?.id).toBe('m4');
	});
});

describe('A channel whose query returned no messages', () => {
	let client;
	let channel;
	let getOrCreate;

	const at = (minute) => new Date(Date.UTC(2020, 0, 1, 0, minute, 0));
	const otherUser = { id: 'other' };
	const receive = (id, minute) =>
		channel._handleChannelEvent({
			type: 'message.new',
			user: otherUser,
			message: generateMsg({ id, cid: channel.cid, date: at(minute), user: otherUser }),
		});

	beforeEach(async () => {
		client = new StreamChat('apiKey');
		client.user = { id: 'user' };
		client.wsPromise = Promise.resolve();
		client.wsConnection._setStatus({ isHealthy: true });
		client.connectionIdManager.resolveConnectionId('connection-id');
		const channelResponse = generateChannel();
		channel = client.channelManager.ensure({
			type: channelResponse.channel.type,
			id: channelResponse.channel.id,
		});
		getOrCreate = vi.spyOn(channel, 'getOrCreate').mockResolvedValue(
			generateChannel({
				channel: { id: channel.id, type: channel.type, last_message_at: undefined },
				messages: [],
			}),
		);
		channel.activate();
		await channel.watch();
	});

	afterEach(() => {
		vi.restoreAllMocks();
	});

	it('has no older messages to load once live messages arrive', async () => {
		receive('m1', 1);
		receive('m2', 2);

		const paginator = channel.messagePaginator;
		expect(paginator.items.map((m) => m.id)).toEqual(['m1', 'm2']);
		expect(paginator.anchoredHeadItem?.id).toBe('m2');
		expect(paginator.hasMoreTail).toBe(false);
		getOrCreate.mockClear();
		await paginator.toTail();
		expect(getOrCreate).not.toHaveBeenCalled();
	});
});

describe('Jumping to the latest message', () => {
	let client;
	let channel;
	let getOrCreate;

	const at = (minute) => new Date(Date.UTC(2020, 0, 1, 0, minute, 0));
	const msg = (id, minute) => generateMsg({ id, cid: channel.cid, date: at(minute) });
	// the page the server returns for a message query on a channel holding m0 to m<lastMinute>
	const pageFor = (query, lastMinute) => {
		const all = Array.from({ length: lastMinute + 1 }, (_, minute) =>
			msg(`m${minute}`, minute),
		);
		const limit = query.limit ?? channel.messagePaginator.pageSize;
		const indexOf = (id) => all.findIndex((m) => m.id === id);
		if (query.id_gt) return all.slice(indexOf(query.id_gt) + 1).slice(0, limit);
		if (query.id_lt) return all.slice(0, indexOf(query.id_lt)).slice(-limit);
		if (query.id_around) {
			const start = Math.max(0, indexOf(query.id_around) - Math.floor(limit / 2));
			return all.slice(start, start + limit);
		}
		return all.slice(-limit);
	};
	const respond = (payload, lastMinute) =>
		generateChannel({
			channel: {
				id: channel.id,
				type: channel.type,
				last_message_at: convertDateToTimestamp(at(lastMinute)),
			},
			messages: pageFor(payload.messages ?? {}, lastMinute),
		});
	// the server answers each query; its latest message is m<lastMinute>
	const serveChannelUpTo = (lastMinute) =>
		getOrCreate.mockImplementation(async (payload) => respond(payload, lastMinute));
	// the next request stays pending until the returned function answers it
	const holdNextAnswer = (lastMinute) => {
		let answer = () => {};
		getOrCreate.mockImplementationOnce(
			(payload) =>
				new Promise((resolve) => {
					answer = () => resolve(respond(payload, lastMinute));
				}),
		);
		return () => answer();
	};
	const lastQuery = () => getOrCreate.mock.calls.at(-1)[0].messages;
	const ids = () => channel.messagePaginator.items.map((m) => m.id);
	const nextTick = () => new Promise((resolve) => setTimeout(resolve, 0));

	beforeEach(async () => {
		client = new StreamChat('apiKey');
		client.user = { id: 'user' };
		client.wsConnection._setStatus({ isHealthy: true, connectionId: 'connection-id' });
		const channelResponse = generateChannel();
		channel = client.channelManager.ensure({
			type: channelResponse.channel.type,
			id: channelResponse.channel.id,
		});
		channel.initialized = true;
		getOrCreate = vi.spyOn(channel, 'getOrCreate');
		// the reader at the bottom of the newest page, m11–m12
		channel.activate();
		channel.messagePaginator.pageSize = 2;
		serveChannelUpTo(12);
		await channel.messagePaginator.reload();
	});

	afterEach(() => {
		vi.restoreAllMocks();
	});

	// The channel is not watched while m13–m30 are sent, so loading older messages stops treating
	// m11–m12 as the newest window.
	const loadOlderWhileNewerAreSent = async () => {
		serveChannelUpTo(30);
		await channel.messagePaginator.toTail();
		expect(channel.messagePaginator.anchoredHeadItem).toBeUndefined();
	};

	it('shows the newest page when more than a page of messages is missing', async () => {
		await loadOlderWhileNewerAreSent();
		expect(ids()).toEqual(['m9', 'm10', 'm11', 'm12']);
		const addError = vi.spyOn(client.notifications, 'addError');

		expect(await channel.messagePaginator.jumpToTheLatestMessage()).toBe(true);

		expect(lastQuery()).toEqual({ limit: 2 });
		expect(ids()).toEqual(['m29', 'm30']);
		expect(channel.messagePaginator.anchoredHeadItem?.id).toBe('m30');
		expect(channel.messagePaginator.hasMoreHead).toBe(false);
		expect(channel.messagePaginator.hasMoreTail).toBe(true);
		expect(addError).not.toHaveBeenCalled();
		// the messages between the two windows are not loaded, so the older window stays apart
		expect(channel.messagePaginator.getItem('m9')).toBeDefined();
		expect(channel.messagePaginator.getItem('m28')).toBeUndefined();
	});

	it('merges the newest page into the window it overlaps and shows it', async () => {
		// the reader jumped to an older message while m13 was sent
		serveChannelUpTo(13);
		await channel.messagePaginator.jumpToMessage('m3');
		expect(ids()).toEqual(['m2', 'm3']);
		expect(channel.messagePaginator.anchoredHeadItem).toBeUndefined();

		expect(await channel.messagePaginator.jumpToTheLatestMessage()).toBe(true);

		expect(lastQuery()).toEqual({ limit: 2 });
		expect(ids()).toEqual(['m11', 'm12', 'm13']);
		expect(channel.messagePaginator.anchoredHeadItems.map((m) => m.id)).toEqual(ids());
		expect(channel.messagePaginator.hasMoreHead).toBe(false);
	});

	it('leaves the reader on the window of a later jump made while the newest page loads', async () => {
		await loadOlderWhileNewerAreSent();
		await channel.messagePaginator.jumpToMessage('m20');
		expect(ids()).toEqual(['m19', 'm20']);
		const answerNewest = holdNextAnswer(30);
		const toLatest = channel.messagePaginator.jumpToTheLatestMessage();
		await nextTick();

		await channel.messagePaginator.jumpToMessage('m10');
		expect(ids()).toEqual(['m9', 'm10', 'm11', 'm12']);

		answerNewest();
		expect(await toLatest).toBe(false);

		expect(ids()).toEqual(['m9', 'm10', 'm11', 'm12']);
		// the newest page is stored as the newest window, so returning to it needs no request
		expect(channel.messagePaginator.anchoredHeadItem?.id).toBe('m30');
		const requests = getOrCreate.mock.calls.length;
		expect(await channel.messagePaginator.jumpToTheLatestMessage()).toBe(true);
		expect(ids()).toEqual(['m29', 'm30']);
		expect(getOrCreate).toHaveBeenCalledTimes(requests);
	});

	it('shows the loaded newest window without a request', async () => {
		// newer messages arrive as events while the channel is watched
		channel.watchStatus = ChannelWatchStatus.Watching;
		serveChannelUpTo(12);
		await channel.messagePaginator.jumpToMessage('m3');
		expect(channel.messagePaginator.anchoredHeadItem?.id).toBe('m12');
		const requests = getOrCreate.mock.calls.length;

		expect(await channel.messagePaginator.jumpToTheLatestMessage()).toBe(true);

		expect(ids()).toEqual(['m11', 'm12']);
		expect(getOrCreate).toHaveBeenCalledTimes(requests);
	});
});

describe('Message paginator queries through the channel', () => {
	let client;
	let channel;

	const at = (minute) => new Date(Date.UTC(2020, 0, 1, 0, minute, 0));
	const msg = (id, minute) => generateMsg({ id, cid: channel.cid, date: at(minute) });
	const page = (from, to) =>
		Array.from({ length: to - from + 1 }, (_, i) => msg(`m${from + i}`, from + i));
	const readersOf = (messageId) =>
		(
			channel.messageReceiptsTracker.snapshotStore.getLatestValue().readersByMessageId[
				messageId
			] ?? []
		).map((user) => user.id);
	// The reader read up to m25, which only a jump loads; the read row names no message, so the
	// position is looked up among the loaded messages. The own user has 3 unread messages.
	const channelResponse = () =>
		generateChannel({
			channel: {
				id: channel.id,
				type: channel.type,
				last_message_at: convertDateToTimestamp(at(50)),
			},
			messages: page(20, 30),
			read: [
				{
					last_read: convertDateToTimestamp(at(25)),
					unread_messages: 25,
					user: { id: 'reader' },
				},
				{
					last_read: convertDateToTimestamp(at(22)),
					unread_messages: 3,
					user: { id: 'user' },
				},
			],
		});
	const respondWithPage = () =>
		vi.spyOn(channel, 'getOrCreate').mockResolvedValue(channelResponse());
	const unreadSnapshot = () =>
		channel.messagePaginator.unreadStateSnapshot.getLatestValue();

	beforeEach(() => {
		client = new StreamChat('apiKey');
		client.user = { id: 'user' };
		const channelResponse = generateChannel();
		channel = client.channelManager.ensure({
			type: channelResponse.channel.type,
			id: channelResponse.channel.id,
		});
		channel.initialized = true;
		// the newest messages are loaded
		seedLatestWindow(channel, page(40, 50));
	});

	afterEach(() => {
		vi.restoreAllMocks();
	});

	it('resolves a read position without a message id against the page the response loads', async () => {
		respondWithPage();

		await channel.messagePaginator.jumpToMessage('m25');

		expect(readersOf('m25')).toEqual(['reader']);
	});

	it('takes the unread snapshot from the read state a first page brings', async () => {
		respondWithPage();

		await channel.messagePaginator.reload();

		expect(unreadSnapshot().unreadCount).toBe(3);
	});

	it('keeps the head mark of a newest page it places, when its newest message is shadowed', async () => {
		// a fresh channel nobody watches; its newest message (m11) is shadowed, so the paginator leaves
		// it out, and the channel's last_message_at is newer than anything the paginator holds
		const fresh = client.channelManager.ensure({ type: 'messaging', id: uuidv4() });
		const getOrCreate = vi.spyOn(fresh, 'getOrCreate').mockResolvedValue(
			generateChannel({
				channel: {
					id: fresh.id,
					type: fresh.type,
					last_message_at: convertDateToTimestamp(at(11)),
				},
				messages: [
					...Array.from({ length: 10 }, (_, i) =>
						generateMsg({ id: `m${i + 1}`, cid: fresh.cid, date: at(i + 1) }),
					),
					generateMsg({ id: 'm11', cid: fresh.cid, date: at(11), shadowed: true }),
				],
			}),
		);
		expect(fresh.watchStatus).not.toBe(ChannelWatchStatus.Watching);

		await fresh.messagePaginator.reload();

		expect(fresh.messagePaginator.anchoredHeadItem?.id).toBe('m10');
		expect(fresh.messagePaginator.hasMoreHead).toBe(false);
		await fresh.messagePaginator.toHead();
		expect(getOrCreate).toHaveBeenCalledTimes(1);
	});

	it('records the watch a jump asked for', async () => {
		respondWithPage();
		expect(channel.watchStatus).not.toBe(ChannelWatchStatus.Watching);

		await channel.messagePaginator.jumpToMessage('m25', { watchChannel: true });

		expect(channel.watchStatus).toBe(ChannelWatchStatus.Watching);
	});

	it('takes the unread snapshot from the read state a jumped-to page brings', async () => {
		respondWithPage();

		await channel.messagePaginator.jumpToMessage('m25');

		expect(unreadSnapshot().unreadCount).toBe(3);
	});

	it('keeps the error of applying the rest of a jumped-to page', async () => {
		respondWithPage();
		vi.spyOn(channel, '_initializeState').mockImplementation(() => {
			throw new Error('apply failed');
		});

		await channel.messagePaginator.jumpToMessage('m25');

		expect(channel.messagePaginator.lastQueryError?.message).toBe('apply failed');
		expect(channel._channelQueriesInFlight).toBe(0);
	});

	it('tracks the query through its request, the placing of its page and the applying of the rest', async () => {
		const inFlight = [];
		const record = (step) => inFlight.push([step, channel._channelQueriesInFlight]);
		const recordCalls = (object, method, step) => {
			const original = object[method].bind(object);
			vi.spyOn(object, method).mockImplementation((...args) => {
				record(step);
				return original(...args);
			});
		};
		vi.spyOn(channel, 'getOrCreate').mockImplementation(async () => {
			record('request');
			return channelResponse();
		});
		recordCalls(channel.messagePaginator, 'placeQueryPage', 'place');
		recordCalls(channel, '_initializeState', 'apply');

		await channel.messagePaginator.jumpToMessage('m25');

		expect(inFlight).toEqual([
			['request', 1],
			['place', 1],
			['apply', 1],
		]);
		expect(channel._channelQueriesInFlight).toBe(0);
	});

	it('stops tracking the query when its request fails', async () => {
		const inFlightWhileRequested = [];
		vi.spyOn(channel, 'getOrCreate').mockImplementation(async () => {
			inFlightWhileRequested.push(channel._channelQueriesInFlight);
			throw new Error('offline');
		});

		await channel.messagePaginator.jumpToMessage('m25');

		expect(inFlightWhileRequested).toEqual([1]);
		expect(channel._channelQueriesInFlight).toBe(0);
	});

	it('keeps the channel stored while its query waits to retry', async () => {
		vi.useFakeTimers();
		try {
			const getOrCreate = vi
				.spyOn(channel, 'getOrCreate')
				.mockRejectedValueOnce(new Error('offline'))
				.mockResolvedValueOnce(channelResponse());

			const query = channel.messagePaginator.executeQuery({
				queryShape: { id_around: 'm25', limit: 11 },
				retryCount: 1,
			});
			// the first attempt fails, and the query waits before retrying
			await vi.advanceTimersByTimeAsync(0);
			expect(getOrCreate).toHaveBeenCalledTimes(1);
			client.channelManager.releaseUnusedChannels();
			expect(channel.pendingDisposal).toBeFalsy();

			await vi.advanceTimersByTimeAsync(DEFAULT_QUERY_CHANNELS_MS_BETWEEN_RETRIES);
			await query;
			expect(getOrCreate).toHaveBeenCalledTimes(2);
			expect(channel.messagePaginator.getItem('m25')).toBeDefined();

			// with its query over, nothing keeps the channel any more
			client.channelManager.releaseUnusedChannels();
			expect(channel.pendingDisposal).toBe(true);
		} finally {
			vi.useRealTimers();
		}
	});

	it('tracks a debounced query too', async () => {
		vi.useFakeTimers();
		try {
			respondWithPage();
			const runTrackedQuery = vi.spyOn(channel, 'runTrackedQuery');

			channel.messagePaginator.toTailDebounced();
			await vi.advanceTimersByTimeAsync(1000);

			expect(runTrackedQuery).toHaveBeenCalledTimes(1);
		} finally {
			vi.useRealTimers();
		}
	});

	it('sends no request for a disposed channel, and records the refusal', async () => {
		const getOrCreate = vi.spyOn(channel, 'getOrCreate');
		channel.disconnect();

		await channel.messagePaginator.executeQuery({
			queryShape: { id_around: 'm25', limit: 11 },
		});

		expect(getOrCreate).not.toHaveBeenCalled();
		expect(channel.messagePaginator.lastQueryError?.message).toBe(
			channel.disposedError().message,
		);
		expect(channel._channelQueriesInFlight).toBe(0);
	});
});

describe('Channel queries in flight', () => {
	afterEach(() => {
		vi.restoreAllMocks();
	});

	it('refuses a tracked query of a disposed channel without running it', async () => {
		const client = new StreamChat('apiKey');
		client.user = { id: 'user' };
		const channel = client.channelManager.ensure({ type: 'messaging', id: uuidv4() });
		channel.disconnect();
		const run = vi.fn(async () => 'ran');

		await expect(channel.runTrackedQuery(run)).rejects.toThrow(
			channel.disposedError().message,
		);

		expect(run).not.toHaveBeenCalled();
		expect(channel.isQueryingChannel).toBe(false);
	});

	it('applies the rest of a watch response even when placing its page fails', async () => {
		const client = new StreamChat('apiKey');
		client.user = { id: 'user' };
		const channel = client.channelManager.ensure({ type: 'messaging', id: uuidv4() });
		vi.spyOn(channel, 'getOrCreate').mockResolvedValue(
			generateChannel({ channel: { id: channel.id, type: channel.type } }),
		);
		vi.spyOn(channel.messagePaginator, 'placeExternalQueryPage').mockImplementation(
			() => {
				throw new Error('placing failed');
			},
		);

		await expect(channel.watch()).rejects.toThrow('placing failed');

		expect(channel.watchStatus).toBe(ChannelWatchStatus.Watching);
		expect(channel.initialized).toBe(true);
		expect(channel.isQueryingChannel).toBe(false);
	});

	it('counts a channel query as in flight from its request until its response is applied', async () => {
		const client = new StreamChat('apiKey');
		client.user = { id: 'user' };
		const channel = client.channelManager.ensure({ type: 'messaging', id: uuidv4() });
		const querying = [];
		vi.spyOn(channel, 'getOrCreate').mockImplementation(async () => {
			querying.push(['request', channel.isQueryingChannel]);
			return generateChannel({ channel: { id: channel.id, type: channel.type } });
		});
		const initializeState = channel._initializeState.bind(channel);
		vi.spyOn(channel, '_initializeState').mockImplementation((...args) => {
			querying.push(['apply', channel.isQueryingChannel]);
			return initializeState(...args);
		});

		await channel.query();

		expect(querying).toEqual([
			['request', true],
			['apply', true],
		]);
		expect(channel.isQueryingChannel).toBe(false);
	});
});

describe('Unread snapshot of a channel response placing the first page', () => {
	let client;
	let channel;

	// the own user has 3 unread messages
	const channelResponse = () =>
		generateChannel({
			channel: { id: channel.id, type: channel.type },
			messages: [generateMsg({ cid: channel.cid })],
			read: [
				{
					last_read: convertDateToTimestamp(new Date(Date.UTC(2020, 0, 1))),
					unread_messages: 3,
					user: { id: 'user' },
				},
			],
		});
	const unreadSnapshot = () =>
		channel.messagePaginator.unreadStateSnapshot.getLatestValue();

	beforeEach(() => {
		client = new StreamChat('apiKey');
		client.user = { id: 'user' };
		channel = client.channelManager.ensure({ type: 'messaging', id: uuidv4() });
	});

	afterEach(() => {
		vi.restoreAllMocks();
	});

	it('takes it from the read state the response brings, after watch()', async () => {
		vi.spyOn(channel, 'getOrCreate').mockResolvedValue(channelResponse());

		await channel.watch();

		expect(unreadSnapshot().unreadCount).toBe(3);
	});

	it('takes it from the read state the response brings, after the channel-list hydrate', () => {
		client.hydrateChannels([channelResponse()]);

		expect(unreadSnapshot().unreadCount).toBe(3);
	});

	// A refresh reconciles the loaded messages and keeps the snapshot: retaking it would drop an
	// explicit mark-unread on every reconnect or list refresh.
	it('leaves it alone when a watch query refreshes the loaded messages', async () => {
		const getOrCreate = vi
			.spyOn(channel, 'getOrCreate')
			.mockResolvedValue(channelResponse());
		await channel.watch();
		channel.messagePaginator.setUnreadSnapshot({
			firstUnreadMessageId: 'marked',
			unreadCount: 7,
		});

		// The query `reload()` sends: `watch()` sends nothing for a watched channel.
		await channel.runWatchQuery();

		expect(getOrCreate).toHaveBeenCalledTimes(2);

		expect(unreadSnapshot()).toMatchObject({
			firstUnreadMessageId: 'marked',
			unreadCount: 7,
		});
	});

	it('leaves it alone when the channel-list hydrate refreshes the loaded messages', () => {
		client.hydrateChannels([channelResponse()]);
		channel.messagePaginator.setUnreadSnapshot({
			firstUnreadMessageId: 'marked',
			unreadCount: 7,
		});

		client.hydrateChannels([channelResponse()]);

		expect(unreadSnapshot()).toMatchObject({
			firstUnreadMessageId: 'marked',
			unreadCount: 7,
		});
	});
});

describe('Channel active flag (mark-read stays UI-driven)', () => {
	let client;
	let channel;

	beforeEach(() => {
		client = getClientWithUser({ id: 'me' });
		channel = new Channel(client, 'messaging', 'active-x', {});
		client.channelManager.getOrCreateChannel(channel.cid, () => channel);
	});

	it('refcounts activate() behind the reactive active flag, released by the function it returns', () => {
		expect(channel.active).to.equal(false);
		expect(channel.state.getLatestValue().active).to.equal(false);

		const releaseFirst = channel.activate();
		expect(channel.active).to.equal(true);

		const releaseSecond = channel.activate(); // a second mount holds another ref
		expect(channel.active).to.equal(true);

		releaseFirst(); // one holder remains → still active
		expect(channel.active).to.equal(true);

		releaseFirst(); // a repeated release does nothing
		expect(channel.active).to.equal(true);

		releaseSecond(); // last holder leaves → inactive
		expect(channel.active).to.equal(false);
	});

	it('does NOT auto-mark the channel read (mark-read is UI-driven, matching v10 destructive-reconciliation)', () => {
		const spy = vi
			.spyOn(client.messageDeliveryReporter, 'throttledMarkRead')
			.mockImplementation(() => undefined);

		// Activate an unread channel and put it at the live edge — the channel must NOT auto-mark-read.
		// Read is owned by the UI layer (MessageList marks read on viewability / scroll-to-bottom,
		// gated on isViewingLive). A channel-level auto-read here would wipe the scroll-to-bottom unread
		// badge while scrolled up — the "flash then vanish" regression. Parity guard so it can't return.
		channel.activate();
		channel.messagePaginator.setViewingLive(true);
		channel.state.read = {
			me: {
				last_read: convertDateToTimestamp(new Date(0)),
				unread_messages: 3,
				user: { id: 'me' },
			},
		};

		expect(spy).not.toHaveBeenCalled();
	});
});

describe('Channel disconnect called more than once', () => {
	let client;
	let channel;

	beforeEach(() => {
		client = getClientWithUser({ id: 'ann' });
		channel = client.channelManager.ensure({ type: 'messaging', id: uuidv4() });
	});

	it('tears the channel down only on the first call', () => {
		const unregisterReceipts = vi.spyOn(
			channel.messageReceiptsTracker,
			'unregisterSubscriptions',
		);
		const unregisterCooldown = vi.spyOn(channel.cooldownTimer, 'unregisterSubscriptions');
		const disposeMessages = vi.spyOn(channel.messagePaginator, 'dispose');
		const disposePinned = vi.spyOn(channel.pinnedMessagesPaginator, 'dispose');

		channel.disconnect();
		channel.disconnect();

		expect(channel.pendingDisposal).to.equal(true);
		expect(unregisterReceipts).toHaveBeenCalledTimes(1);
		expect(unregisterCooldown).toHaveBeenCalledTimes(1);
		expect(disposeMessages).toHaveBeenCalledTimes(1);
		expect(disposePinned).toHaveBeenCalledTimes(1);
	});

	it('keeps the subscriptions another consumer registered on the cooldown timer and receipts tracker', () => {
		// e.g. a UI component that registered them too
		channel.cooldownTimer.registerSubscriptions();
		channel.messageReceiptsTracker.registerSubscriptions();

		channel.disconnect();
		channel.disconnect();

		expect(channel.cooldownTimer.hasSubscriptions).to.equal(true);
		expect(channel.messageReceiptsTracker.hasSubscriptions).to.equal(true);
	});

	it('publishes pendingDisposal only after the teardown, in one update with watchStatus', () => {
		const seen = [];
		channel.state.subscribeWithSelector(
			({ pendingDisposal, watchStatus }) => ({ pendingDisposal, watchStatus }),
			({ pendingDisposal, watchStatus }) => {
				if (!pendingDisposal) return;
				seen.push({
					cooldownSubscribed: channel.cooldownTimer.hasSubscriptions,
					receiptsSubscribed: channel.messageReceiptsTracker.hasSubscriptions,
					watchStatus,
				});
			},
		);

		channel.disconnect();

		expect(seen).toEqual([
			{
				cooldownSubscribed: false,
				receiptsSubscribed: false,
				watchStatus: ChannelWatchStatus.NotWatching,
			},
		]);
	});

	it('does not publish channel state again on the second call', () => {
		channel.disconnect();
		const listener = vi.fn();
		const unsubscribe = channel.state.subscribe(listener);
		listener.mockClear();

		channel.disconnect();

		expect(listener).not.toHaveBeenCalled();
		unsubscribe();
	});
});

/** Thrown by the generated endpoints and `Channel._checkHasId` alike. */
const NO_ID = /isn't yet created/;

/**
 * A provisional channel was created from members and has no id yet: the server assigns it when the
 * channel's query is answered, and until then nothing but that query can be sent for it.
 */
describe('Channel provisional (created from members, without an id)', () => {
	let client;
	let sendRequest;

	beforeEach(() => {
		client = getClientWithUser({ id: 'ann' });
		sendRequest = vi
			.spyOn(client.api, 'sendRequest')
			.mockRejectedValue(new Error('unexpected request'));
	});

	const fromMembers = () =>
		client.channelManager.ensure({
			data: { members: ['ann', 'bob'] },
			type: 'messaging',
		});

	const answerQuery = () =>
		vi.spyOn(client, 'getOrCreateDistinctChannel').mockResolvedValue({
			...generateChannel({ channel: { id: '!members-xyz', type: 'messaging' } }),
			duration: '',
		});

	it('is a channel built from members, without an id', () => {
		expect(fromMembers().isProvisional).toBe(true);
	});

	it('is never a channel with an id, whether or not the server has it', () => {
		const generated = client.channelManager.ensure({
			data: { members: ['ann', 'bob'] },
			id: 'app-generated-id',
			type: 'messaging',
		});

		expect(generated.isProvisional).toBe(false);
	});

	describe('until its query is answered', () => {
		it('sends no typing events and saves no drafts', async () => {
			const channel = fromMembers();
			channel.messageComposer.textComposer.setText('hello');

			await channel.keystroke();
			await channel.stopTyping();
			await channel.messageComposer.createDraft();

			expect(sendRequest).not.toHaveBeenCalled();
		});

		it('refuses any other request before it is sent', async () => {
			const channel = fromMembers();

			// generated endpoints: they throw as they are called
			expect(() => channel.sendEvent({ event: { type: 'custom' } })).toThrow(NO_ID);
			expect(() => channel.truncate()).toThrow(NO_ID);
			await expect(channel.queryMembers()).rejects.toThrow(NO_ID);
			await expect(
				channel.sendMessage({ message: { id: 'm1', text: 'hi' } }),
			).rejects.toThrow(NO_ID);
			expect(sendRequest).not.toHaveBeenCalled();
		});

		it('queues nothing for replay', async () => {
			const db = new MockOfflineDB({ client });
			client.setOfflineDBApi(db);
			const queueTask = vi.spyOn(db, 'queueTask');
			const channel = fromMembers();

			await expect(
				channel.sendMessage({ message: { id: 'm1', text: 'hi' } }),
			).rejects.toThrow(NO_ID);

			expect(queueTask).not.toHaveBeenCalled();
		});

		it('sends its query', async () => {
			const channel = fromMembers();
			const getOrCreate = answerQuery();

			await channel.watch();

			expect(getOrCreate).toHaveBeenCalledOnce();
		});
	});

	describe('once its query is answered', () => {
		it('has the id the server assigned, and is initialized', async () => {
			const channel = fromMembers();
			answerQuery();

			await channel.query({});

			expect(channel.id).toBe('!members-xyz');
			expect(channel.isProvisional).toBe(false);
			expect(channel.initialized).toBe(true);
		});

		it('sends its requests as usual', async () => {
			const channel = fromMembers();
			answerQuery();
			await channel.query({});
			const sendEvent = vi.spyOn(client, 'sendEvent').mockResolvedValue({});

			await channel.sendEvent({ event: { type: 'custom' } });

			expect(sendEvent).toHaveBeenCalledOnce();
		});
	});

	it('does not stop requests for a channel with an id, loaded or not', async () => {
		const generated = client.channelManager.ensure({
			id: 'app-generated-id',
			type: 'messaging',
		});
		const sendEvent = vi.spyOn(client, 'sendEvent').mockResolvedValue({});

		await generated.sendEvent({ event: { type: 'custom' } });

		expect(generated.initialized).toBe(false);
		expect(sendEvent).toHaveBeenCalledOnce();
	});
});

describe('Channel query on a disposed instance', () => {
	let client;
	let channel;
	let sendRequest;

	beforeEach(() => {
		client = getClientWithUser({ id: 'ann' });
		channel = client.channelManager.ensure({ type: 'messaging', id: 'general' });
		sendRequest = vi
			.spyOn(client.api, 'sendRequest')
			.mockRejectedValue(new Error('unexpected request'));
	});

	it('is refused before the request goes out, for query() and watch()', async () => {
		channel.disconnect();

		await expect(channel.query({})).rejects.toThrow(/pending disposal/);
		await expect(channel.watch()).rejects.toThrow(/pending disposal/);
		expect(sendRequest).not.toHaveBeenCalled();
	});
});

describe('Channel.updateAIState', () => {
	it('sends the AI indicator fields under custom, where the API reads them', async () => {
		const client = await getClientWithUser();
		const channel = client.channel('messaging', 'ai-channel');
		const sendEvent = vi.spyOn(client, 'sendEvent').mockResolvedValue({});

		await channel.updateAIState('message-1', 'AI_STATE_THINKING', { ai_message: 'hi' });

		expect(sendEvent).toHaveBeenCalledWith(
			{ id: 'ai-channel', type: 'messaging' },
			{
				event: {
					type: 'ai_indicator.update',
					custom: {
						ai_message: 'hi',
						ai_state: 'AI_STATE_THINKING',
						message_id: 'message-1',
					},
				},
			},
			undefined,
		);
	});
});

describe('Channel member, filter-tag and upload-delete requests', () => {
	let channel;
	let update;

	beforeEach(async () => {
		const client = await getClientWithUser({ id: 'user' });
		channel = client.channel('messaging', 'requests');
		update = vi.spyOn(channel, 'update').mockResolvedValue({});
	});

	it('addMembers turns user ids into member requests and passes the options through', async () => {
		await channel.addMembers({
			members: ['u1', { user_id: 'u2', channel_role: 'channel_moderator' }],
			message: { text: 'welcome' },
			hide_history: true,
		});

		expect(update).toHaveBeenCalledWith(
			{
				add_members: [
					{ user_id: 'u1' },
					{ user_id: 'u2', channel_role: 'channel_moderator' },
				],
				message: { text: 'welcome' },
				hide_history: true,
			},
			undefined,
		);
	});

	it('inviteMembers turns user ids into member requests', async () => {
		await channel.inviteMembers({ members: ['u1'] });

		expect(update).toHaveBeenCalledWith({ invites: [{ user_id: 'u1' }] }, undefined);
	});

	it('removeMembers sends the user ids', async () => {
		await channel.removeMembers({ members: ['u1'], message: { text: 'bye' } });

		expect(update).toHaveBeenCalledWith(
			{ remove_members: ['u1'], message: { text: 'bye' } },
			undefined,
		);
	});

	it('addFilterTags / removeFilterTags send the tags', async () => {
		await channel.addFilterTags({ tags: ['a'] });
		await channel.removeFilterTags({ tags: ['b'] });

		expect(update).toHaveBeenNthCalledWith(1, { add_filter_tags: ['a'] }, undefined);
		expect(update).toHaveBeenNthCalledWith(2, { remove_filter_tags: ['b'] }, undefined);
	});

	it('deleteImage / deleteFile take the url in a request object', async () => {
		const deleteImage = vi.spyOn(channel, 'deleteChannelImage').mockResolvedValue({});
		const deleteFile = vi.spyOn(channel, 'deleteChannelFile').mockResolvedValue({});

		await channel.deleteImage({ url: 'https://cdn/image.png' });
		await channel.deleteFile({ url: 'https://cdn/file.pdf' });

		expect(deleteImage).toHaveBeenCalledWith({ url: 'https://cdn/image.png' }, undefined);
		expect(deleteFile).toHaveBeenCalledWith({ url: 'https://cdn/file.pdf' }, undefined);
	});
});

describe('Channel.data ownCapabilities', () => {
	let client;
	let channel;

	const ownCapabilities = () => channel.state.getLatestValue().ownCapabilities;

	const listenToOwnCapabilities = () => {
		const spy = vi.fn();
		channel.state.subscribeWithSelector(
			({ ownCapabilities }) => ({ ownCapabilities }),
			spy,
		);
		// subscribeWithSelector reports the current value once on subscribe
		spy.mockClear();
		return spy;
	};

	const queryResponseWith = (channelFields) => ({
		...mockChannelQueryResponse,
		channel: { ...mockChannelQueryResponse.channel, ...channelFields },
		metadata: {},
	});

	beforeEach(() => {
		client = new StreamChat('apiKey');
		client.user = { id: 'user' };
		channel = client.channelManager.ensure({ type: 'messaging', id: 'id' });
		channel.data = { ...channel.data, own_capabilities: ['read-events'] };
	});

	it('publishes the capabilities channel.updated brings', () => {
		const spy = listenToOwnCapabilities();

		channel._handleChannelEvent({
			type: 'channel.updated',
			channel: { own_capabilities: ['read-events', 'send-message'] },
		});

		expect(spy).toHaveBeenCalledTimes(1);
		expect(ownCapabilities()).toEqual(['read-events', 'send-message']);
	});

	it('keeps the array when channel.updated brings the same capabilities in another order', () => {
		channel.data = {
			...channel.data,
			own_capabilities: ['read-events', 'send-message'],
		};
		const before = ownCapabilities();
		const spy = listenToOwnCapabilities();

		channel._handleChannelEvent({
			type: 'channel.updated',
			channel: { own_capabilities: ['send-message', 'read-events'] },
		});

		expect(ownCapabilities()).toBe(before);
		expect(spy).not.toHaveBeenCalled();
	});

	it('keeps the array when channel.updated omits own_capabilities', () => {
		const before = ownCapabilities();
		const spy = listenToOwnCapabilities();

		channel._handleChannelEvent({
			type: 'channel.updated',
			channel: { name: 'renamed' },
		});

		expect(ownCapabilities()).toBe(before);
		expect(spy).not.toHaveBeenCalled();
	});

	it('publishes the capabilities once when a frozen change re-queries the channel', async () => {
		channel.data = { ...channel.data, frozen: false };
		sinon
			.stub(client.api, 'sendRequest')
			.resolves(queryResponseWith({ frozen: true, own_capabilities: ['send-message'] }));
		const querySpy = vi.spyOn(channel, 'query');
		const spy = listenToOwnCapabilities();

		channel._handleChannelEvent({
			type: 'channel.updated',
			channel: { frozen: true, own_capabilities: ['send-message'] },
		});
		await querySpy.mock.results[0].value;

		expect(querySpy).toHaveBeenCalledTimes(1);
		expect(spy).toHaveBeenCalledTimes(1);
		expect(ownCapabilities()).toEqual(['send-message']);
	});

	it('publishes the capabilities a query response brings', async () => {
		sinon
			.stub(client.api, 'sendRequest')
			.resolves(queryResponseWith({ own_capabilities: ['send-message'] }));
		const spy = listenToOwnCapabilities();

		await channel.query();

		expect(spy).toHaveBeenCalledTimes(1);
		expect(ownCapabilities()).toEqual(['send-message']);
	});

	it('keeps the capabilities when a query response omits own_capabilities', async () => {
		const { own_capabilities, ...channelWithoutCapabilities } =
			mockChannelQueryResponse.channel;
		sinon.stub(client.api, 'sendRequest').resolves({
			...mockChannelQueryResponse,
			channel: channelWithoutCapabilities,
			metadata: {},
		});
		const before = ownCapabilities();

		await channel.query();

		expect(ownCapabilities()).toBe(before);
		expect(channel.data.own_capabilities).toEqual(['read-events']);
	});

	it('publishes the capabilities updatePartial() returns', async () => {
		vi.spyOn(channel, 'updateChannelPartial').mockResolvedValue({
			channel: { ...channel.data, own_capabilities: ['send-message'] },
		});
		const spy = listenToOwnCapabilities();

		await channel.updatePartial({ set: { frozen: false } });

		expect(spy).toHaveBeenCalledTimes(1);
		expect(ownCapabilities()).toEqual(['send-message']);
	});

	it('keeps the array when updatePartial() returns the same capabilities', async () => {
		vi.spyOn(channel, 'updateChannelPartial').mockResolvedValue({
			channel: { ...channel.data, own_capabilities: ['read-events'] },
		});
		const before = ownCapabilities();
		const spy = listenToOwnCapabilities();

		await channel.updatePartial({ set: { frozen: false } });

		expect(ownCapabilities()).toBe(before);
		expect(spy).not.toHaveBeenCalled();
	});

	it('publishes the capabilities update() returns', async () => {
		sinon.stub(client.api, 'sendRequest').resolves({
			channel: { ...channel.data, own_capabilities: ['send-message'] },
			metadata: {},
		});
		const spy = listenToOwnCapabilities();

		await channel.update({ data: { custom: { name: 'renamed' } } });

		expect(spy).toHaveBeenCalledTimes(1);
		expect(ownCapabilities()).toEqual(['send-message']);
	});

	it('publishes the capabilities a queryChannels response brings', () => {
		const spy = listenToOwnCapabilities();

		client.hydrateChannels([
			queryResponseWith({
				cid: channel.cid,
				id: channel.id,
				type: channel.type,
				own_capabilities: ['send-message'],
			}),
		]);

		expect(spy).toHaveBeenCalledTimes(1);
		expect(ownCapabilities()).toEqual(['send-message']);
	});

	it('does not share its array with data.own_capabilities', () => {
		const assigned = ['read-events', 'send-message'];

		channel.data = { ...channel.data, own_capabilities: assigned };
		assigned.push('send-reaction');

		expect(ownCapabilities()).toEqual(['read-events', 'send-message']);
	});

	it('keeps the initial array when the first known capabilities are empty', () => {
		const fresh = client.channelManager.ensure({ type: 'messaging', id: 'fresh' });
		const before = fresh.state.getLatestValue().ownCapabilities;

		fresh.data = { ...fresh.data, own_capabilities: [] };

		expect(fresh.state.getLatestValue().ownCapabilities).toBe(before);
		expect(fresh.data.own_capabilities).toEqual([]);
	});

	it('keeps the capabilities when data is cleared', () => {
		const before = ownCapabilities();

		channel.data = undefined;

		expect(ownCapabilities()).toBe(before);
	});
});

describe('message marks (CHA-6554)', () => {
	const now = convertDateToTimestamp(new Date().toISOString());
	let client;
	let channel;

	const seed = (message) => {
		channel.messagePaginator.ingestPage({
			page: [formatMessage(message)],
			isHead: true,
			isTail: true,
			setActive: true,
		});
	};
	const markEvent = (message_id, user_id, type = 'played') => ({
		type: 'message.mark_added',
		cid: channel.cid,
		channel_type: channel.type,
		channel_id: channel.id,
		created_at: now,
		message_id,
		user: { id: user_id },
		mark: { type, message_id, user_id, created_at: now },
	});

	beforeEach(async () => {
		client = await getClientWithUser({ id: 'me' });
		channel = client.channelManager.ensure({ type: 'messaging', id: 'marks' });
		channel.initialized = true;
	});

	afterEach(() => {
		vi.resetAllMocks();
	});

	describe('sendMessageMark', () => {
		it('calls the generated createMessageMark with the path params and the request', async () => {
			vi.spyOn(client, 'createMessageMark').mockResolvedValue({
				created: true,
				mark: { type: 'played', message_id: 'm1', user_id: 'me', created_at: now },
			});

			const response = await channel.sendMessageMark({ id: 'm1' }, { type: 'played' });

			expect(client.createMessageMark).toHaveBeenCalledTimes(1);
			expect(client.createMessageMark).toHaveBeenCalledWith(
				{ id: 'm1' },
				{ type: 'played' },
			);
			expect(response.created).to.equal(true);
			expect(response.mark.type).to.equal('played');
		});
	});

	describe('markMessagePlayed', () => {
		const response = {
			created: true,
			mark: { type: 'played', message_id: 'm1', user_id: 'me', created_at: now },
		};
		const setMarkTypes = (mark_types) =>
			client.channelServerConfigsStore.partialNext({
				configs: { [channel.cid]: { mark_types } },
			});

		beforeEach(() => {
			setMarkTypes(['played']);
		});

		it('sends the played mark for another user message the client holds', async () => {
			vi.spyOn(client, 'createMessageMark').mockResolvedValue(response);
			seed(generateMsg({ id: 'm1', cid: channel.cid, user: { id: 'alice' } }));

			expect(await channel.markMessagePlayed('m1')).to.equal(response);

			expect(client.createMessageMark).toHaveBeenCalledTimes(1);
			expect(client.createMessageMark).toHaveBeenCalledWith(
				{ id: 'm1' },
				{ type: 'played' },
			);
		});

		it('sends the played mark for a message the client does not hold', async () => {
			vi.spyOn(client, 'createMessageMark').mockResolvedValue(response);

			expect(await channel.markMessagePlayed('not-held')).to.equal(response);

			expect(client.createMessageMark).toHaveBeenCalledWith(
				{ id: 'not-held' },
				{ type: 'played' },
			);
		});

		it('sends nothing for a held own message, a held played message, or without the capability', async () => {
			vi.spyOn(client, 'createMessageMark').mockResolvedValue(response);
			seed(generateMsg({ id: 'own', cid: channel.cid, user: { id: 'me' } }));
			seed(
				generateMsg({
					id: 'played',
					cid: channel.cid,
					user: { id: 'alice' },
					own_marks: [{ type: 'played', created_at: now }],
				}),
			);

			expect(await channel.markMessagePlayed('own')).to.equal(null);
			expect(await channel.markMessagePlayed('played')).to.equal(null);
			channel.data = { ...channel.data, own_capabilities: ['send-message'] };
			expect(await channel.markMessagePlayed('not-held')).to.equal(null);

			expect(client.createMessageMark).not.toHaveBeenCalled();
		});

		it('sends nothing when the channel type has no played mark', async () => {
			vi.spyOn(client, 'createMessageMark').mockResolvedValue(response);
			setMarkTypes(undefined);

			expect(await channel.markMessagePlayed('m1')).to.equal(null);
			expect(client.createMessageMark).not.toHaveBeenCalled();
		});

		it('queues the mark while offline', async () => {
			client.setOfflineDBApi(new MockOfflineDB({ client }));
			const task = {
				channelId: channel.id,
				channelType: channel.type,
				messageId: 'm1',
				payload: [{ id: 'm1' }, { type: 'played' }],
				type: 'send-message-mark',
			};
			// `queueTask` stores the task and rethrows; the direct request fails offline too.
			const queueTask = vi
				.spyOn(client.offlineDb, 'queueTask')
				.mockRejectedValue(new Error('connection lost'));
			vi.spyOn(client, 'createMessageMark').mockRejectedValue(new Error('network down'));

			await expect(channel.markMessagePlayed('m1')).rejects.toThrow('network down');

			expect(queueTask).toHaveBeenCalledTimes(1);
			expect(queueTask).toHaveBeenCalledWith({ task });
			expect(client.createMessageMark).toHaveBeenCalledTimes(1);
		});
	});

	describe('message.mark_added', () => {
		it('adds a marker to mark_groups of the own message once, newest first', () => {
			seed(generateMsg({ id: 'own', cid: channel.cid, user: { id: 'me' } }));

			channel._handleChannelEvent(markEvent('own', 'alice'));
			channel._handleChannelEvent(markEvent('own', 'alice')); // the same mark from a second device
			channel._handleChannelEvent(markEvent('own', 'bob'));

			const { mark_groups } = channel.messagePaginator.getItem('own');
			expect(mark_groups.played.count).to.equal(2);
			expect(mark_groups.played.latest_by.map((m) => m.user_id)).to.deep.equal([
				'bob',
				'alice',
			]);
		});

		it('adds the own mark to own_marks of another user message once', () => {
			seed(generateMsg({ id: 'theirs', cid: channel.cid, user: { id: 'alice' } }));

			channel._handleChannelEvent(markEvent('theirs', 'me'));
			channel._handleChannelEvent(markEvent('theirs', 'me'));

			const message = channel.messagePaginator.getItem('theirs');
			expect(message.own_marks).to.deep.equal([{ type: 'played', created_at: now }]);
			expect(message.mark_groups).to.be.undefined;
		});

		it('ignores a mark by another user on another user message, and unknown messages', () => {
			seed(generateMsg({ id: 'theirs', cid: channel.cid, user: { id: 'alice' } }));

			channel._handleChannelEvent(markEvent('theirs', 'bob'));
			channel._handleChannelEvent(markEvent('missing', 'bob'));

			const message = channel.messagePaginator.getItem('theirs');
			expect(message.own_marks).to.be.undefined;
			expect(message.mark_groups).to.be.undefined;
			expect(client.messageStore.has('missing')).to.equal(false);
		});
	});

	describe('events that replace the message keep the local marks', () => {
		const mark_groups = {
			played: { count: 1, latest_by: [{ user_id: 'alice', created_at: now }] },
		};
		const own_marks = [{ type: 'played', created_at: now }];

		it('carries mark_groups and own_marks onto message.updated and message.deleted', () => {
			const message = generateMsg({
				id: 'm1',
				cid: channel.cid,
				user: { id: 'me' },
				mark_groups,
				own_marks,
			});
			seed(message);
			// events don't carry marks
			const { mark_groups: _g, own_marks: _o, ...withoutMarks } = message;

			['message.updated', 'message.deleted'].forEach((type) => {
				channel._handleChannelEvent({
					type,
					message: { ...withoutMarks, own_reactions: [] },
				});
				const stored = client.messageStore.get('m1');
				expect(stored.mark_groups).to.deep.equal(mark_groups);
				expect(stored.own_marks).to.deep.equal(own_marks);
			});
		});

		it('carries mark_groups and own_marks across reaction.new and reaction.deleted', () => {
			const message = generateMsg({
				id: 'm1',
				cid: channel.cid,
				user: { id: 'me' },
				mark_groups,
				own_marks,
			});
			seed(message);
			const { mark_groups: _g, own_marks: _o, ...withoutMarks } = message;
			const reaction = {
				type: 'like',
				message_id: 'm1',
				user_id: 'alice',
				user: { id: 'alice' },
				created_at: now,
			};

			channel._handleChannelEvent({
				type: 'reaction.new',
				message: { ...withoutMarks },
				reaction,
			});
			expect(client.messageStore.get('m1').mark_groups).to.deep.equal(mark_groups);

			channel._handleChannelEvent({
				type: 'reaction.deleted',
				message: { ...withoutMarks },
				reaction,
			});
			expect(client.messageStore.get('m1').mark_groups).to.deep.equal(mark_groups);
			expect(client.messageStore.get('m1').own_marks).to.deep.equal(own_marks);
		});
	});
});

describe('Channel soft unread', () => {
	const user = { id: 'user' };
	const otherUser = { id: 'other-user' };
	const lastRead = convertDateToTimestamp(new Date(Date.UTC(2026, 0, 1)));
	let client;
	let channel;

	beforeEach(() => {
		client = new StreamChat('apiKey');
		client.user = { id: user.id };
		client.userMuteStatus = (targetId) => targetId.startsWith('mute');
		channel = client.channelManager.ensure({ type: 'messaging', id: 'soft-unread' });
		channel.data.own_capabilities = ['mark-delivered', 'mark-read', 'read-events'];
		channel.initialized = true;
	});

	const ownRow = (overrides = {}) => ({
		last_read: lastRead,
		last_read_message_id: 'read-msg',
		unread_messages: 0,
		user,
		...overrides,
	});

	const seedOwnRow = (overrides = {}) => {
		channel.state.read = { ...channel.state.read, [user.id]: ownRow(overrides) };
	};

	const softMarkEvent = (overrides = {}) => ({
		type: 'notification.mark_unread',
		cid: channel.cid,
		channel_id: channel.id,
		channel_type: channel.type,
		created_at: convertDateToTimestamp(),
		user,
		soft_unread: true,
		unread_messages: 0,
		total_unread_count: 1,
		unread_channels: 1,
		...overrides,
	});

	const newMessageFrom = (from, messageOverrides = {}) => ({
		type: 'message.new',
		cid: channel.cid,
		user: from,
		created_at: convertDateToTimestamp(),
		message: generateMsg({ user: from, ...messageOverrides }),
	});

	describe('_initializeState', () => {
		it('takes the flag from the own read entry of a query', () => {
			channel._initializeState({
				read: [
					{ last_read: lastRead, unread_messages: 0, user, soft_unread: true },
					{ last_read: lastRead, unread_messages: 0, user: otherUser },
				],
			});

			expect(channel.state.softUnread).to.equal(true);
			expect(channel.state.read[user.id].soft_unread).to.equal(true);
			expect(channel.state.read[otherUser.id]).not.to.have.property('soft_unread');
		});

		it('drops a flag the query no longer carries', () => {
			seedOwnRow({ soft_unread: true });

			channel._initializeState({
				read: [{ last_read: lastRead, unread_messages: 0, user }],
			});

			expect(channel.state.softUnread).to.equal(false);
		});
	});

	describe('notification.mark_unread', () => {
		it('sets the flag and keeps the read position when the event has no last_read_at', () => {
			seedOwnRow({ last_delivered_at: lastRead, last_delivered_message_id: 'd1' });

			channel._handleChannelEvent(softMarkEvent());

			expect(channel.state.softUnread).to.equal(true);
			expect(channel.state.hasUnread).to.equal(true);
			expect(channel.state.unreadCount).to.equal(0);
			expect(channel.state.read[user.id]).to.deep.include({
				last_read: lastRead,
				last_read_message_id: 'read-msg',
				last_delivered_at: lastRead,
				last_delivered_message_id: 'd1',
				first_unread_message_id: undefined,
			});
		});

		it('takes the read position from the event when it has one', () => {
			seedOwnRow();
			const lastReadAt = lastRead + msToNs(5000);

			channel._handleChannelEvent(
				softMarkEvent({ last_read_at: lastReadAt, last_read_message_id: 'newer' }),
			);

			expect(channel.state.softUnread).to.equal(true);
			expect(channel.state.read[user.id].last_read).to.equal(lastReadAt);
			expect(channel.state.read[user.id].last_read_message_id).to.equal('newer');
		});

		it('creates the own row at the epoch when there is none', () => {
			channel._handleChannelEvent(softMarkEvent());

			expect(channel.state.softUnread).to.equal(true);
			expect(channel.state.read[user.id].last_read).to.equal(0);
			expect(channel.state.read[user.id].last_read_message_id).to.equal(undefined);
		});

		it('leaves the unread snapshot alone', () => {
			seedOwnRow();
			const snapshot = {
				firstUnreadMessageId: 'first',
				lastReadAt: lastRead,
				lastReadMessageId: 'read-msg',
				unreadCount: 3,
			};
			channel.messagePaginator.setUnreadSnapshot(snapshot);

			channel._handleChannelEvent(softMarkEvent());

			expect(channel.messagePaginator.unreadStateSnapshot.getLatestValue()).to.deep.equal(
				snapshot,
			);
		});

		it('clears the flag on a later mark from a message, whose event leaves it out', () => {
			seedOwnRow({ soft_unread: true });

			channel._handleChannelEvent(
				softMarkEvent({
					soft_unread: undefined,
					last_read_at: lastRead,
					last_read_message_id: 'm1',
					first_unread_message_id: 'm2',
					unread_messages: 4,
				}),
			);

			expect(channel.state.softUnread).to.equal(false);
			expect(channel.state.unreadCount).to.equal(4);
			expect(
				channel.messagePaginator.unreadStateSnapshot.getLatestValue().unreadCount,
			).to.equal(4);
		});

		it("ignores a thread's mark unread", () => {
			seedOwnRow();

			channel._handleChannelEvent(
				softMarkEvent({
					soft_unread: undefined,
					thread_id: 'parent-id',
					last_read_at: lastRead,
					unread_messages: 2,
				}),
			);

			expect(channel.state.read[user.id]).to.deep.equal(ownRow());
		});

		it("ignores another user's mark", () => {
			seedOwnRow();

			channel._handleChannelEvent(softMarkEvent({ user: otherUser }));

			expect(channel.state.softUnread).to.equal(false);
			expect(channel.state.read[otherUser.id]).to.equal(undefined);
		});
	});

	describe('read events', () => {
		const readEvent = (type, overrides = {}) => ({
			type,
			cid: channel.cid,
			created_at: lastRead + msToNs(1000),
			user,
			last_read_message_id: 'latest',
			...overrides,
		});

		it.each(['message.read', 'notification.mark_read'])(
			'%s clears the flag although the count is already 0',
			(type) => {
				seedOwnRow({ soft_unread: true });

				channel._handleChannelEvent(readEvent(type));

				expect(channel.state.softUnread).to.equal(false);
				expect(channel.state.hasUnread).to.equal(false);
			},
		);

		it('message.read_locally keeps the flag', () => {
			seedOwnRow({ soft_unread: true });

			channel._handleChannelEvent(readEvent('message.read_locally'));

			expect(channel.state.softUnread).to.equal(true);
		});

		it("a thread's read keeps the flag", () => {
			seedOwnRow({ soft_unread: true });

			channel._handleChannelEvent(
				readEvent('notification.mark_read', { thread_id: 'parent-id' }),
			);

			expect(channel.state.softUnread).to.equal(true);
		});

		it("adds no flag to another member's row", () => {
			channel.state.read = {
				[otherUser.id]: { last_read: lastRead, unread_messages: 1, user: otherUser },
			};

			channel._handleChannelEvent(readEvent('message.read', { user: otherUser }));

			expect(channel.state.read[otherUser.id]).not.to.have.property('soft_unread');
		});

		it('message.delivered keeps the flag', () => {
			seedOwnRow({ soft_unread: true });

			channel._handleChannelEvent({
				type: 'message.delivered',
				cid: channel.cid,
				created_at: lastRead + msToNs(1000),
				user,
				last_delivered_message_id: 'latest',
			});

			expect(channel.state.softUnread).to.equal(true);
		});
	});

	describe('message.new', () => {
		it("clears the flag and counts another member's message, in one write", () => {
			seedOwnRow({ soft_unread: true });
			const seen = [];
			const unsubscribe = channel.state.subscribeWithSelector(
				(state) => ({ row: state.read[user.id] }),
				({ row }) => seen.push([row?.unread_messages, row?.soft_unread]),
			);

			channel._handleChannelEvent(newMessageFrom(otherUser));
			unsubscribe();

			expect(channel.state.unreadCount).to.equal(1);
			expect(channel.state.softUnread).to.equal(false);
			// the initial value, then one update with the count and the flag together
			expect(seen).to.deep.equal([
				[0, true],
				[1, false],
			]);
		});

		it("clears the flag on another member's message while the user views live", () => {
			seedOwnRow({ soft_unread: true });
			channel.messagePaginator.setViewingLive(true);

			channel._handleChannelEvent(newMessageFrom(otherUser));

			expect(channel.state.unreadCount).to.equal(0);
			expect(channel.state.softUnread).to.equal(false);
		});

		it.each([
			['the own message', () => newMessageFrom(user)],
			['a silent message', () => newMessageFrom(otherUser, { silent: true })],
			['a shadowed message', () => newMessageFrom(otherUser, { shadowed: true })],
			['a muted user', () => newMessageFrom({ id: 'muted-user' })],
			[
				'a thread-only reply',
				() => newMessageFrom(otherUser, { parent_id: 'parent', show_in_channel: false }),
			],
		])('keeps the flag for %s', (_, makeEvent) => {
			seedOwnRow({ soft_unread: true });

			channel._handleChannelEvent(makeEvent());

			expect(channel.state.softUnread).to.equal(true);
		});

		it('keeps the flag in a muted channel', () => {
			seedOwnRow({ soft_unread: true });
			client.mutedChannels = [{ user, channel: { cid: channel.cid } }];

			channel._handleChannelEvent(newMessageFrom(otherUser));

			expect(channel.state.softUnread).to.equal(true);
		});
	});

	describe('notification.soft_unread_cleared', () => {
		it('clears the flag and keeps the count and the read position', () => {
			seedOwnRow({ soft_unread: true, unread_messages: 0 });

			channel._handleChannelEvent({
				type: 'notification.soft_unread_cleared',
				cid: channel.cid,
				channel_id: channel.id,
				channel_type: channel.type,
				created_at: convertDateToTimestamp(),
				total_unread_count: 0,
				unread_channels: 0,
			});

			expect(channel.state.softUnread).to.equal(false);
			expect(channel.state.read[user.id]).to.deep.equal(ownRow({ soft_unread: false }));
		});
	});

	describe('_clearOwnSoftUnread', () => {
		it('clears the flag and reports it', () => {
			seedOwnRow({ soft_unread: true });

			expect(channel._clearOwnSoftUnread()).to.equal(true);
			expect(channel.state.softUnread).to.equal(false);
		});

		it('publishes nothing when the flag is off or there is no own row', () => {
			const listener = vi.fn();
			channel.state.subscribe(listener);
			listener.mockClear();

			expect(channel._clearOwnSoftUnread()).to.equal(false);
			seedOwnRow();
			listener.mockClear();
			expect(channel._clearOwnSoftUnread()).to.equal(false);

			expect(listener).not.toHaveBeenCalled();
		});
	});
});
