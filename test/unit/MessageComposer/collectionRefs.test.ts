import { describe, expect, it, vi } from 'vitest';
import {
  DraftResponse,
  LocalMessage,
  ScheduledMessageResponse,
  StreamChat,
} from '../../../src';
import { MessageComposer } from '../../../src/messageComposer/messageComposer';
import type { EnrichedCollectionResponse } from '../../../src/gen/models';
import { toScheduledMessagePayload } from '../../../src/scheduledMessages/composition';
import { msToNs, nowNs } from '../../../src/utils/time';

const user = { id: 'user-id', name: 'User Name' };

const collection = (ref: string): EnrichedCollectionResponse => {
  const [name, id] = ref.split(':');
  return { custom: { title: id }, id, name, status: 'ok' };
};

const setup = (
  composition?: ConstructorParameters<typeof MessageComposer>[0]['composition'],
) => {
  const client = new StreamChat('test-api-key');
  client.user = user;
  const channel = client.channelManager.ensure({
    id: 'test-channel-id',
    type: 'messaging',
  });
  vi.spyOn(channel, 'getClient').mockReturnValue(client);
  const messageComposer = new MessageComposer({
    client,
    composition,
    compositionContext: channel,
  });
  return { channel, client, messageComposer };
};

const editedMessage = (overrides: Partial<LocalMessage> = {}): LocalMessage => ({
  attachments: [],
  cid: 'messaging:test-channel-id',
  collection_refs: ['movies:dune', 'movies:alien'],
  collections: {
    'movies:alien': collection('movies:alien'),
    'movies:dune': collection('movies:dune'),
  },
  created_at: nowNs(),
  deleted_at: null,
  id: 'edited-message-id',
  mentioned_users: [],
  pinned_at: null,
  reaction_groups: null,
  status: 'received',
  text: 'Movie night',
  type: 'regular',
  updated_at: nowNs(),
  user,
  ...overrides,
});

describe('MessageComposer collection references', () => {
  it('starts with no references', () => {
    const { messageComposer } = setup();
    expect(messageComposer.collectionRefs).toEqual([]);
  });

  it('adds, deduplicates and removes references in order', () => {
    const { messageComposer } = setup();
    messageComposer.addCollectionRef('movies:dune');
    messageComposer.addCollectionRef('restaurants:noma');
    messageComposer.addCollectionRef('movies:dune');
    expect(messageComposer.collectionRefs).toEqual(['movies:dune', 'restaurants:noma']);

    messageComposer.setCollectionRefs(['a:1', 'b:2', 'a:1']);
    expect(messageComposer.collectionRefs).toEqual(['a:1', 'b:2']);

    messageComposer.removeCollectionRef('a:1');
    expect(messageComposer.collectionRefs).toEqual(['b:2']);
  });

  it('does not publish a state update for a no-op add or remove', () => {
    const { messageComposer } = setup();
    messageComposer.addCollectionRef('movies:dune');
    const listener = vi.fn();
    const unsubscribe = messageComposer.state.subscribe(listener);
    listener.mockClear();

    messageComposer.addCollectionRef('movies:dune');
    messageComposer.removeCollectionRef('movies:alien');

    expect(listener).not.toHaveBeenCalled();
    unsubscribe();
  });

  it('sends the references with a new message, and the optimistic copy reads them as unresolved', async () => {
    const { messageComposer } = setup();
    messageComposer.textComposer.setText('Tonight');
    messageComposer.addCollectionRef('movies:dune');

    const result = await messageComposer.compose();

    expect(result?.message.collection_refs).toEqual(['movies:dune']);
    expect(result?.localMessage.collection_refs).toEqual(['movies:dune']);
    expect(result?.localMessage.collections).toEqual({});
    expect(result?.message).not.toHaveProperty('collections');
  });

  it('sends no collection fields for a message without references', async () => {
    const { messageComposer } = setup();
    messageComposer.textComposer.setText('Tonight');

    const result = await messageComposer.compose();

    expect(result?.message).not.toHaveProperty('collection_refs');
    expect(result?.localMessage).not.toHaveProperty('collection_refs');
    expect(result?.localMessage).not.toHaveProperty('collections');
  });

  it('sends a message that has only references', async () => {
    const { messageComposer } = setup();
    expect(messageComposer.hasSendableData).toBe(false);

    messageComposer.addCollectionRef('movies:dune');

    expect(messageComposer.hasSendableData).toBe(true);
    expect(messageComposer.compositionIsEmpty).toBe(false);
    const result = await messageComposer.compose();
    expect(result?.message.collection_refs).toEqual(['movies:dune']);
    expect(result?.message.text ?? '').toBe('');
    expect(result?.localMessage.collection_refs).toEqual(['movies:dune']);
  });

  it('sends a message that has only references when pending uploads are allowed', () => {
    const { messageComposer } = setup();
    messageComposer.updateConfig({ attachments: { pendingUploadsEnabled: true } });

    messageComposer.addCollectionRef('movies:dune');

    expect(messageComposer.hasSendableData).toBe(true);
  });

  it('keeps a draft that has only references, and deletes it when the last one is removed', async () => {
    const { messageComposer } = setup();
    messageComposer.registerSubscriptions();
    const deleteDraft = vi.spyOn(messageComposer, 'deleteDraft').mockResolvedValue();

    messageComposer.addCollectionRef('movies:dune');
    const result = await messageComposer.composeDraft();
    expect(result?.draft.collection_refs).toEqual(['movies:dune']);
    expect(deleteDraft).not.toHaveBeenCalled();

    messageComposer.removeCollectionRef('movies:dune');
    expect(deleteDraft).toHaveBeenCalledTimes(1);
    expect(await messageComposer.composeDraft()).toBeUndefined();
  });

  it('restores the references of an edited message and keeps them on the edit', async () => {
    const message = editedMessage();
    const { messageComposer } = setup(message);
    expect(messageComposer.collectionRefs).toEqual(['movies:dune', 'movies:alien']);

    messageComposer.textComposer.setText('Movie night, updated');
    const result = await messageComposer.compose();

    expect(result?.localMessage.collection_refs).toEqual(['movies:dune', 'movies:alien']);
    expect(result?.localMessage.collections).toEqual(message.collections);
  });

  it('keeps resolved entries for kept references and leaves an added one unresolved', async () => {
    const message = editedMessage();
    const { messageComposer } = setup(message);

    messageComposer.removeCollectionRef('movies:alien');
    messageComposer.addCollectionRef('restaurants:noma');
    const result = await messageComposer.compose();

    expect(result?.localMessage.collection_refs).toEqual([
      'movies:dune',
      'restaurants:noma',
    ]);
    expect(result?.localMessage.collections).toEqual({
      'movies:dune': message.collections?.['movies:dune'],
    });
  });

  it('sends an empty list when an edit removes every reference', async () => {
    const { messageComposer } = setup(editedMessage());

    messageComposer.setCollectionRefs([]);
    const result = await messageComposer.compose();

    expect(result?.localMessage.collection_refs).toEqual([]);
    expect(result?.localMessage.collections).toEqual({});
  });

  it('restores the references of a draft and composes them into the draft', async () => {
    const draft: DraftResponse = {
      channel_cid: 'messaging:test-channel-id',
      created_at: msToNs(Date.now() - 60_000),
      message: {
        collection_refs: ['restaurants:noma'],
        id: 'draft-message-id',
        text: 'Dinner?',
      },
    };
    const { messageComposer } = setup(draft);
    messageComposer.registerSubscriptions();
    expect(messageComposer.collectionRefs).toEqual(['restaurants:noma']);

    // A reference change alone counts as a local change that the draft saves.
    messageComposer.addCollectionRef('movies:dune');
    const result = await messageComposer.composeDraft();

    expect(result?.draft.collection_refs).toEqual(['restaurants:noma', 'movies:dune']);
  });

  it('deletes a draft that held only references when the composition is cleared after a send', () => {
    const draft: DraftResponse = {
      channel_cid: 'messaging:test-channel-id',
      created_at: msToNs(Date.now() - 60_000),
      message: { collection_refs: ['movies:heat'], id: 'draft-message-id', text: '' },
    };
    const { channel, messageComposer } = setup(draft);
    messageComposer.updateConfig({ drafts: { enabled: true } });
    messageComposer.registerSubscriptions();
    const channelDeleteDraft = vi
      .spyOn(channel, 'deleteDraft')
      .mockResolvedValue({} as Awaited<ReturnType<typeof channel.deleteDraft>>);

    messageComposer.clear();

    expect(channelDeleteDraft).toHaveBeenCalledWith({ parent_id: undefined });
    expect(messageComposer.collectionRefs).toEqual([]);
    expect(messageComposer.draftId).toBeNull();
  });

  it('composes no references into a draft without them', async () => {
    const { messageComposer } = setup();
    messageComposer.textComposer.setText('Dinner?');

    const result = await messageComposer.composeDraft();

    expect(result?.draft).not.toHaveProperty('collection_refs');
  });

  it('clears the references with the rest of the composition', () => {
    const { messageComposer } = setup();
    messageComposer.addCollectionRef('movies:dune');

    messageComposer.clear();

    expect(messageComposer.collectionRefs).toEqual([]);
  });
  it('moves the references with the rest of the composition on transferTo', () => {
    const { client, messageComposer: source } = setup();
    const target = client.channelManager.ensure({
      id: 'other-channel-id',
      type: 'messaging',
    }).messageComposer;
    target.setCollectionRefs(['restaurants:noma']);
    source.textComposer.setText('Movie night');
    source.setCollectionRefs(['movies:dune']);

    source.transferTo(target);

    expect(target.textComposer.text).toBe('Movie night');
    expect(target.collectionRefs).toEqual(['movies:dune']);
    expect(source.collectionRefs).toEqual([]);
  });

  it('clears the target references when the transferred composition has none', () => {
    const { client, messageComposer: source } = setup();
    const target = client.channelManager.ensure({
      id: 'other-channel-id',
      type: 'messaging',
    }).messageComposer;
    target.setCollectionRefs(['restaurants:noma']);

    source.transferTo(target);

    expect(target.collectionRefs).toEqual([]);
  });
});

describe('scheduled message collection references', () => {
  const scheduledMessage = (collectionRefs?: string[]): ScheduledMessageResponse =>
    ({
      cid: 'messaging:test-channel-id',
      created_at: nowNs(),
      id: 'scheduled-id',
      message: {
        collection_refs: collectionRefs,
        id: 'scheduled-message-id',
        text: 'Later',
      },
      scheduled_at: nowNs(),
      status: 'scheduled',
      updated_at: nowNs(),
      user,
    }) as unknown as ScheduledMessageResponse;

  it('restores the references when a scheduled message is edited', () => {
    const { messageComposer } = setup(scheduledMessage(['movies:dune']));
    expect(messageComposer.collectionRefs).toEqual(['movies:dune']);
  });

  it('sends the composed references in place of the stored ones', () => {
    const payload = toScheduledMessagePayload(
      { collection_refs: ['restaurants:noma'], text: 'Later' },
      scheduledMessage(['movies:dune']),
    );
    expect(payload.collection_refs).toEqual(['restaurants:noma']);
  });

  it('drops the stored references when the composition has none', () => {
    const payload = toScheduledMessagePayload(
      { text: 'Later' },
      scheduledMessage(['movies:dune']),
    );
    expect(payload).not.toHaveProperty('collection_refs');
  });
});
