import { BasePaginator, ZERO_PAGE_CURSOR } from './BasePaginator';
import type {
  PaginationQueryParams,
  PaginationQueryReturnValue,
  PaginatorOptions,
  QueryPagePlacement,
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
   * Without a `pageSize`, each page has the server's default size. Only the `pageSize` given
   * here is sent with the query.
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
  private liveChangesWhileQuerying?: Map<string, PollVoteResponseData | null>;
  private runningQueryCount = 0;
  private wasStateResetSinceRecordStart?: () => boolean;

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

  /**
   * Records the vote events that arrive while queries run (see `filterQueryResults`). The first
   * query to start, or the first after `resetState()`, opens a new record; the last one to end
   * drops it.
   */
  override async executeQuery(params: PaginationQueryParams<QueryPollVotesRequest> = {}) {
    if (this.runningQueryCount === 0 || this.wasStateResetSinceRecordStart?.()) {
      this.liveChangesWhileQuerying = new Map();
      this.wasStateResetSinceRecordStart = this.makeStateResetWatcher();
    }
    this.runningQueryCount++;
    try {
      return await super.executeQuery(params);
    } finally {
      this.runningQueryCount--;
      if (this.runningQueryCount === 0) this.liveChangesWhileQuerying = undefined;
    }
  }

  /**
   * Takes a vote from the poll's events into a list that has a page. Before its first page, the
   * list takes none: one that arrives while that page loads joins it when it lands.
   */
  override ingestItem(vote: PollVoteResponseData): boolean {
    this.recordLiveChange(vote.id, vote);
    if (this.items === undefined) return false;
    return super.ingestItem(vote);
  }

  override removeItem(params: { id?: string; item?: PollVoteResponseData }) {
    const id = params.id ?? params.item?.id;
    if (id) this.recordLiveChange(id, null);
    return super.removeItem(params);
  }

  /** Puts the votes that events changed or removed while the page loaded over its copies. */
  override filterQueryResults(votes: PollVoteResponseData[]) {
    const changes = this.liveChangesWhileQuerying;
    if (!changes?.size) return votes;
    return votes.flatMap((vote) => {
      if (!changes.has(vote.id)) return [vote];
      const live = changes.get(vote.id);
      return live && this.matchesFilter(live) ? [live] : [];
    });
  }

  /**
   * Places every vote that events changed while the page loaded where it sorts, in one publish; a
   * vote that sorts below the loaded page waits for the page it belongs to.
   */
  protected override applyQueryResponseRest(
    _response: PaginationQueryReturnValue<PollVoteResponseData>,
    _placeParams: QueryPagePlacement<QueryPollVotesRequest>,
  ) {
    const changes = this.liveChangesWhileQuerying;
    if (!changes?.size || this.items === undefined) return;
    this.batch(
      () =>
        changes.forEach((vote) => {
          if (vote) super.ingestItem(vote);
        }),
      { coalesce: true },
    );
  }

  private recordLiveChange(id: string, vote: PollVoteResponseData | null) {
    this.liveChangesWhileQuerying?.set(id, vote);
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
