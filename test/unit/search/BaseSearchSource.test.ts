import { AxiosError } from 'axios';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  BaseSearchSource,
  BaseSearchSourceSync,
  SearchController,
} from '../../../src/search';
import type {
  QueryReturnValue,
  SearchQueryOptions,
  SearchSourceOptions,
} from '../../../src/search';
import { UnifiedSearchError } from '../../../src/search/unifiedSearch/UnifiedSearchError';
import { OfflineError } from '../../../src/offline-support/types';
import { StreamAPIError } from '../../../src/types';

const LONG_QUERY_DEBOUNCE_MS = 300;
const LOAD_MORE_PAUSE_MS = 2000;

type Item = { id: string };

const page = (length: number, prefix = 'item'): Item[] =>
  Array.from({ length }, (_, index) => ({ id: `${prefix}-${index}` }));

class TestSearchSource extends BaseSearchSource<Item> {
  readonly type = 'test';
  queryMock =
    vi.fn<
      (
        searchQuery: string,
        options?: SearchQueryOptions,
      ) => Promise<QueryReturnValue<Item>>
    >();

  constructor(options?: SearchSourceOptions) {
    super(options);
  }

  protected query(searchQuery: string, options?: SearchQueryOptions) {
    return this.queryMock(searchQuery, options);
  }

  protected filterQueryResults(items: Item[]) {
    return items;
  }
}

class TestSearchSourceSync extends BaseSearchSourceSync<Item> {
  readonly type = 'test-sync';
  queryMock = vi.fn<(searchQuery: string) => QueryReturnValue<Item>>();

  constructor(options?: SearchSourceOptions) {
    super(options);
  }

  protected query(searchQuery: string) {
    return this.queryMock(searchQuery);
  }

  protected filterQueryResults(items: Item[]) {
    return items;
  }
}

const apiError = (code: number | undefined, status: number) =>
  new StreamAPIError(`error ${code}`, { code, status, response: undefined });

const networkError = () => new AxiosError('Network Error', AxiosError.ERR_NETWORK);

const isScheduled = (source: TestSearchSource | TestSearchSourceSync) =>
  !!source.state.getLatestValue().isQueryScheduled;

describe('BaseSearchSource', () => {
  describe('acceptsQuery', () => {
    it('without maxQueryLength, accepts any non-empty text as before, untrimmed', () => {
      const source = new TestSearchSource();
      expect(source.maxQueryLength).toBeUndefined();
      expect(source.acceptsQuery('')).toBe(false);
      expect(source.acceptsQuery('a')).toBe(true);
      expect(source.acceptsQuery('   ')).toBe(true);
      expect(source.acceptsQuery('x'.repeat(500))).toBe(true);
    });

    it('without maxQueryLength, accepts the empty text with allowEmptySearchString', () => {
      const source = new TestSearchSource({ allowEmptySearchString: true });
      expect(source.acceptsQuery('')).toBe(true);
    });

    it('with maxQueryLength, trims the text before checking it', () => {
      const source = new TestSearchSource({ maxQueryLength: 3 });
      expect(source.maxQueryLength).toBe(3);
      expect(source.acceptsQuery('   ')).toBe(false);
      expect(source.acceptsQuery('  abc  ')).toBe(true);
      expect(source.acceptsQuery('abcd')).toBe(false);
      expect(source.acceptsQuery(' abcd ')).toBe(false);
    });

    it('with maxQueryLength, accepts a blank text only with allowEmptySearchString', () => {
      const source = new TestSearchSource({
        allowEmptySearchString: true,
        maxQueryLength: 3,
      });
      expect(source.acceptsQuery('')).toBe(true);
      expect(source.acceptsQuery('   ')).toBe(true);
      expect(source.acceptsQuery('abcd')).toBe(false);
    });

    it('counts code points, not UTF-16 code units', () => {
      const source = new TestSearchSource({ maxQueryLength: 3 });
      // each emoji is one code point and two UTF-16 code units
      expect('😀😀😀'.length).toBe(6);
      expect(source.acceptsQuery('😀😀😀')).toBe(true);
      expect(source.acceptsQuery('😀😀😀😀')).toBe(false);
    });

    it('decides whether a query is sent', async () => {
      const source = new TestSearchSource({ maxQueryLength: 3 });
      source.activate();
      source.queryMock.mockResolvedValue({ items: page(1) });

      expect(source.canExecuteQuery('abcd')).toBe(false);
      await source.executeQuery('abcd');
      expect(source.queryMock).not.toHaveBeenCalled();

      expect(source.canExecuteQuery(' abc ')).toBe(true);
      await source.executeQuery(' abc ');
      expect(source.queryMock).toHaveBeenCalledTimes(1);
    });

    it('with maxQueryLength, queries the trimmed text on every page and keeps the typed one', async () => {
      const source = new TestSearchSource({ maxQueryLength: 3, pageSize: 1 });
      source.activate();
      source.queryMock.mockResolvedValue({ items: page(1) });

      await source.executeQuery(' abc ');
      await source.executeQuery();

      expect(source.queryMock.mock.calls.map(([text]) => text)).toEqual(['abc', 'abc']);
      expect(source.searchQuery).toBe(' abc ');
    });

    it('without maxQueryLength, queries the text as typed', async () => {
      const source = new TestSearchSource();
      source.activate();
      source.queryMock.mockResolvedValue({ items: page(1) });

      await source.executeQuery('  ');
      await source.executeQuery(' abc ');

      expect(source.queryMock.mock.calls.map(([text]) => text)).toEqual(['  ', ' abc ']);
    });

    it('decides whether the sync source runs a query', () => {
      const source = new TestSearchSourceSync({ maxQueryLength: 2 });
      source.activate();
      source.queryMock.mockReturnValue({ items: page(1) });

      source.executeQuery('abc');
      expect(source.queryMock).not.toHaveBeenCalled();
      source.executeQuery('ab');
      expect(source.queryMock).toHaveBeenCalledWith('ab');
      source.executeQuery(' cd ');
      expect(source.queryMock).toHaveBeenLastCalledWith('cd');
    });
  });

  describe('isRetryableError', () => {
    const source = new TestSearchSource();

    it('retries an API error whose code is retryable', () => {
      expect(source.isRetryableError(apiError(9, 429))).toBe(true); // rate limit
      expect(source.isRetryableError(apiError(-1, 500))).toBe(true); // internal system error
      expect(source.isRetryableError(apiError(23, 408))).toBe(true); // request timeout
    });

    it('does not retry an API error whose code is final', () => {
      expect(source.isRetryableError(apiError(4, 400))).toBe(false); // input error
      expect(source.isRetryableError(apiError(17, 403))).toBe(false); // not allowed
    });

    it('does not retry an API error with an unknown code', () => {
      expect(source.isRetryableError(apiError(1234, 400))).toBe(false);
    });

    it('retries a request that got no answer', () => {
      expect(source.isRetryableError(networkError())).toBe(true);
      expect(
        source.isRetryableError(new OfflineError('offline', { type: 'connection:lost' })),
      ).toBe(true);
    });

    it('retries any other error', () => {
      expect(source.isRetryableError(new Error('boom'))).toBe(true);
      expect(source.isRetryableError(apiError(undefined, 503))).toBe(true);
    });

    it('treats a UnifiedSearchError as final (its sections decide otherwise)', () => {
      expect(source.isRetryableError(new UnifiedSearchError('backend_timeout'))).toBe(
        false,
      );
    });
  });

  describe('a failed query', () => {
    let source: TestSearchSource;

    beforeEach(() => {
      source = new TestSearchSource({ pageSize: 2 });
      source.activate();
    });

    it('keeps loading more possible after a network failure (offline)', async () => {
      const error = networkError();
      source.queryMock.mockRejectedValueOnce(error);

      await source.executeQuery('abc');

      expect(source.lastQueryError).toBe(error);
      expect(source.hasNext).toBe(true);
      expect(source.items).toBeUndefined();

      // reconnecting: the retry loads the page
      source.queryMock.mockResolvedValueOnce({ items: page(2) });
      await source.executeQuery('abc');
      expect(source.items).toEqual(page(2));
      expect(source.lastQueryError).toBeUndefined();
    });

    it('keeps loading more possible after an OfflineError', async () => {
      source.queryMock.mockRejectedValueOnce(
        new OfflineError('offline', { type: 'connection:lost' }),
      );
      await source.executeQuery('abc');
      expect(source.hasNext).toBe(true);
    });

    it('keeps loading more possible after a retryable API error', async () => {
      source.queryMock.mockRejectedValueOnce(apiError(9, 429));
      await source.executeQuery('abc');
      expect(source.hasNext).toBe(true);
    });

    it('stops loading more after a final API error', async () => {
      source.queryMock.mockRejectedValueOnce(apiError(4, 400));
      await source.executeQuery('abc');
      expect(source.hasNext).toBe(false);
    });

    it('asks an overridden isRetryableError', async () => {
      const isRetryableError = vi
        .spyOn(source, 'isRetryableError')
        .mockReturnValueOnce(false);
      const error = new Error('custom');
      source.queryMock.mockRejectedValueOnce(error);

      await source.executeQuery('abc');

      expect(isRetryableError).toHaveBeenCalledWith(error);
      expect(source.hasNext).toBe(false);
    });

    it('uses the same rule in the sync source', () => {
      const sync = new TestSearchSourceSync();
      sync.activate();
      sync.queryMock.mockImplementationOnce(() => {
        throw networkError();
      });
      sync.executeQuery('abc');
      expect(sync.hasNext).toBe(true);

      sync.queryMock.mockImplementationOnce(() => {
        throw apiError(4, 400);
      });
      sync.executeQuery('abc');
      expect(sync.hasNext).toBe(false);
    });
  });

  describe('loading more after a failed query', () => {
    let source: TestSearchSource;

    beforeEach(async () => {
      vi.useFakeTimers();
      source = new TestSearchSource({ pageSize: 2 });
      source.activate();
      source.queryMock.mockResolvedValueOnce({ items: page(2) });
      await source.executeQuery('abc');
      source.queryMock.mockClear();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    const failNextPage = async (error: Error = networkError()) => {
      source.queryMock.mockRejectedValueOnce(error);
      await source.executeQuery();
      source.queryMock.mockClear();
    };

    it.each([
      ['offline', networkError()],
      ['a rate limit', apiError(9, 429)],
      ['a server error', apiError(-1, 500)],
      ['an unknown error', new Error('boom')],
      ['a final error', apiError(4, 400)],
    ])('a list that loads more by itself does not repeat it (%s)', async (_, error) => {
      source.queryMock.mockRejectedValue(error);
      // at once on every change (while the page loads too), and after a throttled check
      const unsubscribe = source.state.subscribe(() => {
        source.search();
        setTimeout(() => source.search(), 500);
      });

      await vi.advanceTimersByTimeAsync(30_000);
      unsubscribe();

      expect(source.queryMock).toHaveBeenCalledTimes(1);
      expect(source.items).toEqual(page(2));
    });

    it('loads more again once the pause is over', async () => {
      await failNextPage();
      source.queryMock.mockResolvedValue({ items: page(1, 'more') });

      await vi.advanceTimersByTimeAsync(LOAD_MORE_PAUSE_MS - LONG_QUERY_DEBOUNCE_MS - 1);
      source.search();
      await vi.advanceTimersByTimeAsync(LONG_QUERY_DEBOUNCE_MS);
      expect(source.queryMock).not.toHaveBeenCalled();

      await vi.advanceTimersByTimeAsync(1);
      source.search();
      await vi.advanceTimersByTimeAsync(LONG_QUERY_DEBOUNCE_MS);
      expect(source.items).toEqual([...page(2), ...page(1, 'more')]);
      expect(source.lastQueryError).toBeUndefined();
    });

    it('retries at once with executeQuery()', async () => {
      await failNextPage();
      source.queryMock.mockResolvedValueOnce({ items: page(1, 'more') });
      await source.executeQuery();
      expect(source.items).toEqual([...page(2), ...page(1, 'more')]);
    });

    it('searches a new text during the pause', async () => {
      await failNextPage();
      source.queryMock.mockResolvedValueOnce({ items: page(1, 'new') });
      source.search('abcd');
      await vi.advanceTimersByTimeAsync(LONG_QUERY_DEBOUNCE_MS);
      expect(source.items).toEqual(page(1, 'new'));
    });

    it('keeps a text typed while the page that failed was loading', async () => {
      source.queryMock.mockImplementationOnce(async () => {
        await new Promise((resolve) => setTimeout(resolve, 100));
        throw networkError();
      });
      const failing = source.executeQuery();
      source.search('abcd');
      await vi.advanceTimersByTimeAsync(100);
      await failing;
      expect(isScheduled(source)).toBe(true);

      source.queryMock.mockResolvedValueOnce({ items: page(1, 'new') });
      await vi.advanceTimersByTimeAsync(LONG_QUERY_DEBOUNCE_MS);
      expect(source.items).toEqual(page(1, 'new'));
    });

    it('resetState() ends the pause', async () => {
      const list = new TestSearchSource({ allowEmptySearchString: true });
      list.activate();
      list.queryMock.mockRejectedValueOnce(networkError());
      await list.executeQuery('');

      list.queryMock.mockResolvedValueOnce({ items: page(1) });
      list.resetStateAndActivate();
      list.search();
      await vi.advanceTimersByTimeAsync(500);
      expect(list.items).toEqual(page(1));
    });

    it('pauses the sync source too', async () => {
      const sync = new TestSearchSourceSync({ pageSize: 2 });
      sync.activate();
      sync.queryMock.mockReturnValueOnce({ items: page(2) });
      sync.executeQuery('abc');
      sync.queryMock.mockClear().mockImplementation(() => {
        throw new Error('boom');
      });
      const unsubscribe = sync.state.subscribe(() => {
        setTimeout(() => sync.search(), 500);
      });

      await vi.advanceTimersByTimeAsync(30_000);
      unsubscribe();
      expect(sync.queryMock).toHaveBeenCalledTimes(1);
    });
  });

  describe('loading more while a new text is searched', () => {
    const searchNewText = async () => {
      const source = new TestSearchSource({ resetOnNewSearchQuery: false });
      source.activate();
      source.queryMock.mockResolvedValueOnce({ items: page(10, 'old') });
      await source.executeQuery('old');

      let answer: (result: QueryReturnValue<Item>) => void = () => undefined;
      source.queryMock.mockReturnValueOnce(
        new Promise((resolve) => {
          answer = resolve;
        }),
      );
      source.queryMock.mockResolvedValue({ items: page(10, 'next') });
      const newQuery = source.executeQuery('new');
      return { answer, newQuery, source };
    };

    it('waits for the first page, so it neither aborts it nor keeps the old results', async () => {
      const { answer, newQuery, source } = await searchNewText();

      await source.executeQuery();
      expect(source.queryMock).toHaveBeenCalledTimes(2);
      expect(source.queryMock.mock.calls[1][1]?.signal?.aborted).toBe(false);

      answer({ items: page(10, 'new') });
      await newQuery;
      expect(source.items).toEqual(page(10, 'new'));

      await source.executeQuery();
      expect(source.items).toEqual([...page(10, 'new'), ...page(10, 'next')]);
      expect(source.offset).toBe(20);
    });

    it('works again after the first page failed', async () => {
      const source = new TestSearchSource({ resetOnNewSearchQuery: false });
      source.activate();
      source.queryMock.mockResolvedValueOnce({ items: page(10, 'old') });
      await source.executeQuery('old');
      source.queryMock.mockRejectedValueOnce(networkError());
      await source.executeQuery('new');

      source.queryMock.mockResolvedValue({ items: page(10, 'new') });
      await source.executeQuery();
      expect(source.queryMock).toHaveBeenCalledTimes(3);
    });

    it('works from a state listener that sees the first page', async () => {
      const { answer, newQuery, source } = await searchNewText();
      const unsubscribe = source.state.subscribe(({ items }) => {
        if (items?.[0].id === 'new-0' && items.length === 10 && !source.isLoading) {
          void source.executeQuery();
        }
      });
      answer({ items: page(10, 'new') });
      await newQuery;
      unsubscribe();
      expect(source.queryMock).toHaveBeenCalledTimes(3);
    });

    it('works again after the new search was cancelled', async () => {
      const { source } = await searchNewText();
      source.cancelScheduledQuery();
      await source.executeQuery();
      expect(source.queryMock).toHaveBeenCalledTimes(3);
    });
  });

  describe('lastQueryWarning', () => {
    let source: TestSearchSource;

    beforeEach(() => {
      source = new TestSearchSource({ pageSize: 2 });
      source.activate();
    });

    it("copies a page's warning", async () => {
      source.queryMock.mockResolvedValueOnce({
        items: page(2),
        next: 'n1',
        warning: 'partial results',
      });
      await source.executeQuery('abc');
      expect(source.state.getLatestValue().lastQueryWarning).toBe('partial results');
    });

    it('follows the latest page', async () => {
      source.queryMock
        .mockResolvedValueOnce({ items: page(2), next: 'n1', warning: 'partial results' })
        .mockResolvedValueOnce({ items: page(2, 'p2'), next: undefined });
      await source.executeQuery('abc');
      await source.executeQuery();
      expect(source.state.getLatestValue().lastQueryWarning).toBeUndefined();
    });

    it('is kept when a next page fails', async () => {
      source.queryMock
        .mockResolvedValueOnce({ items: page(2), next: 'n1', warning: 'partial results' })
        .mockRejectedValueOnce(networkError());
      await source.executeQuery('abc');
      await source.executeQuery();
      expect(source.state.getLatestValue().lastQueryWarning).toBe('partial results');
    });

    it('is cleared by a new search query', async () => {
      let resolveInFlight: (value: QueryReturnValue<Item>) => void = () => undefined;
      const inFlight = new Promise<QueryReturnValue<Item>>((resolve) => {
        resolveInFlight = resolve;
      });
      source.queryMock
        .mockResolvedValueOnce({ items: page(2), warning: 'partial results' })
        .mockReturnValueOnce(inFlight);
      await source.executeQuery('abc');

      const second = source.executeQuery('abcd');
      expect(source.state.getLatestValue().lastQueryWarning).toBeUndefined();
      resolveInFlight({ items: page(1) });
      await second;
      expect(source.state.getLatestValue().lastQueryWarning).toBeUndefined();
    });

    it('stays unset, with no key, for a source that never returns one', async () => {
      source.queryMock.mockResolvedValueOnce({ items: page(1) });
      await source.executeQuery('abc');
      expect('lastQueryWarning' in source.state.getLatestValue()).toBe(false);
    });

    it('is copied by the sync source', () => {
      const sync = new TestSearchSourceSync();
      sync.activate();
      sync.queryMock.mockReturnValueOnce({ items: page(1), warning: 'partial results' });
      sync.executeQuery('abc');
      expect(sync.state.getLatestValue().lastQueryWarning).toBe('partial results');
    });
  });

  describe('isQueryScheduled with a query in flight', () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it('stays set when an older query answers during the pause', async () => {
      const source = new TestSearchSource();
      source.activate();
      let resolveFirst: (value: QueryReturnValue<Item>) => void = () => undefined;
      source.queryMock
        .mockReturnValueOnce(
          new Promise((resolve) => {
            resolveFirst = resolve;
          }),
        )
        .mockResolvedValueOnce({ items: page(1, 'fresh') });

      // an explicit query is in flight, then the user types
      const first = source.executeQuery('abc');
      source.search('abcd');
      resolveFirst({ items: page(1, 'stale') });
      await first;
      expect(isScheduled(source)).toBe(true);

      await vi.advanceTimersByTimeAsync(LONG_QUERY_DEBOUNCE_MS);
      expect(source.items).toEqual(page(1, 'fresh'));
      expect(isScheduled(source)).toBe(false);
    });
  });

  describe.each(['clear', 'exit'] as const)(
    'isQueryScheduled and SearchController.%s',
    (method) => {
      beforeEach(() => {
        vi.useFakeTimers();
      });

      afterEach(() => {
        vi.useRealTimers();
      });

      it('is cleared, and the scheduled query never runs', async () => {
        const source = new TestSearchSource();
        const controller = new SearchController({ sources: [source] });
        controller.activate();
        source.queryMock.mockResolvedValue({ items: page(1) });

        controller.search('abc');
        expect(isScheduled(source)).toBe(true);
        controller[method]();
        expect(isScheduled(source)).toBe(false);

        await vi.advanceTimersByTimeAsync(LONG_QUERY_DEBOUNCE_MS);
        expect(source.queryMock).not.toHaveBeenCalled();
      });
    },
  );

  describe('isQueryScheduled', () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    describe.each([
      ['BaseSearchSource', () => new TestSearchSource()],
      ['BaseSearchSourceSync', () => new TestSearchSourceSync()],
    ])('%s', (_, createSource) => {
      let source: TestSearchSource | TestSearchSourceSync;

      beforeEach(() => {
        source = createSource();
        source.activate();
        if (source instanceof TestSearchSource) {
          source.queryMock.mockResolvedValue({ items: page(10), next: 'n1' });
        } else {
          source.queryMock.mockReturnValue({ items: page(10), next: 'n1' });
        }
      });

      it('is unset before any search', () => {
        expect(isScheduled(source)).toBe(false);
      });

      it('is set by search(text) and cleared when the query runs', async () => {
        source.search('abc');
        expect(isScheduled(source)).toBe(true);

        await vi.advanceTimersByTimeAsync(LONG_QUERY_DEBOUNCE_MS);

        expect(source.queryMock).toHaveBeenCalledTimes(1);
        expect(isScheduled(source)).toBe(false);
      });

      it('is cleared in the same update that starts the query', async () => {
        const seen: Array<{ isLoading: boolean; isQueryScheduled?: boolean }> = [];
        source.search('abc');
        const unsubscribe = source.state.subscribeWithSelector(
          ({ isLoading, isQueryScheduled }) => ({ isLoading, isQueryScheduled }),
          (value) => seen.push(value),
        );

        await vi.advanceTimersByTimeAsync(LONG_QUERY_DEBOUNCE_MS);
        unsubscribe();

        expect(seen[0]).toEqual({ isLoading: false, isQueryScheduled: true });
        // between the pause and the answer there is no update that is neither
        const between = seen.slice(1, -1);
        expect(between.length).toBeGreaterThan(0);
        expect(between.every((s) => s.isLoading || s.isQueryScheduled)).toBe(true);
        expect(seen.at(-1)?.isLoading).toBe(false);
        expect(seen.at(-1)?.isQueryScheduled).toBeFalsy();
      });

      it('is cleared when the scheduled query is refused', async () => {
        source.search('');
        expect(isScheduled(source)).toBe(true);

        await vi.advanceTimersByTimeAsync(500);

        expect(source.queryMock).not.toHaveBeenCalled();
        expect(isScheduled(source)).toBe(false);
      });

      it('is cleared when the source was deactivated during the pause', async () => {
        source.search('abc');
        source.deactivate();

        await vi.advanceTimersByTimeAsync(LONG_QUERY_DEBOUNCE_MS);

        expect(source.queryMock).not.toHaveBeenCalled();
        expect(isScheduled(source)).toBe(false);
      });

      it('is cleared by cancelScheduledQuery, and the query never runs', async () => {
        source.search('abc');
        source.cancelScheduledQuery();
        expect(isScheduled(source)).toBe(false);

        await vi.advanceTimersByTimeAsync(LONG_QUERY_DEBOUNCE_MS);
        expect(source.queryMock).not.toHaveBeenCalled();
      });

      it('is cleared by resetState', () => {
        source.search('abc');
        source.resetState();
        expect(isScheduled(source)).toBe(false);
      });

      it('is cleared by a direct executeQuery call', async () => {
        source.search('abc');
        await source.executeQuery('abc');
        expect(isScheduled(source)).toBe(false);
      });

      it('is cleared after the scheduled run of an executeQuery override that skips super', async () => {
        const run = vi.fn();
        source.executeQuery = run as never;
        source.setDebounceOptions(); // the debounce calls the override

        source.search('abc');
        await vi.advanceTimersByTimeAsync(LONG_QUERY_DEBOUNCE_MS);

        expect(run).toHaveBeenCalledWith('abc');
        expect(isScheduled(source)).toBe(false);
      });

      it('is cleared by a direct load-more executeQuery call', async () => {
        await source.executeQuery('abc');
        source.state.partialNext({ isQueryScheduled: true });
        await source.executeQuery();
        expect(source.queryMock).toHaveBeenCalledTimes(2);
        expect(isScheduled(source)).toBe(false);
      });

      it('stays set while the user keeps typing', async () => {
        source.search('abc');
        await vi.advanceTimersByTimeAsync(100);
        source.search('abcd');
        expect(isScheduled(source)).toBe(true);
        await vi.advanceTimersByTimeAsync(LONG_QUERY_DEBOUNCE_MS);
        expect(source.queryMock).toHaveBeenCalledTimes(1);
        expect(source.queryMock.mock.calls[0][0]).toBe('abcd');
        expect(isScheduled(source)).toBe(false);
      });

      it('ignores load-more during the pause and keeps the new text', async () => {
        source.search('abc');
        await vi.advanceTimersByTimeAsync(LONG_QUERY_DEBOUNCE_MS);
        expect(source.queryMock).toHaveBeenCalledTimes(1);

        source.search('abcd');
        expect(source.search()).toBeUndefined();
        expect(isScheduled(source)).toBe(true);

        await vi.advanceTimersByTimeAsync(LONG_QUERY_DEBOUNCE_MS);

        expect(source.queryMock).toHaveBeenCalledTimes(2);
        expect(source.queryMock.mock.calls[1][0]).toBe('abcd');
        expect(source.searchQuery).toBe('abcd');
      });

      it('lets load-more run once the pause is over', async () => {
        source.search('abc');
        await vi.advanceTimersByTimeAsync(LONG_QUERY_DEBOUNCE_MS);

        source.search();
        expect(isScheduled(source)).toBe(false);
        await vi.advanceTimersByTimeAsync(LONG_QUERY_DEBOUNCE_MS);

        expect(source.queryMock).toHaveBeenCalledTimes(2);
        expect(source.queryMock.mock.calls[1][0]).toBe('abc');
      });
    });
  });
});
