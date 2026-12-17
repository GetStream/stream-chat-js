import { StateStore } from '@stream-io/state-store';
import { nowNs } from './utils/time';
import { CORE_NOTIFICATION_TYPE } from './notifications';
import type { StreamChat } from './client';
import { getMaxVotedOptionIds, OptimisticPollVotes } from './poll_optimistic_votes';
import { PollVotesPaginator } from './pagination/paginators/PollVotesPaginator';
import type { PollVotesPaginatorOptions } from './pagination/paginators/PollVotesPaginator';
import type {
  CreatePollOptionRequest,
  EventPayload,
  PartialPollUpdate,
  PollResponseData,
  PollVoteResponseData,
  QueryVotesFilters,
  QueryVotesOptions,
  RequireLiteral,
  SortParamRequest,
  UpdatePollOptionRequest,
  UpdatePollRequest,
  UserResponse,
  VotingVisibility,
} from './types';
import type {
  PollResponseData as Gen_PollResponseData,
  TimestampNS,
  WSEvent,
} from './gen/models';

const isPollUpdatedEvent = (e: WSEvent): e is EventPayload<'poll.updated'> =>
  e.type === 'poll.updated';
const isPollClosedEventEvent = (e: WSEvent): e is EventPayload<'poll.closed'> =>
  e.type === 'poll.closed';
const isPollVoteCastedEvent = (e: WSEvent): e is EventPayload<'poll.vote_casted'> =>
  e.type === 'poll.vote_casted';
const isPollVoteChangedEvent = (e: WSEvent): e is EventPayload<'poll.vote_changed'> =>
  e.type === 'poll.vote_changed';
const isPollVoteRemovedEvent = (e: WSEvent): e is EventPayload<'poll.vote_removed'> =>
  e.type === 'poll.vote_removed';

export const isVoteAnswer = (
  vote: any | undefined,
): vote is RequireLiteral<PollVoteResponseData, 'answer_text' | 'is_answer'> =>
  !!vote?.answer_text;

export type PollAnswersQueryParams = {
  filter?: QueryVotesFilters;
  options?: QueryVotesOptions;
  sort?: SortParamRequest[];
};

export type PollOptionVotesQueryParams = {
  filter: { option_id: string } & QueryVotesFilters;
  options?: QueryVotesOptions;
  sort?: SortParamRequest[];
};

type OptionId = string;

const LATEST_ACTIVITY_FIRST: SortParamRequest[] = [
  { direction: -1, field: 'updated_at' },
];

const NEWEST_FIRST: SortParamRequest[] = [{ direction: -1, field: 'created_at' }];

export type PollState = Omit<PollResponseData, 'own_votes' | 'id'> & {
  /** Unix nanoseconds, matching every API timestamp. */
  lastActivityAt: TimestampNS; // todo: would be ideal to get this from the BE
  maxVotedOptionIds: OptionId[];
  ownVotesByOptionId: Record<OptionId, PollVoteResponseData>;
  ownAnswer?: PollVoteResponseData; // each user can have only one answer
};

type PollInitOptions = {
  client: StreamChat;
  poll: Gen_PollResponseData;
};

export class Poll {
  public readonly state: StateStore<PollState>;
  public id: string;
  private client: StreamChat;
  private optimisticVotes: OptimisticPollVotes;
  private votesPaginators = new Set<PollVotesPaginator>();
  // Set when server data (WS event or rehydration) confirms the close, so a failed optimistic close
  // does not reopen the poll.
  private closeConfirmed = false;

  constructor({ client, poll }: PollInitOptions) {
    this.client = client;
    this.id = poll.id;

    this.state = new StateStore<PollState>(this.getInitialStateFromPollResponse(poll));
    this.optimisticVotes = new OptimisticPollVotes({ client: this.client, poll: this });
  }

  private ingestVoteIntoLists = (vote: PollVoteResponseData) => {
    this.votesPaginators.forEach((paginator) => paginator.ingestItem(vote));
  };

  private removeVoteFromLists = (vote: PollVoteResponseData) => {
    this.votesPaginators.forEach((paginator) => paginator.removeItem({ id: vote.id }));
  };

  private getInitialStateFromPollResponse = (poll: PollInitOptions['poll']) => {
    const { own_votes, id: _id, ...pollResponseForState } = poll;
    const { ownAnswer, ownVotes } = own_votes?.reduce<{
      ownVotes: PollVoteResponseData[];
      ownAnswer?: PollVoteResponseData;
    }>(
      (acc, voteOrAnswer) => {
        if (isVoteAnswer(voteOrAnswer)) {
          acc.ownAnswer = voteOrAnswer;
        } else {
          acc.ownVotes.push(voteOrAnswer);
        }
        return acc;
      },
      { ownVotes: [] },
    ) ?? { ownVotes: [] };

    return {
      ...pollResponseForState,
      lastActivityAt: nowNs(),
      maxVotedOptionIds: getMaxVotedOptionIds(pollResponseForState.vote_counts_by_option),
      ownAnswer,
      ownVotesByOptionId: getOwnVotesByOptionId(ownVotes),
    };
  };

  // Persists only the server's votes, never the optimistic ones.
  private upsertOfflineDb = () => {
    const serverState = this.optimisticVotes.withServerVotes(this.data);
    this.client.offlineDb?.executeQuerySafely(
      (db) => db.upsertPoll({ poll: mapPollStateToResponse(this, serverState) }),
      { method: 'upsertPoll' },
    );
  };

  public reinitializeState = (poll: PollInitOptions['poll']) => {
    if (poll.is_closed) this.closeConfirmed = true;
    const initialState = this.getInitialStateFromPollResponse(poll);
    this.optimisticVotes.reset(initialState);
    this.state.partialNext(initialState);
  };

  // The optimistic votes decide whether the event's vote state is shown.
  private updateFromVoteEvent = (
    event: EventPayload<'poll.vote_casted' | 'poll.vote_changed' | 'poll.vote_removed'>,
    ownVotesByOptionId: Record<OptionId, PollVoteResponseData>,
    answerState: Pick<PollState, 'latest_answers' | 'ownAnswer'>,
  ) => {
    const isOwnVote = event.poll_vote.user_id === this.client.userId;
    const shownVoteState = this.optimisticVotes.handleVoteEvent(event.poll, {
      confirmsOwnVote:
        isOwnVote && !isVoteAnswer(event.poll_vote) && !!event.poll_vote.option_id,
      ownVotesByOptionId,
    });
    this.state.partialNext({
      ...answerState,
      answers_count: event.poll.answers_count,
      lastActivityAt: event.created_at,
      ...shownVoteState,
    });
    this.upsertOfflineDb();
  };

  get data(): PollState {
    return this.state.getLatestValue();
  }

  public handlePollUpdated = (event: EventPayload<'poll.updated'>) => {
    if (event.poll?.id && event.poll.id !== this.id) return;
    if (!isPollUpdatedEvent(event)) return;

    const { id: _id, ...pollData } = extractPollData(event.poll);
    if (pollData.is_closed) this.closeConfirmed = true;
    // @ts-expect-error type mismatch
    this.state.partialNext({
      ...pollData,
      // Server-owned translations, which `extractPollData` (an update request) leaves out. Copied
      // even when absent: the event carries the whole poll, and a change made under channel-only
      // translation drops the stale ones.
      description_i18n: event.poll.description_i18n,
      lastActivityAt: event.created_at,
      name_i18n: event.poll.name_i18n,
    });
    this.upsertOfflineDb();
  };

  public handlePollClosed = (event: EventPayload<'poll.closed'>) => {
    if (event.poll?.id && event.poll.id !== this.id) return;
    if (!isPollClosedEventEvent(event)) return;
    this.closeConfirmed = true;
    this.state.partialNext({
      is_closed: true,
      lastActivityAt: event.created_at,
    });
    this.upsertOfflineDb();
  };

  public handleVoteCasted = (event: EventPayload<'poll.vote_casted'>) => {
    if (event.poll?.id && event.poll.id !== this.id) return;
    if (!isPollVoteCastedEvent(event)) return;
    const currentState = this.data;
    const isOwnVote = event.poll_vote.user_id === this.client.userId;
    let latestAnswers = [...(currentState.latest_answers as PollVoteResponseData[])];
    let ownAnswer = currentState.ownAnswer;
    const ownVotesByOptionId = { ...this.optimisticVotes.serverOwnVotes };

    if (isOwnVote) {
      if (isVoteAnswer(event.poll_vote)) {
        ownAnswer = event.poll_vote;
      } else if (event.poll_vote.option_id) {
        ownVotesByOptionId[event.poll_vote.option_id] = event.poll_vote;
      }
    }

    if (isVoteAnswer(event.poll_vote)) {
      latestAnswers = [event.poll_vote, ...latestAnswers];
    }

    this.updateFromVoteEvent(event, ownVotesByOptionId, {
      latest_answers: latestAnswers,
      ownAnswer,
    });
    this.ingestVoteIntoLists(event.poll_vote);
  };

  public handleVoteChanged = (event: EventPayload<'poll.vote_changed'>) => {
    // this event is triggered only when event.poll.enforce_unique_vote === true
    if (event.poll?.id && event.poll.id !== this.id) return;
    if (!isPollVoteChangedEvent(event)) return;
    const currentState = this.data;
    const isOwnVote = event.poll_vote.user_id === this.client.userId;
    let latestAnswers = [...(currentState.latest_answers as PollVoteResponseData[])];
    let ownAnswer = currentState.ownAnswer;
    let ownVotesByOptionId = this.optimisticVotes.serverOwnVotes;

    if (isOwnVote) {
      if (isVoteAnswer(event.poll_vote)) {
        latestAnswers = [
          event.poll_vote,
          ...latestAnswers.filter((answer) => answer.id !== event.poll_vote.id),
        ];
        ownAnswer = event.poll_vote;
      } else if (event.poll_vote.option_id) {
        if (event.poll.enforce_unique_vote) {
          ownVotesByOptionId = { [event.poll_vote.option_id]: event.poll_vote };
        } else {
          ownVotesByOptionId = Object.entries(ownVotesByOptionId).reduce<
            Record<OptionId, PollVoteResponseData>
          >((acc, [optionId, vote]) => {
            if (
              optionId !== event.poll_vote.option_id &&
              vote.id === event.poll_vote.id
            ) {
              return acc;
            }
            acc[optionId] = vote;
            return acc;
          }, {});
          ownVotesByOptionId[event.poll_vote.option_id] = event.poll_vote;
        }

        if (ownAnswer?.id === event.poll_vote.id) {
          ownAnswer = undefined;
        }
      }
    } else if (isVoteAnswer(event.poll_vote)) {
      latestAnswers = [event.poll_vote, ...latestAnswers];
    }

    this.updateFromVoteEvent(event, ownVotesByOptionId, {
      latest_answers: latestAnswers,
      ownAnswer,
    });
    this.ingestVoteIntoLists(event.poll_vote);
  };

  public handleVoteRemoved = (event: EventPayload<'poll.vote_removed'>) => {
    if (event.poll?.id && event.poll.id !== this.id) return;
    if (!isPollVoteRemovedEvent(event)) return;
    const currentState = this.data;
    const isOwnVote = event.poll_vote.user_id === this.client.userId;
    let latestAnswers = [...(currentState.latest_answers as PollVoteResponseData[])];
    let ownAnswer = currentState.ownAnswer;
    const ownVotesByOptionId = { ...this.optimisticVotes.serverOwnVotes };

    if (isVoteAnswer(event.poll_vote)) {
      latestAnswers = latestAnswers.filter((answer) => answer.id !== event.poll_vote.id);
      if (isOwnVote) {
        ownAnswer = undefined;
      }
    } else if (isOwnVote && event.poll_vote.option_id) {
      delete ownVotesByOptionId[event.poll_vote.option_id];
    }

    this.updateFromVoteEvent(event, ownVotesByOptionId, {
      latest_answers: latestAnswers,
      ownAnswer,
    });
    this.removeVoteFromLists(event.poll_vote);
  };

  /**
   * Puts an updated user (new name or image) into the votes, answers and creator of the poll in one
   * state update, then saves the poll to the offline DB. Does nothing when the poll does not
   * contain the user. Option vote arrays without the user keep their identity.
   */
  public handleUserUpdated = (user: UserResponse) => {
    const currentState = this.data;
    let changed = false;
    const withUser = <V extends PollVoteResponseData>(vote: V): V => {
      if (vote.user?.id !== user.id || vote.user === user) return vote;
      changed = true;
      return { ...vote, user };
    };
    // Returns the same array when none of its votes is the user's.
    const withUserAll = (votes?: PollVoteResponseData[]) => {
      if (!votes) return votes;
      const next = votes.map(withUser);
      return next.some((vote, index) => vote !== votes[index]) ? next : votes;
    };

    const latestVotesByOption = Object.fromEntries(
      Object.entries(currentState.latest_votes_by_option ?? {}).map(
        ([optionId, votes]) => [
          optionId,
          withUserAll(votes as PollVoteResponseData[]) ?? [],
        ],
      ),
    );
    const latestAnswers = withUserAll(
      currentState.latest_answers as PollVoteResponseData[],
    );
    const ownVotesByOptionId = Object.fromEntries(
      Object.entries(currentState.ownVotesByOptionId).map(([optionId, vote]) => [
        optionId,
        withUser(vote),
      ]),
    );
    const ownAnswer = currentState.ownAnswer && withUser(currentState.ownAnswer);
    const createdByChanged =
      currentState.created_by?.id === user.id && currentState.created_by !== user;

    if (!changed && !createdByChanged) return;
    this.state.partialNext({
      ...(createdByChanged && { created_by: user }),
      latest_answers: latestAnswers ?? [],
      latest_votes_by_option: latestVotesByOption,
      ownAnswer,
      ownVotesByOptionId,
    });
    this.upsertOfflineDb();
  };

  /**
   * A new list of the poll's comments (its votes with `answer_text`), the most recently written or
   * edited first; a given `sort` breaks ties. Keep it up to date with `registerVotesPaginator()`.
   */
  createAnswersPaginator = ({
    filter,
    paginatorOptions,
    sort = [],
  }: Partial<
    Pick<PollVotesPaginatorOptions, 'filter' | 'paginatorOptions' | 'sort'>
  > = {}) =>
    new PollVotesPaginator({
      client: this.client,
      filter: { ...filter, is_answer: true },
      paginatorOptions,
      pollId: this.id,
      sort: [...LATEST_ACTIVITY_FIRST, ...sort],
    });

  /**
   * A new list of the votes for the option named by `filter.option_id`, newest first; a given
   * `sort` breaks ties. Keep it up to date with `registerVotesPaginator()`.
   */
  createOptionVotesPaginator = ({
    filter,
    paginatorOptions,
    sort = [],
  }: Pick<PollOptionVotesQueryParams, 'filter'> &
    Partial<Pick<PollVotesPaginatorOptions, 'paginatorOptions' | 'sort'>>) =>
    new PollVotesPaginator({
      client: this.client,
      filter,
      paginatorOptions,
      pollId: this.id,
      sort: [...NEWEST_FIRST, ...sort],
    });

  /**
   * Keeps a list of the poll's votes up to date from the poll's vote events: new and changed votes
   * it matches are added or moved, others leave it, and removed votes leave it.
   *
   * @returns A function that stops updating the list.
   */
  registerVotesPaginator = (paginator: PollVotesPaginator) => {
    this.votesPaginators.add(paginator);
    return () => {
      this.votesPaginators.delete(paginator);
    };
  };

  query = async (id: string) => {
    const { poll } = await this.client.getPoll({ poll_id: id });
    this.state.partialNext({ ...poll, lastActivityAt: nowNs() });
    return poll;
  };

  update = async (data: Omit<UpdatePollRequest, 'id'>) =>
    await this.client.updatePoll({ ...data, id: this.id as string });

  partialUpdate = async (partialPollObject: PartialPollUpdate) =>
    await this.client.updatePollPartial(
      { poll_id: this.id as string },
      partialPollObject,
    );

  /**
   * Closes the poll optimistically. A failed request reverts it, unless the server confirmed the
   * close meanwhile. No-op if the poll is already closed.
   */
  close = async () => {
    if (this.data.is_closed) return;

    this.closeConfirmed = false;
    this.state.partialNext({ is_closed: true });

    try {
      return await this.client.updatePollPartial(
        { poll_id: this.id as string },
        { set: { is_closed: true } },
      );
    } catch (error) {
      if (!this.closeConfirmed) {
        this.state.partialNext({ is_closed: false });
      }
      throw error;
    }
  };

  delete = async () => await this.client.deletePoll({ poll_id: this.id as string });

  createOption = async (option: CreatePollOptionRequest) =>
    await this.client.createPollOption({ poll_id: this.id as string }, option);

  updateOption = async (option: UpdatePollOptionRequest) =>
    await this.client.updatePollOption({ poll_id: this.id as string }, option);

  deleteOption = async (option_id: string) =>
    await this.client.deletePollOption({ poll_id: this.id as string, option_id });

  /**
   * Casts a vote, shown right away as a local placeholder that the server's vote replaces once the
   * WS events of all pending vote changes arrived. A failed request reverts it.
   */
  castVote = async (optionId: string, messageId: string) => {
    const { max_votes_allowed, ownVotesByOptionId } = this.data;

    const reachedVoteLimit =
      max_votes_allowed && max_votes_allowed === Object.keys(ownVotesByOptionId).length;

    if (reachedVoteLimit) {
      this.client.notifications.addInfo({
        message: 'Reached the vote limit. Remove an existing vote first.',
        origin: {
          emitter: 'Poll',
          context: { messageId, optionId },
        },
        options: {
          type: CORE_NOTIFICATION_TYPE.pollCastVoteLimit,
        },
      });
      return;
    }

    return await this.optimisticVotes.castVote(optionId, messageId);
  };

  /**
   * Removes a vote right away; a failed request restores it. Vote requests are sent in order, so a
   * vote whose cast is not confirmed yet is removed by the ID from the cast's response (if that
   * cast failed, there is nothing to remove).
   *
   * @param voteId - The ID of the vote to remove.
   * @param messageId - The ID of the poll's message.
   * @returns The delete response, or `undefined` when there was nothing to remove.
   */
  removeVote = async (voteId: string, messageId: string) =>
    await this.optimisticVotes.removeVote(voteId, messageId);

  addAnswer = async (answerText: string, messageId: string) =>
    await this.client.castPollVote(
      { message_id: messageId, poll_id: this.id as string },
      { vote: { answer_text: answerText } },
    );

  removeAnswer = async (answerId: string, messageId: string) =>
    await this.client.deletePollVote({
      message_id: messageId,
      poll_id: this.id as string,
      vote_id: answerId,
    });

  queryAnswers = async (params: PollAnswersQueryParams) =>
    await this.client.queryPollVotes(
      { poll_id: this.id as string },
      {
        sort: params.sort,
        filter: { ...(params.filter ?? {}), is_answer: true },
        ...(params.options ?? {}),
      },
    );

  queryOptionVotes = async (params: PollOptionVotesQueryParams) =>
    await this.client.queryPollVotes(
      { poll_id: this.id as string },
      { sort: params.sort, filter: params.filter, ...(params.options ?? {}) },
    );
}

function getOwnVotesByOptionId(ownVotes: PollVoteResponseData[]) {
  return !ownVotes
    ? ({} as Record<OptionId, PollVoteResponseData>)
    : ownVotes.reduce<Record<OptionId, PollVoteResponseData>>((acc, vote) => {
        if (isVoteAnswer(vote) || !vote.option_id) return acc;
        acc[vote.option_id] = vote;
        return acc;
      }, {});
}

export function extractPollData(pollResponse: Gen_PollResponseData): UpdatePollRequest {
  return {
    allow_answers: pollResponse.allow_answers,
    allow_user_suggested_options: pollResponse.allow_user_suggested_options,
    description: pollResponse.description,
    enforce_unique_vote: pollResponse.enforce_unique_vote,
    id: pollResponse.id,
    is_closed: pollResponse.is_closed,
    max_votes_allowed: pollResponse.max_votes_allowed,
    name: pollResponse.name,
    options: pollResponse.options,
    voting_visibility: pollResponse.voting_visibility as VotingVisibility,
  };
}

export function mapPollStateToResponse(
  poll: Poll,
  state: PollState = poll.data,
): PollResponseData {
  const {
    lastActivityAt: _lastActivityAt,

    maxVotedOptionIds: _maxVotedOptionIds,
    ownVotesByOptionId,
    ownAnswer,
    ...restState
  } = state;
  const ownVotes = [
    ...Object.values(ownVotesByOptionId),
    ...(ownAnswer ? [ownAnswer] : []),
  ].sort((a, b) => a.created_at - b.created_at);

  return {
    ...restState,
    own_votes: ownVotes,
    id: poll.id,
  };
}

export function extractPollEnrichedData(
  pollResponse: Gen_PollResponseData,
): Pick<
  Gen_PollResponseData,
  'answers_count' | 'latest_votes_by_option' | 'vote_count' | 'vote_counts_by_option'
> {
  return {
    answers_count: pollResponse.answers_count,
    latest_votes_by_option: pollResponse.latest_votes_by_option,
    vote_count: pollResponse.vote_count,
    vote_counts_by_option: pollResponse.vote_counts_by_option,
  };
}
