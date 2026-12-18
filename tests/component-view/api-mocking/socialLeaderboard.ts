/**
 * Social Leaderboard API mock for component view tests.
 *
 * Intercepts Engine.controllerMessenger.call for:
 * - SocialService:fetchLeaderboard (the useTopTraders React Query source)
 * - AuthenticatedUserStorageService:getNotificationPreferences (useNotificationPreferences)
 * - SocialService:fetchFeedItemByCommentId (Post page), opt-in via options
 * - SocialService:fetchBlockedProfiles, fetchBlockedContent, opt-in via options
 * - SocialService:block (moderation), always resolved
 *
 * Uses the same spy/restore pattern as api-mocking/watchlist.ts.
 */

import type {
  FeedItem as CoreFeedItem,
  Position as SocialPosition,
  SwapCommentResponse,
  FollowingResponse,
  TraderProfileResponse,
} from '@metamask/social-controllers';
import Engine from '../../../app/core/Engine';
import { DEFAULT_SOCIAL_AI_PREFERENCES } from '@metamask/notification-services-controller/notification-services';
import AppConstants from '#app/core/AppConstants';
import {
  createClosedPositionsResponse,
  createLeaderboardEntry,
  createLeaderboardResponse,
  createPositionsResponse,
  createSupportedNetworksResponse,
  jsonResponse,
} from '#app/core/Social/testUtils';
import { stubFetchOrigin } from './fetchStub';
import './socialSession';

// ---------------------------------------------------------------------------
// Fixture data
// ---------------------------------------------------------------------------

/**
 * Raw API response shape for a single leaderboard entry
 * (matches the LeaderboardResponse.traders[] element from @metamask/social-controllers).
 */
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

/**
 * Three fixture traders that exercise all rendering paths:
 * - trader-1 / alpha.eth: spot chains (base, ethereum) – gold podium medal
 * - trader-2 / beta.eth: spot chain (base) – silver podium medal
 * - trader-3 / gamma.eth: hyperliquid (perps-only) – bronze podium medal
 *
 * Metric ordering:
 * PnL 7d: alpha > beta > gamma (default sort)
 * ROI 7d: gamma > beta > alpha (ROI sort flips order)
 * Win rate 7d: alpha > beta > gamma
 */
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

/** Spot-only fixture subset (used when querying tokens tab). */
export const mockSpotTraders = mockLeaderboardTraders.slice(0, 2);

/** Perps-only fixture subset (used when querying perps tab). */
export const mockPerpsTraders = [mockLeaderboardTraders[2]];

// ---------------------------------------------------------------------------
// Notification preferences helpers
// ---------------------------------------------------------------------------

export interface NotificationPrefsOptions {
  /** Whether push notifications channel is on. Default: true. */
  pushEnabled?: boolean;
  /** Whether in-app notifications channel is on. Default: true. */
  inAppEnabled?: boolean;
  /** Trader IDs that are muted. Default: []. */
  mutedTraderProfileIds?: string[];
}

function buildNotificationPrefsResponse(opts: NotificationPrefsOptions = {}) {
  const {
    pushEnabled = true,
    inAppEnabled = true,
    mutedTraderProfileIds = [],
  } = opts;

  return {
    socialAI: {
      ...DEFAULT_SOCIAL_AI_PREFERENCES,
      pushNotificationsEnabled: pushEnabled,
      inAppNotificationsEnabled: inAppEnabled,
      mutedTraderProfileIds,
    },
  };
}

// ---------------------------------------------------------------------------
// Spy lifecycle
// ---------------------------------------------------------------------------

let messengerSpy: jest.SpyInstance | undefined;
const requests = jest.fn<void, [{ method: string; url: string }]>();
export const getSocialRequestSpy = (): typeof requests => requests;
let restoreFetch: (() => void) | undefined;

/**
 * Options to configure the leaderboard API mock.
 * All overrides are optional; sane defaults cover the happy-path.
 */
export interface LeaderboardApiMockOptions {
  /** Custom trader set to return for the tokens tab (spot-only chains). */
  spotTraders?: MockLeaderboardEntry[];
  /** Custom trader set to return for the perps tab (hyperliquid). */
  perpsTraders?: MockLeaderboardEntry[];
  /** Custom trader set to return when all chains are requested. */
  allTraders?: MockLeaderboardEntry[];
  /** Override notification preferences returned by the AUS GET action. */
  notificationPrefs?: NotificationPrefsOptions;
  /** Items returned by `SocialService:fetchFeed`. Default: none. */
  feedItems?: CoreFeedItem[];
  /** Items returned by `SocialService:fetchTokenFeed` (token and perp-market feeds). Default: none. */
  tokenFeedItems?: CoreFeedItem[];
  /**
   * Number of `SocialService:fetchLeaderboard` calls that reject with
   * `LEADERBOARD_FETCH_ERROR_MESSAGE` before the fixture traders are served.
   * Default: 0 (every fetch succeeds).
   */
  leaderboardFailuresBeforeSuccess?: number;
  /**
   * Number of `SocialService:fetchFeed` calls that reject with
   * `FEED_FETCH_ERROR_MESSAGE` before `feedItems` is served.
   * Default: 0 (every fetch succeeds).
   */
  feedFailuresBeforeSuccess?: number;
  /**
   * Number of `SocialService:fetchFollowing` calls that reject with
   * `FOLLOWING_FETCH_ERROR_MESSAGE` before `following` is served.
   * Default: 0 (every fetch succeeds).
   */
  followingFailuresBeforeSuccess?: number;
  /**
   * Number of `SocialService:fetchTraderProfile` calls that reject with
   * `TRADER_PROFILE_FETCH_ERROR_MESSAGE` before `traderProfile` is served.
   * Default: 0 (every fetch succeeds).
   */
  traderProfileFailuresBeforeSuccess?: number;
  openPositions?: SocialPosition[];
  /**
   * Open-position responses in fetch order. The last list is reused after the
   * sequence ends. When set, it replaces `openPositions`.
   */
  openPositionsByFetch?: SocialPosition[][];
  /** Profiles returned by `fetchFollowing`. Omit to leave unintercepted. */
  following?: FollowingResponse['following'];
  /** Response from `fetchTraderProfile`; null means no trader data. */
  traderProfile?: TraderProfileResponse | null;
  /** Items returned by `fetchTraderFeed`. Omit to leave unintercepted. */
  traderFeedItems?: CoreFeedItem[];
  swapComment?: SwapCommentResponse;
  /**
   * Resolves `SocialService:fetchFeedItemByCommentId` (the shared Post page).
   * A function so a test can reject, never resolve, or count calls.
   * Omit to leave unintercepted.
   */
  fetchFeedItemByCommentId?: () => Promise<CoreFeedItem>;
  /** Profile IDs returned by `SocialService:fetchBlockedProfiles`. Omit to leave unintercepted. */
  blockedProfileIds?: string[];
  /** Comment IDs returned by `SocialService:fetchBlockedContent`. Omit to leave unintercepted. */
  blockedCommentIds?: string[];
}

const PERP_CHAIN = 'hyperliquid';

export const LEADERBOARD_FETCH_ERROR_MESSAGE = 'Leaderboard unavailable';
export const FEED_FETCH_ERROR_MESSAGE = 'Feed unavailable';
export const FOLLOWING_FETCH_ERROR_MESSAGE = 'Following unavailable';
export const TRADER_PROFILE_FETCH_ERROR_MESSAGE = 'Trader profile unavailable';

/**
 * Spies on Engine.controllerMessenger.call to intercept Social Leaderboard
 * messenger actions. Call this in `beforeEach`; call `clearLeaderboardApiMock`
 * in `afterEach`.
 *
 * Returns the spy so tests can inspect individual calls.
 */
export function setupLeaderboardApiMock(
  options: LeaderboardApiMockOptions = {},
): jest.SpyInstance {
  const {
    spotTraders = mockSpotTraders,
    perpsTraders = mockPerpsTraders,
    allTraders = mockLeaderboardTraders,
    notificationPrefs = {},
    feedItems = [],
    tokenFeedItems = [],
    leaderboardFailuresBeforeSuccess = 0,
    feedFailuresBeforeSuccess = 0,
    followingFailuresBeforeSuccess = 0,
    traderProfileFailuresBeforeSuccess = 0,
    openPositions,
    openPositionsByFetch,
    following,
    traderProfile,
    traderFeedItems,
    swapComment,
    fetchFeedItemByCommentId,
    blockedProfileIds,
    blockedCommentIds,
  } = options;

  let prefsResponse = buildNotificationPrefsResponse(notificationPrefs);
  let remainingLeaderboardFailures = leaderboardFailuresBeforeSuccess;
  let remainingFeedFailures = feedFailuresBeforeSuccess;
  let remainingFollowingFailures = followingFailuresBeforeSuccess;
  let remainingTraderProfileFailures = traderProfileFailuresBeforeSuccess;
  let openPositionFetchCount = 0;

  const originalCall = Engine.controllerMessenger.call.bind(
    Engine.controllerMessenger,
  );

  clearLeaderboardApiMock();

  // Serve both transports while feature branches migrate independently.
  requests.mockClear();
  restoreFetch = stubFetchOrigin(
    AppConstants.SOCIAL_API_URL,
    ({ method, url }): Promise<Response> | undefined => {
      requests({ method, url });
      const { pathname, searchParams } = new URL(url);
      if (pathname === '/api/v1/supportedNetworks') {
        return Promise.resolve(
          jsonResponse(createSupportedNetworksResponse({ fullSupport: [] })),
        );
      }
      if (pathname === '/api/v1/leaderboard') {
        if (remainingLeaderboardFailures-- > 0) {
          return Promise.resolve(jsonResponse({}, 429));
        }
        const chains = searchParams.getAll('chains');
        let traders = spotTraders;
        if (chains.includes(PERP_CHAIN)) {
          traders = chains.length === 1 ? perpsTraders : allTraders;
        }
        return Promise.resolve(
          jsonResponse(
            createLeaderboardResponse({
              traders: traders.map(createLeaderboardEntry),
            }),
          ),
        );
      }
      if (pathname.endsWith('/positions/open')) {
        const index = Math.min(
          openPositionFetchCount++,
          (openPositionsByFetch?.length ?? 0) - 1,
        );
        const positions = openPositionsByFetch?.[index] ?? openPositions ?? [];
        return Promise.resolve(
          jsonResponse({ ...createPositionsResponse(), positions }),
        );
      }
      if (pathname.endsWith('/positions/closed')) {
        return Promise.resolve(
          jsonResponse(createClosedPositionsResponse({ positions: [] })),
        );
      }
      if (pathname.endsWith('/profile')) {
        return Promise.resolve(
          remainingTraderProfileFailures-- > 0
            ? jsonResponse({}, 429)
            : jsonResponse(traderProfile ?? {}, traderProfile ? 200 : 404),
        );
      }
      return undefined;
    },
  );

  // The CV Engine mock's `controllerMessenger.call` is already a `jest.fn`, so
  // `spyOn` returns that shared mock rather than a fresh spy. A previous
  // test's tree can still call it after that test's `mockRestore` (for example
  // an idle tab prefetch firing before unmount), so drop that history here or
  // call assertions in this test read the other test's requests.
  messengerSpy = jest
    .spyOn(Engine.controllerMessenger, 'call')
    .mockClear()
    .mockImplementation((...messengerArgs: [string, ...unknown[]]) => {
      const [action, fetchOpts] = messengerArgs as [
        string,
        { chains?: string[] } | undefined,
        ...unknown[],
      ];

      if (action === 'SocialService:fetchFollowing') {
        if (remainingFollowingFailures > 0) {
          remainingFollowingFailures -= 1;
          return Promise.reject(
            new Error(FOLLOWING_FETCH_ERROR_MESSAGE),
          ) as ReturnType<typeof Engine.controllerMessenger.call>;
        }
        if (following !== undefined) {
          return Promise.resolve({ following }) as ReturnType<
            typeof Engine.controllerMessenger.call
          >;
        }
      }
      if (action === 'SocialService:fetchTraderProfile') {
        if (remainingTraderProfileFailures > 0) {
          remainingTraderProfileFailures -= 1;
          return Promise.reject(
            new Error(TRADER_PROFILE_FETCH_ERROR_MESSAGE),
          ) as ReturnType<typeof Engine.controllerMessenger.call>;
        }
        if (traderProfile !== undefined) {
          return Promise.resolve(traderProfile) as ReturnType<
            typeof Engine.controllerMessenger.call
          >;
        }
      }
      if (
        traderFeedItems !== undefined &&
        action === 'SocialService:fetchTraderFeed'
      ) {
        return Promise.resolve({ items: traderFeedItems }) as ReturnType<
          typeof Engine.controllerMessenger.call
        >;
      }

      if (action === 'SocialService:fetchFeed') {
        if (remainingFeedFailures > 0) {
          remainingFeedFailures -= 1;
          return Promise.reject(
            new Error(FEED_FETCH_ERROR_MESSAGE),
          ) as ReturnType<typeof Engine.controllerMessenger.call>;
        }
        return Promise.resolve({
          items: feedItems,
        }) as ReturnType<typeof Engine.controllerMessenger.call>;
      }

      if (action === 'SocialService:fetchTokenFeed') {
        return Promise.resolve({
          items: tokenFeedItems,
        }) as ReturnType<typeof Engine.controllerMessenger.call>;
      }

      if (
        (openPositions !== undefined || openPositionsByFetch !== undefined) &&
        (action === 'SocialService:fetchOpenPositions' ||
          action === 'SocialService:fetchClosedPositions')
      ) {
        let positions: SocialPosition[] = [];
        if (action === 'SocialService:fetchOpenPositions') {
          if (openPositionsByFetch && openPositionsByFetch.length > 0) {
            const index = Math.min(
              openPositionFetchCount,
              openPositionsByFetch.length - 1,
            );
            openPositionFetchCount += 1;
            positions = openPositionsByFetch[index] ?? [];
          } else {
            positions = openPositions ?? [];
          }
        }
        return Promise.resolve({
          positions,
          pagination: { hasMore: false },
        }) as ReturnType<typeof Engine.controllerMessenger.call>;
      }

      if (
        swapComment !== undefined &&
        action === 'SocialService:createSwapComment'
      ) {
        return Promise.resolve(swapComment) as ReturnType<
          typeof Engine.controllerMessenger.call
        >;
      }

      if (action === 'SocialService:fetchLeaderboard') {
        if (remainingLeaderboardFailures > 0) {
          remainingLeaderboardFailures -= 1;
          return Promise.reject(
            new Error(LEADERBOARD_FETCH_ERROR_MESSAGE),
          ) as ReturnType<typeof Engine.controllerMessenger.call>;
        }
        const chains = fetchOpts?.chains ?? [];
        const isPerpsOnly = chains.length === 1 && chains[0] === PERP_CHAIN;
        const isMixedWithPerps =
          chains.includes(PERP_CHAIN) && chains.length > 1;

        let traders: MockLeaderboardEntry[];
        if (isPerpsOnly) {
          traders = perpsTraders;
        } else if (isMixedWithPerps) {
          traders = allTraders;
        } else {
          traders = spotTraders;
        }

        return Promise.resolve({ traders }) as ReturnType<
          typeof Engine.controllerMessenger.call
        >;
      }

      if (
        action === 'AuthenticatedUserStorageService:getNotificationPreferences'
      ) {
        return Promise.resolve(prefsResponse) as ReturnType<
          typeof Engine.controllerMessenger.call
        >;
      }

      if (
        action === 'AuthenticatedUserStorageService:putNotificationPreferences'
      ) {
        const nextPreferences = messengerArgs[1];
        if (nextPreferences && typeof nextPreferences === 'object') {
          prefsResponse = nextPreferences as typeof prefsResponse;
        }
        return Promise.resolve(prefsResponse) as ReturnType<
          typeof Engine.controllerMessenger.call
        >;
      }

      // Resolve follow writes here. Falling through re-enters this spy and
      // overflows, which the UI treats as a failed follow and rolls back.
      if (
        action === 'SocialController:followTrader' ||
        action === 'SocialController:unfollowTrader'
      ) {
        return Promise.resolve(undefined) as ReturnType<
          typeof Engine.controllerMessenger.call
        >;
      }

      // Moderation writes resolve here so a hide or block in a view test never
      // reaches the real controller, which would roll the optimistic state back.
      if (action === 'SocialService:block') {
        return Promise.resolve(undefined) as ReturnType<
          typeof Engine.controllerMessenger.call
        >;
      }

      if (
        action === 'SocialService:fetchFeedItemByCommentId' &&
        fetchFeedItemByCommentId !== undefined
      ) {
        return fetchFeedItemByCommentId();
      }

      if (
        action === 'SocialService:fetchBlockedProfiles' &&
        blockedProfileIds !== undefined
      ) {
        return Promise.resolve({
          items: blockedProfileIds.map((profileId) => ({
            profile: { profileId },
          })),
          cursor: null,
        }) as ReturnType<typeof Engine.controllerMessenger.call>;
      }

      if (
        action === 'SocialService:fetchBlockedContent' &&
        blockedCommentIds !== undefined
      ) {
        return Promise.resolve({
          items: blockedCommentIds.map((id) => ({ type: 'comment', id })),
          cursor: null,
        }) as ReturnType<typeof Engine.controllerMessenger.call>;
      }

      return Reflect.apply(
        originalCall,
        Engine.controllerMessenger,
        messengerArgs as Parameters<typeof Engine.controllerMessenger.call>,
      ) as ReturnType<typeof Engine.controllerMessenger.call>;
    });

  return messengerSpy;
}

/**
 * Restores the Engine.controllerMessenger.call spy installed by
 * `setupLeaderboardApiMock`. Call in `afterEach`.
 */
export function clearLeaderboardApiMock(): void {
  restoreFetch?.();
  restoreFetch = undefined;
  if (messengerSpy) {
    messengerSpy.mockRestore();
    messengerSpy = undefined;
  }
}

/**
 * Returns the active messenger spy (or throws if not set up).
 * Useful for asserting specific calls inside a test.
 */
export function getLeaderboardMessengerSpy(): jest.SpyInstance {
  if (!messengerSpy) {
    throw new Error(
      'getLeaderboardMessengerSpy: call setupLeaderboardApiMock first',
    );
  }
  return messengerSpy;
}
