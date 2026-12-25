## [10.9.0](https://github.com/GetStream/stream-chat-js/compare/v10.8.1...v10.9.0) (2026-12-24)

### Bug Fixes

* **offline:** keep the saved channels of a list that never loaded ([#2083](https://github.com/GetStream/stream-chat-js/issues/2083)) ([92e8e6c](https://github.com/GetStream/stream-chat-js/commit/92e8e6ce4adc25d60591d0e9a25e96f8f4b05bbe))
* **search:** wait for a new search before loading more ([#2082](https://github.com/GetStream/stream-chat-js/issues/2082)) ([3cb2168](https://github.com/GetStream/stream-chat-js/commit/3cb2168a982901281b67ec63bb31a908c7d24869))

### Features

* **poll:** add PollVotesPaginator for a poll's comments and option votes ([#2073](https://github.com/GetStream/stream-chat-js/issues/2073)) ([7ca1843](https://github.com/GetStream/stream-chat-js/commit/7ca18431a9e753a93e51970b9c9cd82b1b5f23b0)), closes [GetStream/stream-chat-react#3536](https://github.com/GetStream/stream-chat-react/issues/3536) [GetStream/stream-chat-react#3536](https://github.com/GetStream/stream-chat-react/issues/3536)

## [10.8.1](https://github.com/GetStream/stream-chat-js/compare/v10.8.0...v10.8.1) (2026-12-22)

### Bug Fixes

* **build:** keep static class blocks out of the bundles ([#2081](https://github.com/GetStream/stream-chat-js/issues/2081)) ([9e5aa51](https://github.com/GetStream/stream-chat-js/commit/9e5aa51f2eb10ee30d248b470b618c53577411f9)), closes [#2077](https://github.com/GetStream/stream-chat-js/issues/2077)

## [10.8.0](https://github.com/GetStream/stream-chat-js/compare/v10.7.0...v10.8.0) (2026-12-22)

### Bug Fixes

* **pagination:** say which list a failed jump to a message comes from ([#2072](https://github.com/GetStream/stream-chat-js/issues/2072)) ([2a7cded](https://github.com/GetStream/stream-chat-js/commit/2a7cded4bfae68b8c99a027f60a880246524813a)), closes [GetStream/stream-chat-react#3537](https://github.com/GetStream/stream-chat-react/issues/3537)
* revert an edit rejected because the edit window passed ([#2080](https://github.com/GetStream/stream-chat-js/issues/2080)) ([51e8428](https://github.com/GetStream/stream-chat-js/commit/51e8428b5e6569c68c82cc23ecc3ad8f0d675006))
* skip receipt requests from non-members and reset the delivery reporter on disconnect ([#2061](https://github.com/GetStream/stream-chat-js/issues/2061)) ([d15c85a](https://github.com/GetStream/stream-chat-js/commit/d15c85adb971328160fcc3a5fef6c3f6aa56285f))

### Features

* **channel:** gate own read state and delivery reports on mark-read and mark-delivered capabilities ([#2078](https://github.com/GetStream/stream-chat-js/issues/2078)) ([c9ac5b1](https://github.com/GetStream/stream-chat-js/commit/c9ac5b16c3a23a0bb849762a9c917a39a42b6305))
* **channel:** remove rewound messages from channels, threads and the offline DB (AI-3204) ([#2052](https://github.com/GetStream/stream-chat-js/issues/2052)) ([3162af0](https://github.com/GetStream/stream-chat-js/commit/3162af0c362fa58390dfad47d186d95e62ea9695)), closes [#2045](https://github.com/GetStream/stream-chat-js/issues/2045) [GetStream/stream-chat-react-native#4045](https://github.com/GetStream/stream-chat-react-native/issues/4045) [#2045](https://github.com/GetStream/stream-chat-js/issues/2045)
* collection references on messages ([#2074](https://github.com/GetStream/stream-chat-js/issues/2074)) ([a3de50f](https://github.com/GetStream/stream-chat-js/commit/a3de50f404bcc1c5507ae63c60e61b8605ae502e))
* **search:** add UnifiedSearch for people, channels and messages ([#2069](https://github.com/GetStream/stream-chat-js/issues/2069)) ([3f04d61](https://github.com/GetStream/stream-chat-js/commit/3f04d618a17d93eff0cfe1ad51cf9360174ae901))

### Chores

* **deps:** update Vite to 8.4.4 ([#2076](https://github.com/GetStream/stream-chat-js/issues/2076)) ([b916f48](https://github.com/GetStream/stream-chat-js/commit/b916f485a620dab17f5300f88a5eed66b226cb36))

## [10.7.0](https://github.com/GetStream/stream-chat-js/compare/v10.6.0...v10.7.0) (2026-12-16)

### Bug Fixes

* **channel:** drop messages hidden by a cleared history ([#2050](https://github.com/GetStream/stream-chat-js/issues/2050)) ([1cac26a](https://github.com/GetStream/stream-chat-js/commit/1cac26a1ad079df7ad1205ed46ded8cea1c79d48)), closes [GetStream/getstream.io#1284](https://github.com/GetStream/getstream.io/issues/1284)
* **channel:** keep membership.notifications_muted in sync with channel mutes ([#2049](https://github.com/GetStream/stream-chat-js/issues/2049)) ([59275f6](https://github.com/GetStream/stream-chat-js/commit/59275f676c4eeaf9d5e2bb125887b480a6a4f4a8))
* **channel:** re-create a deleted distinct channel by members ([#1098](https://github.com/GetStream/stream-chat-js/issues/1098)) ([#2048](https://github.com/GetStream/stream-chat-js/issues/2048)) ([b565923](https://github.com/GetStream/stream-chat-js/commit/b565923d5dcb50082ed45d164a5d04a0839165cd))
* **deps:** bump @stream-io/state-store to 1.4.1 ([#2062](https://github.com/GetStream/stream-chat-js/issues/2062)) ([67fbb02](https://github.com/GetStream/stream-chat-js/commit/67fbb0225f76cafdb35899ed16f29136aef2fb70))

### Features

* **channel:** mark a channel unread without a message (soft unread) ([#2068](https://github.com/GetStream/stream-chat-js/issues/2068)) ([770abc4](https://github.com/GetStream/stream-chat-js/commit/770abc418b5b0a1ebd678a412869cf0c0d2e0722))

## [10.6.0](https://github.com/GetStream/stream-chat-js/compare/v10.5.0...v10.6.0) (2026-12-07)

### Bug Fixes

* **deps:** bump @stream-io/state-store to 1.4.0 ([#2056](https://github.com/GetStream/stream-chat-js/issues/2056)) ([ad80006](https://github.com/GetStream/stream-chat-js/commit/ad8000682805b1d23a6aaa38f30673875b0a2cbd))

### Features

* **client:** reactive store for the user's unread channel counts ([#2037](https://github.com/GetStream/stream-chat-js/issues/2037)) ([38f2904](https://github.com/GetStream/stream-chat-js/commit/38f290453c8e5bd13d22a2a3128f453b2d52cb43))
* request voice message transcripts ([#2059](https://github.com/GetStream/stream-chat-js/issues/2059)) ([ccbd582](https://github.com/GetStream/stream-chat-js/commit/ccbd582546eddae249c9e242cd9a88100dabd5d8))
* update to latest API spec ([#2060](https://github.com/GetStream/stream-chat-js/issues/2060)) ([ee8d8fa](https://github.com/GetStream/stream-chat-js/commit/ee8d8fac04c639a32d0bc0e5cba427c53d210f81)), closes [#21462](https://github.com/GetStream/stream-chat-js/issues/21462) [#22763](https://github.com/GetStream/stream-chat-js/issues/22763)

## [10.5.0](https://github.com/GetStream/stream-chat-js/compare/v10.4.0...v10.5.0) (2026-12-02)

### Bug Fixes

* **deps:** bump @stream-io/state-store to 1.3.1 ([#2053](https://github.com/GetStream/stream-chat-js/issues/2053)) ([511a152](https://github.com/GetStream/stream-chat-js/commit/511a152a4a93451cd3c9491b74fcc8a5baee5214))

### Features

* **scheduledMessages:** tell requests queued offline from failed ones ([#2054](https://github.com/GetStream/stream-chat-js/issues/2054)) ([bd2c21d](https://github.com/GetStream/stream-chat-js/commit/bd2c21d6e23510d913dc23da75cafcd4891e533c)), closes [#2051](https://github.com/GetStream/stream-chat-js/issues/2051) [#4033](https://github.com/GetStream/stream-chat-js/issues/4033)

## [10.4.0](https://github.com/GetStream/stream-chat-js/compare/v10.3.1...v10.4.0) (2026-12-01)

### Bug Fixes

* **ChannelPaginator:** keep hasMoreTail false when recovery reaches the end of the list ([#2046](https://github.com/GetStream/stream-chat-js/issues/2046)) ([d164a78](https://github.com/GetStream/stream-chat-js/commit/d164a7828c8b294ec6e8f456664169e9583cf749))
* **client:** preserve queryChannels defaults when options are undefined (REACT-1593) ([#2036](https://github.com/GetStream/stream-chat-js/issues/2036)) ([84666de](https://github.com/GetStream/stream-chat-js/commit/84666de665061dea6dd4da9f239c9ec702e5eacd))
* **MessageComposer:** skip mention queries whose $autocomplete has no letter or digit ([#2047](https://github.com/GetStream/stream-chat-js/issues/2047)) ([df27ce7](https://github.com/GetStream/stream-chat-js/commit/df27ce7ddcc36f3769859f00b8875ebc5a53c2d8))
* **scheduled-messages:** reject stale copies in the scheduled message lists (CHA-5934) ([#2035](https://github.com/GetStream/stream-chat-js/issues/2035)) ([65c8ac5](https://github.com/GetStream/stream-chat-js/commit/65c8ac5639f8d53dac774a5888948446b9f729de))
* unban user v2 now also support remove_future_channels_ban ([#2011](https://github.com/GetStream/stream-chat-js/issues/2011)) ([c93795f](https://github.com/GetStream/stream-chat-js/commit/c93795ffb91f88ddb7071dd3e2fc2ed2dd1bce6f))

### Features

* add transcribeMessage for on-demand voice transcription ([#2044](https://github.com/GetStream/stream-chat-js/issues/2044)) ([5b5b41f](https://github.com/GetStream/stream-chat-js/commit/5b5b41f274d6368392afb879af28212d365401a5))
* allow scheduling a message with a shared location ([#2016](https://github.com/GetStream/stream-chat-js/issues/2016)) ([10d338e](https://github.com/GetStream/stream-chat-js/commit/10d338e19d389daffbc6ec166ffb354a324b9862))
* **scheduledMessages:** reschedule, optimistic updates and offline support ([#2051](https://github.com/GetStream/stream-chat-js/issues/2051)) ([7ffa6ee](https://github.com/GetStream/stream-chat-js/commit/7ffa6ee2b2c3c150c29e411b8c8915b52b66b793)), closes [#1990](https://github.com/GetStream/stream-chat-js/issues/1990)

## [10.3.1](https://github.com/GetStream/stream-chat-js/compare/v10.3.0...v10.3.1) (2026-11-25)

### Bug Fixes

* **MessageComposer:** send a bounced message again after it is edited ([#2041](https://github.com/GetStream/stream-chat-js/issues/2041)) ([cd1284c](https://github.com/GetStream/stream-chat-js/commit/cd1284c0da85047922f6f3ce393d5fc0f897cdd5)), closes [#1990](https://github.com/GetStream/stream-chat-js/issues/1990)

## [10.3.0](https://github.com/GetStream/stream-chat-js/compare/v10.2.0...v10.3.0) (2026-11-25)

### Features

* add voice transcription fields ([#2030](https://github.com/GetStream/stream-chat-js/issues/2030)) ([26e31b6](https://github.com/GetStream/stream-chat-js/commit/26e31b620f1b83e42e4a7f7e549c933cf5b2c257)), closes [GetStream/chat#19234](https://github.com/GetStream/chat/issues/19234)
* message marks ([#2039](https://github.com/GetStream/stream-chat-js/issues/2039)) ([a33d87a](https://github.com/GetStream/stream-chat-js/commit/a33d87a26c7e2a1676808760e1dfa06fbca1d25e))
* scheduled messages for v10 (CHA-5934) ([#1990](https://github.com/GetStream/stream-chat-js/issues/1990)) ([06624fb](https://github.com/GetStream/stream-chat-js/commit/06624fb0ac0fe84ae5a2699d0e1618135865ee25)), closes [#1951](https://github.com/GetStream/stream-chat-js/issues/1951) [#1915](https://github.com/GetStream/stream-chat-js/issues/1915) [#1956](https://github.com/GetStream/stream-chat-js/issues/1956) [#2035](https://github.com/GetStream/stream-chat-js/issues/2035)

## [10.2.0](https://github.com/GetStream/stream-chat-js/compare/v10.1.1...v10.2.0) (2026-11-19)

### Bug Fixes

* **MessagePaginator:** drop a pending focus signal when another call takes over the shown interval ([#2033](https://github.com/GetStream/stream-chat-js/issues/2033)) ([a916255](https://github.com/GetStream/stream-chat-js/commit/a916255c2101147c0ec8f17d5aa7046c50e14942))

### Features

* **pagination:** expose the direction of the running query as loadingDirection ([#2034](https://github.com/GetStream/stream-chat-js/issues/2034)) ([4054392](https://github.com/GetStream/stream-chat-js/commit/4054392d2b283c5fd39e35f7b829187e7b91f9a4))

## [10.1.1](https://github.com/GetStream/stream-chat-js/compare/v10.1.0...v10.1.1) (2026-11-19)

### Bug Fixes

* **LiveLocationManager:** keep tracking shares when loading the active live locations fails ([#2017](https://github.com/GetStream/stream-chat-js/issues/2017)) ([e92517a](https://github.com/GetStream/stream-chat-js/commit/e92517a1a778de3c162114063818e0d4423891c0))
* **pagination:** settle empty first pages and reset channel lists on query change ([#2027](https://github.com/GetStream/stream-chat-js/issues/2027)) ([f3f41b3](https://github.com/GetStream/stream-chat-js/commit/f3f41b372431b326753d7ec5510d5684e0abf760))

## [10.1.0](https://github.com/GetStream/stream-chat-js/compare/v10.0.2...v10.1.0) (2026-11-17)

### Features

* expose the channel's active member count in v10 (REACT-1376) ([#2001](https://github.com/GetStream/stream-chat-js/issues/2001)) ([99fea1c](https://github.com/GetStream/stream-chat-js/commit/99fea1c23cb4f490f38df457aa3f6e0527a4318f)), closes [#2002](https://github.com/GetStream/stream-chat-js/issues/2002) [GetStream/stream-chat-react#3413](https://github.com/GetStream/stream-chat-react/issues/3413)
* support quiet hours for push notifications in v10 (REACT-1375) ([#1999](https://github.com/GetStream/stream-chat-js/issues/1999)) ([0f5f5c1](https://github.com/GetStream/stream-chat-js/commit/0f5f5c134eca1c5a4c7d4edf2d38b81345e1ab62)), closes [#2000](https://github.com/GetStream/stream-chat-js/issues/2000)

## [10.0.2](https://github.com/GetStream/stream-chat-js/compare/v10.0.1...v10.0.2) (2026-11-11)

### Bug Fixes

* export parsed SDK version for feature detection ([#2012](https://github.com/GetStream/stream-chat-js/issues/2012)) ([e9a9d98](https://github.com/GetStream/stream-chat-js/commit/e9a9d9824ca3e8ef930c020192e7319b8117a591))
* use v2 endpoint for unbanUser ([#2008](https://github.com/GetStream/stream-chat-js/issues/2008)) ([11edde3](https://github.com/GetStream/stream-chat-js/commit/11edde37da3cd25df1c74bd8b954d3d583efee62))

## [10.0.1](https://github.com/GetStream/stream-chat-js/compare/v10.0.0...v10.0.1) (2026-11-09)

### Bug Fixes

* start the newest interval with the first message in a channel loaded empty ([#2007](https://github.com/GetStream/stream-chat-js/issues/2007)) ([d31d789](https://github.com/GetStream/stream-chat-js/commit/d31d7891ac2aae919a1ee0de69e104f82a54f4c2))

## [10.0.0](https://github.com/GetStream/stream-chat-js/compare/v9.55.0...v10.0.0) (2026-11-06)

### ⚠ BREAKING CHANGES

* release v10 from master as latest (#2004)
* `LocalAttachmentMetadata` requires only `id`. `file` and `uploadState` are
optional, so code that reads them from a `LocalAttachment` must handle `undefined`. A `file` must
come with its `uploadState`: `localMetadata: { id, file }` no longer compiles, and an attachment
in that shape from untyped code is no longer sent. An attachment with neither field (a custom type
or `giphy`) is sent as it is, takes no upload slot, and counts as content in `hasSendableData`.
* CustomCommandData is no longer exported. Delete its augmentations and imports. A leftover augmentation still compiles and has no effect, so search for the name rather than relying on tsc. An app that wants a closed set of command names declares its own union. See ai-docs/v10-breaking-changes.md#custom-data-augmentation.
* the client no longer dispatches capabilities.changed and
the name is no longer an EventType. Subscribe to channel.state instead:
channel.state.subscribeWithSelector(({ ownCapabilities }) => ({ ownCapabilities }), fn).
See ai-docs/v10-breaking-changes.md#capabilities-changed-removed.
* AttachmentManager.uploadAttachment() is removed. Retry a failed upload, or upload an attachment you built yourself such as a voice recording, with `attachmentManager.uploadFile(attachment)`. It keeps the attachment's id, fields and position, and runs the pre- and post-upload middleware, which uploadAttachment() skipped. uploadFile() does not check `isUploadEnabled`, so check it first to skip the upload as uploadAttachment() did. uploadFile() always resolves to an attachment: where a result was checked for `undefined`, check `result.localMetadata.uploadState` instead. See ai-docs/v10-breaking-changes.md#upload-attachment-removed.
* the message composer installs the command middlewares by default: createActiveCommandGuardMiddleware and createCommandStringExtractionMiddleware in the text composer chain, createCommandInjectionMiddleware in the composition chain and createDraftCommandInjectionMiddleware in the draft composition chain. Typing `/giphy cats` activates giphy and leaves `cats` in the text, and a command picked with `textComposer.setCommand()` is sent with its name. Delete your own installs of these middlewares. A UI without a command chip removes all four by id: `stream-io/text-composer/active-command-guard` and `stream-io/text-composer/command-string-extraction` from `textComposer.middlewareExecutor`, `stream-io/message-composer-middleware/command-string-injection` from `compositionMiddlewareExecutor` and `stream-io/message-composer-middleware/draft-command-string-injection` from `draftCompositionMiddlewareExecutor`. See ai-docs/v10-breaking-changes.md#composer-command-middlewares-default.
* Channel.watch() resolves with the channel instance to use (the channel, or the instance that superseded it) instead of the server response.
- watch() sends no query for a channel that is already watched and loaded (watchStatus Watching, initialized, and messagePaginator.hasResults) when it passes no options or the same options as the last successful watch() during the current watch; other options send a query. It no longer refreshes a watched channel: use channel.reload(), and load other messages through channel.messagePaginator (jumpToMessage(), toTail(), toHead()).
- A watch() while another with the same options is in flight joins it instead of sending a request.
- Aborting requestOptions.signal ends only that caller's wait; the request is cancelled once every caller waiting for it has aborted.
- Channel.ensureWatched() is removed (v10 release candidates only); call watch().
```

## Changelog

- `Channel.watch()` resolves with the channel and sends no query for a
channel already watched and loaded, unless it asks for options the
current watch was not sent with. `Channel.ensureWatched()` is removed.

🤖 Generated with [Claude Code](https://claude.com/claude-code)
* remove messageSetToAddToIfDoesNotExist and let the message paginator place every page (#1926)
* open api hot fixes (#1927)
* `StreamChatOptions` and `client.options` are removed.
`new StreamChat(key, config)` and `StreamChat.getInstance(key, config)` take
the configuration tree (`DeepPartial<InstanceConfigTree>`) as their second
argument; the `config` wrapper is dropped.
Option moves:
- `allowServerSideConnect`, `axiosRequestConfig`, `baseURL`, `browser`,
  `persistUserOnConnectionFailure` -> `client.<same name>`
- `notifications` -> `client.notificationManager`
- top-level axios fields (`timeout`, `httpsAgent`, ...) ->
  `client.axiosRequestConfig.<key>`
Example: `new StreamChat(key, { client: { allowServerSideConnect: true } })`.
`client.persistUserOnConnectionFailure` is no longer a field (use
`client.config.setConfig('client', { persistUserOnConnectionFailure })`);
`client.browser` and `client.node` are read-only getters.
`baseURL`, `axiosRequestConfig` and `notificationManager` are read at
construction, and the tree copies `axiosRequestConfig` instead of keeping
your object. See v9-to-v10-migration-guide-client-construction.md.
* client.activeChannels is removed; use client.channelManager.get(cid) and client.channelManager.values().
* client.hydrateActiveChannels() is renamed to client.hydrateChannels().
* client.getChannelById() and client.getChannelByMembers() are removed; use client.channel() or client.channelManager.ensure({ type, id?, data? }).
* thread.deactivate() is removed; thread.activate() returns the function that ends the activation.
* channel._disconnect() is renamed to channel.disconnect().
* channel.disconnected is removed; read the read-only channel.pendingDisposal instead, which only channel.disconnect() sets.
* when a channel created from members gets a cid another stored instance already holds, the stored instance stays, as in v9, and the new one is marked channel.supersededBy; if the new one is open and the stored one isn't, its unsent composition moves to the stored one, so UIs holding the new instance should switch to channel.supersededBy.
* channel.initialized is set by query() and create() too, not only by watch().
* channel search results are not watched; watch a result when it is opened.
* MessageSearchSource no longer watches the channels it fetches for its results; watch the channel when a result is opened, e.g. with jumpToMessage(id, { watchChannel: true }).
* adopt TS generator changes (#1896)
* reenable WS fallback (#1889)
* thread paginator and manager revamp (#1888)
* **MessageDeliveryReporter:** The `isLocalUnreadCountEnabled` client option is
removed. Use `channel.readEvents.localUnreadCountEnabled` in the
configuration service instead (see above).
* brand server-sent timestamps as TimestampNS and ship the Date guard (#1884)
* `connection.changed` is removed. Connectivity is published as two state stores
and nothing else: `client.networkConnection.state` for the device and `client.wsConnection.state`
for this client's socket. The event was silent on `closeConnection()` and two error paths, and
held a drop for five seconds; the stores are written on every transition and publish immediately.
* `client.wsConnection` is now a `WSConnection` wrapper rather than the
`StableWSConnection` itself, and is never null. The live socket is `client.wsConnection.connection`,
replaced on every connect; read `isHealthy`, `isConnecting`, `connect()` and `disconnect()` from the
wrapper. `StableWSConnection` is constructed with `{ wsConnection }` instead of `{ client }`.
* `client.defaultWSTimeout` is removed, along with the `WebSocketImpl` and
`wsUrlParams` client options. They move to the socket's configuration as `connectTimeoutMs`,
`webSocketImpl` and `urlParams`, set with `client.config.set({ client: { wsConnection: { … } } })`.
Unlike the fields and options they replace, these survive a reconnect.
* `ThreadManagerState.lastConnectionDropAt` is removed. Read
`client.wsConnection.state.lastUnhealthyAt`, which is written on every status transition,
including the `disconnect()` path the old event was silent about.
* requests that watch a channel or subscribe to presence now wait for a WebSocket
connection id instead of silently returning unwatched data. The gate is in `ApiClient._doRequest`,
so it covers every endpoint carrying `watch` or `presence`, plus `stopWatchingChannel` and
`longPoll`. With no socket open and none being established the request rejects with "No connection
id is available"; an explicit `watch: false` is still honoured, and a caller's `AbortSignal`
abandons the wait. Test fixtures that fake a connected user without a live socket will now throw.
* a UI that renders a "connection lost" banner must hold the drop itself. The
socket's store publishes drops the moment they happen, where the old event delayed them by five
seconds. `client.wsConnection.config.offlineNotificationDisplayDelayMs` (5s) is the shared value to
wait for; nothing in this package acts on it.
* `connection.recovered` is no longer dispatched when the socket drops while a
recovery is running, because every reload in it can have failed. Work keyed off that event will
correctly stop running for recoveries that recovered nothing.
* openapi related clean up (#1870)
* **SearchController:** remove InternalSearchControllerState (#1866)
* remove response date transform (#1849)
* `client.instanceConfigurationService` is replaced by `client.config`,
and the exported class `InstanceConfigurationService` is renamed to
`InstanceConfigurationRegistry`.
* `client.setInstanceConfigurationFunction()` is removed. Register
setup functions with `client.config.setSetupFunction(key, fn)`.
`client.setMessageComposerSetupFunction()` is unchanged.
* the per-class setup types are replaced by generic ones keyed by
instance. Removed: `ChannelSetupFunction`, `ChannelSetupState`,
`ChannelTearDownFunction`, `MessageComposerSetupFunction`, `MessageComposerSetupState`,
`MessageComposerTearDownFunction`, `StreamChatSetupFunction`, `StreamChatSetupState`,
`StreamChatTearDownFunction`, `ThreadSetupFunction`, `ThreadSetupState`,
`ThreadTearDownFunction`, `SetInstanceConfigurationFunctions`,
`SetInstanceConfigurationServiceStates` and `SetupFnOf`. Use `InstanceSetupFunction`,
`InstanceSetupState`, `InstanceSetupTearDownFunction` and `InstanceSetupKey`.
* `ChannelInstanceConfig` is renamed to `ChannelConfig` and
`ThreadInstanceConfig` to `ThreadConfig`.
* `Channel.getConfig()` is removed. Read the server's channel-type
configuration from `channel.serverConfig`, or the resolved configuration from
`channel.config`.
* `client.configs` is renamed to `client.channelServerConfigs` and
`client.configsStore` to `client.channelServerConfigsStore`. Keys are still cids, so
lookups translate directly. Prefer `channel.serverConfig`.
* `channel.config.commands` is renamed to
`channel.config.availableCommands`. The server owns the list, so it is read-only and
absent from the declarative configuration tree.
* `applyCommandValidatorOverride` is no longer exported. Command
validation is configured through the composer's configuration.
* `MessageComposerConfig` gains a required `polls`;
`AttachmentManagerConfig` gains required `enabled` and `customCdn`;
`LocationComposerConfig` gains a required `minShareDurationMs`. A config object
built literally must supply them.
* `linkPreviews.enabled` now defaults to `true`, where it defaulted to
`false`. It is ANDed with the channel type's `url_enrichment`, so `true` means "no
opinion, let the server decide"; the old default double-gated the feature and kept it
off even where the server had enabled it.
* server flags gate the features they describe, ANDed with the
registered value rather than the client value winning: `typingEvents` with
`typing_events`, `readEvents` with `read_events`, `attachments` with `uploads`,
`polls` with `polls`, `location` with `shared_locations`, and `linkPreviews` with
`url_enrichment`. Code that set a flag to `true` and assumed it took effect may now
find the feature off.
* setters no longer discard a write when the server is masking the
field. Previously the setter compared against the effective value, so the write was
dropped and the earlier request was honoured once the server relented. Affects
`linkPreviewsManager.enabled`, `textComposer.enabled`, `textComposer.maxLengthOnEdit`,
`textComposer.maxLengthOnSend` and `attachmentManager.maxNumberOfFilesPerMessage`.
* remove hand-written types and API wrappers (#1836)
* **i18n:** `Streami18n.init()` now rejects when i18next fails to
initialize, where it previously logged and resolved. Callers that ignore
the returned promise will see an unhandled rejection. The instance
remains usable in its degraded English form either way.
`Streami18n.brand` is removed; nothing in either UI SDK read it, and a
custom integration that recognized instances through it should compare
against its own marker or accept the instance it was handed.
* **i18n:** share the translation runtime as stream-chat/i18n (#1830)
* `ChannelManager` keeps its name but is a different class 
table

Co-authored-by: Ivan Sekovanikj <31964049+isekovanic@users.noreply.github.com>
* paginator-based message storage replaces
channel.state.messages and channel.state.last_message_at. The message
list, thread replies and pinned messages are now owned by
channel.messagePaginator, thread.messagePaginator and
channel.pinnedMessagesPaginator. OpenAPI-generated clients replace the
hand-written request/response types. See
docs/breaking-changes-v14-v15.md for the full migration guide.

### Bug Fixes

* accept poll.update data without id ([#1997](https://github.com/GetStream/stream-chat-js/issues/1997)) ([c5863a9](https://github.com/GetStream/stream-chat-js/commit/c5863a9d2ccd44cd6994270ef8d5c3bc4637d21a))
* add docs snippets; fix open api issues ([#1913](https://github.com/GetStream/stream-chat-js/issues/1913)) ([53505e7](https://github.com/GetStream/stream-chat-js/commit/53505e7229f6c42ee39de875a0014f817a2f93eb))
* add messages received after truncate to state ([#1950](https://github.com/GetStream/stream-chat-js/issues/1950)) ([b178379](https://github.com/GetStream/stream-chat-js/commit/b1783797eb771701acfc5b96670633a8ae7da286))
* address code issues found while reviewing v10 source comments ([#1922](https://github.com/GetStream/stream-chat-js/issues/1922)) ([2fc319e](https://github.com/GetStream/stream-chat-js/commit/2fc319ed87556d1980f9971df569d6e29a4f35ce))
* adjust paginator offset when items are removed ([#1842](https://github.com/GetStream/stream-chat-js/issues/1842)) ([61b5a1f](https://github.com/GetStream/stream-chat-js/commit/61b5a1f7b8378a6c0d5d7986b3663f9784d0756f))
* apply thread reloads and queries to the registered thread ([#1929](https://github.com/GetStream/stream-chat-js/issues/1929)) ([acb33c4](https://github.com/GetStream/stream-chat-js/commit/acb33c4909829bbbb7f9ba5810ae8d3514decf80)), closes [#1913](https://github.com/GetStream/stream-chat-js/issues/1913)
* avoid types from NodeJS namespace ([#1947](https://github.com/GetStream/stream-chat-js/issues/1947)) ([68fb042](https://github.com/GetStream/stream-chat-js/commit/68fb042586b0039827a552edc270d0ae557c2fc3))
* bring back reaction apis to channel ([#1906](https://github.com/GetStream/stream-chat-js/issues/1906)) ([d419fe3](https://github.com/GetStream/stream-chat-js/commit/d419fe38a28819c03e3d42d4c5a24f4bca9b146e)), closes [#1897](https://github.com/GetStream/stream-chat-js/issues/1897) [#1897](https://github.com/GetStream/stream-chat-js/issues/1897)
* channel list reconciliation ([#1942](https://github.com/GetStream/stream-chat-js/issues/1942)) ([f7f9ec8](https://github.com/GetStream/stream-chat-js/commit/f7f9ec8b8b39a82bd141ea2675b894ce22d46800))
* channel paginator merging bugs ([#1894](https://github.com/GetStream/stream-chat-js/issues/1894)) ([dbbbd75](https://github.com/GetStream/stream-chat-js/commit/dbbbd750f1073b77b2c9de10657e0eb3462c1832)), closes [#1865](https://github.com/GetStream/stream-chat-js/issues/1865)
* consolidate master and v10 ([#1957](https://github.com/GetStream/stream-chat-js/issues/1957)) ([802a956](https://github.com/GetStream/stream-chat-js/commit/802a956f40231ba0ea44794f8b9778c82aca252a))
* count hidden messages on each side of a jump page ([#1940](https://github.com/GetStream/stream-chat-js/issues/1940)) ([487ac3d](https://github.com/GetStream/stream-chat-js/commit/487ac3d8ffef20d03807b524e94913496b5940c3))
* **deps:** bump [@stream-io](https://github.com/stream-io) toolkit packages to the .mjs/.cjs builds ([#1971](https://github.com/GetStream/stream-chat-js/issues/1971)) ([aa97cf4](https://github.com/GetStream/stream-chat-js/commit/aa97cf44110609057a9fa96eba7eccb4f85cb399)), closes [GetStream/js-toolkit#58](https://github.com/GetStream/js-toolkit/issues/58)
* dispatch connection.recovered on reconnect when recovery is disabled ([#1994](https://github.com/GetStream/stream-chat-js/issues/1994)) ([13bb533](https://github.com/GetStream/stream-chat-js/commit/13bb533744f47f58efbe15c042cee4943d612609))
* docs fixes ([#1949](https://github.com/GetStream/stream-chat-js/issues/1949)) ([4c3e46d](https://github.com/GetStream/stream-chat-js/commit/4c3e46dd3287eac544e172ac7a2fda60c60d2daa))
* drop capabilities.changed; channel.state ownCapabilities is the change signal ([#1992](https://github.com/GetStream/stream-chat-js/issues/1992)) ([6da7713](https://github.com/GetStream/stream-chat-js/commit/6da77137f97c39cd34c2efc2261f496f487f3b58))
* drop server-side remnants, add WS interface ([#1819](https://github.com/GetStream/stream-chat-js/issues/1819)) ([39c0c53](https://github.com/GetStream/stream-chat-js/commit/39c0c53ac7ab48a1b0956b46fc674615a9e4f9b5))
* ensure API errors parsing works even with multiple axios copies ([#1909](https://github.com/GetStream/stream-chat-js/issues/1909)) ([e0cfba9](https://github.com/GetStream/stream-chat-js/commit/e0cfba9caa35a7355085966e3bb7bb79457c2aa8))
* existing messages retry guards ([#1982](https://github.com/GetStream/stream-chat-js/issues/1982)) ([c7c971f](https://github.com/GetStream/stream-chat-js/commit/c7c971fd6d4c2403ed77d6e2a3bde1e8ab9b3c85))
* handle tokenProvider rejection during reconnect token refresh ([#1963](https://github.com/GetStream/stream-chat-js/issues/1963)) ([e22d218](https://github.com/GetStream/stream-chat-js/commit/e22d21843b4ae1650de9cd686f135ea47faf6e8c))
* handle user.updated in threads ([#1979](https://github.com/GetStream/stream-chat-js/issues/1979)) ([9064ffc](https://github.com/GetStream/stream-chat-js/commit/9064ffc87f8a7886c0bcdc6bcc8c714c191f2814))
* **i18n:** reject from init() and drop the Streami18n brand static ([#1839](https://github.com/GetStream/stream-chat-js/issues/1839)) ([67bb1c7](https://github.com/GetStream/stream-chat-js/commit/67bb1c74b3a8054109220f6c050746f60da983a0))
* install the command middlewares in the composer by default ([#1985](https://github.com/GetStream/stream-chat-js/issues/1985)) ([1dc25e2](https://github.com/GetStream/stream-chat-js/commit/1dc25e21dde50c06aff38e3ffb6ee5f1f1a7199d))
* issues found by the RN e2e tests ([#1996](https://github.com/GetStream/stream-chat-js/issues/1996)) ([f5d1a2d](https://github.com/GetStream/stream-chat-js/commit/f5d1a2d6c1d10a5791d36a9035cd6d538794ecd0))
* jump to thread reply bug ([#1948](https://github.com/GetStream/stream-chat-js/issues/1948)) ([5ec1b07](https://github.com/GetStream/stream-chat-js/commit/5ec1b0757bf1891effb53984d64d8939e01af40e))
* let an edit clear all custom fields ([#1983](https://github.com/GetStream/stream-chat-js/issues/1983)) ([9437b09](https://github.com/GetStream/stream-chat-js/commit/9437b093d1702afaf0a14161ec4855b81c0a9cf4))
* narrow channel.state.typing to typing.start events ([#1960](https://github.com/GetStream/stream-chat-js/issues/1960)) ([acb2345](https://github.com/GetStream/stream-chat-js/commit/acb23450db193181e75d7f331abdc1cb73778a51)), closes [#1920](https://github.com/GetStream/stream-chat-js/issues/1920)
* notify channel state subscribers on watcher, ban and member removal events ([#1977](https://github.com/GetStream/stream-chat-js/issues/1977)) ([3a7be78](https://github.com/GetStream/stream-chat-js/commit/3a7be785220f58fce6265b2bf81f93018bb87299))
* odd edge cases for channel list recovery ([#1966](https://github.com/GetStream/stream-chat-js/issues/1966)) ([dbc2468](https://github.com/GetStream/stream-chat-js/commit/dbc2468db567d92c2ae45516681454939e0aebd1))
* offline db hydration race conditions ([#1865](https://github.com/GetStream/stream-chat-js/issues/1865)) ([a4587e1](https://github.com/GetStream/stream-chat-js/commit/a4587e10c9a51eb684881d1eb8ba2ce01a9e73d0))
* open api hot fixes ([#1927](https://github.com/GetStream/stream-chat-js/issues/1927)) ([4fb4b52](https://github.com/GetStream/stream-chat-js/commit/4fb4b52662d5c03c28ee07ae94aac2edb9b5ea19))
* optimistic updates for translated messages ([#1975](https://github.com/GetStream/stream-chat-js/issues/1975)) ([91fc290](https://github.com/GetStream/stream-chat-js/commit/91fc290e593f344ebaae58747c6039954ac210d7))
* **pagination:** count a page set with setItems as loaded, even when empty ([#1995](https://github.com/GetStream/stream-chat-js/issues/1995)) ([bfff3c8](https://github.com/GetStream/stream-chat-js/commit/bfff3c851c18f094e221aba0108cdc274bc471f6))
* **pagination:** keep loaded items when filterQueryResults empties a later page ([#1986](https://github.com/GetStream/stream-chat-js/issues/1986)) ([78a32c3](https://github.com/GetStream/stream-chat-js/commit/78a32c3d1240fcccf708d90dc76dc74efa54d299))
* **paginator:** correct windows filled by hydration rather than by a query ([#1860](https://github.com/GetStream/stream-chat-js/issues/1860)) ([93b6fa0](https://github.com/GetStream/stream-chat-js/commit/93b6fa0d8148b1acff234c857a5a84268cfbfd4e))
* **paginator:** do not issue the first-page query twice ([#1858](https://github.com/GetStream/stream-chat-js/issues/1858)) ([6462cef](https://github.com/GetStream/stream-chat-js/commit/6462cefea294d53a282a66bd08142345fa5279b3))
* pass full request options to hydration query ([#1959](https://github.com/GetStream/stream-chat-js/issues/1959)) ([489774b](https://github.com/GetStream/stream-chat-js/commit/489774ba7f3342dcfc8c5072bd496d59a4c8faf9))
* pending task folding ([#1873](https://github.com/GetStream/stream-chat-js/issues/1873)) ([028f6e8](https://github.com/GetStream/stream-chat-js/commit/028f6e834345be7d6fcd95501dee4c450a2112e7))
* **poll:** keep translations from poll.updated in the poll state ([#1937](https://github.com/GetStream/stream-chat-js/issues/1937)) ([e47b75a](https://github.com/GetStream/stream-chat-js/commit/e47b75a0fca4baea926265708033dbc7ebe24749)), closes [#1878](https://github.com/GetStream/stream-chat-js/issues/1878)
* post-merge/OAPI-reconciliation adjustments ([#1812](https://github.com/GetStream/stream-chat-js/issues/1812)) ([5073c67](https://github.com/GetStream/stream-chat-js/commit/5073c676fb8c53bb2cb0fdd54e51f99beb7e6b95))
* reconnect past connection timeout ([#1874](https://github.com/GetStream/stream-chat-js/issues/1874)) ([2004a83](https://github.com/GetStream/stream-chat-js/commit/2004a831b7785efb2ae093a21188a02abd21a199)), closes [#1760](https://github.com/GetStream/stream-chat-js/issues/1760)
* regenerate api layer (fix generated filter types) ([#1827](https://github.com/GetStream/stream-chat-js/issues/1827)) ([e540d88](https://github.com/GetStream/stream-chat-js/commit/e540d883c764dcecd7e767702a85bd23dc5b69d2))
* remove CustomCommandData ([#1989](https://github.com/GetStream/stream-chat-js/issues/1989)) ([f737d61](https://github.com/GetStream/stream-chat-js/commit/f737d61993d87d45e730b6887389d648af3bed18))
* respect predefined filters from db ([#1869](https://github.com/GetStream/stream-chat-js/issues/1869)) ([cbc7707](https://github.com/GetStream/stream-chat-js/commit/cbc77072170329deb4f9ce22314db6a8743d9b75))
* restore composer custom data from drafts and edits, keep custom on edit ([#1978](https://github.com/GetStream/stream-chat-js/issues/1978)) ([51ddcad](https://github.com/GetStream/stream-chat-js/commit/51ddcad8149729145a992ab86341859e9f5f8a49))
* **search:** match message text by word prefix in MessageSearchSource ([#1987](https://github.com/GetStream/stream-chat-js/issues/1987)) ([ef58ef5](https://github.com/GetStream/stream-chat-js/commit/ef58ef56fdd63c76077431c360fa13e5d42502cd))
* send the read request regardless of read receipt privacy settings in v10 ([#1855](https://github.com/GetStream/stream-chat-js/issues/1855)) ([3b24387](https://github.com/GetStream/stream-chat-js/commit/3b2438711e92d9861814b815f91e6bcfd3fdade2))
* set thread cursor when initied from setItems ([#1898](https://github.com/GetStream/stream-chat-js/issues/1898)) ([63bef43](https://github.com/GetStream/stream-chat-js/commit/63bef437cb37d7b036d554f79a1e4b00e4826480))
* signal api ([#1828](https://github.com/GetStream/stream-chat-js/issues/1828)) ([9032b1a](https://github.com/GetStream/stream-chat-js/commit/9032b1a6d1408f96053b6cd0bcff92bdea0828b3))
* stability and perf fixes ([#1910](https://github.com/GetStream/stream-chat-js/issues/1910)) ([080af2c](https://github.com/GetStream/stream-chat-js/commit/080af2c3e0f3abbf883291dfcb9c5c69cdb842ce))
* unread snapshot count, pinned replies, joined and invite filters, read events check ([#1981](https://github.com/GetStream/stream-chat-js/issues/1981)) ([1247d10](https://github.com/GetStream/stream-chat-js/commit/1247d1035879baa02225b06a71d29f0c5a4206b8))
* v10 in depth review hotfixes ([#1920](https://github.com/GetStream/stream-chat-js/issues/1920)) ([98a298d](https://github.com/GetStream/stream-chat-js/commit/98a298dc0d4222d733b1bb5d88141c811218e57d))
* v10 regressions found in side-by-side QA ([#1965](https://github.com/GetStream/stream-chat-js/issues/1965)) ([b87d598](https://github.com/GetStream/stream-chat-js/commit/b87d5984a91627dd10c979a900f5cc81816777f7))

### Features

* add instance configuration service ([#1831](https://github.com/GetStream/stream-chat-js/issues/1831)) ([434966c](https://github.com/GetStream/stream-chat-js/commit/434966c266d357f2889c30ce8d98deee42dd50f4))
* add message/channel paginator stack with thread minimal-init and state stores ([#1795](https://github.com/GetStream/stream-chat-js/issues/1795)) ([62f0507](https://github.com/GetStream/stream-chat-js/commit/62f050786dc153b89920d59aacecaf5f051fbaed))
* adopt TS generator changes ([#1896](https://github.com/GetStream/stream-chat-js/issues/1896)) ([82af6de](https://github.com/GetStream/stream-chat-js/commit/82af6de1842c25bfb9049229f88fff9c58c7fefb))
* brand server-sent timestamps as TimestampNS and ship the Date guard ([#1884](https://github.com/GetStream/stream-chat-js/issues/1884)) ([e51198a](https://github.com/GetStream/stream-chat-js/commit/e51198aa89322564d49246ed3ff763b6d19fe136)), closes [GetStream/chat#17356](https://github.com/GetStream/chat/issues/17356) [GetStream/chat#17460](https://github.com/GetStream/chat/issues/17460) [#17356](https://github.com/GetStream/stream-chat-js/issues/17356) [GetStream/stream-chat-react#3297](https://github.com/GetStream/stream-chat-react/issues/3297) [GetStream/stream-chat-react-native#3822](https://github.com/GetStream/stream-chat-react-native/issues/3822) [GetStream/chat#17425](https://github.com/GetStream/chat/issues/17425)
* channel state migration ([#1834](https://github.com/GetStream/stream-chat-js/issues/1834)) ([9876add](https://github.com/GetStream/stream-chat-js/commit/9876add7e2a66bba5d5287545c56f1c36ccc555d))
* connection recovery ([#1841](https://github.com/GetStream/stream-chat-js/issues/1841)) ([8ec9a9d](https://github.com/GetStream/stream-chat-js/commit/8ec9a9d36592e1fa9ff1841e5337b1ce955e15c5))
* destructive reconciliation ([#1822](https://github.com/GetStream/stream-chat-js/issues/1822)) ([3c46fbf](https://github.com/GetStream/stream-chat-js/commit/3c46fbfc3a840bfd73ccad9dd2f22a200d015d10))
* establish network connection observer services ([#1859](https://github.com/GetStream/stream-chat-js/issues/1859)) ([4c46949](https://github.com/GetStream/stream-chat-js/commit/4c4694964c244c6f16efa937b766f198685b3ce8))
* generalize entity store in V10 ([#1814](https://github.com/GetStream/stream-chat-js/issues/1814)) ([d066ba0](https://github.com/GetStream/stream-chat-js/commit/d066ba0db126b1fe13f949f1d9e697a93d1b2248))
* **i18n:** share the translation runtime as stream-chat/i18n ([#1830](https://github.com/GetStream/stream-chat-js/issues/1830)) ([40cf062](https://github.com/GetStream/stream-chat-js/commit/40cf0629cbe033a8d8c9615fd886cb7d20dd29bc)), closes [GetStream/stream-chat-react#3271](https://github.com/GetStream/stream-chat-react/issues/3271) [GetStream/stream-chat-react-native#3777](https://github.com/GetStream/stream-chat-react-native/issues/3777)
* integrate OpenAPI generated clients ([#1760](https://github.com/GetStream/stream-chat-js/issues/1760)) ([0776bc4](https://github.com/GetStream/stream-chat-js/commit/0776bc460598a91afb91d4d04d3281a562073f13))
* let AttachmentManager.uploadFile retry an existing attachment ([#1991](https://github.com/GetStream/stream-chat-js/issues/1991)) ([cf8b1fa](https://github.com/GetStream/stream-chat-js/commit/cf8b1fa94330901c1ab15aac5564565c95252723))
* let integrators send a poll with the message by removing the poll-only middleware ([#1970](https://github.com/GetStream/stream-chat-js/issues/1970)) ([b515849](https://github.com/GetStream/stream-chat-js/commit/b51584960c204be4f051678d5845ba0a2436c6f4)), closes [GetStream/stream-chat-react#3365](https://github.com/GetStream/stream-chat-react/issues/3365)
* message pruning ([696f56f](https://github.com/GetStream/stream-chat-js/commit/696f56fc1dd87515061a35f0204577c3e7ce9784))
* message pruning ([#1875](https://github.com/GetStream/stream-chat-js/issues/1875)) ([d4d2c6c](https://github.com/GetStream/stream-chat-js/commit/d4d2c6cc0ab6a82681c83cc91b20069bd5a12406))
* **MessageComposer:** add send and update message API ([#1881](https://github.com/GetStream/stream-chat-js/issues/1881)) ([95b2502](https://github.com/GetStream/stream-chat-js/commit/95b25025c36354eb136afb8688d17e7b404afcb0))
* **MessageComposer:** reference the composer on upload notifications ([#1871](https://github.com/GetStream/stream-chat-js/issues/1871)) ([d520fc1](https://github.com/GetStream/stream-chat-js/commit/d520fc1e14849bddb00703d10262f0b3ac22a0a0))
* **messageDelivery:** report receipt state from the furthest cursor ([#1883](https://github.com/GetStream/stream-chat-js/issues/1883)) ([79f3ac1](https://github.com/GetStream/stream-chat-js/commit/79f3ac14880a615617471a75c757713f0fbc610b))
* **MessageDeliveryReporter:** mark channel read locally when local read count tracking are enabled ([#1886](https://github.com/GetStream/stream-chat-js/issues/1886)) ([439a018](https://github.com/GetStream/stream-chat-js/commit/439a018d1ef11f9b6ca2231269573d6d333060a2))
* migrate ChannelPaginatorsOrchestrator to ChannelManager ([#1813](https://github.com/GetStream/stream-chat-js/issues/1813)) ([c694930](https://github.com/GetStream/stream-chat-js/commit/c6949300aba166b24eff7fe83339a1644abeeb04))
* move to WS API v2 ([#1833](https://github.com/GetStream/stream-chat-js/issues/1833)) ([d530f43](https://github.com/GetStream/stream-chat-js/commit/d530f438954213d3dcb2a00bc9c6c81e0f7bb3e8))
* **NotificationManager:** add ensureTimeout for callers that cannot know if notification was already triggered ([#1872](https://github.com/GetStream/stream-chat-js/issues/1872)) ([e5d06aa](https://github.com/GetStream/stream-chat-js/commit/e5d06aa598b34d18f9714025d71849418742c1ab))
* openapi related clean up ([#1870](https://github.com/GetStream/stream-chat-js/issues/1870)) ([b3fa906](https://github.com/GetStream/stream-chat-js/commit/b3fa90610bb0fe949bc13ab9e7b10fc71fb23d66))
* optimistic reactions ([#1808](https://github.com/GetStream/stream-chat-js/issues/1808)) ([54740f1](https://github.com/GetStream/stream-chat-js/commit/54740f18f47f94559f5dd87c1877619820fcecf9))
* poll optimistic votes v10 port ([#1904](https://github.com/GetStream/stream-chat-js/issues/1904)) ([143446b](https://github.com/GetStream/stream-chat-js/commit/143446bf57b66bdda85d3b1ef68a01bac6348c6e))
* port search improvements ([#1829](https://github.com/GetStream/stream-chat-js/issues/1829)) ([7276299](https://github.com/GetStream/stream-chat-js/commit/7276299b5aad632ed44317aa78a38a91f81b9e5f)), closes [#1823](https://github.com/GetStream/stream-chat-js/issues/1823)
* reenable WS fallback ([#1889](https://github.com/GetStream/stream-chat-js/issues/1889)) ([45841cc](https://github.com/GetStream/stream-chat-js/commit/45841cc6c4417bd2592b8c81ccac01f021cb7443))
* regenerate from latest api spec; docs sync ([#1969](https://github.com/GetStream/stream-chat-js/issues/1969)) ([ae1e86a](https://github.com/GetStream/stream-chat-js/commit/ae1e86a0b64075c7dda70977fa6eac765b78f7d5))
* regenerate from latest open api spec ([#1821](https://github.com/GetStream/stream-chat-js/issues/1821)) ([22344ca](https://github.com/GetStream/stream-chat-js/commit/22344ca2304258e31ac805fe7651ce7db91a8294))
* regenerate open api spec + improve tooling ([#1824](https://github.com/GetStream/stream-chat-js/issues/1824)) ([a3198e7](https://github.com/GetStream/stream-chat-js/commit/a3198e7059b20d666ac6bc56900762e0d41a6f68))
* release v10 from master as latest ([#2004](https://github.com/GetStream/stream-chat-js/issues/2004)) ([40ead99](https://github.com/GetStream/stream-chat-js/commit/40ead99aa38917823e2a48af67aa3f750cf8ed65)), closes [#2003](https://github.com/GetStream/stream-chat-js/issues/2003) [#1476](https://github.com/GetStream/stream-chat-js/issues/1476) [#1938](https://github.com/GetStream/stream-chat-js/issues/1938) [#1937](https://github.com/GetStream/stream-chat-js/issues/1937) [#1962](https://github.com/GetStream/stream-chat-js/issues/1962) [#1963](https://github.com/GetStream/stream-chat-js/issues/1963) [#1944](https://github.com/GetStream/stream-chat-js/issues/1944) [#1952](https://github.com/GetStream/stream-chat-js/issues/1952) [#1953](https://github.com/GetStream/stream-chat-js/issues/1953) [#1954](https://github.com/GetStream/stream-chat-js/issues/1954) [#1957](https://github.com/GetStream/stream-chat-js/issues/1957) [#1976](https://github.com/GetStream/stream-chat-js/issues/1976) [#1908](https://github.com/GetStream/stream-chat-js/issues/1908) [#2003](https://github.com/GetStream/stream-chat-js/issues/2003)
* remaining optimistic updates ([#1843](https://github.com/GetStream/stream-chat-js/issues/1843)) ([808b2c8](https://github.com/GetStream/stream-chat-js/commit/808b2c8740d8ade7ab97e4d7d91247029a2d0919))
* remove hand-written types and API wrappers ([#1836](https://github.com/GetStream/stream-chat-js/issues/1836)) ([dc49a78](https://github.com/GetStream/stream-chat-js/commit/dc49a78d9cff9ddec4bcc97a178c230fba97cdad))
* remove handwritten upload methods; align method names ([#1832](https://github.com/GetStream/stream-chat-js/issues/1832)) ([1a6bdb8](https://github.com/GetStream/stream-chat-js/commit/1a6bdb875aa20d657a5c5c71dc6f0b822d28f6c8))
* remove messageSetToAddToIfDoesNotExist and let the message paginator place every page ([#1926](https://github.com/GetStream/stream-chat-js/issues/1926)) ([2b7960d](https://github.com/GetStream/stream-chat-js/commit/2b7960db6700137a7d36370fa406f3bbc7e132c5))
* remove response date transform ([#1849](https://github.com/GetStream/stream-chat-js/issues/1849)) ([ef5dcc6](https://github.com/GetStream/stream-chat-js/commit/ef5dcc6175c26bf89ab423e0bf1caab1de3473bd))
* replace StreamChat.activeChannels with entity item index for loaded channels ([#1901](https://github.com/GetStream/stream-chat-js/issues/1901)) ([ec9178a](https://github.com/GetStream/stream-chat-js/commit/ec9178a958418b3cef5bb0aed22bfb73a43318bf))
* replace StreamChatOptions with the configuration tree ([#1911](https://github.com/GetStream/stream-chat-js/issues/1911)) ([f05b861](https://github.com/GetStream/stream-chat-js/commit/f05b8613dea45f599c5c63bbfaeb6a77492332cf))
* send and count attachments with nothing to upload ([#1993](https://github.com/GetStream/stream-chat-js/issues/1993)) ([b2dfb8a](https://github.com/GetStream/stream-chat-js/commit/b2dfb8aacd1e17b5015291f55944485920d87360)), closes [ai-docs/v10-breaking-changes.md#non-upload-attachments](https://github.com/ai-docs/v10-breaking-changes.md/issues/non-upload-attachments)
* settle pending attachment uploads ([#1880](https://github.com/GetStream/stream-chat-js/issues/1880)) ([59f5869](https://github.com/GetStream/stream-chat-js/commit/59f5869f7011ec6800666e443d521da21bae0983))
* thread paginator and manager revamp ([#1888](https://github.com/GetStream/stream-chat-js/issues/1888)) ([d1562aa](https://github.com/GetStream/stream-chat-js/commit/d1562aa61d45402af715edd11ee42aa97e484456))
* update to latest api spec ([461eb24](https://github.com/GetStream/stream-chat-js/commit/461eb24363e365407f37bd45c16739287ff72b64))
* update to latest API spec ([#2005](https://github.com/GetStream/stream-chat-js/issues/2005)) ([5668f20](https://github.com/GetStream/stream-chat-js/commit/5668f208d156a69c1508136e668ef84777f5a459))
* v10 ([cd3141e](https://github.com/GetStream/stream-chat-js/commit/cd3141efe47b49cf83d3d58725bb8ed3b4f88f08))

### Refactors

* call the paginator intervals intervals, not windows ([#1939](https://github.com/GetStream/stream-chat-js/issues/1939)) ([69aa18a](https://github.com/GetStream/stream-chat-js/commit/69aa18af74554e1e36f7660c871521a0cbc792f0))
* **channel:** remove no-op overrides, dead branch and redundant id guards ([#1936](https://github.com/GetStream/stream-chat-js/issues/1936)) ([050953e](https://github.com/GetStream/stream-chat-js/commit/050953e0873a41f8c2667302fe2739c724b18932)), closes [#1870](https://github.com/GetStream/stream-chat-js/issues/1870)
* **i18n:** move the translation runtime to @stream-io/i18n ([#1861](https://github.com/GetStream/stream-chat-js/issues/1861)) ([45f45bd](https://github.com/GetStream/stream-chat-js/commit/45f45bd579df7391eb9cbec14deccd695c204cd6))
* make Channel.watch() watch a channel only when it is not watched and loaded ([#1943](https://github.com/GetStream/stream-chat-js/issues/1943)) ([3c363cb](https://github.com/GetStream/stream-chat-js/commit/3c363cbd84d2f33a2916f0f52b72f32d1428aac1))
* **SearchController:** remove InternalSearchControllerState ([#1866](https://github.com/GetStream/stream-chat-js/issues/1866)) ([fc64f7f](https://github.com/GetStream/stream-chat-js/commit/fc64f7fba9f0956840decfe69f3588bbb58d1eda))
* simplify optimistic updates ([#1897](https://github.com/GetStream/stream-chat-js/issues/1897)) ([8b84f02](https://github.com/GetStream/stream-chat-js/commit/8b84f026bcaf271c632b2ff3974e1809ae7718b7)), closes [#1882](https://github.com/GetStream/stream-chat-js/issues/1882)
* unify message operation apis ([#1882](https://github.com/GetStream/stream-chat-js/issues/1882)) ([2ed1c75](https://github.com/GetStream/stream-chat-js/commit/2ed1c75a1b15c55322d57226af60cc95fd724715))

### Performance Improvements

* store publish amplification ([#1876](https://github.com/GetStream/stream-chat-js/issues/1876)) ([d93ee7d](https://github.com/GetStream/stream-chat-js/commit/d93ee7de18cf32da690798804ba46ec59a5fdceb))

## [10.0.0-rc.35](https://github.com/GetStream/stream-chat-js/compare/v10.0.0-rc.34...v10.0.0-rc.35) (2026-11-06)

### Bug Fixes

* accept poll.update data without id ([#1997](https://github.com/GetStream/stream-chat-js/issues/1997)) ([c5863a9](https://github.com/GetStream/stream-chat-js/commit/c5863a9d2ccd44cd6994270ef8d5c3bc4637d21a))

### Features

* update to latest API spec ([#2005](https://github.com/GetStream/stream-chat-js/issues/2005)) ([5668f20](https://github.com/GetStream/stream-chat-js/commit/5668f208d156a69c1508136e668ef84777f5a459))

## [10.0.0-rc.34](https://github.com/GetStream/stream-chat-js/compare/v10.0.0-rc.33...v10.0.0-rc.34) (2026-11-05)

### Bug Fixes

* issues found by the RN e2e tests ([#1996](https://github.com/GetStream/stream-chat-js/issues/1996)) ([f5d1a2d](https://github.com/GetStream/stream-chat-js/commit/f5d1a2d6c1d10a5791d36a9035cd6d538794ecd0))
* **pagination:** count a page set with setItems as loaded, even when empty ([#1995](https://github.com/GetStream/stream-chat-js/issues/1995)) ([bfff3c8](https://github.com/GetStream/stream-chat-js/commit/bfff3c851c18f094e221aba0108cdc274bc471f6))

## [10.0.0-rc.33](https://github.com/GetStream/stream-chat-js/compare/v10.0.0-rc.32...v10.0.0-rc.33) (2026-11-05)

### ⚠ BREAKING CHANGES

* `LocalAttachmentMetadata` requires only `id`. `file` and `uploadState` are
optional, so code that reads them from a `LocalAttachment` must handle `undefined`. A `file` must
come with its `uploadState`: `localMetadata: { id, file }` no longer compiles, and an attachment
in that shape from untyped code is no longer sent. An attachment with neither field (a custom type
or `giphy`) is sent as it is, takes no upload slot, and counts as content in `hasSendableData`.
* CustomCommandData is no longer exported. Delete its augmentations and imports. A leftover augmentation still compiles and has no effect, so search for the name rather than relying on tsc. An app that wants a closed set of command names declares its own union. See ai-docs/v10-breaking-changes.md#custom-data-augmentation.

### Bug Fixes

* dispatch connection.recovered on reconnect when recovery is disabled ([#1994](https://github.com/GetStream/stream-chat-js/issues/1994)) ([13bb533](https://github.com/GetStream/stream-chat-js/commit/13bb533744f47f58efbe15c042cee4943d612609))
* remove CustomCommandData ([#1989](https://github.com/GetStream/stream-chat-js/issues/1989)) ([f737d61](https://github.com/GetStream/stream-chat-js/commit/f737d61993d87d45e730b6887389d648af3bed18))

### Features

* send and count attachments with nothing to upload ([#1993](https://github.com/GetStream/stream-chat-js/issues/1993)) ([b2dfb8a](https://github.com/GetStream/stream-chat-js/commit/b2dfb8aacd1e17b5015291f55944485920d87360)), closes [ai-docs/v10-breaking-changes.md#non-upload-attachments](https://github.com/ai-docs/v10-breaking-changes.md/issues/non-upload-attachments)
* update to latest api spec ([461eb24](https://github.com/GetStream/stream-chat-js/commit/461eb24363e365407f37bd45c16739287ff72b64))

## [10.0.0-rc.32](https://github.com/GetStream/stream-chat-js/compare/v10.0.0-rc.31...v10.0.0-rc.32) (2026-11-04)

### ⚠ BREAKING CHANGES

* the client no longer dispatches capabilities.changed and
the name is no longer an EventType. Subscribe to channel.state instead:
channel.state.subscribeWithSelector(({ ownCapabilities }) => ({ ownCapabilities }), fn).
See ai-docs/v10-breaking-changes.md#capabilities-changed-removed.
* AttachmentManager.uploadAttachment() is removed. Retry a failed upload, or upload an attachment you built yourself such as a voice recording, with `attachmentManager.uploadFile(attachment)`. It keeps the attachment's id, fields and position, and runs the pre- and post-upload middleware, which uploadAttachment() skipped. uploadFile() does not check `isUploadEnabled`, so check it first to skip the upload as uploadAttachment() did. uploadFile() always resolves to an attachment: where a result was checked for `undefined`, check `result.localMetadata.uploadState` instead. See ai-docs/v10-breaking-changes.md#upload-attachment-removed.

### Bug Fixes

* drop capabilities.changed; channel.state ownCapabilities is the change signal ([#1992](https://github.com/GetStream/stream-chat-js/issues/1992)) ([6da7713](https://github.com/GetStream/stream-chat-js/commit/6da77137f97c39cd34c2efc2261f496f487f3b58))

### Features

* let AttachmentManager.uploadFile retry an existing attachment ([#1991](https://github.com/GetStream/stream-chat-js/issues/1991)) ([cf8b1fa](https://github.com/GetStream/stream-chat-js/commit/cf8b1fa94330901c1ab15aac5564565c95252723))

## [10.0.0-rc.31](https://github.com/GetStream/stream-chat-js/compare/v10.0.0-rc.30...v10.0.0-rc.31) (2026-11-03)

### ⚠ BREAKING CHANGES

* the message composer installs the command middlewares by default: createActiveCommandGuardMiddleware and createCommandStringExtractionMiddleware in the text composer chain, createCommandInjectionMiddleware in the composition chain and createDraftCommandInjectionMiddleware in the draft composition chain. Typing `/giphy cats` activates giphy and leaves `cats` in the text, and a command picked with `textComposer.setCommand()` is sent with its name. Delete your own installs of these middlewares. A UI without a command chip removes all four by id: `stream-io/text-composer/active-command-guard` and `stream-io/text-composer/command-string-extraction` from `textComposer.middlewareExecutor`, `stream-io/message-composer-middleware/command-string-injection` from `compositionMiddlewareExecutor` and `stream-io/message-composer-middleware/draft-command-string-injection` from `draftCompositionMiddlewareExecutor`. See ai-docs/v10-breaking-changes.md#composer-command-middlewares-default.

### Bug Fixes

* existing messages retry guards ([#1982](https://github.com/GetStream/stream-chat-js/issues/1982)) ([c7c971f](https://github.com/GetStream/stream-chat-js/commit/c7c971fd6d4c2403ed77d6e2a3bde1e8ab9b3c85))
* install the command middlewares in the composer by default ([#1985](https://github.com/GetStream/stream-chat-js/issues/1985)) ([1dc25e2](https://github.com/GetStream/stream-chat-js/commit/1dc25e21dde50c06aff38e3ffb6ee5f1f1a7199d))
* let an edit clear all custom fields ([#1983](https://github.com/GetStream/stream-chat-js/issues/1983)) ([9437b09](https://github.com/GetStream/stream-chat-js/commit/9437b093d1702afaf0a14161ec4855b81c0a9cf4))
* **pagination:** keep loaded items when filterQueryResults empties a later page ([#1986](https://github.com/GetStream/stream-chat-js/issues/1986)) ([78a32c3](https://github.com/GetStream/stream-chat-js/commit/78a32c3d1240fcccf708d90dc76dc74efa54d299))
* **search:** match message text by word prefix in MessageSearchSource ([#1987](https://github.com/GetStream/stream-chat-js/issues/1987)) ([ef58ef5](https://github.com/GetStream/stream-chat-js/commit/ef58ef56fdd63c76077431c360fa13e5d42502cd))

## [10.0.0-rc.30](https://github.com/GetStream/stream-chat-js/compare/v10.0.0-rc.29...v10.0.0-rc.30) (2026-11-02)

### Bug Fixes

* handle user.updated in threads ([#1979](https://github.com/GetStream/stream-chat-js/issues/1979)) ([9064ffc](https://github.com/GetStream/stream-chat-js/commit/9064ffc87f8a7886c0bcdc6bcc8c714c191f2814))
* notify channel state subscribers on watcher, ban and member removal events ([#1977](https://github.com/GetStream/stream-chat-js/issues/1977)) ([3a7be78](https://github.com/GetStream/stream-chat-js/commit/3a7be785220f58fce6265b2bf81f93018bb87299))
* optimistic updates for translated messages ([#1975](https://github.com/GetStream/stream-chat-js/issues/1975)) ([91fc290](https://github.com/GetStream/stream-chat-js/commit/91fc290e593f344ebaae58747c6039954ac210d7))
* restore composer custom data from drafts and edits, keep custom on edit ([#1978](https://github.com/GetStream/stream-chat-js/issues/1978)) ([51ddcad](https://github.com/GetStream/stream-chat-js/commit/51ddcad8149729145a992ab86341859e9f5f8a49))
* unread snapshot count, pinned replies, joined and invite filters, read events check ([#1981](https://github.com/GetStream/stream-chat-js/issues/1981)) ([1247d10](https://github.com/GetStream/stream-chat-js/commit/1247d1035879baa02225b06a71d29f0c5a4206b8))

## [10.0.0-rc.29](https://github.com/GetStream/stream-chat-js/compare/v10.0.0-rc.28...v10.0.0-rc.29) (2026-11-02)

### Features

* let integrators send a poll with the message by removing the poll-only middleware ([#1970](https://github.com/GetStream/stream-chat-js/issues/1970)) ([b515849](https://github.com/GetStream/stream-chat-js/commit/b51584960c204be4f051678d5845ba0a2436c6f4)), closes [GetStream/stream-chat-react#3365](https://github.com/GetStream/stream-chat-react/issues/3365)

## [10.0.0-rc.28](https://github.com/GetStream/stream-chat-js/compare/v10.0.0-rc.27...v10.0.0-rc.28) (2026-10-30)

### Bug Fixes

* **deps:** bump [@stream-io](https://github.com/stream-io) toolkit packages to the .mjs/.cjs builds ([#1971](https://github.com/GetStream/stream-chat-js/issues/1971)) ([aa97cf4](https://github.com/GetStream/stream-chat-js/commit/aa97cf44110609057a9fa96eba7eccb4f85cb399)), closes [GetStream/js-toolkit#58](https://github.com/GetStream/js-toolkit/issues/58)
* v10 regressions found in side-by-side QA ([#1965](https://github.com/GetStream/stream-chat-js/issues/1965)) ([b87d598](https://github.com/GetStream/stream-chat-js/commit/b87d5984a91627dd10c979a900f5cc81816777f7))

## [10.0.0-rc.27](https://github.com/GetStream/stream-chat-js/compare/v10.0.0-rc.26...v10.0.0-rc.27) (2026-10-30)

### Bug Fixes

* consolidate master and v10 ([#1957](https://github.com/GetStream/stream-chat-js/issues/1957)) ([802a956](https://github.com/GetStream/stream-chat-js/commit/802a956f40231ba0ea44794f8b9778c82aca252a))
* handle tokenProvider rejection during reconnect token refresh ([#1963](https://github.com/GetStream/stream-chat-js/issues/1963)) ([e22d218](https://github.com/GetStream/stream-chat-js/commit/e22d21843b4ae1650de9cd686f135ea47faf6e8c))
* narrow channel.state.typing to typing.start events ([#1960](https://github.com/GetStream/stream-chat-js/issues/1960)) ([acb2345](https://github.com/GetStream/stream-chat-js/commit/acb23450db193181e75d7f331abdc1cb73778a51)), closes [#1920](https://github.com/GetStream/stream-chat-js/issues/1920)
* odd edge cases for channel list recovery ([#1966](https://github.com/GetStream/stream-chat-js/issues/1966)) ([dbc2468](https://github.com/GetStream/stream-chat-js/commit/dbc2468db567d92c2ae45516681454939e0aebd1))
* pass full request options to hydration query ([#1959](https://github.com/GetStream/stream-chat-js/issues/1959)) ([489774b](https://github.com/GetStream/stream-chat-js/commit/489774ba7f3342dcfc8c5072bd496d59a4c8faf9))

### Features

* regenerate from latest api spec; docs sync ([#1969](https://github.com/GetStream/stream-chat-js/issues/1969)) ([ae1e86a](https://github.com/GetStream/stream-chat-js/commit/ae1e86a0b64075c7dda70977fa6eac765b78f7d5))

## [10.0.0-rc.26](https://github.com/GetStream/stream-chat-js/compare/v10.0.0-rc.25...v10.0.0-rc.26) (2026-10-27)

### Bug Fixes

* add messages received after truncate to state ([#1950](https://github.com/GetStream/stream-chat-js/issues/1950)) ([b178379](https://github.com/GetStream/stream-chat-js/commit/b1783797eb771701acfc5b96670633a8ae7da286))
* avoid types from NodeJS namespace ([#1947](https://github.com/GetStream/stream-chat-js/issues/1947)) ([68fb042](https://github.com/GetStream/stream-chat-js/commit/68fb042586b0039827a552edc270d0ae557c2fc3))
* docs fixes ([#1949](https://github.com/GetStream/stream-chat-js/issues/1949)) ([4c3e46d](https://github.com/GetStream/stream-chat-js/commit/4c3e46dd3287eac544e172ac7a2fda60c60d2daa))
* jump to thread reply bug ([#1948](https://github.com/GetStream/stream-chat-js/issues/1948)) ([5ec1b07](https://github.com/GetStream/stream-chat-js/commit/5ec1b0757bf1891effb53984d64d8939e01af40e))

## [10.0.0-rc.25](https://github.com/GetStream/stream-chat-js/compare/v10.0.0-rc.24...v10.0.0-rc.25) (2026-10-26)

### ⚠ BREAKING CHANGES

* Channel.watch() resolves with the channel instance to use (the channel, or the instance that superseded it) instead of the server response.
- watch() sends no query for a channel that is already watched and loaded (watchStatus Watching, initialized, and messagePaginator.hasResults) when it passes no options or the same options as the last successful watch() during the current watch; other options send a query. It no longer refreshes a watched channel: use channel.reload(), and load other messages through channel.messagePaginator (jumpToMessage(), toTail(), toHead()).
- A watch() while another with the same options is in flight joins it instead of sending a request.
- Aborting requestOptions.signal ends only that caller's wait; the request is cancelled once every caller waiting for it has aborted.
- Channel.ensureWatched() is removed (v10 release candidates only); call watch().
```

## Changelog

- `Channel.watch()` resolves with the channel and sends no query for a
channel already watched and loaded, unless it asks for options the
current watch was not sent with. `Channel.ensureWatched()` is removed.

🤖 Generated with [Claude Code](https://claude.com/claude-code)

### Bug Fixes

* channel list reconciliation ([#1942](https://github.com/GetStream/stream-chat-js/issues/1942)) ([f7f9ec8](https://github.com/GetStream/stream-chat-js/commit/f7f9ec8b8b39a82bd141ea2675b894ce22d46800))
* count hidden messages on each side of a jump page ([#1940](https://github.com/GetStream/stream-chat-js/issues/1940)) ([487ac3d](https://github.com/GetStream/stream-chat-js/commit/487ac3d8ffef20d03807b524e94913496b5940c3))
* **poll:** keep translations from poll.updated in the poll state ([#1937](https://github.com/GetStream/stream-chat-js/issues/1937)) ([e47b75a](https://github.com/GetStream/stream-chat-js/commit/e47b75a0fca4baea926265708033dbc7ebe24749)), closes [#1878](https://github.com/GetStream/stream-chat-js/issues/1878)

### Refactors

* call the paginator intervals intervals, not windows ([#1939](https://github.com/GetStream/stream-chat-js/issues/1939)) ([69aa18a](https://github.com/GetStream/stream-chat-js/commit/69aa18af74554e1e36f7660c871521a0cbc792f0))
* **channel:** remove no-op overrides, dead branch and redundant id guards ([#1936](https://github.com/GetStream/stream-chat-js/issues/1936)) ([050953e](https://github.com/GetStream/stream-chat-js/commit/050953e0873a41f8c2667302fe2739c724b18932)), closes [#1870](https://github.com/GetStream/stream-chat-js/issues/1870)
* make Channel.watch() watch a channel only when it is not watched and loaded ([#1943](https://github.com/GetStream/stream-chat-js/issues/1943)) ([3c363cb](https://github.com/GetStream/stream-chat-js/commit/3c363cbd84d2f33a2916f0f52b72f32d1428aac1))

## [10.0.0-rc.24](https://github.com/GetStream/stream-chat-js/compare/v10.0.0-rc.23...v10.0.0-rc.24) (2026-10-22)

### ⚠ BREAKING CHANGES

* remove messageSetToAddToIfDoesNotExist and let the message paginator place every page (#1926)
* open api hot fixes (#1927)

### Bug Fixes

* apply thread reloads and queries to the registered thread ([#1929](https://github.com/GetStream/stream-chat-js/issues/1929)) ([acb33c4](https://github.com/GetStream/stream-chat-js/commit/acb33c4909829bbbb7f9ba5810ae8d3514decf80)), closes [#1913](https://github.com/GetStream/stream-chat-js/issues/1913)
* open api hot fixes ([#1927](https://github.com/GetStream/stream-chat-js/issues/1927)) ([4fb4b52](https://github.com/GetStream/stream-chat-js/commit/4fb4b52662d5c03c28ee07ae94aac2edb9b5ea19))

### Features

* remove messageSetToAddToIfDoesNotExist and let the message paginator place every page ([#1926](https://github.com/GetStream/stream-chat-js/issues/1926)) ([2b7960d](https://github.com/GetStream/stream-chat-js/commit/2b7960db6700137a7d36370fa406f3bbc7e132c5))

## [10.0.0-rc.23](https://github.com/GetStream/stream-chat-js/compare/v10.0.0-rc.22...v10.0.0-rc.23) (2026-10-20)

### Bug Fixes

* add docs snippets; fix open api issues ([#1913](https://github.com/GetStream/stream-chat-js/issues/1913)) ([53505e7](https://github.com/GetStream/stream-chat-js/commit/53505e7229f6c42ee39de875a0014f817a2f93eb))
* address code issues found while reviewing v10 source comments ([#1922](https://github.com/GetStream/stream-chat-js/issues/1922)) ([2fc319e](https://github.com/GetStream/stream-chat-js/commit/2fc319ed87556d1980f9971df569d6e29a4f35ce))
* v10 in depth review hotfixes ([#1920](https://github.com/GetStream/stream-chat-js/issues/1920)) ([98a298d](https://github.com/GetStream/stream-chat-js/commit/98a298dc0d4222d733b1bb5d88141c811218e57d))

## [10.0.0-rc.22](https://github.com/GetStream/stream-chat-js/compare/v10.0.0-rc.21...v10.0.0-rc.22) (2026-10-16)

### ⚠ BREAKING CHANGES

* `StreamChatOptions` and `client.options` are removed.
`new StreamChat(key, config)` and `StreamChat.getInstance(key, config)` take
the configuration tree (`DeepPartial<InstanceConfigTree>`) as their second
argument; the `config` wrapper is dropped.
Option moves:
- `allowServerSideConnect`, `axiosRequestConfig`, `baseURL`, `browser`,
  `persistUserOnConnectionFailure` -> `client.<same name>`
- `notifications` -> `client.notificationManager`
- top-level axios fields (`timeout`, `httpsAgent`, ...) ->
  `client.axiosRequestConfig.<key>`
Example: `new StreamChat(key, { client: { allowServerSideConnect: true } })`.
`client.persistUserOnConnectionFailure` is no longer a field (use
`client.config.setConfig('client', { persistUserOnConnectionFailure })`);
`client.browser` and `client.node` are read-only getters.
`baseURL`, `axiosRequestConfig` and `notificationManager` are read at
construction, and the tree copies `axiosRequestConfig` instead of keeping
your object. See v9-to-v10-migration-guide-client-construction.md.

### Bug Fixes

* don't override local message attachments in createLinkPreviewsCo… ([#1885](https://github.com/GetStream/stream-chat-js/issues/1885)) ([2aa5144](https://github.com/GetStream/stream-chat-js/commit/2aa5144eb4e3767dea704bebcee2985e2a2f8955))
* ensure API errors parsing works even with multiple axios copies ([#1909](https://github.com/GetStream/stream-chat-js/issues/1909)) ([e0cfba9](https://github.com/GetStream/stream-chat-js/commit/e0cfba9caa35a7355085966e3bb7bb79457c2aa8))
* stability and perf fixes ([#1910](https://github.com/GetStream/stream-chat-js/issues/1910)) ([080af2c](https://github.com/GetStream/stream-chat-js/commit/080af2c3e0f3abbf883291dfcb9c5c69cdb842ce))
* type fixes from docs check; add docs snippet runner ([#1902](https://github.com/GetStream/stream-chat-js/issues/1902)) ([2095fc1](https://github.com/GetStream/stream-chat-js/commit/2095fc155912e34a7c0540c546be3c862d66d617))
* type issues from platform docs check; add docs snippet test for the platform docs ([#1914](https://github.com/GetStream/stream-chat-js/issues/1914)) ([c7706d2](https://github.com/GetStream/stream-chat-js/commit/c7706d223873895204562857d9a7ad329a237ad0))
* **types:** add before_message_send_hook_system_messages to app settings response ([#1887](https://github.com/GetStream/stream-chat-js/issues/1887)) ([724b4f7](https://github.com/GetStream/stream-chat-js/commit/724b4f7b13b5b24b9d09f40aa7512be1c4f44d3a))

### Features

* add poll translation i18n fields ([#1878](https://github.com/GetStream/stream-chat-js/issues/1878)) ([9d396e5](https://github.com/GetStream/stream-chat-js/commit/9d396e552d7049b83675805770101fc4a70d64a7)), closes [GetStream/chat#17029](https://github.com/GetStream/chat/issues/17029)
* poll optimistic updates ([#1895](https://github.com/GetStream/stream-chat-js/issues/1895)) ([e3dac59](https://github.com/GetStream/stream-chat-js/commit/e3dac594bc9c0f61f3654d63a5f010548814a572))
* replace StreamChatOptions with the configuration tree ([#1911](https://github.com/GetStream/stream-chat-js/issues/1911)) ([f05b861](https://github.com/GetStream/stream-chat-js/commit/f05b8613dea45f599c5c63bbfaeb6a77492332cf))

## [10.0.0-rc.21](https://github.com/GetStream/stream-chat-js/compare/v10.0.0-rc.20...v10.0.0-rc.21) (2026-10-09)

### Bug Fixes

* bring back reaction apis to channel ([#1906](https://github.com/GetStream/stream-chat-js/issues/1906)) ([d419fe3](https://github.com/GetStream/stream-chat-js/commit/d419fe38a28819c03e3d42d4c5a24f4bca9b146e)), closes [#1897](https://github.com/GetStream/stream-chat-js/issues/1897) [#1897](https://github.com/GetStream/stream-chat-js/issues/1897)

## [10.0.0-rc.20](https://github.com/GetStream/stream-chat-js/compare/v10.0.0-rc.19...v10.0.0-rc.20) (2026-10-09)

### ⚠ BREAKING CHANGES

* client.activeChannels is removed; use client.channelManager.get(cid) and client.channelManager.values().
* client.hydrateActiveChannels() is renamed to client.hydrateChannels().
* client.getChannelById() and client.getChannelByMembers() are removed; use client.channel() or client.channelManager.ensure({ type, id?, data? }).
* thread.deactivate() is removed; thread.activate() returns the function that ends the activation.
* channel._disconnect() is renamed to channel.disconnect().
* channel.disconnected is removed; read the read-only channel.pendingDisposal instead, which only channel.disconnect() sets.
* when a channel created from members gets a cid another stored instance already holds, the stored instance stays, as in v9, and the new one is marked channel.supersededBy; if the new one is open and the stored one isn't, its unsent composition moves to the stored one, so UIs holding the new instance should switch to channel.supersededBy.
* channel.initialized is set by query() and create() too, not only by watch().
* channel search results are not watched; watch a result when it is opened.
* MessageSearchSource no longer watches the channels it fetches for its results; watch the channel when a result is opened, e.g. with jumpToMessage(id, { watchChannel: true }).

### Features

* replace StreamChat.activeChannels with entity item index for loaded channels ([#1901](https://github.com/GetStream/stream-chat-js/issues/1901)) ([ec9178a](https://github.com/GetStream/stream-chat-js/commit/ec9178a958418b3cef5bb0aed22bfb73a43318bf))

## [10.0.0-rc.19](https://github.com/GetStream/stream-chat-js/compare/v10.0.0-rc.18...v10.0.0-rc.19) (2026-10-06)

### Features

* poll optimistic votes v10 port ([#1904](https://github.com/GetStream/stream-chat-js/issues/1904)) ([143446b](https://github.com/GetStream/stream-chat-js/commit/143446bf57b66bdda85d3b1ef68a01bac6348c6e))

### Refactors

* simplify optimistic updates ([#1897](https://github.com/GetStream/stream-chat-js/issues/1897)) ([8b84f02](https://github.com/GetStream/stream-chat-js/commit/8b84f026bcaf271c632b2ff3974e1809ae7718b7)), closes [#1882](https://github.com/GetStream/stream-chat-js/issues/1882)

## [10.0.0-rc.18](https://github.com/GetStream/stream-chat-js/compare/v10.0.0-rc.17...v10.0.0-rc.18) (2026-10-05)

### ⚠ BREAKING CHANGES

* adopt TS generator changes (#1896)

### Bug Fixes

* set thread cursor when initied from setItems ([#1898](https://github.com/GetStream/stream-chat-js/issues/1898)) ([63bef43](https://github.com/GetStream/stream-chat-js/commit/63bef437cb37d7b036d554f79a1e4b00e4826480))

### Features

* adopt TS generator changes ([#1896](https://github.com/GetStream/stream-chat-js/issues/1896)) ([82af6de](https://github.com/GetStream/stream-chat-js/commit/82af6de1842c25bfb9049229f88fff9c58c7fefb))

## [10.0.0-rc.17](https://github.com/GetStream/stream-chat-js/compare/v10.0.0-rc.16...v10.0.0-rc.17) (2026-10-01)

### ⚠ BREAKING CHANGES

* reenable WS fallback (#1889)

### Features

* reenable WS fallback ([#1889](https://github.com/GetStream/stream-chat-js/issues/1889)) ([45841cc](https://github.com/GetStream/stream-chat-js/commit/45841cc6c4417bd2592b8c81ccac01f021cb7443))

## [10.0.0-rc.16](https://github.com/GetStream/stream-chat-js/compare/v10.0.0-rc.15...v10.0.0-rc.16) (2026-09-30)

### ⚠ BREAKING CHANGES

* thread paginator and manager revamp (#1888)

### Bug Fixes

* channel paginator merging bugs ([#1894](https://github.com/GetStream/stream-chat-js/issues/1894)) ([dbbbd75](https://github.com/GetStream/stream-chat-js/commit/dbbbd750f1073b77b2c9de10657e0eb3462c1832)), closes [#1865](https://github.com/GetStream/stream-chat-js/issues/1865)

### Features

* thread paginator and manager revamp ([#1888](https://github.com/GetStream/stream-chat-js/issues/1888)) ([d1562aa](https://github.com/GetStream/stream-chat-js/commit/d1562aa61d45402af715edd11ee42aa97e484456))

## [10.0.0-rc.15](https://github.com/GetStream/stream-chat-js/compare/v10.0.0-rc.14...v10.0.0-rc.15) (2026-09-25)

### ⚠ BREAKING CHANGES

* **MessageDeliveryReporter:** The `isLocalUnreadCountEnabled` client option is
removed. Use `channel.readEvents.localUnreadCountEnabled` in the
configuration service instead (see above).

### Features

* **MessageDeliveryReporter:** mark channel read locally when local read count tracking are enabled ([#1886](https://github.com/GetStream/stream-chat-js/issues/1886)) ([439a018](https://github.com/GetStream/stream-chat-js/commit/439a018d1ef11f9b6ca2231269573d6d333060a2))

## [10.0.0-rc.14](https://github.com/GetStream/stream-chat-js/compare/v10.0.0-rc.13...v10.0.0-rc.14) (2026-09-24)

### ⚠ BREAKING CHANGES

* brand server-sent timestamps as TimestampNS and ship the Date guard (#1884)

### Features

* brand server-sent timestamps as TimestampNS and ship the Date guard ([#1884](https://github.com/GetStream/stream-chat-js/issues/1884)) ([e51198a](https://github.com/GetStream/stream-chat-js/commit/e51198aa89322564d49246ed3ff763b6d19fe136)), closes [GetStream/chat#17356](https://github.com/GetStream/chat/issues/17356) [GetStream/chat#17460](https://github.com/GetStream/chat/issues/17460) [#17356](https://github.com/GetStream/stream-chat-js/issues/17356) [GetStream/stream-chat-react#3297](https://github.com/GetStream/stream-chat-react/issues/3297) [GetStream/stream-chat-react-native#3822](https://github.com/GetStream/stream-chat-react-native/issues/3822) [GetStream/chat#17425](https://github.com/GetStream/chat/issues/17425)

## [10.0.0-rc.13](https://github.com/GetStream/stream-chat-js/compare/v10.0.0-rc.12...v10.0.0-rc.13) (2026-09-23)

### Features

* **MessageComposer:** add send and update message API ([#1881](https://github.com/GetStream/stream-chat-js/issues/1881)) ([95b2502](https://github.com/GetStream/stream-chat-js/commit/95b25025c36354eb136afb8688d17e7b404afcb0))
* **messageDelivery:** report receipt state from the furthest cursor ([#1883](https://github.com/GetStream/stream-chat-js/issues/1883)) ([79f3ac1](https://github.com/GetStream/stream-chat-js/commit/79f3ac14880a615617471a75c757713f0fbc610b))
* settle pending attachment uploads ([#1880](https://github.com/GetStream/stream-chat-js/issues/1880)) ([59f5869](https://github.com/GetStream/stream-chat-js/commit/59f5869f7011ec6800666e443d521da21bae0983))

### Refactors

* unify message operation apis ([#1882](https://github.com/GetStream/stream-chat-js/issues/1882)) ([2ed1c75](https://github.com/GetStream/stream-chat-js/commit/2ed1c75a1b15c55322d57226af60cc95fd724715))

### Performance Improvements

* store publish amplification ([#1876](https://github.com/GetStream/stream-chat-js/issues/1876)) ([d93ee7d](https://github.com/GetStream/stream-chat-js/commit/d93ee7de18cf32da690798804ba46ec59a5fdceb))

## [10.0.0-rc.12](https://github.com/GetStream/stream-chat-js/compare/v10.0.0-rc.11...v10.0.0-rc.12) (2026-09-18)

### ⚠ BREAKING CHANGES

* `connection.changed` is removed. Connectivity is published as two state stores
and nothing else: `client.networkConnection.state` for the device and `client.wsConnection.state`
for this client's socket. The event was silent on `closeConnection()` and two error paths, and
held a drop for five seconds; the stores are written on every transition and publish immediately.
* `client.wsConnection` is now a `WSConnection` wrapper rather than the
`StableWSConnection` itself, and is never null. The live socket is `client.wsConnection.connection`,
replaced on every connect; read `isHealthy`, `isConnecting`, `connect()` and `disconnect()` from the
wrapper. `StableWSConnection` is constructed with `{ wsConnection }` instead of `{ client }`.
* `client.defaultWSTimeout` is removed, along with the `WebSocketImpl` and
`wsUrlParams` client options. They move to the socket's configuration as `connectTimeoutMs`,
`webSocketImpl` and `urlParams`, set with `client.config.set({ client: { wsConnection: { … } } })`.
Unlike the fields and options they replace, these survive a reconnect.
* `ThreadManagerState.lastConnectionDropAt` is removed. Read
`client.wsConnection.state.lastUnhealthyAt`, which is written on every status transition,
including the `disconnect()` path the old event was silent about.
* requests that watch a channel or subscribe to presence now wait for a WebSocket
connection id instead of silently returning unwatched data. The gate is in `ApiClient._doRequest`,
so it covers every endpoint carrying `watch` or `presence`, plus `stopWatchingChannel` and
`longPoll`. With no socket open and none being established the request rejects with "No connection
id is available"; an explicit `watch: false` is still honoured, and a caller's `AbortSignal`
abandons the wait. Test fixtures that fake a connected user without a live socket will now throw.
* a UI that renders a "connection lost" banner must hold the drop itself. The
socket's store publishes drops the moment they happen, where the old event delayed them by five
seconds. `client.wsConnection.config.offlineNotificationDisplayDelayMs` (5s) is the shared value to
wait for; nothing in this package acts on it.
* `connection.recovered` is no longer dispatched when the socket drops while a
recovery is running, because every reload in it can have failed. Work keyed off that event will
correctly stop running for recoveries that recovered nothing.
* openapi related clean up (#1870)

### Bug Fixes

* add missing app config fields to AppSettingsAPIResponse ([#1854](https://github.com/GetStream/stream-chat-js/issues/1854)) ([18bc3cf](https://github.com/GetStream/stream-chat-js/commit/18bc3cf7acbabdfd957f1e092821f68b81ea456e))
* do not reset channel unread count on thread read ([#1835](https://github.com/GetStream/stream-chat-js/issues/1835)) ([79fbf54](https://github.com/GetStream/stream-chat-js/commit/79fbf54c56cad9979c9fe44f8ca299c6d53d39d7))
* hanging wsPromise after closeConnection ([#1868](https://github.com/GetStream/stream-chat-js/issues/1868)) ([b4e7a89](https://github.com/GetStream/stream-chat-js/commit/b4e7a89459ae38ed025b1ae7ffe91f061cf22ecd)), closes [#1122](https://github.com/GetStream/stream-chat-js/issues/1122) [#1863](https://github.com/GetStream/stream-chat-js/issues/1863)
* isolate event listener errors from the dispatch loop ([#1850](https://github.com/GetStream/stream-chat-js/issues/1850)) ([dc56e57](https://github.com/GetStream/stream-chat-js/commit/dc56e57e5610b9fc02094080554964967707b3a8))
* reconnect past connection timeout ([#1874](https://github.com/GetStream/stream-chat-js/issues/1874)) ([2004a83](https://github.com/GetStream/stream-chat-js/commit/2004a831b7785efb2ae093a21188a02abd21a199)), closes [#1760](https://github.com/GetStream/stream-chat-js/issues/1760)
* send the read request regardless of read receipt privacy settings ([#1853](https://github.com/GetStream/stream-chat-js/issues/1853)) ([59d8f31](https://github.com/GetStream/stream-chat-js/commit/59d8f3138c386a518dfefbda6bd66aebc1237c35))

### Features

* **client:** support custom_set and custom_unset in batch channel update ([#1856](https://github.com/GetStream/stream-chat-js/issues/1856)) ([d05c2f5](https://github.com/GetStream/stream-chat-js/commit/d05c2f56d1264a884584657683e65eea8b1a5cc1))
* establish network connection observer services ([#1859](https://github.com/GetStream/stream-chat-js/issues/1859)) ([4c46949](https://github.com/GetStream/stream-chat-js/commit/4c4694964c244c6f16efa937b766f198685b3ce8))
* message pruning ([696f56f](https://github.com/GetStream/stream-chat-js/commit/696f56fc1dd87515061a35f0204577c3e7ce9784))
* message pruning ([#1875](https://github.com/GetStream/stream-chat-js/issues/1875)) ([d4d2c6c](https://github.com/GetStream/stream-chat-js/commit/d4d2c6cc0ab6a82681c83cc91b20069bd5a12406))
* **MessageComposer:** add composition middleware for pending attachment uploads ([#1845](https://github.com/GetStream/stream-chat-js/issues/1845)) ([68e5d69](https://github.com/GetStream/stream-chat-js/commit/68e5d69336a400434db76a34b46fc0efcd781e85))
* openapi related clean up ([#1870](https://github.com/GetStream/stream-chat-js/issues/1870)) ([b3fa906](https://github.com/GetStream/stream-chat-js/commit/b3fa90610bb0fe949bc13ab9e7b10fc71fb23d66))

## [10.0.0-rc.11](https://github.com/GetStream/stream-chat-js/compare/v10.0.0-rc.10...v10.0.0-rc.11) (2026-09-16)

### ⚠ BREAKING CHANGES

* **SearchController:** remove InternalSearchControllerState (#1866)

### Bug Fixes

* offline db hydration race conditions ([#1865](https://github.com/GetStream/stream-chat-js/issues/1865)) ([a4587e1](https://github.com/GetStream/stream-chat-js/commit/a4587e10c9a51eb684881d1eb8ba2ce01a9e73d0))
* pending task folding ([#1873](https://github.com/GetStream/stream-chat-js/issues/1873)) ([028f6e8](https://github.com/GetStream/stream-chat-js/commit/028f6e834345be7d6fcd95501dee4c450a2112e7))
* respect predefined filters from db ([#1869](https://github.com/GetStream/stream-chat-js/issues/1869)) ([cbc7707](https://github.com/GetStream/stream-chat-js/commit/cbc77072170329deb4f9ce22314db6a8743d9b75))

### Features

* **MessageComposer:** reference the composer on upload notifications ([#1871](https://github.com/GetStream/stream-chat-js/issues/1871)) ([d520fc1](https://github.com/GetStream/stream-chat-js/commit/d520fc1e14849bddb00703d10262f0b3ac22a0a0))
* **NotificationManager:** add ensureTimeout for callers that cannot know if notification was already triggered ([#1872](https://github.com/GetStream/stream-chat-js/issues/1872)) ([e5d06aa](https://github.com/GetStream/stream-chat-js/commit/e5d06aa598b34d18f9714025d71849418742c1ab))

### Refactors

* **SearchController:** remove InternalSearchControllerState ([#1866](https://github.com/GetStream/stream-chat-js/issues/1866)) ([fc64f7f](https://github.com/GetStream/stream-chat-js/commit/fc64f7fba9f0956840decfe69f3588bbb58d1eda))

## [10.0.0-rc.10](https://github.com/GetStream/stream-chat-js/compare/v10.0.0-rc.9...v10.0.0-rc.10) (2026-09-11)

### Bug Fixes

* **paginator:** correct windows filled by hydration rather than by a query ([#1860](https://github.com/GetStream/stream-chat-js/issues/1860)) ([93b6fa0](https://github.com/GetStream/stream-chat-js/commit/93b6fa0d8148b1acff234c857a5a84268cfbfd4e))
* **paginator:** do not issue the first-page query twice ([#1858](https://github.com/GetStream/stream-chat-js/issues/1858)) ([6462cef](https://github.com/GetStream/stream-chat-js/commit/6462cefea294d53a282a66bd08142345fa5279b3))
* send the read request regardless of read receipt privacy settings in v10 ([#1855](https://github.com/GetStream/stream-chat-js/issues/1855)) ([3b24387](https://github.com/GetStream/stream-chat-js/commit/3b2438711e92d9861814b815f91e6bcfd3fdade2))

### Refactors

* **i18n:** move the translation runtime to @stream-io/i18n ([#1861](https://github.com/GetStream/stream-chat-js/issues/1861)) ([45f45bd](https://github.com/GetStream/stream-chat-js/commit/45f45bd579df7391eb9cbec14deccd695c204cd6))

## [10.0.0-rc.9](https://github.com/GetStream/stream-chat-js/compare/v10.0.0-rc.8...v10.0.0-rc.9) (2026-09-03)

### ⚠ BREAKING CHANGES

* remove response date transform (#1849)

### Features

* remove response date transform ([#1849](https://github.com/GetStream/stream-chat-js/issues/1849)) ([ef5dcc6](https://github.com/GetStream/stream-chat-js/commit/ef5dcc6175c26bf89ab423e0bf1caab1de3473bd))

## [10.0.0-rc.8](https://github.com/GetStream/stream-chat-js/compare/v10.0.0-rc.7...v10.0.0-rc.8) (2026-08-27)

### Bug Fixes

* adjust paginator offset when items are removed ([#1842](https://github.com/GetStream/stream-chat-js/issues/1842)) ([61b5a1f](https://github.com/GetStream/stream-chat-js/commit/61b5a1f7b8378a6c0d5d7986b3663f9784d0756f))

### Features

* connection recovery ([#1841](https://github.com/GetStream/stream-chat-js/issues/1841)) ([8ec9a9d](https://github.com/GetStream/stream-chat-js/commit/8ec9a9d36592e1fa9ff1841e5337b1ce955e15c5))
* remaining optimistic updates ([#1843](https://github.com/GetStream/stream-chat-js/issues/1843)) ([808b2c8](https://github.com/GetStream/stream-chat-js/commit/808b2c8740d8ade7ab97e4d7d91247029a2d0919))

## [10.0.0-rc.7](https://github.com/GetStream/stream-chat-js/compare/v10.0.0-rc.6...v10.0.0-rc.7) (2026-08-21)

### ⚠ BREAKING CHANGES

* `client.instanceConfigurationService` is replaced by `client.config`,
and the exported class `InstanceConfigurationService` is renamed to
`InstanceConfigurationRegistry`.
* `client.setInstanceConfigurationFunction()` is removed. Register
setup functions with `client.config.setSetupFunction(key, fn)`.
`client.setMessageComposerSetupFunction()` is unchanged.
* the per-class setup types are replaced by generic ones keyed by
instance. Removed: `ChannelSetupFunction`, `ChannelSetupState`,
`ChannelTearDownFunction`, `MessageComposerSetupFunction`, `MessageComposerSetupState`,
`MessageComposerTearDownFunction`, `StreamChatSetupFunction`, `StreamChatSetupState`,
`StreamChatTearDownFunction`, `ThreadSetupFunction`, `ThreadSetupState`,
`ThreadTearDownFunction`, `SetInstanceConfigurationFunctions`,
`SetInstanceConfigurationServiceStates` and `SetupFnOf`. Use `InstanceSetupFunction`,
`InstanceSetupState`, `InstanceSetupTearDownFunction` and `InstanceSetupKey`.
* `ChannelInstanceConfig` is renamed to `ChannelConfig` and
`ThreadInstanceConfig` to `ThreadConfig`.
* `Channel.getConfig()` is removed. Read the server's channel-type
configuration from `channel.serverConfig`, or the resolved configuration from
`channel.config`.
* `client.configs` is renamed to `client.channelServerConfigs` and
`client.configsStore` to `client.channelServerConfigsStore`. Keys are still cids, so
lookups translate directly. Prefer `channel.serverConfig`.
* `channel.config.commands` is renamed to
`channel.config.availableCommands`. The server owns the list, so it is read-only and
absent from the declarative configuration tree.
* `applyCommandValidatorOverride` is no longer exported. Command
validation is configured through the composer's configuration.
* `MessageComposerConfig` gains a required `polls`;
`AttachmentManagerConfig` gains required `enabled` and `customCdn`;
`LocationComposerConfig` gains a required `minShareDurationMs`. A config object
built literally must supply them.
* `linkPreviews.enabled` now defaults to `true`, where it defaulted to
`false`. It is ANDed with the channel type's `url_enrichment`, so `true` means "no
opinion, let the server decide"; the old default double-gated the feature and kept it
off even where the server had enabled it.
* server flags gate the features they describe, ANDed with the
registered value rather than the client value winning: `typingEvents` with
`typing_events`, `readEvents` with `read_events`, `attachments` with `uploads`,
`polls` with `polls`, `location` with `shared_locations`, and `linkPreviews` with
`url_enrichment`. Code that set a flag to `true` and assumed it took effect may now
find the feature off.
* setters no longer discard a write when the server is masking the
field. Previously the setter compared against the effective value, so the write was
dropped and the earlier request was honoured once the server relented. Affects
`linkPreviewsManager.enabled`, `textComposer.enabled`, `textComposer.maxLengthOnEdit`,
`textComposer.maxLengthOnSend` and `attachmentManager.maxNumberOfFilesPerMessage`.

### Features

* add instance configuration service ([#1831](https://github.com/GetStream/stream-chat-js/issues/1831)) ([434966c](https://github.com/GetStream/stream-chat-js/commit/434966c266d357f2889c30ce8d98deee42dd50f4))
* channel state migration ([#1834](https://github.com/GetStream/stream-chat-js/issues/1834)) ([9876add](https://github.com/GetStream/stream-chat-js/commit/9876add7e2a66bba5d5287545c56f1c36ccc555d))

## [10.0.0-rc.6](https://github.com/GetStream/stream-chat-js/compare/v10.0.0-rc.5...v10.0.0-rc.6) (2026-08-21)

### ⚠ BREAKING CHANGES

* remove hand-written types and API wrappers (#1836)
* **i18n:** `Streami18n.init()` now rejects when i18next fails to
initialize, where it previously logged and resolved. Callers that ignore
the returned promise will see an unhandled rejection. The instance
remains usable in its degraded English form either way.
`Streami18n.brand` is removed; nothing in either UI SDK read it, and a
custom integration that recognized instances through it should compare
against its own marker or accept the instance it was handed.

### Bug Fixes

* **i18n:** reject from init() and drop the Streami18n brand static ([#1839](https://github.com/GetStream/stream-chat-js/issues/1839)) ([67bb1c7](https://github.com/GetStream/stream-chat-js/commit/67bb1c74b3a8054109220f6c050746f60da983a0))

### Features

* remove hand-written types and API wrappers ([#1836](https://github.com/GetStream/stream-chat-js/issues/1836)) ([dc49a78](https://github.com/GetStream/stream-chat-js/commit/dc49a78d9cff9ddec4bcc97a178c230fba97cdad))

## [10.0.0-rc.5](https://github.com/GetStream/stream-chat-js/compare/v10.0.0-rc.4...v10.0.0-rc.5) (2026-08-20)

### ⚠ BREAKING CHANGES

* **i18n:** share the translation runtime as stream-chat/i18n (#1830)

### Features

* **i18n:** share the translation runtime as stream-chat/i18n ([#1830](https://github.com/GetStream/stream-chat-js/issues/1830)) ([40cf062](https://github.com/GetStream/stream-chat-js/commit/40cf0629cbe033a8d8c9615fd886cb7d20dd29bc)), closes [GetStream/stream-chat-react#3271](https://github.com/GetStream/stream-chat-react/issues/3271) [GetStream/stream-chat-react-native#3777](https://github.com/GetStream/stream-chat-react-native/issues/3777)

## [10.0.0-rc.4](https://github.com/GetStream/stream-chat-js/compare/v10.0.0-rc.3...v10.0.0-rc.4) (2026-08-19)

### Features

* move to WS API v2 ([#1833](https://github.com/GetStream/stream-chat-js/issues/1833)) ([d530f43](https://github.com/GetStream/stream-chat-js/commit/d530f438954213d3dcb2a00bc9c6c81e0f7bb3e8))
* remove handwritten upload methods; align method names ([#1832](https://github.com/GetStream/stream-chat-js/issues/1832)) ([1a6bdb8](https://github.com/GetStream/stream-chat-js/commit/1a6bdb875aa20d657a5c5c71dc6f0b822d28f6c8))

## [10.0.0-rc.3](https://github.com/GetStream/stream-chat-js/compare/v10.0.0-rc.2...v10.0.0-rc.3) (2026-08-19)

### Bug Fixes

* drop server-side remnants, add WS interface ([#1819](https://github.com/GetStream/stream-chat-js/issues/1819)) ([39c0c53](https://github.com/GetStream/stream-chat-js/commit/39c0c53ac7ab48a1b0956b46fc674615a9e4f9b5))
* handle offline db syncing errors more gracefully ([#1818](https://github.com/GetStream/stream-chat-js/issues/1818)) ([5b77c05](https://github.com/GetStream/stream-chat-js/commit/5b77c0587b8cd84baa8eb34e29ccad5ea6db408e))
* post-merge/OAPI-reconciliation adjustments ([#1812](https://github.com/GetStream/stream-chat-js/issues/1812)) ([5073c67](https://github.com/GetStream/stream-chat-js/commit/5073c676fb8c53bb2cb0fdd54e51f99beb7e6b95))
* regenerate api layer (fix generated filter types) ([#1827](https://github.com/GetStream/stream-chat-js/issues/1827)) ([e540d88](https://github.com/GetStream/stream-chat-js/commit/e540d883c764dcecd7e767702a85bd23dc5b69d2))
* signal api ([#1828](https://github.com/GetStream/stream-chat-js/issues/1828)) ([9032b1a](https://github.com/GetStream/stream-chat-js/commit/9032b1a6d1408f96053b6cd0bcff92bdea0828b3))
* **types:** add missing API response fields reported by scheduled type tests ([#1817](https://github.com/GetStream/stream-chat-js/issues/1817)) ([e957c9d](https://github.com/GetStream/stream-chat-js/commit/e957c9da5dd0206456a4d1f9d5d9a535a6dc17e7))

### Features

* destructive reconciliation ([#1822](https://github.com/GetStream/stream-chat-js/issues/1822)) ([3c46fbf](https://github.com/GetStream/stream-chat-js/commit/3c46fbfc3a840bfd73ccad9dd2f22a200d015d10))
* port search improvements ([#1829](https://github.com/GetStream/stream-chat-js/issues/1829)) ([7276299](https://github.com/GetStream/stream-chat-js/commit/7276299b5aad632ed44317aa78a38a91f81b9e5f)), closes [#1823](https://github.com/GetStream/stream-chat-js/issues/1823)
* regenerate from latest open api spec ([#1821](https://github.com/GetStream/stream-chat-js/issues/1821)) ([22344ca](https://github.com/GetStream/stream-chat-js/commit/22344ca2304258e31ac805fe7651ce7db91a8294))
* regenerate open api spec + improve tooling ([#1824](https://github.com/GetStream/stream-chat-js/issues/1824)) ([a3198e7](https://github.com/GetStream/stream-chat-js/commit/a3198e7059b20d666ac6bc56900762e0d41a6f68))
* **search:** adapt debounce to query length and cancel superseded requests ([#1823](https://github.com/GetStream/stream-chat-js/issues/1823)) ([1ca8bf7](https://github.com/GetStream/stream-chat-js/commit/1ca8bf75f046ac96c94867c12864809401b0715f))

### Chores

* **deps:** bump axios, form-data and dev dependencies ([#1825](https://github.com/GetStream/stream-chat-js/issues/1825)) ([940f2bc](https://github.com/GetStream/stream-chat-js/commit/940f2bc77b41160a775fda2e281c187e33c49b09))

### Performance Improvements

* introduce event sync limit for offline db ([#1826](https://github.com/GetStream/stream-chat-js/issues/1826)) ([46cb7df](https://github.com/GetStream/stream-chat-js/commit/46cb7dff822ca4b6324bb6c4aa1d213708c35477))

## [10.0.0-rc.2](https://github.com/GetStream/stream-chat-js/compare/v10.0.0-rc.1...v10.0.0-rc.2) (2026-08-11)

### ⚠ BREAKING CHANGES

* `ChannelManager` keeps its name but is a different class 
table

Co-authored-by: Ivan Sekovanikj <31964049+isekovanic@users.noreply.github.com>

### Features

* generalize entity store in V10 ([#1814](https://github.com/GetStream/stream-chat-js/issues/1814)) ([d066ba0](https://github.com/GetStream/stream-chat-js/commit/d066ba0db126b1fe13f949f1d9e697a93d1b2248))
* migrate ChannelPaginatorsOrchestrator to ChannelManager ([#1813](https://github.com/GetStream/stream-chat-js/issues/1813)) ([c694930](https://github.com/GetStream/stream-chat-js/commit/c6949300aba166b24eff7fe83339a1644abeeb04))
* optimistic reactions ([#1808](https://github.com/GetStream/stream-chat-js/issues/1808)) ([54740f1](https://github.com/GetStream/stream-chat-js/commit/54740f18f47f94559f5dd87c1877619820fcecf9))

## [10.0.0-rc.1](https://github.com/GetStream/stream-chat-js/compare/v9.50.2...v10.0.0-rc.1) (2026-08-03)

### ⚠ BREAKING CHANGES

* paginator-based message storage replaces
channel.state.messages and channel.state.last_message_at. The message
list, thread replies and pinned messages are now owned by
channel.messagePaginator, thread.messagePaginator and
channel.pinnedMessagesPaginator. OpenAPI-generated clients replace the
hand-written request/response types. See
docs/breaking-changes-v14-v15.md for the full migration guide.

### Features

* add message/channel paginator stack with thread minimal-init and state stores ([#1795](https://github.com/GetStream/stream-chat-js/issues/1795)) ([62f0507](https://github.com/GetStream/stream-chat-js/commit/62f050786dc153b89920d59aacecaf5f051fbaed))
* integrate OpenAPI generated clients ([#1760](https://github.com/GetStream/stream-chat-js/issues/1760)) ([0776bc4](https://github.com/GetStream/stream-chat-js/commit/0776bc460598a91afb91d4d04d3281a562073f13))
* v10 ([cd3141e](https://github.com/GetStream/stream-chat-js/commit/cd3141efe47b49cf83d3d58725bb8ed3b4f88f08))

## [9.55.0](https://github.com/GetStream/stream-chat-js/compare/v9.54.4...v9.55.0) (2026-11-06)

### Bug Fixes

* add scheduled message limits and app defaults to response types ([#1976](https://github.com/GetStream/stream-chat-js/issues/1976)) ([c9349ea](https://github.com/GetStream/stream-chat-js/commit/c9349ea36a77aecfb2dc1bca5199a3f04e3148da))

### Features

* support conversations: keep in deleteUsers ([#1908](https://github.com/GetStream/stream-chat-js/issues/1908)) ([f798c26](https://github.com/GetStream/stream-chat-js/commit/f798c26ef502ae82c9f05a4efcf459cd393483a7)), closes [GetStream/chat#18338](https://github.com/GetStream/chat/issues/18338) [GetStream/chat#18338](https://github.com/GetStream/chat/issues/18338)

## [9.54.4](https://github.com/GetStream/stream-chat-js/compare/v9.54.3...v9.54.4) (2026-10-29)

### Bug Fixes

* handle tokenProvider rejection during reconnect token refresh ([#1962](https://github.com/GetStream/stream-chat-js/issues/1962)) ([7721bd5](https://github.com/GetStream/stream-chat-js/commit/7721bd5bf6abcce9087f11d3c07f214a1d27e217))

## [9.54.3](https://github.com/GetStream/stream-chat-js/compare/v9.54.2...v9.54.3) (2026-10-28)

### Bug Fixes

* read cached channels against the query's message_limit ([#1958](https://github.com/GetStream/stream-chat-js/issues/1958)) ([bbddea0](https://github.com/GetStream/stream-chat-js/commit/bbddea0563e2473b20b05dddb0875675e7e2f953))

## [9.54.2](https://github.com/GetStream/stream-chat-js/compare/v9.54.1...v9.54.2) (2026-10-28)

### Bug Fixes

* avoid dropping custom attachments on edit ([#1953](https://github.com/GetStream/stream-chat-js/issues/1953)) ([ebc794c](https://github.com/GetStream/stream-chat-js/commit/ebc794ca4c32373825cda712e2fc2945271498bc))
* message pagination after message_limit 0 queries and disconnected latest pages ([#1934](https://github.com/GetStream/stream-chat-js/issues/1934)) ([6faedbc](https://github.com/GetStream/stream-chat-js/commit/6faedbc571d10eac93c859f8918ab56170059b89)), closes [#1931](https://github.com/GetStream/stream-chat-js/issues/1931) [#1930](https://github.com/GetStream/stream-chat-js/issues/1930)
* poll crash on last vote removal ([#1952](https://github.com/GetStream/stream-chat-js/issues/1952)) ([c5c923a](https://github.com/GetStream/stream-chat-js/commit/c5c923ad727175297f85f359cdec1072b58a4039)), closes [#1895](https://github.com/GetStream/stream-chat-js/issues/1895)

## [9.54.1](https://github.com/GetStream/stream-chat-js/compare/v9.54.0...v9.54.1) (2026-10-27)

### Bug Fixes

* **poll:** keep translations from poll.updated in the poll state ([#1938](https://github.com/GetStream/stream-chat-js/issues/1938)) ([3c1a18a](https://github.com/GetStream/stream-chat-js/commit/3c1a18a0be4d5086cce007b9e98ebab435bf386a)), closes [#1878](https://github.com/GetStream/stream-chat-js/issues/1878)
* refresh the token before reconnecting when the server reports it expired ([#1944](https://github.com/GetStream/stream-chat-js/issues/1944)) ([2910396](https://github.com/GetStream/stream-chat-js/commit/291039695ca65ce7ec269daca486a5638e903568)), closes [GetStream/chat#19359](https://github.com/GetStream/chat/issues/19359)
* type fixes from docs check; add docs snippet runner ([#1902](https://github.com/GetStream/stream-chat-js/issues/1902)) ([2095fc1](https://github.com/GetStream/stream-chat-js/commit/2095fc155912e34a7c0540c546be3c862d66d617))
* type issues from platform docs check; add docs snippet test for the platform docs ([#1914](https://github.com/GetStream/stream-chat-js/issues/1914)) ([c7706d2](https://github.com/GetStream/stream-chat-js/commit/c7706d223873895204562857d9a7ad329a237ad0))

## [9.54.0](https://github.com/GetStream/stream-chat-js/compare/v9.53.0...v9.54.0) (2026-10-05)

### Bug Fixes

* don't override local message attachments in createLinkPreviewsCo… ([#1885](https://github.com/GetStream/stream-chat-js/issues/1885)) ([2aa5144](https://github.com/GetStream/stream-chat-js/commit/2aa5144eb4e3767dea704bebcee2985e2a2f8955))
* **types:** add before_message_send_hook_system_messages to app settings response ([#1887](https://github.com/GetStream/stream-chat-js/issues/1887)) ([724b4f7](https://github.com/GetStream/stream-chat-js/commit/724b4f7b13b5b24b9d09f40aa7512be1c4f44d3a))

### Features

* add poll translation i18n fields ([#1878](https://github.com/GetStream/stream-chat-js/issues/1878)) ([9d396e5](https://github.com/GetStream/stream-chat-js/commit/9d396e552d7049b83675805770101fc4a70d64a7)), closes [GetStream/chat#17029](https://github.com/GetStream/chat/issues/17029)
* poll optimistic updates ([#1895](https://github.com/GetStream/stream-chat-js/issues/1895)) ([e3dac59](https://github.com/GetStream/stream-chat-js/commit/e3dac594bc9c0f61f3654d63a5f010548814a572))

## [9.53.0](https://github.com/GetStream/stream-chat-js/compare/v9.52.1...v9.53.0) (2026-09-15)

### Bug Fixes

* add missing app config fields to AppSettingsAPIResponse ([#1854](https://github.com/GetStream/stream-chat-js/issues/1854)) ([18bc3cf](https://github.com/GetStream/stream-chat-js/commit/18bc3cf7acbabdfd957f1e092821f68b81ea456e))
* hanging wsPromise after closeConnection ([#1868](https://github.com/GetStream/stream-chat-js/issues/1868)) ([b4e7a89](https://github.com/GetStream/stream-chat-js/commit/b4e7a89459ae38ed025b1ae7ffe91f061cf22ecd)), closes [#1122](https://github.com/GetStream/stream-chat-js/issues/1122) [#1863](https://github.com/GetStream/stream-chat-js/issues/1863)

### Features

* **client:** support custom_set and custom_unset in batch channel update ([#1856](https://github.com/GetStream/stream-chat-js/issues/1856)) ([d05c2f5](https://github.com/GetStream/stream-chat-js/commit/d05c2f56d1264a884584657683e65eea8b1a5cc1))

## [9.52.1](https://github.com/GetStream/stream-chat-js/compare/v9.52.0...v9.52.1) (2026-09-07)

### Bug Fixes

* isolate event listener errors from the dispatch loop ([#1850](https://github.com/GetStream/stream-chat-js/issues/1850)) ([dc56e57](https://github.com/GetStream/stream-chat-js/commit/dc56e57e5610b9fc02094080554964967707b3a8))
* send the read request regardless of read receipt privacy settings ([#1853](https://github.com/GetStream/stream-chat-js/issues/1853)) ([59d8f31](https://github.com/GetStream/stream-chat-js/commit/59d8f3138c386a518dfefbda6bd66aebc1237c35))

## [9.52.0](https://github.com/GetStream/stream-chat-js/compare/v9.51.0...v9.52.0) (2026-08-28)

### Bug Fixes

* do not reset channel unread count on thread read ([#1835](https://github.com/GetStream/stream-chat-js/issues/1835)) ([79fbf54](https://github.com/GetStream/stream-chat-js/commit/79fbf54c56cad9979c9fe44f8ca299c6d53d39d7))

### Features

* **MessageComposer:** add composition middleware for pending attachment uploads ([#1845](https://github.com/GetStream/stream-chat-js/issues/1845)) ([68e5d69](https://github.com/GetStream/stream-chat-js/commit/68e5d69336a400434db76a34b46fc0efcd781e85))

## [9.51.0](https://github.com/GetStream/stream-chat-js/compare/v9.50.3...v9.51.0) (2026-08-14)

### Chores

* **deps:** bump axios, form-data and dev dependencies ([#1825](https://github.com/GetStream/stream-chat-js/issues/1825)) ([940f2bc](https://github.com/GetStream/stream-chat-js/commit/940f2bc77b41160a775fda2e281c187e33c49b09))

### Performance Improvements

* introduce event sync limit for offline db ([#1826](https://github.com/GetStream/stream-chat-js/issues/1826)) ([46cb7df](https://github.com/GetStream/stream-chat-js/commit/46cb7dff822ca4b6324bb6c4aa1d213708c35477))

## [9.50.3](https://github.com/GetStream/stream-chat-js/compare/v9.50.2...v9.50.3) (2026-08-10)

### Bug Fixes

* handle offline db syncing errors more gracefully ([#1818](https://github.com/GetStream/stream-chat-js/issues/1818)) ([5b77c05](https://github.com/GetStream/stream-chat-js/commit/5b77c0587b8cd84baa8eb34e29ccad5ea6db408e))
* **types:** add missing API response fields reported by scheduled type tests ([#1817](https://github.com/GetStream/stream-chat-js/issues/1817)) ([e957c9d](https://github.com/GetStream/stream-chat-js/commit/e957c9da5dd0206456a4d1f9d5d9a535a6dc17e7))

## [9.50.2](https://github.com/GetStream/stream-chat-js/compare/v9.50.1...v9.50.2) (2026-07-16)

### Bug Fixes

* **AttachmentManager:** add permission bypass for custom upload functions ([#1800](https://github.com/GetStream/stream-chat-js/issues/1800)) ([30e6bc4](https://github.com/GetStream/stream-chat-js/commit/30e6bc41f9d779da50078cf844883dc2713c346c))

## [9.50.1](https://github.com/GetStream/stream-chat-js/compare/v9.50.0...v9.50.1) (2026-07-09)

### Bug Fixes

* prevent reload if ThreadManager has never been activated ([#1798](https://github.com/GetStream/stream-chat-js/issues/1798)) ([affbb9c](https://github.com/GetStream/stream-chat-js/commit/affbb9cac73eea798084879523b9bad709ad4dc1))

## [9.50.0](https://github.com/GetStream/stream-chat-js/compare/v9.49.0...v9.50.0) (2026-07-03)

### Features

* localized unread count ([#1787](https://github.com/GetStream/stream-chat-js/issues/1787)) ([0a40196](https://github.com/GetStream/stream-chat-js/commit/0a401966764685a36b6551635b45d69d4eed008b))

## [9.49.0](https://github.com/GetStream/stream-chat-js/compare/v9.48.0...v9.49.0) (2026-07-01)

### Bug Fixes

* evict channel from activeChannels when the current user is removed ([#1788](https://github.com/GetStream/stream-chat-js/issues/1788)) ([5510aa6](https://github.com/GetStream/stream-chat-js/commit/5510aa6c9dc69ec7a6454b8c2186033319a5ff42)), closes [GetStream/stream-chat-react#2599](https://github.com/GetStream/stream-chat-react/issues/2599) [#2599](https://github.com/GetStream/stream-chat-js/issues/2599) [#3227](https://github.com/GetStream/stream-chat-js/issues/3227) [#2599](https://github.com/GetStream/stream-chat-js/issues/2599)

### Features

* **client:** add AppIdentifier for app/app_version in the user agent ([#1789](https://github.com/GetStream/stream-chat-js/issues/1789)) ([d361695](https://github.com/GetStream/stream-chat-js/commit/d361695b6f65b879a3bd107a3e46a41f2d9bd773))

## [9.48.0](https://github.com/GetStream/stream-chat-js/compare/v9.47.1...v9.48.0) (2026-06-29)

### Bug Fixes

* **push-preferences:** align chat push preference types with the API ([#1786](https://github.com/GetStream/stream-chat-js/issues/1786)) ([26c2e49](https://github.com/GetStream/stream-chat-js/commit/26c2e498a01d8fc6e2cbdc050c3e65196d88824f))
* **threads:** add notification.mark_unread handler ([#1785](https://github.com/GetStream/stream-chat-js/issues/1785)) ([c60134d](https://github.com/GetStream/stream-chat-js/commit/c60134d30390dfc3702d15b4abd78734ad9d79e4)), closes [#1778](https://github.com/GetStream/stream-chat-js/issues/1778)

### Features

* allow augmenting event types ([#1784](https://github.com/GetStream/stream-chat-js/issues/1784)) ([c32f7e9](https://github.com/GetStream/stream-chat-js/commit/c32f7e9776f52b38622537251ba84e500e50e4b5))

## [9.47.1](https://github.com/GetStream/stream-chat-js/compare/v9.47.0...v9.47.1) (2026-06-22)

### Bug Fixes

* avoid sorting unless we match a command ([#1775](https://github.com/GetStream/stream-chat-js/issues/1775)) ([b9acab4](https://github.com/GetStream/stream-chat-js/commit/b9acab4bfed43c1187577c9ee28749d25f0cebcd))
* run type tests under TypeScript 6 and add missing response fields ([#1780](https://github.com/GetStream/stream-chat-js/issues/1780)) ([8e49611](https://github.com/GetStream/stream-chat-js/commit/8e4961111d2dd89f877f6dec6afae02f73f7a9f0))

## [9.47.0](https://github.com/GetStream/stream-chat-js/compare/v9.46.0...v9.47.0) (2026-06-15)

### Features

* control mention type usage in MessageComposer via channel permissions ([#1772](https://github.com/GetStream/stream-chat-js/issues/1772)) ([be4e7fe](https://github.com/GetStream/stream-chat-js/commit/be4e7fe7f342a0a5ec80992b0748097b6cb45c95))

## [9.46.0](https://github.com/GetStream/stream-chat-js/compare/v9.45.6...v9.46.0) (2026-06-12)

### Features

* **search:** add ChannelMemberSearchSource ([#1770](https://github.com/GetStream/stream-chat-js/issues/1770)) ([9523e32](https://github.com/GetStream/stream-chat-js/commit/9523e32a2d0987526745d88dbe34726245d50b81))

## [9.45.6](https://github.com/GetStream/stream-chat-js/compare/v9.45.5...v9.45.6) (2026-06-12)

### Bug Fixes

* include fixed queue cache in client ([#1771](https://github.com/GetStream/stream-chat-js/issues/1771)) ([2de864e](https://github.com/GetStream/stream-chat-js/commit/2de864e96ade46527566a2e5964f50a003068154))

## [9.45.5](https://github.com/GetStream/stream-chat-js/compare/v9.45.4...v9.45.5) (2026-06-10)

### Bug Fixes

* add custom in moderation_payload on /check ([#1768](https://github.com/GetStream/stream-chat-js/issues/1768)) ([41fbad2](https://github.com/GetStream/stream-chat-js/commit/41fbad2ea81ce79161fb7905e9ce1f04b0f746e3))

## [9.45.4](https://github.com/GetStream/stream-chat-js/compare/v9.45.3...v9.45.4) (2026-06-09)

### Bug Fixes

* move testmode on check endpoint ([#1767](https://github.com/GetStream/stream-chat-js/issues/1767)) ([c040a7e](https://github.com/GetStream/stream-chat-js/commit/c040a7e14864e807d3a393c13894508232bc634c))

## [9.45.3](https://github.com/GetStream/stream-chat-js/compare/v9.45.2...v9.45.3) (2026-06-09)

### Bug Fixes

* increasing/decreasing member count on member event cause incorrect member count ([#1761](https://github.com/GetStream/stream-chat-js/issues/1761)) ([c94c86f](https://github.com/GetStream/stream-chat-js/commit/c94c86f40b6fdde0028a25e569d987abeebdabc6))
* support array in sort param for UserSearchSource ([#1766](https://github.com/GetStream/stream-chat-js/issues/1766)) ([8f95cd7](https://github.com/GetStream/stream-chat-js/commit/8f95cd78a8be62792b4d34f977c9327a759e546b))

## [9.45.2](https://github.com/GetStream/stream-chat-js/compare/v9.45.1...v9.45.2) (2026-06-08)

### Bug Fixes

* **search:** extend search source options ([#1765](https://github.com/GetStream/stream-chat-js/issues/1765)) ([7e3e458](https://github.com/GetStream/stream-chat-js/commit/7e3e458ef3a2f4b69c1b5353ce5fba72e42d38eb)), closes [feeds-js#104](https://github.com/GetStream/feeds-js/issues/104)

## [9.45.1](https://github.com/GetStream/stream-chat-js/compare/v9.45.0...v9.45.1) (2026-06-05)

### Bug Fixes

* only run husky in a git checkout so npm consumers don't break ([#1764](https://github.com/GetStream/stream-chat-js/issues/1764)) ([88dbdb6](https://github.com/GetStream/stream-chat-js/commit/88dbdb69989ff3829948c3cf8e7abb512a0b2c5d))

## [9.45.0](https://github.com/GetStream/stream-chat-js/compare/v9.44.2...v9.45.0) (2026-06-04)

### Features

* [CHA-3267] before_message_send_hook_attempt_timeout_ms ([#1755](https://github.com/GetStream/stream-chat-js/issues/1755)) ([da02271](https://github.com/GetStream/stream-chat-js/commit/da022710189703dc208b8eb844ca96c13731fd8e))
* add enhanced mentions ([#1743](https://github.com/GetStream/stream-chat-js/issues/1743)) ([4892d10](https://github.com/GetStream/stream-chat-js/commit/4892d10ff5e5bc3362e267b46ef846585654d54f))
* **MessageComposer:** control command sendability ([#1746](https://github.com/GetStream/stream-chat-js/issues/1746)) ([79d3af8](https://github.com/GetStream/stream-chat-js/commit/79d3af8af5d4ccf2e892ee82feb108eb6e6e34ea))

### Chores

* **deps:** bump fast-uri from 3.0.6 to 3.1.2 ([#1753](https://github.com/GetStream/stream-chat-js/issues/1753)) ([d4e74de](https://github.com/GetStream/stream-chat-js/commit/d4e74defe5967a24e6a8bf5f07a2a2c67b6c2ae2))
* **deps:** bump handlebars from 4.7.7 to 4.7.9 ([#1757](https://github.com/GetStream/stream-chat-js/issues/1757)) ([9dc1fb6](https://github.com/GetStream/stream-chat-js/commit/9dc1fb6cb14b5bdcea79aed627bf592b5e3f2101))
* **deps:** bump lodash from 4.17.21 to 4.18.1 ([#1751](https://github.com/GetStream/stream-chat-js/issues/1751)) ([05495fe](https://github.com/GetStream/stream-chat-js/commit/05495fed0d9543594e82a5c92ff0fe7dd2c8247e))
* **deps:** bump lodash-es from 4.17.21 to 4.18.1 ([#1756](https://github.com/GetStream/stream-chat-js/issues/1756)) ([fa95e18](https://github.com/GetStream/stream-chat-js/commit/fa95e18b40e15151e2abb729fb31b77b2600a93c))

## [9.44.2](https://github.com/GetStream/stream-chat-js/compare/v9.44.1...v9.44.2) (2026-05-15)

### Bug Fixes

* channels sorting with predefined filters ([#1747](https://github.com/GetStream/stream-chat-js/issues/1747)) ([5ee79f7](https://github.com/GetStream/stream-chat-js/commit/5ee79f75a5f713b68fa9e912dcdb7305cc4c4b8d))

## [9.44.1](https://github.com/GetStream/stream-chat-js/compare/v9.44.0...v9.44.1) (2026-05-14)

### Bug Fixes

* trigger release for 1744 ([#1745](https://github.com/GetStream/stream-chat-js/issues/1745)) ([f4fcfdd](https://github.com/GetStream/stream-chat-js/commit/f4fcfdd506e4171246b3d928fcf1b2655f147f11))

## [9.44.0](https://github.com/GetStream/stream-chat-js/compare/v9.43.2...v9.44.0) (2026-05-13)

### Bug Fixes

* ignore draft WS events while editing messages ([#1739](https://github.com/GetStream/stream-chat-js/issues/1739)) ([31e66f3](https://github.com/GetStream/stream-chat-js/commit/31e66f31dce354e3630c935d1a82d8bfadb39f4c))
* prevent deleteUserMessages crash when hard-deleting a self-quoting message ([#1741](https://github.com/GetStream/stream-chat-js/issues/1741)) ([b2a00bb](https://github.com/GetStream/stream-chat-js/commit/b2a00bb2cc384373cfb6c1ef7cc94343813bf282)), closes [#1736](https://github.com/GetStream/stream-chat-js/issues/1736)
* prevent dispatchEvent crash on uninitialized channels via muteStatus ([#1740](https://github.com/GetStream/stream-chat-js/issues/1740)) ([eea0a47](https://github.com/GetStream/stream-chat-js/commit/eea0a4746be0a83f161aafcc35a9272b9675cb3d)), closes [#1732](https://github.com/GetStream/stream-chat-js/issues/1732)

### Features

* **webhooks:** verifyAndParse* API for compressed payloads (CHA-3071) ([#1735](https://github.com/GetStream/stream-chat-js/issues/1735)) ([288a34c](https://github.com/GetStream/stream-chat-js/commit/288a34ca2ee22f5e72937d42ebb690fd5b40ec69))

## [9.43.2](https://github.com/GetStream/stream-chat-js/compare/v9.43.1...v9.43.2) (2026-05-08)

### Bug Fixes

* add command utils to public exports ([#1738](https://github.com/GetStream/stream-chat-js/issues/1738)) ([30a7ece](https://github.com/GetStream/stream-chat-js/commit/30a7ece0154162da4b7af304e4a118565233f2b2))
* make predefined filters API generic and prevent dropping regular sort params if provided ([#1737](https://github.com/GetStream/stream-chat-js/issues/1737)) ([c68915c](https://github.com/GetStream/stream-chat-js/commit/c68915c2315b6f7fe8bfdd9888abd6c10c6264d0))

## [9.43.1](https://github.com/GetStream/stream-chat-js/compare/v9.43.0...v9.43.1) (2026-05-05)

### Bug Fixes

* omit canceling uploads on initState in attachmentManager ([#1733](https://github.com/GetStream/stream-chat-js/issues/1733)) ([79b57a3](https://github.com/GetStream/stream-chat-js/commit/79b57a3f7d14d60c30db5cd0eaa19244170e6246))
* **types:** align with backend response schema ([#1727](https://github.com/GetStream/stream-chat-js/issues/1727)) ([f148816](https://github.com/GetStream/stream-chat-js/commit/f148816a5d05a578246851d415f4c8daf4c0369c))
* **types:** restore config_overrides on PartialUpdateChannel ([#1731](https://github.com/GetStream/stream-chat-js/issues/1731)) ([7d8703b](https://github.com/GetStream/stream-chat-js/commit/7d8703bc5c61f54d1a9172f51a5db07a8301d175))

### Performance Improvements

* parse WebSocket events once at the transport boundary ([#1729](https://github.com/GetStream/stream-chat-js/issues/1729)) ([91b8f0d](https://github.com/GetStream/stream-chat-js/commit/91b8f0d8d940b53f705b6c590bc86f7a961d7e11)), closes [#822](https://github.com/GetStream/stream-chat-js/issues/822)

## [9.43.0](https://github.com/GetStream/stream-chat-js/compare/v9.42.3...v9.43.0) (2026-04-30)

### Features

* advanced commands flow and composer effects ([#1723](https://github.com/GetStream/stream-chat-js/issues/1723)) ([5bcd1e6](https://github.com/GetStream/stream-chat-js/commit/5bcd1e62ee1094a7fa0240538e33baafe2c16a74))

## [9.42.3](https://github.com/GetStream/stream-chat-js/compare/v9.42.2...v9.42.3) (2026-04-30)

### Bug Fixes

* revert RN SDK name update ([#1728](https://github.com/GetStream/stream-chat-js/issues/1728)) ([efba117](https://github.com/GetStream/stream-chat-js/commit/efba1170e2ee6a5f647ac54d083d80a0ad56a872)), closes [GetStream/stream-chat-js#1724](https://github.com/GetStream/stream-chat-js/issues/1724)

## [9.42.2](https://github.com/GetStream/stream-chat-js/compare/v9.42.1...v9.42.2) (2026-04-29)

### Bug Fixes

* update RN SDK name ([#1724](https://github.com/GetStream/stream-chat-js/issues/1724)) ([bfea6e5](https://github.com/GetStream/stream-chat-js/commit/bfea6e57785cb32473d9eb1cc1d9c0854a3b237e))

## [9.42.1](https://github.com/GetStream/stream-chat-js/compare/v9.42.0...v9.42.1) (2026-04-24)

### Bug Fixes

* remove offline logic for has sendable data ([#1721](https://github.com/GetStream/stream-chat-js/issues/1721)) ([02ed829](https://github.com/GetStream/stream-chat-js/commit/02ed829d58e22d0ab18c09b7b3da92d096ec6dff))

## [9.42.0](https://github.com/GetStream/stream-chat-js/compare/v9.41.1...v9.42.0) (2026-04-23)

### Features

* global upload manager to track file uploads outside of AttachmentManager ([#1715](https://github.com/GetStream/stream-chat-js/issues/1715)) ([b172377](https://github.com/GetStream/stream-chat-js/commit/b17237786fb9276c14a4e579c322c9179fbff532))

## [9.41.1](https://github.com/GetStream/stream-chat-js/compare/v9.41.0...v9.41.1) (2026-04-17)

### Bug Fixes

* pagination breaks if first or last message on page is filtered (… ([#1718](https://github.com/GetStream/stream-chat-js/issues/1718)) ([659f33c](https://github.com/GetStream/stream-chat-js/commit/659f33c7b67d88ec406a11a82c27a254662ce86b))
* update channel state if message becomes shadowed ([#1720](https://github.com/GetStream/stream-chat-js/issues/1720)) ([f8f91f1](https://github.com/GetStream/stream-chat-js/commit/f8f91f1bae508a7c1cace47813f728b56393057f))

## [9.41.0](https://github.com/GetStream/stream-chat-js/compare/v9.40.0...v9.41.0) (2026-04-08)

### Features

* allow tracking file/image upload progress ([#1708](https://github.com/GetStream/stream-chat-js/issues/1708)) ([dc0c815](https://github.com/GetStream/stream-chat-js/commit/dc0c815ddc06ab65d9fa256a491905221e233eb7))

## [9.40.0](https://github.com/GetStream/stream-chat-js/compare/v9.39.0...v9.40.0) (2026-04-02)

### Features

* update message pending tasks ([#1716](https://github.com/GetStream/stream-chat-js/issues/1716)) ([af87ae2](https://github.com/GetStream/stream-chat-js/commit/af87ae270ddb76f07bcd893f652f0f95f21a7e9d))

## [9.39.0](https://github.com/GetStream/stream-chat-js/compare/v9.38.0...v9.39.0) (2026-03-31)

### Features

* [CHA-2563] add retention policy endpoints ([#1713](https://github.com/GetStream/stream-chat-js/issues/1713)) ([18da9ed](https://github.com/GetStream/stream-chat-js/commit/18da9ed593bdb3e24a586c5b1a47baa565851161))

## [9.38.0](https://github.com/GetStream/stream-chat-js/compare/v9.37.0...v9.38.0) (2026-03-17)

### Features

* support persistent and sorted notifications with manual timeout start ([#1706](https://github.com/GetStream/stream-chat-js/issues/1706)) ([21e66ad](https://github.com/GetStream/stream-chat-js/commit/21e66ad09830c2ca4cc39d32320614d21f965679))

## [9.37.0](https://github.com/GetStream/stream-chat-js/compare/v9.36.2...v9.37.0) (2026-03-17)

### Features

* introduce contentIsEmpty flag for messageComposer ([#1705](https://github.com/GetStream/stream-chat-js/issues/1705)) ([c82a64f](https://github.com/GetStream/stream-chat-js/commit/c82a64f94f0008e9a2d1c18e7e9506185915fa66))

## [9.36.2](https://github.com/GetStream/stream-chat-js/compare/v9.36.1...v9.36.2) (2026-03-17)

### Bug Fixes

* sync SubmitActionOptions type with backend submit_action endpoint ([#1704](https://github.com/GetStream/stream-chat-js/issues/1704)) ([529fc59](https://github.com/GetStream/stream-chat-js/commit/529fc595964d68a280d4c534b7199451ddb7984d))

## [9.36.1](https://github.com/GetStream/stream-chat-js/compare/v9.36.0...v9.36.1) (2026-03-17)

### Bug Fixes

* add flag to avoid thread cleanup when updating channel state ([#1702](https://github.com/GetStream/stream-chat-js/issues/1702)) ([5a5972c](https://github.com/GetStream/stream-chat-js/commit/5a5972c00a41c89bfcaa1647484adf405d88246c))

## [9.36.0](https://github.com/GetStream/stream-chat-js/compare/v9.35.1...v9.36.0) (2026-03-10)

### Bug Fixes

* hydrate poll state with thread parent messages when querying thread ([#1696](https://github.com/GetStream/stream-chat-js/issues/1696)) ([bac5848](https://github.com/GetStream/stream-chat-js/commit/bac5848a55b6bdc1cf63ee32852cb97142d31000))

### Features

* remove filterTags from channel batch update API ([#1693](https://github.com/GetStream/stream-chat-js/issues/1693)) ([ef2169f](https://github.com/GetStream/stream-chat-js/commit/ef2169fcd116901ddfc61c6cb9463292338c6355))

## [9.35.1](https://github.com/GetStream/stream-chat-js/compare/v9.35.0...v9.35.1) (2026-02-19)

### Bug Fixes

* hasSendableData logic for offline storage enabled ([#1692](https://github.com/GetStream/stream-chat-js/issues/1692)) ([d2fa80d](https://github.com/GetStream/stream-chat-js/commit/d2fa80df6fc769484560ebf0891593c6c11d4a0b))

## [9.35.0](https://github.com/GetStream/stream-chat-js/compare/v9.34.0...v9.35.0) (2026-02-19)

### Features

* add blockedUsers state to StreamChat class ([#1691](https://github.com/GetStream/stream-chat-js/issues/1691)) ([2370fd8](https://github.com/GetStream/stream-chat-js/commit/2370fd892c235afe401a0dc28f5d5a62f6a9f4d6))

## [9.34.0](https://github.com/GetStream/stream-chat-js/compare/v9.33.0...v9.34.0) (2026-02-19)

### Features

* add property team to type ChannelData ([#1690](https://github.com/GetStream/stream-chat-js/issues/1690)) ([6b97d14](https://github.com/GetStream/stream-chat-js/commit/6b97d144ea059cb37adee7f2a1ee8d7bd4ad3fa4))

## [9.33.0](https://github.com/GetStream/stream-chat-js/compare/v9.32.0...v9.33.0) (2026-02-18)

### Features

* always clamp poll max_votes_allowed between 2 and 10 during the poll composition ([#1688](https://github.com/GetStream/stream-chat-js/issues/1688)) ([de5d6ac](https://github.com/GetStream/stream-chat-js/commit/de5d6aca2cbde29a4a4085950299e09217fbae2f))

## [9.32.0](https://github.com/GetStream/stream-chat-js/compare/v9.31.0...v9.32.0) (2026-02-11)

### Features

* [CHA-1563] Add channel mentions and push_level on channel types ([#1684](https://github.com/GetStream/stream-chat-js/issues/1684)) ([3eea8c6](https://github.com/GetStream/stream-chat-js/commit/3eea8c6f203a8e3baad4dd2388a29760e603b866))
* add queryTeamUsageStats API for multi-tenant usage metrics ([#1685](https://github.com/GetStream/stream-chat-js/issues/1685)) ([75e6e21](https://github.com/GetStream/stream-chat-js/commit/75e6e212938c0cf8d36d8d073d602b2fca275767))
* export giphy attachment identity function ([#1686](https://github.com/GetStream/stream-chat-js/issues/1686)) ([3898018](https://github.com/GetStream/stream-chat-js/commit/3898018b15f63988d675044f64c93189cf5276fe))

## [9.31.0](https://github.com/GetStream/stream-chat-js/compare/v9.30.1...v9.31.0) (2026-02-02)

### Features

* [CHA-2354] Add ParsedPredefinedFilterResponse type ([#1683](https://github.com/GetStream/stream-chat-js/issues/1683)) ([f43f521](https://github.com/GetStream/stream-chat-js/commit/f43f5210cf4c3a6b820beb1294cbb22276c0498f))
* add editedMessage to MessageComposer reactive state ([#1682](https://github.com/GetStream/stream-chat-js/issues/1682)) ([6aa8b5c](https://github.com/GetStream/stream-chat-js/commit/6aa8b5c685cc22068bb8ccc06638d71b2f6fe091))

## [9.30.1](https://github.com/GetStream/stream-chat-js/compare/v9.30.0...v9.30.1) (2026-01-26)

### Bug Fixes

* fix the response types for moderation ([#1681](https://github.com/GetStream/stream-chat-js/issues/1681)) ([2584867](https://github.com/GetStream/stream-chat-js/commit/25848676cf46c2441e8bf838a1782130911bbd5b))

## [9.30.0](https://github.com/GetStream/stream-chat-js/compare/v9.29.0...v9.30.0) (2026-01-26)

### Features

* add CooldownTimer to Channel ([#1678](https://github.com/GetStream/stream-chat-js/issues/1678)) ([6013fa1](https://github.com/GetStream/stream-chat-js/commit/6013fa1954d283f07d24e44b0fa3538bcf010f86))
* add previewUri to all the upload file attachments ([#1679](https://github.com/GetStream/stream-chat-js/issues/1679)) ([5a70981](https://github.com/GetStream/stream-chat-js/commit/5a709817362d6e63152b5df4750b301bc65e89f8))

## [9.29.0](https://github.com/GetStream/stream-chat-js/compare/v9.28.0...v9.29.0) (2026-01-20)

### Bug Fixes

* escape strings interpolated into regular expressions ([#1669](https://github.com/GetStream/stream-chat-js/issues/1669)) ([32705e1](https://github.com/GetStream/stream-chat-js/commit/32705e1ef45b2600d18a68b6cf5989d70c308852))

### Features

* [CHA-1584] - Predefined filters support ([#1675](https://github.com/GetStream/stream-chat-js/issues/1675)) ([cb6d2d1](https://github.com/GetStream/stream-chat-js/commit/cb6d2d125172a17885f2a0bbee94d40cffd813c7))
* add Future Channel Bans support [CHA-1696] ([#1677](https://github.com/GetStream/stream-chat-js/issues/1677)) ([2effaba](https://github.com/GetStream/stream-chat-js/commit/2effaba1d8c9105f3a015cb4d3201b4dfa925f84))

## [9.28.0](https://github.com/GetStream/stream-chat-js/compare/v9.27.2...v9.28.0) (2026-01-09)

### Features

*  batch channel updates ([#1656](https://github.com/GetStream/stream-chat-js/issues/1656)) ([189b822](https://github.com/GetStream/stream-chat-js/commit/189b8222a2176c15df638a161219e95c939bf083))

## [9.27.2](https://github.com/GetStream/stream-chat-js/compare/v9.27.1...v9.27.2) (2025-12-16)

### Bug Fixes

* remove blocked messages from offline db ([#1666](https://github.com/GetStream/stream-chat-js/issues/1666)) ([81883a4](https://github.com/GetStream/stream-chat-js/commit/81883a4d8c900ec807365e5b5f73695bc172e71e))
* send edited message with error type as regular one ([#1664](https://github.com/GetStream/stream-chat-js/issues/1664)) ([547cd2f](https://github.com/GetStream/stream-chat-js/commit/547cd2f8d766e4c0a94600b20c9164d898aecd98))

## [9.27.1](https://github.com/GetStream/stream-chat-js/compare/v9.27.0...v9.27.1) (2025-12-11)

### Bug Fixes

* improve type inference for $in filter in queryChannels ([#1663](https://github.com/GetStream/stream-chat-js/issues/1663)) ([640d5da](https://github.com/GetStream/stream-chat-js/commit/640d5da19893110e00b81ba513ea608789909725)), closes [#1661](https://github.com/GetStream/stream-chat-js/issues/1661)

## [9.27.0](https://github.com/GetStream/stream-chat-js/compare/v9.26.1...v9.27.0) (2025-12-09)

### Features

* add ephemeralUpdateMessage server-side operation ([#1662](https://github.com/GetStream/stream-chat-js/issues/1662)) ([79b65d9](https://github.com/GetStream/stream-chat-js/commit/79b65d933dd3ce7a9861031fccd44bed1ee2f9f0))

## [9.26.1](https://github.com/GetStream/stream-chat-js/compare/v9.26.0...v9.26.1) (2025-12-05)

### Bug Fixes

* increase the message delivery reporting interval upon repeated failed requests ([#1652](https://github.com/GetStream/stream-chat-js/issues/1652)) ([7ff04ab](https://github.com/GetStream/stream-chat-js/commit/7ff04abb8d17ed28a70cb45b799e194b1e786083))

## [9.26.0](https://github.com/GetStream/stream-chat-js/compare/v9.25.0...v9.26.0) (2025-11-18)

### Bug Fixes

* prevent reporting delivery for already reported message ([#1643](https://github.com/GetStream/stream-chat-js/issues/1643)) ([8612079](https://github.com/GetStream/stream-chat-js/commit/861207946912e7543bd656cd6a41db33a1fdbcb1))
* skip channel.state.last_message_at update on incoming system message if configured ([#1642](https://github.com/GetStream/stream-chat-js/issues/1642)) ([0cd6009](https://github.com/GetStream/stream-chat-js/commit/0cd6009ca4bd41c0281536414e27a8d7e4de8a10))

### Features

* add app_banned and has_unread properties to ChannelFilters ([#1649](https://github.com/GetStream/stream-chat-js/issues/1649)) ([9b580b0](https://github.com/GetStream/stream-chat-js/commit/9b580b0dbfec3bcc7d8d31849d766302de101ae5))
* add filter tags to channels ([#1646](https://github.com/GetStream/stream-chat-js/issues/1646)) ([4101531](https://github.com/GetStream/stream-chat-js/commit/410153127ea96e2fbfdabb7cdce406704f2163d1))
* add hide_history_before option for adding members ([#1645](https://github.com/GetStream/stream-chat-js/issues/1645)) ([3c75c12](https://github.com/GetStream/stream-chat-js/commit/3c75c12b29a9f9f005170e04e86a10b7332b57c6))
* add should_send_custom_events toggle ([#1651](https://github.com/GetStream/stream-chat-js/issues/1651)) ([39abbb6](https://github.com/GetStream/stream-chat-js/commit/39abbb68e20ca0acdd48822e3b99f61af4d2bcaa))
* support members_template property for campaigns ([#1647](https://github.com/GetStream/stream-chat-js/issues/1647)) ([d04fade](https://github.com/GetStream/stream-chat-js/commit/d04fade7ae87ce79140afcbd3dd73afd6da528c4))
* support option to mark messages unread by message timestamp ([#1648](https://github.com/GetStream/stream-chat-js/issues/1648)) ([64ddb4b](https://github.com/GetStream/stream-chat-js/commit/64ddb4b81f66d9412360d8a9336aba0b32fd7838))

## [9.25.0](https://github.com/GetStream/stream-chat-js/compare/v9.24.0...v9.25.0) (2025-10-23)

### Bug Fixes

* prevent search source pagination on non-retryable response errors ([#1638](https://github.com/GetStream/stream-chat-js/issues/1638)) ([d306a1a](https://github.com/GetStream/stream-chat-js/commit/d306a1a7dd6fb138d07d0278068d31d0dcf068de))

### Features

* add delivery_events channel configuration parameter ([#1639](https://github.com/GetStream/stream-chat-js/issues/1639)) ([13d295a](https://github.com/GetStream/stream-chat-js/commit/13d295ae251f1c5aa5d97fad9340cce092dfb91c))

## [9.24.0](https://github.com/GetStream/stream-chat-js/compare/v9.23.0...v9.24.0) (2025-10-17)

### Features

* llm config types for upsert config api ([#1640](https://github.com/GetStream/stream-chat-js/issues/1640)) ([e80e42c](https://github.com/GetStream/stream-chat-js/commit/e80e42cbf43a40a79f5c3ba811c4cb9360a2b94f))

## [9.23.0](https://github.com/GetStream/stream-chat-js/compare/v9.22.1...v9.23.0) (2025-10-15)

### Features

* add an api to prune messages from the end ([#1635](https://github.com/GetStream/stream-chat-js/issues/1635)) ([137dca6](https://github.com/GetStream/stream-chat-js/commit/137dca659868d8355c1ffa7571bd2967c6cb13b4))
* add MentionsSearchSource.toUserSuggestion method ([#1637](https://github.com/GetStream/stream-chat-js/issues/1637)) ([e5e0dbf](https://github.com/GetStream/stream-chat-js/commit/e5e0dbf113e2dca238df3f9150212bb98dcd5639))
* add offline support for delete message for me feature ([#1633](https://github.com/GetStream/stream-chat-js/issues/1633)) ([0ded575](https://github.com/GetStream/stream-chat-js/commit/0ded575a78ad4dc860ccd5b8e33dcaec19c837a8))

### Refactors

* make channel and client protected in CommandSearchSource and MentionsSearchSource ([#1636](https://github.com/GetStream/stream-chat-js/issues/1636)) ([afe749d](https://github.com/GetStream/stream-chat-js/commit/afe749df0dde35b1077a5a59c272a5c857a3825b))

## [9.22.1](https://github.com/GetStream/stream-chat-js/compare/v9.22.0...v9.22.1) (2025-10-10)

### Bug Fixes

* **bundle:** define separate externals (browser/Node) ([#1634](https://github.com/GetStream/stream-chat-js/issues/1634)) ([7522859](https://github.com/GetStream/stream-chat-js/commit/75228595c7525c000a7af9b2c72f417b1df086b1)), closes [#1632](https://github.com/GetStream/stream-chat-js/issues/1632)

## [9.22.0](https://github.com/GetStream/stream-chat-js/compare/v9.21.0...v9.22.0) (2025-10-09)

### Features

* add deleted_for_me field in message response ([#1604](https://github.com/GetStream/stream-chat-js/issues/1604)) ([26e83c4](https://github.com/GetStream/stream-chat-js/commit/26e83c45259bea48506ae107a49f22d5d4fafd95))
* add message delivery receipts ([#1617](https://github.com/GetStream/stream-chat-js/issues/1617)) ([c8a2fe6](https://github.com/GetStream/stream-chat-js/commit/c8a2fe66f014b59b34f8c1391dc7c4d65b380765))

## [9.21.0](https://github.com/GetStream/stream-chat-js/compare/v9.20.3...v9.21.0) (2025-10-08)

### Bug Fixes

* do not add error to client notifications for getDrafts ([#1631](https://github.com/GetStream/stream-chat-js/issues/1631)) ([4923459](https://github.com/GetStream/stream-chat-js/commit/49234597ba4e600505477cd06d4071e97cf2a3a4))
* normalize Windows CRLF newline sequence into LF line ending ([#1630](https://github.com/GetStream/stream-chat-js/issues/1630)) ([458f807](https://github.com/GetStream/stream-chat-js/commit/458f807b84507dafbdeb4152a6604875a14fd304))

### Features

* (cha-1300) add count messages as feature ([#1629](https://github.com/GetStream/stream-chat-js/issues/1629)) ([20f0450](https://github.com/GetStream/stream-chat-js/commit/20f0450f46ad514b867fddf8804eeaa4caae4ea5))
* **CHA-991:** support delivery receipts ([#1628](https://github.com/GetStream/stream-chat-js/issues/1628)) ([c9ec72d](https://github.com/GetStream/stream-chat-js/commit/c9ec72d95758ab4940ccaafa3c50fe3f4e7d9f6c))

## [9.20.3](https://github.com/GetStream/stream-chat-js/compare/v9.20.2...v9.20.3) (2025-10-01)

### Bug Fixes

* **bundle:** upgrade axios and externalize previously bundled packages ([#1627](https://github.com/GetStream/stream-chat-js/issues/1627)) ([2d14573](https://github.com/GetStream/stream-chat-js/commit/2d145737a4bf73bb3cad433f4e2defef9f6ff7ff))

## [9.20.2](https://github.com/GetStream/stream-chat-js/compare/v9.20.1...v9.20.2) (2025-10-01)

### Bug Fixes

* add last_updated field to ChannelFilters type ([#1626](https://github.com/GetStream/stream-chat-js/issues/1626)) ([6cf09d4](https://github.com/GetStream/stream-chat-js/commit/6cf09d427e5d3ff7f372d9d35f44f9edbbdee0a7))

## [9.20.1](https://github.com/GetStream/stream-chat-js/compare/v9.20.0...v9.20.1) (2025-09-29)

### Bug Fixes

* add options to upload-in-progress warning notification ([#1625](https://github.com/GetStream/stream-chat-js/issues/1625)) ([96f1f44](https://github.com/GetStream/stream-chat-js/commit/96f1f44afcc4508ae4537e221b9901b74b21a7eb))
* wait for WS disconnect before token reset ([#1623](https://github.com/GetStream/stream-chat-js/issues/1623)) ([2f29ed0](https://github.com/GetStream/stream-chat-js/commit/2f29ed0990237ec1fc0ba00163cdd2f8f6230d2f))

## [9.20.0](https://github.com/GetStream/stream-chat-js/compare/v9.19.1...v9.20.0) (2025-09-22)

### Features

* (cha-1233) added sender visibility to campaign ([#1616](https://github.com/GetStream/stream-chat-js/issues/1616)) ([68f709f](https://github.com/GetStream/stream-chat-js/commit/68f709fa0458301197371244a2d673915c4d7c84))

### Refactors

* **mod:** drop unsupported rule builder actions ([#1622](https://github.com/GetStream/stream-chat-js/issues/1622)) ([ff7fa5f](https://github.com/GetStream/stream-chat-js/commit/ff7fa5f224335111e1f076c6f4dce34a31affb5e))

## [9.19.1](https://github.com/GetStream/stream-chat-js/compare/v9.19.0...v9.19.1) (2025-09-12)

### Bug Fixes

* update message composer location config upon querying a channel ([#1620](https://github.com/GetStream/stream-chat-js/issues/1620)) ([96d2d6d](https://github.com/GetStream/stream-chat-js/commit/96d2d6d6d0ca435f4ef00fcf38e8e9c7656fa3ab))

## [9.19.0](https://github.com/GetStream/stream-chat-js/compare/v9.18.1...v9.19.0) (2025-09-02)

### Bug Fixes

* calculate TextComposer selection upon text insertion correctly ([#1608](https://github.com/GetStream/stream-chat-js/issues/1608)) ([625d16c](https://github.com/GetStream/stream-chat-js/commit/625d16c7b9bd804aee7d75354db4c8f7bc5b24ec))
* search cursor pagination ([#1611](https://github.com/GetStream/stream-chat-js/issues/1611)) ([b13de81](https://github.com/GetStream/stream-chat-js/commit/b13de81d9747b9091bc9998e769da791c1aad9f1))

### Features

* added ChannelMemberResponse to MessageResponse ([#1602](https://github.com/GetStream/stream-chat-js/issues/1602)) ([fe3998f](https://github.com/GetStream/stream-chat-js/commit/fe3998f79a3f4b508a508f537ce92a36c418ede9))
* update channel's blocked property on channel.hidden and channel.visible events ([#1610](https://github.com/GetStream/stream-chat-js/issues/1610)) ([6fa6829](https://github.com/GetStream/stream-chat-js/commit/6fa682988536929ffdfc964a98870145bb5b120c))

## [9.18.1](https://github.com/GetStream/stream-chat-js/compare/v9.18.0...v9.18.1) (2025-08-27)

### Bug Fixes

* formatMessage - reference the correct msg in toLocalMessageBase ([#1605](https://github.com/GetStream/stream-chat-js/issues/1605)) ([0fda67f](https://github.com/GetStream/stream-chat-js/commit/0fda67f06d418b47e36e32f4bb0e0b0d7e23db07))

## [9.18.0](https://github.com/GetStream/stream-chat-js/compare/v9.17.0...v9.18.0) (2025-08-27)

### Features

* add product to event hook request and response ([#1603](https://github.com/GetStream/stream-chat-js/issues/1603)) ([fb04b0e](https://github.com/GetStream/stream-chat-js/commit/fb04b0e4770423bffa46c414983b02c5901bc2dd))
* explicit event_hooks deletion ([#1596](https://github.com/GetStream/stream-chat-js/issues/1596)) ([00aa02e](https://github.com/GetStream/stream-chat-js/commit/00aa02ef1ab2a90754fad96b122132b8a7ec8907))
* moderation rule builder endpoints ([#1606](https://github.com/GetStream/stream-chat-js/issues/1606)) ([36518c3](https://github.com/GetStream/stream-chat-js/commit/36518c39bf00ed58094a682a068db98689342e7f))

## [9.17.0](https://github.com/GetStream/stream-chat-js/compare/v9.16.0...v9.17.0) (2025-08-18)

### Features

* add FilterBuilder ([#1600](https://github.com/GetStream/stream-chat-js/issues/1600)) ([d8c72e5](https://github.com/GetStream/stream-chat-js/commit/d8c72e589f3de0d4740e99191095ac21939d6185))
* handle user.messages.deleted WS event ([#1601](https://github.com/GetStream/stream-chat-js/issues/1601)) ([74ad9f0](https://github.com/GetStream/stream-chat-js/commit/74ad9f09569b3783526890463c0a091918b6827b))

### Chores

* **deps:** upgrade linkifyjs to v4.3.2 ([eb3a8be](https://github.com/GetStream/stream-chat-js/commit/eb3a8be3e9fa1f43fdb248f164aa3f8048e7803b))

## [9.16.0](https://github.com/GetStream/stream-chat-js/compare/v9.15.0...v9.16.0) (2025-08-14)

### Features

* add channel message count response fields ([#1594](https://github.com/GetStream/stream-chat-js/issues/1594)) ([c58fd6f](https://github.com/GetStream/stream-chat-js/commit/c58fd6ff991e47bf804e7e4e3713c92f98a6c86c))

## [9.15.0](https://github.com/GetStream/stream-chat-js/compare/v9.14.0...v9.15.0) (2025-08-08)

### Bug Fixes

* handle poll vote limit trespass with notification instead of removing the oldest vote ([#1598](https://github.com/GetStream/stream-chat-js/issues/1598)) ([832cd88](https://github.com/GetStream/stream-chat-js/commit/832cd88d416108b17c2b1ea1b4751e70baca10c6))

### Features

* allow to remove middleware by id ([#1599](https://github.com/GetStream/stream-chat-js/issues/1599)) ([9fcb6e8](https://github.com/GetStream/stream-chat-js/commit/9fcb6e828bc84854cfa78ef2a32ed49ee53c64a0))

## [9.14.0](https://github.com/GetStream/stream-chat-js/compare/v9.13.0...v9.14.0) (2025-08-01)

### Bug Fixes

* consider locally filtered messages in message pagination params calculation ([#1595](https://github.com/GetStream/stream-chat-js/issues/1595)) ([b2c01e8](https://github.com/GetStream/stream-chat-js/commit/b2c01e8ee5937a14d4f7771f14bde9f42dd5472f))
* keep pinned message data upon message editing ([#1590](https://github.com/GetStream/stream-chat-js/issues/1590)) ([3bcfc28](https://github.com/GetStream/stream-chat-js/commit/3bcfc283f77e819b2a11c7c8231bf0195da055fd))

### Features

* add attachment manager middleware for pre-upload and post-upload events ([#1588](https://github.com/GetStream/stream-chat-js/issues/1588)) ([a8b0497](https://github.com/GetStream/stream-chat-js/commit/a8b0497ad22e297b3cab7decb0e9ed0e3539f95f))

### Chores

* **deps:** upgrade form-data to version 4.0.4 ([#1592](https://github.com/GetStream/stream-chat-js/issues/1592)) ([2dd6676](https://github.com/GetStream/stream-chat-js/commit/2dd6676e7bb69b881273f7f91dc512383a3d8e5b))

## [9.13.0](https://github.com/GetStream/stream-chat-js/compare/v9.12.0...v9.13.0) (2025-07-30)

### Bug Fixes

* set loading state to [secure] when query channel errors out ([#1585](https://github.com/GetStream/stream-chat-js/issues/1585)) ([11c18f5](https://github.com/GetStream/stream-chat-js/commit/11c18f52873745d0c3d8d25f54e375b6d8f48eef)), closes [#1584](https://github.com/GetStream/stream-chat-js/issues/1584)

### Features

* add get hook event list ([#1586](https://github.com/GetStream/stream-chat-js/issues/1586)) ([40f1f92](https://github.com/GetStream/stream-chat-js/commit/40f1f92afa876d845a971885aa8fc0cf7dd286b9))

## [9.12.0](https://github.com/GetStream/stream-chat-js/compare/v9.11.0...v9.12.0) (2025-07-23)

### Features

* add static location and live location support ([#1423](https://github.com/GetStream/stream-chat-js/issues/1423)) ([8101f65](https://github.com/GetStream/stream-chat-js/commit/8101f65093e090c4812ae2ec68e48d3078373e75))
* query channels request override ([#1583](https://github.com/GetStream/stream-chat-js/issues/1583)) ([71e4715](https://github.com/GetStream/stream-chat-js/commit/71e471592a351085c069e81c01d7cc6711d5b37f))

## [9.11.0](https://github.com/GetStream/stream-chat-js/compare/v9.10.1...v9.11.0) (2025-07-11)

### Bug Fixes

* add duration field to the local attachment if its available ([#1581](https://github.com/GetStream/stream-chat-js/issues/1581)) ([00e6fe5](https://github.com/GetStream/stream-chat-js/commit/00e6fe55c735a3f78e4901ce0472d39798623624))
* add push v3 params to channel apis ([#1580](https://github.com/GetStream/stream-chat-js/issues/1580)) ([56cabda](https://github.com/GetStream/stream-chat-js/commit/56cabda973eefe48d0ebc60bd7f57a6a99d807f2))

### Features

* add avg response time to user response ([#1579](https://github.com/GetStream/stream-chat-js/issues/1579)) ([8434c42](https://github.com/GetStream/stream-chat-js/commit/8434c42c2271d055840c291a28ce768d48c568f4))

## [9.10.1](https://github.com/GetStream/stream-chat-js/compare/v9.10.0...v9.10.1) (2025-07-08)

### Bug Fixes

* allow the composition of unchanged edited message ([#1578](https://github.com/GetStream/stream-chat-js/issues/1578)) ([6aec136](https://github.com/GetStream/stream-chat-js/commit/6aec13619e0a3dc53afa73b1d72add3d413e7d3a))
* query reminders filter key and add channel to the reminder response ([#1575](https://github.com/GetStream/stream-chat-js/issues/1575)) ([0b9be45](https://github.com/GetStream/stream-chat-js/commit/0b9be450cce5abca112f15f63ec045f460d7d58f))

## [9.10.0](https://github.com/GetStream/stream-chat-js/compare/v9.9.0...v9.10.0) (2025-06-25)

### Features

* [CHA-792] unread count by team ([#1574](https://github.com/GetStream/stream-chat-js/issues/1574)) ([8248ad6](https://github.com/GetStream/stream-chat-js/commit/8248ad68252ad1ea4e7648a50911c2d8d6a78e30))

## [9.9.0](https://github.com/GetStream/stream-chat-js/compare/v9.8.0...v9.9.0) (2025-06-24)

### Bug Fixes

* properly delete drafts with quoted messages ([#1573](https://github.com/GetStream/stream-chat-js/issues/1573)) ([8c65058](https://github.com/GetStream/stream-chat-js/commit/8c6505881b2133ccde40ac156b88988a37de39d1))

### Features

* [CHA-769] add live locations sdk js support ([#1500](https://github.com/GetStream/stream-chat-js/issues/1500)) ([7dcf10d](https://github.com/GetStream/stream-chat-js/commit/7dcf10dd4f5234fbc228409222d003e90f6a020d))

## [9.8.0](https://github.com/GetStream/stream-chat-js/compare/v9.7.0...v9.8.0) (2025-06-19)

### Bug Fixes

* allow to nullify reminder's remind_at value ([#1569](https://github.com/GetStream/stream-chat-js/issues/1569)) ([c1c6cf4](https://github.com/GetStream/stream-chat-js/commit/c1c6cf40c6a411487206d14a3a0a418ebb079881))
* propagate stopTimerRefreshBoundaryMs to all reminder timers on ReminderManager config update ([#1568](https://github.com/GetStream/stream-chat-js/issues/1568)) ([944d1c2](https://github.com/GetStream/stream-chat-js/commit/944d1c233df4e77e6176b734068685b0f405012b))
* run onChange middleware on TextComposer.insertText ([#1570](https://github.com/GetStream/stream-chat-js/issues/1570)) ([3768007](https://github.com/GetStream/stream-chat-js/commit/376800706c7677af8d06491d20f268e3d74683e2))

### Features

* handle command injection optionally ([#1548](https://github.com/GetStream/stream-chat-js/issues/1548)) ([ea912f9](https://github.com/GetStream/stream-chat-js/commit/ea912f9e0859fc85f8bcf00b58672bda3b43d658))

### Refactors

* protect ReminderPaginator filters and sort properties ([#1567](https://github.com/GetStream/stream-chat-js/issues/1567)) ([1a3f4c4](https://github.com/GetStream/stream-chat-js/commit/1a3f4c4dc4dce0d775b0fc8d9351338066acc47d))

## [9.7.0](https://github.com/GetStream/stream-chat-js/compare/v9.6.1...v9.7.0) (2025-06-18)

### Bug Fixes

* separate draft event subscriptions and make it a public api ([#1565](https://github.com/GetStream/stream-chat-js/issues/1565)) ([94a9295](https://github.com/GetStream/stream-chat-js/commit/94a92954dd2684519d871772cabbc127b2054e35))

### Features

* [CHA-926] add global file/image upload methods ([#1564](https://github.com/GetStream/stream-chat-js/issues/1564)) ([8e226fb](https://github.com/GetStream/stream-chat-js/commit/8e226fb598d278a6dc4af04d3da783093caa41ed))
* add pending message hook config ([#1562](https://github.com/GetStream/stream-chat-js/issues/1562)) ([5d914f7](https://github.com/GetStream/stream-chat-js/commit/5d914f773619d73c63df787ebd9e030c318511ed))
* handle offline support for drafts ([#1559](https://github.com/GetStream/stream-chat-js/issues/1559)) ([4a168ef](https://github.com/GetStream/stream-chat-js/commit/4a168ef04cc0876ef9d331ec3f2a5df2a484e9e8))
* introduce sync search ([#1558](https://github.com/GetStream/stream-chat-js/issues/1558)) ([8e225d5](https://github.com/GetStream/stream-chat-js/commit/8e225d57f41c9c8ad92ae55f687593e8183f4e5b))
* offline drafts issues and optimistic update implementation ([#1566](https://github.com/GetStream/stream-chat-js/issues/1566)) ([570e431](https://github.com/GetStream/stream-chat-js/commit/570e431638a19d6bf37fa43586b9670c32aa80d8))

## [9.6.1](https://github.com/GetStream/stream-chat-js/compare/v9.6.0...v9.6.1) (2025-06-13)

### Bug Fixes

* use ref counting in WithSubscriptions abstract ([#1563](https://github.com/GetStream/stream-chat-js/issues/1563)) ([f31595b](https://github.com/GetStream/stream-chat-js/commit/f31595b8e1972cf023f6f0d1aac39584db8594e1))

## [9.6.0](https://github.com/GetStream/stream-chat-js/compare/v9.5.1...v9.6.0) (2025-06-12)

### Bug Fixes

* improve attachment upload error notification data ([#1542](https://github.com/GetStream/stream-chat-js/issues/1542)) ([a55a394](https://github.com/GetStream/stream-chat-js/commit/a55a394bb95b3c096389db2da3ee33db46aabda2))
* poll composer improvements ([#1560](https://github.com/GetStream/stream-chat-js/issues/1560)) ([b957e13](https://github.com/GetStream/stream-chat-js/commit/b957e1320fd3c8f6c64ee80b522ba39e11173c68))

### Features

* allow to send message with show_in_channel flag ([#1561](https://github.com/GetStream/stream-chat-js/issues/1561)) ([ae29f8b](https://github.com/GetStream/stream-chat-js/commit/ae29f8baa0880e6eb93a48c8686aee3685798023))

## [9.5.1](https://github.com/GetStream/stream-chat-js/compare/v9.5.0...v9.5.1) (2025-06-05)

### Bug Fixes

* broken delete channel type api ([#1556](https://github.com/GetStream/stream-chat-js/issues/1556)) ([f5b0d9c](https://github.com/GetStream/stream-chat-js/commit/f5b0d9ca897445363f03254f29517b3ae42081ec))
* prevent poll creation with options with white spaces only ([#1555](https://github.com/GetStream/stream-chat-js/issues/1555)) ([786de82](https://github.com/GetStream/stream-chat-js/commit/786de82751f439db6ae8be225653910f5f178b66))


## [9.5.0](https://github.com/GetStream/stream-chat-js/compare/v9.4.0...v9.5.0) (2025-06-04)

### Bug Fixes

* attach original token provider error as cause to loadToken rejection ([#1553](https://github.com/GetStream/stream-chat-js/issues/1553)) ([09dfd0b](https://github.com/GetStream/stream-chat-js/commit/09dfd0b9ea569dfa93318e2d4d216af1d474c887))

### Features

* add reminders ([#1554](https://github.com/GetStream/stream-chat-js/issues/1554)) ([506cf4a](https://github.com/GetStream/stream-chat-js/commit/506cf4abb7b6e59e79f5dc19e24ad6a55ca2e942))

## [9.4.0](https://github.com/GetStream/stream-chat-js/compare/v9.3.0...v9.4.0) (2025-06-03)

### Bug Fixes

* add status and code to object returned from ErrorFromResponse.toJSON ([#1552](https://github.com/GetStream/stream-chat-js/issues/1552)) ([9a7f616](https://github.com/GetStream/stream-chat-js/commit/9a7f61660bdf20dc679ad0b892c62378b90e2dd7))

### Features

* **StateStore:** state modifiers and store merging ([#1461](https://github.com/GetStream/stream-chat-js/issues/1461)) ([6887cd2](https://github.com/GetStream/stream-chat-js/commit/6887cd2672d6e26b0163208479b7fa9fdfe3cb7a))

## [9.3.0](https://github.com/GetStream/stream-chat-js/compare/v9.2.0...v9.3.0) (2025-05-28)

### Bug Fixes

* broken api return values and types ([#1550](https://github.com/GetStream/stream-chat-js/issues/1550)) ([07a204c](https://github.com/GetStream/stream-chat-js/commit/07a204c0594d4417f91e34468366553485303a66))
* override target scalar, null and undefined values with mergeWith ([#1549](https://github.com/GetStream/stream-chat-js/issues/1549)) ([ad3a328](https://github.com/GetStream/stream-chat-js/commit/ad3a3284d9070dd1ed4745a5b3628a8115bc8fc4))

### Features

* [CHA-858] Add event hooks to app settings ([#1537](https://github.com/GetStream/stream-chat-js/issues/1537)) ([4612572](https://github.com/GetStream/stream-chat-js/commit/4612572ac0c5ed71139780997e75c4d80dea9d64))

## [9.2.0](https://github.com/GetStream/stream-chat-js/compare/v9.1.1...v9.2.0) (2025-05-27)

### Bug Fixes

* add new poll option only when all of the current options are filled ([#1532](https://github.com/GetStream/stream-chat-js/issues/1532)) ([86cd646](https://github.com/GetStream/stream-chat-js/commit/86cd64656df76179745236ef8b6758f79a399e60))
* allow to compose non-empty message from draft without local edits ([#1533](https://github.com/GetStream/stream-chat-js/issues/1533)) ([a704fc3](https://github.com/GetStream/stream-chat-js/commit/a704fc37e441f4e38b769bce39aef98bc50dea4d))
* prevent empty poll options and questions in composition ([#1541](https://github.com/GetStream/stream-chat-js/issues/1541)) ([b2e2702](https://github.com/GetStream/stream-chat-js/commit/b2e2702af1b3a838bd0f7cde2e932bae1f56d2ee))
* respect attachment upload config for files of type FileReference ([#1545](https://github.com/GetStream/stream-chat-js/issues/1545)) ([5f4b551](https://github.com/GetStream/stream-chat-js/commit/5f4b551df7f9fa06205b57c76a569c15a656f923))
* upsert attachmemts only when attachment exist and handle FileList for react native ([#1539](https://github.com/GetStream/stream-chat-js/issues/1539)) ([a7f0e02](https://github.com/GetStream/stream-chat-js/commit/a7f0e023d543d688ceb8d74562fcea9c9f752f35))

### Features

* [MOD-513]: Soft/Hard Delete Messages on Ban ([#1538](https://github.com/GetStream/stream-chat-js/issues/1538)) ([5fff918](https://github.com/GetStream/stream-chat-js/commit/5fff918f3682ed80b49f34d14397cedcc1b59bc0))
* add toJSON to ErrorFromResponse class ([#1540](https://github.com/GetStream/stream-chat-js/issues/1540)) ([8f6948f](https://github.com/GetStream/stream-chat-js/commit/8f6948f124babcdb3b4d71d09788ea50ca5ff32d)), closes [GetStream/chat#8211](https://github.com/GetStream/chat/issues/8211)
* offline support rework ([#1543](https://github.com/GetStream/stream-chat-js/issues/1543)) ([f84d0f3](https://github.com/GetStream/stream-chat-js/commit/f84d0f3d3b5e86f41de4d7710a727bbff472d514))

### Refactors

* general code cleanup (Threads/Polls/MessageComposer) ([#1522](https://github.com/GetStream/stream-chat-js/issues/1522)) ([e4db506](https://github.com/GetStream/stream-chat-js/commit/e4db506d648fba4d84d727eda2c14f85db37f702))

## [9.1.1](https://github.com/GetStream/stream-chat-js/compare/v9.1.0...v9.1.1) (2025-05-12)

### Bug Fixes

* add optional raw queryChannels api response ([#1530](https://github.com/GetStream/stream-chat-js/issues/1530)) ([23eebf0](https://github.com/GetStream/stream-chat-js/commit/23eebf0702dfbf70f52b0aea7e5d2939de604ecf))

## [9.1.0](https://github.com/GetStream/stream-chat-js/compare/v9.0.1...v9.1.0) (2025-05-09)

### Bug Fixes

* exclude other data from poll messages and refresh poll composer state on poll creation ([#1528](https://github.com/GetStream/stream-chat-js/issues/1528)) ([2389ff4](https://github.com/GetStream/stream-chat-js/commit/2389ff475d420987cfb607fb31a1b4e4de6a024d))
* prevent awaiting suggestion search results in TextComposerMiddlewareExecutor ([#1525](https://github.com/GetStream/stream-chat-js/issues/1525)) ([bf607d3](https://github.com/GetStream/stream-chat-js/commit/bf607d3756cdfa677badbfa8de1d8c69d20daf74))

### Features

* allow to inject errors to during PollComposer field updates ([#1527](https://github.com/GetStream/stream-chat-js/issues/1527)) ([81d9bb1](https://github.com/GetStream/stream-chat-js/commit/81d9bb1cdef538c481fd9951f13fa60108cb8828))

## [9.0.1](https://github.com/GetStream/stream-chat-js/compare/v9.0.0...v9.0.1) (2025-05-07)

### Bug Fixes

* add user to RESERVED_UPDATED_MESSAGE_FIELDS ([#1526](https://github.com/GetStream/stream-chat-js/issues/1526)) ([63b6b82](https://github.com/GetStream/stream-chat-js/commit/63b6b82cf888c0e903ba97afa4a7e3f16640cd7b))

## [9.0.0](https://github.com/GetStream/stream-chat-js/compare/v8.60.0...v9.0.0) (2025-05-06)

### ⚠ BREAKING CHANGES

* Replacement of FormatMessageResponse with LocalMessage
type
* `ErrorFromResponse` class constructor now requires
second parameter (`status`, `response` and optionally `code`)
* dropped jsDelivr bundle (#1468)
* dropped `StreamChatGenerics`, use `Custom<Entity>Data` to extend your
types
* type `InviteOptions` has been renamed to `UpdateChannelOptions`
* type `UpdateChannelOptions` has been renamed to
`UpdateChannelTypeRequest`
* type `ThreadResponseCustomData` has been renamed to `CustomThreadData`
* type `MarkAllReadOptions` has been deleted in favour of type
`MarkChannelsReadOptions`
* type `QueryFilter` no longer supports `$ne` and `$nin` operators
* type `ChannelMembership` has been deleted in favour of type
`ChannelMemberResponse`
* function `formatMessage` (`utils.ts`) no longer returns `__html`
property in the formatted message output

### Bug Fixes

* [REACT-344] remove Agora & 100ms integrations ([#1519](https://github.com/GetStream/stream-chat-js/issues/1519)) ([16cd81a](https://github.com/GetStream/stream-chat-js/commit/16cd81a06c3f3daf4f6955d3c7f353283400031e))
* add image property to UserResponse type ([#1486](https://github.com/GetStream/stream-chat-js/issues/1486)) ([2a57b7f](https://github.com/GetStream/stream-chat-js/commit/2a57b7f965e6b422d32990321a464519485fec1d))
* adjust ChannelResponse, ChannelData & PollResponse ([#1493](https://github.com/GetStream/stream-chat-js/issues/1493)) ([39091c7](https://github.com/GetStream/stream-chat-js/commit/39091c7ee9b5a601809aca9773b87b3c95181709))
* adjust ErrorFromResponse error class ([#1491](https://github.com/GetStream/stream-chat-js/issues/1491)) ([ff32bd2](https://github.com/GetStream/stream-chat-js/commit/ff32bd26c90c85b2e6200a65ba7dd7852952517f))
* increase package.json[engines.node] version ([6764bad](https://github.com/GetStream/stream-chat-js/commit/6764bad05990f113b66c311bed2967faaac4e11f))
* multiple module augmentation fails in Angular ([#1488](https://github.com/GetStream/stream-chat-js/issues/1488)) ([7f8a9a0](https://github.com/GetStream/stream-chat-js/commit/7f8a9a08ca14b3c26e1515ab1a9d80f7287570ee))
* omit name from CustomChannelData for ChannelFilters ([#1494](https://github.com/GetStream/stream-chat-js/issues/1494)) ([d7030c2](https://github.com/GetStream/stream-chat-js/commit/d7030c2957013f213de30a49bb70a47008be2d87))
* **qa:** adjust Event & ChannelData types ([#1524](https://github.com/GetStream/stream-chat-js/issues/1524)) ([f1d73fd](https://github.com/GetStream/stream-chat-js/commit/f1d73fd12c86ccf307fab47c51d39c71bad66370))
* remove message composer bugs ([#1521](https://github.com/GetStream/stream-chat-js/issues/1521)) ([8b324eb](https://github.com/GetStream/stream-chat-js/commit/8b324ebf01c99f6c55219da9d210bb24689f2819))
* replace StreamChatGenerics with module augmentation ([#1458](https://github.com/GetStream/stream-chat-js/issues/1458)) ([feb97da](https://github.com/GetStream/stream-chat-js/commit/feb97da08a5c4fa325156517111bb58402a1f7b8))

### Features

* add missing configuration parameters for AttachmentManager and TextComposer ([#1520](https://github.com/GetStream/stream-chat-js/issues/1520)) ([44902e7](https://github.com/GetStream/stream-chat-js/commit/44902e76596a271e098e545e08764e7569ca1c0e))
* disable link previews in message composer ([02cd9a8](https://github.com/GetStream/stream-chat-js/commit/02cd9a8d8a2a3acc31631edcdea2c9cf9f5afb53))
* improve MessageComposer ergonomics ([2c0c639](https://github.com/GetStream/stream-chat-js/commit/2c0c639b6539fe82e6bc39d9a35a2905d33287c6))
* make MessageComposer middleware executors public ([9aae032](https://github.com/GetStream/stream-chat-js/commit/9aae032edbdf45bc7d7bf5c25695e7246b8d1821))
* message composer ([#1495](https://github.com/GetStream/stream-chat-js/issues/1495)) ([0c07524](https://github.com/GetStream/stream-chat-js/commit/0c07524f6551e9257b229b262b4d1e03ab44561b)), closes [stream-chat-react#2669](https://github.com/GetStream/stream-chat-react/issues/2669)
* middleware handler API improvement ([#1523](https://github.com/GetStream/stream-chat-js/issues/1523)) ([9d8992d](https://github.com/GetStream/stream-chat-js/commit/9d8992dbd0735fb78ef663f25bc58c97a526fb18))

## [9.0.0-rc.16](https://github.com/GetStream/stream-chat-js/compare/v9.0.0-rc.15...v9.0.0-rc.16) (2025-05-02)

### Bug Fixes

* remove message composer bugs ([#1521](https://github.com/GetStream/stream-chat-js/issues/1521)) ([8b324eb](https://github.com/GetStream/stream-chat-js/commit/8b324ebf01c99f6c55219da9d210bb24689f2819))

## [9.0.0-rc.15](https://github.com/GetStream/stream-chat-js/compare/v9.0.0-rc.14...v9.0.0-rc.15) (2025-04-30)

### Features

* improve MessageComposer ergonomics ([2c0c639](https://github.com/GetStream/stream-chat-js/commit/2c0c639b6539fe82e6bc39d9a35a2905d33287c6))

## [9.0.0-rc.14](https://github.com/GetStream/stream-chat-js/compare/v9.0.0-rc.13...v9.0.0-rc.14) (2025-04-29)

### Features

* make MessageComposer middleware executors public ([9aae032](https://github.com/GetStream/stream-chat-js/commit/9aae032edbdf45bc7d7bf5c25695e7246b8d1821))

## [9.0.0-rc.13](https://github.com/GetStream/stream-chat-js/compare/v9.0.0-rc.12...v9.0.0-rc.13) (2025-04-28)

### Features

* disable link previews in message composer ([02cd9a8](https://github.com/GetStream/stream-chat-js/commit/02cd9a8d8a2a3acc31631edcdea2c9cf9f5afb53))

## [9.0.0-rc.12](https://github.com/GetStream/stream-chat-js/compare/v9.0.0-rc.11...v9.0.0-rc.12) (2025-04-28)

### Features

* add missing configuration parameters for AttachmentManager and TextComposer ([#1520](https://github.com/GetStream/stream-chat-js/issues/1520)) ([44902e7](https://github.com/GetStream/stream-chat-js/commit/44902e76596a271e098e545e08764e7569ca1c0e))

## [9.0.0-rc.11](https://github.com/GetStream/stream-chat-js/compare/v9.0.0-rc.10...v9.0.0-rc.11) (2025-04-28)

### ⚠ BREAKING CHANGES

* Replacement of FormatMessageResponse with LocalMessage
type

### Bug Fixes

* [REACT-344] remove Agora & 100ms integrations ([#1519](https://github.com/GetStream/stream-chat-js/issues/1519)) ([16cd81a](https://github.com/GetStream/stream-chat-js/commit/16cd81a06c3f3daf4f6955d3c7f353283400031e))
* [REACT-350] make archived_at & pinned_at nullable ([#1515](https://github.com/GetStream/stream-chat-js/issues/1515)) ([318825a](https://github.com/GetStream/stream-chat-js/commit/318825a335342c2e32d19469f736df95feb87bee))
* [REACT-353] unify pinned_at & archived_at nullish values ([#1516](https://github.com/GetStream/stream-chat-js/issues/1516)) ([a840226](https://github.com/GetStream/stream-chat-js/commit/a8402268fabe1826e74e383afd9962bd6ab6376f)), closes [#1515](https://github.com/GetStream/stream-chat-js/issues/1515)

### Features

* [CHA-794] Add sort and filter param to queryThreads ([#1511](https://github.com/GetStream/stream-chat-js/issues/1511)) ([ea7fe99](https://github.com/GetStream/stream-chat-js/commit/ea7fe999aa6d7609fa58e4808b067a8457cf187f))
* [CHA-855] - Refactoring partial update member ([#1517](https://github.com/GetStream/stream-chat-js/issues/1517)) ([e4f7e68](https://github.com/GetStream/stream-chat-js/commit/e4f7e68298e0959309aa592ce778f6cbbbcc4ab0))
* message composer ([#1495](https://github.com/GetStream/stream-chat-js/issues/1495)) ([0c07524](https://github.com/GetStream/stream-chat-js/commit/0c07524f6551e9257b229b262b4d1e03ab44561b)), closes [stream-chat-react#2669](https://github.com/GetStream/stream-chat-react/issues/2669)

## [9.0.0-rc.10](https://github.com/GetStream/stream-chat-js/compare/v9.0.0-rc.9...v9.0.0-rc.10) (2025-04-09)

### Bug Fixes

* [CHA-826] normalize queryDrafts sort ([#1509](https://github.com/GetStream/stream-chat-js/issues/1509)) ([6df96c3](https://github.com/GetStream/stream-chat-js/commit/6df96c3d171d11891985307a71728063cacac73f))
* add event fields on creating campaign ([#1512](https://github.com/GetStream/stream-chat-js/issues/1512)) ([6c76d6d](https://github.com/GetStream/stream-chat-js/commit/6c76d6db1f33ae14bee546bbf952317a8a144c43))

### Features

* [CHA-660] - Team based roles ([#1499](https://github.com/GetStream/stream-chat-js/issues/1499)) ([dd62cff](https://github.com/GetStream/stream-chat-js/commit/dd62cff38e03678fb04222563e0dae75916ccadb))
* add show_channels flag to campaigns ([#1513](https://github.com/GetStream/stream-chat-js/issues/1513)) ([5344d2c](https://github.com/GetStream/stream-chat-js/commit/5344d2c6db205063c4e1c73f449e31c6ed6197c5))
* user profile check endpoint ([#1503](https://github.com/GetStream/stream-chat-js/issues/1503)) ([8114c22](https://github.com/GetStream/stream-chat-js/commit/8114c223b2a6650a89790e64a236d1a03cf64c3b))

### Chores

* **deps:** upgrade @babel/runtime to v7.27.0 ([#1508](https://github.com/GetStream/stream-chat-js/issues/1508)) ([eb29626](https://github.com/GetStream/stream-chat-js/commit/eb296263d258101c310eb1c0f44ca3fc2ced627c)), closes [#1502](https://github.com/GetStream/stream-chat-js/issues/1502)

## [9.0.0-rc.9](https://github.com/GetStream/stream-chat-js/compare/v9.0.0-rc.8...v9.0.0-rc.9) (2025-03-25)

### Bug Fixes

* provide a way for a suffix to be added to wsUrl ([#1497](https://github.com/GetStream/stream-chat-js/issues/1497)) ([d14d0ff](https://github.com/GetStream/stream-chat-js/commit/d14d0ff1df942ab8ef4493c8ad7feb7601b951f2))
* use URLSearchParams when building WS url ([#1498](https://github.com/GetStream/stream-chat-js/issues/1498)) ([9413433](https://github.com/GetStream/stream-chat-js/commit/9413433c8544b8dfa96a878847fe94954935d529))

### Features

* [CHA-375] add draft messages api ([#1490](https://github.com/GetStream/stream-chat-js/issues/1490)) ([3a7f732](https://github.com/GetStream/stream-chat-js/commit/3a7f7327cb23bdf8578f9cffa885bcd1594f1cde))

## [9.0.0-rc.8](https://github.com/GetStream/stream-chat-js/compare/v9.0.0-rc.7...v9.0.0-rc.8) (2025-03-12)

### Bug Fixes

* adjust ChannelResponse, ChannelData & PollResponse ([#1493](https://github.com/GetStream/stream-chat-js/issues/1493)) ([39091c7](https://github.com/GetStream/stream-chat-js/commit/39091c7ee9b5a601809aca9773b87b3c95181709))
* omit name from CustomChannelData for ChannelFilters ([#1494](https://github.com/GetStream/stream-chat-js/issues/1494)) ([d7030c2](https://github.com/GetStream/stream-chat-js/commit/d7030c2957013f213de30a49bb70a47008be2d87))

## [9.0.0-rc.7](https://github.com/GetStream/stream-chat-js/compare/v9.0.0-rc.6...v9.0.0-rc.7) (2025-03-11)

### ⚠ BREAKING CHANGES

* `ErrorFromResponse` class constructor now requires
second parameter (`status`, `response` and optionally `code`)

### Bug Fixes

* adjust ErrorFromResponse error class ([#1491](https://github.com/GetStream/stream-chat-js/issues/1491)) ([ff32bd2](https://github.com/GetStream/stream-chat-js/commit/ff32bd26c90c85b2e6200a65ba7dd7852952517f))

## [9.0.0-rc.6](https://github.com/GetStream/stream-chat-js/compare/v9.0.0-rc.5...v9.0.0-rc.6) (2025-03-06)

### Bug Fixes

* add image property to UserResponse type ([#1486](https://github.com/GetStream/stream-chat-js/issues/1486)) ([2a57b7f](https://github.com/GetStream/stream-chat-js/commit/2a57b7f965e6b422d32990321a464519485fec1d))

## [9.0.0-rc.5](https://github.com/GetStream/stream-chat-js/compare/v9.0.0-rc.4...v9.0.0-rc.5) (2025-03-05)

### Bug Fixes

* multiple module augmentation fails in Angular ([#1488](https://github.com/GetStream/stream-chat-js/issues/1488)) ([7f8a9a0](https://github.com/GetStream/stream-chat-js/commit/7f8a9a08ca14b3c26e1515ab1a9d80f7287570ee))

## [9.0.0-rc.4](https://github.com/GetStream/stream-chat-js/compare/v9.0.0-rc.3...v9.0.0-rc.4) (2025-03-05)

### Bug Fixes

* add extra user agent fields resolvable by react native ([#1477](https://github.com/GetStream/stream-chat-js/issues/1477)) ([4232150](https://github.com/GetStream/stream-chat-js/commit/42321500096491252211b57e3d238cfe920a0777))
* add missing env variable in rollup config ([#1480](https://github.com/GetStream/stream-chat-js/issues/1480)) ([a935e9e](https://github.com/GetStream/stream-chat-js/commit/a935e9e79232da0df9d951119f48891da59d6281))
* properly encode user agent on WS connection ([#1482](https://github.com/GetStream/stream-chat-js/issues/1482)) ([58b538b](https://github.com/GetStream/stream-chat-js/commit/58b538b5380000cfcf2abeb369b5ef6a0acf3913))
* remove pinned_at from the updateMessage api ([#1484](https://github.com/GetStream/stream-chat-js/issues/1484)) ([7b73cac](https://github.com/GetStream/stream-chat-js/commit/7b73cac6ab3c3c0812f1605024f3d73fad189cca))

## [9.0.0-rc.3](https://github.com/GetStream/stream-chat-js/compare/v9.0.0-rc.2...v9.0.0-rc.3) (2025-02-27)

### Bug Fixes

* export promoteChannel ([#1474](https://github.com/GetStream/stream-chat-js/issues/1474)) ([f2ba914](https://github.com/GetStream/stream-chat-js/commit/f2ba9141fc5375e00706d653dc96f122896631f9))

## [9.0.0-rc.2](https://github.com/GetStream/stream-chat-js/compare/v9.0.0-rc.1...v9.0.0-rc.2) (2025-02-27)

### Bug Fixes

* increase package.json[engines.node] version ([6764bad](https://github.com/GetStream/stream-chat-js/commit/6764bad05990f113b66c311bed2967faaac4e11f))

## [9.0.0-rc.1](https://github.com/GetStream/stream-chat-js/compare/v8.57.1...v9.0.0-rc.1) (2025-02-27)

### ⚠ BREAKING CHANGES

* dropped jsDelivr bundle (#1468)
* dropped `StreamChatGenerics`, use `Custom<Entity>Data` to extend your
types
* type `InviteOptions` has been renamed to `UpdateChannelOptions`
* type `UpdateChannelOptions` has been renamed to
`UpdateChannelTypeRequest`
* type `ThreadResponseCustomData` has been renamed to `CustomThreadData`
* type `MarkAllReadOptions` has been deleted in favour of type
`MarkChannelsReadOptions`
* type `QueryFilter` no longer supports `$ne` and `$nin` operators
* type `ChannelMembership` has been deleted in favour of type
`ChannelMemberResponse`
* function `formatMessage` (`utils.ts`) no longer returns `__html`
property in the formatted message output

### Bug Fixes

* replace StreamChatGenerics with module augmentation ([#1458](https://github.com/GetStream/stream-chat-js/issues/1458)) ([feb97da](https://github.com/GetStream/stream-chat-js/commit/feb97da08a5c4fa325156517111bb58402a1f7b8))

# Changelog

All notable changes to this project will be documented in this file. See [standard-version](https://github.com/conventional-changelog/standard-version) for commit guidelines.

## [8.60.0](https://github.com/GetStream/stream-chat-js/compare/v8.59.0...v8.60.0) (2025-04-17)


### Features

* [CHA-794] Add sort and filter param to queryThreads ([#1511](https://github.com/GetStream/stream-chat-js/issues/1511)) ([ea7fe99](https://github.com/GetStream/stream-chat-js/commit/ea7fe999aa6d7609fa58e4808b067a8457cf187f))
* [CHA-855] - Refactoring partial update member ([#1517](https://github.com/GetStream/stream-chat-js/issues/1517)) ([e4f7e68](https://github.com/GetStream/stream-chat-js/commit/e4f7e68298e0959309aa592ce778f6cbbbcc4ab0))


### Bug Fixes

* [REACT-350] make archived_at & pinned_at nullable ([#1515](https://github.com/GetStream/stream-chat-js/issues/1515)) ([318825a](https://github.com/GetStream/stream-chat-js/commit/318825a335342c2e32d19469f736df95feb87bee))
* [REACT-353] unify pinned_at & archived_at nullish values ([#1516](https://github.com/GetStream/stream-chat-js/issues/1516)) ([a840226](https://github.com/GetStream/stream-chat-js/commit/a8402268fabe1826e74e383afd9962bd6ab6376f)), closes [#1515](https://github.com/GetStream/stream-chat-js/issues/1515)

## [8.59.0](https://github.com/GetStream/stream-chat-js/compare/v8.58.0...v8.59.0) (2025-04-08)


### Features

* [CHA-660] - Team based roles ([#1499](https://github.com/GetStream/stream-chat-js/issues/1499)) ([dd62cff](https://github.com/GetStream/stream-chat-js/commit/dd62cff38e03678fb04222563e0dae75916ccadb))
* add show_channels flag to campaigns ([#1513](https://github.com/GetStream/stream-chat-js/issues/1513)) ([5344d2c](https://github.com/GetStream/stream-chat-js/commit/5344d2c6db205063c4e1c73f449e31c6ed6197c5))


### Bug Fixes

* [CHA-826] normalize queryDrafts sort ([#1509](https://github.com/GetStream/stream-chat-js/issues/1509)) ([6df96c3](https://github.com/GetStream/stream-chat-js/commit/6df96c3d171d11891985307a71728063cacac73f))
* add event fields on creating campaign ([#1512](https://github.com/GetStream/stream-chat-js/issues/1512)) ([6c76d6d](https://github.com/GetStream/stream-chat-js/commit/6c76d6db1f33ae14bee546bbf952317a8a144c43))


## [8.58.0](https://github.com/GetStream/stream-chat-js/compare/v8.57.6...v8.58.0) (2025-04-01)


### Features

* [CHA-375] add draft messages api ([#1490](https://github.com/GetStream/stream-chat-js/issues/1490)) ([3a7f732](https://github.com/GetStream/stream-chat-js/commit/3a7f7327cb23bdf8578f9cffa885bcd1594f1cde))
* user profile check endpoint ([#1503](https://github.com/GetStream/stream-chat-js/issues/1503)) ([8114c22](https://github.com/GetStream/stream-chat-js/commit/8114c223b2a6650a89790e64a236d1a03cf64c3b))


### Bug Fixes

* provide a way for a suffix to be added to wsUrl ([#1497](https://github.com/GetStream/stream-chat-js/issues/1497)) ([d14d0ff](https://github.com/GetStream/stream-chat-js/commit/d14d0ff1df942ab8ef4493c8ad7feb7601b951f2))
* use URLSearchParams when building WS url ([#1498](https://github.com/GetStream/stream-chat-js/issues/1498)) ([9413433](https://github.com/GetStream/stream-chat-js/commit/9413433c8544b8dfa96a878847fe94954935d529))

### [8.57.6](https://github.com/GetStream/stream-chat-js/compare/v8.57.5...v8.57.6) (2025-03-03)


### Bug Fixes

* remove pinned_at from the updateMessage api ([#1484](https://github.com/GetStream/stream-chat-js/issues/1484)) ([7b73cac](https://github.com/GetStream/stream-chat-js/commit/7b73cac6ab3c3c0812f1605024f3d73fad189cca))

### [8.57.5](https://github.com/GetStream/stream-chat-js/compare/v8.57.4...v8.57.5) (2025-03-01)


### Bug Fixes

* properly encode user agent on WS connection ([#1482](https://github.com/GetStream/stream-chat-js/issues/1482)) ([58b538b](https://github.com/GetStream/stream-chat-js/commit/58b538b5380000cfcf2abeb369b5ef6a0acf3913))

### [8.57.4](https://github.com/GetStream/stream-chat-js/compare/v8.57.3...v8.57.4) (2025-02-28)


### Bug Fixes

* add missing env variable in rollup config ([#1480](https://github.com/GetStream/stream-chat-js/issues/1480)) ([a935e9e](https://github.com/GetStream/stream-chat-js/commit/a935e9e79232da0df9d951119f48891da59d6281))

### [8.57.3](https://github.com/GetStream/stream-chat-js/compare/v8.57.2...v8.57.3) (2025-02-28)


### Bug Fixes

* add extra user agent fields resolvable by react native ([#1477](https://github.com/GetStream/stream-chat-js/issues/1477)) ([4232150](https://github.com/GetStream/stream-chat-js/commit/42321500096491252211b57e3d238cfe920a0777))

### [8.57.2](https://github.com/GetStream/stream-chat-js/compare/v8.57.1...v8.57.2) (2025-02-27)


### Bug Fixes

* export promoteChannel ([#1474](https://github.com/GetStream/stream-chat-js/issues/1474)) ([f2ba914](https://github.com/GetStream/stream-chat-js/commit/f2ba9141fc5375e00706d653dc96f122896631f9))

### [8.57.1](https://github.com/GetStream/stream-chat-js/compare/v8.56.1...v8.57.1) (2025-02-27)


### Features

* add option to override channel.updated handler in ChannelManager ([#1471](https://github.com/GetStream/stream-chat-js/issues/1471)) ([9082084](https://github.com/GetStream/stream-chat-js/commit/9082084c2aa169ce557990640eb58a57f9dcb471))
* expand campaign stats ([#1470](https://github.com/GetStream/stream-chat-js/issues/1470)) ([cc6404c](https://github.com/GetStream/stream-chat-js/commit/cc6404c8e8687754aed23b62133a737f1f6ad535))
* support campaign user pagination ([#1462](https://github.com/GetStream/stream-chat-js/issues/1462)) ([c629018](https://github.com/GetStream/stream-chat-js/commit/c629018df77b8a956b4cf533b0c2bbeb701a03c8))
* support new X-Stream-Client format ([#1469](https://github.com/GetStream/stream-chat-js/issues/1469)) ([fdb875b](https://github.com/GetStream/stream-chat-js/commit/fdb875b53b9ec38dc81a3afc5c00f3bc561ef06a))


### Bug Fixes

* return jsDelivr for v8.x ([392dade](https://github.com/GetStream/stream-chat-js/commit/392dade531f0c68f25c2b1ca624f4b645e4b7498))

## [8.57.0](https://github.com/GetStream/stream-chat-js/compare/v8.56.1...v8.57.0) (2025-02-26)

### Features

* add option to override channel.updated handler in ChannelManager ([#1471](https://github.com/GetStream/stream-chat-js/issues/1471)) ([9082084](https://github.com/GetStream/stream-chat-js/commit/9082084c2aa169ce557990640eb58a57f9dcb471))
* expand campaign stats ([#1470](https://github.com/GetStream/stream-chat-js/issues/1470)) ([cc6404c](https://github.com/GetStream/stream-chat-js/commit/cc6404c8e8687754aed23b62133a737f1f6ad535))
* support campaign user pagination ([#1462](https://github.com/GetStream/stream-chat-js/issues/1462)) ([c629018](https://github.com/GetStream/stream-chat-js/commit/c629018df77b8a956b4cf533b0c2bbeb701a03c8))
* support new X-Stream-Client format ([#1469](https://github.com/GetStream/stream-chat-js/issues/1469)) ([fdb875b](https://github.com/GetStream/stream-chat-js/commit/fdb875b53b9ec38dc81a3afc5c00f3bc561ef06a))

### [8.56.1](https://github.com/GetStream/stream-chat-js/compare/v8.56.0...v8.56.1) (2025-02-13)


### Bug Fixes

* premature channels state consumption in ChannelManager ([#1466](https://github.com/GetStream/stream-chat-js/issues/1466)) ([ab24bf8](https://github.com/GetStream/stream-chat-js/commit/ab24bf8bc5c0ba7dab3b972cfcc2ed829471fa04))

## [8.56.0](https://github.com/GetStream/stream-chat-js/compare/v8.55.0...v8.56.0) (2025-02-11)


### Features

* reactive channel list ([#1460](https://github.com/GetStream/stream-chat-js/issues/1460)) ([e6a78bf](https://github.com/GetStream/stream-chat-js/commit/e6a78bfc8a2465e7e67a0e982108b38e4ce07b3a))

## [8.55.0](https://github.com/GetStream/stream-chat-js/compare/v8.54.1...v8.55.0) (2025-01-31)


### Features

* add SearchController ([#1434](https://github.com/GetStream/stream-chat-js/issues/1434)) ([7f09a35](https://github.com/GetStream/stream-chat-js/commit/7f09a3509f6a4c204dc1795e564c2e1d75e38be8))

### [8.54.1](https://github.com/GetStream/stream-chat-js/compare/v8.54.0...v8.54.1) (2025-01-30)


### Bug Fixes

* add missing types for review queue filter ([#1449](https://github.com/GetStream/stream-chat-js/issues/1449)) ([b2a01bf](https://github.com/GetStream/stream-chat-js/commit/b2a01bf1e0869bb9f3368e32dc2ce55c26eb9c34))
* improper poll state overwrite ([#1456](https://github.com/GetStream/stream-chat-js/issues/1456)) ([4384085](https://github.com/GetStream/stream-chat-js/commit/4384085be45281c0df104bdf6f18f25dd51c98b4))

## [8.54.0](https://github.com/GetStream/stream-chat-js/compare/v8.53.0...v8.54.0) (2025-01-29)


### Features

* multitenant blocklist support ([#1450](https://github.com/GetStream/stream-chat-js/issues/1450)) ([e06d1bb](https://github.com/GetStream/stream-chat-js/commit/e06d1bbe019d36376e570077cfae02b5485e1350))

## [8.53.0](https://github.com/GetStream/stream-chat-js/compare/v8.52.3...v8.53.0) (2025-01-28)


### Features

* push preferences ([#1431](https://github.com/GetStream/stream-chat-js/issues/1431)) ([c9861fd](https://github.com/GetStream/stream-chat-js/commit/c9861fd8f73be2446029368d98b88433d77a3443))


### Bug Fixes

* make initial message pagination state pesimistic ([#1444](https://github.com/GetStream/stream-chat-js/issues/1444)) ([24c94a4](https://github.com/GetStream/stream-chat-js/commit/24c94a41f1c25e6e6b6f871c8b87949ac54e8e8d))

### [8.52.3](https://github.com/GetStream/stream-chat-js/compare/v8.52.2...v8.52.3) (2025-01-24)


### Bug Fixes

* correct reviewqueue item filter: teams ([#1447](https://github.com/GetStream/stream-chat-js/issues/1447)) ([39a8411](https://github.com/GetStream/stream-chat-js/commit/39a84119672784243f02fd603dc57c122b0d111d))

### [8.52.2](https://github.com/GetStream/stream-chat-js/compare/v8.52.1...v8.52.2) (2025-01-24)


### Bug Fixes

* add team to reviewqueue filter types ([#1445](https://github.com/GetStream/stream-chat-js/issues/1445)) ([dd1c6e5](https://github.com/GetStream/stream-chat-js/commit/dd1c6e5fa4a4eaa819c4aa38c649a7275117c7c3))

### [8.52.1](https://github.com/GetStream/stream-chat-js/compare/v8.52.0...v8.52.1) (2025-01-22)


### Bug Fixes

* add cache disabling option ([#1442](https://github.com/GetStream/stream-chat-js/issues/1442)) ([2bfdacd](https://github.com/GetStream/stream-chat-js/commit/2bfdacddd0b1505157652a3637b96291708a3a69))

## [8.52.0](https://github.com/GetStream/stream-chat-js/compare/v8.51.0...v8.52.0) (2025-01-20)


### Features

* add translate API support ([#1415](https://github.com/GetStream/stream-chat-js/issues/1415)) ([7c1c58d](https://github.com/GetStream/stream-chat-js/commit/7c1c58df4d0c7cffdadf7062189053d9b7a5fb80))

## [8.51.0](https://github.com/GetStream/stream-chat-js/compare/v8.50.0...v8.51.0) (2025-01-17)


### Features

* **threads:** handle custom data ([#1428](https://github.com/GetStream/stream-chat-js/issues/1428)) ([964f008](https://github.com/GetStream/stream-chat-js/commit/964f008dfca0c7740995d708dec12cdfbeb1b8b8))

## [8.50.0](https://github.com/GetStream/stream-chat-js/compare/v8.49.0...v8.50.0) (2025-01-16)


### Features

* support CampaignSenderMode ([#1425](https://github.com/GetStream/stream-chat-js/issues/1425)) ([27ca29a](https://github.com/GetStream/stream-chat-js/commit/27ca29aacd043ee25467282ed894a6ef5e9a542f))


### Bug Fixes

* move `pinned_at` sort option to `ChannelSortBase` ([#1430](https://github.com/GetStream/stream-chat-js/issues/1430)) ([eb9d518](https://github.com/GetStream/stream-chat-js/commit/eb9d5187cc19c6a9b8b32100daa6efa96f46a69c))

## [8.49.0](https://github.com/GetStream/stream-chat-js/compare/v8.48.0...v8.49.0) (2024-12-23)


### Features

* multi tenancy moderation configuration support ([#1426](https://github.com/GetStream/stream-chat-js/issues/1426)) ([ef8736d](https://github.com/GetStream/stream-chat-js/commit/ef8736db680d43f2be48cfaeeb90754b071fa38b))

## [8.48.0](https://github.com/GetStream/stream-chat-js/compare/v8.47.1...v8.48.0) (2024-12-20)


### Features

* **moderation:** add custom check API ([#1411](https://github.com/GetStream/stream-chat-js/issues/1411)) ([ce204d1](https://github.com/GetStream/stream-chat-js/commit/ce204d169d6f383cfa36853086c891eb6d13a968))

### [8.47.1](https://github.com/GetStream/stream-chat-js/compare/v8.47.0...v8.47.1) (2024-12-18)


### Bug Fixes

* message duplication when some messages have the same creation timestamp ([#1421](https://github.com/GetStream/stream-chat-js/issues/1421)) ([b7b019a](https://github.com/GetStream/stream-chat-js/commit/b7b019afa9bbe4d25c40ef6874f9219172991b7d))
* **search:** missing thread_participants in message ([#1412](https://github.com/GetStream/stream-chat-js/issues/1412)) ([af5cb81](https://github.com/GetStream/stream-chat-js/commit/af5cb81051cc7f1964fb17072fd07a2dd9f0b74b))

## [8.47.0](https://github.com/GetStream/stream-chat-js/compare/v8.46.1...v8.47.0) (2024-12-13)


### Features

* add team to channel template ([#1416](https://github.com/GetStream/stream-chat-js/issues/1416)) ([56bc83e](https://github.com/GetStream/stream-chat-js/commit/56bc83ee94d5f9859ebb24edd5f20f9a3b86aaca))


### Bug Fixes

* revert membership initialization behavior ([#1417](https://github.com/GetStream/stream-chat-js/issues/1417)) ([12aa4af](https://github.com/GetStream/stream-chat-js/commit/12aa4af73cade951dec21ec9b94b343eb36ec296))

### [8.46.1](https://github.com/GetStream/stream-chat-js/compare/v8.46.0...v8.46.1) (2024-12-11)


### Bug Fixes

* update membership object on member events ([#1409](https://github.com/GetStream/stream-chat-js/issues/1409)) ([5d1e4c4](https://github.com/GetStream/stream-chat-js/commit/5d1e4c4ffaf68bb372cefb6fde769858498a143e))

## [8.46.0](https://github.com/GetStream/stream-chat-js/compare/v8.45.3...v8.46.0) (2024-12-03)


### Features

* add AI related user events ([#1400](https://github.com/GetStream/stream-chat-js/issues/1400)) ([b1d4249](https://github.com/GetStream/stream-chat-js/commit/b1d42492e6098ab682d84f348a98a73bdf77485f))

### [8.45.3](https://github.com/GetStream/stream-chat-js/compare/v8.45.2...v8.45.3) (2024-11-28)


### Bug Fixes

* make _hydrateMembers merge objects instead of overriding them ([#1397](https://github.com/GetStream/stream-chat-js/issues/1397)) ([6a51159](https://github.com/GetStream/stream-chat-js/commit/6a51159d634ef46a355e30f30448dfa65f0a97fb))

### [8.45.2](https://github.com/GetStream/stream-chat-js/compare/v8.45.1...v8.45.2) (2024-11-26)

### [8.45.1](https://github.com/GetStream/stream-chat-js/compare/v8.45.0...v8.45.1) (2024-11-19)


### Bug Fixes

* remove unstable properties from ModerationResponse type ([#1395](https://github.com/GetStream/stream-chat-js/issues/1395)) ([65c48e3](https://github.com/GetStream/stream-chat-js/commit/65c48e3ed755350adb8e3a9e2b57758168f0dc7c))

## [8.45.0](https://github.com/GetStream/stream-chat-js/compare/v8.44.0...v8.45.0) (2024-11-15)


### Features

* add typescript support for moderation V2 payload in message response ([#1392](https://github.com/GetStream/stream-chat-js/issues/1392)) ([79fa5ce](https://github.com/GetStream/stream-chat-js/commit/79fa5cee7fac594589fee98f75d9d1109c8ee45d))


### Bug Fixes

* fully reset token manager on user disconnect ([#1391](https://github.com/GetStream/stream-chat-js/issues/1391)) ([0a68e25](https://github.com/GetStream/stream-chat-js/commit/0a68e252b15e29007e31751ed5cca9ece5e84f87))

## [8.44.0](https://github.com/GetStream/stream-chat-js/compare/v8.43.0...v8.44.0) (2024-11-13)


### Features

* add typescript support for custom channel member fields ([#1389](https://github.com/GetStream/stream-chat-js/issues/1389)) ([f2268df](https://github.com/GetStream/stream-chat-js/commit/f2268df3c3fe68ff73654d5752f0d41f371bbff9))


### Bug Fixes

* thread manager bugs ([#1372](https://github.com/GetStream/stream-chat-js/issues/1372)) ([7435a58](https://github.com/GetStream/stream-chat-js/commit/7435a580628a5dc368f0eb8a87bc5fe4cafbf60c))

## [8.43.0](https://github.com/GetStream/stream-chat-js/compare/v8.42.0...v8.43.0) (2024-11-07)


### Features

* add support for archiving channels ([#1386](https://github.com/GetStream/stream-chat-js/issues/1386)) ([2e74619](https://github.com/GetStream/stream-chat-js/commit/2e74619afda85afdec6c6a588adf09ca9e6d4790))
* add support for pinning channels ([#1378](https://github.com/GetStream/stream-chat-js/issues/1378)) ([7e39944](https://github.com/GetStream/stream-chat-js/commit/7e399443d2dd41987879dcd42c700f64c73a4967))
* moderation endpoints for query and delete config and check api ([#1387](https://github.com/GetStream/stream-chat-js/issues/1387)) ([1316fd2](https://github.com/GetStream/stream-chat-js/commit/1316fd27c51b9fce4d3257c9790d4d35c7decff9))

## [8.42.0](https://github.com/GetStream/stream-chat-js/compare/v8.41.1...v8.42.0) (2024-10-30)


### Features

* polls rewrite ([#1373](https://github.com/GetStream/stream-chat-js/issues/1373)) ([7c56d21](https://github.com/GetStream/stream-chat-js/commit/7c56d219141aabe1ca0fc45af30b59db91ab4a82))

### [8.41.1](https://github.com/GetStream/stream-chat-js/compare/v8.41.0...v8.41.1) (2024-10-28)


### Bug Fixes

* change subscribeWithSelector API declaration ([#1382](https://github.com/GetStream/stream-chat-js/issues/1382)) ([5b1c7e5](https://github.com/GetStream/stream-chat-js/commit/5b1c7e5b6372259db64c36719c53883be1e1f409))

## [8.41.0](https://github.com/GetStream/stream-chat-js/compare/v8.40.9...v8.41.0) (2024-10-24)

### [8.40.9](https://github.com/GetStream/stream-chat-js/compare/v8.40.8...v8.40.9) (2024-09-19)


### Bug Fixes

* **addToMessageList:** prevent messages shifting when adding reactions ([#1368](https://github.com/GetStream/stream-chat-js/issues/1368)) ([40e06bd](https://github.com/GetStream/stream-chat-js/commit/40e06bd6a8583da2d0df9b8fa67b6c21366447e9))
* deprecate ne and nin operators for query filters ([#1363](https://github.com/GetStream/stream-chat-js/issues/1363)) ([696d3a6](https://github.com/GetStream/stream-chat-js/commit/696d3a6a597ccdc1ae84b38db34a496bab0f0819))

### [8.40.8](https://github.com/GetStream/stream-chat-js/compare/v8.40.7...v8.40.8) (2024-09-17)


### Bug Fixes

* **Thread:** parentMessage delete & initial read object ([#1366](https://github.com/GetStream/stream-chat-js/issues/1366)) ([3f29e32](https://github.com/GetStream/stream-chat-js/commit/3f29e32a28981bed5ad2820b431ba2dfb70be673))

### [8.40.7](https://github.com/GetStream/stream-chat-js/compare/v8.40.6...v8.40.7) (2024-09-13)


### Bug Fixes

* merge custom data with current one rather than override ([#1364](https://github.com/GetStream/stream-chat-js/issues/1364)) ([ff59d54](https://github.com/GetStream/stream-chat-js/commit/ff59d5404733f358d87dbed18a9e7e92630d6098))

### [8.40.6](https://github.com/GetStream/stream-chat-js/compare/v8.40.5...v8.40.6) (2024-09-11)


### Bug Fixes

* avoid querying threads with 0 limit ([#1361](https://github.com/GetStream/stream-chat-js/issues/1361)) ([1393bac](https://github.com/GetStream/stream-chat-js/commit/1393bac4cac775bf9cbae4874be98b3242d0bea9))

### [8.40.5](https://github.com/GetStream/stream-chat-js/compare/v8.40.4...v8.40.5) (2024-09-11)


### Bug Fixes

* adding message to an empty message list ([#1358](https://github.com/GetStream/stream-chat-js/issues/1358)) ([599385d](https://github.com/GetStream/stream-chat-js/commit/599385d97b97e992433b04c00f63266f055b3099))
* allow hydrating thread's channel with an empty members list ([#1359](https://github.com/GetStream/stream-chat-js/issues/1359)) ([0946f45](https://github.com/GetStream/stream-chat-js/commit/0946f450000154e259d9340e0f6a861a432b1764))

### [8.40.4](https://github.com/GetStream/stream-chat-js/compare/v8.40.3...v8.40.4) (2024-09-11)


### Bug Fixes

* adding message to an empty message list ([#1356](https://github.com/GetStream/stream-chat-js/issues/1356)) ([acd55ca](https://github.com/GetStream/stream-chat-js/commit/acd55ca812b56dd551d749336386affb7f66732c))

### [8.40.3](https://github.com/GetStream/stream-chat-js/compare/v8.40.2...v8.40.3) (2024-09-10)


### Features

* add partialUpdateMember endpoint ([#1344](https://github.com/GetStream/stream-chat-js/issues/1344)) ([b9b0393](https://github.com/GetStream/stream-chat-js/commit/b9b03935baf5e327d47615fade8f52f6046d0bbf))


### Bug Fixes

* hydrate channel instance from thread response ([#1354](https://github.com/GetStream/stream-chat-js/issues/1354)) ([35abae1](https://github.com/GetStream/stream-chat-js/commit/35abae1bac45f6abc5ebceb6a47b34abf2c7329e))

### [8.40.2](https://github.com/GetStream/stream-chat-js/compare/v8.40.1...v8.40.2) (2024-09-06)


### Bug Fixes

* **threads:** restore reply soft-deletion ([#1352](https://github.com/GetStream/stream-chat-js/issues/1352)) ([7204830](https://github.com/GetStream/stream-chat-js/commit/72048305e7e6795d23d4b5fae4a1fa96c4c9cd38))

### [8.40.1](https://github.com/GetStream/stream-chat-js/compare/v8.40.0...v8.40.1) (2024-09-04)


### Bug Fixes

* include system messages in unread count ([#1350](https://github.com/GetStream/stream-chat-js/issues/1350)) ([9f1d27a](https://github.com/GetStream/stream-chat-js/commit/9f1d27a0c5f652b625fc73bdd26aaf2d1189c317))

## [8.40.0](https://github.com/GetStream/stream-chat-js/compare/v8.39.0...v8.40.0) (2024-09-02)


### Features

* threads 2.0 ([#1330](https://github.com/GetStream/stream-chat-js/issues/1330)) ([4b1ffe8](https://github.com/GetStream/stream-chat-js/commit/4b1ffe8931ee4e96200e4f6b454d7043e15ae228))


### Bug Fixes

* declare channel.lastMessage return value type as possibly being undefined ([#1346](https://github.com/GetStream/stream-chat-js/issues/1346)) ([8e9bc86](https://github.com/GetStream/stream-chat-js/commit/8e9bc86a0764f10376368d1f829c9ed41aa0034a))

## [8.39.0](https://github.com/GetStream/stream-chat-js/compare/v8.38.0...v8.39.0) (2024-08-22)


### Features

* add channel messages pagination indicators ([#1332](https://github.com/GetStream/stream-chat-js/issues/1332)) ([2ce6059](https://github.com/GetStream/stream-chat-js/commit/2ce6059932246623dc89c61afe58d2af94f84b65))


### Bug Fixes

* add an extra step after yarn link for the RN setup ([#1341](https://github.com/GetStream/stream-chat-js/issues/1341)) ([47fe71c](https://github.com/GetStream/stream-chat-js/commit/47fe71c9cafdf573534ab1485560d244c2ebad5c))
* encode all the values interpolated to HTTP request URLs ([#1340](https://github.com/GetStream/stream-chat-js/issues/1340)) ([f7407da](https://github.com/GetStream/stream-chat-js/commit/f7407da7243c558fdd468b6281c96a133b1d89c3))

## [8.38.0](https://github.com/GetStream/stream-chat-js/compare/v8.37.0...v8.38.0) (2024-08-21)


### Features

* moderation submit action endpoint ([#1329](https://github.com/GetStream/stream-chat-js/issues/1329)) ([c6a5ab2](https://github.com/GetStream/stream-chat-js/commit/c6a5ab21bb18ce8886512d84c5323592f4de2093))
* moderation v2 api endpoints ([#1312](https://github.com/GetStream/stream-chat-js/issues/1312)) ([b1f47f0](https://github.com/GetStream/stream-chat-js/commit/b1f47f0a299f3cd18a5f5b2959c0fa46e8b8bed0))
* moderation v2 endpoints under client.moderation ([#1327](https://github.com/GetStream/stream-chat-js/issues/1327)) ([2276b85](https://github.com/GetStream/stream-chat-js/commit/2276b855fa8d3af02af964074ca35c03164ceb71))


### Bug Fixes

* handle issue with process and DOM conflict ([#1331](https://github.com/GetStream/stream-chat-js/issues/1331)) ([51b79ff](https://github.com/GetStream/stream-chat-js/commit/51b79ff27b03344d3c52ab439b40a0942455f5cb))

## [8.37.0](https://github.com/GetStream/stream-chat-js/compare/v8.36.0...v8.37.0) (2024-06-25)


### Features

* update flag endpoint ([#1323](https://github.com/GetStream/stream-chat-js/issues/1323)) ([1944b76](https://github.com/GetStream/stream-chat-js/commit/1944b7604da71ed556810148b11b55df1313c931))

## [8.36.0](https://github.com/GetStream/stream-chat-js/compare/v8.35.0...v8.36.0) (2024-06-10)


### Features

* block user update, block_user response ([#1320](https://github.com/GetStream/stream-chat-js/issues/1320)) ([ac60a91](https://github.com/GetStream/stream-chat-js/commit/ac60a910a36c5b8d3fff366eb22134031afb0850))

## [8.35.0](https://github.com/GetStream/stream-chat-js/compare/v8.34.0...v8.35.0) (2024-06-06)


### Features

* list of blocked users should be returned while connecting user ([#1318](https://github.com/GetStream/stream-chat-js/issues/1318)) ([415f9c7](https://github.com/GetStream/stream-chat-js/commit/415f9c7317ac7f87a874ce3b8bc8bc6c13ce8916))


### Bug Fixes

* fix blockuser() vars naming ([#1316](https://github.com/GetStream/stream-chat-js/issues/1316)) ([d06acaa](https://github.com/GetStream/stream-chat-js/commit/d06acaa2369d120ca08407f58400970a85d749ae))

## [8.34.0](https://github.com/GetStream/stream-chat-js/compare/v8.33.1...v8.34.0) (2024-06-04)


### Features

* block user endpoints ([#1314](https://github.com/GetStream/stream-chat-js/issues/1314)) ([1be14f7](https://github.com/GetStream/stream-chat-js/commit/1be14f7ee928201511737240d59dec0eb8d37b48))

### [8.33.1](https://github.com/GetStream/stream-chat-js/compare/v8.33.0...v8.33.1) (2024-06-03)


### Bug Fixes

* update quoted message references on message.updated and message.deleted events ([#1310](https://github.com/GetStream/stream-chat-js/issues/1310)) ([6c4e29a](https://github.com/GetStream/stream-chat-js/commit/6c4e29a01716c9b46c53de4e6fda370e5f731716))
* wrong sort field names ([#1308](https://github.com/GetStream/stream-chat-js/issues/1308)) ([a361ee7](https://github.com/GetStream/stream-chat-js/commit/a361ee7286e32948487b46a9c16e0ee6b82c367d))

## [8.33.0](https://github.com/GetStream/stream-chat-js/compare/v8.32.0...v8.33.0) (2024-05-17)


### Features

* [PBE-1666] add query message histories ([#1298](https://github.com/GetStream/stream-chat-js/issues/1298)) ([c3c030c](https://github.com/GetStream/stream-chat-js/commit/c3c030cd26066c993c874ac7fcb459a006408aa5))

## [8.32.0](https://github.com/GetStream/stream-chat-js/compare/v8.31.0...v8.32.0) (2024-05-16)


### Features

* add support for notifications_muted in queryMembers ([#1296](https://github.com/GetStream/stream-chat-js/issues/1296)) ([7e02ac8](https://github.com/GetStream/stream-chat-js/commit/7e02ac8f9d23fd5ca00c9e2c91b5e18ddb04fffb))


### Bug Fixes

* fix channel.membership type ([#1300](https://github.com/GetStream/stream-chat-js/issues/1300)) ([367cc20](https://github.com/GetStream/stream-chat-js/commit/367cc20a0609a7c144d08c9f5572b0088c45c13e))

## [8.31.0](https://github.com/GetStream/stream-chat-js/compare/v8.30.0...v8.31.0) (2024-05-02)


### Features

* ability to send poll with campaigns ([#1292](https://github.com/GetStream/stream-chat-js/issues/1292)) ([cace193](https://github.com/GetStream/stream-chat-js/commit/cace1935dc808c03a291a28a084898ee5531d087))
* member_limit option on queryThreads and getThread endpoint ([#1291](https://github.com/GetStream/stream-chat-js/issues/1291)) ([78fae3d](https://github.com/GetStream/stream-chat-js/commit/78fae3d7364150b6b3a7640b4f9b37204702a161))

## [8.30.0](https://github.com/GetStream/stream-chat-js/compare/v8.29.0...v8.30.0) (2024-04-30)


### Features

* "include_soft_deleted_channels" option to export channels api ([#1288](https://github.com/GetStream/stream-chat-js/issues/1288)) ([dcd7621](https://github.com/GetStream/stream-chat-js/commit/dcd7621594accdadc255b0eb091616d1a83cb602))
* support privacy settings ([#1283](https://github.com/GetStream/stream-chat-js/issues/1283)) ([f16552b](https://github.com/GetStream/stream-chat-js/commit/f16552b1e50606d47485b7a77925a1340e046626))

## [8.29.0](https://github.com/GetStream/stream-chat-js/compare/v8.28.0...v8.29.0) (2024-04-30)


### Features

* add reaction groups fallback ([#1286](https://github.com/GetStream/stream-chat-js/issues/1286)) ([7183154](https://github.com/GetStream/stream-chat-js/commit/7183154a663701c24d9c573832288d66e9214565))


### Bug Fixes

* fix filter type for query reactions ([#1287](https://github.com/GetStream/stream-chat-js/issues/1287)) ([65174a5](https://github.com/GetStream/stream-chat-js/commit/65174a55fd30eec445033cb9af745e6d4164f23d))

## [8.28.0](https://github.com/GetStream/stream-chat-js/compare/v8.27.0...v8.28.0) (2024-04-29)


### Features

* add reactiongroups in `MessageResponse` ([#1278](https://github.com/GetStream/stream-chat-js/issues/1278)) ([0d5f87f](https://github.com/GetStream/stream-chat-js/commit/0d5f87fe29dc946044dedd1ad6df0e8780a04e8f))
* sort option on getReplies endpoint ([#1284](https://github.com/GetStream/stream-chat-js/issues/1284)) ([9ad65d3](https://github.com/GetStream/stream-chat-js/commit/9ad65d3ee6e275dc3ac22be1c2f87b082cf58de4))

## [8.27.0](https://github.com/GetStream/stream-chat-js/compare/v8.26.0...v8.27.0) (2024-04-24)


### Features

* implement queryReactions ([#1279](https://github.com/GetStream/stream-chat-js/issues/1279)) ([ef21c10](https://github.com/GetStream/stream-chat-js/commit/ef21c1042ab9982600c946bb3a965fde3bdaf0da))

## [8.26.0](https://github.com/GetStream/stream-chat-js/compare/v8.25.1...v8.26.0) (2024-04-12)


### Features

* polls feature endpoints ([#1269](https://github.com/GetStream/stream-chat-js/issues/1269)) ([1d81480](https://github.com/GetStream/stream-chat-js/commit/1d8148072af1d899955a3d4b1e9b1957322961ed))

### [8.25.1](https://github.com/GetStream/stream-chat-js/compare/v8.25.0...v8.25.1) (2024-03-28)


### Bug Fixes

* align unread counting on muted channel ([#1265](https://github.com/GetStream/stream-chat-js/issues/1265)) ([1f1934b](https://github.com/GetStream/stream-chat-js/commit/1f1934b0dcfe859b219c40bee554ea7cc619873b))

## [8.25.0](https://github.com/GetStream/stream-chat-js/compare/v8.24.0...v8.25.0) (2024-03-26)


### Features

* support size_limit in upload config ([#1244](https://github.com/GetStream/stream-chat-js/issues/1244)) ([ba3dc29](https://github.com/GetStream/stream-chat-js/commit/ba3dc29510da1ff197e5bea5985807ba4236df08))


### Bug Fixes

* add before_message_send_failed to Message ([#1268](https://github.com/GetStream/stream-chat-js/issues/1268)) ([6b096b8](https://github.com/GetStream/stream-chat-js/commit/6b096b8bf8982a347f7a9b79084b937dbd3eb0f5))
* campaign instantiation without id ([#1267](https://github.com/GetStream/stream-chat-js/issues/1267)) ([b6d3286](https://github.com/GetStream/stream-chat-js/commit/b6d328699d182a6ec1b453b3e413990c8cc4568b))

## [8.24.0](https://github.com/GetStream/stream-chat-js/compare/v8.23.1...v8.24.0) (2024-03-13)


### Features

* add support for all_sender_channels for segment ([#1258](https://github.com/GetStream/stream-chat-js/issues/1258)) ([d6c2c48](https://github.com/GetStream/stream-chat-js/commit/d6c2c48bfe572a8ac74d08d07dafcde00a847018))


### Bug Fixes

* add thread_id to mark unread options typescript ([#1262](https://github.com/GetStream/stream-chat-js/issues/1262)) ([20b184d](https://github.com/GetStream/stream-chat-js/commit/20b184d2a1d7d2f31370be939b560e70e527e57a))
* fixing typescript for queryCampaigns sort option ([#1261](https://github.com/GetStream/stream-chat-js/issues/1261)) ([95ae2f6](https://github.com/GetStream/stream-chat-js/commit/95ae2f6846f485858e2fbd502800f4a256cd5475))

### [8.23.1](https://github.com/GetStream/stream-chat-js/compare/v8.23.0...v8.23.1) (2024-03-11)


### Bug Fixes

* types for `PartialThreadUpdate` ([37efc4a](https://github.com/GetStream/stream-chat-js/commit/37efc4a84b87d9cbe32cff154321a839d0702c67))

## [8.23.0](https://github.com/GetStream/stream-chat-js/compare/v8.22.0...v8.23.0) (2024-03-11)


### Bug Fixes

* lint fix ([240def4](https://github.com/GetStream/stream-chat-js/commit/240def42c69276b538099f05a5453e0240109fa1))
* typescript for datadog info and threads ([c1d49a6](https://github.com/GetStream/stream-chat-js/commit/c1d49a6ec128bbbc94e9702170e7dce3fe488f3f))
* typescript for datadog info and threads ([8b8eab5](https://github.com/GetStream/stream-chat-js/commit/8b8eab534947595a6d41a580977f5debe6fbfc53))

## [8.22.0](https://github.com/GetStream/stream-chat-js/compare/v8.21.0...v8.22.0) (2024-03-08)


### Features

* add a way to undelete a deleted messages ([#1237](https://github.com/GetStream/stream-chat-js/issues/1237)) ([d2193a2](https://github.com/GetStream/stream-chat-js/commit/d2193a2fb4e41685bb98c49b89bc3b003be992fb))

## [8.21.0](https://github.com/GetStream/stream-chat-js/compare/v8.20.0...v8.21.0) (2024-03-07)


### Features

* add message attachment fields for voice messages ([#1254](https://github.com/GetStream/stream-chat-js/issues/1254)) ([a9d38a1](https://github.com/GetStream/stream-chat-js/commit/a9d38a13addf90ecc07f0acecce82cbc47f8f3fb))

## [8.20.0](https://github.com/GetStream/stream-chat-js/compare/v8.19.1...v8.20.0) (2024-03-05)


### Features

* add message edited timestamp ([#1248](https://github.com/GetStream/stream-chat-js/issues/1248)) ([a80813f](https://github.com/GetStream/stream-chat-js/commit/a80813f6cc1ec83fcfc770d4196146db3bbcef55))
* add support for show_deleted_message in `getMessage` ([#1252](https://github.com/GetStream/stream-chat-js/issues/1252)) ([dc4e44e](https://github.com/GetStream/stream-chat-js/commit/dc4e44ed4119d3ff4916957c6dc1c501927c462b))

### [8.19.1](https://github.com/GetStream/stream-chat-js/compare/v8.19.0...v8.19.1) (2024-03-04)


### Bug Fixes

* skip updateUserMessageReferences if channel is undefined ([#1249](https://github.com/GetStream/stream-chat-js/issues/1249)) ([e88b8ec](https://github.com/GetStream/stream-chat-js/commit/e88b8ec3f9652ea7eecca960cd754c7b82b7c42b))

## [8.19.0](https://github.com/GetStream/stream-chat-js/compare/v8.18.2...v8.19.0) (2024-02-27)


### Features

* added support for stop_at for campaign ([#1243](https://github.com/GetStream/stream-chat-js/issues/1243)) ([ec9ec8b](https://github.com/GetStream/stream-chat-js/commit/ec9ec8b8cbca2b833023a00f5c367fab578d8775))

### [8.18.2](https://github.com/GetStream/stream-chat-js/compare/v8.18.1...v8.18.2) (2024-02-23)


### Bug Fixes

* remove obsolete endpoints ([#1241](https://github.com/GetStream/stream-chat-js/issues/1241)) ([f27d82d](https://github.com/GetStream/stream-chat-js/commit/f27d82dcdcb8dead056f0856975803d5436a2e6b))

### [8.18.1](https://github.com/GetStream/stream-chat-js/compare/v8.18.0...v8.18.1) (2024-02-23)

## [8.18.0](https://github.com/GetStream/stream-chat-js/compare/v8.17.0...v8.18.0) (2024-02-22)


### Features

* campaigns api ([#1225](https://github.com/GetStream/stream-chat-js/issues/1225)) ([bcb8ad7](https://github.com/GetStream/stream-chat-js/commit/bcb8ad784009216fa6252dba294afa8d900e4625))

## [8.17.0](https://github.com/GetStream/stream-chat-js/compare/v8.16.0...v8.17.0) (2024-02-22)


### Features

* dispatch capabilties.changed event on partial update if own_capabilties are changed ([#1230](https://github.com/GetStream/stream-chat-js/issues/1230)) ([0b935a9](https://github.com/GetStream/stream-chat-js/commit/0b935a907edc1d1b3d8627ba3d8fef5ea90c5a4e))


### Bug Fixes

* add missing in$ operator for teams filter in queryUsers ([#1226](https://github.com/GetStream/stream-chat-js/issues/1226)) ([3c2166c](https://github.com/GetStream/stream-chat-js/commit/3c2166c226e303475f54bf516079a4e9c5592e23))
* markRead and markUnread can be called from server-side ([#1228](https://github.com/GetStream/stream-chat-js/issues/1228)) ([c477fef](https://github.com/GetStream/stream-chat-js/commit/c477fef26ba7b109e8206ac46c186105ba7462f6))
* segment ts issue ([#1220](https://github.com/GetStream/stream-chat-js/issues/1220)) ([e2c385c](https://github.com/GetStream/stream-chat-js/commit/e2c385c31e4d684399b005f2b2d6354cfd6498e9))

## [8.16.0](https://github.com/GetStream/stream-chat-js/compare/v8.15.0...v8.16.0) (2024-02-05)


### Features

* threads 2.0  ([#1204](https://github.com/GetStream/stream-chat-js/issues/1204)) ([7bb64a8](https://github.com/GetStream/stream-chat-js/commit/7bb64a8fd3e11c043343c79935dfe77b97fc3d6e))


### Bug Fixes

* allow user_id in keystroke and stopTyping function ([#1221](https://github.com/GetStream/stream-chat-js/issues/1221)) ([c81586b](https://github.com/GetStream/stream-chat-js/commit/c81586b2f82d60814588b442106ddd228a4a35b1))

## [8.15.0](https://github.com/GetStream/stream-chat-js/compare/v8.14.5...v8.15.0) (2024-02-01)


### Features

* add batch unread endpoint ([#1212](https://github.com/GetStream/stream-chat-js/issues/1212)) ([5ea11db](https://github.com/GetStream/stream-chat-js/commit/5ea11dbaef4683ad0b2e58716190973180965294))
* add moderation types ([#1213](https://github.com/GetStream/stream-chat-js/issues/1213)) ([2a13b05](https://github.com/GetStream/stream-chat-js/commit/2a13b053c7006fd64f7187160ca5ea22e486d3a5))
* handle notification.mark_unread ([#1208](https://github.com/GetStream/stream-chat-js/issues/1208)) ([4d73838](https://github.com/GetStream/stream-chat-js/commit/4d73838c7e9aa174b1367d334a011d579b67573f))
* segments API v2 ([#1205](https://github.com/GetStream/stream-chat-js/issues/1205)) ([d2bf603](https://github.com/GetStream/stream-chat-js/commit/d2bf603673400bdcb57b75989825eb3cb638eee9))


### Bug Fixes

* missing types for datadog_info and blocklist type ([33f09b9](https://github.com/GetStream/stream-chat-js/commit/33f09b9fdfb9388312a6e715eba6fff0e5c956f6))
* prevent channel unread count reset to 0 when sending message and on new own or thread messages ([#1210](https://github.com/GetStream/stream-chat-js/issues/1210)) ([9cedf6f](https://github.com/GetStream/stream-chat-js/commit/9cedf6ff14e9cc039722371ada3b7e0a5a2fab05))

### [8.14.5](https://github.com/GetStream/stream-chat-js/compare/v8.14.4...v8.14.5) (2024-01-09)


### Bug Fixes

* deleteUsers - add pruning to options enums ([#1206](https://github.com/GetStream/stream-chat-js/issues/1206)) ([c9af1bb](https://github.com/GetStream/stream-chat-js/commit/c9af1bb7af424f542398d5d660c0c6f220c5f0c0))

### [8.14.4](https://github.com/GetStream/stream-chat-js/compare/v8.14.3...v8.14.4) (2023-11-29)


### Bug Fixes

* add default contentType as multipart/form-data in sendFile ([#1202](https://github.com/GetStream/stream-chat-js/issues/1202)) ([64e2a2a](https://github.com/GetStream/stream-chat-js/commit/64e2a2aeba1176be1eb8816f654fcf78c1c07066))

### [8.14.3](https://github.com/GetStream/stream-chat-js/compare/v8.14.2...v8.14.3) (2023-11-22)


### Bug Fixes

* use postForm instead of post for sending files ([#1199](https://github.com/GetStream/stream-chat-js/issues/1199)) ([2b06ca4](https://github.com/GetStream/stream-chat-js/commit/2b06ca48db8a50e40d870f87e0ea7d7ccbb7369b))

### [8.14.2](https://github.com/GetStream/stream-chat-js/compare/v8.14.1...v8.14.2) (2023-11-16)


### Bug Fixes

* reload channel state if frozen flag changed ([#1196](https://github.com/GetStream/stream-chat-js/issues/1196)) ([c88d941](https://github.com/GetStream/stream-chat-js/commit/c88d9412ea2c1ce64403e557a977c446fa069b04))

### [8.14.1](https://github.com/GetStream/stream-chat-js/compare/v8.14.0...v8.14.1) (2023-11-03)

## [8.14.0](https://github.com/GetStream/stream-chat-js/compare/v8.13.1...v8.14.0) (2023-11-01)


### Features

* axios upgrade to v1 ([#1192](https://github.com/GetStream/stream-chat-js/issues/1192)) ([77b8bc8](https://github.com/GetStream/stream-chat-js/commit/77b8bc8964b5a454dafbc4fe81415570b5def45e))

### [8.13.1](https://github.com/GetStream/stream-chat-js/compare/v8.13.0...v8.13.1) (2023-10-19)


### Bug Fixes

* undefined values in query params ([#1187](https://github.com/GetStream/stream-chat-js/issues/1187)) ([a325737](https://github.com/GetStream/stream-chat-js/commit/a325737d8318e58d891d7106b543b1a36ed401a0))

## [8.13.0](https://github.com/GetStream/stream-chat-js/compare/v8.12.4...v8.13.0) (2023-10-16)


### Features

* support for SNS ([#1185](https://github.com/GetStream/stream-chat-js/issues/1185)) ([9a4bdfb](https://github.com/GetStream/stream-chat-js/commit/9a4bdfb68424cc02083c1e05f8512900696c0efc))

### [8.12.4](https://github.com/GetStream/stream-chat-js/compare/v8.12.3...v8.12.4) (2023-10-06)


### Bug Fixes

* evaluate channel.lastRead when channel is not initialized ([#1183](https://github.com/GetStream/stream-chat-js/issues/1183)) ([13fa28a](https://github.com/GetStream/stream-chat-js/commit/13fa28a75ca623fc5b7b328aaa9edb3e87f99f1c))

### [8.12.3](https://github.com/GetStream/stream-chat-js/compare/v8.12.2...v8.12.3) (2023-10-03)


### Bug Fixes

* queue channel WS events until the channel is initialized ([#1179](https://github.com/GetStream/stream-chat-js/issues/1179)) ([2073579](https://github.com/GetStream/stream-chat-js/commit/2073579ecfe4e8a1d5d37aa7f0a43b53bb57cd02))

### [8.12.2](https://github.com/GetStream/stream-chat-js/compare/v8.12.1...v8.12.2) (2023-10-03)


### Bug Fixes

* axios param serializer to comply with RFC 3986 ([#1180](https://github.com/GetStream/stream-chat-js/issues/1180)) ([d2ff8ec](https://github.com/GetStream/stream-chat-js/commit/d2ff8ecc68bd6a48fe76bc22ab8404b6cfa42a85)), closes https://github.com/GetStream/stream-chat-react-native/issues/2235

### [8.12.1](https://github.com/GetStream/stream-chat-js/compare/v8.12.0...v8.12.1) (2023-09-20)


### Bug Fixes

* allow search with offset and sort ([d0c3f35](https://github.com/GetStream/stream-chat-js/commit/d0c3f357e8f559d2e60922098223525f9b06da8e))
* allow search with offset and sort ([#1174](https://github.com/GetStream/stream-chat-js/issues/1174)) ([fd24276](https://github.com/GetStream/stream-chat-js/commit/fd242769717ef44068cacd61503aa0d958febabc))
* remove unused unread count api endpoint ([33823be](https://github.com/GetStream/stream-chat-js/commit/33823be128ad917bec51447038e34f56256f8986))

## [8.12.0](https://github.com/GetStream/stream-chat-js/compare/v8.11.0...v8.12.0) (2023-09-18)


### Features

* add field deleted_reply_count to MessageResponseBase ([#1172](https://github.com/GetStream/stream-chat-js/issues/1172)) ([f350692](https://github.com/GetStream/stream-chat-js/commit/f35069251740c9831816ce36c1e2ff73d03a4b09))
* declare and export types SendMessageOptions and UpdateMessageOptions ([#1170](https://github.com/GetStream/stream-chat-js/issues/1170)) ([8a2ad69](https://github.com/GetStream/stream-chat-js/commit/8a2ad699e058016b61ecef91c8c782c4cb0c9be7))


### Bug Fixes

* handle getting channel by members with channel id explicitly undefined ([#1169](https://github.com/GetStream/stream-chat-js/issues/1169)) ([a721b59](https://github.com/GetStream/stream-chat-js/commit/a721b591bf3fbde3a59116eeb63f4a15f3f3d389))

## [8.11.0](https://github.com/GetStream/stream-chat-js/compare/v8.10.1...v8.11.0) (2023-08-21)


### Features

* add the option to exclude expired bans ([#1147](https://github.com/GetStream/stream-chat-js/issues/1147)) ([9a488a6](https://github.com/GetStream/stream-chat-js/commit/9a488a6d66c00daf6b932f954be4ca470338b004))
* update last_read_message_id on message.read ([#1155](https://github.com/GetStream/stream-chat-js/issues/1155)) ([83f1c56](https://github.com/GetStream/stream-chat-js/commit/83f1c5640d6df1cb928c0a774bce6b43726366a4))


### Bug Fixes

* add geofences type ([#1148](https://github.com/GetStream/stream-chat-js/issues/1148)) ([31da90b](https://github.com/GetStream/stream-chat-js/commit/31da90b4a2ef881284f07268e06a2600cebea97c))
* add missing property 'silent' to MessageBase type ([#1154](https://github.com/GetStream/stream-chat-js/issues/1154)) ([ba30397](https://github.com/GetStream/stream-chat-js/commit/ba30397fed441bc797836806129117f9707b83e0))

### [8.10.1](https://github.com/GetStream/stream-chat-js/compare/v8.10.0...v8.10.1) (2023-07-06)


### Bug Fixes

* remove unused unread count api endpoint ([#1143](https://github.com/GetStream/stream-chat-js/issues/1143)) ([5700abd](https://github.com/GetStream/stream-chat-js/commit/5700abdb072e41c23e4439b8fb01eafd1993d5e8))

## [8.10.0](https://github.com/GetStream/stream-chat-js/compare/v8.9.0...v8.10.0) (2023-07-03)


### Features

* added 'pending' property to message ([#1137](https://github.com/GetStream/stream-chat-js/issues/1137)) ([6209380](https://github.com/GetStream/stream-chat-js/commit/6209380e145e9f6ffcde3abd282effed24540172))

### Bug Fixes

* prevent truncating message timestamps when updating references to deleted quoted message ([#1141](https://github.com/GetStream/stream-chat-js/issues/1141)) ([ab54f94](https://github.com/GetStream/stream-chat-js/commit/ab54f94a384a772902027f50f84038ac01cbf728))

## [8.9.0](https://github.com/GetStream/stream-chat-js/compare/v8.8.0...v8.9.0) (2023-06-09)


### Features

* reflect user ban events in channel members state ([#1128](https://github.com/GetStream/stream-chat-js/issues/1128)) ([ff0e134](https://github.com/GetStream/stream-chat-js/commit/ff0e134cb01253c9901ac9bff1f60b7d0ec4c263))


### Bug Fixes

* change the value of channel.data.hidden to false when message.new event triggers ([#1115](https://github.com/GetStream/stream-chat-js/issues/1115)) ([9ecd345](https://github.com/GetStream/stream-chat-js/commit/9ecd3453933aff34f015a288d125e6146a8b1caa))

## [8.8.0](https://github.com/GetStream/stream-chat-js/compare/v8.7.0...v8.8.0) (2023-05-25)


### Bug Fixes

* disallow pending message feature on client side ([#1127](https://github.com/GetStream/stream-chat-js/issues/1127)) ([7b60e47](https://github.com/GetStream/stream-chat-js/commit/7b60e47c5e51d5b692eb9552a827d5450a066987))

## [8.7.0](https://github.com/GetStream/stream-chat-js/compare/v8.6.0...v8.7.0) (2023-05-17)

## [8.6.0](https://github.com/GetStream/stream-chat-js/compare/v8.5.0...v8.6.0) (2023-04-24)


### Features

* do not delete the active channel if offlineMode is true ([#1116](https://github.com/GetStream/stream-chat-js/issues/1116)) ([2004e28](https://github.com/GetStream/stream-chat-js/commit/2004e28b9fb49ee50e7c46c93c855076bb9172f3))
* receive last_read_message_id from server ([#1113](https://github.com/GetStream/stream-chat-js/issues/1113)) ([64e9165](https://github.com/GetStream/stream-chat-js/commit/64e916578bc61802822a8ff51430fd8dd2baa5ec))


### Bug Fixes

* change typing of verifyWebhook and patch security issue ([#1090](https://github.com/GetStream/stream-chat-js/issues/1090)) ([716db00](https://github.com/GetStream/stream-chat-js/commit/716db00117f77bf9d251374fdae091863a96ca46))

## [8.5.0](https://github.com/GetStream/stream-chat-js/compare/v8.4.1...v8.5.0) (2023-03-29)


### Features

* hide channel for creator ([#1109](https://github.com/GetStream/stream-chat-js/issues/1109)) ([b1d36cd](https://github.com/GetStream/stream-chat-js/commit/b1d36cd7cbc14a086fc0169890d20b071a286d52))

### [8.4.1](https://github.com/GetStream/stream-chat-js/compare/v8.4.0...v8.4.1) (2023-02-20)

## [8.4.0](https://github.com/GetStream/stream-chat-js/compare/v8.3.0...v8.4.0) (2023-02-15)


### Features

* extend SendMessage to server-side moderation API ([#1094](https://github.com/GetStream/stream-chat-js/issues/1094)) ([f93d8bf](https://github.com/GetStream/stream-chat-js/commit/f93d8bf12d5ddd55268b20ef7190946785c531f7))

## [8.3.0](https://github.com/GetStream/stream-chat-js/compare/v8.2.1...v8.3.0) (2023-01-19)


### Features

* add markUnread method ([#1087](https://github.com/GetStream/stream-chat-js/issues/1087)) ([bc64ccf](https://github.com/GetStream/stream-chat-js/commit/bc64ccf109a858360d03d76fd1b78032f1a2b696))

### [8.2.1](https://github.com/GetStream/stream-chat-js/compare/v8.2.0...v8.2.1) (2023-01-02)


### Bug Fixes

* bump jwt v9 ([#1082](https://github.com/GetStream/stream-chat-js/issues/1082)) ([6c17844](https://github.com/GetStream/stream-chat-js/commit/6c17844a903f4fae99bd843fe79f32fe7e2f3b06))

## [8.2.0](https://github.com/GetStream/stream-chat-js/compare/v8.1.3...v8.2.0) (2022-12-24)


### Features

* add batch method for deactivate and reactivate users ([#1074](https://github.com/GetStream/stream-chat-js/issues/1074)) ([b6d14ab](https://github.com/GetStream/stream-chat-js/commit/b6d14aba0b64686ed719946c9c212bebf7157b01))

### [8.1.3](https://github.com/GetStream/stream-chat-js/compare/v8.1.2...v8.1.3) (2022-12-05)

### [8.1.2](https://github.com/GetStream/stream-chat-js/compare/v8.1.1...v8.1.2) (2022-11-18)

### [8.1.1](https://github.com/GetStream/stream-chat-js/compare/v8.1.0...v8.1.1) (2022-11-15)


### Features

* allow optimistically added messages in local state ([#1064](https://github.com/GetStream/stream-chat-js/issues/1064)) ([16d9363](https://github.com/GetStream/stream-chat-js/commit/16d9363e59e2ac6ce25fd87174afb14e85505dbb))


### Bug Fixes

* add missing property "joined" to ChannelResponse type ([#1066](https://github.com/GetStream/stream-chat-js/issues/1066)) ([5602322](https://github.com/GetStream/stream-chat-js/commit/5602322ded1e9914ee40f0112f5c48cbf83e0fb1))
* set local device's check for alive websocket connection ([#1067](https://github.com/GetStream/stream-chat-js/issues/1067)) ([a47b55b](https://github.com/GetStream/stream-chat-js/commit/a47b55b1158b99a82892bad6ef9336ff45d9b932))

## [8.1.0](https://github.com/GetStream/stream-chat-js/compare/v8.0.0...v8.1.0) (2022-11-01)


### Features

* commit message endpoint ([#1060](https://github.com/GetStream/stream-chat-js/issues/1060)) ([8927c64](https://github.com/GetStream/stream-chat-js/commit/8927c6447f82ef3ba97898c449ed00ba029ca3a1))
* restore users endpoint ([#1057](https://github.com/GetStream/stream-chat-js/issues/1057)) ([a86411f](https://github.com/GetStream/stream-chat-js/commit/a86411fb4b35e24e839ac180aae30af00355fc61))

## [8.0.0](https://github.com/GetStream/stream-chat-js/compare/v7.2.0...v8.0.0) (2022-10-12)


### Bug Fixes

* crypto.getRandomValues check for older node versions and min nod… ([#1053](https://github.com/GetStream/stream-chat-js/issues/1053)) ([3a5f6f6](https://github.com/GetStream/stream-chat-js/commit/3a5f6f65876fa6f53d404e8af23266d712b0d270))

### ⚠ BREAKING CHANGES
* compatible node version changed to >=v16

## [7.2.0](https://github.com/GetStream/stream-chat-js/compare/v7.1.0...v7.2.0) (2022-10-11)


### Features

* support cancelling http requests ([#1048](https://github.com/GetStream/stream-chat-js/issues/1048)) ([db719d1](https://github.com/GetStream/stream-chat-js/commit/db719d135e2e950478c5fb5f2ab2d73dfbc1cf5d))


### Bug Fixes

* don't keep removed users when reinitializing channel ([#1044](https://github.com/GetStream/stream-chat-js/issues/1044)) ([c61f55a](https://github.com/GetStream/stream-chat-js/commit/c61f55a666a1965189a0bcf2469c92a842bc0fe1))
* update client to use channel.cid as config keys ([#1047](https://github.com/GetStream/stream-chat-js/issues/1047)) ([aaf5c4c](https://github.com/GetStream/stream-chat-js/commit/aaf5c4c90e562bd26b0fe4fb7460109b7fc86837))

## [7.1.0](https://github.com/GetStream/stream-chat-js/compare/v7.0.0...v7.1.0) (2022-09-02)


### Features

* async moderation config in app settings ([#1039](https://github.com/GetStream/stream-chat-js/issues/1039)) ([54863d0](https://github.com/GetStream/stream-chat-js/commit/54863d0d66b56db221908bd77bc20ef9d7606be5))
* campaign missing pieces ([#1028](https://github.com/GetStream/stream-chat-js/issues/1028)) ([edbcbe2](https://github.com/GetStream/stream-chat-js/commit/edbcbe212e78b1f764e7f05f77813e0f33a1fd55))
* campaign type updates ([#1041](https://github.com/GetStream/stream-chat-js/issues/1041)) ([0f674e7](https://github.com/GetStream/stream-chat-js/commit/0f674e7cf2eaa89fcd0379def2d9c2091fcb1e3a))

## [7.0.0](https://github.com/GetStream/stream-chat-js/compare/v6.9.0...v7.0.0) (2022-08-23)


### Features

* changes to support offline feature ([#1011](https://github.com/GetStream/stream-chat-js/issues/1011)) ([f8300e7](https://github.com/GetStream/stream-chat-js/commit/f8300e73d7a57e9e37a584a7d1a10f6226ed3223))
* replaces console.warn instead throwing error when event is not valid ([#1037](https://github.com/GetStream/stream-chat-js/issues/1037)) ([90e3097](https://github.com/GetStream/stream-chat-js/commit/90e3097d67f19e18004ae8dbbd40a9bf79a9ead1))

## [6.9.0](https://github.com/GetStream/stream-chat-js/compare/v6.8.0...v6.9.0) (2022-08-18)


### Features

* support limit for load message into state ([#1031](https://github.com/GetStream/stream-chat-js/issues/1031)) ([2968785](https://github.com/GetStream/stream-chat-js/commit/2968785b821d355257f363b42ffcb7c45d6509e9))


### Bug Fixes

* do not mutate settings param ([#1032](https://github.com/GetStream/stream-chat-js/issues/1032)) ([a516cc1](https://github.com/GetStream/stream-chat-js/commit/a516cc1c0baa6d5fea3ece13bdf584c9d2641e65))
* update partial and query do not update channel.data ([#1033](https://github.com/GetStream/stream-chat-js/issues/1033)) ([c9ab4a4](https://github.com/GetStream/stream-chat-js/commit/c9ab4a4f727cf54765c594bff4034514fd0b0b44))

## [6.8.0](https://github.com/GetStream/stream-chat-js/compare/v6.7.3...v6.8.0) (2022-08-11)


### Features

* add more sync function types ([#1024](https://github.com/GetStream/stream-chat-js/issues/1024)) ([b34fe11](https://github.com/GetStream/stream-chat-js/commit/b34fe115867c9af8c172804271b38ba4bc422c31))
* add pending message in send message request and response ([#1016](https://github.com/GetStream/stream-chat-js/issues/1016)) ([db32e24](https://github.com/GetStream/stream-chat-js/commit/db32e24a1b1e7aef793fe9de7a6819185f770f5e))
* get pending message with metadata ([#1026](https://github.com/GetStream/stream-chat-js/issues/1026)) ([62e81f8](https://github.com/GetStream/stream-chat-js/commit/62e81f8252fe65b66a9c2219a7a72d06213fd798))
* pending messages in channel response ([#1019](https://github.com/GetStream/stream-chat-js/issues/1019)) ([1db90fe](https://github.com/GetStream/stream-chat-js/commit/1db90fe99f76f16c6fc7c1d8ddb8d15f13ddacf6))
* pending messages in channel state ([#1023](https://github.com/GetStream/stream-chat-js/issues/1023)) ([252c6e3](https://github.com/GetStream/stream-chat-js/commit/252c6e3c713c177249195f5ea6f96abec4c4706c))


### Bug Fixes

* message update and delete events override own reactions ([#1009](https://github.com/GetStream/stream-chat-js/issues/1009)) ([fe1ad64](https://github.com/GetStream/stream-chat-js/commit/fe1ad64ab2c3870f1153e5b9ea83e215e4cc6f5b))
* race condition of query channels and ws connection ([#1029](https://github.com/GetStream/stream-chat-js/issues/1029)) ([f3a9ab4](https://github.com/GetStream/stream-chat-js/commit/f3a9ab4cbe2d04b9567d5b8545dda0540f74b2f4))

### [6.7.3](https://github.com/GetStream/stream-chat-js/compare/v6.7.2...v6.7.3) (2022-07-06)


### Bug Fixes

* some app setting types ([#1003](https://github.com/GetStream/stream-chat-js/issues/1003)) ([35c13a1](https://github.com/GetStream/stream-chat-js/commit/35c13a179301a0f16b03c54d7e7b88bd3beba6aa))

### [6.7.2](https://github.com/GetStream/stream-chat-js/compare/v6.7.1...v6.7.2) (2022-06-27)


### Bug Fixes

* pinnedMesages truncated_at aware ([#996](https://github.com/GetStream/stream-chat-js/issues/996)) ([fa0bfdc](https://github.com/GetStream/stream-chat-js/commit/fa0bfdc69399a98e56674e31f00cca55066c8ef8))

### [6.7.1](https://github.com/GetStream/stream-chat-js/compare/v6.7.0...v6.7.1) (2022-06-24)


### Bug Fixes

* **Channel:** add "truncated_at" to "channel.truncated" event handler  ([#991](https://github.com/GetStream/stream-chat-js/issues/991)) ([edffd5f](https://github.com/GetStream/stream-chat-js/commit/edffd5f38f3c56abe03048d3afc5cd70a12c7f4e))

## [6.7.0](https://github.com/GetStream/stream-chat-js/compare/v6.6.0...v6.7.0) (2022-06-22)


### Bug Fixes

* **feat:** add `first_reporter` field to the `FlagReport` type ([#987](https://github.com/GetStream/stream-chat-js/pull/987)) ([0667f2e](https://github.com/GetStream/stream-chat-js/pull/987/commits/0667f2ee2693bf2e7e74132e3715f49a421c6bfa))

* **types:** added support for thumb_url for video attachments in send file response ([#982](https://github.com/GetStream/stream-chat-js/issues/982)) ([79ed099](https://github.com/GetStream/stream-chat-js/commit/79ed099678c69ac5841f89cd521adab5f3eef8ff))

## [6.6.0](https://github.com/GetStream/stream-chat-js/compare/v6.5.1...v6.6.0) (2022-06-02)


### Features

* **eventmap:** add user.unread_message_reminder ([#972](https://github.com/GetStream/stream-chat-js/issues/972)) ([f70de60](https://github.com/GetStream/stream-chat-js/commit/f70de60662a372607bd1fabe0651d1c86b90a6a9))


### Bug Fixes

* add TestCampaignResponse type ([#967](https://github.com/GetStream/stream-chat-js/issues/967)) ([2c2e0c8](https://github.com/GetStream/stream-chat-js/commit/2c2e0c8c9d53c3fac7b229a01463417b89f3aae7))
* **delete_user:** add task_id to deleteuser response ([#963](https://github.com/GetStream/stream-chat-js/issues/963)) ([0090f93](https://github.com/GetStream/stream-chat-js/commit/0090f9340675d9813600fbcc090e8ba239952ed3))
* rename field ([#966](https://github.com/GetStream/stream-chat-js/issues/966)) ([6c34e92](https://github.com/GetStream/stream-chat-js/commit/6c34e9265a524117de99d4c29712dfe27b3e0d72))
* **types:** add types to support permission migration parameters ([#976](https://github.com/GetStream/stream-chat-js/issues/976)) ([6f82e1a](https://github.com/GetStream/stream-chat-js/commit/6f82e1a4d96d86db77b7c4b365500bb769866e2c))

### [6.5.1](https://github.com/GetStream/stream-chat-js/compare/v6.5.0...v6.5.1) (2022-04-22)


### Bug Fixes

* multiple ws connections due to redundant openConnection calls ([#960](https://github.com/GetStream/stream-chat-js/issues/960)) ([8150199](https://github.com/GetStream/stream-chat-js/commit/815019977fb4587c849a575373a53af40d4eab03))

## [6.5.0](https://github.com/GetStream/stream-chat-js/compare/v6.4.0...v6.5.0) (2022-04-15)


### Features

* add apn template types ([#947](https://github.com/GetStream/stream-chat-js/issues/947)) ([f8b1faa](https://github.com/GetStream/stream-chat-js/commit/f8b1faa4f4927172b9d62c7b4870295793ccbe15))
* add types for offline flag of push ([#946](https://github.com/GetStream/stream-chat-js/issues/946)) ([5eced26](https://github.com/GetStream/stream-chat-js/commit/5eced26a2c90707f514c5fef4b0a6fddbc8870dc))


### Bug Fixes

* mark all active channels as read only if notification.mark_read event's unread_channels is 0 ([#955](https://github.com/GetStream/stream-chat-js/issues/955)) ([8d2e3ca](https://github.com/GetStream/stream-chat-js/commit/8d2e3ca10929ef7389b157bb4a6ada71c7074e6b))

## [6.4.0](https://github.com/GetStream/stream-chat-js/compare/v6.3.0...v6.4.0) (2022-04-05)


### Features

* add multi bundle into devices ([#932](https://github.com/GetStream/stream-chat-js/issues/932)) ([014e470](https://github.com/GetStream/stream-chat-js/commit/014e470da6223b6d4920336e3094b887ec6eb74f))
* add provider filtering into check push ([#933](https://github.com/GetStream/stream-chat-js/issues/933)) ([2a4c7ec](https://github.com/GetStream/stream-chat-js/commit/2a4c7ece23656e1c19aa81913483e056b3d5ce2e))
* add reminders feature ([#935](https://github.com/GetStream/stream-chat-js/issues/935)) ([9ae3438](https://github.com/GetStream/stream-chat-js/commit/9ae3438cfbe0abe1affc6f9dbdd52d7a06add60a))
* added import mode ([#927](https://github.com/GetStream/stream-chat-js/issues/927)) ([c7679f2](https://github.com/GetStream/stream-chat-js/commit/c7679f243f25e387445327b18045fb5194001e46))
* **truncate:** add truncated by options ([#938](https://github.com/GetStream/stream-chat-js/issues/938)) ([a7637da](https://github.com/GetStream/stream-chat-js/commit/a7637da3382743f71479d9a32c0201e35bfb757c))


### Bug Fixes

* added missing push and reminders related types  ([#942](https://github.com/GetStream/stream-chat-js/issues/942)) ([b7543eb](https://github.com/GetStream/stream-chat-js/commit/b7543eba66eb5ac3a04e353ef3dd3c2053b2fedc))
* catch tokenProvider rejection ([#934](https://github.com/GetStream/stream-chat-js/issues/934)) ([250aea6](https://github.com/GetStream/stream-chat-js/commit/250aea61d028a66999a4870d6617dfaed847b10b))
* Thread reply preview not added to channel state ([#940](https://github.com/GetStream/stream-chat-js/issues/940)) ([38d78af](https://github.com/GetStream/stream-chat-js/commit/38d78aff2bafa8068261ee3ca4c0b2240affca07))
* types of fields in ChannelSort ([#941](https://github.com/GetStream/stream-chat-js/issues/941)) ([d8a2d38](https://github.com/GetStream/stream-chat-js/commit/d8a2d38d98f51d34c1d56c9964f8501b3c00b29f))

## [6.3.0](https://github.com/GetStream/stream-chat-js/compare/v6.2.0...v6.3.0) (2022-03-23)


### Features

* add provider management ([#930](https://github.com/GetStream/stream-chat-js/issues/930)) ([2d35b81](https://github.com/GetStream/stream-chat-js/commit/2d35b81e18dba5d8f66c8b4ecac3753ed425ced9))
* add types for get app providers ([#929](https://github.com/GetStream/stream-chat-js/issues/929)) ([610e98d](https://github.com/GetStream/stream-chat-js/commit/610e98d0648096f7a806188027d7fb54cf136ba1))
* Jump to message ([#851](https://github.com/GetStream/stream-chat-js/issues/851)) ([6eca258](https://github.com/GetStream/stream-chat-js/commit/6eca2583a6392f9aa9fab13f12fbf026ce887c36))

## [6.2.0](https://github.com/GetStream/stream-chat-js/compare/v6.1.0...v6.2.0) (2022-03-10)


### Features

* add giphy size customisation data support ([#921](https://github.com/GetStream/stream-chat-js/issues/921)) ([140cb6a](https://github.com/GetStream/stream-chat-js/commit/140cb6acb4cdb10089f5a419747178a6f1a2142d))


### Bug Fixes

* add types for returned push creds ([#922](https://github.com/GetStream/stream-chat-js/issues/922)) ([1523889](https://github.com/GetStream/stream-chat-js/commit/1523889f28b6ceb09d18e44f4c1060deedbc27a5))

## [6.1.0](https://github.com/GetStream/stream-chat-js/compare/v6.0.0...v6.1.0) (2022-03-07)


### Features

* **moderation:** add _queryFlags function ([#913](https://github.com/GetStream/stream-chat-js/issues/913)) ([b86f0d5](https://github.com/GetStream/stream-chat-js/commit/b86f0d5bff7ebbf4ba2c063216a7c83d11e4a597))


### Bug Fixes

* channel unreadCount to be set as 0 when notification.mark_read event is dispatched [CRNS - 433] ([#914](https://github.com/GetStream/stream-chat-js/issues/914)) ([667969e](https://github.com/GetStream/stream-chat-js/commit/667969ebba954f8c3d94832e7276c18b6ac12bf8))
* unread count to not increment if channel has read_events off ([#904](https://github.com/GetStream/stream-chat-js/issues/904)) ([75ebc95](https://github.com/GetStream/stream-chat-js/commit/75ebc95bf8809e6f0a934624d95ed3e2d71b45b5))

## [6.0.0](https://github.com/GetStream/stream-chat-js/compare/v5.6.0...v6.0.0) (2022-02-11)


### ⚠ BREAKING CHANGES

* convert Generics into a single Generic (#837)

* convert Generics into a single Generic ([#837](https://github.com/GetStream/stream-chat-js/issues/837)) ([6406db4](https://github.com/GetStream/stream-chat-js/commit/6406db4309f3e8202ef23606d3245d8405367d70))

## [5.6.0](https://github.com/GetStream/stream-chat-js/compare/v5.5.0...v5.6.0) (2022-02-09)


### Features

* **moderation:** update flag_report field name and add more filterin… ([#894](https://github.com/GetStream/stream-chat-js/issues/894)) ([280b179](https://github.com/GetStream/stream-chat-js/commit/280b179286d0e8686edd107593a2d5c10f00c1bb))


### Bug Fixes

* fire health.check event after successful connection when using long poll transport ([#900](https://github.com/GetStream/stream-chat-js/issues/900)) ([0b3cd97](https://github.com/GetStream/stream-chat-js/commit/0b3cd979830c10994f7601762d57892756fc0ead))
* ignore unread count for thread replies ([#890](https://github.com/GetStream/stream-chat-js/issues/890)) ([7a014be](https://github.com/GetStream/stream-chat-js/commit/7a014be3fb21ca6f7e19881cfe2acb770124ee4c))

## [5.5.0](https://github.com/GetStream/stream-chat-js/compare/v5.4.0...v5.5.0) (2022-02-02)


### Features

* imports API endpoints ([#884](https://github.com/GetStream/stream-chat-js/issues/884)) ([27fccbe](https://github.com/GetStream/stream-chat-js/commit/27fccbeb3aec1b905858a31a5308ed1de49e70f7))


### Bug Fixes

* added transport.changed event to event map ([#892](https://github.com/GetStream/stream-chat-js/issues/892)) ([48013cd](https://github.com/GetStream/stream-chat-js/commit/48013cdf19fe9e3e6e25790a951ac730733493cb))

## [5.4.0](https://github.com/GetStream/stream-chat-js/compare/v5.3.0...v5.4.0) (2022-01-25)


### Features

* **channel:** add hard_delete flag to channel.delete ([#885](https://github.com/GetStream/stream-chat-js/issues/885)) ([d0c0e5d](https://github.com/GetStream/stream-chat-js/commit/d0c0e5dec31b97ce2d512e59a667dc6ab760a823))


### Bug Fixes

* added missing logs for wsconnection ([#887](https://github.com/GetStream/stream-chat-js/issues/887)) ([94bd909](https://github.com/GetStream/stream-chat-js/commit/94bd909f08e6ca833c897925f6216aff14c47170))

## [5.3.0](https://github.com/GetStream/stream-chat-js/compare/v5.2.0...v5.3.0) (2022-01-24)


### Features

* add unblockmessage ([#868](https://github.com/GetStream/stream-chat-js/issues/868)) ([52e9f42](https://github.com/GetStream/stream-chat-js/commit/52e9f42efc1d5d1e378a9f7388081ae05cbf61ca))
* add xiaomi push provider ([#883](https://github.com/GetStream/stream-chat-js/issues/883)) ([381b0f7](https://github.com/GetStream/stream-chat-js/commit/381b0f79c2867d5a2793fd72db86722fe23bed74))


### Bug Fixes

* include unread_messages for all message events ([#871](https://github.com/GetStream/stream-chat-js/issues/871)) ([f26ceed](https://github.com/GetStream/stream-chat-js/commit/f26ceed6ca5897b47a8309cbbd983cb3e5002078))

## [5.2.0](https://github.com/GetStream/stream-chat-js/compare/v5.1.2...v5.2.0) (2022-01-20)

### Features

- Add async user export endpoint support ([#860](https://github.com/GetStream/stream-chat-js/pull/860))
- Add permission tags support ([#867](https://github.com/GetStream/stream-chat-js/pull/867))
- add automated release flow ([#866](https://github.com/GetStream/stream-chat-js/issues/866)) ([9b81974](https://github.com/GetStream/stream-chat-js/commit/9b819744807b1208b13789d2571f0e0f56fd4e9c))
- remove imgur from commands ([#865](https://github.com/GetStream/stream-chat-js/issues/865)) ([9efeea4](https://github.com/GetStream/stream-chat-js/commit/9efeea4d04ed5da3cb9730158da20de0fa021c48))

### Bug Fixes

- add channel.kicked event ([#878](https://github.com/GetStream/stream-chat-js/issues/878)) ([d9334f5](https://github.com/GetStream/stream-chat-js/commit/d9334f5cc8aa70e4be4ef197548c38988441604f))
- Fix flickering and out-of-order events on truncate.channel with system message ([#870](https://github.com/GetStream/stream-chat-js/pull/870))

## [5.1.2](https://github.com/GetStream/stream-chat-js/compare/v5.1.1...v5.1.2) (2022-01-13)

- Types: Fix some missing attributes by @mahboubii in #857
- Chore: Break CI into multiple workflow by @mahboubii in #858
- Fix: FormData accepts browser Blob by @mahboubii in #856
- Fix: Don't add messages from shadow banned users to state by @madsroskar in #859
- Types: Image attachment's dimensions by @vishalnarkhede in #861

## [5.1.1](https://github.com/GetStream/stream-chat-js/compare/v5.1.0...v5.1.1) (2022-01-03)

### Fixes

* Fix: prevent `own_capabilities` and `hidden` set to undefined in state by `channel.update` event by @yetieaterxb1 in https://github.com/GetStream/stream-chat-js/pull/849

## [5.1.0](https://github.com/GetStream/stream-chat-js/compare/v5.0.1...v5.1.0) (2021-12-30)

### Features

* Add support for new pinned messages endpoint @AnatolyRugalev in https://github.com/GetStream/stream-chat-js/pull/853
* Add support for version 2 of export endpoint @SiddhantAgarwal  in https://github.com/GetStream/stream-chat-js/pull/813

## [5.0.1](https://github.com/GetStream/stream-chat-js/compare/v5.0.0...v5.0.1) (2021-12-02)

### Fixes

* Fix Longpoll disconnect by @mahboubii in https://github.com/GetStream/stream-chat-js/pull/831

### Features

* New `transport.changed` event by @mahboubii in https://github.com/GetStream/stream-chat-js/pull/832

## [5.0.0](https://github.com/GetStream/stream-chat-js/compare/v4.4.3...v5.0.0) (2021-12-02)

### Breaking Changes ⚠️

- Remove `BanUserOptions` deprecated `user` & `user_id` fields, `banned_by` and `banned_by_id` can be use instead, by @mahboubii in https://github.com/GetStream/stream-chat-js/pull/828
- Refactor and simplify StableWSConnection constructor params by @mahboubii in https://github.com/GetStream/stream-chat-js/pull/822

### Features

- Extend channel truncation options by @driver-devel in https://github.com/GetStream/stream-chat-js/pull/815 & https://github.com/GetStream/stream-chat-js/pull/805
- Add `hide_history` parameter to `addMembers` by @yaziine in https://github.com/GetStream/stream-chat-js/pull/817
- LongPoll by @mahboubii in https://github.com/GetStream/stream-chat-js/pull/814

### Fix

- Add channel update options to member endpoints by @ferhatelmas in https://github.com/GetStream/stream-chat-js/pull/821
- ChannelOptions type definition by @szuperaz in https://github.com/GetStream/stream-chat-js/pull/824
- Add `quoted_message` to `ReservedMessageFields` by @vicnicius in https://github.com/GetStream/stream-chat-js/pull/825
- Remove unused fields in WS JSON payload by @mahboubii in https://github.com/GetStream/stream-chat-js/pull/829

### Chore

- Prettier increase line width to 120char by @mahboubii in https://github.com/GetStream/stream-chat-js/pull/818
- Drop husky hooks by @mahboubii in https://github.com/GetStream/stream-chat-js/pull/816
- Types: UR alias UnknownType by @mahboubii in https://github.com/GetStream/stream-chat-js/pull/819
- Refactor connection logger by @mahboubii in https://github.com/GetStream/stream-chat-js/pull/820
- CI run on node v17 by @mahboubii in https://github.com/GetStream/stream-chat-js/pull/826
- Upgrade axios to v0.22 by @mahboubii in https://github.com/GetStream/stream-chat-js/pull/827

## [4.4.3](https://github.com/GetStream/stream-chat-js/compare/v4.4.2...v4.4.3) (2021-11-17)

### Fixes

- Provide `client_request_id` as part of ws failure insights #811 @thesyncim @vishalnarkhede @mahboubii

## [4.4.2](https://github.com/GetStream/stream-chat-js/compare/v4.4.1...v4.4.2) (2021-11-11)

### Fixes

- Inject `instance_client_id` as part of insights so insights from different client instances can be distinguished [5bd6394](https://github.com/GetStream/stream-chat-js/commit/5bd639484ca290d0eb0063f66d5eebb7701b60cf) @thesyncim

## [4.4.1](https://github.com/GetStream/stream-chat-js/compare/v4.4.0...v4.4.1) (2021-11-10)

### Features

- Exported all the functions and classes from [insights](https://github.com/GetStream/stream-chat-js/blob/v4.4.0/src/insights.ts) file @vishalnarkhede [bd2dcbd](https://github.com/GetStream/stream-chat-js/commit/bd2dcbdad12bb8e5cbce0df45ded78548a3da850)

## [4.4.0](https://github.com/GetStream/stream-chat-js/compare/v4.3.0...v4.4.0) (2021-11-10)

### Fixes

- Removed `flag` from CommandsVariant type @yaziine [f1de4b6](https://github.com/GetStream/stream-chat-js/commit/f1de4b6d81949584cd562d643c38ce4d7745f435)

### Features

- Added ability to send insights about websocket failures from client @thesyncim @vishalnarkhede [5fdd032](https://github.com/GetStream/stream-chat-js/commit/5fdd032cae8e2e36c5e41cfda750108e1c661bb3)

  ```tsx
  const client = StreamChat.getInstance('apikey', { enableInsights: true })
  ```

- Added `quotes` flag on channel config types @nmerkulov [a130cf4](https://github.com/GetStream/stream-chat-js/commit/a130cf4c992b7d8cd30e6bded7f3fbad5495e020)

## [4.3.0](https://github.com/GetStream/stream-chat-js/compare/v4.2.0...v4.3.0) (2021-11-01)

### Fixes

* Fixed conditions on `window.removeEventLister` to avoid breaking react-native by @vishalnarkhede in https://github.com/GetStream/stream-chat-js/pull/781
* Fix `queryMembers` sort type by @DanC5 in https://github.com/GetStream/stream-chat-js/pull/787
* Deprecate `client.markAllRead` and add `client.markChannelsRead` by @yaziine in https://github.com/GetStream/stream-chat-js/pull/800

### Features
* `GetTask` endpoint to retrieve async task results by @gumuz in https://github.com/GetStream/stream-chat-js/pull/770
* Add Huawei push provider by @ferhatelmas in https://github.com/GetStream/stream-chat-js/pull/772
* Change `Permission.Condition` type by @AnatolyRugalev in https://github.com/GetStream/stream-chat-js/pull/775
* Fix unread count by excluding system messages by @khushal87 in https://github.com/GetStream/stream-chat-js/pull/777
* Add search backend type by @ferhatelmas in https://github.com/GetStream/stream-chat-js/pull/780
* New `enrichURL` OG endpoint by @mahboubii in https://github.com/GetStream/stream-chat-js/pull/771
* Add async `deleteChannels` endpoint by @yaziine in https://github.com/GetStream/stream-chat-js/pull/769 & https://github.com/GetStream/stream-chat-js/pull/788
* New `async_url_enrich_enabled` flag by @mahboubii in https://github.com/GetStream/stream-chat-js/pull/793
* Add ExportChannel Options missing `include_truncated_messages` by @mahboubii in https://github.com/GetStream/stream-chat-js/pull/794
* Expose `webhook_events` field by @nmerkulov in https://github.com/GetStream/stream-chat-js/pull/792
* Added i`d_around` & `created_at_around` to query messages by @gumuz in https://github.com/GetStream/stream-chat-js/pull/798
* New `skip_enrich_url` flag by @mahboubii in https://github.com/GetStream/stream-chat-js/pull/799
* New endpoint for async batch delete users by @gumuz in https://github.com/GetStream/stream-chat-js/pull/762

## September 15, 2021 - 4.2.0

### Fixes

- Fixed the behavior of `isConnecting` flag in `StableWSConnection` class. Also `client.connecting` flag has been removed, so this could potentially be a breaking change for you, although this flag was never properly set so ideally you shouldn't be using
  this flag. [bb165f8](https://github.com/GetStream/stream-chat-js/commit/bb165f8c48a140c06c6811a337955cd5258877f9)

### Features

- Added option `clear_deleted_message_text` in `exportChannels` endpoint [33f627f](https://github.com/GetStream/stream-chat-js/commit/33f627f0f8b8b669d463b5393ec93a37f53d6415)

## Augest 24, 2021 - 4.1.0

### Feature

- Add `own_capabilities` attribute to channel response data #741
- Add `team` filter for query flagged messages #754
- `queryChannel` support `user_id` for server-side queries #753

### Fix

- Campaign namespace update #760

## Augest 12, 2021 - 4.0.0

### Breaking ⚠️

From now on `client.connectUser()` should be awaited #747. All instances of `connectUser()` should be changed to:

```js
await connectUser();
// or
connectUser().then();
// ....
// queryChannels and other methods should be called after promosie is resolved
```

The behavior is now improved for poor connections and `connectUser` retries to establish the connection before throwing an error. Make sure to handle the failure gracefully and do not proceed to query channels or other methods until `connectUser` resolves.

### Feature

- Campaign feature flag, name and description added #745 #736
- Campaign and Segment pagination option #737
- `queryChannels` options to skip initialization of certain channels #743 #740

## July 29, 2021 - 3.13.1

- Allowing listeners for `channel.deleted` and `notification.channel_deleted` before disconnecting the channel from client [cc8796e](https://github.com/GetStream/stream-chat-js/commit/cc8796e6bf3cfc1966080bc5ef9581dc83c6ed77)
- Fixing issue with presence indicator not updating [feff028](https://github.com/GetStream/stream-chat-js/commit/feff0289c1bca121b71663a9b860faf15c57c50f)

## July 28, 2021 - 3.13.0

### Issue fixes

- Clear channel from `client.activeChannels` when its deleted on backend [#728](https://github.com/GetStream/stream-chat-js/pull/728)
- Remove deleted properties from user objects on client when user-update related events are received [#727](https://github.com/GetStream/stream-chat-js/pull/727)
- Remove reference to quoted message, when message gets deleted [#726](https://github.com/GetStream/stream-chat-js/pull/726)
  Please note that channel can't be used once its deleted. You will need to re-create the channel using `client.channel(channelType, channelId)` call

### Features/updates

- Added following enpoints to client:

  - `createSegment`
  - `getSegment`
  - `listSegments`
  - `updateSegment`
  - `deleteSegment`
  - `createCampaign`
  - `getCampaign`
  - `listCampaigns`
  - `updateCampaign`
  - `deleteCampaign`
  - `scheduleCampaign`
  - `stopCampaign`
  - `resumeCampaign`
  - `testCampaign`

- Removed target user id from payload on `client.sendUserCustomEvent` function [8bfcca3](https://github.com/GetStream/stream-chat-js/commit/8bfcca3196c8e01c0794ee7f6daea75da4ebfd8a)
- Added `grant` field types to AppSettings [991b8118](https://github.com/GetStream/stream-chat-js/commit/991b8118567ee4d92f38a4a1d7cbaec41c4d6229)

## July 15, 2021 - 3.12.1

### Issue fixes

- Fixed an issue with event (`message.updated`, `message.deleted` etc) based updates to message list, which can cause messages to go out of sync than desired state. Please read the PR description for more details - [#713](https://github.com/GetStream/stream-chat-js/pull/713)

## July 13, 2021 - 3.12.0

### Features/updates

- Updates to `client.search()` and `channel.search()` endpoint [#677](https://github.com/GetStream/stream-chat-js/pull/677)

  - supports sorting results
  - returns `next` and `previous` parameters to get the next/previous page of results
  - supports pagination using the `next` parameter

- Added new `channel.assignRoles` method for assigning custom roles to the channel members ([#692](https://github.com/GetStream/stream-chat-js/pull/692))
- Updated Permissions API methods ([#707](https://github.com/GetStream/stream-chat-js/pull/707), [#715](https://github.com/GetStream/stream-chat-js/pull/715))
- Switched `pinMessage` and `unpinMessage` to partial update ([#712](https://github.com/GetStream/stream-chat-js/pull/712))

### Issue fixes

- [704](https://github.com/GetStream/stream-chat-js/issues/704) Added missing `team` property to `Event` typescript type. [#716](https://github.com/GetStream/stream-chat-js/pull/716/files)

## June 8, 2021 - 3.11.0

- Fixed timer throttling issue, which was introduced with recent release of Chrome browser [#698](https://github.com/GetStream/stream-chat-js/pull/698)
- Fixed issues with unread count on muted channels [#678](https://github.com/GetStream/stream-chat-js/pull/678)

## May 21, 2021 - 3.10.0

### Feature

- `client.partialUpdateMessage()` to partially update messages [#576](https://github.com/GetStream/stream-chat-js/pull/576)
- `client.queryMessageFlags()` to query flagged messages [#676](https://github.com/GetStream/stream-chat-js/pull/676)
- `client.createToken` add support to have `iat` claim while generating tokens [#674](https://github.com/GetStream/stream-chat-js/pull/674)
- `client.revokeTokens()` method to revoke/unrevoke tokens on an application level [#674](https://github.com/GetStream/stream-chat-js/pull/674)
- `client.revokeUserToken()` method to revoke/unrevoke tokens on user level [#674](https://github.com/GetStream/stream-chat-js/pull/674)
- `client.revokenUsersToken()` method to revoke/unrevoke tokens for multiple users at once [#674](https://github.com/GetStream/stream-chat-js/pull/674)

## May 3, 2021 - 3.9.0

### Feature

- New endpoint to send custom user events [#664](https://github.com/GetStream/stream-chat-js/pull/664)
- Support Node v16 [#671](https://github.com/GetStream/stream-chat-js/pull/671)

## March 29, 2021 - 3.8.0

- Better handling of user.deleted and user.updated events [6eddf39](https://github.com/GetStream/stream-chat-js/commit/6eddf39487d6073a9b7654712f51772c893d8dc6)
  - When `user.deleted` event is received, mark messages from corresponding user as deleted.
  - When `user.updated` event is received, update references of corresponding user in messages.
- Bug with with ChannelState.clean function [28581fd](https://github.com/GetStream/stream-chat-js/commit/28581fd9fae0f3cf761ac0cf785910cea476c61c)
- Allow overriding of https agent on StreamChat [f18e397](https://github.com/GetStream/stream-chat-js/commit/f18e3974caa2b384d52beca10f25d34c726969e8)
  ```js
    const client = StreamChat.getInstance(apiKey, {
      httpsAgent: new https.Agent({
        keepAlive: true,
        keepAliveMsecs: 6000,
      });
    })
  ```
- Updated following types
  - `AppSettingsAPIResponse.enforce_unique_usernames` [497220c](https://github.com/GetStream/stream-chat-js/commit/497220c9b32acbb9e8a4efc7a24e9eafbce06e71)
  - `MessageLabel` [7897e23](https://github.com/GetStream/stream-chat-js/commit/7897e239037bdc97a1066ca446d6a1bf4b7c4967)

## March 19, 2021 - 3.7.0

- Receive unsubscribe handler from `channel.on` [1ae1fca](https://github.com/GetStream/stream-chat-js/commit/1ae1fca10e5db251c549ce5b50ec19ff5ea617e2)

```js
const eventHandler = (e) => {
  /** handle event here */
};
const { unsubscribe } = channel.on(eventHandler);

// When you want to remove listener:
unsubscribe();
```

## March 17, 2021 - 3.6.2

- Added extra check in `client.updateMessage` to make sure we don't send `mentions_users` as array of user objects. If yes, then convert it
  to array of userIds (which is what API expects) [#647](https://github.com/GetStream/stream-chat-js/pull/647)

## March 16, 2021 - 3.6.1

- `message.__html` type is deprecated in favor of `message.html` [#646](https://github.com/GetStream/stream-chat-js/pull/646)
- `message.__html` is ignored `updateMessage` function [#645](https://github.com/GetStream/stream-chat-js/pull/645)

## March 15, 2021 - 3.6.0

- Add support to set `baseURL` from `options` [#644](https://github.com/GetStream/stream-chat-js/pull/644)
  - `StreamChat.getInstance('key', { baseURL })`

## March 11, 2021 - 3.5.1

Remove call to `channel._disconnect` from client.closeConnection. For end user this will fix the issue - `You can't use a channel after client.disconnect() was called` [#639](https://github.com/GetStream/stream-chat-js/pull/639)

## March 10, 2021 - 3.5.0

- Deprecated `client.disconnect`. A new method has been introduced as alias - `client.disconnectUser`
- Introduced following two methods on client:

  - client.openConnection - establish a ws connection on current client.
  - client.closeConnection - close the ws connection on current client, doesn't remove user

- Moved call to `setHealth(true)`, (which marks the connection as healthy) to only after you receive first event on websocket.
  Please check the description of PR [#626](https://github.com/GetStream/stream-chat-js/pull/626) for details.

## March 9, 2021 - 3.4.0

QueryMembers - Added support for pagination by user_id [0c41232](https://github.com/GetStream/stream-chat-js/commit/0c412321bc4de81b123574041e0abadf89f235df)

## March 9, 2021 - 3.3.0

### Feature

- Added the `Client.getRateLimits` function to retrieve rate limit quotas and usage, with the option to filter per platform and endpoint [#631](https://github.com/GetStream/stream-chat-js/pull/631)
- Support reactions sync for pinned messages in channel state [#629](https://github.com/GetStream/stream-chat-js/pull/629)

## March 8, 2021 - 3.2.0

### Feature

- Added the `Client.queryBannedUsers` function to query banned users with optional filters [#625](https://github.com/GetStream/stream-chat-js/pull/625)

## March 5, 2021 - 3.1.4

### Fix

- Clear (set to false) `isUpToDate` flag, when channel watcher is disconnected [#624](https://github.com/GetStream/stream-chat-js/pull/624)

## March 2, 2021 - 3.1.3

### Chore

- Change stream client header from `x-stream-client` to `X-Stream-Client` [#622](https://github.com/GetStream/stream-chat-js/pull/622)

## February 26, 2021 - 3.1.2

### Fix

- Fixed regression introduced in 3.1.0 causing `ChannelState.messages` not to update on incoming reaction events [#621](https://github.com/GetStream/stream-chat-js/pull/621)

## February 23, 2021 - 3.1.1

### Fix

- Channel state message list mutation [#619](https://github.com/GetStream/stream-chat-js/pull/619)

## February 17, 2021 - 3.1.0

### Feature

- `sendMessage` accepts a `skip_push` flag to skip sending push notifications [#608](https://github.com/GetStream/stream-chat-js/pull/608)

### Fix

- Sync `own_reactions` in the events [#606](https://github.com/GetStream/stream-chat-js/pull/606)
- Missing user_id in channel instantion by members [#610](https://github.com/GetStream/stream-chat-js/pull/610)

## February 11, 2021 - 3.0.1

- Add back some deprecated functions for convenience [#615](https://github.com/GetStream/stream-chat-js/pull/615)

## February 10, 2021 - 3.0.0

### BREAKING CHANGES

- Removed `seamless-immutable` library completely for client/channel state management in favor of pure JS objects [#602](https://github.com/GetStream/stream-chat-js/pull/602). This will likely require some changes to frontend usage of these states with spread operators for deeply nested data updates
- Changed channel state `messageToImmutable` function to `formatMessage` [#602](https://github.com/GetStream/stream-chat-js/pull/602)

- `channel.sendReaction(messageID: string, reaction: Reaction, user_id?: string, enforce_unique?: boolean)` is changed to `channel.sendReaction(messageID: string, reaction: Reaction, options?: { enforce_unique?: boolean })`. the removed `user_id` parameter should be added to `reaction`.
- `client.setUser()` function is removed in favor of `client.connectUser()` [#612](https://github.com/GetStream/stream-chat-js/pull/612)
- `client.setAnonymousUser()` function is removed in favor of `client.connectAnonymousUser()` [#612](https://github.com/GetStream/stream-chat-js/pull/612)
- `client.updateUser()` function is removed in favor of `client.upsertUser()` [#612](https://github.com/GetStream/stream-chat-js/pull/612)
- `client.updateUsers()` function is removed in favor of `client.upsertUsers()` [#612](https://github.com/GetStream/stream-chat-js/pull/612)
- `client._userAgent()` function is removed in favor of `client.getUserAgent()` [#612](https://github.com/GetStream/stream-chat-js/pull/612)

### Fix

- Added types for auto translations [#602](https://github.com/GetStream/stream-chat-js/pull/602)
- Added missing options for gdpr endpoints [#609](https://github.com/GetStream/stream-chat-js/pull/609)

### Chore

- Upgrade Dependencies [#613](https://github.com/GetStream/stream-chat-js/pull/613)

## January 28, 2021 - 2.12.0

### Feature

- New `StreamClient.getInstance` function to be use instead of `new StreamClient()` [#599](https://github.com/GetStream/stream-chat-js/pull/599)
- Types for file and image upload app configuration [#582](https://github.com/GetStream/stream-chat-js/pull/582)

### Fix

- Allow consecutive calls with warning to `client.connectUser` for the same user [#600](https://github.com/GetStream/stream-chat-js/pull/600)

## January 21, 2021 - 2.11.5

### Fix

- Skip sorting channel members while instantiating a channel without id [#591](https://github.com/GetStream/stream-chat-js/pull/591)

## January 20, 2021 - 2.11.4

- Ensure uniqe channel per cid on client's activeChannel state [#586](https://github.com/GetStream/stream-chat-js/pull/586)

## January 18, 2021 - 2.11.3

- Added types for query by date parameters - [b249e0b](https://github.com/GetStream/stream-chat-js/commit/b249e0b02da9b6e1c3984586b7ab823de072dd4b)
- Added missing type definitions around channel config - [9c3067f](https://github.com/GetStream/stream-chat-js/commit/9c3067f70efa9cad12233d10818b623efc00e1f6)

## January 11, 2021 - 2.11.2

- Add thread_participants to MessageResponse and correct pinned types [8e357a8](https://github.com/GetStream/stream-chat-js/commit/9d10998cc56c807e34e3131eccd8bf561c1ce822)

## January 4, 2021 - 2.11.1

- Updated/fixed types on event object regarding unread counts. [36e2297](https://github.com/GetStream/stream-chat-js/commit/36e2297526682276c4e597fd171c27d115ba0bb6)

## December 31, 2020 - 2.11.0

- Added support for quoted messages [#561](https://github.com/GetStream/stream-chat-js/pull/561/files)
- Added support for `enforce_unique` param on send reaction api. When true, previous reaction (if any) from user will be replaced with new reaction. [27ddd4f](https://github.com/GetStream/stream-chat-js/commit/27ddd4f63a71daab2ca1c55f193719c9780047b4)
- Added event handler for event `reaction.updated` [27ddd4f](https://github.com/GetStream/stream-chat-js/commit/27ddd4f63a71daab2ca1c55f193719c9780047b4)
- Added new flag on channel state `isUpToDate` (please check description for details) [588c0e9](https://github.com/GetStream/stream-chat-js/commit/588c0e91c92ca1f031cd11a030de0364ac04c59e)
- Fixed types for `client.user` [d855779](https://github.com/GetStream/stream-chat-js/commit/d855779c700104ebaaa7b907d45d2fa722ae0718)

## December 21, 2020 - 2.10.0

### Feature

- New `channel.updatePartial()` function can be used to set and unset specific fields when it is necessary to retain additional custom data fields on Channel #550
- `client.testPushSettings()` accepts `skipDevices` boolean attribute which skip config/device checks and sending to real devices #548
- `channel.sendReaction()` accepts `enforce_unique` attribute to overwrite existing reactions if any #527

### Fix

- deprecate `setUser` and `setAnonymousUser` in favor of `connectUser` and `connectAnonymousUser` #529
- Update channel read state when a new message is sent #536
- Removed unused `user_details` field from `query_channels` #545

- `MessageResponse` type #551
- `AppSettings` type #541

## December 7, 2020 - 2.9.0

- Adding `recoverStateOnReconnect` option - [#534](https://github.com/GetStream/stream-chat-js/pull/534)
- Adding `UpdatedMessage` typescript type

## November 27, 2020 - 2.8.4

### Fix

- Reset `unreadCount` when channel gets truncated [#521](https://github.com/GetStream/stream-js/pull/521)

## November 25, 2020 - 2.8.3

### Fix

- add `custom_event` to channel types [#520](https://github.com/GetStream/stream-js/pull/520)

## November 25, 2020 - 2.8.2

### Fix

- Replace uuid with simple random generator [#518](https://github.com/GetStream/stream-js/pull/518)

## November 20, 2020 - 2.8.1

### Fix

- Duplicate message from current user [#509](https://github.com/GetStream/stream-js/pull/509)
- Sort direction array for queries [#501](https://github.com/GetStream/stream-js/pull/501)
- Add `enforce_unique_usernames` to `AppSettingsAPIResponse` type [#511](https://github.com/GetStream/stream-js/pull/511)

## November 17, 2020 - 2.8.0

### Feature

- Channel Export [#504](https://github.com/GetStream/stream-js/pull/504)
- New event `notification.invite_rejected` [#467](https://github.com/GetStream/stream-js/pull/467)
- Channel stopTyping accepts optional `parent_id` for typing in threads `notification.invite_rejected` [#505](https://github.com/GetStream/stream-js/pull/505)

### Fix

- Mute users no longer counted in channel unread [#498](https://github.com/GetStream/stream-js/pull/498)
- `AppSettingsAPIResponse` type includes `image_moderation_enabled` [#497](https://github.com/GetStream/stream-js/pull/497)
- User ban function signature updated [#502](https://github.com/GetStream/stream-js/pull/502): `client.banUser('user1', {user_id: 'user2'})` is replaced with `client.banUser('user1', {banned_by_id: 'user2'})`

## November 06, 2020 - 2.7.4

### Feature

- Ban user by ip [#485](https://github.com/GetStream/stream-js/pull/485)

## November 03, 2020 - 2.7.3

### Fix

- Browser file upload incorrect file name [#487](https://github.com/GetStream/stream-js/pull/487)

## October 30, 2020 - 2.7.2

### Fix

- Improve types of `sendMessage()`, `updateMessage()`, `ChannelFilters` and `AppSettingsAPIResponse` [#480](https://github.com/GetStream/stream-chat-js/pull/480) [#483](https://github.com/GetStream/stream-chat-js/pull/483)

## October 26, 2020 - 2.7.1

### Feature

- New functions to shadow ban a user from one or all channels [#447](https://github.com/GetStream/stream-chat-js/pull/447)

```js
// global shadow ban on all channels
client.shadowBan(target_user_id);
client.removeShadowBan(target_user_id);

// channel speceifc shadow ban
channel.shadowBan(target_user_id);
channel.removeShadowBan(target_user_id);
```

### Fix

- Ignore shadowed messages in the unread count [#475](https://github.com/GetStream/stream-chat-js/pull/475)
- Remove duplicated \_initializeState call [#473](https://github.com/GetStream/stream-chat-js/pull/473)

### Chore

- Upgrade dependencies [#477](https://github.com/GetStream/stream-chat-js/pull/477)

## October 20, 2020 - 2.7.0

### Fix

- `channel.addMessageSorted` performance has been improved. It now accepts an extra parameter `timestampChanged: boolean` which needs to be set for updating a message in the state with the same `id` and different `created_at` [#470](https://github.com/GetStream/stream-chat-js/pull/470/)

## October 12, 2020 - 2.6.0

### Feature

- Typing events for thread #445 [#445](https://github.com/GetStream/stream-chat-js/pull/445/)
- Hard deleted messages are removed from `channel.state.messages` [#454](https://github.com/GetStream/stream-chat-js/pull/454/)
- Simplify and document flag/unflag functions for server side usage [#462](https://github.com/GetStream/stream-chat-js/pull/462/)

### Fix

- BlockList types [#455](https://github.com/GetStream/stream-chat-js/pull/455/)
- `Channel.countUnread()` returns correct unread [#452](https://github.com/GetStream/stream-chat-js/pull/452/)
- `type` key-value pair added to image uploads to fix React Native Android image upload failures [#464](https://github.com/GetStream/stream-chat-js/pull/464/)

## October 1, 2020 - 2.5.0

### Feature

- Add permission for using frozen channels `UseFrozenChannel` [#444](https://github.com/GetStream/stream-chat-js/pull/444/)
- `SendFile` accepts buffer and other types of streams [#448](https://github.com/GetStream/stream-chat-js/pull/448/)

### Fix

- Discard reservered fields from `channel.update()` [#439](https://github.com/GetStream/stream-chat-js/pull/439/)
- Custom Command handler in `AppSettingsAPIResponse` renamed to `custom_action_handler_url` from `custom_command_url` [#409](https://github.com/GetStream/stream-chat-js/pull/409/)
- Regenerate yarn.lock file [#449](https://github.com/GetStream/stream-chat-js/pull/449/)
- `SendFile` properly check for `File` instances [#448](https://github.com/GetStream/stream-chat-js/pull/448)

## September 17, 2020 - 2.4.0

### Feature

- BlockLists [#437](https://github.com/GetStream/stream-chat-js/pull/437/). Refer to docs on how to use this new feature [docs](https://getstream.io/chat/docs/block_lists/?language=js)

### Fix

- `Channel.keystroke` not firing for the first typing event [#440](https://github.com/GetStream/stream-chat-js/pull/440/)

## September 17, 2020 - 2.3.1

- Added backward compatible types and move type definitions for production out of dev dependencies [#432](https://github.com/GetStream/stream-chat-js/pull/432/)

## September 16, 2020 - 2.3.0

- Changed ordering of Typescript generics from usage preference based to alphabetical for consistency throughout the project [#425](https://github.com/GetStream/stream-chat-js/pull/425/files)

## September 10, 2020 - 2.2.2

- Fixing possible race condition between warmUp options request and first queryChannels call. [372b22c](https://github.com/GetStream/stream-chat-js/commit/372b22cffb90fcc4e5470af7d64524ff0d6457dc)

## September 10, 2020 - 2.2.1

- Fixing typescript for `filters` param in queryChannels endpoint [5e840ba](https://github.com/GetStream/stream-chat-js/commit/5e840ba79b9e9f34f987b459d86986cc661d20ca)

## September 10, 2020 - 2.2.0

- Add `warmUp` option for StreamChat constructor, to improve the network latency on api calls [74a9121](https://github.com/GetStream/stream-chat-js/commit/74a91214f69f0ccedadd39095640ac0f7237dcf5)

## September 7, 2020 - 2.1.3

- Move @types dependencies to devDependencies [#418](https://github.com/GetStream/stream-chat-js/pull/418)

## September 4, 2020 - 2.1.2

- Fix connection recovery of client [#414](https://github.com/GetStream/stream-chat-js/pull/414)
- Removed unused recovery option from queryChannels api payload [#414](https://github.com/GetStream/stream-chat-js/pull/414)

## August 31, 2020 - 2.1.1

- Typescript related fixes [4e538e6](https://github.com/GetStream/stream-chat-js/commit/4e538e66fc68e99331f3c2a83365df26f9789c93)
  - Add null checks for tests and correct types to reflect null returns on reactions
  - Change updateMessage to use Message instead of MessageResponse

## August 27, 2020 - 2.1.0

- Added endpoints to enable and disable slow mode [06fe1b2](https://github.com/GetStream/stream-chat-js/commit/06fe1b2d8a73b06d15578e32887d4fdf3c520d61)

  - enableSlowMode
  - disableSlowMode

- Added endpoints for custom commands [f79baa3](https://github.com/GetStream/stream-chat-js/commit/f79baa32c1512281f2bc7b4307910b7c16d2d2b9)

  - createCommand
  - getCommand
  - updateCommand
  - deleteCommand
  - listCommand

- Typescript related fixes [5f2ae83](https://github.com/GetStream/stream-chat-js/commit/5f2ae838aa567a40d6778f01e9e3dbcbf5ebe09c)
  - added generic type `CommandType`
  - Fixing backward compatibility related issues

## August 26, 2020 - 2.0.0

- Library has been migrated to full typescript.
- No breaking changes regarding underlying javascript api.
- The `Event` type no longer takes a string generic that maps to the `type` property of the response. Event now takes multiple high level generics instantiated along with the client and the property `type` on the response is on of the string union `EventTypes`.

## August 11, 2020 - 1.14.1

- Add support for channel.visible event [991c87b](https://github.com/GetStream/stream-chat-js/commit/991c87b094afa23bdae9973aa264e0789a3c12e0)
- Added setter for userAgent [5d87550](https://github.com/GetStream/stream-chat-js/commit/5d87550f5097c9cbea687d598e3c947a56368cca)

## July 24, 2020 - 1.14.0

- Added timeout for muteUser client method [6f44677](https://github.com/GetStream/stream-chat-js/commit/6f446772f42f5a475dcfd4e28d4a8d9c949513b3)

## July 16, 2020 - 1.13.2

- Removing cross-fetch from rollup externals [c7dafb0](https://github.com/GetStream/stream-chat-js/commit/c7dafb0f83bd24a02a03f52add7c27b6ccdb683b)

## July 16, 2020 - 1.13.1

- Changing ws issue logs to warn level [1836606](https://github.com/GetStream/stream-chat-js/commit/1836606acca3690f0223f4434006be8f4c1bc5d1)

## July 8, 2020 - 1.13.0

- Add size comparison action [#361](https://github.com/GetStream/stream-chat-js/pull/361)
- Drop cross-fetch and use Axios for uploads, use local instance of Axios [#365](https://github.com/GetStream/stream-chat-js/pull/365)
- Drop support for node v11, v13 [#372](https://github.com/GetStream/stream-chat-js/pull/372)

## June 24, 2020 - 1.12.1

- Fixing typescript for channel.getCommands [52e562a](https://github.com/GetStream/stream-chat-js/commit/52e562af1922e5d4e56ab3ba312fe70bf7b562e1)

## June 23, 2020 - 1.12.0

- Adding sync endpoint for offline support [eb4793f](https://github.com/GetStream/stream-chat-js/commit/eb4793ff9bce1f4b2f698efe853e43772f9e6a7d#diff-cf27c1d543e886c89cd9ac8b8aeaf05bR1451)
- Fixing typescript for translateMessage endpoint [c9aea32](https://github.com/GetStream/stream-chat-js/commit/c9aea320626d66c29f7424da351c6b965e65675e)

## June 16, 2020 - 1.11.4

- Fixing request retry logic upon token expiry [ab20729](https://github.com/GetStream/stream-chat-js/commit/ab20729dbff05f4e6270d98f736acb2deafae7a5)

## June 12, 2020 - 1.11.3

- Fixing types for setUser function on client [36d04ec](https://github.com/GetStream/stream-chat-js/commit/36d04ec110d687760af8876a296897516c624739)
- Added `translateMessage` function/endpoint to client [c5e1462](https://github.com/GetStream/stream-chat-js/commit/c5e1462aa94a4855900679d656373daefc3019b2)

## June 8, 2020 - 1.11.2

- Improved channel.config types in typescript file [5524675](https://github.com/GetStream/stream-chat-js/commit/5524675656ad0b4483a5b4ed9047fa8b384a5423)
- Added support for `user.deleted` event [b3c328a](https://github.com/GetStream/stream-chat-js/commit/b3c328aa15af4db8bdd07d57effbd21fbd6ae600)

## May 29, 2020 - 1.11.1

- Fixing issue with connection recovery and queryChannels api call [#340](https://github.com/GetStream/stream-chat-js/pull/340)

## May 28, 2020 - 1.11.0

- Introducing queryMembers endpoint [#321](https://github.com/GetStream/stream-chat-js/pull/321)

## May 28, 2020 - 1.10.3

- Fixed typescript issues [a9fa49c](https://github.com/GetStream/stream-chat-js/commit/a9fa49c94fe3a730e91b5c3d199f658b6f69c834)

## May 19, 2020 - 1.10.2

- Fixing read status issue [3289ae2](https://github.com/GetStream/stream-chat-js/commit/3289ae28c6400290719c4f82ce6a7651f6f7f732)

## May 15, 2020 - 1.10.1

- Reverting uuid version change from 1.10.0 due to incompatibility with react-native [issue](https://github.com/uuidjs/uuid#getrandomvalues-not-supported)

## May 15, 2020 - 1.10.0

- Token refresh functionality [#327](https://github.com/GetStream/stream-chat-js/pull/327)
- Bump uuid version to `8.0.0` [d1957d9](https://github.com/GetStream/stream-chat-js/commit/d1957d97c10f459b0ba8131e1c187cecf19ae17e)
- Updated typescript for multitenant feature [6160aa6](https://github.com/GetStream/stream-chat-js/commit/6160aa6ddb45aca46633818967495253343fb359)
- Updated flag function signatures to allow server side flagging/unflagging [05c2281](https://github.com/GetStream/stream-chat-js/commit/05c22811780f801255e94a4180c1613438af6319)
- Disabled presence by default for queryUsers endpoint [26616f5](https://github.com/GetStream/stream-chat-js/commit/26616f5b353b6f0cc8ea7dd87cf2d32e7058672e)

## May 13, 2020 - 1.9.0

- Multi-tenant feature
- Ws Disconnect improvements - forcefully assume closed after 1 sec
- Silent message feature

## April 29, 2020 - 1.8.0

- **Breaking:** updated typescript namespace to avoid conflict with getstream package
  - Fixes: GetStream/stream-js#258

## April 20, 2020 - 1.7.4

- Fixed types for verifyWebhook function

## April 15, 2020 - 1.7.3

- Adding missing event types in typescript file - [8ed49dd](https://github.com/GetStream/stream-chat-js/commit/8ed49ddf6af9d0325af920c985d1092758d6215a)

## April 9, 2020 - 1.7.2

- Fixing typescript for StreamChat, Channel and ChannelState classes [2c78981](https://github.com/GetStream/stream-chat-js/commit/2c789815c1c4ae59121cc2109f4109b1d871cdce)

## April 7, 2020 - 1.7.1

- Fixing typescript for getConfig function in Channel class [5bf2d7e](https://github.com/GetStream/stream-chat-js/commit/5bf2d7e8b6f1434a857dd8367b5a11c4fc839c37)

## April 3, 2020 - 1.7.0

## April 7, 2020 - 1.7.1

- Add types for channel.getConfig()

## April 2, 2020 - 1.6.2

- Adding (missing) following permission constants in typescript file [5b08dec](https://github.com/GetStream/stream-chat-js/commit/5b08dec04e623e940fb5cdffaa2e1ed9410731ae#diff-5b99411a607296a74a128d9535a49dbe)

  - Allow
  - Deny
  - AnyResource
  - AnyRole
  - MaxPriority
  - MinPriority

- Moving following dependencies from devDependencies to dependencies to avoid ts errors regarding missing types [5b08dec](https://github.com/GetStream/stream-chat-js/commit/5b08dec04e623e940fb5cdffaa2e1ed9410731ae#diff-b9cfc7f2cdf78a7f4b91a753d10865a2)

  - @types/seamless-immutable
  - @types/ws

## March 27, 2020 - 1.6.1

- Reverting [c5413c0](https://github.com/GetStream/stream-chat-js/commit/c5413c07e6743e056b04ade7ccacebeb0f2b1b4f)

  Commit description: Avoid duplication of reaction, by adding check for existing reaction

  Reason:

  1. latest_reactions only contain 10 reactions. So the added check is not sufficient.
  2. It will need handle remove reactions as well.
  3. own_reactions doesn't contain user object always. So that use case will need handling as well.

## March 27, 2020 - 1.6.0

- Deprecating updateUser and updateUsers api from StreamChat client.
- Introducing alias for updateUser and updateUsers api
  - updateUser --> upsertUser
  - updateUsers --> upsertUsers
- Fixing typescript for StreamChat constructor [583b528](https://github.com/GetStream/stream-chat-js/commit/583b528f40dfaa74fec6819c5cb57ec4a592350e)
- Fixing typescript for event subscribers [a0c2ef0](https://github.com/GetStream/stream-chat-js/commit/a0c2ef0f4c7e88d58ac1e7e32d7b82f9f90b1d06)
- Added typescript for getMessage and getMessagesById endpoint [a0c2ef0](https://github.com/GetStream/stream-chat-js/commit/a0c2ef0f4c7e88d58ac1e7e32d7b82f9f90b1d06)
- Avoid duplication of reaction, by adding check for existing reaction [c5413c0](https://github.com/GetStream/stream-chat-js/commit/c5413c07e6743e056b04ade7ccacebeb0f2b1b4f)

## March 20, 2020 - 1.5.1

- Fixing `removeMessage` function in ChannelState to handle thread message - [e67a432](https://github.com/GetStream/stream-chat-js/commit/13bdeb75d60370e00abac3e0bc57d81733d40b8e)
- Fixing typescript file for channel mutes - [c7fefa8](https://github.com/GetStream/stream-chat-js/commit/c7fefa8c836658b305dd567b0b6479672bcc745a)

## March 19, 2020 - 1.5.0

- Support for channel mutes

## March 10, 2020 - 1.4.0

- Support filtering by messages custom fields - [#264](https://github.com/GetStream/stream-chat-js/pull/264)

## March 3, 2020 - 1.3.4

- Increment wsID when ws connection is disconnected manually, to ensure any of the callbacks (onclose, onerror etc) are obsolete - [792de5b](https://github.com/GetStream/stream-chat-js/commit/792de5ba178d00dd94fb8e41abdaadf45d7d436f)

## February 17, 2020 - 1.3.3

- Fixing broken browser bundle - fixes [#259](https://github.com/GetStream/stream-chat-js/issues/259)
- Allowing `.off` (event listener removal) on uninitialized channels - [985155f](https://github.com/GetStream/stream-chat-js/commit/985155fe91a571522a78936803a802e6c5cbe3e9)

## February 10, 2020 - 1.3.2

- Fixing client.disconnect and connection.disconnect to always return promise - [600da6c](https://github.com/GetStream/stream-chat-js/commit/600da6cfcbfbf347916934b51e5b9c185a18df40)
- Fixing type definitions for Reaction object - [08c802e](https://github.com/GetStream/stream-chat-js/commit/08c802e0e12848b9d99067465b470cae60f11c00)
- Fixing type definitions for channel method on client - [f2d99b8](https://github.com/GetStream/stream-chat-js/commit/f2d99b8067bee8b7818b5f8e8e83f8c1d0e7c63c)

## February 5, 2020 - 1.3.1

- Adding some more logs for ws connection callback handlers such as onclose, onmessage, onerror - [b54fa53](https://github.com/GetStream/stream-chat-js/commit/b54fa5392a727b48a1552e03911c0fb1b35f7a03)

## January 25, 2020 - 1.3.0

- Added tests for channels operator \$in with custom fields - [1896d98](https://github.com/GetStream/stream-chat-js/commit/1896d98a98968a920b3c1539e50649fa7a33462f)
- Fixed types (in typescript declaration file) for sendReaction function in channel - [e0aa1fa](https://github.com/GetStream/stream-chat-js/commit/e0aa1fa90e8bcc4fde595ea06ef04feea866da8b)
- Fixed types (in typescript declaration file) for sendFile and sendImage functions - [346048f](https://github.com/GetStream/stream-chat-js/commit/346048fa274bf7289f0bb56541e45764f27136ee)
- Added `getMessagesById` endpoint for channel - [cdc2a8e](https://github.com/GetStream/stream-chat-js/commit/cdc2a8ec503bf72a5da6ac3b0d988875926e0bbe)

## January 14, 2020 - 1.2.3

- Updated devtoken methode (for compatibility with RN). Switching to [base64-js](https://www.npmjs.com/package/base64-js) - [96c338e](https://github.com/GetStream/stream-chat-js/commit/96c338e5725a47d5c3bb6081a93107595b646ede)
- Fixed types (in typescript declaration file) for setUser function of client - [6139e4e](https://github.com/GetStream/stream-chat-js/commit/6139e4ecf51fe357c4262404f7df0fc20b4b6cba)
- Fixed and updated types for partialUpdateUser function - [201257d](https://github.com/GetStream/stream-chat-js/commit/201257ddad75588731380ec97f578e43f4ee0a82)

## December 16, 2019 - 1.2.2

- Handling `channel.hidden` event

## December 3, 2019 - 1.2.1

- Handling `channel.truncated` event
- Support for system message for addMember/removeMember functionality
- Throw clear errors when trying to build tokens without secret

## November 28, 2019 - 1.2.0

## November 22, 2019 - 1.1.8

- Improve client.channel signature, support short-hand with only type and object as well as null or undefined ID (instead of only "")

## October 25, 2019 - 1.1.7

- Add support for member invites after channel creation.

## October 15, 2019 - 1.1.6

- Fixing types for client and connection in typescript declaration file.

## October 10, 2019 - 1.1.5

- Fix for issue [#133](https://github.com/GetStream/stream-chat-js/issues/133) - Updating user object in client, when `user.updated` is received corresponding to user of client
- Adding types for ChannelData object
- Fixing tests

## October 07, 2019 - 1.1.4

## October 07, 2019 - 1.1.3

- File upload issue fix - Allowing File object as valid uri in sendFile function in client.

## September 30, 2019 - 1.1.2

- Moving @types to devDependencies

## September 27, 2019 - 1.1.1

- Syncing and improving the typescript declaration file

## September 23, 2019 - 1.1.0

- Added `channel.hide` and `channel.show`

## September 12, 2019 - 1.0.5

- Improving event handling in js client. Earlier, event listeners on client were executed before channel could handle the event and update the state. This has been fixed by handling event completely on client and channel level first before executing any of the listeners on client or channel.

## July 31, 2019 - 1.0.4

- Added error logs for errors in API calls

## July 23, 2019 - 1.0.3

- Support \$exists operator for queryChannels/queryUsers

## July 22, 2019 - 1.0.2

- Support hard delete messages for server side auth

## July 19, 2019 - 1.0.1

- Fixing broken types in ts declaration file : [264ee9a87d6591d39f20b99d1d87381532b9957b](https://github.com/GetStream/stream-chat-js/commit/264ee9a87d6591d39f20b99d1d87381532b9957b)

## July 18 2019 - 1.0.0

- This library is stable and used in production already, bump to 1.0.0

## July 18 2019 - 0.13.8

- Avoid memory leaks server-side when client is created many times

## July 11 2019 - 0.13.7

- Track client version with WS
- Add configurable logging
- Bugfix: reconnection and threads' replies are now handled correctly
- Bugfix: replies pagination now works with both ASC and DESC ordering

## June 27 2019 - 0.13.6

- Improve reconnection mechanism

## June 20th 2019 - 0.13.5

- Added populated `channel.data` when calling `channel.watch()`

## April 29th 2019 - 0.12.0

- Improved channel.unreadCount

## April 28th 2019 - 0.10.1

- Improved user presence support. If listening to user presence, channel.state.members and channel.state.watchers
  are now automatically updated with the user's online/offline presence.

## April 27th 2019 - 0.10.0

- add channel.countUnreadMentions
- improve client.disconnect
- add userID param to add reactions server-side

## April 24th 2019 - 0.9.1

- add babel runtime to dependencies

## April 24th 2019 - 0.9.0

- GDPR endpoints: deleteUser, exportUser and deactivateUser

## April 24th 2019 - 0.8.0

- markRead now supports sending a message_id to mark the channel read up to (and including) that specific message
- added markAllRead client method
- countUnread can be called without any parameters now client-side and it will default to current user's read state

## April 9th 2019 - 0.7.2

- queryChannels used to return the list of members twice, this has now been resolved. However if you were using the duplicate list of members in channel.members you'll want to update to Object.values(channel.state.members)

## April 2nd 2019 - 0.5.0

- event.own_user renamed to event.me
- user.status.changed renamed to user.presence.changed
- connectResponse.unread renamed to connectResponse.unread_count
- channelState.online renamed to channelState.watcher_count
