import { AxiosError } from 'axios';
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  type MockInstance,
  vi,
} from 'vitest';

import type { StreamChat } from '../../../../src/client';
import { OfflineError } from '../../../../src/offline-support/types';
import {
  getSearchSourceStatus,
  getSearchStatus,
  SearchController,
  UnifiedSearch,
  UnifiedSearchError,
} from '../../../../src/search';
import type {
  ChannelMemberResponse,
  ChannelResponse,
  FullUserResponse,
  SearchAllRequest,
  SearchAllResponse,
  SearchResultMessage,
} from '../../../../src/types';
import { StreamAPIError } from '../../../../src/types';
import { generateChannel } from '../../test-utils/generateChannel';
import { generateMember } from '../../test-utils/generateMember';
import { generateUser } from '../../test-utils/generateUser';
import { getClientWithUser } from '../../test-utils/getClient';

/** Channel names are custom data, which the generated `ChannelResponse` does not declare. */
const named = (name: string) => ({ name }) as Partial<ChannelResponse>;
const nameOf = (channel?: { data?: unknown }) =>
  (channel?.data as { name?: string } | undefined)?.name;

const SHORT_PAUSE_MS = 500;
const LONG_PAUSE_MS = 300;
const ME = 'me';

type Answer = Omit<SearchAllResponse, 'duration'>;

const deferred = <T>() => {
  let resolve: (value: T) => void = () => undefined;
  let reject: (error: unknown) => void = () => undefined;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, reject, resolve };
};

const response = (answer: Answer) =>
  ({ duration: '1ms', metadata: {}, ...answer }) as unknown as Awaited<
    ReturnType<StreamChat['searchAll']>
  >;

const apiError = (code: number | undefined, status: number) =>
  new StreamAPIError(`error ${code}`, { code, status, response: undefined });

const member = (id: string) =>
  generateMember({ user: generateUser({ id }) }) as ChannelMemberResponse;

const message = (id: string, cid: string, extra: Partial<SearchResultMessage> = {}) => {
  const [type, channelId] = cid.split(':');
  return {
    cid,
    id,
    text: `text ${id}`,
    channel: { ...generateChannel({ channel: { id: channelId, type } }).channel },
    ...extra,
  } as SearchResultMessage;
};

describe('UnifiedSearch', () => {
  let client: StreamChat;
  let searchAll: MockInstance<StreamChat['searchAll']>;

  const requestOfCall = (index: number) =>
    searchAll.mock.calls[index][0] as SearchAllRequest & Record<string, unknown>;
  const signalOfCall = (index: number) =>
    searchAll.mock.calls[index][1]?.signal as AbortSignal;

  const controllerFor = (unifiedSearch: UnifiedSearch, withUsers = false) => {
    const sources = withUsers
      ? [unifiedSearch.users, unifiedSearch.channels, unifiedSearch.messages]
      : [unifiedSearch.channels, unifiedSearch.messages];
    const controller = new SearchController({
      config: { keepSingleActiveSource: false },
      sources,
    });
    controller.activate();
    return controller;
  };

  beforeEach(() => {
    vi.useFakeTimers();
    client = getClientWithUser({ id: ME });
    searchAll = vi.spyOn(client, 'searchAll');
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('construction', () => {
    it('creates each section on first read, once', () => {
      const unifiedSearch = new UnifiedSearch(client);
      const { channels } = unifiedSearch;
      expect(unifiedSearch.channels).toBe(channels);
      expect(unifiedSearch.users.type).toBe('users');
      expect(channels.type).toBe('channels');
      expect(unifiedSearch.messages.type).toBe('messages');
    });

    it('limits every section to 80 characters', () => {
      const { messages } = new UnifiedSearch(client);
      expect(messages.maxQueryLength).toBe(80);
      expect(messages.acceptsQuery(` ${'a'.repeat(80)} `)).toBe(true);
      expect(messages.acceptsQuery('a'.repeat(81))).toBe(false);
      expect(messages.acceptsQuery('   ')).toBe(false);
    });

    it.each([
      [undefined, undefined, 30],
      [20, 20, 20],
      [0, 1, 1],
      [-5, 1, 1],
      [31, 30, 30],
      [500, 30, 30],
      [12.7, 12, 12],
      [Number.NaN, undefined, 30],
    ])(
      'clamps page size %s to %s (load more: %s)',
      (size, expected, expectedLoadMore) => {
        const unifiedSearch = new UnifiedSearch(client, {
          loadMorePageSize: size,
          pageSize: size,
        });
        expect(unifiedSearch.pageSize).toBe(expected);
        expect(unifiedSearch.loadMorePageSize).toBe(expectedLoadMore);
        // a first page without `limit` gets the server's 10
        expect(unifiedSearch.messages.pageSize).toBe(expected ?? 10);
      },
    );
  });

  describe('one typing pause, one request', () => {
    it('sends one request for every waiting section, listing only those sections', async () => {
      const unifiedSearch = new UnifiedSearch(client);
      const controller = controllerFor(unifiedSearch);
      searchAll.mockResolvedValue(
        response({ channels: { channels: [] }, messages: { results: [] } }),
      );

      controller.search('ali');
      expect(searchAll).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(LONG_PAUSE_MS);

      expect(searchAll).toHaveBeenCalledTimes(1);
      expect(requestOfCall(0)).toEqual({
        entities: ['channels', 'messages'],
        messages_include_members: true,
        query: 'ali',
      });
    });

    it('asks for people only when the people section searches', async () => {
      const unifiedSearch = new UnifiedSearch(client, { pageSize: 3 });
      const controller = controllerFor(unifiedSearch, true);
      searchAll.mockResolvedValue(response({}));

      controller.search('ali');
      await vi.advanceTimersByTimeAsync(LONG_PAUSE_MS);

      expect(requestOfCall(0).entities).toEqual(['users', 'channels', 'messages']);
      expect(requestOfCall(0).limit).toBe(3);
    });

    it('restarts the pause while the user types and sends the latest text, trimmed', async () => {
      const unifiedSearch = new UnifiedSearch(client);
      const controller = controllerFor(unifiedSearch);
      searchAll.mockResolvedValue(response({}));

      controller.search('a');
      await vi.advanceTimersByTimeAsync(LONG_PAUSE_MS);
      controller.search('al');
      await vi.advanceTimersByTimeAsync(LONG_PAUSE_MS);
      expect(searchAll).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(SHORT_PAUSE_MS - LONG_PAUSE_MS);
      expect(searchAll).toHaveBeenCalledTimes(1);
      expect(requestOfCall(0).query).toBe('al');

      controller.search('  alice  ');
      await vi.advanceTimersByTimeAsync(LONG_PAUSE_MS);
      expect(searchAll).toHaveBeenCalledTimes(2);
      expect(requestOfCall(1).query).toBe('alice');
    });

    it('marks each waiting section as scheduled during the pause', async () => {
      const unifiedSearch = new UnifiedSearch(client);
      const controller = controllerFor(unifiedSearch);
      searchAll.mockResolvedValue(response({}));

      controller.search('ali');
      expect(unifiedSearch.channels.state.getLatestValue().isQueryScheduled).toBe(true);
      expect(unifiedSearch.messages.state.getLatestValue().isQueryScheduled).toBe(true);
      expect(getSearchStatus(controller)).toEqual({ status: 'loading' });

      await vi.advanceTimersByTimeAsync(LONG_PAUSE_MS);
      expect(unifiedSearch.channels.state.getLatestValue().isQueryScheduled).toBeFalsy();
      expect(unifiedSearch.messages.state.getLatestValue().isQueryScheduled).toBeFalsy();
    });

    it('works with an unbound search, as React passes it', async () => {
      const unifiedSearch = new UnifiedSearch(client);
      controllerFor(unifiedSearch);
      searchAll.mockResolvedValue(response({ messages: { results: [] } }));

      const { search } = unifiedSearch.messages;
      expect(search('ali')).toBeUndefined();
      await vi.advanceTimersByTimeAsync(LONG_PAUSE_MS);

      expect(requestOfCall(0).entities).toEqual(['messages']);
    });

    it('takes a cancelled section out of the pause', async () => {
      const unifiedSearch = new UnifiedSearch(client);
      const controller = controllerFor(unifiedSearch);
      searchAll.mockResolvedValue(response({}));

      controller.search('ali');
      unifiedSearch.channels.cancelScheduledQuery();
      await vi.advanceTimersByTimeAsync(LONG_PAUSE_MS);
      expect(requestOfCall(0).entities).toEqual(['messages']);

      controller.search('alice');
      controller.cancelSearchQueries();
      await vi.advanceTimersByTimeAsync(LONG_PAUSE_MS);
      expect(searchAll).toHaveBeenCalledTimes(1);
    });

    it('leaves out a section deactivated during the pause', async () => {
      const unifiedSearch = new UnifiedSearch(client);
      const controller = controllerFor(unifiedSearch);
      searchAll.mockResolvedValue(response({}));

      controller.search('ali');
      unifiedSearch.channels.deactivate();
      await vi.advanceTimersByTimeAsync(LONG_PAUSE_MS);

      expect(requestOfCall(0).entities).toEqual(['messages']);
      expect(unifiedSearch.channels.state.getLatestValue().isQueryScheduled).toBeFalsy();
    });

    it('sends nothing for a text no section searches', async () => {
      const unifiedSearch = new UnifiedSearch(client);
      const controller = controllerFor(unifiedSearch);

      controller.search('   ');
      await vi.advanceTimersByTimeAsync(SHORT_PAUSE_MS);
      controller.search('a'.repeat(81));
      await vi.advanceTimersByTimeAsync(LONG_PAUSE_MS);

      expect(searchAll).not.toHaveBeenCalled();
      expect(getSearchStatus(controller)).toEqual({ status: 'idle' });
    });

    it("applies a section's setDebounceOptions to the shared pause", async () => {
      const unifiedSearch = new UnifiedSearch(client);
      const controller = controllerFor(unifiedSearch);
      searchAll.mockResolvedValue(response({}));

      unifiedSearch.messages.setDebounceOptions({ debounceMs: 1000 });
      controller.search('ali');
      await vi.advanceTimersByTimeAsync(999);
      expect(searchAll).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1);
      expect(requestOfCall(0).entities).toEqual(['channels', 'messages']);
    });

    it('sends several sections retried in one loop as one request', async () => {
      const unifiedSearch = new UnifiedSearch(client);
      const controller = controllerFor(unifiedSearch);
      searchAll.mockRejectedValueOnce(apiError(9, 429));

      controller.search('ali');
      await vi.advanceTimersByTimeAsync(LONG_PAUSE_MS);
      expect(getSearchStatus(controller)).toMatchObject({
        status: 'failed',
        retryable: true,
      });

      searchAll.mockResolvedValueOnce(
        response({ channels: { channels: [] }, messages: { results: [] } }),
      );
      const { channels, messages } = unifiedSearch;
      void channels.executeQuery(channels.searchQuery);
      void messages.executeQuery(messages.searchQuery);
      await vi.advanceTimersByTimeAsync(0);

      expect(searchAll).toHaveBeenCalledTimes(2);
      expect(requestOfCall(1)).toEqual({
        entities: ['channels', 'messages'],
        messages_include_members: true,
        query: 'ali',
      });
      expect(getSearchStatus(controller)).toEqual({ status: 'no_results' });
    });
  });

  describe('the request', () => {
    it('sends no limit on a first page by default, so the server returns 10', async () => {
      const unifiedSearch = new UnifiedSearch(client);
      controllerFor(unifiedSearch).search('ali');
      searchAll.mockResolvedValue(response({}));
      await vi.advanceTimersByTimeAsync(LONG_PAUSE_MS);

      expect(requestOfCall(0)).not.toHaveProperty('limit');
    });

    it('sends pageSize on a first page and loadMorePageSize on a next page', async () => {
      const unifiedSearch = new UnifiedSearch(client, {
        loadMorePageSize: 20,
        pageSize: 5,
      });
      controllerFor(unifiedSearch).search('ali');
      searchAll.mockResolvedValueOnce(
        response({ channels: {}, messages: { next: 'messages-2', results: [] } }),
      );
      await vi.advanceTimersByTimeAsync(LONG_PAUSE_MS);
      expect(requestOfCall(0).limit).toBe(5);

      searchAll.mockResolvedValueOnce(response({ messages: {} }));
      await unifiedSearch.messages.executeQuery();
      expect(requestOfCall(1)).toMatchObject({
        limit: 20,
        next: { messages: 'messages-2' },
      });
    });

    it('does not ask channels to match member names by default', async () => {
      const unifiedSearch = new UnifiedSearch(client);
      controllerFor(unifiedSearch).search('ali');
      searchAll.mockResolvedValue(response({}));
      await vi.advanceTimersByTimeAsync(LONG_PAUSE_MS);

      expect(requestOfCall(0)).not.toHaveProperty('channels_match_member_names');
    });

    it("asks for the messages' channel members when messages are asked (L11)", async () => {
      const unifiedSearch = new UnifiedSearch(client);
      controllerFor(unifiedSearch).search('ali');
      searchAll.mockResolvedValue(response({}));
      await vi.advanceTimersByTimeAsync(LONG_PAUSE_MS);

      expect(requestOfCall(0).messages_include_members).toBe(true);
    });

    it('asks channels to match member names with channelsMatchMemberNames', async () => {
      const unifiedSearch = new UnifiedSearch(client, { channelsMatchMemberNames: true });
      controllerFor(unifiedSearch).search('ali');
      searchAll.mockResolvedValue(response({}));
      await vi.advanceTimersByTimeAsync(LONG_PAUSE_MS);

      expect(requestOfCall(0).channels_match_member_names).toBe(true);
    });

    it('sends each member option only with the section it applies to', async () => {
      const unifiedSearch = new UnifiedSearch(client, { channelsMatchMemberNames: true });
      unifiedSearch.users.activate();
      unifiedSearch.users.search('ali');
      searchAll.mockResolvedValue(response({}));
      await vi.advanceTimersByTimeAsync(LONG_PAUSE_MS);

      expect(requestOfCall(0).entities).toEqual(['users']);
      expect(requestOfCall(0)).not.toHaveProperty('messages_include_members');
      expect(requestOfCall(0)).not.toHaveProperty('channels_match_member_names');
    });
  });

  describe('loading more', () => {
    const firstPage = (): Answer => ({
      channels: {
        channels: [generateChannel({ channel: { id: 'c1' } })],
        next: 'channels-2',
      },
      messages: {
        results: [{ message: message('m1', 'messaging:c1') }],
        next: 'messages-2',
      },
    });

    it('sends one section alone, with its cursor and the text it came from', async () => {
      const unifiedSearch = new UnifiedSearch(client);
      const controller = controllerFor(unifiedSearch);
      searchAll.mockResolvedValueOnce(response(firstPage()));
      controller.search('ali');
      await vi.advanceTimersByTimeAsync(LONG_PAUSE_MS);

      searchAll.mockResolvedValueOnce(
        response({ messages: { results: [{ message: message('m2', 'messaging:c2') }] } }),
      );
      unifiedSearch.messages.search();
      await vi.advanceTimersByTimeAsync(LONG_PAUSE_MS);

      expect(searchAll).toHaveBeenCalledTimes(2);
      expect(requestOfCall(1)).toEqual({
        entities: ['messages'],
        limit: 30,
        messages_include_members: true,
        next: { messages: 'messages-2' },
        query: 'ali',
      });
      expect(unifiedSearch.messages.items?.map(({ id }) => id)).toEqual(['m1', 'm2']);
      expect(unifiedSearch.messages.hasNext).toBe(false);
      expect(unifiedSearch.channels.items).toHaveLength(1);
    });

    it('sends two sections loading more in the same task as two requests', async () => {
      const unifiedSearch = new UnifiedSearch(client);
      const controller = controllerFor(unifiedSearch);
      searchAll.mockResolvedValueOnce(response(firstPage()));
      controller.search('ali');
      await vi.advanceTimersByTimeAsync(LONG_PAUSE_MS);

      searchAll.mockResolvedValue(response({ channels: {}, messages: {} }));
      void unifiedSearch.channels.executeQuery();
      void unifiedSearch.messages.executeQuery();
      await vi.advanceTimersByTimeAsync(0);

      expect(searchAll).toHaveBeenCalledTimes(3);
      expect(requestOfCall(1)).toMatchObject({
        entities: ['channels'],
        next: { channels: 'channels-2' },
      });
      expect(requestOfCall(2)).toMatchObject({
        entities: ['messages'],
        next: { messages: 'messages-2' },
      });
    });

    it('drops results already loaded when a next page repeats them', async () => {
      const unifiedSearch = new UnifiedSearch(client);
      const controller = controllerFor(unifiedSearch);
      searchAll.mockResolvedValueOnce(response(firstPage()));
      controller.search('ali');
      await vi.advanceTimersByTimeAsync(LONG_PAUSE_MS);

      searchAll.mockResolvedValueOnce(
        response({
          messages: {
            results: [
              { message: message('m1', 'messaging:c1') },
              { message: message('m2', 'messaging:c2') },
              { message: message('m2', 'messaging:c2') },
            ],
          },
        }),
      );
      await unifiedSearch.messages.executeQuery();

      expect(unifiedSearch.messages.items?.map(({ id }) => id)).toEqual(['m1', 'm2']);
    });

    it('drops repeats within a first page', async () => {
      const unifiedSearch = new UnifiedSearch(client);
      const controller = controllerFor(unifiedSearch, true);
      const ann = generateUser({ id: 'ann' }) as FullUserResponse;
      searchAll.mockResolvedValueOnce(
        response({ channels: {}, messages: {}, users: { users: [ann, ann] } }),
      );
      controller.search('ann');
      await vi.advanceTimersByTimeAsync(LONG_PAUSE_MS);

      expect(unifiedSearch.users.items).toEqual([ann]);
    });

    it('loads past a channels page holding only channels already loaded', async () => {
      const unifiedSearch = new UnifiedSearch(client);
      const controller = controllerFor(unifiedSearch);
      const first = generateChannel({ channel: { id: 'c1' } });
      const later = generateChannel({ channel: { id: 'later' } });
      searchAll.mockResolvedValueOnce(
        response({ channels: { channels: [first], next: 'c-2' }, messages: {} }),
      );
      controller.search('ali');
      await vi.advanceTimersByTimeAsync(LONG_PAUSE_MS);

      searchAll
        .mockResolvedValueOnce(response({ channels: { channels: [first], next: 'c-3' } }))
        .mockResolvedValueOnce(response({ channels: { channels: [later] } }));
      await unifiedSearch.channels.executeQuery();

      expect(searchAll).toHaveBeenCalledTimes(3);
      expect(unifiedSearch.channels.items).toEqual([first.channel, later.channel]);
    });

    it('does nothing during the typing pause', async () => {
      const unifiedSearch = new UnifiedSearch(client);
      const controller = controllerFor(unifiedSearch);
      searchAll.mockResolvedValueOnce(response(firstPage()));
      controller.search('ali');
      await vi.advanceTimersByTimeAsync(LONG_PAUSE_MS);

      searchAll.mockResolvedValue(response({}));
      controller.search('alice');
      expect(unifiedSearch.messages.search()).toBeUndefined();
      await vi.advanceTimersByTimeAsync(LONG_PAUSE_MS);

      expect(searchAll).toHaveBeenCalledTimes(2);
      expect(requestOfCall(1)).toEqual({
        entities: ['channels', 'messages'],
        messages_include_members: true,
        query: 'alice',
      });
    });

    it('is dropped when a new text arrives before it runs', async () => {
      const unifiedSearch = new UnifiedSearch(client);
      const controller = controllerFor(unifiedSearch);
      searchAll.mockResolvedValueOnce(response(firstPage()));
      controller.search('ali');
      await vi.advanceTimersByTimeAsync(LONG_PAUSE_MS);

      searchAll.mockResolvedValue(response({}));
      unifiedSearch.messages.search(); // debounced load-more
      controller.search('alice');
      await vi.advanceTimersByTimeAsync(LONG_PAUSE_MS);

      expect(searchAll).toHaveBeenCalledTimes(2);
      expect(requestOfCall(1)).not.toHaveProperty('next');
    });

    it('waits as long as the shared pause, after setDebounceOptions too', async () => {
      const unifiedSearch = new UnifiedSearch(client);
      const controller = controllerFor(unifiedSearch);
      searchAll.mockResolvedValueOnce(response(firstPage()));
      controller.search('ali');
      await vi.advanceTimersByTimeAsync(LONG_PAUSE_MS);

      unifiedSearch.channels.setDebounceOptions({ debounceMs: 1000 });
      searchAll.mockResolvedValue(response({ messages: {} }));
      unifiedSearch.messages.search();
      await vi.advanceTimersByTimeAsync(999);
      expect(searchAll).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(1);
      expect(searchAll).toHaveBeenCalledTimes(2);
    });

    it.each([
      ['a 429', apiError(9, 429), true],
      ['backend_timeout', undefined, true],
      ['a 500', apiError(-1, 500), true],
      ['offline', new AxiosError('Network Error', AxiosError.ERR_NETWORK), true],
      ['a 400', apiError(4, 400), false],
      ['internal_error', undefined, false],
      ['unsupported', undefined, false],
    ])(
      'keeps the loaded rows when a load-more fails (%s)',
      async (code, error, retryable) => {
        const unifiedSearch = new UnifiedSearch(client);
        const controller = controllerFor(unifiedSearch);
        searchAll.mockResolvedValueOnce(response(firstPage()));
        controller.search('ali');
        await vi.advanceTimersByTimeAsync(LONG_PAUSE_MS);

        if (error) searchAll.mockRejectedValueOnce(error);
        else
          searchAll.mockResolvedValueOnce(
            response({
              messages: { error: { code, message: code } },
            } as unknown as Answer),
          );
        await unifiedSearch.messages.executeQuery();

        expect(unifiedSearch.messages.items?.map(({ id }) => id)).toEqual(['m1']);
        expect(unifiedSearch.messages.lastQueryError).toBeDefined();
        expect(unifiedSearch.messages.hasNext).toBe(retryable);
        expect(getSearchSourceStatus(controller, unifiedSearch.messages).status).toBe(
          'results',
        );
      },
    );

    it('pauses loading more after a failed page, except for a retry', async () => {
      const unifiedSearch = new UnifiedSearch(client);
      controllerFor(unifiedSearch).search('ali');
      searchAll.mockResolvedValueOnce(response(firstPage()));
      await vi.advanceTimersByTimeAsync(LONG_PAUSE_MS);
      searchAll.mockClear();

      const { messages } = unifiedSearch;
      searchAll.mockRejectedValue(
        new AxiosError('Network Error', AxiosError.ERR_NETWORK),
      );
      const unsubscribe = messages.state.subscribe(() => {
        messages.search();
      });
      await vi.advanceTimersByTimeAsync(30_000);
      unsubscribe();
      expect(searchAll).toHaveBeenCalledTimes(1);

      await messages.executeQuery();
      expect(searchAll).toHaveBeenCalledTimes(2);
    });

    it('does not send a rejected cursor again', async () => {
      const unifiedSearch = new UnifiedSearch(client);
      controllerFor(unifiedSearch).search('ali');
      searchAll.mockResolvedValueOnce(response(firstPage()));
      await vi.advanceTimersByTimeAsync(LONG_PAUSE_MS);

      searchAll.mockRejectedValue(apiError(4, 400));
      await unifiedSearch.messages.executeQuery();
      expect(requestOfCall(1).next).toEqual({ messages: 'messages-2' });

      unifiedSearch.messages.search();
      await vi.advanceTimersByTimeAsync(LONG_PAUSE_MS);
      expect(searchAll).toHaveBeenCalledTimes(2);
    });

    it('aborts a next page in flight once a new text goes out, and drops its answer', async () => {
      const unifiedSearch = new UnifiedSearch(client);
      const controller = controllerFor(unifiedSearch);
      searchAll.mockResolvedValueOnce(response(firstPage()));
      controller.search('ali');
      await vi.advanceTimersByTimeAsync(LONG_PAUSE_MS);

      const page2 = deferred<ReturnType<typeof response>>();
      searchAll
        .mockReturnValueOnce(page2.promise)
        .mockResolvedValueOnce(response({ channels: {}, messages: { results: [] } }));
      void unifiedSearch.messages.executeQuery();
      await vi.advanceTimersByTimeAsync(0);
      expect(requestOfCall(1).next).toEqual({ messages: 'messages-2' });

      controller.search('alice');
      await vi.advanceTimersByTimeAsync(LONG_PAUSE_MS);
      expect(signalOfCall(1).aborted).toBe(true);

      page2.resolve(
        response({ messages: { results: [{ message: message('m2', 'messaging:c2') }] } }),
      );
      await vi.advanceTimersByTimeAsync(0);
      expect(unifiedSearch.messages.items).toEqual([]);
      expect(unifiedSearch.messages.searchQuery).toBe('alice');
      expect(unifiedSearch.messages.isLoading).toBe(false);
    });
  });

  describe('the answer', () => {
    it('reads a section without its array as an empty page that ends the section', async () => {
      const unifiedSearch = new UnifiedSearch(client);
      const controller = controllerFor(unifiedSearch, true);
      searchAll.mockResolvedValue(response({ channels: {}, messages: {}, users: {} }));

      controller.search('ali');
      await vi.advanceTimersByTimeAsync(LONG_PAUSE_MS);

      for (const source of controller.sources) {
        expect(source.items).toEqual([]);
        expect(source.hasNext).toBe(false);
        expect(source.lastQueryError).toBeUndefined();
      }
      expect(getSearchStatus(controller)).toEqual({ status: 'no_results' });
    });

    it('fails a section missing from the answer with not_returned, retryable', async () => {
      const unifiedSearch = new UnifiedSearch(client);
      const controller = controllerFor(unifiedSearch);
      searchAll.mockResolvedValue(response({ channels: {} }));

      controller.search('ali');
      await vi.advanceTimersByTimeAsync(LONG_PAUSE_MS);

      const { lastQueryError } = unifiedSearch.messages;
      expect(lastQueryError).toBeInstanceOf(UnifiedSearchError);
      expect((lastQueryError as UnifiedSearchError).code).toBe('not_returned');
      expect(unifiedSearch.messages.hasNext).toBe(true);
      expect(getSearchSourceStatus(controller, unifiedSearch.messages)).toEqual({
        status: 'failed',
        error: lastQueryError,
        retryable: true,
      });
      expect(unifiedSearch.channels.items).toEqual([]);
    });

    it("gives each section's error to that section only", async () => {
      const unifiedSearch = new UnifiedSearch(client);
      const controller = controllerFor(unifiedSearch, true);
      searchAll.mockResolvedValue(
        response({
          channels: { channels: [] },
          messages: { error: { code: 'backend_timeout', message: 'timed out' } },
          users: { error: { code: 'unsupported', message: 'not for this app' } },
        }),
      );

      controller.search('ali');
      await vi.advanceTimersByTimeAsync(LONG_PAUSE_MS);

      const { channels, messages, users } = unifiedSearch;
      expect(channels.lastQueryError).toBeUndefined();
      expect(messages.lastQueryError).toEqual(
        expect.objectContaining({ code: 'backend_timeout', message: 'timed out' }),
      );
      expect(users.lastQueryError).toEqual(
        expect.objectContaining({ code: 'unsupported', message: 'not for this app' }),
      );
      expect(messages.hasNext).toBe(true);
      expect(users.hasNext).toBe(false);

      // the spec's first example
      expect(getSearchStatus(controller)).toEqual({ status: 'sections' });
      expect(getSearchSourceStatus(controller, users)).toEqual({ status: 'unavailable' });
      expect(getSearchSourceStatus(controller, channels)).toEqual({ status: 'empty' });
      expect(getSearchSourceStatus(controller, messages)).toMatchObject({
        status: 'failed',
        retryable: true,
      });
    });

    it('treats an unknown section code as a final failure', async () => {
      const unifiedSearch = new UnifiedSearch(client);
      const controller = controllerFor(unifiedSearch);
      searchAll.mockResolvedValue(
        response({
          channels: { channels: [] },
          messages: {
            error: { code: 'shed', message: 'shed' },
          } as unknown as Answer['messages'],
        }),
      );

      controller.search('ali');
      await vi.advanceTimersByTimeAsync(LONG_PAUSE_MS);

      expect(unifiedSearch.messages.hasNext).toBe(false);
      expect(getSearchSourceStatus(controller, unifiedSearch.messages)).toMatchObject({
        status: 'failed',
        retryable: false,
      });
    });

    it.each([
      ['a 503', apiError(undefined, 503), true],
      ['a 429', apiError(9, 429), true],
      ['offline', new AxiosError('Network Error', AxiosError.ERR_NETWORK), true],
      ['a 500', apiError(-1, 500), true],
      ['a 400', apiError(4, 400), false],
      ['a 403', apiError(17, 403), false],
    ])(
      'gives a request error (%s) to every section, as it came',
      async (_, error, retryable) => {
        const unifiedSearch = new UnifiedSearch(client);
        const controller = controllerFor(unifiedSearch);
        searchAll.mockRejectedValue(error);

        controller.search('ali');
        await vi.advanceTimersByTimeAsync(LONG_PAUSE_MS);

        for (const source of [unifiedSearch.channels, unifiedSearch.messages]) {
          expect(source.lastQueryError).toBe(error);
          expect(source.hasNext).toBe(retryable);
        }
        expect(getSearchStatus(controller)).toEqual({
          status: 'failed',
          error,
          retryable,
        });
      },
    );

    it('shows every section internal_error as failed, without Try again', async () => {
      const unifiedSearch = new UnifiedSearch(client);
      const controller = controllerFor(unifiedSearch);
      const internalError = { error: { code: 'internal_error', message: 'boom' } };
      searchAll.mockResolvedValue(
        response({
          channels: internalError,
          messages: internalError,
        } as unknown as Answer),
      );

      controller.search('ali');
      await vi.advanceTimersByTimeAsync(LONG_PAUSE_MS);

      for (const source of [unifiedSearch.channels, unifiedSearch.messages]) {
        expect(source.hasNext).toBe(false);
        expect(getSearchSourceStatus(controller, source)).toMatchObject({
          status: 'failed',
          retryable: false,
        });
      }
      expect(getSearchStatus(controller)).toMatchObject({
        status: 'failed',
        retryable: false,
      });
    });

    it('keeps the current user in people, in the server order (D4)', async () => {
      const unifiedSearch = new UnifiedSearch(client);
      const controller = controllerFor(unifiedSearch, true);
      const zoe = generateUser({ id: 'zoe' }) as FullUserResponse;
      const ann = generateUser({ id: 'ann' }) as FullUserResponse;
      const me = generateUser({ id: ME }) as FullUserResponse;
      searchAll.mockResolvedValue(
        response({ users: { users: [zoe, me, ann], next: 'u-2' } }),
      );

      controller.search('ali');
      await vi.advanceTimersByTimeAsync(LONG_PAUSE_MS);

      expect(unifiedSearch.users.items).toEqual([zoe, me, ann]);
      expect(unifiedSearch.users.next).toBe('u-2');
      expect(unifiedSearch.users.hasNext).toBe(true);
    });

    it("keeps the messages section's results_warning in lastQueryWarning", async () => {
      const unifiedSearch = new UnifiedSearch(client);
      const controller = controllerFor(unifiedSearch);
      searchAll.mockResolvedValue(
        response({
          channels: { channels: [] },
          messages: {
            results: [{ message: message('m1', 'messaging:c1') }],
            results_warning: {
              channel_search_count: 500,
              warning_code: 1,
              warning_description: 'Only the 500 most recent channels were searched',
            },
          },
        }),
      );

      controller.search('ali');
      await vi.advanceTimersByTimeAsync(LONG_PAUSE_MS);

      expect(unifiedSearch.messages.state.getLatestValue().lastQueryWarning).toBe(
        'Only the 500 most recent channels were searched',
      );
      expect('lastQueryWarning' in unifiedSearch.channels.state.getLatestValue()).toBe(
        false,
      );
    });
  });

  describe('aborting', () => {
    it('aborts the request only when every waiting section aborted', async () => {
      const unifiedSearch = new UnifiedSearch(client);
      const controller = controllerFor(unifiedSearch);
      const pending = deferred<ReturnType<typeof response>>();
      searchAll.mockReturnValueOnce(pending.promise);

      controller.search('ali');
      await vi.advanceTimersByTimeAsync(LONG_PAUSE_MS);
      expect(unifiedSearch.channels.isLoading).toBe(true);

      unifiedSearch.channels.cancelScheduledQuery();
      expect(signalOfCall(0).aborted).toBe(false);
      expect(unifiedSearch.channels.isLoading).toBe(false);

      unifiedSearch.messages.cancelScheduledQuery();
      expect(signalOfCall(0).aborted).toBe(true);

      pending.resolve(response({ channels: {}, messages: {} }));
      await vi.advanceTimersByTimeAsync(0);
      expect(unifiedSearch.channels.items).toBeUndefined();
      expect(unifiedSearch.messages.items).toBeUndefined();
    });

    it('keeps the request for the sections still waiting on it', async () => {
      const unifiedSearch = new UnifiedSearch(client);
      const controller = controllerFor(unifiedSearch);
      const pending = deferred<ReturnType<typeof response>>();
      searchAll.mockReturnValueOnce(pending.promise);

      controller.search('ali');
      await vi.advanceTimersByTimeAsync(LONG_PAUSE_MS);
      unifiedSearch.channels.cancelScheduledQuery();

      pending.resolve(
        response({
          channels: { channels: [generateChannel()] },
          messages: { results: [{ message: message('m1', 'messaging:c1') }] },
        }),
      );
      await vi.advanceTimersByTimeAsync(0);

      expect(unifiedSearch.channels.items).toBeUndefined();
      expect(unifiedSearch.messages.items).toHaveLength(1);
    });

    it('aborts the old request when a newer text replaces it for every section', async () => {
      const unifiedSearch = new UnifiedSearch(client);
      const controller = controllerFor(unifiedSearch);
      const stale = deferred<ReturnType<typeof response>>();
      searchAll
        .mockReturnValueOnce(stale.promise)
        .mockResolvedValueOnce(response({ channels: {}, messages: { results: [] } }));

      controller.search('ali');
      await vi.advanceTimersByTimeAsync(LONG_PAUSE_MS);
      controller.search('alice');
      expect(signalOfCall(0).aborted).toBe(false);
      await vi.advanceTimersByTimeAsync(LONG_PAUSE_MS);

      expect(signalOfCall(0).aborted).toBe(true);
      expect(requestOfCall(1).query).toBe('alice');

      stale.resolve(
        response({
          messages: { results: [{ message: message('old', 'messaging:c1') }] },
        }),
      );
      await vi.advanceTimersByTimeAsync(0);
      expect(unifiedSearch.messages.items).toEqual([]);
      expect(unifiedSearch.messages.searchQuery).toBe('alice');
    });

    it('sends nothing when every part aborted before the request went out', async () => {
      const unifiedSearch = new UnifiedSearch(client);
      controllerFor(unifiedSearch);
      unifiedSearch.channels.activate();

      void unifiedSearch.channels.executeQuery('ali');
      unifiedSearch.channels.cancelScheduledQuery();
      await vi.advanceTimersByTimeAsync(0);

      expect(searchAll).not.toHaveBeenCalled();
      expect(unifiedSearch.channels.isLoading).toBe(false);
    });
  });

  describe('channel data', () => {
    it("gives each channel result's data with its members, and stores nothing", async () => {
      const unifiedSearch = new UnifiedSearch(client);
      const controller = controllerFor(unifiedSearch);
      const result = generateChannel({
        channel: { id: 'group', member_count: 7, ...named('Group') },
        members: [member('ann'), member('bob')],
      });
      searchAll.mockResolvedValue(
        response({ channels: { channels: [result, {} as typeof result] }, messages: {} }),
      );

      controller.search('gro');
      await vi.advanceTimersByTimeAsync(LONG_PAUSE_MS);

      expect(unifiedSearch.channels.items).toEqual([
        { ...result.channel, members: result.members },
      ]);
      expect(client.channelManager.get('messaging:group')).toBeUndefined();
    });

    it("keeps each message's channel data as it came, and stores nothing", async () => {
      const unifiedSearch = new UnifiedSearch(client);
      const controller = controllerFor(unifiedSearch);
      const withMembers = message('m1', 'messaging:dm');
      withMembers.channel = {
        ...withMembers.channel,
        members: [member(ME), member('zoe')],
      } as SearchResultMessage['channel'];
      searchAll.mockResolvedValue(
        response({ channels: {}, messages: { results: [{ message: withMembers }, {}] } }),
      );

      controller.search('hello');
      await vi.advanceTimersByTimeAsync(LONG_PAUSE_MS);

      expect(unifiedSearch.messages.items).toEqual([withMembers]);
      expect(client.channelManager.get('messaging:dm')).toBeUndefined();
    });

    it('loads the next page while a channels page comes back empty with a cursor', async () => {
      const unifiedSearch = new UnifiedSearch(client);
      const controller = controllerFor(unifiedSearch);
      const found = generateChannel({ channel: { id: 'found' } });
      searchAll
        .mockResolvedValueOnce(
          response({
            channels: { channels: [], next: 'c-2' },
            messages: { results: [] },
          }),
        )
        .mockResolvedValueOnce(response({ channels: { channels: [], next: 'c-3' } }))
        .mockResolvedValueOnce(
          response({ channels: { channels: [found], next: 'c-4' } }),
        );

      controller.search('gro');
      await vi.advanceTimersByTimeAsync(LONG_PAUSE_MS);

      expect(searchAll).toHaveBeenCalledTimes(3);
      expect(requestOfCall(1)).toEqual({
        entities: ['channels'],
        limit: 30,
        next: { channels: 'c-2' },
        query: 'gro',
      });
      expect(requestOfCall(2).next).toEqual({ channels: 'c-3' });
      expect(unifiedSearch.channels.items).toEqual([found.channel]);
      expect(unifiedSearch.channels.next).toBe('c-4');
      expect(unifiedSearch.messages.items).toEqual([]);
    });

    it('stops after 3 more empty channel pages and keeps the last cursor', async () => {
      const unifiedSearch = new UnifiedSearch(client);
      const controller = controllerFor(unifiedSearch);
      searchAll
        .mockResolvedValueOnce(
          response({
            channels: { channels: [], next: 'c-2' },
            messages: { results: [] },
          }),
        )
        .mockResolvedValueOnce(response({ channels: { channels: [], next: 'c-3' } }))
        .mockResolvedValueOnce(response({ channels: { channels: [], next: 'c-4' } }))
        .mockResolvedValueOnce(response({ channels: { channels: [], next: 'c-5' } }));

      controller.search('gro');
      await vi.advanceTimersByTimeAsync(LONG_PAUSE_MS);

      expect(searchAll).toHaveBeenCalledTimes(4);
      expect(unifiedSearch.channels.items).toEqual([]);
      expect(unifiedSearch.channels.next).toBe('c-5');
      expect(unifiedSearch.channels.hasNext).toBe(true);
    });

    it('loads past an empty channels page on a load-more too, and keeps the loaded rows', async () => {
      const unifiedSearch = new UnifiedSearch(client);
      const controller = controllerFor(unifiedSearch);
      const first = generateChannel({ channel: { id: 'first' } });
      const later = generateChannel({ channel: { id: 'later' } });
      searchAll.mockResolvedValueOnce(
        response({ channels: { channels: [first], next: 'c-2' }, messages: {} }),
      );
      controller.search('gro');
      await vi.advanceTimersByTimeAsync(LONG_PAUSE_MS);

      searchAll
        .mockResolvedValueOnce(response({ channels: { channels: [], next: 'c-3' } }))
        .mockResolvedValueOnce(response({ channels: { channels: [later] } }));
      await unifiedSearch.channels.executeQuery();

      expect(requestOfCall(2).next).toEqual({ channels: 'c-3' });
      expect(unifiedSearch.channels.items).toEqual([first.channel, later.channel]);
      expect(unifiedSearch.channels.hasNext).toBe(false);
    });

    it('fails the section when a refetch fails, and drops nothing already loaded', async () => {
      const unifiedSearch = new UnifiedSearch(client);
      const controller = controllerFor(unifiedSearch);
      const error = apiError(9, 429);
      searchAll
        .mockResolvedValueOnce(
          response({
            channels: { channels: [], next: 'c-2' },
            messages: { results: [] },
          }),
        )
        .mockRejectedValueOnce(error);

      controller.search('gro');
      await vi.advanceTimersByTimeAsync(LONG_PAUSE_MS);

      expect(unifiedSearch.channels.lastQueryError).toBe(error);
      expect(unifiedSearch.channels.hasNext).toBe(true);
      expect(unifiedSearch.messages.items).toEqual([]);
    });

    it('leaves a channel the app already loaded untouched', async () => {
      const unifiedSearch = new UnifiedSearch(client);
      const controller = controllerFor(unifiedSearch);
      const loaded = client.channelManager.ensure({ id: 'general', type: 'messaging' });
      loaded.data = { ...named('General'), member_count: 40 };

      searchAll.mockResolvedValue(
        response({
          channels: {
            channels: [
              generateChannel({
                channel: { id: 'general', member_count: 41, ...named('Renamed') },
                members: [member('zed')],
              }),
            ],
          },
          messages: {},
        }),
      );
      controller.search('gen');
      await vi.advanceTimersByTimeAsync(LONG_PAUSE_MS);

      expect(unifiedSearch.channels.items?.[0]).toMatchObject(named('Renamed'));
      expect(nameOf(loaded)).toBe('General');
      expect(loaded.state.getLatestValue().memberCount).toBe(40);
    });
  });

  it.each([
    ['unsupported', new UnifiedSearchError('unsupported'), true],
    ['internal_error', new UnifiedSearchError('internal_error'), false],
    ['HTTP 403', apiError(17, 403), false],
  ])('isUnavailableError: %s: %s', (_, error, expected) => {
    const { channels, messages, users } = new UnifiedSearch(client);
    for (const section of [channels, messages, users]) {
      expect(section.isUnavailableError(error)).toBe(expected);
    }
  });

  describe('isRetryableError', () => {
    it.each([
      ['backend_timeout', new UnifiedSearchError('backend_timeout'), true],
      ['backend_unavailable', new UnifiedSearchError('backend_unavailable'), true],
      ['not_returned', new UnifiedSearchError('not_returned'), true],
      ['unsupported', new UnifiedSearchError('unsupported'), false],
      ['internal_error', new UnifiedSearchError('internal_error'), false],
      ['an unknown code', new UnifiedSearchError('shed'), false],
      [
        'a network failure',
        new AxiosError('Network Error', AxiosError.ERR_NETWORK),
        true,
      ],
      ['an OfflineError', new OfflineError('offline', { type: 'connection:lost' }), true],
      ['HTTP 429', apiError(9, 429), true],
      ['HTTP 503', apiError(undefined, 503), true],
      ['HTTP 500', apiError(-1, 500), true],
      ['HTTP 400', apiError(4, 400), false],
      ['HTTP 401', apiError(40, 401), false],
      ['HTTP 403', apiError(17, 403), false],
      ['a plain error', new Error('boom'), true],
    ])('%s: %s', (_, error, expected) => {
      const { channels, messages, users } = new UnifiedSearch(client);
      for (const section of [channels, messages, users]) {
        expect(section.isRetryableError(error)).toBe(expected);
      }
    });
  });
});
