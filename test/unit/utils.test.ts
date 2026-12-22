import sinon from 'sinon';
import { describe, beforeEach, afterEach, it, expect, vi } from 'vitest';

import { generateChannel } from './test-utils/generateChannel';
import { generateMember } from './test-utils/generateMember';
import { generateMsg } from './test-utils/generateMessage';
import { generateUser } from './test-utils/generateUser';
import { getClientWithUser } from './test-utils/getClient';

import {
  findIndexInSortedArray,
  channelHasReadEvents,
  channelTracksReadLocally,
  formatMessage,
  generateChannelTempCid,
  generateChannelTempId,
  localMessageToNewMessagePayload,
  toUpdatedMessagePayload,
  uniqBy,
  runDetached,
  sleep,
  computeOwnReactions,
  sanitizeOutgoingAttachments,
} from '../../src/utils';
import { nsToMs } from '../../src/utils/time';

import type {
  ChannelFilters,
  ChannelOwnCapability,
  SortParamRequest,
  ReactionResponse,
} from '../../src';
import { StreamChat, Channel } from '../../src';
import { chatLoggerSystem } from '../../src/logger';

describe('computeOwnReactions', () => {
  const ME = 'me';
  const other = 'someone-else';
  const reaction = (type: string, userId: string): ReactionResponse =>
    ({ type, user_id: userId }) as ReactionResponse;

  it('adds the current user reaction, de-duped by type', () => {
    expect(
      computeOwnReactions({ current: [], reaction: reaction('love', ME), userId: ME }),
    ).toEqual([reaction('love', ME)]);
  });

  it('enforceUnique replaces the current user existing reaction', () => {
    const result = computeOwnReactions({
      current: [reaction('like', ME)],
      reaction: reaction('love', ME),
      userId: ME,
      enforceUnique: true,
    });
    expect(result).toEqual([reaction('love', ME)]);
  });

  it('removed drops the current user reaction of that type', () => {
    expect(
      computeOwnReactions({
        current: [reaction('love', ME)],
        reaction: reaction('love', ME),
        userId: ME,
        removed: true,
      }),
    ).toEqual([]);
  });

  // Regression: a cross-user reaction.updated (enforceUnique is passed for every reaction.updated)
  // must NOT touch the current user's own_reactions. It previously returned [] in this case, wiping
  // the current user's reaction highlight until a refresh.
  it('preserves current-user own_reactions on a cross-user enforceUnique reaction.updated', () => {
    const result = computeOwnReactions({
      current: [reaction('love', ME)],
      reaction: reaction('like', other),
      userId: ME,
      enforceUnique: true,
    });
    expect(result).toEqual([reaction('love', ME)]);
  });
});

describe('findIndexInSortedArray', () => {
  it('finds index in the middle of haystack (asc)', () => {
    const needle = 5;
    const haystack = [1, 2, 3, 4, 6, 7, 8, 9];
    const index = findIndexInSortedArray({
      needle,
      sortedArray: haystack,
      sortDirection: 'ascending',
    });
    expect(index).to.eq(4);
  });

  it('finds index at the top of haystack (asc)', () => {
    const needle = 0;
    const haystack = [1, 2, 3, 4, 6, 7, 8, 9];
    const index = findIndexInSortedArray({
      needle,
      sortedArray: haystack,
      sortDirection: 'ascending',
    });
    expect(index).to.eq(0);
  });

  it('finds index at the bottom of haystack (asc)', () => {
    const needle = 10;
    const haystack = [1, 2, 3, 4, 6, 7, 8, 9];
    const index = findIndexInSortedArray({
      needle,
      sortedArray: haystack,
      sortDirection: 'ascending',
    });
    expect(index).to.eq(8);
  });

  it('in a haystack with duplicates, prefers index closer to the bottom (asc)', () => {
    const needle = 5;
    const haystack = [1, 5, 5, 5, 5, 5, 8, 9];
    const index = findIndexInSortedArray({
      needle,
      sortedArray: haystack,
      sortDirection: 'ascending',
    });
    expect(index).to.eq(6);
  });

  it('in a haystack with duplicates, look up an item by key (asc)', () => {
    const haystack: [key: string, value: number][] = [
      ['one', 1],
      ['five-1', 5],
      ['five-2', 5],
      ['five-3', 5],
      ['nine', 9],
    ];

    const selectKey = (tuple: [key: string, value: number]) => tuple[0];
    const selectValue = (tuple: [key: string, value: number]) => tuple[1];

    expect(
      findIndexInSortedArray({
        needle: ['five-1', 5],
        sortedArray: haystack,
        sortDirection: 'ascending',
        selectKey,
        selectValueToCompare: selectValue,
      }),
    ).to.eq(1);

    expect(
      findIndexInSortedArray({
        needle: ['five-2', 5],
        sortedArray: haystack,
        sortDirection: 'ascending',
        selectKey,
        selectValueToCompare: selectValue,
      }),
    ).to.eq(2);

    expect(
      findIndexInSortedArray({
        needle: ['five-3', 5],
        sortedArray: haystack,
        sortDirection: 'ascending',
        selectKey,
        selectValueToCompare: selectValue,
      }),
    ).to.eq(3);
  });

  it('finds index in the middle of haystack (desc)', () => {
    const needle = 5;
    const haystack = [9, 8, 7, 6, 4, 3, 2, 1];
    const index = findIndexInSortedArray({
      needle,
      sortedArray: haystack,
      sortDirection: 'descending',
    });
    expect(index).to.eq(4);
  });

  it('finds index at the top of haystack (desc)', () => {
    const needle = 10;
    const haystack = [9, 8, 7, 6, 4, 3, 2, 1];
    const index = findIndexInSortedArray({
      needle,
      sortedArray: haystack,
      sortDirection: 'descending',
    });
    expect(index).to.eq(0);
  });

  it('finds index at the bottom of haystack (desc)', () => {
    const needle = 0;
    const haystack = [9, 8, 7, 6, 4, 3, 2, 1];
    const index = findIndexInSortedArray({
      needle,
      sortedArray: haystack,
      sortDirection: 'descending',
    });
    expect(index).to.eq(8);
  });

  it('in a haystack with duplicates, prefers index closer to the top (desc)', () => {
    const needle = 5;
    const haystack = [9, 8, 5, 5, 5, 5, 5, 1];
    const index = findIndexInSortedArray({
      needle,
      sortedArray: haystack,
      sortDirection: 'descending',
    });
    expect(index).to.eq(2);
  });

  it('in a haystack with duplicates, look up an item by key (desc)', () => {
    const haystack: [key: string, value: number][] = [
      ['nine', 9],
      ['five-1', 5],
      ['five-2', 5],
      ['five-3', 5],
      ['one', 1],
    ];

    const selectKey = (tuple: [key: string, value: number]) => tuple[0];
    const selectValue = (tuple: [key: string, value: number]) => tuple[1];

    expect(
      findIndexInSortedArray({
        needle: ['five-1', 5],
        sortedArray: haystack,
        sortDirection: 'descending',
        selectKey,
        selectValueToCompare: selectValue,
      }),
    ).to.eq(1);

    expect(
      findIndexInSortedArray({
        needle: ['five-2', 5],
        sortedArray: haystack,
        sortDirection: 'descending',
        selectKey,
        selectValueToCompare: selectValue,
      }),
    ).to.eq(2);

    expect(
      findIndexInSortedArray({
        needle: ['five-3', 5],
        sortedArray: haystack,
        sortDirection: 'descending',
        selectKey,
        selectValueToCompare: selectValue,
      }),
    ).to.eq(3);
  });
});

describe('generateChannelTempId', () => {
  it('joins the sorted member ids after !members-', () => {
    expect(generateChannelTempId(['zack', 'alice', 'charlie'])).to.equal(
      '!members-alice,charlie,zack',
    );
  });

  it('skips empty ids', () => {
    expect(generateChannelTempId(['bob', '', 'alice'])).to.equal('!members-alice,bob');
  });

  it('returns undefined when there are no members', () => {
    expect(generateChannelTempId([])).to.be.undefined;
    expect(generateChannelTempId([''])).to.be.undefined;
  });
});

describe('generateChannelTempCid', () => {
  it('should return a valid temp cid for valid input', () => {
    const result = generateChannelTempCid('messaging', ['alice', 'bob']);
    expect(result).to.equal('messaging:!members-alice,bob');
  });

  it('should return undefined if members is an empty array', () => {
    const result = generateChannelTempCid('messaging', []);
    expect(result).to.be.undefined;
  });

  it('should correctly format cid for multiple members', () => {
    const result = generateChannelTempCid('team', ['zack', 'alice', 'charlie']);
    expect(result).to.equal('team:!members-alice,charlie,zack');
  });

  it('leaves out empty member ids', () => {
    expect(generateChannelTempCid('messaging', ['bob', '', 'alice'])).to.equal(
      'messaging:!members-alice,bob',
    );
    expect(generateChannelTempCid('messaging', [''])).to.be.undefined;
  });
});

describe('uniqBy', () => {
  it('should return an empty array if input is not an array', () => {
    expect(uniqBy(null, 'id')).to.deep.equal([]);
    expect(uniqBy(undefined, 'id')).to.deep.equal([]);
    expect(uniqBy(42, 'id')).to.deep.equal([]);
    expect(uniqBy({}, 'id')).to.deep.equal([]);
  });

  it('should remove duplicates based on a property name', () => {
    const array = [
      { id: 1, name: 'Alice' },
      { id: 2, name: 'Bob' },
      { id: 1, name: 'Alice' },
    ];
    const result = uniqBy(array, 'id');
    expect(result).to.deep.equal([
      { id: 1, name: 'Alice' },
      { id: 2, name: 'Bob' },
    ]);
  });

  it('should remove duplicates based on a computed function', () => {
    const array = [
      { id: 1, value: 10 },
      { id: 2, value: 20 },
      { id: 3, value: 10 },
    ];
    const result = uniqBy(array, (item: { id: number; value: number }) => item.value);
    expect(result).to.deep.equal([
      { id: 1, value: 10 },
      { id: 2, value: 20 },
    ]);
  });

  it('should return the same array if all elements are unique', () => {
    const array = [
      { id: 1, value: 'A' },
      { id: 2, value: 'B' },
      { id: 3, value: 'C' },
    ];
    expect(uniqBy(array, 'id')).to.deep.equal(array);
  });

  it('should work with nested properties', () => {
    const array = [
      { user: { id: 1, name: 'Alice' } },
      { user: { id: 2, name: 'Bob' } },
      { user: { id: 1, name: 'Alice' } },
    ];
    const result = uniqBy(array, 'user.id');
    expect(result).to.deep.equal([
      { user: { id: 1, name: 'Alice' } },
      { user: { id: 2, name: 'Bob' } },
    ]);
  });

  it('should work with primitive identities', () => {
    expect(uniqBy([1, 2, 2, 3, 1], (x) => x)).to.deep.equal([1, 2, 3]);
    expect(uniqBy(['a', 'b', 'a', 'c'], (x) => x)).to.deep.equal(['a', 'b', 'c']);
  });

  it('should handle an empty array', () => {
    expect(uniqBy([], 'id')).to.deep.equal([]);
  });

  it('should handle falsy values correctly', () => {
    const array = [{ id: 0 }, { id: false }, { id: null }, { id: undefined }, { id: 0 }];
    const result = uniqBy(array, 'id');
    expect(result).to.deep.equal([
      { id: 0 },
      { id: false },
      { id: null },
      { id: undefined },
    ]);
  });

  it('should work when all elements are identical', () => {
    const array = [
      { id: 1, name: 'Alice' },
      { id: 1, name: 'Alice' },
      { id: 1, name: 'Alice' },
    ];
    expect(uniqBy(array, 'id')).to.deep.equal([{ id: 1, name: 'Alice' }]);
  });

  it('should handle mixed types correctly', () => {
    const array = [{ id: 1 }, { id: '1' }, { id: 1.0 }, { id: true }, { id: false }];
    expect(uniqBy(array, 'id')).to.deep.equal([
      { id: 1 },
      { id: '1' },
      { id: true },
      { id: false },
    ]);
  });

  it('should handle undefined values in objects', () => {
    const array = [{ id: undefined }, { id: undefined }, { id: 1 }, { id: 2 }];
    expect(uniqBy(array, 'id')).to.deep.equal([{ id: undefined }, { id: 1 }, { id: 2 }]);
  });

  it('should not modify the original array', () => {
    const array = [
      { id: 1, name: 'Alice' },
      { id: 2, name: 'Bob' },
      { id: 1, name: 'Alice' },
    ];
    const originalArray = [...array];
    uniqBy(array, 'id');
    expect(array).to.deep.equal(originalArray);
  });

  it('should call iteratee function for each element', () => {
    const array = [{ id: 1 }, { id: 2 }, { id: 1 }];
    const iteratee = sinon.spy((item) => item.id);

    uniqBy(array, iteratee);

    expect(iteratee.calledThrice).to.be.true;
    expect(iteratee.firstCall.returnValue).to.equal(1);
    expect(iteratee.secondCall.returnValue).to.equal(2);
    expect(iteratee.thirdCall.returnValue).to.equal(1);
  });

  it('should work with objects missing the given key', () => {
    const array = [
      { id: 1 },
      { name: 'Alice' }, // missing 'id'
      { id: 2 },
      { id: 1 },
    ];
    const result = uniqBy(array, 'id');
    expect(result).to.deep.equal([{ id: 1 }, { name: 'Alice' }, { id: 2 }]);
  });

  it('should work with an empty iteratee function', () => {
    const array = [{ id: 1 }, { id: 2 }];
    const result = uniqBy(array, () => {});
    expect(result.length).to.equal(1); // Everything maps to `undefined`, so only first is kept
  });

  it('should handle more than 1 duplicate efficiently', () => {
    const largeArray = Array.from({ length: 10000 }, (_, i) => ({ id: i % 100 }));
    const result = uniqBy(largeArray, 'id');
    expect(result.length).to.equal(100);
  });

  it('should return an empty array when array contains only undefined values', () => {
    const array = [undefined, undefined, undefined];
    expect(uniqBy(array, (x) => x)).to.deep.equal([undefined]);
  });
});

describe('runDetached', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('calls onSuccessCallback when promise resolves', async () => {
    const result = 'success';
    const callback = Promise.resolve(result);
    const onSuccessCallback = vi.fn();

    runDetached(callback, { onSuccessCallback });

    await callback; // wait for the promise to resolve

    expect(onSuccessCallback).toHaveBeenCalledWith(result);
  });

  it('calls onErrorCallback when promise rejects', async () => {
    const error = new Error('failure');
    const callback = Promise.reject(error);
    const onErrorCallback = vi.fn();

    runDetached(callback, { onErrorCallback });

    // since the cb errors out, wait for the next tick of the event loop
    // (i.e wait for the event loop to flush)
    await new Promise((resolve) => setImmediate(resolve));

    expect(onErrorCallback).toHaveBeenCalledWith(error);
  });

  it('calls default onError when no onErrorCallback is provided', async () => {
    const error = new Error('oops');
    const callback = Promise.reject(error);
    const sinkSpy = vi.fn();
    chatLoggerSystem.configureLoggers({
      default: { sink: sinkSpy, level: 'trace' },
    });

    runDetached(callback, { context: 'MyContext' });

    await new Promise((resolve) => setImmediate(resolve));

    expect(sinkSpy).toHaveBeenCalledWith(
      'error',
      expect.stringContaining('An error occurred in context "MyContext"'),
      expect.objectContaining({ error }),
    );

    chatLoggerSystem.restoreDefaults();
  });

  it('does not fail if onSuccessCallback is missing', async () => {
    const callback = Promise.resolve('value');
    expect(() => runDetached(callback)).not.toThrow();
    await expect(callback).resolves.toBe('value');
  });

  it('handles async onSuccessCallback', async () => {
    const callback = Promise.resolve('result');
    const onSuccessCallback = vi.fn(async () => {
      await new Promise((res) => setTimeout(res, 10));
    });

    runDetached(callback, { onSuccessCallback });
    await callback;

    expect(onSuccessCallback).toHaveBeenCalled();
  });

  it('handles async onErrorCallback', async () => {
    const error = new Error('fail');
    const callback = Promise.reject(error);
    const onErrorCallback = vi.fn(async () => {
      await new Promise((res) => setTimeout(res, 10));
    });

    runDetached(callback, { onErrorCallback });

    await new Promise((resolve) => setImmediate(resolve));

    expect(onErrorCallback).toHaveBeenCalledWith(error);
  });
});

describe('sleep', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('resolves after the specified number of seconds', async () => {
    const waitPromise = sleep(2000);

    // Advance time by 2 seconds
    vi.advanceTimersByTime(2000);

    await expect(waitPromise).resolves.toBeUndefined();
  });

  it('does not resolve before the time has passed', async () => {
    const waitPromise = sleep(3000);

    let resolved = false;
    waitPromise.then(() => {
      resolved = true;
    });

    vi.advanceTimersByTime(2000);
    expect(resolved).toBe(false);

    vi.advanceTimersByTime(1000);
    await waitPromise;
    expect(resolved).toBe(true);
  });
});

describe('channelHasReadEvents', () => {
  const makeChannel = (own_capabilities?: ChannelOwnCapability[]) => {
    const client = new StreamChat('apiKey');
    client.user = { id: 'user' };
    const channel = client.channelManager.ensure({ type: 'messaging', id: 'cap-id' });
    channel.data = { own_capabilities };
    return channel;
  };

  it('returns true when own_capabilities includes read-events', () => {
    expect(channelHasReadEvents(makeChannel(['read-events']))).toBe(true);
  });

  it('returns false when own_capabilities is known and excludes read-events (e.g. livestream)', () => {
    expect(channelHasReadEvents(makeChannel([]))).toBe(false);
  });

  it('returns true (assumes read events on) when own_capabilities is unknown', () => {
    expect(channelHasReadEvents(makeChannel(undefined))).toBe(true);
  });

  it('returns true when the channel is undefined', () => {
    expect(channelHasReadEvents(undefined)).toBe(true);
  });
});

// `mark-read` is not in the generated `ChannelOwnCapability` union yet.
const MARK_READ = 'mark-read' as ChannelOwnCapability;

describe('channelTracksReadLocally', () => {
  const setup = ({
    localUnreadCountEnabled,
    own_capabilities,
  }: {
    localUnreadCountEnabled?: boolean;
    own_capabilities?: ChannelOwnCapability[];
  }) => {
    const client = new StreamChat('apiKey');
    client.user = { id: 'user' };
    // client-level, so every channel this client builds derives it
    client.config.setConfig('channel', { readEvents: { localUnreadCountEnabled } });
    const channel = client.channelManager.ensure({ type: 'messaging', id: 'cap-id' });
    channel.data = { own_capabilities };
    return { client, channel };
  };

  it('returns true when read events are disabled and local unread count is enabled', () => {
    const { channel } = setup({
      localUnreadCountEnabled: true,
      own_capabilities: [],
    });
    expect(channelTracksReadLocally(channel)).toBe(true);
  });

  it('returns false when the user can mark the channel read', () => {
    const { channel } = setup({
      localUnreadCountEnabled: true,
      own_capabilities: ['read-events', MARK_READ],
    });
    expect(channelTracksReadLocally(channel)).toBe(false);
  });

  it('returns true for a non-member: read events on but no mark-read', () => {
    const { channel } = setup({
      localUnreadCountEnabled: true,
      own_capabilities: ['read-events'],
    });
    expect(channel.readEventsEnabled).toBe(true);
    expect(channelTracksReadLocally(channel)).toBe(true);
  });

  it('returns false when local unread count is disabled', () => {
    const { channel } = setup({
      localUnreadCountEnabled: false,
      own_capabilities: [],
    });
    expect(channelTracksReadLocally(channel)).toBe(false);
  });

  it('returns false when the channel is undefined', () => {
    expect(channelTracksReadLocally(undefined)).toBe(false);
  });
});

describe('request-payload date direction', () => {
  // Both payload builders convert wire timestamps into the `Date` objects `MessageRequest`
  // declares. A real on-device magnitude, so a skipped conversion shows up as an `Invalid Date`.
  const NANOS = 1786219962651957000;
  const DATE_KEYS = [
    'created_at',
    'updated_at',
    'deleted_at',
    'pinned_at',
    'pin_expires',
  ];

  describe('localMessageToNewMessagePayload', () => {
    it('sends every direction-crossing date field, and drops the server-managed ones', () => {
      const payload = localMessageToNewMessagePayload(
        formatMessage(
          generateMsg({
            pinned_at: NANOS,
            pin_expires: NANOS + 1e9,
            message_text_updated_at: NANOS,
          }),
        ),
      );

      expect(payload.pinned_at).toBeInstanceOf(Date);
      expect(payload.pin_expires).toBeInstanceOf(Date);
      expect(payload.pinned_at?.getTime()).toBe(nsToMs(NANOS));
      expect(payload.pin_expires?.getTime()).toBe(nsToMs(NANOS + 1e9));

      expect(payload).not.toHaveProperty('message_text_updated_at');

      // No date field may still be a wire number, or a string wearing a `Date` annotation.
      for (const key of DATE_KEYS) {
        const value = (payload as Record<string, unknown>)[key];
        expect(typeof value).not.toBe('number');
        expect(typeof value).not.toBe('string');
      }
    });

    it('serializes to RFC3339, which is what actually reaches the API', () => {
      const payload = localMessageToNewMessagePayload(
        formatMessage(generateMsg({ pinned_at: NANOS })),
      );

      expect(JSON.parse(JSON.stringify({ pinned_at: payload.pinned_at }))).toEqual({
        pinned_at: new Date(nsToMs(NANOS)).toISOString(),
      });
    });

    it('drops the sub-millisecond part, which a `Date` cannot carry', () => {
      const withSubMs = NANOS + 123000;
      const payload = localMessageToNewMessagePayload(
        formatMessage(generateMsg({ pinned_at: withSubMs })),
      );

      expect(payload.pinned_at).toBeInstanceOf(Date);
      expect(payload.pinned_at?.getTime()).toBe(nsToMs(withSubMs));
      expect(payload.pinned_at?.toISOString()).toMatch(
        /^\d{4}-\d{2}-\d{2}T[\d:]{8}\.\d{3}Z$/,
      );
    });

    it('narrows shared_location to the request shape and converts end_at', () => {
      const payload = localMessageToNewMessagePayload(
        formatMessage(
          generateMsg({
            shared_location: {
              latitude: 1,
              longitude: 2,
              created_by_device_id: 'device',
              end_at: NANOS,
              created_at: NANOS,
              updated_at: NANOS,
              channel_cid: 'messaging:x',
              user_id: 'u',
            },
          }),
        ),
      );

      expect(payload.shared_location?.end_at).toBeInstanceOf(Date);
      expect(payload.shared_location?.end_at?.getTime()).toBe(nsToMs(NANOS));
      expect(payload.shared_location).not.toHaveProperty('created_at');
      expect(payload.shared_location).not.toHaveProperty('updated_at');
      expect(payload.shared_location).not.toHaveProperty('channel_cid');
      expect(payload.shared_location).not.toHaveProperty('user_id');
    });

    it('omits the pin fields entirely when the message is not pinned', () => {
      const payload = localMessageToNewMessagePayload(formatMessage(generateMsg()));

      expect(payload).not.toHaveProperty('pinned_at');
      expect(payload).not.toHaveProperty('pin_expires');
    });

    it('converts an epoch timestamp rather than treating it as absent', () => {
      const payload = localMessageToNewMessagePayload(
        formatMessage(generateMsg({ pinned_at: 0 })),
      );

      expect(payload.pinned_at).toBeInstanceOf(Date);
      expect(payload.pinned_at?.getTime()).toBe(0);
    });
  });

  describe('toUpdatedMessagePayload', () => {
    it('strips only the fields that are not request fields at all', () => {
      const payload = toUpdatedMessagePayload(
        generateMsg({ pinned_at: NANOS, message_text_updated_at: NANOS }),
      );

      for (const key of [
        'created_at',
        'updated_at',
        'deleted_at',
        'message_text_updated_at',
      ]) {
        expect(payload).not.toHaveProperty(key);
      }
      expect(payload.pinned_at).toBeInstanceOf(Date);
      expect(payload.pinned_at?.getTime()).toBe(nsToMs(NANOS));
    });

    it('SENDS pin_expires rather than stripping it — stripping clears the expiry', () => {
      // Omitting it clears the expiry server-side.
      const payload = toUpdatedMessagePayload(
        generateMsg({ pinned_at: NANOS, pin_expires: NANOS + 3600e9 }),
      );

      expect(payload.pin_expires).toBeInstanceOf(Date);
      expect(payload.pin_expires?.getTime()).toBe(nsToMs(NANOS + 3600e9));
    });

    it('SENDS shared_location, narrowed to the request shape', () => {
      const payload = toUpdatedMessagePayload(
        generateMsg({
          shared_location: {
            latitude: 1,
            longitude: 2,
            end_at: NANOS,
            created_at: NANOS,
            updated_at: NANOS,
            channel_cid: 'messaging:x',
            user_id: 'u',
          },
        }),
      );

      expect(payload.shared_location?.end_at).toBeInstanceOf(Date);
      expect(payload.shared_location?.end_at?.getTime()).toBe(nsToMs(NANOS));
      expect(payload.shared_location).not.toHaveProperty('created_at');
    });

    it('leaves out client-only fields, which the server would store as custom data', () => {
      const payload = toUpdatedMessagePayload(
        generateMsg({
          error: { message: 'x' },
          reaction_scores: { like: 1 },
          status: 'received',
        }),
      );

      for (const key of ['error', 'reaction_scores', 'status']) {
        expect(payload).not.toHaveProperty(key);
      }
    });

    it('reads pinned-ness nullishly, so an epoch pin still counts as pinned', () => {
      expect(toUpdatedMessagePayload(generateMsg({ pinned_at: 0 })).pinned).toBe(true);
      expect(toUpdatedMessagePayload(generateMsg({ pinned_at: undefined })).pinned).toBe(
        false,
      );
    });
  });
});

describe('sanitizeOutgoingAttachments', () => {
  let sink;

  beforeEach(() => {
    sink = vi.fn();
    chatLoggerSystem.configureLoggers({ utils: { sink, level: 'trace' } });
  });

  afterEach(() => {
    chatLoggerSystem.restoreDefaults();
  });

  const expectWarned = () =>
    expect(sink).toHaveBeenCalledWith(
      'warn',
      expect.stringContaining('Dropped 1 attachment(s)'),
      expect.objectContaining({ attachments: expect.any(Array) }),
    );

  it('returns the same message when there are no attachments', () => {
    const message = { text: 'hi' };

    expect(sanitizeOutgoingAttachments(message)).toBe(message);
  });

  it('returns the same message when no attachment carries localMetadata', () => {
    const message = {
      attachments: [{ asset_url: 'https://cdn.example.com/f.pdf', type: 'file' }],
      text: 'hi',
    };

    expect(sanitizeOutgoingAttachments(message)).toBe(message);
  });

  it('strips localMetadata from an attachment that resolved', () => {
    const message = {
      attachments: [
        {
          asset_url: 'https://cdn.example.com/f.pdf',
          localMetadata: { id: 'a1', uploadState: 'finished' },
          type: 'file',
        },
      ],
    };

    const result = sanitizeOutgoingAttachments(message);

    expect(result).not.toBe(message);
    expect(result.attachments).toEqual([
      { asset_url: 'https://cdn.example.com/f.pdf', type: 'file' },
    ]);
    expect(sink).not.toHaveBeenCalled();
  });

  it('drops an attachment that never resolved, and warns', () => {
    const message = {
      attachments: [
        { asset_url: 'https://cdn.example.com/ok.pdf', type: 'file' },
        { localMetadata: { id: 'a2', uploadState: 'uploading' }, type: 'file' },
      ],
    };

    const result = sanitizeOutgoingAttachments(message);

    expect(result.attachments).toEqual([
      { asset_url: 'https://cdn.example.com/ok.pdf', type: 'file' },
    ]);
    expectWarned();
  });

  it.each([
    ['a blob: preview (web)', 'blob:http://localhost/9f3c'],
    ['a file: URI (React Native)', 'file:///var/mobile/tmp/IMG_0001.HEIC'],
    ['a content: URI (Android)', 'content://media/external/images/media/42'],
    ['an inline data: payload', 'data:image/png;base64,iVBORw0KGgo='],
  ])('drops an attachment whose only source is %s', (_label, image_url) => {
    // These resolve only on the device that produced them. React Native keeps the picked file's
    // URI in `image_url` from selection onwards, so a presence check would call this resolved.
    const message = {
      attachments: [
        {
          image_url,
          localMetadata: { id: 'a4', uploadState: 'uploading' },
          type: 'image',
        },
      ],
    };

    const result = sanitizeOutgoingAttachments(message);

    expect(result.attachments).toEqual([]);
    expectWarned();
  });

  it('keeps an attachment whose local URL sits next to a remote one', () => {
    // A finished upload can still carry the local preview alongside the CDN URL.
    const message = {
      attachments: [
        {
          asset_url: 'https://cdn.example.com/v.mp4',
          image_url: 'file:///var/mobile/tmp/thumb.jpg',
          localMetadata: { id: 'a5', uploadState: 'finished' },
          type: 'video',
        },
      ],
    };

    const result = sanitizeOutgoingAttachments(message);

    expect(result.attachments).toHaveLength(1);
    expect(sink).not.toHaveBeenCalled();
  });

  it.each([
    ['image_url', { image_url: 'https://cdn.example.com/i.png' }],
    ['og_scrape_url', { og_scrape_url: 'https://example.com' }],
    ['title_link', { title_link: 'https://example.com' }],
  ])('keeps an attachment whose only source is %s', (_label, source) => {
    const message = {
      attachments: [
        {
          ...source,
          localMetadata: { id: 'a3', uploadState: 'finished' },
          type: 'image',
        },
      ],
    };

    const result = sanitizeOutgoingAttachments(message);

    expect(result.attachments).toHaveLength(1);
    expect(sink).not.toHaveBeenCalled();
  });
});
