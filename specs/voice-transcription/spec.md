# Voice transcription

Sources: backend `lib/monolith/controllers/commonpayloads/attachment_transcript.go` (GetStream/chat, no URL), stream-chat-js [#2030](https://github.com/GetStream/stream-chat-js/pull/2030) and [#2044](https://github.com/GetStream/stream-chat-js/pull/2044), stream-chat-react [#3475](https://github.com/GetStream/stream-chat-react/pull/3475) (`developers/VOICE_TRANSCRIPTION.md`), Figma "Voice Message – Transcript" (DES-257).

## Design

1. Parents: the on-demand request is an action on `Channel` (`channel.transcribeMessage()`). The transcript is a field of the attachment and has no new holder; no request state is kept.
2. API: generated `ChatApi.transcribeMessage({ id })`; `AttachmentTranscriptResponse.status` (regenerated from the server spec, `src/gen` otherwise untouched); `ChannelOwnCapability.TRANSCRIBE_VOICE_MESSAGE`.
3. Lists: none. Transcripts ride on the messages the message paginators already hold.
4. Config: none. The server switches transcription on per app, channel type and channel; the UI reads the `transcribe-voice-message` capability.
5. Paginator: none.
6. Paginators: none.
7. Manager: none.
8. Store: `voice_transcript` is a field of the attachment, so every writer of the message (events, queries, action responses) carries it; an incoming copy without it means the server has no transcript. `channel.transcribeMessage()` merges the response's transcripts into the held message by attachment position (`mergeVoiceTranscripts`), then flushes and persists it. A merge only moves a recording forward (none, then `pending`, then final), never back. It pairs recordings by position, checked by `title` and `custom.duration`, not by `asset_url`, because the response's `asset_url` can be re-signed on another host than the held copy's; an edit that reorders or removes recordings while the request runs leaves the moved ones untouched.
9. Events: none of its own. `message.updated` carries the transcript (and, for an on-demand request, the server's `pending` status) through the existing message paths.
10. Optimistic updates: none. The server writes `pending` and sends `message.updated` when a transcript is requested, so the client keeps no request state. Some answers send no event (a recording the server had already transcribed, one already pending), so the response is merged before `transcribeMessage()` resolves. The UI covers only the request in flight; after it resolves, the held message is authoritative.
11. Offline: not queued. A request made offline fails and adds a notification; the recording can be requested again. The transcript is part of the attachment JSON, so the offline DB stores it with every message write. `handleMessageUpdatedEvent` now skips only thread-only replies, as `handleNewMessage` does, so a reply also shown in the channel gets its transcript (and edits) stored.
12. Recovery: none of its own. A reload refreshes the messages and their transcripts.
13. Composer: none.

Errors: a failed `transcribeMessage` request → `client.notifications.addError()` with `CORE_NOTIFICATION_TYPE.messageTranscribeFailed` and `metadata.reason` `VoiceTranscriptRequestErrorReason.RequestFailed`; a 200 that leaves an uploaded voice recording without `voice_transcript` (the server started nothing, as when the stored and re-signed `asset_url` differ) → the same type with `NotStarted`. That reason is read from the response, so it is also reported when the server's `pending` write failed or raced another request; the transcript then still arrives with `message.updated`; a failed transcription → `voice_transcript.status: 'failed'` with `error` (`too_large`, `unsupported_format`, `unavailable`, older values), shown as unavailable for every code.
Existing code paths affected: `AbstractOfflineDB.handleMessageUpdatedEvent`; `getVoiceTranscriptStatus` (a recording without `asset_url` is never `requestable`).
Neighbouring features: message previews and search do not read transcripts; the offline DB stores them with the attachments.
New concepts inside existing services: `channel.transcribeMessage()` (Channel); `CORE_NOTIFICATION_TYPE.messageTranscribeFailed` (notifications); `VoiceTranscriptRequestErrorReason` (voiceTranscription constants).
New services: none.
Open decisions: the language line ("Transcribed in …") is hidden in every Figma variant, so neither the LLC nor the RN UI exposes it.
