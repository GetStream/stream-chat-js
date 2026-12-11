import type { ChannelStateResponseFields, TimestampNS } from '../gen/models';

/**
 * The cutoff of the user's cleared history in a channel response: hiding a channel with
 * `clear_history` (or a history policy) hides from this user every message created at or before it.
 * The response's own messages already respect it, but messages held from before the clear (in memory
 * or in the offline DB) do not, so they are dropped on the same boundary.
 *
 * The server sends it next to the channel, in both the channel query and each channel of the channel
 * list query. The channel's own `hide_messages_before` is read as a fallback.
 */
export const getHiddenMessagesCutoff = (
  state: Pick<ChannelStateResponseFields, 'channel' | 'hide_messages_before'>,
): TimestampNS | undefined =>
  state.hide_messages_before ?? state.channel?.hide_messages_before;
