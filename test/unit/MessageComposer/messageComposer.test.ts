import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { chatLoggerSystem } from '../../../src/logger';
import {
  AbstractOfflineDB,
  Channel,
  ChannelConfig,
  ChannelStateResponseFields,
  ChannelConfigWithInfo,
  ChannelResponse,
  createAttachmentsCompositionMiddleware,
  DEFAULT_COMPOSER_CONFIG,
  LocalMessage,
  MessageComposerConfig,
  POLL_ONLY_COMPOSITION_MIDDLEWARE_ID,
  SharedLocation,
  StreamChat,
  Thread,
} from '../../../src';
import { DeepPartial } from '../../../src/types.utility';
import { CommandSearchSource } from '../../../src/messageComposer/middleware/textComposer/commands';
import { MessageComposer } from '../../../src/messageComposer/messageComposer';
import { DraftResponse, MessageResponse } from '../../../src/types';
import { MockOfflineDB } from '../offline-support/MockOfflineDB';
import { getCommandByName } from '../../../src/messageComposer/middleware/textComposer/commandUtils';
import { generateMsg } from '../test-utils/generateMessage';
import { stubServerConfig } from '../test-utils/stubServerConfig';
import { msToNs, nowNs } from '../../../src/utils/time';
import { convertDateToTimestamp } from '../test-utils/time';

const generateUuidV4Output = 'test-uuid';
// Mock dependencies
vi.mock('../../../src/utils', async (importOriginal) => ({
  ...(await importOriginal()),
  axiosParamsSerializer: vi.fn(),
  isFunction: vi.fn(),
  isString: vi.fn(),
  isObject: vi.fn(),
  isArray: vi.fn(),
  isDate: vi.fn(),
  isNumber: vi.fn(),
  debounce: vi.fn().mockImplementation((fn) => {
    fn.cancel = () => {};
    fn.flush = () => {};
    return fn;
  }),
  generateUUIDv4: vi.fn().mockReturnValue('test-uuid'),
  isLocalMessage: vi.fn().mockReturnValue(true),
  randomId: vi.fn().mockReturnValue('test-uuid'),
  throttle: vi.fn().mockImplementation((fn) => fn),
  getEnv: vi.fn(),
}));

const quotedMessage = {
  id: 'quoted-message-id',
  type: 'regular' as const,
  created_at: nowNs(),
  deleted_at: null,
  pinned_at: null,
  updated_at: nowNs(),
  status: 'received',
  text: 'Quoted message',
  user: { id: 'user-id', name: 'User Name' },
};

const user = { id: 'user-id', name: 'User Name' };

const getThread = (channel: Channel, client: StreamChat, threadId: string) =>
  new Thread({
    client,
    threadData: {
      parent_message_id: threadId,
      parent_message: {
        id: threadId,
        text: 'Test message',
        type: 'regular' as const,
        user,
        created_at: nowNs(),
        updated_at: nowNs(),
      },
      channel: {
        id: channel.id!,
        type: channel.type,
        cid: channel.cid,
        disabled: false,
        frozen: false,
      },
      title: 'Test Thread',
      created_at: nowNs(),
      updated_at: nowNs(),
      channel_cid: channel.cid,
      latest_replies: [],
      thread_participants: [],
      created_by_user_id: user.id,
    },
  });

const setup = ({
  composition,
  compositionContext,
  channelConfig,
  config,
}: {
  composition?: LocalMessage | DraftResponse | MessageResponse | undefined;
  compositionContext?: Channel | Thread | LocalMessage | undefined;
  channelConfig?: {
    polls?: boolean;
    shared_locations?: boolean;
  };
  config?: DeepPartial<MessageComposerConfig>;
} = {}) => {
  const mockClient = new StreamChat('test-api-key');
  mockClient.user = user;
  const channelType = 'messaging';
  const channelId = 'test-channel-id';
  if (channelConfig) {
    // Keyed by cid, not channel type — a channel's `config_overrides` make the effective config
    // per channel. See `Configs`.
    // @ts-expect-error incomplete channel config object
    mockClient.channelServerConfigs[`${channelType}:${channelId}`] = channelConfig;
  }
  // Create a proper Channel instance with only the necessary attributes mocked
  const mockChannel = mockClient.channelManager.ensure({
    type: channelType,
    id: channelId,
  });

  // Mock the getClient method
  vi.spyOn(mockChannel, 'getClient').mockReturnValue(mockClient);

  const messageComposer = new MessageComposer({
    client: mockClient,
    compositionContext: compositionContext || mockChannel,
    composition,
    config,
  });

  return { mockClient, mockChannel, messageComposer };
};

const offlineModeMessageComposerSetup = ({
  composition,
  compositionContext,
  config,
}: {
  composition?: LocalMessage | DraftResponse | MessageResponse | undefined;
  compositionContext?: Channel | Thread | LocalMessage | undefined;
  config?: DeepPartial<MessageComposerConfig>;
} = {}) => {
  const mockClient = new StreamChat('test-api-key');
  mockClient.user = user;
  mockClient.setOfflineDBApi(new MockOfflineDB({ client: mockClient }));
  vi.spyOn(mockClient.offlineDb!, 'initializeDB').mockResolvedValue(false);
  // Create a proper Channel instance with only the necessary attributes mocked
  const mockChannel = mockClient.channelManager.ensure({
    type: 'messaging',
    id: 'test-channel-id',
  });

  // Mock the getClient method
  vi.spyOn(mockChannel, 'getClient').mockReturnValue(mockClient);

  const messageComposer = new MessageComposer({
    client: mockClient,
    compositionContext: compositionContext || mockChannel,
    composition,
    config,
  });

  return { mockClient, mockChannel, messageComposer };
};

/**
 * Stubs the send request the way an integrator does — through the registered handler seam
 * (`configState.requestHandlers`), which is what `MessageOperations` consults. There is deliberately
 * no per-call override on `messageOperations.send`: it would win over whatever the host SDK
 * registered, so the SDK does not offer callers that footgun.
 */
const stubSendRequest = (
  channel: Channel,
  sendMessageRequest: NonNullable<ChannelConfig['requestHandlers']>['sendMessageRequest'],
) => channel.configState.partialNext({ requestHandlers: { sendMessageRequest } });

describe('MessageComposer', () => {
  afterEach(() => {
    chatLoggerSystem.restoreDefaults();
    vi.clearAllMocks();
  });

  describe('constructor', () => {
    it('should initialize with default values', () => {
      const { messageComposer, mockChannel } = setup();
      expect(messageComposer).toBeDefined();
      expect(messageComposer.channel).toBe(mockChannel);
      expect(messageComposer.config).toStrictEqual(DEFAULT_COMPOSER_CONFIG);
      expect(messageComposer.attachmentManager).toBeDefined();
      expect(messageComposer.linkPreviewsManager).toBeDefined();
      expect(messageComposer.textComposer).toBeDefined();
      expect(messageComposer.pollComposer).toBeDefined();
      expect(messageComposer.customDataManager).toBeDefined();
    });

    it('should initialize with custom config', () => {
      const customConfig: DeepPartial<MessageComposerConfig> = {
        attachments: {
          maxNumberOfFilesPerMessage: 1,
        },
        drafts: { enabled: true },
        linkPreviews: { debounceURLEnrichmentMs: 20 },
        location: { enabled: false },
        text: {
          maxLengthOnEdit: 1000,
          publishTypingEvents: false,
        },
      };

      const { messageComposer } = setup({ config: customConfig });

      expect(messageComposer.config).toStrictEqual({
        attachments: {
          acceptedFiles: DEFAULT_COMPOSER_CONFIG.attachments.acceptedFiles,
          customCdn: DEFAULT_COMPOSER_CONFIG.attachments.customCdn,
          enabled: DEFAULT_COMPOSER_CONFIG.attachments.enabled,
          fileUploadFilter: DEFAULT_COMPOSER_CONFIG.attachments.fileUploadFilter,
          maxNumberOfFilesPerMessage:
            customConfig.attachments!.maxNumberOfFilesPerMessage,
          pendingUploadsEnabled:
            DEFAULT_COMPOSER_CONFIG.attachments.pendingUploadsEnabled,
          trackUploadProgress: DEFAULT_COMPOSER_CONFIG.attachments.trackUploadProgress,
        },
        commands: DEFAULT_COMPOSER_CONFIG.commands,
        drafts: customConfig.drafts,
        linkPreviews: {
          debounceURLEnrichmentMs: customConfig.linkPreviews!.debounceURLEnrichmentMs,
          enabled: DEFAULT_COMPOSER_CONFIG.linkPreviews.enabled,
          findURLFn: DEFAULT_COMPOSER_CONFIG.linkPreviews.findURLFn,
        },
        location: {
          enabled: customConfig.location!.enabled,
          getDeviceId: DEFAULT_COMPOSER_CONFIG.location!.getDeviceId,
          minShareDurationMs: DEFAULT_COMPOSER_CONFIG.location!.minShareDurationMs,
        },
        polls: DEFAULT_COMPOSER_CONFIG.polls,
        retainCompositionOnSubmit: DEFAULT_COMPOSER_CONFIG.retainCompositionOnSubmit,
        text: {
          enabled: DEFAULT_COMPOSER_CONFIG.text.enabled,
          maxLengthOnEdit: customConfig.text!.maxLengthOnEdit,
          publishTypingEvents: customConfig.text!.publishTypingEvents,
        },
      });
    });

    it('should initialize with custom config overridden with back-end configuration', () => {
      [
        {
          customConfig: { location: { enabled: true } },
          channelConfig: { shared_locations: undefined },
          expectedResult: { location: { enabled: true } }, // default is true
        },
        {
          customConfig: { location: { enabled: true } },
          channelConfig: { shared_locations: false },
          expectedResult: { location: { enabled: false } },
        },
        {
          customConfig: { location: { enabled: true } },
          channelConfig: { shared_locations: true },
          expectedResult: { location: { enabled: true } },
        },
        {
          customConfig: { location: { enabled: undefined } },
          channelConfig: { shared_locations: undefined },
          expectedResult: { location: { enabled: true } }, // default is true
        },
        {
          customConfig: { location: { enabled: undefined } },
          channelConfig: { shared_locations: false },
          expectedResult: { location: { enabled: false } },
        },
        {
          customConfig: { location: { enabled: undefined } },
          channelConfig: { shared_locations: true },
          expectedResult: { location: { enabled: true } },
        },
        {
          customConfig: { location: { enabled: false } },
          channelConfig: { shared_locations: false },
          expectedResult: { location: { enabled: false } },
        },
        {
          customConfig: { location: { enabled: false } },
          channelConfig: { shared_locations: undefined },
          expectedResult: { location: { enabled: false } },
        },
        {
          customConfig: { location: { enabled: false } },
          channelConfig: { shared_locations: true },
          expectedResult: { location: { enabled: false } },
        },
      ].forEach(({ customConfig, channelConfig, expectedResult }) => {
        const { messageComposer } = setup({ channelConfig, config: customConfig });
        expect(messageComposer.config.location.enabled).toBe(
          expectedResult.location.enabled,
        );
      });
    });

    it.each([
      // `uploads` → `attachments.enabled` and `polls` → `polls.enabled` follow the same rule as
      // `shared_locations` above: both sides are gates, so the stricter one wins whichever side it is on
      // and an absent server flag leaves the request standing. Pinned per field rather than trusting the
      // shared merge, because the bug these mirror was a consumer reading the *server* flag directly and
      // therefore seeing only half the answer — the half that says yes.
      { channel: undefined, expected: true, requested: undefined },
      { channel: undefined, expected: false, requested: false },
      { channel: false, expected: false, requested: undefined },
      { channel: false, expected: false, requested: true },
      { channel: true, expected: true, requested: undefined },
      { channel: true, expected: false, requested: false },
      { channel: true, expected: true, requested: true },
    ])(
      'ANDs the server flag with the request: requested=$requested channel=$channel -> $expected',
      ({ channel, expected, requested }) => {
        const { messageComposer } = setup({
          channelConfig: { polls: channel, uploads: channel },
          config: { attachments: { enabled: requested }, polls: { enabled: requested } },
        });

        expect(messageComposer.config.attachments.enabled).toBe(expected);
        expect(messageComposer.config.polls.enabled).toBe(expected);
      },
    );

    describe('link previews follow the server, not a client double-gate', () => {
      // The default was `false`, which meant previews stayed off even where the channel type had
      // `url_enrichment` on — the client half vetoed a feature the server had granted. `true` means "no
      // opinion", so the server's answer decides, like every other server-gated feature.
      it.each([
        { expected: true, server: true },
        { expected: false, server: false },
      ])('server=$server -> $expected with no client opinion', ({ expected, server }) => {
        const { messageComposer } = setup({ channelConfig: { url_enrichment: server } });

        expect(messageComposer.config.linkPreviews.enabled).toBe(expected);
        expect(messageComposer.linkPreviewsManager.enabled).toBe(expected);
      });

      it('still lets the integrator switch them off against a permissive server', () => {
        const { messageComposer } = setup({
          channelConfig: { url_enrichment: true },
          config: { linkPreviews: { enabled: false } },
        });

        expect(messageComposer.config.linkPreviews.enabled).toBe(false);
      });
    });

    describe('storage outside Stream', () => {
      // `uploads` is a statement about Stream's upload endpoint. An integrator storing files elsewhere is
      // not using that endpoint, so requiring them to switch it on would make a Stream setting a
      // precondition for storage Stream has nothing to do with.
      const doUploadRequest = () => Promise.resolve({ file: 'https://cdn.example/f' });

      it('ignores the server uploads flag when customCdn is declared', () => {
        const { messageComposer } = setup({
          channelConfig: { uploads: false },
          config: { attachments: { customCdn: true, doUploadRequest } },
        });

        expect(messageComposer.config.attachments.enabled).toBe(true);
      });

      it('still applies the server uploads flag to a custom request without customCdn', () => {
        // The distinction the `customCdn` field exists for. A custom upload function says *how* files are
        // sent, not *where* — wrapping the request or proxying it through your own backend still ends at
        // Stream, and inferring otherwise waived Stream's rules for those integrators.
        const { messageComposer } = setup({
          channelConfig: { uploads: false },
          config: { attachments: { doUploadRequest } },
        });

        expect(messageComposer.config.attachments.enabled).toBe(false);
      });

      it('still lets the integrator turn attachments off themselves', () => {
        // The escape hatch removes the *server's* say, not the client's — otherwise declaring a custom
        // CDN would quietly make the feature unswitchable.
        const { messageComposer } = setup({
          channelConfig: { uploads: false },
          config: { attachments: { customCdn: true, enabled: false } },
        });

        expect(messageComposer.config.attachments.enabled).toBe(false);
      });

      it('picks up customCdn declared after construction', () => {
        // The condition is evaluated on every resolution rather than captured once.
        const { messageComposer } = setup({ channelConfig: { uploads: false } });
        expect(messageComposer.config.attachments.enabled).toBe(false);

        messageComposer.updateConfig({ attachments: { customCdn: true } });

        expect(messageComposer.config.attachments.enabled).toBe(true);
      });

      it('can be switched back to Stream storage', () => {
        // A boolean with a `false` default is reversible where an optional URL was not: the composer
        // retains its patches and the merge skips `undefined`, so a field whose "off" value *is*
        // `undefined` can never be turned off again. `false` is a real value, so this works.
        const { messageComposer } = setup({
          channelConfig: { uploads: false },
          config: { attachments: { customCdn: true } },
        });
        expect(messageComposer.config.attachments.enabled).toBe(true);

        messageComposer.updateConfig({ attachments: { customCdn: false } });

        expect(messageComposer.config.attachments.enabled).toBe(false);
      });
    });

    it('should initialize with message', () => {
      const message = {
        id: 'test-message-id',
        text: 'Hello world',
        attachments: [],
        mentioned_users: [],
      };

      const { messageComposer } = setup({ composition: message });

      expect(messageComposer.editedMessage).toBeDefined();
      expect(messageComposer.id).toBe('test-message-id');
    });

    it('should initialize with draft message', () => {
      const draftMessage: DraftResponse = {
        message: {
          id: 'test-draft-id',
          text: 'Draft message',
          attachments: [],
          mentioned_users: [],
        },
        channel_cid: 'test-channel-id',
        created_at: nowNs(),
      };

      const { messageComposer } = setup({ composition: draftMessage });

      expect(messageComposer.draftId).toBe(draftMessage.message.id);
      expect(messageComposer.id).not.toBe(draftMessage.message.id);
    });
  });

  describe('initStateFromChannelResponse', () => {
    let composer: MessageComposer;

    beforeEach(() => {
      composer = setup({
        config: { drafts: { enabled: true } },
      }).messageComposer;
      composer.state.partialNext({ draftId: 'draft-abc' });
      composer.client.setOfflineDBApi(new MockOfflineDB({ client: composer.client }));

      vi.spyOn(composer, 'initState').mockImplementation(vi.fn());
      vi.spyOn(composer, 'clear').mockImplementation(vi.fn());
    });

    it('does nothing if cids do not match', () => {
      const response = {
        channel: { cid: 'messaging:other' },
      } as unknown as ChannelStateResponseFields;

      composer.initStateFromChannelResponse(response);

      expect(composer.initState).not.toHaveBeenCalled();
      expect(composer.clear).not.toHaveBeenCalled();
      expect(composer.client.offlineDb!.deleteDraft).not.toHaveBeenCalled();
    });

    it('calls initState if response contains a draft', () => {
      const draft = { text: 'draft message' };

      const response = {
        channel: { cid: composer.channel.cid },
        draft,
      } as unknown as ChannelStateResponseFields;

      composer.initStateFromChannelResponse(response);

      expect(composer.initState).toHaveBeenCalledWith({ composition: draft });
      expect(composer.clear).not.toHaveBeenCalled();
      expect(composer.client.offlineDb!.deleteDraft).not.toHaveBeenCalled();
    });

    it('clears and deletes draft if no draft in response but draftId exists in state', () => {
      const response = {
        channel: { cid: composer.channel.cid },
      } as unknown as ChannelStateResponseFields;
      const executeQuerySafelySpy = vi
        .spyOn(composer.client.offlineDb!, 'executeQuerySafely')
        .mockImplementation(vi.fn());

      composer.initStateFromChannelResponse(response);

      expect(composer.initState).not.toHaveBeenCalled();
      expect(composer.clear).toHaveBeenCalled();
      expect(executeQuerySafelySpy).toHaveBeenCalledOnce();

      // simulate the db call
      const queryFn = executeQuerySafelySpy.mock.calls[0][0];
      const dbMock = { deleteDraft: vi.fn() } as unknown as AbstractOfflineDB;
      queryFn(dbMock);
      expect(dbMock.deleteDraft).toHaveBeenCalledWith({
        cid: response.channel.cid,
        parent_id: undefined,
      });
    });

    it('does nothing if no draft and no draftId in state', () => {
      composer.state.partialNext({ draftId: null });

      const response = {
        channel: { cid: composer.channel.cid },
      } as unknown as ChannelStateResponseFields;

      composer.initStateFromChannelResponse(response);

      expect(composer.initState).not.toHaveBeenCalled();
      expect(composer.clear).not.toHaveBeenCalled();
      expect(composer.client.offlineDb!.deleteDraft).not.toHaveBeenCalled();
    });
  });

  describe('static methods', () => {
    it('should evaluate context type', () => {
      const { mockChannel, mockClient } = setup();
      expect(MessageComposer.evaluateContextType(mockChannel)).toBe('channel');

      const mockThread = getThread(mockChannel, mockClient, 'test-thread-id');

      expect(MessageComposer.evaluateContextType(mockThread)).toBe('thread');

      const mockMessage = {
        id: 'test-message-id',
      };
      expect(MessageComposer.evaluateContextType(mockMessage as any)).toBe('message');
    });

    it('should construct tag', () => {
      const { mockChannel, mockClient } = setup();
      expect(MessageComposer.constructTag(mockChannel)).toBe('channel_test-channel-id');

      const mockThread = getThread(mockChannel, mockClient, 'test-thread-id');
      expect(MessageComposer.constructTag(mockThread as any)).toBe(
        'thread_test-thread-id',
      );

      const mockMessage = {
        cid: mockChannel.cid,
        id: 'test-message-id',
      };
      expect(MessageComposer.constructTag(mockMessage as any)).toBe(
        'message_test-message-id',
      );
    });

    it('should generate id', () => {
      expect(MessageComposer.generateId()).toBe(generateUuidV4Output);
    });
  });

  describe('getters', () => {
    it('should return the correct values from state', () => {
      const { messageComposer } = setup();
      expect(messageComposer.threadId).toBeNull();
      messageComposer.state.next({
        id: 'test-id',
        quotedMessage,
        pollId: 'test-poll-id',
        draftId: 'test-draft-id',
        showReplyInChannel: false,
        editedMessage: null,
      });

      expect(messageComposer.id).toBe('test-id');
      expect(messageComposer.quotedMessage).toEqual({
        id: 'quoted-message-id',
        type: 'regular',
        created_at: expect.any(Number),
        deleted_at: null,
        pinned_at: null,
        updated_at: expect.any(Number),
        status: 'received',
        text: 'Quoted message',
        user: { id: 'user-id', name: 'User Name' },
      });
      expect(messageComposer.pollId).toBe('test-poll-id');
      expect(messageComposer.draftId).toBe('test-draft-id');
    });

    it('should return the correct context type', () => {
      const { messageComposer } = setup();
      expect(messageComposer.contextType).toBe('channel');
    });

    it('should return the correct tag', () => {
      const { messageComposer } = setup();
      expect(messageComposer.tag).toBe('channel_test-channel-id');
    });

    it('should return the correct thread id', () => {
      const { mockChannel, mockClient } = setup();
      const mockThread = getThread(mockChannel, mockClient, 'test-thread-id');
      const { messageComposer: threadComposer } = setup({
        compositionContext: mockThread,
      });
      expect(threadComposer.threadId).toBe('test-thread-id');

      const mockMessage = {
        cid: mockChannel.cid,
        id: 'test-message-id',
        parent_id: 'test-parent-id',
      };
      const { messageComposer: messageComposer } = setup({
        compositionContext: mockMessage as any,
      });
      expect(messageComposer.threadId).toBe('test-parent-id');
    });

    it('resolves an edited reply to its thread when the thread is open but not listed', () => {
      const { mockChannel, mockClient } = setup();
      const thread = getThread(mockChannel, mockClient, 'test-parent-id');
      const editComposer = new MessageComposer({
        client: mockClient,
        compositionContext: {
          cid: mockChannel.cid,
          id: 'test-message-id',
          parent_id: 'test-parent-id',
        } as any,
      });

      expect(editComposer.defaultSubmitTarget).toBe(editComposer.channel);

      thread.activate();

      expect(mockClient.threads.paginator.getItem(thread.id)).toBeUndefined();
      expect(editComposer.defaultSubmitTarget).toBe(thread);
    });

    it('should return the correct client', () => {
      const { messageComposer, mockClient } = setup();
      expect(messageComposer.client).toBe(mockClient);
    });

    it('should return the correct last change', () => {
      const { messageComposer } = setup();
      messageComposer.editingAuditState.next({
        lastChange: {
          draftUpdate: 123456789,
          stateUpdate: 987654321,
        },
      });

      expect(messageComposer.lastChange).toEqual({
        draftUpdate: 123456789,
        stateUpdate: 987654321,
      });
    });

    it('should return the correct lastChangeOriginIsLocal', () => {
      const { messageComposer } = setup();
      messageComposer.editingAuditState.next({
        lastChange: {
          draftUpdate: 123456789,
          stateUpdate: new Date().getTime(),
        },
      });

      expect(messageComposer.lastChangeOriginIsLocal).toBe(true);
    });

    it('should return the correct hasSendableData', () => {
      const { messageComposer } = setup();

      messageComposer.textComposer.state.partialNext({
        text: '',
        mentionedUsers: [],
        mentions: [],
        selection: { start: 0, end: 0 },
      });
      expect(messageComposer.hasSendableData).toBe(false);

      messageComposer.textComposer.state.partialNext({
        text: 'Hello world',
      });
      expect(messageComposer.hasSendableData).toBe(true);
      messageComposer.textComposer.state.partialNext({
        text: '',
      });

      messageComposer.setQuotedMessage({
        id: 'id',
        type: 'regular',
        status: 'delivered',
        created_at: nowNs(),
        updated_at: nowNs(),
        deleted_at: null,
        pinned_at: null,
      });
      expect(messageComposer.hasSendableData).toBe(false);
      messageComposer.setQuotedMessage(null);

      messageComposer.attachmentManager.state.partialNext({
        attachments: [
          { type: 'x', localMetadata: { id: 'x,', uploadState: 'finished', file: {} } },
        ],
      });
      expect(messageComposer.hasSendableData).toBe(true);
      messageComposer.attachmentManager.state.partialNext({
        attachments: [
          { type: 'x', localMetadata: { id: 'x,', uploadState: 'finished', file: {} } },
          { type: 'x', localMetadata: { id: 'x,', uploadState: 'uploading', file: {} } },
        ],
      });
      expect(messageComposer.hasSendableData).toBe(false);
      messageComposer.attachmentManager.state.partialNext({
        attachments: [],
      });

      messageComposer.state.partialNext({ pollId: 'pollId' });
      expect(messageComposer.hasSendableData).toBe(true);
      messageComposer.state.partialNext({ pollId: null });

      messageComposer.updateConfig({ location: { enabled: true } });
      messageComposer.locationComposer.setData({ latitude: 1, longitude: 1 });
      expect(messageComposer.hasSendableData).toBe(true);
      messageComposer.locationComposer.initState();

      expect(messageComposer.hasSendableData).toBe(false);
    });

    it('counts an upload in flight as content once the config allows pending uploads', () => {
      const { messageComposer } = setup();

      messageComposer.attachmentManager.state.partialNext({
        attachments: [
          { type: 'x', localMetadata: { id: 'a1', uploadState: 'uploading', file: {} } },
        ],
      });

      // Default chain: an upload in flight disables the send button and Enter-to-submit.
      expect(messageComposer.allowsPendingUploads).toBe(false);
      expect(messageComposer.hasSendableData).toBe(false);

      messageComposer.updateConfig({ attachments: { pendingUploadsEnabled: true } });

      // The config is the whole switch - nothing else has to be told.
      expect(messageComposer.allowsPendingUploads).toBe(true);
      expect(messageComposer.hasSendableData).toBe(true);
    });

    it('counts a failed upload as content', () => {
      const { messageComposer } = setup();
      messageComposer.updateConfig({ attachments: { pendingUploadsEnabled: true } });

      messageComposer.attachmentManager.state.partialNext({
        attachments: [
          { type: 'x', localMetadata: { id: 'a1', uploadState: 'failed', file: {} } },
        ],
      });

      // It rides along on the optimistic message, where `settlePendingAttachmentUploads`
      // retries the upload.
      expect(messageComposer.hasSendableData).toBe(true);
    });

    it('still refuses an attachment the server blocked', () => {
      const { messageComposer } = setup();
      messageComposer.updateConfig({ attachments: { pendingUploadsEnabled: true } });

      messageComposer.attachmentManager.state.partialNext({
        attachments: [
          { type: 'x', localMetadata: { id: 'a2', uploadState: 'blocked', file: {} } },
        ],
      });

      // The upload configuration refused it outright, so no retry can settle it - a message
      // whose only attachment is blocked must not look sendable.
      expect(messageComposer.hasSendableData).toBe(false);
    });

    it('goes back to the default rule when the config is turned off', () => {
      const { messageComposer } = setup();
      messageComposer.updateConfig({ attachments: { pendingUploadsEnabled: true } });
      messageComposer.attachmentManager.state.partialNext({
        attachments: [
          { type: 'x', localMetadata: { id: 'a1', uploadState: 'uploading', file: {} } },
        ],
      });
      expect(messageComposer.hasSendableData).toBe(true);

      messageComposer.updateConfig({ attachments: { pendingUploadsEnabled: false } });

      expect(messageComposer.allowsPendingUploads).toBe(false);
      expect(messageComposer.hasSendableData).toBe(false);
    });

    it('should account for command sendability in hasSendableData', () => {
      const validator = vi.fn(({ command, mentionedUsersInText }) =>
        mentionedUsersInText.length > 0
          ? undefined
          : { command, ready: false as const, reason: 'missing_user' as const },
      );
      const { messageComposer } = setup({
        config: {
          commands: {
            sendValidator: validator,
          },
        },
      });

      stubServerConfig(messageComposer.channel, {
        commands: [{ name: 'ban', description: 'Ban a user' }],
      });

      messageComposer.textComposer.state.partialNext({
        command: { description: 'Ban a user', name: 'ban' },
        mentionedUsers: [],
        selection: { start: 4, end: 4 },
        text: '/ban',
      });
      expect(messageComposer.hasSendableData).toBe(false);

      messageComposer.textComposer.state.partialNext({
        command: { description: 'Ban a user', name: 'ban' },
        mentionedUsers: [{ id: 'target-user', name: 'Target User' }],
        selection: { start: 16, end: 16 },
        text: '/ban @target-user',
      });
      expect(messageComposer.hasSendableData).toBe(true);
      expect(validator).toHaveBeenLastCalledWith(
        expect.objectContaining({
          command: expect.objectContaining({ name: 'ban' }),
          commandArgsText: '@target-user',
          mentionedUsersInText: [{ id: 'target-user', name: 'Target User' }],
          rawText: '/ban @target-user',
        }),
      );
    });

    it('should apply the default ban command validator', () => {
      const { messageComposer } = setup();

      stubServerConfig(messageComposer.channel, {
        commands: [{ name: 'ban', description: 'Ban a user' }],
      });

      messageComposer.textComposer.state.partialNext({
        command: { description: 'Ban a user', name: 'ban' },
        mentionedUsers: [{ id: 'target-user', name: 'Target User' }],
        selection: { start: 16, end: 16 },
        text: '/ban @target-user',
      });
      expect(messageComposer.hasSendableData).toBe(false);

      messageComposer.textComposer.state.partialNext({
        command: { description: 'Ban a user', name: 'ban' },
        mentionedUsers: [{ id: 'target-user', name: 'Target User' }],
        selection: { start: 23, end: 23 },
        text: '/ban @target-user rude',
      });
      expect(messageComposer.hasSendableData).toBe(true);
    });

    it('should require mentions for default moderation target commands', () => {
      const { messageComposer } = setup();

      stubServerConfig(messageComposer.channel, {
        commands: [
          { name: 'mute', description: 'Mute a user' },
          { name: 'unmute', description: 'Unmute a user' },
          { name: 'unban', description: 'Unban a user' },
        ],
      });

      for (const commandName of ['mute', 'unmute', 'unban'] as const) {
        messageComposer.textComposer.state.partialNext({
          command: { description: `${commandName} a user`, name: commandName },
          mentionedUsers: [],
          selection: { start: commandName.length + 1, end: commandName.length + 1 },
          text: `/${commandName}`,
        });
        expect(messageComposer.hasSendableData).toBe(false);

        messageComposer.textComposer.state.partialNext({
          command: { description: `${commandName} a user`, name: commandName },
          mentionedUsers: [{ id: 'target-user', name: 'Target User' }],
          selection: { start: commandName.length + 14, end: commandName.length + 14 },
          text: `/${commandName} @target-user`,
        });
        expect(messageComposer.hasSendableData).toBe(true);
      }
    });

    it('should return the correct compositionIsEmpty', () => {
      const { messageComposer } = setup();

      messageComposer.textComposer.state.partialNext({
        text: '',
        mentionedUsers: [],
        mentions: [],
        selection: { start: 0, end: 0 },
      });
      expect(messageComposer.compositionIsEmpty).toBe(true);

      messageComposer.textComposer.state.partialNext({
        text: 'Hello world',
      });
      expect(messageComposer.compositionIsEmpty).toBe(false);
      messageComposer.textComposer.state.partialNext({
        text: '',
      });

      messageComposer.setQuotedMessage({
        id: 'id',
        type: 'regular',
        status: 'delivered',
        created_at: nowNs(),
        updated_at: nowNs(),
        deleted_at: null,
        pinned_at: null,
      });
      expect(messageComposer.compositionIsEmpty).toBe(false);
      messageComposer.setQuotedMessage(null);

      messageComposer.attachmentManager.state.partialNext({
        attachments: [
          { type: 'x', localMetadata: { id: 'x,', uploadState: 'finished', file: {} } },
        ],
      });
      expect(messageComposer.compositionIsEmpty).toBe(false);
      messageComposer.attachmentManager.state.partialNext({
        attachments: [],
      });

      messageComposer.state.partialNext({ pollId: 'pollId' });
      expect(messageComposer.compositionIsEmpty).toBe(false);
      messageComposer.state.partialNext({ pollId: null });

      messageComposer.updateConfig({ location: { enabled: true } });
      messageComposer.locationComposer.setData({ latitude: 1, longitude: 1 });
      expect(messageComposer.compositionIsEmpty).toBe(false);
      messageComposer.locationComposer.initState();

      expect(messageComposer.compositionIsEmpty).toBe(true);
    });

    describe('contentIsEmpty', () => {
      it('is true when text, attachments, poll, and location are empty', () => {
        const { messageComposer } = setup();
        messageComposer.textComposer.state.partialNext({
          text: '',
          mentionedUsers: [],
          mentions: [],
          selection: { start: 0, end: 0 },
        });
        expect(messageComposer.contentIsEmpty).toBe(true);
      });

      it('is false when text, attachments, poll, or valid location is set', () => {
        const { messageComposer } = setup();
        messageComposer.textComposer.state.partialNext({
          text: '',
          mentionedUsers: [],
          mentions: [],
          selection: { start: 0, end: 0 },
        });

        messageComposer.textComposer.state.partialNext({ text: 'hi' });
        expect(messageComposer.contentIsEmpty).toBe(false);
        messageComposer.textComposer.state.partialNext({ text: '' });

        messageComposer.attachmentManager.state.partialNext({
          attachments: [
            { type: 'x', localMetadata: { id: 'x', uploadState: 'finished', file: {} } },
          ],
        });
        expect(messageComposer.contentIsEmpty).toBe(false);
        messageComposer.attachmentManager.state.partialNext({ attachments: [] });

        messageComposer.state.partialNext({ pollId: 'poll-id' });
        expect(messageComposer.contentIsEmpty).toBe(false);
        messageComposer.state.partialNext({ pollId: null });

        messageComposer.updateConfig({ location: { enabled: true } });
        messageComposer.locationComposer.setData({ latitude: 1, longitude: 1 });
        expect(messageComposer.contentIsEmpty).toBe(false);
      });

      it('is unaffected by quoted message (unlike compositionIsEmpty)', () => {
        const { messageComposer } = setup();
        messageComposer.textComposer.state.partialNext({
          text: '',
          mentionedUsers: [],
          mentions: [],
          selection: { start: 0, end: 0 },
        });
        messageComposer.setQuotedMessage({
          id: 'id',
          type: 'regular',
          status: 'delivered',
          created_at: nowNs(),
          updated_at: nowNs(),
          deleted_at: null,
          pinned_at: null,
        });
        expect(messageComposer.contentIsEmpty).toBe(true);
        expect(messageComposer.compositionIsEmpty).toBe(false);
      });
    });
  });

  describe('offlineDB enabled', () => {
    it('hasSendableData should return true if the composition is not empty', () => {
      const { messageComposer } = offlineModeMessageComposerSetup({
        composition: {
          id: 'test-message-id',
          type: 'regular',
          text: 'Hello',
        },
      });

      expect(messageComposer.hasSendableData).toBe(true);
    });

    it('hasSendableData should return false if the composition is empty', () => {
      const { messageComposer } = offlineModeMessageComposerSetup();

      expect(messageComposer.hasSendableData).toBe(false);
    });
  });

  describe('methods', () => {
    it('should initialize state', () => {
      const { messageComposer } = setup();
      messageComposer.initState();
      expect(messageComposer.state.getLatestValue()).toEqual({
        collectionRefs: [],
        id: generateUuidV4Output,
        pollId: null,
        quotedMessage: null,
        draftId: null,
        showReplyInChannel: false,
        editedMessage: null,
        editedScheduledMessage: null,
      });
    });

    it('should initialize state with composition', () => {
      const { messageComposer } = setup();
      const message = {
        id: 'test-message-id',
        text: 'Hello world',
        attachments: [],
        mentioned_users: [],
      };

      messageComposer.initState({ composition: message });
      expect(messageComposer.state.getLatestValue()).toEqual({
        collectionRefs: [],
        id: 'test-message-id',
        pollId: null,
        quotedMessage: null,
        draftId: null,
        showReplyInChannel: false,
        editedMessage: expect.objectContaining({
          id: 'test-message-id',
          text: 'Hello world',
        }),
        editedScheduledMessage: null,
      });
    });

    describe('restoring "Also send in channel" from a draft', () => {
      const draftWith = (
        message: Partial<DraftResponse['message']>,
        parent_id?: string,
      ): DraftResponse => ({
        channel_cid: 'messaging:test-channel-id',
        created_at: nowNs(),
        message: {
          attachments: [],
          custom: {},
          id: 'draft-id',
          text: 'draft',
          ...message,
        },
        parent_id,
      });

      it.each([
        { expected: true, saved: true },
        { expected: false, saved: false },
        { expected: false, saved: undefined },
      ])('restores $saved as $expected in a thread', ({ expected, saved }) => {
        const { messageComposer } = setup();
        messageComposer.toggleShowReplyInChannel();

        messageComposer.initState({
          composition: draftWith({ show_in_channel: saved }, 'parent-id'),
        });

        expect(messageComposer.showReplyInChannel).toBe(expected);
      });

      it('restores false when an older thread draft has no such field', () => {
        const { messageComposer } = setup();

        messageComposer.initState({ composition: draftWith({}, 'parent-id') });

        expect(messageComposer.showReplyInChannel).toBe(false);
      });

      it('does not restore it from a channel draft', () => {
        const { messageComposer } = setup();

        messageComposer.initState({ composition: draftWith({ show_in_channel: true }) });

        expect(messageComposer.showReplyInChannel).toBe(false);
      });

      it('does not restore it for an edited reply', () => {
        const { messageComposer } = setup();

        messageComposer.initState({
          composition: generateMsg({ parent_id: 'parent-id', show_in_channel: true }),
        });

        expect(messageComposer.showReplyInChannel).toBe(false);
      });

      it('saves the restored value again with the thread draft', async () => {
        const { mockChannel, mockClient } = setup();
        const thread = getThread(mockChannel, mockClient, 'parent-id');
        const { messageComposer } = setup({
          compositionContext: thread,
          config: { drafts: { enabled: true } },
        });
        messageComposer.registerSubscriptions();
        messageComposer.initState({
          composition: draftWith({ show_in_channel: true }, 'parent-id'),
        });

        const composition = await messageComposer.composeDraft();

        expect(composition?.draft.show_in_channel).toBe(true);
      });
    });

    it('should initialize editing audit state', () => {
      const { messageComposer } = setup();

      messageComposer.initEditingAuditState();

      const result = messageComposer.editingAuditState.getLatestValue();
      expect(result).toEqual({
        lastChange: {
          draftUpdate: null,
          stateUpdate: expect.any(Number),
        },
      });
    });

    it('should return command disabled reasons', () => {
      const { messageComposer } = setup();

      expect(messageComposer.getCommandDisabledReason({ name: 'ban' })).toBeUndefined();

      messageComposer.state.partialNext({
        editedMessage: {
          id: 'edited-message-id',
          text: 'edited message',
          type: 'regular',
        } as LocalMessage,
      });
      expect(messageComposer.getCommandDisabledReason({ name: 'ban' })).toBe('editing');
      expect(messageComposer.isCommandDisabled({ name: 'ban' })).toBe(true);

      messageComposer.state.partialNext({
        editedMessage: null,
        quotedMessage,
      });
      expect(
        messageComposer.getCommandDisabledReason({
          name: 'ban',
          set: 'moderation_set',
        }),
      ).toBe('quoted_message');
      expect(messageComposer.getCommandDisabledReason({ name: 'giphy' })).toBeUndefined();
    });

    it('should return command sendability for current raw commands', () => {
      const validator = vi.fn(({ command, commandArgsText }) =>
        commandArgsText.length > 0
          ? undefined
          : {
              command,
              metadata: { expected: 'args' },
              ready: false as const,
              reason: 'missing_args',
            },
      );
      const { messageComposer } = setup({
        config: {
          commands: {
            sendValidator: validator,
          },
        },
      });

      stubServerConfig(messageComposer.channel, {
        commands: [{ name: 'custom', description: 'Custom command' }],
      });
      const customCommand = { description: 'Custom command', name: 'custom' };

      expect(
        messageComposer.validateCommandSendability(customCommand, '/custom'),
      ).toEqual({
        command: customCommand,
        metadata: { expected: 'args' },
        ready: false,
        reason: 'missing_args',
      });
    });

    it('should allow overriding default command validators via config', () => {
      const validator = vi.fn(({ command, mentionedUsersInText }) =>
        mentionedUsersInText.length > 0
          ? { command, ready: true as const }
          : { command, ready: false as const, reason: 'missing_user' as const },
      );
      const { messageComposer } = setup({
        config: {
          commands: {
            sendValidator: validator,
          },
        },
      });

      stubServerConfig(messageComposer.channel, {
        commands: [{ name: 'ban', description: 'Ban a user' }],
      });
      messageComposer.textComposer.state.partialNext({
        command: { description: 'Ban a user', name: 'ban' },
        mentionedUsers: [{ id: 'target-user', name: 'Target User' }],
        selection: { start: 16, end: 16 },
        text: '/ban @target-user',
      });

      expect(
        messageComposer.validateCommandSendability(
          messageComposer.textComposer.command!,
          '/ban @target-user',
        ),
      ).toEqual({
        command: messageComposer.textComposer.command!,
        ready: true,
      });
      expect(validator).toHaveBeenCalledWith(
        expect.objectContaining({
          command: expect.objectContaining({ name: 'ban' }),
          commandArgsText: '@target-user',
          rawText: '/ban @target-user',
        }),
      );
    });

    it('should resolve raw commands from the registered command source', () => {
      const validator = vi.fn(({ command, commandArgsText }) =>
        commandArgsText.length > 0
          ? undefined
          : { command, ready: false as const, reason: 'missing_args' as const },
      );
      const { messageComposer } = setup({
        config: {
          commands: {
            sendValidator: validator,
          },
        },
      });
      const customSearchSource = new CommandSearchSource(messageComposer.channel);
      vi.spyOn(customSearchSource, 'query').mockReturnValue({
        items: [{ description: 'Custom command', id: 'custom', name: 'custom' }],
        next: null,
      });
      const customCommand = getCommandByName(customSearchSource, 'custom');

      expect(customCommand).toEqual(expect.objectContaining({ name: 'custom' }));
      expect(
        messageComposer.validateCommandSendability(customCommand!, '/custom'),
      ).toEqual({
        command: customCommand!,
        ready: false,
        reason: 'missing_args',
      });
    });

    it('should register subscriptions', () => {
      const { messageComposer } = setup();
      const unsubscribeFunctions = messageComposer[
        'unsubscribeFunctions'
      ] as unknown as Set<() => void>;

      messageComposer.registerSubscriptions();

      expect(unsubscribeFunctions.size).toBeGreaterThan(0);
    });

    it('should unregister subscriptions', () => {
      const { messageComposer } = setup();
      const unsubscribeFunctions = messageComposer[
        'unsubscribeFunctions'
      ] as unknown as Set<() => void>;
      const unsubscribeFn = vi.fn();
      unsubscribeFunctions.add(unsubscribeFn);

      messageComposer.unregisterSubscriptions();

      expect(unsubscribeFn).toHaveBeenCalled();
      expect(unsubscribeFunctions.size).toBe(0);
    });

    it('should unregister subscriptions only if refCount drops to 1', () => {
      const { messageComposer } = setup();

      const spy = vi.spyOn(messageComposer, 'incrementRefCount');

      const unsub1 = messageComposer.registerSubscriptions();
      const unsub2 = messageComposer.registerSubscriptions();

      expect(spy).toHaveBeenCalledTimes(2);
      const lastResult = spy.mock.results.at(-1);

      expect(lastResult?.value).toEqual(2);

      unsub1();

      expect(messageComposer.hasSubscriptions).toBe(true);

      unsub2();

      expect(messageComposer.hasSubscriptions).toBe(false);
    });

    it('should register draft subscriptions only once if done through registerSubscriptions', () => {
      const { messageComposer } = setup({
        config: { drafts: { enabled: true } },
      });

      const draftEventSubscriptionsSpy = vi.spyOn(
        messageComposer,
        'registerDraftEventSubscriptions',
      );

      messageComposer.registerSubscriptions();
      messageComposer.registerSubscriptions();

      expect(draftEventSubscriptionsSpy).toHaveBeenCalledOnce();
    });

    it('should allow multiple registrations of draft ws events if done through registerDraftEventSubscriptions', () => {
      const { messageComposer } = setup({
        config: { drafts: { enabled: true } },
      });

      const subscribeDraftUpdatedSpy = vi
        // @ts-expect-error - we are testing private properties
        .spyOn(messageComposer, 'subscribeDraftUpdated');
      const subscribeDraftDeletedSpy = vi
        // @ts-expect-error - we are testing private properties
        .spyOn(messageComposer, 'subscribeDraftDeleted');

      messageComposer.registerSubscriptions();

      expect(subscribeDraftUpdatedSpy).toHaveBeenCalledOnce();
      expect(subscribeDraftDeletedSpy).toHaveBeenCalledOnce();

      subscribeDraftUpdatedSpy.mockClear();
      subscribeDraftDeletedSpy.mockClear();

      messageComposer.registerDraftEventSubscriptions();

      expect(subscribeDraftUpdatedSpy).toHaveBeenCalledOnce();
      expect(subscribeDraftDeletedSpy).toHaveBeenCalledOnce();
    });

    it('should set quoted message', () => {
      const { messageComposer } = setup();
      const quotedMessage = {
        id: 'quoted-message-id',
        type: 'regular',
        text: 'Quoted message',
        attachments: [],
        mentioned_users: [],
      };

      messageComposer.setQuotedMessage(quotedMessage);
      expect(messageComposer.state.getLatestValue().quotedMessage).toEqual(quotedMessage);
    });

    it('should toggle showReplyInChannel value with toggleShowReplyInChannel', () => {
      const { messageComposer } = setup();

      messageComposer.toggleShowReplyInChannel();
      expect(messageComposer.state.getLatestValue().showReplyInChannel).toBe(true);
      messageComposer.toggleShowReplyInChannel();
      expect(messageComposer.state.getLatestValue().showReplyInChannel).toBe(false);
    });

    it('should clear state', () => {
      const { messageComposer } = setup();
      const spyAttachmentManager = vi.spyOn(
        messageComposer.attachmentManager,
        'initState',
      );
      const spyLinkPreviewsManager = vi.spyOn(
        messageComposer.linkPreviewsManager,
        'initState',
      );
      const spyTextComposer = vi.spyOn(messageComposer.textComposer, 'initState');
      const spyPollComposer = vi.spyOn(messageComposer.pollComposer, 'initState');
      const spyLocationComposer = vi.spyOn(messageComposer.locationComposer, 'initState');
      const spyCustomDataManager = vi.spyOn(
        messageComposer.customDataManager,
        'initState',
      );
      const spyInitState = vi.spyOn(messageComposer, 'initState');

      messageComposer.clear();

      expect(spyAttachmentManager).toHaveBeenCalled();
      expect(spyLinkPreviewsManager).toHaveBeenCalled();
      expect(spyTextComposer).toHaveBeenCalled();
      expect(spyPollComposer).toHaveBeenCalled();
      expect(spyCustomDataManager).toHaveBeenCalled();
      expect(spyInitState).toHaveBeenCalled();
      expect(spyLocationComposer).toHaveBeenCalled();
      expect(messageComposer.quotedMessage).to.be.null;
    });

    it('should restore state from edited message if available', () => {
      const editedMessage = {
        id: 'edited-message-id',
        type: 'regular',
        text: 'Edited message',
        poll_id: 'test-poll-id',
        attachments: [],
        mentioned_users: [],
      };
      const { messageComposer } = setup({ composition: editedMessage });
      messageComposer.state.partialNext({
        id: 'edited-message-id',
        pollId: null,
        draftId: null,
      });
      messageComposer.restore();

      expect(messageComposer.state.getLatestValue()).toEqual({
        collectionRefs: [],
        id: 'edited-message-id',
        pollId: 'test-poll-id',
        quotedMessage: null,
        draftId: null,
        showReplyInChannel: false,
        editedMessage: expect.objectContaining({
          id: 'edited-message-id',
          poll_id: 'test-poll-id',
        }),
        editedScheduledMessage: null,
      });
    });

    it('setEditedMessage should set edited message baseline in state', () => {
      const { messageComposer } = setup();
      expect(messageComposer.editedMessage).toBeUndefined();
      expect(messageComposer.state.getLatestValue().editedMessage).toBeNull();

      const baseline: LocalMessage = {
        id: 'edited-message-id',
        type: 'regular',
        created_at: nowNs(),
        deleted_at: null,
        pinned_at: null,
        status: 'received',
        updated_at: nowNs(),
      };

      messageComposer.setEditedMessage(baseline);

      expect(messageComposer.editedMessage?.id).toBe('edited-message-id');
      expect(messageComposer.state.getLatestValue().editedMessage?.id).toBe(
        'edited-message-id',
      );
    });

    it('setEditedMessage should try to clear command when editing starts', () => {
      const { messageComposer } = setup();
      const clearCommandSpy = vi.spyOn(messageComposer.textComposer, 'clearCommand');
      const baseline: LocalMessage = {
        id: 'edited-message-id',
        type: 'regular',
        created_at: nowNs(),
        deleted_at: null,
        pinned_at: null,
        status: 'received',
        updated_at: nowNs(),
      };

      messageComposer.setEditedMessage(baseline);

      expect(clearCommandSpy).toHaveBeenCalledTimes(1);
    });

    it('setEditedMessage should clear edited message baseline when set to null', () => {
      const { messageComposer } = setup({
        composition: {
          id: 'edited-message-id',
          type: 'regular',
          text: 'Edited message',
          attachments: [],
          mentioned_users: [],
        },
      });

      expect(messageComposer.editedMessage).toBeDefined();
      expect(messageComposer.state.getLatestValue().editedMessage).toBeDefined();

      messageComposer.setEditedMessage(null);

      expect(messageComposer.editedMessage).toBeUndefined();
      expect(messageComposer.state.getLatestValue().editedMessage).toBeNull();
    });

    it('should clear state if no edited message available', () => {
      const { messageComposer } = setup();
      const spyClear = vi.spyOn(messageComposer, 'clear');

      messageComposer.restore();

      expect(spyClear).toHaveBeenCalled();
    });

    it('composes custom message data under custom', async () => {
      const { messageComposer } = setup();
      messageComposer.textComposer.setText('Test message');
      const data = { priority: 'high' };
      messageComposer.customDataManager.setMessageData(data);

      const result = await messageComposer.compose();

      expect(result?.message.custom).toEqual({ priority: 'high' });
      expect(result?.localMessage.custom).toEqual({ priority: 'high' });
      expect(result?.message).not.toHaveProperty('priority');
    });

    describe('custom message data of a draft or an edited message', () => {
      const draftWithCustomData: DraftResponse = {
        channel_cid: 'messaging:test-channel-id',
        message: {
          id: 'draft-message-id',
          text: 'Draft text',
          custom: { priority: 'high' },
        },
        created_at: nowNs(),
      };

      const editedMessageWithCustomData: LocalMessage = {
        id: 'edited-message-id',
        type: 'regular',
        text: 'Edited message',
        attachments: [],
        mentioned_users: [],
        custom: { priority: 'high', reviewed: true },
        created_at: nowNs(),
        deleted_at: null,
        pinned_at: null,
        status: 'received',
        updated_at: nowNs(),
      };

      it('restores the custom data of the draft the composer starts from', async () => {
        const { messageComposer } = setup({ composition: draftWithCustomData });

        expect(messageComposer.customDataManager.customMessageData).toEqual({
          priority: 'high',
        });
        // The draft validation middleware discards a draft without a local change, which the
        // composer's subscriptions record.
        messageComposer.registerSubscriptions();
        messageComposer.textComposer.setText('Changed draft text');
        const composed = await messageComposer.composeDraft();
        messageComposer.unregisterSubscriptions();
        expect(composed?.draft.custom).toEqual({ priority: 'high' });
      });

      it('restores the custom data of a draft loaded into the composer', () => {
        const { messageComposer } = setup();
        messageComposer.customDataManager.setMessageData({ stale: true });

        messageComposer.initState({ composition: draftWithCustomData });

        expect(messageComposer.customDataManager.customMessageData).toEqual({
          priority: 'high',
        });
      });

      it('restores the custom data of the edited message', () => {
        const { messageComposer } = setup({ composition: editedMessageWithCustomData });

        expect(messageComposer.customDataManager.customMessageData).toEqual({
          priority: 'high',
          reviewed: true,
        });
      });

      it('composes the restored custom data of the edited message with the composer data', async () => {
        const { messageComposer } = setup({ composition: editedMessageWithCustomData });
        messageComposer.customDataManager.setMessageData({ priority: 'low' });

        const result = await messageComposer.compose();

        expect(result?.message.custom).toEqual({ priority: 'low', reviewed: true });
        expect(result?.localMessage.custom).toEqual({ priority: 'low', reviewed: true });
      });

      it('lets an edit remove a custom field of the edited message', async () => {
        const { messageComposer } = setup({ composition: editedMessageWithCustomData });
        messageComposer.customDataManager.state.partialNext({
          message: { reviewed: true },
        });

        const result = await messageComposer.compose();

        expect(result?.message.custom).toEqual({ reviewed: true });
        expect(result?.localMessage.custom).toEqual({ reviewed: true });
      });

      it('lets an edit remove every custom field of the edited message', async () => {
        const { messageComposer } = setup({ composition: editedMessageWithCustomData });
        // The `message` field holds the custom data sent in the message's `custom`.
        messageComposer.customDataManager.state.partialNext({ message: {} });

        const result = await messageComposer.compose();

        expect(result?.message.custom).toEqual({});
        expect(result?.localMessage.custom).toEqual({});
        expect(result?.message.text).toBe('Edited message');
      });

      it('sends no custom data with an edit of a message that has none', async () => {
        const { messageComposer } = setup({
          composition: { ...editedMessageWithCustomData, custom: undefined },
        });

        const result = await messageComposer.compose();

        expect(result?.message.custom).toBeUndefined();
        expect(result?.localMessage.custom).toBeUndefined();
      });

      it('sends no custom data with a new message that has none', async () => {
        const { messageComposer } = setup();
        messageComposer.textComposer.setText('Test message');

        const result = await messageComposer.compose();

        expect(result?.message).not.toHaveProperty('custom');
        expect(result?.localMessage).not.toHaveProperty('custom');
      });
    });

    it('should compose message', async () => {
      const { messageComposer } = setup();
      messageComposer.textComposer.setText('Test message');

      const result = await messageComposer.compose();

      expect(result).toMatchObject({
        localMessage: {
          attachments: [],
          cid: 'messaging:test-channel-id',
          created_at: expect.any(Number),
          deleted_at: undefined,
          error: undefined,
          id: 'test-uuid',
          mentioned_channel: false,
          mentioned_group_ids: [],
          mentioned_here: false,
          mentioned_roles: [],
          mentioned_users: [],
          parent_id: undefined,
          pinned_at: undefined,
          quoted_message: undefined,
          reaction_groups: undefined,
          status: 'sending',
          text: 'Test message',
          type: 'regular',
          updated_at: expect.any(Number),
          user: {
            id: 'user-id',
            name: 'User Name',
          },
          user_id: 'user-id',
        },
        message: {
          id: 'test-uuid',
          mentioned_channel: false,
          mentioned_group_ids: [],
          mentioned_here: false,
          mentioned_roles: [],
          mentioned_users: [],
          parent_id: undefined,
          text: 'Test message',
          type: 'regular',
        },
        sendOptions: {},
      });
    });

    it('should compose edited message', async () => {
      const date = new Date();
      const { messageComposer } = setup({
        composition: {
          attachments: [{ type: 'file', custom: {} }],
          created_at: date,
          deleted_at: undefined,
          id: 'test-uuid',
          mentioned_users: [],
          pinned: true,
          pinned_at: date,
          // reaction_counts has to be available to infer reaction_groups
          reaction_counts: {
            like: 1,
          },
          // reaction_groups: { like: { count: 1, sum_scores: 1 } },
          // reaction_scores has to be available to infer reaction_groups
          reaction_scores: {
            like: 1,
          },
          status: 'received',
          text: 'Test message',
          type: 'regular',
          updated_at: date,
          user: {
            id: 'user-id',
            name: 'User Name',
          },
          user_id: 'user-id',
        },
      });

      const result = await messageComposer.compose();

      expect(result).toMatchObject({
        localMessage: {
          attachments: [{ type: 'file', custom: {} }],
          cid: 'messaging:test-channel-id',
          created_at: date,
          deleted_at: undefined,
          error: undefined,
          id: 'test-uuid',
          mentioned_channel: false,
          mentioned_group_ids: [],
          mentioned_here: false,
          mentioned_roles: [],
          mentioned_users: [],
          parent_id: undefined,
          pinned: true,
          pinned_at: date,
          quoted_message: undefined,
          reaction_counts: {
            like: 1,
          },
          reaction_groups: { like: { count: 1, sum_scores: 1 } },
          reaction_scores: {
            like: 1,
          },
          status: 'received',
          text: 'Test message',
          type: 'regular',
          updated_at: date,
          user: {
            id: 'user-id',
            name: 'User Name',
          },
          user_id: 'user-id',
        },
        message: {
          attachments: [
            {
              type: 'file',
            },
          ],
          id: 'test-uuid',
          mentioned_channel: false,
          mentioned_group_ids: [],
          mentioned_here: false,
          mentioned_roles: [],
          mentioned_users: [],
          parent_id: undefined,
          pinned: true,
          reaction_groups: {
            like: {
              count: 1,
              sum_scores: 1,
            },
          },
          text: 'Test message',
          type: 'regular',
          user_id: 'user-id',
        },
        sendOptions: {},
      });
      // Client-only fields stay on `localMessage`; sent, the server would store them as custom data.
      expect(result?.message).not.toHaveProperty('status');
      expect(result?.message).not.toHaveProperty('reaction_scores');
    });

    describe('with pending attachment uploads', () => {
      // The whole composition chain, not one middleware in isolation. Each attachment
      // middleware was covered on its own, which is exactly why one middleware overwriting
      // another's output went unnoticed: `createLinkPreviewsCompositionMiddleware` runs
      // straight after the attachments middleware and used to rebuild `localMessage.attachments`
      // from the wire payload, deleting every upload that had not resolved yet.
      const resolvedUpload = {
        type: 'image',
        image_url: 'https://example.com/done.jpg',
        localMetadata: {
          id: 'done',
          file: new File([], 'done.jpg', { type: 'image/jpeg' }),
          uploadState: 'finished',
        },
      };
      const pendingUpload = {
        type: 'image',
        localMetadata: {
          id: 'in-flight',
          file: new File([], 'in-flight.jpg', { type: 'image/jpeg' }),
          previewUri: 'blob:in-flight',
          uploadState: 'uploading',
        },
      };
      const failedUpload = {
        type: 'image',
        localMetadata: {
          id: 'broken',
          file: new File([], 'broken.jpg', { type: 'image/jpeg' }),
          previewUri: 'blob:broken',
          uploadState: 'failed',
        },
      };

      const setupWithUploads = (attachments: unknown[]) => {
        const { messageComposer } = setup();
        messageComposer.updateConfig({ attachments: { pendingUploadsEnabled: true } });
        // No URL in the text - the unresolved attachment must survive on its own, not because
        // the link previews middleware happened to bail out early.
        messageComposer.textComposer.setText('look at these');
        messageComposer.attachmentManager.state.partialNext({
          attachments: attachments as never,
        });
        return messageComposer;
      };

      it('keeps an upload still in flight on the optimistic message only', async () => {
        const messageComposer = setupWithUploads([resolvedUpload, pendingUpload]);

        const composed = await messageComposer.compose();

        // The optimistic message carries both, and the unresolved one keeps the
        // `localMetadata` that `settlePendingAttachmentUploads` needs to await the upload.
        expect(composed?.localMessage.attachments).toEqual([
          { type: 'image', image_url: 'https://example.com/done.jpg' },
          pendingUpload,
        ]);
        // Only what already resolved to a URL goes to the API, with no `localMetadata`.
        expect(composed?.message.attachments).toEqual([
          { type: 'image', image_url: 'https://example.com/done.jpg' },
        ]);
      });

      it('keeps a failed upload on the optimistic message only', async () => {
        const messageComposer = setupWithUploads([resolvedUpload, failedUpload]);

        const composed = await messageComposer.compose();

        // It rides along so `settlePendingAttachmentUploads` can retry it - dropping it here is
        // how an attachment disappears with no upload, no error and no warning.
        expect(composed?.localMessage.attachments).toEqual([
          { type: 'image', image_url: 'https://example.com/done.jpg' },
          failedUpload,
        ]);
        expect(composed?.message.attachments).toEqual([
          { type: 'image', image_url: 'https://example.com/done.jpg' },
        ]);
      });

      it('composes an optimistic message when no upload has resolved yet', async () => {
        const messageComposer = setupWithUploads([pendingUpload, failedUpload]);

        const composed = await messageComposer.compose();

        expect(composed?.localMessage.attachments).toEqual([pendingUpload, failedUpload]);
        // Nothing resolved, so the API payload must not gain an `attachments` key - an empty
        // array reads as "remove every attachment" on an edit.
        expect(composed?.message.attachments).toBeUndefined();
      });
    });

    it('should compose enhanced mention payload fields', async () => {
      const { messageComposer } = setup();
      messageComposer.textComposer.setText(
        '@user-id @channel @here @admin @Backend Team',
      );
      messageComposer.textComposer.setMentions([
        { id: 'user-id', mentionType: 'user', name: 'User Name' },
        { id: 'channel', mentionType: 'channel', name: 'channel' },
        { id: 'here', mentionType: 'here', name: 'here' },
        { id: 'admin', mentionType: 'role', name: 'admin' },
        { id: 'backend-team', mentionType: 'user_group', name: 'Backend Team' },
      ]);

      const result = await messageComposer.compose();

      expect(result?.message).toEqual(
        expect.objectContaining({
          mentioned_channel: true,
          mentioned_group_ids: ['backend-team'],
          mentioned_here: true,
          mentioned_roles: ['admin'],
          mentioned_users: ['user-id'],
          text: '@user-id @channel @here @admin @Backend Team',
        }),
      );
      expect(result?.localMessage).toEqual(
        expect.objectContaining({
          mentioned_channel: true,
          mentioned_group_ids: ['backend-team'],
          mentioned_here: true,
          mentioned_roles: ['admin'],
          mentioned_users: [{ id: 'user-id', name: 'User Name' }],
        }),
      );
    });

    it('should return undefined when compose middleware returns discard status', async () => {
      const { messageComposer } = setup();
      const mockResult = {
        state: {},
        status: 'discard',
      };

      const spyExecute = vi.spyOn(
        messageComposer.compositionMiddlewareExecutor,
        'execute',
      );
      spyExecute.mockResolvedValue(mockResult);

      const result = await messageComposer.compose();

      expect(spyExecute).toHaveBeenCalledWith({
        eventName: 'compose',
        initialValue: expect.any(Object),
      });
      expect(result).toBeUndefined();
    });

    describe('sendMessage', () => {
      it('performs optimistic update before sending the message', async () => {
        const { messageComposer, mockChannel } = setup();
        messageComposer.textComposer.setText('Hello');
        const composed = await messageComposer.compose();
        expect(composed).toBeDefined();
        let resolveSend: (v: { message: MessageResponse }) => void = () => {};
        stubSendRequest(
          mockChannel,
          () =>
            new Promise((resolve) => {
              resolveSend = resolve;
            }),
        );
        const sendPromise = mockChannel.messageOperations.send({
          localMessage: composed!.localMessage,
          message: composed!.message,
          options: composed!.sendOptions,
        });
        await Promise.resolve();
        const optimistic = mockChannel.messagePaginator.getItem(
          composed!.localMessage.id,
        );
        expect(optimistic?.status).toBe('sending');
        resolveSend({ message: generateMsg({ id: composed!.localMessage.id }) });
        await sendPromise;
      });

      it('updates the message in state after successful response if message has not arrived over WS', async () => {
        const { messageComposer, mockChannel } = setup();
        messageComposer.textComposer.setText('Hello');
        const composed = await messageComposer.compose();
        const serverMessage = generateMsg({
          // The echo carries the channel, like a real response — the paginator matches on `{ cid }`.
          cid: mockChannel.cid,
          id: composed!.localMessage.id,
          updated_at: composed!.localMessage.updated_at + msToNs(100),
        });
        stubSendRequest(mockChannel, async () => ({ message: serverMessage }));
        await mockChannel.messageOperations.send({
          localMessage: composed!.localMessage,
          message: composed!.message,
          options: composed!.sendOptions,
        });
        const after = mockChannel.messagePaginator.getItem(composed!.localMessage.id);
        expect(after?.status).toBe('received');
      });

      it('does not update the message in state after successful response if message has arrived over WS and the update timestamp is <= existing message timestamp', async () => {
        const { messageComposer, mockChannel } = setup();
        messageComposer.textComposer.setText('Hello');
        const composed = await messageComposer.compose();
        const messageId = composed!.localMessage.id;
        const composedUpdatedAt = composed!.localMessage.updated_at;
        const olderServerTime = composedUpdatedAt - msToNs(5000);
        const serverMessage = generateMsg({
          id: messageId,
          updated_at: olderServerTime,
        });
        stubSendRequest(mockChannel, async () => {
          // The echo their names describe, actually landing — mid-flight, as it would in practice.
          mockChannel.messagePaginator.ingestItem({
            ...composed!.localMessage,
            status: 'received',
            text: 'from the websocket echo',
            updated_at: convertDateToTimestamp(new Date(composedUpdatedAt + 5000)),
          });
          return { message: serverMessage };
        });
        await mockChannel.messageOperations.send({
          localMessage: composed!.localMessage,
          message: composed!.message,
          options: composed!.sendOptions,
        });
        const after = mockChannel.messagePaginator.getItem(messageId);
        // The echo is newer, so the slower response must not overwrite it.
        expect(after?.text).toBe('from the websocket echo');
        expect(after?.status).toBe('received');
      });

      it('does not update the message in state if it already exists on the server and in the local state as not delivered', async () => {
        const { messageComposer, mockChannel } = setup();
        messageComposer.textComposer.setText('Hello');
        const composed = await messageComposer.compose();
        const messageId = composed!.localMessage.id;
        const composedUpdatedAt = composed!.localMessage.updated_at;
        const olderServerTime = composedUpdatedAt - msToNs(2000);
        stubSendRequest(mockChannel, async () => {
          // The pre-existing copy these names describe, actually landing mid-flight.
          mockChannel.messagePaginator.ingestItem({
            ...composed!.localMessage,
            status: 'received',
            text: 'from the websocket echo',
            updated_at: convertDateToTimestamp(new Date(composedUpdatedAt + 5000)),
          });
          return {
            message: generateMsg({
              id: messageId,
              updated_at: olderServerTime,
            }),
          };
        });
        await mockChannel.messageOperations.send({
          localMessage: composed!.localMessage,
          message: composed!.message,
          options: composed!.sendOptions,
        });
        const after = mockChannel.messagePaginator.getItem(messageId);
        // Newer than the response, so the slower response must not overwrite it.
        expect(after?.text).toBe('from the websocket echo');
        expect(after?.status).toBe('received');
      });

      it('does not update the message in state if it already exists on the server and in the local state as not failed', async () => {
        const { messageComposer, mockChannel } = setup();
        messageComposer.textComposer.setText('Hello');
        const composed = await messageComposer.compose();
        const messageId = composed!.localMessage.id;
        const composedUpdatedAt = composed!.localMessage.updated_at;
        const olderServerTime = composedUpdatedAt - msToNs(1000);
        stubSendRequest(mockChannel, async () => {
          // The pre-existing copy these names describe, actually landing mid-flight.
          mockChannel.messagePaginator.ingestItem({
            ...composed!.localMessage,
            status: 'received',
            text: 'from the websocket echo',
            updated_at: convertDateToTimestamp(new Date(composedUpdatedAt + 5000)),
          });
          return {
            message: generateMsg({
              id: messageId,
              updated_at: olderServerTime,
            }),
          };
        });
        await mockChannel.messageOperations.send({
          localMessage: composed!.localMessage,
          message: composed!.message,
          options: composed!.sendOptions,
        });
        const after = mockChannel.messagePaginator.getItem(messageId);
        // Newer than the response, so the slower response must not overwrite it.
        expect(after?.text).toBe('from the websocket echo');
        expect(after?.status).toBe('received');
      });

      it('updates the message in state if it already exists on the server and in the local state with status sending', async () => {
        const { messageComposer, mockChannel } = setup();
        messageComposer.textComposer.setText('Hello');
        const composed = await messageComposer.compose();
        const messageId = composed!.localMessage.id;
        const existingSending = {
          ...composed!.localMessage,
          status: 'sending' as const,
          updated_at: convertDateToTimestamp(new Date(Date.now() - 5000)),
        };
        mockChannel.messagePaginator.ingestItem(existingSending);
        const serverUpdatedAt = composed!.localMessage.updated_at + msToNs(100);
        stubSendRequest(mockChannel, async () => ({
          message: generateMsg({
            cid: mockChannel.cid,
            id: messageId,
            updated_at: serverUpdatedAt,
          }),
        }));
        await mockChannel.messageOperations.send({
          localMessage: composed!.localMessage,
          message: composed!.message,
          options: composed!.sendOptions,
        });
        const after = mockChannel.messagePaginator.getItem(messageId);
        expect(after?.status).toBe('received');
        expect(after?.updated_at).toBe(serverUpdatedAt);
      });

      it('updates the message in state if it does not exist on the server and the send request failed', async () => {
        const { messageComposer, mockChannel } = setup();
        messageComposer.textComposer.setText('Hello');
        const composed = await messageComposer.compose();
        const messageId = composed!.localMessage.id;
        const apiError = Object.assign(new Error('Network error'), {
          code: 16,
          response: { statusCode: 500 },
        });
        stubSendRequest(mockChannel, async () => {
          throw apiError;
        });
        await expect(
          mockChannel.messageOperations.send({
            localMessage: composed!.localMessage,
            message: composed!.message,
            options: composed!.sendOptions,
          }),
        ).rejects.toThrow('Network error');
        const after = mockChannel.messagePaginator.getItem(messageId);
        expect(after?.status).toBe('failed');
        expect(after?.error).toBeDefined();
      });
    });

    it('should compose draft', async () => {
      const { messageComposer } = setup();
      const mockResult = {
        state: {
          draft: {
            id: 'test-draft-id',
            text: 'Test draft',
          },
        },
        status: '',
      };

      const spyExecute = vi.spyOn(
        messageComposer.draftCompositionMiddlewareExecutor,
        'execute',
      );
      spyExecute.mockResolvedValue(mockResult);

      const result = await messageComposer.composeDraft();

      expect(spyExecute).toHaveBeenCalledWith({
        eventName: 'compose',
        initialValue: expect.any(Object),
      });
      expect(result).toEqual(mockResult.state);
    });

    it('should compose draft with enhanced mention payload fields', async () => {
      const { messageComposer } = setup();
      messageComposer.textComposer.setText(
        '@user-id @channel @here @admin @Backend Team',
      );
      messageComposer.textComposer.setMentions([
        { id: 'user-id', mentionType: 'user', name: 'User Name' },
        { id: 'channel', mentionType: 'channel', name: 'channel' },
        { id: 'here', mentionType: 'here', name: 'here' },
        { id: 'admin', mentionType: 'role', name: 'admin' },
        { id: 'backend-team', mentionType: 'user_group', name: 'Backend Team' },
      ]);

      const result = await messageComposer.composeDraft();

      expect(result?.draft).toEqual(
        expect.objectContaining({
          id: 'test-uuid',
          mentioned_channel: true,
          mentioned_group_ids: ['backend-team'],
          mentioned_here: true,
          mentioned_roles: ['admin'],
          mentioned_users: ['user-id'],
          parent_id: undefined,
          text: '@user-id @channel @here @admin @Backend Team',
        }),
      );
    });

    it('should return undefined when draft compose middleware returns discard status', async () => {
      const { messageComposer } = setup();
      const mockResult = {
        state: {},
        status: 'discard',
      };

      const spyExecute = vi.spyOn(
        messageComposer.draftCompositionMiddlewareExecutor,
        'execute',
      );
      spyExecute.mockResolvedValue(mockResult);

      const result = await messageComposer.composeDraft();

      expect(spyExecute).toHaveBeenCalledWith({
        eventName: 'compose',
        initialValue: expect.any(Object),
      });
      expect(result).toBeUndefined();
    });

    it('should create draft', async () => {
      const { messageComposer, mockChannel } = setup({
        config: { drafts: { enabled: true } },
      });
      const mockDraft = {
        id: 'test-draft-id',
        text: 'Test draft',
      };

      const spyComposeDraft = vi.spyOn(messageComposer, 'composeDraft');
      spyComposeDraft.mockResolvedValue({ draft: mockDraft });

      const spyCreateDraft = vi.spyOn(mockChannel, 'createDraft');
      spyCreateDraft.mockResolvedValue({ draft: mockDraft });

      const spyLogDraftUpdateTimestamp = vi.spyOn(
        messageComposer,
        'logDraftUpdateTimestamp',
      );

      await messageComposer.createDraft();

      expect(spyComposeDraft).toHaveBeenCalled();
      expect(spyCreateDraft).toHaveBeenCalledWith({ message: mockDraft });
      expect(spyLogDraftUpdateTimestamp).toHaveBeenCalled();
      expect(messageComposer.state.getLatestValue().draftId).toBe('test-draft-id');
    });

    it('should not create draft if edited message exists', async () => {
      const editedMessage = {
        id: 'edited-message-id',
        type: 'regular',
        text: 'Edited message',
        attachments: [],
        mentioned_users: [],
      };

      const { messageComposer } = setup({ composition: editedMessage });

      const spyComposeDraft = vi.spyOn(messageComposer, 'composeDraft');
      await messageComposer.createDraft();

      expect(spyComposeDraft).not.toHaveBeenCalled();
    });

    it('optimistically updates draft in db if offline support is enabled', async () => {
      const { messageComposer, mockChannel } = setup({
        config: { drafts: { enabled: true } },
      });
      messageComposer.client.setOfflineDBApi(
        new MockOfflineDB({ client: messageComposer.client }),
      );
      const mockDraft = {
        id: 'test-draft-id',
        text: 'Test draft',
      };

      const spyComposeDraft = vi
        .spyOn(messageComposer, 'composeDraft')
        .mockResolvedValue({ draft: mockDraft });
      const spyCreateDraft = vi
        .spyOn(mockChannel, 'createDraft')
        .mockResolvedValue({ draft: mockDraft });
      const spyUpsertDraft = vi
        .spyOn(messageComposer.client.offlineDb!, 'upsertDraft')
        .mockImplementation(vi.fn());

      const spyLogDraftUpdateTimestamp = vi.spyOn(
        messageComposer,
        'logDraftUpdateTimestamp',
      );

      await messageComposer.createDraft();

      expect(spyComposeDraft).toHaveBeenCalled();
      expect(spyCreateDraft).toHaveBeenCalledWith({ message: mockDraft });
      expect(spyLogDraftUpdateTimestamp).toHaveBeenCalled();
      expect(messageComposer.state.getLatestValue().draftId).toBe('test-draft-id');

      expect(spyUpsertDraft).toHaveBeenCalledTimes(1);
      const { draft } = spyUpsertDraft.mock.calls[0][0];
      const { created_at, ...draftWithoutDate } = draft;
      expect(draftWithoutDate).to.deep.equal({
        channel_cid: messageComposer.channel.cid,
        message: mockDraft,
        parent_id: undefined,
        quoted_message: undefined,
      });
    });

    it('logs error if offlineDb.upsertDraft fails and proceeds with normal flow', async () => {
      const { messageComposer, mockChannel } = setup({
        config: { drafts: { enabled: true } },
      });
      messageComposer.client.setOfflineDBApi(
        new MockOfflineDB({ client: messageComposer.client }),
      );
      const mockDraft = {
        id: 'test-draft-id',
        text: 'Test draft',
      };

      const spyComposeDraft = vi
        .spyOn(messageComposer, 'composeDraft')
        .mockResolvedValue({ draft: mockDraft });
      const spyCreateDraft = vi
        .spyOn(mockChannel, 'createDraft')
        .mockResolvedValue({ draft: mockDraft });
      const spyUpsertDraft = vi
        .spyOn(messageComposer.client.offlineDb!, 'upsertDraft')
        .mockRejectedValueOnce(new Error('offline insert failed'));
      const spyLogger = vi.fn();
      chatLoggerSystem.configureLoggers({
        default: { sink: spyLogger, level: 'trace' },
      });

      const spyLogDraftUpdateTimestamp = vi.spyOn(
        messageComposer,
        'logDraftUpdateTimestamp',
      );

      await messageComposer.createDraft();

      expect(spyComposeDraft).toHaveBeenCalled();
      expect(spyCreateDraft).toHaveBeenCalledWith({ message: mockDraft });
      expect(spyLogDraftUpdateTimestamp).toHaveBeenCalled();
      expect(messageComposer.state.getLatestValue().draftId).toBe('test-draft-id');

      expect(spyUpsertDraft).toHaveBeenCalledTimes(1);
      expect(spyLogger).toHaveBeenCalledWith(
        'error',
        expect.stringContaining('Upserting the draft to the offline database failed.'),
        expect.objectContaining({
          error: expect.any(Error),
        }),
      );
    });

    it('should delete draft', async () => {
      const { messageComposer, mockChannel } = setup({
        config: { drafts: { enabled: true } },
      });
      const draftId = 'test-draft-id';

      messageComposer.state.next({
        id: '',
        pollId: null,
        quotedMessage: null,
        draftId,
        showReplyInChannel: false,
        editedMessage: null,
      });

      const spyChannelDeleteDraft = vi.spyOn(mockChannel, 'deleteDraft');
      spyChannelDeleteDraft.mockResolvedValue({});

      const spyLogDraftUpdateTimestamp = vi.spyOn(
        messageComposer,
        'logDraftUpdateTimestamp',
      );

      await messageComposer.deleteDraft();

      expect(spyChannelDeleteDraft).toHaveBeenCalledWith({ parent_id: undefined });
      expect(spyLogDraftUpdateTimestamp).toHaveBeenCalled();
      expect(messageComposer.state.getLatestValue().draftId).toBeNull();
    });

    it('should not delete draft if no draftId exists', async () => {
      const { messageComposer, mockChannel } = setup();
      const spyChannelDeleteDraft = vi.spyOn(mockChannel, 'deleteDraft');

      await messageComposer.deleteDraft();

      expect(spyChannelDeleteDraft).not.toHaveBeenCalled();
    });

    it('optimistically deletes draft in db if offline support is enabled', async () => {
      const { messageComposer, mockChannel } = setup({
        config: { drafts: { enabled: true } },
      });
      messageComposer.client.setOfflineDBApi(
        new MockOfflineDB({ client: messageComposer.client }),
      );
      const draftId = 'test-draft-id';

      messageComposer.state.next({
        id: '',
        pollId: null,
        quotedMessage: null,
        draftId,
        showReplyInChannel: false,
        editedMessage: null,
      });

      const spyChannelDeleteDraft = vi
        .spyOn(mockChannel, 'deleteDraft')
        .mockResolvedValue({});
      const spyDeleteDraftFromDB = vi
        .spyOn(messageComposer.client.offlineDb!, 'deleteDraft')
        .mockImplementation(vi.fn());

      const spyLogDraftUpdateTimestamp = vi.spyOn(
        messageComposer,
        'logDraftUpdateTimestamp',
      );

      await messageComposer.deleteDraft();

      expect(spyChannelDeleteDraft).toHaveBeenCalledWith({ parent_id: undefined });
      expect(spyLogDraftUpdateTimestamp).toHaveBeenCalled();
      expect(messageComposer.state.getLatestValue().draftId).toBeNull();

      expect(spyDeleteDraftFromDB).toHaveBeenCalledWith({
        cid: messageComposer.channel.cid,
        parent_id: undefined,
      });
    });

    it('uses threadId as parent_id in optimistic delete in the offline db if defined', async () => {
      const { messageComposer, mockChannel } = setup({
        config: { drafts: { enabled: true } },
      });
      messageComposer.client.setOfflineDBApi(
        new MockOfflineDB({ client: messageComposer.client }),
      );
      const draftId = 'test-draft-id';

      messageComposer.state.next({
        id: '',
        pollId: null,
        quotedMessage: null,
        draftId,
        showReplyInChannel: false,
        editedMessage: null,
      });

      vi.spyOn(messageComposer, 'threadId', 'get').mockReturnValue('thread-123');
      const spyChannelDeleteDraft = vi
        .spyOn(mockChannel, 'deleteDraft')
        .mockResolvedValue({});
      const spyDeleteDraftFromDB = vi
        .spyOn(messageComposer.client.offlineDb!, 'deleteDraft')
        .mockImplementation(vi.fn());

      await messageComposer.deleteDraft();

      expect(spyChannelDeleteDraft).toHaveBeenCalledWith({
        parent_id: 'thread-123',
      });
      expect(spyDeleteDraftFromDB).toHaveBeenCalledWith({
        cid: messageComposer.channel.cid,
        parent_id: 'thread-123',
      });
    });

    it('logs error if offlineDb.deleteDraft throws but still calls online delete', async () => {
      const { messageComposer, mockChannel } = setup({
        config: { drafts: { enabled: true } },
      });
      messageComposer.client.setOfflineDBApi(
        new MockOfflineDB({ client: messageComposer.client }),
      );
      const draftId = 'test-draft-id';

      messageComposer.state.next({
        id: '',
        pollId: null,
        quotedMessage: null,
        draftId,
        showReplyInChannel: false,
        editedMessage: null,
      });

      vi.spyOn(messageComposer, 'threadId', 'get').mockReturnValue('thread-123');
      vi.spyOn(messageComposer.client.offlineDb!, 'deleteDraft').mockRejectedValueOnce(
        new Error('Offline deletion failed'),
      );
      const spyChannelDeleteDraft = vi
        .spyOn(mockChannel, 'deleteDraft')
        .mockResolvedValue({});
      const spyLogger = vi.fn();
      chatLoggerSystem.configureLoggers({
        default: { sink: spyLogger, level: 'trace' },
      });

      await messageComposer.deleteDraft();

      expect(spyChannelDeleteDraft).toHaveBeenCalled();
      expect(spyLogger).toHaveBeenCalledWith(
        'error',
        expect.stringContaining('Deleting the draft from the offline database failed.'),
        expect.objectContaining({
          error: expect.any(Error),
        }),
      );
    });

    it('should create a poll', async () => {
      const { messageComposer, mockClient } = setup();
      const mockPoll = {
        id: 'test-poll-id',
        name: 'Test Poll',
        options: [],
      };

      const spyCompose = vi.spyOn(messageComposer.pollComposer, 'compose');
      spyCompose.mockResolvedValue({ data: mockPoll });
      const spyPollComposerInitState = vi.spyOn(
        messageComposer.pollComposer,
        'initState',
      );

      const spyCreatePoll = vi.spyOn(mockClient, 'createPoll');
      spyCreatePoll.mockResolvedValue({ poll: mockPoll });

      await messageComposer.createPoll();

      expect(spyCompose).toHaveBeenCalled();
      expect(spyCreatePoll).toHaveBeenCalledWith(mockPoll);
      expect(spyPollComposerInitState).not.toHaveBeenCalled();
      expect(messageComposer.state.getLatestValue().pollId).toBe('test-poll-id');
    });

    it('should not create poll if compose returns no data', async () => {
      const { messageComposer, mockClient } = setup();
      const spyCompose = vi.spyOn(messageComposer.pollComposer, 'compose');
      spyCompose.mockResolvedValue({ data: {} });

      const spyCreatePoll = vi.spyOn(mockClient, 'createPoll');

      await messageComposer.createPoll();

      expect(spyCompose).toHaveBeenCalled();
      expect(spyCreatePoll).not.toHaveBeenCalled();
    });

    it('should handle poll creation error', async () => {
      const { messageComposer, mockClient } = setup();
      const mockPoll = {
        id: 'test-poll-id',
        name: 'Test Poll',
        options: [],
      };

      const spyCompose = vi.spyOn(messageComposer.pollComposer, 'compose');
      spyCompose.mockResolvedValue({ data: mockPoll });

      const spyCreatePoll = vi.spyOn(mockClient, 'createPoll');
      spyCreatePoll.mockRejectedValue(new Error('Failed to create poll'));

      const spyAddNotification = vi.spyOn(mockClient.notifications, 'add');

      await expect(messageComposer.createPoll()).rejects.toThrow('Failed to create poll');
      expect(spyAddNotification).toHaveBeenCalledWith({
        message: 'Failed to create the poll',
        origin: {
          emitter: 'MessageComposer',
          context: { composer: messageComposer },
        },
        options: {
          type: 'api:poll:create:failed',
          metadata: {
            reason: 'Failed to create poll',
          },
          originalError: expect.any(Error),
          severity: 'error',
        },
      });
    });

    it('sends location message', async () => {
      const { messageComposer, mockChannel } = setup();
      messageComposer.locationComposer.setData({ latitude: 1, longitude: 1 });
      const messageId = messageComposer.id;
      const spySendSharedLocation = vi
        .spyOn(mockChannel, 'sendSharedLocation')
        .mockResolvedValue({
          message: { id: 'x', status: 'received', type: 'regular' },
          duration: '',
        });

      await messageComposer.sendLocation();

      expect(spySendSharedLocation).toHaveBeenCalled();
      expect(spySendSharedLocation).toHaveBeenCalledWith({
        message_id: messageId,
        created_by_device_id: messageComposer.locationComposer.deviceId,
        latitude: 1,
        longitude: 1,
      } as SharedLocation);
      expect(messageComposer.locationComposer.state.getLatestValue()).toEqual({
        location: null,
      });
    });

    it('prevents sending location message when location data is invalid', async () => {
      const { messageComposer, mockChannel } = setup();
      const spySendSharedLocation = vi
        .spyOn(mockChannel, 'sendSharedLocation')
        .mockResolvedValue({
          message: { id: 'x', status: 'received', type: 'regular' },
          duration: '',
        });

      await messageComposer.sendLocation();

      expect(spySendSharedLocation).not.toHaveBeenCalled();
    });
    it('prevents sending location message in thread', async () => {
      const { mockChannel, mockClient } = setup();
      const mockThread = getThread(mockChannel, mockClient, 'test-thread-id');
      const { messageComposer: threadComposer } = setup({
        compositionContext: mockThread,
      });
      threadComposer.locationComposer.setData({ latitude: 1, longitude: 1 });
      const spySendSharedLocation = vi
        .spyOn(mockChannel, 'sendSharedLocation')
        .mockResolvedValue({
          message: { id: 'x', status: 'received', type: 'regular' },
          duration: '',
        });

      await threadComposer.sendLocation();

      expect(spySendSharedLocation).not.toHaveBeenCalled();
    });

    it('handles failed location message request', async () => {
      const { messageComposer, mockChannel, mockClient } = setup();
      const error = new Error('Failed location request');
      messageComposer.locationComposer.setData({ latitude: 1, longitude: 1 });
      const messageId = messageComposer.id;
      const spySendSharedLocation = vi
        .spyOn(mockChannel, 'sendSharedLocation')
        .mockRejectedValue(error);
      const spyAddNotification = vi.spyOn(mockClient.notifications, 'add');

      await expect(messageComposer.sendLocation()).rejects.toThrow(error.message);
      expect(spyAddNotification).toHaveBeenCalledWith({
        message: 'Failed to share the location',
        origin: {
          emitter: 'MessageComposer',
          context: { composer: messageComposer },
        },
        options: {
          type: 'api:location:create:failed',
          metadata: {
            reason: error.message,
          },
          originalError: expect.any(Error),
          severity: 'error',
        },
      });
    });
  });

  describe('transferTo', () => {
    const transferSetup = () => {
      const { mockClient, messageComposer: source } = setup();
      const target = mockClient.channelManager.ensure({
        id: 'other-channel-id',
        type: 'messaging',
      }).messageComposer;
      return { source, target };
    };

    it('moves the composition into the target and leaves the source empty', () => {
      const { source, target } = transferSetup();
      const quotedMessage = generateMsg({ id: 'quoted' }) as unknown as LocalMessage;
      source.textComposer.setText('hello');
      source.textComposer.state.partialNext({
        suggestions: { query: 'he', searchSource: {} as never, trigger: '@' },
      });
      source.linkPreviewsManager.state.next({
        previews: new Map([['https://a.b', { og_scrape_url: 'https://a.b' } as never]]),
      });
      source.locationComposer.state.next({
        location: {
          created_by_device_id: 'device',
          latitude: 1,
          longitude: 2,
          message_id: source.id,
        },
      });
      source.pollComposer.state.partialNext({
        data: { ...source.pollComposer.state.getLatestValue().data, name: 'Lunch?' },
      });
      source.customDataManager.setCustomData({ draftNote: 'x' } as never);
      source.state.partialNext({ quotedMessage, showReplyInChannel: true });

      source.transferTo(target);

      expect(target.textComposer.text).toBe('hello');
      expect(target.textComposer.suggestions).toBeUndefined();
      expect([...target.linkPreviewsManager.previews.keys()]).toEqual(['https://a.b']);
      expect(target.locationComposer.location).toEqual(
        expect.objectContaining({ latitude: 1, message_id: target.id }),
      );
      expect(target.pollComposer.state.getLatestValue().data.name).toBe('Lunch?');
      expect(target.customDataManager.customComposerData).toEqual({ draftNote: 'x' });
      expect(target.quotedMessage).toBe(quotedMessage);
      expect(target.showReplyInChannel).toBe(true);
      expect(source.compositionIsEmpty).toBe(true);
      expect(source.quotedMessage).toBeNull();
    });

    it('replaces what the target held', () => {
      const { source, target } = transferSetup();
      target.textComposer.setText('mine');
      target.state.partialNext({
        quotedMessage: generateMsg() as unknown as LocalMessage,
      });

      source.transferTo(target);

      expect(target.textComposer.text).toBe('');
      expect(target.quotedMessage).toBeNull();
    });
  });

  describe('getDraft', () => {
    const draftResponse: DraftResponse = {
      channel_cid: 'messaging:test-channel-id',
      message: {
        id: 'test-message-id',
        text: 'Test message',
        attachments: [],
        mentioned_users: [],
      },
      created_at: convertDateToTimestamp(new Date().toISOString()),
    };
    it('should not create draft if edited message exists', async () => {
      const editedMessage = {
        id: 'edited-message-id',
        type: 'regular',
        text: 'Edited message',
        attachments: [],
        mentioned_users: [],
      };

      const { messageComposer } = offlineModeMessageComposerSetup({
        composition: editedMessage,
      });

      const spyGetDraft = vi.spyOn(messageComposer.channel, 'getDraft');
      await messageComposer.getDraft();

      expect(messageComposer.client.offlineDb!.getDraft).not.toHaveBeenCalled();
      expect(spyGetDraft).not.toHaveBeenCalled();
    });

    it("should return if draft config isn't enabled", async () => {
      const { messageComposer } = offlineModeMessageComposerSetup({
        config: { drafts: { enabled: false } },
      });

      const spyGetDraft = vi.spyOn(messageComposer.channel, 'getDraft');

      await messageComposer.getDraft();

      expect(messageComposer.client.offlineDb!.getDraft).not.toHaveBeenCalled();
      expect(spyGetDraft).not.toHaveBeenCalled();
    });

    it('should rely on offline db if draft exists in offline DB', async () => {
      const { messageComposer, mockChannel } = offlineModeMessageComposerSetup({
        config: { drafts: { enabled: true } },
      });

      const initStateSpy = vi.spyOn(messageComposer, 'initState');
      const spyGetDraftFromOfflineDB = vi.spyOn(
        messageComposer.client.offlineDb!,
        'getDraft',
      );
      spyGetDraftFromOfflineDB.mockResolvedValue(draftResponse);

      const spyChannelGetDraft = vi.spyOn(mockChannel, 'getDraft');
      spyChannelGetDraft.mockResolvedValue({
        draft: draftResponse,
        duration: '10',
      });

      await messageComposer.getDraft();

      expect(spyGetDraftFromOfflineDB).toHaveBeenCalled();
      expect(initStateSpy).toHaveBeenCalledWith({
        composition: draftResponse,
      });
      expect(initStateSpy).toHaveBeenCalledTimes(2);
      expect(spyChannelGetDraft).toHaveBeenCalled();
      expect(messageComposer.state.getLatestValue().draftId).toBe('test-message-id');
    });

    it('should rely on http API if draft not found in offline DB', async () => {
      const { messageComposer, mockChannel } = offlineModeMessageComposerSetup({
        config: { drafts: { enabled: true } },
      });

      const initStateSpy = vi.spyOn(messageComposer, 'initState');
      const spyGetDraftFromOfflineDB = vi.spyOn(
        messageComposer.client.offlineDb!,
        'getDraft',
      );
      spyGetDraftFromOfflineDB.mockResolvedValue(null);

      const spyChannelGetDraft = vi.spyOn(mockChannel, 'getDraft');
      spyChannelGetDraft.mockResolvedValue({
        draft: draftResponse,
        duration: '10',
      });

      await messageComposer.getDraft();

      expect(spyGetDraftFromOfflineDB).toHaveBeenCalled();
      expect(initStateSpy).toHaveBeenCalledWith({
        composition: draftResponse,
      });
      expect(initStateSpy).toHaveBeenCalledTimes(1);
      expect(spyChannelGetDraft).toHaveBeenCalled();
      expect(messageComposer.state.getLatestValue().draftId).toBe('test-message-id');
    });

    it('should reach catch block if getDraft fails', async () => {
      const { mockClient, messageComposer, mockChannel } =
        offlineModeMessageComposerSetup({
          config: { drafts: { enabled: true } },
        });

      const initStateSpy = vi.spyOn(messageComposer, 'initState');
      const spyGetDraftFromOfflineDB = vi.spyOn(
        messageComposer.client.offlineDb!,
        'getDraft',
      );
      spyGetDraftFromOfflineDB.mockResolvedValue(draftResponse);

      const spyChannelGetDraft = vi.spyOn(mockChannel, 'getDraft');
      spyChannelGetDraft.mockRejectedValue(new Error('Failed to get draft'));

      const spyLogger = vi.fn();
      chatLoggerSystem.configureLoggers({
        default: { sink: spyLogger, level: 'trace' },
      });

      await messageComposer.getDraft();

      expect(spyGetDraftFromOfflineDB).toHaveBeenCalled();
      expect(initStateSpy).toHaveBeenCalledWith({
        composition: draftResponse,
      });
      expect(initStateSpy).toHaveBeenCalledTimes(1);
      expect(spyChannelGetDraft).toHaveBeenCalled();
      expect(messageComposer.state.getLatestValue().draftId).toBe('test-message-id');
      expect(spyLogger).toHaveBeenCalledTimes(1);
    });
  });

  describe('subscriptions', () => {
    describe('subscribeMessageUpdated', () => {
      it('should update state when message.updated event is received', () => {
        const { messageComposer, mockClient } = setup();
        const updatedMessage = {
          id: messageComposer.id,
          poll_id: 'test-poll-id',
        };

        messageComposer.registerSubscriptions();
        mockClient.dispatchEvent({ type: 'message.updated', message: updatedMessage });

        expect(messageComposer.state.getLatestValue().pollId).toEqual(
          updatedMessage.poll_id,
        );
      });

      it('should update quoted message when quoted message is updated', () => {
        const { messageComposer, mockClient } = setup();
        const quotedMessage = {
          id: 'quoted-message-id',
          text: 'Quoted message',
          attachments: [],
          mentioned_users: [],
        };

        messageComposer.setQuotedMessage(quotedMessage);
        messageComposer.registerSubscriptions();
        mockClient.dispatchEvent({
          type: 'message.updated',
          message: { ...quotedMessage, text: 'Updated quoted message' },
        });

        expect(messageComposer.state.getLatestValue().quotedMessage?.text).toBe(
          'Updated quoted message',
        );
      });
    });

    describe('subscribeMessageComposerSetupStateChange', () => {
      it('calls setupFunction with { composer } when the client registers one', () => {
        const { messageComposer, mockClient } = setup();
        const setupFn = vi.fn();

        messageComposer.registerSubscriptions();
        mockClient.config.setSetupFunction('messageComposer', setupFn);

        expect(setupFn).toHaveBeenCalledWith({ composer: messageComposer });
      });

      it('invokes previous tearDown before applying new setup when setup function changes', () => {
        const { messageComposer, mockClient } = setup();
        const tearDown1 = vi.fn();
        const setup1 = vi.fn().mockReturnValue(tearDown1);
        const setup2 = vi.fn();

        messageComposer.registerSubscriptions();
        mockClient.config.setSetupFunction('messageComposer', setup1);
        expect(tearDown1).not.toHaveBeenCalled();

        mockClient.config.setSetupFunction('messageComposer', setup2);
        expect(tearDown1).toHaveBeenCalledOnce();
        expect(setup2).toHaveBeenCalledWith({ composer: messageComposer });
      });
    });

    describe('subscribeMessageDeleted', () => {
      it('should clear state when message is deleted', () => {
        const { messageComposer, mockClient } = setup();
        const message = {
          id: messageComposer.id,
          text: 'Test message',
          attachments: [],
          mentioned_users: [],
        };

        messageComposer.initState({ composition: message });
        messageComposer.registerSubscriptions();
        mockClient.dispatchEvent({ type: 'message.deleted', message });

        expect(messageComposer.state.getLatestValue().id).toBe(generateUuidV4Output);
      });

      it('should clear quoted message when quoted message is deleted', () => {
        const { messageComposer, mockClient } = setup();
        const quotedMessage = {
          id: 'quoted-message-id',
          text: 'Quoted message',
          attachments: [],
          mentioned_users: [],
        };

        messageComposer.setQuotedMessage(quotedMessage);
        messageComposer.registerSubscriptions();
        mockClient.dispatchEvent({ type: 'message.deleted', message: quotedMessage });

        expect(messageComposer.state.getLatestValue().quotedMessage).toBeNull();
      });
    });

    describe('subscribeDraftUpdated', () => {
      it('should update state when draft is updated', () => {
        const { messageComposer, mockClient } = setup({
          config: { drafts: { enabled: true } },
        });
        const draft = {
          message: {
            id: 'test-draft-id',
            text: 'Draft message',
            attachments: [],
            mentioned_users: [],
          },
          channel_cid: 'messaging:test-channel-id',
        };

        messageComposer.registerSubscriptions();
        mockClient.dispatchEvent({ type: 'draft.updated', draft });

        expect(messageComposer.state.getLatestValue().draftId).toBe('test-draft-id');
      });

      it('should ignore draft.updated while editing a message', () => {
        const editedMessage = {
          id: 'edited-message-id',
          type: 'regular' as const,
          text: 'Original message',
          attachments: [],
          mentioned_users: [],
        };
        const { messageComposer, mockChannel, mockClient } = setup({
          composition: editedMessage,
          config: { drafts: { enabled: true } },
        });
        const draft = {
          message: {
            id: 'test-draft-id',
            text: 'Draft message',
            attachments: [],
            mentioned_users: [],
          },
          channel_cid: mockChannel.cid,
        };

        messageComposer.textComposer.setText('Editing in progress');
        messageComposer.registerSubscriptions();
        mockClient.dispatchEvent({ type: 'draft.updated', draft });

        expect(messageComposer.editedMessage?.id).toBe('edited-message-id');
        expect(messageComposer.textComposer.text).toBe('Editing in progress');
        expect(messageComposer.state.getLatestValue().draftId).toBeNull();
      });

      it('should only update the corresponding threadComposer when draft.updated is fired with a parent_id', () => {
        const { mockChannel, mockClient } = setup();
        const mockThread1 = getThread(mockChannel, mockClient, 'test-thread-id1');
        const mockThread2 = getThread(mockChannel, mockClient, 'test-thread-id2');
        const { messageComposer: threadComposer1 } = setup({
          config: { drafts: { enabled: true } },
          compositionContext: mockThread1,
        });
        const { messageComposer: threadComposer2 } = setup({
          config: { drafts: { enabled: true } },
          compositionContext: mockThread2,
        });

        const draft1 = {
          message: {
            id: threadComposer1.id,
          },
          parent_id: 'test-thread-id1',
          channel_cid: mockChannel.cid,
        };
        const draft2 = {
          message: {
            id: threadComposer2.id,
          },
          parent_id: 'test-thread-id2',
          channel_cid: mockChannel.cid,
        };

        threadComposer1.initState({ composition: draft1 });
        threadComposer2.initState({ composition: draft2 });

        Object.defineProperty(threadComposer1.textComposer, 'textIsEmpty', {
          get: () => false,
        });
        Object.defineProperty(threadComposer2.textComposer, 'textIsEmpty', {
          get: () => false,
        });

        threadComposer1.registerSubscriptions();
        threadComposer2.registerSubscriptions();

        draft1.message.id = 'test-uuid-2';

        mockClient.dispatchEvent({ type: 'draft.updated', draft: draft1 });

        expect(threadComposer1.state.getLatestValue().draftId).to.equal('test-uuid-2');
        expect(threadComposer2.state.getLatestValue().draftId).to.equal('test-uuid');
      });
    });

    describe('subscribeDraftDeleted', () => {
      it('should clear state when draft is deleted and composition is empty', () => {
        const { messageComposer, mockChannel, mockClient } = setup({
          config: { drafts: { enabled: true } },
        });
        const draft = {
          message: {
            id: messageComposer.id,
          },
          channel_cid: mockChannel.cid,
        };

        messageComposer.initState({ composition: draft });
        Object.defineProperty(messageComposer.textComposer, 'textIsEmpty', {
          get: () => false,
        });
        messageComposer.registerSubscriptions();
        mockClient.dispatchEvent({ type: 'draft.deleted', draft });

        expect(messageComposer.state.getLatestValue().draftId).toBeNull();
      });

      it('should ignore draft.deleted while editing a message', () => {
        const editedMessage = {
          id: 'edited-message-id',
          type: 'regular' as const,
          text: 'Original message',
          attachments: [],
          mentioned_users: [],
        };
        const { messageComposer, mockChannel, mockClient } = setup({
          composition: editedMessage,
          config: { drafts: { enabled: true } },
        });
        const draft = {
          message: {
            id: 'test-draft-id',
          },
          channel_cid: mockChannel.cid,
        };

        messageComposer.textComposer.setText('Editing in progress');
        messageComposer.registerSubscriptions();
        mockClient.dispatchEvent({ type: 'draft.deleted', draft });

        expect(messageComposer.editedMessage?.id).toBe('edited-message-id');
        expect(messageComposer.textComposer.text).toBe('Editing in progress');
        expect(messageComposer.id).toBe('edited-message-id');
      });

      it('should only update the corresponding threadComposer when draft.deleted is fired with a parent_id', () => {
        const { mockChannel, mockClient } = setup();
        const mockThread1 = getThread(mockChannel, mockClient, 'test-thread-id1');
        const mockThread2 = getThread(mockChannel, mockClient, 'test-thread-id2');
        const { messageComposer: threadComposer1 } = setup({
          config: { drafts: { enabled: true } },
          compositionContext: mockThread1,
        });
        const { messageComposer: threadComposer2 } = setup({
          config: { drafts: { enabled: true } },
          compositionContext: mockThread2,
        });

        const draft1 = {
          message: {
            id: threadComposer1.id,
          },
          parent_id: 'test-thread-id1',
          channel_cid: mockChannel.cid,
        };
        const draft2 = {
          message: {
            id: threadComposer2.id,
          },
          parent_id: 'test-thread-id2',
          channel_cid: mockChannel.cid,
        };

        threadComposer1.initState({ composition: draft1 });
        threadComposer2.initState({ composition: draft2 });

        Object.defineProperty(threadComposer1.textComposer, 'textIsEmpty', {
          get: () => false,
        });
        Object.defineProperty(threadComposer2.textComposer, 'textIsEmpty', {
          get: () => false,
        });

        threadComposer1.registerSubscriptions();
        threadComposer2.registerSubscriptions();

        mockClient.dispatchEvent({ type: 'draft.deleted', draft: draft1 });

        expect(threadComposer1.state.getLatestValue().draftId).toBeNull();
        expect(threadComposer2.state.getLatestValue().draftId).not.toBeNull();
      });
    });

    describe('subscribeTextComposerStateChanged', () => {
      it('should log state update timestamp when text changes', () => {
        const { messageComposer } = setup();
        const spy = vi.spyOn(messageComposer, 'logStateUpdateTimestamp');

        messageComposer.registerSubscriptions();
        messageComposer.textComposer.state.next({
          text: 'New text',
          mentionedUsers: [],
          mentions: [],
          selection: { start: 0, end: 0 },
        });

        expect(spy).toHaveBeenCalled();
      });

      it('should find and enrich URLs when text changes and link previews are enabled', () => {
        const { mockChannel, messageComposer } = setup({
          config: { linkPreviews: { enabled: true } },
        });
        stubServerConfig(mockChannel, { url_enrichment: true });
        const spy = vi.spyOn(messageComposer.linkPreviewsManager, 'findAndEnrichUrls');

        messageComposer.registerSubscriptions();
        Object.defineProperty(messageComposer.textComposer, 'textIsEmpty', {
          get: () => false,
        });
        messageComposer.textComposer.state.next({
          text: 'https://example.com',
          mentionedUsers: [],
          mentions: [],
          selection: { start: 0, end: 0 },
        });

        expect(spy).toHaveBeenCalledWith('https://example.com');
      });
    });

    describe('subscribeAttachmentManagerStateChanged', () => {
      it('should log state update timestamp when attachments change', () => {
        const { messageComposer } = setup();
        const spy = vi.spyOn(messageComposer, 'logStateUpdateTimestamp');

        messageComposer.registerSubscriptions();
        messageComposer.attachmentManager.state.next({
          attachments: [{ id: 'new-attachment' }],
        });

        expect(spy).toHaveBeenCalled();
      });
    });

    describe('subscribeLinkPreviewsManagerStateChanged', () => {
      it('should log state update timestamp when link previews change', () => {
        const { messageComposer } = setup();
        const spy = vi.spyOn(messageComposer, 'logStateUpdateTimestamp');

        messageComposer.registerSubscriptions();
        messageComposer.linkPreviewsManager.state.next({
          previews: new Map([['https://example.com', { data: {}, status: 'loaded' }]]),
        });

        expect(spy).toHaveBeenCalled();
      });
    });

    describe('subscribePollComposerStateChanged', () => {
      it('should log state update timestamp when poll data changes', () => {
        const { messageComposer } = setup();
        const spy = vi.spyOn(messageComposer, 'logStateUpdateTimestamp');

        messageComposer.registerSubscriptions();
        messageComposer.pollComposer.state.next({
          data: {
            id: 'new-poll-id',
            name: 'New Poll',
            options: [],
            allow_answers: true,
            allow_user_suggested_options: false,
            description: '',
            enforce_unique_vote: false,
            is_closed: false,
            max_votes_allowed: '1',
            user_id: 'user-id',
            voting_visibility: 'public',
          },
        });

        expect(spy).toHaveBeenCalled();
      });
    });

    describe('subscribeCustomDataManagerStateChanged', () => {
      it('should log state update timestamp when custom data changes', () => {
        const { messageComposer } = setup();
        const spy = vi.spyOn(messageComposer, 'logStateUpdateTimestamp');

        messageComposer.registerSubscriptions();
        messageComposer.customDataManager.state.next({
          data: {
            field1: 'value1',
          },
        });

        expect(spy).toHaveBeenCalled();
      });
    });

    describe('subscribeMessageComposerStateChanged', () => {
      it('should log state update timestamp when poll ID or quoted message changes', () => {
        const { messageComposer } = setup();
        const spy = vi.spyOn(messageComposer, 'logStateUpdateTimestamp');

        messageComposer.registerSubscriptions();
        messageComposer.state.next({
          id: '',
          pollId: 'new-poll-id',
          quotedMessage: null,
          draftId: null,
          showReplyInChannel: false,
          editedMessage: null,
        });

        expect(spy).toHaveBeenCalled();
      });
    });

    describe('subscribeMessageComposerConfigStateChanged', () => {
      const defaultValue = 'Default text';

      it('should insert default text when text is empty and config has a default value', () => {
        const { messageComposer } = setup();
        const spy = vi.spyOn(messageComposer.textComposer, 'insertText');
        messageComposer.registerSubscriptions();
        expect(spy).not.toHaveBeenCalled();

        messageComposer.textComposer.defaultValue = defaultValue;

        expect(spy).toHaveBeenCalledWith({
          text: defaultValue,
          selection: { start: 0, end: 0 },
        });
        spy.mockRestore();
      });

      it('should not insert default text when text is not empty', () => {
        const { messageComposer } = setup();
        messageComposer.registerSubscriptions();
        const spy = vi.spyOn(messageComposer.textComposer, 'insertText');

        messageComposer.textComposer.state.next({
          text: 'Hello world',
          mentionedUsers: [],
          mentions: [],
          selection: { start: 0, end: 0 },
        });
        expect(spy).not.toHaveBeenCalled();

        messageComposer.textComposer.defaultValue = defaultValue;

        expect(spy).not.toHaveBeenCalled();
        spy.mockRestore();
      });
    });

    describe('subscribeLocationComposerStateChanged', () => {
      it('should log state update timestamp when attachments change', () => {
        const { messageComposer } = setup();
        const spy = vi.spyOn(messageComposer, 'logStateUpdateTimestamp');
        const spyDeleteDraft = vi.spyOn(messageComposer, 'deleteDraft');

        messageComposer.registerSubscriptions();
        messageComposer.locationComposer.setData({
          latitude: 1,
          longitude: 1,
        });

        expect(spy).toHaveBeenCalled();
        expect(spyDeleteDraft).not.toHaveBeenCalled();
      });
      it('deletes the draft when composition becomes empty', () => {
        const { messageComposer } = setup();
        vi.spyOn(messageComposer, 'logStateUpdateTimestamp');
        const spyDeleteDraft = vi.spyOn(messageComposer, 'deleteDraft');
        messageComposer.registerSubscriptions();
        messageComposer.locationComposer.setData({
          latitude: 1,
          longitude: 1,
        });

        messageComposer.locationComposer.state.next({ location: null });

        expect(spyDeleteDraft).toHaveBeenCalled();
      });
    });

    it('should toggle the registration of draft WS event subscriptions when drafts are disabled / enabled', () => {
      const { messageComposer } = setup({
        config: { drafts: { enabled: false } },
      });

      const unsubscribeDraftEvents = vi.fn();

      const registerDraftEventSubscriptionsSpy = vi
        .spyOn(messageComposer, 'registerDraftEventSubscriptions')
        .mockImplementation(() => unsubscribeDraftEvents);

      messageComposer.registerSubscriptions();

      expect(registerDraftEventSubscriptionsSpy).not.toHaveBeenCalled();

      messageComposer.updateConfig({ drafts: { enabled: true } });

      expect(registerDraftEventSubscriptionsSpy).toHaveBeenCalledTimes(1);

      registerDraftEventSubscriptionsSpy.mockClear();

      messageComposer.updateConfig({ drafts: { enabled: false } });

      expect(unsubscribeDraftEvents).toHaveBeenCalledTimes(1);
      expect(registerDraftEventSubscriptionsSpy).not.toHaveBeenCalled();
    });
  });
});

describe('MessageComposer submit lifecycle', () => {
  const withText = (messageComposer: MessageComposer, text = 'hello') => {
    messageComposer.textComposer.state.partialNext({ text });
  };

  it('clears before awaiting the request, not after', async () => {
    const { messageComposer, mockChannel } = setup();
    withText(messageComposer);

    let textWhileInFlight: string | undefined;
    vi.spyOn(mockChannel.messageOperations, 'send').mockImplementation(async () => {
      textWhileInFlight = messageComposer.textComposer.text;
    });

    await messageComposer.send();

    // The request lasts a round trip; clearing at the end leaves that window for the user's next
    // keystrokes to race the clear.
    expect(textWhileInFlight).toBe('');
  });

  it('does not put the composition back when the send fails', async () => {
    const { messageComposer, mockChannel } = setup();
    withText(messageComposer);
    vi.spyOn(mockChannel.messageOperations, 'send').mockRejectedValue(new Error('nope'));

    const sent = await messageComposer.send();

    // The message is already in the list marked `failed` with a retry affordance. Restoring here
    // would leave the same content - and the same attachment upload ids - owned in two places.
    expect(sent).toBe('failed');
    expect(messageComposer.textComposer.text).toBe('');
  });

  it('reports a send failure through client.notifications rather than rejecting', async () => {
    const { messageComposer, mockChannel } = setup();
    withText(messageComposer);
    const addError = vi.spyOn(messageComposer.client.notifications, 'addError');
    vi.spyOn(mockChannel.messageOperations, 'send').mockRejectedValue(new Error('nope'));

    await expect(messageComposer.send()).resolves.toBe('failed');

    expect(addError).toHaveBeenCalledWith(
      expect.objectContaining({
        options: expect.objectContaining({ type: 'api:message:send:failed' }),
      }),
    );
  });

  it('reports a send the server already has as sent', async () => {
    const { messageComposer, mockChannel } = setup();
    withText(messageComposer);
    const addError = vi.spyOn(messageComposer.client.notifications, 'addError');
    let messageId: string | undefined;
    stubSendRequest(mockChannel, async ({ localMessage }) => {
      messageId = localMessage.id;
      throw Object.assign(
        new Error(
          `SendMessage failed with error: "a message with ID ${messageId} already exists"`,
        ),
        { code: 4 },
      );
    });

    await expect(messageComposer.send()).resolves.toBe('sent');

    expect(addError).not.toHaveBeenCalled();
    expect(mockChannel.messagePaginator.getItem(messageId!)?.status).toBe('received');
  });

  it('reports a send whose server copy arrived before a timeout as sent', async () => {
    const { messageComposer, mockChannel } = setup();
    withText(messageComposer);
    const addError = vi.spyOn(messageComposer.client.notifications, 'addError');
    let messageId: string | undefined;
    stubSendRequest(mockChannel, async ({ localMessage }) => {
      messageId = localMessage.id;
      // The server's `message.new` arrives before the client gives up on the request.
      mockChannel.messagePaginator.ingestItem({ ...localMessage, status: 'received' });
      throw new Error('timeout of 3000ms exceeded');
    });

    await expect(messageComposer.send()).resolves.toBe('sent');

    expect(addError).not.toHaveBeenCalled();
    expect(mockChannel.messagePaginator.getItem(messageId!)?.status).toBe('received');
  });

  it('returns false and sends nothing when there is nothing to compose', async () => {
    const { messageComposer, mockChannel } = setup();
    const send = vi
      .spyOn(mockChannel.messageOperations, 'send')
      .mockResolvedValue(undefined);

    const sent = await messageComposer.send();

    // Told apart from a failed request: nothing left the composer, so a caller must not treat this
    // as content that now lives in the message list.
    expect(sent).toBe('nothing-to-send');
    expect(send).not.toHaveBeenCalled();
  });

  it('sends a bounced message opened for editing again as a new message', async () => {
    const bounced = {
      id: 'bounced-message-id',
      type: 'error',
      text: 'bounced',
      attachments: [],
      mentioned_users: [],
    };
    const { messageComposer, mockChannel } = setup({ composition: bounced });
    const send = vi
      .spyOn(mockChannel.messageOperations, 'send')
      .mockResolvedValue(undefined);
    withText(messageComposer, 'fixed');

    await expect(messageComposer.send()).resolves.toBe('sent');

    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0][0].localMessage.text).toBe('fixed');
  });

  it('sends nothing while a message is being edited', async () => {
    const edited = {
      id: 'edited-message-id',
      type: 'regular',
      text: 'before',
      attachments: [],
      mentioned_users: [],
    };
    const { messageComposer, mockChannel } = setup({ composition: edited });
    const send = vi
      .spyOn(mockChannel.messageOperations, 'send')
      .mockResolvedValue(undefined);
    withText(messageComposer, 'after');

    await expect(messageComposer.send()).resolves.toBe('nothing-to-send');

    expect(send).not.toHaveBeenCalled();
  });

  it('keeps drafted content and releases only the poll when submitting a poll message', async () => {
    const { messageComposer, mockChannel } = setup({ channelConfig: { polls: true } });
    withText(messageComposer, 'vote please');
    messageComposer.state.partialNext({ pollId: 'poll-1' });
    const send = vi
      .spyOn(mockChannel.messageOperations, 'send')
      .mockResolvedValue(undefined);

    expect(messageComposer.retainsCompositionOnSubmit).toBe(true);

    await messageComposer.send();

    expect(send.mock.calls[0][0].message).toEqual({
      id: expect.any(String),
      poll_id: 'poll-1',
    });
    expect(messageComposer.pollId).toBeNull();
    expect(messageComposer.textComposer.text).toBe('vote please');
  });

  it('sends the poll with the text once the poll-only middleware is removed, and clears', async () => {
    const { messageComposer, mockChannel } = setup({ channelConfig: { polls: true } });
    messageComposer.compositionMiddlewareExecutor.remove(
      POLL_ONLY_COMPOSITION_MIDDLEWARE_ID,
    );
    withText(messageComposer, 'vote please');
    messageComposer.state.partialNext({ pollId: 'poll-1' });
    const send = vi
      .spyOn(mockChannel.messageOperations, 'send')
      .mockResolvedValue(undefined);

    expect(messageComposer.retainsCompositionOnSubmit).toBe(false);

    await messageComposer.send();

    expect(send.mock.calls[0][0].message).toMatchObject({
      poll_id: 'poll-1',
      text: 'vote please',
    });
    expect(messageComposer.pollId).toBeNull();
    expect(messageComposer.textComposer.text).toBe('');
  });

  it('routes an update through messageOperations.update', async () => {
    const { messageComposer, mockChannel } = setup();
    withText(messageComposer);
    const update = vi
      .spyOn(mockChannel.messageOperations, 'update')
      .mockResolvedValue(undefined);

    const updated = await messageComposer.update();

    expect(updated).toBe('sent');
    expect(update).toHaveBeenCalledTimes(1);
  });

  it('reports an update failure through client.notifications', async () => {
    const { messageComposer, mockChannel } = setup();
    withText(messageComposer);
    const addError = vi.spyOn(messageComposer.client.notifications, 'addError');
    vi.spyOn(mockChannel.messageOperations, 'update').mockRejectedValue(
      new Error('nope'),
    );

    await expect(messageComposer.update()).resolves.toBe('failed');

    expect(addError).toHaveBeenCalledWith(
      expect.objectContaining({
        options: expect.objectContaining({ type: 'api:message:update:failed' }),
      }),
    );
  });

  it('reports an update rejected because the edit window has passed', async () => {
    const { messageComposer, mockChannel } = setup();
    withText(messageComposer);
    const addError = vi.spyOn(messageComposer.client.notifications, 'addError');
    vi.spyOn(mockChannel.messageOperations, 'update').mockRejectedValue(
      Object.assign(new Error('This message can no longer be edited'), {
        code: 142,
        status: 403,
      }),
    );

    await expect(messageComposer.update()).resolves.toBe('failed');

    expect(addError).toHaveBeenCalledWith(
      expect.objectContaining({
        options: expect.objectContaining({ type: 'api:message:update:window-expired' }),
      }),
    );
  });
});

describe('MessageComposerConfig.retainCompositionOnSubmit', () => {
  it('retains for a poll message by default', () => {
    const { messageComposer } = setup({ channelConfig: { polls: true } });
    expect(messageComposer.retainsCompositionOnSubmit).toBe(false);

    messageComposer.state.partialNext({ pollId: 'poll-1' });
    expect(messageComposer.retainsCompositionOnSubmit).toBe(true);
  });

  it('does not retain for a poll while the chain sends polls with the message', () => {
    const { messageComposer } = setup({ channelConfig: { polls: true } });
    messageComposer.compositionMiddlewareExecutor.remove(
      POLL_ONLY_COMPOSITION_MIDDLEWARE_ID,
    );

    messageComposer.state.partialNext({ pollId: 'poll-1' });
    expect(messageComposer.retainsCompositionOnSubmit).toBe(false);
  });

  it('leaves edit mode after updating a message that has a poll', async () => {
    const { messageComposer } = setup({
      channelConfig: { polls: true },
      composition: {
        attachments: [],
        id: 'm1',
        mentioned_users: [],
        poll_id: 'poll-1',
        text: 'please vote',
        type: 'regular',
        user: { id: 'user-id' },
      } as unknown as LocalMessage,
    });
    vi.spyOn(messageComposer.channel.messageOperations, 'update').mockResolvedValue(
      undefined,
    );

    expect(messageComposer.pollId).toBe('poll-1');
    expect(messageComposer.retainsCompositionOnSubmit).toBe(false);

    messageComposer.textComposer.state.partialNext({ text: 'please vote (edited)' });
    await messageComposer.update();

    expect(messageComposer.editedMessage).toBeFalsy();
    expect(messageComposer.textComposer.text).toBe('');
  });

  it('does not retain for a thread reply that carries a poll', () => {
    const { mockChannel, mockClient } = setup();
    const mockThread = getThread(mockChannel, mockClient, 'test-thread-id');
    const { messageComposer } = setup({
      channelConfig: { polls: true },
      compositionContext: mockThread,
    });

    messageComposer.state.partialNext({ pollId: 'poll-1' });
    expect(messageComposer.retainsCompositionOnSubmit).toBe(false);
  });

  it('lets an integrator decide, receiving the composer', async () => {
    const retainCompositionOnSubmit = vi.fn(
      (composer: MessageComposer) => composer.textComposer.text === 'keep me',
    );
    const { messageComposer, mockChannel } = setup({
      config: { retainCompositionOnSubmit },
    });
    vi.spyOn(mockChannel.messageOperations, 'send').mockResolvedValue(undefined);

    messageComposer.textComposer.state.partialNext({ text: 'keep me' });
    await messageComposer.send();

    expect(retainCompositionOnSubmit).toHaveBeenCalledWith(messageComposer);
    expect(messageComposer.textComposer.text).toBe('keep me');
  });

  it('clears when the integrator declines to retain', async () => {
    const { messageComposer, mockChannel } = setup({
      config: { retainCompositionOnSubmit: () => false },
    });
    vi.spyOn(mockChannel.messageOperations, 'send').mockResolvedValue(undefined);

    messageComposer.textComposer.state.partialNext({ text: 'let me go' });
    await messageComposer.send();

    expect(messageComposer.textComposer.text).toBe('');
  });
});

describe('MessageComposer poll release on submit', () => {
  const sendSucceeds = (mockChannel: Channel) =>
    vi.spyOn(mockChannel.messageOperations, 'send').mockResolvedValue(undefined);

  it('detaches the poll that was submitted', () => {
    const { messageComposer, mockChannel } = setup({ channelConfig: { polls: true } });
    sendSucceeds(mockChannel);
    messageComposer.state.partialNext({ pollId: 'poll-1' });

    return messageComposer.send().then(() => {
      // While `pollId` is set every composition becomes a poll-only message, so a composer left
      // bound to a spent poll would nullify anything typed next and re-send the same poll.
      expect(messageComposer.pollId).toBeNull();
    });
  });

  it('always submits a poll it holds, which is what makes detaching it safe', async () => {
    // `createMessageComposerStateCompositionMiddleware` copies a set `pollId` onto the composition
    // in every context - thread and edit included, where the poll-only middleware forwards. So a
    // poll that exists is always a poll that went out, and there is no case where releasing the
    // composer discards one the submission did not carry.
    const { mockChannel, mockClient } = setup();
    const mockThread = getThread(mockChannel, mockClient, 'test-thread-id');
    const { messageComposer } = setup({
      channelConfig: { polls: true },
      compositionContext: mockThread,
    });

    messageComposer.textComposer.state.partialNext({ text: 'a thread reply' });
    messageComposer.state.partialNext({ pollId: 'poll-1' });

    const composition = await messageComposer.compose();

    expect(composition?.message?.poll_id).toBe('poll-1');
  });
});
