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
