import { beforeEach, describe, expect, it, vi } from 'vitest';

import type {
  PollResponseData,
  PollVotesPaginator,
  PollVotesPaginatorOptions,
  PollVoteResponseData,
  StreamChat,
} from '../../src';
import { Poll } from '../../src';
import { getClientWithUser } from './test-utils/getClient';
import { convertDateToTimestamp } from './test-utils/time';

const POLL_ID = 'poll-1';
const OTHER_POLL_ID = 'poll-2';
const OPTION_1 = 'option-1';
const OPTION_2 = 'option-2';

const makePollResponse = (id: string): PollResponseData =>
  ({
    allow_answers: true,
    allow_user_suggested_options: false,
    answers_count: 0,
    created_at: convertDateToTimestamp('2024-01-01T00:00:00.000Z'),
    created_by_id: 'creator',
    enforce_unique_vote: true,
    id,
    is_closed: false,
    latest_answers: [],
    latest_votes_by_option: {},
    name: 'Poll',
    options: [
      { id: OPTION_1, text: 'One' },
      { id: OPTION_2, text: 'Two' },
    ],
    own_votes: [],
    updated_at: convertDateToTimestamp('2024-01-01T00:00:00.000Z'),
    vote_count: 0,
    vote_counts_by_option: {},
    voting_visibility: 'public',
  }) as unknown as PollResponseData;

const makeVote = (
  id: string,
  createdAt: string,
  overrides: Partial<PollVoteResponseData> = {},
): PollVoteResponseData =>
  ({
    created_at: convertDateToTimestamp(createdAt),
    id,
    option_id: OPTION_1,
    poll_id: POLL_ID,
    updated_at: convertDateToTimestamp(createdAt),
    user_id: `voter-${id}`,
    ...overrides,
  }) as PollVoteResponseData;

const makeAnswer = (id: string, createdAt: string) =>
  makeVote(id, createdAt, {
    answer_text: `comment ${id}`,
    is_answer: true,
    option_id: '',
  });

const votesResponse = (
  votes: PollVoteResponseData[],
  cursors: { next?: string; prev?: string } = {},
) => ({ duration: '', votes, ...cursors });

const voteEvent = (
  type: 'poll.vote_casted' | 'poll.vote_changed' | 'poll.vote_removed',
  vote: PollVoteResponseData,
) => ({
  created_at: vote.updated_at,
  poll: makePollResponse(vote.poll_id ?? POLL_ID),
  poll_vote: vote,
  type,
});

describe('Poll vote lists', () => {
  let client: StreamChat;
  let poll: Poll;
  let answers: PollVotesPaginator;
  let optionVotes: PollVotesPaginator;

  const dispatch = (event: ReturnType<typeof voteEvent>) =>
    client.dispatchEvent(event as never);

  const load = async (
    paginator: PollVotesPaginator,
    votes: PollVoteResponseData[],
    cursors?: { next?: string },
  ) => {
    vi.spyOn(client, 'queryPollVotes').mockResolvedValueOnce(
      votesResponse(votes, cursors),
    );
    await paginator.toTail();
  };

  const startLoad = (paginator: PollVotesPaginator) => {
    let resolvePage: (value: ReturnType<typeof votesResponse>) => void = () => undefined;
    vi.spyOn(client, 'queryPollVotes').mockReturnValueOnce(
      new Promise((resolve) => {
        resolvePage = resolve;
      }) as never,
    );
    const loading = paginator.toTail();
    return { loading, resolvePage };
  };

  const loadWhileDispatching = async (
    paginator: PollVotesPaginator,
    votes: PollVoteResponseData[],
    events: ReturnType<typeof voteEvent>[],
  ) => {
    const { loading, resolvePage } = startLoad(paginator);
    events.forEach(dispatch);
    resolvePage(votesResponse(votes, { next: 'next-page-cursor' }));
    await loading;
  };

  const failWhileDispatching = async (
    paginator: PollVotesPaginator,
    events: ReturnType<typeof voteEvent>[],
  ) => {
    vi.spyOn(client, 'queryPollVotes').mockImplementationOnce(async () => {
      events.forEach(dispatch);
      throw new Error('page failed');
    });
    await paginator.toTail();
  };

  const reloadWith = async (
    paginator: PollVotesPaginator,
    votes: PollVoteResponseData[],
  ) => {
    vi.spyOn(client, 'queryPollVotes').mockResolvedValueOnce(votesResponse(votes));
    await paginator.reload();
  };

  const loadTwoPages = async (
    paginator: PollVotesPaginator,
    firstPage: PollVoteResponseData[],
    secondPage: PollVoteResponseData[],
  ) => {
    vi.spyOn(client, 'queryPollVotes')
      .mockResolvedValueOnce(votesResponse(firstPage, { next: 'next-cursor' }))
      .mockResolvedValueOnce(votesResponse(secondPage, { prev: 'prev-cursor' }));
    await paginator.toTail();
    await paginator.toTail();
  };

  const createOptionVotes = (
    optionId: string,
    paginatorOptions?: PollVotesPaginatorOptions['paginatorOptions'],
  ) => {
    const paginator = poll.createOptionVotesPaginator({
      filter: { option_id: optionId },
      paginatorOptions,
    });
    poll.registerVotesPaginator(paginator);
    return paginator;
  };

  const idsOf = (paginator: PollVotesPaginator) => paginator.items?.map(({ id }) => id);

  beforeEach(() => {
    client = getClientWithUser({ id: 'observer' });
    client.polls.registerSubscriptions();
    client.polls.hydratePollCache([
      { id: 'm1', poll: makePollResponse(POLL_ID) },
      { id: 'm2', poll: makePollResponse(OTHER_POLL_ID) },
    ] as never);
    poll = client.polls.fromState(POLL_ID) as Poll;
    answers = poll.createAnswersPaginator();
    poll.registerVotesPaginator(answers);
    optionVotes = createOptionVotes(OPTION_1);
  });

  it('creates lists of its own votes', () => {
    expect(answers.pollId).toBe(POLL_ID);
    expect(optionVotes.pollId).toBe(POLL_ID);
    expect(optionVotes.filter).toEqual({ option_id: OPTION_1 });
  });

  it('adds a new comment to a registered comments list, latest first', async () => {
    await load(answers, [makeAnswer('a1', '2024-01-01T00:00:00.000Z')]);

    dispatch(voteEvent('poll.vote_casted', makeAnswer('a2', '2024-01-02T00:00:00.000Z')));

    expect(idsOf(answers)).toEqual(['a2', 'a1']);
  });

  it('stops updating a list once it is unregistered', async () => {
    const unregistered = poll.createAnswersPaginator();
    const unregister = poll.registerVotesPaginator(unregistered);
    await load(unregistered, [makeAnswer('a1', '2024-01-01T00:00:00.000Z')]);

    unregister();
    dispatch(voteEvent('poll.vote_casted', makeAnswer('a2', '2024-01-02T00:00:00.000Z')));

    expect(idsOf(unregistered)).toEqual(['a1']);
  });

  it('keeps a vote out of the comments list and a comment out of the votes list', async () => {
    await load(answers, []);
    await load(optionVotes, []);

    dispatch(voteEvent('poll.vote_casted', makeVote('v1', '2024-01-02T00:00:00.000Z')));
    dispatch(voteEvent('poll.vote_casted', makeAnswer('a1', '2024-01-03T00:00:00.000Z')));

    expect(idsOf(answers)).toEqual(['a1']);
    expect(idsOf(optionVotes)).toEqual(['v1']);
  });

  it('moves an edited comment to the top, listed once', async () => {
    await load(answers, [
      makeAnswer('a2', '2024-01-02T00:00:00.000Z'),
      makeAnswer('a1', '2024-01-01T00:00:00.000Z'),
    ]);

    dispatch(
      voteEvent('poll.vote_changed', {
        ...makeAnswer('a1', '2024-01-01T00:00:00.000Z'),
        answer_text: 'edited',
        updated_at: convertDateToTimestamp('2024-01-05T00:00:00.000Z'),
      }),
    );

    expect(answers.items?.map(({ answer_text, id }) => [id, answer_text])).toEqual([
      ['a1', 'edited'],
      ['a2', 'comment a2'],
    ]);
  });

  it('keeps the lists of two options apart, and moves a changed vote between them', async () => {
    const otherOptionVotes = createOptionVotes(OPTION_2);
    await load(optionVotes, [
      makeVote('v2', '2024-01-02T00:00:00.000Z'),
      makeVote('v1', '2024-01-01T00:00:00.000Z'),
    ]);
    await load(otherOptionVotes, [
      makeVote('w1', '2024-01-02T00:00:00.000Z', { option_id: OPTION_2 }),
    ]);

    dispatch(
      voteEvent('poll.vote_changed', {
        ...makeVote('v1', '2024-01-01T00:00:00.000Z'),
        option_id: OPTION_2,
        updated_at: convertDateToTimestamp('2024-01-03T00:00:00.000Z'),
      }),
    );

    expect(idsOf(optionVotes)).toEqual(['v2']);
    expect(idsOf(otherOptionVotes)).toEqual(['w1', 'v1']);
  });

  it('keeps two lists of the same option with different filters apart', async () => {
    const ownVotes = poll.createOptionVotesPaginator({
      filter: { option_id: OPTION_1, user_id: 'voter-v1' },
    });
    poll.registerVotesPaginator(ownVotes);
    await load(optionVotes, []);
    await load(ownVotes, []);

    dispatch(voteEvent('poll.vote_casted', makeVote('v1', '2024-01-01T00:00:00.000Z')));
    dispatch(voteEvent('poll.vote_casted', makeVote('v2', '2024-01-02T00:00:00.000Z')));

    expect(idsOf(optionVotes)).toEqual(['v2', 'v1']);
    expect(idsOf(ownVotes)).toEqual(['v1']);
  });

  it('removes a removed vote and a removed comment from their lists', async () => {
    await load(answers, [makeAnswer('a1', '2024-01-01T00:00:00.000Z')]);
    await load(optionVotes, [makeVote('v1', '2024-01-01T00:00:00.000Z')]);

    dispatch(
      voteEvent('poll.vote_removed', makeAnswer('a1', '2024-01-01T00:00:00.000Z')),
    );
    dispatch(voteEvent('poll.vote_removed', makeVote('v1', '2024-01-01T00:00:00.000Z')));

    expect(idsOf(answers)).toEqual([]);
    expect(idsOf(optionVotes)).toEqual([]);
  });

  it('lists a comment once when it arrives live and then in a loaded page', async () => {
    dispatch(voteEvent('poll.vote_casted', makeAnswer('a2', '2024-01-02T00:00:00.000Z')));

    await load(answers, [
      makeAnswer('a2', '2024-01-02T00:00:00.000Z'),
      makeAnswer('a1', '2024-01-01T00:00:00.000Z'),
    ]);

    expect(idsOf(answers)).toEqual(['a2', 'a1']);
  });

  it('lists a new and an edited comment after a further page that returns prev', async () => {
    const pagedAnswers = poll.createAnswersPaginator({
      paginatorOptions: { pageSize: 2 },
    });
    poll.registerVotesPaginator(pagedAnswers);
    await loadTwoPages(
      pagedAnswers,
      [
        makeAnswer('a4', '2024-01-04T00:00:00.000Z'),
        makeAnswer('a3', '2024-01-03T00:00:00.000Z'),
      ],
      [
        makeAnswer('a2', '2024-01-02T00:00:00.000Z'),
        makeAnswer('a1', '2024-01-01T00:00:00.000Z'),
      ],
    );

    dispatch(
      voteEvent('poll.vote_changed', {
        ...makeAnswer('a2', '2024-01-02T00:00:00.000Z'),
        answer_text: 'edited',
        updated_at: convertDateToTimestamp('2024-03-01T00:00:00.000Z'),
      }),
    );
    dispatch(voteEvent('poll.vote_casted', makeAnswer('a5', '2024-02-01T00:00:00.000Z')));

    expect(pagedAnswers.hasMoreHead).toBe(false);
    expect(idsOf(pagedAnswers)).toEqual(['a2', 'a5', 'a4', 'a3', 'a1']);
  });

  it('lists a new vote and a vote moved into the option after a further page that returns prev', async () => {
    const pagedVotes = createOptionVotes(OPTION_1, { pageSize: 1 });
    await loadTwoPages(
      pagedVotes,
      [makeVote('v3', '2024-01-03T00:00:00.000Z')],
      [makeVote('v2', '2024-01-02T00:00:00.000Z')],
    );

    dispatch(
      voteEvent(
        'poll.vote_changed',
        makeVote('moved', '2024-02-01T00:00:00.000Z', { option_id: OPTION_1 }),
      ),
    );
    dispatch(voteEvent('poll.vote_casted', makeVote('v4', '2024-03-01T00:00:00.000Z')));

    expect(pagedVotes.hasMoreHead).toBe(false);
    expect(idsOf(pagedVotes)).toEqual(['v4', 'moved', 'v3', 'v2']);
  });

  it('loads the first page when asked toward the head before it has one', async () => {
    const queryPollVotes = vi.spyOn(client, 'queryPollVotes').mockResolvedValueOnce(
      votesResponse([makeAnswer('a1', '2024-01-01T00:00:00.000Z')], {
        next: 'next-cursor',
      }),
    );

    await answers.toHead();

    expect(queryPollVotes).toHaveBeenCalledTimes(1);
    expect(queryPollVotes.mock.calls[0][1]).not.toHaveProperty('next');
    expect(idsOf(answers)).toEqual(['a1']);
  });

  it('sends no request toward the head of a list after its first page', async () => {
    await loadTwoPages(
      answers,
      [makeAnswer('a2', '2024-01-02T00:00:00.000Z')],
      [makeAnswer('a1', '2024-01-01T00:00:00.000Z')],
    );
    const queryPollVotes = vi.spyOn(client, 'queryPollVotes');
    queryPollVotes.mockClear();

    await answers.toHead();

    expect(queryPollVotes).not.toHaveBeenCalled();
    expect(idsOf(answers)).toEqual(['a2', 'a1']);
  });

  describe('a vote event that arrives while a page loads', () => {
    const editedA1Vote = (
      answerText = 'edited',
      editedAt = '2024-02-01T00:00:00.000Z',
    ) => ({
      ...makeAnswer('a1', '2024-01-01T00:00:00.000Z'),
      answer_text: answerText,
      updated_at: convertDateToTimestamp(editedAt),
    });

    const editedA1 = (answerText?: string, editedAt?: string) =>
      voteEvent('poll.vote_changed', editedA1Vote(answerText, editedAt));

    const movedV1Vote = (optionId: string, movedAt: string) =>
      makeVote('v1', '2024-01-01T00:00:00.000Z', {
        option_id: optionId,
        updated_at: convertDateToTimestamp(movedAt),
      });

    const movedV1 = (optionId: string, movedAt: string) =>
      voteEvent('poll.vote_changed', movedV1Vote(optionId, movedAt));

    const commentsOf = (paginator: PollVotesPaginator) =>
      paginator.items?.map(({ answer_text, id }) => [id, answer_text]);

    const loadFirstOfTwoAnswerPages = async () => {
      const pagedAnswers = poll.createAnswersPaginator({
        paginatorOptions: { pageSize: 2 },
      });
      poll.registerVotesPaginator(pagedAnswers);
      await load(
        pagedAnswers,
        [
          makeAnswer('a4', '2024-01-04T00:00:00.000Z'),
          makeAnswer('a3', '2024-01-03T00:00:00.000Z'),
        ],
        { next: 'next-cursor' },
      );
      return pagedAnswers;
    };

    const loadFirstOfTwoVotePages = async () => {
      const pagedVotes = createOptionVotes(OPTION_1, { pageSize: 1 });
      await load(pagedVotes, [makeVote('v3', '2024-01-03T00:00:00.000Z')], {
        next: 'next-cursor',
      });
      return pagedVotes;
    };

    it('publishes no page copy of a vote edited or moved away while the first page loads', async () => {
      const published: Array<Array<[string, string | undefined, string | undefined]>> =
        [];
      const record = (paginator: PollVotesPaginator) =>
        paginator.state.subscribeWithSelector(
          ({ items }) => ({ items }),
          ({ items }) =>
            published.push(
              (items ?? []).map(({ answer_text, id, option_id }) => [
                id,
                answer_text,
                option_id,
              ]),
            ),
        );
      const unsubscribeAnswers = record(answers);
      const unsubscribeVotes = record(optionVotes);

      await loadWhileDispatching(
        answers,
        [
          makeAnswer('a2', '2024-01-02T00:00:00.000Z'),
          makeAnswer('a1', '2024-01-01T00:00:00.000Z'),
        ],
        [editedA1()],
      );
      await loadWhileDispatching(
        optionVotes,
        [
          makeVote('v2', '2024-01-02T00:00:00.000Z'),
          makeVote('v1', '2024-01-01T00:00:00.000Z'),
        ],
        [movedV1(OPTION_2, '2024-02-01T00:00:00.000Z')],
      );
      unsubscribeAnswers();
      unsubscribeVotes();

      const items = published.flat();
      expect(items.filter(([id, text]) => id === 'a1' && text !== 'edited')).toEqual([]);
      expect(items.filter(([id]) => id === 'v1')).toEqual([]);
    });

    it('lists a comment edited while the first page loads with its edit', async () => {
      await loadWhileDispatching(
        answers,
        [
          makeAnswer('a2', '2024-01-02T00:00:00.000Z'),
          makeAnswer('a1', '2024-01-01T00:00:00.000Z'),
        ],
        [editedA1()],
      );

      expect(commentsOf(answers)).toEqual([
        ['a1', 'edited'],
        ['a2', 'comment a2'],
      ]);
    });

    it('keeps a comment removed while the first page loads out of the list', async () => {
      await loadWhileDispatching(
        answers,
        [
          makeAnswer('a2', '2024-01-02T00:00:00.000Z'),
          makeAnswer('a1', '2024-01-01T00:00:00.000Z'),
        ],
        [voteEvent('poll.vote_removed', makeAnswer('a1', '2024-01-01T00:00:00.000Z'))],
      );

      expect(idsOf(answers)).toEqual(['a2']);
      expect(answers.lastQueryError).toBeUndefined();
    });

    it('keeps a vote moved to another option while the first page loads out of the list', async () => {
      await loadWhileDispatching(
        optionVotes,
        [
          makeVote('v2', '2024-01-02T00:00:00.000Z'),
          makeVote('v1', '2024-01-01T00:00:00.000Z'),
        ],
        [
          voteEvent('poll.vote_changed', {
            ...makeVote('v1', '2024-01-01T00:00:00.000Z'),
            option_id: OPTION_2,
            updated_at: convertDateToTimestamp('2024-02-01T00:00:00.000Z'),
          }),
        ],
      );

      expect(idsOf(optionVotes)).toEqual(['v2']);
    });

    it('keeps a vote cast in another option while the first page loads out of the list', async () => {
      await loadWhileDispatching(
        optionVotes,
        [makeVote('v1', '2024-01-01T00:00:00.000Z')],
        [
          voteEvent(
            'poll.vote_casted',
            makeVote('v9', '2024-01-09T00:00:00.000Z', { option_id: OPTION_2 }),
          ),
        ],
      );

      expect(idsOf(optionVotes)).toEqual(['v1']);
    });

    it('keeps a vote cast while the first page of comments loads out of the comments list', async () => {
      await loadWhileDispatching(
        answers,
        [makeAnswer('a1', '2024-01-01T00:00:00.000Z')],
        [voteEvent('poll.vote_casted', makeVote('v9', '2024-01-09T00:00:00.000Z'))],
      );

      expect(idsOf(answers)).toEqual(['a1']);
    });

    it('lists a comment cast while the first page loads after a second call that sends no request', async () => {
      const { loading, resolvePage } = startLoad(answers);
      const queryPollVotes = vi.spyOn(client, 'queryPollVotes');
      dispatch(
        voteEvent('poll.vote_casted', makeAnswer('a3', '2024-01-03T00:00:00.000Z')),
      );

      await answers.toTail();
      resolvePage(votesResponse([makeAnswer('a1', '2024-01-01T00:00:00.000Z')]));
      await loading;

      expect(queryPollVotes).toHaveBeenCalledTimes(1);
      expect(idsOf(answers)).toEqual(['a3', 'a1']);
    });

    it('lists an older vote moved into the option while the first of several pages loads with the page it sorts into', async () => {
      const pagedVotes = createOptionVotes(OPTION_1, { pageSize: 2 });
      const olderVote = makeVote('older', '2023-01-01T00:00:00.000Z', {
        updated_at: convertDateToTimestamp('2024-03-01T00:00:00.000Z'),
      });
      await loadWhileDispatching(
        pagedVotes,
        [
          makeVote('v9', '2024-01-09T00:00:00.000Z'),
          makeVote('v8', '2024-01-08T00:00:00.000Z'),
        ],
        [voteEvent('poll.vote_changed', olderVote)],
      );
      const idsAfterFirstPage = idsOf(pagedVotes);

      await load(pagedVotes, [makeVote('v7', '2024-01-07T00:00:00.000Z'), olderVote]);

      expect(idsAfterFirstPage).toEqual(['v9', 'v8']);
      expect(idsOf(pagedVotes)).toEqual(['v9', 'v8', 'v7', 'older']);
    });

    it('lists a comment edited while a later page loads with its edit', async () => {
      const pagedAnswers = await loadFirstOfTwoAnswerPages();

      await loadWhileDispatching(
        pagedAnswers,
        [
          makeAnswer('a2', '2024-01-02T00:00:00.000Z'),
          makeAnswer('a1', '2024-01-01T00:00:00.000Z'),
        ],
        [
          voteEvent('poll.vote_changed', {
            ...makeAnswer('a2', '2024-01-02T00:00:00.000Z'),
            answer_text: 'edited',
            updated_at: convertDateToTimestamp('2024-02-01T00:00:00.000Z'),
          }),
        ],
      );

      expect(commentsOf(pagedAnswers)).toEqual([
        ['a2', 'edited'],
        ['a4', 'comment a4'],
        ['a3', 'comment a3'],
        ['a1', 'comment a1'],
      ]);
    });

    it('keeps a comment removed while a later page loads out of the list', async () => {
      const pagedAnswers = await loadFirstOfTwoAnswerPages();

      await loadWhileDispatching(
        pagedAnswers,
        [
          makeAnswer('a2', '2024-01-02T00:00:00.000Z'),
          makeAnswer('a1', '2024-01-01T00:00:00.000Z'),
        ],
        [voteEvent('poll.vote_removed', makeAnswer('a2', '2024-01-02T00:00:00.000Z'))],
      );

      expect(idsOf(pagedAnswers)).toEqual(['a4', 'a3', 'a1']);
    });

    it('keeps a vote moved to another option while a later page loads out of the list', async () => {
      const pagedVotes = await loadFirstOfTwoVotePages();

      await loadWhileDispatching(
        pagedVotes,
        [makeVote('v2', '2024-01-02T00:00:00.000Z')],
        [
          voteEvent('poll.vote_changed', {
            ...makeVote('v2', '2024-01-02T00:00:00.000Z'),
            option_id: OPTION_2,
            updated_at: convertDateToTimestamp('2024-02-01T00:00:00.000Z'),
          }),
        ],
      );

      expect(idsOf(pagedVotes)).toEqual(['v3']);
    });

    it('lists a vote moved into the option while a later page loads that lists it too', async () => {
      const pagedVotes = await loadFirstOfTwoVotePages();
      const movedIn = makeVote('v2', '2024-01-02T00:00:00.000Z', {
        updated_at: convertDateToTimestamp('2024-02-01T00:00:00.000Z'),
      });

      await loadWhileDispatching(
        pagedVotes,
        [movedIn],
        [voteEvent('poll.vote_changed', movedIn)],
      );

      expect(idsOf(pagedVotes)).toEqual(['v3', 'v2']);
    });

    it('lists an older vote moved into the option while the last page loads, below that page', async () => {
      const pagedVotes = createOptionVotes(OPTION_1, { pageSize: 2 });
      await load(
        pagedVotes,
        [
          makeVote('v9', '2024-01-09T00:00:00.000Z'),
          makeVote('v8', '2024-01-08T00:00:00.000Z'),
        ],
        { next: 'next-cursor' },
      );
      const { loading, resolvePage } = startLoad(pagedVotes);
      dispatch(
        voteEvent(
          'poll.vote_changed',
          makeVote('older', '2023-01-01T00:00:00.000Z', {
            updated_at: convertDateToTimestamp('2024-03-01T00:00:00.000Z'),
          }),
        ),
      );

      resolvePage(
        votesResponse([
          makeVote('v7', '2024-01-07T00:00:00.000Z'),
          makeVote('v6', '2024-01-06T00:00:00.000Z'),
        ]),
      );
      await loading;

      expect(pagedVotes.hasMoreTail).toBe(false);
      expect(idsOf(pagedVotes)).toEqual(['v9', 'v8', 'v7', 'v6', 'older']);
    });

    it('publishes the items at most twice when a later page lands after five votes were cast while it loaded', async () => {
      const pagedVotes = await loadFirstOfTwoVotePages();
      const castVotes = ['v4', 'v5', 'v6', 'v7', 'v8'].map((id, index) =>
        makeVote(id, `2024-02-0${index + 1}T00:00:00.000Z`),
      );
      const { loading, resolvePage } = startLoad(pagedVotes);
      castVotes.forEach((vote) => dispatch(voteEvent('poll.vote_casted', vote)));
      const publishedItems: Array<PollVoteResponseData[] | undefined> = [];
      const unsubscribe = pagedVotes.state.subscribeWithSelector(
        ({ items }) => ({ items }),
        ({ items }) => publishedItems.push(items),
      );

      resolvePage(votesResponse([makeVote('v2', '2024-01-02T00:00:00.000Z')]));
      await loading;
      unsubscribe();

      expect(publishedItems.slice(1).length).toBeLessThanOrEqual(2);
      expect(idsOf(pagedVotes)).toEqual(['v8', 'v7', 'v6', 'v5', 'v4', 'v3', 'v2']);
    });

    it('keeps the vote removed by item while a page loads out of the list', async () => {
      const { loading, resolvePage } = startLoad(answers);

      answers.removeItem({ item: makeAnswer('a1', '2024-01-01T00:00:00.000Z') });
      resolvePage(
        votesResponse([
          makeAnswer('a2', '2024-01-02T00:00:00.000Z'),
          makeAnswer('a1', '2024-01-01T00:00:00.000Z'),
        ]),
      );
      await loading;

      expect(idsOf(answers)).toEqual(['a2']);
    });

    it('keeps a first page that failed while a comment arrived failed, and lists the comment after a reload', async () => {
      await failWhileDispatching(answers, [
        voteEvent('poll.vote_casted', makeAnswer('a2', '2024-01-02T00:00:00.000Z')),
      ]);
      const itemsAfterFailure = answers.items;
      const errorAfterFailure = answers.lastQueryError?.message;

      await reloadWith(answers, [
        makeAnswer('a2', '2024-01-02T00:00:00.000Z'),
        makeAnswer('a1', '2024-01-01T00:00:00.000Z'),
      ]);

      expect(itemsAfterFailure).toBeUndefined();
      expect(errorAfterFailure).toBe('page failed');
      expect(idsOf(answers)).toEqual(['a2', 'a1']);
    });

    it('lists the reloaded copy of a comment edited again after a failed first page, not the edit made while it failed', async () => {
      await failWhileDispatching(answers, [
        editedA1('first edit', '2024-02-01T00:00:00.000Z'),
      ]);
      dispatch(editedA1('second edit', '2024-02-02T00:00:00.000Z'));

      await reloadWith(answers, [
        editedA1Vote('second edit', '2024-02-02T00:00:00.000Z'),
        makeAnswer('a2', '2024-01-02T00:00:00.000Z'),
      ]);

      expect(commentsOf(answers)).toEqual([
        ['a1', 'second edit'],
        ['a2', 'comment a2'],
      ]);
    });

    it('lists a vote moved away while a first page failed and back after it, once reloaded', async () => {
      await failWhileDispatching(optionVotes, [
        movedV1(OPTION_2, '2024-02-01T00:00:00.000Z'),
      ]);
      dispatch(movedV1(OPTION_1, '2024-02-02T00:00:00.000Z'));

      await reloadWith(optionVotes, [
        makeVote('v2', '2024-01-02T00:00:00.000Z'),
        movedV1Vote(OPTION_1, '2024-02-02T00:00:00.000Z'),
      ]);

      expect(idsOf(optionVotes)).toEqual(['v2', 'v1']);
    });

    it('lists the retried copy of a comment edited again after a later page failed, not the edit made while it failed', async () => {
      const pagedAnswers = await loadFirstOfTwoAnswerPages();
      await failWhileDispatching(pagedAnswers, [
        editedA1('first edit', '2024-01-01T01:00:00.000Z'),
      ]);
      dispatch(editedA1('second edit', '2024-01-01T02:00:00.000Z'));

      await load(pagedAnswers, [
        makeAnswer('a2', '2024-01-02T00:00:00.000Z'),
        editedA1Vote('second edit', '2024-01-01T02:00:00.000Z'),
      ]);

      expect(commentsOf(pagedAnswers)).toEqual([
        ['a4', 'comment a4'],
        ['a3', 'comment a3'],
        ['a2', 'comment a2'],
        ['a1', 'second edit'],
      ]);
    });

    it('lists a comment edited while a later page loads silently with its edit', async () => {
      const pagedAnswers = await loadFirstOfTwoAnswerPages();
      vi.spyOn(client, 'queryPollVotes').mockImplementationOnce(async () => {
        dispatch(editedA1('edited', '2024-01-05T00:00:00.000Z'));
        return votesResponse([
          makeAnswer('a2', '2024-01-02T00:00:00.000Z'),
          makeAnswer('a1', '2024-01-01T00:00:00.000Z'),
        ]);
      });

      await pagedAnswers.toTail({ silent: true });

      expect(commentsOf(pagedAnswers)).toEqual([
        ['a1', 'edited'],
        ['a4', 'comment a4'],
        ['a3', 'comment a3'],
        ['a2', 'comment a2'],
      ]);
    });

    it('lists a comment edited while a later page loads silently with its edit after a call toward the head ends while it loads', async () => {
      const pagedAnswers = await loadFirstOfTwoAnswerPages();
      const queryPollVotes = vi
        .spyOn(client, 'queryPollVotes')
        .mockImplementationOnce(async () => {
          dispatch(editedA1('edited', '2024-01-05T00:00:00.000Z'));
          await pagedAnswers.toHead();
          return votesResponse([
            makeAnswer('a2', '2024-01-02T00:00:00.000Z'),
            makeAnswer('a1', '2024-01-01T00:00:00.000Z'),
          ]);
        });
      queryPollVotes.mockClear();

      await pagedAnswers.toTail({ silent: true });

      expect(queryPollVotes).toHaveBeenCalledTimes(1);
      expect(commentsOf(pagedAnswers)).toEqual([
        ['a1', 'edited'],
        ['a4', 'comment a4'],
        ['a3', 'comment a3'],
        ['a2', 'comment a2'],
      ]);
    });

    it('lists a later page copy of a comment, not an edit made while no page loaded', async () => {
      const pagedAnswers = poll.createAnswersPaginator({
        paginatorOptions: { pageSize: 1 },
      });
      poll.registerVotesPaginator(pagedAnswers);
      await load(pagedAnswers, [makeAnswer('a3', '2024-01-03T00:00:00.000Z')], {
        next: 'next-cursor',
      });
      dispatch(editedA1('edit while idle', '2024-01-01T05:00:00.000Z'));

      await load(pagedAnswers, [editedA1Vote('page copy', '2024-01-01T06:00:00.000Z')]);

      expect(commentsOf(pagedAnswers)).toEqual([
        ['a3', 'comment a3'],
        ['a1', 'page copy'],
      ]);
    });

    it('lists a later page copy of a comment, not an edit made after a later page threw', async () => {
      const pagedAnswers = poll.createAnswersPaginator({
        paginatorOptions: { pageSize: 1, throwErrors: true },
      });
      poll.registerVotesPaginator(pagedAnswers);
      await load(pagedAnswers, [makeAnswer('a3', '2024-01-03T00:00:00.000Z')], {
        next: 'next-cursor',
      });
      vi.spyOn(client, 'queryPollVotes').mockRejectedValueOnce(new Error('page failed'));
      await expect(pagedAnswers.toTail({ retryCount: 0 })).rejects.toThrow('page failed');
      dispatch(editedA1('edit while idle', '2024-01-01T05:00:00.000Z'));

      await load(pagedAnswers, [editedA1Vote('page copy', '2024-01-01T06:00:00.000Z')]);

      expect(commentsOf(pagedAnswers)).toEqual([
        ['a3', 'comment a3'],
        ['a1', 'page copy'],
      ]);
    });

    it('lists a vote as the next page has it, not as a change made while the first page loaded left it', async () => {
      const pagedVotes = createOptionVotes(OPTION_1, { pageSize: 1 });
      await loadWhileDispatching(
        pagedVotes,
        [makeVote('v3', '2024-01-03T00:00:00.000Z')],
        [movedV1(OPTION_2, '2024-02-01T00:00:00.000Z')],
      );
      dispatch(movedV1(OPTION_1, '2024-02-02T00:00:00.000Z'));

      await load(pagedVotes, [movedV1Vote(OPTION_1, '2024-02-02T00:00:00.000Z')]);

      expect(idsOf(pagedVotes)).toEqual(['v3', 'v1']);
    });

    it('applies no change made while a sent query loaded to the next query after resetState() made it ignored', async () => {
      vi.spyOn(client, 'queryPollVotes').mockImplementationOnce(async () => {
        dispatch(editedA1('first edit', '2024-02-01T00:00:00.000Z'));
        answers.resetState();
        return votesResponse([]);
      });
      await answers.toTail();
      dispatch(editedA1('second edit', '2024-02-02T00:00:00.000Z'));

      await load(answers, [editedA1Vote('second edit', '2024-02-02T00:00:00.000Z')]);

      expect(commentsOf(answers)).toEqual([['a1', 'second edit']]);
    });

    it('lists the page copy of a comment, not an edit made before resetState(), when the next query starts before the ignored one settles', async () => {
      vi.spyOn(client, 'queryPollVotes')
        .mockImplementationOnce(async () => {
          dispatch(editedA1('edit before reset', '2024-02-01T00:00:00.000Z'));
          answers.resetState();
          await answers.toTail();
          return votesResponse([]);
        })
        .mockResolvedValueOnce(
          votesResponse([editedA1Vote('page copy', '2024-02-02T00:00:00.000Z')]),
        );

      await answers.toTail();

      expect(commentsOf(answers)).toEqual([['a1', 'page copy']]);
    });

    it('shows no vote from an ignored query that settles before the next first page', async () => {
      let resolveNextPage: (value: ReturnType<typeof votesResponse>) => void = () =>
        undefined;
      let nextLoading: Promise<unknown> = Promise.resolve();
      vi.spyOn(client, 'queryPollVotes')
        .mockImplementationOnce(async () => {
          answers.resetState();
          nextLoading = answers.toTail();
          dispatch(
            voteEvent('poll.vote_casted', makeAnswer('a9', '2024-03-01T00:00:00.000Z')),
          );
          return votesResponse([makeAnswer('a1', '2024-01-01T00:00:00.000Z')]);
        })
        .mockReturnValueOnce(
          new Promise((resolve) => {
            resolveNextPage = resolve;
          }) as never,
        );

      await answers.toTail();
      const itemsBeforeNextPage = answers.items;
      resolveNextPage(votesResponse([makeAnswer('a2', '2024-01-02T00:00:00.000Z')]));
      await nextLoading;

      expect(itemsBeforeNextPage).toBeUndefined();
      expect(idsOf(answers)).toEqual(['a9', 'a2']);
    });

    it('lists a comment edited while the first page after resetState() loads with its edit after a call that sends no request', async () => {
      await load(answers, []);
      answers.resetState();
      const { loading, resolvePage } = startLoad(answers);
      dispatch(editedA1());

      await answers.toTail();
      resolvePage(votesResponse([makeAnswer('a1', '2024-01-01T00:00:00.000Z')]));
      await loading;

      expect(commentsOf(answers)).toEqual([['a1', 'edited']]);
    });
  });

  it('keeps a comment of another poll out of its comments list', async () => {
    await load(answers, [makeAnswer('a1', '2024-01-01T00:00:00.000Z')]);

    dispatch(
      voteEvent('poll.vote_casted', {
        ...makeAnswer('x1', '2024-01-02T00:00:00.000Z'),
        poll_id: OTHER_POLL_ID,
      }),
    );
    dispatch(voteEvent('poll.vote_casted', makeAnswer('a2', '2024-01-03T00:00:00.000Z')));

    expect(idsOf(answers)).toEqual(['a2', 'a1']);
  });

  it('keeps two comments lists of one poll apart', async () => {
    const ownAnswers = poll.createAnswersPaginator({ filter: { user_id: 'voter-a1' } });
    poll.registerVotesPaginator(ownAnswers);
    await load(ownAnswers, [makeAnswer('a1', '2024-01-01T00:00:00.000Z')]);
    await load(answers, [
      makeAnswer('a2', '2024-01-02T00:00:00.000Z'),
      makeAnswer('a1', '2024-01-01T00:00:00.000Z'),
    ]);

    dispatch(voteEvent('poll.vote_casted', makeAnswer('a3', '2024-01-03T00:00:00.000Z')));

    expect(ownAnswers).not.toBe(answers);
    expect(idsOf(ownAnswers)).toEqual(['a1']);
    expect(idsOf(answers)).toEqual(['a3', 'a2', 'a1']);
  });

  it('keeps the votes of another poll out of a list registered on it', async () => {
    const otherPoll = client.polls.fromState(OTHER_POLL_ID) as Poll;
    otherPoll.registerVotesPaginator(answers);
    await load(answers, []);

    dispatch(
      voteEvent('poll.vote_casted', {
        ...makeAnswer('x1', '2024-01-02T00:00:00.000Z'),
        poll_id: OTHER_POLL_ID,
      }),
    );

    expect(idsOf(answers)).toEqual([]);
  });
});
