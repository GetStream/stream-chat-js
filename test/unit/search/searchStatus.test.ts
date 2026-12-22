import { AxiosError } from 'axios';
import { StateStore } from '@stream-io/state-store';
import { describe, expect, it } from 'vitest';

import {
  BaseSearchSource,
  getSearchSourceStatus,
  getSearchStatus,
  SearchController,
  UnifiedSearchError,
} from '../../../src/search';
import type {
  QueryReturnValue,
  SearchSource,
  SearchSourceOptions,
  SearchSourceState,
} from '../../../src/search';
import { StreamAPIError } from '../../../src/types';

type Item = { id: string };

const RETRYABLE_SECTION_CODES = [
  'backend_timeout',
  'backend_unavailable',
  'not_returned',
];

class TestSearchSource extends BaseSearchSource<Item> {
  readonly type: string;

  constructor(type = 'test', options?: SearchSourceOptions) {
    super(options);
    this.type = type;
  }

  protected query(): Promise<QueryReturnValue<Item>> {
    return Promise.resolve({ items: [] });
  }

  protected filterQueryResults(items: Item[]) {
    return items;
  }
}

/** A section as UnifiedSearch builds it: its own codes decide, and the base rules for a failed request. */
class SectionSource extends TestSearchSource {
  isRetryableError(error: Error) {
    return error instanceof UnifiedSearchError
      ? RETRYABLE_SECTION_CODES.includes(error.code)
      : super.isRetryableError(error);
  }

  isUnavailableError(error: Error) {
    return error instanceof UnifiedSearchError && error.code === 'unsupported';
  }
}

const apiError = (code: number | undefined, status: number) =>
  new StreamAPIError(`error ${code}`, { code, status, response: undefined });

const items = (length: number): Item[] =>
  Array.from({ length }, (_, index) => ({ id: `item-${index}` }));

/** A source with its state set directly, active, having searched `searchQuery`. */
const sourceIn = <S extends TestSearchSource>(
  source: S,
  state: Partial<SearchSourceState<Item>>,
): S => {
  source.state.next({
    ...source.initialState,
    isActive: true,
    searchQuery: 'ali',
    ...state,
  });
  return source;
};

const controllerFor = (sources: SearchSource[], searchQuery = 'ali') => {
  const controller = new SearchController({
    config: { keepSingleActiveSource: false },
    sources,
  });
  controller.state.partialNext({ isActive: true, searchQuery });
  return controller;
};

const sourceStatus = (source: SearchSource, searchQuery = 'ali') =>
  getSearchSourceStatus(controllerFor([source], searchQuery), source);

/** A source that implements only the interface, without the optional members. */
const interfaceOnlySource = (
  state: Partial<SearchSourceState<Item>>,
  extra: Record<string, unknown> = {},
): SearchSource<Item> => {
  const store = new StateStore<SearchSourceState<Item>>({
    hasNext: true,
    isActive: true,
    isLoading: false,
    items: undefined,
    searchQuery: 'ali',
    ...state,
  });
  const read = () => store.getLatestValue();
  return {
    type: 'custom',
    state: store,
    activate: () => undefined,
    deactivate: () => undefined,
    canExecuteQuery: () => true,
    cancelScheduledQuery: () => undefined,
    resetState: () => undefined,
    search: () => undefined,
    setDebounceOptions: () => undefined,
    get hasNext() {
      return read().hasNext;
    },
    get hasResults() {
      return Array.isArray(read().items);
    },
    get initialState() {
      return read();
    },
    get isActive() {
      return read().isActive;
    },
    get isLoading() {
      return read().isLoading;
    },
    get items() {
      return read().items;
    },
    get lastQueryError() {
      return read().lastQueryError;
    },
    get next() {
      return read().next;
    },
    get offset() {
      return read().offset;
    },
    get searchQuery() {
      return read().searchQuery;
    },
    ...extra,
  };
};

describe('getSearchSourceStatus', () => {
  describe('idle: the source does not search the text', () => {
    it('for an empty text', () => {
      expect(sourceStatus(sourceIn(new TestSearchSource(), {}), '')).toEqual({
        status: 'idle',
      });
    });

    it('for a text over maxQueryLength, even while loading', () => {
      const source = sourceIn(new TestSearchSource('test', { maxQueryLength: 3 }), {
        isQueryScheduled: true,
        searchQuery: 'alice',
      });
      expect(sourceStatus(source, 'alice')).toEqual({ status: 'idle' });
    });

    it('for an interface-only source, with the check it had before', () => {
      expect(sourceStatus(interfaceOnlySource({ searchQuery: '' }), '')).toEqual({
        status: 'idle',
      });
      expect(
        sourceStatus(
          interfaceOnlySource(
            { items: [], searchQuery: '' },
            { allowEmptySearchString: true },
          ),
          '',
        ),
      ).toEqual({ status: 'empty' });
    });

    it('asks the source acceptsQuery when it has one', () => {
      const source = interfaceOnlySource(
        { items: items(1) },
        { acceptsQuery: (text: string) => text !== 'ali' },
      );
      expect(sourceStatus(source)).toEqual({ status: 'idle' });
    });
  });

  describe('loading', () => {
    it('during the typing pause, even with rows for the old text', () => {
      const source = sourceIn(new TestSearchSource(), {
        isQueryScheduled: true,
        items: items(3),
        searchQuery: 'al',
      });
      expect(sourceStatus(source)).toEqual({ status: 'loading' });
    });

    it('while the first page loads', () => {
      expect(sourceStatus(sourceIn(new TestSearchSource(), { isLoading: true }))).toEqual(
        { status: 'loading' },
      );
      expect(
        sourceStatus(sourceIn(new TestSearchSource(), { isLoading: true, items: [] })),
      ).toEqual({ status: 'loading' });
    });

    it('for a real typing pause', () => {
      const source = sourceIn(new TestSearchSource(), {});
      source.search('alice');
      expect(sourceStatus(source, 'alice')).toEqual({ status: 'loading' });
      source.cancelScheduledQuery();
    });
  });

  describe('results', () => {
    it('when the source has rows', () => {
      expect(sourceStatus(sourceIn(new TestSearchSource(), { items: items(2) }))).toEqual(
        { status: 'results' },
      );
    });

    it('while a next page loads', () => {
      const source = sourceIn(new TestSearchSource(), {
        isLoading: true,
        items: items(2),
      });
      expect(sourceStatus(source)).toEqual({ status: 'results' });
    });

    it('after a next page failed', () => {
      const source = sourceIn(new TestSearchSource(), {
        items: items(2),
        lastQueryError: new AxiosError('Network Error', AxiosError.ERR_NETWORK),
      });
      expect(sourceStatus(source)).toEqual({ status: 'results' });
    });

    it('not for rows of another text', () => {
      const source = sourceIn(new TestSearchSource(), {
        items: items(2),
        searchQuery: 'al',
      });
      expect(sourceStatus(source)).toEqual({ status: 'idle' });
    });
  });

  describe('unavailable: an error that says the source cannot be searched', () => {
    it('for the section code unsupported', () => {
      const source = sourceIn(new SectionSource(), {
        lastQueryError: new UnifiedSearchError('unsupported'),
      });
      expect(sourceStatus(source)).toEqual({ status: 'unavailable' });
    });

    it("for any source, by the source's own isUnavailableError()", () => {
      class CustomSource extends TestSearchSource {
        isUnavailableError(error: Error) {
          return error.message === 'turned off';
        }
      }
      const statusFor = (error: Error) =>
        sourceStatus(sourceIn(new CustomSource(), { lastQueryError: error }));

      expect(statusFor(new Error('turned off'))).toEqual({ status: 'unavailable' });
      const error = new Error('boom');
      expect(statusFor(error)).toEqual({ status: 'failed', error, retryable: true });
    });

    it('for no error of a source without isUnavailableError()', () => {
      const error = new UnifiedSearchError('unsupported');
      const source = sourceIn(new TestSearchSource(), { lastQueryError: error });
      expect(sourceStatus(source)).toEqual({ status: 'failed', error, retryable: false });
    });
  });

  describe('failed', () => {
    it.each(RETRYABLE_SECTION_CODES)('retryable for a section code %s', (code) => {
      const error = new UnifiedSearchError(code);
      const source = sourceIn(new SectionSource(), { lastQueryError: error });
      expect(sourceStatus(source)).toEqual({ status: 'failed', error, retryable: true });
    });

    it.each(['internal_error', 'some_new_code'])(
      'final for a section code %s',
      (code) => {
        const error = new UnifiedSearchError(code);
        const source = sourceIn(new SectionSource(), { lastQueryError: error });
        expect(sourceStatus(source)).toEqual({
          status: 'failed',
          error,
          retryable: false,
        });
      },
    );

    it('retryable offline', () => {
      const error = new AxiosError('Network Error', AxiosError.ERR_NETWORK);
      const source = sourceIn(new TestSearchSource(), { lastQueryError: error });
      expect(sourceStatus(source)).toEqual({ status: 'failed', error, retryable: true });
    });

    it('final for a 400', () => {
      const error = apiError(4, 400);
      const source = sourceIn(new TestSearchSource(), { lastQueryError: error });
      expect(sourceStatus(source)).toEqual({ status: 'failed', error, retryable: false });
    });

    it.each([
      ['a source', () => new TestSearchSource()],
      ['a section', () => new SectionSource()],
    ])('final for a 403 to the whole request, in %s', (_, makeSource) => {
      const error = apiError(17, 403);
      const source = sourceIn(makeSource(), { lastQueryError: error });
      expect(sourceStatus(source)).toEqual({ status: 'failed', error, retryable: false });
    });

    it('takes retryable from the base rule for an interface-only source', () => {
      const offline = new AxiosError('Network Error', AxiosError.ERR_NETWORK);
      expect(sourceStatus(interfaceOnlySource({ lastQueryError: offline }))).toEqual({
        status: 'failed',
        error: offline,
        retryable: true,
      });
      const final = apiError(4, 400);
      expect(sourceStatus(interfaceOnlySource({ lastQueryError: final }))).toEqual({
        status: 'failed',
        error: final,
        retryable: false,
      });
    });

    it("asks the source's isRetryableError when it has one", () => {
      const error = new Error('custom');
      const source = interfaceOnlySource(
        { lastQueryError: error },
        { isRetryableError: () => false },
      );
      expect(sourceStatus(source)).toEqual({ status: 'failed', error, retryable: false });
    });
  });

  describe('empty', () => {
    it('when the source answered with no rows', () => {
      expect(sourceStatus(sourceIn(new TestSearchSource(), { items: [] }))).toEqual({
        status: 'empty',
      });
    });
  });

  describe('idle: anything else', () => {
    it('for a source that has not searched yet', () => {
      expect(sourceStatus(sourceIn(new TestSearchSource(), { searchQuery: '' }))).toEqual(
        {
          status: 'idle',
        },
      );
    });

    it('for a source turned on after the search', () => {
      expect(sourceStatus(sourceIn(new TestSearchSource(), {}))).toEqual({
        status: 'idle',
      });
    });

    it('for an error of another text', () => {
      const source = sourceIn(new TestSearchSource(), {
        lastQueryError: apiError(4, 400),
        searchQuery: 'al',
      });
      expect(sourceStatus(source)).toEqual({ status: 'idle' });
    });
  });
});

describe('getSearchStatus', () => {
  const results = (type: string) =>
    sourceIn(new SectionSource(type), { items: items(2) });
  const empty = (type: string) => sourceIn(new SectionSource(type), { items: [] });
  const loading = (type: string) =>
    sourceIn(new SectionSource(type), { isLoading: true });
  const idle = (type: string) => sourceIn(new SectionSource(type), { searchQuery: '' });
  const failedWith = (type: string, error: Error) =>
    sourceIn(new SectionSource(type), { lastQueryError: error });
  const unavailable = (type: string) =>
    failedWith(type, new UnifiedSearchError('unsupported'));

  describe('idle', () => {
    it('with no active source', () => {
      const source = sourceIn(new SectionSource(), { isActive: false, items: items(2) });
      expect(getSearchStatus(controllerFor([source]))).toEqual({ status: 'idle' });
    });

    it('when every source is idle', () => {
      expect(getSearchStatus(controllerFor([idle('a'), idle('b')]))).toEqual({
        status: 'idle',
      });
      expect(getSearchStatus(controllerFor([results('a')], ''))).toEqual({
        status: 'idle',
      });
    });
  });

  describe('sections when any source has results', () => {
    it('next to loading, failed and idle sources', () => {
      const controller = controllerFor([
        loading('a'),
        results('b'),
        failedWith('c', apiError(4, 400)),
        idle('d'),
      ]);
      expect(getSearchStatus(controller)).toEqual({ status: 'sections' });
    });
  });

  describe('loading', () => {
    it('when a source is loading and none has results', () => {
      const controller = controllerFor([loading('a'), empty('b'), unavailable('c')]);
      expect(getSearchStatus(controller)).toEqual({ status: 'loading' });
    });
  });

  describe('failed', () => {
    it('when every source failed, retryable when any is, with that error', () => {
      const final = new UnifiedSearchError('internal_error');
      const retryable = new UnifiedSearchError('backend_timeout');
      const controller = controllerFor([
        failedWith('a', final),
        failedWith('b', retryable),
        idle('c'),
      ]);
      expect(getSearchStatus(controller)).toEqual({
        status: 'failed',
        error: retryable,
        retryable: true,
      });
    });

    it("when the sources that are not unavailable all failed, with a failed one's error", () => {
      const final = new UnifiedSearchError('internal_error');
      const timeout = new UnifiedSearchError('backend_timeout');
      expect(
        getSearchStatus(controllerFor([unavailable('a'), failedWith('b', final)])),
      ).toEqual({
        status: 'failed',
        error: final,
        retryable: false,
      });
      expect(
        getSearchStatus(controllerFor([unavailable('a'), failedWith('b', timeout)])),
      ).toEqual({ status: 'failed', error: timeout, retryable: true });
    });
  });

  describe('no_results', () => {
    it('when every source is unavailable', () => {
      const controller = controllerFor([unavailable('a'), unavailable('b'), idle('c')]);
      expect(getSearchStatus(controller)).toEqual({ status: 'no_results' });
    });

    it('when every source is empty or unavailable', () => {
      const controller = controllerFor([empty('a'), unavailable('b'), idle('c')]);
      expect(getSearchStatus(controller)).toEqual({ status: 'no_results' });
    });

    it('when every source is empty', () => {
      expect(getSearchStatus(controllerFor([empty('a'), empty('b')]))).toEqual({
        status: 'no_results',
      });
    });
  });

  describe('sections for anything else', () => {
    it('a failed source next to empty and unavailable ones', () => {
      const controller = controllerFor([
        empty('a'),
        unavailable('b'),
        failedWith('c', apiError(4, 400)),
      ]);
      expect(getSearchStatus(controller)).toEqual({ status: 'sections' });
    });
  });

  describe('the examples in the spec', () => {
    it('people unsupported, channels empty, messages backend_timeout: only messages shows, with Try again', () => {
      const users = failedWith('users', new UnifiedSearchError('unsupported'));
      const channels = empty('channels');
      const timeout = new UnifiedSearchError('backend_timeout');
      const messages = failedWith('messages', timeout);
      const controller = controllerFor([users, channels, messages]);

      expect(getSearchStatus(controller)).toEqual({ status: 'sections' });
      expect(getSearchSourceStatus(controller, users)).toEqual({ status: 'unavailable' });
      expect(getSearchSourceStatus(controller, channels)).toEqual({ status: 'empty' });
      expect(getSearchSourceStatus(controller, messages)).toEqual({
        status: 'failed',
        error: timeout,
        retryable: true,
      });
    });

    it('every section unsupported: no results, since no retry or new text fixes it', () => {
      const sections = ['users', 'channels', 'messages'].map(unavailable);
      const controller = controllerFor(sections);

      expect(getSearchStatus(controller)).toEqual({ status: 'no_results' });
      sections.forEach((section) =>
        expect(getSearchSourceStatus(controller, section)).toEqual({
          status: 'unavailable',
        }),
      );
    });

    it('every section internal_error: failed, without Try again', () => {
      const sections = ['users', 'channels', 'messages'].map((type) =>
        failedWith(type, new UnifiedSearchError('internal_error')),
      );
      const controller = controllerFor(sections);

      expect(getSearchStatus(controller)).toMatchObject({
        status: 'failed',
        retryable: false,
      });
      sections.forEach((section) =>
        expect(getSearchSourceStatus(controller, section)).toMatchObject({
          status: 'failed',
          retryable: false,
        }),
      );
    });

    it('one section internal_error next to sections with results: the sections show', () => {
      const failed = failedWith('users', new UnifiedSearchError('internal_error'));
      const controller = controllerFor([
        failed,
        results('channels'),
        results('messages'),
      ]);
      expect(getSearchStatus(controller)).toEqual({ status: 'sections' });
    });

    it('every section unsupported and a custom source with results: only the custom source shows', () => {
      const sections = ['users', 'channels', 'messages'].map(unavailable);
      const custom = sourceIn(new TestSearchSource('products'), { items: items(2) });
      const controller = controllerFor([...sections, custom]);

      expect(getSearchStatus(controller)).toEqual({ status: 'sections' });
      expect(getSearchSourceStatus(controller, custom)).toEqual({ status: 'results' });
      sections.forEach((section) =>
        expect(getSearchSourceStatus(controller, section)).toEqual({
          status: 'unavailable',
        }),
      );
    });

    it('a custom source with a final 400 and the sections empty: only the custom source shows, failed', () => {
      const badRequest = apiError(4, 400);
      const custom = sourceIn(new TestSearchSource('products'), {
        lastQueryError: badRequest,
      });
      const sections = ['users', 'channels', 'messages'].map(empty);
      const controller = controllerFor([...sections, custom]);

      expect(getSearchStatus(controller)).toEqual({ status: 'sections' });
      expect(getSearchSourceStatus(controller, custom)).toEqual({
        status: 'failed',
        error: badRequest,
        retryable: false,
      });
    });
  });
});
