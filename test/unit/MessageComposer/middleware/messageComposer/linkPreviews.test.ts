import { describe, expect, it, vi } from 'vitest';
import { StreamChat } from '../../../../../src/client';
import {
  LinkPreview,
  LinkPreviewStatus,
} from '../../../../../src/messageComposer/linkPreviewsManager';
import { MessageComposer } from '../../../../../src/messageComposer/messageComposer';
import {
  createDraftLinkPreviewsCompositionMiddleware,
  createLinkPreviewsCompositionMiddleware,
} from '../../../../../src/messageComposer/middleware/messageComposer/linkPreviews';
import {
  DraftMessage,
  DraftResponse,
  LinkPreviewsManagerConfig,
  LocalMessage,
  MessageComposerMiddlewareState,
  MessageDraftComposerMiddlewareValueState,
  MiddlewareStatus,
} from '../../../../../src';
import { formatMessage } from '../../../../../src/utils';
import { generateMsg } from '../../../test-utils/generateMessage';
import { getClientWithUser } from '../../../test-utils/getClient';
import { stubServerConfig } from '../../../test-utils/stubServerConfig';
import { convertDateToTimestamp } from '../../../test-utils/time';

const enrichURLReturnValue = {
  asset_url: 'https://example.com/image.jpg',
  author_link: 'https://example.com/author',
  author_name: 'Example Author',
  image_url: 'https://example.com/image.jpg',
  og_scrape_url: 'https://example.com',
  text: 'Example description',
  thumb_url: 'https://example.com/thumb.jpg',
  title: 'Example',
  title_link: 'https://example.com',
  type: 'article',
  duration: '100',
};

const setupHandlerParams = (initialState: MessageComposerMiddlewareState) => {
  return {
    state: initialState,
    next: async (state: MessageComposerMiddlewareState) => ({ state }),
    complete: async (state: MessageComposerMiddlewareState) => ({
      state,
      status: 'complete' as MiddlewareStatus,
    }),
    discard: async () => ({ state: initialState, status: 'discard' as MiddlewareStatus }),
    forward: async () => ({ state: initialState }),
  };
};

const setupHandlerParamsDraft = (
  initialState: MessageDraftComposerMiddlewareValueState,
) => {
  return {
    state: initialState,
    next: async (state: MessageDraftComposerMiddlewareValueState) => ({ state }),
    complete: async (state: MessageDraftComposerMiddlewareValueState) => ({
      state,
      status: 'complete' as MiddlewareStatus,
    }),
    discard: async () => ({ state: initialState, status: 'discard' as MiddlewareStatus }),
    forward: async () => ({ state: initialState }),
  };
};

const setup = ({
  composition,
  config,
}: {
  composition?: DraftResponse | LocalMessage;
  config?: Partial<LinkPreviewsManagerConfig>;
  message?: DraftMessage | LocalMessage;
} = {}) => {
  vi.clearAllMocks();

  const mockClient = getClientWithUser({ id: 'user' });

  mockClient.getOG = vi.fn().mockResolvedValue(enrichURLReturnValue);

  const mockChannel = mockClient.channelManager.ensure({
    type: 'messaging',
    id: 'test-channel',
    data: {
      members: [],
    },
  });
  stubServerConfig(mockChannel, { url_enrichment: true });
  const messageComposer = new MessageComposer({
    client: mockClient,
    composition,
    compositionContext: mockChannel,
    config: { linkPreviews: config },
  });

  const linkPreviewsMiddleware = createLinkPreviewsCompositionMiddleware(messageComposer);

  return { linkPreviewsMiddleware, messageComposer };
};

describe('stream-io/message-composer-middleware/link-previews', () => {
  it('should keep message attachments empty if not link previews are available', async () => {
    const { linkPreviewsMiddleware } = setup();
    const result = await linkPreviewsMiddleware.handlers.compose(
      setupHandlerParams({
        message: {
          id: 'test-id',
          parent_id: undefined,
          type: 'regular',
        },
        localMessage: {
          attachments: [],
          created_at: convertDateToTimestamp(new Date()),
          deleted_at: null,
          error: undefined,
          id: 'test-id',
          mentioned_users: [],
          parent_id: undefined,
          pinned_at: null,
          reaction_groups: null,
          status: 'sending',
          text: '',
          type: 'regular',
          updated_at: convertDateToTimestamp(new Date()),
        },
        sendOptions: {},
      }),
    );

    expect(result.status).toBeUndefined;
    expect(result.state.message.attachments ?? []).toHaveLength(0);
    expect(result.state.localMessage.attachments ?? []).toHaveLength(0);
    expect(result.state.sendOptions.skip_enrich_url).toBeUndefined();
  });

  it('should add loaded preview to message attachments', async () => {
    const { linkPreviewsMiddleware, messageComposer } = setup();
    messageComposer.linkPreviewsManager.state.next({
      previews: new Map([
        [
          'https://example.com',
          {
            asset_url: 'https://example.com/image.jpg',
            author_link: 'https://example.com/author',
            author_name: 'Example Author',
            image_url: 'https://example.com/image.jpg',
            og_scrape_url: 'https://example.com',
            text: 'Example description',
            thumb_url: 'https://example.com/thumb.jpg',
            title: 'Example',
            title_link: 'https://example.com',
            type: 'article',
            status: LinkPreviewStatus.LOADED,
          },
        ],
      ]),
    });

    const result = await linkPreviewsMiddleware.handlers.compose(
      setupHandlerParams({
        message: {
          id: 'test-id',
          parent_id: undefined,
          type: 'regular',
        },
        localMessage: {
          attachments: [],
          created_at: convertDateToTimestamp(new Date()),
          deleted_at: null,
          error: undefined,
          id: 'test-id',
          mentioned_users: [],
          parent_id: undefined,
          pinned_at: null,
          reaction_groups: null,
          status: 'sending',
          text: 'https://example.com',
          type: 'regular',
          updated_at: convertDateToTimestamp(new Date()),
        },
        sendOptions: {},
      }),
    );

    expect(result.status).toBeUndefined;
    expect(result.state.message.attachments ?? []).toHaveLength(1);
    expect(result.state.localMessage.attachments ?? []).toHaveLength(1);
    expect((result.state.message.attachments ?? [])[0].type).toBe('article');
    expect((result.state.localMessage.attachments ?? [])[0].type).toBe('article');
    expect(result.state.sendOptions.skip_enrich_url).toBe(true);
  });

  it('should handle message with loading link preview', async () => {
    const { linkPreviewsMiddleware, messageComposer } = setup();
    messageComposer.linkPreviewsManager.state.next({
      previews: new Map([
        [
          'https://example.com',
          {
            asset_url: 'https://example.com/image.jpg',
            author_link: 'https://example.com/author',
            author_name: 'Example Author',
            image_url: 'https://example.com/image.jpg',
            og_scrape_url: 'https://example.com',
            text: 'Example description',
            thumb_url: 'https://example.com/thumb.jpg',
            title: 'Example',
            title_link: 'https://example.com',
            type: 'article',
            status: LinkPreviewStatus.LOADING,
          },
        ],
      ]),
    });

    const result = await linkPreviewsMiddleware.handlers.compose(
      setupHandlerParams({
        message: {
          id: 'test-id',
          parent_id: undefined,
          type: 'regular',
        },
        localMessage: {
          attachments: [],
          created_at: convertDateToTimestamp(new Date()),
          deleted_at: null,
          error: undefined,
          id: 'test-id',
          mentioned_users: [],
          parent_id: undefined,
          pinned_at: null,
          reaction_groups: null,
          status: 'sending',
          text: 'https://example.com',
          type: 'regular',
          updated_at: convertDateToTimestamp(new Date()),
        },
        sendOptions: {},
      }),
    );

    expect(result.status).toBeUndefined;
    expect(result.state.message.attachments ?? []).toHaveLength(0);
    expect(result.state.localMessage.attachments ?? []).toHaveLength(0);
  });

  it('should handle message with failed link preview', async () => {
    const { linkPreviewsMiddleware, messageComposer } = setup();
    messageComposer.linkPreviewsManager.state.next({
      previews: new Map([
        [
          'https://example.com',
          {
            asset_url: 'https://example.com/image.jpg',
            author_link: 'https://example.com/author',
            author_name: 'Example Author',
            image_url: 'https://example.com/image.jpg',
            og_scrape_url: 'https://example.com',
            text: 'Example description',
            thumb_url: 'https://example.com/thumb.jpg',
            title: 'Example',
            title_link: 'https://example.com',
            type: 'article',
            status: LinkPreviewStatus.FAILED,
          },
        ],
      ]),
    });

    // Set up the previews in the manager
    const result = await linkPreviewsMiddleware.handlers.compose(
      setupHandlerParams({
        message: {
          id: 'test-id',
          parent_id: undefined,
          type: 'regular',
        },
        localMessage: {
          attachments: [],
          created_at: convertDateToTimestamp(new Date()),
          deleted_at: null,
          error: undefined,
          id: 'test-id',
          mentioned_users: [],
          parent_id: undefined,
          pinned_at: null,
          reaction_groups: null,
          status: 'sending',
          text: 'https://example.com',
          type: 'regular',
          updated_at: convertDateToTimestamp(new Date()),
        },
        sendOptions: {},
      }),
    );

    expect(result.status).toBeUndefined;
    expect(result.state.message.attachments ?? []).toHaveLength(0);
    expect(result.state.localMessage.attachments ?? []).toHaveLength(0);
  });

  it('should handle message with dismissed link preview', async () => {
    const { linkPreviewsMiddleware, messageComposer } = setup();
    messageComposer.linkPreviewsManager.state.next({
      previews: new Map([
        [
          'https://example.com',
          {
            asset_url: 'https://example.com/image.jpg',
            author_link: 'https://example.com/author',
            author_name: 'Example Author',
            image_url: 'https://example.com/image.jpg',
            og_scrape_url: 'https://example.com',
            text: 'Example description',
            thumb_url: 'https://example.com/thumb.jpg',
            title: 'Example',
            title_link: 'https://example.com',
            type: 'article',
            status: LinkPreviewStatus.DISMISSED,
          },
        ],
      ]),
    });

    const result = await linkPreviewsMiddleware.handlers.compose(
      setupHandlerParams({
        message: {
          id: 'test-id',
          parent_id: undefined,
          type: 'regular',
        },
        localMessage: {
          attachments: [],
          created_at: convertDateToTimestamp(new Date()),
          deleted_at: null,
          error: undefined,
          id: 'test-id',
          mentioned_users: [],
          parent_id: undefined,
          pinned_at: null,
          reaction_groups: null,
          status: 'sending',
          text: 'https://example.com',
          type: 'regular',
          updated_at: convertDateToTimestamp(new Date()),
        },
        sendOptions: {},
      }),
    );

    expect(result.status).toBeUndefined;
    expect(result.state.message.attachments ?? []).toHaveLength(0);
    expect(result.state.localMessage.attachments ?? []).toHaveLength(0);
    // the server must not enrich the URL of a dismissed preview
    expect(result.state.sendOptions).toEqual({ skip_enrich_url: true });
  });

  it('should handle message with multiple link previews and skip url enrichment server-side if some were dismissed', async () => {
    const { linkPreviewsMiddleware, messageComposer } = setup();
    messageComposer.linkPreviewsManager.state.next({
      previews: new Map([
        [
          'https://example1.com',
          {
            asset_url: 'https://example1.com/image.jpg',
            author_link: 'https://example1.com/author',
            author_name: 'Example Author 1',
            image_url: 'https://example1.com/image.jpg',
            og_scrape_url: 'https://example1.com',
            text: 'Example description 1',
            thumb_url: 'https://example1.com/thumb.jpg',
            title: 'Example 1',
            title_link: 'https://example1.com',
            type: 'article',
            status: LinkPreviewStatus.LOADED,
          },
        ],
        [
          'https://example2.com',
          {
            asset_url: 'https://example2.com/image.jpg',
            author_link: 'https://example2.com/author',
            author_name: 'Example Author 2',
            image_url: 'https://example2.com/image.jpg',
            og_scrape_url: 'https://example2.com',
            text: 'Example description 2',
            thumb_url: 'https://example2.com/thumb.jpg',
            title: 'Example 2',
            title_link: 'https://example2.com',
            type: 'article',
            status: LinkPreviewStatus.LOADED,
          },
        ],
        [
          'https://example3.com',
          {
            asset_url: 'https://example3.com/image.jpg',
            author_link: 'https://example3.com/author',
            author_name: 'Example Author 3',
            image_url: 'https://example3.com/image.jpg',
            og_scrape_url: 'https://example3.com',
            text: 'Example description 3',
            thumb_url: 'https://example3.com/thumb.jpg',
            title: 'Example 3',
            title_link: 'https://example3.com',
            type: 'article',
            status: LinkPreviewStatus.DISMISSED,
          },
        ],
      ]),
    });

    const result = await linkPreviewsMiddleware.handlers.compose(
      setupHandlerParams({
        message: {
          id: 'test-id',
          parent_id: undefined,
          type: 'regular',
        },
        localMessage: {
          attachments: [],
          created_at: convertDateToTimestamp(new Date()),
          deleted_at: null,
          error: undefined,
          id: 'test-id',
          mentioned_users: [],
          parent_id: undefined,
          pinned_at: null,
          reaction_groups: null,
          status: 'sending',
          text: 'https://example1.com https://example2.com https://example3.com',
          type: 'regular',
          updated_at: convertDateToTimestamp(new Date()),
        },
        sendOptions: {},
      }),
    );

    expect(result.status).toBeUndefined;
    expect(result.state.message.attachments ?? []).toHaveLength(2);
    expect(result.state.localMessage.attachments ?? []).toHaveLength(2);
    expect((result.state.message.attachments ?? [])[0].type).toBe('article');
    expect((result.state.message.attachments ?? [])[1].type).toBe('article');
    expect(result.state.sendOptions.skip_enrich_url).toBe(true);
  });

  it('should not skip url enrichment server-side if not all previews could be loaded and none has been dismissed', async () => {
    const { linkPreviewsMiddleware, messageComposer } = setup();
    messageComposer.linkPreviewsManager.state.next({
      previews: new Map([
        [
          'https://example1.com',
          {
            asset_url: 'https://example1.com/image.jpg',
            author_link: 'https://example1.com/author',
            author_name: 'Example Author 1',
            image_url: 'https://example1.com/image.jpg',
            og_scrape_url: 'https://example1.com',
            text: 'Example description 1',
            thumb_url: 'https://example1.com/thumb.jpg',
            title: 'Example 1',
            title_link: 'https://example1.com',
            type: 'article',
            status: LinkPreviewStatus.LOADED,
          },
        ],
        [
          'https://example2.com',
          {
            asset_url: 'https://example2.com/image.jpg',
            author_link: 'https://example2.com/author',
            author_name: 'Example Author 2',
            image_url: 'https://example2.com/image.jpg',
            og_scrape_url: 'https://example2.com',
            text: 'Example description 2',
            thumb_url: 'https://example2.com/thumb.jpg',
            title: 'Example 2',
            title_link: 'https://example2.com',
            type: 'article',
            status: LinkPreviewStatus.LOADING,
          },
        ],
      ]),
    });

    const result = await linkPreviewsMiddleware.handlers.compose(
      setupHandlerParams({
        message: {
          id: 'test-id',
          parent_id: undefined,
          type: 'regular',
        },
        localMessage: {
          attachments: [],
          created_at: convertDateToTimestamp(new Date()),
          deleted_at: null,
          error: undefined,
          id: 'test-id',
          mentioned_users: [],
          parent_id: undefined,
          pinned_at: null,
          reaction_groups: null,
          status: 'sending',
          text: 'https://example1.com https://example2.com',
          type: 'regular',
          updated_at: convertDateToTimestamp(new Date()),
        },
        sendOptions: {},
      }),
    );

    expect(result.status).toBeUndefined;
    expect(result.state.message.attachments ?? []).toHaveLength(0); // will be added server-side
    expect(result.state.localMessage.attachments ?? []).toHaveLength(0);
    expect(result.state.sendOptions.skip_enrich_url).toBeUndefined;
  });

  it('should add link previews to existing attachments array', async () => {
    const { linkPreviewsMiddleware, messageComposer } = setup();
    messageComposer.linkPreviewsManager.state.next({
      previews: new Map([
        [
          'https://example.com',
          {
            asset_url: 'https://example.com/image.jpg',
            author_link: 'https://example.com/author',
            author_name: 'Example Author',
            image_url: 'https://example.com/image.jpg',
            og_scrape_url: 'https://example.com',
            text: 'Example description',
            thumb_url: 'https://example.com/thumb.jpg',
            title: 'Example',
            title_link: 'https://example.com',
            type: 'article',
            status: LinkPreviewStatus.LOADED,
          },
        ],
      ]),
    });

    const result = await linkPreviewsMiddleware.handlers.compose(
      setupHandlerParams({
        message: {
          attachments: [
            {
              type: 'image',
              image_url: 'https://example.com/image.jpg',
            },
          ],
          id: 'test-id',
          parent_id: undefined,
          type: 'regular',
        },
        localMessage: {
          attachments: [
            {
              type: 'image',
              image_url: 'https://example.com/image.jpg',
            },
          ],
          created_at: convertDateToTimestamp(new Date()),
          deleted_at: null,
          error: undefined,
          id: 'test-id',
          mentioned_users: [],
          parent_id: undefined,
          pinned_at: null,
          reaction_groups: null,
          status: 'sending',
          text: 'https://example.com',
          type: 'regular',
          updated_at: convertDateToTimestamp(new Date()),
        },
        sendOptions: {},
      }),
    );

    expect(result.status).toBeUndefined;
    expect(result.state.message.attachments ?? []).toHaveLength(2);
    expect(result.state.localMessage.attachments ?? []).toHaveLength(2);
    expect((result.state.message.attachments ?? [])[0].type).toBe('image');
    expect((result.state.localMessage.attachments ?? [])[0].type).toBe('image');
    expect((result.state.message.attachments ?? [])[1].type).toBe('article');
    expect((result.state.localMessage.attachments ?? [])[1].type).toBe('article');
  });

  describe('when the two payloads carry different attachments', () => {
    // What `createAttachmentsCompositionMiddleware` leaves behind with
    // `AttachmentManagerConfig.pendingUploadsEnabled` on: the resolved upload is in both
    // payloads, the one still in flight only in `localMessage`, where it keeps the
    // `localMetadata` that `settlePendingAttachmentUploads` needs to await or retry it.
    const resolvedUpload = {
      type: 'image',
      image_url: 'https://example.com/done.jpg',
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

    const divergedState = (): MessageComposerMiddlewareState => ({
      message: {
        attachments: [resolvedUpload],
        id: 'test-id',
        parent_id: undefined,
        type: 'regular',
      },
      localMessage: {
        attachments: [resolvedUpload, pendingUpload],
        created_at: convertDateToTimestamp(new Date()),
        deleted_at: null,
        error: undefined,
        id: 'test-id',
        mentioned_users: [],
        parent_id: undefined,
        pinned_at: null,
        reaction_groups: null,
        status: 'sending',
        text: 'no url here',
        type: 'regular',
        updated_at: convertDateToTimestamp(new Date()),
      },
      sendOptions: {},
    });

    it('should leave both attachments arrays intact when there are no link previews', async () => {
      const { linkPreviewsMiddleware } = setup();

      const result = await linkPreviewsMiddleware.handlers.compose(
        setupHandlerParams(divergedState()),
      );

      expect(result.state.message.attachments).toEqual([resolvedUpload]);
      expect(result.state.localMessage.attachments).toEqual([
        resolvedUpload,
        pendingUpload,
      ]);
    });

    it('should append the link preview to each payload without merging them', async () => {
      const { linkPreviewsMiddleware, messageComposer } = setup();
      messageComposer.linkPreviewsManager.state.next({
        previews: new Map([
          [
            'https://example.com',
            {
              ...enrichURLReturnValue,
              status: LinkPreviewStatus.LOADED,
            } as LinkPreview,
          ],
        ]),
      });

      const result = await linkPreviewsMiddleware.handlers.compose(
        setupHandlerParams(divergedState()),
      );

      expect(result.state.message.attachments).toHaveLength(2);
      expect((result.state.message.attachments ?? [])[0]).toEqual(resolvedUpload);
      expect((result.state.message.attachments ?? [])[1].type).toBe('article');

      expect(result.state.localMessage.attachments).toHaveLength(3);
      expect((result.state.localMessage.attachments ?? [])[0]).toEqual(resolvedUpload);
      expect((result.state.localMessage.attachments ?? [])[1]).toEqual(pendingUpload);
      expect((result.state.localMessage.attachments ?? [])[2].type).toBe('article');
    });
  });
});

const setupForDraft = ({
  composition,
  config,
}: {
  composition?: DraftResponse | LocalMessage;
  config?: Partial<LinkPreviewsManagerConfig>;
  message?: DraftMessage | LocalMessage;
} = {}) => {
  vi.clearAllMocks();

  const mockClient = getClientWithUser({ id: 'user' });
  mockClient.getOG = vi.fn().mockResolvedValue(enrichURLReturnValue);

  const mockChannel = mockClient.channelManager.ensure({
    type: 'messaging',
    id: 'test-channel',
    data: {
      members: [],
    },
  });
  stubServerConfig(mockChannel, { url_enrichment: true });
  const messageComposer = new MessageComposer({
    client: mockClient,
    composition,
    compositionContext: mockChannel,
    config: { linkPreviews: config },
  });

  const linkPreviewsMiddleware =
    createDraftLinkPreviewsCompositionMiddleware(messageComposer);

  return { linkPreviewsMiddleware, mockClient, mockChannel, messageComposer };
};
describe('stream-io/message-composer-middleware/draft-link-previews', () => {
  it('should handle draft without link previews', async () => {
    const { linkPreviewsMiddleware } = setupForDraft();
    const result = await linkPreviewsMiddleware.handlers.compose(
      setupHandlerParamsDraft({
        draft: {
          text: '',
        },
      }),
    );

    expect(result.status).toBeUndefined();
    expect(result.state.draft.attachments).toBeUndefined();
  });

  it('should initiate from draft with loaded link previews', async () => {
    const { linkPreviewsMiddleware, messageComposer } = setupForDraft();
    const linkPreview: LinkPreview = {
      status: LinkPreviewStatus.LOADED,
      type: 'article',
      title: 'Example Article',
      text: 'Example description',
      image_url: 'https://example.com/image.jpg',
      og_scrape_url: 'https://example.com',
      asset_url: 'https://example.com/asset.jpg',
      author_link: 'https://example.com/author',
      author_name: 'Example Author',
      thumb_url: 'https://example.com/thumb.jpg',
      title_link: 'https://example.com',
    };

    vi.spyOn(
      messageComposer.linkPreviewsManager,
      'loadedPreviews',
      'get',
    ).mockReturnValue([linkPreview]);

    const result = await linkPreviewsMiddleware.handlers.compose(
      setupHandlerParamsDraft({
        draft: {
          text: '',
        },
      }),
    );

    expect(result.status).toBeUndefined();
    expect(result.state.draft.attachments).toHaveLength(1);
    expect(result.state.draft.attachments![0].type).toBe('article');
    expect(result.state.draft.attachments![0].title).toBe('Example Article');
    expect('state' in result.state.draft.attachments![0]).toBeFalsy();
  });

  it('should merge link previews with existing draft attachments', async () => {
    const { linkPreviewsMiddleware, messageComposer } = setupForDraft();
    const existingAttachment = {
      type: 'image',
      image_url: 'https://example.com/image.jpg',
    };

    const linkPreview: LinkPreview = {
      status: LinkPreviewStatus.LOADED,
      type: 'article',
      title: 'Example Article',
      text: 'Example description',
      image_url: 'https://example.com/article.jpg',
      og_scrape_url: 'https://example.com',
      asset_url: 'https://example.com/asset.jpg',
      author_link: 'https://example.com/author',
      author_name: 'Example Author',
      thumb_url: 'https://example.com/thumb.jpg',
      title_link: 'https://example.com',
    };

    vi.spyOn(
      messageComposer.linkPreviewsManager,
      'loadedPreviews',
      'get',
    ).mockReturnValue([linkPreview]);

    const result = await linkPreviewsMiddleware.handlers.compose(
      setupHandlerParamsDraft({
        draft: {
          text: '',
          attachments: [existingAttachment],
        },
      }),
    );

    expect(result.status).toBeUndefined();
    expect(result.state.draft.attachments).toHaveLength(2);
    expect(result.state.draft.attachments![0]).toEqual(existingAttachment);
    expect(result.state.draft.attachments![1].type).toBe('article');
    expect('state' in result.state.draft.attachments![1]).toBeFalsy();
  });

  it('should handle case when linkPreviewsManager is not available', async () => {
    const { messageComposer } = setupForDraft();
    messageComposer.linkPreviewsManager = undefined as any;
    const linkPreviewsMiddlewareWithUndefinedManager =
      createDraftLinkPreviewsCompositionMiddleware(messageComposer);

    const result = await linkPreviewsMiddlewareWithUndefinedManager.handlers.compose(
      setupHandlerParamsDraft({
        draft: {
          text: '',
        },
      }),
    );

    expect(result.status).toBeUndefined();
    expect(result.state.draft.attachments).toBeUndefined();
  });

  it('should call cancelURLEnrichment', async () => {
    const { linkPreviewsMiddleware, messageComposer } = setupForDraft();
    const cancelURLEnrichment = vi.fn();
    messageComposer.linkPreviewsManager.cancelURLEnrichment = cancelURLEnrichment;

    await linkPreviewsMiddleware.handlers.compose(
      setupHandlerParamsDraft({
        draft: {
          text: '',
        },
      }),
    );

    expect(cancelURLEnrichment).toHaveBeenCalled();
  });
});

describe('link previews of a composed message', () => {
  const keptUrl = 'https://kept.com';
  const removedUrl = 'https://removed.com';
  const attachments = [keptUrl, removedUrl].map((og_scrape_url) => ({
    custom: {},
    og_scrape_url,
  }));

  const messageWithLinks = formatMessage(
    generateMsg({ attachments, text: `${keptUrl} ${removedUrl}` }),
  );

  const setupWithRemovedLink = ({ composition }: { composition?: LocalMessage } = {}) => {
    const { messageComposer } = setup({ composition });
    messageComposer.linkPreviewsManager.initState({ message: messageWithLinks });
    messageComposer.registerSubscriptions();
    messageComposer.textComposer.setText(`${keptUrl} without the other link`);
    return messageComposer;
  };

  it('leave out a link removed right before sending', async () => {
    const composition = await setupWithRemovedLink().compose();

    expect(composition?.message.attachments).toEqual([attachments[0]]);
    expect(composition?.localMessage.attachments).toEqual([attachments[0]]);
  });

  it('leave out a link removed right before saving an edit', async () => {
    const composition = await setupWithRemovedLink({
      composition: messageWithLinks,
    }).compose();

    expect(composition?.message.id).toBe(messageWithLinks.id);
    expect(composition?.message.attachments).toEqual([attachments[0]]);
    expect(composition?.localMessage.attachments).toEqual([attachments[0]]);
  });

  it('leave out a link removed right before saving a draft', async () => {
    const composition = await setupWithRemovedLink().composeDraft();

    expect(composition?.draft.attachments).toEqual([attachments[0]]);
  });

  it('carry the custom data returned by getOG', async () => {
    const custom = { file_size: 100, mime_type: 'image/png' };
    const { messageComposer } = setup({ config: { debounceURLEnrichmentMs: 0 } });
    const { linkPreviewsManager } = messageComposer;
    vi.spyOn(messageComposer.client, 'getOG').mockResolvedValue({
      ...enrichURLReturnValue,
      custom,
    });
    messageComposer.registerSubscriptions();
    messageComposer.textComposer.setText(keptUrl);
    await vi.waitFor(() => expect(linkPreviewsManager.loadedPreviews).toHaveLength(1));

    const composition = await messageComposer.compose();

    expect(linkPreviewsManager.loadedPreviews[0].custom).toEqual(custom);
    expect(composition?.message.attachments?.[0].custom).toEqual(custom);
  });
});
