import { isVoiceRecordingAttachment } from '../messageComposer/attachmentIdentity';
import type { Attachment, LocalMessage, MessageResponse } from '../types';
import { VOICE_TRANSCRIPT_SERVER_STATUS } from './constants';

const TRANSCRIPT_RANK = { Final: 2, None: 0, Pending: 1 } as const;

const getTranscriptRank = ({ voice_transcript }: Attachment) => {
  if (!voice_transcript) return TRANSCRIPT_RANK.None;
  if (voice_transcript.status === VOICE_TRANSCRIPT_SERVER_STATUS.Pending) {
    return TRANSCRIPT_RANK.Pending;
  }
  return TRANSCRIPT_RANK.Final;
};

const getMergedAttachment = (held: Attachment, server: Attachment | undefined) => {
  if (
    !server ||
    !isVoiceRecordingAttachment(held) ||
    !isVoiceRecordingAttachment(server) ||
    getTranscriptRank(server) <= getTranscriptRank(held)
  ) {
    return held;
  }

  const merged = { ...held, voice_transcript: server.voice_transcript };
  return merged;
};

export const mergeVoiceTranscripts = (held: LocalMessage, server: MessageResponse) => {
  const { attachments: heldAttachments = [] } = held;
  const { attachments: serverAttachments = [] } = server;

  const attachments = heldAttachments.map((attachment, index) =>
    getMergedAttachment(attachment, serverAttachments[index]),
  );
  const isChanged = attachments.some(
    (attachment, index) => attachment !== heldAttachments[index],
  );

  const merged = isChanged ? { ...held, attachments } : held;
  return merged;
};

export const hasUnstartedVoiceRecording = ({
  attachments = [],
}: {
  attachments?: Attachment[];
}) =>
  attachments.some(
    (attachment) =>
      isVoiceRecordingAttachment(attachment) &&
      !!attachment.asset_url &&
      !attachment.voice_transcript,
  );
