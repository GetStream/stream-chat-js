# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Companion docs that apply to all agents: `AGENTS.md` (general agent rules) and `CONTRIBUTING.md`. This file captures what is specific or non-obvious to Claude Code on top of those.

## Public repository

This repository is public. Every commit, and every pull request, even a closed one, can be read by anyone, and removing content once it was pushed needs GitHub Support. Never add details of Stream's private backend or internal tooling, in code, docs, scripts, agent instructions or skills:

- database names, schemas, tables and columns;
- service names, ports, topology and internal hostnames;
- names, paths and layout of private repositories, and their binaries and flags;
- internal environment variables, feature flags, test profiles and credentials;
- logs, configs or command output from those systems.

The public API, as the SDK uses it, is fine. Tooling and agent skills that need backend internals, such as running the backend locally, belong in a private repository. If a change needs such details, stop and ask instead of committing them. The few references that already exist, such as the backend checkout the OpenAPI generator uses (see "The generated API layer"), stay as they are: don't add detail to them.

## Toolchain

- Node version is pinned in `.nvmrc` (use `nvm use`). `engines.node` requires `>=22.18.0` — the release that unflagged type stripping, which the `.mts` build scripts need. Node 22.12 is a different milestone (`require(esm)`) and is **not** enough to run them.
- Package manager is **Yarn 4 (Berry)**, version pinned via `packageManager` in `package.json` and `yarnPath` in `.yarnrc.yml` (binary committed under `.yarn/releases/`). Any globally installed `yarn` launcher delegates to it. No Corepack setup needed.
- `.yarnrc.yml` enables hardening: `enableHardenedMode: true`, `enableScripts: false`, `npmMinimalAgeGate: 3d`. Lifecycle scripts are blocked by default — only packages allowlisted in `package.json#dependenciesMeta` (currently `esbuild`, `husky`) may run install scripts. If a new dep needs lifecycle scripts, add it to `dependenciesMeta` rather than relaxing the global setting.
- Clean installs (CI and local sanity checks): `yarn install --immutable`.

## Commands

| Task                                    | Command                                  |
| --------------------------------------- | ---------------------------------------- |
| Install                                 | `yarn install --immutable`               |
| Build (types + bundles)                 | `yarn build`                             |
| Watch dev build                         | `yarn start`                             |
| Typecheck only                          | `yarn types`                             |
| Typecheck the build scripts only        | `yarn types:scripts`                     |
| Type assertions (src / built dist)      | `yarn types:tests` / `yarn types:dist`   |
| Lint (prettier + eslint, zero warnings) | `yarn lint`                              |
| Auto-fix lint/format                    | `yarn lint-fix`                          |
| Unit tests (Vitest)                     | `yarn test` (alias for `yarn test-unit`) |
| Coverage                                | `yarn test-coverage`                     |
| Regenerate `src/gen` (needs `../chat`)  | `yarn generate-client`                   |

Single test runs use Vitest's CLI directly: `yarn test-unit path/to/file.test.ts`, or filter by name with `yarn test-unit -t 'partial test name'`. Unit tests live in `test/unit/**/*.test.[jt]s` (see `vite.config.ts`). Vitest is the only test runner — the live-API `test/typescript/` harness (`yarn test-types`) was removed with the server-side surface, since every endpoint it drove needed an API secret.

`STREAM_LOCAL_TEST_RUN=1` (or `STREAM_LOCAL_TEST_HOST=…`) makes the client point at a local backend; useful when running tests against a local Stream server. See `src/client.ts` constructor.

## Build pipeline

`yarn build` runs two things concurrently:

1. `tsc` — emits **declarations only** (`emitDeclarationOnly: true`) to `dist/types`. `rootDir` is `src/`.
2. `scripts/bundle.mts` (esbuild) — produces bundles for the **single entry point**, `index` (the
   root): `dist/cjs/index.node.js` (Node CJS, externalizes deps + Node builtins),
   `dist/cjs/index.browser.js` (browser CJS), `dist/esm/index.mjs` (browser ESM).

   After building, `assertBundleBoundaries` reads esbuild's `metafile` and fails the build if an entry
   reached something it must not. Nothing is forbidden today — the translation layer that used to sit
   behind `stream-chat/i18n` now ships as **`@stream-io/i18n`** — but adding a new entry point without
   declaring its boundary in `ENTRY_BOUNDARIES` is still an error, which is the point of keeping it.

When both finish, `yarn build` runs `types:dist`: the compile-time assertions in `test/types/` checked
against the built `dist/types`, resolved through `package.json#exports` exactly as a consumer would.
It is what fails a build whose published types lost the `DateConstructor` guard
(`src/gen/models/timestamp-guard.ts`, which reaches consumers only through the type-only re-export in
`src/index.ts`). The same files run against `src/` as `types:tests`, part of `yarn types`.

`package.json#exports` routes consumers to the right bundle by condition: `node` → node-cjs, `browser`/`react-native` → browser-cjs (require) or esm (import), default → esm. The `react-native` + `require` branch must stay pointed at CJS — React Native's Jest runs CJS with `customConditions: ["react-native"]` and does not transform `node_modules`, so an `.mjs` there is a syntax error across every RN suite that touches the module. `typesVersions` mirrors the subpaths for consumers still on `moduleResolution: "node"`. There is **no `package.json#browser` field** — it used to zero Node-only deps (`crypto`, `https`, `jsonwebtoken`, `ws`, `zlib`) for browser/RN builds, but the SDK no longer imports any of them (`src/index.ts` is platform-agnostic: global `WebSocket`, global `FormData`, global `atob`). `scripts/bundle.mts` keeps a `browserIgnoreModules` hook, currently an empty array, for the day that changes. Prefer a platform global or a browser-safe dep over reintroducing a Node-only one.

esbuild `define` injects two compile-time constants: `process.env.PKG_VERSION` (read from `package.json`) and `process.env.CLIENT_BUNDLE` (one of `node-cjs`, `browser-cjs`, `browser-esm`). They are read in one place, `readInjectedVersion()` / `readInjectedClientBundle()` in `src/version.ts`, which `StreamChat.getUserAgent()` (the bundle-aware UA string) and the root `version` export (the parsed version, for feature detection between packages) both go through. Each spells the exact `process.env.X` expression, since `define` replaces nothing else, inside a `try`, so an unbundled `src/` import in a browser (no `process`) still loads; a `typeof process` guard would compile the browser bundles to the fallback. `assertDefinesReplaced` in `scripts/bundle.mts` fails the build when a define name survives in a bundle (a destructure, `globalThis.process`, a computed key) and prints the line. **`tsc`-only code paths do not get this substitution** — these env vars only resolve in the esbuild bundles, so don't gate runtime logic on them in code that callers might import directly via `src/`. `version` is the deliberate exception: outside a bundle it is `0.0.0-development`, documented as "unknown", not "old".

`postinstall` installs husky hooks; `prepare` runs `yarn run build` (so consumers installing from a git ref get a built package).

**The build scripts are `.mts`, run by `node` with no loader** — Node strips the types itself, which is unflagged from **22.18.0** (and 24.3.0 on the 24 line; 23.6.0 on the 23 line). `engines.node` is set to that floor deliberately, because `prepare` runs `yarn build`: a **git-ref** install has to be able to execute these scripts. Registry installs never run the build — they get the prebuilt `dist/`.

Three separate things cover `scripts/`, and each was scoped to miss it at some point:

- **Types:** `tsconfig.scripts.json`, run by `yarn types:scripts` and folded into `yarn types`. Without it `.mts` annotations are stripped but never checked, which is worse than the JSDoc `@type` comments they replaced.
- **Format:** the `yarn prettier` glob had to gain `mts` — it listed `js,mjs,ts` only, so every `.mts` in the repo silently escaped the format gate.
- **Lint:** `eslint.config.mjs`'s rule blocks list `scripts/**/*.mts` alongside `src/**`. Turning this on found `generate-filter-types.mts` importing `yaml` while nothing declared it — it resolved only because `lint-staged` happens to depend on it. `.lintstagedrc.json` has its **own** globs, which also omitted `mts`; both are widened, and note the eslint entry runs with `--max-warnings 0`, so a file matching no config block fails the hook with "no matching configuration was supplied" rather than passing silently.

## Architecture

This is a single-package SDK with **no monorepo**. The public surface is everything re-exported from `src/index.ts` — treat additions there as public API and follow semver carefully (downstream React/Angular/RN SDKs depend on it).

### Module map of `src/`

- **`client.ts` — `StreamChat` facade.** ~5k-line class. Prefer `StreamChat.getInstance(key, config?)` — the constructor exists for advanced uses but `getInstance` is what `connectUser` warnings and most docs assume. Owns: the axios instance, WS connection lifecycle, `TokenManager`, and a registry of subsystem managers (`threads`, `polls`, `notifications`, `reminders`, `moderation`, `uploadManager`, `messageDeliveryReporter`, plus an optional `offlineDb` injected via `setOfflineDBApi`). New REST endpoints are added here as methods that call `axiosInstance` and return a type from `types.ts`.
- **`channel.ts` (~2.5k lines) + `channel_state.ts` (~1.1k) + `channel_batch_updater.ts`** — per-channel object and its in-memory state. **Messages are NOT stored on `channel.state`.** The message list, thread replies, and pinned messages each live in a paginator — `channel.messagePaginator`, `thread.messagePaginator`, and `channel.pinnedMessagesPaginator` — which are the single source of truth (interval storage + a canonical `ItemIndex`). Read them via `channel.messagePaginator.state.items` (the active interval) / `.getItem(id)` / `.latestMessage` (the channel's latest message, skipping what does not count as one, e.g. thread-only replies) / `.anchoredHeadItems` and `.anchoredHeadItem` (the anchored head interval, the loaded interval that reaches the newest message, and its newest item; empty and `undefined` while only an older, jumped-to interval is loaded), and mutate via the paginator (`ingestItem` / `removeItem`), never a legacy `channel.state.addMessageSorted()` / `state.messages` (removed). `channel.state.last_message_at` was **removed**; the channel's latest-message timestamp is `channel.messagePaginator.latestMessageAt`: the later of `latestMessage.created_at` and `queriedLatestMessageAt`, the `last_message_at` of the latest channel query, which comes without the message (both live on its `aggregateState` store; events only ever update `latestMessage`). See `ai-docs/v10-breaking-changes.md#channel-state`.
- **`ChannelManager.ts`** — channel _lists_. Holds one or more `ChannelPaginator`s (`state.paginators`), keeps them in sync with WS events through an `EventHandlerPipeline` per event type, and arbitrates ownership when a channel matches several lists (`ownershipResolver` / `createPriorityOwnershipResolver`). Replaced the old `channel_manager.ts` (single hand-sorted `state.channels` list with named handler overrides) in v10 — see `ai-docs/v10-breaking-changes.md#channel-manager`. Filtering and ordering are the paginator's job: `matchesFilter()` runs the filter compiler over `Channel` field resolvers and ordering comes from a comparator compiled from `sort`. The manager is instantiated by the `StreamChat` constructor and lives as long as the client (`client.channelManager`) — it is not configurable through the client options; register lists with `insertPaginator({ paginator, index? })`, detach them with `removePaginator(paginatorOrId)` and set cross-list ownership with `setOwnershipResolver(resolverOrPriorityIds?)`. `setPaginators(paginators)` is the primitive the other two build on — use it (or `clearPaginators()`) for batches, since it publishes one state update instead of one per paginator, and skips the update entirely when the set is unchanged. Registration and loaded data have different owners: `disconnectUser` calls `resetPaginatorStates()`, which discards each list's channels (they belong to the user going away) while leaving the lists themselves registered, since which lists exist is the integrator's configuration. Event handling stays customizable: `ChannelManagerOptions.eventHandlers` replaces the default map wholesale at construction (start from `getDefaultHandlers()` to enrich it instead), and `addEventHandler` / `setEventHandlers` / `removeEventHandlers` adjust the pipelines afterwards — which is the only route for `client.channelManager`, since the client constructs it without options. The exported `ignoreEventsForUnknownChannels` handler, inserted at `index: 0`, is how a list opts out of pulling in channels it has not loaded.
- **`connection/wsConnection/StableWSConnection.ts` (`StableWSConnection`)** — the realtime socket: a thin adapter over `CoordinatorSocket` from **`@stream-io/ws/coordinator`**, the socket Video also uses. The package owns the dial, the auth frame, the `connection.ok` handshake, the health check, the reconnect backoff, the token refresh on an expired-token refusal and the hold while the device is offline; none of that is implemented here any more, so fix it there. The adapter builds a fresh `CoordinatorSocket` per `connect()`, forwards every event to `client.dispatchEvent`, and translates the socket's state (`_applySocketState`) into `client.wsConnection.state`, the `ConnectionIdManager` lifecycle, `markChannelsWatchInterrupted()` and `client._settleConnectPromises()`. `toWSConnectError` maps a `CoordinatorSocketError` to the `JSON.stringify({ code, StatusCode, message, isWSFailure })` error `connectUser` has always rejected with. The socket is given `client.tokenManager`, the package's own `TokenManager` that the requests use too, so there is one token cache and a REST refresh is what the next redial sends. The user details are passed as a function and read at every dial, since `user.updated` changes `client._user` and a redial with the first connect's details would write the old ones back. The bundles import the package rather than inlining it. With `client.wsConnection.config.enableWSFallback` (a `wsConnection` config key; a `StreamChatOptions` entry in v9), `client.wsConnection.connect()` switches to v9's `WSConnectionFallback` (`src/connection/wsConnection/WSConnectionFallback.ts`, long-poll on `/api/v2/longpoll`, held on `client.wsConnection.fallback`) when the socket fails with a network error — which it reports after the full `connectTimeoutMs`, where v9 cut it to 6s — dispatches `connection.fallback_activated`, and stays on it, across `disconnectUser()` too. That class is v9's, adapted only where v10 changed what it relied on: it writes `client.wsConnection.state`, drives `ConnectionIdManager`, takes network status from `WSConnection`'s one subscription through `_applyNetworkStatus` (ignored while disconnected, where v9 stopped listening for good at its first disconnect), exposes `isConnecting`, and sets `connection_id` on its own polls and close. It calls the generated `client.longPoll()`, with per-request `timeout`s through `StreamRequestOptions` and an `AbortController` for cancellation; `ApiClient.resolveUrl` maps a local API's `:3030` to `:8900` for that path. The socket connects to `/api/v2/connect`, which authenticates off the **first frame the client sends** (built by the package from `client._buildWSAuthPayload()`) rather than the query string, and answers with a `connection.ok` hello event instead of v1's `health.check`. The package runs a 25s ping and a 35s connection check, and reconnects on close/error; the adapter publishes every status transition into `client.wsConnection.state`. `connection.ok` (`ConnectedEvent`) and `connection.error` (`ConnectionErrorEvent`) come from the generated `WSEvent` union like every other wire event.
  **It registers no `online` / `offline` listeners.** The offline/online edge arrives from `client.networkConnection` (see below): `WSConnection.networkMonitor` is a package `NetworkMonitor` fed from that store, and every socket is built with it. It skips `undefined`, and it passes "offline" on only while the connection is healthy, which is also what keeps the socket-mirroring default reporter from holding the socket offline on its own report: the package then probes that connection, and holds its redial only if the probe fails. A socket that is down is never told it is offline, so it keeps dialling and a wrong report cannot keep the client from connecting (an accelerator, never a precondition). A socket that was up and is then refused for good (the package stops after repeated token refusals) is reopened by `WSConnection._watchForReopen()` on the next foreground edge, or online edge of `client.networkConnection` itself (the monitor has none to give while the socket is down). A `connect()` closed mid-handshake never settles: the client's `wsPromise` stays pending for the reopen, as an app going to the background needs. A connect timeout is always reported as a WebSocket failure, since the socket keeps dialling. In a browser the package does add its default foreground listeners (`visibilitychange` / `pageshow`) to probe a connection when the page returns. Its own settings — connect timeout, `enableWSFallback`, ping interval, connection-check grace period, the UI's offline-notification delay, `urlParams` and an injectable socket — live in `client.wsConnection.config`, not in `StreamChatOptions`; `client.defaultWSTimeout` is gone. Every instance is created by `WSConnection.connect()`, which also disconnects the one it replaces. The config is read when a socket is built, so an `updateConfig` reaches the next `connect()`, not an already-open socket or its redials. There is no `webSocketImpl`: the package opens the global `WebSocket`. It holds its `WSConnection` parent rather than the client, and reaches the client through it.
- **`networkConnection/` — `NetworkConnectionObserver` (`client.networkConnection`).** The device's own network status, as a `StateStore`, written by a `NetworkStatusReporter` — a function that installs a platform listener and returns an unsubscribe, supplied as `statusReporter` config or through `setStatusReporter()`. `isOnline` is `boolean | undefined`, and `undefined` means _unknown_ rather than offline, so guards must test `=== false`. It is an accelerator, never a precondition — nothing in the SDK requires it.
  **The default reporter is a compromise worth knowing.** A browser gets the real one. Every other host gets a stand-in that **mirrors the WebSocket**, so an integration that forgets the setup has a coarse signal rather than none; it reports nothing until the socket has been up once. Under it the two facts cannot disagree, which is exactly what the separation exists to express — so `isOnline === false` there also means "the socket died for its own reasons". React Native should wrap NetInfo and install it. See `docs/network-connection.md`. `usesDefaultWSConnectionNetworkStatusReporter` (`@internal`) says whether that socket-mirroring default is installed; the `enableWSFallback` switch reads it so that the default's "offline" is not mistaken for a device that is really offline.
- **`connection/ConnectionIdManager.ts` (`client.connectionIdManager`).** The connection id — the WebSocket's, or the long-poll's after an `enableWSFallback` switch — and the only place the client reads it from: `client._getConnectionID()` / `_hasConnectionID()` read through it and keep no copy. The long-poll keeps no copy either: `WSConnection.disconnect()` reads the id before the socket's `disconnect()` invalidates it, and passes it to `WSConnectionFallback.disconnect()` for the close. The server keys watches and presence by it and answers `200` while registering nothing when it is missing, so `ApiClient._doRequest` holds any request `requiresConnectionId` recognises until one exists — the `watch` / `presence` flags, and nothing else. The flagless operations that declare `connection_id` set it themselves: `StreamChat.stopWatchingChannel` (overridden to always wait for the connection id as the gate would — through a handshake or reconnect, honouring the abort signal, and rejecting when there is no connection and none is being established — then send it) and the long-poll fallback; `test/unit/codegen/connectionIdEndpoints.test.ts` pins that generated endpoint set. `StableWSConnection` drives the lifecycle: `arm()` before a socket opens, `resolveConnectionId()` on the hello frame, `invalidate()` from `_applySocketState` whenever the socket leaves `connected` (every status transition, so the error paths are covered) and again from `disconnect()`, and a reject when the server refuses the connection for good. After an `enableWSFallback` switch `WSConnectionFallback` drives it instead, in the same shape: `arm()` in `connect()`, `resolveConnectionId()` before going healthy, `invalidate()` on going closed or disconnected, and a reject when a connect fails (unless cancelled) or a poll hits a non-retryable error. A deliberate close invalidates rather than rejects: `closeConnection()` exists for mobile backgrounding, so a request already waiting keeps waiting for the socket `openConnection()` will build. `reset()` is the harder variant that fails those waiters instead; nothing in the SDK calls it. A caller's abort signal reaches the wait, so an abandoned request does not hold it.
- **`wsConnection/` — `WSConnection` (`client.wsConnection`).** A stable wrapper created with the client and never replaced, owning the socket's reactive status (`state`: `isHealthy`, `lastHealthyAt`, `lastUnhealthyAt`; the connection id lives on `client.connectionIdManager`), its configuration, and the one network-status subscription. The live `StableWSConnection` hangs off `.connection` and _is_ replaced per connect, which is why the store cannot live there — it would be unreadable before `connectUser` and would strand subscribers on every `closeConnection()` → `openConnection()` cycle. The store is written on **every** transition, including `disconnect()` and the error paths. It is the only description of the socket's status: there is no companion event. It also performs the `enableWSFallback` switch and holds the long-poll on `.fallback`, which every later `connect()` reuses and `disconnect()` closes alongside the socket. After the switch, `WSConnectionFallback` writes the store through `_setStatus()` instead — so `isHealthy`, `ConnectionRecoveryManager` and the socket-mirroring network reporter all follow the long-poll — `isConnecting` and the network-status routing follow it too, and `.connection` keeps the disconnected socket.
- **No `store.ts`** — `StateStore` comes from `@stream-io/state-store`, imported directly wherever it is used and **not** re-exported from the root barrel (see "State and subscription patterns" below).
- **`signing.ts` — `UserFromToken` and `DevToken`.** `UserFromToken` decodes a JWT payload with the global `atob` and returns `user_id`; `DevToken` (also `client.devToken`) builds the unsigned development token (fixed `devtoken` signature, accepted only while the app disables auth checks), so it holds no secret. Everything else this module used to hold was server-side (JWT minting via `jsonwebtoken`, webhook/SQS/SNS verification via `crypto` + `zlib`) and was removed along with those deps — see `ai-docs/v10-breaking-changes.md#webhook-helpers-removed`. Do not reintroduce secret-holding or HMAC code here; that surface lives in `@stream-io/node-sdk`.
- **`middleware.ts`** — `MiddlewareExecutor` (see "Middleware pipelines" below). Used by composer pipelines, not by client request lifecycle.
- **No `token_manager.ts`** — `client.tokenManager` is the `TokenManager` of `@stream-io/ws/coordinator`, built by `client._setToken` at `connectUser` and shared by the requests and the WebSocket: one token cache, and requests refused with the same expired token share one call to the provider. It is `undefined` before a user connects, for an anonymous user (`client.anonymous`, sent as an empty token) and after `disconnectUser`. A string token is not refreshable and is checked against `user.id` up front; a provider's tokens are checked by the manager as each is loaded. `ApiClient` reads the token through `client._getToken()` (sync) and waits for a load through `client._tokenReady()`. `toTokenError` (`connection/wsConnection/connectError.ts`) words the manager's errors as this SDK always has.
- **Event types.** There is no `events.ts` / `EVENT_MAP` any more (removed in v10). Wire events come from the generated `WSEvent` union (`src/gen/models`) so adding one means regenerating rather than hand-editing. There is no runtime decoder layer any more: `--opt response_dates_as_number` types every server-sent date as the unix-nanosecond number the wire already carries, so `src/gen/model-decoders/` (including `event-decoder-mapping.ts`) is no longer emitted at all, and `src/connection/wsConnection/StableWSConnection.ts` decodes frames with a plain cast. The unit invariant and its traps live in `src/utils/time.ts`; the consumer-facing delta is `ai-docs/v10-breaking-changes.md#timestamp-ns`. `src/types.ts` overlays one non-generated member onto the public `Event` union, `LocalEvent` — `channels.queried`, `connection.recovered`, `message.read_locally`, `offline_reactions.queried`, `live_location_sharing.*`, `connection.fallback_activated` (the `enableWSFallback` switch to long-poll), all dispatched client-side only and never received over the wire — and declares `received_at` on every `WSEvent` member, because `dispatchEvent` stamps it on all of them while the spec omits it from some (`connection.ok`, `connection.error`).
  **There is no `connection.changed`.** Connectivity is published as two stores — `client.wsConnection.state` and `client.networkConnection.state` — and nothing else. Publishing it twice meant two descriptions that disagreed: the event was silent on `closeConnection()` and two error paths, and held a drop for five seconds. `connection.recovered` survives, reports that a recovery pass finished rather than a status, and carries no payload. A UI that renders a "connection lost" banner holds a drop for `wsConnection.offlineNotificationDisplayDelayMs` itself, which the event used to do.
- **`uploadManager.ts` / `LiveLocationManager.ts` / `CooldownTimer.ts`** — feature controllers, each owns its own `StateStore` slice.
- **Domain subsystems** (each a folder with its own `index.ts` barrel):
  - `messageComposer/` — biggest subsystem (≈3.5k lines). Composer + sub-composers (text, attachment, link previews, poll, location, custom-data) wired together by `MessageComposer` and driven by the middleware executor. Composition can target a `Channel`, `Thread`, or an existing local message (edit flow). Server-side composer config from `getConfig()` is merged on top of `DEFAULT_COMPOSER_CONFIG` via `mergeServerRestrictions` (`src/configuration/serverAuthority.ts`), which prevents enabling features the server has disabled and is re-applied on every route that resolves configuration, not only at construction.
  - `messageDelivery/` — `MessageDeliveryReporter` (instance on the client) and `MessageReceiptsTracker` (per-channel sorted-by-timestamp tracker for delivered/read receipts; uses binary search over twin sorted arrays).
  - `notifications/` — toast-style `NotificationManager` (severities `error`/`warning`/`info`/`success`, configurable durations and sort comparator). Default instance is created by the client; pass `client.notificationManager` in the constructor config to provide your own.
  - `offline-support/` — `AbstractOfflineDB` is **abstract**. Mobile/RN SDKs inject a concrete implementation via `client.setOfflineDBApi(...)`. The `OfflineDBSyncManager` reconciles pending tasks on reconnect. Don't take it as a built-in feature of this package — it's an injection point with no default impl here.
  - `pagination/` — `BasePaginator` (cursor-or-offset, debounced, exposes `state: StateStore<PaginatorState>`), plus `FilterBuilder` and `ReminderPaginator`.
  - `reminders/` — `Reminder`, `ReminderManager`, `ReminderTimer` (scheduled-offset reminders with debounced refresh).
  - `search/` — `BaseSearchSource` + concrete `MessageSearchSource`, `ChannelSearchSource`, `UserSearchSource` orchestrated by `SearchController`.
  - **No `i18n/`** — the translation runtime and its catalog generator moved to `@stream-io/i18n`. See the i18n section below.
- Top-level subsystem files: `poll`, `poll_manager`, `thread`, `thread_manager`, `moderation`, `campaign`, `segment`, `permissions`.
- **`thread_manager.ts` — `ThreadManager` (`client.threads`).** A refcounted registry of live `Thread`s (`EntityStore<Thread>`) with two holders: the list and `thread.activate()`. The list is `client.threads.paginator`, a `ThreadPaginator` whose item index is backed by that registry. It keeps server order with no client comparator, because a `Thread`'s sort keys (read state, latest reply) mutate in place and would corrupt interval storage. Every thread enters the list through its `fetchQueryResponse`, which resolves against the registry; that is what keeps one instance per id. `ThreadPaginator.reload()` is overridden to re-query the first page and swap the list in place (also the first load): `keepPreviousItems` would keep the old order, and a destructive reset would empty the list on a failed reload, which `master` never did. "Loaded" is `paginator.hasResults` (`items !== undefined`, `master`'s `ready`), not `isInitialized`, which an empty first page leaves unset. An opened thread is registered (`register()`, from `ensure()` or its first `activate()`) and stays registered and subscribed for the session — releasing an activation (the function `activate()` returns) only flips `active`, as with channels; only its channel being disposed and `resetState()` do. The manager keeps one local `pendingDisposal` listener (a `channel.state` subscription, not a server watch) per channel instance, added the first time one of its threads is queried into the list or opened and removed when that channel is disposed or on `resetState()`, so this follows the channel's state rather than a particular call site, and `Channel` knows nothing of the thread manager. Disposal releases both the channel's listed and opened threads, so `channel.deleted` / `notification.channel_deleted` / `notification.removed_from_channel` (which the client answers with `_disconnect()`) need no handler of their own. A recovery pass flags every inactive registered thread `isStateStale`, and it reloads on its next `activate()` (a listed one is rehydrated by the list reload first). Resolve a thread by id through `client.threads.get(id)`, never `paginator.items`, which is the list only. To open one, UI SDKs call `client.threads.ensure({ channel, parentMessage })` rather than `get(id) ?? new Thread(...)`: it registers the instance as it hands it out, so a list query landing before `activate()` can't build a second one. A thread it builds starts `isStateStale`, since it has only its parent message, so it loads its thread data once when first opened. List membership is the paginator's own `paginator.getItem(id)`. There is no `threadsById` and no `isListed`. Threads don't listen to the client: as `PollManager` does for polls, the manager's `registerSubscriptions()` subscribes to thread events and calls the thread's public `handle*` method. Everything is looked up by id in the store: replies, reads, unread and `thread.updated` go to their thread, and message and reaction events to the thread the message is a reply in plus the thread it starts (quoted-message updates stay within the reply's own thread, as on `master`). Only a user's message deletion goes to every stored thread. A thread marks itself stale when its channel's `watchStatus` goes to `NotWatching` (a watch stopped while the connection stays up, which no recovery pass would catch), with no event; a dropped connection (`WasWatching`) is recovery's, which marks inactive threads stale and reloads the active ones once; a thread query sent with `watch: true` (`getThreadAndHydrate`, `queryThreadsAndHydrate`) sets `Watching`, since the server watches the thread's channel, as `channel.watch()` and `queryChannels` do. So a thread gets events only while it is in the store and the manager is subscribed; `thread.registerSubscriptions()` alone covers its state subscriptions, not events.
- **`types.ts` (~5k lines) + `custom_types.ts` + `types.utility.ts`** — public type surface. **Custom data is extended via module augmentation on the `Custom*Data` interfaces in `custom_types.ts`** (generics were removed in v9; see README). When adding a field that callers may want to extend, expose it through a `Custom*Data` interface rather than reintroducing a generic.

### The generated API layer (`src/gen`)

`yarn generate-client` rebuilds `src/gen` from the spec in `../chat`, using the generator in its `tools/openapi` module (`./build/openapi generate-client`; `chat-manager openapi` is the retired path). It runs with `typed_filters`, `with_request_options`, `response_dates_as_number` and `separate_path_params`, then `scripts/apply-custom-data-types.mts` maps `custom` fields to the `Custom*Data` interfaces. That script reports every interface with a `custom` field it has no mapping for; a new entry in that list after a regen is a model that may need one.

The contract the generated methods follow, and that hand-written code must match:

- **Path parameters are their own argument.** A method with URL path params is `method(pathParams, request?, requestOptions?)`; one with no query or body still gets an unused `_request?: Record<string, never>` slot, so `requestOptions` never moves when an endpoint gains params (`getMessage(pathParams, _request?, requestOptions?)`, `getApp(_request?, requestOptions?)`; callers pass `undefined`). Hand-written wrappers with no request of their own (`getAppSettings`, `channel.pin` / `archive` / `disableSlowMode` / …) follow the same rule. The `ChannelApi` resource class fills in `{ id, type }` itself, so `channel.sendMessage(request?, requestOptions?)` and the other wrappers take no path params.
- **`request` is sent as given.** It is the JSON body, the query (query-only operations), split `const { <query keys>, ...body } = request` (both), or the `toFormData` input (multipart). Nothing filters it to the request type's fields, so every top-level key a caller passes reaches the wire. Where the source object is wider than the request (a whole shared location, say), pick the fields — see `channel.stopLiveLocationSharing`.
- **`ApiClient.sendRequest` resolves to the flat `StreamResponse<T>`** (`{ ...body, metadata }`) and is `async`, because the generated methods return its promise unawaited. `resolveUrl` throws on a `pathParams` key with no `{placeholder}`, which turns a merged object passed as path params into an error instead of dropped fields. It runs only on real traffic and axios-level mocks: tests that stub `client.api.sendRequest`, or spy on the method itself, bypass it.

`tsc` does not catch every call site that misuses this. A stray field from a spread (`{ id, ...options }`) or a pre-built variable is not excess-property-checked, and an override written `const [request, requestOptions] = args` silently binds `pathParams` — `request.id` still compiles. Method-parameter bivariance can also hide a stale override signature. So after a regen that changes signatures, audit the call sites rather than trusting a clean `yarn types`; overrides and wrappers take `...args: Parameters<ChatApi['x']>` and destructure `[pathParams, request, requestOptions]`. A derived type reads the request as `Parameters<ChatApi['x']>[1]` (usually under `NonNullable`); a type that was a pure alias of a merged argument is removed rather than recreated. The offline queue persists these argument tuples as task payloads, through JSON, which is why `runQueueableOperation` maps a `null` argument back to `undefined`.

### State and subscription patterns

Most subsystems share two small abstractions; using them keeps integrations behaving consistently.

**`StateStore<T>` (`@stream-io/state-store`)** is the reactive primitive. Import it directly — there
is no local re-export, and adding one back would be a mistake: TypeScript compares classes with
`protected` members nominally, so a second declaration breaks assignability against every other SDK
that holds a `StateStore`. It is deliberately **not** part of this package's public API either; a UI
SDK depends on `@stream-io/state-store` itself. Key semantics that surprise newcomers:

- `subscribe(handler)` fires the handler synchronously once with the current value before returning the unsubscribe. Treat first-call as initial state, not as a change event.
- `next(valueOrPatch)` is no-op when the new reference equals the old (`===`). To force a change, return a new object from your patch function.
- `subscribeWithSelector(selector, handler)` is shallow-comparing on the selected object's own keys — selectors should return small flat objects (or tuples), not deeply nested ones.
- `addPreprocessor(fn)` runs **before** subscribers are notified and can mutate the next value (used for clamps/derivations). Order is registration order.
- `MergedStateStore` combines two stores with non-overlapping keys; mutators on the merged store warn and no-op — you must call `original.next` / `merged.next` instead.

**`WithSubscriptions` (`src/utils/WithSubscriptions.ts`)** is the ref-counted base class for managers. Every long-lived manager — `ChannelManager`, `ThreadManager`, `PollManager`, `ReminderManager`, `MessageComposer`, `LiveLocationManager`, `CooldownTimer`, `Thread` — extends it. Pattern:

- Call `registerSubscriptions()` to start listening to client/WS events; each subscribe-call's unsubscribe is stashed via `addUnsubscribeFunction`.
- `registerSubscriptions()` must be idempotent — guard with `if (this.hasSubscriptions) return;`.
- `unregisterSubscriptions()` is ref-counted via `incrementRefCount()`; the last `unregister` runs all cleanups. When overriding it, return `super.unregisterSubscriptions()` so the symbol propagates and the ref-count decrements correctly.
- Components that hold a reference to a manager should call `registerSubscriptions` on mount and `unregisterSubscriptions` on unmount; multiple consumers sharing one manager are the reason it's ref-counted.

### Middleware pipelines

`MiddlewareExecutor<TValue, THandlers>` (`src/middleware.ts`) is a small async middleware framework used by `MessageComposer` for: composition, draft composition, text composition, and poll composition. Each middleware has an `id` and a handler map keyed by event name; handlers receive `{ state, next, complete, discard, forward }`:

- `next(state)` — continue with mutated state.
- `complete(state)` — short-circuit, marking the chain `complete`.
- `discard()` — short-circuit, marking the chain `discard` (caller treats output as canceled).
- `forward()` — continue without mutating state.

Execution defaults to `mode: 'cancelable'` — a re-entry on the same `eventName` cancels the in-flight chain via `withCancellation`. Use `mode: 'concurrent'` only when reentrancy is genuinely safe. Middleware can be reordered via `use` / `insert({ position: { after | before } })` / `replace` / `setOrder` / `remove`. When extending composer behavior, prefer inserting middleware over forking the executor.

### Concurrency primitives

`src/utils/concurrency.ts` exposes two tag-keyed runners that solve recurring problems in this codebase:

- **`withoutConcurrency(tag, cb)`** — serializes async functions with the same tag; different tags run in parallel. Use when actions must not interleave (e.g., DB writes for a single channel).
- **`withCancellation(tag, cb)`** — same serialization, but scheduling a new action **aborts** in-flight ones. `cb` receives an `AbortSignal` and is responsible for honoring it. Returns `'canceled'` if the function never started. Used by `MiddlewareExecutor` and offline replay.

Both share a process-wide `pendingPromises` map; reuse the helpers rather than rolling your own promise chains. `settled(tag)` and `hasPending(tag)` are available when you need to coordinate around in-flight work.

### Client lifecycle

The canonical flow is:

1. `client = StreamChat.getInstance(key, config?)` — second call with the same key returns the cached instance (this matters: a new `new StreamChat(...)` would open a second WS connection).
2. `await client.connectUser(user, tokenOrProvider)` — sets the user, builds the token manager, opens WS. Calling it a second time with the **same** user logs a warning and returns the existing promise; calling it with a **different** user throws unless `disconnectUser()` ran first.
3. `client.openConnection()` / `client.closeConnection()` — manage the WS without clearing the user (useful for mobile foreground/background transitions).
4. `client.disconnectUser(timeout?)` — full teardown.

Aliases to be aware of: `setUser` → `connectUser`, `disconnect` → `disconnectUser`. Both are deprecated but still present; new code should use the long names. Connecting from a non-browser environment (no `window`) prints a warning unless `client.allowServerSideConnect: true` is set in the constructor config — there is no secret to detect any more, so the guard is purely environmental.

## i18n

**The translation layer is not in this repo any more.** `Streami18n`, the formatters, the date layer,
`TranslationBuilder` and the catalog generator all live in **`@stream-io/i18n`** (in the `js-toolkit`
repo), published as `@stream-io/i18n`, `@stream-io/i18n/react` and `@stream-io/i18n/codegen`. It was
moved out because translation is not a Chat concern: hosting it here made it unreachable for Video,
Feeds and Moderation without depending on Chat, and put `i18next` + `dayjs` (~2.3 MB installed) on
every `stream-chat` consumer who never translates anything.

Do **not** reintroduce a `src/i18n/` here, and do not add `i18next` or `dayjs` back as dependencies.

What core still owns, because each is Chat's to define:

- **`src/languageNames.ts`** — `LANGUAGE_NAMES` / `LanguageNameCatalog` / `languageNameDefaults`, the
  display names of the languages the API can auto-translate into. Root-exported. The
  `satisfies Record<TranslationLanguage, string>` gate works in both directions: a language added to
  the generated union fails to compile until a name is supplied, and a name for a language the union
  does not contain is rejected.
- **`src/notifications/types.ts`** — `CORE_NOTIFICATION_TYPE` / `CoreNotificationType`. Emit through
  the map, never a raw literal; a test enforces that and its reverse, so a dead identifier cannot
  linger. UI SDKs map these identifiers to translation keys, which is what replaced matching on
  English prose.
- **`src/messageComposer/middleware/pollComposer/validation.ts`** — `POLL_COMPOSER_VALIDATION_CODE`.
  These deliberately keep a `message` alongside the `code` so an integrator with no i18n layer still
  gets readable text.

The consumer-facing delta is `ai-docs/v10-breaking-changes.md#notifications`; the initiative record is in
`specs/i18n-to-core/`, which now also records this move.

## Conventions to preserve

- ESLint uses the flat config (`eslint.config.mjs`); `yarn eslint` runs with `--max-warnings 0`. The pre-commit hook (`.husky/pre-commit` → `lint-staged`) enforces this on staged files. Don't disable rules broadly — scope and justify any `eslint-disable`.
- `@typescript-eslint/consistent-type-imports` is enabled — use `import type` for type-only imports.
- `@typescript-eslint/no-non-null-assertion` is **error** — never use `foo!`.
- `sort-imports` is on with `ignoreDeclarationSort: true` and `ignoreCase: true` — declaration order is free, but **named-member order within an import is enforced**. Prettier handles the rest of formatting.
- `import/no-extraneous-dependencies` is **error** for `peerDependencies: false` and `optionalDependencies: false`. Don't add peer/optional deps as runtime imports.
- Use the in-repo `mergeWith` (`src/utils/mergeWith/`) for deep merges (config merging in composer/notifications etc.). Don't pull in lodash.
- Conventional Commits are enforced via commitlint on `commit-msg`. Releases are automated via semantic-release (`.releaserc.json`) from commit messages — **never bump the version manually**. The release config additionally promotes `chore(deps)` and `refactor` to **patch** releases (not no-op).
- The Vitest config sets `restoreMocks: true` to restore Jest/Vitest-3-style spy behavior under Vitest 4 (each `vi.spyOn` resets between tests). Don't rely on accumulated spy state across tests.
- `dangerouslyIgnoreUnhandledErrors: true` is set in `vite.config.ts` — assertions on rejected promises must be explicit; don't rely on unhandled-rejection failure.

## Tests

Tests live in `test/unit/**/*.test.[jt]s` (mixed JS/TS — both are accepted). Helper conventions:

- `test/unit/test-utils/` contains `getClient`, generators (`generateChannel`, `generateMessage`, `generateMember`, `generateUser`, `generateThreadResponse`, `generateMessageDraft`, …), and `mockChannelQueryResponse`. **`getClientWithUser` monkey-patches `connectUser` to set the user without opening a WS connection** — mirror this pattern in new tests rather than mocking axios end-to-end.
- `MockOfflineDB` lives in `test/unit/offline-support/` for tests that need an `AbstractOfflineDB` implementation.

## Release & CI

GitHub workflows in `.github/workflows/`:

| Workflow       | Trigger             | What it runs                                                   |
| -------------- | ------------------- | -------------------------------------------------------------- |
| `lint.yml`     | PR                  | `yarn lint`, then `yarn types`                                 |
| `unit.yml`     | PR                  | `yarn test-coverage`                                           |
| `size.yml`     | PR (excludes tests) | `preactjs/compressed-size-action` — reports bundle-size diff   |
| `pr-check.yml` | PR title change     | `commitlint` on the PR title                                   |
| `release.yml`  | `workflow_dispatch` | `yarn semantic-release` (with `HUSKY=0`, OIDC, npm provenance) |

Bundle-size CI **runs on every non-test PR** — be mindful that adding heavy dependencies will be visible in the PR check. CI installs use `yarn install --immutable` via `.github/actions/setup-node` (which caches `.yarn/cache` keyed on `yarn.lock`).

Release branches (`.releaserc.json`):

- `master` → `latest` dist-tag (current major: v9).
- `release-v8` → `v8` dist-tag, locked to `8.x` range.
- `release-v10` → `rc` dist-tag, `prerelease: "rc"`. **This is the branch v10 prereleases are cut
  from** — not a branch literally named `rc`. `release.yml` is `workflow_dispatch` and releases from
  whatever branch you dispatch it on, gated by
  `startsWith(github.ref_name, 'release')`, so a v10 change has to land on `release-v10` before it can
  reach npm. The `rc` name survives only as a legacy allowance in that gate.

Unlike the React and React Native repos, the PR workflows here (`lint`, `unit`, `size`) carry
**no branch filter**, so a PR into `release-v10` is fully gated with no workflow change needed.

## Things to double-check before claiming done

- `yarn lint` clean (zero warnings).
- `yarn types` passes.
- `yarn test` green.
- If you touched `src/index.ts` or any re-exported type, you've considered the public-API/semver impact.
- If you added a dependency: it doesn't need to run lifecycle scripts (or is added to `dependenciesMeta`), and it is not Node-only — the SDK is client-side only and carries no `package.json#browser` shim list anymore, so a Node-only import would break browser/RN bundles outright.
- If you regenerated `src/gen` and signatures changed, you audited the call sites, not just `yarn types` (see "The generated API layer" — spreads, variables and positional `args` destructures slip past `tsc`).
- If you added a new event type, it comes from regenerating `src/gen` — or, if it is not in the OpenAPI spec yet, from a hand-written overlay on the `Event` union in `src/types.ts` (and a widened frame cast in `StableWSConnection.onmessage`), with a note to delete both once the backend publishes the event. `connection.ok` lived that way until the spec gained `ConnectedEvent`.
- If you extended composer behavior, you inserted middleware rather than forking `MessageComposerMiddlewareExecutor`.
- If you added long-lived subscriptions on a manager, `registerSubscriptions` is idempotent and `unregisterSubscriptions` calls `super`.
