import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Channel, LocalMessage, MessageComposer, StreamChat } from '../../../src';
import { StreamChat as StreamChatClient } from '../../../src';
import { MessageComposer as Composer } from '../../../src/messageComposer/messageComposer';
import type { EventType, MessageResponse, ReactionResponse } from '../../../src/types';
import { formatMessage } from '../../../src/utils';
import { generateMsg } from '../test-utils/generateMessage';

const alice = { id: 'alice' };
const bob = { id: 'bob', name: 'Bob' };
const carol = { id: 'carol', name: 'Carol' };

const imageAttachment = (name: string) => ({
  image_url: `https://cdn.example.com/${name}.png`,
  type: 'image',
});

const scrapedAttachment = (url: string) => ({
  og_scrape_url: url,
  title: `Title of ${url}`,
  title_link: url,
  type: 'image',
});

const reactionBy = (userId: string, type = 'like') =>
  ({ message_id: 'edited', score: 1, type, user_id: userId }) as ReactionResponse;

describe('events for the message being edited', () => {
  let client: StreamChat;
  let channel: Channel;
  let original: MessageResponse;

  const startEdit = (message: Partial<MessageResponse> = {}): MessageComposer => {
    original = generateMsg({
      cid: 'messaging:c',
      custom: {},
      id: 'edited',
      text: 'original',
      user: alice,
      ...message,
    } as Partial<MessageResponse>);
    channel.messagePaginator.ingestItem(formatMessage(original));
    const composer = new Composer({ client, compositionContext: channel });
    composer.registerSubscriptions();
    composer.initState({ composition: original });
    return composer;
  };

  const receive = (
    type: EventType,
    change: Partial<MessageResponse> = {},
    reaction?: ReactionResponse,
  ) => {
    const message = { ...original, own_reactions: [], ...change };
    client.dispatchEvent({
      channel_id: 'c',
      channel_type: 'messaging',
      cid: 'messaging:c',
      message,
      reaction,
      type,
    } as unknown as Parameters<StreamChat['dispatchEvent']>[0]);
  };

  const save = async (composer: MessageComposer) => {
    const updateMessage = vi
      .spyOn(client, 'updateMessage')
      .mockResolvedValue({ message: original } as Awaited<
        ReturnType<StreamChat['updateMessage']>
      >);
    await expect(composer.update()).resolves.toBe('sent');
    expect(updateMessage).toHaveBeenCalledTimes(1);
    return updateMessage.mock.calls[0][1].message;
  };

  beforeEach(() => {
    client = new StreamChatClient('api-key');
    client.user = alice as StreamChat['user'];
    channel = client.channel('messaging', 'c');
  });

  describe('reactions', () => {
    it.each(['reaction.new', 'reaction.updated', 'reaction.deleted'] as const)(
      '%s keeps the text the user typed',
      (type) => {
        const composer = startEdit();
        composer.textComposer.setText('typed');

        receive(type, {}, reactionBy(bob.id));

        expect(composer.textComposer.text).toBe('typed');
      },
    );

    it('keeps the selection of an edit whose text the user has not changed', () => {
      const composer = startEdit();
      composer.textComposer.setSelection({ end: 3, start: 3 });

      receive('reaction.new', {}, reactionBy(bob.id));

      expect(composer.textComposer.selection).toEqual({ end: 3, start: 3 });
    });

    it("keeps the current user's own reactions, which events leave out", () => {
      const own = reactionBy(alice.id, 'love');
      const composer = startEdit({ own_reactions: [own] });

      receive('reaction.new', {}, reactionBy(bob.id));
      receive('message.updated', { pinned_at: 5 });

      expect(composer.editedMessage?.own_reactions).toEqual([own]);
    });

    it("applies the current user's own reaction changes", () => {
      const composer = startEdit();

      receive('reaction.new', {}, reactionBy(alice.id));
      expect(composer.editedMessage?.own_reactions).toEqual([reactionBy(alice.id)]);

      receive('reaction.deleted', {}, reactionBy(alice.id));
      expect(composer.editedMessage?.own_reactions).toEqual([]);
    });
  });

  describe('changes outside the composer', () => {
    it('saves the edit without undoing a pin made during it', async () => {
      const composer = startEdit();
      composer.textComposer.setText('typed');

      receive('message.updated', { pinned: true, pinned_at: 5 });

      expect(composer.textComposer.text).toBe('typed');
      const saved = await save(composer);
      expect(saved.pinned).toBe(true);
      expect(saved.text).toBe('typed');
    });

    it('saves the edit without redoing a pin removed during it', async () => {
      const composer = startEdit({ pinned: true, pinned_at: 5 });
      composer.textComposer.setText('typed');

      receive('message.updated', { pinned: false, pinned_at: undefined });

      expect((await save(composer)).pinned).toBe(false);
    });
  });

  describe('text', () => {
    it('takes the new text while the user has not changed it', async () => {
      const composer = startEdit();

      receive('message.updated', { text: 'remote' });

      expect(composer.textComposer.text).toBe('remote');
      expect((await save(composer)).text).toBe('remote');
    });

    it('keeps and saves the user text when both changed it', async () => {
      const composer = startEdit();
      composer.textComposer.setText('typed');

      receive('message.updated', { text: 'remote' });

      expect(composer.textComposer.text).toBe('typed');
      expect((await save(composer)).text).toBe('typed');
    });

    it('takes changed mentions together with the text they belong to', async () => {
      const composer = startEdit({ mentioned_users: [bob], text: 'hi @Bob' } as never);

      receive('message.updated', {
        mentioned_users: [carol],
        text: 'hi @Carol',
      } as never);

      const saved = await save(composer);
      expect(saved.text).toBe('hi @Carol');
      expect(saved.mentioned_users).toEqual(['carol']);
    });

    it('takes the new text after the user typed a mention and removed it again', () => {
      const composer = startEdit();
      composer.textComposer.state.partialNext({
        mentions: [{ ...bob, mentionType: 'user' }] as never,
        text: 'original @Bob',
      });
      composer.textComposer.setText('original');

      receive('message.updated', { text: 'remote' });

      expect(composer.textComposer.text).toBe('remote');
    });
  });

  describe('attachments', () => {
    it('takes the new attachments while the user has not changed them', async () => {
      const composer = startEdit({ attachments: [imageAttachment('a')] });
      composer.textComposer.setText('typed');

      receive('message.updated', {
        attachments: [imageAttachment('a'), imageAttachment('b')],
      });

      const saved = await save(composer);
      expect(saved.attachments).toEqual([imageAttachment('a'), imageAttachment('b')]);
      expect(saved.text).toBe('typed');
    });

    it('keeps the user attachments when both changed them', async () => {
      const composer = startEdit({ attachments: [imageAttachment('a')] });
      composer.attachmentManager.removeAttachments([
        composer.attachmentManager.attachments[0].localMetadata.id,
      ]);

      receive('message.updated', {
        attachments: [imageAttachment('a'), imageAttachment('b')],
      });

      expect(composer.attachmentManager.attachments).toEqual([]);
    });

    it('keeps the attachment IDs when the event does not change the attachments', () => {
      const composer = startEdit({ attachments: [imageAttachment('a')] });
      const before = composer.attachmentManager.attachments;

      receive('message.updated', { text: 'remote' });

      expect(composer.attachmentManager.attachments).toBe(before);
    });
  });

  describe('link previews', () => {
    const url = 'https://example.com';

    beforeEach(() => {
      client.config.setConfig('messageComposer', { linkPreviews: { enabled: true } });
      vi.spyOn(client, 'getOG').mockReturnValue(new Promise(() => undefined));
    });

    it('takes a preview the server added while the text is unchanged', () => {
      const composer = startEdit({ text: url });

      receive('message.updated', { attachments: [scrapedAttachment(url)] });

      expect([...composer.linkPreviewsManager.previews.keys()]).toEqual([url]);
    });

    it('leaves out the preview of a link that is not in the text the user typed', () => {
      const composer = startEdit();
      composer.textComposer.setText('typed');

      receive('message.updated', { attachments: [scrapedAttachment(url)], text: url });

      expect(composer.linkPreviewsManager.previews.size).toBe(0);
    });

    it('keeps a preview dismissed after the server changed the attachments', () => {
      const composer = startEdit({ attachments: [scrapedAttachment(url)], text: url });
      composer.linkPreviewsManager.dismissPreview(url);

      receive('message.updated', {
        attachments: [scrapedAttachment(url), imageAttachment('a')],
      });

      expect(composer.linkPreviewsManager.dismissedPreviews).toHaveLength(1);
      expect(composer.attachmentManager.attachments).toHaveLength(1);
    });
  });

  describe('custom data', () => {
    it('takes the new data while the user has not changed it', async () => {
      const composer = startEdit({ custom: { priority: 'low' } } as never);
      composer.textComposer.setText('typed');

      receive('message.updated', { custom: { priority: 'high' } } as never);

      expect((await save(composer)).custom).toEqual({ priority: 'high' });
    });

    it('keeps the user data when both changed it', async () => {
      const composer = startEdit({ custom: { priority: 'low' } } as never);
      composer.customDataManager.setMessageData({ label: 'user' } as never);

      receive('message.updated', { custom: { priority: 'high' } } as never);

      expect((await save(composer)).custom).toEqual({ label: 'user', priority: 'low' });
    });

    it('saves a field the server added to a message that had none', async () => {
      const composer = startEdit();
      composer.textComposer.setText('typed');

      receive('message.updated', { custom: { added: 1 } } as never);

      expect((await save(composer)).custom).toEqual({ added: 1 });
    });
  });

  describe('other composed fields', () => {
    const location = {
      channel_cid: 'messaging:c',
      created_at: 1,
      created_by_device_id: 'device',
      end_at: 5_000_000_000,
      latitude: 1,
      longitude: 1,
      message_id: 'edited',
      updated_at: 1,
      user_id: alice.id,
    };

    it('takes the new coordinates of a live location', () => {
      const composer = startEdit({ shared_location: location } as never);
      composer.textComposer.setText('typed');

      receive('message.updated', {
        shared_location: { ...location, latitude: 2 },
      } as never);

      expect(composer.locationComposer.location?.latitude).toBe(2);
      expect(composer.textComposer.text).toBe('typed');
    });

    it('keeps the location the user changed', () => {
      const composer = startEdit({ shared_location: location } as never);
      composer.locationComposer.state.partialNext({
        location: { ...location, latitude: 7 } as never,
      });

      receive('message.updated', {
        shared_location: { ...location, latitude: 2 },
      } as never);

      expect(composer.locationComposer.location?.latitude).toBe(7);
    });

    it('takes changed collection references unless the user changed them', () => {
      const composer = startEdit({ collection_refs: ['a:1'] });
      receive('message.updated', { collection_refs: ['a:2'] });
      expect(composer.collectionRefs).toEqual(['a:2']);

      composer.addCollectionRef('a:3');
      receive('message.updated', { collection_refs: ['a:4'] });
      expect(composer.collectionRefs).toEqual(['a:2', 'a:3']);
    });

    it('keeps the quoted message when the event carries only its ID', () => {
      const quoted = generateMsg({ id: 'quoted' });
      const composer = startEdit({
        quoted_message: quoted,
        quoted_message_id: 'quoted',
      } as never);

      receive('reaction.new', { quoted_message: undefined }, reactionBy(bob.id));

      expect(composer.quotedMessage?.id).toBe('quoted');
    });
  });

  it('reconciles several events during one edit', async () => {
    const composer = startEdit({ attachments: [imageAttachment('a')] });

    receive('message.updated', { text: 'remote 1' });
    original = { ...original, text: 'remote 1' };
    expect(composer.textComposer.text).toBe('remote 1');

    composer.textComposer.setText('remote 1, typed');
    receive('reaction.new', {}, reactionBy(bob.id));
    original = { ...original, pinned: true, pinned_at: 5 };
    receive('message.updated');
    original = { ...original, attachments: [imageAttachment('b')], text: 'remote 2' };
    receive('message.updated');
    receive('reaction.deleted', {}, reactionBy(bob.id));

    const saved = await save(composer);
    expect(saved.text).toBe('remote 1, typed');
    expect(saved.pinned).toBe(true);
    expect(saved.attachments).toEqual([imageAttachment('b')]);
  });

  it('keeps the unsaved text of a failed edit that was opened again', async () => {
    const composer = startEdit({ status: 'failed', text: 'not saved' } as never);

    receive(
      'reaction.new',
      { status: undefined, text: 'original' } as never,
      reactionBy(bob.id),
    );
    receive(
      'reaction.new',
      { status: undefined, text: 'original' } as never,
      reactionBy(carol.id),
    );

    expect(composer.textComposer.text).toBe('not saved');
    expect((await save(composer)).text).toBe('not saved');
  });

  it('restores the latest server copy when the edit is cancelled', () => {
    const composer = startEdit();
    composer.textComposer.setText('typed');
    receive('message.updated', { text: 'remote' });

    composer.restore();

    expect(composer.textComposer.text).toBe('remote');
  });

  it('ignores events for other messages', () => {
    const composer = startEdit();
    composer.textComposer.setText('typed');
    const editedMessage = composer.editedMessage as LocalMessage;

    receive('message.updated', { id: 'other', pinned_at: 5, text: 'other' });
    receive('reaction.new', { id: 'other' }, reactionBy(bob.id));

    expect(composer.textComposer.text).toBe('typed');
    expect(composer.editedMessage).toBe(editedMessage);
  });
});
