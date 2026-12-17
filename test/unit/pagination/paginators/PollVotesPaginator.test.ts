import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { PollVoteResponseData, StreamChat } from '../../../../src';
import { Poll } from '../../../../src';
import { getClientWithUser } from '../../test-utils/getClient';
import { convertDateToTimestamp } from '../../test-utils/time';

const POLL_ID = 'poll-1';
const OPTION_ID = 'option-1';

const makeVote = (
  id: string,
  createdAt: string,
  overrides: Partial<PollVoteResponseData> = {},
): PollVoteResponseData =>
  ({
    created_at: convertDateToTimestamp(createdAt),
    id,
    option_id: OPTION_ID,
    poll_id: POLL_ID,
    updated_at: convertDateToTimestamp(createdAt),
    user_id: `user-${id}`,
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

describe('PollVotesPaginator', () => {
  let client: StreamChat;
  let poll: Poll;

  beforeEach(() => {
    client = getClientWithUser({ id: 'user' });
    poll = new Poll({ client, poll: { id: POLL_ID, options: [] } as never });
  });

  describe('PollAnswersPaginator', () => {
    it('leaves the page size to the server when it is given none', async () => {
      const paginator = poll.createAnswersPaginator();
      const queryPollVotes = vi
        .spyOn(client, 'queryPollVotes')
        .mockResolvedValue(votesResponse([]));

      await paginator.toTail();

      expect(queryPollVotes).toHaveBeenCalledWith(
        { poll_id: POLL_ID },
        { filter: { is_answer: true }, sort: [{ direction: -1, field: 'updated_at' }] },
      );
    });

    it('queries the comments of its poll, latest activity first, a page at a time', async () => {
      const paginator = poll.createAnswersPaginator({
        paginatorOptions: { pageSize: 2 },
      });
      const queryPollVotes = vi
        .spyOn(client, 'queryPollVotes')
        .mockResolvedValue(votesResponse([], {}));

      await paginator.toTail();

      expect(queryPollVotes).toHaveBeenCalledWith(
        { poll_id: POLL_ID },
        {
          filter: { is_answer: true },
          limit: 2,
          sort: [{ direction: -1, field: 'updated_at' }],
        },
      );
    });

    it('keeps is_answer in the query whatever filter it is given', async () => {
      const paginator = poll.createAnswersPaginator({
        filter: { is_answer: false, user_id: 'someone' } as never,
      });
      const queryPollVotes = vi
        .spyOn(client, 'queryPollVotes')
        .mockResolvedValue(votesResponse([]));

      await paginator.toTail();

      expect(queryPollVotes.mock.calls[0][1]?.filter).toEqual({
        is_answer: true,
        user_id: 'someone',
      });
    });

    it('sends the next cursor for the next page and lists a vote of two pages once', async () => {
      const paginator = poll.createAnswersPaginator({
        paginatorOptions: { pageSize: 2 },
      });
      const queryPollVotes = vi.spyOn(client, 'queryPollVotes');
      queryPollVotes.mockResolvedValueOnce(
        votesResponse(
          [
            makeAnswer('a3', '2024-01-03T00:00:00.000Z'),
            makeAnswer('a2', '2024-01-02T00:00:00.000Z'),
          ],
          { next: 'cursor-1' },
        ),
      );
      await paginator.toTail();

      queryPollVotes.mockResolvedValueOnce(
        votesResponse([
          makeAnswer('a2', '2024-01-02T00:00:00.000Z'),
          makeAnswer('a1', '2024-01-01T00:00:00.000Z'),
        ]),
      );
      await paginator.toTail();

      expect(queryPollVotes.mock.calls[1][1]).toMatchObject({
        limit: 2,
        next: 'cursor-1',
      });
      expect(paginator.items?.map(({ id }) => id)).toEqual(['a3', 'a2', 'a1']);
      expect(paginator.hasMoreTail).toBe(false);
    });

    it('takes a comment without is_answer by its answer_text', async () => {
      const paginator = poll.createAnswersPaginator();
      vi.spyOn(client, 'queryPollVotes').mockResolvedValue(votesResponse([]));
      await paginator.toTail();

      const { is_answer: _isAnswer, ...answerWithoutFlag } = makeAnswer(
        'a1',
        '2024-01-01T00:00:00.000Z',
      );
      paginator.ingestItem(answerWithoutFlag);

      expect(paginator.items?.map(({ id }) => id)).toEqual(['a1']);
    });

    it('keeps a failed first page failed when a comment arrives, and lists it once after a reload', async () => {
      const paginator = poll.createAnswersPaginator();
      const queryPollVotes = vi.spyOn(client, 'queryPollVotes');
      queryPollVotes.mockRejectedValueOnce(new Error('first page failed'));
      await paginator.toTail();

      paginator.ingestItem(makeAnswer('a2', '2024-01-02T00:00:00.000Z'));
      const itemsAfterLiveComment = paginator.items;
      const errorAfterLiveComment = paginator.lastQueryError?.message;
      queryPollVotes.mockResolvedValueOnce(
        votesResponse([
          makeAnswer('a2', '2024-01-02T00:00:00.000Z'),
          makeAnswer('a1', '2024-01-01T00:00:00.000Z'),
        ]),
      );
      await paginator.reload();

      expect(itemsAfterLiveComment).toBeUndefined();
      expect(errorAfterLiveComment).toBe('first page failed');
      expect(paginator.items?.map(({ id }) => id)).toEqual(['a2', 'a1']);
    });

    it('takes a comment that arrives while its first page loads', async () => {
      const paginator = poll.createAnswersPaginator();
      let resolvePage: (value: ReturnType<typeof votesResponse>) => void = () =>
        undefined;
      vi.spyOn(client, 'queryPollVotes').mockReturnValueOnce(
        new Promise((resolve) => {
          resolvePage = resolve;
        }) as never,
      );
      const firstPage = paginator.toTail();

      paginator.ingestItem(makeAnswer('a2', '2024-01-02T00:00:00.000Z'));
      resolvePage(votesResponse([makeAnswer('a1', '2024-01-01T00:00:00.000Z')]));
      await firstPage;

      expect(paginator.items?.map(({ id }) => id)).toEqual(['a2', 'a1']);
    });

    it('breaks ties of the latest activity by a given sort', async () => {
      const paginator = poll.createAnswersPaginator({
        sort: [{ direction: 1, field: 'created_at' }],
      });
      const queryPollVotes = vi
        .spyOn(client, 'queryPollVotes')
        .mockResolvedValue(votesResponse([]));
      await paginator.toTail();
      const editedAt = convertDateToTimestamp('2024-01-05T00:00:00.000Z');

      paginator.ingestItem({
        ...makeAnswer('a', '2024-01-02T00:00:00.000Z'),
        updated_at: editedAt,
      });
      paginator.ingestItem({
        ...makeAnswer('b', '2024-01-01T00:00:00.000Z'),
        updated_at: editedAt,
      });
      paginator.ingestItem(makeAnswer('c', '2024-01-06T00:00:00.000Z'));

      expect(queryPollVotes.mock.calls[0][1]?.sort).toEqual([
        { direction: -1, field: 'updated_at' },
        { direction: 1, field: 'created_at' },
      ]);
      expect(paginator.items?.map(({ id }) => id)).toEqual(['c', 'b', 'a']);
    });

    it('takes a live comment after a further page failed', async () => {
      const paginator = poll.createAnswersPaginator();
      vi.spyOn(client, 'queryPollVotes')
        .mockResolvedValueOnce(
          votesResponse([makeAnswer('a1', '2024-01-01T00:00:00.000Z')], {
            next: 'cursor-1',
          }),
        )
        .mockRejectedValueOnce(new Error('further page failed'));
      await paginator.toTail();
      await paginator.toTail();

      paginator.ingestItem(makeAnswer('a2', '2024-01-02T00:00:00.000Z'));

      expect(paginator.lastQueryError?.message).toBe('further page failed');
      expect(paginator.items?.map(({ id }) => id)).toEqual(['a2', 'a1']);
    });

    it('matches a created_at date filter against the votes it ingests', async () => {
      const paginator = poll.createAnswersPaginator({
        filter: { created_at: { $lte: new Date('2024-01-02T00:00:00.000Z') } },
      });
      vi.spyOn(client, 'queryPollVotes').mockResolvedValue(votesResponse([]));
      await paginator.toTail();

      paginator.ingestItem(makeAnswer('older', '2024-01-01T00:00:00.000Z'));
      paginator.ingestItem(makeAnswer('newer', '2024-01-03T00:00:00.000Z'));

      expect(paginator.items?.map(({ id }) => id)).toEqual(['older']);
    });

    it('lists every live comment of a list whose first page was empty, latest activity first', async () => {
      const paginator = poll.createAnswersPaginator();
      vi.spyOn(client, 'queryPollVotes').mockResolvedValue(votesResponse([]));
      await paginator.toTail();

      paginator.ingestItem(makeAnswer('a2', '2024-01-03T00:00:00.000Z'));
      paginator.ingestItem(makeAnswer('a1', '2024-01-02T00:00:00.000Z'));

      expect(paginator.items?.map(({ id }) => id)).toEqual(['a2', 'a1']);
    });
  });

  describe('PollOptionVotesPaginator', () => {
    const makeOptionVotesPaginator = () =>
      poll.createOptionVotesPaginator({ filter: { option_id: OPTION_ID } });

    it('queries the votes of the option its filter names, newest first', async () => {
      const paginator = makeOptionVotesPaginator();
      const queryPollVotes = vi
        .spyOn(client, 'queryPollVotes')
        .mockResolvedValue(votesResponse([]));

      await paginator.toTail();

      expect(queryPollVotes).toHaveBeenCalledWith(
        { poll_id: POLL_ID },
        {
          filter: { option_id: OPTION_ID },
          sort: [{ direction: -1, field: 'created_at' }],
        },
      );
    });

    it('breaks ties of newest first by a given sort', async () => {
      const paginator = poll.createOptionVotesPaginator({
        filter: { option_id: OPTION_ID },
        sort: [{ direction: 1, field: 'user_id' }],
      });
      const queryPollVotes = vi
        .spyOn(client, 'queryPollVotes')
        .mockResolvedValue(votesResponse([]));
      await paginator.toTail();

      paginator.ingestItem(
        makeVote('a', '2024-01-01T00:00:00.000Z', { user_id: 'user-z' }),
      );
      paginator.ingestItem(
        makeVote('b', '2024-01-01T00:00:00.000Z', { user_id: 'user-y' }),
      );
      paginator.ingestItem(
        makeVote('c', '2024-01-02T00:00:00.000Z', { user_id: 'user-zz' }),
      );

      expect(queryPollVotes.mock.calls[0][1]?.sort).toEqual([
        { direction: -1, field: 'created_at' },
        { direction: 1, field: 'user_id' },
      ]);
      expect(paginator.items?.map(({ id }) => id)).toEqual(['c', 'b', 'a']);
    });

    it('sends its page size with every page', async () => {
      const paginator = poll.createOptionVotesPaginator({
        filter: { option_id: OPTION_ID },
        paginatorOptions: { pageSize: 2 },
      });
      const queryPollVotes = vi
        .spyOn(client, 'queryPollVotes')
        .mockResolvedValueOnce(
          votesResponse(
            [
              makeVote('v3', '2024-01-03T00:00:00.000Z'),
              makeVote('v2', '2024-01-02T00:00:00.000Z'),
            ],
            { next: 'cursor-1' },
          ),
        )
        .mockResolvedValueOnce(votesResponse([]));

      await paginator.toTail();
      await paginator.toTail();

      expect(queryPollVotes.mock.calls[0][1]).toMatchObject({ limit: 2 });
      expect(queryPollVotes.mock.calls[1][1]).toMatchObject({
        limit: 2,
        next: 'cursor-1',
      });
    });

    it('keeps the server order of votes cast at the same time, id descending', async () => {
      const paginator = makeOptionVotesPaginator();
      vi.spyOn(client, 'queryPollVotes').mockResolvedValue(
        votesResponse([
          makeVote('b', '2024-01-01T00:00:00.000Z'),
          makeVote('a', '2024-01-01T00:00:00.000Z'),
        ]),
      );

      await paginator.toTail();

      expect(paginator.items?.map(({ id }) => id)).toEqual(['b', 'a']);
    });

    it('places a live vote cast at the same time as listed votes by id descending', async () => {
      const paginator = makeOptionVotesPaginator();
      vi.spyOn(client, 'queryPollVotes').mockResolvedValue(
        votesResponse([
          makeVote('c', '2024-01-01T00:00:00.000Z'),
          makeVote('a', '2024-01-01T00:00:00.000Z'),
        ]),
      );
      await paginator.toTail();

      paginator.ingestItem(makeVote('b', '2024-01-01T00:00:00.000Z'));

      expect(paginator.items?.map(({ id }) => id)).toEqual(['c', 'b', 'a']);
    });

    it('lists a vote moved into an option with no votes after a vote cast there', async () => {
      const paginator = makeOptionVotesPaginator();
      vi.spyOn(client, 'queryPollVotes').mockResolvedValue(votesResponse([]));
      await paginator.toTail();

      paginator.ingestItem(makeVote('cast', '2024-01-03T00:00:00.000Z'));
      paginator.ingestItem(
        makeVote('moved', '2024-01-02T00:00:00.000Z', {
          updated_at: convertDateToTimestamp('2024-01-04T00:00:00.000Z'),
        }),
      );

      expect(paginator.items?.map(({ id }) => id)).toEqual(['cast', 'moved']);
    });
  });
});
