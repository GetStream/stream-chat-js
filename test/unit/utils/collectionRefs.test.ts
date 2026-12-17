import { describe, expect, it } from 'vitest';
import { localMessageToNewMessagePayload, type LocalMessage } from '../../../src';
import type { EnrichedCollectionResponse } from '../../../src/gen/models';
import { toUpdatedMessagePayload } from '../../../src/utils';
import { nowNs } from '../../../src/utils/time';

const ok = (name: string, id: string): EnrichedCollectionResponse => ({
  custom: { title: id },
  id,
  name,
  status: 'ok',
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
