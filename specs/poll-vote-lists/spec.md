# Poll vote lists

Sources: [REACT-1295](https://linear.app/stream/issue/REACT-1295), [stream-chat-react PR 3536](https://github.com/GetStream/stream-chat-react/pull/3536) (review comment on `useCursorPaginator.ts`: "Could we solve the pagination for polls in the LLC instead?").

The poll's comments list and an option's voters list are paginated and kept up to date by each UI SDK on its own: stream-chat-react (`useCursorPaginator`, `useManagePollVotesRealtime`) and stream-chat-react-native (`usePollAnswersPagination`, `usePollOptionVotesPagination`) each keep a cursor, a page list, dedupe by vote id and a `client.on` listener for the three vote events. Both read `poll.queryAnswers` / `poll.queryOptionVotes`, which return one page and keep nothing. The two copies have drifted: React sorts comments by `created_at`, React Native by `updated_at`; React listed comments of other polls and kept moved votes until REACT-1295.

## Design

1. Parents: `Poll` creates the lists and keeps the registered ones up to date. A poll's comments and voters exist only for that poll, are routed to it by `PollManager`, and live no longer than the poll.
2. API: `client.queryPollVotes` (`src/gen/chat/ChatApi.ts`), with `filter`, `sort`, `limit`, `next`, `prev`; responses carry `votes`, `next`, `prev`. The server returns `prev` on every page after the first and leaves out `next` only on the last one. The lists load tailward only, sending `next`, and ignore `prev`: the head of a list is its first page, and newer votes reach it through events.
3. Lists: one `PollVotesPaginator` per list, defined by its filter and sort. The comments (`poll.createAnswersPaginator()`): filter `{ ...filter, is_answer: true }`, the latest written or edited first (`updated_at` descending). One option's voters (`poll.createOptionVotesPaginator()`): filter `filter`, which names `option_id`, newest first (`created_at` descending). A given `sort` breaks ties after that default order; it does not replace it. A UI can show several lists of one poll at once (two options, or the same option with other filters), so each list is its own paginator. Views: none.
4. Config: none. Filter, sort and page size are given when the list is created and do not change; other ones make another list.
5. Paginator: `PollVotesPaginator`, extends `BasePaginator<PollVoteResponseData, QueryPollVotesRequest>`, with `getNextQueryShape`, `buildMatchFilters` (the query filter with the list's own `poll_id`, so a list registered on another poll takes none of that poll's votes), `fetchQueryResponse` (tailward only: the response's `prev` is not read and `next` is sent for every page after the first; before the first page a headward call loads the first page, after it a headward call sends no request), `extractQueryPage`, and a `makeComparator` sort whose `id` tiebreaker is descending, as the server breaks ties. Votes added or moved between page loads do not shift the next page's cursor. Comments are matched by `answer_text`, as `isVoteAnswer` does, through a filter resolver for `is_answer`. Without a `pageSize` the query sends no `limit`, so the server's default page size applies, as the UI SDKs' queries did; with one, every page sends it. A `limit` is sent only when a `pageSize` was given at creation; it is then the paginator's current `pageSize`. Live votes follow `BasePaginator`: the last write wins, so an event that arrives while a page loads can be overwritten by that page's copy of the vote until the next reload, as in every other list (messages, channels, threads, reminders). `newItemsAnchorBySortPosition: true`, since a moved vote keeps its `created_at` and its place does not follow arrival: in an empty, complete list every live vote is listed in sort order.
6. Paginators: created by `poll.createAnswersPaginator()` and `poll.createOptionVotesPaginator()`, registered with `poll.registerVotesPaginator()`, which returns the function that unregisters them. The lists the UI shows are chosen by the UI (step 7's case), and kept in a `Set` on the poll for as long as they are shown, so an unshown list neither receives events nor stays referenced. Nothing fills them besides their own queries: a poll's responses carry only `latest_answers` and `latest_votes_by_option`, which are not pages of these lists.
7. Manager: none. The registry is the `Set` on `Poll` (step 6).
8. Store: none. Votes have no other holder; each paginator keeps its own item index.
9. Events: `poll.vote_casted`, `poll.vote_changed` → `ingestItem` on every registered list; `poll.vote_removed` → `removeItem`. Route: `PollManager` → `Poll.handleVoteCasted` / `handleVoteChanged` / `handleVoteRemoved`, which already drop other polls' events. Each list decides membership by its filter, so a vote moved to another option leaves that option's list and joins the other's, and a comment is never listed with the votes. An edited comment moves to the top, where a reload puts it too.
10. Optimistic updates: none. Own votes reach the lists through their events, as before.
11. Offline: none.
12. Recovery: none, as today. `PollManager` has no reconnect route (`llc-services`, "Parent lifecycles"); a list refreshes when the UI reloads it. Gap kept from master.
13. Composer: none.

Errors: a failed query is recorded in `state.lastQueryError` by `BasePaginator`; the UI retries with `reload()`.
Existing code paths affected: `Poll.handleVoteCasted`, `handleVoteChanged`, `handleVoteRemoved` also update the registered lists. `poll.state`, `queryAnswers` and `queryOptionVotes` are unchanged.
Neighbouring features: `Poll.handleUserUpdated` updates the voter copies in `poll.state` but not in the lists (gap; the UI SDKs do not update them today either).
New concepts inside existing services: the create and register methods on `Poll`.
New services: `PollVotesPaginator`: no paginator lists poll votes.
Open decisions and gaps:

- Comment order: `updated_at` descending, as React Native queries it and as React showed edits live. React's comments query used `created_at`, so a reload put an edited comment back in its old place.
- Reconnect and logout: the lists keep their items until reloaded, and `PollManager` is not reset on `disconnectUser`.
- A renamed voter keeps the old name in the lists until a reload.
- Known base-class gap: an item that stops matching keeps a stale item-index entry (`llc-feature-design`, worked example); it is not shown.
- Known base-class gap: a vote that sorts below the loaded tail waits in the logical tail, and `BasePaginator` leaves it there, unlisted, once the last page completes the list (any list). A stacked PR fixes it in `BasePaginator`.
- `BasePaginator.hasLoadedPage` and `isInitialized` are `true` after a failed first page (a `null` page is placed and records the query shape), which contradicts their JSDoc. Pre-existing; a live vote after a failed first page is listed in place of the error, as in other lists.
- Known base-class gap: a `silent` query does not block a second query with the same cursor, so `toTail({ silent: true })` and a `toTail()` started while it runs send two requests for one page (`BasePaginator`, any list).
