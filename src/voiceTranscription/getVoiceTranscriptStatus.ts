import type { Attachment } from '../types';
import {
  VOICE_TRANSCRIPT_SERVER_STATUS,
  VOICE_TRANSCRIPT_STATUS,
  type VoiceTranscriptStatus,
} from './constants';

export type GetVoiceTranscriptStatusParams = {
  /** The voice recording attachment. A recording without an `asset_url` is never requestable. */
  attachment: Pick<Attachment, 'asset_url' | 'voice_transcript'>;
  /**
   * Whether the user can request a transcript: the channel grants `transcribe-voice-message` and
   * the message is on the server.
   */
  canRequest?: boolean;
};

/** Decides what a voice recording shows for its transcript, from its `voice_transcript`. */
export const getVoiceTranscriptStatus = ({
  attachment,
  canRequest = false,
}: GetVoiceTranscriptStatusParams): VoiceTranscriptStatus => {
  const transcript = attachment.voice_transcript;

  if (transcript?.text?.trim()) return VOICE_TRANSCRIPT_STATUS.Transcribed;
  if (transcript?.error || transcript?.status === VOICE_TRANSCRIPT_SERVER_STATUS.Failed) {
    return VOICE_TRANSCRIPT_STATUS.Unavailable;
  }
  if (transcript?.status === VOICE_TRANSCRIPT_SERVER_STATUS.Pending) {
    return VOICE_TRANSCRIPT_STATUS.Pending;
  }
  // final, without text or error: `completed`, or stored before the status existed
  if (transcript) return VOICE_TRANSCRIPT_STATUS.NoSpeech;
  return canRequest && attachment.asset_url
    ? VOICE_TRANSCRIPT_STATUS.Requestable
    : VOICE_TRANSCRIPT_STATUS.None;
};
