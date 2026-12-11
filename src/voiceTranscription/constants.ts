/**
 * Values of `voice_transcript.status` on a voice recording attachment. A transcript stored before
 * the field existed has no status and is final.
 */
export const VOICE_TRANSCRIPT_SERVER_STATUS = {
  Completed: 'completed',
  Failed: 'failed',
  Pending: 'pending',
} as const;

/** What a voice recording shows in place of its transcript. See `getVoiceTranscriptStatus`. */
export const VOICE_TRANSCRIPT_STATUS = {
  /** The transcript is final and holds no text: the recording has no speech. */
  NoSpeech: 'noSpeech',
  /** No transcript, and the user can't request one. */
  None: 'none',
  /** The transcript is on its way. */
  Pending: 'pending',
  /** No transcript, and the user can request one (`channel.transcribeMessage()`). */
  Requestable: 'requestable',
  /** The transcript has text. */
  Transcribed: 'transcribed',
  /** The transcription failed. Final: a failed recording is not transcribed again. */
  Unavailable: 'unavailable',
} as const;

export type VoiceTranscriptStatus =
  (typeof VOICE_TRANSCRIPT_STATUS)[keyof typeof VOICE_TRANSCRIPT_STATUS];

/**
 * Why `channel.transcribeMessage()` added a `CORE_NOTIFICATION_TYPE.messageTranscribeFailed`
 * notification, in its `metadata.reason`. Either way the recording can be requested again.
 */
export const VOICE_TRANSCRIPT_REQUEST_ERROR_REASON = {
  /** The server accepted the request but started no transcript for a voice recording. */
  NotStarted: 'not_started',
  /** The request failed or never reached the server. */
  RequestFailed: 'request_failed',
} as const;

export type VoiceTranscriptRequestErrorReason =
  (typeof VOICE_TRANSCRIPT_REQUEST_ERROR_REASON)[keyof typeof VOICE_TRANSCRIPT_REQUEST_ERROR_REASON];
