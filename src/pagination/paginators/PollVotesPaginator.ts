import { BasePaginator, ZERO_PAGE_CURSOR } from './BasePaginator';
import type {
  PaginationQueryParams,
  PaginationQueryReturnValue,
  PaginatorOptions,
} from './BasePaginator';
import type { StreamChat } from '../../client';
import type { QueryPollVotesRequest } from '../../gen/models';
import type {
  PollVoteResponseData,
  QueryVotesFilters,
  SortParamRequest,
} from '../../types';
import { makeComparator } from '../sortCompiler';
import type { FieldToDataResolver } from '../types.normalization';
import { compare, resolveDotPathValue } from '../utility.normalization';

export type PollVotesPaginatorOptions = {
  client: StreamChat;
  /** The query filter, also deciding which votes from the poll's events the list takes. */
  filter: QueryVotesFilters;
  pollId: string;
  sort: SortParamRequest[];
  /**
   * Without a `pageSize`, no `limit` is sent and each page has the server's default size. With one,
   * every page sends the paginator's current `pageSize`.
   */
  paginatorOptions?: PaginatorOptions<PollVoteResponseData, QueryPollVotesRequest>;
};

const isAnswerResolver: FieldToDataResolver<PollVoteResponseData> = {
  matchesField: (field) => field === 'is_answer',
  resolve: (vote) => !!vote.answer_text,
};

export class PollVotesPaginator extends BasePaginator<
  PollVoteResponseData,
  QueryPollVotesRequest
> {
  public readonly filter: QueryVotesFilters;
  public readonly pollId: string;
  public readonly sort: SortParamRequest[];
  protected readonly client: StreamChat;
  private readonly sendsPageSize: boolean;

  constructor({
    client,
    filter,
    paginatorOptions,
    pollId,
    sort,
  }: PollVotesPaginatorOptions) {
    super({
      initialCursor: ZERO_PAGE_CURSOR,
      newItemsAnchorBySortPosition: true,
      ...paginatorOptions,
    });
    this.client = client;
    this.filter = filter;
    this.pollId = pollId;
    this.sort = sort;
    this.sendsPageSize = paginatorOptions?.pageSize !== undefined;
    this.sortComparator = makeComparator<PollVoteResponseData>({
      resolvePathValue: resolveDotPathValue,
      sort,
      tiebreaker: (left, right) => compare(right.id, left.id),
    });
    this.addFilterResolvers([isAnswerResolver]);
  }

  protected getNextQueryShape(): QueryPollVotesRequest {
    return {
      filter: this.filter,
      sort: this.sort,
      ...(this.sendsPageSize ? { limit: this.pageSize } : {}),
    };
  }

  protected buildMatchFilters(): QueryVotesFilters {
    return { ...this.filter, poll_id: this.pollId };
  }

  protected override fetchQueryResponse = async ({
    direction,
    queryShape,
  }: PaginationQueryParams<QueryPollVotesRequest>): Promise<
    PaginationQueryReturnValue<PollVoteResponseData>
  > => {
    const next = direction ? (this.cursor?.tailward ?? undefined) : undefined;
    const { next: tailward, votes } = await this.client.queryPollVotes(
      { poll_id: this.pollId },
      { ...(queryShape ?? this.getNextQueryShape()), ...(next ? { next } : {}) },
    );
    return { items: votes, tailward };
  };

  protected override extractQueryPage(
    response: PaginationQueryReturnValue<PollVoteResponseData>,
  ) {
    return response;
  }
}
