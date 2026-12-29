import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  type Attachment,
  type Channel,
  CORE_NOTIFICATION_TYPE,
  getVoiceTranscriptStatus,
  type StreamChat,
  VOICE_TRANSCRIPT_STATUS,
} from '../../../src';
import { getClientWithUser } from '../test-utils/getClient';

const recording = (voice_transcript?: Attachment['voice_transcript']): Attachment => ({
  asset_url: 'https://cdn.example.com/note.aac',
  type: 'voiceRecording',
  ...(voice_transcript && { voice_transcript }),
});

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

  it('is pending while the server transcribes, even when the user could request one', () => {
    expect(
      getVoiceTranscriptStatus({
        attachment: recording({ status: 'pending' }),
        canRequest: true,
      }),
    ).toBe(VOICE_TRANSCRIPT_STATUS.Pending);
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

  it('requests a transcript for the message', async () => {
    const response = { duration: '1ms' };
    vi.spyOn(client, 'transcribeMessage').mockResolvedValue(response);

    expect(await channel.transcribeMessage({ id: 'm1' })).toBe(response);
    expect(client.transcribeMessage).toHaveBeenCalledWith({ id: 'm1' });
  });

  it('sends nothing without the capability', async () => {
    vi.spyOn(client, 'transcribeMessage').mockResolvedValue({ duration: '1ms' });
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
      originalError: error,
      severity: 'error',
      type: CORE_NOTIFICATION_TYPE.messageTranscribeFailed,
    });
    expect(notification.origin.context).toMatchObject({ messageId: 'm1' });
  });

  it('reports a failed request of a channel disposed meanwhile', async () => {
    const error = new Error('network down');
    vi.spyOn(client, 'transcribeMessage').mockImplementation(async () => {
      channel.disconnect();
      throw error;
    });

    expect(await channel.transcribeMessage({ id: 'm1' })).toBe(null);

    expect(client.notifications.notifications).toMatchObject([
      { originalError: error, type: CORE_NOTIFICATION_TYPE.messageTranscribeFailed },
    ]);
  });
});
