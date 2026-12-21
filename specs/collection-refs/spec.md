# Collection references on messages

Tickets: [RN-599](https://linear.app/stream/issue/RN-599/collection-references-on-messages) (React Native), [REACT-1716](https://linear.app/stream/issue/REACT-1716/collection-references-on-messages) (React). Docs: [Collection references](https://getstream.io/chat/docs/node/collection-references/).

## Summary

A message can reference shared objects stored on Stream's side, called **collections** (a stock, a movie, a
restaurant, a product). The message stores only the references. Whenever the server returns the message, it
attaches the current data of every collection the message references, so an app renders rich content with no
extra request, and a change to a collection shows on every message that references it.

This is the Feeds collections feature, made available to Chat messages.

## Concepts

- **Collection:** an object with a `name` (its kind, such as `movies`), an `id` unique within that name, and
  free-form custom data (any JSON, up to 10 KB). Stream does not impose a schema on the custom data.
- **Reference:** a string `name:id` (for example `movies:dune`) that points at one collection.
- **Resolved collection:** the collection's current data, as the server attaches it to a message it returns,
  together with a status: found, or not found (deleted, never created, or owned by a user rather than the app).

## Who does what

| Actor                    | Collections                                         | References on a message                       | Resolved data                    |
| ------------------------ | --------------------------------------------------- | --------------------------------------------- | -------------------------------- |
| The integrator's backend | Creates, updates and deletes them, server side only | Can set them like any message field           | Reads them on every message read |
| The message author       | Cannot create or change them                        | Adds and removes them when sending or editing | Reads them                       |
| Other members            | Cannot create or change them                        | Cannot change them                            | Read them on every message read  |

## Rules and limits

- A message holds at most 10 references, with no duplicates; their order is the order in which the UI shows
  them.
- Only collections owned by the app resolve. A collection owned by a user always reads as not found.
- Sending a message with a reference to a collection that does not exist is rejected, and so is an edit that
  adds one. References an edit keeps are not checked again.
- Collections are per app: an app that runs Chat and Feeds as separate Stream apps keeps a copy in each.
- The resolved data is always the collection's current data at the moment of the read. Changing a collection
  once changes it on every message that references it, including forwarded copies and quoted messages.
- A deleted collection can be created again under the same id with an upsert. Messages that reference it
  resolve again on their next read.
- A collection's `updated_at` tells which of two copies is newer. It can change without the data changing (a
  sync that rewrites every collection bumps it), so it does not say that the content changed.
- There is no real-time event when a collection changes. Clients see the change on their next load of the
  message (opening the channel again, pagination, reconnect).

## Required behaviour in the SDKs

### Sending

1. A user can attach references to a new message, a thread reply and a reply that quotes another message.
2. References alone make a message sendable: a message can carry references and no text or other content.
3. Right after sending, before the server answers, the message shows every reference it carries in a pending
   state. When the server answers, each one shows its resolved data.
4. A send the server rejects because of a reference leaves the message failed, like any rejected send, and
   its references show as unavailable rather than pending.

### Editing

1. Editing a message starts from the references it already has; the user can add and remove them.
2. References the edit keeps keep showing their data while the edit is in flight. Added ones show as pending
   until the server answers.
3. Removing every reference in an edit removes them all: the edit sends an empty list.
4. Editing never sends the resolved data back to the server; only the references are sent.

### Drafts and scheduled messages

1. A draft keeps its references, and restoring the draft restores them. A draft that holds only references
   is kept; removing its last reference deletes the draft.
2. A scheduled message keeps its references, and editing it starts from them. The server does not return
   resolved data for scheduled messages, so a scheduled message shows its references without data until it
   is sent. Its references read as unavailable; the UI shows them as unresolved, not as an error, since no
   retry resolves them before the message is sent.

### Reading and display

1. Every message that carries references exposes, in reference order, each reference with one of four states:
   - **Resolved:** the server returned the collection's data.
   - **Not found:** the collection does not exist, was deleted, or is not owned by the app.
   - **Pending:** the reference was just added on this device and the server has not answered yet.
   - **Unavailable:** the server could not look the collections up for this copy, or the request that added
     the reference failed. A later load or a retry can resolve it.
2. A quoted message shows its own references and their data.
3. Messages anywhere a message appears (channel, thread, pinned messages, search results) carry their
   references and resolved data.
4. When a load brings changed collection data for a message that itself did not change, the message must
   redraw with the new data.
5. The SDKs do not ship a built-in collection card: the custom data has no schema, so the integrator decides
   how a collection looks. The SDKs provide the references, the data and the state of each, and let the
   integrator render them in the message.
6. Choosing references (a picker, a `$` autocomplete) is left to the integrator. Chat has no API to list or
   search collections, so the integrator's app supplies the choices.

### Offline (React Native only)

1. Messages restored from the offline storage show their references and the last known data, quoted messages
   included.
2. A collection referenced by several stored messages shows its newest known data on all of them, even when
   only one of them was loaded since the collection changed.
3. An older copy of a collection never replaces newer stored data (for example, the copy carried by an edit
   made from data already on screen).
4. A collection that is deleted shows as not found from then on, and its old data is dropped.
5. A message sent or edited offline keeps its references while it waits. When it goes out, the server
   resolves them. References whose data is already known on the device show it while the message waits.
6. Drafts saved offline keep their references across an app restart.

## Out of scope

- **Real-time collection updates.** There is no event today. If one is added, open messages should update
  without a reload; this needs its own design.
- **Listing or searching collections from a client.** Not part of the Chat API. Collections are listed and
  searched with the collections query API ([Query Collections](https://getstream.io/activity-feeds/docs/javascript/collections/#query-collections)),
  which the Chat SDKs do not wrap.
- **Forwarding.** There is no forward on the server; a forward is a new message that copies the original's
  references.
- **Offline storage in React.** React has no offline storage; everything above except the Offline section
  applies.

## Testing

- Collections are created server side with the collections API (`PUT /api/v2/feeds/collections`), owned by the
  app (no `user_id`), before any message references them.
- Main scenarios: send with references, receive another member's message with references, quote, thread
  reply, edit (add, remove, remove all), draft, scheduled message, a collection changed or deleted on the
  server followed by a reload, a send rejected for a missing collection, and, on React Native, all of the
  above offline and across an app restart.
