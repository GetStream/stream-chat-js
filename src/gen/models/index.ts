import type {
  CustomAttachmentData,
  CustomChannelData,
  CustomCollectionData,
  CustomEventData,
  CustomMemberData,
  CustomMessageData,
  CustomPollData,
  CustomPollOptionData,
  CustomReactionData,
  CustomThreadData,
  CustomUserData,
} from '../../custom_types';
declare const timestampNsBrand: unique symbol;

/**
 * A unix-nanosecond timestamp, exactly as the server sends it.
 *
 * NOT milliseconds. `new Date(t)` is out of range and yields an Invalid Date, whose
 * `.toISOString()` then throws; `models/timestamp-guard.ts` turns that into a
 * compile error. Comparing or sorting two timestamps is fine -- same unit, plain
 * numbers. Everything else should go through this SDK's time helpers:
 *
 *   nsToDate(t)               a Date
 *   convertTimestampToDate(t) a Date, or undefined when the value is absent or NaN
 *   nsToMs(t)                 epoch ms, for arithmetic against Date.now()
 *   nsToRfc3339(t)            an RFC3339 string keeping sub-millisecond precision
 *   dateToNs(d), msToNs(ms)   back to a wire timestamp
 *   nowNs()                   the local clock, wire-comparable
 *   asTimestampNS(n)          brand a number already in ns (DB rows, fixtures) -- no conversion
 *
 * A request date field is typed `Date | string`, not this -- pass `nsToRfc3339(t)` when
 * handing a server-sent timestamp back to the API, since a `Date` stops at the millisecond.
 *
 * Values above `Number.MAX_SAFE_INTEGER` are quantised to ~256ns, so ordering holds
 * but exact equality after a JSON round-trip does not.
 */
export type TimestampNS = number & { readonly [timestampNsBrand]: true };

export type Filters<
  FilterConditions extends Record<string, { type: any; operators: string }>,
> = QueryFilters<{
  [Property in keyof FCHelper<FilterConditions>]:
    | RequireOnlyOne<{
        [Operator in FCHelper<FilterConditions>[Property]['operators']]: FilterValue<
          FCHelper<FilterConditions>[Property],
          Operator
        >;
      }>
    | ('$eq' extends FCHelper<FilterConditions>[Property]['operators']
        ? FilterValue<FCHelper<FilterConditions>[Property], '$eq'>
        : never)
    // `allowEmpty` marks a key whose empty filter (`{}`) has a meaning of its own,
    // e.g. `team: {}` (all teams) in a multi-tenant channel query.
    | (FCHelper<FilterConditions>[Property] extends { allowEmpty: true }
        ? Record<string, never>
        : never);
}>;

// The value an operator takes on one filter key. `valueTypes` carries the
// per-operator overrides the spec publishes and is checked first, so an override
// also suppresses the `| null` the $eq/$ne rule would otherwise add — the backend
// rejects null wherever an override applies. `closedSet` suppresses it for the
// same reason: a key that publishes accepted_values takes those values and
// nothing else, null included. Everything else follows the two universal rules
// ($in/$nin take an array of the key's type, $exists takes a boolean) and finally
// the key's own type.
export type FilterValue<
  Entry extends { type: any },
  Operator extends string,
> = Entry extends { valueTypes: Record<Operator, infer V> }
  ? V
  : Operator extends '$in' | '$nin'
    ? Array<Entry['type']>
    : Operator extends '$exists'
      ? boolean
      : Operator extends '$eq' | '$ne'
        ? Entry extends { closedSet: true }
          ? Entry['type']
          : Entry['type'] | null
        : Entry['type'];

export type FCHelper<
  FilterConditions extends Record<string, { type: any; operators: string }>,
> = FilterConditions extends {
  custom: { type: any; operators: string };
}
  ? Omit<FilterConditions, 'custom'> & CustomHelper<FilterConditions['custom']>
  : FilterConditions;

export type CustomHelper<T extends { type: any; operators: string }> = {
  // string extends string = true
  // string extends "custom-string" = false
  // using this "hack" to omit Record<string, any> types when custom types are not specified
  // Object-valued custom fields are left to the `custom.${string}` index signature: a typed key with
  // an object value would conflict with it (filters on nested custom data address `custom.a.b`).
  [P in keyof T['type'] as string extends P
    ? never
    : P extends string
      ? NonNullable<T['type'][P]> extends string | boolean | number | Date
        ? `custom.${P}`
        : never
      : never]-?: {
    type: NonNullable<T['type'][P]>;
    operators: T['operators'];
  };
} & {
  [x: `custom.${string}`]: {
    type: string | boolean | number | Date;
    operators: T['operators'];
  };
};

export type QueryFilters<Operators> = {
  [Key in keyof Operators]?: Operators[Key];
} & QueryLogicalOperators<Operators>;

export type QueryLogicalOperators<Operators> = {
  $and?: Array<QueryFilters<Operators>>;
  $nor?: Array<QueryFilters<Operators>>;
  $or?: Array<QueryFilters<Operators>>;
};

export type RequireOnlyOne<T, Keys extends keyof T = keyof T> = Omit<T, Keys> &
  {
    [K in Keys]-?: Required<Pick<T, K>> & Partial<Record<Exclude<Keys, K>, undefined>>;
  }[Keys];
export interface AIAudioConfigRequest {
  /**
   * Bodyguard credentials profile to classify transcripts with. Applies to the NLP engine only; ignored when the policy's engine is LLM. Empty falls back to the app-pinned profile, then the organization's top-level credentials
   */
  profile?: string;
  /**
   * Deprecated pre-split rule list. Still the live config while no engine config exists; once one does it is kept as a fallback for whichever engine has none of its own
   */
  rules?: Array<BodyguardRule>;
  ai_text_config?: AITextConfig;
  llm_config?: LLMConfig;
}

export interface AIAudioConfigResponse {
  /**
   * Whether the policy's engine (engine.provider, else the application's LLM configurability flag) has a rule that does something. Derived, not stored
   */
  enabled: boolean;
  /**
   * Bodyguard credentials profile transcripts are classified with. Applies to the NLP engine only
   */
  profile: string;
  /**
   * The active engine's rules, flattened into the pre-split shape for clients that predate the per-engine configs. This is the whole config for a policy that has no per-engine config stored
   */
  rules: Array<BodyguardRule>;
  ai_text_config?: AITextConfig;
  llm_config?: LLMConfig;
}

export interface AIImageConfig {
  enabled: boolean;
  ocr_rules: Array<OCRRule>;
  rules: Array<AWSRekognitionRule>;
  async?: boolean;
  ocr_severity_rules?: Array<BodyguardRule>;
}

export interface AIImageLabelDefinition {
  description: string;
  group: string;
  key: string;
  label: string;
}

export interface AIIndicatorClearEvent {
  /**
   * Date/time of creation
   */
  created_at: TimestampNS;
  custom: CustomEventData;
  /**
   * The type of event: "ai_indicator.clear" in this case
   */
  type: string;
  /**
   * The ID of the channel
   */
  channel_id?: string;
  /**
   * The type of the channel
   */
  channel_type?: string;
  /**
   * The CID of the channel
   */
  cid?: string;
  received_at?: TimestampNS;
  user?: UserResponseCommonFields;
}

export interface AIIndicatorStopEvent {
  /**
   * Date/time of creation
   */
  created_at: TimestampNS;
  custom: CustomEventData;
  /**
   * The type of event: "ai_indicator.stop" in this case
   */
  type: string;
  /**
   * The ID of the channel
   */
  channel_id?: string;
  /**
   * The type of the channel
   */
  channel_type?: string;
  /**
   * The CID of the channel
   */
  cid?: string;
  received_at?: TimestampNS;
  user?: UserResponseCommonFields;
}

export interface AIIndicatorUpdateEvent {
  /**
   * The state of the AI indicator
   */
  ai_state: string;
  /**
   * Date/time of creation
   */
  created_at: TimestampNS;
  /**
   * The ID of the message
   */
  message_id: string;
  custom: CustomEventData;
  /**
   * The type of event: "ai_indicator.update" in this case
   */
  type: string;
  /**
   * Optional message from the AI
   */
  ai_message?: string;
  /**
   * The ID of the channel
   */
  channel_id?: string;
  /**
   * The type of the channel
   */
  channel_type?: string;
  /**
   * The CID of the channel
   */
  cid?: string;
  received_at?: TimestampNS;
  user?: UserResponseCommonFields;
}

export interface AITextConfig {
  enabled: boolean;
  profile: string;
  rules: Array<BodyguardRule>;
  severity_rules: Array<BodyguardSeverityRule>;
  async?: boolean;
}

export interface AIVideoConfigRequest {
  async?: boolean;
  enabled?: boolean;
  ocr_rules?: Array<OCRRule>;
  ocr_severity_rules?: Array<BodyguardRule>;
  rules?: Array<AWSRekognitionRule>;
  audio_config?: AIAudioConfigRequest;
  keyframe_config?: KeyframeConfigRequest;
}

export interface AIVideoConfigResponse {
  enabled: boolean;
  rules: Array<AWSRekognitionRule>;
  async?: boolean;
  ocr_rules?: Array<OCRRule>;
  ocr_severity_rules?: Array<BodyguardRule>;
  audio_config?: AIAudioConfigResponse;
  keyframe_config?: KeyframeConfigResponse;
}

export interface APIError {
  /**
   * API error code
   */
  code: number;
  /**
   * Request duration
   */
  duration: string;
  /**
   * Message describing an error
   */
  message: string;
  /**
   * URL with additional information
   */
  more_info: string;
  /**
   * Response HTTP status code
   */
  status_code: number;
  /**
   * Additional error-specific information
   */
  details: Array<number>;
  /**
   * Milliseconds until the user's slow mode cool down period ends. Only set on code 60 (cool down) errors
   */
  cooldown_remaining_ms?: number;
  /**
   * Flag that indicates if the error is unrecoverable, requests that return unrecoverable errors should not be retried, this error only applies to the request that caused it
   */
  unrecoverable?: boolean;
  /**
   * Additional error info
   */
  exception_fields?: Record<string, string>;
}

export interface AWSRekognitionRule {
  /**
   * What a moderation rule does when it matches.
   */
  action: ModerationAction;
  label: string;
  min_confidence: number;
  subclassifications?: Record<string, any>;
}

export interface Action {
  name: string;
  text: string;
  type: string;
  style?: string;
  value?: string;
}

export interface ActionLogResponse {
  /**
   * Timestamp when the action was taken
   */
  created_at: TimestampNS;
  /**
   * Unique identifier of the action log
   */
  id: string;
  /**
   * Reason for the moderation action
   */
  reason: string;
  /**
   * Classification of who triggered the action (e.g. user, moderator, automod, agent_reviewer, api_integration)
   */
  reporter_type: string;
  /**
   * ID of the user who was the target of the action
   */
  target_user_id: string;
  /**
   * Type of moderation action
   */
  type: string;
  /**
   * ID of the user who performed the action
   */
  user_id: string;
  ai_providers: Array<string>;
  /**
   * Additional metadata about the action. An agent_recommendation log keeps the suggested action under recommended_action
   */
  custom: Record<string, any>;
  agent_recommendation?: AgentRecommendationResponse;
  review_queue_item?: ReviewQueueItemResponse;
  /**
   * User response object
   */
  target_user?: UserResponse;
  /**
   * User response object
   */
  user?: UserResponse;
}

export interface ActionSequence {
  action: string;
  blur: boolean;
  cooldown_period: number;
  threshold: number;
  time_window: number;
  warning: boolean;
  warning_text: string;
}

export type ActivityVisibility = 'public' | 'private' | 'tag';

export interface AddUserGroupMembersRequest {
  /**
   * List of user IDs to add as members
   */
  member_ids: Array<string>;
  /**
   * Whether to add the members as group admins. Defaults to false
   */
  as_admin?: boolean;
  team_id?: string;
}

export interface AddUserGroupMembersResponse {
  duration: string;
  user_group?: UserGroupResponse;
}

export interface AgentRecommendationPayload {
  /**
   * Why Nora suggests this action. Stored on the action log, cut to 500 bytes
   */
  reason: string;
  /**
   * Action Nora suggests for the item
   */
  recommended_action:
    | 'keep'
    | 'flag'
    | 'mask'
    | 'mask_flag'
    | 'shadow'
    | 'remove'
    | 'bounce'
    | 'bounce_flag'
    | 'bounce_remove'
    | 'review';
}

export interface AgentRecommendationResponse {
  /**
   * Why Nora suggested this action
   */
  reason: string;
  /**
   * Action Nora suggested for the item
   */
  recommended_action:
    | 'keep'
    | 'flag'
    | 'mask'
    | 'mask_flag'
    | 'shadow'
    | 'remove'
    | 'bounce'
    | 'bounce_flag'
    | 'bounce_remove'
    | 'review';
}

export interface AgentReviewSummaryResponse {
  /**
   * Verdict confidence from 0 to 1
   */
  confidence: number;
  /**
   * done, failed, or skipped
   */
  status: string;
  /**
   * Whether the flag matches the content. Set once the review is done
   */
  flag_assessment?: string;
  /**
   * True when Nora saw the full context of the item. Set once the review is done
   */
  full_context?: boolean;
  /**
   * Whether the moderator who acted after the review agreed with Nora. Absent until a moderator acts
   */
  moderator_agreement?: 'agreed' | 'disagreed';
  /**
   * Whether the moderator’s decisive content action agrees with Nora’s verdict
   */
  moderator_verdict_agreement?: 'agreed' | 'disagreed';
  /**
   * What Nora did on the item. closed means Nora marked it reviewed
   */
  outcome?: 'recommended' | 'closed' | 'escalated' | 'stored';
  /**
   * The action Nora recommends. Set once the review is done
   */
  recommended_action?: string;
  /**
   * Why the review was skipped or failed. Set when status is skipped or failed
   */
  skip_reason?: string;
  /**
   * What Nora concluded about the item. Set once the review is done
   */
  verdict?: 'violation' | 'false_positive' | 'uncertain';
  skip_details?: NoraSkipDetailsResponse;
}

export interface AppChannelCountParameters {
  threshold?: number;
  time_window?: string;
}

export interface AppDefaults {
  /**
   * Defaults applied by the get-or-create channel endpoint.
   */
  get_or_create_channel: GetOrCreateChannelDefaults;
  /**
   * Defaults applied by the query channels endpoint.
   */
  query_channels: QueryChannelsDefaults;
}

export interface AppEventResponse {
  /**
   * boolean
   */
  auto_translation_enabled: boolean;
  /**
   * string
   */
  name: string;
  /**
   * boolean
   */
  async_url_enrich_enabled?: boolean;
  file_upload_config?: FileUploadConfig;
  image_upload_config?: FileUploadConfig;
}

export interface AppMessageCountParameters {
  threshold?: number;
  time_window?: string;
}

export interface AppResponseFields {
  /**
   * A boolean value determining if async url enrichment is enabled.
   */
  async_url_enrich_enabled: boolean;
  /**
   * A boolean value determining if auto translation is enabled.
   */
  auto_translation_enabled: boolean;
  id: number;
  /**
   * The name of the app.
   */
  name: string;
  placement: string;
  /**
   * Request limit defaults applied by the server when the corresponding field is omitted.
   */
  defaults: AppDefaults;
  file_upload_config: FileUploadConfig;
  image_upload_config: FileUploadConfig;
}

export interface AppUpdatedEvent {
  /**
   * Date/time of creation
   */
  created_at: TimestampNS;
  app: AppEventResponse;
  custom: CustomEventData;
  /**
   * The type of event: "app.updated" in this case
   */
  type: string;
  received_at?: TimestampNS;
}

export interface AppealItemResponse {
  /**
   * Reason Text of the Appeal Item
   */
  appeal_reason: string;
  /**
   * When the flag was created
   */
  created_at: TimestampNS;
  /**
   * ID of the entity
   */
  entity_id: string;
  /**
   * Type of entity
   */
  entity_type: string;
  id: string;
  /**
   * Status of the Appeal Item
   */
  status: string;
  /**
   * When the flag was last updated
   */
  updated_at: TimestampNS;
  /**
   * Text severity level assigned by the AI provider
   */
  ai_text_severity?: string;
  /**
   * Detected language of the appeal_reason text itself
   */
  appeal_reason_language?: string;
  /**
   * CID of the channel the entity belongs to (content appeals), or of the channel ban being appealed (stream:user appeals). Empty for a global ban appeal.
   */
  channel_cid?: string;
  /**
   * Moderation policy key that was applied
   */
  config_key?: string;
  /**
   * Decision Reason of the Appeal Item
   */
  decision_reason?: string;
  /**
   * Action recommended by the automated moderation system (e.g. flag, remove, shadow)
   */
  recommended_action?: string;
  /**
   * ID of the review queue item linked to this appeal, if the appeal was submitted with one
   */
  review_queue_item_id?: string;
  /**
   * Overall content severity score (1–100)
   */
  severity?: number;
  /**
   * Full chronological history of all moderation actions on the review queue item
   */
  actions?: Array<ActionLogResponse>;
  /**
   * Attachments(e.g. Images) of the Appeal Item
   */
  attachments?: Array<string>;
  /**
   * Classification labels from automated and manual review
   */
  flag_labels?: Array<string>;
  /**
   * Types of flags applied to the entity (e.g. user_report, bodyguard)
   */
  flag_types?: Array<string>;
  /**
   * Per-provider flag records explaining why the action was taken
   */
  flags?: Array<ModerationFlagResponse>;
  /**
   * Detected languages in the content
   */
  languages?: Array<string>;
  entity_content?: ModerationPayload;
  moderation_action?: ActionLogResponse;
  original_moderation_action?: ActionLogResponse;
  /**
   * User response object
   */
  user?: UserResponse;
}

export interface AppealRequest {
  /**
   * Explanation for why the content is being appealed
   */
  appeal_reason: string;
  /**
   * Unique identifier of the entity being appealed
   */
  entity_id: string;
  /**
   * Type of entity being appealed (e.g., message, user)
   */
  entity_type: string;
  /**
   * CID of the channel ban being appealed. Only used when entity_type is stream:user; omit to appeal the global ban.
   */
  channel_cid?: string;
  /**
   * ID of the review queue item (flagged message) that triggered the ban. Applicable only for user ban appeals.
   */
  review_queue_item_id?: string;
  /**
   * Array of Attachment URLs(e.g., images)
   */
  attachments?: Array<string>;
}

export interface AppealResponse {
  /**
   * Unique identifier of the created Appeal item
   */
  appeal_id: string;
  duration: string;
}

export interface Attachment {
  custom: CustomAttachmentData;
  asset_url?: string;
  author_icon?: string;
  author_link?: string;
  author_name?: string;
  color?: string;
  fallback?: string;
  footer?: string;
  footer_icon?: string;
  image_url?: string;
  og_scrape_url?: string;
  original_height?: number;
  original_width?: number;
  pretext?: string;
  text?: string;
  thumb_url?: string;
  title?: string;
  title_link?: string;
  /**
   * Attachment type (e.g. image, video, url)
   */
  type?: string;
  actions?: Array<Action>;
  fields?: Array<Field>;
  giphy?: Images;
  voice_transcript?: AttachmentTranscriptResponse;
}

export interface AttachmentTranscriptResponse {
  /**
   * Why the recording could not be transcribed: too_large, unsupported_format or unavailable. Treat unknown values as unavailable
   */
  error?: string;
  /**
   * pending while the recording is queued for transcription, then completed (with text) or failed (with error). Transcripts stored before the status existed have none
   */
  status?: string;
  /**
   * Transcribed text of the recording
   */
  text?: string;
  /**
   * Languages detected in the recording
   */
  languages?: Array<TranscriptLanguageResponse>;
}

export interface AutoTranslationConfig {
  /**
   * How auto translation picks target languages from the languages of the channel's members
   */
  detect_member_languages?: DetectMemberLanguagesConfig;
}

export interface AutomodDetailsResponse {
  action?: string;
  original_message_type?: string;
  image_labels?: Array<string>;
  message_details?: FlagMessageDetailsResponse;
  /**
   * Result of the message moderation
   */
  result?: MessageModerationResult;
}

export type AutomodMode = 'disabled' | 'simple' | 'AI';

export interface AutomodPlatformCircumventionConfig {
  enabled: boolean;
  rules: Array<AutomodRule>;
  async?: boolean;
}

export interface AutomodRule {
  /**
   * What a moderation rule does when it matches.
   */
  action: ModerationAction;
  label: string;
  threshold: number;
}

export interface AutomodSemanticFiltersConfig {
  enabled: boolean;
  rules: Array<AutomodSemanticFiltersRule>;
  async?: boolean;
}

export interface AutomodSemanticFiltersRule {
  /**
   * What a moderation rule does when it matches.
   */
  action: ModerationAction;
  name: string;
  threshold: number;
}

export interface AutomodToxicityConfig {
  enabled: boolean;
  rules: Array<AutomodRule>;
  async?: boolean;
}

export interface BanActionRequestPayload {
  /**
   * Also ban user from all channels this moderator creates in the future
   */
  ban_from_future_channels?: boolean;
  /**
   * Ban only from specific channel
   */
  channel_ban_only?: boolean;
  channel_cid?: string;
  /**
   * Message deletion mode: soft, pruning, or hard
   */
  delete_messages?: DeleteMessages;
  /**
   * Whether to ban by IP address
   */
  ip_ban?: boolean;
  /**
   * Reason for the ban
   */
  reason?: string;
  /**
   * Whether this is a shadow ban
   */
  shadow?: boolean;
  /**
   * Optional: ban user directly without review item
   */
  target_user_id?: string;
  /**
   * Duration of ban in minutes
   */
  timeout?: number;
}

export interface BanInfoResponse {
  /**
   * When the ban was created
   */
  created_at: TimestampNS;
  /**
   * The channel this ban applies to. Empty if this is an app-wide (global) ban rather than a per-channel ban.
   */
  channel_cid?: string;
  /**
   * When the ban expires
   */
  expires?: TimestampNS;
  /**
   * Reason for the ban
   */
  reason?: string;
  /**
   * Whether this is a shadow ban
   */
  shadow?: boolean;
  channel?: ChannelMetadata;
  /**
   * User response object
   */
  created_by?: UserResponse;
  /**
   * User response object
   */
  user?: UserResponse;
}

export interface BanOptions {
  /**
   * How a ban or user deletion treats the user's messages.
   */
  delete_messages?: DeleteMessages;
  duration?: number;
  ip_ban?: boolean;
  reason?: string;
  shadow_ban?: boolean;
}

export interface BanRequest {
  /**
   * ID of the user to ban
   */
  target_user_id: string;
  /**
   * Whether to also ban the user from future channels created by the banner
   */
  ban_from_future_channels?: boolean;
  /**
   * Channel where the ban applies
   */
  channel_cid?: string;
  /**
   * Ban the user from every channel of this type, including channels they join later. Cannot be combined with channel_cid, ip_ban, ban_from_future_channels, delete_messages or delete_reactions
   */
  channel_type?: string;
  /**
   * How a ban or user deletion treats the user's messages.
   */
  delete_messages?: DeleteMessages;
  /**
   * Whether to delete reactions by the banned user on other users' messages
   */
  delete_reactions?: boolean;
  /**
   * Feed where the ban applies, in group:id format. Cannot be combined with channel scope, shadow, IP bans or message/reaction deletion.
   */
  feed_fid?: string;
  /**
   * Whether to ban the user's IP address
   */
  ip_ban?: boolean;
  /**
   * Optional explanation for the ban
   */
  reason?: string;
  /**
   * Whether this is a shadow ban
   */
  shadow?: boolean;
  /**
   * Duration of the ban in minutes
   */
  timeout?: number;
}

export interface BanResponse {
  created_at: TimestampNS;
  expires?: TimestampNS;
  reason?: string;
  shadow?: boolean;
  /**
   * User response object
   */
  banned_by?: UserResponse;
  /**
   * Represents channel in chat
   */
  channel?: ChannelResponse;
  /**
   * User response object
   */
  user?: UserResponse;
}

export interface BlockActionRequestPayload {
  /**
   * Reason for blocking
   */
  reason?: string;
}

export interface BlockListConfig {
  enabled: boolean;
  rules: Array<BlockListRule>;
  async?: boolean;
  explicit_urls_only?: boolean;
  match_substring?: boolean;
}

export interface BlockListOptions {
  /**
   * Blocklist behavior. One of: flag, block, shadow_block
   */
  behavior: ChannelModerationBehavior;
  /**
   * Blocklist name
   */
  blocklist: string;
}

export interface BlockListResponse {
  is_confusable_folding_enabled: boolean;
  is_leet_check_enabled: boolean;
  is_plural_check_enabled: boolean;
  is_substring_matching_enabled: boolean;
  /**
   * Block list name
   */
  name: string;
  /**
   * Block list type. One of: regex, domain, domain_allowlist, email, email_allowlist, word, word_allowlist
   */
  type: string;
  /**
   * List of words to block
   */
  words: Array<string>;
  /**
   * Date/time of creation
   */
  created_at?: TimestampNS;
  id?: string;
  owner_user_id?: string;
  team?: string;
  /**
   * Date/time of the last update
   */
  updated_at?: TimestampNS;
}

export interface BlockListRule {
  action:
    | 'flag'
    | 'mask'
    | 'mask_flag'
    | 'shadow'
    | 'remove'
    | 'bounce'
    | 'bounce_flag'
    | 'bounce_remove';
  name: string;
  team: string;
}

export interface BlockUsersRequest {
  /**
   * User id to block
   */
  blocked_user_id: string;
}

export interface BlockUsersResponse {
  /**
   * User id who blocked another user
   */
  blocked_by_user_id: string;
  /**
   * User id who got blocked
   */
  blocked_user_id: string;
  /**
   * Timestamp when the user was blocked
   */
  created_at: TimestampNS;
  /**
   * Duration of the request in milliseconds
   */
  duration: string;
}

export interface BlockedUserResponse {
  /**
   * ID of the user who got blocked
   */
  blocked_user_id: string;
  created_at: TimestampNS;
  /**
   * ID of the user who blocked another user
   */
  user_id: string;
  /**
   * User response object
   */
  blocked_user: UserResponse;
  /**
   * User response object
   */
  user: UserResponse;
}

export type BlocklistBehavior = 'flag' | 'block';

export interface BodyguardProfileSummary {
  name: string;
  display_name?: string;
  text_type?: string;
}

export interface BodyguardRule {
  action:
    | 'keep'
    | 'flag'
    | 'mask'
    | 'mask_flag'
    | 'shadow'
    | 'remove'
    | 'bounce'
    | 'bounce_flag'
    | 'bounce_remove';
  label: string;
  severity_rules: Array<BodyguardSeverityRule>;
}

export interface BodyguardSeverityRule {
  action:
    | 'keep'
    | 'flag'
    | 'mask'
    | 'shadow'
    | 'remove'
    | 'bounce'
    | 'bounce_flag'
    | 'bounce_remove';
  severity: 'low' | 'medium' | 'high' | 'critical';
}

export interface BulkActionAppealsRequest {
  /**
   * Action to apply: unban, restore, unblock, mark_reviewed, or reject_appeal
   */
  action_type: 'unban' | 'restore' | 'unblock' | 'mark_reviewed' | 'reject_appeal';
  /**
   * List of appeal UUIDs to process
   */
  appeal_ids: Array<string>;
  /**
   * Configuration for mark reviewed action
   */
  mark_reviewed?: MarkReviewedRequestPayload;
  /**
   * Configuration for rejecting an appeal
   */
  reject_appeal?: RejectAppealRequestPayload;
  /**
   * Configuration for restore action. State-aware: reverses whichever of a delete, a block, or a shadow block currently applies to the content (including both a delete and a block/shadow block at once).
   */
  restore?: RestoreActionRequestPayload;
  /**
   * Configuration for unban moderation action
   */
  unban?: UnbanActionRequestPayload;
  /**
   * @deprecated
   * Deprecated: Use restore instead, which now also reverses a block or shadow block. Configuration for unblock action.
   */
  unblock?: UnblockActionRequestPayload;
}

export interface BulkActionAppealsResponse {
  duration: string;
  /**
   * Appeals that could not be processed, with per-item error messages
   */
  errors: Array<BulkAppealError>;
  /**
   * Successfully processed appeals
   */
  results: Array<BulkAppealResult>;
}

export interface BulkAppealError {
  appeal_id: string;
  error: string;
}

export interface BulkAppealResult {
  appeal_id: string;
  appeal_item?: AppealItemResponse;
}

export interface BulkDeleteActionConfigRequest {
  /**
   * UUIDs of the action configs to delete
   */
  ids: Array<string>;
}

export interface BulkDeleteActionConfigResponse {
  /**
   * Number of action configs deleted
   */
  deleted: number;
  duration: string;
}

export interface BulkUpsertActionConfigRequest {
  /**
   * List of action configs to create or update
   */
  action_configs: Array<UpsertActionConfigItem>;
}

export interface BulkUpsertActionConfigResponse {
  duration: string;
  /**
   * The created or updated action configs in the same order as the request
   */
  action_configs: Array<ModerationActionConfigResponse>;
}

export interface BypassActionRequest {
  enabled?: boolean;
}

export interface CallActionOptions {
  duration?: number;
  flag_reason?: string;
  kick_reason?: string;
  mute_audio?: boolean;
  mute_video?: boolean;
  reason?: string;
  warning_text?: string;
}

export interface CallCustomPropertyParameters {
  expected_value?: any;
  operator?: string;
  property_key?: string;
}

export interface CallRuleActionSequence {
  violation_number?: number;
  actions?: Array<string>;
  call_options?: CallActionOptions;
}

export interface CallTypeRuleParameters {
  call_type?: string;
}

export interface CallViolationCountParameters {
  threshold?: number;
  time_window?: string;
}

export interface CastPollVoteRequest {
  vote?: VoteData;
}

export interface ChannelBanResponse {
  created_at: TimestampNS;
  scopes: Array<string>;
  channel_ban?: ChannelBanScopeResponse;
  future_channel_ban?: ChannelBanScopeResponse;
  /**
   * User response object
   */
  user?: UserResponse;
}

export interface ChannelBanScopeResponse {
  created_at: TimestampNS;
  shadow: boolean;
  expires?: TimestampNS;
  reason?: string;
  /**
   * User response object
   */
  banned_by?: UserResponse;
}

export interface ChannelBansScopeTotals {
  channel: number;
  future_channel: number;
}

export interface ChannelConfigOverrides {
  blocklist?: string;
  /**
   * What a blocklist does when it matches. shadow_block is not accepted on a channel override.
   */
  blocklist_behavior?: BlocklistBehavior;
  /**
   * Enable/disable message counting
   */
  count_messages?: boolean;
  /**
   * Overrides max message length
   */
  max_message_length?: number;
  /**
   * Overrides the push notification level for this channel
   */
  push_level?: PushLevel;
  /**
   * Enables message quotes
   */
  quotes?: boolean;
  /**
   * Enables or disables reactions
   */
  reactions?: boolean;
  /**
   * Enables message replies (threads)
   */
  replies?: boolean;
  /**
   * Enable/disable shared locations
   */
  shared_locations?: boolean;
  /**
   * Enables or disables typing events
   */
  typing_events?: boolean;
  /**
   * Enables or disables file uploads
   */
  uploads?: boolean;
  /**
   * Enables or disables URL enrichment
   */
  url_enrichment?: boolean;
  /**
   * Enable/disable user message reminders
   */
  user_message_reminders?: boolean;
  /**
   * Enables or disables transcription of voice recordings
   */
  voice_transcription?: boolean;
  /**
   * List of commands that channel supports
   */
  commands?: Array<string>;
  /**
   * Auto translation settings. Unset fields take the default on a channel type and keep the channel type's value in config overrides.
   */
  auto_translation?: AutoTranslationConfig;
  chat_preferences?: ChatPreferences;
  grants?: Record<string, Array<string>>;
}

export interface ChannelConfigWithInfo {
  /**
   * Automod level applied to a channel type.
   */
  automod: AutomodMode;
  /**
   * What automod or a blocklist does when it matches.
   */
  automod_behavior: ChannelModerationBehavior;
  connect_events: boolean;
  count_messages: boolean;
  created_at: TimestampNS;
  custom_events: boolean;
  delivery_events: boolean;
  mark_messages_pending: boolean;
  max_message_length: number;
  message_delete_window: number;
  message_edit_window: number;
  message_retention: string;
  mutes: boolean;
  name: string;
  polls: boolean;
  push_notifications: boolean;
  quotes: boolean;
  reactions: boolean;
  read_events: boolean;
  reminders: boolean;
  replies: boolean;
  search: boolean;
  shared_locations: boolean;
  skip_last_msg_update_for_system_msgs: boolean;
  typing_events: boolean;
  updated_at: TimestampNS;
  uploads: boolean;
  url_enrichment: boolean;
  user_message_reminders: boolean;
  voice_transcription: boolean;
  commands: Array<Command>;
  blocklist?: string;
  /**
   * What automod or a blocklist does when it matches.
   */
  blocklist_behavior?: ChannelModerationBehavior;
  partition_size?: number;
  partition_ttl?: string;
  /**
   * Sets the push notification level for a channel type
   */
  push_level?: PushLevel;
  /**
   * How far ahead, in seconds, a message can be scheduled. Present only when scheduled messages are enabled for the app. A later scheduled_at returns error code 116 (scheduled_at_too_far), whose max_lead_time_seconds carries the same value
   */
  scheduled_messages_max_lead_time_seconds?: number;
  /**
   * Maximum number of scheduled messages (scheduled or sending) a user can have in this channel. Present only when scheduled messages are enabled for the app. Scheduling more returns error code 117 (scheduled_limit_channel)
   */
  scheduled_messages_max_per_channel?: number;
  /**
   * Maximum number of scheduled messages (scheduled or sending) a user can have across all channels. Present only when scheduled messages are enabled for the app. Scheduling more returns error code 118 (scheduled_limit_user)
   */
  scheduled_messages_max_per_user?: number;
  /**
   * Minimum time ahead, in seconds, a message is scheduled for. Present only when scheduled messages are enabled for the app. A future scheduled_at closer than this is moved later, to the first whole minute at least this far ahead; it is never rejected
   */
  scheduled_messages_min_lead_time_seconds?: number;
  allowed_flag_reasons?: Array<string>;
  blocklists?: Array<BlockListOptions>;
  mark_types?: Array<string>;
  /**
   * Auto translation settings. Unset fields take the default on a channel type and keep the channel type's value in config overrides.
   */
  auto_translation?: AutoTranslationConfig;
  /**
   * Sets thresholds for AI moderation
   */
  automod_thresholds?: Thresholds;
  chat_preferences?: ChatPreferences;
  grants?: Record<string, Array<string>>;
}

export interface ChannelContextResponse {
  /**
   * Channel CID (<type>:<id>)
   */
  cid: string;
  /**
   * Channel ID
   */
  id: string;
  /**
   * Channel type
   */
  type: string;
  /**
   * User response object
   */
  created_by?: UserResponse;
}

export interface ChannelCreatedEvent {
  /**
   * Date/time of creation
   */
  created_at: TimestampNS;
  /**
   * Represents channel in chat
   */
  channel: ChannelResponse;
  custom: CustomEventData;
  /**
   * The type of event: "channel.created" in this case
   */
  type: string;
  /**
   * The ID of the channel which was created
   */
  channel_id?: string;
  /**
   * The number of members in the channel
   */
  channel_member_count?: number;
  channel_message_count?: number;
  /**
   * The type of the channel which was created
   */
  channel_type?: string;
  /**
   * The CID of the channel which was created
   */
  cid?: string;
  received_at?: TimestampNS;
  /**
   * The team ID
   */
  team?: string;
  channel_custom?: CustomChannelData;
  user?: UserResponseCommonFields;
}

export interface ChannelDeletedEvent {
  /**
   * Date/time of creation
   */
  created_at: TimestampNS;
  /**
   * Represents channel in chat
   */
  channel: ChannelResponse;
  custom: CustomEventData;
  /**
   * The type of event: "channel.deleted" in this case
   */
  type: string;
  /**
   * The ID of the channel which was deleted
   */
  channel_id?: string;
  /**
   * The number of members in the channel
   */
  channel_member_count?: number;
  channel_message_count?: number;
  /**
   * The type of the channel which was deleted
   */
  channel_type?: string;
  /**
   * The CID of the channel which was deleted
   */
  cid?: string;
  received_at?: TimestampNS;
  /**
   * The team ID
   */
  team?: string;
  channel_custom?: CustomChannelData;
  user?: UserResponseCommonFields;
}

export interface ChannelForkResponse {
  /**
   * CID of the fork
   */
  channel_cid: string;
  /**
   * Number of messages copied into the fork, once completed. On a failed fork, the number of messages of its history, newest first, copied before the copy failed; the fork can hold a few more
   */
  copied_message_count: number;
  /**
   * Date/time of the fork
   */
  created_at: TimestampNS;
  /**
   * CID of the channel the fork was copied from
   */
  source_channel_cid: string;
  /**
   * ID of the message of the source channel the fork was made at
   */
  source_message_id: string;
  /**
   * `completed` once every message is copied. `backfilling` while a background task copies the history older than the newest page; the fork is usable meanwhile, and the newest messages, which an agent reads, are normally already there. The request reads at most 1,000 source messages: when those are mostly deleted, shadowed or replies shown in the channel, it copies fewer, at least the message the fork is made at, and the task copies the rest. `failed` when the copy failed for good (see `failed_reason`): nothing more is copied, the fork keeps what it holds and is usable, and it no longer counts toward the source's fork limit
   */
  status: string;
  /**
   * Maps the ID of each message the request copied, the newest page, to its ID in the fork; short when the request copied less than a page (see `status`). A fork message ID is a UUIDv5 of the fork CID and the source message ID; the fork message IDs endpoint maps any others
   */
  message_id_map: Record<string, string>;
  /**
   * Why the copy of a failed fork failed: `fork_message_id_taken` (the ID a message is copied under is held by another message; fork into another channel ID) or `message_too_large` (a source message is over a size limit of agent channels: its text, custom data or attachments)
   */
  failed_reason?: string;
  /**
   * ID, in the source channel, of the oldest message a truncated fork copied. The fork holds no older source message; replies of the oldest copied messages may also have been left out
   */
  oldest_source_message_id?: string;
  /**
   * ID of the task copying the older history of a backfilling fork
   */
  task_id?: string;
  /**
   * True, once completed, when the source held more than 10,000 messages up to the fork point: the fork holds the newest 10,000 of them
   */
  truncated?: boolean;
}

export interface ChannelForkSummary {
  /**
   * CID of the fork
   */
  channel_cid: string;
  /**
   * Number of messages copied into the fork, once completed. On a failed fork, the number of messages of its history, newest first, copied before the copy failed; the fork can hold a few more
   */
  copied_message_count: number;
  /**
   * Date/time of the fork
   */
  created_at: TimestampNS;
  /**
   * CID of the channel the fork was copied from
   */
  source_channel_cid: string;
  /**
   * ID of the message of the source channel the fork was made at
   */
  source_message_id: string;
  /**
   * `completed` once every message is copied. `backfilling` while a background task copies the history older than the newest page; the fork is usable meanwhile, and the newest messages, which an agent reads, are normally already there. The request reads at most 1,000 source messages: when those are mostly deleted, shadowed or replies shown in the channel, it copies fewer, at least the message the fork is made at, and the task copies the rest. `failed` when the copy failed for good (see `failed_reason`): nothing more is copied, the fork keeps what it holds and is usable, and it no longer counts toward the source's fork limit
   */
  status: string;
  /**
   * Why the copy of a failed fork failed: `fork_message_id_taken` (the ID a message is copied under is held by another message; fork into another channel ID) or `message_too_large` (a source message is over a size limit of agent channels: its text, custom data or attachments)
   */
  failed_reason?: string;
  /**
   * ID, in the source channel, of the oldest message a truncated fork copied. The fork holds no older source message; replies of the oldest copied messages may also have been left out
   */
  oldest_source_message_id?: string;
  /**
   * ID of the task copying the older history of a backfilling fork
   */
  task_id?: string;
  /**
   * True, once completed, when the source held more than 10,000 messages up to the fork point: the fork holds the newest 10,000 of them
   */
  truncated?: boolean;
}

export interface ChannelForkedEvent {
  /**
   * Date/time of creation
   */
  created_at: TimestampNS;
  /**
   * Represents channel in chat
   */
  channel: ChannelResponse;
  custom: CustomEventData;
  /**
   * A fork of an agent channel
   */
  fork: ChannelForkSummary;
  /**
   * The type of event: "channel.forked" in this case
   */
  type: string;
  /**
   * The ID of the channel the event is sent on
   */
  channel_id?: string;
  /**
   * The number of members in the channel
   */
  channel_member_count?: number;
  channel_message_count?: number;
  /**
   * The type of the channel the event is sent on
   */
  channel_type?: string;
  /**
   * The CID of the channel the event is sent on: the source, or the fork
   */
  cid?: string;
  received_at?: TimestampNS;
  /**
   * The team ID
   */
  team?: string;
  channel_custom?: CustomChannelData;
  user?: UserResponseCommonFields;
}

export interface ChannelFrozenEvent {
  /**
   * Date/time of creation
   */
  created_at: TimestampNS;
  custom: CustomEventData;
  /**
   * The type of event: "channel.frozen" in this case
   */
  type: string;
  /**
   * The ID of the channel which was frozen
   */
  channel_id?: string;
  /**
   * The type of the channel which was frozen
   */
  channel_type?: string;
  /**
   * The CID of the channel which was frozen
   */
  cid?: string;
  received_at?: TimestampNS;
}

export interface ChannelGetOrCreateRequest {
  /**
   * Whether this channel will be hidden for the user who created the channel or not
   */
  hide_for_creator?: boolean;
  /**
   * Adds scheduled_messages to the response: the acting user's own scheduled, sending and failed messages in this channel (server-side requests name the user with data.created_by_id or data.created_by; without one the field is omitted). Absent from the response when there are more than 100 or they could not be loaded; use the scheduled messages query then
   */
  include_scheduled_messages?: boolean;
  /**
   * Fetch user presence info
   */
  presence?: boolean;
  /**
   * Refresh channel state
   */
  state?: boolean;
  thread_unread_counts?: boolean;
  /**
   * Start watching the channel
   */
  watch?: boolean;
  /**
   * Top-level keys of the message sender's channel-member custom data to include under member.custom (max 8 keys, 64 chars each)
   */
  member_custom_include?: Array<string>;
  data?: ChannelInput;
  members?: PaginationParams;
  messages?: MessagePaginationParams;
  watchers?: PaginationParams;
}

export interface ChannelHiddenEvent {
  /**
   * Whether the history was cleared
   */
  clear_history: boolean;
  /**
   * Date/time of creation
   */
  created_at: TimestampNS;
  /**
   * Represents channel in chat
   */
  channel: ChannelResponse;
  custom: CustomEventData;
  /**
   * The type of event: "channel.hidden" in this case
   */
  type: string;
  /**
   * The ID of the channel which was hidden
   */
  channel_id?: string;
  /**
   * The number of members in the channel
   */
  channel_member_count?: number;
  channel_message_count?: number;
  /**
   * The type of the channel which was hidden
   */
  channel_type?: string;
  /**
   * The CID of the channel which was hidden
   */
  cid?: string;
  received_at?: TimestampNS;
  /**
   * The team ID
   */
  team?: string;
  channel_custom?: CustomChannelData;
  user?: UserResponseCommonFields;
}

export interface ChannelInput {
  /**
   * Enable or disable auto translation
   */
  auto_translation_enabled?: boolean;
  /**
   * Language (or comma-separated list of languages) to translate to when auto translation is active
   */
  auto_translation_language?: string;
  created_by_id?: string;
  disabled?: boolean;
  /**
   * Freeze or unfreeze the channel
   */
  frozen?: boolean;
  /**
   * Team the channel belongs to (if multi-tenant mode is enabled)
   */
  team?: string;
  truncated_by_id?: string;
  filter_tags?: Array<string>;
  invites?: Array<ChannelMemberRequest>;
  members?: Array<ChannelMemberRequest>;
  /**
   * Channel configuration overrides
   */
  config_overrides?: ChannelConfigOverrides;
  /**
   * User request object
   */
  created_by?: UserRequest;
  custom?: CustomChannelData;
}

export interface ChannelInputRequest {
  auto_translation_enabled?: boolean;
  auto_translation_language?: string;
  disabled?: boolean;
  frozen?: boolean;
  team?: string;
  invites?: Array<ChannelMemberRequest>;
  members?: Array<ChannelMemberRequest>;
  /**
   * Channel configuration overrides
   */
  config_overrides?: ConfigOverridesRequest;
  /**
   * User request object
   */
  created_by?: UserRequest;
  custom?: CustomChannelData;
}

export interface ChannelKickedEvent {
  /**
   * Date/time of creation
   */
  created_at: TimestampNS;
  custom: CustomEventData;
  /**
   * The type of event: "channel.kicked" in this case
   */
  type: string;
  /**
   * The ID of the channel which was kicked
   */
  channel_id?: string;
  /**
   * The number of members in the channel
   */
  channel_member_count?: number;
  channel_message_count?: number;
  /**
   * The type of the channel which was kicked
   */
  channel_type?: string;
  /**
   * The CID of the channel which was kicked
   */
  cid?: string;
  received_at?: TimestampNS;
  /**
   * The team ID
   */
  team?: string;
  channel_custom?: CustomChannelData;
}

export interface ChannelMemberPartialResponse {
  /**
   * Role of the member in the channel
   */
  channel_role: string;
  /**
   * Whether the user muted notifications for this channel
   */
  notifications_muted: boolean;
  /**
   * Channel-member custom fields projected via `member_custom_include`
   */
  custom?: CustomMemberData;
}

export interface ChannelMemberRequest {
  /**
   * Role of the member in the channel
   */
  channel_role?: string;
  user_id?: string;
  custom?: CustomMemberData;
  user?: MemberUserRequest;
}

export interface ChannelMemberResponse {
  /**
   * Whether member is banned this channel or not
   */
  banned: boolean;
  /**
   * Role of the member in the channel
   */
  channel_role: string;
  /**
   * Date/time of creation
   */
  created_at: TimestampNS;
  notifications_muted: boolean;
  /**
   * Whether member is shadow banned in this channel or not
   */
  shadow_banned: boolean;
  /**
   * Date/time of the last update
   */
  updated_at: TimestampNS;
  user_id: string;
  custom: CustomMemberData;
  archived_at?: TimestampNS;
  /**
   * Expiration date of the ban
   */
  ban_expires?: TimestampNS;
  /**
   * Whether the member's ban also applies to channels the channel's creator will create in the future (an active future channel ban by the creator targets this member)
   */
  ban_from_future_channels?: boolean;
  deleted_at?: TimestampNS;
  /**
   * Expiration date of the future channel ban; absent when the future channel ban is permanent
   */
  future_channel_ban_expires?: TimestampNS;
  /**
   * Date when invite was accepted
   */
  invite_accepted_at?: TimestampNS;
  /**
   * Date when invite was rejected
   */
  invite_rejected_at?: TimestampNS;
  /**
   * Whether member was invited or not
   */
  invited?: boolean;
  /**
   * Whether member is channel moderator or not
   */
  is_moderator?: boolean;
  pinned_at?: TimestampNS;
  /**
   * Permission level of the member in the channel (DEPRECATED: use channel_role instead). One of: member, moderator, admin, owner
   */
  role?: string;
  status?: string;
  deleted_messages?: Array<string>;
  /**
   * User response object
   */
  user?: UserResponse;
}

export interface ChannelMessageCountRuleParameters {
  operator?: string;
  threshold?: number;
}

export interface ChannelMetadata {
  cid: string;
  id: string;
  type: string;
  custom: CustomChannelData;
  last_message_at?: TimestampNS;
  member_count?: number;
  message_count?: number;
  /**
   * How much a channel notifies its members.
   */
  push_level?: PushLevel;
  team?: string;
}

export type ChannelModerationBehavior = 'flag' | 'block' | 'shadow_block';

export interface ChannelMute {
  /**
   * Date/time of creation
   */
  created_at: TimestampNS;
  /**
   * Date/time of the last update
   */
  updated_at: TimestampNS;
  /**
   * Date/time of mute expiration
   */
  expires?: TimestampNS;
  /**
   * Represents channel in chat
   */
  channel?: ChannelResponse;
  /**
   * User response object
   */
  user?: UserResponse;
}

export const ChannelOwnCapability = {
  BAN_CHANNEL_MEMBERS: 'ban-channel-members',
  CAST_POLL_VOTE: 'cast-poll-vote',
  CONNECT_EVENTS: 'connect-events',
  CREATE_ATTACHMENT: 'create-attachment',
  CREATE_MENTION: 'create-mention',
  DELETE_ANY_MESSAGE: 'delete-any-message',
  DELETE_CHANNEL: 'delete-channel',
  DELETE_OWN_MESSAGE: 'delete-own-message',
  DELIVERY_EVENTS: 'delivery-events',
  FLAG_MESSAGE: 'flag-message',
  FREEZE_CHANNEL: 'freeze-channel',
  JOIN_CHANNEL: 'join-channel',
  LEAVE_CHANNEL: 'leave-channel',
  MARK_READ: 'mark-read',
  MUTE_CHANNEL: 'mute-channel',
  NOTIFY_CHANNEL: 'notify-channel',
  NOTIFY_GROUP: 'notify-group',
  NOTIFY_HERE: 'notify-here',
  NOTIFY_ROLE: 'notify-role',
  PIN_MESSAGE: 'pin-message',
  QUERY_POLL_VOTES: 'query-poll-votes',
  QUOTE_MESSAGE: 'quote-message',
  READ_EVENTS: 'read-events',
  SCHEDULE_MESSAGE: 'schedule-message',
  SEARCH_MESSAGES: 'search-messages',
  SEND_CUSTOM_EVENTS: 'send-custom-events',
  SEND_LINKS: 'send-links',
  SEND_MESSAGE: 'send-message',
  SEND_MESSAGE_MARK: 'send-message-mark',
  SEND_POLL: 'send-poll',
  SEND_REACTION: 'send-reaction',
  SEND_REPLY: 'send-reply',
  SEND_RESTRICTED_VISIBILITY_MESSAGE: 'send-restricted-visibility-message',
  SEND_TYPING_EVENTS: 'send-typing-events',
  SET_CHANNEL_COOLDOWN: 'set-channel-cooldown',
  SHARE_LOCATION: 'share-location',
  SKIP_SLOW_MODE: 'skip-slow-mode',
  SLOW_MODE: 'slow-mode',
  TRANSCRIBE_VOICE_MESSAGE: 'transcribe-voice-message',
  TYPING_EVENTS: 'typing-events',
  UPDATE_ANY_MESSAGE: 'update-any-message',
  UPDATE_CHANNEL: 'update-channel',
  UPDATE_CHANNEL_MEMBERS: 'update-channel-members',
  UPDATE_OWN_MESSAGE: 'update-own-message',
  UPDATE_THREAD: 'update-thread',
  UPLOAD_FILE: 'upload-file',
} as const;

export type ChannelOwnCapability =
  (typeof ChannelOwnCapability)[keyof typeof ChannelOwnCapability];

export interface ChannelPartialUpdateResponse {
  /**
   * Channel CID (<type>:<id>)
   */
  cid: string;
  /**
   * Date/time of creation
   */
  created_at: TimestampNS;
  /**
   * Whether the channel is disabled
   */
  disabled: boolean;
  /**
   * Whether the channel is frozen
   */
  frozen: boolean;
  /**
   * Channel ID
   */
  id: string;
  /**
   * Channel type
   */
  type: string;
  /**
   * Date/time of the last update
   */
  updated_at: TimestampNS;
  /**
   * Custom data for this object
   */
  custom: CustomChannelData;
  /**
   * Date of the last message sent
   */
  last_message_at?: TimestampNS;
  /**
   * Team the channel belongs to
   */
  team?: string;
}

export interface ChannelPushPreferencesResponse {
  /**
   * The scope level of the push notifications.
   */
  chat_level?: string;
  /**
   * If provided the notifications will be disabled until the set date.
   */
  disabled_until?: TimestampNS;
  chat_preferences?: ChatPreferencesResponse;
}

export interface ChannelResponse {
  /**
   * Channel CID (<type>:<id>)
   */
  cid: string;
  /**
   * Date/time of creation
   */
  created_at: TimestampNS;
  disabled: boolean;
  /**
   * Whether channel is frozen or not
   */
  frozen: boolean;
  /**
   * Channel unique ID
   */
  id: string;
  /**
   * Type of the channel
   */
  type: string;
  /**
   * Date/time of the last update
   */
  updated_at: TimestampNS;
  /**
   * Custom data for this object
   */
  custom: CustomChannelData;
  /**
   * Number of members who are not deactivated or deleted
   */
  active_member_count?: number;
  /**
   * Whether auto translation is enabled or not
   */
  auto_translation_enabled?: boolean;
  /**
   * Language (or comma-separated list of languages) to translate to when auto translation is active
   */
  auto_translation_language?: string;
  /**
   * Whether this channel is blocked by current user or not
   */
  blocked?: boolean;
  /**
   * Cooldown period after sending each message
   */
  cooldown?: number;
  /**
   * Date/time of deletion
   */
  deleted_at?: TimestampNS;
  /**
   * Whether this channel is hidden by current user or not
   */
  hidden?: boolean;
  /**
   * Date since when the message history is accessible
   */
  hide_messages_before?: TimestampNS;
  /**
   * Date of the last message sent
   */
  last_message_at?: TimestampNS;
  /**
   * Number of members in the channel
   */
  member_count?: number;
  /**
   * Number of messages in the channel
   */
  message_count?: number;
  /**
   * Date of mute expiration
   */
  mute_expires_at?: TimestampNS;
  /**
   * Whether this channel is muted or not
   */
  muted?: boolean;
  /**
   * Team the channel belongs to (multi-tenant only)
   */
  team?: string;
  /**
   * Date of the latest truncation of the channel
   */
  truncated_at?: TimestampNS;
  /**
   * List of filter tags associated with the channel
   */
  filter_tags?: Array<string>;
  /**
   * List of channel members (max 100)
   */
  members?: Array<ChannelMemberResponse>;
  /**
   * List of channel capabilities of authenticated user
   */
  own_capabilities?: Array<ChannelOwnCapability>;
  config?: ChannelConfigWithInfo;
  /**
   * User response object
   */
  created_by?: UserResponse;
  /**
   * A fork of an agent channel
   */
  fork?: ChannelForkSummary;
  /**
   * User response object
   */
  truncated_by?: UserResponse;
}

export interface ChannelRewindResponse {
  /**
   * Date/time of the rewind
   */
  created_at: TimestampNS;
  /**
   * Number of messages the rewind hid that were not hidden already
   */
  hidden_count_at_rewind: number;
  /**
   * ID of the rewind
   */
  id: string;
  /**
   * Whether `message_id` was hidden too
   */
  inclusive: boolean;
  /**
   * ID of the message the channel was rewound to
   */
  message_id: string;
}

export interface ChannelRewoundEvent {
  /**
   * Date/time of creation
   */
  created_at: TimestampNS;
  /**
   * Represents channel in chat
   */
  channel: ChannelResponse;
  custom: CustomEventData;
  /**
   * A rewind of an agent channel
   */
  rewind: ChannelRewindResponse;
  /**
   * The type of event: "channel.rewound" in this case
   */
  type: string;
  /**
   * The ID of the channel which was rewound
   */
  channel_id?: string;
  /**
   * The number of members in the channel
   */
  channel_member_count?: number;
  channel_message_count?: number;
  /**
   * The type of the channel which was rewound
   */
  channel_type?: string;
  /**
   * The CID of the channel which was rewound
   */
  cid?: string;
  received_at?: TimestampNS;
  /**
   * The team ID
   */
  team?: string;
  /**
   * The channel's merged hidden created_at ranges after the rewind, every earlier rewind's included, sorted by `from`, at most 100. `to` is always hidden, `from` only when `from_inclusive` is true. Ranges only grow and events can arrive out of order, so union them with the ranges already held
   */
  hidden_ranges?: Array<HiddenRangeResponse>;
  channel_custom?: CustomChannelData;
  user?: UserResponseCommonFields;
}

export interface ChannelStateResponse {
  duration: string;
  /**
   * List of channel members
   */
  members: Array<ChannelMemberResponse>;
  /**
   * List of channel messages
   */
  messages: Array<MessageResponse>;
  /**
   * List of pinned messages in the channel
   */
  pinned_messages: Array<MessageResponse>;
  threads: Array<ThreadStateResponse>;
  /**
   * Milliseconds until the current user's slow mode cool down period ends. Only set on client-side get or create channel and get channel requests while the user is under cool down
   */
  cooldown_remaining_ms?: number;
  /**
   * Whether this channel is hidden or not
   */
  hidden?: boolean;
  /**
   * Messages before this date are hidden from the user
   */
  hide_messages_before?: TimestampNS;
  /**
   * Number of channel watchers
   */
  watcher_count?: number;
  /**
   * Active live locations in the channel
   */
  active_live_locations?: Array<SharedLocationResponseData>;
  /**
   * Pending messages that this user has sent
   */
  pending_messages?: Array<PendingMessageResponse>;
  /**
   * List of read states
   */
  read?: Array<ReadStateResponse>;
  /**
   * The caller's own scheduled, sending and failed messages in this channel. Set only by a client-side GetOrCreateChannel or QueryChannels with include_scheduled_messages; absent when not requested or not known, in which case use the scheduled messages query
   */
  scheduled_messages?: Array<ScheduledMessageResponse>;
  /**
   * List of user who is watching the channel
   */
  watchers?: Array<UserResponse>;
  /**
   * Represents channel in chat
   */
  channel?: ChannelResponse;
  draft?: DraftResponse;
  membership?: ChannelMemberResponse;
  /**
   * The push preference details.
   */
  push_preferences?: ChannelPushPreferencesResponse;
}

export interface ChannelStateResponseFields {
  /**
   * List of channel members
   */
  members: Array<ChannelMemberResponse>;
  /**
   * List of channel messages
   */
  messages: Array<MessageResponse>;
  /**
   * List of pinned messages in the channel
   */
  pinned_messages: Array<MessageResponse>;
  threads: Array<ThreadStateResponse>;
  /**
   * Milliseconds until the current user's slow mode cool down period ends. Only set on client-side get or create channel and get channel requests while the user is under cool down
   */
  cooldown_remaining_ms?: number;
  /**
   * Whether this channel is hidden or not
   */
  hidden?: boolean;
  /**
   * Messages before this date are hidden from the user
   */
  hide_messages_before?: TimestampNS;
  /**
   * Number of channel watchers
   */
  watcher_count?: number;
  /**
   * Active live locations in the channel
   */
  active_live_locations?: Array<SharedLocationResponseData>;
  /**
   * Pending messages that this user has sent
   */
  pending_messages?: Array<PendingMessageResponse>;
  /**
   * List of read states
   */
  read?: Array<ReadStateResponse>;
  /**
   * The caller's own scheduled, sending and failed messages in this channel. Set only by a client-side GetOrCreateChannel or QueryChannels with include_scheduled_messages; absent when not requested or not known, in which case use the scheduled messages query
   */
  scheduled_messages?: Array<ScheduledMessageResponse>;
  /**
   * List of user who is watching the channel
   */
  watchers?: Array<UserResponse>;
  /**
   * Represents channel in chat
   */
  channel?: ChannelResponse;
  draft?: DraftResponse;
  membership?: ChannelMemberResponse;
  /**
   * The push preference details.
   */
  push_preferences?: ChannelPushPreferencesResponse;
}

export interface ChannelStopWatchingRequest {}

export interface ChannelTruncatedEvent {
  /**
   * Date/time of creation
   */
  created_at: TimestampNS;
  /**
   * Represents channel in chat
   */
  channel: ChannelResponse;
  custom: CustomEventData;
  /**
   * The type of event: "channel.truncated" in this case
   */
  type: string;
  /**
   * The ID of the channel which was truncated
   */
  channel_id?: string;
  /**
   * The number of members in the channel
   */
  channel_member_count?: number;
  channel_message_count?: number;
  /**
   * The type of the channel which was truncated
   */
  channel_type?: string;
  /**
   * The CID of the channel which was truncated
   */
  cid?: string;
  message_id?: string;
  received_at?: TimestampNS;
  /**
   * The team ID
   */
  team?: string;
  channel_custom?: CustomChannelData;
  /**
   * Represents any chat message
   */
  message?: MessageResponse;
  user?: UserResponseCommonFields;
}

export interface ChannelUnFrozenEvent {
  /**
   * Date/time of creation
   */
  created_at: TimestampNS;
  custom: CustomEventData;
  /**
   * The type of event: "channel.unfrozen" in this case
   */
  type: string;
  /**
   * The ID of the channel which was unfrozen
   */
  channel_id?: string;
  /**
   * The type of the channel which was unfrozen
   */
  channel_type?: string;
  /**
   * The CID of the channel which was unfrozen
   */
  cid?: string;
  received_at?: TimestampNS;
}

export interface ChannelUpdatedEvent {
  /**
   * Date/time of creation
   */
  created_at: TimestampNS;
  /**
   * Represents channel in chat
   */
  channel: ChannelResponse;
  custom: CustomEventData;
  /**
   * The type of event: "channel.updated" in this case
   */
  type: string;
  /**
   * The ID of the channel which was updated
   */
  channel_id?: string;
  /**
   * The number of members in the channel
   */
  channel_member_count?: number;
  channel_message_count?: number;
  /**
   * The type of the channel which was updated
   */
  channel_type?: string;
  /**
   * The CID of the channel which was updated
   */
  cid?: string;
  message_id?: string;
  received_at?: TimestampNS;
  /**
   * The team ID
   */
  team?: string;
  channel_custom?: CustomChannelData;
  /**
   * Represents any chat message
   */
  message?: MessageResponse;
  user?: UserResponseCommonFields;
}

export interface ChannelVisibleEvent {
  /**
   * Date/time of creation
   */
  created_at: TimestampNS;
  /**
   * Represents channel in chat
   */
  channel: ChannelResponse;
  custom: CustomEventData;
  /**
   * The type of event: "channel.visible" in this case
   */
  type: string;
  /**
   * The ID of the channel which was shown
   */
  channel_id?: string;
  /**
   * The number of members in the channel
   */
  channel_member_count?: number;
  channel_message_count?: number;
  /**
   * The type of the channel which was shown
   */
  channel_type?: string;
  /**
   * The CID of the channel which was shown
   */
  cid?: string;
  received_at?: TimestampNS;
  /**
   * The team ID
   */
  team?: string;
  channel_custom?: CustomChannelData;
  user?: UserResponseCommonFields;
}

export interface ChatDraftPayloadResponse {
  id: string;
  text: string;
  custom: CustomMessageData;
  html?: string;
  mml?: string;
  parent_id?: string;
  poll_id?: string;
  quoted_message_id?: string;
  show_in_channel?: boolean;
  silent?: boolean;
  type?: string;
  attachments?: Array<Attachment>;
  mentioned_users?: Array<UserResponse>;
}

export interface ChatDraftResponse {
  channel_cid: string;
  created_at: TimestampNS;
  message: ChatDraftPayloadResponse;
  parent_id?: string;
  parent_message?: ChatMessageResponse;
  quoted_message?: ChatMessageResponse;
}

export interface ChatMarkGroupResponse {
  count: number;
  latest_by: Array<ChatMessageMarkerResponse>;
}

export interface ChatMessageMarkerResponse {
  created_at: TimestampNS;
  user_id: string;
}

export interface ChatMessageResponse {
  cid: string;
  created_at: TimestampNS;
  deleted_reply_count: number;
  html: string;
  id: string;
  mentioned_channel: boolean;
  mentioned_here: boolean;
  pinned: boolean;
  reply_count: number;
  shadowed: boolean;
  silent: boolean;
  text: string;
  type: string;
  updated_at: TimestampNS;
  attachments: Array<Attachment>;
  latest_reactions: Array<ChatReactionResponse>;
  mentioned_users: Array<UserResponse>;
  own_reactions: Array<ChatReactionResponse>;
  restricted_visibility: Array<string>;
  custom: CustomMessageData;
  reaction_counts: Record<string, number>;
  reaction_scores: Record<string, number>;
  /**
   * User response object
   */
  user: UserResponse;
  command?: string;
  deleted_at?: TimestampNS;
  deleted_for_me?: boolean;
  message_text_updated_at?: TimestampNS;
  mml?: string;
  parent_id?: string;
  pin_expires?: TimestampNS;
  pinned_at?: TimestampNS;
  poll_id?: string;
  quoted_message_id?: string;
  show_in_channel?: boolean;
  collection_refs?: Array<string>;
  mentioned_group_ids?: Array<string>;
  mentioned_groups?: Array<UserGroupResponse>;
  mentioned_roles?: Array<string>;
  own_marks?: Array<ChatOwnMarkResponse>;
  thread_participants?: Array<UserResponse>;
  collections?: Record<string, EnrichedCollectionResponse>;
  /**
   * User response object
   */
  deleted_by?: UserResponse;
  draft?: ChatDraftResponse;
  i18n?: Record<string, string>;
  image_labels?: Record<string, Array<string>>;
  mark_groups?: Record<string, ChatMarkGroupResponse>;
  member?: ChannelMemberPartialResponse;
  moderation?: ChatModerationV2Response;
  /**
   * User response object
   */
  pinned_by?: UserResponse;
  poll?: PollResponseData;
  quoted_message?: ChatMessageResponse;
  reaction_groups?: Record<string, ChatReactionGroupResponse>;
  reminder?: ChatReminderResponseData;
  shared_location?: ChatSharedLocationResponseData;
}

export interface ChatModerationV2Response {
  action: string;
  original_text: string;
  blocklist_matched?: string;
  platform_circumvented?: boolean;
  semantic_filter_matched?: string;
  blocklists_matched?: Array<string>;
  image_harms?: Array<string>;
  text_harms?: Array<string>;
}

export interface ChatOwnMarkResponse {
  created_at: TimestampNS;
  type: string;
}

export interface ChatPreferences {
  channel_mentions?: string;
  default_preference?: string;
  direct_mentions?: string;
  distinct_channel_messages?: string;
  group_mentions?: string;
  here_mentions?: string;
  role_mentions?: string;
  thread_replies?: string;
}

export interface ChatPreferencesInput {
  channel_mentions?: 'all' | 'none';
  default_preference?: 'all' | 'none';
  direct_mentions?: 'all' | 'none';
  group_mentions?: 'all' | 'none';
  here_mentions?: 'all' | 'none';
  role_mentions?: 'all' | 'none';
  thread_replies?: 'all' | 'none';
}

export interface ChatPreferencesResponse {
  channel_mentions?: string;
  default_preference?: string;
  direct_mentions?: string;
  group_mentions?: string;
  here_mentions?: string;
  role_mentions?: string;
  thread_replies?: string;
}

export interface ChatReactionGroupResponse {
  count: number;
  first_reaction_at: TimestampNS;
  last_reaction_at: TimestampNS;
  sum_scores: number;
  latest_reactions_by: Array<ChatReactionGroupUserResponse>;
}

export interface ChatReactionGroupUserResponse {
  created_at: TimestampNS;
  user_id: string;
  /**
   * User response object
   */
  user?: UserResponse;
}

export interface ChatReactionResponse {
  created_at: TimestampNS;
  message_id: string;
  score: number;
  type: string;
  updated_at: TimestampNS;
  user_id: string;
  custom: CustomReactionData;
  /**
   * User response object
   */
  user: UserResponse;
}

export interface ChatReminderResponseData {
  channel_cid: string;
  created_at: TimestampNS;
  message_id: string;
  updated_at: TimestampNS;
  user_id: string;
  remind_at?: TimestampNS;
  message?: ChatMessageResponse;
  /**
   * User response object
   */
  user?: UserResponse;
}

export interface ChatSharedLocationResponseData {
  channel_cid: string;
  created_at: TimestampNS;
  created_by_device_id: string;
  latitude: number;
  longitude: number;
  message_id: string;
  updated_at: TimestampNS;
  user_id: string;
  end_at?: TimestampNS;
  message?: ChatMessageResponse;
}

export interface ClosedCaptionRuleParameters {
  severity?: string;
  threshold?: number;
  time_window?: string;
  harm_labels?: Array<string>;
  severities?: Array<string>;
  llm_harm_labels?: Record<string, string>;
}

export type CollectionStatus = 'ok' | 'notfound';

export interface Command {
  /**
   * Arguments help text, shown in commands auto-completion
   */
  args: string;
  /**
   * Description, shown in commands auto-completion
   */
  description: string;
  /**
   * Unique command name
   */
  name: string;
  /**
   * Set name used for grouping commands
   */
  set: string;
  /**
   * Date/time of creation
   */
  created_at?: TimestampNS;
  /**
   * Date/time of the last update
   */
  updated_at?: TimestampNS;
}

export type CommentStatus =
  | 'active'
  | 'deleted'
  | 'removed'
  | 'hidden'
  | 'shadow_blocked';

export interface ConfigOverridesRequest {
  /**
   * Blocklist name
   */
  blocklist?: string;
  /**
   * Blocklist behavior. One of: flag, block
   */
  blocklist_behavior?: BlocklistBehavior;
  /**
   * Enable/disable message counting
   */
  count_messages?: boolean;
  /**
   * Maximum message length
   */
  max_message_length?: number;
  /**
   * Overrides the push notification level for this channel
   */
  push_level?: PushLevel;
  /**
   * Enable/disable quotes
   */
  quotes?: boolean;
  /**
   * Enable/disable reactions
   */
  reactions?: boolean;
  /**
   * Enable/disable replies
   */
  replies?: boolean;
  /**
   * Enable/disable shared locations
   */
  shared_locations?: boolean;
  /**
   * Enable/disable typing events
   */
  typing_events?: boolean;
  /**
   * Enable/disable uploads
   */
  uploads?: boolean;
  /**
   * Enable/disable URL enrichment
   */
  url_enrichment?: boolean;
  /**
   * Enable/disable user message reminders
   */
  user_message_reminders?: boolean;
  /**
   * Enable/disable transcription of voice recordings in this channel
   */
  voice_transcription?: boolean;
  /**
   * List of available commands
   */
  commands?: Array<string>;
  /**
   * Auto translation settings. Unset fields take the default on a channel type and keep the channel type's value in config overrides.
   */
  auto_translation?: AutoTranslationConfig;
  chat_preferences?: ChatPreferences;
  /**
   * Permission grants modifiers
   */
  grants?: Record<string, Array<string>>;
}

export interface ConfigResponse {
  /**
   * Whether moderation should be performed asynchronously
   */
  async: boolean;
  /**
   * When the configuration was created
   */
  created_at: TimestampNS;
  /**
   * Unique identifier for the moderation configuration
   */
  key: string;
  /**
   * Team associated with the configuration
   */
  team: string;
  /**
   * When the configuration was last updated
   */
  updated_at: TimestampNS;
  supported_video_call_harm_types: Array<string>;
  /**
   * The version of this configuration moderation currently runs
   */
  published_version?: number;
  /**
   * Configurable image moderation label definitions for dashboard rendering
   */
  ai_image_label_definitions?: Array<AIImageLabelDefinition>;
  /**
   * Names of Bodyguard credential profiles registered on this app. The dashboard uses this list to render the profile picker on the AI Text section.
   */
  available_bodyguard_profiles?: Array<BodyguardProfileSummary>;
  ai_audio_config?: AIAudioConfigResponse;
  ai_image_config?: AIImageConfig;
  /**
   * Available L2 subclassifications per L1 image moderation label, based on the active provider
   */
  ai_image_subclassifications?: Record<string, Array<string>>;
  ai_text_config?: AITextConfig;
  ai_video_config?: AIVideoConfigResponse;
  /**
   * @deprecated
   */
  automod_platform_circumvention_config?: AutomodPlatformCircumventionConfig;
  /**
   * @deprecated
   */
  automod_semantic_filters_config?: AutomodSemanticFiltersConfig;
  /**
   * @deprecated
   */
  automod_toxicity_config?: AutomodToxicityConfig;
  block_list_config?: BlockListConfig;
  engine?: ModerationEngineConfigResponse;
  flood_config?: FloodConfig;
  intent_config?: IntentConfigResponse;
  llm_config?: LLMConfig;
  velocity_filter_config?: VelocityFilterConfig;
  video_call_rule_config?: VideoCallRuleConfig;
}

export interface ConfigVersionResponse {
  /**
   * When this version was saved
   */
  created_at: TimestampNS;
  /**
   * ID of the user who saved this version, empty when saved without a user
   */
  created_by: string;
  /**
   * Whether this is the version moderation currently runs
   */
  published: boolean;
  /**
   * Sequential version number, per key and team
   */
  version: number;
}

export interface ConnectUserDetailsRequest {
  id: string;
  image?: string;
  invisible?: boolean;
  language?: string;
  name?: string;
  custom?: CustomUserData;
  /**
   * The privacy settings of the user.
   */
  privacy_settings?: PrivacySettingsResponse;
}

export interface ConnectedEvent {
  /**
   * The connection_id for this client
   */
  connection_id: string;
  created_at: TimestampNS;
  me: OwnUserResponse;
  /**
   * The type of event: "connection.ok" in this case
   */
  type: string;
}

export interface ConnectionErrorEvent {
  connection_id: string;
  created_at: TimestampNS;
  error: APIError;
  /**
   * The type of event: "connection.error" in this case
   */
  type: string;
}

export interface ContentCountRuleParameters {
  threshold?: number;
  time_window?: string;
}

export interface ContentCountryCodeParameters {
  operator?: string;
  country_codes?: Array<string>;
}

export interface ContentCustomPropertyCountParameters {
  expected_value?: any;
  operator?: string;
  property_key?: string;
  threshold?: number;
  time_window?: string;
}

export interface ContentCustomPropertyParameters {
  expected_value?: any;
  operator?: string;
  property_key?: string;
}

export interface CountReviewQueueRequest {
  /**
   * Filter conditions for review queue items, the same filter Query Review Queue takes. The count covers exactly the items that query lists for this filter, ignoring sort, paging and item locks.
   */
  filter?: Filters<{
    agent_review_action: {
      type: string;
      operators: '$eq' | '$in';
    };

    agent_reviewed: {
      type: boolean;
      operators: '$eq' | '$in';
    };

    ai_text_severity: {
      type: string;
      operators: '$eq';
    };

    appeal: {
      type: boolean;
      operators: '$eq';
    };

    appeal_id: {
      type: string;
      operators: '$eq';
    };

    appeal_status: {
      type: string;
      operators: '$eq';
    };

    archived_at: {
      type: Date | string;
      operators: '$eq' | '$exists' | '$gt' | '$gte' | '$in' | '$lt' | '$lte';
    };

    bounce_count: {
      type: number;
      operators: '$eq' | '$exists' | '$gt' | '$gte' | '$in' | '$lt' | '$lte';
    };

    category: {
      type: string;
      operators: '$eq' | '$in';
    };

    channel_cid: {
      type: string;
      operators: '$eq';
    };

    channel_id: {
      type: string;
      operators: '$eq';
    };

    completed_at: {
      type: Date | string;
      operators: '$eq' | '$exists' | '$gt' | '$gte' | '$in' | '$lt' | '$lte';
    };

    confidence_score: {
      type: number;
      operators: '$eq' | '$exists' | '$gt' | '$gte' | '$in' | '$lt' | '$lte';
    };

    config_key: {
      type: string;
      operators: '$eq' | '$exists' | '$gt' | '$gte' | '$in' | '$lt' | '$lte';
    };

    content_text: {
      type: string;
      operators: '$eq' | '$in' | '$q';
    };

    country_code: {
      type: string;
      operators: '$eq' | '$exists' | '$gt' | '$gte' | '$in' | '$lt' | '$lte';
    };

    created_at: {
      type: Date | string;
      operators: '$eq' | '$exists' | '$gt' | '$gte' | '$in' | '$lt' | '$lte';
    };

    custom: {
      type: Record<string, any>;
      operators:
        | '$autocomplete'
        | '$contains'
        | '$eq'
        | '$exists'
        | '$gt'
        | '$gte'
        | '$in'
        | '$lt'
        | '$lte'
        | '$q';
    };

    date_range: {
      type: string;
      operators: '$eq';
    };

    entity_creator_id: {
      type: string;
      operators: '$eq' | '$exists' | '$gt' | '$gte' | '$in' | '$lt' | '$lte';
    };

    entity_creator_name: {
      type: string;
      operators:
        | '$contains'
        | '$eq'
        | '$exists'
        | '$gt'
        | '$gte'
        | '$in'
        | '$lt'
        | '$lte';
    };

    entity_id: {
      type: string;
      operators: '$eq' | '$exists' | '$gt' | '$gte' | '$in' | '$lt' | '$lte';
    };

    entity_type: {
      type: string;
      operators: '$eq' | '$exists' | '$gt' | '$gte' | '$in' | '$lt' | '$lte';
    };

    escalated: {
      type: boolean;
      operators: '$eq';
    };

    escalated_at: {
      type: Date | string;
      operators: '$eq' | '$exists' | '$gt' | '$gte' | '$in' | '$lt' | '$lte';
    };

    escalated_by: {
      type: string;
      operators: '$eq' | '$exists' | '$gt' | '$gte' | '$in' | '$lt' | '$lte';
    };

    escalation_priority: {
      type: string;
      operators: '$eq';
    };

    escalation_reason: {
      type: string;
      operators: '$eq';
    };

    flagged_user_id: {
      type: string;
      operators: '$eq';
    };

    flags_count: {
      type: number;
      operators: '$eq';
    };

    has_audio: {
      type: boolean;
      operators: '$eq';
    };

    has_false_positive: {
      type: boolean;
      operators: '$eq';
    };

    has_image: {
      type: boolean;
      operators: '$eq';
    };

    has_text: {
      type: boolean;
      operators: '$eq';
    };

    has_video: {
      type: boolean;
      operators: '$eq';
    };

    id: {
      type: string;
      operators: '$eq' | '$exists' | '$gt' | '$gte' | '$in' | '$lt' | '$lte';
    };

    label: {
      type: string;
      operators: '$eq' | '$in';
    };

    language: {
      type: string;
      operators: '$contains' | '$eq' | '$in';
    };

    latest_moderator_action: {
      type: string;
      operators: '$eq' | '$exists' | '$gt' | '$gte' | '$in' | '$lt' | '$lte';
    };

    nora_agreement: {
      type: string;
      operators: '$eq';
    };

    nora_closed: {
      type: boolean;
      operators: '$eq';
    };

    nora_confidence: {
      type: string;
      operators: '$eq';
    };

    nora_rule_id: {
      type: string;
      operators: '$eq' | '$in';
    };

    nora_verdict: {
      type: string;
      operators: '$eq' | '$in';
    };

    queue_type: {
      type: string;
      operators: '$eq' | '$in';
    };

    recommended_action: {
      type: string;
      operators: '$eq' | '$in';
    };

    reporter_id: {
      type: string;
      operators: '$eq' | '$in';
    };

    reporter_type: {
      type: string;
      operators: '$eq' | '$in';
    };

    reviewed: {
      type: boolean;
      operators: '$eq';
    };

    reviewed_at: {
      type: Date | string;
      operators: '$eq' | '$exists' | '$gt' | '$gte' | '$in' | '$lt' | '$lte';
    };

    severity: {
      type: number;
      operators: '$eq' | '$exists' | '$gt' | '$gte' | '$in' | '$lt' | '$lte';
    };

    status: {
      type: string;
      operators: '$eq' | '$exists' | '$gt' | '$gte' | '$in' | '$lt' | '$lte';
    };

    teams: {
      type: string;
      operators: '$contains' | '$eq' | '$in';
    };

    type: {
      type: string;
      operators: '$eq' | '$exists' | '$gt' | '$gte' | '$in' | '$lt' | '$lte';
    };

    updated_at: {
      type: Date | string;
      operators: '$eq' | '$exists' | '$gt' | '$gte' | '$in' | '$lt' | '$lte';
    };

    user_report_reason: {
      type: string;
      operators: '$eq' | '$in';
    };
  }>;
}

export interface CountReviewQueueResponse {
  /**
   * Whether more items match than are counted exactly (50,000), so total is a lower bound
   */
  capped: boolean;
  duration: string;
  /**
   * Whether the count is missing or out of date because the queue changed since it was computed. A later request may return a fresher count.
   */
  pending: boolean;
  /**
   * Number of review queue items matching the filter. When capped is true, at least this many items match.
   */
  total: number;
  /**
   * When the count was computed. Counts are refreshed in the background as the review queue changes.
   */
  computed_at?: TimestampNS;
}

export interface CreateBlockListRequest {
  /**
   * Block list name
   */
  name: string;
  /**
   * List of words to block
   */
  words: Array<string>;
  is_confusable_folding_enabled?: boolean;
  is_leet_check_enabled?: boolean;
  is_plural_check_enabled?: boolean;
  is_substring_matching_enabled?: boolean;
  team?: string;
  /**
   * Block list type. One of: regex, domain, domain_allowlist, email, email_allowlist, word, word_allowlist
   */
  type?:
    | 'regex'
    | 'domain'
    | 'domain_allowlist'
    | 'email'
    | 'email_allowlist'
    | 'word'
    | 'word_allowlist';
  /**
   * For regex block lists, reject any rule that matches 50% or more of a built-in sample dataset as too broad
   */
  validate?: boolean;
}

export interface CreateBlockListResponse {
  /**
   * Duration of the request in milliseconds
   */
  duration: string;
  /**
   * Block list contains restricted words
   */
  blocklist?: BlockListResponse;
}

export interface CreateDeviceRequest {
  /**
   * Device ID
   */
  id: string;
  /**
   * Push provider
   */
  push_provider: PushProviderName;
  /**
   * Stable physical device identifier used to deduplicate pushes across push providers (e.g. APNs VoIP and Firebase on the same iOS device). Distinct from 'id', which is the push token.
   */
  hardware_id?: string;
  /**
   * What 'id' holds for a firebase device: 'token' (an FCM registration token, the default) or 'fid' (a Firebase Installation ID). Only firebase push providers accept 'fid'. When omitted on re-registration, the stored value is kept.
   */
  id_type?: 'token' | 'fid';
  /**
   * Push provider name
   */
  push_provider_name?: string;
  /**
   * When true the token is for Apple VoIP push notifications
   */
  voip_token?: boolean;
}

export interface CreateDraftRequest {
  /**
   * Message data for creating or updating a message
   */
  message: MessageRequest;
}

export interface CreateDraftResponse {
  /**
   * Duration of the request in milliseconds
   */
  duration: string;
  draft: DraftResponse;
}

export interface CreateGuestRequest {
  /**
   * User request object
   */
  user: UserRequest;
}

export interface CreateGuestResponse {
  /**
   * the access token to authenticate the user
   */
  access_token: string;
  /**
   * Duration of the request in milliseconds
   */
  duration: string;
  /**
   * User response object
   */
  user: UserResponse;
}

export interface CreateMessageMarkRequest {
  /**
   * The mark type: a built-in type such as played (the acting user played the message's audio, voiceRecording or video attachment) or a type the app defines in its message_marks settings
   */
  type: string;
}

export interface CreateMessageMarkResponse {
  /**
   * Whether this request wrote the mark. False on a repeat and on the author's own mark
   */
  created: boolean;
  duration: string;
  /**
   * A mark one user put on one message, for example played on a voice note. A mark is written once and never removed by users.
   */
  mark: MessageMarkResponse;
}

export interface CreatePollOptionRequest {
  /**
   * Option text
   */
  text: string;
  /**
   * Custom data for this object
   */
  custom?: CustomPollOptionData;
}

export interface CreatePollRequest {
  /**
   * The name of the poll
   */
  name: string;
  /**
   * Indicates whether users can suggest user defined answers
   */
  allow_answers?: boolean;
  allow_user_suggested_options?: boolean;
  /**
   * A description of the poll
   */
  description?: string;
  /**
   * Indicates whether users can cast multiple votes
   */
  enforce_unique_vote?: boolean;
  id?: string;
  /**
   * Indicates whether the poll is open for voting
   */
  is_closed?: boolean;
  /**
   * Indicates the maximum amount of votes a user can cast
   */
  max_votes_allowed?: number;
  team?: string;
  /**
   * Represents the visibility of votes in a poll.
   */
  voting_visibility?: VotingVisibility;
  options?: Array<PollOptionInput>;
  /**
   * Custom data for this object
   */
  custom?: CustomPollData;
}

export interface CreateQueueRequest {
  name: string;
  type: 'personal_view' | 'operational_queue';
  description?: string;
  sort?: Array<Record<string, any>>;
  filters?: Record<string, any>;
}

export interface CreateReminderRequest {
  expires_at?: Date | string;
  remind_at?: Date | string;
}

export interface CreateReminderResponse {
  /**
   * Duration of the request in milliseconds
   */
  duration: string;
  reminder: ReminderResponseData;
}

export interface CreateUserGroupRequest {
  /**
   * The user friendly name of the user group
   */
  name: string;
  /**
   * An optional description for the group
   */
  description?: string;
  /**
   * Optional user group ID. If not provided, a UUID v7 will be generated
   */
  id?: string;
  /**
   * Optional team ID to scope the group to a team
   */
  team_id?: string;
  /**
   * Optional initial list of user IDs to add as members
   */
  member_ids?: Array<string>;
}

export interface CreateUserGroupResponse {
  duration: string;
  user_group?: UserGroupResponse;
}

export interface CustomActionRequestPayload {
  /**
   * Custom action identifier
   */
  id?: string;
  /**
   * Custom action options
   */
  options?: Record<string, any>;
}

export interface CustomEvent {
  created_at: TimestampNS;
  custom: CustomEventData;
  type: string;
  received_at?: TimestampNS;
}

export interface Data {
  id: string;
}

export interface DeleteActionConfigResponse {
  /**
   * Number of action configs deleted (0 or 1)
   */
  deleted: number;
  duration: string;
}

export interface DeleteActivityRequestPayload {
  /**
   * ID of the activity to delete (alternative to item_id)
   */
  entity_id?: string;
  /**
   * Type of the entity (required for delete_activity to distinguish v2 vs v3)
   */
  entity_type?: string;
  /**
   * Whether to permanently delete the activity
   */
  hard_delete?: boolean;
  /**
   * Reason for deletion
   */
  reason?: string;
}

export interface DeleteChannelResponse {
  /**
   * Duration of the request in milliseconds
   */
  duration: string;
  /**
   * Represents channel in chat
   */
  channel?: ChannelResponse;
}

export interface DeleteChannelsRequest {
  /**
   * All channels that should be deleted
   */
  cids: Array<string>;
  /**
   * Server-side only. When true, the channels and all their resources are permanently deleted instead of soft-deleted.
   */
  hard_delete?: boolean;
}

export interface DeleteChannelsResponse {
  /**
   * Duration of the request in milliseconds
   */
  duration: string;
  task_id?: string;
  /**
   * Map of channel IDs and their deletion results
   */
  result?: Record<string, DeleteChannelsResultResponse>;
}

export interface DeleteChannelsResultResponse {
  status: string;
  error?: string;
}

export interface DeleteCommentRequestPayload {
  /**
   * ID of the comment to delete (alternative to item_id)
   */
  entity_id?: string;
  /**
   * Type of the entity
   */
  entity_type?: string;
  /**
   * Whether to permanently delete the comment
   */
  hard_delete?: boolean;
  /**
   * Reason for deletion
   */
  reason?: string;
}

export interface DeleteMessageRequestPayload {
  /**
   * ID of the message to delete (alternative to item_id)
   */
  entity_id?: string;
  /**
   * Type of the entity
   */
  entity_type?: string;
  /**
   * Whether to permanently delete the message
   */
  hard_delete?: boolean;
  /**
   * Reason for deletion
   */
  reason?: string;
}

export interface DeleteMessageResponse {
  /**
   * Duration of the request in milliseconds
   */
  duration: string;
  /**
   * Represents any chat message
   */
  message: MessageResponse;
}

export type DeleteMessages = 'soft' | 'pruning' | 'hard';

export interface DeleteModerationConfigResponse {
  duration: string;
}

export interface DeletePollAnswerRequestPayload {
  /**
   * Reason for deletion
   */
  reason?: string;
}

export interface DeletePollOptionRequestPayload {
  /**
   * Option to delete. Required on an item for a whole poll (create or edit); defaults to the option an add_option / update_option item was raised for
   */
  option_id?: string;
  /**
   * Reason for deletion
   */
  reason?: string;
}

export interface DeletePollRequestPayload {
  /**
   * Reason for deletion
   */
  reason?: string;
}

export interface DeleteQueueRequest {}

export interface DeleteReactionRequestPayload {
  /**
   * ID of the reaction to delete (alternative to item_id)
   */
  entity_id?: string;
  /**
   * Type of the entity
   */
  entity_type?: string;
  /**
   * Whether to permanently delete the reaction
   */
  hard_delete?: boolean;
  /**
   * Reason for deletion
   */
  reason?: string;
}

export interface DeleteReactionResponse {
  /**
   * Duration of the request in milliseconds
   */
  duration: string;
  /**
   * Represents any chat message
   */
  message: MessageResponse;
  reaction: ReactionResponse;
}

export interface DeleteReminderResponse {
  /**
   * Duration of the request in milliseconds
   */
  duration: string;
}

export interface DeleteScheduledMessageResponse {
  /**
   * Duration of the request in milliseconds
   */
  duration: string;
  /**
   * A message scheduled to be sent later
   */
  scheduled_message: ScheduledMessageResponse;
}

export interface DeleteUserMessagesRequestPayload {
  /**
   * Message deletion mode: soft, pruning, or hard
   */
  delete_messages: DeleteMessages;
  /**
   * Optional: scope deletion to a single channel (alternative to app-wide deletion)
   */
  channel_cid?: string;
  /**
   * Whether to also delete the user's reactions on other users' messages
   */
  delete_reactions?: boolean;
  /**
   * ID of the user whose messages should be deleted (alternative to item_id)
   */
  entity_id?: string;
  /**
   * Type of the entity
   */
  entity_type?: string;
  /**
   * Reason for the deletion
   */
  reason?: string;
}

export interface DeleteUserRequestPayload {
  /**
   * Also delete all user conversations
   */
  delete_conversation_channels?: boolean;
  /**
   * Delete flagged feeds content
   */
  delete_feeds_content?: boolean;
  /**
   * ID of the user to delete (alternative to item_id)
   */
  entity_id?: string;
  /**
   * Type of the entity
   */
  entity_type?: string;
  /**
   * Whether to permanently delete the user
   */
  hard_delete?: boolean;
  /**
   * Also delete all user messages
   */
  mark_messages_deleted?: boolean;
  /**
   * Reason for deletion
   */
  reason?: string;
}

export interface DeliveredMessagePayload {
  cid?: string;
  id?: string;
}

export interface DeliveryReceiptsResponse {
  enabled: boolean;
}

export interface DetectMemberLanguagesConfig {
  /**
   * Number of most common member languages to translate into, next to the channel's auto_translation_language. The author's language is skipped without picking another. Between 1 and 5, defaults to 2
   */
  max_languages?: number;
  /**
   * Percentage of all channel members that must have that language set for it to be picked. Between 0 and 100, defaults to 0
   */
  min_member_share?: number;
}

export interface DeviceResponse {
  /**
   * The date when the device was created.
   */
  created_at: TimestampNS;
  /**
   * The device identifier.
   */
  id: string;
  /**
   * Push provider
   */
  push_provider: PushProviderName;
  /**
   * User ID
   */
  user_id: string;
  /**
   * Whether device is disabled or not
   */
  disabled?: boolean;
  /**
   * Reason explaining why device had been disabled
   */
  disabled_reason?: string;
  /**
   * Stable physical device identifier used to deduplicate pushes across push providers
   */
  hardware_id?: string;
  /**
   * What 'id' holds for a firebase device: 'token' (an FCM registration token) or 'fid' (a Firebase Installation ID). Omitted means 'token'.
   */
  id_type?: string;
  /**
   * Push provider name
   */
  push_provider_name?: string;
  /**
   * When true the token is for Apple VoIP push notifications
   */
  voip?: boolean;
}

export interface DraftDeletedEvent {
  /**
   * Date/time of creation
   */
  created_at: TimestampNS;
  custom: CustomEventData;
  /**
   * The type of event: "draft.deleted" in this case
   */
  type: string;
  /**
   * The CID of the channel where the draft was created
   */
  cid?: string;
  /**
   * The ID of the parent message
   */
  parent_id?: string;
  received_at?: TimestampNS;
  draft?: DraftResponse;
}

export interface DraftPayloadResponse {
  /**
   * Message ID is unique string identifier of the message
   */
  id: string;
  /**
   * Text of the message
   */
  text: string;
  custom: CustomMessageData;
  /**
   * Contains HTML markup of the message
   */
  html?: string;
  /**
   * MML content of the message
   */
  mml?: string;
  /**
   * ID of parent message (thread)
   */
  parent_id?: string;
  /**
   * Identifier of the poll to include in the message
   */
  poll_id?: string;
  quoted_message_id?: string;
  /**
   * Whether thread reply should be shown in the channel as well
   */
  show_in_channel?: boolean;
  /**
   * Whether message is silent or not
   */
  silent?: boolean;
  /**
   * Contains type of the message. One of: regular, system
   */
  type?: string;
  /**
   * Array of message attachments
   */
  attachments?: Array<Attachment>;
  /**
   * Feeds collections this message references, as name:id
   */
  collection_refs?: Array<string>;
  /**
   * List of mentioned users
   */
  mentioned_users?: Array<UserResponse>;
}

export interface DraftResponse {
  channel_cid: string;
  created_at: TimestampNS;
  /**
   * Contains the draft message content
   */
  message: DraftPayloadResponse;
  parent_id?: string;
  /**
   * Represents channel in chat
   */
  channel?: ChannelResponse;
  /**
   * Represents any chat message
   */
  parent_message?: MessageResponse;
  /**
   * Represents any chat message
   */
  quoted_message?: MessageResponse;
}

export interface DraftUpdatedEvent {
  /**
   * Date/time of creation
   */
  created_at: TimestampNS;
  custom: CustomEventData;
  /**
   * The type of event: "draft.updated" in this case
   */
  type: string;
  /**
   * The CID of the channel where the draft was created/updated
   */
  cid?: string;
  /**
   * The ID of the parent message
   */
  parent_id?: string;
  received_at?: TimestampNS;
  draft?: DraftResponse;
}

export interface EnrichedActivity {
  foreign_id?: string;
  id?: string;
  score?: number;
  time?: string;
  verb?: string;
  to?: Array<string>;
  actor?: Data;
  latest_reactions?: Record<string, Array<EnrichedReaction>>;
  object?: Data;
  origin?: Data;
  own_reactions?: Record<string, Array<EnrichedReaction>>;
  reaction_counts?: Record<string, number>;
  target?: Data;
}

export interface EnrichedCollectionResponse {
  /**
   * Unique identifier for the collection within its name
   */
  id: string;
  /**
   * Name/type of the collection
   */
  name: string;
  /**
   * Enrichment status of the collection. One of: ok, notfound
   */
  status: CollectionStatus;
  /**
   * When the collection was created
   */
  created_at?: TimestampNS;
  /**
   * When the collection was last updated
   */
  updated_at?: TimestampNS;
  /**
   * ID of the user who owns this collection
   */
  user_id?: string;
  /**
   * Custom data for the collection
   */
  custom?: CustomCollectionData;
}

export interface EnrichedReaction {
  activity_id: string;
  kind: string;
  user_id: string;
  created_at?: string;
  id?: string;
  parent?: string;
  updated_at?: string;
  target_feeds?: Array<string>;
  children_counts?: Record<string, number>;
  data?: Record<string, any>;
  latest_children?: Record<string, Array<EnrichedReaction>>;
  own_children?: Record<string, Array<EnrichedReaction>>;
  user?: Data;
}

export interface EntityCreatorResponse {
  /**
   * Number of minor actions performed on the user
   */
  ban_count: number;
  banned: boolean;
  created_at: TimestampNS;
  /**
   * Number of major actions performed on the user
   */
  deleted_content_count: number;
  /**
   * Number of flag actions performed on the user
   */
  flagged_count: number;
  id: string;
  language: string;
  online: boolean;
  role: string;
  updated_at: TimestampNS;
  blocked_user_ids: Array<string>;
  teams: Array<string>;
  custom: CustomUserData;
  avg_response_time?: number;
  deactivated_at?: TimestampNS;
  deleted_at?: TimestampNS;
  image?: string;
  last_active?: TimestampNS;
  name?: string;
  teams_role?: Record<string, string>;
}

export interface EscalatePayload {
  /**
   * Additional context for the reviewer
   */
  notes?: string;
  /**
   * Priority of the escalation (low, medium, high)
   */
  priority?: string;
  /**
   * Reason for the escalation (from configured escalation_reasons)
   */
  reason?: string;
}

export interface EscalationMetadata {
  notes?: string;
  priority?: string;
  reason?: string;
}

export interface EventRequest {
  type: string;
  parent_id?: string;
  custom?: CustomEventData;
}

export interface EventResponse {
  /**
   * Duration of the request in milliseconds
   */
  duration: string;
  /**
   * The discriminator object for all websocket events, it maps events' payload to the final type
   */
  event: WSEvent;
}

export type FeedVisibility = 'public' | 'visible' | 'followers' | 'members' | 'private';

export interface FeedsActivityLocation {
  lat: number;
  lng: number;
}

export interface FeedsBookmarkResponse {
  created_at: TimestampNS;
  object_id: string;
  object_type: string;
  updated_at: TimestampNS;
  /**
   * User response object
   */
  user: UserResponse;
  activity_id?: string;
  custom?: Record<string, any>;
}

export interface FeedsEnrichedCollectionResponse {
  created_at: TimestampNS;
  id: string;
  name: string;
  /**
   * Enrichment status of a collection entry.
   */
  status: CollectionStatus;
  updated_at: TimestampNS;
  user_id: string;
  custom: Record<string, any>;
}

export interface FeedsFeedResponse {
  activity_count: number;
  created_at: TimestampNS;
  description: string;
  feed: string;
  follower_count: number;
  following_count: number;
  group_id: string;
  id: string;
  member_count: number;
  name: string;
  pin_count: number;
  updated_at: TimestampNS;
  /**
   * User response object
   */
  created_by: UserResponse;
  deleted_at?: TimestampNS;
  /**
   * Who can see and follow a feed.
   */
  visibility?: FeedVisibility;
  filter_tags?: Array<string>;
  custom?: Record<string, any>;
  location?: FeedsActivityLocation;
}

export interface FeedsNotificationComment {
  comment: string;
  id: string;
  user_id: string;
  parent_id?: string;
  attachments?: Array<Attachment>;
}

export interface FeedsNotificationContext {
  target?: FeedsNotificationTarget;
  trigger?: FeedsNotificationTrigger;
}

export interface FeedsNotificationParentActivity {
  id: string;
  text?: string;
  type?: string;
  user_id?: string;
  attachments?: Array<Attachment>;
}

export interface FeedsNotificationTarget {
  id: string;
  name?: string;
  text?: string;
  type?: string;
  user_id?: string;
  attachments?: Array<Attachment>;
  comment?: FeedsNotificationComment;
  custom?: Record<string, any>;
  parent_activity?: FeedsNotificationParentActivity;
}

export interface FeedsNotificationTrigger {
  text: string;
  type: string;
  comment?: FeedsNotificationComment;
  custom?: Record<string, any>;
}

export interface FeedsReactionGroupResponse {
  count: number;
  first_reaction_at: TimestampNS;
  last_reaction_at: TimestampNS;
}

export interface FeedsReactionResponse {
  activity_id: string;
  created_at: TimestampNS;
  type: string;
  updated_at: TimestampNS;
  /**
   * User response object
   */
  user: UserResponse;
  comment_id?: string;
  custom?: Record<string, any>;
}

export interface FeedsShareResponse {
  activity_id: string;
  created_at: TimestampNS;
  /**
   * User response object
   */
  user: UserResponse;
}

export interface FeedsV3ActivityResponse {
  bookmark_count: number;
  comment_count: number;
  created_at: TimestampNS;
  hidden: boolean;
  id: string;
  popularity: number;
  preview: boolean;
  reaction_count: number;
  /**
   * Who is allowed to reply to an activity.
   */
  restrict_replies: RestrictReplies;
  score: number;
  share_count: number;
  type: string;
  updated_at: TimestampNS;
  /**
   * Who can see an activity.
   */
  visibility: ActivityVisibility;
  attachments: Array<Attachment>;
  comments: Array<FeedsV3CommentResponse>;
  feeds: Array<string>;
  filter_tags: Array<string>;
  interest_tags: Array<string>;
  latest_reactions: Array<FeedsReactionResponse>;
  mentioned_users: Array<UserResponse>;
  own_bookmarks: Array<FeedsBookmarkResponse>;
  own_reactions: Array<FeedsReactionResponse>;
  collections: Record<string, FeedsEnrichedCollectionResponse>;
  custom: Record<string, any>;
  reaction_groups: Record<string, FeedsReactionGroupResponse>;
  search_data: Record<string, any>;
  /**
   * User response object
   */
  user: UserResponse;
  deleted_at?: TimestampNS;
  edited_at?: TimestampNS;
  expires_at?: TimestampNS;
  friend_reaction_count?: number;
  is_read?: boolean;
  is_seen?: boolean;
  is_watched?: boolean;
  moderation_action?: string;
  selector_source?: string;
  text?: string;
  visibility_tag?: string;
  friend_reactions?: Array<FeedsReactionResponse>;
  latest_shares?: Array<FeedsShareResponse>;
  current_feed?: FeedsFeedResponse;
  i18n?: Record<string, string>;
  location?: FeedsActivityLocation;
  metrics?: Record<string, number>;
  moderation?: ModerationV2Response;
  notification_context?: FeedsNotificationContext;
  parent?: FeedsV3ActivityResponse;
  poll?: PollResponseData;
  score_vars?: Record<string, any>;
}

export interface FeedsV3CommentResponse {
  bookmark_count: number;
  confidence_score: number;
  created_at: TimestampNS;
  downvote_count: number;
  hidden: boolean;
  id: string;
  object_id: string;
  object_type: string;
  reaction_count: number;
  reply_count: number;
  score: number;
  /**
   * Moderation status of a comment.
   */
  status: CommentStatus;
  updated_at: TimestampNS;
  upvote_count: number;
  mentioned_users: Array<UserResponse>;
  own_reactions: Array<FeedsReactionResponse>;
  /**
   * User response object
   */
  user: UserResponse;
  controversy_score?: number;
  deleted_at?: TimestampNS;
  edited_at?: TimestampNS;
  parent_id?: string;
  text?: string;
  attachments?: Array<Attachment>;
  latest_reactions?: Array<FeedsReactionResponse>;
  custom?: Record<string, any>;
  i18n?: Record<string, string>;
  moderation?: ModerationV2Response;
  reaction_groups?: Record<string, FeedsReactionGroupResponse>;
}

export interface Field {
  short: boolean;
  title: string;
  value: string;
}

export interface FileUploadConfig {
  /**
   * The file size limit allowed in Bytes. 0 means no app-specific limit.
   * This value is configurable from Stream's Dashboard App Settings.
   */
  size_limit: number;
  /**
   * The allowed file extensions.
   */
  allowed_file_extensions: Array<string>;
  /**
   * The allowed mime types.
   */
  allowed_mime_types: Array<string>;
  /**
   * The blocked file extensions.
   */
  blocked_file_extensions: Array<string>;
  /**
   * The blocked mime types.
   */
  blocked_mime_types: Array<string>;
}

export interface FileUploadRequest {
  /**
   * file field
   */
  file?: string;
  user?: OnlyUserID;
}

export interface FileUploadResponse {
  /**
   * Duration of the request in milliseconds
   */
  duration: string;
  /**
   * URL to the uploaded asset. Should be used to put to `asset_url` attachment field
   */
  file?: string;
  /**
   * URL of the file thumbnail for supported file formats. Should be put to `thumb_url` attachment field
   */
  thumb_url?: string;
}

export interface FilterConfigResponse {
  /**
   * LLM moderation labels available as filter values
   */
  llm_labels: Array<string>;
  /**
   * AI image moderation labels available as filter values. Reflects the app's effective image taxonomy: custom Bodyguard taxonomy when enabled, otherwise the standard L1 label set.
   */
  ai_image_labels?: Array<string>;
  /**
   * Labels the image OCR pipeline can flag, available as filter values on the `label` field under the ai_image category. The app's LLM labels when LLM configurability is enabled, otherwise the AI text labels. OCR and image-classification labels share the `label` field, so a name present in both matches either.
   */
  ai_image_ocr_labels?: Array<string>;
  /**
   * AI text moderation labels available as filter values
   */
  ai_text_labels?: Array<string>;
  /**
   * Moderation config keys present in the queue, available as filter values
   */
  config_keys?: Array<string>;
  /**
   * The moderation_payload.custom keys the app has configured as review-queue filter chips (via moderation_dashboard_preferences.filterable_custom_keys). Discovery hint for the dashboard only — the filter accepts any custom key regardless of this list.
   */
  filterable_custom_keys?: Array<string>;
  /**
   * Names of the app's moderation rules, available as filter values on the `label` field when filtering rule-flagged content. Includes disabled rules, since items flagged before a rule was turned off still carry its name; excludes deleted ones. Scoped to the caller's teams on a multi-tenant app. Capped at 30 names, ordered by name, so an app above that cap is listed partially.
   */
  rule_names?: Array<string>;
  /**
   * AI image moderation labels available as filter values, as a map of L1 label to its L2 sub-labels. Reflects the app's effective image taxonomy: custom Bodyguard taxonomy when enabled, otherwise the standard catalogue of the org's enabled image providers.
   */
  ai_image_taxonomy?: Record<string, Array<string>>;
}

export interface FlagCountRuleParameters {
  threshold?: number;
}

export interface FlagDetailsResponse {
  original_text: string;
  automod?: AutomodDetailsResponse;
  extra?: Record<string, any>;
}

export interface FlagFeedbackResponse {
  created_at: TimestampNS;
  message_id: string;
  labels: Array<LabelResponse>;
}

export interface FlagItemResponse {
  duration: string;
  /**
   * Unique identifier of the created moderation item
   */
  item_id: string;
}

export interface FlagMessageDetailsResponse {
  pin_changed?: boolean;
  should_enrich?: boolean;
  skip_push?: boolean;
  updated_by_id?: string;
}

export interface FlagRequest {
  /**
   * Unique identifier of the entity being flagged
   */
  entity_id: string;
  /**
   * Type of entity being flagged (e.g., message, user)
   */
  entity_type: string;
  /**
   * ID of the user who created the flagged entity
   */
  entity_creator_id?: string;
  /**
   * Optional explanation for why the content is being flagged
   */
  reason?: string;
  /**
   * Additional metadata about the flag
   */
  custom?: Record<string, any>;
  moderation_payload?: ModerationPayload;
}

export interface FlagUserOptions {
  reason?: string;
}

export interface FloodConfig {
  allowlist?: Array<string>;
  identical?: FloodIdenticalConfig;
  similar?: FloodSimilarConfig;
}

export interface FloodIdenticalConfig {
  action: string;
  enabled: boolean;
  threshold: number;
  time_window: string;
}

export interface FloodIdenticalRuleParameters {
  min_text_length?: number;
  threshold?: number;
  time_window?: string;
  track_across_users?: boolean;
  allowlist?: Array<string>;
}

export interface FloodSimilarConfig {
  action: string;
  enabled: boolean;
  similarity_distance: number;
  threshold: number;
  time_window: string;
}

export interface FloodSimilarRuleParameters {
  min_text_length?: number;
  similarity_distance?: number;
  threshold?: number;
  time_window?: string;
  allowlist?: Array<string>;
}

export interface ForkChannelRequest {
  /**
   * ID of the top-level message to fork at. The fork copies the visible messages created up to it, itself included, and their replies up to it. Fork only at a message the agent has finished writing: a message still being streamed is copied as it is at the time of the fork
   */
  message_id: string;
  /**
   * The channel a fork creates
   */
  channel: ForkChannelTarget;
  /**
   * When true, the copied messages carry no attachments. By default attachments are copied
   */
  exclude_attachments?: boolean;
}

export interface ForkChannelResponse {
  duration: string;
  /**
   * List of channel members
   */
  members: Array<ChannelMemberResponse>;
  /**
   * List of channel messages
   */
  messages: Array<MessageResponse>;
  /**
   * List of pinned messages in the channel
   */
  pinned_messages: Array<MessageResponse>;
  threads: Array<ThreadStateResponse>;
  /**
   * A fork of an agent channel
   */
  fork: ChannelForkResponse;
  /**
   * Milliseconds until the current user's slow mode cool down period ends. Only set on client-side get or create channel and get channel requests while the user is under cool down
   */
  cooldown_remaining_ms?: number;
  /**
   * Whether this channel is hidden or not
   */
  hidden?: boolean;
  /**
   * Messages before this date are hidden from the user
   */
  hide_messages_before?: TimestampNS;
  /**
   * Number of channel watchers
   */
  watcher_count?: number;
  /**
   * Active live locations in the channel
   */
  active_live_locations?: Array<SharedLocationResponseData>;
  /**
   * Pending messages that this user has sent
   */
  pending_messages?: Array<PendingMessageResponse>;
  /**
   * List of read states
   */
  read?: Array<ReadStateResponse>;
  /**
   * The caller's own scheduled, sending and failed messages in this channel. Set only by a client-side GetOrCreateChannel or QueryChannels with include_scheduled_messages; absent when not requested or not known, in which case use the scheduled messages query
   */
  scheduled_messages?: Array<ScheduledMessageResponse>;
  /**
   * List of user who is watching the channel
   */
  watchers?: Array<UserResponse>;
  /**
   * Represents channel in chat
   */
  channel?: ChannelResponse;
  draft?: DraftResponse;
  membership?: ChannelMemberResponse;
  /**
   * The push preference details.
   */
  push_preferences?: ChannelPushPreferencesResponse;
}

export interface ForkChannelTarget {
  /**
   * ID of the new agent channel
   */
  id: string;
  /**
   * Members of the new channel. Defaults to the source channel's members
   */
  members?: Array<ChannelMemberRequest>;
  data?: ChannelInput;
}

export interface ForkMessageIDsRequest {
  /**
   * IDs of messages of the source channel, up to 1000
   */
  source_message_ids: Array<string>;
}

export interface ForkMessageIDsResponse {
  /**
   * Duration of the request in milliseconds
   */
  duration: string;
  /**
   * Maps each given source message ID the fork holds a copy of to the copy's ID. IDs the fork holds no copy of are left out
   */
  message_id_map: Record<string, string>;
}

export interface FullUserResponse {
  banned: boolean;
  created_at: TimestampNS;
  id: string;
  invisible: boolean;
  language: string;
  online: boolean;
  role: string;
  shadow_banned: boolean;
  total_unread_count: number;
  unread_channels: number;
  /**
   * @deprecated
   * Deprecated: Use total_unread_count instead.
   */
  unread_count: number;
  unread_threads: number;
  updated_at: TimestampNS;
  blocked_user_ids: Array<string>;
  channel_mutes: Array<ChannelMute>;
  devices: Array<DeviceResponse>;
  mutes: Array<UserMuteResponse>;
  teams: Array<string>;
  custom: CustomUserData;
  avg_response_time?: number;
  ban_expires?: TimestampNS;
  deactivated_at?: TimestampNS;
  deleted_at?: TimestampNS;
  image?: string;
  last_active?: TimestampNS;
  name?: string;
  latest_hidden_channels?: Array<string>;
  /**
   * The privacy settings of the user.
   */
  privacy_settings?: PrivacySettingsResponse;
  teams_role?: Record<string, string>;
}

export interface FutureChannelBanResponse {
  created_at: TimestampNS;
  expires?: TimestampNS;
  reason?: string;
  shadow?: boolean;
  /**
   * User response object
   */
  banned_by?: UserResponse;
  /**
   * User response object
   */
  user?: UserResponse;
}

export interface GetActionConfigResponse {
  duration: string;
  /**
   * Moderation action configs grouped by entity type, sorted by order ascending
   */
  action_config: Record<string, Array<ModerationActionConfigResponse>>;
}

export interface GetAppealResponse {
  duration: string;
  item?: AppealItemResponse;
}

export interface GetApplicationResponse {
  /**
   * Duration of the request in milliseconds
   */
  duration: string;
  /**
   * A type representing the app settings.
   */
  app: AppResponseFields;
}

export interface GetBlockedUsersResponse {
  /**
   * Duration of the request in milliseconds
   */
  duration: string;
  /**
   * Blocked users on this page, oldest block first
   */
  blocks: Array<BlockedUserResponse>;
  /**
   * Cursor for the next page. Absent on the last page
   */
  next?: string;
}

export interface GetConfigResponse {
  duration: string;
  config?: ConfigResponse;
}

export interface GetConfigVersionResponse {
  duration: string;
  version: ConfigVersionResponse;
  config?: ConfigResponse;
}

export interface GetDraftResponse {
  /**
   * Duration of the request in milliseconds
   */
  duration: string;
  draft: DraftResponse;
}

export interface GetHookEventsResponse {
  /**
   * Duration of the request in milliseconds
   */
  duration: string;
  events: Array<HookEvents>;
}

export interface GetManyMessagesResponse {
  duration: string;
  /**
   * List of messages
   */
  messages: Array<MessageResponse>;
}

export interface GetMessageResponse {
  /**
   * Duration of the request in milliseconds
   */
  duration: string;
  /**
   * Represents any chat message
   */
  message: MessageWithChannelResponse;
}

export interface GetOGResponse {
  duration: string;
  custom: CustomAttachmentData;
  /**
   * URL of detected video or audio
   */
  asset_url?: string;
  author_icon?: string;
  /**
   * og:site
   */
  author_link?: string;
  /**
   * og:site_name
   */
  author_name?: string;
  color?: string;
  fallback?: string;
  footer?: string;
  footer_icon?: string;
  /**
   * URL of detected image
   */
  image_url?: string;
  /**
   * extracted url from the text
   */
  og_scrape_url?: string;
  original_height?: number;
  original_width?: number;
  pretext?: string;
  /**
   * og:description
   */
  text?: string;
  /**
   * URL of detected thumb image
   */
  thumb_url?: string;
  /**
   * og:title
   */
  title?: string;
  /**
   * og:url
   */
  title_link?: string;
  /**
   * Attachment type, could be empty, image, audio or video
   */
  type?: string;
  actions?: Array<Action>;
  fields?: Array<Field>;
  giphy?: Images;
  voice_transcript?: AttachmentTranscriptResponse;
}

export interface GetOrCreateChannelDefaults {
  /**
   * Resolved defaults for a nested pagination object.
   */
  members: PagerDefaults;
  /**
   * Resolved defaults for a nested pagination object.
   */
  messages: PagerDefaults;
}

export interface GetPinnedMessagesResponse {
  /**
   * Duration of the request in milliseconds
   */
  duration: string;
  /**
   * Messages
   */
  messages: Array<MessageResponse>;
}

export interface GetReactionsResponse {
  duration: string;
  /**
   * List of reactions
   */
  reactions: Array<ReactionResponse>;
}

export interface GetRepliesResponse {
  /**
   * Duration of the request in milliseconds
   */
  duration: string;
  messages: Array<MessageResponse>;
}

export interface GetThreadResponse {
  duration: string;
  thread: ThreadStateResponse;
}

export interface GetUserGroupResponse {
  duration: string;
  user_group?: UserGroupResponse;
}

export interface GoogleVisionConfig {
  enabled?: boolean;
}

export interface GroupedChannelsBucket {
  /**
   * Channels returned for this bucket
   */
  channels: Array<ChannelStateResponseFields>;
  /**
   * Cursor for the next page of this group
   */
  next?: string;
  /**
   * Cursor for the previous page of this group
   */
  prev?: string;
  /**
   * Total unread channels matching this bucket and its filters, independent of page size
   */
  unread_channels?: number;
}

export interface GroupedChannelsGroupRequest {
  /**
   * Max channels for this group; values above 15 are capped at 15. Omitted or zero uses the request limit
   */
  limit?: number;
  /**
   * Cursor for the next page; only allowed when requesting one group
   */
  next?: string;
  /**
   * Cursor for the previous page; only allowed when requesting one group
   */
  prev?: string;
  /**
   * Optional query_timestamp $gte bound for a stored group, requiring query_timestamp sort; do not repeat its group name. For all, combine group equality/$in and date bounds with $or, or use one standalone group $ne exclusion. An empty object matches a stored group; omitted or null preserves legacy grouping.
   */
  filter_conditions?: Filters<{
    group: {
      type: string;
      operators: '$eq' | '$in' | '$ne';
    };

    query_timestamp: {
      type: Date | string;
      operators: '$gte';
    };
  }>;
}

export interface GroupedQueryChannelsRequest {
  /**
   * Default max channels per group (default 10); values above 15 are capped at 15
   */
  limit?: number;
  /**
   * Whether to subscribe to presence events for channel members
   */
  presence?: boolean;
  /**
   * Whether to start watching found channels or not
   */
  watch?: boolean;
  /**
   * Optional query_timestamp descending with NULLS LAST when enabled. Omitted sort preserves existing last_updated ordering and cursor formats
   */
  sort?: Array<SortParamRequest>;
  /**
   * Groups to return, keyed by stored group name. Each entry can define limit, next, prev, and optional filter_conditions: date bounds for stored groups; all supports combined group/date branches or one group $ne exclusion. Cursors are only allowed when requesting exactly one group. Omitted or null filters preserve legacy grouping, including all.
   */
  groups?: Record<string, GroupedChannelsGroupRequest>;
}

export interface GroupedQueryChannelsResponse {
  /**
   * Duration of the request in milliseconds
   */
  duration: string;
  /**
   * Groups keyed by the requested stored group name
   */
  groups: Record<string, GroupedChannelsBucket>;
}

export interface HarmConfig {
  cooldown_period: number;
  severity: number;
  threshold: number;
  action_sequences: Array<ActionSequence>;
  harm_types: Array<string>;
}

export interface HealthCheckEvent {
  connection_id: string;
  created_at: TimestampNS;
  custom: CustomEventData;
  type: string;
  cid?: string;
  received_at?: TimestampNS;
  me?: OwnUserResponse;
}

export interface HiddenRangeResponse {
  /**
   * Lower bound: the created_at of the message a rewind rewound to. Hidden only when `from_inclusive` is true
   */
  from: TimestampNS;
  /**
   * Whether a message created exactly at `from` is hidden too
   */
  from_inclusive: boolean;
  /**
   * Upper bound, always hidden: a message created after it is visible
   */
  to: TimestampNS;
}

export interface HideChannelRequest {
  /**
   * Whether to clear message history of the channel or not
   */
  clear_history?: boolean;
}

export interface HideChannelResponse {
  /**
   * Duration of the request in milliseconds
   */
  duration: string;
}

export interface HookEvents {
  description: string;
  name: string;
  products: Array<string>;
}

export interface IPContentCountRuleParameters {
  threshold?: number;
  time_window?: string;
}

export interface IPFlagCountRuleParameters {
  severity?: string;
  threshold?: number;
  time_window?: string;
  harm_labels?: Array<string>;
  severities?: Array<string>;
}

export interface ImageContentParameters {
  label_operator?: string;
  min_confidence?: number;
  harm_labels?: Array<string>;
}

export interface ImageData {
  frames: string;
  height: string;
  size: string;
  url: string;
  width: string;
}

export interface ImageRuleParameters {
  min_confidence?: number;
  threshold?: number;
  time_window?: string;
  harm_labels?: Array<string>;
}

export interface ImageSize {
  /**
   * Crop mode. One of: top, bottom, left, right, center
   */
  crop?: string;
  /**
   * Target image height
   */
  height?: number;
  /**
   * Resize method. One of: clip, crop, scale, fill
   */
  resize?: string;
  /**
   * Target image width
   */
  width?: number;
}

export interface ImageUploadRequest {
  file?: string;
  /**
   * field with JSON-encoded array of image size configurations
   */
  upload_sizes?: Array<ImageSize>;
  user?: OnlyUserID;
}

export interface ImageUploadResponse {
  /**
   * Duration of the request in milliseconds
   */
  duration: string;
  file?: string;
  thumb_url?: string;
  /**
   * Array of image size configurations
   */
  upload_sizes?: Array<ImageSize>;
}

export interface Images {
  fixed_height: ImageData;
  fixed_height_downsampled: ImageData;
  fixed_height_still: ImageData;
  fixed_width: ImageData;
  fixed_width_downsampled: ImageData;
  fixed_width_still: ImageData;
  original: ImageData;
}

export interface IntentConfigRequest {
  /**
   * Topics to classify conversation text against (max 20, labels must be unique)
   */
  topics?: Array<IntentTopicRequest>;
}

export interface IntentConfigResponse {
  /**
   * Topics conversation text is classified against
   */
  topics: Array<IntentTopicResponse>;
}

export interface IntentRuleParameters {
  topic: string;
  threshold?: number;
}

export interface IntentTopicRequest {
  /**
   * Unique topic label (e.g. purchase_intent)
   */
  label: string;
  /**
   * Optional description used in the classification prompt; the label alone is used when empty
   */
  description?: string;
}

export interface IntentTopicResponse {
  /**
   * Unique topic label (e.g. purchase_intent)
   */
  label: string;
  /**
   * Optional description used in the classification prompt; the label alone is used when empty
   */
  description?: string;
}

export interface KeyframeConfigRequest {
  /**
   * Stop scoring frames once one reaches the highest action the video rules can produce. The video's action is the same as scoring every frame, but its labels and per-frame results cover only the frames scored. Has no effect while a moderation rule has a video_content, video_rule or ocr_content condition, since those read the labels or text of every frame. Defaults to false
   */
  early_stop?: boolean;
  /**
   * Frames sampled per second of video for keyframe moderation. 0 or omitted uses 1.0; otherwise between 0.017 and 1.0. At most 100 frames are taken from a video, spread evenly over its length
   */
  frames_per_second?: number;
  /**
   * How sampled frames are chosen for scoring. uniform (default) scores every sampled frame; scene_change scores a sampled frame only when the scene changed, it is the first frame, or 10 s passed since the last scored frame
   */
  strategy?: 'uniform' | 'scene_change';
}

export interface KeyframeConfigResponse {
  /**
   * Stop scoring frames once one reaches the highest action the video rules can produce. The video's action is the same as scoring every frame, but its labels and per-frame results cover only the frames scored. Has no effect while a moderation rule has a video_content, video_rule or ocr_content condition, since those read the labels or text of every frame. Defaults to false
   */
  early_stop?: boolean;
  /**
   * Frames sampled per second of video for keyframe moderation. 0 or omitted uses 1.0; otherwise between 0.017 and 1.0. At most 100 frames are taken from a video, spread evenly over its length
   */
  frames_per_second?: number;
  /**
   * How sampled frames are chosen for scoring. uniform (default) scores every sampled frame; scene_change scores a sampled frame only when the scene changed, it is the first frame, or 10 s passed since the last scored frame
   */
  strategy?: 'uniform' | 'scene_change';
}

export interface KeyframeOCRRuleParameters {
  threshold?: number;
  time_window?: string;
  harm_labels?: Array<string>;
}

export interface KeyframeRuleParameters {
  min_confidence?: number;
  threshold?: number;
  time_window?: string;
  harm_labels?: Array<string>;
}

export interface LLMConfig {
  enabled: boolean;
  rules: Array<LLMRule>;
  app_context?: string;
  async?: boolean;
  custom_keys_context_description?: string;
  context_custom_keys?: Array<string>;
  severity_descriptions?: Record<string, string>;
}

export interface LLMRule {
  action:
    | 'flag'
    | 'shadow'
    | 'remove'
    | 'bounce'
    | 'bounce_flag'
    | 'bounce_remove'
    | 'keep';
  description: string;
  label: string;
  severity_rules: Array<BodyguardSeverityRule>;
}

export interface LabelResponse {
  name: string;
  harm_labels?: Array<string>;
  phrase_list_ids?: Array<number>;
}

export interface LabelThresholds {
  /**
   * Threshold for automatic message block
   */
  block?: number;
  /**
   * Threshold for automatic message flag
   */
  flag?: number;
}

export interface ListBlockListResponse {
  /**
   * Duration of the request in milliseconds
   */
  duration: string;
  blocklists: Array<BlockListResponse>;
  next_cursor?: string;
}

export interface ListConfigVersionsResponse {
  duration: string;
  /**
   * Retained versions of this configuration, newest first, including the published one
   */
  versions: Array<ConfigVersionResponse>;
  /**
   * The version moderation currently runs
   */
  published_version?: number;
}

export interface ListDevicesResponse {
  duration: string;
  /**
   * List of devices
   */
  devices: Array<DeviceResponse>;
}

export interface ListQueuesResponse {
  /**
   * Duration of the request in milliseconds
   */
  duration: string;
  queues: Array<ModerationQueueResponse>;
}

export interface ListUserGroupsResponse {
  duration: string;
  /**
   * List of user groups
   */
  user_groups: Array<UserGroupResponse>;
}

export interface MarkChannelsReadRequest {
  /**
   * Filter conditions to apply to the query
   */
  filter_conditions?: Filters<{
    app_banned: {
      type: string;
      operators: '$eq';
    };

    archived: {
      type: boolean;
      operators: '$eq';
    };

    blocked: {
      type: boolean;
      operators: '$eq';
    };

    channel_role: {
      type: string;
      operators: '$eq' | '$in';
    };

    cid: {
      type: string;
      operators: '$eq' | '$exists' | '$gt' | '$gte' | '$in' | '$lt' | '$lte';
    };

    created_at: {
      type: Date | string;
      operators: '$eq' | '$exists' | '$gt' | '$gte' | '$in' | '$lt' | '$lte';
    };

    created_by_id: {
      type: string;
      operators: '$eq' | '$exists' | '$gt' | '$gte' | '$in' | '$lt' | '$lte';
    };

    custom: {
      type: Record<string, any>;
      operators:
        | '$autocomplete'
        | '$contains'
        | '$eq'
        | '$exists'
        | '$gt'
        | '$gte'
        | '$in'
        | '$lt'
        | '$lte'
        | '$q';
    };

    disabled: {
      type: boolean;
      operators: '$eq';
    };

    distinct: {
      type: boolean;
      operators: '$eq';
    };

    filter_tags: {
      type: string;
      operators: '$eq' | '$in';
      valueTypes: { $eq: Array<string> };
    };

    frozen: {
      type: boolean;
      operators: '$eq' | '$exists' | '$gt' | '$gte' | '$in' | '$lt' | '$lte';
    };

    has_unread: {
      type: true;
      operators: '$eq';
      closedSet: true;
    };

    hidden: {
      type: boolean;
      operators: '$eq';
    };

    id: {
      type: string;
      operators: '$eq' | '$exists' | '$gt' | '$gte' | '$in' | '$lt' | '$lte';
    };

    invite: {
      type: string;
      operators: '$eq';
    };

    joined: {
      type: boolean;
      operators: '$eq';
    };

    last_message_at: {
      type: Date | string;
      operators: '$eq' | '$exists' | '$gt' | '$gte' | '$in' | '$lt' | '$lte';
    };

    last_updated: {
      type: Date | string;
      operators: '$eq' | '$exists' | '$gt' | '$gte' | '$in' | '$lt' | '$lte';
    };

    'member.user.name': {
      type: string;
      operators: '$autocomplete' | '$eq';
    };

    member_count: {
      type: number;
      operators: '$eq' | '$exists' | '$gt' | '$gte' | '$in' | '$lt' | '$lte';
    };

    members: {
      type: string;
      operators: '$eq' | '$in';
      valueTypes: { $eq: Array<string> };
    };

    message_count: {
      type: number;
      operators: '$eq' | '$exists' | '$gt' | '$gte' | '$in' | '$lt' | '$lte';
    };

    muted: {
      type: boolean;
      operators: '$eq';
    };

    name: {
      type: string;
      operators:
        | '$autocomplete'
        | '$eq'
        | '$exists'
        | '$gt'
        | '$gte'
        | '$in'
        | '$lt'
        | '$lte'
        | '$q';
    };

    pinned: {
      type: boolean;
      operators: '$eq';
    };

    team: {
      type: string;
      operators: '$eq' | '$exists' | '$gt' | '$gte' | '$in' | '$lt' | '$lte';
    };

    type: {
      type: string;
      operators: '$eq' | '$exists' | '$gt' | '$gte' | '$in' | '$lt' | '$lte';
    };

    updated_at: {
      type: Date | string;
      operators: '$eq' | '$exists' | '$gt' | '$gte' | '$in' | '$lt' | '$lte';
    };
  }>;
  /**
   * Map of channel ID to last read message ID
   */
  read_by_channel?: Record<string, string>;
}

export interface MarkDeliveredRequest {
  latest_delivered_messages?: Array<DeliveredMessagePayload>;
}

export interface MarkDeliveredResponse {
  /**
   * Duration of the request in milliseconds
   */
  duration: string;
}

export interface MarkGroupResponse {
  /**
   * Number of users who marked the message with this type
   */
  count: number;
  /**
   * The users who marked the message with this type, newest first, at most 100
   */
  latest_by: Array<MessageMarkerResponse>;
}

export interface MarkReadRequest {
  /**
   * ID of the message that is considered last read by client
   */
  message_id?: string;
  /**
   * Optional Thread ID to specifically mark a given thread as read
   */
  thread_id?: string;
}

export interface MarkReadResponse {
  /**
   * Duration of the request in milliseconds
   */
  duration: string;
  event?: MarkReadResponseEvent;
}

export interface MarkReadResponseEvent {
  channel_id: string;
  channel_type: string;
  cid: string;
  created_at: TimestampNS;
  type: string;
  channel_last_message_at?: TimestampNS;
  last_read_message_id?: string;
  team?: string;
  /**
   * Represents channel in chat
   */
  channel?: ChannelResponse;
  thread?: ThreadResponse;
  user?: UserResponseCommonFields;
}

export interface MarkReviewedRequestPayload {
  /**
   * Maximum content items to mark as reviewed
   */
  content_to_mark_as_reviewed_limit?: number;
  /**
   * Reason for the appeal decision
   */
  decision_reason?: string;
  /**
   * Skip marking content as reviewed
   */
  disable_marking_content_as_reviewed?: boolean;
  /**
   * Internal moderator note, stored on the action log and returned by QueryModerationLogs. Not shown to the appealing user; use decision_reason for that
   */
  reason?: string;
}

export interface MarkUnreadRequest {
  /**
   * ID of the message from where the channel is marked unread. Omit message_id, message_timestamp and thread_id to mark the whole channel soft unread: a dot without a counter
   */
  message_id?: string;
  /**
   * Timestamp of the message from where the channel is marked unread. Omit message_id, message_timestamp and thread_id to mark the whole channel soft unread
   */
  message_timestamp?: Date | string;
  /**
   * Mark a thread unread. Specify at most one of thread_id, message_timestamp, or message_id; omit all three to mark the channel soft unread
   */
  thread_id?: string;
}

export interface MaxStreakChangedEvent {
  created_at: TimestampNS;
  custom: CustomEventData;
  type: string;
  received_at?: TimestampNS;
}

export interface MediaDisplayResponse {
  /**
   * Reveals must be recorded via the reveal media endpoint (blurred CSAM or gore)
   */
  audit_reveal: boolean;
  /**
   * Default rendering before a reveal
   */
  mode: 'normal' | 'blur' | 'blur_grayscale';
  /**
   * Only users with the RevealProtectedMedia permission may reveal the media (CSAM)
   */
  reveal_restricted: boolean;
}

export interface MemberAddedEvent {
  /**
   * Date/time of creation
   */
  created_at: TimestampNS;
  /**
   * Represents channel in chat
   */
  channel: ChannelResponse;
  custom: CustomEventData;
  member: ChannelMemberResponse;
  /**
   * The type of event: "member.added" in this case
   */
  type: string;
  /**
   * The ID of the channel to which the member was added
   */
  channel_id?: string;
  /**
   * The number of members in the channel
   */
  channel_member_count?: number;
  /**
   * The number of messages in the channel
   */
  channel_message_count?: number;
  /**
   * The type of the channel to which the member was added
   */
  channel_type?: string;
  /**
   * The CID of the channel to which the member was added
   */
  cid?: string;
  received_at?: TimestampNS;
  /**
   * The team ID
   */
  team?: string;
  channel_custom?: CustomChannelData;
  user?: UserResponseCommonFields;
}

export interface MemberRemovedEvent {
  /**
   * Date/time of creation
   */
  created_at: TimestampNS;
  /**
   * Represents channel in chat
   */
  channel: ChannelResponse;
  custom: CustomEventData;
  member: ChannelMemberResponse;
  /**
   * The type of event: "member.removed" in this case
   */
  type: string;
  /**
   * The ID of the channel from which the member was removed
   */
  channel_id?: string;
  /**
   * The number of members in the channel
   */
  channel_member_count?: number;
  /**
   * The number of messages in the channel
   */
  channel_message_count?: number;
  /**
   * The type of the channel from which the member was removed
   */
  channel_type?: string;
  /**
   * The CID of the channel from which the member was removed
   */
  cid?: string;
  received_at?: TimestampNS;
  /**
   * The team ID
   */
  team?: string;
  channel_custom?: CustomChannelData;
  user?: UserResponseCommonFields;
}

export interface MemberUpdatedEvent {
  /**
   * Date/time of creation
   */
  created_at: TimestampNS;
  /**
   * Represents channel in chat
   */
  channel: ChannelResponse;
  custom: CustomEventData;
  member: ChannelMemberResponse;
  /**
   * The type of event: "member.updated" in this case
   */
  type: string;
  /**
   * The ID of the channel in which the member was updated
   */
  channel_id?: string;
  /**
   * The number of members in the channel
   */
  channel_member_count?: number;
  /**
   * The number of messages in the channel
   */
  channel_message_count?: number;
  /**
   * The type of the channel in which the member was updated
   */
  channel_type?: string;
  /**
   * The CID of the channel in which the member was updated
   */
  cid?: string;
  received_at?: TimestampNS;
  /**
   * The team ID
   */
  team?: string;
  channel_custom?: CustomChannelData;
  user?: UserResponseCommonFields;
}

export interface MemberUserRequest {
  id: string;
  image?: string;
  invisible?: boolean;
  language?: string;
  name?: string;
  custom?: CustomUserData;
  /**
   * The privacy settings of the user.
   */
  privacy_settings?: PrivacySettingsResponse;
}

export interface MembersResponse {
  /**
   * Duration of the request in milliseconds
   */
  duration: string;
  /**
   * List of found members
   */
  members: Array<ChannelMemberResponse>;
}

export interface MessageActionRequest {
  /**
   * ReadOnlyData to execute command with
   */
  form_data: Record<string, string>;
}

export interface MessageActionResponse {
  /**
   * Duration of the request in milliseconds
   */
  duration: string;
  /**
   * Represents any chat message
   */
  message?: MessageResponse;
}

export interface MessageChangeSet {
  attachments: boolean;
  custom: boolean;
  html: boolean;
  mentioned_user_ids: boolean;
  mml: boolean;
  pin: boolean;
  quoted_message_id: boolean;
  silent: boolean;
  text: boolean;
}

export interface MessageDeletedEvent {
  /**
   * Date/time of creation
   */
  created_at: TimestampNS;
  /**
   * Whether the message was hard deleted
   */
  hard_delete: boolean;
  message_id: string;
  custom: CustomEventData;
  /**
   * Represents any chat message
   */
  message: MessageResponse;
  /**
   * The type of event: "message.deleted" in this case
   */
  type: string;
  /**
   * The ID of the channel where the message was sent
   */
  channel_id?: string;
  /**
   * The number of members in the channel
   */
  channel_member_count?: number;
  /**
   * The number of messages in the channel
   */
  channel_message_count?: number;
  /**
   * The type of the channel where the message was sent
   */
  channel_type?: string;
  /**
   * The CID of the channel where the message was sent
   */
  cid?: string;
  /**
   * Whether the message was deleted only for the current user
   */
  deleted_for_me?: boolean;
  received_at?: TimestampNS;
  /**
   * The team ID
   */
  team?: string;
  channel_custom?: CustomChannelData;
  user?: UserResponseCommonFields;
}

export interface MessageDeliveredEvent {
  /**
   * Date/time of creation
   */
  created_at: TimestampNS;
  custom: CustomEventData;
  /**
   * The type of event: "message.delivered" in this case
   */
  type: string;
  /**
   * The ID of the channel where the message was read
   */
  channel_id?: string;
  /**
   * The number of members in the channel
   */
  channel_member_count?: number;
  /**
   * The number of messages in the channel
   */
  channel_message_count?: number;
  /**
   * The type of the channel where the message was read
   */
  channel_type?: string;
  /**
   * The CID of the channel where the message was read
   */
  cid?: string;
  /**
   * The time when the message was delivered
   */
  last_delivered_at?: TimestampNS;
  /**
   * The ID of the last delivered message
   */
  last_delivered_message_id?: string;
  received_at?: TimestampNS;
  /**
   * The team ID
   */
  team?: string;
  /**
   * Represents channel in chat
   */
  channel?: ChannelResponse;
  channel_custom?: CustomChannelData;
  user?: UserResponseCommonFields;
}

export interface MessageFlagResponse {
  created_at: TimestampNS;
  created_by_automod: boolean;
  updated_at: TimestampNS;
  approved_at?: TimestampNS;
  reason?: string;
  rejected_at?: TimestampNS;
  reviewed_at?: TimestampNS;
  custom?: Record<string, any>;
  details?: FlagDetailsResponse;
  /**
   * Represents any chat message
   */
  message?: MessageResponse;
  moderation_feedback?: FlagFeedbackResponse;
  /**
   * Result of the message moderation
   */
  moderation_result?: MessageModerationResult;
  /**
   * User response object
   */
  reviewed_by?: UserResponse;
  /**
   * User response object
   */
  user?: UserResponse;
}

export interface MessageMarkAddedEvent {
  /**
   * Date/time of creation
   */
  created_at: TimestampNS;
  /**
   * The marked message
   */
  message_id: string;
  custom: Record<string, any>;
  /**
   * A mark one user put on one message, for example played on a voice note. A mark is written once and never removed by users.
   */
  mark: MessageMarkResponse;
  /**
   * The type of event: "message.mark_added" in this case
   */
  type: string;
  /**
   * The ID of the channel holding the marked message
   */
  channel_id?: string;
  /**
   * The type of the channel holding the marked message
   */
  channel_type?: string;
  /**
   * The CID of the channel holding the marked message
   */
  cid?: string;
  /**
   * The ID of the parent message, when the marked message is a thread reply
   */
  parent_id?: string;
  received_at?: TimestampNS;
  user?: UserResponseCommonFields;
}

export interface MessageMarkResponse {
  /**
   * When the mark was written
   */
  created_at: TimestampNS;
  /**
   * The marked message
   */
  message_id: string;
  /**
   * The mark type, for example played
   */
  type: string;
  /**
   * The user who marked the message
   */
  user_id: string;
}

export interface MessageMarkWithUserResponse {
  /**
   * When the mark was written
   */
  created_at: TimestampNS;
  /**
   * The marked message
   */
  message_id: string;
  /**
   * The mark type, for example played
   */
  type: string;
  /**
   * The user who marked the message
   */
  user_id: string;
  /**
   * User response object
   */
  user: UserResponse;
}

export interface MessageMarkerResponse {
  /**
   * When the mark was written
   */
  created_at: TimestampNS;
  /**
   * The user who marked the message
   */
  user_id: string;
}

export interface MessageModerationResult {
  /**
   * Action taken by automod
   */
  action: string;
  /**
   * Date/time of creation
   */
  created_at: TimestampNS;
  /**
   * ID of the message
   */
  message_id: string;
  /**
   * Date/time of the last update
   */
  updated_at: TimestampNS;
  /**
   * Whether user has bad karma
   */
  user_bad_karma: boolean;
  /**
   * Karma of the user
   */
  user_karma: number;
  /**
   * Word that was blocked
   */
  blocked_word?: string;
  /**
   * Name of the blocklist
   */
  blocklist_name?: string;
  /**
   * User who moderated the message
   */
  moderated_by?: string;
  /**
   * Response from AI moderation
   */
  ai_moderation_response?: ModerationResponse;
  /**
   * Sets thresholds for AI moderation
   */
  moderation_thresholds?: Thresholds;
}

export interface MessageNewEvent {
  /**
   * Date/time of creation
   */
  created_at: TimestampNS;
  message_id: string;
  /**
   * The number of watchers
   */
  watcher_count: number;
  custom: CustomEventData;
  /**
   * Represents any chat message
   */
  message: MessageResponse;
  /**
   * The type of event: "message.new" in this case
   */
  type: string;
  /**
   * The ID of the channel where the message was sent
   */
  channel_id?: string;
  /**
   * The number of members in the channel
   */
  channel_member_count?: number;
  /**
   * The number of messages in the channel
   */
  channel_message_count?: number;
  /**
   * The type of the channel where the message was sent
   */
  channel_type?: string;
  /**
   * The CID of the channel where the message was sent
   */
  cid?: string;
  /**
   * The author of the parent message
   */
  parent_author?: string;
  received_at?: TimestampNS;
  /**
   * The team ID
   */
  team?: string;
  total_unread_count?: number;
  unread_channels?: number;
  /**
   * The number of unread messages
   */
  unread_count?: number;
  /**
   * The participants of the thread
   */
  thread_participants?: Array<UserResponseCommonFields>;
  /**
   * Represents channel in chat
   */
  channel?: ChannelResponse;
  channel_custom?: CustomChannelData;
  grouped_unread_channels?: Record<string, number>;
  user?: UserResponseCommonFields;
}

export interface MessageOptions {
  include_thread_participants?: boolean;
  member_custom_include?: Array<string>;
}

export interface MessagePaginationParams {
  /**
   * The timestamp to get messages with a created_at timestamp greater than
   */
  created_at_after?: Date | string;
  /**
   * The timestamp to get messages with a created_at timestamp greater than or equal to
   */
  created_at_after_or_equal?: Date | string;
  /**
   * The result will be a set of messages, that are both older and newer than the created_at timestamp provided, distributed evenly around the timestamp
   */
  created_at_around?: Date | string;
  /**
   * The timestamp to get messages with a created_at timestamp smaller than
   */
  created_at_before?: Date | string;
  /**
   * The timestamp to get messages with a created_at timestamp smaller than or equal to
   */
  created_at_before_or_equal?: Date | string;
  /**
   * The result will be a set of messages, that are both older and newer than the message with the provided ID, and the message with the ID provided will be in the middle of the set
   */
  id_around?: string;
  /**
   * The ID of the message to get messages with a timestamp greater than
   */
  id_gt?: string;
  /**
   * The ID of the message to get messages with a timestamp greater than or equal to
   */
  id_gte?: string;
  /**
   * The ID of the message to get messages with a timestamp smaller than
   */
  id_lt?: string;
  /**
   * The ID of the message to get messages with a timestamp smaller than or equal to
   */
  id_lte?: string;
  /**
   * The maximum number of messages to return (max limit
   */
  limit?: number;
}

export interface MessageReadEvent {
  /**
   * Date/time of creation
   */
  created_at: TimestampNS;
  custom: CustomEventData;
  /**
   * The type of event: "message.read" in this case
   */
  type: string;
  /**
   * The ID of the channel where the message was read
   */
  channel_id?: string;
  /**
   * The number of members in the channel
   */
  channel_member_count?: number;
  /**
   * The number of messages in the channel
   */
  channel_message_count?: number;
  /**
   * The type of the channel where the message was read
   */
  channel_type?: string;
  /**
   * The CID of the channel where the message was read
   */
  cid?: string;
  /**
   * The ID of the last read message
   */
  last_read_message_id?: string;
  received_at?: TimestampNS;
  /**
   * The team ID
   */
  team?: string;
  /**
   * Represents channel in chat
   */
  channel?: ChannelResponse;
  channel_custom?: CustomChannelData;
  thread?: ThreadResponse;
  user?: UserResponseCommonFields;
}

export interface MessageRequest {
  /**
   * Message ID is unique string identifier of the message
   */
  id?: string;
  mentioned_channel?: boolean;
  mentioned_here?: boolean;
  /**
   * Should be empty if `text` is provided. Can only be set when using server-side API
   */
  mml?: string;
  /**
   * ID of parent message (thread)
   */
  parent_id?: string;
  /**
   * Date when pinned message expires
   */
  pin_expires?: Date | string | null;
  /**
   * Whether message is pinned or not
   */
  pinned?: boolean;
  /**
   * Date when message got pinned
   */
  pinned_at?: Date | string | null;
  /**
   * Identifier of the poll to include in the message
   */
  poll_id?: string;
  quoted_message_id?: string;
  /**
   * Whether thread reply should be shown in the channel as well
   */
  show_in_channel?: boolean;
  /**
   * Whether message is silent or not
   */
  silent?: boolean;
  /**
   * Text of the message. Should be empty if `mml` is provided
   */
  text?: string;
  /**
   * Contains type of the message. One of: regular, system
   */
  type?: 'regular' | 'system';
  /**
   * Array of message attachments
   */
  attachments?: Array<Attachment>;
  /**
   * Feeds collections this message references, as name:id. Each is returned with its current data in the message's collections when the message is read. Max 10
   */
  collection_refs?: Array<string>;
  /**
   * List of user group IDs to mention. Group members who are also channel members will receive push notifications. Max 10 groups
   */
  mentioned_group_ids?: Array<string>;
  mentioned_roles?: Array<string>;
  /**
   * Array of user IDs to mention
   */
  mentioned_users?: Array<string>;
  /**
   * A list of user ids that have restricted visibility to the message
   */
  restricted_visibility?: Array<string>;
  custom?: CustomMessageData;
  shared_location?: SharedLocation;
}

export interface MessageResponse {
  /**
   * Channel unique identifier in <type>:<id> format
   */
  cid: string;
  /**
   * Date/time of creation
   */
  created_at: TimestampNS;
  deleted_reply_count: number;
  /**
   * Contains HTML markup of the message. Can only be set when using server-side API
   */
  html: string;
  /**
   * Message ID is unique string identifier of the message
   */
  id: string;
  /**
   * Whether the message mentioned the channel tag
   */
  mentioned_channel: boolean;
  /**
   * Whether the message mentioned online users with @here tag
   */
  mentioned_here: boolean;
  /**
   * Whether message is pinned or not
   */
  pinned: boolean;
  /**
   * Number of replies to this message
   */
  reply_count: number;
  /**
   * Whether the message was shadowed or not
   */
  shadowed: boolean;
  /**
   * Whether message is silent or not
   */
  silent: boolean;
  /**
   * Text of the message. Should be empty if `mml` is provided
   */
  text: string;
  /**
   * Contains type of the message. One of: regular, ephemeral, error, reply, system, deleted
   */
  type: string;
  /**
   * Date/time of the last update
   */
  updated_at: TimestampNS;
  /**
   * Array of message attachments
   */
  attachments: Array<Attachment>;
  /**
   * List of 10 latest reactions to this message
   */
  latest_reactions: Array<ReactionResponse>;
  /**
   * List of mentioned users
   */
  mentioned_users: Array<UserResponse>;
  /**
   * List of 10 latest reactions of authenticated user to this message
   */
  own_reactions: Array<ReactionResponse>;
  /**
   * A list of user ids that have restricted visibility to the message, if the list is not empty, the message is only visible to the users in the list
   */
  restricted_visibility: Array<string>;
  custom: CustomMessageData;
  /**
   * An object containing number of reactions of each type. Key: reaction type (string), value: number of reactions (int)
   */
  reaction_counts: Record<string, number>;
  /**
   * An object containing scores of reactions of each type. Key: reaction type (string), value: total score of reactions (int)
   */
  reaction_scores: Record<string, number>;
  /**
   * User response object
   */
  user: UserResponse;
  /**
   * Contains provided slash command
   */
  command?: string;
  /**
   * Date/time of deletion
   */
  deleted_at?: TimestampNS;
  deleted_for_me?: boolean;
  message_text_updated_at?: TimestampNS;
  /**
   * Should be empty if `text` is provided. Can only be set when using server-side API
   */
  mml?: string;
  /**
   * ID of parent message (thread)
   */
  parent_id?: string;
  /**
   * Date when pinned message expires
   */
  pin_expires?: TimestampNS;
  /**
   * Date when message got pinned
   */
  pinned_at?: TimestampNS;
  /**
   * Identifier of the poll to include in the message
   */
  poll_id?: string;
  quoted_message_id?: string;
  /**
   * Whether thread reply should be shown in the channel as well
   */
  show_in_channel?: boolean;
  /**
   * Feeds collections this message references, as name:id
   */
  collection_refs?: Array<string>;
  /**
   * List of user group IDs mentioned in the message. Group members who are also channel members will receive push notifications based on their push preferences. Max 10 groups
   */
  mentioned_group_ids?: Array<string>;
  /**
   * List of mentioned user group objects.
   */
  mentioned_groups?: Array<UserGroupResponse>;
  /**
   * List of roles mentioned in the message (e.g. admin, channel_moderator, custom roles). Members with matching roles will receive push notifications based on their push preferences. Max 10 roles
   */
  mentioned_roles?: Array<string>;
  /**
   * The viewer's own marks on this message, for example played. Omitted when marks are off for the channel type
   */
  own_marks?: Array<OwnMarkResponse>;
  /**
   * List of users who participate in thread
   */
  thread_participants?: Array<UserResponse>;
  /**
   * The collections in collection_refs with their current data, keyed by reference. A reference that does not resolve has status notfound
   */
  collections?: Record<string, EnrichedCollectionResponse>;
  draft?: DraftResponse;
  /**
   * Object with translations. Key `language` contains the original language key. Other keys contain translations
   */
  i18n?: Record<string, string>;
  /**
   * Contains image moderation information
   */
  image_labels?: Record<string, Array<string>>;
  /**
   * On the viewer's own messages: who marked them, per mark type (for example played). Omitted when marks are off for the channel type
   */
  mark_groups?: Record<string, MarkGroupResponse>;
  member?: ChannelMemberPartialResponse;
  /**
   * Channel member data for the users mentioned in the message, keyed by user id. Only present when the app has member custom on mentioned users enabled, and only for the first two mentioned users of each message
   */
  mentioned_channel_members?: Record<string, ChannelMemberPartialResponse>;
  moderation?: ModerationV2Response;
  /**
   * User response object
   */
  pinned_by?: UserResponse;
  poll?: PollResponseData;
  /**
   * Represents any chat message
   */
  quoted_message?: MessageResponse;
  reaction_groups?: Record<string, ReactionGroupResponse>;
  reminder?: ReminderResponseData;
  shared_location?: SharedLocationResponseData;
}

export interface MessageUndeletedEvent {
  /**
   * Date/time of creation
   */
  created_at: TimestampNS;
  message_id: string;
  custom: CustomEventData;
  /**
   * Represents any chat message
   */
  message: MessageResponse;
  /**
   * The type of event: "message.undeleted" in this case
   */
  type: string;
  /**
   * The ID of the channel where the message was sent
   */
  channel_id?: string;
  /**
   * The number of members in the channel
   */
  channel_member_count?: number;
  /**
   * The number of messages in the channel
   */
  channel_message_count?: number;
  /**
   * The type of the channel where the message was sent
   */
  channel_type?: string;
  /**
   * The CID of the channel where the message was sent
   */
  cid?: string;
  received_at?: TimestampNS;
  /**
   * The team ID
   */
  team?: string;
  channel_custom?: CustomChannelData;
}

export interface MessageUpdate {
  old_text?: string;
  change_set?: MessageChangeSet;
}

export interface MessageUpdatedEvent {
  /**
   * Date/time of creation
   */
  created_at: TimestampNS;
  message_id: string;
  custom: CustomEventData;
  /**
   * Represents any chat message
   */
  message: MessageResponse;
  /**
   * The type of event: "message.updated" in this case
   */
  type: string;
  /**
   * The ID of the channel where the message was sent
   */
  channel_id?: string;
  /**
   * The number of members in the channel
   */
  channel_member_count?: number;
  /**
   * The number of messages in the channel
   */
  channel_message_count?: number;
  /**
   * The type of the channel where the message was sent
   */
  channel_type?: string;
  /**
   * The CID of the channel where the message was sent
   */
  cid?: string;
  received_at?: TimestampNS;
  /**
   * The team ID
   */
  team?: string;
  channel_custom?: CustomChannelData;
  message_update?: MessageUpdate;
  user?: UserResponseCommonFields;
}

export interface MessageWithChannelResponse {
  /**
   * Channel unique identifier in <type>:<id> format
   */
  cid: string;
  /**
   * Date/time of creation
   */
  created_at: TimestampNS;
  deleted_reply_count: number;
  /**
   * Contains HTML markup of the message. Can only be set when using server-side API
   */
  html: string;
  /**
   * Message ID is unique string identifier of the message
   */
  id: string;
  /**
   * Whether the message mentioned the channel tag
   */
  mentioned_channel: boolean;
  /**
   * Whether the message mentioned online users with @here tag
   */
  mentioned_here: boolean;
  /**
   * Whether message is pinned or not
   */
  pinned: boolean;
  /**
   * Number of replies to this message
   */
  reply_count: number;
  /**
   * Whether the message was shadowed or not
   */
  shadowed: boolean;
  /**
   * Whether message is silent or not
   */
  silent: boolean;
  /**
   * Text of the message. Should be empty if `mml` is provided
   */
  text: string;
  /**
   * Contains type of the message. One of: regular, ephemeral, error, reply, system, deleted
   */
  type: string;
  /**
   * Date/time of the last update
   */
  updated_at: TimestampNS;
  /**
   * Array of message attachments
   */
  attachments: Array<Attachment>;
  /**
   * List of 10 latest reactions to this message
   */
  latest_reactions: Array<ReactionResponse>;
  /**
   * List of mentioned users
   */
  mentioned_users: Array<UserResponse>;
  /**
   * List of 10 latest reactions of authenticated user to this message
   */
  own_reactions: Array<ReactionResponse>;
  /**
   * A list of user ids that have restricted visibility to the message, if the list is not empty, the message is only visible to the users in the list
   */
  restricted_visibility: Array<string>;
  /**
   * Represents channel in chat
   */
  channel: ChannelResponse;
  custom: CustomMessageData;
  /**
   * An object containing number of reactions of each type. Key: reaction type (string), value: number of reactions (int)
   */
  reaction_counts: Record<string, number>;
  /**
   * An object containing scores of reactions of each type. Key: reaction type (string), value: total score of reactions (int)
   */
  reaction_scores: Record<string, number>;
  /**
   * User response object
   */
  user: UserResponse;
  /**
   * Contains provided slash command
   */
  command?: string;
  /**
   * Date/time of deletion
   */
  deleted_at?: TimestampNS;
  deleted_for_me?: boolean;
  message_text_updated_at?: TimestampNS;
  /**
   * Should be empty if `text` is provided. Can only be set when using server-side API
   */
  mml?: string;
  /**
   * ID of parent message (thread)
   */
  parent_id?: string;
  /**
   * Date when pinned message expires
   */
  pin_expires?: TimestampNS;
  /**
   * Date when message got pinned
   */
  pinned_at?: TimestampNS;
  /**
   * Identifier of the poll to include in the message
   */
  poll_id?: string;
  quoted_message_id?: string;
  /**
   * Whether thread reply should be shown in the channel as well
   */
  show_in_channel?: boolean;
  /**
   * Feeds collections this message references, as name:id
   */
  collection_refs?: Array<string>;
  /**
   * List of user group IDs mentioned in the message. Group members who are also channel members will receive push notifications based on their push preferences. Max 10 groups
   */
  mentioned_group_ids?: Array<string>;
  /**
   * List of mentioned user group objects.
   */
  mentioned_groups?: Array<UserGroupResponse>;
  /**
   * List of roles mentioned in the message (e.g. admin, channel_moderator, custom roles). Members with matching roles will receive push notifications based on their push preferences. Max 10 roles
   */
  mentioned_roles?: Array<string>;
  /**
   * The viewer's own marks on this message, for example played. Omitted when marks are off for the channel type
   */
  own_marks?: Array<OwnMarkResponse>;
  /**
   * List of users who participate in thread
   */
  thread_participants?: Array<UserResponse>;
  /**
   * The collections in collection_refs with their current data, keyed by reference. A reference that does not resolve has status notfound
   */
  collections?: Record<string, EnrichedCollectionResponse>;
  draft?: DraftResponse;
  /**
   * Object with translations. Key `language` contains the original language key. Other keys contain translations
   */
  i18n?: Record<string, string>;
  /**
   * Contains image moderation information
   */
  image_labels?: Record<string, Array<string>>;
  /**
   * On the viewer's own messages: who marked them, per mark type (for example played). Omitted when marks are off for the channel type
   */
  mark_groups?: Record<string, MarkGroupResponse>;
  member?: ChannelMemberPartialResponse;
  /**
   * Channel member data for the users mentioned in the message, keyed by user id. Only present when the app has member custom on mentioned users enabled, and only for the first two mentioned users of each message
   */
  mentioned_channel_members?: Record<string, ChannelMemberPartialResponse>;
  moderation?: ModerationV2Response;
  /**
   * User response object
   */
  pinned_by?: UserResponse;
  poll?: PollResponseData;
  /**
   * Represents any chat message
   */
  quoted_message?: MessageResponse;
  reaction_groups?: Record<string, ReactionGroupResponse>;
  reminder?: ReminderResponseData;
  shared_location?: SharedLocationResponseData;
}

export type ModerationAction =
  | 'flag'
  | 'shadow'
  | 'remove'
  | 'bounce'
  | 'bounce_flag'
  | 'bounce_remove';

export interface ModerationActionConfigResponse {
  /**
   * The action to take
   */
  action: string;
  /**
   * Description of what this action does
   */
  description: string;
  /**
   * Type of entity this action applies to
   */
  entity_type: string;
  /**
   * Icon for the dashboard
   */
  icon: string;
  /**
   * Display order (lower numbers shown first)
   */
  order: number;
  id?: string;
  /**
   * Queue type this action config belongs to
   */
  queue_type?: string;
  /**
   * Custom data for the action
   */
  custom?: Record<string, any>;
}

export interface ModerationBanResponse {
  duration: string;
}

export interface ModerationCallResponse {
  backstage: boolean;
  captioning: boolean;
  cid: string;
  created_at: TimestampNS;
  current_session_id: string;
  id: string;
  recording: boolean;
  transcribing: boolean;
  translating: boolean;
  type: string;
  updated_at: TimestampNS;
  blocked_user_ids: Array<string>;
  custom: Record<string, any>;
  channel_cid?: string;
  ended_at?: TimestampNS;
  join_ahead_time_seconds?: number;
  routing_number?: string;
  starts_at?: TimestampNS;
  team?: string;
  /**
   * User response object
   */
  created_by?: UserResponse;
}

export interface ModerationContextCaptionResponse {
  content_id: string;
  entity_creator_id: string;
  published_at: TimestampNS;
  received_at: TimestampNS;
  text: string;
  timestamp_source: string;
  truncated?: boolean;
}

export interface ModerationCustomActionEvent {
  /**
   * The ID of the custom action that was executed
   */
  action_id: string;
  created_at: TimestampNS;
  custom: CustomEventData;
  review_queue_item: ReviewQueueItemResponse;
  type: string;
  received_at?: TimestampNS;
  /**
   * Additional options passed to the custom action
   */
  action_options?: Record<string, any>;
  /**
   * Represents any chat message
   */
  message?: MessageResponse;
}

export interface ModerationEngineConfigRequest {
  /**
   * LLM model used when the provider resolves to llm, or a Stream model with provider stream (an alias, or a pinned version the server accepts). Not allowed with provider nlp. Empty uses the app's moderation settings, or the latest Stream model
   */
  model?:
    | 'gpt-4o-mini'
    | 'gpt-4o'
    | 'gpt-6-luna'
    | 'stream-mammoth-1'
    | 'stream-elephant-1'
    | 'stream-whale-1';
  /**
   * llm, nlp or stream. Empty follows the app's LLM moderation setting
   */
  provider?: 'llm' | 'nlp' | 'stream';
  /**
   * OpenAI reasoning effort for model. Requires model, and must be one the model accepts. Empty uses the model's default
   */
  reasoning_effort?: string;
  /**
   * How sure a Stream model must be before it flags: relaxed, balanced or strict. Only with provider stream. Empty is balanced
   */
  strictness?: 'relaxed' | 'balanced' | 'strict';
}

export interface ModerationEngineConfigResponse {
  /**
   * LLM model used when the provider resolves to llm, or a Stream model with provider stream (an alias, or a pinned version the server accepts). Not allowed with provider nlp. Empty uses the app's moderation settings, or the latest Stream model
   */
  model?: string;
  /**
   * llm, nlp or stream. Empty follows the app's LLM moderation setting
   */
  provider?: 'llm' | 'nlp' | 'stream';
  /**
   * OpenAI reasoning effort for model. Requires model, and must be one the model accepts. Empty uses the model's default
   */
  reasoning_effort?: string;
  /**
   * How sure a Stream model must be before it flags: relaxed, balanced or strict. Only with provider stream. Empty is balanced
   */
  strictness?: 'relaxed' | 'balanced' | 'strict';
}

export interface ModerationFlagResponse {
  created_at: TimestampNS;
  entity_id: string;
  entity_type: string;
  type: string;
  updated_at: TimestampNS;
  user_id: string;
  result: Array<Record<string, any>>;
  content_published_at?: TimestampNS;
  entity_creator_id?: string;
  /**
   * Unique identifier of the flag
   */
  id?: string;
  reason?: string;
  review_queue_item_id?: string;
  labels?: Array<string>;
  custom?: Record<string, any>;
  /**
   * Content payload for moderation
   */
  moderation_payload?: ModerationPayloadResponse;
  review_context?: ModerationReviewContextResponse;
  review_queue_item?: ReviewQueueItemResponse;
  /**
   * User response object
   */
  user?: UserResponse;
}

export interface ModerationFlaggedEvent {
  /**
   * The type of content that was flagged
   */
  content_type: string;
  created_at: TimestampNS;
  /**
   * The ID of the flagged content
   */
  object_id: string;
  custom: CustomEventData;
  type: string;
  received_at?: TimestampNS;
}

export interface ModerationMarkReviewedEvent {
  created_at: TimestampNS;
  custom: CustomEventData;
  item: ReviewQueueItemResponse;
  type: string;
  received_at?: TimestampNS;
  /**
   * Represents any chat message
   */
  message?: MessageResponse;
}

export interface ModerationPayload {
  country_code?: string;
  audios?: Array<string>;
  country_codes?: Array<string>;
  image_ordered_keys?: Array<string>;
  images?: Array<string>;
  other_media?: Array<string>;
  text_ordered_keys?: Array<string>;
  texts?: Array<string>;
  videos?: Array<string>;
  custom?: Record<string, any>;
  image_ids?: Record<string, string>;
  text_ids?: Record<string, string>;
}

export interface ModerationPayloadResponse {
  /**
   * Audio URLs to moderate
   */
  audios?: Array<string>;
  /**
   * Caller-supplied keys for images, index-aligned with images[]
   */
  image_ordered_keys?: Array<string>;
  /**
   * Image URLs to moderate
   */
  images?: Array<string>;
  /**
   * Media URLs from attachments outside the typed image/video/audio lists (custom attachment types such as GIF pickers)
   */
  other_media?: Array<string>;
  /**
   * Caller-supplied keys for texts (e.g. "title", "description"), index-aligned with texts[]
   */
  text_ordered_keys?: Array<string>;
  /**
   * Text content to moderate
   */
  texts?: Array<string>;
  /**
   * Video URLs to moderate
   */
  videos?: Array<string>;
  /**
   * Custom data for moderation
   */
  custom?: Record<string, any>;
  /**
   * Caller-supplied content IDs per image key (from content_ids on /analyze)
   */
  image_ids?: Record<string, string>;
  /**
   * Caller-supplied content IDs per text key (from content_ids on /analyze)
   */
  text_ids?: Record<string, string>;
}

export interface ModerationQueueResponse {
  created_at: TimestampNS;
  created_by: string;
  description: string;
  id: string;
  item_count: number;
  item_count_capped: boolean;
  item_count_pending: boolean;
  name: string;
  type: string;
  updated_at: TimestampNS;
  sort: Array<Record<string, any>>;
  filters: Record<string, any>;
}

export interface ModerationResponse {
  /**
   * Action taken by automod
   */
  action: string;
  /**
   * Explicit score
   */
  explicit: number;
  /**
   * Spam score
   */
  spam: number;
  /**
   * Toxicity score
   */
  toxic: number;
}

export interface ModerationReviewContextResponse {
  available: boolean;
  captured_at: TimestampNS;
  cutoff_at: TimestampNS;
  kind: string;
  version: number;
  captions: Array<ModerationContextCaptionResponse>;
  reason?: string;
  truncated?: boolean;
}

export interface ModerationV2Response {
  action: string;
  original_text: string;
  blocklist_matched?: string;
  platform_circumvented?: boolean;
  semantic_filter_matched?: string;
  blocklists_matched?: Array<string>;
  image_harms?: Array<string>;
  text_harms?: Array<string>;
}

export interface MuteChannelRequest {
  /**
   * Duration of mute in milliseconds
   */
  expiration?: number;
  /**
   * Channel CIDs to mute (if multiple channels)
   */
  channel_cids?: Array<string>;
}

export interface MuteChannelResponse {
  duration: string;
  /**
   * Object with mutes (if multiple channels were muted)
   */
  channel_mutes?: Array<ChannelMute>;
  channel_mute?: ChannelMute;
  own_user?: OwnUserResponse;
}

export interface MuteRequest {
  /**
   * User IDs to mute (if multiple users)
   */
  target_ids: Array<string>;
  /**
   * Duration of mute in minutes
   */
  timeout?: number;
}

export interface MuteResponse {
  duration: string;
  /**
   * Object with mutes (if multiple users were muted)
   */
  mutes?: Array<UserMuteResponse>;
  /**
   * A list of users that can't be found. Common cause for this is deleted users
   */
  non_existing_users?: Array<string>;
  own_user?: OwnUserResponse;
}

export interface NoraSkipDetailsResponse {
  skipped_at: TimestampNS;
  age_seconds?: number;
  daily_limit?: number;
  flag_created_at?: TimestampNS;
  max_age_seconds?: number;
  queue_capacity?: number;
}

export interface NotificationAddedToChannelEvent {
  /**
   * Date/time of creation
   */
  created_at: TimestampNS;
  /**
   * Represents channel in chat
   */
  channel: ChannelResponse;
  custom: CustomEventData;
  member: ChannelMemberResponse;
  /**
   * The type of event: "notification.added_to_channel" in this case
   */
  type: string;
  /**
   * The ID of the channel to which the user was added
   */
  channel_id?: string;
  channel_member_count?: number;
  channel_message_count?: number;
  /**
   * The type of the channel to which the user was added
   */
  channel_type?: string;
  /**
   * The CID of the channel to which the user was added
   */
  cid?: string;
  received_at?: TimestampNS;
  /**
   * The team ID
   */
  team?: string;
  /**
   * The total number of unread messages
   */
  total_unread_count?: number;
  /**
   * The number of channels with unread messages
   */
  unread_channels?: number;
  /**
   * The number of unread messages
   */
  unread_count?: number;
  channel_custom?: CustomChannelData;
  grouped_unread_channels?: Record<string, number>;
}

export interface NotificationChannelDeletedEvent {
  /**
   * Date/time of creation
   */
  created_at: TimestampNS;
  /**
   * Represents channel in chat
   */
  channel: ChannelResponse;
  custom: CustomEventData;
  /**
   * The type of event: "notification.channel_deleted" in this case
   */
  type: string;
  /**
   * The ID of the channel which was deleted
   */
  channel_id?: string;
  /**
   * The number of members in the channel
   */
  channel_member_count?: number;
  channel_message_count?: number;
  /**
   * The type of the channel which was deleted
   */
  channel_type?: string;
  /**
   * The CID of the channel which was deleted
   */
  cid?: string;
  received_at?: TimestampNS;
  /**
   * The team ID
   */
  team?: string;
  /**
   * The total number of unread messages
   */
  total_unread_count?: number;
  /**
   * The number of channels with unread messages
   */
  unread_channels?: number;
  /**
   * The number of unread messages in the channel
   */
  unread_count?: number;
  channel_custom?: CustomChannelData;
  grouped_unread_channels?: Record<string, number>;
}

export interface NotificationChannelMutesUpdatedEvent {
  /**
   * Date/time of creation
   */
  created_at: TimestampNS;
  custom: CustomEventData;
  me: OwnUserResponse;
  /**
   * The type of event: "notification.channel_mutes_updated" in this case
   */
  type: string;
  received_at?: TimestampNS;
}

export interface NotificationChannelPartialUpdatedEvent {
  /**
   * Date/time of creation
   */
  created_at: TimestampNS;
  /**
   * Basic channel data and the complete custom data after a partial update.
   */
  channel: ChannelPartialUpdateResponse;
  custom: CustomEventData;
  /**
   * The type of event: "notification.channel_partial_updated" in this case
   */
  type: string;
  /**
   * The ID of the updated channel
   */
  channel_id?: string;
  channel_member_count?: number;
  channel_message_count?: number;
  /**
   * The type of the updated channel
   */
  channel_type?: string;
  /**
   * The CID of the updated channel
   */
  cid?: string;
  received_at?: TimestampNS;
  /**
   * The team ID
   */
  team?: string;
  channel_custom?: CustomChannelData;
}

export interface NotificationChannelRewoundEvent {
  /**
   * Date/time of creation
   */
  created_at: TimestampNS;
  /**
   * Represents channel in chat
   */
  channel: ChannelResponse;
  custom: CustomEventData;
  /**
   * A rewind of an agent channel
   */
  rewind: ChannelRewindResponse;
  /**
   * The type of event: "notification.channel_rewound" in this case
   */
  type: string;
  /**
   * The ID of the channel which was rewound
   */
  channel_id?: string;
  /**
   * The number of members in the channel
   */
  channel_member_count?: number;
  channel_message_count?: number;
  /**
   * The type of the channel which was rewound
   */
  channel_type?: string;
  /**
   * The CID of the channel which was rewound
   */
  cid?: string;
  received_at?: TimestampNS;
  /**
   * The team ID
   */
  team?: string;
  /**
   * The total number of unread messages
   */
  total_unread_count?: number;
  /**
   * The number of channels with unread messages
   */
  unread_channels?: number;
  /**
   * The number of unread messages in the channel
   */
  unread_count?: number;
  /**
   * Unread messages of the receiving member in this channel, read from the primary at delivery, after the rewind took the hidden messages out of it. Absent when unknown
   */
  unread_messages?: number;
  /**
   * The channel's merged hidden created_at ranges after the rewind, every earlier rewind's included, sorted by `from`, at most 100. `to` is always hidden, `from` only when `from_inclusive` is true. Ranges only grow and events can arrive out of order, so union them with the ranges already held
   */
  hidden_ranges?: Array<HiddenRangeResponse>;
  channel_custom?: CustomChannelData;
  grouped_unread_channels?: Record<string, number>;
}

export interface NotificationChannelTruncatedEvent {
  /**
   * Date/time of creation
   */
  created_at: TimestampNS;
  /**
   * Represents channel in chat
   */
  channel: ChannelResponse;
  custom: CustomEventData;
  /**
   * The type of event: "notification.channel_truncated" in this case
   */
  type: string;
  /**
   * The ID of the channel which was truncated
   */
  channel_id?: string;
  /**
   * The number of members in the channel
   */
  channel_member_count?: number;
  channel_message_count?: number;
  /**
   * The type of the channel which was truncated
   */
  channel_type?: string;
  /**
   * The CID of the channel which was truncated
   */
  cid?: string;
  message_id?: string;
  received_at?: TimestampNS;
  /**
   * The team ID
   */
  team?: string;
  /**
   * The total number of unread messages
   */
  total_unread_count?: number;
  /**
   * The number of channels with unread messages
   */
  unread_channels?: number;
  /**
   * The number of unread messages in the channel
   */
  unread_count?: number;
  channel_custom?: CustomChannelData;
  grouped_unread_channels?: Record<string, number>;
  /**
   * Represents any chat message
   */
  message?: MessageResponse;
}

export interface NotificationInviteAcceptedEvent {
  /**
   * Date/time of creation
   */
  created_at: TimestampNS;
  /**
   * Represents channel in chat
   */
  channel: ChannelResponse;
  custom: CustomEventData;
  member: ChannelMemberResponse;
  /**
   * The type of event: "notification.invite_accepted" in this case
   */
  type: string;
  /**
   * The ID of the channel to which the user accepted the invite
   */
  channel_id?: string;
  /**
   * The number of members in the channel
   */
  channel_member_count?: number;
  /**
   * The number of messages in the channel
   */
  channel_message_count?: number;
  /**
   * The type of the channel to which the user accepted the invite
   */
  channel_type?: string;
  /**
   * The CID of the channel to which the user accepted the invite
   */
  cid?: string;
  received_at?: TimestampNS;
  /**
   * The team ID
   */
  team?: string;
  channel_custom?: CustomChannelData;
  user?: UserResponseCommonFields;
}

export interface NotificationInviteRejectedEvent {
  /**
   * Date/time of creation
   */
  created_at: TimestampNS;
  /**
   * Represents channel in chat
   */
  channel: ChannelResponse;
  custom: CustomEventData;
  member: ChannelMemberResponse;
  /**
   * The type of event: "notification.invite_rejected" in this case
   */
  type: string;
  /**
   * The ID of the channel to which the user rejected the invite
   */
  channel_id?: string;
  /**
   * The number of members in the channel
   */
  channel_member_count?: number;
  /**
   * The number of messages in the channel
   */
  channel_message_count?: number;
  /**
   * The type of the channel to which the user rejected the invite
   */
  channel_type?: string;
  /**
   * The CID of the channel to which the user rejected the invite
   */
  cid?: string;
  received_at?: TimestampNS;
  /**
   * The team ID
   */
  team?: string;
  channel_custom?: CustomChannelData;
  user?: UserResponseCommonFields;
}

export interface NotificationInvitedEvent {
  /**
   * Date/time of creation
   */
  created_at: TimestampNS;
  /**
   * Represents channel in chat
   */
  channel: ChannelResponse;
  custom: CustomEventData;
  member: ChannelMemberResponse;
  /**
   * The type of event: "notification.invited" in this case
   */
  type: string;
  /**
   * The ID of the channel to which the user was invited
   */
  channel_id?: string;
  /**
   * The number of members in the channel
   */
  channel_member_count?: number;
  /**
   * The number of messages in the channel
   */
  channel_message_count?: number;
  /**
   * The type of the channel to which the user was invited
   */
  channel_type?: string;
  /**
   * The CID of the channel to which the user was invited
   */
  cid?: string;
  received_at?: TimestampNS;
  /**
   * The team ID
   */
  team?: string;
  channel_custom?: CustomChannelData;
  user?: UserResponseCommonFields;
}

export interface NotificationMarkReadEvent {
  /**
   * Date/time of creation
   */
  created_at: TimestampNS;
  /**
   * The total number of unread messages
   */
  total_unread_count: number;
  /**
   * The number of channels with unread messages
   */
  unread_channels: number;
  /**
   * The total number of unread messages
   */
  unread_count: number;
  custom: CustomEventData;
  /**
   * The type of event: "notification.mark_read" in this case
   */
  type: string;
  /**
   * The ID of the channel which was marked as read
   */
  channel_id?: string;
  /**
   * The number of members in the channel
   */
  channel_member_count?: number;
  channel_message_count?: number;
  /**
   * The type of the channel which was marked as read
   */
  channel_type?: string;
  /**
   * The CID of the channel which was marked as read
   */
  cid?: string;
  /**
   * The ID of the last read message
   */
  last_read_message_id?: string;
  received_at?: TimestampNS;
  /**
   * The team ID
   */
  team?: string;
  /**
   * The ID of the thread which was marked as read
   */
  thread_id?: string;
  /**
   * The total number of unread messages in the threads
   */
  unread_thread_messages?: number;
  /**
   * The number of unread threads
   */
  unread_threads?: number;
  /**
   * Represents channel in chat
   */
  channel?: ChannelResponse;
  channel_custom?: CustomChannelData;
  grouped_unread_channels?: Record<string, number>;
  thread?: ThreadResponse;
  user?: UserResponseCommonFields;
}

export interface NotificationMarkUnreadEvent {
  /**
   * Date/time of creation
   */
  created_at: TimestampNS;
  custom: CustomEventData;
  /**
   * The type of event: "notification.mark_unread" in this case
   */
  type: string;
  /**
   * The ID of the channel which was marked as unread
   */
  channel_id?: string;
  /**
   * The number of members in the channel
   */
  channel_member_count?: number;
  channel_message_count?: number;
  /**
   * The type of the channel which was marked as unread
   */
  channel_type?: string;
  /**
   * The CID of the channel which was marked as unread
   */
  cid?: string;
  /**
   * The ID of the first unread message
   */
  first_unread_message_id?: string;
  /**
   * The time when the channel/thread was marked as unread
   */
  last_read_at?: TimestampNS;
  /**
   * The ID of the last read message
   */
  last_read_message_id?: string;
  received_at?: TimestampNS;
  /**
   * True when the channel was marked unread without a message: an unread dot with no counter
   */
  soft_unread?: boolean;
  /**
   * The team ID
   */
  team?: string;
  /**
   * The ID of the thread which was marked as unread
   */
  thread_id?: string;
  /**
   * The total number of unread messages
   */
  total_unread_count?: number;
  /**
   * The number of channels with unread messages
   */
  unread_channels?: number;
  /**
   * The total number of unread messages
   */
  unread_count?: number;
  /**
   * The number of unread messages in the channel/thread after first_unread_message_id
   */
  unread_messages?: number;
  /**
   * The total number of unread messages in the threads
   */
  unread_thread_messages?: number;
  /**
   * The number of unread threads
   */
  unread_threads?: number;
  /**
   * Represents channel in chat
   */
  channel?: ChannelResponse;
  channel_custom?: CustomChannelData;
  grouped_unread_channels?: Record<string, number>;
  user?: UserResponseCommonFields;
}

export interface NotificationMutesUpdatedEvent {
  /**
   * Date/time of creation
   */
  created_at: TimestampNS;
  custom: CustomEventData;
  me: OwnUserResponse;
  /**
   * The type of event: "notification.mutes_updated" in this case
   */
  type: string;
  received_at?: TimestampNS;
}

export interface NotificationNewMessageEvent {
  /**
   * Date/time of creation
   */
  created_at: TimestampNS;
  message_id: string;
  /**
   * The number of watchers
   */
  watcher_count: number;
  /**
   * Represents channel in chat
   */
  channel: ChannelResponse;
  custom: CustomEventData;
  /**
   * Represents any chat message
   */
  message: MessageResponse;
  /**
   * The type of event: "notification.message_new" in this case
   */
  type: string;
  /**
   * The ID of the channel where the message was sent
   */
  channel_id?: string;
  channel_member_count?: number;
  channel_message_count?: number;
  /**
   * The type of the channel where the message was sent
   */
  channel_type?: string;
  /**
   * The CID of the channel where the message was sent
   */
  cid?: string;
  parent_author?: string;
  received_at?: TimestampNS;
  /**
   * The team ID
   */
  team?: string;
  total_unread_count?: number;
  unread_channels?: number;
  unread_count?: number;
  /**
   * The participants of the thread
   */
  thread_participants?: Array<UserResponseCommonFields>;
  channel_custom?: CustomChannelData;
  grouped_unread_channels?: Record<string, number>;
}

export interface NotificationRemovedFromChannelEvent {
  /**
   * Date/time of creation
   */
  created_at: TimestampNS;
  /**
   * Represents channel in chat
   */
  channel: ChannelResponse;
  custom: CustomEventData;
  member: ChannelMemberResponse;
  /**
   * The type of event: "notification.removed_from_channel" in this case
   */
  type: string;
  /**
   * The ID of the channel from which the user was removed
   */
  channel_id?: string;
  /**
   * The number of members in the channel
   */
  channel_member_count?: number;
  /**
   * The number of messages in the channel
   */
  channel_message_count?: number;
  /**
   * The type of the channel from which the user was removed
   */
  channel_type?: string;
  /**
   * The CID of the channel from which the user was removed
   */
  cid?: string;
  received_at?: TimestampNS;
  /**
   * The team ID
   */
  team?: string;
  channel_custom?: CustomChannelData;
  user?: UserResponseCommonFields;
}

export interface NotificationSoftUnreadClearedEvent {
  /**
   * Date/time of creation
   */
  created_at: TimestampNS;
  custom: CustomEventData;
  /**
   * The type of event: "notification.soft_unread_cleared" in this case
   */
  type: string;
  /**
   * The ID of the channel whose soft unread flag was cleared
   */
  channel_id?: string;
  /**
   * The type of the channel whose soft unread flag was cleared
   */
  channel_type?: string;
  /**
   * The CID of the channel whose soft unread flag was cleared
   */
  cid?: string;
  received_at?: TimestampNS;
  /**
   * The total number of unread messages
   */
  total_unread_count?: number;
  /**
   * The number of unread channels
   */
  unread_channels?: number;
  /**
   * The total number of unread messages
   */
  unread_count?: number;
  /**
   * The number of unread threads
   */
  unread_threads?: number;
  /**
   * The unread channel count per unread bucket, for apps with grouped unread counts
   */
  grouped_unread_channels?: Record<string, number>;
  user?: UserResponseCommonFields;
}

export interface NotificationThreadMessageNewEvent {
  /**
   * Date/time of creation
   */
  created_at: TimestampNS;
  message_id: string;
  /**
   * The ID of the thread
   */
  thread_id: string;
  /**
   * The number of watchers
   */
  watcher_count: number;
  /**
   * Represents channel in chat
   */
  channel: ChannelResponse;
  custom: CustomEventData;
  /**
   * Represents any chat message
   */
  message: MessageResponse;
  /**
   * The type of event: "notification.message_new" in this case
   */
  type: string;
  /**
   * The ID of the channel where the message was sent
   */
  channel_id?: string;
  channel_member_count?: number;
  channel_message_count?: number;
  /**
   * The type of the channel where the message was sent
   */
  channel_type?: string;
  /**
   * The CID of the channel where the message was sent
   */
  cid?: string;
  parent_author?: string;
  received_at?: TimestampNS;
  /**
   * The team ID
   */
  team?: string;
  unread_thread_messages?: number;
  unread_threads?: number;
  /**
   * The participants of the thread
   */
  thread_participants?: Array<UserResponseCommonFields>;
  channel_custom?: CustomChannelData;
}

export interface OCRContentParameters {
  label_operator?: string;
  severity?: string;
  harm_labels?: Array<string>;
  severities?: Array<string>;
}

export interface OCRRule {
  /**
   * What a moderation rule does when it matches.
   */
  action: ModerationAction;
  label: string;
}

export interface OnlyUserID {
  id: string;
}

export interface OwnMarkResponse {
  /**
   * When the mark was written
   */
  created_at: TimestampNS;
  /**
   * The mark type, for example played
   */
  type: string;
}

export interface OwnUserResponse {
  banned: boolean;
  created_at: TimestampNS;
  id: string;
  invisible: boolean;
  language: string;
  online: boolean;
  role: string;
  total_unread_count: number;
  unread_channels: number;
  /**
   * @deprecated
   * Deprecated: Use total_unread_count instead.
   */
  unread_count: number;
  unread_threads: number;
  updated_at: TimestampNS;
  blocked_user_ids: Array<string>;
  channel_mutes: Array<ChannelMute>;
  devices: Array<DeviceResponse>;
  mutes: Array<UserMuteResponse>;
  teams: Array<string>;
  custom: CustomUserData;
  avg_response_time?: number;
  deactivated_at?: TimestampNS;
  deleted_at?: TimestampNS;
  image?: string;
  last_active?: TimestampNS;
  name?: string;
  latest_hidden_channels?: Array<string>;
  /**
   * The privacy settings of the user.
   */
  privacy_settings?: PrivacySettingsResponse;
  /**
   * The push preference details.
   */
  push_preferences?: PushPreferencesResponse;
  teams_role?: Record<string, string>;
  total_unread_count_by_team?: Record<string, number>;
}

export interface PagerDefaults {
  /**
   * Number of records returned when `limit` is omitted.
   */
  limit: number;
}

export interface PaginationParams {
  id_gt?: number;
  id_gte?: number;
  id_lt?: number;
  id_lte?: number;
  limit?: number;
  offset?: number;
}

export interface ParsedPredefinedFilterResponse {
  name: string;
  filter: Record<string, any>;
  sort?: Array<SortParamRequest>;
}

export interface PendingMessageEvent {
  /**
   * Date/time of creation
   */
  created_at: TimestampNS;
  /**
   * The method used for the pending message
   */
  method: string;
  custom: CustomEventData;
  /**
   * The type of event: "message.pending" in this case
   */
  type: string;
  received_at?: TimestampNS;
  /**
   * Represents channel in chat
   */
  channel?: ChannelResponse;
  /**
   * Represents any chat message
   */
  message?: MessageResponse;
  /**
   * Metadata attached to the pending message
   */
  metadata?: Record<string, string>;
  /**
   * User response object
   */
  user?: UserResponse;
}

export interface PendingMessageResponse {
  /**
   * Represents channel in chat
   */
  channel?: ChannelResponse;
  /**
   * Represents any chat message
   */
  message?: MessageResponse;
  /**
   * User response object
   */
  user?: UserResponse;
}

export interface PollClosedEvent {
  /**
   * Date/time of creation
   */
  created_at: TimestampNS;
  custom: CustomEventData;
  poll: PollResponseData;
  /**
   * The type of event: "poll.closed" in this case
   */
  type: string;
  activity_id?: string;
  /**
   * The CID of the channel containing the poll
   */
  cid?: string;
  /**
   * The ID of the message containing the poll
   */
  message_id?: string;
  received_at?: TimestampNS;
}

export interface PollDeletedEvent {
  /**
   * Date/time of creation
   */
  created_at: TimestampNS;
  custom: CustomEventData;
  poll: PollResponseData;
  /**
   * The type of event: "poll.deleted" in this case
   */
  type: string;
  activity_id?: string;
  /**
   * The CID of the channel containing the poll
   */
  cid?: string;
  /**
   * The ID of the message containing the poll
   */
  message_id?: string;
  received_at?: TimestampNS;
}

export interface PollOptionInput {
  text?: string;
  custom?: CustomPollOptionData;
}

export interface PollOptionRequest {
  id: string;
  text?: string;
  custom?: CustomPollOptionData;
}

export interface PollOptionResponse {
  /**
   * Duration of the request in milliseconds
   */
  duration: string;
  poll_option: PollOptionResponseData;
}

export interface PollOptionResponseData {
  id: string;
  text: string;
  custom: CustomPollOptionData;
  text_i18n?: Record<string, string>;
}

export interface PollResponse {
  /**
   * Duration of the request in milliseconds
   */
  duration: string;
  poll: PollResponseData;
}

export interface PollResponseData {
  allow_answers: boolean;
  allow_user_suggested_options: boolean;
  answers_count: number;
  created_at: TimestampNS;
  created_by_id: string;
  description: string;
  enforce_unique_vote: boolean;
  id: string;
  name: string;
  updated_at: TimestampNS;
  vote_count: number;
  /**
   * Voting visibility of the poll
   */
  voting_visibility: VotingVisibility;
  latest_answers: Array<PollVoteResponseData>;
  options: Array<PollOptionResponseData>;
  own_votes: Array<PollVoteResponseData>;
  custom: CustomPollData;
  latest_votes_by_option: Record<string, Array<PollVoteResponseData>>;
  vote_counts_by_option: Record<string, number>;
  is_closed?: boolean;
  max_votes_allowed?: number;
  /**
   * User response object
   */
  created_by?: UserResponse;
  description_i18n?: Record<string, string>;
  name_i18n?: Record<string, string>;
}

export interface PollUpdatedEvent {
  /**
   * Date/time of creation
   */
  created_at: TimestampNS;
  custom: CustomEventData;
  poll: PollResponseData;
  /**
   * The type of event: "poll.updated" in this case
   */
  type: string;
  activity_id?: string;
  /**
   * The CID of the channel containing the poll
   */
  cid?: string;
  /**
   * The ID of the message containing the poll
   */
  message_id?: string;
  received_at?: TimestampNS;
}

export interface PollVoteCastedEvent {
  /**
   * Date/time of creation
   */
  created_at: TimestampNS;
  custom: CustomEventData;
  poll: PollResponseData;
  poll_vote: PollVoteResponseData;
  /**
   * The type of event: "poll.vote_casted" in this case
   */
  type: string;
  activity_id?: string;
  /**
   * The CID of the channel containing the poll
   */
  cid?: string;
  /**
   * The ID of the message containing the poll
   */
  message_id?: string;
  received_at?: TimestampNS;
}

export interface PollVoteChangedEvent {
  /**
   * Date/time of creation
   */
  created_at: TimestampNS;
  custom: CustomEventData;
  poll: PollResponseData;
  poll_vote: PollVoteResponseData;
  /**
   * The type of event: "poll.vote_changed" in this case
   */
  type: string;
  activity_id?: string;
  /**
   * The CID of the channel containing the poll
   */
  cid?: string;
  /**
   * The ID of the message containing the poll
   */
  message_id?: string;
  received_at?: TimestampNS;
}

export interface PollVoteRemovedEvent {
  /**
   * Date/time of creation
   */
  created_at: TimestampNS;
  custom: CustomEventData;
  poll: PollResponseData;
  poll_vote: PollVoteResponseData;
  /**
   * The type of event: "poll.vote_removed" in this case
   */
  type: string;
  activity_id?: string;
  /**
   * The CID of the channel containing the poll
   */
  cid?: string;
  /**
   * The ID of the message containing the poll
   */
  message_id?: string;
  received_at?: TimestampNS;
}

export interface PollVoteResponse {
  /**
   * Duration of the request in milliseconds
   */
  duration: string;
  poll?: PollResponseData;
  vote?: PollVoteResponseData;
}

export interface PollVoteResponseData {
  created_at: TimestampNS;
  id: string;
  option_id: string;
  poll_id: string;
  updated_at: TimestampNS;
  answer_text?: string;
  is_answer?: boolean;
  user_id?: string;
  answer_text_i18n?: Record<string, string>;
  /**
   * User response object
   */
  user?: UserResponse;
}

export interface PollVotesResponse {
  /**
   * Duration of the request in milliseconds
   */
  duration: string;
  /**
   * Poll votes
   */
  votes: Array<PollVoteResponseData>;
  next?: string;
  prev?: string;
}

export interface PrivacySettingsResponse {
  /**
   * The settings for the delivery receipt events.
   */
  delivery_receipts?: DeliveryReceiptsResponse;
  /**
   * The settings for the read receipt events.
   */
  read_receipts?: ReadReceiptsResponse;
  /**
   * The settings for typing indicator events.
   */
  typing_indicators?: TypingIndicatorsResponse;
}

export interface PublishConfigVersionRequest {
  /**
   * Team associated with the configuration
   */
  team?: string;
}

export interface PublishConfigVersionResponse {
  duration: string;
  config?: ConfigResponse;
}

export type PushLevel = 'all' | 'all_mentions' | 'mentions' | 'direct_mentions' | 'none';

export interface PushPreferenceInput {
  /**
   * Set the push preferences for a specific channel. If empty it sets the default for the user
   */
  channel_cid?: string;
  /**
   * Set the level of chat push notifications for the user. Note: "mentions" is deprecated in favor of "direct_mentions". One of: all, mentions, direct_mentions, all_mentions, none, default
   */
  chat_level?:
    | 'all'
    | 'mentions'
    | 'direct_mentions'
    | 'all_mentions'
    | 'none'
    | 'default';
  /**
   * Disable push notifications till a certain time
   */
  disabled_until?: Date | string;
  /**
   * Remove the disabled until time. (IE stop snoozing notifications)
   */
  remove_disable?: boolean;
  /**
   * Remove the user's quiet-hours schedule, the counterpart of remove_disable. It is applied before schedule, so sending both in one item replaces the stored schedule instead of merging into it. Cannot be combined with channel_cid. To switch from a schedule to a snooze, send remove_schedule together with disabled_until.
   */
  remove_schedule?: boolean;
  /**
   * The user id for which to set the push preferences. Required when using server side auths, defaults to current user with client side auth.
   */
  user_id?: string;
  chat_preferences?: ChatPreferencesInput;
  /**
   * A recurring quiet-hours schedule: while any quiet window is active, push notifications for the user are suppressed. Suppressed notifications are dropped, not delayed.
   */
  schedule?: PushScheduleInput;
}

export interface PushPreferencesResponse {
  /**
   * The scope level of the push notifications.
   */
  chat_level?: string;
  /**
   * If provided the notifications will be disabled until the set date.
   */
  disabled_until?: TimestampNS;
  chat_preferences?: ChatPreferencesResponse;
  /**
   * A recurring quiet-hours schedule: while any quiet window is active, push notifications for the user are suppressed. Suppressed notifications are dropped, not delayed.
   */
  schedule?: PushScheduleResponse;
}

export type PushProviderName = 'firebase' | 'apn' | 'huawei' | 'xiaomi';

export interface PushScheduleInput {
  /**
   * IANA time zone name the quiet windows are evaluated in, for example Europe/Amsterdam or America/New_York. Daylight saving time is followed automatically for region-based names. Offsets such as +02:00 and the name "Local" are rejected; fixed-offset zones such as UTC or Etc/GMT-2 are accepted but never shift for daylight saving time. When updating an existing schedule, a non-empty timezone replaces the stored one and leaves the stored quiet_hours untouched.
   */
  timezone?: string;
  /**
   * The quiet windows, 1 to 7 rules. Push is suppressed while any rule is active. When present it replaces all stored rules; omit it to keep them, for example to change only the timezone. An empty array counts as omitted, so it cannot be used to clear the rules: use remove_schedule for that.
   */
  quiet_hours?: Array<QuietHoursRuleInput>;
}

export interface PushScheduleResponse {
  /**
   * IANA time zone name the quiet windows are evaluated in, for example Europe/Amsterdam.
   */
  timezone: string;
  /**
   * The quiet windows. Push is suppressed while any rule is active.
   */
  quiet_hours: Array<QuietHoursRuleResponse>;
}

export interface QueryAppealsRequest {
  /**
   * Whether to also return the number of appeals matching the filter (total and capped). Set limit to 0 to get only the count. Not returned for team-scoped moderators, or when the count fails.
   */
  include_count?: boolean;
  limit?: number;
  next?: string;
  prev?: string;
  /**
   * Sorting parameters for appeals
   */
  sort?: Array<SortParamRequest>;
  /**
   * Filter conditions for appeals
   */
  filter?: Filters<{
    appeal_reason: {
      type: string;
      operators: '$eq' | '$exists' | '$gt' | '$gte' | '$in' | '$lt' | '$lte';
    };

    created_at: {
      type: Date | string;
      operators: '$eq' | '$exists' | '$gt' | '$gte' | '$in' | '$lt' | '$lte';
    };

    decided_by: {
      type: string;
      operators: '$eq' | '$exists' | '$gt' | '$gte' | '$in' | '$lt' | '$lte';
    };

    decision_reason: {
      type: string;
      operators: '$eq' | '$exists' | '$gt' | '$gte' | '$in' | '$lt' | '$lte';
    };

    entity_id: {
      type: string;
      operators: '$eq' | '$exists' | '$gt' | '$gte' | '$in' | '$lt' | '$lte';
    };

    entity_type: {
      type: string;
      operators: '$eq' | '$exists' | '$gt' | '$gte' | '$in' | '$lt' | '$lte';
    };

    id: {
      type: string;
      operators: '$eq' | '$exists' | '$gt' | '$gte' | '$in' | '$lt' | '$lte';
    };

    review_queue_item_id: {
      type: string;
      operators: '$eq' | '$exists' | '$gt' | '$gte' | '$in' | '$lt' | '$lte';
    };

    status: {
      type: string;
      operators: '$eq' | '$exists' | '$gt' | '$gte' | '$in' | '$lt' | '$lte';
    };

    updated_at: {
      type: Date | string;
      operators: '$eq' | '$exists' | '$gt' | '$gte' | '$in' | '$lt' | '$lte';
    };

    user_id: {
      type: string;
      operators: '$eq' | '$exists' | '$gt' | '$gte' | '$in' | '$lt' | '$lte';
    };
  }>;
}

export interface QueryAppealsResponse {
  duration: string;
  /**
   * List of Appeal Items
   */
  items: Array<AppealItemResponse>;
  /**
   * Whether more appeals match than are counted exactly (1,000), so total is a lower bound. Returned when include_count is set.
   */
  capped?: boolean;
  next?: string;
  prev?: string;
  /**
   * Number of appeals matching the filter, returned when include_count is set. When capped is true, at least this many appeals match.
   */
  total?: number;
}

export interface QueryBannedUsersPayload {
  /**
   * Filter conditions to apply to the query
   */
  filter_conditions: Filters<{
    banned_by_id: {
      type: string;
      operators: '$eq' | '$exists' | '$gt' | '$gte' | '$in' | '$lt' | '$lte';
    };

    channel_cid: {
      type: string;
      operators: '$eq' | '$in';
    };

    created_at: {
      type: Date | string;
      operators: '$eq' | '$exists' | '$gt' | '$gte' | '$in' | '$lt' | '$lte';
    };

    reason: {
      type: string;
      operators:
        | '$autocomplete'
        | '$eq'
        | '$exists'
        | '$gt'
        | '$gte'
        | '$in'
        | '$lt'
        | '$lte';
    };

    user_id: {
      type: string;
      operators: '$eq' | '$exists' | '$gt' | '$gte' | '$in' | '$lt' | '$lte';
    };
  }>;
  created_at_after?: Date | string;
  created_at_after_or_equal?: Date | string;
  created_at_before?: Date | string;
  created_at_before_or_equal?: Date | string;
  /**
   * Whether to exclude expired bans or not
   */
  exclude_expired_bans?: boolean;
  /**
   * Number of records to return
   */
  limit?: number;
  /**
   * Number of records to offset
   */
  offset?: number;
  /**
   * Array of sort parameters
   */
  sort?: Array<SortParamRequest>;
}

export interface QueryBannedUsersResponse {
  /**
   * Duration of the request in milliseconds
   */
  duration: string;
  /**
   * List of found bans
   */
  bans: Array<BanResponse>;
}

export interface QueryChannelBansRequest {
  /**
   * Whether to exclude expired bans or not
   */
  exclude_expired_bans?: boolean;
  /**
   * When true, the response includes total and total_by_scope: the number of banned users overall and per scope, independent of paging
   */
  include_total?: boolean;
  limit?: number;
  next?: string;
  prev?: string;
  /**
   * Filter conditions to apply to the query
   */
  filter_conditions?: Filters<{
    user_id: {
      type: string;
      operators: '$autocomplete' | '$eq' | '$in';
    };
  }>;
}

export interface QueryChannelBansResponse {
  /**
   * Duration of the request in milliseconds
   */
  duration: string;
  /**
   * Users banned from the channel, one entry per user, newest ban first
   */
  bans: Array<ChannelBanResponse>;
  next?: string;
  prev?: string;
  /**
   * Number of banned users, each counted once, ignoring paging. Counted per scope with a cap of 100000 each, so it can reach 200000. Only present when include_total is set on the request; omitted when counting timed out
   */
  total?: number;
  total_by_scope?: ChannelBansScopeTotals;
}

export interface QueryChannelsDefaults {
  /**
   * Number of channels returned when `limit` is omitted. A request asking for at most one message and one member per channel can return more, up to the higher ceiling described on `max_limit`.
   */
  limit: number;
  /**
   * Largest number of channels returned for one request. A bigger `limit` is silently clamped to this value rather than rejected. An app with no per-app `max_limit` gets a higher ceiling for the narrow case of a request asking for at most one message and one member per channel.
   */
  max_limit: number;
  /**
   * Number of members returned per channel when `member_limit` is omitted.
   */
  member_limit: number;
  /**
   * Number of messages returned per channel when `message_limit` is omitted.
   */
  message_limit: number;
}

export interface QueryChannelsRequest {
  /**
   * Whether to include active_member_count for each channel
   */
  include_active_member_count?: boolean;
  /**
   * Adds scheduled_messages to each returned channel: the caller's own scheduled, sending and failed messages in that channel. Client-side only. Absent from every channel when there are more than 100 across the returned channels or they could not be loaded; use the scheduled messages query then
   */
  include_scheduled_messages?: boolean;
  /**
   * Number of channels to limit
   */
  limit?: number;
  /**
   * Number of members to limit
   */
  member_limit?: number;
  /**
   * Number of messages to limit
   */
  message_limit?: number;
  /**
   * Cursor returned as next by a previous cursor-paginated response; fetches the following page. Cannot be combined with prev or offset
   */
  next?: string;
  /**
   * Channel pagination offset
   */
  offset?: number;
  /**
   * Set to "cursor" to page with keyset cursors (next and prev) instead of offset. Passing next or prev implies it. Cannot be combined with offset
   */
  pagination?: string;
  /**
   * ID of a predefined filter to use instead of filter_conditions
   */
  predefined_filter?: string;
  presence?: boolean;
  /**
   * Cursor returned as prev by a previous cursor-paginated response; fetches the preceding page. Cannot be combined with next or offset
   */
  prev?: string;
  /**
   * Whether to update channel state or not
   */
  state?: boolean;
  /**
   * Whether to start watching found channels or not
   */
  watch?: boolean;
  /**
   * Top-level keys of the message sender's channel-member custom data to include under member.custom (max 8 keys, 64 chars each)
   */
  member_custom_include?: Array<string>;
  /**
   * List of sort parameters
   */
  sort?: Array<SortParamRequest>;
  /**
   * Filter conditions to apply to the query
   */
  filter_conditions?: Filters<{
    app_banned: {
      type: string;
      operators: '$eq';
    };

    archived: {
      type: boolean;
      operators: '$eq';
    };

    blocked: {
      type: boolean;
      operators: '$eq';
    };

    channel_role: {
      type: string;
      operators: '$eq' | '$in';
    };

    cid: {
      type: string;
      operators: '$eq' | '$exists' | '$gt' | '$gte' | '$in' | '$lt' | '$lte';
    };

    created_at: {
      type: Date | string;
      operators: '$eq' | '$exists' | '$gt' | '$gte' | '$in' | '$lt' | '$lte';
    };

    created_by_id: {
      type: string;
      operators: '$eq' | '$exists' | '$gt' | '$gte' | '$in' | '$lt' | '$lte';
    };

    custom: {
      type: CustomChannelData;
      operators:
        | '$autocomplete'
        | '$contains'
        | '$eq'
        | '$exists'
        | '$gt'
        | '$gte'
        | '$in'
        | '$lt'
        | '$lte'
        | '$q';
    };

    disabled: {
      type: boolean;
      operators: '$eq';
    };

    distinct: {
      type: boolean;
      operators: '$eq';
    };

    filter_tags: {
      type: string;
      operators: '$eq' | '$in';
      valueTypes: { $eq: Array<string> };
    };

    frozen: {
      type: boolean;
      operators: '$eq' | '$exists' | '$gt' | '$gte' | '$in' | '$lt' | '$lte';
    };

    has_unread: {
      type: true;
      operators: '$eq';
      closedSet: true;
    };

    hidden: {
      type: boolean;
      operators: '$eq';
    };

    id: {
      type: string;
      operators: '$eq' | '$exists' | '$gt' | '$gte' | '$in' | '$lt' | '$lte';
    };

    invite: {
      type: string;
      operators: '$eq';
    };

    joined: {
      type: boolean;
      operators: '$eq';
    };

    last_message_at: {
      type: Date | string;
      operators: '$eq' | '$exists' | '$gt' | '$gte' | '$in' | '$lt' | '$lte';
    };

    last_updated: {
      type: Date | string;
      operators: '$eq' | '$exists' | '$gt' | '$gte' | '$in' | '$lt' | '$lte';
    };

    'member.user.name': {
      type: string;
      operators: '$autocomplete' | '$eq';
    };

    member_count: {
      type: number;
      operators: '$eq' | '$exists' | '$gt' | '$gte' | '$in' | '$lt' | '$lte';
    };

    members: {
      type: string;
      operators: '$eq' | '$in';
      valueTypes: { $eq: Array<string> };
    };

    message_count: {
      type: number;
      operators: '$eq' | '$exists' | '$gt' | '$gte' | '$in' | '$lt' | '$lte';
    };

    muted: {
      type: boolean;
      operators: '$eq';
    };

    name: {
      type: string;
      operators:
        | '$autocomplete'
        | '$eq'
        | '$exists'
        | '$gt'
        | '$gte'
        | '$in'
        | '$lt'
        | '$lte'
        | '$q';
    };

    pinned: {
      type: boolean;
      operators: '$eq';
    };

    team: {
      type: string;
      operators: '$eq' | '$exists' | '$gt' | '$gte' | '$in' | '$lt' | '$lte';
      allowEmpty: true;
    };

    type: {
      type: string;
      operators: '$eq' | '$exists' | '$gt' | '$gte' | '$in' | '$lt' | '$lte';
    };

    updated_at: {
      type: Date | string;
      operators: '$eq' | '$exists' | '$gt' | '$gte' | '$in' | '$lt' | '$lte';
    };
  }>;
  /**
   * Values to interpolate into the predefined filter template
   */
  filter_values?: Record<string, any>;
  sort_values?: Record<string, any>;
}

export interface QueryChannelsResponse {
  /**
   * Duration of the request in milliseconds
   */
  duration: string;
  /**
   * List of channels
   */
  channels: Array<ChannelStateResponseFields>;
  /**
   * Cursor for the following page; absent on the last page. Only for cursor-paginated requests
   */
  next?: string;
  /**
   * Cursor for the preceding page; absent on the first page. Only for cursor-paginated requests
   */
  prev?: string;
  predefined_filter?: ParsedPredefinedFilterResponse;
}

export interface QueryDraftsRequest {
  limit?: number;
  next?: string;
  prev?: string;
  /**
   * Array of sort parameters
   */
  sort?: Array<SortParamRequest>;
  /**
   * Filter to apply to the query
   */
  filter?: Filters<{
    channel_cid: {
      type: string;
      operators: '$eq' | '$in';
    };

    created_at: {
      type: Date | string;
      operators: '$eq' | '$gt' | '$gte' | '$lt' | '$lte';
    };

    parent_id: {
      type: string;
      operators: '$eq' | '$exists' | '$in';
    };
  }>;
}

export interface QueryDraftsResponse {
  /**
   * Duration of the request in milliseconds
   */
  duration: string;
  /**
   * Drafts
   */
  drafts: Array<DraftResponse>;
  next?: string;
  prev?: string;
}

export interface QueryFutureChannelBansPayload {
  created_at_after?: Date | string;
  created_at_after_or_equal?: Date | string;
  created_at_before?: Date | string;
  created_at_before_or_equal?: Date | string;
  /**
   * Whether to exclude expired bans or not
   */
  exclude_expired_bans?: boolean;
  /**
   * When true, the response includes the total number of bans matching the query filter (independent of limit and offset, capped at 100000)
   */
  include_total?: boolean;
  /**
   * Number of records to return
   */
  limit?: number;
  /**
   * Number of records to offset
   */
  offset?: number;
  /**
   * Filter by the target user ID. Server-side: returns all bans against this user. Client-side: narrows the authenticated user's own bans to this target.
   */
  target_user_id?: string;
}

export interface QueryFutureChannelBansResponse {
  /**
   * Duration of the request in milliseconds
   */
  duration: string;
  /**
   * List of found future channel bans
   */
  bans: Array<FutureChannelBanResponse>;
  /**
   * Total number of bans matching the query filter, computed at query time and capped at 100000. Only present when include_total is set on the request; omitted when computing the total timed out
   */
  total?: number;
}

export interface QueryMembersPayload {
  type: string;
  created_at_after?: Date | string;
  created_at_after_or_equal?: Date | string;
  created_at_before?: Date | string;
  created_at_before_or_equal?: Date | string;
  id?: string;
  limit?: number;
  offset?: number;
  user_id_gt?: string;
  user_id_gte?: string;
  user_id_lt?: string;
  user_id_lte?: string;
  members?: Array<ChannelMemberRequest>;
  /**
   * Array of sort parameters
   */
  sort?: Array<SortParamRequest>;
  /**
   * Filter conditions to apply to the query
   */
  filter_conditions?: Filters<{
    banned: {
      type: boolean;
      operators: '$eq';
    };

    channel_role: {
      type: string;
      operators: '$eq' | '$in';
    };

    cid: {
      type: string;
      operators: '$eq';
    };

    created_at: {
      type: Date | string;
      operators: '$eq' | '$exists' | '$gt' | '$gte' | '$in' | '$lt' | '$lte';
    };

    custom: {
      type: CustomMemberData;
      operators:
        | '$autocomplete'
        | '$contains'
        | '$eq'
        | '$exists'
        | '$gt'
        | '$gte'
        | '$in'
        | '$lt'
        | '$lte'
        | '$q';
    };

    id: {
      type: string;
      operators: '$eq' | '$exists' | '$gt' | '$gte' | '$in' | '$lt' | '$lte';
    };

    invite: {
      type: string;
      operators: '$eq';
    };

    is_moderator: {
      type: boolean;
      operators: '$eq';
    };

    joined: {
      type: boolean;
      operators: '$eq';
    };

    last_active: {
      type: Date | string;
      operators: '$eq' | '$gt' | '$gte' | '$lt' | '$lte';
    };

    name: {
      type: string;
      operators: '$autocomplete' | '$eq' | '$in' | '$q';
    };

    notifications_muted: {
      type: boolean;
      operators: '$eq';
    };

    updated_at: {
      type: Date | string;
      operators: '$eq' | '$exists' | '$gt' | '$gte' | '$in' | '$lt' | '$lte';
    };

    'user.email': {
      type: string;
      operators: '$autocomplete' | '$eq' | '$in' | '$q';
    };

    'user.nd_deactivated': {
      type: boolean;
      operators: '$eq';
    };

    user_id: {
      type: string;
      operators: '$eq' | '$exists' | '$gt' | '$gte' | '$in' | '$lt' | '$lte';
    };
  }>;
}

export interface QueryMessageFlagsPayload {
  limit?: number;
  offset?: number;
  /**
   * Whether to include deleted messages in the results
   */
  show_deleted_messages?: boolean;
  /**
   * Array of sort parameters
   */
  sort?: Array<SortParamRequest>;
  /**
   * Filter conditions to apply to the query
   */
  filter_conditions?: Filters<{
    action: {
      type: string;
      operators: '$eq';
    };

    blocklist_name: {
      type: string;
      operators: '$eq';
    };

    channel_cid: {
      type: string;
      operators: '$eq' | '$in';
    };

    date_range: {
      type: string;
      operators: '$eq';
    };

    harm_label: {
      type: string;
      operators: '$eq';
    };

    harm_type: {
      type: string;
      operators: '$eq';
    };

    image_labels: {
      type: string;
      operators: '$eq';
    };

    is_reviewed: {
      type: boolean;
      operators: '$eq';
    };

    keyword: {
      type: string;
      operators: '$eq';
    };

    matched_phrase: {
      type: string;
      operators: '$eq';
    };

    message_id: {
      type: string;
      operators: '$eq' | '$in';
    };

    phrase_list_ids: {
      type: number;
      operators: '$eq';
    };

    reason: {
      type: string;
      operators: '$eq' | '$in';
    };

    reporter_id: {
      type: string;
      operators: '$eq';
    };

    reporter_type: {
      type: string;
      operators: '$eq';
    };

    team: {
      type: string;
      operators: '$eq' | '$in';
    };

    user_id: {
      type: string;
      operators: '$eq' | '$in';
    };
  }>;
}

export interface QueryMessageFlagsResponse {
  /**
   * Duration of the request in milliseconds
   */
  duration: string;
  /**
   * The flags that match the query
   */
  flags: Array<MessageFlagResponse>;
}

export interface QueryMessageMarksFilter {
  /**
   * Only marks of this type, for example played
   */
  type?: string;
}

export interface QueryMessageMarksRequest {
  /**
   * Page size, 1 to 100. Defaults to 25
   */
  limit?: number;
  /**
   * Cursor from the previous page's next field. The order is fixed: newest first
   */
  next?: string;
  /**
   * Filter for listing the marks on a message
   */
  filter?: QueryMessageMarksFilter;
}

export interface QueryMessageMarksResponse {
  /**
   * Duration of the request in milliseconds
   */
  duration: string;
  /**
   * The marks of this page, newest first
   */
  marks: Array<MessageMarkWithUserResponse>;
  /**
   * Cursor for the next page; absent on the last page
   */
  next?: string;
}

export interface QueryModerationConfigsRequest {
  limit?: number;
  next?: string;
  prev?: string;
  /**
   * Sorting parameters for the results
   */
  sort?: Array<SortParamRequest>;
  /**
   * Filter conditions for moderation configs
   */
  filter?: Filters<{
    created_at: {
      type: Date | string;
      operators: '$eq' | '$exists' | '$gt' | '$gte' | '$in' | '$lt' | '$lte';
    };

    key: {
      type: string;
      operators:
        | '$autocomplete'
        | '$eq'
        | '$exists'
        | '$gt'
        | '$gte'
        | '$in'
        | '$lt'
        | '$lte';
    };

    team: {
      type: string;
      operators: '$eq' | '$exists' | '$gt' | '$gte' | '$in' | '$lt' | '$lte';
    };

    updated_at: {
      type: Date | string;
      operators: '$eq' | '$exists' | '$gt' | '$gte' | '$in' | '$lt' | '$lte';
    };
  }>;
}

export interface QueryModerationConfigsResponse {
  duration: string;
  /**
   * List of moderation configurations
   */
  configs: Array<ConfigResponse>;
  next?: string;
  prev?: string;
}

export interface QueryPollVotesRequest {
  limit?: number;
  next?: string;
  prev?: string;
  /**
   * Array of sort parameters
   */
  sort?: Array<SortParamRequest>;
  /**
   * Filter to apply to the query
   */
  filter?: Filters<{
    created_at: {
      type: Date | string;
      operators: '$eq' | '$gt' | '$gte' | '$lt' | '$lte';
    };

    id: {
      type: string;
      operators: '$eq' | '$in';
    };

    is_answer: {
      type: boolean;
      operators: '$eq';
    };

    option_id: {
      type: string;
      operators: '$eq' | '$exists' | '$in';
    };

    poll_id: {
      type: string;
      operators: '$eq' | '$in';
    };

    updated_at: {
      type: Date | string;
      operators: '$eq' | '$gt' | '$gte' | '$lt' | '$lte';
    };

    user_id: {
      type: string;
      operators: '$eq' | '$in';
    };
  }>;
}

export interface QueryPollsRequest {
  limit?: number;
  next?: string;
  prev?: string;
  /**
   * Array of sort parameters
   */
  sort?: Array<SortParamRequest>;
  /**
   * Filter to apply to the query
   */
  filter?: Filters<{
    allow_answers: {
      type: boolean;
      operators: '$eq';
    };

    allow_user_suggested_options: {
      type: boolean;
      operators: '$eq';
    };

    created_at: {
      type: Date | string;
      operators: '$eq' | '$gt' | '$gte' | '$lt' | '$lte';
    };

    created_by_id: {
      type: string;
      operators: '$eq' | '$in';
    };

    custom: {
      type: CustomPollData;
      operators:
        | '$autocomplete'
        | '$contains'
        | '$eq'
        | '$exists'
        | '$gt'
        | '$gte'
        | '$in'
        | '$lt'
        | '$lte'
        | '$q';
    };

    id: {
      type: string;
      operators: '$eq' | '$in';
    };

    is_closed: {
      type: boolean;
      operators: '$eq';
    };

    max_votes_allowed: {
      type: number;
      operators: '$eq' | '$gt' | '$gte' | '$lt' | '$lte';
    };

    name: {
      type: string;
      operators: '$eq' | '$in';
    };

    updated_at: {
      type: Date | string;
      operators: '$eq' | '$gt' | '$gte' | '$lt' | '$lte';
    };

    voting_visibility: {
      type: string;
      operators: '$eq';
    };
  }>;
}

export interface QueryPollsResponse {
  /**
   * Duration of the request in milliseconds
   */
  duration: string;
  /**
   * Polls data returned by the query
   */
  polls: Array<PollResponseData>;
  next?: string;
  prev?: string;
}

export interface QueryReactionsRequest {
  limit?: number;
  next?: string;
  prev?: string;
  /**
   * Array of sort parameters
   */
  sort?: Array<SortParamRequest>;
  /**
   * Filter to apply to the query
   */
  filter?: Filters<{
    created_at: {
      type: Date | string;
      operators: '$eq' | '$exists' | '$gt' | '$gte' | '$in' | '$lt' | '$lte';
    };

    type: {
      type: string;
      operators: '$eq' | '$in';
    };

    user_id: {
      type: string;
      operators: '$eq' | '$in';
    };
  }>;
}

export interface QueryReactionsResponse {
  /**
   * Duration of the request in milliseconds
   */
  duration: string;
  reactions: Array<ReactionResponse>;
  next?: string;
  prev?: string;
}

export interface QueryRemindersRequest {
  limit?: number;
  next?: string;
  prev?: string;
  /**
   * Array of sort parameters
   */
  sort?: Array<SortParamRequest>;
  /**
   * Filter to apply to the query
   */
  filter?: Filters<{
    channel_cid: {
      type: string;
      operators: '$eq' | '$in';
    };

    created_at: {
      type: Date | string;
      operators: '$eq' | '$gt' | '$gte' | '$lt' | '$lte';
    };

    expires_at: {
      type: Date | string;
      operators: '$eq' | '$exists' | '$gt' | '$gte' | '$lt' | '$lte';
    };

    message_id: {
      type: string;
      operators: '$eq' | '$in';
    };

    remind_at: {
      type: Date | string;
      operators: '$eq' | '$exists' | '$gt' | '$gte' | '$lt' | '$lte';
    };
  }>;
}

export interface QueryRemindersResponse {
  /**
   * Duration of the request in milliseconds
   */
  duration: string;
  /**
   * MessageReminders data returned by the query
   */
  reminders: Array<ReminderResponseData>;
  next?: string;
  prev?: string;
}

export interface QueryReviewQueueRequest {
  exclude_default_action_config?: boolean;
  limit?: number;
  /**
   * Number of items to lock (1-25)
   */
  lock_count?: number;
  /**
   * Duration for which items should be locked
   */
  lock_duration?: number;
  /**
   * Whether to lock items for review (true), unlock items (false), or just fetch (nil)
   */
  lock_items?: boolean;
  next?: string;
  prev?: string;
  /**
   * Whether to return only statistics
   */
  stats_only?: boolean;
  /**
   * Sorting parameters for the results
   */
  sort?: Array<SortParamRequest>;
  /**
   * Filter conditions for review queue items. Accepts built-in fields (e.g. status, channel_cid, severity, recommended_action) and customer-supplied moderation_payload.custom keys: any key that is not a built-in field is matched against the item's custom moderation data (e.g. {"location_id": "loc-42"}). Use filter_config.filterable_custom_keys to discover which custom keys the app exposes as chips. content_text searches the moderated text: "$q" is a keyword search (terms ANDed, no adjacency) over the indexed tsvector, while "$eq" (or "$in" for several wordings) matches the text exactly. The exact form is unindexed, so scope it with date_range rather than running it across the whole queue.
   */
  filter?: Filters<{
    agent_review_action: {
      type: string;
      operators: '$eq' | '$in';
    };

    agent_reviewed: {
      type: boolean;
      operators: '$eq' | '$in';
    };

    ai_text_severity: {
      type: string;
      operators: '$eq';
    };

    appeal: {
      type: boolean;
      operators: '$eq';
    };

    appeal_id: {
      type: string;
      operators: '$eq';
    };

    appeal_status: {
      type: string;
      operators: '$eq';
    };

    archived_at: {
      type: Date | string;
      operators: '$eq' | '$exists' | '$gt' | '$gte' | '$in' | '$lt' | '$lte';
    };

    bounce_count: {
      type: number;
      operators: '$eq' | '$exists' | '$gt' | '$gte' | '$in' | '$lt' | '$lte';
    };

    category: {
      type: string;
      operators: '$eq' | '$in';
    };

    channel_cid: {
      type: string;
      operators: '$eq';
    };

    channel_id: {
      type: string;
      operators: '$eq';
    };

    completed_at: {
      type: Date | string;
      operators: '$eq' | '$exists' | '$gt' | '$gte' | '$in' | '$lt' | '$lte';
    };

    confidence_score: {
      type: number;
      operators: '$eq' | '$exists' | '$gt' | '$gte' | '$in' | '$lt' | '$lte';
    };

    config_key: {
      type: string;
      operators: '$eq' | '$exists' | '$gt' | '$gte' | '$in' | '$lt' | '$lte';
    };

    content_text: {
      type: string;
      operators: '$eq' | '$in' | '$q';
    };

    country_code: {
      type: string;
      operators: '$eq' | '$exists' | '$gt' | '$gte' | '$in' | '$lt' | '$lte';
    };

    created_at: {
      type: Date | string;
      operators: '$eq' | '$exists' | '$gt' | '$gte' | '$in' | '$lt' | '$lte';
    };

    custom: {
      type: Record<string, any>;
      operators:
        | '$autocomplete'
        | '$contains'
        | '$eq'
        | '$exists'
        | '$gt'
        | '$gte'
        | '$in'
        | '$lt'
        | '$lte'
        | '$q';
    };

    date_range: {
      type: string;
      operators: '$eq';
    };

    entity_creator_id: {
      type: string;
      operators: '$eq' | '$exists' | '$gt' | '$gte' | '$in' | '$lt' | '$lte';
    };

    entity_creator_name: {
      type: string;
      operators:
        | '$contains'
        | '$eq'
        | '$exists'
        | '$gt'
        | '$gte'
        | '$in'
        | '$lt'
        | '$lte';
    };

    entity_id: {
      type: string;
      operators: '$eq' | '$exists' | '$gt' | '$gte' | '$in' | '$lt' | '$lte';
    };

    entity_type: {
      type: string;
      operators: '$eq' | '$exists' | '$gt' | '$gte' | '$in' | '$lt' | '$lte';
    };

    escalated: {
      type: boolean;
      operators: '$eq';
    };

    escalated_at: {
      type: Date | string;
      operators: '$eq' | '$exists' | '$gt' | '$gte' | '$in' | '$lt' | '$lte';
    };

    escalated_by: {
      type: string;
      operators: '$eq' | '$exists' | '$gt' | '$gte' | '$in' | '$lt' | '$lte';
    };

    escalation_priority: {
      type: string;
      operators: '$eq';
    };

    escalation_reason: {
      type: string;
      operators: '$eq';
    };

    flagged_user_id: {
      type: string;
      operators: '$eq';
    };

    flags_count: {
      type: number;
      operators: '$eq';
    };

    has_audio: {
      type: boolean;
      operators: '$eq';
    };

    has_false_positive: {
      type: boolean;
      operators: '$eq';
    };

    has_image: {
      type: boolean;
      operators: '$eq';
    };

    has_text: {
      type: boolean;
      operators: '$eq';
    };

    has_video: {
      type: boolean;
      operators: '$eq';
    };

    id: {
      type: string;
      operators: '$eq' | '$exists' | '$gt' | '$gte' | '$in' | '$lt' | '$lte';
    };

    label: {
      type: string;
      operators: '$eq' | '$in';
    };

    language: {
      type: string;
      operators: '$contains' | '$eq' | '$in';
    };

    latest_moderator_action: {
      type: string;
      operators: '$eq' | '$exists' | '$gt' | '$gte' | '$in' | '$lt' | '$lte';
    };

    nora_agreement: {
      type: string;
      operators: '$eq';
    };

    nora_closed: {
      type: boolean;
      operators: '$eq';
    };

    nora_confidence: {
      type: string;
      operators: '$eq';
    };

    nora_rule_id: {
      type: string;
      operators: '$eq' | '$in';
    };

    nora_verdict: {
      type: string;
      operators: '$eq' | '$in';
    };

    queue_type: {
      type: string;
      operators: '$eq' | '$in';
    };

    recommended_action: {
      type: string;
      operators: '$eq' | '$in';
    };

    reporter_id: {
      type: string;
      operators: '$eq' | '$in';
    };

    reporter_type: {
      type: string;
      operators: '$eq' | '$in';
    };

    reviewed: {
      type: boolean;
      operators: '$eq';
    };

    reviewed_at: {
      type: Date | string;
      operators: '$eq' | '$exists' | '$gt' | '$gte' | '$in' | '$lt' | '$lte';
    };

    severity: {
      type: number;
      operators: '$eq' | '$exists' | '$gt' | '$gte' | '$in' | '$lt' | '$lte';
    };

    status: {
      type: string;
      operators: '$eq' | '$exists' | '$gt' | '$gte' | '$in' | '$lt' | '$lte';
    };

    teams: {
      type: string;
      operators: '$contains' | '$eq' | '$in';
    };

    type: {
      type: string;
      operators: '$eq' | '$exists' | '$gt' | '$gte' | '$in' | '$lt' | '$lte';
    };

    updated_at: {
      type: Date | string;
      operators: '$eq' | '$exists' | '$gt' | '$gte' | '$in' | '$lt' | '$lte';
    };

    user_report_reason: {
      type: string;
      operators: '$eq' | '$in';
    };
  }>;
}

export interface QueryReviewQueueResponse {
  duration: string;
  /**
   * List of review queue items
   */
  items: Array<ReviewQueueItemResponse>;
  /**
   * Configuration for moderation actions
   */
  action_config: Record<string, Array<ModerationActionConfigResponse>>;
  /**
   * Statistics about the review queue
   */
  stats: Record<string, any>;
  next?: string;
  prev?: string;
  default_action_config?: Record<string, Array<ModerationActionConfigResponse>>;
  filter_config?: FilterConfigResponse;
}

export interface QueryScheduledMessagesRequest {
  /**
   * Page size, 1 to 100. Defaults to 20
   */
  limit?: number;
  /**
   * Cursor from the previous page
   */
  next?: string;
  /**
   * Only scheduled_at ascending is supported. Pending messages come before failed ones
   */
  sort?: Array<SortParamRequest>;
  /**
   * Filter for querying scheduled messages
   */
  filter?: ScheduledMessagesFilter;
}

export interface QueryScheduledMessagesResponse {
  /**
   * Duration of the request in milliseconds
   */
  duration: string;
  /**
   * Pending messages first, then failed ones, each by scheduled_at
   */
  scheduled_messages: Array<ScheduledMessageResponse>;
  /**
   * Cursor for the next page; empty on the last page
   */
  next?: string;
}

export interface QueryThreadsRequest {
  limit?: number;
  member_limit?: number;
  next?: string;
  /**
   * Limit the number of participants returned per each thread
   */
  participant_limit?: number;
  prev?: string;
  /**
   * Limit the number of replies returned per each thread
   */
  reply_limit?: number;
  /**
   * Start watching the channel this thread belongs to
   */
  watch?: boolean;
  /**
   * Array of sort parameters
   */
  sort?: Array<SortParamRequest>;
  /**
   * Filter to apply to the query
   */
  filter?: Filters<{
    active_participant_count: {
      type: number;
      operators: '$eq' | '$gt' | '$gte' | '$lt' | '$lte';
    };

    'channel.disabled': {
      type: boolean;
      operators: '$eq';
    };

    'channel.team': {
      type: string;
      operators: '$eq' | '$in';
    };

    channel_cid: {
      type: string;
      operators: '$eq' | '$in';
    };

    created_at: {
      type: Date | string;
      operators: '$eq' | '$gt' | '$gte' | '$lt' | '$lte';
    };

    created_by_user_id: {
      type: string;
      operators: '$eq' | '$in';
    };

    custom: {
      type: CustomThreadData;
      operators:
        | '$autocomplete'
        | '$contains'
        | '$eq'
        | '$exists'
        | '$gt'
        | '$gte'
        | '$in'
        | '$lt'
        | '$lte'
        | '$q';
    };

    has_unread: {
      type: boolean;
      operators: '$eq';
    };

    last_message_at: {
      type: Date | string;
      operators: '$eq' | '$gt' | '$gte' | '$lt' | '$lte';
    };

    parent_message_id: {
      type: string;
      operators: '$eq' | '$in';
    };

    participant_count: {
      type: number;
      operators: '$eq' | '$gt' | '$gte' | '$lt' | '$lte';
    };

    reply_count: {
      type: number;
      operators: '$eq' | '$gt' | '$gte' | '$lt' | '$lte';
    };

    updated_at: {
      type: Date | string;
      operators: '$eq' | '$gt' | '$gte' | '$lt' | '$lte';
    };
  }>;
}

export interface QueryThreadsResponse {
  /**
   * Duration of the request in milliseconds
   */
  duration: string;
  /**
   * List of enriched thread states
   */
  threads: Array<ThreadStateResponse>;
  next?: string;
  prev?: string;
}

export interface QueryUsersPayload {
  /**
   * Filter conditions to apply to the query
   */
  filter_conditions: Filters<{
    banned: {
      type: boolean;
      operators: '$eq' | '$ne';
    };

    bypass_moderation: {
      type: boolean;
      operators: '$eq' | '$ne';
    };

    created_at: {
      type: Date | string;
      operators: '$eq' | '$exists' | '$gt' | '$gte' | '$in' | '$lt' | '$lte';
    };

    custom: {
      type: CustomUserData;
      operators:
        | '$contains'
        | '$eq'
        | '$exists'
        | '$gt'
        | '$gte'
        | '$in'
        | '$lt'
        | '$lte';
    };

    email: {
      type: string;
      operators: '$eq' | '$in';
    };

    id: {
      type: string;
      operators:
        | '$autocomplete'
        | '$eq'
        | '$exists'
        | '$gt'
        | '$gte'
        | '$in'
        | '$lt'
        | '$lte'
        | '$ne'
        | '$nin';
    };

    language: {
      type: string;
      operators: '$eq';
    };

    last_active: {
      type: Date | string;
      operators: '$eq' | '$exists' | '$gt' | '$gte' | '$in' | '$lt' | '$lte';
    };

    name: {
      type: string;
      operators:
        | '$autocomplete'
        | '$eq'
        | '$exists'
        | '$gt'
        | '$gte'
        | '$in'
        | '$lt'
        | '$lte';
    };

    role: {
      type: string;
      operators: '$eq' | '$exists' | '$gt' | '$gte' | '$in' | '$lt' | '$lte';
    };

    shadow_banned: {
      type: boolean;
      operators: '$eq' | '$ne';
    };

    teams: {
      type: string;
      operators: '$contains' | '$eq' | '$in';
    };

    updated_at: {
      type: Date | string;
      operators: '$eq' | '$exists' | '$gt' | '$gte' | '$in' | '$lt' | '$lte';
    };

    username: {
      type: string;
      operators: '$autocomplete' | '$eq';
    };
  }>;
  id_gt?: string;
  id_gte?: string;
  id_lt?: string;
  id_lte?: string;
  include_deactivated_users?: boolean;
  limit?: number;
  offset?: number;
  presence?: boolean;
  /**
   * Array of sort parameters
   */
  sort?: Array<SortParamRequest>;
}

export interface QueryUsersResponse {
  /**
   * Duration of the request in milliseconds
   */
  duration: string;
  /**
   * Array of users as result of filters applied.
   */
  users: Array<FullUserResponse>;
}

export interface QueueResponse {
  /**
   * Duration of the request in milliseconds
   */
  duration: string;
  queue?: ModerationQueueResponse;
}

export interface QuietHoursRuleInput {
  /**
   * When the window closes, as HH:MM local wall-clock time between 00:00 and 24:00. The end is exclusive: a window ending at 07:00 is already over at 07:00. An end earlier than start wraps past midnight into the next day (start 22:00, end 07:00). 24:00 means the end of the day, so start 00:00 with end 24:00 covers the whole day.
   */
  end: string;
  /**
   * When the window opens, as HH:MM local wall-clock time between 00:00 and 23:59. Must differ from end.
   */
  start: string;
  /**
   * The days of the week the window opens on, any of mon, tue, wed, thu, fri, sat, sun, each at most once. A window belongs to the day it opens: ["fri"] with 22:00 to 07:00 is quiet from Friday 22:00 until Saturday 07:00, and not on Saturday night. Empty or omitted means every day.
   */
  days?: Array<string>;
}

export interface QuietHoursRuleResponse {
  /**
   * When the window closes, as HH:MM local wall-clock time between 00:00 and 24:00. The end is exclusive. An end earlier than start wraps past midnight into the next day.
   */
  end: string;
  /**
   * When the window opens, as HH:MM local wall-clock time between 00:00 and 23:59.
   */
  start: string;
  /**
   * The days of the week the window opens on, any of mon, tue, wed, thu, fri, sat, sun. A window belongs to the day it opens: ["fri"] with 22:00 to 07:00 is quiet from Friday 22:00 until Saturday 07:00. Omitted means every day.
   */
  days?: Array<string>;
}

export interface Reaction {
  activity_id: string;
  created_at: TimestampNS;
  kind: string;
  updated_at: TimestampNS;
  user_id: string;
  deleted_at?: TimestampNS;
  id?: string;
  parent?: string;
  score?: number;
  target_feeds?: Array<string>;
  children_counts?: Record<string, any>;
  data?: Record<string, any>;
  latest_children?: Record<string, Array<Reaction>>;
  moderation?: Record<string, any>;
  own_children?: Record<string, Array<Reaction>>;
  target_feeds_extra_data?: Record<string, any>;
  user?: User;
}

export interface ReactionDeletedEvent {
  /**
   * Date/time of creation
   */
  created_at: TimestampNS;
  /**
   * Represents channel in chat
   */
  channel: ChannelResponse;
  custom: CustomEventData;
  /**
   * The type of event: "reaction.deleted" in this case
   */
  type: string;
  /**
   * The ID of the channel containing the message
   */
  channel_id?: string;
  /**
   * The number of members in the channel
   */
  channel_member_count?: number;
  /**
   * The number of messages in the channel
   */
  channel_message_count?: number;
  /**
   * The type of the channel containing the message
   */
  channel_type?: string;
  /**
   * The CID of the channel containing the message
   */
  cid?: string;
  message_id?: string;
  received_at?: TimestampNS;
  /**
   * The team ID
   */
  team?: string;
  /**
   * The participants of the thread
   */
  thread_participants?: Array<UserResponseCommonFields>;
  channel_custom?: CustomChannelData;
  /**
   * Represents any chat message
   */
  message?: MessageResponse;
  reaction?: ReactionResponse;
  user?: UserResponseCommonFields;
}

export interface ReactionGroupResponse {
  /**
   * Count is the number of reactions of this type.
   */
  count: number;
  /**
   * FirstReactionAt is the time of the first reaction of this type. This is the same also if all reaction of this type are deleted, because if someone will react again with the same type, will be preserved the sorting.
   */
  first_reaction_at: TimestampNS;
  /**
   * LastReactionAt is the time of the last reaction of this type.
   */
  last_reaction_at: TimestampNS;
  /**
   * SumScores is the sum of all scores of reactions of this type. Medium allows you to clap articles more than once and shows the sum of all claps from all users. For example, you can send `clap` x5 using `score: 5`.
   */
  sum_scores: number;
  /**
   * The most recent users who reacted with this type, ordered by most recent first.
   */
  latest_reactions_by: Array<ReactionGroupUserResponse>;
}

export interface ReactionGroupUserResponse {
  /**
   * The time when the user reacted.
   */
  created_at: TimestampNS;
  /**
   * The ID of the user who reacted.
   */
  user_id: string;
  /**
   * User response object
   */
  user?: UserResponse;
}

export interface ReactionNewEvent {
  /**
   * Date/time of creation
   */
  created_at: TimestampNS;
  /**
   * Represents channel in chat
   */
  channel: ChannelResponse;
  custom: CustomEventData;
  /**
   * The type of event: "reaction.new" in this case
   */
  type: string;
  /**
   * The ID of the channel containing the message
   */
  channel_id?: string;
  /**
   * The number of members in the channel
   */
  channel_member_count?: number;
  /**
   * The number of messages in the channel
   */
  channel_message_count?: number;
  /**
   * The type of the channel containing the message
   */
  channel_type?: string;
  /**
   * The CID of the channel containing the message
   */
  cid?: string;
  message_id?: string;
  received_at?: TimestampNS;
  /**
   * The team ID
   */
  team?: string;
  /**
   * The participants of the thread
   */
  thread_participants?: Array<UserResponseCommonFields>;
  channel_custom?: CustomChannelData;
  /**
   * Represents any chat message
   */
  message?: MessageResponse;
  reaction?: ReactionResponse;
  user?: UserResponseCommonFields;
}

export interface ReactionRequest {
  /**
   * The type of reaction (e.g. 'like', 'laugh', 'wow')
   */
  type: string;
  /**
   * Date/time of creation
   */
  created_at?: Date | string;
  /**
   * Reaction score. If not specified reaction has score of 1
   */
  score?: number;
  /**
   * Date/time of the last update
   */
  updated_at?: Date | string;
  custom?: CustomReactionData;
}

export interface ReactionResponse {
  /**
   * Date/time of creation
   */
  created_at: TimestampNS;
  /**
   * Message ID
   */
  message_id: string;
  /**
   * Score of the reaction
   */
  score: number;
  /**
   * Type of reaction
   */
  type: string;
  /**
   * Date/time of the last update
   */
  updated_at: TimestampNS;
  /**
   * User ID
   */
  user_id: string;
  /**
   * Custom data for this object
   */
  custom: CustomReactionData;
  /**
   * User response object
   */
  user: UserResponse;
}

export interface ReactionUpdatedEvent {
  /**
   * Date/time of creation
   */
  created_at: TimestampNS;
  message_id: string;
  /**
   * Represents channel in chat
   */
  channel: ChannelResponse;
  custom: CustomEventData;
  /**
   * Represents any chat message
   */
  message: MessageResponse;
  /**
   * The type of event: "reaction.updated" in this case
   */
  type: string;
  /**
   * The ID of the channel containing the message
   */
  channel_id?: string;
  /**
   * The number of members in the channel
   */
  channel_member_count?: number;
  /**
   * The number of messages in the channel
   */
  channel_message_count?: number;
  /**
   * The type of the channel containing the message
   */
  channel_type?: string;
  /**
   * The CID of the channel containing the message
   */
  cid?: string;
  received_at?: TimestampNS;
  /**
   * The team ID
   */
  team?: string;
  channel_custom?: CustomChannelData;
  reaction?: ReactionResponse;
  user?: UserResponseCommonFields;
}

export interface ReadReceiptsResponse {
  enabled: boolean;
}

export interface ReadStateResponse {
  last_read: TimestampNS;
  unread_messages: number;
  /**
   * User response object
   */
  user: UserResponse;
  last_delivered_at?: TimestampNS;
  last_delivered_message_id?: string;
  last_read_message_id?: string;
  soft_unread?: boolean;
}

export interface RefreshGuestRequest {
  /**
   * Previous guest access token (may also be supplied in the Authorization header)
   */
  token?: string;
}

export interface RejectAppealRequestPayload {
  /**
   * Reason for rejecting the appeal
   */
  decision_reason: string;
}

export interface ReminderCreatedEvent {
  /**
   * The CID of the Channel for which the reminder was created
   */
  cid: string;
  /**
   * Date/time of creation
   */
  created_at: TimestampNS;
  /**
   * The ID of the message for which the reminder was created
   */
  message_id: string;
  /**
   * The ID of the user for whom the reminder was created
   */
  user_id: string;
  custom: CustomEventData;
  reminder: ReminderResponseData;
  /**
   * The type of event: "reminder.created" in this case
   */
  type: string;
  /**
   * The ID of the parent message, if the reminder is for a thread message
   */
  parent_id?: string;
  received_at?: TimestampNS;
}

export interface ReminderDeletedEvent {
  /**
   * The CID of the Channel for which the reminder was created
   */
  cid: string;
  /**
   * Date/time of creation
   */
  created_at: TimestampNS;
  /**
   * The ID of the message for which the reminder was created
   */
  message_id: string;
  /**
   * The ID of the user for whom the reminder was created
   */
  user_id: string;
  custom: CustomEventData;
  reminder: ReminderResponseData;
  /**
   * The type of event: "reminder.deleted" in this case
   */
  type: string;
  /**
   * The ID of the parent message, if the reminder is for a thread message
   */
  parent_id?: string;
  received_at?: TimestampNS;
}

export interface ReminderNotificationEvent {
  /**
   * The CID of the Channel for which the reminder was created
   */
  cid: string;
  /**
   * Date/time of creation
   */
  created_at: TimestampNS;
  /**
   * The ID of the message for which the reminder was created
   */
  message_id: string;
  /**
   * The ID of the user for whom the reminder was created
   */
  user_id: string;
  custom: CustomEventData;
  reminder: ReminderResponseData;
  /**
   * The type of event: "notification.reminder_due" in this case
   */
  type: string;
  parent_id?: string;
  received_at?: TimestampNS;
}

export interface ReminderResponseData {
  channel_cid: string;
  created_at: TimestampNS;
  message_id: string;
  updated_at: TimestampNS;
  user_id: string;
  expires_at?: TimestampNS;
  remind_at?: TimestampNS;
  /**
   * Represents channel in chat
   */
  channel?: ChannelResponse;
  /**
   * Represents any chat message
   */
  message?: MessageResponse;
  /**
   * User response object
   */
  user?: UserResponse;
}

export interface ReminderUpdatedEvent {
  /**
   * The CID of the Channel for which the reminder was created
   */
  cid: string;
  /**
   * Date/time of creation
   */
  created_at: TimestampNS;
  /**
   * The ID of the message for which the reminder was created
   */
  message_id: string;
  /**
   * The ID of the user for whom the reminder was created
   */
  user_id: string;
  custom: CustomEventData;
  reminder: ReminderResponseData;
  /**
   * The type of event: "reminder.updated" in this case
   */
  type: string;
  /**
   * The ID of the parent message, if the reminder is for a thread message
   */
  parent_id?: string;
  received_at?: TimestampNS;
}

export interface RemoveUserGroupMembersRequest {
  /**
   * List of user IDs to remove
   */
  member_ids: Array<string>;
  team_id?: string;
}

export interface RemoveUserGroupMembersResponse {
  duration: string;
  user_group?: UserGroupResponse;
}

export interface Response {
  /**
   * Duration of the request in milliseconds
   */
  duration: string;
}

export interface RestoreActionRequestPayload {
  /**
   * Reason for the appeal decision
   */
  decision_reason?: string;
  /**
   * Internal moderator note, stored on the action log and returned by QueryModerationLogs. Not shown to the appealing user; use decision_reason for that
   */
  reason?: string;
}

export type RestrictReplies = 'everyone' | 'people_i_follow' | 'nobody';

export interface RevealMediaRequest {
  /**
   * ID of the review queue item whose media is revealed
   */
  item_id: string;
}

export interface RevealMediaResponse {
  duration: string;
  /**
   * Display policy for a review queue item's images and video
   */
  media_display: MediaDisplayResponse;
}

export interface ReviewQueueItemResponse {
  /**
   * AI-determined text severity
   */
  ai_text_severity: string;
  /**
   * When the item was created
   */
  created_at: TimestampNS;
  /**
   * ID of the entity being reviewed
   */
  entity_id: string;
  /**
   * Type of entity being reviewed
   */
  entity_type: string;
  /**
   * Whether the item has been escalated
   */
  escalated: boolean;
  flags_count: number;
  /**
   * Unique identifier of the review queue item
   */
  id: string;
  latest_moderator_action: string;
  /**
   * Suggested moderation action
   */
  recommended_action: string;
  /**
   * ID of the moderator who reviewed the item
   */
  reviewed_by: string;
  /**
   * Severity level of the content
   */
  severity: number;
  /**
   * Current status of the review
   */
  status: string;
  /**
   * When the item was last updated
   */
  updated_at: TimestampNS;
  /**
   * Moderation actions taken
   */
  actions: Array<ActionLogResponse>;
  /**
   * Associated ban records
   */
  bans: Array<BanInfoResponse>;
  /**
   * Associated flag records
   */
  flags: Array<ModerationFlagResponse>;
  /**
   * Detected languages in the content
   */
  languages: Array<string>;
  /**
   * Display policy for a review queue item's images and video
   */
  media_display: MediaDisplayResponse;
  /**
   * When the review was completed
   */
  completed_at?: TimestampNS;
  /**
   * Highest per-label confidence (0-1) any provider reported across the item's flags; absent when no flag carried one
   */
  confidence_score?: number;
  config_key?: string;
  country_code?: string;
  /**
   * ID of who created the entity
   */
  entity_creator_id?: string;
  /**
   * When the item was escalated
   */
  escalated_at?: TimestampNS;
  /**
   * ID of the moderator who escalated the item
   */
  escalated_by?: string;
  /**
   * When the item was reviewed
   */
  reviewed_at?: TimestampNS;
  country_codes?: Array<string>;
  /**
   * IDs of the item's flags a moderator marked as false positives
   */
  false_positive_flags?: Array<string>;
  /**
   * Teams associated with this item
   */
  teams?: Array<string>;
  activity?: EnrichedActivity;
  agent_review?: AgentReviewSummaryResponse;
  appeal?: AppealItemResponse;
  /**
   * User response object
   */
  assigned_to?: UserResponse;
  call?: ModerationCallResponse;
  entity_creator?: EntityCreatorResponse;
  escalation_metadata?: EscalationMetadata;
  feeds_v2_activity?: EnrichedActivity;
  feeds_v2_reaction?: Reaction;
  feeds_v3_activity?: FeedsV3ActivityResponse;
  feeds_v3_comment?: FeedsV3CommentResponse;
  message?: ChatMessageResponse;
  /**
   * Content payload for moderation
   */
  moderation_payload?: ModerationPayloadResponse;
  poll?: PollResponseData;
  reaction?: Reaction;
}

export interface RewindChannelRequest {
  /**
   * ID of the newest visible message the caller saw. The rewind fails with a conflict when it is no longer the newest
   */
  expected_last_message_id: string;
  /**
   * ID of the top-level message to rewind the channel to. Every message created after it is hidden
   */
  message_id: string;
  /**
   * When true, `message_id` is hidden too and the message before it becomes the newest visible message
   */
  inclusive?: boolean;
}

export interface RewindChannelResponse {
  /**
   * Duration of the request in milliseconds
   */
  duration: string;
  /**
   * A rewind of an agent channel
   */
  rewind: ChannelRewindResponse;
  /**
   * Represents channel in chat
   */
  channel?: ChannelResponse;
}

export interface Role {
  /**
   * Date/time of creation
   */
  created_at: TimestampNS;
  /**
   * Whether this is a custom role or built-in
   */
  custom: boolean;
  /**
   * Unique role name
   */
  name: string;
  /**
   * Date/time of the last update
   */
  updated_at: TimestampNS;
  /**
   * List of scopes where this role is currently present. `.app` means that role is present in app-level grants
   */
  scopes: Array<string>;
}

export interface RuleBuilderAction {
  reason?: string;
  skip_inbox?: boolean;
  type?:
    | 'ban_user'
    | 'flag_user'
    | 'flag_content'
    | 'block_content'
    | 'shadow_content'
    | 'bounce_flag_content'
    | 'bounce_content'
    | 'bounce_remove_content'
    | 'mute_video'
    | 'mute_audio'
    | 'blur'
    | 'call_blur'
    | 'end_call'
    | 'kick_user'
    | 'warning'
    | 'call_warning'
    | 'webhook_only';
  ban_options?: BanOptions;
  call_options?: CallActionOptions;
  flag_user_options?: FlagUserOptions;
}

export interface RuleBuilderCondition {
  confidence?: number;
  type?: string;
  /**
   * app_channel_count params: fires when the app creates at least threshold distinct channels within time_window
   */
  app_channel_count_params?: AppChannelCountParameters;
  /**
   * app_message_count params: fires when the app sends at least threshold chat messages within time_window
   */
  app_message_count_params?: AppMessageCountParameters;
  call_custom_property_params?: CallCustomPropertyParameters;
  call_type_rule_params?: CallTypeRuleParameters;
  call_violation_count_params?: CallViolationCountParameters;
  channel_message_count_rule_params?: ChannelMessageCountRuleParameters;
  closed_caption_rule_params?: ClosedCaptionRuleParameters;
  content_count_rule_params?: ContentCountRuleParameters;
  content_country_code_params?: ContentCountryCodeParameters;
  content_custom_property_count_params?: ContentCustomPropertyCountParameters;
  content_custom_property_params?: ContentCustomPropertyParameters;
  content_flag_count_rule_params?: FlagCountRuleParameters;
  flood_identical_params?: FloodIdenticalRuleParameters;
  flood_similar_params?: FloodSimilarRuleParameters;
  image_content_params?: ImageContentParameters;
  image_rule_params?: ImageRuleParameters;
  /**
   * intent_rule params: policy intent topic label and the minimum final score (1-100) that fires the condition
   */
  intent_rule_params?: IntentRuleParameters;
  ip_content_count_rule_params?: IPContentCountRuleParameters;
  ip_flag_count_rule_params?: IPFlagCountRuleParameters;
  keyframe_ocr_rule_params?: KeyframeOCRRuleParameters;
  keyframe_rule_params?: KeyframeRuleParameters;
  ocr_content_params?: OCRContentParameters;
  text_content_params?: TextContentParameters;
  text_rule_params?: TextRuleParameters;
  user_channel_ban_count_params?: UserChannelBanCountRuleParameters;
  user_channel_count_params?: UserChannelCountRuleParameters;
  user_created_within_params?: UserCreatedWithinParameters;
  user_custom_property_params?: UserCustomPropertyParameters;
  user_flag_count_rule_params?: FlagCountRuleParameters;
  user_identical_content_count_params?: UserIdenticalContentCountParameters;
  user_identical_image_count_params?: UserIdenticalImageCountParameters;
  user_reaction_count_params?: UserReactionCountRuleParameters;
  user_role_params?: UserRoleParameters;
  user_rule_params?: UserRuleParameters;
  video_content_params?: VideoContentParameters;
  video_rule_params?: VideoRuleParameters;
}

export interface RuleBuilderConditionGroup {
  logic?: string;
  conditions?: Array<RuleBuilderCondition>;
}

export interface RuleBuilderConfig {
  async?: boolean;
  rules?: Array<RuleBuilderRule>;
}

export interface RuleBuilderRule {
  rule_type: string;
  cooldown_period?: string;
  id?: string;
  logic?: string;
  action_sequences?: Array<CallRuleActionSequence>;
  conditions?: Array<RuleBuilderCondition>;
  groups?: Array<RuleBuilderConditionGroup>;
  action?: RuleBuilderAction;
}

export interface SaveConfigVersionRequest {
  /**
   * Latest version the edit was based on, 0 for a policy without versions. The save is rejected when a newer version exists
   */
  base_version: number;
  /**
   * Unique identifier for the moderation configuration
   */
  key: string;
  /**
   * Whether moderation should be performed asynchronously
   */
  async?: boolean;
  /**
   * Team associated with the configuration
   */
  team?: string;
  ai_audio_config?: AIAudioConfigRequest;
  ai_image_config?: AIImageConfig;
  ai_text_config?: AITextConfig;
  ai_video_config?: AIVideoConfigRequest;
  /**
   * @deprecated
   */
  automod_platform_circumvention_config?: AutomodPlatformCircumventionConfig;
  /**
   * @deprecated
   */
  automod_semantic_filters_config?: AutomodSemanticFiltersConfig;
  /**
   * @deprecated
   */
  automod_toxicity_config?: AutomodToxicityConfig;
  aws_rekognition_config?: AIImageConfig;
  block_list_config?: BlockListConfig;
  bodyguard_config?: AITextConfig;
  engine?: ModerationEngineConfigRequest;
  flood_config?: FloodConfig;
  google_vision_config?: GoogleVisionConfig;
  intent_config?: IntentConfigRequest;
  llm_config?: LLMConfig;
  rule_builder_config?: RuleBuilderConfig;
  velocity_filter_config?: VelocityFilterConfig;
  video_call_rule_config?: VideoCallRuleConfig;
}

export interface SaveConfigVersionResponse {
  duration: string;
  version: ConfigVersionResponse;
  /**
   * The version moderation currently runs
   */
  published_version?: number;
}

export interface ScheduledMessageChannelResponse {
  /**
   * Channel CID (<type>:<id>)
   */
  cid: string;
  /**
   * Channel ID
   */
  id: string;
  /**
   * Number of members of the channel. 0 when the channel is deleted
   */
  member_count: number;
  /**
   * Channel type
   */
  type: string;
  /**
   * Up to 4 members of the channel, oldest first. Empty when the channel is deleted
   */
  members: Array<ChannelMemberResponse>;
  /**
   * Channel image, from its custom data
   */
  image?: string;
  /**
   * Channel name, from its custom data
   */
  name?: string;
}

export interface ScheduledMessageContentResponse {
  /**
   * Text of the message
   */
  text: string;
  custom: CustomMessageData;
  /**
   * Contains HTML markup of the message
   */
  html?: string;
  /**
   * Whether the message mentions the whole channel
   */
  mentioned_channel?: boolean;
  /**
   * Whether the message mentions the online channel members
   */
  mentioned_here?: boolean;
  /**
   * MML content of the message
   */
  mml?: string;
  /**
   * ID of parent message (thread)
   */
  parent_id?: string;
  /**
   * Date/time the pin expires
   */
  pin_expires?: TimestampNS;
  /**
   * Whether the message will be pinned when sent
   */
  pinned?: boolean;
  /**
   * Identifier of the poll to include in the message
   */
  poll_id?: string;
  quoted_message_id?: string;
  /**
   * Whether thread reply should be shown in the channel as well
   */
  show_in_channel?: boolean;
  /**
   * Whether message is silent or not
   */
  silent?: boolean;
  /**
   * Contains type of the message. One of: regular, system
   */
  type?: string;
  /**
   * Array of message attachments
   */
  attachments?: Array<Attachment>;
  /**
   * Feeds collections this message references, as name:id
   */
  collection_refs?: Array<string>;
  /**
   * IDs of the user groups mentioned in the message
   */
  mentioned_group_ids?: Array<string>;
  /**
   * Roles mentioned in the message
   */
  mentioned_roles?: Array<string>;
  /**
   * IDs of the users mentioned in the message
   */
  mentioned_users?: Array<string>;
  /**
   * IDs of the users the message will be visible to
   */
  restricted_visibility?: Array<string>;
  /**
   * Represents any chat message
   */
  quoted_message?: MessageResponse;
  /**
   * The location a scheduled message will share
   */
  shared_location?: ScheduledMessageLocation;
}

export interface ScheduledMessageCreatedEvent {
  /**
   * Date/time of creation
   */
  created_at: TimestampNS;
  custom: CustomEventData;
  user: UserResponseCommonFields;
  /**
   * The type of event: "scheduled_message.created" in this case
   */
  type: string;
  /**
   * The CID of the channel the message is scheduled in
   */
  cid?: string;
  received_at?: TimestampNS;
  /**
   * A message scheduled to be sent later
   */
  scheduled_message?: ScheduledMessageResponse;
}

export interface ScheduledMessageDeletedEvent {
  /**
   * Date/time of creation
   */
  created_at: TimestampNS;
  custom: CustomEventData;
  user: UserResponseCommonFields;
  /**
   * The type of event: "scheduled_message.deleted" in this case
   */
  type: string;
  /**
   * The CID of the channel the message is scheduled in
   */
  cid?: string;
  received_at?: TimestampNS;
  /**
   * A message scheduled to be sent later
   */
  scheduled_message?: ScheduledMessageResponse;
}

export interface ScheduledMessageFailedEvent {
  /**
   * Date/time of creation
   */
  created_at: TimestampNS;
  custom: CustomEventData;
  user: UserResponseCommonFields;
  /**
   * The type of event: "scheduled_message.failed" in this case
   */
  type: string;
  /**
   * The CID of the channel the message is scheduled in
   */
  cid?: string;
  received_at?: TimestampNS;
  /**
   * A message scheduled to be sent later
   */
  scheduled_message?: ScheduledMessageResponse;
}

export type ScheduledMessageFailureReason =
  | 'banned'
  | 'no_permission'
  | 'channel_frozen'
  | 'channel_deleted'
  | 'user_deleted'
  | 'moderation_blocked'
  | 'hook_rejected'
  | 'expired'
  | 'internal_error'
  | 'invalid_message'
  | 'pending_not_supported';

export interface ScheduledMessageLocation {
  /**
   * The ID of the device that created the location.
   */
  created_by_device_id: string;
  /**
   * The date when the location sharing ends.
   * If it's empty, it means the location sharing is static instead of live.
   */
  end_at?: TimestampNS;
  /**
   * The latitude of the location.
   */
  latitude?: number;
  /**
   * The longitude of the location.
   */
  longitude?: number;
}

export type ScheduledMessageQueryStatus = 'scheduled' | 'sending' | 'failed';

export interface ScheduledMessageResponse {
  /**
   * The CID of the channel the message will be sent to
   */
  cid: string;
  /**
   * Date/time of creation
   */
  created_at: TimestampNS;
  /**
   * Unique identifier of the scheduled message
   */
  id: string;
  /**
   * Date/time the message is scheduled to be sent
   */
  scheduled_at: TimestampNS;
  /**
   * Status of the scheduled message. One of: scheduled, sending, failed, canceled, sent. A message is sending from its first send attempt until it is sent or fails, including while it waits to retry a failed attempt; it cannot be edited, canceled or sent now while sending
   */
  status: ScheduledMessageStatus;
  /**
   * Date/time of the last update
   */
  updated_at: TimestampNS;
  /**
   * The message a scheduled message will send
   */
  message: ScheduledMessageContentResponse;
  /**
   * User response object
   */
  user: UserResponse;
  /**
   * Why sending the message failed. Only set when status is failed. One of: banned, no_permission, channel_frozen, channel_deleted, user_deleted, moderation_blocked, hook_rejected, expired, internal_error, invalid_message, pending_not_supported
   */
  failure_reason?: ScheduledMessageFailureReason;
  /**
   * The channel of a scheduled message
   */
  channel?: ScheduledMessageChannelResponse;
}

export interface ScheduledMessageSentEvent {
  /**
   * Date/time of creation
   */
  created_at: TimestampNS;
  /**
   * The ID of the message that was sent
   */
  message_id: string;
  custom: CustomEventData;
  user: UserResponseCommonFields;
  /**
   * The type of event: "scheduled_message.sent" in this case
   */
  type: string;
  /**
   * The CID of the channel the message was sent to
   */
  cid?: string;
  received_at?: TimestampNS;
  /**
   * A message scheduled to be sent later
   */
  scheduled_message?: ScheduledMessageResponse;
}

export type ScheduledMessageStatus =
  | 'scheduled'
  | 'sending'
  | 'failed'
  | 'canceled'
  | 'sent';

export interface ScheduledMessageUpdatedEvent {
  /**
   * Date/time of creation
   */
  created_at: TimestampNS;
  custom: CustomEventData;
  user: UserResponseCommonFields;
  /**
   * The type of event: "scheduled_message.updated" in this case
   */
  type: string;
  /**
   * The CID of the channel the message is scheduled in
   */
  cid?: string;
  received_at?: TimestampNS;
  /**
   * A message scheduled to be sent later
   */
  scheduled_message?: ScheduledMessageResponse;
}

export interface ScheduledMessagesFilter {
  /**
   * Only scheduled messages of this channel
   */
  cid?: string;
  /**
   * Only these statuses, as reported in each scheduled message's status. One or more of: scheduled, sending, failed
   */
  status?: Array<ScheduledMessageQueryStatus>;
}

export interface SearchAllChannelsSection {
  /**
   * Opaque cursor for the next page of this section, present only when more results exist. Pass it back under next.channels with the same query
   */
  next?: string;
  /**
   * Channels the caller is a member of whose name starts with the query, in the same shape as the query channels endpoint's results, without messages and with up to 4 members, oldest first. channel.member_count is the channel's total member count
   */
  channels?: Array<ChannelStateResponseFields>;
  error?: SearchAllSectionError;
  warning?: SearchAllWarning;
}

export interface SearchAllMessagesSection {
  /**
   * Opaque cursor for the next page of this section, present only when more results exist. Pass it back under next.messages with the same query
   */
  next?: string;
  /**
   * Matching messages, newest first, in the same shape as the search endpoint's results
   */
  results?: Array<SearchResult>;
  error?: SearchAllSectionError;
  results_warning?: SearchWarning;
  warning?: SearchAllWarning;
}

export interface SearchAllRequest {
  /**
   * Also match the query as a prefix of a member's name, so a channel without a name, such as a one-to-one conversation, can be found by who is in it. Any member's name counts, the caller's included. Defaults to false
   */
  channels_match_member_names?: boolean;
  /**
   * Number of results per section, 1-30. Defaults to 10. Applies to every requested section; there is no per-section limit
   */
  limit?: number;
  /**
   * Include the first members of each result's channel, oldest first, the same members the channels section returns. Defaults to false, which returns each result's channel without members
   */
  messages_include_members?: boolean;
  /**
   * Free-text search phrase, 1-80 characters after trimming whitespace. Required. Matched as a prefix of a user's name and of a channel's name, and as full-text against message text
   */
  query?: string;
  /**
   * Which sections to search: any subset of messages, users and channels. Defaults to all three when omitted; must not be empty when provided. Response sections always appear in the order messages, users, channels
   */
  entities?: Array<string>;
  /**
   * Opaque pagination cursors from a previous response, keyed by entity. A cursor that fails to decode restarts that section from page 1 with a cursor_rejected warning; the request fails with 400 only when every cursor supplied for a requested entity is invalid. Cursors for entities not in entities are ignored
   */
  next?: Record<string, string>;
}

export interface SearchAllResponse {
  /**
   * Duration of the request in milliseconds
   */
  duration: string;
  channels?: SearchAllChannelsSection;
  messages?: SearchAllMessagesSection;
  users?: SearchAllUsersSection;
}

export interface SearchAllSectionError {
  /**
   * Error code. backend_timeout and backend_unavailable are retryable; unsupported (the app's configuration cannot serve this section) and internal_error are not
   */
  code: 'backend_unavailable' | 'backend_timeout' | 'unsupported' | 'internal_error';
  /**
   * Human-readable description of the failure
   */
  message: string;
}

export interface SearchAllUsersSection {
  /**
   * Opaque cursor for the next page of this section, present only when more results exist. Pass it back under next.users with the same query
   */
  next?: string;
  /**
   * Users whose name starts with the query, in the same shape as the query users endpoint's results
   */
  users?: Array<FullUserResponse>;
  error?: SearchAllSectionError;
  warning?: SearchAllWarning;
}

export interface SearchAllWarning {
  /**
   * Warning code. cursor_rejected: the cursor supplied for this section failed to decode, so the section restarted from page 1
   */
  code: 'cursor_rejected';
}

export interface SearchPayload {
  /**
   * Channel filter conditions
   */
  filter_conditions: Filters<{
    app_banned: {
      type: string;
      operators: '$eq';
    };

    archived: {
      type: boolean;
      operators: '$eq';
    };

    blocked: {
      type: boolean;
      operators: '$eq';
    };

    channel_role: {
      type: string;
      operators: '$eq' | '$in';
    };

    cid: {
      type: string;
      operators: '$eq' | '$exists' | '$gt' | '$gte' | '$in' | '$lt' | '$lte';
    };

    created_at: {
      type: Date | string;
      operators: '$eq' | '$exists' | '$gt' | '$gte' | '$in' | '$lt' | '$lte';
    };

    created_by_id: {
      type: string;
      operators: '$eq' | '$exists' | '$gt' | '$gte' | '$in' | '$lt' | '$lte';
    };

    custom: {
      type: CustomChannelData;
      operators:
        | '$autocomplete'
        | '$contains'
        | '$eq'
        | '$exists'
        | '$gt'
        | '$gte'
        | '$in'
        | '$lt'
        | '$lte'
        | '$q';
    };

    disabled: {
      type: boolean;
      operators: '$eq';
    };

    distinct: {
      type: boolean;
      operators: '$eq';
    };

    filter_tags: {
      type: string;
      operators: '$eq' | '$in';
      valueTypes: { $eq: Array<string> };
    };

    frozen: {
      type: boolean;
      operators: '$eq' | '$exists' | '$gt' | '$gte' | '$in' | '$lt' | '$lte';
    };

    has_unread: {
      type: true;
      operators: '$eq';
      closedSet: true;
    };

    hidden: {
      type: boolean;
      operators: '$eq';
    };

    id: {
      type: string;
      operators: '$eq' | '$exists' | '$gt' | '$gte' | '$in' | '$lt' | '$lte';
    };

    invite: {
      type: string;
      operators: '$eq';
    };

    joined: {
      type: boolean;
      operators: '$eq';
    };

    last_message_at: {
      type: Date | string;
      operators: '$eq' | '$exists' | '$gt' | '$gte' | '$in' | '$lt' | '$lte';
    };

    last_updated: {
      type: Date | string;
      operators: '$eq' | '$exists' | '$gt' | '$gte' | '$in' | '$lt' | '$lte';
    };

    'member.user.name': {
      type: string;
      operators: '$autocomplete' | '$eq';
    };

    member_count: {
      type: number;
      operators: '$eq' | '$exists' | '$gt' | '$gte' | '$in' | '$lt' | '$lte';
    };

    members: {
      type: string;
      operators: '$eq' | '$in';
      valueTypes: { $eq: Array<string> };
    };

    message_count: {
      type: number;
      operators: '$eq' | '$exists' | '$gt' | '$gte' | '$in' | '$lt' | '$lte';
    };

    muted: {
      type: boolean;
      operators: '$eq';
    };

    name: {
      type: string;
      operators:
        | '$autocomplete'
        | '$eq'
        | '$exists'
        | '$gt'
        | '$gte'
        | '$in'
        | '$lt'
        | '$lte'
        | '$q';
    };

    pinned: {
      type: boolean;
      operators: '$eq';
    };

    team: {
      type: string;
      operators: '$eq' | '$exists' | '$gt' | '$gte' | '$in' | '$lt' | '$lte';
      allowEmpty: true;
    };

    type: {
      type: string;
      operators: '$eq' | '$exists' | '$gt' | '$gte' | '$in' | '$lt' | '$lte';
    };

    updated_at: {
      type: Date | string;
      operators: '$eq' | '$exists' | '$gt' | '$gte' | '$in' | '$lt' | '$lte';
    };
  }>;
  force_default_search?: boolean;
  force_sql_v2_backend?: boolean;
  /**
   * Number of messages to return
   */
  limit?: number;
  /**
   * Pagination parameter. Cannot be used with non-zero offset.
   */
  next?: string;
  /**
   * Pagination offset. Cannot be used with sort or next.
   */
  offset?: number;
  /**
   * Search phrase
   */
  query?: string;
  /**
   * Sort parameters. Cannot be used with non-zero offset
   */
  sort?: Array<SortParamRequest>;
  /**
   * Message filter conditions
   */
  message_filter_conditions?: Filters<{
    attachments: {
      type: boolean;
      operators: '$exists';
    };

    'attachments.type': {
      type: string;
      operators: '$eq' | '$in';
    };

    cid: {
      type: string;
      operators: '$eq' | '$exists' | '$gt' | '$gte' | '$in' | '$lt' | '$lte';
    };

    created_at: {
      type: Date | string;
      operators: '$eq' | '$exists' | '$gt' | '$gte' | '$in' | '$lt' | '$lte';
    };

    custom: {
      type: CustomMessageData;
      operators: '$eq' | '$gt' | '$gte' | '$in' | '$lt' | '$lte';
    };

    id: {
      type: string;
      operators: '$eq' | '$exists' | '$gt' | '$gte' | '$in' | '$lt' | '$lte';
    };

    'mentioned_users.id': {
      type: string;
      operators: '$contains';
    };

    parent_id: {
      type: string;
      operators: '$eq' | '$exists' | '$gt' | '$gte' | '$in' | '$lt' | '$lte';
    };

    pinned: {
      type: boolean;
      operators: '$eq';
    };

    reply_count: {
      type: number;
      operators: '$eq' | '$exists' | '$gt' | '$gte' | '$in' | '$lt' | '$lte';
    };

    text: {
      type: string;
      operators:
        | '$any'
        | '$autocomplete'
        | '$eq'
        | '$exists'
        | '$gt'
        | '$gte'
        | '$in'
        | '$lt'
        | '$lte'
        | '$q';
    };

    type: {
      type: string;
      operators: '$eq' | '$exists' | '$gt' | '$gte' | '$in' | '$lt' | '$lte';
    };

    updated_at: {
      type: Date | string;
      operators: '$eq' | '$exists' | '$gt' | '$gte' | '$in' | '$lt' | '$lte';
    };

    'user.id': {
      type: string;
      operators: '$eq' | '$in';
    };

    user_id: {
      type: string;
      operators: '$eq' | '$in';
    };
  }>;
  message_options?: MessageOptions;
}

export interface SearchResponse {
  /**
   * Duration of the request in milliseconds
   */
  duration: string;
  /**
   * Search results
   */
  results: Array<SearchResult>;
  /**
   * Value to pass to the next search query in order to paginate
   */
  next?: string;
  /**
   * Value that points to the previous page. Pass as the next value in a search query to paginate backwards
   */
  previous?: string;
  results_warning?: SearchWarning;
}

export interface SearchResult {
  message?: SearchResultMessage;
}

export interface SearchResultMessage {
  cid: string;
  created_at: TimestampNS;
  deleted_reply_count: number;
  html: string;
  id: string;
  mentioned_channel: boolean;
  mentioned_here: boolean;
  pinned: boolean;
  reply_count: number;
  shadowed: boolean;
  silent: boolean;
  text: string;
  type: string;
  updated_at: TimestampNS;
  attachments: Array<Attachment>;
  latest_reactions: Array<ReactionResponse>;
  mentioned_users: Array<UserResponse>;
  own_reactions: Array<ReactionResponse>;
  restricted_visibility: Array<string>;
  custom: CustomMessageData;
  reaction_counts: Record<string, number>;
  reaction_scores: Record<string, number>;
  /**
   * User response object
   */
  user: UserResponse;
  command?: string;
  deleted_at?: TimestampNS;
  deleted_for_me?: boolean;
  message_text_updated_at?: TimestampNS;
  mml?: string;
  parent_id?: string;
  pin_expires?: TimestampNS;
  pinned_at?: TimestampNS;
  poll_id?: string;
  quoted_message_id?: string;
  show_in_channel?: boolean;
  collection_refs?: Array<string>;
  mentioned_group_ids?: Array<string>;
  mentioned_groups?: Array<UserGroupResponse>;
  mentioned_roles?: Array<string>;
  own_marks?: Array<OwnMarkResponse>;
  thread_participants?: Array<UserResponse>;
  /**
   * Represents channel in chat
   */
  channel?: ChannelResponse;
  collections?: Record<string, EnrichedCollectionResponse>;
  draft?: DraftResponse;
  i18n?: Record<string, string>;
  image_labels?: Record<string, Array<string>>;
  mark_groups?: Record<string, MarkGroupResponse>;
  member?: ChannelMemberPartialResponse;
  mentioned_channel_members?: Record<string, ChannelMemberPartialResponse>;
  moderation?: ModerationV2Response;
  /**
   * User response object
   */
  pinned_by?: UserResponse;
  poll?: PollResponseData;
  /**
   * Represents any chat message
   */
  quoted_message?: MessageResponse;
  reaction_groups?: Record<string, ReactionGroupResponse>;
  reminder?: ReminderResponseData;
  shared_location?: SharedLocationResponseData;
}

export interface SearchRolesResponse {
  duration: string;
  /**
   * Matching roles, sorted ascending by name
   */
  roles: Array<Role>;
}

export interface SearchUserGroupsResponse {
  duration: string;
  /**
   * List of matching user groups
   */
  user_groups: Array<UserGroupResponse>;
}

export interface SearchWarning {
  /**
   * Code corresponding to the warning
   */
  warning_code: number;
  /**
   * Description of the warning
   */
  warning_description: string;
  /**
   * Number of channels searched
   */
  channel_search_count?: number;
  /**
   * Channel CIDs for the searched channels
   */
  channel_search_cids?: Array<string>;
}

export interface SendEventRequest {
  event: EventRequest;
}

export interface SendMessageRequest {
  /**
   * Message data for creating or updating a message
   */
  message: MessageRequest;
  /**
   * When true, the response includes channel_context: a slim channel object with cid, type, id and created_by
   */
  include_channel_context?: boolean;
  /**
   * When true, the response includes mentioned_members: for each mentioned user, whether that user is currently a channel member. Requires the ReadChannelMembers permission
   */
  include_mentioned_members?: boolean;
  keep_channel_hidden?: boolean;
  /**
   * When set to a future time, the message is not sent now: it is stored and sent at that time (UTC), rounded up to the first whole minute that is at least 1 minute from now, never earlier than requested. The response then carries scheduled_message with the rounded time. Must be at most the app's maximum lead time (120 days by default) from now. A time that is now or in the past sends the message now as if scheduled_at was not set, unless the request's message ID belongs to a scheduled message that was canceled or already sent. Slash commands cannot be scheduled
   */
  scheduled_at?: Date | string;
  skip_enrich_url?: boolean;
  skip_push?: boolean;
}

export interface SendMessageResponse {
  /**
   * Duration of the request in milliseconds
   */
  duration: string;
  /**
   * Represents any chat message
   */
  message: MessageResponse;
  /**
   * Slim channel object: identity plus creator
   */
  channel_context?: ChannelContextResponse;
  /**
   * Map of mentioned user ID to whether that user is currently an active channel member. Only set when include_mentioned_members was requested; omitted when the message has no mentions or the membership lookup failed
   */
  mentioned_members?: Record<string, boolean>;
  /**
   * A message scheduled to be sent later
   */
  scheduled_message?: ScheduledMessageResponse;
}

export interface SendReactionRequest {
  /**
   * Represents user reaction to a message
   */
  reaction: ReactionRequest;
  /**
   * Whether to replace all existing user reactions
   */
  enforce_unique?: boolean;
  /**
   * Skips any mobile push notifications
   */
  skip_push?: boolean;
}

export interface SendReactionResponse {
  /**
   * Duration of the request in milliseconds
   */
  duration: string;
  /**
   * Represents any chat message
   */
  message: MessageResponse;
  reaction: ReactionResponse;
}

export interface SendScheduledMessageNowResponse {
  /**
   * Duration of the request in milliseconds
   */
  duration: string;
  /**
   * A message scheduled to be sent later
   */
  scheduled_message: ScheduledMessageResponse;
}

export interface ShadowBlockActionRequestPayload {
  /**
   * Reason for shadow blocking
   */
  reason?: string;
}

export interface SharedLocation {
  latitude: number;
  longitude: number;
  created_by_device_id?: string;
  end_at?: Date | string;
}

export interface SharedLocationResponse {
  /**
   * Channel CID
   */
  channel_cid: string;
  /**
   * Date/time of creation
   */
  created_at: TimestampNS;
  /**
   * Device ID that created the live location
   */
  created_by_device_id: string;
  duration: string;
  /**
   * Latitude coordinate
   */
  latitude: number;
  /**
   * Longitude coordinate
   */
  longitude: number;
  /**
   * Message ID
   */
  message_id: string;
  /**
   * Date/time of the last update
   */
  updated_at: TimestampNS;
  /**
   * User ID
   */
  user_id: string;
  /**
   * Time when the live location expires
   */
  end_at?: TimestampNS;
  /**
   * Represents channel in chat
   */
  channel?: ChannelResponse;
  /**
   * Represents any chat message
   */
  message?: MessageResponse;
}

export interface SharedLocationResponseData {
  /**
   * The CID (type:id) of the channel that the location is attached to.
   */
  channel_cid: string;
  /**
   * The date when the location was created.
   */
  created_at: TimestampNS;
  /**
   * The ID of the device that created the location.
   */
  created_by_device_id: string;
  /**
   * The latitude of the location.
   */
  latitude: number;
  /**
   * The longitude of the location.
   */
  longitude: number;
  /**
   * The ID of the message that the location is attached to.
   */
  message_id: string;
  /**
   * The date when the location was updated.
   */
  updated_at: TimestampNS;
  /**
   * The ID of the user that created the location.
   */
  user_id: string;
  /**
   * The date when the location sharing ends.
   * If it's empty, it means the location sharing is static instead of live.
   */
  end_at?: TimestampNS;
  /**
   * Represents channel in chat
   */
  channel?: ChannelResponse;
  /**
   * Represents any chat message
   */
  message?: MessageResponse;
}

export interface SharedLocationsResponse {
  duration: string;
  active_live_locations: Array<SharedLocationResponseData>;
}

export interface ShowChannelRequest {}

export interface ShowChannelResponse {
  /**
   * Duration of the request in milliseconds
   */
  duration: string;
}

export interface SortParamRequest {
  /**
   * Direction of sorting, 1 for Ascending, -1 for Descending, default is 1. One of: -1, 1
   */
  direction?: number;
  /**
   * Name of field to sort by
   */
  field?: string;
  /**
   * Type of field to sort by. Empty string or omitted means string type (default). One of: number, boolean
   */
  type?: SortParamType;
}

export type SortParamType = '' | 'number' | 'boolean';

export interface SubmitActionRequest {
  /**
   * Type of moderation action to perform. One of: mark_reviewed, delete_message, delete_activity, delete_comment, delete_reaction, delete_poll, delete_poll_option, delete_poll_answer, ban, custom, unban, restore, delete_user, delete_user_messages, unblock, block, shadow_block, unmask, kick_user, end_call, escalate, de_escalate, agent_recommendation
   */
  action_type:
    | 'flag'
    | 'mark_reviewed'
    | 'delete_message'
    | 'delete_activity'
    | 'delete_comment'
    | 'delete_reaction'
    | 'delete_poll'
    | 'delete_poll_option'
    | 'delete_poll_answer'
    | 'ban'
    | 'custom'
    | 'unban'
    | 'restore'
    | 'delete_user'
    | 'delete_user_messages'
    | 'unblock'
    | 'block'
    | 'shadow_block'
    | 'unmask'
    | 'kick_user'
    | 'end_call'
    | 'reject_appeal'
    | 'escalate'
    | 'de_escalate'
    | 'bypass'
    | 'agent_recommendation';
  /**
   * UUID of the appeal to act on (required for reject_appeal, optional for other actions)
   */
  appeal_id?: string;
  /**
   * UUID of the review queue item to act on
   */
  item_id?: string;
  agent_recommendation?: AgentRecommendationPayload;
  /**
   * Configuration for ban moderation action
   */
  ban?: BanActionRequestPayload;
  /**
   * Configuration for block action
   */
  block?: BlockActionRequestPayload;
  bypass?: BypassActionRequest;
  /**
   * Configuration for custom moderation action
   */
  custom?: CustomActionRequestPayload;
  /**
   * Configuration for activity deletion action
   */
  delete_activity?: DeleteActivityRequestPayload;
  /**
   * Configuration for comment deletion action
   */
  delete_comment?: DeleteCommentRequestPayload;
  /**
   * Configuration for message deletion action
   */
  delete_message?: DeleteMessageRequestPayload;
  /**
   * Configuration for poll deletion action. Poll deletion is always permanent.
   */
  delete_poll?: DeletePollRequestPayload;
  /**
   * Configuration for deleting the free-text poll answer a review item was raised for. Chat polls only. Deletion is permanent; the poll and other votes are kept.
   */
  delete_poll_answer?: DeletePollAnswerRequestPayload;
  /**
   * Configuration for deleting the single poll option a review item was raised for. Deletion is permanent; the rest of the poll is kept.
   */
  delete_poll_option?: DeletePollOptionRequestPayload;
  /**
   * Configuration for reaction deletion action
   */
  delete_reaction?: DeleteReactionRequestPayload;
  /**
   * Configuration for user deletion action
   */
  delete_user?: DeleteUserRequestPayload;
  /**
   * Configuration for deleting all of a user's chat messages without banning them or deleting their account
   */
  delete_user_messages?: DeleteUserMessagesRequestPayload;
  /**
   * Configuration for escalation action
   */
  escalate?: EscalatePayload;
  flag?: FlagRequest;
  /**
   * Configuration for mark reviewed action
   */
  mark_reviewed?: MarkReviewedRequestPayload;
  /**
   * Configuration for rejecting an appeal
   */
  reject_appeal?: RejectAppealRequestPayload;
  /**
   * Configuration for restore action. State-aware: reverses whichever of a delete, a block, or a shadow block currently applies to the content (including both a delete and a block/shadow block at once).
   */
  restore?: RestoreActionRequestPayload;
  /**
   * Configuration for shadow block action
   */
  shadow_block?: ShadowBlockActionRequestPayload;
  /**
   * Configuration for unban moderation action
   */
  unban?: UnbanActionRequestPayload;
  /**
   * @deprecated
   * Deprecated: Use restore instead, which now also reverses a block or shadow block. Configuration for unblock action.
   */
  unblock?: UnblockActionRequestPayload;
}

export interface SubmitActionResponse {
  duration: string;
  /**
   * Present when the appeal was accepted but the entity could not be restored automatically. The moderator should restore it manually.
   */
  auto_restore_warning?: string;
  /**
   * ID of the review queue item the action was performed on
   */
  item_id?: string;
  appeal_item?: AppealItemResponse;
  item?: ReviewQueueItemResponse;
}

export interface SyncRequest {
  /**
   * Date from which synchronization should happen
   */
  last_sync_at: Date | string;
  /**
   * List of channel CIDs to sync
   */
  channel_cids: Array<string>;
}

export interface SyncResponse {
  /**
   * Duration of the request in milliseconds
   */
  duration: string;
  /**
   * List of events
   */
  events: Array<WSEvent>;
  /**
   * List of CIDs that user can't access
   */
  inaccessible_cids?: Array<string>;
}

export interface TextContentParameters {
  contains_url?: boolean;
  label_operator?: string;
  severity?: string;
  text_length?: number;
  text_length_operator?: string;
  blocklist_match?: Array<string>;
  harm_labels?: Array<string>;
  severities?: Array<string>;
  llm_harm_labels?: Record<string, string>;
}

export interface TextRuleParameters {
  contains_url?: boolean;
  semantic_filter_min_threshold?: number;
  severity?: string;
  threshold?: number;
  time_window?: string;
  blocklist_match?: Array<string>;
  harm_labels?: Array<string>;
  semantic_filter_names?: Array<string>;
  severities?: Array<string>;
  llm_harm_labels?: Record<string, string>;
}

export interface ThreadParticipant {
  channel_cid: string;
  /**
   * Date/time of creation
   */
  created_at: TimestampNS;
  last_read_at: TimestampNS;
  custom: CustomThreadData;
  last_thread_message_at?: TimestampNS;
  /**
   * Left Thread At is the time when the user left the thread
   */
  left_thread_at?: TimestampNS;
  /**
   * Thead ID is unique string identifier of the thread
   */
  thread_id?: string;
  /**
   * User ID is unique string identifier of the user
   */
  user_id?: string;
  /**
   * User response object
   */
  user?: UserResponse;
}

export interface ThreadResponse {
  /**
   * Active Participant Count
   */
  active_participant_count: number;
  /**
   * Channel CID
   */
  channel_cid: string;
  /**
   * Date/time of creation
   */
  created_at: TimestampNS;
  /**
   * Created By User ID
   */
  created_by_user_id: string;
  /**
   * Parent Message ID
   */
  parent_message_id: string;
  /**
   * Participant Count
   */
  participant_count: number;
  /**
   * Reply Count
   */
  reply_count: number;
  /**
   * Title
   */
  title: string;
  /**
   * Date/time of the last update
   */
  updated_at: TimestampNS;
  /**
   * Custom data for this object
   */
  custom: CustomThreadData;
  /**
   * Deleted At
   */
  deleted_at?: TimestampNS;
  /**
   * Last Message At
   */
  last_message_at?: TimestampNS;
  /**
   * Thread Participants
   */
  thread_participants?: Array<ThreadParticipant>;
  /**
   * Represents channel in chat
   */
  channel?: ChannelResponse;
  /**
   * User response object
   */
  created_by?: UserResponse;
  /**
   * Represents any chat message
   */
  parent_message?: MessageResponse;
}

export interface ThreadStateResponse {
  /**
   * Active Participant Count
   */
  active_participant_count: number;
  /**
   * Channel CID
   */
  channel_cid: string;
  /**
   * Date/time of creation
   */
  created_at: TimestampNS;
  /**
   * Created By User ID
   */
  created_by_user_id: string;
  /**
   * Parent Message ID
   */
  parent_message_id: string;
  /**
   * Participant Count
   */
  participant_count: number;
  /**
   * Reply Count
   */
  reply_count: number;
  /**
   * Title
   */
  title: string;
  /**
   * Date/time of the last update
   */
  updated_at: TimestampNS;
  latest_replies: Array<MessageResponse>;
  /**
   * Custom data for this object
   */
  custom: CustomThreadData;
  /**
   * Deleted At
   */
  deleted_at?: TimestampNS;
  /**
   * Last Message At
   */
  last_message_at?: TimestampNS;
  read?: Array<ReadStateResponse>;
  /**
   * Thread Participants
   */
  thread_participants?: Array<ThreadParticipant>;
  /**
   * Represents channel in chat
   */
  channel?: ChannelResponse;
  /**
   * User response object
   */
  created_by?: UserResponse;
  draft?: DraftResponse;
  /**
   * Represents any chat message
   */
  parent_message?: MessageResponse;
}

export interface ThreadUpdatedEvent {
  created_at: TimestampNS;
  custom: CustomEventData;
  type: string;
  channel_id?: string;
  channel_type?: string;
  cid?: string;
  received_at?: TimestampNS;
  thread?: ThreadResponse;
}

export interface Thresholds {
  explicit?: LabelThresholds;
  spam?: LabelThresholds;
  toxic?: LabelThresholds;
}

export interface TranscribeMessageResponse {
  /**
   * Duration of the request in milliseconds
   */
  duration: string;
  /**
   * Represents any chat message
   */
  message: MessageResponse;
}

export interface TranscriptLanguageResponse {
  /**
   * Language code, e.g. en
   */
  code: string;
}

export interface TranslateMessageRequest {
  /**
   * Language to translate message to
   */
  language:
    | 'af'
    | 'sq'
    | 'am'
    | 'ar'
    | 'az'
    | 'bn'
    | 'bs'
    | 'bg'
    | 'zh'
    | 'zh-TW'
    | 'hr'
    | 'cs'
    | 'da'
    | 'fa-AF'
    | 'nl'
    | 'en'
    | 'et'
    | 'fi'
    | 'fr'
    | 'fr-CA'
    | 'ka'
    | 'de'
    | 'el'
    | 'ha'
    | 'he'
    | 'hi'
    | 'hu'
    | 'id'
    | 'it'
    | 'ja'
    | 'ko'
    | 'lv'
    | 'ms'
    | 'no'
    | 'fa'
    | 'ps'
    | 'pl'
    | 'pt'
    | 'ro'
    | 'ru'
    | 'sr'
    | 'sk'
    | 'sl'
    | 'so'
    | 'es'
    | 'es-MX'
    | 'sw'
    | 'sv'
    | 'tl'
    | 'ta'
    | 'th'
    | 'tr'
    | 'uk'
    | 'ur'
    | 'vi'
    | 'lt'
    | 'ht';
}

export interface TranslateMessageResponse {
  /**
   * Duration of the request in milliseconds
   */
  duration: string;
  /**
   * Represents any chat message
   */
  message: MessageResponse;
}

export interface TruncateChannelRequest {
  /**
   * Permanently delete channel data (messages, reactions, etc.)
   */
  hard_delete?: boolean;
  /**
   * When `message` is set disables all push notifications for it
   */
  skip_push?: boolean;
  /**
   * Truncate channel data up to `truncated_at`. The system message (if provided) creation time is always greater than `truncated_at`
   */
  truncated_at?: Date | string;
  /**
   * List of member IDs to hide message history for. If empty, truncates the channel for all members
   */
  member_ids?: Array<string>;
  /**
   * Message data for creating or updating a message
   */
  message?: MessageRequest;
}

export interface TruncateChannelResponse {
  /**
   * Duration of the request in milliseconds
   */
  duration: string;
  /**
   * Represents channel in chat
   */
  channel?: ChannelResponse;
  /**
   * Represents any chat message
   */
  message?: MessageResponse;
}

export interface TypingIndicatorsResponse {
  enabled: boolean;
}

export interface TypingStartEvent {
  /**
   * Date/time of creation
   */
  created_at: TimestampNS;
  custom: CustomEventData;
  /**
   * The type of event: "typing.start" in this case
   */
  type: string;
  /**
   * The ID of the channel where the user started typing
   */
  channel_id?: string;
  /**
   * The type of the channel where the user started typing
   */
  channel_type?: string;
  /**
   * The CID of the channel where the user started typing
   */
  cid?: string;
  /**
   * The parent ID if the user started typing in a thread
   */
  parent_id?: string;
  received_at?: TimestampNS;
  member?: ChannelMemberPartialResponse;
  user?: UserResponseCommonFields;
}

export interface TypingStopEvent {
  /**
   * Date/time of creation
   */
  created_at: TimestampNS;
  custom: CustomEventData;
  /**
   * The type of event: "typing.stop" in this case
   */
  type: string;
  /**
   * The ID of the channel where the user stopped typing
   */
  channel_id?: string;
  /**
   * The type of the channel where the user stopped typing
   */
  channel_type?: string;
  /**
   * The CID of the channel where the user stopped typing
   */
  cid?: string;
  /**
   * The parent ID if the user stopped typing in a thread
   */
  parent_id?: string;
  received_at?: TimestampNS;
  member?: ChannelMemberPartialResponse;
  user?: UserResponseCommonFields;
}

export interface UnbanActionRequestPayload {
  /**
   * Channel CID for channel-specific unban
   */
  channel_cid?: string;
  /**
   * Reason for the appeal decision
   */
  decision_reason?: string;
  /**
   * Also remove the future channels ban for this user
   */
  remove_future_channels_ban?: boolean;
  /**
   * When lifting a shadow ban, also restore the messages the user sent during it. Runs asynchronously; ignored for a regular ban
   */
  restore_shadowed_messages?: boolean;
  /**
   * Optional: unban user directly without review item
   */
  target_user_id?: string;
}

export interface UnbanRequest {}

export interface UnbanResponse {
  duration: string;
}

export interface UnblockActionRequestPayload {
  /**
   * Reason for the appeal decision
   */
  decision_reason?: string;
}

export interface UnblockUsersRequest {
  blocked_user_id: string;
}

export interface UnblockUsersResponse {
  /**
   * Duration of the request in milliseconds
   */
  duration: string;
}

export interface UnmuteChannelRequest {
  /**
   * Duration of mute in milliseconds
   */
  expiration?: number;
  /**
   * Channel CIDs to mute (if multiple channels)
   */
  channel_cids?: Array<string>;
}

export interface UnmuteRequest {
  /**
   * User IDs to unmute
   */
  target_ids: Array<string>;
}

export interface UnmuteResponse {
  duration: string;
  /**
   * A list of users that can't be found. Common cause for this is deleted users
   */
  non_existing_users?: Array<string>;
}

export interface UnreadCountsChannel {
  /**
   * The channel CID (type:id).
   */
  channel_id: string;
  /**
   * Whether the channel counts as unread for the user: it has messages newer than the user's last read, or the user marked it unread without a message (soft_unread). It is true for soft-unread channels even though unread_count is 0. Large channels have no unread_count and only report this.
   */
  has_unread: boolean;
  /**
   * The date which the current user last read the channel.
   */
  last_read: TimestampNS;
  /**
   * The number of unread messages inside the channel.
   */
  unread_count: number;
  /**
   * True when the user marked the channel unread without a message. unread_count stays 0, and the channel adds 1 to total_unread_count; clients should key off has_unread and this field rather than unread_count > 0.
   */
  soft_unread?: boolean;
}

export interface UnreadCountsChannelType {
  /**
   * The number of unread channels of this channel type.
   */
  channel_count: number;
  /**
   * The channel type.
   */
  channel_type: string;
  /**
   * The number of unread messages of all the channels with this type.
   */
  unread_count: number;
}

export interface UnreadCountsThread {
  /**
   * The date which the current user last read the thread.
   */
  last_read: TimestampNS;
  /**
   * The id of the last reply which the current user read in the thread.
   */
  last_read_message_id: string;
  /**
   * The message id of the root of the thread.
   */
  parent_message_id: string;
  /**
   * The number of unread replies inside the thread.
   */
  unread_count: number;
}

export interface UpdateBlockListRequest {
  is_confusable_folding_enabled?: boolean;
  is_leet_check_enabled?: boolean;
  is_plural_check_enabled?: boolean;
  is_substring_matching_enabled?: boolean;
  team?: string;
  /**
   * For regex block lists, reject any rule that matches 50% or more of a built-in sample dataset as too broad
   */
  validate?: boolean;
  /**
   * List of words to block
   */
  words?: Array<string>;
}

export interface UpdateBlockListResponse {
  /**
   * Duration of the request in milliseconds
   */
  duration: string;
  /**
   * Block list contains restricted words
   */
  blocklist?: BlockListResponse;
}

export interface UpdateChannelPartialRequest {
  unset?: Array<string>;
  set?: Record<string, any>;
}

export interface UpdateChannelPartialResponse {
  /**
   * Duration of the request in milliseconds
   */
  duration: string;
  /**
   * List of updated members
   */
  members: Array<ChannelMemberResponse>;
  /**
   * Represents channel in chat
   */
  channel?: ChannelResponse;
}

export interface UpdateChannelRequest {
  /**
   * Set to `true` to accept the invite
   */
  accept_invite?: boolean;
  /**
   * Sets cool down period for the channel in seconds
   */
  cooldown?: number;
  /**
   * Set to `true` to hide channel's history when adding new members
   */
  hide_history?: boolean;
  /**
   * If set, hides channel's history before this time when adding new members. Takes precedence over `hide_history` when both are provided. Must be in RFC3339 format (e.g., "2024-01-01T10:00:00Z") and in the past.
   */
  hide_history_before?: Date | string;
  /**
   * Set to `true` to reject the invite
   */
  reject_invite?: boolean;
  /**
   * When `message` is set disables all push notifications for it
   */
  skip_push?: boolean;
  /**
   * List of filter tags to add to the channel
   */
  add_filter_tags?: Array<string>;
  /**
   * List of user IDs to add to the channel
   */
  add_members?: Array<ChannelMemberRequest>;
  /**
   * List of user IDs to invite to the channel
   */
  invites?: Array<ChannelMemberRequest>;
  /**
   * List of filter tags to remove from the channel
   */
  remove_filter_tags?: Array<string>;
  /**
   * List of user IDs to remove from the channel
   */
  remove_members?: Array<string>;
  data?: ChannelInputRequest;
  /**
   * Message data for creating or updating a message
   */
  message?: MessageRequest;
}

export interface UpdateChannelResponse {
  /**
   * Duration of the request in milliseconds
   */
  duration: string;
  /**
   * List of channel members
   */
  members: Array<ChannelMemberResponse>;
  /**
   * Represents channel in chat
   */
  channel?: ChannelResponse;
  /**
   * Represents any chat message
   */
  message?: MessageResponse;
}

export interface UpdateLiveLocationRequest {
  /**
   * Live location ID
   */
  message_id: string;
  /**
   * Time when the live location expires
   */
  end_at?: Date | string;
  /**
   * Latitude coordinate
   */
  latitude?: number;
  /**
   * Longitude coordinate
   */
  longitude?: number;
}

export interface UpdateMemberPartialRequest {
  unset?: Array<string>;
  set?: Record<string, any>;
}

export interface UpdateMemberPartialResponse {
  /**
   * Duration of the request in milliseconds
   */
  duration: string;
  channel_member?: ChannelMemberResponse;
}

export interface UpdateMessagePartialRequest {
  /**
   * Skip enriching the URL in the message
   */
  skip_enrich_url?: boolean;
  skip_push?: boolean;
  /**
   * Array of field names to unset
   */
  unset?: Array<string>;
  /**
   * Sets new field values
   */
  set?: Record<string, any>;
}

export interface UpdateMessagePartialResponse {
  /**
   * Duration of the request in milliseconds
   */
  duration: string;
  /**
   * Represents any chat message
   */
  message?: MessageResponse;
}

export interface UpdateMessageRequest {
  /**
   * Message data for creating or updating a message
   */
  message: MessageRequest;
  /**
   * Skip enrich URL
   */
  skip_enrich_url?: boolean;
  skip_push?: boolean;
}

export interface UpdateMessageResponse {
  /**
   * Duration of the request in milliseconds
   */
  duration: string;
  /**
   * Represents any chat message
   */
  message: MessageResponse;
}

export interface UpdatePollOptionRequest {
  /**
   * Option ID
   */
  id: string;
  /**
   * Option text
   */
  text: string;
  /**
   * Custom data for this object
   */
  custom?: CustomPollOptionData;
}

export interface UpdatePollPartialRequest {
  /**
   * Array of field names to unset
   */
  unset?: Array<string>;
  /**
   * Sets new field values
   */
  set?: Record<string, any>;
}

export interface UpdatePollRequest {
  /**
   * Poll ID
   */
  id: string;
  /**
   * Poll name
   */
  name: string;
  /**
   * Allow answers
   */
  allow_answers?: boolean;
  /**
   * Allow user suggested options
   */
  allow_user_suggested_options?: boolean;
  /**
   * Poll description
   */
  description?: string;
  /**
   * Enforce unique vote
   */
  enforce_unique_vote?: boolean;
  /**
   * Is closed
   */
  is_closed?: boolean;
  /**
   * Max votes allowed
   */
  max_votes_allowed?: number;
  /**
   * Voting visibility
   */
  voting_visibility?: VotingVisibility;
  /**
   * Poll options
   */
  options?: Array<PollOptionRequest>;
  /**
   * Custom data for this object
   */
  custom?: CustomPollData;
}

export interface UpdateQueueRequest {
  description?: string;
  name?: string;
  sort?: Array<Record<string, any>>;
  filters?: Record<string, any>;
}

export interface UpdateReminderRequest {
  expires_at?: Date | string;
  remind_at?: Date | string;
}

export interface UpdateReminderResponse {
  /**
   * Duration of the request in milliseconds
   */
  duration: string;
  reminder: ReminderResponseData;
}

export interface UpdateScheduledMessageRequest {
  /**
   * New send time (UTC). Must be in the future and at most the app's maximum lead time from now. Rounded up to the first whole minute that is at least 1 minute from now, never earlier than requested. Resending the stored time leaves it unchanged
   */
  scheduled_at?: Date | string;
  /**
   * Message data for creating or updating a message
   */
  message?: MessageRequest;
}

export interface UpdateScheduledMessageResponse {
  /**
   * Duration of the request in milliseconds
   */
  duration: string;
  /**
   * A message scheduled to be sent later
   */
  scheduled_message: ScheduledMessageResponse;
}

export interface UpdateThreadPartialRequest {
  /**
   * Array of field names to unset
   */
  unset?: Array<string>;
  /**
   * Sets new field values
   */
  set?: Record<string, any>;
}

export interface UpdateThreadPartialResponse {
  /**
   * Duration of the request in milliseconds
   */
  duration: string;
  thread: ThreadResponse;
}

export interface UpdateUserGroupRequest {
  /**
   * The new description for the group
   */
  description?: string;
  /**
   * The new name of the user group
   */
  name?: string;
  team_id?: string;
}

export interface UpdateUserGroupResponse {
  duration: string;
  user_group?: UserGroupResponse;
}

export interface UpdateUserPartialRequest {
  /**
   * User ID to update
   */
  id: string;
  unset?: Array<string>;
  set?: Record<string, any>;
}

export interface UpdateUsersPartialRequest {
  users: Array<UpdateUserPartialRequest>;
}

export interface UpdateUsersRequest {
  /**
   * Object containing users
   */
  users: Record<string, UserRequest>;
}

export interface UpdateUsersResponse {
  /**
   * Duration of the request in milliseconds
   */
  duration: string;
  /**
   * @deprecated
   * Deprecated: Always empty. Removing a user from a team no longer deletes their memberships in that team's channels, so there is no task to poll.
   */
  membership_deletion_task_id: string;
  /**
   * Object containing users
   */
  users: Record<string, FullUserResponse>;
}

export interface UploadChannelFileRequest {
  /**
   * file field
   */
  file?: string;
  user?: OnlyUserID;
}

export interface UploadChannelFileResponse {
  /**
   * Duration of the request in milliseconds
   */
  duration: string;
  /**
   * URL to the uploaded asset. Should be used to put to `asset_url` attachment field
   */
  file?: string;
  moderation_action?: string;
  /**
   * URL of the file thumbnail for supported file formats. Should be put to `thumb_url` attachment field
   */
  thumb_url?: string;
}

export interface UploadChannelRequest {
  file?: string;
  /**
   * field with JSON-encoded array of image size configurations
   */
  upload_sizes?: Array<ImageSize>;
  user?: OnlyUserID;
}

export interface UploadChannelResponse {
  /**
   * Duration of the request in milliseconds
   */
  duration: string;
  file?: string;
  moderation_action?: string;
  thumb_url?: string;
  /**
   * Array of image size configurations
   */
  upload_sizes?: Array<ImageSize>;
}

export interface UpsertActionConfigItem {
  action: string;
  entity_type: string;
  order: number;
  description?: string;
  icon?: string;
  id?: string;
  queue_type?: string;
  custom?: Record<string, any>;
}

export interface UpsertActionConfigRequest {
  /**
   * The action to perform (e.g. ban, delete_message, custom)
   */
  action: string;
  /**
   * Type of entity this action applies to (e.g. stream:chat:v1:message)
   */
  entity_type: string;
  /**
   * Display order in the dashboard (0–100, lower numbers shown first)
   */
  order: number;
  /**
   * Human-readable label for the dashboard button
   */
  description?: string;
  /**
   * Icon identifier for the dashboard button
   */
  icon?: string;
  /**
   * UUID of an existing action config to update; omit to create a new record
   */
  id?: string;
  /**
   * Queue this config belongs to; null means the default queue
   */
  queue_type?: string;
  /**
   * Action-specific parameters passed to the action handler
   */
  custom?: Record<string, any>;
}

export interface UpsertActionConfigResponse {
  duration: string;
  /**
   * Configuration for a moderation action
   */
  action_config?: ModerationActionConfigResponse;
}

export interface UpsertConfigRequest {
  /**
   * Unique identifier for the moderation configuration
   */
  key: string;
  /**
   * Whether moderation should be performed asynchronously
   */
  async?: boolean;
  /**
   * Team associated with the configuration
   */
  team?: string;
  ai_audio_config?: AIAudioConfigRequest;
  ai_image_config?: AIImageConfig;
  ai_text_config?: AITextConfig;
  ai_video_config?: AIVideoConfigRequest;
  /**
   * @deprecated
   */
  automod_platform_circumvention_config?: AutomodPlatformCircumventionConfig;
  /**
   * @deprecated
   */
  automod_semantic_filters_config?: AutomodSemanticFiltersConfig;
  /**
   * @deprecated
   */
  automod_toxicity_config?: AutomodToxicityConfig;
  aws_rekognition_config?: AIImageConfig;
  block_list_config?: BlockListConfig;
  bodyguard_config?: AITextConfig;
  engine?: ModerationEngineConfigRequest;
  flood_config?: FloodConfig;
  google_vision_config?: GoogleVisionConfig;
  intent_config?: IntentConfigRequest;
  llm_config?: LLMConfig;
  rule_builder_config?: RuleBuilderConfig;
  velocity_filter_config?: VelocityFilterConfig;
  video_call_rule_config?: VideoCallRuleConfig;
}

export interface UpsertConfigResponse {
  duration: string;
  config?: ConfigResponse;
}

export interface UpsertPushPreferencesRequest {
  /**
   * A list of push preferences for channels, calls, or the user.
   */
  preferences: Array<PushPreferenceInput>;
}

export interface UpsertPushPreferencesResponse {
  /**
   * Duration of the request in milliseconds
   */
  duration: string;
  /**
   * The channel specific push notification preferences, only returned for channels you've edited.
   */
  user_channel_preferences: Record<
    string,
    Record<string, ChannelPushPreferencesResponse>
  >;
  /**
   * The user preferences, always returned regardless if you edited it
   */
  user_preferences: Record<string, PushPreferencesResponse>;
}

export interface User {
  id: string;
  data?: Record<string, any>;
}

export interface UserBannedEvent {
  /**
   * Date/time of creation
   */
  created_at: TimestampNS;
  custom: CustomEventData;
  user: UserResponseCommonFields;
  /**
   * The type of event: "user.banned" in this case
   */
  type: string;
  /**
   * Whether the ban also applies to channels created later by the same creator. Without a channel, check user.banned to tell a global ban from a future-channels-only ban
   */
  ban_from_future_channels?: boolean;
  /**
   * The ID of the channel where the target user was banned
   */
  channel_id?: string;
  channel_member_count?: number;
  channel_message_count?: number;
  /**
   * The type of the channel where the target user was banned
   */
  channel_type?: string;
  /**
   * The CID of the channel where the target user was banned
   */
  cid?: string;
  /**
   * The expiration date of the ban
   */
  expiration?: TimestampNS;
  /**
   * The reason for the ban
   */
  reason?: string;
  received_at?: TimestampNS;
  /**
   * ID of the review queue item (flagged message) that triggered the ban, if the ban was applied from the moderation review queue
   */
  review_queue_item_id?: string;
  /**
   * Whether the user was shadow banned
   */
  shadow?: boolean;
  /**
   * The team of the channel where the target user was banned
   */
  team?: string;
  total_bans?: number;
  channel_custom?: CustomChannelData;
  created_by?: UserResponseCommonFields;
}

export interface UserChannelBanCountRuleParameters {
  banned_by?: string;
  threshold?: number;
  time_window?: string;
}

export interface UserChannelCountRuleParameters {
  threshold?: number;
  time_window?: string;
}

export interface UserClaimedEvent {
  /**
   * Date/time of creation
   */
  created_at: TimestampNS;
  claimed_by: UserResponseCommonFields;
  custom: CustomEventData;
  user: UserResponseCommonFields;
  /**
   * The type of event: "user.claimed" in this case
   */
  type: string;
  received_at?: TimestampNS;
}

export interface UserCreatedWithinParameters {
  max_age?: string;
}

export interface UserCustomPropertyParameters {
  expected_value?: any;
  operator?: string;
  property_key?: string;
}

export interface UserDeactivatedEvent {
  /**
   * Date/time of creation
   */
  created_at: TimestampNS;
  custom: CustomEventData;
  user: UserResponseCommonFields;
  /**
   * The type of event: "user.deactivated" in this case
   */
  type: string;
  received_at?: TimestampNS;
  created_by?: UserResponseCommonFields;
}

export interface UserDeletedEvent {
  /**
   * Date/time of creation
   */
  created_at: TimestampNS;
  /**
   * The type of deletion that was used for the user's conversations. One of: hard, soft, pruning, (empty string)
   */
  delete_conversation: string;
  /**
   * Whether the user's conversation channels were deleted
   */
  delete_conversation_channels: boolean;
  /**
   * The type of deletion that was used for the user's messages. One of: hard, soft, pruning, (empty string)
   */
  delete_messages: string;
  /**
   * The type of deletion that was used for the user. One of: hard, soft, pruning, (empty string)
   */
  delete_user: string;
  /**
   * Whether the user was hard deleted
   */
  hard_delete: boolean;
  /**
   * Whether the user's messages were marked as deleted
   */
  mark_messages_deleted: boolean;
  custom: CustomEventData;
  user: UserResponseCommonFields;
  /**
   * The type of event: "user.deleted" in this case
   */
  type: string;
  received_at?: TimestampNS;
}

export interface UserGroup {
  app_pk: number;
  created_at: TimestampNS;
  id: string;
  name: string;
  updated_at: TimestampNS;
  created_by?: string;
  description?: string;
  team_id?: string;
  members?: Array<UserGroupMember>;
}

export interface UserGroupCreatedEvent {
  /**
   * Date/time of creation
   */
  created_at: TimestampNS;
  custom: CustomEventData;
  /**
   * The type of event: "user_group.created" in this case
   */
  type: string;
  received_at?: TimestampNS;
  user?: UserResponseCommonFields;
  user_group?: UserGroup;
}

export interface UserGroupDeletedEvent {
  /**
   * Date/time of creation
   */
  created_at: TimestampNS;
  custom: CustomEventData;
  /**
   * The type of event: "user_group.deleted" in this case
   */
  type: string;
  received_at?: TimestampNS;
  user?: UserResponseCommonFields;
  user_group?: UserGroup;
}

export interface UserGroupMember {
  app_pk: number;
  created_at: TimestampNS;
  group_id: string;
  is_admin: boolean;
  user_id: string;
}

export interface UserGroupMemberAddedEvent {
  /**
   * Date/time of creation
   */
  created_at: TimestampNS;
  /**
   * The user IDs that were added
   */
  members: Array<string>;
  custom: CustomEventData;
  /**
   * The type of event: "user_group.member_added" in this case
   */
  type: string;
  received_at?: TimestampNS;
  user?: UserResponseCommonFields;
  user_group?: UserGroup;
}

export interface UserGroupMemberRemovedEvent {
  /**
   * Date/time of creation
   */
  created_at: TimestampNS;
  /**
   * The user IDs that were removed
   */
  members: Array<string>;
  custom: CustomEventData;
  /**
   * The type of event: "user_group.member_removed" in this case
   */
  type: string;
  received_at?: TimestampNS;
  user?: UserResponseCommonFields;
  user_group?: UserGroup;
}

export interface UserGroupResponse {
  created_at: TimestampNS;
  id: string;
  name: string;
  updated_at: TimestampNS;
  created_by?: string;
  description?: string;
  team_id?: string;
  members?: Array<UserGroupMember>;
}

export interface UserGroupUpdatedEvent {
  /**
   * Date/time of creation
   */
  created_at: TimestampNS;
  custom: CustomEventData;
  /**
   * The type of event: "user_group.updated" in this case
   */
  type: string;
  received_at?: TimestampNS;
  user?: UserResponseCommonFields;
  user_group?: UserGroup;
}

export interface UserIdenticalContentCountParameters {
  threshold?: number;
  time_window?: string;
}

export interface UserIdenticalImageCountParameters {
  match?: string;
  similarity_distance?: number;
  threshold?: number;
  time_window?: string;
}

export interface UserMessagesDeletedEvent {
  /**
   * Date/time of creation
   */
  created_at: TimestampNS;
  custom: CustomEventData;
  user: UserResponseCommonFields;
  /**
   * The type of event: "user.messages.deleted" in this case
   */
  type: string;
  /**
   * The ID of the channel where the target user's messages were deleted
   */
  channel_id?: string;
  channel_member_count?: number;
  channel_message_count?: number;
  /**
   * The type of the channel where the target user's messages were deleted
   */
  channel_type?: string;
  /**
   * The CID of the channel where the target user's messages were deleted
   */
  cid?: string;
  /**
   * Whether Messages were hard deleted
   */
  hard_delete?: boolean;
  received_at?: TimestampNS;
  /**
   * The team of the channel where the target user's messages were deleted
   */
  team?: string;
  channel_custom?: CustomChannelData;
}

export interface UserMuteResponse {
  created_at: TimestampNS;
  updated_at: TimestampNS;
  expires?: TimestampNS;
  /**
   * User response object
   */
  target?: UserResponse;
  /**
   * User response object
   */
  user?: UserResponse;
}

export interface UserMutedEvent {
  /**
   * Date/time of creation
   */
  created_at: TimestampNS;
  custom: CustomEventData;
  user: UserResponseCommonFields;
  /**
   * The type of event: "user.muted" in this case
   */
  type: string;
  received_at?: TimestampNS;
  /**
   * The target users that were muted
   */
  target_users?: Array<UserResponseCommonFields>;
  target_user?: UserResponseCommonFields;
}

export interface UserPresenceChangedEvent {
  /**
   * Date/time of creation
   */
  created_at: TimestampNS;
  custom: CustomEventData;
  user: UserResponseCommonFields;
  /**
   * The type of event: "user.presence.changed" in this case
   */
  type: string;
  received_at?: TimestampNS;
}

export interface UserReactionCountRuleParameters {
  count?: string;
  threshold?: number;
  time_window?: string;
}

export interface UserReactivatedEvent {
  /**
   * Date/time of creation
   */
  created_at: TimestampNS;
  custom: CustomEventData;
  user: UserResponseCommonFields;
  /**
   * The type of event: "user.reactivated" in this case
   */
  type: string;
  received_at?: TimestampNS;
  created_by?: UserResponseCommonFields;
}

export interface UserRequest {
  /**
   * User ID
   */
  id: string;
  /**
   * User's profile image URL
   */
  image?: string;
  invisible?: boolean;
  language?: string;
  /**
   * Optional name of user
   */
  name?: string;
  /**
   * Custom user data
   */
  custom?: CustomUserData;
  /**
   * The privacy settings of the user.
   */
  privacy_settings?: PrivacySettingsResponse;
}

export interface UserResponse {
  /**
   * Whether a user is banned or not
   */
  banned: boolean;
  /**
   * Date/time of creation
   */
  created_at: TimestampNS;
  /**
   * Unique user identifier
   */
  id: string;
  /**
   * Preferred language of a user
   */
  language: string;
  /**
   * Whether a user online or not
   */
  online: boolean;
  /**
   * Determines the set of user permissions
   */
  role: string;
  /**
   * Date/time of the last update
   */
  updated_at: TimestampNS;
  blocked_user_ids: Array<string>;
  /**
   * List of teams user is a part of
   */
  teams: Array<string>;
  /**
   * Custom data for this object
   */
  custom: CustomUserData;
  avg_response_time?: number;
  /**
   * Date of deactivation
   */
  deactivated_at?: TimestampNS;
  /**
   * Date/time of deletion
   */
  deleted_at?: TimestampNS;
  image?: string;
  /**
   * Date of last activity
   */
  last_active?: TimestampNS;
  /**
   * Optional name of user
   */
  name?: string;
  teams_role?: Record<string, string>;
}

export interface UserResponseCommonFields {
  banned: boolean;
  created_at: TimestampNS;
  id: string;
  language: string;
  online: boolean;
  role: string;
  updated_at: TimestampNS;
  blocked_user_ids: Array<string>;
  teams: Array<string>;
  custom: CustomUserData;
  avg_response_time?: number;
  deactivated_at?: TimestampNS;
  deleted_at?: TimestampNS;
  image?: string;
  last_active?: TimestampNS;
  name?: string;
  teams_role?: Record<string, string>;
}

export interface UserResponsePrivacyFields {
  banned: boolean;
  created_at: TimestampNS;
  id: string;
  language: string;
  online: boolean;
  role: string;
  updated_at: TimestampNS;
  blocked_user_ids: Array<string>;
  teams: Array<string>;
  custom: CustomUserData;
  avg_response_time?: number;
  deactivated_at?: TimestampNS;
  deleted_at?: TimestampNS;
  image?: string;
  invisible?: boolean;
  last_active?: TimestampNS;
  name?: string;
  /**
   * The privacy settings of the user.
   */
  privacy_settings?: PrivacySettingsResponse;
  teams_role?: Record<string, string>;
}

export interface UserRoleParameters {
  operator?: string;
  role?: string;
}

export interface UserRuleParameters {
  max_age?: string;
}

export interface UserUnbannedEvent {
  /**
   * Date/time of creation
   */
  created_at: TimestampNS;
  custom: CustomEventData;
  user: UserResponseCommonFields;
  /**
   * The type of event: "user.unbanned" in this case
   */
  type: string;
  /**
   * The ID of the channel where the target user was unbanned
   */
  channel_id?: string;
  channel_member_count?: number;
  channel_message_count?: number;
  /**
   * The type of the channel where the target user was unbanned
   */
  channel_type?: string;
  /**
   * The CID of the channel where the target user was unbanned
   */
  cid?: string;
  received_at?: TimestampNS;
  /**
   * Whether the target user was shadow unbanned
   */
  shadow?: boolean;
  /**
   * The team of the channel where the target user was unbanned
   */
  team?: string;
  channel_custom?: CustomChannelData;
  created_by?: UserResponseCommonFields;
}

export interface UserUpdatedEvent {
  /**
   * Date/time of creation
   */
  created_at: TimestampNS;
  custom: CustomEventData;
  user: UserResponsePrivacyFields;
  /**
   * The type of event: "user.updated" in this case
   */
  type: string;
  received_at?: TimestampNS;
}

export interface UserWatchingStartEvent {
  /**
   * Date/time of creation
   */
  created_at: TimestampNS;
  /**
   * The number of users watching the channel
   */
  watcher_count: number;
  custom: CustomEventData;
  user: UserResponseCommonFields;
  /**
   * The type of event: "user.watching.start" in this case
   */
  type: string;
  /**
   * The ID of the channel which the user started watching
   */
  channel_id?: string;
  /**
   * The type of the channel which the user started watching
   */
  channel_type?: string;
  /**
   * The CID of the channel which the user started watching
   */
  cid?: string;
  received_at?: TimestampNS;
}

export interface UserWatchingStopEvent {
  /**
   * Date/time of creation
   */
  created_at: TimestampNS;
  /**
   * The number of users watching the channel
   */
  watcher_count: number;
  custom: CustomEventData;
  user: UserResponseCommonFields;
  /**
   * The type of event: "user.watching.stop" in this case
   */
  type: string;
  /**
   * The ID of the channel which the user stopped watching
   */
  channel_id?: string;
  /**
   * The type of the channel which the user stopped watching
   */
  channel_type?: string;
  /**
   * The CID of the channel which the user stopped watching
   */
  cid?: string;
  received_at?: TimestampNS;
}

export interface VelocityFilterConfig {
  advanced_filters: boolean;
  cascading_actions: boolean;
  cids_per_user: number;
  enabled: boolean;
  first_message_only: boolean;
  rules: Array<VelocityFilterConfigRule>;
  async?: boolean;
}

export interface VelocityFilterConfigRule {
  action: 'flag' | 'shadow' | 'remove' | 'ban';
  ban_duration: number;
  cascading_action: 'flag' | 'shadow' | 'remove' | 'ban';
  cascading_threshold: number;
  check_message_context: boolean;
  fast_spam_threshold: number;
  fast_spam_ttl: number;
  ip_ban: boolean;
  probation_period: number;
  shadow_ban: boolean;
  slow_spam_threshold: number;
  slow_spam_ttl: number;
  url_only: boolean;
  slow_spam_ban_duration?: number;
}

export interface VideoCallRuleConfig {
  flag_all_labels: boolean;
  flagged_labels: Array<string>;
  rules: Array<HarmConfig>;
}

export interface VideoContentParameters {
  label_operator?: string;
  harm_labels?: Array<string>;
}

export interface VideoRuleParameters {
  threshold?: number;
  time_window?: string;
  harm_labels?: Array<string>;
}

export interface VoteData {
  answer_text?: string;
  option_id?: string;
}

export type VotingVisibility = 'anonymous' | 'public';

export interface WSAuthMessage {
  /**
   * JWT token for authentication
   */
  token: string;
  user_details: ConnectUserDetailsRequest;
  /**
   * Realtime event protocol version. 3 omits channel.members from channel.updated, member.*, notification.message_new and notification.added_to_channel of channels with more than 100 members and sets members_included:false. Values above the newest supported version negotiate down to it.
   */
  event_protocol?: number;
  /**
   * Channel-member custom keys to project onto message.member for messages this connection receives (opt-in; capped, off by default).
   */
  member_custom_include?: Array<string>;
  /**
   * List of products to subscribe to. One of: chat, video, feeds
   */
  products?: Array<string>;
}

export type WSClientEvent =
  | ({ type: '*' } & CustomEvent)
  | ({ type: 'ai_indicator.clear' } & AIIndicatorClearEvent)
  | ({ type: 'ai_indicator.stop' } & AIIndicatorStopEvent)
  | ({ type: 'ai_indicator.update' } & AIIndicatorUpdateEvent)
  | ({ type: 'app.updated' } & AppUpdatedEvent)
  | ({ type: 'channel.created' } & ChannelCreatedEvent)
  | ({ type: 'channel.deleted' } & ChannelDeletedEvent)
  | ({ type: 'channel.forked' } & ChannelForkedEvent)
  | ({ type: 'channel.frozen' } & ChannelFrozenEvent)
  | ({ type: 'channel.hidden' } & ChannelHiddenEvent)
  | ({ type: 'channel.kicked' } & ChannelKickedEvent)
  | ({ type: 'channel.max_streak_changed' } & MaxStreakChangedEvent)
  | ({ type: 'channel.rewound' } & ChannelRewoundEvent)
  | ({ type: 'channel.truncated' } & ChannelTruncatedEvent)
  | ({ type: 'channel.unfrozen' } & ChannelUnFrozenEvent)
  | ({ type: 'channel.updated' } & ChannelUpdatedEvent)
  | ({ type: 'channel.visible' } & ChannelVisibleEvent)
  | ({ type: 'draft.deleted' } & DraftDeletedEvent)
  | ({ type: 'draft.updated' } & DraftUpdatedEvent)
  | ({ type: 'health.check' } & HealthCheckEvent)
  | ({ type: 'member.added' } & MemberAddedEvent)
  | ({ type: 'member.removed' } & MemberRemovedEvent)
  | ({ type: 'member.updated' } & MemberUpdatedEvent)
  | ({ type: 'message.deleted' } & MessageDeletedEvent)
  | ({ type: 'message.delivered' } & MessageDeliveredEvent)
  | ({ type: 'message.mark_added' } & MessageMarkAddedEvent)
  | ({ type: 'message.new' } & MessageNewEvent)
  | ({ type: 'message.pending' } & PendingMessageEvent)
  | ({ type: 'message.read' } & MessageReadEvent)
  | ({ type: 'message.undeleted' } & MessageUndeletedEvent)
  | ({ type: 'message.updated' } & MessageUpdatedEvent)
  | ({ type: 'moderation.custom_action' } & ModerationCustomActionEvent)
  | ({ type: 'moderation.flagged' } & ModerationFlaggedEvent)
  | ({ type: 'moderation.mark_reviewed' } & ModerationMarkReviewedEvent)
  | ({ type: 'notification.added_to_channel' } & NotificationAddedToChannelEvent)
  | ({ type: 'notification.channel_deleted' } & NotificationChannelDeletedEvent)
  | ({
      type: 'notification.channel_mutes_updated';
    } & NotificationChannelMutesUpdatedEvent)
  | ({
      type: 'notification.channel_partial_updated';
    } & NotificationChannelPartialUpdatedEvent)
  | ({ type: 'notification.channel_rewound' } & NotificationChannelRewoundEvent)
  | ({ type: 'notification.channel_truncated' } & NotificationChannelTruncatedEvent)
  | ({ type: 'notification.invite_accepted' } & NotificationInviteAcceptedEvent)
  | ({ type: 'notification.invite_rejected' } & NotificationInviteRejectedEvent)
  | ({ type: 'notification.invited' } & NotificationInvitedEvent)
  | ({ type: 'notification.mark_read' } & NotificationMarkReadEvent)
  | ({ type: 'notification.mark_unread' } & NotificationMarkUnreadEvent)
  | ({ type: 'notification.message_new' } & NotificationNewMessageEvent)
  | ({ type: 'notification.mutes_updated' } & NotificationMutesUpdatedEvent)
  | ({ type: 'notification.reminder_due' } & ReminderNotificationEvent)
  | ({ type: 'notification.removed_from_channel' } & NotificationRemovedFromChannelEvent)
  | ({ type: 'notification.soft_unread_cleared' } & NotificationSoftUnreadClearedEvent)
  | ({ type: 'notification.thread_message_new' } & NotificationThreadMessageNewEvent)
  | ({ type: 'poll.closed' } & PollClosedEvent)
  | ({ type: 'poll.deleted' } & PollDeletedEvent)
  | ({ type: 'poll.updated' } & PollUpdatedEvent)
  | ({ type: 'poll.vote_casted' } & PollVoteCastedEvent)
  | ({ type: 'poll.vote_changed' } & PollVoteChangedEvent)
  | ({ type: 'poll.vote_removed' } & PollVoteRemovedEvent)
  | ({ type: 'reaction.deleted' } & ReactionDeletedEvent)
  | ({ type: 'reaction.new' } & ReactionNewEvent)
  | ({ type: 'reaction.updated' } & ReactionUpdatedEvent)
  | ({ type: 'reminder.created' } & ReminderCreatedEvent)
  | ({ type: 'reminder.deleted' } & ReminderDeletedEvent)
  | ({ type: 'reminder.updated' } & ReminderUpdatedEvent)
  | ({ type: 'scheduled_message.created' } & ScheduledMessageCreatedEvent)
  | ({ type: 'scheduled_message.deleted' } & ScheduledMessageDeletedEvent)
  | ({ type: 'scheduled_message.failed' } & ScheduledMessageFailedEvent)
  | ({ type: 'scheduled_message.sent' } & ScheduledMessageSentEvent)
  | ({ type: 'scheduled_message.updated' } & ScheduledMessageUpdatedEvent)
  | ({ type: 'thread.updated' } & ThreadUpdatedEvent)
  | ({ type: 'typing.start' } & TypingStartEvent)
  | ({ type: 'typing.stop' } & TypingStopEvent)
  | ({ type: 'user.banned' } & UserBannedEvent)
  | ({ type: 'user.claimed' } & UserClaimedEvent)
  | ({ type: 'user.deactivated' } & UserDeactivatedEvent)
  | ({ type: 'user.deleted' } & UserDeletedEvent)
  | ({ type: 'user.messages.deleted' } & UserMessagesDeletedEvent)
  | ({ type: 'user.muted' } & UserMutedEvent)
  | ({ type: 'user.presence.changed' } & UserPresenceChangedEvent)
  | ({ type: 'user.reactivated' } & UserReactivatedEvent)
  | ({ type: 'user.unbanned' } & UserUnbannedEvent)
  | ({ type: 'user.updated' } & UserUpdatedEvent)
  | ({ type: 'user.watching.start' } & UserWatchingStartEvent)
  | ({ type: 'user.watching.stop' } & UserWatchingStopEvent)
  | ({ type: 'user_group.created' } & UserGroupCreatedEvent)
  | ({ type: 'user_group.deleted' } & UserGroupDeletedEvent)
  | ({ type: 'user_group.member_added' } & UserGroupMemberAddedEvent)
  | ({ type: 'user_group.member_removed' } & UserGroupMemberRemovedEvent)
  | ({ type: 'user_group.updated' } & UserGroupUpdatedEvent);

export type WSEvent =
  | ({ type: '*' } & CustomEvent)
  | ({ type: 'ai_indicator.clear' } & AIIndicatorClearEvent)
  | ({ type: 'ai_indicator.stop' } & AIIndicatorStopEvent)
  | ({ type: 'ai_indicator.update' } & AIIndicatorUpdateEvent)
  | ({ type: 'app.updated' } & AppUpdatedEvent)
  | ({ type: 'channel.created' } & ChannelCreatedEvent)
  | ({ type: 'channel.deleted' } & ChannelDeletedEvent)
  | ({ type: 'channel.forked' } & ChannelForkedEvent)
  | ({ type: 'channel.frozen' } & ChannelFrozenEvent)
  | ({ type: 'channel.hidden' } & ChannelHiddenEvent)
  | ({ type: 'channel.kicked' } & ChannelKickedEvent)
  | ({ type: 'channel.max_streak_changed' } & MaxStreakChangedEvent)
  | ({ type: 'channel.rewound' } & ChannelRewoundEvent)
  | ({ type: 'channel.truncated' } & ChannelTruncatedEvent)
  | ({ type: 'channel.unfrozen' } & ChannelUnFrozenEvent)
  | ({ type: 'channel.updated' } & ChannelUpdatedEvent)
  | ({ type: 'channel.visible' } & ChannelVisibleEvent)
  | ({ type: 'connection.error' } & ConnectionErrorEvent)
  | ({ type: 'connection.ok' } & ConnectedEvent)
  | ({ type: 'draft.deleted' } & DraftDeletedEvent)
  | ({ type: 'draft.updated' } & DraftUpdatedEvent)
  | ({ type: 'health.check' } & HealthCheckEvent)
  | ({ type: 'member.added' } & MemberAddedEvent)
  | ({ type: 'member.removed' } & MemberRemovedEvent)
  | ({ type: 'member.updated' } & MemberUpdatedEvent)
  | ({ type: 'message.deleted' } & MessageDeletedEvent)
  | ({ type: 'message.delivered' } & MessageDeliveredEvent)
  | ({ type: 'message.mark_added' } & MessageMarkAddedEvent)
  | ({ type: 'message.new' } & MessageNewEvent)
  | ({ type: 'message.pending' } & PendingMessageEvent)
  | ({ type: 'message.read' } & MessageReadEvent)
  | ({ type: 'message.undeleted' } & MessageUndeletedEvent)
  | ({ type: 'message.updated' } & MessageUpdatedEvent)
  | ({ type: 'moderation.custom_action' } & ModerationCustomActionEvent)
  | ({ type: 'moderation.flagged' } & ModerationFlaggedEvent)
  | ({ type: 'moderation.mark_reviewed' } & ModerationMarkReviewedEvent)
  | ({ type: 'notification.added_to_channel' } & NotificationAddedToChannelEvent)
  | ({ type: 'notification.channel_deleted' } & NotificationChannelDeletedEvent)
  | ({
      type: 'notification.channel_mutes_updated';
    } & NotificationChannelMutesUpdatedEvent)
  | ({
      type: 'notification.channel_partial_updated';
    } & NotificationChannelPartialUpdatedEvent)
  | ({ type: 'notification.channel_rewound' } & NotificationChannelRewoundEvent)
  | ({ type: 'notification.channel_truncated' } & NotificationChannelTruncatedEvent)
  | ({ type: 'notification.invite_accepted' } & NotificationInviteAcceptedEvent)
  | ({ type: 'notification.invite_rejected' } & NotificationInviteRejectedEvent)
  | ({ type: 'notification.invited' } & NotificationInvitedEvent)
  | ({ type: 'notification.mark_read' } & NotificationMarkReadEvent)
  | ({ type: 'notification.mark_unread' } & NotificationMarkUnreadEvent)
  | ({ type: 'notification.message_new' } & NotificationNewMessageEvent)
  | ({ type: 'notification.mutes_updated' } & NotificationMutesUpdatedEvent)
  | ({ type: 'notification.reminder_due' } & ReminderNotificationEvent)
  | ({ type: 'notification.removed_from_channel' } & NotificationRemovedFromChannelEvent)
  | ({ type: 'notification.soft_unread_cleared' } & NotificationSoftUnreadClearedEvent)
  | ({ type: 'notification.thread_message_new' } & NotificationThreadMessageNewEvent)
  | ({ type: 'poll.closed' } & PollClosedEvent)
  | ({ type: 'poll.deleted' } & PollDeletedEvent)
  | ({ type: 'poll.updated' } & PollUpdatedEvent)
  | ({ type: 'poll.vote_casted' } & PollVoteCastedEvent)
  | ({ type: 'poll.vote_changed' } & PollVoteChangedEvent)
  | ({ type: 'poll.vote_removed' } & PollVoteRemovedEvent)
  | ({ type: 'reaction.deleted' } & ReactionDeletedEvent)
  | ({ type: 'reaction.new' } & ReactionNewEvent)
  | ({ type: 'reaction.updated' } & ReactionUpdatedEvent)
  | ({ type: 'reminder.created' } & ReminderCreatedEvent)
  | ({ type: 'reminder.deleted' } & ReminderDeletedEvent)
  | ({ type: 'reminder.updated' } & ReminderUpdatedEvent)
  | ({ type: 'scheduled_message.created' } & ScheduledMessageCreatedEvent)
  | ({ type: 'scheduled_message.deleted' } & ScheduledMessageDeletedEvent)
  | ({ type: 'scheduled_message.failed' } & ScheduledMessageFailedEvent)
  | ({ type: 'scheduled_message.sent' } & ScheduledMessageSentEvent)
  | ({ type: 'scheduled_message.updated' } & ScheduledMessageUpdatedEvent)
  | ({ type: 'thread.updated' } & ThreadUpdatedEvent)
  | ({ type: 'typing.start' } & TypingStartEvent)
  | ({ type: 'typing.stop' } & TypingStopEvent)
  | ({ type: 'user.banned' } & UserBannedEvent)
  | ({ type: 'user.claimed' } & UserClaimedEvent)
  | ({ type: 'user.deactivated' } & UserDeactivatedEvent)
  | ({ type: 'user.deleted' } & UserDeletedEvent)
  | ({ type: 'user.messages.deleted' } & UserMessagesDeletedEvent)
  | ({ type: 'user.muted' } & UserMutedEvent)
  | ({ type: 'user.presence.changed' } & UserPresenceChangedEvent)
  | ({ type: 'user.reactivated' } & UserReactivatedEvent)
  | ({ type: 'user.unbanned' } & UserUnbannedEvent)
  | ({ type: 'user.updated' } & UserUpdatedEvent)
  | ({ type: 'user.watching.start' } & UserWatchingStartEvent)
  | ({ type: 'user.watching.stop' } & UserWatchingStopEvent)
  | ({ type: 'user_group.created' } & UserGroupCreatedEvent)
  | ({ type: 'user_group.deleted' } & UserGroupDeletedEvent)
  | ({ type: 'user_group.member_added' } & UserGroupMemberAddedEvent)
  | ({ type: 'user_group.member_removed' } & UserGroupMemberRemovedEvent)
  | ({ type: 'user_group.updated' } & UserGroupUpdatedEvent);

export interface WrappedUnreadCountsResponse {
  /**
   * Duration of the request in milliseconds
   */
  duration: string;
  /**
   * The total number of unread messages.
   */
  total_unread_count: number;
  /**
   * The total number of unread threads.
   */
  total_unread_threads_count: number;
  /**
   * The unread information per channel type.
   */
  channel_type: Array<UnreadCountsChannelType>;
  /**
   * The unread information per channel.
   */
  channels: Array<UnreadCountsChannel>;
  /**
   * The unread information per thread.
   */
  threads: Array<UnreadCountsThread>;
  /**
   * The total number of unread messages grouped by team.
   */
  total_unread_count_by_team?: Record<string, number>;
}
