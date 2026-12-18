import {
  BaseDataService,
  ConstantBackoff,
  handleWhen,
  type DataServiceActions,
  type DataServiceEvents,
  type QueryKey,
} from '@metamask/base-data-service';
import type { Messenger } from '@metamask/messenger';
import type { AuthenticationController } from '@metamask/profile-sync-controller';
import type { Json } from '@metamask/utils';
import { QueryCache } from '@tanstack/query-core';
import { SocialApiError, SocialHttpError } from './errors';
import type {
  BlockOptions,
  BlockedContentResponse,
  BlockedProfilesResponse,
  CommentEngagement,
  CommentTranslation,
  CopyTradeIntentResponse,
  CreateCopyTradeIntentOptions,
  CreateSwapCommentOptions,
  FeedItem,
  FeedResponse,
  FetchBlockedListOptions,
  FetchFeedItemByCommentIdOptions,
  FetchFeedOptions,
  FetchFollowersOptions,
  FetchLeaderboardOptions,
  FetchOpenPositionForAssetOptions,
  FetchPositionByIdOptions,
  FetchPositionsOptions,
  FetchTokenFeedOptions,
  FetchTokenPositionsOptions,
  FetchTraderFeedOptions,
  FetchTraderFollowingOptions,
  FetchTraderProfileOptions,
  FollowOptions,
  FollowResponse,
  FollowersResponse,
  FollowingResponse,
  GifPageResponse,
  GifQueryParams,
  LargestPositionsResponse,
  LeaderboardResponse,
  ModerationStatusResponse,
  OpenPositionPnl,
  Position,
  PositionsResponse,
  QuoteTokensResponse,
  ReactToCommentOptions,
  RemoveCommentReactionOptions,
  SocialAppealRequest,
  SocialAppealResponse,
  SocialOgImageRequest,
  SocialOgImageResponse,
  SupportedNetworksResponse,
  SwapCommentResponse,
  TraderProfileResponse,
  TranslateCommentOptions,
  UnblockProfileOptions,
  UnfollowOptions,
  UnfollowResponse,
} from './types';
import { cachePolicy } from './queries/cachePolicy';
import {
  SOCIAL_DATA_SERVICE_NAME,
  socialReads,
  socialQueryKey,
  type SocialRead,
  type SocialViewer,
} from './queries/socialQuery';
import type { SocialScope } from './session';

const commands = [
  'reactToComment',
  'removeCommentReaction',
  'createSwapComment',
  'translateComment',
  'createCopyTradeIntent',
  'follow',
  'unfollow',
  'refreshNotificationPreferencesCache',
  'block',
  'unblockProfile',
  'submitSocialAppeal',
  'createSocialOgImage',
] as const;
type Command = (typeof commands)[number];
type Method = SocialRead | Command;
type Name = typeof SOCIAL_DATA_SERVICE_NAME;
export type SocialDataServiceActions =
  | DataServiceActions<Name>
  | {
      [K in Method]: { type: `${Name}:${K}`; handler: SocialDataService[K] };
    }[Method];
export type SocialDataServiceEvents = DataServiceEvents<Name>;
export type SocialDataServiceMessenger = Messenger<
  Name,
  | SocialDataServiceActions
  | AuthenticationController.AuthenticationControllerGetBearerTokenAction,
  SocialDataServiceEvents
>;

interface ServiceOptions {
  messenger: SocialDataServiceMessenger;
  baseUrl: string;
  getScope: () => SocialScope;
  fetch?: typeof fetch;
}

interface RequestOptions {
  signal: AbortSignal;
  auth?: 'none' | 'optional' | 'required';
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
  body?: unknown;
  response?: 'void';
}

type QueryValue = string | number | boolean | readonly string[] | undefined;

/** Repeated keys, not CSV: feed filters and unfollow targets are arrays. */
function withQuery(path: string, query: Record<string, QueryValue>): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (Array.isArray(value)) {
      for (const item of value) {
        params.append(key, item);
      }
    } else if (value !== undefined) {
      params.append(key, String(value));
    }
  }
  const encoded = params.toString();
  return encoded ? `${path}?${encoded}` : path;
}

function absentOn(...statuses: number[]): (error: unknown) => null {
  return (error: unknown): null => {
    if (
      error instanceof SocialHttpError &&
      statuses.includes(error.httpStatus)
    ) {
      return null;
    }
    throw error;
  };
}

function validatePnl(pnl: OpenPositionPnl & Json): OpenPositionPnl & Json {
  if (
    (pnl?.pnlStatus !== 'ready' && pnl?.pnlStatus !== 'in-progress') ||
    typeof pnl.isOpen !== 'boolean' ||
    ![
      pnl.positionAmount,
      pnl.boughtUsd,
      pnl.soldUsd,
      pnl.realizedPnl,
      pnl.costBasis,
    ].every(Number.isFinite) ||
    ![pnl.currentValueUSD, pnl.pnlValueUsd, pnl.pnlPercent].every(
      (value) => value == null || Number.isFinite(value),
    )
  ) {
    throw new TypeError('Malformed Social position PnL');
  }
  return pnl;
}

const isTransient = (error: unknown): boolean =>
  (error instanceof SocialApiError && error.kind === 'transport') ||
  (error instanceof SocialHttpError &&
    [500, 502, 503, 504].includes(error.httpStatus));

/** Owns the Mobile Social API, its viewer-scoped cache and its Messenger actions. */
export class SocialDataService extends BaseDataService<
  Name,
  SocialDataServiceMessenger
> {
  readonly #baseUrl: string;
  readonly #fetch: typeof fetch;
  readonly #getScope: ServiceOptions['getScope'];
  readonly #cache: QueryCache;
  #writes = new AbortController();

  constructor({
    messenger,
    baseUrl,
    getScope,
    fetch: fetchResponse = globalThis.fetch,
  }: ServiceOptions) {
    const queryCache = new QueryCache();
    super({
      name: SOCIAL_DATA_SERVICE_NAME,
      messenger,
      queryClientConfig: {
        queryCache,
        defaultOptions: {
          queries: { networkMode: 'always' },
          mutations: { gcTime: 0, networkMode: 'always' },
        },
      },
      policyOptions: {
        maxRetries: 1,
        // Avoid the default 30-minute lockout on a mobile network change (TSA-1552).
        circuitBreakDuration: 15_000,
        backoff: new ConstantBackoff(1_000),
        retryFilterPolicy: handleWhen(isTransient),
        isServiceFailure: isTransient,
      },
    });
    this.#baseUrl = baseUrl.replace(/\/+$/u, '');
    this.#fetch = fetchResponse;
    this.#getScope = getScope;
    this.#cache = queryCache;
    messenger.registerMethodActionHandlers(this, [
      ...(Object.keys(socialReads) as SocialRead[]),
      ...commands,
    ]);
  }

  /** Lock pauses reads without discarding the same viewer's data. */
  async cancelReads(): Promise<void> {
    return this.cancelQueries({}, { revert: false });
  }

  /** Retire both pending commands and cached reads before the next viewer. */
  clearViewer(): void {
    this.#writes.abort();
    this.#writes = new AbortController();
    this.#cache.clear();
  }

  override destroy(): void {
    this.#writes.abort();
    super.destroy();
  }

  async fetchPositionById(
    viewer: SocialViewer,
    input: FetchPositionByIdOptions,
  ): Promise<Position | null> {
    return this.fetchQuery({
      queryKey: this.#queryKey('fetchPositionById', viewer, input),
      ...cachePolicy.position,
      queryFn: async ({ signal }) =>
        this.#request<Position>(
          `/api/v1/traders/position/${encodeURIComponent(input.positionId)}`,
          { signal },
        ).catch(absentOn(404)),
    });
  }

  async fetchOpenPositionForAsset(
    viewer: SocialViewer,
    input: FetchOpenPositionForAssetOptions,
  ): Promise<OpenPositionPnl | null> {
    const { walletAddress, assetId } = input;
    return this.fetchQuery({
      queryKey: this.#queryKey('fetchOpenPositionForAsset', viewer, input),
      ...cachePolicy.position,
      queryFn: async ({ signal }) =>
        this.#request<OpenPositionPnl>(
          `/api/v2/traders/${encodeURIComponent(walletAddress)}/${encodeURIComponent(assetId)}/open`,
          { signal },
        )
          .then(validatePnl)
          .catch(absentOn(403, 404)),
    });
  }

  async fetchOpenPositions(
    viewer: SocialViewer,
    input: FetchPositionsOptions,
  ): Promise<PositionsResponse> {
    const { addressOrId, chain, limit, page } = input;
    return this.fetchQuery({
      queryKey: this.#queryKey('fetchOpenPositions', viewer, input),
      ...cachePolicy.page,
      queryFn: async ({ signal }) =>
        this.#request<PositionsResponse>(
          withQuery(
            `/api/v2/traders/${encodeURIComponent(addressOrId)}/positions/open`,
            { chain, limit, page },
          ),
          { signal },
        ),
    });
  }

  async fetchClosedPositions(
    viewer: SocialViewer,
    input: FetchPositionsOptions,
  ): Promise<PositionsResponse> {
    const { addressOrId, chain, sort, limit, page } = input;
    return this.fetchQuery({
      queryKey: this.#queryKey('fetchClosedPositions', viewer, input),
      ...cachePolicy.page,
      queryFn: async ({ signal }) =>
        this.#request<PositionsResponse>(
          withQuery(
            `/api/v1/traders/${encodeURIComponent(addressOrId)}/positions/closed`,
            { chain, sort, limit, page },
          ),
          { signal },
        ),
    });
  }

  async fetchTokenHoldersPage(
    viewer: SocialViewer,
    input: FetchTokenPositionsOptions & { anonymous?: boolean },
  ): Promise<LargestPositionsResponse> {
    return this.fetchQuery({
      queryKey: this.#queryKey(
        'fetchTokenHoldersPage',
        viewer,
        input,
        input.anonymous,
      ),
      ...cachePolicy.page,
      queryFn: async ({ signal }) =>
        this.#ranking(input, signal, input.anonymous ? 'none' : 'optional'),
    });
  }

  async fetchFollowingTokenPositions(
    viewer: SocialViewer,
    input: FetchTokenPositionsOptions,
  ): Promise<LargestPositionsResponse> {
    return this.fetchQuery({
      queryKey: this.#queryKey('fetchFollowingTokenPositions', viewer, input),
      ...cachePolicy.page,
      queryFn: async ({ signal }) => this.#ranking(input, signal, 'required'),
    });
  }

  async #ranking(
    { assetId, page }: FetchTokenPositionsOptions,
    signal: AbortSignal,
    auth: 'required' | 'optional' | 'none',
  ): Promise<LargestPositionsResponse & Json> {
    const followed = auth === 'required';
    const path = `/api/v1/positions/${encodeURIComponent(assetId)}${followed ? '/followed-by-me' : ''}`;
    const result = await this.#request<LargestPositionsResponse>(
      withQuery(path, { page: page && page > 1 ? page : undefined }),
      { signal, auth },
    ).catch(followed ? absentOn(400, 404) : absentOn(404));
    return {
      items: Array.isArray(result?.items) ? result.items : [],
      pagination: result?.pagination ?? { hasMore: false },
    } as LargestPositionsResponse & Json;
  }

  async fetchLeaderboard(
    viewer: SocialViewer,
    input: FetchLeaderboardOptions,
  ): Promise<LeaderboardResponse> {
    const { sort, chains, limit } = input;
    return this.fetchQuery({
      queryKey: this.#queryKey('fetchLeaderboard', viewer, input),
      ...cachePolicy.leaderboard,
      queryFn: async ({ signal }) =>
        this.#request<LeaderboardResponse>(
          withQuery('/api/v1/leaderboard', { sort, chains, limit }),
          { signal },
        ),
    });
  }

  async fetchTraderProfile(
    viewer: SocialViewer,
    input: FetchTraderProfileOptions,
  ): Promise<TraderProfileResponse> {
    return this.fetchQuery({
      queryKey: this.#queryKey('fetchTraderProfile', viewer, input),
      ...cachePolicy.traderProfile,
      queryFn: async ({ signal }) =>
        this.#request<TraderProfileResponse>(
          `/api/v1/traders/${encodeURIComponent(input.addressOrId)}/profile`,
          { signal },
        ),
    });
  }

  async fetchFeed(
    viewer: SocialViewer,
    input: FetchFeedOptions,
  ): Promise<FeedResponse> {
    const {
      scope,
      chains,
      assetIds,
      profileId,
      commentedOnly,
      limit,
      olderThan,
      newerThan,
    } = input;
    return this.fetchQuery({
      queryKey: this.#queryKey('fetchFeed', viewer, input),
      ...cachePolicy.page,
      queryFn: async ({ signal }) =>
        this.#request<FeedResponse>(
          withQuery('/api/v1/feed', {
            scope,
            chains,
            assetIds,
            profileId,
            // Trending rejects explicit false.
            commentedOnly: commentedOnly ? true : undefined,
            limit,
            olderThan,
            newerThan,
          }),
          { signal },
        ),
    });
  }

  async fetchTraderFeed(
    viewer: SocialViewer,
    input: FetchTraderFeedOptions,
  ): Promise<FeedResponse> {
    const { addressOrId, commentedOnly, limit, olderThan, newerThan } = input;
    return this.fetchQuery({
      queryKey: this.#queryKey('fetchTraderFeed', viewer, input),
      ...cachePolicy.page,
      queryFn: async ({ signal }) =>
        this.#request<FeedResponse>(
          withQuery(`/api/v1/traders/${encodeURIComponent(addressOrId)}/feed`, {
            commentedOnly: commentedOnly ? true : undefined,
            limit,
            olderThan,
            newerThan,
          }),
          { signal },
        ),
    });
  }

  async fetchTokenFeed(
    viewer: SocialViewer,
    input: FetchTokenFeedOptions,
  ): Promise<FeedResponse> {
    const { chain, contractAddress, status, limit, olderThan, newerThan } =
      input;
    return this.fetchQuery({
      queryKey: this.#queryKey('fetchTokenFeed', viewer, input),
      ...cachePolicy.page,
      queryFn: async ({ signal }) =>
        this.#request<FeedResponse>(
          withQuery(
            `/api/v1/tokens/${encodeURIComponent(chain)}/${encodeURIComponent(contractAddress)}/feed`,
            { status, limit, olderThan, newerThan },
          ),
          { signal },
        ),
    });
  }

  async fetchFeedItemByCommentId(
    viewer: SocialViewer,
    input: FetchFeedItemByCommentIdOptions,
  ): Promise<FeedItem> {
    return this.fetchQuery({
      queryKey: this.#queryKey('fetchFeedItemByCommentId', viewer, input),
      ...cachePolicy.page,
      queryFn: async ({ signal }) =>
        this.#request<FeedItem>(
          `/api/v1/feed/items/by-comment/${encodeURIComponent(input.commentId)}`,
          { signal },
        ),
    });
  }

  async fetchFollowing(viewer: SocialViewer): Promise<FollowingResponse> {
    return this.fetchQuery({
      queryKey: this.#queryKey('fetchFollowing', viewer),
      ...cachePolicy.following,
      queryFn: async ({ signal }) =>
        this.#request<FollowingResponse>('/api/v1/users/me/following', {
          signal,
        }),
    });
  }

  async fetchMyFollowers(viewer: SocialViewer): Promise<FollowersResponse> {
    return this.fetchQuery({
      queryKey: this.#queryKey('fetchMyFollowers', viewer),
      ...cachePolicy.followers,
      queryFn: async ({ signal }) =>
        this.#request<FollowersResponse>('/api/v1/users/me/followers', {
          signal,
        }),
    });
  }

  async fetchFollowers(
    viewer: SocialViewer,
    input: FetchFollowersOptions,
  ): Promise<FollowersResponse> {
    return this.fetchQuery({
      queryKey: this.#queryKey('fetchFollowers', viewer, input),
      ...cachePolicy.followers,
      queryFn: async ({ signal }) =>
        this.#request<FollowersResponse>(
          withQuery(
            `/api/v1/traders/${encodeURIComponent(input.addressOrId)}/followers`,
            { mutuals: input.mutuals ? true : undefined },
          ),
          { signal },
        ),
    });
  }

  async fetchTraderFollowing(
    viewer: SocialViewer,
    input: FetchTraderFollowingOptions,
  ): Promise<FollowingResponse> {
    return this.fetchQuery({
      queryKey: this.#queryKey('fetchTraderFollowing', viewer, input),
      ...cachePolicy.following,
      queryFn: async ({ signal }) =>
        this.#request<FollowingResponse>(
          `/api/v1/traders/${encodeURIComponent(input.addressOrId)}/following`,
          { signal },
        ),
    });
  }

  async fetchBlockedProfiles(
    viewer: SocialViewer,
    input: FetchBlockedListOptions,
  ): Promise<BlockedProfilesResponse> {
    return this.fetchQuery({
      queryKey: this.#queryKey('fetchBlockedProfiles', viewer, input),
      ...cachePolicy.page,
      queryFn: async ({ signal }) =>
        this.#request<BlockedProfilesResponse>(
          withQuery('/api/v1/moderation/blocks/profiles', {
            cursor: input.cursor,
          }),
          { signal },
        ),
    });
  }

  async fetchBlockedContent(
    viewer: SocialViewer,
    input: FetchBlockedListOptions,
  ): Promise<BlockedContentResponse> {
    return this.fetchQuery({
      queryKey: this.#queryKey('fetchBlockedContent', viewer, input),
      ...cachePolicy.page,
      queryFn: async ({ signal }) =>
        this.#request<BlockedContentResponse>(
          withQuery('/api/v1/moderation/blocks/content', {
            cursor: input.cursor,
          }),
          { signal },
        ),
    });
  }

  async fetchModerationStatus(
    viewer: SocialViewer,
  ): Promise<ModerationStatusResponse> {
    return this.fetchQuery({
      queryKey: this.#queryKey('fetchModerationStatus', viewer),
      ...cachePolicy.moderation,
      queryFn: async ({ signal }) =>
        this.#request<ModerationStatusResponse>('/api/v1/moderation/status', {
          signal,
        }),
    });
  }

  async fetchQuoteTokens(viewer: SocialViewer): Promise<QuoteTokensResponse> {
    return this.fetchQuery({
      queryKey: this.#queryKey('fetchQuoteTokens', viewer),
      ...cachePolicy.quoteTokens,
      queryFn: async ({ signal }) =>
        this.#request<QuoteTokensResponse>('/api/v1/tokens/quote-tokens', {
          signal,
        }),
    });
  }

  async fetchSupportedNetworks(
    viewer: SocialViewer,
  ): Promise<SupportedNetworksResponse> {
    return this.fetchQuery({
      queryKey: this.#queryKey('fetchSupportedNetworks', viewer),
      ...cachePolicy.supportedNetworks,
      queryFn: async ({ signal }) =>
        this.#request<SupportedNetworksResponse>('/api/v1/supportedNetworks', {
          signal,
        }),
    });
  }

  async fetchTrendingGifs(
    viewer: SocialViewer,
    input: GifQueryParams,
  ): Promise<GifPageResponse> {
    return this.fetchQuery({
      queryKey: this.#queryKey('fetchTrendingGifs', viewer, input),
      ...cachePolicy.page,
      queryFn: async ({ signal }) =>
        this.#request<GifPageResponse>(
          withQuery('/api/v1/gifs/trending', input),
          { signal },
        ),
    });
  }

  async searchGifs(
    viewer: SocialViewer,
    input: GifQueryParams,
  ): Promise<GifPageResponse> {
    return this.fetchQuery({
      queryKey: this.#queryKey('searchGifs', viewer, input),
      ...cachePolicy.page,
      queryFn: async ({ signal }) =>
        this.#request<GifPageResponse>(
          withQuery('/api/v1/gifs/search', input),
          { signal },
        ),
    });
  }

  async follow(
    viewer: SocialViewer,
    { targets }: FollowOptions,
  ): Promise<FollowResponse> {
    const signal = this.#writeSignal(viewer);
    return this.executeMutation({
      mutationKey: [`${this.name}:follow`],
      onSettled: async () => this.#invalidateConnections(viewer, targets),
      mutationFn: async () =>
        this.#request<FollowResponse>('/api/v1/users/me/follows', {
          signal,
          method: 'PUT',
          body: { targets },
        }),
    });
  }

  async unfollow(
    viewer: SocialViewer,
    { targets }: UnfollowOptions,
  ): Promise<UnfollowResponse> {
    const signal = this.#writeSignal(viewer);
    return this.executeMutation({
      mutationKey: [`${this.name}:unfollow`],
      onSettled: async () => this.#invalidateConnections(viewer, targets),
      mutationFn: async () =>
        this.#request<UnfollowResponse>(
          withQuery('/api/v1/users/me/follows', { targets }),
          { signal, method: 'DELETE' },
        ),
    });
  }

  // The UI and the service have separate in-flight reads. A late GET must
  // not refill the service cache after the UI reconciles a follow write.
  async #invalidateConnections(
    viewer: SocialViewer,
    targets: string[],
  ): Promise<void> {
    const profiles = viewer.profileId
      ? [...targets, viewer.profileId]
      : targets;
    const prefixes = [
      socialQueryKey('fetchFollowing', viewer),
      socialQueryKey('fetchMyFollowers', viewer),
      socialQueryKey('fetchFollowers', viewer),
      socialQueryKey('fetchTraderFollowing', viewer),
      ...profiles.map((addressOrId) =>
        socialQueryKey('fetchTraderProfile', viewer, { addressOrId }),
      ),
      socialQueryKey('fetchFollowingTokenPositions', viewer),
      socialQueryKey('fetchFeed', viewer, { scope: 'following' }),
      socialQueryKey('fetchFeed', viewer, { scope: 'following_v1' }),
    ];
    await Promise.all(
      prefixes.map(async (queryKey) => {
        await this.cancelQueries({ queryKey });
        await this.invalidateQueries({ queryKey, refetchType: 'none' });
      }),
    );
  }

  async refreshNotificationPreferencesCache(
    viewer: SocialViewer,
  ): Promise<void> {
    const signal = this.#writeSignal(viewer);
    await this.executeMutation({
      mutationKey: [`${this.name}:refreshNotificationPreferencesCache`],
      mutationFn: async () =>
        this.#request<null>('/api/v1/notifications/preferences/cache-refresh', {
          signal,
          method: 'POST',
          response: 'void',
        }),
    });
  }

  async block(viewer: SocialViewer, body: BlockOptions): Promise<void> {
    const signal = this.#writeSignal(viewer);
    await this.executeMutation({
      mutationKey: [`${this.name}:block`],
      mutationFn: async () =>
        this.#request<null>('/api/v1/moderation/block', {
          signal,
          method: 'PUT',
          body,
          response: 'void',
        }),
    });
  }

  async unblockProfile(
    viewer: SocialViewer,
    { profileId }: UnblockProfileOptions,
  ): Promise<void> {
    const signal = this.#writeSignal(viewer);
    await this.executeMutation({
      mutationKey: [`${this.name}:unblockProfile`],
      mutationFn: async () =>
        this.#request<null>(
          `/api/v1/moderation/blocks/profiles/${encodeURIComponent(profileId)}`,
          { signal, method: 'DELETE', response: 'void' },
        ),
    });
  }

  async reactToComment(
    viewer: SocialViewer,
    { commentId, emotion }: ReactToCommentOptions,
  ): Promise<CommentEngagement> {
    const signal = this.#writeSignal(viewer);
    return this.executeMutation({
      mutationKey: [`${this.name}:reactToComment`],
      mutationFn: async () =>
        this.#request<CommentEngagement>(
          `/api/v1/swap-comment/${encodeURIComponent(commentId)}/reaction`,
          { signal, method: 'PUT', body: { emotion } },
        ),
    });
  }

  async removeCommentReaction(
    viewer: SocialViewer,
    { commentId }: RemoveCommentReactionOptions,
  ): Promise<CommentEngagement> {
    const signal = this.#writeSignal(viewer);
    return this.executeMutation({
      mutationKey: [`${this.name}:removeCommentReaction`],
      mutationFn: async () =>
        this.#request<CommentEngagement>(
          `/api/v1/swap-comment/${encodeURIComponent(commentId)}/reaction`,
          { signal, method: 'DELETE' },
        ),
    });
  }

  async createSwapComment(
    viewer: SocialViewer,
    body: CreateSwapCommentOptions,
  ): Promise<SwapCommentResponse> {
    const signal = this.#writeSignal(viewer);
    return this.executeMutation({
      mutationKey: [`${this.name}:createSwapComment`],
      mutationFn: async () =>
        this.#request<SwapCommentResponse>('/api/v1/swap-comments', {
          signal,
          method: 'POST',
          body,
        }),
    });
  }

  async translateComment(
    viewer: SocialViewer,
    { commentId, targetLanguage }: TranslateCommentOptions,
  ): Promise<CommentTranslation> {
    const signal = this.#writeSignal(viewer);
    return this.executeMutation({
      mutationKey: [`${this.name}:translateComment`],
      mutationFn: async () =>
        this.#request<CommentTranslation>(
          `/api/v1/swap-comment/${encodeURIComponent(commentId)}/translate`,
          { signal, method: 'POST', body: { targetLanguage } },
        ),
    });
  }

  async createCopyTradeIntent(
    viewer: SocialViewer,
    body: CreateCopyTradeIntentOptions,
  ): Promise<CopyTradeIntentResponse> {
    const signal = this.#writeSignal(viewer);
    return this.executeMutation({
      mutationKey: [`${this.name}:createCopyTradeIntent`],
      mutationFn: async () =>
        this.#request<CopyTradeIntentResponse>('/api/v1/copy-trade-intents', {
          signal,
          method: 'POST',
          body,
        }),
    });
  }

  async submitSocialAppeal(
    viewer: SocialViewer,
    body: SocialAppealRequest,
  ): Promise<SocialAppealResponse> {
    const signal = this.#writeSignal(viewer);
    const result = await this.executeMutation({
      mutationKey: [`${this.name}:submitSocialAppeal`],
      mutationFn: async () =>
        this.#request<SocialAppealResponse>('/api/v1/appeal', {
          signal,
          method: 'POST',
          body,
        }),
    });
    if (typeof result?.ticketId !== 'string' || !result.ticketId.trim()) {
      throw new TypeError('Missing Social appeal ticket ID');
    }
    return result;
  }

  async createSocialOgImage(
    viewer: SocialViewer,
    body: SocialOgImageRequest,
  ): Promise<string> {
    const signal = this.#writeSignal(viewer);
    const result = await this.executeMutation({
      mutationKey: [`${this.name}:createSocialOgImage`],
      mutationFn: async () =>
        this.#request<SocialOgImageResponse>('/api/v1/og-images', {
          signal,
          method: 'POST',
          body,
        }),
    });
    const imageUrl = result?.imageUrl;
    try {
      if (
        typeof imageUrl === 'string' &&
        new URL(imageUrl).protocol === 'https:'
      ) {
        return imageUrl;
      }
    } catch {
      // A URL parser exception can include the private input.
    }
    throw new TypeError('Expected an HTTPS Social share image URL');
  }

  #assertViewer(viewer: SocialViewer, anonymous = false): void {
    const scope = this.#getScope();
    if (
      (!anonymous && !scope.ready) ||
      viewer.generation !== scope.generation ||
      viewer.profileId !== scope.profileId
    ) {
      throw new SocialApiError('cancellation', false);
    }
  }

  // Check ownership before fetchQuery can return a cached response.
  #queryKey(
    method: SocialRead,
    viewer: SocialViewer,
    input?: object,
    anonymous = false,
  ): QueryKey {
    this.#assertViewer(viewer, anonymous);
    return socialQueryKey(method, viewer, ...(input ? [input] : []));
  }

  // Mutations do not receive a TanStack signal. Capture the viewer's signal before scheduling.
  #writeSignal(viewer: SocialViewer): AbortSignal {
    this.#assertViewer(viewer);
    return this.#writes.signal;
  }

  async #request<T>(
    path: string,
    {
      signal,
      auth = 'required',
      method = 'GET',
      body,
      response,
    }: RequestOptions,
  ): Promise<T & Json> {
    // The retry policy can resume after the query was cancelled during backoff.
    if (signal.aborted) {
      throw new SocialApiError('cancellation', false);
    }
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (auth !== 'none') {
      let token: string | null | undefined;
      try {
        token = await this.messenger.call(
          'AuthenticationController:getBearerToken',
        );
      } catch {
        // Only public holder reads can proceed without a bearer.
      }
      // Auth ignores AbortSignal and can complete after a viewer change.
      if (signal.aborted) {
        throw new SocialApiError('cancellation', false);
      }
      if (token?.trim()) {
        headers.Authorization = `Bearer ${token}`;
      } else if (auth === 'required') {
        throw new SocialApiError('auth', false);
      }
    }
    let payload: string | undefined;
    if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
      try {
        payload = JSON.stringify(body);
      } catch {
        throw new SocialApiError('encode', false);
      }
    }

    let result: Response | undefined;
    let data: T & Json;
    try {
      result = await this.#fetch(`${this.#baseUrl}${path}`, {
        method,
        headers,
        body: payload,
        signal,
        credentials: 'omit',
        redirect: 'error',
      });
      if (!result.ok) {
        throw new SocialHttpError(result.status);
      }
      data =
        response === 'void' || result.status === 204
          ? null
          : await result.json();
    } catch (error) {
      if (error instanceof SocialHttpError) {
        throw error;
      }
      const kind = result ? 'decode' : 'transport';
      throw new SocialApiError(signal.aborted ? 'cancellation' : kind, true);
    }
    // A response reader may finish after the original viewer has signed out.
    if (signal.aborted) {
      throw new SocialApiError('cancellation', true);
    }
    return data;
  }
}
