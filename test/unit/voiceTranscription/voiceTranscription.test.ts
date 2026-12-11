import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  type Attachment,
  type Channel,
  CORE_NOTIFICATION_TYPE,
  formatMessage,
  getVoiceTranscriptStatus,
  type MessageResponse,
  type StreamChat,
  VoiceTranscriptRequestErrorReason,
  VOICE_TRANSCRIPT_STATUS,
} from '../../../src';
import {
  hasUnstartedVoiceRecording,
  mergeVoiceTranscripts,
} from '../../../src/voiceTranscription/transcribeResponse';
import { generateMsg } from '../test-utils/generateMessage';
import { getClientWithUser } from '../test-utils/getClient';
import { MockOfflineDB } from '../offline-support/MockOfflineDB';

const recording = (voice_transcript?: Attachment['voice_transcript']): Attachment => ({
  asset_url: 'https://cdn.example.com/note.aac',
  type: 'voiceRecording',
  ...(voice_transcript && { voice_transcript }),
});

const namedRecording = (
  title: string,
  voice_transcript?: Attachment['voice_transcript'],
): Attachment => ({ ...recording(voice_transcript), custom: { duration: 3.2 }, title });

const image: Attachment = {
  image_url: 'https://cdn.example.com/photo.jpg',
  type: 'image',
};

const serverMessage = (attachments: Attachment[]): MessageResponse =>
  generateMsg({ attachments, id: 'm1' });

const heldMessage = (attachments: Attachment[]) =>
  formatMessage(serverMessage(attachments));

describe('getVoiceTranscriptStatus', () => {
  it.each([
    ['text', { status: 'completed', text: 'Hello' }, VOICE_TRANSCRIPT_STATUS.Transcribed],
    ['text without status', { text: 'Hello' }, VOICE_TRANSCRIPT_STATUS.Transcribed],
    ['an error', { error: 'too_large' }, VOICE_TRANSCRIPT_STATUS.Unavailable],
    ['failed status', { status: 'failed' }, VOICE_TRANSCRIPT_STATUS.Unavailable],
    ['pending status', { status: 'pending' }, VOICE_TRANSCRIPT_STATUS.Pending],
    ['completed without text', { status: 'completed' }, VOICE_TRANSCRIPT_STATUS.NoSpeech],
    [
      'whitespace-only text',
      { status: 'completed', text: '  ' },
      VOICE_TRANSCRIPT_STATUS.NoSpeech,
    ],
    ['no status and no text', {}, VOICE_TRANSCRIPT_STATUS.NoSpeech],
  ])('maps a transcript with %s', (_, transcript, expected) => {
    expect(getVoiceTranscriptStatus({ attachment: recording(transcript) })).toBe(
      expected,
    );
  });

  it('is requestable without a transcript when the user can request one', () => {
    expect(getVoiceTranscriptStatus({ attachment: recording() })).toBe(
      VOICE_TRANSCRIPT_STATUS.None,
    );
    expect(getVoiceTranscriptStatus({ attachment: recording(), canRequest: true })).toBe(
      VOICE_TRANSCRIPT_STATUS.Requestable,
    );
  });

  it('is never requestable without an uploaded asset', () => {
    expect(
      getVoiceTranscriptStatus({
        attachment: { type: 'voiceRecording' },
        canRequest: true,
      }),
    ).toBe(VOICE_TRANSCRIPT_STATUS.None);
  });

  it('is pending while the server transcribes, even when the user could request one', () => {
    expect(
      getVoiceTranscriptStatus({
        attachment: recording({ status: 'pending' }),
        canRequest: true,
      }),
    ).toBe(VOICE_TRANSCRIPT_STATUS.Pending);
  });
});

describe('mergeVoiceTranscripts', () => {
  it('fills a missing transcript from the server copy', () => {
    const held = heldMessage([recording()]);

    const merged = mergeVoiceTranscripts(
      held,
      serverMessage([recording({ status: 'pending' })]),
    );

    expect(merged.attachments?.[0].voice_transcript).toEqual({ status: 'pending' });
  });

  it('replaces a pending transcript with a final one', () => {
    const held = heldMessage([recording({ status: 'pending' })]);
    const final = { status: 'completed', text: 'Hello' };

    const merged = mergeVoiceTranscripts(held, serverMessage([recording(final)]));

    expect(merged.attachments?.[0].voice_transcript).toEqual(final);
  });

  it('never replaces a final transcript with a pending one', () => {
    const held = heldMessage([recording({ status: 'completed', text: 'Hello' })]);

    expect(
      mergeVoiceTranscripts(held, serverMessage([recording({ status: 'pending' })])),
    ).toBe(held);
  });

  it('keeps a final transcript over a different final one', () => {
    const held = heldMessage([recording({ status: 'completed', text: 'Hello' })]);

    expect(
      mergeVoiceTranscripts(held, serverMessage([recording({ status: 'failed' })])),
    ).toBe(held);
  });

  it('merges only where both copies hold a voice recording at the same position', () => {
    const held = heldMessage([image, recording()]);

    const merged = mergeVoiceTranscripts(
      held,
      serverMessage([recording({ status: 'pending' }), recording({ status: 'pending' })]),
    );

    expect(merged.attachments?.[0]).toBe(held.attachments?.[0]);
    expect(merged.attachments?.[1].voice_transcript).toEqual({ status: 'pending' });
  });

  it('leaves recordings an edit reordered alone', () => {
    const held = heldMessage([
      namedRecording('b'),
      namedRecording('a', { text: 'A text' }),
    ]);

    const merged = mergeVoiceTranscripts(
      held,
      serverMessage([
        namedRecording('a', { text: 'A text' }),
        namedRecording('b', { status: 'pending' }),
      ]),
    );

    expect(merged).toBe(held);
  });

  it('leaves recordings an edit moved by removing an earlier one alone', () => {
    const held = heldMessage([namedRecording('b')]);

    const merged = mergeVoiceTranscripts(
      held,
      serverMessage([namedRecording('a', { status: 'pending' }), namedRecording('b')]),
    );

    expect(merged).toBe(held);
  });

  it('returns the held message when nothing changes', () => {
    const held = heldMessage([recording({ status: 'pending' })]);

    expect(
      mergeVoiceTranscripts(held, serverMessage([recording({ status: 'pending' })])),
    ).toBe(held);
    expect(mergeVoiceTranscripts(held, serverMessage([]))).toBe(held);
  });

  it('returns the held message when it has no attachments', () => {
    const held = heldMessage([]);

    expect(mergeVoiceTranscripts(held, serverMessage([recording()]))).toBe(held);
  });
});

describe('hasUnstartedVoiceRecording', () => {
  it('finds an uploaded voice recording without a transcript', () => {
    expect(hasUnstartedVoiceRecording({ attachments: [recording()] })).toBe(true);
    expect(
      hasUnstartedVoiceRecording({
        attachments: [recording({ status: 'pending' }), recording()],
      }),
    ).toBe(true);
  });

  it('treats any transcript as started, a legacy empty one included', () => {
    expect(
      hasUnstartedVoiceRecording({
        attachments: [recording({ status: 'pending' }), recording({})],
      }),
    ).toBe(false);
  });

  it('skips recordings without an uploaded asset and other attachments', () => {
    expect(
      hasUnstartedVoiceRecording({ attachments: [{ type: 'voiceRecording' }, image] }),
    ).toBe(false);
  });

  it('finds nothing without attachments', () => {
    expect(hasUnstartedVoiceRecording({ attachments: [] })).toBe(false);
    expect(hasUnstartedVoiceRecording({})).toBe(false);
  });
});

describe('Channel.transcribeMessage', () => {
  let client: StreamChat;
  let channel: Channel;

  beforeEach(async () => {
    client = await getClientWithUser({ id: 'me' });
    channel = client.channelManager.ensure({ type: 'messaging', id: 'transcripts' });
    channel.initialized = true;
    channel.data = { ...channel.data, own_capabilities: ['transcribe-voice-message'] };
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  const respondWith = (attachments: Attachment[]) => {
    const response = { duration: '1ms', message: serverMessage(attachments) };
    vi.spyOn(client, 'transcribeMessage').mockResolvedValue(response);
    return response;
  };

  const heldAttachments = () => client.messageStore.get('m1')?.attachments;

  it('requests a transcript for the message', async () => {
    const response = respondWith([recording({ status: 'pending' })]);

    expect(await channel.transcribeMessage({ id: 'm1' })).toBe(response);
    expect(client.transcribeMessage).toHaveBeenCalledWith({ id: 'm1' });
  });

  it('marks the held recording pending before it resolves', async () => {
    client.messageStore.upsert(heldMessage([recording()]));
    respondWith([recording({ status: 'pending' })]);
    const flushSubscribers = vi.spyOn(client.messageStore, 'flushSubscribers');

    await channel.transcribeMessage({ id: 'm1' });

    expect(heldAttachments()?.[0].voice_transcript).toEqual({ status: 'pending' });
    expect(flushSubscribers).toHaveBeenCalledWith('m1');
    expect(client.notifications.notifications).toHaveLength(0);
  });

  it('fills a final transcript the server already had and sends no event for', async () => {
    const final = { status: 'completed', text: 'Hello' };
    client.messageStore.upsert(heldMessage([recording()]));
    respondWith([recording(final)]);

    await channel.transcribeMessage({ id: 'm1' });

    expect(heldAttachments()?.[0].voice_transcript).toEqual(final);
    expect(client.notifications.notifications).toHaveLength(0);
  });

  it('keeps a final transcript that arrived before the response', async () => {
    const final = { status: 'completed', text: 'Hello' };
    client.messageStore.upsert(heldMessage([recording(final)]));
    respondWith([recording()]);

    await channel.transcribeMessage({ id: 'm1' });

    expect(heldAttachments()?.[0].voice_transcript).toEqual(final);
    expect(client.notifications.notifications).toHaveLength(0);
  });

  it('notifies when the server started no transcript, and still returns the response', async () => {
    client.messageStore.upsert(heldMessage([recording()]));
    const response = respondWith([recording()]);

    expect(await channel.transcribeMessage({ id: 'm1' })).toBe(response);

    const [notification] = client.notifications.notifications;
    expect(notification).toMatchObject({
      metadata: { reason: VoiceTranscriptRequestErrorReason.NotStarted },
      severity: 'error',
      type: CORE_NOTIFICATION_TYPE.messageTranscribeFailed,
    });
    expect(notification.origin.context).toMatchObject({ messageId: 'm1' });
    expect(heldAttachments()?.[0].voice_transcript).toBeUndefined();
  });

  it('merges the started recordings and notifies once when only some started', async () => {
    client.messageStore.upsert(heldMessage([recording(), recording()]));
    respondWith([recording({ status: 'pending' }), recording()]);

    await channel.transcribeMessage({ id: 'm1' });

    expect(heldAttachments()?.[0].voice_transcript).toEqual({ status: 'pending' });
    expect(client.notifications.notifications).toHaveLength(1);
    expect(client.notifications.notifications[0]).toMatchObject({
      metadata: { reason: VoiceTranscriptRequestErrorReason.NotStarted },
      type: CORE_NOTIFICATION_TYPE.messageTranscribeFailed,
    });
  });

  it('reports not_started from the response when the client does not hold the message', async () => {
    respondWith([recording()]);
    const upsert = vi.spyOn(client.messageStore, 'upsert');

    await channel.transcribeMessage({ id: 'm1' });

    expect(upsert).not.toHaveBeenCalled();
    expect(client.messageStore.has('m1')).toBe(false);
    expect(client.notifications.notifications).toHaveLength(1);
    expect(client.notifications.notifications[0]).toMatchObject({
      metadata: { reason: VoiceTranscriptRequestErrorReason.NotStarted },
      type: CORE_NOTIFICATION_TYPE.messageTranscribeFailed,
    });
  });

  it('merges nothing and notifies nothing when the response has no message', async () => {
    client.messageStore.upsert(heldMessage([recording()]));
    const response = { duration: '1ms' } as Awaited<
      ReturnType<StreamChat['transcribeMessage']>
    >;
    vi.spyOn(client, 'transcribeMessage').mockResolvedValue(response);

    expect(await channel.transcribeMessage({ id: 'm1' })).toBe(response);
    expect(heldAttachments()?.[0].voice_transcript).toBeUndefined();
    expect(client.notifications.notifications).toHaveLength(0);
  });

  it('stores the merged message under the channel in the offline DB only when it changed', async () => {
    const offlineDb = new MockOfflineDB({ client });
    client.setOfflineDBApi(offlineDb);
    offlineDb.state.partialNext({ initialized: true, userId: 'me' });
    const upsertMessage = vi
      .spyOn(offlineDb, 'upsertMessageWithChannelGuard')
      .mockResolvedValue([]);
    client.messageStore.upsert(heldMessage([recording()]));
    respondWith([recording({ status: 'pending' })]);

    await channel.transcribeMessage({ id: 'm1' });
    await channel.transcribeMessage({ id: 'm1' });

    expect(upsertMessage).toHaveBeenCalledTimes(1);
    expect(upsertMessage).toHaveBeenCalledWith({
      message: expect.objectContaining({
        attachments: [
          expect.objectContaining({ voice_transcript: { status: 'pending' } }),
        ],
        cid: channel.cid,
      }),
    });
  });

  it('sends nothing without the capability', async () => {
    respondWith([recording({ status: 'pending' })]);
    channel.data = { ...channel.data, own_capabilities: ['send-message'] };

    expect(await channel.transcribeMessage({ id: 'm1' })).toBe(null);
    expect(client.transcribeMessage).not.toHaveBeenCalled();
  });

  it('adds an error notification when the request fails', async () => {
    const error = new Error('network down');
    vi.spyOn(client, 'transcribeMessage').mockRejectedValue(error);

    expect(await channel.transcribeMessage({ id: 'm1' })).toBe(null);

    const [notification] = client.notifications.notifications;
    expect(notification).toMatchObject({
      metadata: { reason: VoiceTranscriptRequestErrorReason.RequestFailed },
      originalError: error,
      severity: 'error',
      type: CORE_NOTIFICATION_TYPE.messageTranscribeFailed,
    });
    expect(notification.origin.context).toMatchObject({ messageId: 'm1' });
  });
});
