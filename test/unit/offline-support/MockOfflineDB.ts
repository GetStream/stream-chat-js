import { AbstractOfflineDB, StreamChat } from '../../../src';
import { vi } from 'vitest';

export class MockOfflineDB extends AbstractOfflineDB {
  constructor({
    client,
    syncMaxEventCount,
  }: {
    client: StreamChat;
    syncMaxEventCount?: number;
  }) {
    super({ client, syncMaxEventCount });
  }

  upsertCidsForQuery = vi.fn();
  upsertChannels = vi.fn();
  upsertUserSyncStatus = vi.fn();
  upsertAppSettings = vi.fn();
  upsertPoll = vi.fn();
  upsertChannelData = vi.fn();
  upsertReads = vi.fn();
  getDraft = vi.fn();
  upsertDraft = vi.fn();
  deleteDraft = vi.fn();
  upsertMessages = vi.fn();
  upsertMembers = vi.fn();
  updateMessage = vi.fn();
  getChannels = vi.fn();
  getChannelsForQuery = vi.fn();
  getAllChannelCids = vi.fn();
  getLastSyncedAt = vi.fn();
  getAppSettings = vi.fn();
  getReactions = vi.fn();
  getMessageMarks = vi.fn();
  insertMessageMark = vi.fn();
  upsertScheduledMessages = vi.fn();
  getScheduledMessages = vi.fn();
  deleteScheduledMessages = vi.fn();
  addPendingTask = vi.fn();
  updatePendingTask = vi.fn();
  deletePendingTask = vi.fn();
  deleteReaction = vi.fn();
  deleteMember = vi.fn();
  deleteChannel = vi.fn();
  deleteMessagesForChannel = vi.fn();
  deleteMessagesForChannelInRanges = vi.fn();
  dropPendingTasks = vi.fn();
  hardDeleteMessage = vi.fn();
  softDeleteMessage = vi.fn();
  getPendingTasks = vi.fn();
  updateReaction = vi.fn();
  insertReaction = vi.fn();
  channelExists = vi.fn();
  resetDB = vi.fn();
  executeSqlBatch = vi.fn();
  initializeDB = vi.fn();
}
