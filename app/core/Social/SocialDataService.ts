import {
  BaseDataService,
  ConstantBackoff,
  handleWhen,
  type DataServiceActions,
  type DataServiceEvents,
} from '@metamask/base-data-service';
import type { Messenger } from '@metamask/messenger';
import type { AuthenticationController } from '@metamask/profile-sync-controller';
import { createDeferredPromise, type Json } from '@metamask/utils';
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
  SOCIAL_REQUEST_TIMEOUT_MS,
  socialReads,
  socialQueryKey,
  type SocialRead,
  type SocialViewer,
} from './queries/socialQuery';
import type { SocialScope } from './session';

const READ_BACKOFF_MS = 1_000;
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

export interface SocialAttempt {
  operation: string;
  durationMs: number;
  outcome: 'success' | 'http' | SocialApiError['kind'];
  httpStatus?: number;
  retry?: true;
}

interface ServiceOptions {
  messenger: SocialDataServiceMessenger;
  baseUrl: string;
  getScope: () => SocialScope;
  fetch?: typeof fetch;
  onAttempt?: (attempt: SocialAttempt) => void;
}
interface RequestOptions {
  signal: AbortSignal;
  deadline: number;
  auth?: 'none' | 'optional' | 'required';
  method?: 'POST' | 'PUT' | 'DELETE';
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

function validatePnl(pnl: OpenPositionPnl | null): OpenPositionPnl {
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

const isTransient = (
  error: unknown,
): error is SocialApiError | SocialHttpError =>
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
  readonly #onAttempt: ServiceOptions['onAttempt'];
  readonly #cache: QueryCache;
  #writes = new AbortController();

  constructor({
    messenger,
    baseUrl,
    getScope,
    fetch: fetchResponse = globalThis.fetch,
    onAttempt,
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
        circuitBreakDuration: SOCIAL_REQUEST_TIMEOUT_MS,
        backoff: new ConstantBackoff(READ_BACKOFF_MS),
        retryFilterPolicy: handleWhen(
          (error) =>
            isTransient(error) && Date.now() + READ_BACKOFF_MS < error.deadline,
        ),
        isServiceFailure: isTransient,
      },
    });
    this.#baseUrl = baseUrl.replace(/\/+$/u, '');
    this.#fetch = fetchResponse;
    this.#onAttempt = onAttempt;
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
    return this.#read<Position | null>(
      'fetchPositionById',
      viewer,
      input,
      `/api/v1/traders/position/${encodeURIComponent(input.positionId)}`,
      { absent: { statuses: [404], value: null } },
    );
  }

  async fetchOpenPositionForAsset(
    viewer: SocialViewer,
    input: FetchOpenPositionForAssetOptions,
  ): Promise<OpenPositionPnl | null> {
    const { walletAddress, assetId } = input;
    return this.#read<OpenPositionPnl | null>(
      'fetchOpenPositionForAsset',
      viewer,
      input,
      `/api/v2/traders/${encodeURIComponent(walletAddress)}/${encodeURIComponent(assetId)}/open`,
      { absent: { statuses: [403, 404], value: null }, validate: validatePnl },
    );
  }

  async fetchOpenPositions(
    viewer: SocialViewer,
    input: FetchPositionsOptions,
  ): Promise<PositionsResponse> {
    const { addressOrId, chain, limit, page } = input;
    return this.#read(
      'fetchOpenPositions',
      viewer,
      input,
      withQuery(
        `/api/v2/traders/${encodeURIComponent(addressOrId)}/positions/open`,
        { chain, limit, page },
      ),
    );
  }

  async fetchClosedPositions(
    viewer: SocialViewer,
    input: FetchPositionsOptions,
  ): Promise<PositionsResponse> {
    const { addressOrId, chain, sort, limit, page } = input;
    return this.#read(
      'fetchClosedPositions',
      viewer,
      input,
      withQuery(
        `/api/v1/traders/${encodeURIComponent(addressOrId)}/positions/closed`,
        { chain, sort, limit, page },
      ),
    );
  }

  async fetchTokenHoldersPage(
    viewer: SocialViewer,
    input: FetchTokenPositionsOptions & { anonymous?: boolean },
  ): Promise<LargestPositionsResponse> {
    return this.#ranking(
      'fetchTokenHoldersPage',
      viewer,
      input,
      input.anonymous ? 'none' : 'optional',
    );
  }

  async fetchFollowingTokenPositions(
    viewer: SocialViewer,
    input: FetchTokenPositionsOptions,
  ): Promise<LargestPositionsResponse> {
    return this.#ranking(
      'fetchFollowingTokenPositions',
      viewer,
      input,
      'required',
    );
  }

  async #ranking(
    method: 'fetchTokenHoldersPage' | 'fetchFollowingTokenPositions',
    viewer: SocialViewer,
    input: FetchTokenPositionsOptions,
    auth: RequestOptions['auth'],
  ): Promise<LargestPositionsResponse> {
    const followed = method === 'fetchFollowingTokenPositions';
    const { assetId, page } = input;
    const path = `/api/v1/positions/${encodeURIComponent(assetId)}${followed ? '/followed-by-me' : ''}`;
    return this.#read<LargestPositionsResponse>(
      method,
      viewer,
      input,
      withQuery(path, { page: page && page > 1 ? page : undefined }),
      {
        auth,
        absent: {
          statuses: followed ? [400, 404] : [404],
          value: { items: [], pagination: { hasMore: false } },
        },
        validate: (result) => ({
          items: Array.isArray(result?.items) ? result.items : [],
          pagination: result?.pagination ?? { hasMore: false },
        }),
      },
    );
  }

  async fetchLeaderboard(
    viewer: SocialViewer,
    input: FetchLeaderboardOptions,
  ): Promise<LeaderboardResponse> {
    const { sort, chains, limit } = input;
    return this.#read(
      'fetchLeaderboard',
      viewer,
      input,
      withQuery('/api/v1/leaderboard', { sort, chains, limit }),
    );
  }

  async fetchTraderProfile(
    viewer: SocialViewer,
    input: FetchTraderProfileOptions,
  ): Promise<TraderProfileResponse> {
    return this.#read(
      'fetchTraderProfile',
      viewer,
      input,
      `/api/v1/traders/${encodeURIComponent(input.addressOrId)}/profile`,
    );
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
    return this.#read(
      'fetchFeed',
      viewer,
      input,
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
    );
  }

  async fetchTraderFeed(
    viewer: SocialViewer,
    input: FetchTraderFeedOptions,
  ): Promise<FeedResponse> {
    const { addressOrId, commentedOnly, limit, olderThan, newerThan } = input;
    return this.#read(
      'fetchTraderFeed',
      viewer,
      input,
      withQuery(`/api/v1/traders/${encodeURIComponent(addressOrId)}/feed`, {
        commentedOnly: commentedOnly ? true : undefined,
        limit,
        olderThan,
        newerThan,
      }),
    );
  }

  async fetchTokenFeed(
    viewer: SocialViewer,
    input: FetchTokenFeedOptions,
  ): Promise<FeedResponse> {
    const { chain, contractAddress, status, limit, olderThan, newerThan } =
      input;
    return this.#read(
      'fetchTokenFeed',
      viewer,
      input,
      withQuery(
        `/api/v1/tokens/${encodeURIComponent(chain)}/${encodeURIComponent(contractAddress)}/feed`,
        { status, limit, olderThan, newerThan },
      ),
    );
  }

  async fetchFeedItemByCommentId(
    viewer: SocialViewer,
    input: FetchFeedItemByCommentIdOptions,
  ): Promise<FeedItem> {
    return this.#read(
      'fetchFeedItemByCommentId',
      viewer,
      input,
      `/api/v1/feed/items/by-comment/${encodeURIComponent(input.commentId)}`,
    );
  }

  async fetchFollowing(viewer: SocialViewer): Promise<FollowingResponse> {
    return this.#read(
      'fetchFollowing',
      viewer,
      undefined,
      '/api/v1/users/me/following',
    );
  }

  async fetchMyFollowers(viewer: SocialViewer): Promise<FollowersResponse> {
    return this.#read(
      'fetchMyFollowers',
      viewer,
      undefined,
      '/api/v1/users/me/followers',
    );
  }

  async fetchFollowers(
    viewer: SocialViewer,
    input: FetchFollowersOptions,
  ): Promise<FollowersResponse> {
    return this.#read(
      'fetchFollowers',
      viewer,
      input,
      withQuery(
        `/api/v1/traders/${encodeURIComponent(input.addressOrId)}/followers`,
        { mutuals: input.mutuals ? true : undefined },
      ),
    );
  }

  async fetchTraderFollowing(
    viewer: SocialViewer,
    input: FetchTraderFollowingOptions,
  ): Promise<FollowingResponse> {
    return this.#read(
      'fetchTraderFollowing',
      viewer,
      input,
      `/api/v1/traders/${encodeURIComponent(input.addressOrId)}/following`,
    );
  }

  async fetchBlockedProfiles(
    viewer: SocialViewer,
    input: FetchBlockedListOptions,
  ): Promise<BlockedProfilesResponse> {
    return this.#read(
      'fetchBlockedProfiles',
      viewer,
      input,
      withQuery('/api/v1/moderation/blocks/profiles', { cursor: input.cursor }),
    );
  }

  async fetchBlockedContent(
    viewer: SocialViewer,
    input: FetchBlockedListOptions,
  ): Promise<BlockedContentResponse> {
    return this.#read(
      'fetchBlockedContent',
      viewer,
      input,
      withQuery('/api/v1/moderation/blocks/content', { cursor: input.cursor }),
    );
  }

  async fetchModerationStatus(
    viewer: SocialViewer,
  ): Promise<ModerationStatusResponse> {
    return this.#read(
      'fetchModerationStatus',
      viewer,
      undefined,
      '/api/v1/moderation/status',
    );
  }

  async fetchQuoteTokens(viewer: SocialViewer): Promise<QuoteTokensResponse> {
    return this.#read(
      'fetchQuoteTokens',
      viewer,
      undefined,
      '/api/v1/tokens/quote-tokens',
    );
  }

  async fetchSupportedNetworks(
    viewer: SocialViewer,
  ): Promise<SupportedNetworksResponse> {
    return this.#read(
      'fetchSupportedNetworks',
      viewer,
      undefined,
      '/api/v1/supportedNetworks',
    );
  }

  async fetchTrendingGifs(
    viewer: SocialViewer,
    input: GifQueryParams,
  ): Promise<GifPageResponse> {
    return this.#read(
      'fetchTrendingGifs',
      viewer,
      input,
      withQuery('/api/v1/gifs/trending', input),
    );
  }

  async searchGifs(
    viewer: SocialViewer,
    input: GifQueryParams,
  ): Promise<GifPageResponse> {
    return this.#read(
      'searchGifs',
      viewer,
      input,
      withQuery('/api/v1/gifs/search', input),
    );
  }

  async follow(
    viewer: SocialViewer,
    { targets }: FollowOptions,
  ): Promise<FollowResponse> {
    return this.#write('follow', viewer, '/api/v1/users/me/follows', {
      method: 'PUT',
      body: { targets },
    });
  }

  async unfollow(
    viewer: SocialViewer,
    { targets }: UnfollowOptions,
  ): Promise<UnfollowResponse> {
    return this.#write(
      'unfollow',
      viewer,
      withQuery('/api/v1/users/me/follows', { targets }),
      { method: 'DELETE' },
    );
  }

  async refreshNotificationPreferencesCache(
    viewer: SocialViewer,
  ): Promise<void> {
    return this.#write(
      'refreshNotificationPreferencesCache',
      viewer,
      '/api/v1/notifications/preferences/cache-refresh',
      { method: 'POST', response: 'void' },
    );
  }

  async block(viewer: SocialViewer, body: BlockOptions): Promise<void> {
    return this.#write('block', viewer, '/api/v1/moderation/block', {
      method: 'PUT',
      body,
      response: 'void',
    });
  }

  async unblockProfile(
    viewer: SocialViewer,
    { profileId }: UnblockProfileOptions,
  ): Promise<void> {
    return this.#write(
      'unblockProfile',
      viewer,
      `/api/v1/moderation/blocks/profiles/${encodeURIComponent(profileId)}`,
      { method: 'DELETE', response: 'void' },
    );
  }

  async reactToComment(
    viewer: SocialViewer,
    { commentId, emotion }: ReactToCommentOptions,
  ): Promise<CommentEngagement> {
    return this.#write(
      'reactToComment',
      viewer,
      `/api/v1/swap-comment/${encodeURIComponent(commentId)}/reaction`,
      { method: 'PUT', body: { emotion } },
    );
  }

  async removeCommentReaction(
    viewer: SocialViewer,
    { commentId }: RemoveCommentReactionOptions,
  ): Promise<CommentEngagement> {
    return this.#write(
      'removeCommentReaction',
      viewer,
      `/api/v1/swap-comment/${encodeURIComponent(commentId)}/reaction`,
      { method: 'DELETE' },
    );
  }

  async createSwapComment(
    viewer: SocialViewer,
    body: CreateSwapCommentOptions,
  ): Promise<SwapCommentResponse> {
    return this.#write('createSwapComment', viewer, '/api/v1/swap-comments', {
      method: 'POST',
      body,
    });
  }

  async translateComment(
    viewer: SocialViewer,
    { commentId, targetLanguage }: TranslateCommentOptions,
  ): Promise<CommentTranslation> {
    return this.#write(
      'translateComment',
      viewer,
      `/api/v1/swap-comment/${encodeURIComponent(commentId)}/translate`,
      { method: 'POST', body: { targetLanguage } },
    );
  }

  async createCopyTradeIntent(
    viewer: SocialViewer,
    body: CreateCopyTradeIntentOptions,
  ): Promise<CopyTradeIntentResponse> {
    return this.#write(
      'createCopyTradeIntent',
      viewer,
      '/api/v1/copy-trade-intents',
      { method: 'POST', body },
    );
  }

  async submitSocialAppeal(
    viewer: SocialViewer,
    body: SocialAppealRequest,
  ): Promise<SocialAppealResponse> {
    const result = await this.#write<SocialAppealResponse>(
      'submitSocialAppeal',
      viewer,
      '/api/v1/appeal',
      { method: 'POST', body },
    );
    if (typeof result?.ticketId !== 'string' || !result.ticketId.trim()) {
      throw new TypeError('Missing Social appeal ticket ID');
    }
    return result;
  }

  async createSocialOgImage(
    viewer: SocialViewer,
    body: SocialOgImageRequest,
  ): Promise<string> {
    const result = await this.#write<SocialOgImageResponse>(
      'createSocialOgImage',
      viewer,
      '/api/v1/og-images',
      { method: 'POST', body },
    );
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
      throw new SocialApiError('cancellation', false, Date.now());
    }
  }

  async #read<Result>(
    method: SocialRead,
    viewer: SocialViewer,
    input: object | undefined,
    path: string,
    options: {
      auth?: RequestOptions['auth'];
      absent?: { statuses: number[]; value: Result };
      validate?: (result: Result) => Result;
    } = {},
  ): Promise<Result> {
    this.#assertViewer(viewer, options.auth === 'none');
    const deadline = Date.now() + SOCIAL_REQUEST_TIMEOUT_MS;
    let attempts = 0;
    return this.fetchQuery({
      queryKey: socialQueryKey(method, viewer, ...(input ? [input] : [])),
      ...cachePolicy[socialReads[method]],
      queryFn: async ({ signal }): Promise<Result & Json> => {
        if (signal.aborted || Date.now() >= deadline) {
          throw new SocialApiError(
            signal.aborted ? 'cancellation' : 'timeout',
            false,
            deadline,
          );
        }
        try {
          const result = await this.#request<Result>(
            method,
            path,
            { signal, deadline, auth: options.auth },
            attempts++ > 0,
          );
          return (
            options.validate ? options.validate(result) : result
          ) as Result & Json;
        } catch (error) {
          if (
            error instanceof SocialHttpError &&
            options.absent?.statuses.includes(error.httpStatus)
          ) {
            return options.absent.value as Result & Json;
          }
          throw error;
        }
      },
    });
  }

  async #write<Result>(
    operation: Command,
    viewer: SocialViewer,
    path: string,
    options: Pick<RequestOptions, 'method' | 'body' | 'response'>,
  ): Promise<Result> {
    this.#assertViewer(viewer);
    const { signal } = this.#writes;
    const deadline = Date.now() + SOCIAL_REQUEST_TIMEOUT_MS;
    // A mutation key identifies the action, never a draft or other private body.
    const result = await this.executeMutation({
      mutationKey: [`${this.name}:${operation}`],
      mutationFn: async () =>
        this.#request<Result & Json>(operation, path, {
          ...options,
          deadline,
          signal,
        }),
    });
    return options.response === 'void' ? (undefined as Result) : result;
  }

  async #request<TResult>(
    operation: Method,
    path: string,
    options: RequestOptions,
    retry = false,
  ): Promise<TResult> {
    const { signal, auth = 'required', method = 'GET', body } = options;
    const start = Date.now();
    const { deadline } = options;
    const controller = new AbortController();
    const interrupted = createDeferredPromise<never>();
    let dispatched = false;
    let httpStatus: number | undefined;
    let outcome: SocialAttempt['outcome'] = 'success';

    // Token providers and response readers need not honor an AbortSignal.
    const stop = (): void => {
      interrupted.reject(
        new SocialApiError(
          signal.aborted ? 'cancellation' : 'timeout',
          dispatched,
          deadline,
        ),
      );
      controller.abort();
    };
    const timer = setTimeout(stop, deadline - start);
    signal.addEventListener('abort', stop);

    function checkBudget(): void {
      if (signal.aborted) {
        throw new SocialApiError('cancellation', dispatched, deadline);
      }
      if (controller.signal.aborted || Date.now() >= deadline) {
        throw new SocialApiError('timeout', dispatched, deadline);
      }
    }

    const send = async (): Promise<TResult> => {
      checkBudget();
      const headers: Record<string, string> = { Accept: 'application/json' };
      if (auth !== 'none') {
        let token: string | null | undefined;
        try {
          token = await this.messenger.call(
            'AuthenticationController:getBearerToken',
          );
        } catch {
          // Only explicitly optional endpoints can continue without a token.
        }
        // An auth lookup can settle after the race has already ended.
        checkBudget();
        if (token?.trim()) {
          headers.Authorization = `Bearer ${token}`;
        } else if (auth === 'required') {
          throw new SocialApiError('auth', false, deadline);
        }
      }

      const payload = JSON.stringify(body);
      if (payload !== undefined) {
        headers['Content-Type'] = 'application/json';
      }
      checkBudget();
      dispatched = true;
      const response = await this.#fetch(`${this.#baseUrl}${path}`, {
        method,
        headers,
        body: payload,
        signal: controller.signal,
        credentials: 'omit',
        redirect: 'error',
      });
      httpStatus = response.status;
      checkBudget();
      if (!response.ok) {
        throw new SocialHttpError(response.status, deadline);
      }
      if (options.response === 'void' || response.status === 204) {
        return null as TResult;
      }
      return response.json() as Promise<TResult>;
    };

    try {
      const result = await Promise.race([send(), interrupted.promise]);
      checkBudget();
      return result;
    } catch (error) {
      if (error instanceof SocialHttpError || error instanceof SocialApiError) {
        outcome = error.kind;
        throw error;
      }
      outcome = dispatched && httpStatus === undefined ? 'transport' : 'decode';
      throw new SocialApiError(outcome, dispatched, deadline);
    } finally {
      clearTimeout(timer);
      signal.removeEventListener('abort', stop);
      try {
        this.#onAttempt?.({
          operation,
          durationMs: Math.max(0, Date.now() - start),
          outcome,
          ...(httpStatus !== undefined && { httpStatus }),
          ...(retry && { retry: true }),
        });
      } catch {
        // Reporting must never change the result of a request.
      }
    }
  }
}
