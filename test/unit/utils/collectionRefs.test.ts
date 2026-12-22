import { describe, expect, it } from 'vitest';
import {
  getMessageCollections,
  localMessageToNewMessagePayload,
  type LocalMessage,
} from '../../../src';
import type { EnrichedCollectionResponse } from '../../../src/gen/models';
import { toUpdatedMessagePayload } from '../../../src/utils';
import { nowNs } from '../../../src/utils/time';

const ok = (name: string, id: string): EnrichedCollectionResponse => ({
  custom: { title: id },
  id,
  name,
  status: 'ok',
});

const notFound = (name: string, id: string): EnrichedCollectionResponse => ({
  id,
  name,
  status: 'notfound',
});

describe('getMessageCollections', () => {
  it('returns nothing for a missing message or one without references', () => {
    expect(getMessageCollections(undefined)).toEqual([]);
    expect(getMessageCollections(null)).toEqual([]);
    expect(getMessageCollections({})).toEqual([]);
    expect(getMessageCollections({ collection_refs: [] })).toEqual([]);
  });

  it('returns the references in their order, resolved or not found', () => {
    const dune = ok('movies', 'dune');
    const gone = notFound('restaurants', 'gone');
    expect(
      getMessageCollections({
        collection_refs: ['restaurants:gone', 'movies:dune'],
        collections: { 'movies:dune': dune, 'restaurants:gone': gone },
        status: 'received',
      }),
    ).toEqual([
      { collection: gone, ref: 'restaurants:gone', state: 'not-found' },
      { collection: dune, ref: 'movies:dune', state: 'resolved' },
    ]);
  });

  it('reads a reference without an entry as pending while its send or edit is in flight', () => {
    expect(
      getMessageCollections({
        collection_refs: ['movies:dune', 'movies:alien'],
        collections: { 'movies:dune': ok('movies', 'dune') },
        status: 'received',
      })[1],
    ).toEqual({ ref: 'movies:alien', state: 'pending' });

    expect(
      getMessageCollections({ collection_refs: ['movies:dune'], status: 'sending' }),
    ).toEqual([{ ref: 'movies:dune', state: 'pending' }]);
  });

  it('reads a reference without an entry as unavailable once its send or edit failed', () => {
    expect(
      getMessageCollections({
        collection_refs: ['movies:dune', 'restaurants:noma'],
        collections: { 'movies:dune': ok('movies', 'dune') },
        status: 'failed',
      }),
    ).toEqual([
      { collection: ok('movies', 'dune'), ref: 'movies:dune', state: 'resolved' },
      { ref: 'restaurants:noma', state: 'unavailable' },
    ]);
  });

  it('reads a server copy without collections as unavailable', () => {
    expect(
      getMessageCollections({ collection_refs: ['movies:dune'], status: 'received' }),
    ).toEqual([{ ref: 'movies:dune', state: 'unavailable' }]);
    expect(getMessageCollections({ collection_refs: ['movies:dune'] })).toEqual([
      { ref: 'movies:dune', state: 'unavailable' },
    ]);
  });

  it('reads a status it does not know as unavailable', () => {
    const entry = {
      ...ok('movies', 'dune'),
      status: 'pending_review',
    } as unknown as EnrichedCollectionResponse;
    expect(
      getMessageCollections({
        collection_refs: ['movies:dune'],
        collections: { 'movies:dune': entry },
      }),
    ).toEqual([{ collection: entry, ref: 'movies:dune', state: 'unavailable' }]);
  });
});

describe('message payloads do not send resolved collections back', () => {
  const message: LocalMessage = {
    attachments: [],
    cid: 'messaging:general',
    collection_refs: ['movies:dune'],
    collections: { 'movies:dune': ok('movies', 'dune') },
    created_at: nowNs(),
    deleted_at: null,
    id: 'message-id',
    pinned_at: null,
    reaction_groups: null,
    status: 'failed',
    text: 'Movie night',
    type: 'regular',
    updated_at: nowNs(),
  };

  it('keeps the references and drops the collections on an edit', () => {
    const payload = toUpdatedMessagePayload(message);
    expect(payload.collection_refs).toEqual(['movies:dune']);
    expect(payload).not.toHaveProperty('collections');
  });

  it('keeps the references and drops the collections on a resend', () => {
    const payload = localMessageToNewMessagePayload(message);
    expect(payload.collection_refs).toEqual(['movies:dune']);
    expect(payload).not.toHaveProperty('collections');
  });
});
