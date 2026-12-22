import { describe, expect, it, beforeEach, afterEach, vi, MockInstance } from 'vitest';
import {
  AbstractOfflineDB,
  APIError,
  ChannelManager,
  StreamChat,
  Event,
  EventPayload,
  Channel,
  ChannelMemberResponse,
  ChannelResponse,
  ChannelStateResponseFields,
  LocalMessage,
  MessageResponse,
  OfflineDBSyncManager,
  OfflineError,
  PendingTask,
  ReadStateResponse,
  StableWSConnection,
} from '../../../src';
import type { ChannelOwnCapability } from '../../../src';
import { chatLoggerSystem } from '../../../src/logger';
import { QUEUEABLE_OPERATIONS } from '../../../src/offline-support/queueableOperations';

import { generateChannel } from '../test-utils/generateChannel';
import { generateReadResponse } from '../test-utils/generateReadResponse';
import { generatePendingTask } from '../test-utils/generatePendingTask';
import { getClientWithUser } from '../test-utils/getClient';
import * as utils from '../../../src/utils';
import { AxiosError, CanceledError } from 'axios';
import { MockOfflineDB } from './MockOfflineDB';
import { nsToDate, nsToMs } from '../../../src/utils/time';
import { convertDateToTimestamp } from '../test-utils/time';

describe('OfflineSupportApi', () => {
  let client: StreamChat;
  let channelManager: ChannelManager;

  beforeEach(async () => {
    client = await getClientWithUser();
    channelManager = client.channelManager;
    channelManager.registerSubscriptions();
  });

  afterEach(() => {
    vi.resetAllMocks();
  });

  describe('instantiation and initialization', () => {
    it('should properly set the offline db and get initial state', async () => {
      expect(client.offlineDb).toBeUndefined();
      client.setOfflineDBApi(new MockOfflineDB({ client }));
      expect(client.offlineDb).toBeDefined();
      const { initialized, userId } = client.offlineDb!.state.getLatestValue() ?? {};
      expect(initialized).toBe(false);
      expect(userId).toBe(client.userId);
    });

    it('should not set client.offlineDb if it has already been set', async () => {
      const firstInstance = new MockOfflineDB({ client });
      const secondInstance = new MockOfflineDB({ client });

      client.setOfflineDBApi(firstInstance);
      client.setOfflineDBApi(secondInstance);

      expect(client.offlineDb).toBe(firstInstance);
      expect(client.offlineDb).not.toBe(secondInstance);
    });

    it('should properly initialize the offline db', async () => {
      client.setOfflineDBApi(new MockOfflineDB({ client }));
      const initializeDBSpy = vi
        .spyOn(client.offlineDb!, 'initializeDB')
        .mockResolvedValue(true);
      const initSyncManagerSpy = vi.spyOn(client.offlineDb?.syncManager!, 'init');
      await client.offlineDb!.init(client.userId as unknown as string);

      expect(initializeDBSpy).toHaveBeenCalledOnce();
      expect(initSyncManagerSpy).toHaveBeenCalledOnce();

      const { initialized, userId } = client.offlineDb?.state.getLatestValue() ?? {};

      expect(initialized).toBe(true);
      expect(userId).toBe(client.userId);
    });

    it('should handle offlineDb.initializeDB failing', async () => {
      client.setOfflineDBApi(new MockOfflineDB({ client }));
      const initializeDBSpy = vi
        .spyOn(client.offlineDb!, 'initializeDB')
        .mockResolvedValue(false);
      const initSyncManagerSpy = vi.spyOn(client.offlineDb?.syncManager!, 'init');
      await client.offlineDb!.init(client.userId as unknown as string);

      expect(initializeDBSpy).toHaveBeenCalledOnce();
      expect(initSyncManagerSpy).not.toHaveBeenCalled();

      const { initialized, userId } = client.offlineDb?.state.getLatestValue() ?? {};

      expect(initialized).toBe(false);
      expect(userId).toBe(client.userId);
    });

    it('should gracefully handle the state on exceptions during initialization', async () => {
      client.setOfflineDBApi(new MockOfflineDB({ client }));
      const initializeDBSpy = vi
        .spyOn(client.offlineDb!, 'initializeDB')
        .mockResolvedValue(true);
      const initSyncManagerSpy = vi
        .spyOn(client.offlineDb?.syncManager!, 'init')
        .mockRejectedValue(new Error('Sync manager init failed.'));
      await client.offlineDb!.init(client.userId as unknown as string);

      expect(initializeDBSpy).toHaveBeenCalledOnce();
      expect(initSyncManagerSpy).toHaveBeenCalledOnce();

      const { initialized, userId } = client.offlineDb?.state.getLatestValue() ?? {};

      expect(initialized).toBe(false);
      expect(userId).toBe(undefined);
    });

    it('should not initialize again if already initialized with the same user ID', async () => {
      client.setOfflineDBApi(new MockOfflineDB({ client }));
      const initializeDBSpy = vi
        .spyOn(client.offlineDb!, 'initializeDB')
        .mockResolvedValue(true);
      const initSyncManagerSpy = vi.spyOn(client.offlineDb?.syncManager!, 'init');
      await client.offlineDb!.init(client.userId as unknown as string);
      await client.offlineDb!.init(client.userId as unknown as string);
      await client.offlineDb!.init(client.userId as unknown as string);

      expect(initializeDBSpy).toHaveBeenCalledOnce();
      expect(initSyncManagerSpy).toHaveBeenCalledOnce();

      const { initialized, userId } = client.offlineDb?.state.getLatestValue() ?? {};

      expect(initialized).toBe(true);
      expect(userId).toBe(client.userId);
    });

    it('should reinitialize if the userId changes', async () => {
      client.setOfflineDBApi(new MockOfflineDB({ client }));
      const initializeDBSpy = vi
        .spyOn(client.offlineDb!, 'initializeDB')
        .mockResolvedValue(true);
      const initSyncManagerSpy = vi.spyOn(client.offlineDb?.syncManager!, 'init');
      await client.offlineDb!.init(client.userId as unknown as string);
      await client.offlineDb!.init('user123');

      expect(initializeDBSpy).toHaveBeenCalledTimes(2);
      expect(initSyncManagerSpy).toHaveBeenCalledTimes(2);

      const { initialized, userId } = client.offlineDb?.state.getLatestValue() ?? {};

      expect(initialized).toBe(true);
      expect(userId).toBe('user123');
    });

    describe('offlineDb.shouldInitialize', () => {
      beforeEach(() => {
        client.setOfflineDBApi(new MockOfflineDB({ client }));
      });

      afterEach(() => {
        vi.resetAllMocks();
      });

      it('returns true when userId matches and initialized is true', () => {
        client.offlineDb!.state.partialNext({ userId: 'user123', initialized: true });

        expect(client.offlineDb!.shouldInitialize('user123')).toBe(true);
      });

      it('returns false when userId matches but initialized is false', () => {
        client.offlineDb!.state.partialNext({ userId: 'user123', initialized: false });

        expect(client.offlineDb!.shouldInitialize('user123')).toBe(false);
      });

      it('returns false when userId does not match even if initialized is true', () => {
        client.offlineDb!.state.partialNext({ userId: 'userABC', initialized: true });

        expect(client.offlineDb!.shouldInitialize('user123')).toBe(false);
      });

      it('returns false when userId does not match and initialized is false', () => {
        client.offlineDb!.state.partialNext({ userId: 'userABC', initialized: false });

        expect(client.offlineDb!.shouldInitialize('user123')).toBe(false);
      });
    });
  });

  describe('sync event replay policy', () => {
    const CID = 'messaging:1';

    const setupSync = ({
      syncMaxEventCount,
      eventCount,
    }: {
      syncMaxEventCount?: number;
      eventCount: number;
    }) => {
      const offlineDb = new MockOfflineDB({ client, syncMaxEventCount });
      offlineDb.getAllChannelCids.mockResolvedValue([CID]);
      // Recent lastSyncedAt => within the 30 day window => enters the /sync branch.
      offlineDb.getLastSyncedAt.mockResolvedValue(new Date().toISOString());
      offlineDb.executeSqlBatch.mockResolvedValue(undefined);
      offlineDb.upsertUserSyncStatus.mockResolvedValue(undefined);

      const events = Array.from(
        { length: eventCount },
        () => ({ type: 'message.new', cid: CID }) as Event,
      );
      const syncSpy = vi
        .spyOn(client, 'sync')
        .mockResolvedValue({ events } as unknown as Awaited<
          ReturnType<StreamChat['sync']>
        >);
      // handleEvent returns a query so the under-limit path reaches executeSqlBatch.
      const handleEventSpy = vi
        .spyOn(offlineDb, 'handleEvent')
        .mockResolvedValue([{ sql: 'MOCK_QUERY', args: [] }]);

      return { offlineDb, syncSpy, handleEventSpy };
    };

    // sync() is private; drive it directly for a focused unit test.
    const runSync = (offlineDb: MockOfflineDB) =>
      (offlineDb.syncManager as unknown as { sync: () => Promise<void> }).sync();

    it('leaves the sync manager syncMaxEventCount undefined (no limit) when not provided', () => {
      const offlineDb = new MockOfflineDB({ client });
      expect(offlineDb.syncManager.syncMaxEventCount).toBeUndefined();
    });

    it('replays every event when no limit is set, even for a large payload', async () => {
      const { offlineDb, handleEventSpy } = setupSync({ eventCount: 500 });

      await runSync(offlineDb);

      expect(handleEventSpy).toHaveBeenCalledTimes(500);
      expect(offlineDb.executeSqlBatch).toHaveBeenCalledOnce();
      expect(offlineDb.upsertUserSyncStatus).toHaveBeenCalledOnce();
      expect(offlineDb.resetDB).not.toHaveBeenCalled();
    });

    it('treats a non-positive limit as no limit (still replays)', async () => {
      const { offlineDb, handleEventSpy } = setupSync({
        syncMaxEventCount: 0,
        eventCount: 5,
      });

      await runSync(offlineDb);

      expect(handleEventSpy).toHaveBeenCalledTimes(5);
      expect(offlineDb.executeSqlBatch).toHaveBeenCalledOnce();
    });

    it('replays events into the DB when the payload is at or below the limit', async () => {
      const { offlineDb, handleEventSpy } = setupSync({
        syncMaxEventCount: 3,
        eventCount: 3,
      });

      await runSync(offlineDb);

      expect(handleEventSpy).toHaveBeenCalledTimes(3);
      expect(offlineDb.executeSqlBatch).toHaveBeenCalledOnce();
      // Timestamp is still advanced, and the DB is not reset.
      expect(offlineDb.upsertUserSyncStatus).toHaveBeenCalledOnce();
      expect(offlineDb.resetDB).not.toHaveBeenCalled();
    });

    it('skips event replay when the payload exceeds the limit but still advances the timestamp', async () => {
      const { offlineDb, handleEventSpy } = setupSync({
        syncMaxEventCount: 3,
        eventCount: 4,
      });

      await runSync(offlineDb);

      // Replay is skipped entirely: no per-event handling, no batch write.
      expect(handleEventSpy).not.toHaveBeenCalled();
      expect(offlineDb.executeSqlBatch).not.toHaveBeenCalled();
      // The last-sync timestamp is still advanced so the same oversized payload
      // is not re-fetched and skipped on every subsequent sync.
      expect(offlineDb.upsertUserSyncStatus).toHaveBeenCalledOnce();
      // Skipping is NOT a reset — inactive channels wait for a future query.
      expect(offlineDb.resetDB).not.toHaveBeenCalled();
    });
  });

  describe('queries and query utilities', () => {
    let offlineDb: MockOfflineDB;

    beforeEach(async () => {
      offlineDb = new MockOfflineDB({ client });
      vi.spyOn(offlineDb!, 'initializeDB').mockResolvedValue(true);
      // Socket down on purpose. `OfflineDBSyncManager.init` syncs and replays pending tasks straight
      // away when the user is connected *and* the socket is up, and these tests are about queueing
      // tasks rather than about that sync — the mock DB is not set up to serve it. Previously the
      // socket happened to be down because `getClientWithUser` left it that way; now that the helper
      // marks a connected client's socket up, a test that wants it down has to say so.
      client.wsConnection._setStatus({ isHealthy: false });
      await offlineDb.init(client.userId as unknown as string);
    });

    afterEach(() => {
      vi.resetAllMocks();
    });

    it('calls runDetached when initialized is true', async () => {
      const queryCallback = vi.fn().mockResolvedValue('result');
      const runDetachedSpy = vi.spyOn(utils, 'runDetached');

      offlineDb.executeQuerySafely(queryCallback, { method: 'testMethod' });

      expect(queryCallback).toHaveBeenCalledWith(offlineDb);
      expect(runDetachedSpy).toHaveBeenCalledTimes(1);
      expect(runDetachedSpy).toHaveBeenCalledWith(expect.any(Promise), {
        context: 'OfflineDB(testMethod)',
      });
    });

    it('does not call runDetached when initialized is false', async () => {
      const queryCallback = vi.fn().mockResolvedValue('result');
      const runDetachedSpy = vi.spyOn(utils, 'runDetached');

      offlineDb.state.partialNext({ initialized: false });

      offlineDb.executeQuerySafely(queryCallback, { method: 'testMethod' });

      expect(queryCallback).not.toHaveBeenCalled();
      expect(runDetachedSpy).not.toHaveBeenCalled();
    });

    describe('queriesWithChannelGuard', () => {
      let createQueries: ReturnType<typeof vi.fn>;

      beforeEach(() => {
        createQueries = vi.fn(async () => [{ sql: 'MOCK_QUERY', args: [] }]);
      });

      /**
       * The guard is LAZY: it attempts the write first and only repairs the channel row when that
       * attempt fails. So a `createQueries` that fails when asked to EXECUTE and succeeds when only
       * building queries is what a foreign-key violation looks like from the guard's point of view,
       * and it is what makes the guard engage at all.
       */
      const failsOnExecute = () =>
        vi.fn(async (shouldExecute?: boolean) => {
          if (shouldExecute) throw new Error('FOREIGN KEY constraint failed');
          return [{ sql: 'MOCK_QUERY', args: [] }];
        });

      it('returns createQueries result when no cid is present', async () => {
        const event: Event = { type: 'message.new' };
        const result = await offlineDb.queriesWithChannelGuard({ event }, createQueries);

        expect(createQueries).toHaveBeenCalledWith(true);
        expect(result).toEqual([{ sql: 'MOCK_QUERY', args: [] }]);
      });

      it('upserts channel data when channel does not exist and channel data is present in the event', async () => {
        const event: Event = {
          type: 'message.new',
          cid: 'channel:123',
          channel: { id: '123', type: 'messaging' } as any,
        };

        createQueries = failsOnExecute();
        offlineDb.channelExists.mockResolvedValue(false);
        offlineDb.upsertChannelData.mockResolvedValue([{ sql: 'UPSERT', args: [] }]);
        const clientChannelSpy = vi.spyOn(client.channelManager, 'get');

        const result = await offlineDb.queriesWithChannelGuard({ event }, createQueries);

        expect(offlineDb.channelExists).toHaveBeenCalledWith({ cid: 'channel:123' });
        expect(offlineDb.upsertChannelData).toHaveBeenCalledWith({
          channel: event.channel,
          execute: false,
        });
        expect(clientChannelSpy).not.toHaveBeenCalled();
        expect(offlineDb.executeSqlBatch).toHaveBeenCalledWith([
          { sql: 'UPSERT', args: [] },
          { sql: 'MOCK_QUERY', args: [] },
        ]);
        expect(result).toEqual([
          { sql: 'UPSERT', args: [] },
          { sql: 'MOCK_QUERY', args: [] },
        ]);
      });

      it('does not store a channel for an event about one that is not loaded', async () => {
        const event: Event = {
          type: 'message.new',
          cid: 'messaging:unknown',
          channel_type: 'messaging',
          channel_id: 'unknown',
        };
        createQueries = failsOnExecute();
        offlineDb.channelExists.mockResolvedValue(false);

        await offlineDb.queriesWithChannelGuard({ event }, createQueries);

        expect(client.channelManager.get('messaging:unknown')).toBeUndefined();
      });

      it('reads the stored channel when channel data is not present in event', async () => {
        const mockChannelData = { id: '123', type: 'messaging' };
        const mockChannel = {
          initialized: true,
          pendingDisposal: false,
          data: mockChannelData,
        };

        const clientChannelSpy = vi
          .spyOn(client.channelManager, 'get')
          .mockReturnValue(mockChannel as unknown as Channel);

        const event: Event = {
          type: 'message.new',
          cid: 'channel:123',
          channel_type: 'messaging',
          channel_id: '123',
        };

        createQueries = failsOnExecute();
        offlineDb.channelExists.mockResolvedValue(false);
        offlineDb.upsertChannelData.mockResolvedValue([{ sql: 'UPSERT', args: [] }]);

        const result = await offlineDb.queriesWithChannelGuard({ event }, createQueries);

        expect(clientChannelSpy).toHaveBeenCalledWith('messaging:123');
        expect(offlineDb.upsertChannelData).toHaveBeenCalledWith({
          channel: mockChannelData,
          execute: false,
        });
        expect(offlineDb.executeSqlBatch).toHaveBeenCalledWith([
          { sql: 'UPSERT', args: [] },
          { sql: 'MOCK_QUERY', args: [] },
        ]);
        expect(result).toEqual([
          { sql: 'UPSERT', args: [] },
          { sql: 'MOCK_QUERY', args: [] },
        ]);
      });

      it('returns empty array and logs warning when channel data is missing', async () => {
        const event: Event = {
          type: 'message.new',
          cid: 'channel:123',
          channel_type: 'messaging',
          channel_id: '123',
        };

        createQueries = failsOnExecute();
        offlineDb.channelExists.mockResolvedValue(false);

        const sinkSpy = vi.fn();
        chatLoggerSystem.configureLoggers({
          default: { sink: sinkSpy, level: 'trace' },
        });

        const result = await offlineDb.queriesWithChannelGuard({ event }, createQueries);

        expect(sinkSpy).toHaveBeenCalledWith(
          'warn',
          expect.stringContaining(
            'Received a "message.new" event for a non-initialized channel that is not in the database. Skipping the event.',
          ),
          { event },
        );
        expect(result).toEqual([]);

        chatLoggerSystem.restoreDefaults();
      });

      it('returns createQueries result directly when channel exists and forceUpdate is false', async () => {
        const event: Event = {
          type: 'message.new',
          cid: 'channel:123',
        };

        offlineDb.channelExists.mockResolvedValue(true);

        const result = await offlineDb.queriesWithChannelGuard({ event }, createQueries);

        // The point of the lazy guard: on the overwhelmingly common path the existence probe — a
        // native round-trip costing a meaningful fraction of the write itself — is never issued.
        expect(offlineDb.channelExists).not.toHaveBeenCalled();
        expect(createQueries).toHaveBeenCalledWith(true);
        expect(result).toEqual([{ sql: 'MOCK_QUERY', args: [] }]);
      });

      it('rethrows a write failure that is not a missing channel row, without retrying', async () => {
        const event: Event = {
          type: 'message.new',
          cid: 'channel:123',
          channel: { id: '123', type: 'messaging' } as any,
        };

        createQueries = failsOnExecute();
        // The channel row is there, so the failure is genuine and repairing nothing would help.
        offlineDb.channelExists.mockResolvedValue(true);

        await expect(
          offlineDb.queriesWithChannelGuard({ event }, createQueries),
        ).rejects.toThrow('FOREIGN KEY constraint failed');
        expect(offlineDb.upsertChannelData).not.toHaveBeenCalled();
        // Exactly one attempt: a broken statement must not be run twice.
        expect(createQueries).toHaveBeenCalledTimes(1);
      });

      it('does not execute queries when execute is false', async () => {
        const event: Event = {
          type: 'message.new',
          cid: 'channel:123',
          channel: { id: '123', type: 'messaging' } as any,
        };

        offlineDb.channelExists.mockResolvedValue(false);
        offlineDb.upsertChannelData.mockResolvedValue([{ sql: 'UPSERT', args: [] }]);

        const result = await offlineDb.queriesWithChannelGuard(
          { event, execute: false },
          createQueries,
        );

        expect(offlineDb.executeSqlBatch).not.toHaveBeenCalled();
        expect(result).toEqual([
          { sql: 'UPSERT', args: [] },
          { sql: 'MOCK_QUERY', args: [] },
        ]);
      });

      it('should reject if channelExists throws', async () => {
        createQueries = failsOnExecute();
        offlineDb.channelExists.mockRejectedValue(new Error('DB failure'));
        const event: Event = {
          type: 'message.new',
          cid: 'channel:123',
          channel_type: 'messaging',
          channel_id: '123',
        };

        await expect(
          offlineDb.queriesWithChannelGuard({ event }, createQueries),
        ).rejects.toThrow('DB failure');
      });

      it('should reject if upsertChannelData throws when channelExists returns false', async () => {
        createQueries = failsOnExecute();
        offlineDb.channelExists.mockResolvedValue(false);
        offlineDb.upsertChannelData.mockRejectedValue(new Error('Upsert failed'));

        const event: Event = {
          type: 'message.new',
          cid: 'channel:123',
          channel_type: 'messaging',
          channel_id: '123',
        };

        const mockChannelData = { id: '123', type: 'messaging' };
        const mockChannel = {
          initialized: true,
          pendingDisposal: false,
          data: mockChannelData,
        };

        vi.spyOn(client.channelManager, 'get').mockReturnValue(
          mockChannel as unknown as Channel,
        );

        await expect(
          offlineDb.queriesWithChannelGuard({ event }, createQueries),
        ).rejects.toThrow('Upsert failed');
      });

      it('should reject if createQueries throws', async () => {
        offlineDb.channelExists.mockResolvedValue(true);
        createQueries.mockRejectedValue(new Error('Query generation failed'));

        const event: Event = {
          type: 'message.new',
          cid: 'messaging:123',
          channel_type: 'messaging',
          channel_id: '123',
        };

        await expect(
          offlineDb.queriesWithChannelGuard({ event }, createQueries),
        ).rejects.toThrow('Query generation failed');
      });
    });

    describe('ws event handlers', () => {
      const baseEvent: Event = {
        type: 'message.new',
        cid: 'messaging:channel123',
        message: {
          id: 'msg-1',
          text: 'Hello!',
        } as unknown as MessageResponse,
        user: { id: 'user-b' },
      };
      let queriesWithChannelGuardSpy: MockInstance<
        typeof offlineDb.queriesWithChannelGuard
      >;
      let channelResponse: ChannelStateResponseFields;
      let readResponse: ReadStateResponse;

      beforeEach(() => {
        queriesWithChannelGuardSpy = vi.spyOn(offlineDb, 'queriesWithChannelGuard');
        vi.spyOn(offlineDb, 'channelExists').mockResolvedValue(true);
        readResponse = generateReadResponse({
          user: { ...client.user, blocked_user_ids: [] },
        });
        channelResponse = generateChannel({
          channel: { id: 'channel123', type: 'messaging' },
          read: [readResponse],
        } as ChannelStateResponseFields);
        client.hydrateChannels([channelResponse]);

        // to make sure queriesWithChannelGuard always passes
        offlineDb.channelExists.mockResolvedValue(true);
      });

      afterEach(() => {
        vi.resetAllMocks();
      });
      describe('handleNewMessage', () => {
        const mockUpsertMessagesQueries = [
          'INSERT INTO messages',
          'INSERT INTO messages',
        ];
        const mockUpsertReadsQueries = ['INSERT INTO reads', 'DELETE * FROM reads'];
        const mockQueries = [...mockUpsertMessagesQueries, ...mockUpsertReadsQueries];

        beforeEach(() => {
          offlineDb.upsertMessages.mockResolvedValue(mockUpsertMessagesQueries);
          offlineDb.upsertReads.mockResolvedValue(mockUpsertReadsQueries);
        });

        it('should return empty array if message is missing', async () => {
          const result = await offlineDb.handleNewMessage({
            event: { ...baseEvent, message: undefined },
          });
          expect(result).toEqual([]);
          expect(queriesWithChannelGuardSpy).not.toHaveBeenCalled();
        });

        it('should return empty array if message is a thread reply and not shown in channel', async () => {
          const result = await offlineDb.handleNewMessage({
            event: {
              ...baseEvent,
              message: {
                ...baseEvent.message!,
                parent_id: 'msg-parent',
                show_in_channel: false,
              },
            },
          });
          expect(result).toEqual([]);
          expect(queriesWithChannelGuardSpy).not.toHaveBeenCalled();
        });

        it('should call all queries and executeSqlBatch when execute is true', async () => {
          const result = await offlineDb.handleNewMessage({
            event: baseEvent,
            execute: true,
          });

          expect(offlineDb.upsertMessages).toHaveBeenCalledWith({
            execute: false,
            messages: [baseEvent.message],
          });
          expect(offlineDb.upsertReads).toHaveBeenCalledWith({
            cid: baseEvent.cid,
            execute: false,
            reads: [readResponse],
          });
          expect(offlineDb.executeSqlBatch).toHaveBeenCalledWith(mockQueries);
          expect(queriesWithChannelGuardSpy).toHaveBeenCalledWith(
            { event: baseEvent, execute: true },
            expect.any(Function),
          );
          expect(result).toEqual(mockQueries);
        });

        it('should not call upsertReads when the channel has read events disabled', async () => {
          const noReadEventsResponse = generateChannel({
            channel: { id: 'no-read-events', own_capabilities: [], type: 'messaging' },
            read: [generateReadResponse({ user: client.user })],
          } as ChannelAPIResponse);
          client.hydrateChannels([noReadEventsResponse]);

          const result = await offlineDb.handleNewMessage({
            event: { ...baseEvent, cid: noReadEventsResponse.channel.cid },
            execute: false,
          });

          expect(offlineDb.upsertMessages).toHaveBeenCalled();
          expect(offlineDb.upsertReads).not.toHaveBeenCalled();
          expect(result).toEqual(mockUpsertMessagesQueries);
        });

        it('should not call upsertReads for a non-member: read events on but no mark-read', async () => {
          const nonMemberResponse = generateChannel({
            channel: {
              id: 'non-member',
              own_capabilities: ['read-events'],
              type: 'messaging',
            },
            read: [generateReadResponse({ user: client.user })],
          } as unknown as ChannelAPIResponse);
          client.hydrateChannels([nonMemberResponse]);

          const result = await offlineDb.handleNewMessage({
            event: { ...baseEvent, cid: nonMemberResponse.channel.cid },
            execute: false,
          });

          expect(offlineDb.upsertMessages).toHaveBeenCalled();
          expect(offlineDb.upsertReads).not.toHaveBeenCalled();
          expect(result).toEqual(mockUpsertMessagesQueries);
        });

        it('should call upsertReads for a read-events-disabled channel when localUnreadCountEnabled is on', async () => {
          client.config.setConfig('channel', {
            readEvents: { localUnreadCountEnabled: true },
          });
          // No `read` for the channel on purpose: the server omits it for read-events-disabled
          // channels, so the own-read row is absent and the persist must fall back gracefully.
          const localUnreadResponse = generateChannel({
            channel: { id: 'local-unread', own_capabilities: [], type: 'messaging' },
          } as unknown as ChannelAPIResponse);
          client.hydrateChannels([localUnreadResponse]);

          const result = await offlineDb.handleNewMessage({
            event: { ...baseEvent, cid: localUnreadResponse.channel.cid },
            execute: false,
          });

          expect(offlineDb.upsertMessages).toHaveBeenCalled();
          expect(offlineDb.upsertReads).toHaveBeenCalledWith(
            expect.objectContaining({
              cid: localUnreadResponse.channel.cid,
              reads: expect.arrayContaining([
                expect.objectContaining({
                  unread_messages: expect.any(Number),
                  user: { ...client.user, blocked_user_ids: [] },
                }),
              ]),
            }),
          );
          expect(result).toEqual(mockQueries);
        });

        it('stores the soft unread flag the channel holds after handling the message', async () => {
          const channel = client.channelManager.get(baseEvent.cid as string) as Channel;
          channel._handleChannelEvent({
            cid: baseEvent.cid,
            soft_unread: true,
            type: 'notification.mark_unread',
            unread_messages: 0,
            user: client.user,
          } as Event);

          await offlineDb.handleNewMessage({ event: baseEvent, execute: false });
          expect(offlineDb.upsertReads).toHaveBeenLastCalledWith(
            expect.objectContaining({
              reads: [expect.objectContaining({ soft_unread: true })],
            }),
          );

          // A message counted for the user drops the flag in the channel before the DB write runs.
          const newMessageEvent = {
            ...baseEvent,
            message: {
              ...baseEvent.message,
              created_at: convertDateToTimestamp('2030-01-01T00:00:00Z'),
              user: baseEvent.user,
            },
            type: 'message.new',
          } as Event;
          channel._handleChannelEvent(newMessageEvent);
          expect(channel.state.softUnread).toBe(false);

          await offlineDb.handleNewMessage({
            event: newMessageEvent as EventPayload<'message.new'>,
            execute: false,
          });
          expect(offlineDb.upsertReads).toHaveBeenLastCalledWith(
            expect.objectContaining({
              reads: [
                expect.objectContaining({ soft_unread: false, unread_messages: 1 }),
              ],
            }),
          );
        });

        it('should not call upsertReads if event.user is the same as client user', async () => {
          const eventWithSameUser = { ...baseEvent, user: client.user };

          const result = await offlineDb.handleNewMessage({
            event: eventWithSameUser,
            execute: false,
          });

          expect(offlineDb.upsertMessages).toHaveBeenCalled();
          expect(offlineDb.upsertReads).not.toHaveBeenCalled();
          expect(offlineDb.executeSqlBatch).not.toHaveBeenCalled();
          expect(queriesWithChannelGuardSpy).toHaveBeenCalledWith(
            { event: eventWithSameUser, execute: false },
            expect.any(Function),
          );
          expect(result).toEqual(mockUpsertMessagesQueries);
        });

        it('should not call upsertReads event.cid does not exist in the channel store', async () => {
          const eventWithDifferentCid = { ...baseEvent, cid: 'channel321' };

          const result = await offlineDb.handleNewMessage({
            event: eventWithDifferentCid,
            execute: false,
          });

          expect(offlineDb.upsertMessages).toHaveBeenCalled();
          expect(offlineDb.upsertReads).not.toHaveBeenCalled();
          expect(offlineDb.executeSqlBatch).not.toHaveBeenCalled();
          expect(queriesWithChannelGuardSpy).toHaveBeenCalledWith(
            { event: eventWithDifferentCid, execute: false },
            expect.any(Function),
          );
          expect(result).toEqual(mockUpsertMessagesQueries);
        });

        it('writes the channel row and retries when the first write misses the channel', async () => {
          const event = {
            ...baseEvent,
            channel_type: 'messaging',
            channel_id: 'channel123',
          } as Event;
          const channelQueries = ['INSERT INTO channels'];
          offlineDb.channelExists.mockResolvedValue(false);
          offlineDb.upsertChannelData.mockResolvedValue(channelQueries);
          offlineDb.executeSqlBatch
            .mockRejectedValueOnce(new Error('FOREIGN KEY constraint failed'))
            .mockResolvedValue(undefined);

          const result = await offlineDb.handleNewMessage({ event, execute: true });

          expect(offlineDb.executeSqlBatch).toHaveBeenCalledTimes(2);
          expect(offlineDb.executeSqlBatch).toHaveBeenNthCalledWith(1, mockQueries);
          expect(offlineDb.executeSqlBatch).toHaveBeenNthCalledWith(2, [
            ...channelQueries,
            ...mockQueries,
          ]);
          expect(result).toEqual([...channelQueries, ...mockQueries]);
        });

        it('should not call executeSqlBatch if execute is false', async () => {
          const result = await offlineDb.handleNewMessage({
            event: baseEvent,
            execute: false,
          });

          expect(offlineDb.executeSqlBatch).not.toHaveBeenCalled();
          expect(queriesWithChannelGuardSpy).toHaveBeenCalledWith(
            { event: baseEvent, execute: false },
            expect.any(Function),
          );
          expect(result).toEqual(mockQueries);
        });

        it('should propagate error if upsertMessages throws', async () => {
          offlineDb.upsertMessages.mockRejectedValue(
            new Error('Upserting messages has failed'),
          );

          await expect(offlineDb.handleNewMessage({ event: baseEvent })).rejects.toThrow(
            'Upserting messages has failed',
          );
          expect(queriesWithChannelGuardSpy).toHaveBeenCalledWith(
            { event: baseEvent, execute: true },
            expect.any(Function),
          );
        });

        it('should propagate error if queriesWithChannelGuard throws', async () => {
          queriesWithChannelGuardSpy.mockRejectedValue(new Error('guard failed'));

          await expect(offlineDb.handleNewMessage({ event: baseEvent })).rejects.toThrow(
            'guard failed',
          );
          expect(queriesWithChannelGuardSpy).toHaveBeenCalledWith(
            { event: baseEvent, execute: true },
            expect.any(Function),
          );
        });
      });

      describe('handleDeleteMessage', () => {
        const deletedEvent: Event = {
          ...baseEvent,
          type: 'message.deleted',
        };

        beforeEach(() => {
          vi.clearAllMocks();

          offlineDb.softDeleteMessage.mockResolvedValue([['DELETE soft']]);
          offlineDb.hardDeleteMessage.mockResolvedValue([['DELETE hard']]);
        });

        afterEach(() => {
          vi.resetAllMocks();
        });

        it('soft deletes a message by default and executes SQL batch', async () => {
          const result = await offlineDb.handleDeleteMessage({ event: deletedEvent });

          expect(offlineDb.softDeleteMessage).toHaveBeenCalledWith({
            id: deletedEvent.message?.id,
            execute: true,
          });
          expect(offlineDb.hardDeleteMessage).not.toHaveBeenCalled();
          expect(result).toEqual([['DELETE soft']]);
          expect(queriesWithChannelGuardSpy).toHaveBeenCalledWith(
            { event: deletedEvent, execute: true },
            expect.any(Function),
          );
        });

        it('hard deletes a message when `hard_delete` is true', async () => {
          const eventWithHardDelete = { ...deletedEvent, hard_delete: true };
          const result = await offlineDb.handleDeleteMessage({
            event: eventWithHardDelete,
          });

          expect(offlineDb.hardDeleteMessage).toHaveBeenCalledWith({
            id: deletedEvent.message?.id,
            execute: true,
          });
          expect(offlineDb.softDeleteMessage).not.toHaveBeenCalled();
          expect(result).toEqual([['DELETE hard']]);
          expect(queriesWithChannelGuardSpy).toHaveBeenCalledWith(
            { event: eventWithHardDelete, execute: true },
            expect.any(Function),
          );
        });

        it('returns an empty array if no message is present on the event', async () => {
          const result = await offlineDb.handleDeleteMessage({
            event: { type: 'message.deleted' },
          });

          expect(result).toEqual([]);
          expect(offlineDb.softDeleteMessage).not.toHaveBeenCalled();
          expect(offlineDb.hardDeleteMessage).not.toHaveBeenCalled();
          expect(queriesWithChannelGuardSpy).not.toHaveBeenCalled();
        });

        it('does not execute the queries if execute is false', async () => {
          const result = await offlineDb.handleDeleteMessage({
            event: deletedEvent,
            execute: false,
          });

          expect(offlineDb.softDeleteMessage).toHaveBeenCalledWith({
            id: deletedEvent.message?.id,
            execute: false,
          });
          expect(result).toEqual([['DELETE soft']]);
          expect(queriesWithChannelGuardSpy).toHaveBeenCalledWith(
            { event: deletedEvent, execute: false },
            expect.any(Function),
          );
        });

        it('handles errors gracefully from softDeleteMessage', async () => {
          offlineDb.softDeleteMessage.mockRejectedValue(new Error('soft delete failed'));

          await expect(
            offlineDb.handleDeleteMessage({ event: deletedEvent }),
          ).rejects.toThrow('soft delete failed');
          expect(queriesWithChannelGuardSpy).toHaveBeenCalledWith(
            { event: deletedEvent, execute: true },
            expect.any(Function),
          );
        });

        it('handles errors gracefully from hardDeleteMessage', async () => {
          const eventWithHardDelete = { ...deletedEvent, hard_delete: true };
          offlineDb.hardDeleteMessage.mockRejectedValue(new Error('hard delete failed'));

          await expect(
            offlineDb.handleDeleteMessage({
              event: eventWithHardDelete,
            }),
          ).rejects.toThrow('hard delete failed');
          expect(queriesWithChannelGuardSpy).toHaveBeenCalledWith(
            { event: eventWithHardDelete, execute: true },
            expect.any(Function),
          );
        });
      });

      describe('handleRemoveMessage', () => {
        const messageId = 'message-123';

        beforeEach(() => {
          offlineDb.dropPendingTasks.mockResolvedValue([['DROP pending tasks']]);
          offlineDb.hardDeleteMessage.mockResolvedValue([['DELETE hard']]);
          offlineDb.executeSqlBatch.mockResolvedValue(undefined);
        });

        afterEach(() => {
          vi.resetAllMocks();
        });

        it('drops pending tasks and hard deletes the message, executing the queries', async () => {
          const result = await offlineDb.handleRemoveMessage({ messageId });

          expect(offlineDb.dropPendingTasks).toHaveBeenCalledWith({
            messageId,
            execute: false,
          });
          expect(offlineDb.hardDeleteMessage).toHaveBeenCalledWith({
            id: messageId,
            execute: false,
          });
          expect(offlineDb.executeSqlBatch).toHaveBeenCalledWith([
            ['DROP pending tasks'],
            ['DELETE hard'],
          ]);
          expect(result).toEqual([['DROP pending tasks'], ['DELETE hard']]);
        });

        it('returns queries without executing them when execute is false', async () => {
          const result = await offlineDb.handleRemoveMessage({
            messageId,
            execute: false,
          });

          expect(offlineDb.dropPendingTasks).toHaveBeenCalledWith({
            messageId,
            execute: false,
          });
          expect(offlineDb.hardDeleteMessage).toHaveBeenCalledWith({
            id: messageId,
            execute: false,
          });
          expect(offlineDb.executeSqlBatch).not.toHaveBeenCalled();
          expect(result).toEqual([['DROP pending tasks'], ['DELETE hard']]);
        });

        it('handles errors from dropPendingTasks gracefully', async () => {
          offlineDb.dropPendingTasks.mockRejectedValue(new Error('drop failed'));

          await expect(offlineDb.handleRemoveMessage({ messageId })).rejects.toThrow(
            'drop failed',
          );
        });

        it('handles errors from hardDeleteMessage gracefully', async () => {
          offlineDb.hardDeleteMessage.mockRejectedValue(new Error('hard delete failed'));

          await expect(offlineDb.handleRemoveMessage({ messageId })).rejects.toThrow(
            'hard delete failed',
          );
        });
      });

      describe('hardDeleteMessages', () => {
        beforeEach(() => {
          offlineDb.hardDeleteMessage.mockResolvedValue([['DELETE hard']]);
          offlineDb.executeSqlBatch.mockResolvedValue(undefined);
        });

        afterEach(() => {
          vi.resetAllMocks();
        });

        it('hard deletes every id and runs all queries as a single batch', async () => {
          const result = await offlineDb.hardDeleteMessages({ ids: ['a', 'b'] });

          expect(offlineDb.hardDeleteMessage).toHaveBeenCalledTimes(2);
          expect(offlineDb.hardDeleteMessage).toHaveBeenCalledWith({
            id: 'a',
            execute: false,
          });
          expect(offlineDb.hardDeleteMessage).toHaveBeenCalledWith({
            id: 'b',
            execute: false,
          });
          // Each id's queries are collected (execute:false) and flushed in one transaction.
          expect(offlineDb.executeSqlBatch).toHaveBeenCalledTimes(1);
          expect(offlineDb.executeSqlBatch).toHaveBeenCalledWith([
            ['DELETE hard'],
            ['DELETE hard'],
          ]);
          expect(result).toEqual([['DELETE hard'], ['DELETE hard']]);
        });

        it('returns the collected queries without executing them when execute is false', async () => {
          const result = await offlineDb.hardDeleteMessages({
            ids: ['a'],
            execute: false,
          });

          expect(offlineDb.hardDeleteMessage).toHaveBeenCalledWith({
            id: 'a',
            execute: false,
          });
          expect(offlineDb.executeSqlBatch).not.toHaveBeenCalled();
          expect(result).toEqual([['DELETE hard']]);
        });

        it('is a no-op for an empty id set (touches neither the delete nor the batch)', async () => {
          const result = await offlineDb.hardDeleteMessages({ ids: [] });

          expect(offlineDb.hardDeleteMessage).not.toHaveBeenCalled();
          expect(offlineDb.executeSqlBatch).not.toHaveBeenCalled();
          expect(result).toEqual([]);
        });
      });

      describe('upsertMessageWithChannelGuard', () => {
        beforeEach(() => {
          offlineDb.upsertMessages.mockResolvedValue([['UPSERT message']]);
          offlineDb.upsertChannelData.mockResolvedValue([['UPSERT channel']]);
          offlineDb.executeSqlBatch.mockResolvedValue(undefined);
        });

        afterEach(() => {
          vi.resetAllMocks();
        });

        const message = {
          cid: 'messaging:c1',
          id: 'm1',
          status: 'failed',
        } as LocalMessage;

        /** What a foreign-key violation looks like: the direct write fails, building queries does not. */
        const failWriteSucceedBuild = () => {
          offlineDb.upsertMessages.mockImplementation(
            async ({ execute }: { execute?: boolean }) => {
              if (execute) throw new Error('FOREIGN KEY constraint failed');
              return [['UPSERT message']];
            },
          );
        };

        it('writes the message directly, without probing for the channel row', async () => {
          const result = await offlineDb.upsertMessageWithChannelGuard({ message });

          // The lazy guard's whole point: no existence probe on the common path.
          expect(offlineDb.channelExists).not.toHaveBeenCalled();
          expect(offlineDb.upsertChannelData).not.toHaveBeenCalled();
          expect(offlineDb.upsertMessages).toHaveBeenCalledWith({
            messages: [message],
            execute: true,
          });
          expect(result).toEqual([['UPSERT message']]);
        });

        it('creates the missing channel row and retries, in one batch', async () => {
          failWriteSucceedBuild();
          offlineDb.channelExists.mockResolvedValue(false);
          client.channelManager.getOrCreateChannel(
            'messaging:c1',
            () =>
              ({
                data: { cid: 'messaging:c1' },
                initialized: true,
                pendingDisposal: false,
              }) as never,
          );

          const result = await offlineDb.upsertMessageWithChannelGuard({ message });

          // Ordering matters: the message insert would otherwise violate the foreign key again.
          expect(result).toEqual([['UPSERT channel'], ['UPSERT message']]);
          expect(offlineDb.executeSqlBatch).toHaveBeenCalledTimes(1);
        });

        it('rethrows a failure that is not a missing channel row, without retrying', async () => {
          failWriteSucceedBuild();
          offlineDb.channelExists.mockResolvedValue(true);

          await expect(
            offlineDb.upsertMessageWithChannelGuard({ message }),
          ).rejects.toThrow('FOREIGN KEY constraint failed');
          // A write that fails for some other reason must not be run a second time.
          expect(offlineDb.upsertChannelData).not.toHaveBeenCalled();
        });

        it('skips the write when there is no channel row and nothing to build one from', async () => {
          failWriteSucceedBuild();
          offlineDb.channelExists.mockResolvedValue(false);
          client.channelManager.removeChannel('messaging:c1');

          const result = await offlineDb.upsertMessageWithChannelGuard({ message });

          expect(offlineDb.upsertChannelData).not.toHaveBeenCalled();
          expect(offlineDb.executeSqlBatch).not.toHaveBeenCalled();
          expect(result).toEqual([]);
        });

        it('probes up front when execute is false, since there is no failure to catch', async () => {
          offlineDb.channelExists.mockResolvedValue(true);

          const result = await offlineDb.upsertMessageWithChannelGuard({
            message,
            execute: false,
          });

          expect(offlineDb.executeSqlBatch).not.toHaveBeenCalled();
          expect(result).toEqual([['UPSERT message']]);
        });

        it('skips a message with no cid rather than guessing a channel', async () => {
          const result = await offlineDb.upsertMessageWithChannelGuard({
            message: { id: 'm1', status: 'failed' } as LocalMessage,
          });

          expect(offlineDb.channelExists).not.toHaveBeenCalled();
          expect(offlineDb.upsertMessages).not.toHaveBeenCalled();
          expect(result).toEqual([]);
        });
      });

      describe('getFailedMessages', () => {
        afterEach(() => {
          vi.resetAllMocks();
        });

        it('returns only the locally failed messages of the channel', async () => {
          offlineDb.state.partialNext({ initialized: true, userId: 'user-1' });
          offlineDb.getChannels.mockResolvedValue([
            {
              messages: [
                {
                  id: 'sent',
                  status: 'received',
                  updated_at: convertDateToTimestamp(new Date().toISOString()),
                },
                {
                  id: 'unsent',
                  status: 'failed',
                  updated_at: convertDateToTimestamp(new Date().toISOString()),
                },
                // No status at all — a plain server message, which must not be mistaken for unsent.
                {
                  id: 'plain',
                  updated_at: convertDateToTimestamp(new Date().toISOString()),
                },
              ],
            },
          ]);

          const result = await offlineDb.getFailedMessages({ cid: 'messaging:c1' });

          expect(offlineDb.getChannels).toHaveBeenCalledWith({
            cids: ['messaging:c1'],
            userId: 'user-1',
          });
          expect(result.map((message) => message.id)).toEqual(['unsent']);
        });

        it('formats the rows it returns', async () => {
          offlineDb.state.partialNext({ initialized: true, userId: 'user-1' });
          offlineDb.getChannels.mockResolvedValue([
            {
              messages: [
                {
                  created_at: convertDateToTimestamp('2024-01-01T00:00:00.000Z'),
                  id: 'unsent',
                  status: 'failed',
                  updated_at: convertDateToTimestamp('2024-01-01T00:00:00.000Z'),
                },
              ],
            },
          ]);

          const [failed] = await offlineDb.getFailedMessages({ cid: 'messaging:c1' });

          // The paginator compares `updated_at` as a wire number, so a raw storable row cannot be re-ingested.
          expect(failed.created_at).toEqual(expect.any(Number));
          expect(failed.updated_at).toEqual(expect.any(Number));
        });

        it('returns nothing when the channel is not in the database', async () => {
          offlineDb.state.partialNext({ initialized: true, userId: 'user-1' });
          offlineDb.getChannels.mockResolvedValue([]);

          expect(await offlineDb.getFailedMessages({ cid: 'messaging:c1' })).toEqual([]);
        });

        it('does not query before the database is initialized', async () => {
          offlineDb.state.partialNext({ initialized: false, userId: 'user-1' });

          expect(await offlineDb.getFailedMessages({ cid: 'messaging:c1' })).toEqual([]);
          expect(offlineDb.getChannels).not.toHaveBeenCalled();
        });

        it('does not query without a user', async () => {
          offlineDb.state.partialNext({ initialized: true, userId: undefined });

          expect(await offlineDb.getFailedMessages({ cid: 'messaging:c1' })).toEqual([]);
          expect(offlineDb.getChannels).not.toHaveBeenCalled();
        });
      });

      describe('handleRead', () => {
        let readEvent: Event;

        beforeEach(() => {
          readEvent = {
            ...baseEvent,
            type: 'message.read',
            cid: 'channel-123',
            created_at: convertDateToTimestamp('2023-01-01T00:00:00Z'),
            user: { id: 'user-1', name: 'Alice' },
            last_read_message_id: 'msg-987',
            // The local receipt time, deliberately later than `created_at`: it must not be persisted.
            received_at: convertDateToTimestamp('2023-01-01T00:00:05Z'),
            unread_messages: 3,
          } as Event;
          offlineDb.upsertReads.mockResolvedValue([['UPSERT read']]);
        });

        afterEach(() => {
          vi.resetAllMocks();
        });

        it('inserts read with provided unreadMessages override and executes the batch', async () => {
          const result = await offlineDb.handleRead({
            event: readEvent,
            unreadMessages: 5,
          });

          expect(offlineDb.upsertReads).toHaveBeenCalledWith({
            cid: readEvent.cid,
            execute: true,
            reads: [
              {
                last_read: readEvent.created_at,
                last_read_message_id: readEvent.last_read_message_id,
                unread_messages: 5,
                user: readEvent.user,
              },
            ],
          });

          expect(queriesWithChannelGuardSpy).toHaveBeenCalledWith(
            { event: readEvent, execute: true },
            expect.any(Function),
          );
          expect(result).toEqual([['UPSERT read']]);
        });

        it('inserts read using event.unread_messages when no override is provided', async () => {
          const result = await offlineDb.handleRead({
            event: readEvent,
          });

          expect(offlineDb.upsertReads).toHaveBeenCalledWith({
            cid: readEvent.cid,
            execute: true,
            reads: [
              {
                last_read: readEvent.created_at,
                last_read_message_id: readEvent.last_read_message_id,
                unread_messages: readEvent.unread_messages,
                user: readEvent.user,
              },
            ],
          });

          expect(queriesWithChannelGuardSpy).toHaveBeenCalledWith(
            { event: readEvent, execute: true },
            expect.any(Function),
          );
          expect(result).toEqual([['UPSERT read']]);
        });

        it('skips execution if execute is false', async () => {
          const result = await offlineDb.handleRead({
            event: readEvent,
            execute: false,
          });

          expect(offlineDb.upsertReads).toHaveBeenCalledWith({
            cid: readEvent.cid,
            execute: false,
            reads: [
              {
                last_read: readEvent.created_at,
                last_read_message_id: readEvent.last_read_message_id,
                unread_messages: readEvent.unread_messages,
                user: readEvent.user,
              },
            ],
          });

          expect(queriesWithChannelGuardSpy).toHaveBeenCalledWith(
            { event: readEvent, execute: false },
            expect.any(Function),
          );
          expect(result).toEqual([['UPSERT read']]);
        });

        it('persists the server `last_read_at` for a mark-unread, not the receipt time', async () => {
          const lastReadAt = convertDateToTimestamp('2022-12-31T23:00:00Z');
          const markUnreadEvent = {
            ...readEvent,
            type: 'notification.mark_unread',
            last_read_at: lastReadAt,
          } as Event;

          await offlineDb.handleRead({ event: markUnreadEvent });

          expect(offlineDb.upsertReads).toHaveBeenCalledWith(
            expect.objectContaining({
              reads: [expect.objectContaining({ last_read: lastReadAt })],
            }),
          );
        });

        it('falls back to `received_at` when the event carries no server timestamp', async () => {
          const { created_at: _createdAt, ...eventWithoutCreatedAt } =
            readEvent as Event & {
              created_at?: number;
            };

          await offlineDb.handleRead({ event: eventWithoutCreatedAt as Event });

          expect(offlineDb.upsertReads).toHaveBeenCalledWith(
            expect.objectContaining({
              reads: [expect.objectContaining({ last_read: readEvent.received_at })],
            }),
          );
        });

        describe('soft unread flag', () => {
          const ownReadEvent = (type: string) =>
            ({
              ...readEvent,
              cid: baseEvent.cid,
              created_at: convertDateToTimestamp('2031-01-01T00:00:00Z'),
              last_read_at: convertDateToTimestamp('2031-01-01T00:00:00Z'),
              type,
              unread_messages: 1,
              user: client.user,
            }) as Event;

          beforeEach(() => {
            const channel = client.channelManager.get(baseEvent.cid as string) as Channel;
            channel._handleChannelEvent({
              cid: baseEvent.cid,
              created_at: convertDateToTimestamp('2030-01-01T00:00:00Z'),
              soft_unread: true,
              type: 'notification.mark_unread',
              unread_messages: 0,
              user: client.user,
            } as Event);
          });

          it.each([
            ['message.read', false],
            ['notification.mark_read', false],
            ['notification.mark_unread', false],
            ['message.read_locally', true],
          ])(
            'stores the flag the channel holds after %s: %s',
            async (type, softUnread) => {
              const channel = client.channelManager.get(
                baseEvent.cid as string,
              ) as Channel;
              const event = ownReadEvent(type);
              // The client hands an event to its channel before the offline DB.
              channel._handleChannelEvent(event);

              await offlineDb.handleRead({ event });

              const [{ reads }] = offlineDb.upsertReads.mock.calls[0];
              expect(reads[0].soft_unread).toBe(softUnread);
            },
          );

          it('stores no flag for a channel the client has not loaded', async () => {
            await offlineDb.handleRead({ event: readEvent });

            const [{ reads }] = offlineDb.upsertReads.mock.calls[0];
            expect(reads[0].soft_unread).toBeUndefined();
          });
        });

        it('returns empty array if user is missing', async () => {
          const result = await offlineDb.handleRead({
            event: { ...readEvent, user: undefined },
          });

          expect(result).toEqual([]);
          expect(offlineDb.upsertReads).not.toHaveBeenCalled();
          expect(offlineDb.executeSqlBatch).not.toHaveBeenCalled();
          expect(queriesWithChannelGuardSpy).not.toHaveBeenCalled();
        });

        it('returns empty array if cid is missing', async () => {
          const result = await offlineDb.handleRead({
            event: { ...readEvent, cid: undefined },
          });

          expect(result).toEqual([]);
          expect(offlineDb.upsertReads).not.toHaveBeenCalled();
          expect(queriesWithChannelGuardSpy).not.toHaveBeenCalled();
        });

        it('handles errors from upsertReads', async () => {
          offlineDb.upsertReads.mockRejectedValue(new Error('Upserting reads failed.'));

          await expect(offlineDb.handleRead({ event: baseEvent })).rejects.toThrow(
            'Upserting reads failed.',
          );
        });
      });

      describe('handleSoftUnread', () => {
        let channel: Channel;
        let softMarkEvent: Event;

        beforeEach(() => {
          offlineDb.upsertReads.mockResolvedValue([['UPSERT read']]);
          channel = client.channelManager.get(baseEvent.cid as string) as Channel;
          softMarkEvent = {
            cid: baseEvent.cid,
            created_at: convertDateToTimestamp('2030-01-01T00:00:00Z'),
            soft_unread: true,
            type: 'notification.mark_unread',
            unread_messages: 0,
            user: client.user,
          } as Event;
        });

        afterEach(() => {
          vi.resetAllMocks();
        });

        it('stores the flag with the read position the channel holds, not the event time', async () => {
          channel._handleChannelEvent(softMarkEvent);

          await offlineDb.handleSoftUnread({
            event: softMarkEvent as EventPayload<'notification.mark_unread'>,
          });

          expect(offlineDb.upsertReads).toHaveBeenCalledWith({
            cid: baseEvent.cid,
            execute: true,
            reads: [
              {
                last_read: readResponse.last_read,
                last_read_message_id: readResponse.last_read_message_id,
                soft_unread: true,
                unread_messages: readResponse.unread_messages,
                user: softMarkEvent.user,
              },
            ],
          });
        });

        it('stores the cleared flag on notification.soft_unread_cleared', async () => {
          channel._handleChannelEvent(softMarkEvent);
          const clearedEvent = {
            cid: baseEvent.cid,
            type: 'notification.soft_unread_cleared',
            user: client.user,
          } as Event;
          channel._handleChannelEvent(clearedEvent);

          await offlineDb.handleSoftUnread({
            event: clearedEvent as EventPayload<'notification.soft_unread_cleared'>,
          });

          expect(offlineDb.upsertReads).toHaveBeenCalledWith(
            expect.objectContaining({
              reads: [
                expect.objectContaining({
                  last_read: readResponse.last_read,
                  soft_unread: false,
                }),
              ],
            }),
          );
        });

        it('stores nothing for another user, an unknown channel or a channel without an own row', async () => {
          await offlineDb.handleSoftUnread({
            event: {
              ...softMarkEvent,
              user: { id: 'someone-else' },
            } as EventPayload<'notification.mark_unread'>,
          });
          await offlineDb.handleSoftUnread({
            event: {
              ...softMarkEvent,
              cid: 'messaging:unknown',
            } as EventPayload<'notification.mark_unread'>,
          });
          channel.state.read = {};
          const result = await offlineDb.handleSoftUnread({
            event: softMarkEvent as EventPayload<'notification.mark_unread'>,
          });

          expect(result).toEqual([]);
          expect(offlineDb.upsertReads).not.toHaveBeenCalled();
        });
      });

      describe('handleMemberEvent', () => {
        const memberAddedEvent: Event = {
          member: { id: 'member1' } as ChannelMemberResponse,
          cid: 'messaging:channel123',
          type: 'member.added',
          channel: { id: 'channel123', type: 'messaging' } as ChannelResponse,
        };

        const memberRemovedEvent: Event = {
          ...memberAddedEvent,
          type: 'member.removed',
        };

        beforeEach(() => {
          // to make it easier for queriesWithChannelGuard to run
          offlineDb.upsertChannelData.mockResolvedValue([]);
        });

        afterEach(() => {
          vi.resetAllMocks();
        });

        it('returns empty query array if no member or cid exist', async () => {
          const noMemberEvent = { ...memberAddedEvent, member: undefined };
          expect(await offlineDb.handleMemberEvent({ event: noMemberEvent })).toEqual([]);

          const noCidEvent = { ...memberAddedEvent, cid: undefined };
          expect(await offlineDb.handleMemberEvent({ event: noCidEvent })).toEqual([]);
        });

        it('calls upsertMembers inside queriesWithChannelGuard for member.added event', async () => {
          offlineDb.upsertMembers.mockResolvedValue(['INSERT INTO members']);

          const result = await offlineDb.handleMemberEvent({
            event: memberAddedEvent,
            execute: false,
          });

          expect(queriesWithChannelGuardSpy).toHaveBeenCalledWith(
            { event: memberAddedEvent, execute: false, forceUpdate: true },
            expect.any(Function),
          );

          expect(offlineDb.upsertMembers).toHaveBeenCalledWith({
            cid: memberAddedEvent.cid,
            members: [memberAddedEvent.member],
            execute: false,
          });

          expect(result).toEqual(['INSERT INTO members']);
        });

        it('calls upsertMembers inside queriesWithChannelGuard for member.updated event', async () => {
          const memberUpdatedEvent: Event = {
            ...memberAddedEvent,
            type: 'member.updated',
          };
          offlineDb.upsertMembers.mockResolvedValue(['UPDATE members']);

          const result = await offlineDb.handleMemberEvent({
            event: memberUpdatedEvent,
            execute: false,
          });

          expect(queriesWithChannelGuardSpy).toHaveBeenCalledWith(
            { event: memberUpdatedEvent, execute: false, forceUpdate: true },
            expect.any(Function),
          );

          expect(offlineDb.upsertMembers).toHaveBeenCalledWith({
            cid: memberUpdatedEvent.cid,
            members: [memberUpdatedEvent.member],
            execute: false,
          });

          expect(result).toEqual(['UPDATE members']);
        });

        it('calls deleteMember inside queriesWithChannelGuard for member.removed event', async () => {
          offlineDb.deleteMember.mockResolvedValue(['DELETE * FROM members']);

          const result = await offlineDb.handleMemberEvent({
            event: memberRemovedEvent,
            execute: false,
          });

          expect(queriesWithChannelGuardSpy).toHaveBeenCalledWith(
            { event: memberRemovedEvent, execute: false, forceUpdate: true },
            expect.any(Function),
          );

          expect(offlineDb.deleteMember).toHaveBeenCalledWith({
            member: memberRemovedEvent.member,
            cid: memberRemovedEvent.cid,
            execute: false,
          });

          expect(result).toEqual(['DELETE * FROM members']);
        });

        it('passes execute = true and calls executeSqlBatch if execute is true', async () => {
          offlineDb.upsertMembers.mockResolvedValue(['INSERT INTO members']);

          const result = await offlineDb.handleMemberEvent({
            event: memberAddedEvent,
            execute: true,
          });

          expect(queriesWithChannelGuardSpy).toHaveBeenCalledWith(
            { event: memberAddedEvent, execute: true, forceUpdate: true },
            expect.any(Function),
          );
          expect(result).toEqual(['INSERT INTO members']);
        });

        it('throws if upsertMembers rejects', async () => {
          const error = new Error('upsertMembers error');
          offlineDb.upsertMembers.mockRejectedValue(error);

          await expect(
            offlineDb.handleMemberEvent({ event: memberAddedEvent }),
          ).rejects.toThrow(error);
          expect(queriesWithChannelGuardSpy).toHaveBeenCalledWith(
            { event: memberAddedEvent, execute: true, forceUpdate: true },
            expect.any(Function),
          );
        });
      });

      describe('handleMessageUpdatedEvent', () => {
        let messageUpdatedEvent: Event;
        let eventWithThreadReply: Event;

        beforeEach(() => {
          messageUpdatedEvent = { ...baseEvent, type: 'message.updated' };
          eventWithThreadReply = {
            ...baseEvent,
            message: { ...baseEvent.message, parent_id: 'parent1' } as MessageResponse,
          };
        });

        afterEach(() => {
          vi.resetAllMocks();
        });

        it('returns empty query array if no message is present', async () => {
          const faultyEvent = { ...baseEvent, message: undefined };
          const result = await offlineDb.handleMessageUpdatedEvent({
            event: faultyEvent,
          });
          expect(queriesWithChannelGuardSpy).not.toHaveBeenCalled();
          expect(result).toEqual([]);
        });

        it('returns empty query array if message is a thread-only reply', async () => {
          const result = await offlineDb.handleMessageUpdatedEvent({
            event: eventWithThreadReply,
          });
          expect(queriesWithChannelGuardSpy).not.toHaveBeenCalled();
          expect(result).toEqual([]);
        });

        it('updates a reply shown in the channel too, which has a row', async () => {
          offlineDb.updateMessage.mockResolvedValue(['UPDATE * IN messages']);
          const message = {
            ...baseEvent.message,
            parent_id: 'parent1',
            show_in_channel: true,
          } as MessageResponse;

          const result = await offlineDb.handleMessageUpdatedEvent({
            event: { ...messageUpdatedEvent, message },
            execute: false,
          });

          expect(offlineDb.updateMessage).toHaveBeenCalledWith({
            message,
            execute: false,
          });
          expect(result).toEqual(['UPDATE * IN messages']);
        });

        it('calls updateMessage inside queriesWithChannelGuard when message exists without parent_id', async () => {
          offlineDb.updateMessage.mockResolvedValue(['UPDATE * IN messages']);

          const result = await offlineDb.handleMessageUpdatedEvent({
            event: messageUpdatedEvent,
            execute: false,
          });

          expect(queriesWithChannelGuardSpy).toHaveBeenCalledWith(
            { event: messageUpdatedEvent, execute: false },
            expect.any(Function),
          );

          expect(offlineDb.updateMessage).toHaveBeenCalledWith({
            message: messageUpdatedEvent.message,
            execute: false,
          });

          expect(result).toEqual(['UPDATE * IN messages']);
        });

        it('calls updateMessage and executeSqlBatch if execute is true', async () => {
          offlineDb.updateMessage.mockResolvedValue(['UPDATE * IN messages']);

          const result = await offlineDb.handleMessageUpdatedEvent({
            event: messageUpdatedEvent,
            execute: true,
          });

          expect(queriesWithChannelGuardSpy).toHaveBeenCalledWith(
            { event: messageUpdatedEvent, execute: true },
            expect.any(Function),
          );

          expect(offlineDb.updateMessage).toHaveBeenCalledWith({
            message: messageUpdatedEvent.message,
            execute: true,
          });

          expect(result).toEqual(['UPDATE * IN messages']);
        });

        it('throws if updateMessage rejects', async () => {
          const error = new Error('updateMessage error');
          offlineDb.updateMessage.mockRejectedValue(error);

          await expect(
            offlineDb.handleMessageUpdatedEvent({ event: messageUpdatedEvent }),
          ).rejects.toThrow(error);
          expect(queriesWithChannelGuardSpy).toHaveBeenCalledWith(
            { event: messageUpdatedEvent, execute: true },
            expect.any(Function),
          );
        });
      });

      describe('handleMessageMarkAddedEvent', () => {
        const mark = {
          type: 'played',
          message_id: 'msg-1',
          user_id: 'user-b',
          created_at: convertDateToTimestamp(new Date().toISOString()),
        };
        const markAddedEvent = {
          type: 'message.mark_added',
          cid: 'messaging:channel123',
          message_id: 'msg-1',
          created_at: mark.created_at,
          custom: {},
          mark,
          user: { id: 'user-b', name: 'B' },
        } as Event;
        const heldMessage = {
          id: 'msg-1',
          cid: 'messaging:channel123',
          user: { id: 'user-a' },
          mark_groups: {
            played: {
              count: 1,
              latest_by: [{ user_id: 'user-b', created_at: mark.created_at }],
            },
          },
        } as unknown as LocalMessage;

        afterEach(() => {
          client.messageStore.remove('msg-1');
          vi.resetAllMocks();
        });

        it('returns empty query array if the store does not hold the message', async () => {
          const result = await offlineDb.handleMessageMarkAddedEvent({
            event: markAddedEvent as Extract<Event, { type: 'message.mark_added' }>,
          });
          expect(queriesWithChannelGuardSpy).not.toHaveBeenCalled();
          expect(result).toEqual([]);
        });

        it('returns empty query array if the message is a thread reply', async () => {
          client.messageStore.upsert({ ...heldMessage, parent_id: 'parent1' });
          const result = await offlineDb.handleMessageMarkAddedEvent({
            event: markAddedEvent as Extract<Event, { type: 'message.mark_added' }>,
          });
          expect(queriesWithChannelGuardSpy).not.toHaveBeenCalled();
          expect(result).toEqual([]);
        });

        it('stores the mark, its user and the held message through handleEvent', async () => {
          client.messageStore.upsert(heldMessage);
          offlineDb.insertMessageMark.mockResolvedValue(['INSERT * INTO messageMarks']);

          const result = await offlineDb.handleEvent({
            event: markAddedEvent,
            execute: false,
          });

          expect(queriesWithChannelGuardSpy).toHaveBeenCalledWith(
            { event: markAddedEvent, execute: false },
            expect.any(Function),
          );
          expect(offlineDb.insertMessageMark).toHaveBeenCalledWith({
            execute: false,
            mark,
            message: expect.objectContaining({
              id: 'msg-1',
              mark_groups: heldMessage.mark_groups,
            }),
            user: { id: 'user-b', name: 'B' },
          });
          expect(offlineDb.updateMessage).not.toHaveBeenCalled();
          expect(result).toEqual(['INSERT * INTO messageMarks']);
        });
      });

      describe('handleChannelVisibilityEvent', () => {
        const channelHiddenEvent: Event = {
          ...baseEvent,
          type: 'channel.hidden',
          channel: { id: 'channel123', type: 'messaging' } as ChannelResponse,
        };
        const channelVisibleEvent: Event = {
          ...channelHiddenEvent,
          type: 'channel.visible',
        };

        beforeEach(() => {
          offlineDb.upsertChannelData.mockResolvedValue(['UPDATE * IN channels']);
        });

        it('returns empty query array if event.channel is missing', async () => {
          const hiddenEventMissingChannel = { ...channelHiddenEvent, channel: undefined };
          const result1 = await offlineDb.handleChannelVisibilityEvent({
            event: hiddenEventMissingChannel,
          });

          expect(result1).toEqual([]);
          expect(offlineDb.upsertChannelData).not.toHaveBeenCalled();

          const visibleEventMissingChannel = {
            ...channelVisibleEvent,
            channel: undefined,
          };
          const result2 = await offlineDb.handleChannelVisibilityEvent({
            event: visibleEventMissingChannel,
          });

          expect(result2).toEqual([]);
          expect(offlineDb.upsertChannelData).not.toHaveBeenCalled();
        });

        it('calls upsertChannelData with hidden: true on channel.hidden events', async () => {
          const result = await offlineDb.handleChannelVisibilityEvent({
            event: channelHiddenEvent,
            execute: true,
          });
          expect(offlineDb.upsertChannelData).toHaveBeenCalledWith({
            channel: { ...channelHiddenEvent.channel, hidden: true },
            execute: true,
          });
          expect(result).toEqual(['UPDATE * IN channels']);
        });

        it('calls upsertChannelData with hidden false when type is not "channel.hidden"', async () => {
          const result = await offlineDb.handleChannelVisibilityEvent({
            event: channelVisibleEvent,
            execute: false,
          });
          expect(offlineDb.upsertChannelData).toHaveBeenCalledWith({
            channel: { ...channelVisibleEvent.channel, hidden: false },
            execute: false,
          });
          expect(result).toEqual(['UPDATE * IN channels']);
        });

        it('throws if upsertChannelData rejects', async () => {
          const error = new Error('upsertChannelData error');
          offlineDb.upsertChannelData.mockRejectedValue(error);

          await expect(
            offlineDb.handleChannelVisibilityEvent({
              event: channelHiddenEvent,
            }),
          ).rejects.toThrow(error);
        });
      });

      describe('handleChannelTruncatedEvent', () => {
        const truncatedEvent: Event = {
          ...baseEvent,
          channel: {
            cid: 'messaging:to-truncate',
            truncated_at: convertDateToTimestamp('2025-05-20T10:00:00Z'),
          } as ChannelResponse,
        };

        const lastReadDate = new Date('2025-05-19T09:00:00Z');
        const lastReadMessageId = 'msg789';
        const unreadMessagesCount = 5;

        beforeEach(() => {
          offlineDb.deleteMessagesForChannel.mockResolvedValue([
            'DELETE * FROM messages',
          ]);
          offlineDb.upsertReads.mockResolvedValue(['UPDATE * IN reads']);

          readResponse = generateReadResponse({
            user: { ...client.user, blocked_user_ids: [] },
            last_read: lastReadDate,
            last_read_message_id: lastReadMessageId,
            unread_messages: unreadMessagesCount,
          });
          channelResponse = generateChannel({
            channel: { id: 'to-truncate', type: 'messaging' },
            read: [readResponse],
          } as ChannelStateResponseFields);
          client.hydrateChannels([channelResponse]);
        });

        afterEach(() => {
          vi.clearAllMocks();
        });

        it('returns empty array if event.channel or client.user is missing', async () => {
          const eventNoChannel = { ...truncatedEvent, channel: undefined };
          const resultNoChannel = await offlineDb.handleChannelTruncatedEvent({
            event: eventNoChannel,
          });
          expect(resultNoChannel).toEqual([]);
          expect(offlineDb.deleteMessagesForChannel).not.toHaveBeenCalled();
          expect(offlineDb.upsertReads).not.toHaveBeenCalled();
          expect(offlineDb.executeSqlBatch).not.toHaveBeenCalled();

          // @ts-ignore
          offlineDb.client.user = undefined;
          const resultNoUser = await offlineDb.handleChannelTruncatedEvent({
            event: truncatedEvent,
          });
          expect(resultNoUser).toEqual([]);
          expect(offlineDb.deleteMessagesForChannel).not.toHaveBeenCalled();

          expect(offlineDb.upsertReads).not.toHaveBeenCalled();
          expect(offlineDb.executeSqlBatch).not.toHaveBeenCalled();
        });

        it('calls deleteMessagesForChannel and upsertReads with correct arguments and returns combined queries', async () => {
          const countUnreadSpy = vi
            .spyOn(client.channelManager.get(truncatedEvent.channel!.cid), 'countUnread')
            .mockReturnValue(2);

          const result = await offlineDb.handleChannelTruncatedEvent({
            event: truncatedEvent,
            execute: true,
          });

          expect(offlineDb.deleteMessagesForChannel).toHaveBeenCalledWith({
            cid: truncatedEvent.channel!.cid,
            truncated_at: truncatedEvent.channel!.truncated_at,
            execute: false,
          });

          expect(countUnreadSpy).toHaveBeenCalled();
          expect(countUnreadSpy).toHaveBeenCalledWith(
            truncatedEvent.channel!.truncated_at,
          );

          expect(offlineDb.upsertReads).toHaveBeenCalledWith({
            cid: truncatedEvent.channel!.cid,
            execute: false,
            reads: [
              {
                last_read: lastReadDate,
                last_read_message_id: lastReadMessageId,
                unread_messages: 2,
                user: { ...client.user, blocked_user_ids: [] },
              },
            ],
          });

          expect(offlineDb.executeSqlBatch).toHaveBeenCalledWith([
            'DELETE * FROM messages',
            'UPDATE * IN reads',
          ]);
          expect(result).toEqual(['DELETE * FROM messages', 'UPDATE * IN reads']);
        });

        it('passes execute=false correctly to deleteMessagesForChannel and upsertReads', async () => {
          await offlineDb.handleChannelTruncatedEvent({
            event: truncatedEvent,
            execute: false,
          });

          expect(offlineDb.deleteMessagesForChannel).toHaveBeenCalledWith({
            cid: truncatedEvent.channel!.cid,
            truncated_at: truncatedEvent.channel!.truncated_at,
            execute: false,
          });
          expect(offlineDb.upsertReads).toHaveBeenCalledWith({
            cid: truncatedEvent.channel!.cid,
            execute: false,
            reads: [
              {
                last_read: lastReadDate,
                last_read_message_id: lastReadMessageId,
                unread_messages: 0,
                user: { ...client.user, blocked_user_ids: [] },
              },
            ],
          });
          expect(offlineDb.executeSqlBatch).not.toHaveBeenCalled();
        });

        it('handles missing truncated_at gracefully with unread count 0', async () => {
          const countUnreadSpy = vi.spyOn(
            client.channelManager.get(truncatedEvent.channel!.cid),
            'countUnread',
          );
          const channelWithoutTruncatedAt = truncatedEvent.channel!;
          delete channelWithoutTruncatedAt.truncated_at;

          const eventNoTruncatedAt = {
            ...truncatedEvent,
            channel: {
              ...truncatedEvent.channel,
              truncated_at: undefined,
            } as ChannelResponse,
          };
          const result = await offlineDb.handleChannelTruncatedEvent({
            event: eventNoTruncatedAt,
          });

          expect(offlineDb.deleteMessagesForChannel).toHaveBeenCalledWith({
            cid: truncatedEvent.channel!.cid,
            execute: false,
          });

          // countUnread should NOT be called if truncated_at is missing
          expect(countUnreadSpy).not.toHaveBeenCalled();

          expect(offlineDb.upsertReads).toHaveBeenCalledWith({
            cid: truncatedEvent.channel!.cid,
            execute: false,
            reads: [
              {
                last_read: lastReadDate,
                last_read_message_id: lastReadMessageId,
                unread_messages: 0,
                user: { ...client.user, blocked_user_ids: [] },
              },
            ],
          });

          expect(offlineDb.executeSqlBatch).toHaveBeenCalledWith([
            'DELETE * FROM messages',
            'UPDATE * IN reads',
          ]);
          expect(result).toEqual(['DELETE * FROM messages', 'UPDATE * IN reads']);
        });

        it('persists the local unread count on truncate for a read-events-disabled channel when localUnreadCountEnabled is on', async () => {
          client.config.setConfig('channel', {
            readEvents: { localUnreadCountEnabled: true },
          });
          // read-events-disabled channel with no own-read row (the server omits it for these channels),
          // so this also exercises the defensive last_read fallback.
          const localChannelResponse = generateChannel({
            channel: { id: 'local-truncate', own_capabilities: [], type: 'messaging' },
          } as unknown as ChannelAPIResponse);
          client.hydrateChannels([localChannelResponse]);
          const event = {
            ...truncatedEvent,
            channel: {
              cid: localChannelResponse.channel.cid,
              truncated_at: convertDateToTimestamp('2025-05-20T10:00:00Z'),
            } as ChannelResponse,
          };
          vi.spyOn(
            client.channelManager.get(localChannelResponse.channel.cid),
            'countUnread',
          ).mockReturnValue(3);

          await offlineDb.handleChannelTruncatedEvent({ event, execute: false });

          expect(offlineDb.deleteMessagesForChannel).toHaveBeenCalled();
          expect(offlineDb.upsertReads).toHaveBeenCalledWith(
            expect.objectContaining({
              cid: localChannelResponse.channel.cid,
              reads: [
                expect.objectContaining({
                  unread_messages: 3,
                  user: { ...client.user, blocked_user_ids: [] },
                }),
              ],
            }),
          );
        });

        it('does not persist read state on truncate for a read-events-disabled channel when localUnreadCountEnabled is off', async () => {
          const localChannelResponse = generateChannel({
            channel: {
              id: 'local-truncate-off',
              own_capabilities: [],
              type: 'messaging',
            },
          } as ChannelAPIResponse);
          client.hydrateChannels([localChannelResponse]);
          const event = {
            ...truncatedEvent,
            channel: {
              cid: localChannelResponse.channel.cid,
              truncated_at: convertDateToTimestamp('2025-05-20T10:00:00Z'),
            } as ChannelResponse,
          };

          await offlineDb.handleChannelTruncatedEvent({ event, execute: false });

          expect(offlineDb.deleteMessagesForChannel).toHaveBeenCalled();
          expect(offlineDb.upsertReads).not.toHaveBeenCalled();
        });

        it('does not persist read state on truncate for a non-member: read events on but no mark-read', async () => {
          const nonMemberResponse = generateChannel({
            channel: {
              id: 'non-member-truncate',
              own_capabilities: ['read-events'],
              type: 'messaging',
            },
            read: [generateReadResponse({ user: client.user })],
          } as unknown as ChannelAPIResponse);
          client.hydrateChannels([nonMemberResponse]);
          const event = {
            ...truncatedEvent,
            channel: {
              cid: nonMemberResponse.channel.cid,
              truncated_at: convertDateToTimestamp('2025-05-20T10:00:00Z'),
            } as ChannelResponse,
          };

          await offlineDb.handleChannelTruncatedEvent({ event, execute: false });

          expect(offlineDb.deleteMessagesForChannel).toHaveBeenCalled();
          expect(offlineDb.upsertReads).not.toHaveBeenCalled();
        });
      });

      describe('handleChannelRewoundEvent', () => {
        const lastMessageAt = convertDateToTimestamp('2025-05-20T10:00:00Z');
        const rewoundAt = convertDateToTimestamp('2025-05-20T11:00:00Z');
        const hiddenRanges = [
          {
            from: convertDateToTimestamp('2025-05-19T10:00:00Z'),
            to: convertDateToTimestamp('2025-05-19T10:30:00Z'),
            from_inclusive: true,
          },
          { from: lastMessageAt, to: rewoundAt, from_inclusive: false },
        ];
        const rewoundEvent = (cid = 'messaging:rewound') =>
          ({
            ...baseEvent,
            type: 'channel.rewound',
            cid,
            channel: { cid, last_message_at: lastMessageAt } as ChannelResponse,
            rewind: {
              id: 'rewind-id',
              message_id: 'target',
              inclusive: false,
              hidden_count_at_rewind: 2,
              created_at: rewoundAt,
            },
            hidden_ranges: hiddenRanges,
          }) as Event as EventPayload<'channel.rewound'>;
        const lastReadDate = new Date('2025-05-19T09:00:00Z');

        beforeEach(() => {
          offlineDb.deleteMessagesForChannelInRanges.mockResolvedValue([
            'DELETE * FROM messages IN RANGE',
          ]);
          offlineDb.upsertChannelData.mockResolvedValue(['UPSERT channel']);
          offlineDb.upsertReads.mockResolvedValue(['UPDATE * IN reads']);
          readResponse = generateReadResponse({
            user: { ...client.user, blocked_user_ids: [] },
            last_read: lastReadDate,
            last_read_message_id: 'msg789',
            unread_messages: 3,
          });
          channelResponse = generateChannel({
            channel: { id: 'rewound', type: 'messaging' },
            read: [readResponse],
          } as ChannelStateResponseFields);
          client.hydrateChannels([channelResponse]);
        });

        afterEach(() => {
          vi.clearAllMocks();
        });

        it('deletes the hidden ranges, stores the channel data and the own read, in one batch', async () => {
          const event = rewoundEvent();

          const result = await offlineDb.handleChannelRewoundEvent({ event });

          expect(offlineDb.deleteMessagesForChannelInRanges).toHaveBeenCalledWith({
            cid: 'messaging:rewound',
            hiddenRanges,
            keepMessageIds: [],
            execute: false,
          });
          expect(offlineDb.upsertChannelData).toHaveBeenCalledWith({
            channel: event.channel,
            execute: false,
          });
          expect(offlineDb.upsertReads).toHaveBeenCalledWith({
            cid: 'messaging:rewound',
            execute: false,
            reads: [
              {
                last_read: lastReadDate,
                last_read_message_id: 'msg789',
                unread_messages: 3,
                user: { ...client.user, blocked_user_ids: [] },
              },
            ],
          });
          const queries = [
            'DELETE * FROM messages IN RANGE',
            'UPSERT channel',
            'UPDATE * IN reads',
          ];
          expect(offlineDb.executeSqlBatch).toHaveBeenCalledWith(queries);
          expect(result).toEqual(queries);
        });

        it('does not store the own read for a non-member: read events on but no mark-read', async () => {
          const nonMemberResponse = generateChannel({
            channel: {
              id: 'rewound-non-member',
              own_capabilities: ['read-events'],
              type: 'messaging',
            },
            read: [readResponse],
          } as unknown as ChannelAPIResponse);
          client.hydrateChannels([nonMemberResponse]);

          await offlineDb.handleChannelRewoundEvent({
            event: rewoundEvent(nonMemberResponse.channel.cid),
          });

          expect(offlineDb.deleteMessagesForChannelInRanges).toHaveBeenCalled();
          expect(offlineDb.upsertReads).not.toHaveBeenCalled();
        });

        it("keeps the channel's unsent messages, which the rewind keeps in memory", async () => {
          const cid = 'messaging:rewound';
          const message = (id: string, overrides: Partial<LocalMessage>) =>
            ({
              id,
              cid,
              created_at: rewoundAt,
              status: 'received',
              type: 'regular',
              ...overrides,
            }) as LocalMessage;
          [
            message('failed', { status: 'failed' }),
            message('sending', { status: 'sending' }),
            message('error', { type: 'error' }),
            message('confirmed', {}),
            message('failed-elsewhere', { cid: 'messaging:other', status: 'failed' }),
          ].forEach((item) => client.messageStore.upsert(item));

          await offlineDb.handleChannelRewoundEvent({ event: rewoundEvent(cid) });

          expect(
            offlineDb.deleteMessagesForChannelInRanges.mock.calls[0][0].keepMessageIds,
          ).toEqual(['failed', 'sending', 'error']);
        });

        it('keeps the failed messages stored for a channel that is not loaded', async () => {
          const cid = 'messaging:not-loaded';
          offlineDb.state.partialNext({ initialized: true, userId: 'user-1' });
          offlineDb.getChannels.mockResolvedValue([
            {
              messages: [
                { id: 'failed', status: 'failed', created_at: rewoundAt },
                { id: 'confirmed', status: 'received', created_at: rewoundAt },
              ],
            },
          ]);
          client.messageStore.upsert({
            id: 'sending',
            cid,
            created_at: rewoundAt,
            status: 'sending',
            type: 'regular',
          } as LocalMessage);

          await offlineDb.handleChannelRewoundEvent({ event: rewoundEvent(cid) });

          expect(
            offlineDb.deleteMessagesForChannelInRanges.mock.calls[0][0].keepMessageIds,
          ).toEqual(['sending', 'failed']);
        });

        it('skips a rewind older than the one the loaded channel applied', async () => {
          const channel = client.channelManager.get('messaging:rewound');
          const newer = {
            ...rewoundEvent(),
            rewind: {
              ...rewoundEvent().rewind,
              created_at: convertDateToTimestamp('2025-05-20T12:00:00Z'),
            },
          };
          channel?._handleChannelEvent(newer as Event);

          expect(
            await offlineDb.handleChannelRewoundEvent({ event: rewoundEvent() }),
          ).toEqual([]);
          expect(offlineDb.upsertChannelData).not.toHaveBeenCalled();

          await offlineDb.handleChannelRewoundEvent({
            event: newer as EventPayload<'channel.rewound'>,
          });
          expect(offlineDb.upsertChannelData).toHaveBeenCalledTimes(1);
        });

        it("keeps the own read's soft unread flag", async () => {
          client.channelManager.get('messaging:rewound')?._handleChannelEvent({
            cid: 'messaging:rewound',
            created_at: convertDateToTimestamp('2025-05-20T10:30:00Z'),
            soft_unread: true,
            type: 'notification.mark_unread',
            unread_messages: 0,
            user: client.user,
          } as Event);

          await offlineDb.handleChannelRewoundEvent({ event: rewoundEvent() });

          expect(offlineDb.upsertReads.mock.calls[0][0].reads[0].soft_unread).toBe(true);
        });

        it('stores no read for a channel that is not loaded', async () => {
          const result = await offlineDb.handleChannelRewoundEvent({
            event: rewoundEvent('messaging:not-loaded'),
          });

          expect(offlineDb.deleteMessagesForChannelInRanges).toHaveBeenCalled();
          expect(offlineDb.upsertReads).not.toHaveBeenCalled();
          expect(result).toEqual(['DELETE * FROM messages IN RANGE', 'UPSERT channel']);
        });

        it('only prepares the queries with execute=false', async () => {
          await offlineDb.handleChannelRewoundEvent({
            event: rewoundEvent(),
            execute: false,
          });

          expect(offlineDb.executeSqlBatch).not.toHaveBeenCalled();
        });

        it('does nothing for an event without a rewind', async () => {
          const event = {
            ...rewoundEvent(),
            rewind: undefined,
          } as unknown as EventPayload<'channel.rewound'>;

          expect(await offlineDb.handleChannelRewoundEvent({ event })).toEqual([]);
          expect(offlineDb.deleteMessagesForChannelInRanges).not.toHaveBeenCalled();
        });
      });

      describe('handleDraftEvent', () => {
        const draft = {
          message: { id: 'message-123', text: 'Draft message', parent_id: 'parent-123' },
          parent_id: 'parent-123',
        };

        const baseDraftEvent: Event = {
          ...baseEvent,
          draft,
        } as Event;

        beforeEach(() => {
          offlineDb.deleteDraft.mockResolvedValue(['DELETE FROM drafts']);
          offlineDb.upsertDraft.mockResolvedValue(['INSERT INTO drafts']);
        });

        it("should return empty array if event's draft is missing", async () => {
          const noDraftEvent = { ...baseDraftEvent, draft: undefined };
          const result = await offlineDb.handleDraftEvent({ event: noDraftEvent });
          expect(result).toEqual([]);
          expect(offlineDb.queriesWithChannelGuard).not.toHaveBeenCalled();
        });

        it("calls correct method for 'draft.updated' event", async () => {
          const draftUpdatedEvent = { ...baseDraftEvent, type: 'draft.updated' } as Event;

          const result = await offlineDb.handleDraftEvent({
            event: draftUpdatedEvent,
            execute: true,
          });

          expect(offlineDb['upsertDraft']).toHaveBeenCalledWith({
            draft: draftUpdatedEvent.draft,
            execute: true,
          });

          expect(result).toEqual(['INSERT INTO drafts']);
        });

        it("should return empty array if event's cid is missing for draft.deleted", async () => {
          const noCidEvent = {
            ...baseDraftEvent,
            cid: undefined,
            type: 'draft.deleted',
          } as Event;
          const result = await offlineDb.handleDraftEvent({ event: noCidEvent });
          expect(result).toEqual([]);
          expect(offlineDb.queriesWithChannelGuard).not.toHaveBeenCalled();
        });

        it("calls deleteDraft for 'draft.deleted' event", async () => {
          const draftDeletedEvent = { ...baseDraftEvent, type: 'draft.deleted' } as Event;

          const result = await offlineDb.handleDraftEvent({
            event: draftDeletedEvent,
            execute: true,
          });

          expect(offlineDb.deleteDraft).toHaveBeenCalledWith({
            cid: draftDeletedEvent.cid,
            parent_id: draftDeletedEvent.draft?.parent_id,
            execute: true,
          });

          expect(result).toEqual(['DELETE FROM drafts']);
        });
      });

      describe('handleReactionEvent', () => {
        const reaction = { type: 'like' };

        const baseReactionEvent: Event = {
          ...baseEvent,
          reaction,
        } as Event;

        beforeEach(() => {
          offlineDb.insertReaction.mockResolvedValue(['INSERT INTO reactions']);
          offlineDb.deleteReaction.mockResolvedValue(['DELETE FROM reactions']);
          offlineDb.updateReaction.mockResolvedValue(['UPDATE reactions']);
        });

        it('returns empty array if message or reaction is missing', async () => {
          const noMessageEvent = { ...baseReactionEvent, message: undefined };
          const result1 = await offlineDb.handleReactionEvent({ event: noMessageEvent });
          expect(result1).toEqual([]);
          expect(offlineDb.queriesWithChannelGuard).not.toHaveBeenCalled();

          const noReactionEvent = { ...baseReactionEvent, reaction: undefined };
          const result2 = await offlineDb.handleReactionEvent({ event: noReactionEvent });
          expect(result2).toEqual([]);
          expect(offlineDb.queriesWithChannelGuard).not.toHaveBeenCalled();
        });

        it.each([
          ['reaction.new', 'insertReaction', ['INSERT INTO reactions']],
          ['reaction.deleted', 'deleteReaction', ['DELETE FROM reactions']],
          ['reaction.updated', 'updateReaction', ['UPDATE reactions']],
        ])(
          'calls correct method for event %s and returns its queries when execute is true',
          async (type, methodName, expectedQueries) => {
            const localReactionEvent = { ...baseReactionEvent, type } as Event;

            const result = await offlineDb.handleReactionEvent({
              event: localReactionEvent,
              execute: true,
            });

            expect(offlineDb.queriesWithChannelGuard).toHaveBeenCalledWith(
              { event: localReactionEvent, execute: true },
              expect.any(Function),
            );

            expect(offlineDb[methodName as keyof typeof offlineDb]).toHaveBeenCalledWith({
              message: localReactionEvent.message,
              reaction,
              execute: true,
            });

            expect(result).toEqual(expectedQueries);
          },
        );

        it.each([
          ['reaction.new', 'insertReaction', ['INSERT INTO reactions']],
          ['reaction.deleted', 'deleteReaction', ['DELETE FROM reactions']],
          ['reaction.updated', 'updateReaction', ['UPDATE reactions']],
        ])(
          'calls correct method for event %s and returns its queries when execute is false',
          async (type, methodName, expectedQueries) => {
            const localReactionEvent = { ...baseReactionEvent, type } as Event;

            const result = await offlineDb.handleReactionEvent({
              event: localReactionEvent,
              execute: false,
            });

            expect(offlineDb.queriesWithChannelGuard).toHaveBeenCalledWith(
              { event: localReactionEvent, execute: false },
              expect.any(Function),
            );

            expect(offlineDb[methodName as keyof typeof offlineDb]).toHaveBeenCalledWith({
              message: localReactionEvent.message,
              reaction,
              execute: false,
            });

            expect(result).toEqual(expectedQueries);
          },
        );

        it('throws if event type is not a reaction event', async () => {
          const invalidEvent = { ...baseReactionEvent, type: 'channel.hidden' } as Event;

          await expect(
            offlineDb.handleReactionEvent({ event: invalidEvent }),
          ).rejects.toThrow(/non-reaction event/);
        });
      });

      describe('handleEvent', () => {
        const dummyEvent = {
          cid: 'channel-123',
          type: '',
          channel: { cid: 'channel-123' },
          draft: {
            message: { id: 'draft-123' },
            parent_id: 'parent-123',
          },
        } as unknown as Event;

        beforeEach(() => {
          offlineDb.handleReactionEvent = vi.fn().mockResolvedValue(['reaction']);
          offlineDb.handleNewMessage = vi.fn().mockResolvedValue(['new-message']);
          offlineDb.handleDeleteMessage = vi.fn().mockResolvedValue(['delete-message']);
          offlineDb.handleMessageUpdatedEvent = vi
            .fn()
            .mockResolvedValue(['update-message']);
          offlineDb.handleRead = vi.fn().mockResolvedValue(['read']);
          offlineDb.handleMemberEvent = vi.fn().mockResolvedValue(['member']);
          offlineDb.handleChannelVisibilityEvent = vi
            .fn()
            .mockResolvedValue(['channel-visibility']);
          offlineDb.handleChannelTruncatedEvent = vi
            .fn()
            .mockResolvedValue(['truncate-channel']);
          offlineDb.handleChannelRewoundEvent = vi
            .fn()
            .mockResolvedValue(['rewind-channel']);
          offlineDb.upsertChannelData.mockResolvedValue(['upsert-channel']);
          offlineDb.deleteChannel.mockResolvedValue(['delete-channel']);
          offlineDb.handleDraftEvent = vi.fn().mockResolvedValue(['draft']);
        });

        afterEach(() => {
          vi.resetAllMocks();
        });

        it.each([
          ['reaction.new', 'handleReactionEvent', 'reaction'],
          ['reaction.deleted', 'handleReactionEvent', 'reaction'],
          ['reaction.updated', 'handleReactionEvent', 'reaction'],
          ['message.new', 'handleNewMessage', 'new-message'],
          ['message.deleted', 'handleDeleteMessage', 'delete-message'],
          ['message.updated', 'handleMessageUpdatedEvent', 'update-message'],
          ['message.undeleted', 'handleMessageUpdatedEvent', 'update-message'],
          ['message.read', 'handleRead', 'read'],
          ['notification.mark_read', 'handleRead', 'read'],
          ['notification.mark_unread', 'handleRead', 'read'],
          ['member.added', 'handleMemberEvent', 'member'],
          ['member.removed', 'handleMemberEvent', 'member'],
          ['member.updated', 'handleMemberEvent', 'member'],
          ['channel.hidden', 'handleChannelVisibilityEvent', 'channel-visibility'],
          ['channel.visible', 'handleChannelVisibilityEvent', 'channel-visibility'],
          ['channel.updated', 'upsertChannelData', 'upsert-channel'],
          ['draft.updated', 'handleDraftEvent', 'draft'],
          ['draft.deleted', 'handleDraftEvent', 'draft'],
          ['notification.message_new', 'upsertChannelData', 'upsert-channel'],
          ['notification.added_to_channel', 'upsertChannelData', 'upsert-channel'],
          ['channel.deleted', 'deleteChannel', 'delete-channel'],
          ['notification.channel_deleted', 'deleteChannel', 'delete-channel'],
          ['notification.removed_from_channel', 'deleteChannel', 'delete-channel'],
          ['channel.truncated', 'handleChannelTruncatedEvent', 'truncate-channel'],
          ['channel.rewound', 'handleChannelRewoundEvent', 'rewind-channel'],
          ['notification.channel_rewound', 'handleChannelRewoundEvent', 'rewind-channel'],
        ])(
          'handles event type %s by calling %s',
          async (type, method, expectedResult) => {
            const event = { ...dummyEvent, type } as Event;

            const result = await offlineDb.handleEvent({ event });

            let queryInput: Record<string, unknown> = { event, execute: true };

            if (['message.read', 'notification.mark_read'].includes(type)) {
              queryInput.unreadMessages = 0;
            }

            if (
              [
                'channel.updated',
                'notification.message_new',
                'notification.added_to_channel',
              ].includes(type)
            ) {
              queryInput = { channel: event.channel!, execute: true };
            }

            if (
              [
                'channel.deleted',
                'notification.channel_deleted',
                'notification.removed_from_channel',
              ].includes(type)
            ) {
              queryInput = { cid: event.channel!.cid, execute: true };
            }

            expect(result).toEqual([expectedResult]);
            expect(offlineDb[method as keyof typeof offlineDb]).toHaveBeenCalledWith(
              queryInput,
            );
          },
        );

        it.each([
          ['notification.mark_unread', { soft_unread: true, unread_messages: 0 }],
          ['notification.soft_unread_cleared', {}],
        ])(
          'routes %s without a message to handleSoftUnread, not handleRead',
          async (type, fields) => {
            // A soft mark may leave `last_read_at` out, so `handleRead` would move `last_read` to
            // the event's time.
            offlineDb.handleSoftUnread = vi.fn().mockResolvedValue(['soft-unread']);
            const event = { ...dummyEvent, ...fields, type } as Event;

            const result = await offlineDb.handleEvent({ event, execute: false });

            expect(result).toEqual(['soft-unread']);
            expect(offlineDb.handleSoftUnread).toHaveBeenCalledWith({
              event,
              execute: false,
            });
            expect(offlineDb.handleRead).not.toHaveBeenCalled();
          },
        );

        it('skips a thread mark unread, keeping the channel read row', async () => {
          // The event carries the thread's unread count and read time, which belong to the thread.
          const event = {
            ...dummyEvent,
            type: 'notification.mark_unread',
            thread_id: 'parent-message-id',
            unread_messages: 3,
            last_read_at: 1_000_000_000,
          } as unknown as Event;

          const result = await offlineDb.handleEvent({ event });

          expect(result).toEqual([]);
          expect(offlineDb.handleRead).not.toHaveBeenCalled();
        });

        it('passes execute=false correctly to delegated method', async () => {
          const event = { ...dummyEvent, type: 'reaction.new' } as Event;
          await offlineDb.handleEvent({ event, execute: false });

          expect(offlineDb.handleReactionEvent).toHaveBeenCalledWith({
            event,
            execute: false,
          });
        });

        it('returns empty query array if event type is unhandled', async () => {
          // @ts-ignore
          const event = { type: 'unknown.event' } as Event;
          const result = await offlineDb.handleEvent({ event });
          expect(result).toEqual([]);
        });

        it.each([
          ['channel.updated'],
          ['notification.message_new'],
          ['notification.added_to_channel'],
        ])('does not call upsertChannelData if channel is missing', async (type) => {
          const event = { type, channel: undefined } as unknown as Event;
          const result = await offlineDb.handleEvent({ event });
          expect(result).toEqual([]);
          expect(offlineDb.upsertChannelData).not.toHaveBeenCalled();
        });

        it.each([
          ['channel.deleted'],
          ['notification.channel_deleted'],
          ['notification.removed_from_channel'],
        ])('does not call deleteChannel if channel is missing', async (type) => {
          const event = { type, channel: undefined } as unknown as Event;
          const result = await offlineDb.handleEvent({ event });
          expect(result).toEqual([]);
          expect(offlineDb.deleteChannel).not.toHaveBeenCalled();
        });

        describe('a late deletion event, of a channel created again since', () => {
          const cid = 'messaging:again';
          const deletedAt = 1_700_000_000_000_000_000;
          const deletion = (type: string) =>
            ({ type, cid, channel: { cid, deleted_at: deletedAt } }) as unknown as Event;
          const loadChannel = (truncated_at: number) =>
            client.hydrateChannels([
              generateChannel({
                channel: {
                  id: 'again',
                  own_capabilities: [],
                  truncated_at,
                  type: 'messaging',
                },
              } as unknown as ChannelAPIResponse),
            ]);

          it.each([['channel.deleted'], ['notification.channel_deleted']])(
            'keeps the rows of the loaded channel (%s)',
            async (type) => {
              // a soft delete truncates the channel at `deleted_at`, and re-creating it keeps that
              loadChannel(deletedAt);

              expect(await offlineDb.handleEvent({ event: deletion(type) })).toEqual([]);
              expect(offlineDb.deleteChannel).not.toHaveBeenCalled();
              expect(offlineDb.getChannels).not.toHaveBeenCalled();
            },
          );

          it('keeps the stored rows of a channel no instance has loaded', async () => {
            offlineDb.getChannels.mockResolvedValue([
              { channel: { cid, truncated_at: deletedAt }, members: [], messages: [] },
            ]);

            const result = await offlineDb.handleEvent({
              event: deletion('channel.deleted'),
            });

            expect(result).toEqual([]);
            expect(offlineDb.getChannels).toHaveBeenCalledWith({
              cids: [cid],
              userId: client.userId,
            });
            expect(offlineDb.deleteChannel).not.toHaveBeenCalled();
          });

          it('deletes a channel truncated before the deletion', async () => {
            loadChannel(deletedAt - 1_000_000_000);

            const result = await offlineDb.handleEvent({
              event: deletion('channel.deleted'),
            });

            expect(result).toEqual(['delete-channel']);
          });

          it('deletes the stored rows when they predate the deletion', async () => {
            offlineDb.getChannels.mockResolvedValue([
              { channel: { cid }, members: [], messages: [] },
            ]);

            const result = await offlineDb.handleEvent({
              event: deletion('channel.deleted'),
            });

            expect(result).toEqual(['delete-channel']);
          });
        });

        describe('message.read_locally', () => {
          it('routes to handleRead for a read-events-disabled channel when localUnreadCountEnabled is on', async () => {
            client.config.setConfig('channel', {
              readEvents: { localUnreadCountEnabled: true },
            });
            const localChannelResponse = generateChannel({
              channel: { id: 'local-read', own_capabilities: [], type: 'messaging' },
            } as unknown as ChannelAPIResponse);
            client.hydrateChannels([localChannelResponse]);
            const event = {
              ...dummyEvent,
              type: 'message.read_locally',
              cid: localChannelResponse.channel.cid,
            } as Event;

            const result = await offlineDb.handleEvent({ event });

            expect(offlineDb.handleRead).toHaveBeenCalledWith({
              event,
              unreadMessages: 0,
              execute: true,
            });
            expect(result).toEqual(['read']);
          });

          it('routes to handleRead for a non-member (read events on, no mark-read) when localUnreadCountEnabled is on', async () => {
            client.config.setConfig('channel', {
              readEvents: { localUnreadCountEnabled: true },
            });
            const nonMemberResponse = generateChannel({
              channel: {
                id: 'non-member-read-locally',
                own_capabilities: ['read-events'],
                type: 'messaging',
              },
            } as unknown as ChannelAPIResponse);
            client.hydrateChannels([nonMemberResponse]);
            const event = {
              ...dummyEvent,
              type: 'message.read_locally',
              cid: nonMemberResponse.channel.cid,
            } as Event;

            const result = await offlineDb.handleEvent({ event });

            expect(offlineDb.handleRead).toHaveBeenCalledWith({
              event,
              unreadMessages: 0,
              execute: true,
            });
            expect(result).toEqual(['read']);
          });

          it('is a no-op when the user can mark the channel read', async () => {
            client.config.setConfig('channel', {
              readEvents: { localUnreadCountEnabled: true },
            });
            const readEventsResponse = generateChannel({
              channel: {
                id: 'read-events-on',
                own_capabilities: ['read-events', 'mark-read' as ChannelOwnCapability],
                type: 'messaging',
              },
            } as ChannelAPIResponse);
            client.hydrateChannels([readEventsResponse]);
            const event = {
              ...dummyEvent,
              type: 'message.read_locally',
              cid: readEventsResponse.channel.cid,
            } as Event;

            const result = await offlineDb.handleEvent({ event });

            expect(offlineDb.handleRead).not.toHaveBeenCalled();
            expect(result).toEqual([]);
          });

          it('is a no-op when localUnreadCountEnabled is off', async () => {
            const localChannelResponse = generateChannel({
              channel: { id: 'local-read-off', own_capabilities: [], type: 'messaging' },
            } as ChannelAPIResponse);
            client.hydrateChannels([localChannelResponse]);
            const event = {
              ...dummyEvent,
              type: 'message.read_locally',
              cid: localChannelResponse.channel.cid,
            } as Event;

            const result = await offlineDb.handleEvent({ event });

            expect(offlineDb.handleRead).not.toHaveBeenCalled();
            expect(result).toEqual([]);
          });
        });

        describe('thread reads', () => {
          const threadEvent = (type: string) =>
            ({
              ...dummyEvent,
              type,
              thread: { parent_message_id: 'parent-message-id' },
            }) as unknown as Event;

          it('is a no-op for message.read carrying a thread', async () => {
            const event = threadEvent('message.read');

            const result = await offlineDb.handleEvent({ event });

            expect(offlineDb.handleRead).not.toHaveBeenCalled();
            expect(result).toEqual([]);
          });

          // `handleRead` writes `unread_messages: 0` for this event type too, so a
          // thread-scoped `notification.mark_read` would zero the whole channel just the same.
          it('is a no-op for notification.mark_read carrying a thread', async () => {
            const event = threadEvent('notification.mark_read');

            const result = await offlineDb.handleEvent({ event });

            expect(offlineDb.handleRead).not.toHaveBeenCalled();
            expect(result).toEqual([]);
          });
        });
      });
    });

    describe('queueing and execution of pending tasks', () => {
      it('shouldSkipQueueingTask', () => {
        const shouldSkipQueueingTask = (offlineDb as any)['shouldSkipQueueingTask'].bind(
          offlineDb,
        );

        // The offline replay path surfaces a `StreamAPIError`, which exposes the Stream error code
        // at the top-level `code` (copied from `response.data.code` by the api-client) alongside a
        // `response`. `shouldSkipQueueingTask` is `!isEphemeral`, so a task is skipped only when the
        // server responded with a NON-retryable code; retryable codes and pure network/connection
        // failures (no `response`) are kept in the queue for a later retry.
        const serverError = (code: number) =>
          ({ code, response: {} }) as unknown as AxiosError;

        // Retryable server codes → ephemeral → keep queued (do NOT skip).
        expect(shouldSkipQueueingTask(serverError(9))).toBe(false); // RateLimitError
        expect(shouldSkipQueueingTask(serverError(23))).toBe(false); // RequestTimeoutError

        // Non-retryable server codes → skip (a retry would never succeed).
        expect(shouldSkipQueueingTask(serverError(4))).toBe(true); // InputError
        expect(shouldSkipQueueingTask(serverError(17))).toBe(true); // NotAllowedError

        // Unknown server code (not in APIErrorCodes) → treated as non-retryable → skip.
        expect(shouldSkipQueueingTask(serverError(999))).toBe(true);

        // Network/connection failure — server never responded → ephemeral → keep queued.
        expect(shouldSkipQueueingTask({} as AxiosError)).toBe(false);

        // Caller cancelled via `StreamRequestOptions.signal`. Also has no `response`, but it is a
        // deliberate rejection rather than a transient failure, so it is skipped — queueing it
        // would replay on reconnect the very request the caller aborted.
        expect(shouldSkipQueueingTask(new CanceledError('canceled') as AxiosError)).toBe(
          true,
        );
      });

      describe('queueTask', () => {
        let executeTaskSpy: MockInstance;
        let shouldSkipSpy: MockInstance;
        let addPendingTaskSpy: MockInstance;
        let handleAddPendingTaskSpy: MockInstance;
        let mockResponse: { ok: boolean };

        const task = generatePendingTask('send-message') as PendingTask;

        beforeEach(() => {
          mockResponse = { ok: true };
          executeTaskSpy = vi
            .spyOn(offlineDb as any, 'executeTask')
            .mockResolvedValue(mockResponse);
          shouldSkipSpy = vi.spyOn(offlineDb as any, 'shouldSkipQueueingTask');
          addPendingTaskSpy = vi.spyOn(offlineDb, 'addPendingTask');
          handleAddPendingTaskSpy = vi.spyOn(offlineDb, 'handleAddPendingTask');
          client.wsConnection = { isHealthy: true } as StableWSConnection;
        });

        afterEach(() => {
          vi.resetAllMocks();
        });

        it('should execute the task and return its result if successful', async () => {
          const addPendingTaskSpy = vi.spyOn(offlineDb, 'addPendingTask');

          const result = await offlineDb.queueTask({ task });

          expect(result).toEqual(mockResponse);
          expect(executeTaskSpy).toHaveBeenCalledWith({ task });
          expect(addPendingTaskSpy).not.toHaveBeenCalled();
        });

        it('should add the task as pending immediately and not try to execute if we are offline', async () => {
          client.wsConnection = { isHealthy: false } as StableWSConnection;
          const addPendingTaskSpy = vi.spyOn(offlineDb, 'addPendingTask');

          let result;
          try {
            result = await offlineDb.queueTask({ task });
          } catch (e) {
            expect((e as OfflineError).message).to.equal(
              'Cannot execute task because the connection has been lost.',
            );
          }

          expect(result).toBeUndefined();
          expect(executeTaskSpy).not.toHaveBeenCalled();
          expect(handleAddPendingTaskSpy).toHaveBeenCalledWith({ task });
        });

        it('should add task and rethrow if executeTask throws non-skippable error', async () => {
          const error = {
            isAxiosError: true,
            response: { data: { code: 999 } },
          } as AxiosError<APIError>;

          shouldSkipSpy.mockReturnValue(false);
          executeTaskSpy.mockRejectedValue(error);

          await expect(offlineDb.queueTask({ task })).rejects.toEqual(error);

          expect(handleAddPendingTaskSpy).toHaveBeenCalledWith({ task });
          expect(shouldSkipSpy).toHaveBeenCalledWith(error);
        });

        it('should not add task if error is skippable', async () => {
          const error = {
            isAxiosError: true,
            response: { data: { code: 4 } },
          } as AxiosError<APIError>;

          shouldSkipSpy.mockReturnValue(true);
          executeTaskSpy.mockRejectedValue(error);

          await expect(offlineDb.queueTask({ task })).rejects.toThrow();

          expect(addPendingTaskSpy).not.toHaveBeenCalled();
          expect(shouldSkipSpy).toHaveBeenCalledWith(error);
        });
      });

      describe('handleAddPendingTask', () => {
        it('adds regular pending tasks as-is', async () => {
          const task = generatePendingTask('send-message') as PendingTask;
          const addPendingTaskSpy = vi.spyOn(offlineDb, 'addPendingTask');

          await offlineDb.handleAddPendingTask({ task });

          expect(addPendingTaskSpy).toHaveBeenCalledWith(task);
        });

        describe('send-message-mark', () => {
          const markTask = (type: string) =>
            ({
              channelId: 'channel-id',
              channelType: 'messaging',
              messageId: 'msg-123',
              payload: [{ id: 'msg-123' }, { type }],
              type: 'send-message-mark',
            }) as PendingTask;

          it('adds a mark when none is queued for the message', async () => {
            const task = markTask('played');
            const getPendingTasksSpy = vi
              .spyOn(offlineDb, 'getPendingTasks')
              .mockResolvedValue([]);
            const addPendingTaskSpy = vi.spyOn(offlineDb, 'addPendingTask');

            await offlineDb.handleAddPendingTask({ task });

            expect(getPendingTasksSpy).toHaveBeenCalledWith({ messageId: 'msg-123' });
            expect(addPendingTaskSpy).toHaveBeenCalledWith(task);
          });

          it('does not queue a mark of a type already queued for the message', async () => {
            vi.spyOn(offlineDb, 'getPendingTasks').mockResolvedValue([
              { ...markTask('played'), id: 1 },
            ]);
            const addPendingTaskSpy = vi.spyOn(offlineDb, 'addPendingTask');

            await offlineDb.handleAddPendingTask({ task: markTask('played') });

            expect(addPendingTaskSpy).not.toHaveBeenCalled();
          });

          it('adds a mark of a different type', async () => {
            const task = markTask('seen');
            vi.spyOn(offlineDb, 'getPendingTasks').mockResolvedValue([
              { ...markTask('played'), id: 1 },
            ]);
            const addPendingTaskSpy = vi.spyOn(offlineDb, 'addPendingTask');

            await offlineDb.handleAddPendingTask({ task });

            expect(addPendingTaskSpy).toHaveBeenCalledWith(task);
          });
        });

        it('adds replayable update-message tasks as-is when nothing is queued for the message', async () => {
          const task = generatePendingTask('update-message') as PendingTask;
          const addPendingTaskSpy = vi.spyOn(offlineDb, 'addPendingTask');
          const getPendingTasksSpy = vi
            .spyOn(offlineDb, 'getPendingTasks')
            .mockResolvedValue([]);
          const updatePendingTaskSpy = vi.spyOn(offlineDb, 'updatePendingTask');

          await offlineDb.handleAddPendingTask({ task });

          expect(getPendingTasksSpy).toHaveBeenCalled();
          expect(addPendingTaskSpy).toHaveBeenCalledWith(task);
          expect(updatePendingTaskSpy).not.toHaveBeenCalled();
        });

        it('does not persist a non-replayable update-message task with nothing to fold into', async () => {
          const task = generatePendingTask(
            'update-message',
            1,
            {},
            {
              message: {
                id: 'msg-123',
                attachments: [{ type: 'image', image_url: 'file://local-image.jpg' }],
              },
            },
          ) as PendingTask;
          vi.spyOn(offlineDb, 'getPendingTasks').mockResolvedValue([]);
          const addPendingTaskSpy = vi.spyOn(offlineDb, 'addPendingTask');
          const updatePendingTaskSpy = vi.spyOn(offlineDb, 'updatePendingTask');

          await offlineDb.handleAddPendingTask({ task });

          expect(addPendingTaskSpy).not.toHaveBeenCalled();
          expect(updatePendingTaskSpy).not.toHaveBeenCalled();
        });

        // The replayability guard protects a STANDALONE `update-message` replay, which would send a
        // `file://` path to the server verbatim. A fold issues no update at all - it rewrites a queued
        // send that already carries those same local URIs - so running the guard first discarded edits
        // that were safe.
        it('folds a non-replayable edit into a queued send-message task rather than dropping it', async () => {
          const task = generatePendingTask(
            'update-message',
            1,
            {},
            {
              message: {
                id: 'msg-123',
                attachments: [{ type: 'image', image_url: 'file://local-image.jpg' }],
                text: 'edited caption',
              },
            },
          ) as PendingTask;
          vi.spyOn(offlineDb, 'getPendingTasks').mockResolvedValue([
            {
              id: 7,
              messageId: 'msg-123',
              payload: [
                {
                  message: {
                    id: 'msg-123',
                    attachments: [{ type: 'image', image_url: 'file://local-image.jpg' }],
                    text: 'original caption',
                  },
                },
              ],
              type: 'send-message',
            } as PendingTask,
          ]);
          const addPendingTaskSpy = vi.spyOn(offlineDb, 'addPendingTask');
          const updatePendingTaskSpy = vi.spyOn(offlineDb, 'updatePendingTask');

          await offlineDb.handleAddPendingTask({ task });

          expect(addPendingTaskSpy).not.toHaveBeenCalled();
          expect(updatePendingTaskSpy).toHaveBeenCalledWith({
            id: 7,
            task: expect.objectContaining({ id: 7, type: 'send-message' }),
          });
          expect(updatePendingTaskSpy.mock.calls[0][0].task.payload[0].message.text).toBe(
            'edited caption',
          );
        });

        // Both payloads reaching the queue have been through `localMessageToNewMessagePayload`, so
        // `mentioned_users` is already a list of ids. Normalizing a second time inside the fold would
        // map `.id` over those strings and write `[undefined]` - silently dropping the mentions from a
        // message that has not been sent yet.
        it('folds the edit without re-normalizing an already-flattened payload', async () => {
          const task = generatePendingTask(
            'update-message',
            1,
            {},
            {
              message: {
                id: 'msg-123',
                mentioned_users: ['alice'],
                text: 'edited @alice',
              },
            },
          ) as PendingTask;
          vi.spyOn(offlineDb, 'getPendingTasks').mockResolvedValue([
            {
              id: 7,
              messageId: 'msg-123',
              payload: [
                {
                  message: { id: 'msg-123', mentioned_users: [], text: 'original' },
                  skip_enrich_url: true,
                },
              ],
              type: 'send-message',
            } as PendingTask,
          ]);
          const updatePendingTaskSpy = vi.spyOn(offlineDb, 'updatePendingTask');
          const addPendingTaskSpy = vi.spyOn(offlineDb, 'addPendingTask');

          await offlineDb.handleAddPendingTask({ task });

          expect(updatePendingTaskSpy).toHaveBeenCalledWith({
            id: 7,
            task: expect.objectContaining({
              id: 7,
              messageId: 'msg-123',
              type: 'send-message',
            }),
          });
          // `skip_enrich_url` survives: the fold rewrites the message, not the send request.
          expect(updatePendingTaskSpy.mock.calls[0][0].task.payload[0]).toEqual({
            message: {
              id: 'msg-123',
              mentioned_users: ['alice'],
              text: 'edited @alice',
            },
            skip_enrich_url: true,
          });
          expect(addPendingTaskSpy).not.toHaveBeenCalled();
        });

        // A task read back from the DB always carries its row id, so this is unreachable in practice.
        // It is asserted because the alternative - re-adding the rewritten task - would queue a SECOND
        // send for a message that already has one.
        it('queues the edit rather than duplicating a send task that has no row to rewrite', async () => {
          const task = generatePendingTask(
            'update-message',
            1,
            {},
            { message: { id: 'msg-123', text: 'edited' } },
          ) as PendingTask;
          vi.spyOn(offlineDb, 'getPendingTasks').mockResolvedValue([
            {
              messageId: 'msg-123',
              payload: [{ message: { id: 'msg-123', text: 'original' } }],
              type: 'send-message',
            } as PendingTask,
          ]);
          const updatePendingTaskSpy = vi.spyOn(offlineDb, 'updatePendingTask');
          const addPendingTaskSpy = vi.spyOn(offlineDb, 'addPendingTask');

          await offlineDb.handleAddPendingTask({ task });

          expect(updatePendingTaskSpy).not.toHaveBeenCalled();
          expect(addPendingTaskSpy).toHaveBeenCalledWith(task);
        });

        it('queues the edit on its own when the message has no pending send-message task', async () => {
          client.wsConnection = { isHealthy: false } as StableWSConnection;
          const task = generatePendingTask(
            'update-message',
            1,
            {},
            {
              message: {
                id: 'msg-123',
                text: 'edited',
              },
            },
          ) as PendingTask;
          vi.spyOn(offlineDb, 'getPendingTasks').mockResolvedValue([
            generatePendingTask('delete-message', 3, {
              messageId: 'msg-123',
            }) as PendingTask,
          ]);
          const addPendingTaskSpy = vi.spyOn(offlineDb, 'addPendingTask');
          const updatePendingTaskSpy = vi.spyOn(offlineDb, 'updatePendingTask');

          await offlineDb.handleAddPendingTask({ task });

          expect(addPendingTaskSpy).toHaveBeenCalledWith(task);
          expect(updatePendingTaskSpy).not.toHaveBeenCalled();
        });

        // The regression this guards: a task payload is built by `localMessageToNewMessagePayload`,
        // which strips `status`. Keying the fold on the payload's status meant it never fired outside
        // of hand-written tests, and a replay sent the original text and then edited it.
        it('folds the edit into a queued send-message task whose payload carries no status', async () => {
          const task = generatePendingTask(
            'update-message',
            1,
            {},
            { message: { id: 'msg-123', text: 'edited' } },
          ) as PendingTask;
          vi.spyOn(offlineDb, 'getPendingTasks').mockResolvedValue([
            {
              id: 7,
              messageId: 'msg-123',
              payload: [
                { message: { id: 'msg-123', text: 'original' }, skip_enrich_url: true },
              ],
              type: 'send-message',
            } as PendingTask,
          ]);
          const addPendingTaskSpy = vi.spyOn(offlineDb, 'addPendingTask');
          const updatePendingTaskSpy = vi.spyOn(offlineDb, 'updatePendingTask');

          await offlineDb.handleAddPendingTask({ task });

          expect(addPendingTaskSpy).not.toHaveBeenCalled();
          expect(updatePendingTaskSpy).toHaveBeenCalledWith({
            id: 7,
            task: expect.objectContaining({
              id: 7,
              type: 'send-message',
              payload: [
                { message: { id: 'msg-123', text: 'edited' }, skip_enrich_url: true },
              ],
            }),
          });
        });

        // The same fold, driven through the production chain rather than a hand-built payload: the
        // full edit's default request queues the task, and `client.updateMessage` is only the wire.
        it('folds an edit made through messageOperations.update into the queued send-message task', async () => {
          client.setOfflineDBApi(offlineDb);
          client.wsConnection = { isHealthy: false } as StableWSConnection;
          // The wire call, stubbed so neither the queued attempt nor the direct fallback reaches the
          // network.
          vi.spyOn(client, 'updateMessage').mockRejectedValue(new Error('offline'));
          const editedMessage = {
            id: 'msg-123',
            cid: 'messaging:channel123',
            created_at: convertDateToTimestamp(new Date()),
            pinned_at: null,
            status: 'failed',
            text: 'A edited',
            type: 'regular',
            updated_at: convertDateToTimestamp(new Date()),
          } as unknown as LocalMessage;
          vi.spyOn(offlineDb, 'getPendingTasks').mockResolvedValue([
            {
              id: 7,
              messageId: 'msg-123',
              payload: [{ message: { id: 'msg-123', text: 'A' } }],
              type: 'send-message',
            } as PendingTask,
          ]);
          const addPendingTaskSpy = vi.spyOn(offlineDb, 'addPendingTask');
          const updatePendingTaskSpy = vi.spyOn(offlineDb, 'updatePendingTask');

          await client
            .channel('messaging', 'channel123')
            .messageOperations.update({ localMessage: editedMessage })
            .catch(() => undefined);

          expect(addPendingTaskSpy).not.toHaveBeenCalled();
          expect(updatePendingTaskSpy).toHaveBeenCalledWith({
            id: 7,
            task: expect.objectContaining({
              id: 7,
              type: 'send-message',
              payload: [
                { message: expect.objectContaining({ id: 'msg-123', text: 'A edited' }) },
              ],
            }),
          });
        });
      });

      describe('executeTask', () => {
        let mockChannel: Channel;
        let updateMessageSpy: MockInstance;
        let deleteMessageSpy: MockInstance;
        let sendReactionSpy: MockInstance;
        let deleteReactionSpy: MockInstance;
        let clientChannelSpy: MockInstance;

        beforeEach(() => {
          mockChannel = {
            initialized: true,
            watch: vi.fn(),
            sendMessage: vi.fn(),
            _createDraft: vi.fn(),
            _deleteDraft: vi.fn(),
            messagePaginator: { trackLatestMessage: vi.fn() },
          } as unknown as Channel;

          updateMessageSpy = vi
            .spyOn(client, 'updateMessage')
            .mockImplementation(vi.fn());
          deleteMessageSpy = vi
            .spyOn(client, 'deleteMessage')
            .mockImplementation(vi.fn());
          sendReactionSpy = vi.spyOn(client, 'sendReaction').mockImplementation(vi.fn());
          deleteReactionSpy = vi
            .spyOn(client, 'deleteReaction')
            .mockImplementation(vi.fn());
          clientChannelSpy = vi
            .spyOn(client.channelManager, 'ensure')
            .mockReturnValue(mockChannel);
        });

        afterEach(() => {
          vi.resetAllMocks();
        });

        it('should call updateMessage for update-message task', async () => {
          const task = generatePendingTask('update-message') as PendingTask;

          await offlineDb['executeTask']({ task });

          expect(updateMessageSpy).toHaveBeenCalledWith(...task.payload);
          expect(clientChannelSpy).not.toHaveBeenCalled();
        });

        it('should call deleteMessage for delete-message task', async () => {
          const task = generatePendingTask('delete-message') as PendingTask;

          await offlineDb['executeTask']({ task });

          expect(deleteMessageSpy).toHaveBeenCalledWith(...task.payload);
        });

        it('should call client.sendReaction for send-reaction task', async () => {
          const task = generatePendingTask('send-reaction') as PendingTask;

          await offlineDb['executeTask']({ task });

          // A reaction is message-scoped, so its replay needs no channel instance.
          expect(clientChannelSpy).not.toHaveBeenCalled();
          expect(sendReactionSpy).toHaveBeenCalledWith(...task.payload);
        });

        // A task payload is the replayed method's argument list, so it carries that method's
        // trailing `requestOptions` too.
        it('forwards requestOptions queued in the payload on replay', async () => {
          const controller = new AbortController();
          const task = generatePendingTask('send-reaction') as PendingTask;
          const taskWithOptions = {
            ...task,
            payload: [task.payload[0], task.payload[1], { signal: controller.signal }],
          } as PendingTask;

          await offlineDb['executeTask']({ task: taskWithOptions });

          expect(sendReactionSpy).toHaveBeenCalledWith(task.payload[0], task.payload[1], {
            signal: controller.signal,
          });
        });

        // An omitted middle argument - a soft delete has no `request` - comes back from JSON as `null`,
        // and only `undefined` stands in for an optional parameter.
        it('replays a persisted null argument as undefined', async () => {
          const task = generatePendingTask('delete-message') as PendingTask;
          const persisted = JSON.parse(
            JSON.stringify({ ...task, payload: [task.payload[0], undefined, undefined] }),
          ) as PendingTask;
          expect(persisted.payload).toEqual([task.payload[0], null, null]);

          await offlineDb['executeTask']({ task: persisted });

          expect(deleteMessageSpy).toHaveBeenCalledWith(
            task.payload[0],
            undefined,
            undefined,
          );
        });

        // A task that reached the pending-tasks table was serialized, so its signal revives as
        // an inert `{}`. Replay must still go through - ApiClient is what drops the dead signal.
        it('replays a task whose persisted signal did not survive serialization', async () => {
          const task = generatePendingTask('send-reaction') as PendingTask;
          const persisted = JSON.parse(
            JSON.stringify({
              ...task,
              payload: [
                task.payload[0],
                task.payload[1],
                { signal: new AbortController().signal },
              ],
            }),
          ) as PendingTask;

          await offlineDb['executeTask']({ task: persisted });

          expect(sendReactionSpy).toHaveBeenCalledWith(
            persisted.payload[0],
            persisted.payload[1],
            { signal: {} },
          );
        });

        // Cancelling is not a way to shed a task: an aborted request is a definitive rejection, so
        // `queueTask` must not stash it for replay on reconnect.
        it('does not queue a task whose request the caller cancelled', async () => {
          const handleAddPendingTaskSpy = vi
            .spyOn(offlineDb as any, 'handleAddPendingTask')
            .mockResolvedValue(undefined);
          (client as any).wsConnection = { isHealthy: true };
          sendReactionSpy.mockRejectedValue(new CanceledError('canceled'));
          const task = generatePendingTask('send-reaction') as PendingTask;

          await expect(offlineDb.queueTask({ task })).rejects.toThrow(CanceledError);

          expect(handleAddPendingTaskSpy).not.toHaveBeenCalled();
        });

        // Contrast: a genuine network failure is transient, so it IS queued.
        it('queues a task that failed on a network error', async () => {
          const handleAddPendingTaskSpy = vi
            .spyOn(offlineDb as any, 'handleAddPendingTask')
            .mockResolvedValue(undefined);
          (client as any).wsConnection = { isHealthy: true };
          sendReactionSpy.mockRejectedValue(new Error('network down'));
          const task = generatePendingTask('send-reaction') as PendingTask;

          await expect(offlineDb.queueTask({ task })).rejects.toThrow('network down');

          expect(handleAddPendingTaskSpy).toHaveBeenCalledTimes(1);
        });

        it('should call client.deleteReaction for delete-reaction task', async () => {
          const task = generatePendingTask('delete-reaction') as PendingTask;

          await offlineDb['executeTask']({ task });

          expect(deleteReactionSpy).toHaveBeenCalledWith(...task.payload);
        });

        // `deleteReaction` has no request of its own, so its `requestOptions` sits behind an unused
        // `_request` slot. That slot persists as `null` and has to come back as `undefined`, with
        // the options still in third position.
        it('replays a persisted delete-reaction with requestOptions behind the empty request slot', async () => {
          const task = generatePendingTask('delete-reaction') as PendingTask;
          const persisted = JSON.parse(
            JSON.stringify({
              ...task,
              payload: [task.payload[0], undefined, { timeout: 5000 }],
            }),
          ) as PendingTask;
          expect(persisted.payload).toEqual([task.payload[0], null, { timeout: 5000 }]);

          await offlineDb['executeTask']({ task: persisted });

          expect(deleteReactionSpy).toHaveBeenCalledWith(task.payload[0], undefined, {
            timeout: 5000,
          });
        });

        it('should call _createDraft for create-reaction task', async () => {
          const task = generatePendingTask('create-draft') as PendingTask;

          await offlineDb['executeTask']({ task });

          expect(mockChannel._createDraft).toHaveBeenCalledWith(...task.payload);
        });

        it('should call _deleteDraft for delete-draft task', async () => {
          const task = generatePendingTask('delete-draft') as PendingTask;

          await offlineDb['executeTask']({ task });

          expect(mockChannel._deleteDraft).toHaveBeenCalledWith(...task.payload);
        });

        it('should call sendMessage and track the latest message if isPendingTask is true', async () => {
          const task = generatePendingTask('send-message') as PendingTask;

          const messageResponse = { message: { id: 'msg1', text: 'hello' } };
          // no idea why this complains, the test works just fine
          // @ts-ignore
          mockChannel.sendMessage.mockResolvedValue(messageResponse);

          await offlineDb['executeTask']({ task }, true);

          expect(mockChannel.sendMessage).toHaveBeenCalledWith(...task.payload);
          expect(mockChannel.messagePaginator.trackLatestMessage).toHaveBeenCalledWith(
            expect.objectContaining({ id: 'msg1' }),
          );
        });

        it('should throw error for unknown task type', async () => {
          const task = {
            type: 'unknown-task-type',
            payload: [],
            channelId: 'cid',
            channelType: 'messaging',
          };

          // @ts-ignore
          await expect(offlineDb['executeTask']({ task })).rejects.toThrow(
            /Tried to execute invalid pending task type/,
          );
        });
      });

      describe('executePendingTasks', () => {
        let getPendingTasksSpy: MockInstance;
        let executeTaskSpy: MockInstance;
        let shouldSkipSpy: MockInstance;
        let deletePendingTaskSpy: MockInstance;

        const task1 = generatePendingTask('send-message', 1) as PendingTask;
        const task2 = generatePendingTask('send-reaction', 2) as PendingTask;
        const skippableError = {
          isAxiosError: true,
          response: { data: { code: 4 } },
        } as AxiosError<APIError>;

        beforeEach(() => {
          getPendingTasksSpy = vi
            .spyOn(offlineDb, 'getPendingTasks')
            .mockResolvedValue([task1, task2]);
          executeTaskSpy = vi
            .spyOn(offlineDb as any, 'executeTask')
            .mockResolvedValue(undefined);
          shouldSkipSpy = vi.spyOn(offlineDb as any, 'shouldSkipQueueingTask');
          deletePendingTaskSpy = vi.spyOn(offlineDb, 'deletePendingTask');
        });

        afterEach(() => {
          vi.resetAllMocks();
        });

        it('should execute all tasks and delete them if successful', async () => {
          await offlineDb.executePendingTasks();

          expect(getPendingTasksSpy).toHaveBeenCalled();
          expect(executeTaskSpy).toHaveBeenCalledTimes(2);
          expect(executeTaskSpy).toHaveBeenCalledWith({ task: task1 }, true);
          expect(executeTaskSpy).toHaveBeenCalledWith({ task: task2 }, true);

          expect(deletePendingTaskSpy).toHaveBeenCalledTimes(2);
          expect(deletePendingTaskSpy).toHaveBeenCalledWith({ id: 1 });
          expect(deletePendingTaskSpy).toHaveBeenCalledWith({ id: 2 });
        });

        it('should not delete the task if error is non-skippable', async () => {
          executeTaskSpy.mockRejectedValueOnce({
            isAxiosError: true,
            response: { data: { code: 999 } },
          });
          shouldSkipSpy.mockReturnValueOnce(false);

          await offlineDb.executePendingTasks();

          expect(deletePendingTaskSpy).toHaveBeenCalledTimes(1); // only task2 was deleted
          expect(deletePendingTaskSpy).toHaveBeenCalledWith({ id: 2 });
        });

        it('should delete the task if error is skippable', async () => {
          executeTaskSpy.mockRejectedValueOnce(skippableError);
          shouldSkipSpy.mockReturnValueOnce(true);

          await offlineDb.executePendingTasks();

          expect(deletePendingTaskSpy).toHaveBeenCalledTimes(2);
          expect(deletePendingTaskSpy).toHaveBeenCalledWith({ id: 1 });
          expect(deletePendingTaskSpy).toHaveBeenCalledWith({ id: 2 });
        });

        it('hands a rejected replay to its operation', async () => {
          const onReplayRejected = vi.spyOn(
            QUEUEABLE_OPERATIONS['send-message'],
            'onReplayRejected',
          );
          executeTaskSpy.mockRejectedValueOnce(skippableError);

          await offlineDb.executePendingTasks();

          expect(onReplayRejected).toHaveBeenCalledWith(
            expect.objectContaining({ error: skippableError, task: task1 }),
          );
        });

        it('should skip tasks with no id', async () => {
          const taskWithoutId = generatePendingTask('delete-reaction', 1, {
            id: undefined,
          }) as PendingTask;
          getPendingTasksSpy.mockResolvedValueOnce([taskWithoutId, task1]);

          await offlineDb.executePendingTasks();

          expect(executeTaskSpy).toHaveBeenCalledTimes(1); // only task1 executed
          expect(deletePendingTaskSpy).toHaveBeenCalledWith({ id: 1 });
        });
      });
    });
  });
});

describe('OfflineDBSyncManager', () => {
  let client: StreamChat;
  let offlineDb: MockOfflineDB;
  let syncManager: OfflineDBSyncManager;
  let syncAndExecutePendingTasksSpy: MockInstance;
  let invokeSyncStatusListenersSpy: MockInstance;

  beforeEach(async () => {
    client = await getClientWithUser();
    // The real wrapper, driven through its store. It used to be swapped for `{ isOnline }`, which
    // was enough while the manager read a client event; it now subscribes to
    // `client.wsConnection.state`, so it needs the store that fixture had no room for.
    client.wsConnection._setStatus({ isHealthy: false });
    offlineDb = new MockOfflineDB({ client });
    client.setOfflineDBApi(offlineDb);
    syncManager = new OfflineDBSyncManager({ client, offlineDb });

    syncAndExecutePendingTasksSpy = vi.spyOn(
      syncManager as any,
      'syncAndExecutePendingTasks',
    );
    invokeSyncStatusListenersSpy = vi.spyOn(
      syncManager as any,
      'invokeSyncStatusListeners',
    );
  });

  afterEach(() => {
    vi.resetAllMocks();
  });

  describe('initialization', () => {
    beforeEach(() => {
      syncAndExecutePendingTasksSpy.mockImplementation(vi.fn());
      invokeSyncStatusListenersSpy.mockImplementation(vi.fn());
    });

    afterEach(() => {
      vi.resetAllMocks();
    });

    it('calls sync and sets sync status if already connected', async () => {
      client.wsConnection = { isHealthy: true } as StableWSConnection;

      await syncManager.init();

      expect(syncAndExecutePendingTasksSpy).toHaveBeenCalled();
      expect(invokeSyncStatusListenersSpy).toHaveBeenCalledWith(true);
    });

    it('does not call sync if client.user is undefined', async () => {
      // @ts-ignore
      syncManager.client.user = undefined;

      await syncManager.init();

      expect(syncAndExecutePendingTasksSpy).not.toHaveBeenCalled();
      expect(invokeSyncStatusListenersSpy).not.toHaveBeenCalled();
    });

    it('does not call sync if the ws connection is not healthy', async () => {
      client.wsConnection._setStatus({ isHealthy: false });

      await syncManager.init();

      expect(syncAndExecutePendingTasksSpy).not.toHaveBeenCalled();
      expect(invokeSyncStatusListenersSpy).not.toHaveBeenCalled();
    });

    it('unsubscribes previous listener if already present', async () => {
      const unsubscribeFn = vi.fn();
      syncManager.connectionChangedListener = unsubscribeFn;

      await syncManager.init();

      expect(unsubscribeFn).toHaveBeenCalled();
    });

    it('calls sync when the socket store reports it is back online', async () => {
      // Driven by `client.wsConnection.state` rather than an event: the store is written on every
      // transition, including the deliberate close that mobile backgrounding uses, which the event
      // never announced.
      client.wsConnection._setStatus({ isHealthy: true, connectionId: 'conn' });

      await syncManager.init();

      client.wsConnection._setStatus({ isHealthy: false });
      client.wsConnection._setStatus({ isHealthy: true, connectionId: 'conn-2' });

      await vi.waitFor(() =>
        expect(syncAndExecutePendingTasksSpy).toHaveBeenCalledTimes(2),
      );
      expect(invokeSyncStatusListenersSpy).toHaveBeenCalledWith(true);
    });

    it('sets sync status to false when the socket store reports a drop', async () => {
      client.wsConnection._setStatus({ isHealthy: true, connectionId: 'conn' });
      await syncManager.init();
      syncAndExecutePendingTasksSpy.mockClear();

      client.wsConnection._setStatus({ isHealthy: false });

      await vi.waitFor(() =>
        expect(invokeSyncStatusListenersSpy).toHaveBeenCalledWith(false),
      );
      expect(syncAndExecutePendingTasksSpy).not.toHaveBeenCalled();
    });

    it('handles errors in init gracefully', async () => {
      client.wsConnection._setStatus({ isHealthy: true, connectionId: 'conn' });

      const error = new Error('Sync failed');
      syncAndExecutePendingTasksSpy.mockRejectedValueOnce(error);
      const sinkSpy = vi.fn();
      chatLoggerSystem.configureLoggers({
        default: { sink: sinkSpy, level: 'trace' },
      });

      await syncManager.init();

      expect(sinkSpy).toHaveBeenCalledWith(
        'error',
        expect.stringContaining('Failed to initialize the offline DB sync manager.'),
        { error },
      );

      chatLoggerSystem.restoreDefaults();
    });
  });

  describe('graceful recovery when the sync fails (issue #1816)', () => {
    beforeEach(() => {
      // Healthy defaults; each test opts into a specific failure below.
      offlineDb.getPendingTasks.mockResolvedValue([]);
      offlineDb.getAllChannelCids.mockResolvedValue([]);
      offlineDb.resetDB.mockResolvedValue(undefined);
      client.wsConnection._setStatus({ isHealthy: true, connectionId: 'conn' });
    });

    it('recovers isSynced to true when executePendingTasks() rejects, and still runs sync()', async () => {
      offlineDb.getPendingTasks.mockRejectedValue(
        new Error('missing userSyncStatus table'),
      );

      await syncManager.init();

      expect(syncManager.isSynced).toBe(true);
      // The two steps are isolated, so a failure in executePendingTasks() must not
      // prevent sync() from running (sync() reads channel cids first).
      expect(offlineDb.getAllChannelCids).toHaveBeenCalled();
    });

    it('still subscribes to the socket store and runs scheduled callbacks when the init sync throws', async () => {
      offlineDb.getPendingTasks.mockRejectedValue(new Error('db read failure'));
      const scheduledCallback = vi.fn().mockResolvedValue(undefined);
      syncManager.scheduleSyncStatusChangeCallback('channel-list', scheduledCallback);

      await syncManager.init();

      expect(syncManager.connectionChangedListener).not.toBeNull();
      expect(syncManager.isSynced).toBe(true);
      expect(scheduledCallback).toHaveBeenCalledTimes(1);
      expect(syncManager['scheduledSyncStatusCallbacks'].size).toBe(0);
    });

    it('recovers isSynced to true when sync() re-throws via a failing resetDB()', async () => {
      offlineDb.getAllChannelCids.mockResolvedValue(['channel-1']);
      offlineDb.getLastSyncedAt.mockResolvedValue(new Date().toString());
      // Force sync() into its catch block, where the unguarded resetDB() itself
      // throws and rerejects out of sync().
      vi.spyOn(client, 'sync').mockRejectedValue(new Error('too many events'));
      offlineDb.resetDB.mockRejectedValue(new Error('resetDB failed on corrupted DB'));

      await syncManager.init();

      expect(offlineDb.resetDB).toHaveBeenCalled();
      expect(syncManager.isSynced).toBe(true);
    });

    it('recovers isSynced to true on reconnect even when the sync fails', async () => {
      // Not connected at init time, so init() only subscribes.
      client.wsConnection._setStatus({ isHealthy: false });
      offlineDb.getPendingTasks.mockRejectedValue(new Error('db failure on reconnect'));

      await syncManager.init();

      expect(syncManager.isSynced).toBe(false);
      expect(syncManager.connectionChangedListener).not.toBeNull();

      client.wsConnection._setStatus({ isHealthy: true, connectionId: 'reconnected' });

      // The subscription handler is async and nobody awaits it, so poll until it settles.
      await vi.waitFor(() => expect(syncManager.isSynced).toBe(true));
    });

    it('leaves the success path unchanged: isSynced true, deferred callbacks run once, queue cleared', async () => {
      const scheduledCallback = vi.fn().mockResolvedValue(undefined);
      syncManager.scheduleSyncStatusChangeCallback('tag-1', scheduledCallback);

      await syncManager.init();

      expect(syncManager.isSynced).toBe(true);
      expect(scheduledCallback).toHaveBeenCalledTimes(1);
      expect(syncManager['scheduledSyncStatusCallbacks'].size).toBe(0);
      expect(offlineDb.resetDB).not.toHaveBeenCalled();
    });
  });

  describe('sync status listeners and callbacks', () => {
    describe('onSyncStatusChange', () => {
      it('adds a listener to syncStatusListeners', () => {
        const listener = vi.fn();
        expect(syncManager['syncStatusListeners']).toHaveLength(0);

        const subscription = syncManager.onSyncStatusChange(listener);

        expect(syncManager['syncStatusListeners']).toContain(listener);
        expect(typeof subscription.unsubscribe).toBe('function');
      });

      it('removes the listener when unsubscribe is called', () => {
        const listener = vi.fn();
        const subscription = syncManager.onSyncStatusChange(listener);

        expect(syncManager['syncStatusListeners']).toContain(listener);

        subscription.unsubscribe();

        expect(syncManager['syncStatusListeners']).not.toContain(listener);
      });

      it('does not affect other listeners when one is unsubscribed', () => {
        const listener1 = vi.fn();
        const listener2 = vi.fn();

        const sub1 = syncManager.onSyncStatusChange(listener1);
        syncManager.onSyncStatusChange(listener2);

        sub1.unsubscribe();

        expect(syncManager['syncStatusListeners']).not.toContain(listener1);
        expect(syncManager['syncStatusListeners']).toContain(listener2);
      });
    });

    describe('scheduleSyncStatusChangeCallback', () => {
      it('adds the callback to scheduledSyncStatusCallbacks with the given tag', () => {
        const tag = 'testTag';
        const callback = vi.fn().mockResolvedValue(undefined);

        syncManager.scheduleSyncStatusChangeCallback(tag, callback);

        expect(syncManager['scheduledSyncStatusCallbacks'].get(tag)).toBe(callback);
      });

      it('overwrites an existing callback with the same tag', () => {
        const tag = 'duplicateTag';
        const callback1 = vi.fn().mockResolvedValue(undefined);
        const callback2 = vi.fn().mockResolvedValue(undefined);

        syncManager.scheduleSyncStatusChangeCallback(tag, callback1);
        syncManager.scheduleSyncStatusChangeCallback(tag, callback2);

        expect(syncManager['scheduledSyncStatusCallbacks'].get(tag)).toBe(callback2);
        expect(syncManager['scheduledSyncStatusCallbacks'].get(tag)).not.toBe(callback1);
      });

      it('works with symbol tags as well', () => {
        const tag = Symbol('symbolTag');
        const callback = vi.fn().mockResolvedValue(undefined);

        syncManager.scheduleSyncStatusChangeCallback(tag, callback);

        expect(syncManager['scheduledSyncStatusCallbacks'].get(tag)).toBe(callback);
      });
    });

    describe('invokeSyncStatusListeners', () => {
      it('updates isSynced and notifies all listeners', async () => {
        const listener1 = vi.fn();
        const listener2 = vi.fn();

        syncManager.onSyncStatusChange(listener1);
        syncManager.onSyncStatusChange(listener2);

        await (syncManager as any).invokeSyncStatusListeners(true);

        expect(listener1).toHaveBeenCalledWith(true);
        expect(listener2).toHaveBeenCalledWith(true);
        expect(syncManager['isSynced']).toBe(true);
      });

      it('does not call scheduled callbacks, but calls listeners if status is false', async () => {
        const scheduledCallback = vi.fn().mockResolvedValue(undefined);
        const listener1 = vi.fn();
        const listener2 = vi.fn();

        syncManager.onSyncStatusChange(listener1);
        syncManager.onSyncStatusChange(listener2);
        syncManager.scheduleSyncStatusChangeCallback('tag1', scheduledCallback);

        await (syncManager as any).invokeSyncStatusListeners(false);

        expect(scheduledCallback).not.toHaveBeenCalled();
        expect(listener1).toHaveBeenCalledWith(false);
        expect(listener2).toHaveBeenCalledWith(false);
        expect(syncManager['scheduledSyncStatusCallbacks'].size).toBe(1);
      });

      it('calls all scheduled callbacks and clears them if status is true', async () => {
        const callback1 = vi.fn().mockResolvedValue(undefined);
        const callback2 = vi.fn().mockResolvedValue(undefined);

        syncManager.scheduleSyncStatusChangeCallback('cb1', callback1);
        syncManager.scheduleSyncStatusChangeCallback('cb2', callback2);

        await (syncManager as any).invokeSyncStatusListeners(true);

        expect(callback1).toHaveBeenCalled();
        expect(callback2).toHaveBeenCalled();
        expect(syncManager['scheduledSyncStatusCallbacks'].size).toBe(0);
      });

      it('awaits all scheduled callback promises', async () => {
        const order: string[] = [];
        const callback1 = vi.fn().mockImplementation(async () => {
          await new Promise((resolve) => setTimeout(resolve, 20));
          order.push('cb1');
        });
        const callback2 = vi.fn().mockImplementation(async () => {
          order.push('cb2');
        });

        syncManager.scheduleSyncStatusChangeCallback('cb1', callback1);
        syncManager.scheduleSyncStatusChangeCallback('cb2', callback2);

        await (syncManager as any).invokeSyncStatusListeners(true);

        expect(order).toContain('cb1');
        expect(order).toContain('cb2');
      });

      it('keeps notifying other listeners and still sets isSynced when a listener throws', async () => {
        const goodListener = vi.fn();
        syncManager.onSyncStatusChange(() => {
          throw new Error('listener boom');
        });
        syncManager.onSyncStatusChange(goodListener);

        await (syncManager as any).invokeSyncStatusListeners(true);

        expect(goodListener).toHaveBeenCalledWith(true);
        expect(syncManager['isSynced']).toBe(true);
      });

      it('runs every scheduled callback and clears the queue even when one callback throws', async () => {
        const goodCallback = vi.fn().mockResolvedValue(undefined);
        syncManager.scheduleSyncStatusChangeCallback('bad', async () => {
          throw new Error('callback boom');
        });
        syncManager.scheduleSyncStatusChangeCallback('good', goodCallback);

        await (syncManager as any).invokeSyncStatusListeners(true);

        expect(goodCallback).toHaveBeenCalledTimes(1);
        expect(syncManager['scheduledSyncStatusCallbacks'].size).toBe(0);
      });
    });

    describe('syncAndExecutePendingTasks', () => {
      let executePendingTasksSpy: MockInstance;
      let syncSpy: MockInstance;

      beforeEach(() => {
        executePendingTasksSpy = vi
          .spyOn(offlineDb, 'executePendingTasks')
          .mockResolvedValue(undefined);
        syncSpy = vi.spyOn(syncManager as any, 'sync').mockResolvedValue(undefined);
      });

      it('executes pending tasks and then performs sync', async () => {
        await (syncManager as any).syncAndExecutePendingTasks();

        expect(executePendingTasksSpy).toHaveBeenCalled();
        expect(syncSpy).toHaveBeenCalled();
        expect(executePendingTasksSpy.mock.invocationCallOrder[0]).toBeLessThan(
          syncSpy.mock.invocationCallOrder[0],
        );
      });

      // See issue #1816: syncAndExecutePendingTasks() must never throw, otherwise
      // the subsequent invokeSyncStatusListeners(true) is skipped and isSynced
      // is stuck false, freezing all future channel queries.
      it('does not throw when executePendingTasks fails and still performs sync', async () => {
        const error = new Error('Failed to execute pending tasks');
        executePendingTasksSpy.mockRejectedValueOnce(error);

        await expect(
          (syncManager as any).syncAndExecutePendingTasks(),
        ).resolves.toBeUndefined();
        // The two steps are isolated, so a failure in one does not skip the other.
        expect(syncSpy).toHaveBeenCalled();
      });

      it('does not throw when sync fails, and still executes pending tasks', async () => {
        const error = new Error('Sync failed');
        syncSpy.mockRejectedValueOnce(error);

        await expect(
          (syncManager as any).syncAndExecutePendingTasks(),
        ).resolves.toBeUndefined();
        expect(executePendingTasksSpy).toHaveBeenCalled();
      });
    });

    describe('sync', () => {
      let getAllChannelCidsSpy: MockInstance;
      let getLastSyncedAtSpy: MockInstance;
      let resetDBSpy: MockInstance;
      let syncApiSpy: MockInstance;
      let handleEventSpy: MockInstance;
      let executeSqlBatchSpy: MockInstance;
      let upsertUserSyncStatusSpy: MockInstance;

      const userId = 'test-user';

      beforeEach(() => {
        // @ts-ignore
        syncManager.client.user = { id: userId } as any;

        getAllChannelCidsSpy = vi
          .spyOn(offlineDb, 'getAllChannelCids')
          .mockResolvedValue(['channel-1']);

        getLastSyncedAtSpy = vi
          .spyOn(offlineDb, 'getLastSyncedAt')
          .mockResolvedValue(new Date().toString());

        resetDBSpy = vi.spyOn(offlineDb, 'resetDB').mockResolvedValue(undefined);

        syncApiSpy = vi
          .spyOn(client, 'sync')
          .mockResolvedValue({ events: [] as Event[], duration: '1' });

        handleEventSpy = vi.spyOn(offlineDb, 'handleEvent').mockResolvedValue([]);

        executeSqlBatchSpy = vi
          .spyOn(offlineDb, 'executeSqlBatch')
          .mockResolvedValue(undefined);

        upsertUserSyncStatusSpy = vi
          .spyOn(offlineDb, 'upsertUserSyncStatus')
          .mockResolvedValue(undefined);
      });

      it('does nothing if client user is not set', async () => {
        // @ts-ignore
        syncManager.client.user = undefined;

        await (syncManager as any).sync();

        expect(getAllChannelCidsSpy).not.toHaveBeenCalled();
      });

      it('does nothing if no channels are found', async () => {
        getAllChannelCidsSpy.mockResolvedValueOnce([]);

        await (syncManager as any).sync();

        expect(getLastSyncedAtSpy).not.toHaveBeenCalled();
      });

      it('resets DB if last sync was more than 30 days ago', async () => {
        const oldDate = new Date();
        // Use 32 days - ensures test runs even on daylight savings time changes
        oldDate.setDate(oldDate.getDate() - 32);
        getLastSyncedAtSpy.mockResolvedValueOnce(oldDate.toString());

        await (syncManager as any).sync();

        expect(resetDBSpy).toHaveBeenCalled();
        expect(upsertUserSyncStatusSpy).toHaveBeenCalledWith({
          userId,
          lastSyncedAt: expect.any(String),
        });
      });

      it('calls sync API and handles events when last sync is within 30 days', async () => {
        const recentDate = new Date();
        recentDate.setDate(recentDate.getDate() - 10);
        getLastSyncedAtSpy.mockResolvedValueOnce(recentDate.toString());

        const mockEvents = [{ type: 'message.new' }, { type: 'reaction.new' }];
        syncApiSpy.mockResolvedValueOnce({ events: mockEvents });

        handleEventSpy.mockResolvedValueOnce(['query1']);
        handleEventSpy.mockResolvedValueOnce(['query2']);

        await (syncManager as any).sync();

        expect(syncApiSpy).toHaveBeenCalledWith({
          channel_cids: ['channel-1'],
          last_sync_at: expect.any(Date),
        });
        expect(handleEventSpy).toHaveBeenCalledTimes(mockEvents.length);
        expect(executeSqlBatchSpy).toHaveBeenCalledWith(['query1', 'query2']);
        expect(upsertUserSyncStatusSpy).toHaveBeenCalled();
      });

      // `/sync` hands back the `WSEvent` union with the timestamps the API put on the wire: unix
      // nanosecond integers. Nothing decodes them any more, which is the point — this suite pins
      // the pass-through, and pins that consumers convert with `nsToMs`/`nsToDate` rather than
      // handing a raw wire value to `new Date`. `new Date(1786219962651957000)` overflows the Date
      // range, and the resulting `RangeError` used to be misread by the catch in `sync()` as the
      // "too many events" API error, which answered with `resetDB()`.
      describe('the events the sync API returns', () => {
        const NANOS = 1786219962651957000;
        const EXPECTED_MS = Math.floor(NANOS / 1000000);

        const syncWithEvents = async (events: unknown[]) => {
          const recentDate = new Date();
          recentDate.setDate(recentDate.getDate() - 10);
          getLastSyncedAtSpy.mockResolvedValueOnce(recentDate.toString());
          syncApiSpy.mockResolvedValueOnce({ events });

          await (syncManager as any).sync();

          return handleEventSpy.mock.calls.map(([{ event }]) => event);
        };

        it('passes nanosecond timestamps through untouched, nested ones included', async () => {
          const [event] = await syncWithEvents([
            {
              type: 'message.new',
              cid: 'messaging:test',
              created_at: NANOS,
              message: { id: 'msg-1', created_at: NANOS, updated_at: NANOS },
            },
          ]);

          expect(event.created_at).toBe(NANOS);
          // The nested message is the part that actually gets written, so it matters just as much.
          expect(event.message.created_at).toBe(NANOS);
          expect(event.message.updated_at).toBe(NANOS);
        });

        it('yields timestamps a consumer can convert without overflowing Date', async () => {
          const [event] = await syncWithEvents([
            { type: 'message.new', created_at: NANOS },
          ]);

          // Handing the raw wire value to `new Date` is the call that threw `RangeError`; going
          // through the conversion helpers is what every consumer must do instead.
          expect(() => new Date(event.created_at).toISOString()).toThrow(RangeError);
          expect(nsToMs(event.created_at)).toBe(EXPECTED_MS);
          expect(nsToDate(event.created_at).toISOString()).toBe(
            new Date(EXPECTED_MS).toISOString(),
          );
        });

        it('passes an event type the spec does not know through rather than dropping it', async () => {
          const events = await syncWithEvents([
            { type: 'some.unpublished.event', created_at: NANOS },
          ]);

          expect(events).toHaveLength(1);
          expect(events[0].type).toBe('some.unpublished.event');
        });
      });

      it('do not reset the DB if sync API throws an AxiosError with request timeout', async () => {
        const recentDate = new Date();
        recentDate.setDate(recentDate.getDate() - 10);
        getLastSyncedAtSpy.mockResolvedValueOnce(recentDate.toString());

        const axiosError = {
          isAxiosError: true,
          code: 'ECONNABORTED',
          response: { data: { code: 4 } },
        } as AxiosError<APIError>;

        syncApiSpy.mockRejectedValueOnce(axiosError);

        await (syncManager as any).sync();

        expect(resetDBSpy).not.toHaveBeenCalled();
        expect(upsertUserSyncStatusSpy).not.toHaveBeenCalled();
      });

      it('do not reset the DB if sync API throws a BE error with response timeout', async () => {
        const recentDate = new Date();
        recentDate.setDate(recentDate.getDate() - 10);
        getLastSyncedAtSpy.mockResolvedValueOnce(recentDate.toString());

        const axiosError = {
          response: { data: { code: 23 } },
        } as AxiosError<APIError>;

        syncApiSpy.mockRejectedValueOnce(axiosError);

        await (syncManager as any).sync();

        expect(resetDBSpy).not.toHaveBeenCalled();
        expect(upsertUserSyncStatusSpy).not.toHaveBeenCalled();
      });

      it('resets DB if sync API throws an error', async () => {
        const recentDate = new Date();
        recentDate.setDate(recentDate.getDate() - 10);
        getLastSyncedAtSpy.mockResolvedValueOnce(recentDate.toString());

        syncApiSpy.mockRejectedValueOnce(new Error('Sync failed'));

        await (syncManager as any).sync();

        expect(resetDBSpy).toHaveBeenCalled();
        expect(upsertUserSyncStatusSpy).not.toHaveBeenCalled();
      });

      it('re-throws if resetDB itself throws while recovering from a sync API error', async () => {
        const recentDate = new Date();
        recentDate.setDate(recentDate.getDate() - 10);
        getLastSyncedAtSpy.mockResolvedValueOnce(recentDate.toString());

        syncApiSpy.mockRejectedValueOnce(new Error('too many events'));
        resetDBSpy.mockRejectedValueOnce(new Error('resetDB failed on corrupted DB'));

        await expect((syncManager as any).sync()).rejects.toThrow(
          'resetDB failed on corrupted DB',
        );
      });

      it('does not call executeSqlBatch if no queries are returned', async () => {
        const recentDate = new Date();
        recentDate.setDate(recentDate.getDate() - 5);
        getLastSyncedAtSpy.mockResolvedValueOnce(recentDate.toString());

        syncApiSpy.mockResolvedValueOnce({ events: [{ type: 'event' }] });
        handleEventSpy.mockResolvedValueOnce([]);

        await (syncManager as any).sync();

        expect(executeSqlBatchSpy).not.toHaveBeenCalled();
        expect(upsertUserSyncStatusSpy).toHaveBeenCalled();
      });
    });
  });
});
