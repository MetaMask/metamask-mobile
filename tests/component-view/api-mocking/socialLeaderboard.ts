import { DEFAULT_SOCIAL_AI_PREFERENCES } from '@metamask/notification-services-controller/notification-services';
import AppConstants from '#app/core/AppConstants';
import Engine from '#app/core/Engine';
import type {
  FeedItem,
  Position,
  TraderProfileResponse,
} from '#app/core/Social';
import {
  type FollowingResponse,
  type QuoteTokensResponse,
  type SwapCommentResponse,
  createBlockedContentResponse,
  createBlockedProfilesResponse,
  createClosedPositionsResponse,
  createFeedResponse,
  createFollowingResponse,
  createLeaderboardEntry,
  createLeaderboardResponse,
  createModerationStatusResponse,
  createPositionsResponse,
  createProfileSummary,
  createQuoteTokensResponse,
  createSupportedNetworksResponse,
  jsonResponse,
} from '#app/core/Social/testUtils';
import { stubFetchOrigin } from './fetchStub';
import './socialSession';

/** Display fields used by the ranking scenarios. */
export interface MockLeaderboardEntry {
  profileId: string;
  addresses: string[];
  rank: number;
  name: string;
  imageUrl?: string | null;
  roiPercent7d: number;
  roiPercent30d: number;
  pnl7d: number;
  pnl30d: number;
  winRate7d: number;
  winRate30d: number;
  pnlPerChain: Record<string, number>;
  followerCount: number;
}

/** The ROI ranking reverses the seven-day PnL ranking. */
export const mockLeaderboardTraders: MockLeaderboardEntry[] = [
  {
    profileId: 'trader-1',
    addresses: ['0x0000000000000000000000000000000000000001'],
    rank: 1,
    name: 'alpha.eth',
    imageUrl: 'https://example.com/avatar1.png',
    roiPercent7d: 43,
    roiPercent30d: 55,
    pnl7d: 963146.8,
    pnl30d: 1_200_000,
    winRate7d: 0.92,
    winRate30d: 0.88,
    pnlPerChain: { base: 500_000, ethereum: 463_146.8 },
    followerCount: 48_707,
  },
  {
    profileId: 'trader-2',
    addresses: ['0x0000000000000000000000000000000000000002'],
    rank: 2,
    name: 'beta.eth',
    imageUrl: 'https://example.com/avatar2.png',
    roiPercent7d: 359,
    roiPercent30d: 420,
    pnl7d: 474_751.45,
    pnl30d: 600_000,
    winRate7d: 0.61,
    winRate30d: 0.58,
    pnlPerChain: { base: 474_751.45 },
    followerCount: 21_999,
  },
  {
    profileId: 'trader-3',
    addresses: ['0x0000000000000000000000000000000000000003'],
    rank: 3,
    name: 'gamma.eth',
    imageUrl: 'https://example.com/avatar3.png',
    roiPercent7d: 617,
    roiPercent30d: 750,
    pnl7d: 374_735.16,
    pnl30d: 450_000,
    winRate7d: 0.48,
    winRate30d: 0.52,
    pnlPerChain: { hyperliquid: 374_735.16 },
    followerCount: 11_772,
  },
];

export const mockSpotTraders = mockLeaderboardTraders.slice(0, 2);
export const mockPerpsTraders = [mockLeaderboardTraders[2]];

export interface NotificationPrefsOptions {
  pushEnabled?: boolean;
  inAppEnabled?: boolean;
  mutedTraderProfileIds?: string[];
}

export interface LeaderboardApiMockOptions {
  spotTraders?: MockLeaderboardEntry[];
  perpsTraders?: MockLeaderboardEntry[];
  allTraders?: MockLeaderboardEntry[];
  notificationPrefs?: NotificationPrefsOptions;
  feedItems?: FeedItem[];
  tokenFeedItems?: FeedItem[];
  /** Non-retryable HTTP failures before the next manual refresh succeeds. */
  leaderboardFailuresBeforeSuccess?: number;
  feedFailuresBeforeSuccess?: number;
  followingFailuresBeforeSuccess?: number;
  traderProfileFailuresBeforeSuccess?: number;
  openPositions?: Position[];
  /** Reuse the last response once the sequence runs out. */
  openPositionsByFetch?: Position[][];
  following?: FollowingResponse['following'];
  traderProfile?: TraderProfileResponse | null;
  traderFeedItems?: FeedItem[];
  swapComment?: SwapCommentResponse;
  fetchFeedItemByCommentId?: () => Promise<FeedItem>;
  blockedProfileIds?: string[];
  blockedCommentIds?: string[];
  quoteTokens?: QuoteTokensResponse | Promise<QuoteTokensResponse>;
  /** Override individual requests, e.g. to hold a secondary read pending. */
  reply?: (request: SocialRequest) => Promise<Response> | undefined;
}

interface SocialRequest {
  method: string;
  url: string;
  body: unknown;
}

type SocialRequestSpy = jest.Mock<void, [SocialRequest]>;
let requestSpy: SocialRequestSpy | undefined;
let restoreFetch: (() => void) | undefined;
let restorePreferences: (() => void) | undefined;

/** Notification preferences still live in Authenticated User Storage. */
function mockPreferences(options: NotificationPrefsOptions = {}): () => void {
  let preferences: unknown = {
    socialAI: {
      ...DEFAULT_SOCIAL_AI_PREFERENCES,
      pushNotificationsEnabled: options.pushEnabled ?? true,
      inAppNotificationsEnabled: options.inAppEnabled ?? true,
      mutedTraderProfileIds: options.mutedTraderProfileIds ?? [],
    },
  };
  const call = getLeaderboardMessengerSpy();
  const previous = call.getMockImplementation();
  call.mockClear().mockImplementation((action, ...args) => {
    if (
      action === 'AuthenticatedUserStorageService:putNotificationPreferences'
    ) {
      preferences = args[0];
    } else if (
      action !== 'AuthenticatedUserStorageService:getNotificationPreferences'
    ) {
      return (
        previous &&
        Reflect.apply(previous, Engine.controllerMessenger, [action, ...args])
      );
    }
    return Promise.resolve(preferences);
  });
  return () => {
    if (previous) {
      call.mockClear().mockImplementation(previous);
    } else {
      // An initially empty mock must not retain the preferences handler.
      call.mockReset();
    }
  };
}

function feedPage(items: FeedItem[] = []): Response {
  return jsonResponse(
    createFeedResponse({
      items,
      pagination: { olderCursor: null, newerCursor: null },
    }),
  );
}

async function sharedPost(
  fetchPost: () => Promise<FeedItem>,
): Promise<Response> {
  try {
    return jsonResponse(await fetchPost());
  } catch (error) {
    // Keep the UI's manual retry scenario separate from transport retries.
    const status = (error as { httpStatus?: number } | null)?.httpStatus ?? 429;
    return jsonResponse({}, status);
  }
}

/** Install Social HTTP responses and observe decoded requests, never headers. */
export function setupLeaderboardApiMock(
  options: LeaderboardApiMockOptions = {},
): SocialRequestSpy {
  clearLeaderboardApiMock();
  restorePreferences = mockPreferences(options.notificationPrefs);
  const call = getLeaderboardMessengerSpy();
  const delegate = call.getMockImplementation();
  let followingFailures = options.followingFailuresBeforeSuccess ?? 0;
  call.mockImplementation((action, ...args) => {
    if (action === 'SocialService:fetchFollowing') {
      return followingFailures-- > 0
        ? Promise.reject(new Error('Following unavailable'))
        : Promise.resolve({ following: options.following ?? [] });
    }
    if (
      action === 'SocialController:followTrader' ||
      action === 'SocialController:unfollowTrader'
    ) {
      return Promise.resolve();
    }
    if (action === 'SocialService:createSwapComment' && options.swapComment) {
      return Promise.resolve(options.swapComment);
    }
    if (action === 'SocialService:fetchBlockedProfiles')
      return Promise.resolve({
        items:
          options.blockedProfileIds?.map((profileId) => ({
            profile: { profileId },
          })) ?? [],
        pagination: { nextCursor: null },
      });
    if (action === 'SocialService:fetchBlockedContent')
      return Promise.resolve({
        items:
          options.blockedCommentIds?.map((id) => ({ type: 'comment', id })) ??
          [],
        pagination: { nextCursor: null },
      });
    if (action === 'SocialService:block') return Promise.resolve();
    return delegate?.(action, ...args);
  });
  const observe = jest.fn<void, [SocialRequest]>();
  requestSpy = observe;
  const {
    spotTraders = mockSpotTraders,
    perpsTraders = mockPerpsTraders,
    allTraders = mockLeaderboardTraders,
    openPositionsByFetch = [],
    blockedProfileIds = [],
    blockedCommentIds = [],
  } = options;
  let leaderboardFailures = options.leaderboardFailuresBeforeSuccess ?? 0;
  let feedFailures = options.feedFailuresBeforeSuccess ?? 0;
  let profileFailures = options.traderProfileFailuresBeforeSuccess ?? 0;
  let openPositionReads = 0;
  const follows = new Map(
    options.following?.map((row) => [row.profileId, row]),
  );

  const respond = ({
    method,
    url,
    body,
  }: SocialRequest): Response | Promise<Response> | undefined => {
    const { pathname, searchParams } = new URL(url);
    switch (`${method} ${pathname}`) {
      case 'GET /api/v1/leaderboard': {
        if (leaderboardFailures-- > 0) return jsonResponse({}, 429);
        const chains = searchParams.getAll('chains');
        let traders = spotTraders;
        if (chains.includes('hyperliquid')) {
          traders = chains.length === 1 ? perpsTraders : allTraders;
        }
        return jsonResponse(
          createLeaderboardResponse({
            traders: traders.map(createLeaderboardEntry),
          }),
        );
      }
      case 'GET /api/v1/feed':
        return feedFailures-- > 0
          ? jsonResponse({}, 429)
          : feedPage(options.feedItems);
      case 'GET /api/v1/users/me/following':
        if (followingFailures-- > 0) return jsonResponse({}, 429);
        return jsonResponse(
          createFollowingResponse({ following: [...follows.values()] }),
        );
      case 'PUT /api/v1/users/me/follows': {
        const followed = (body as { targets: string[] }).targets.map(
          (profileId) => {
            const trader = allTraders.find(
              (row) => row.profileId === profileId,
            );
            return createProfileSummary({
              profileId,
              name: trader?.name ?? profileId,
              imageUrl: trader?.imageUrl,
            });
          },
        );
        followed.forEach((row) => follows.set(row.profileId, row));
        return jsonResponse({ followed });
      }
      case 'DELETE /api/v1/users/me/follows': {
        const targets = searchParams.getAll('targets');
        const unfollowed = targets.map(
          (profileId) =>
            follows.get(profileId) ?? createProfileSummary({ profileId }),
        );
        targets.forEach((profileId) => follows.delete(profileId));
        return jsonResponse({ unfollowed });
      }
      case 'GET /api/v1/moderation/status':
        return jsonResponse(createModerationStatusResponse());
      case 'GET /api/v1/moderation/blocks/profiles':
        return jsonResponse(
          createBlockedProfilesResponse({
            items: blockedProfileIds.map((profileId) => ({
              ...createBlockedProfilesResponse().items[0],
              profile: createProfileSummary({ profileId }),
            })),
          }),
        );
      case 'GET /api/v1/moderation/blocks/content':
        return jsonResponse(
          createBlockedContentResponse({
            items: blockedCommentIds.map((id) => ({
              ...createBlockedContentResponse().items[0],
              id,
            })),
          }),
        );
      case 'PUT /api/v1/moderation/block':
      case 'POST /api/v1/notifications/preferences/cache-refresh':
        return jsonResponse(undefined, 204);
      case 'POST /api/v1/swap-comments':
        return options.swapComment
          ? jsonResponse(options.swapComment, 201)
          : jsonResponse({}, 400);
      case 'GET /api/v1/tokens/quote-tokens':
        return Promise.resolve(options.quoteTokens).then((tokens) =>
          jsonResponse(
            tokens ??
              createQuoteTokensResponse({ natives: [], stablecoins: [] }),
          ),
        );
      case 'GET /api/v1/supportedNetworks':
        return jsonResponse(
          createSupportedNetworksResponse({ fullSupport: [] }),
        );
    }

    if (method === 'GET') {
      if (/^\/api\/v1\/traders\/position\/[^/]+$/u.test(pathname)) {
        const id = decodeURIComponent(pathname.split('/').pop() ?? '');
        const position = options.openPositions?.find(
          (row) => row.positionId === id,
        );
        return position ? jsonResponse(position) : jsonResponse({}, 404);
      }
      if (
        /^\/api\/v1\/feed\/items\/by-comment\/[^/]+$/u.test(pathname) &&
        options.fetchFeedItemByCommentId
      ) {
        return sharedPost(options.fetchFeedItemByCommentId);
      }
      if (/^\/api\/v1\/traders\/[^/]+\/profile$/u.test(pathname)) {
        if (profileFailures-- > 0) return jsonResponse({}, 429);
        return options.traderProfile
          ? jsonResponse(options.traderProfile)
          : jsonResponse({}, 404);
      }
      if (/^\/api\/v1\/traders\/[^/]+\/feed$/u.test(pathname)) {
        return feedPage(options.traderFeedItems);
      }
      if (/^\/api\/v1\/tokens\/[^/]+\/[^/]+\/feed$/u.test(pathname)) {
        return feedPage(options.tokenFeedItems);
      }
      if (/^\/api\/v2\/traders\/[^/]+\/positions\/open$/u.test(pathname)) {
        const index = Math.min(
          openPositionReads++,
          openPositionsByFetch.length - 1,
        );
        const positions =
          openPositionsByFetch[index] ?? options.openPositions ?? [];
        return jsonResponse(createPositionsResponse({ positions }));
      }
      if (/^\/api\/v1\/traders\/[^/]+\/positions\/closed$/u.test(pathname)) {
        return jsonResponse(createClosedPositionsResponse({ positions: [] }));
      }
    }
    // Leave unrelated requests to the other feature mocks and the CV network guard.
    return undefined;
  };

  restoreFetch = stubFetchOrigin(
    AppConstants.SOCIAL_API_URL,
    ({ method, url, body }): Promise<Response> | undefined => {
      const request = {
        method,
        url,
        body: typeof body === 'string' ? (JSON.parse(body) as unknown) : body,
      };
      observe(request);
      const response = options.reply?.(request) ?? respond(request);
      return response && Promise.resolve(response);
    },
  );
  return observe;
}

export function clearLeaderboardApiMock(): void {
  restoreFetch?.();
  restoreFetch = undefined;
  requestSpy = undefined;
  restorePreferences?.();
  restorePreferences = undefined;
}

export function getSocialRequestSpy(): SocialRequestSpy {
  if (!requestSpy) throw new Error('Call setupLeaderboardApiMock first');
  return requestSpy;
}

/** The shared messenger used by preference and remaining controller calls. */
export function getLeaderboardMessengerSpy(): jest.Mock<
  unknown,
  [string, ...unknown[]]
> {
  // The test messenger is a jest.fn; its real action union does not describe
  // the fallback implementation that delegates unrelated requests.
  const messenger = Engine.controllerMessenger as unknown as {
    call: jest.Mock<unknown, [string, ...unknown[]]>;
  };
  return messenger.call;
}
