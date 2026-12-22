export const DEFAULT_QUERY_CHANNELS_MESSAGE_LIST_PAGE_SIZE = 25;
export const DEFAULT_QUERY_CHANNEL_MESSAGE_LIST_PAGE_SIZE = 100;
export const DEFAULT_UPLOAD_SIZE_LIMIT_BYTES = 100 * 1024 * 1024; // 100 MB
export const API_MAX_FILES_ALLOWED_PER_MESSAGE = 10;
export const MAX_CHANNEL_MEMBER_COUNT_IN_CHANNEL_QUERY = 100;
export const RESERVED_UPDATED_MESSAGE_FIELDS = Object.freeze({
  // Not `MessageRequest` fields. Never add date fields that are (`pinned_at`, `pin_expires`,
  // `shared_location`): stripping them clears them server-side.
  created_at: true,
  deleted_at: true,
  message_text_updated_at: true,
  updated_at: true,
  command: true,
  // Enriched by the back-end
  collections: true,
  mentioned_groups: true,
  mentioned_users: true,
  quoted_message: true,
  // Client-specific fields
  latest_reactions: true,
  own_reactions: true,
  reaction_counts: true,
  reaction_scores: true,
  reply_count: true,
  // Text-related fields that are not sent on update
  i18n: true,
  type: true,
  html: true,
  __html: true,
  user: true,
});
export const LOCAL_MESSAGE_FIELDS = Object.freeze({ error: true, status: true });
export const DEFAULT_QUERY_CHANNELS_RETRY_COUNT = 3;
export const DEFAULT_QUERY_CHANNELS_MS_BETWEEN_RETRIES = 1000; // 1 second
