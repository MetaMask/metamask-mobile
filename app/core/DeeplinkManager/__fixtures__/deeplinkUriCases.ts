/**
 * Shared URI fixtures for the deeplink resolve-mode contract suite.
 *
 * Every resolve-capable action must have at least one row here; the unit
 * contract suite fails when a resolve handler has no fixture coverage.
 * Expectations are authored from the contract, never by calling the parser or
 * handlers.
 *
 * Consumer: `utils/parseDeeplink.routes.test.ts`
 *
 * Maintenance policy: docs/readme/deeplinking.md ("Deeplink regression
 * coverage").
 */
import Routes from '../../../constants/navigation/Routes';

export type DeeplinkFixtureState =
  /** Unlocked existing account, mainnet, returning Perps user (Pro off), Predict redesign off, Rewards-tab layout. */
  | 'baseline'
  /** Baseline, but the Perps user has not completed the first-time flow. */
  | 'perps-first-time'
  /** Baseline with the Perps Pro flag enabled and the controller still in Lite mode. */
  | 'perps-pro'
  /** Baseline with the Perps Pro flag enabled and the controller already in Pro mode. */
  | 'perps-pro-active'
  /** Baseline with Predict rollout restricted to the Kalshi venue. */
  | 'predict-kalshi'
  /** Baseline with a stale referral code and pending Rewards deeplink already stored. */
  | 'rewards-stale'
  /** Baseline with a dirty Bridge session already stored. */
  | 'swap-session-seeded';

export type DeeplinkScheme = 'https' | 'metamask' | 'dapp';

/** Entry-surface origins passed to the parser (never user-controlled). */
export const ORIGIN_EXTERNAL_DEEPLINK = 'deeplink';
export const ORIGIN_CAROUSEL = 'carousel';

export interface ExpectedTarget {
  type: 'home-tab' | 'main-stack';
  routeName: string;
  /** Exact params, excluding the keys listed in `volatile`. */
  params?: Record<string, unknown>;
  backTab?: string;
}

/** A value asserted by type only (timestamps, trace ids). Path is dot-notation from `params`. */
export interface VolatileParam {
  path: string;
  type: 'number' | 'string';
}

export interface DeeplinkExpectation {
  /** Independently authored intent target the resolve-mode contract must produce. */
  target: ExpectedTarget;
  /** Volatile paths relative to `target.params`. */
  volatile?: VolatileParam[];
  /** Whether the intent carries a `prepare()` side effect (state seeding before navigation). */
  hasPrepare: boolean;
}

export interface DeeplinkUriCase {
  id: string;
  /** Action under test (first path segment, or the dapp:// protocol). */
  action: string;
  scheme: DeeplinkScheme;
  url: string;
  state: DeeplinkFixtureState;
  origin: string;
  expected: DeeplinkExpectation;
  /** Deterministic external data the case needs (HTTP metadata, Engine chains). */
  boundary?: 'swap-source-token';
}

const HTTPS_BASE = 'https://link.metamask.io/';
const METAMASK_BASE = 'metamask://';

const EXPLORE_TAB = Routes.TRENDING_VIEW;

interface PathSpec {
  id: string;
  action: string;
  boundary?: DeeplinkUriCase['boundary'];
  /** Suffix appended to the https host and the metamask:// scheme. */
  path: string;
  state?: DeeplinkFixtureState;
  origin?: string;
  expected: DeeplinkExpectation;
}

/** Duplicate a logical case across https and metamask://. */
export const toCases = (spec: PathSpec): DeeplinkUriCase[] => [
  {
    id: `${spec.id} (https)`,
    action: spec.action,
    scheme: 'https',
    url: `${HTTPS_BASE}${spec.path}`,
    state: spec.state ?? 'baseline',
    origin: spec.origin ?? ORIGIN_EXTERNAL_DEEPLINK,
    expected: spec.expected,
    boundary: spec.boundary,
  },
  {
    id: `${spec.id} (metamask)`,
    action: spec.action,
    scheme: 'metamask',
    url: `${METAMASK_BASE}${spec.path}`,
    state: spec.state ?? 'baseline',
    origin: spec.origin ?? ORIGIN_EXTERNAL_DEEPLINK,
    expected: spec.expected,
    boundary: spec.boundary,
  },
];

export const mainStackIntent = (
  target: Omit<ExpectedTarget, 'type'>,
  volatile?: VolatileParam[],
  hasPrepare = false,
): DeeplinkExpectation => ({
  target: { type: 'main-stack', ...target },
  volatile,
  hasPrepare,
});

export const homeTabIntent = (
  target: Omit<ExpectedTarget, 'type'>,
  volatile?: VolatileParam[],
  hasPrepare = false,
): DeeplinkExpectation => ({
  target: { type: 'home-tab', ...target },
  volatile,
  hasPrepare,
});

const DAPP_URL = 'https://example.org/path?value=hello%20world';
const DAPP_PARAMS = { newTabUrl: DAPP_URL, linkType: 'external-link' };

const dappExpectation = mainStackIntent(
  {
    routeName: Routes.BROWSER.HOME,
    params: DAPP_PARAMS,
  },
  [{ path: 'timestamp', type: 'number' }],
);

const rewardsExpectation = mainStackIntent(
  { routeName: Routes.REWARDS_VIEW },
  undefined,
  true,
);

const PERPS_HOME_TARGET = {
  routeName: Routes.PERPS.ROOT,
  params: {
    screen: Routes.PERPS.PERPS_HOME,
    params: { source: 'deeplink' },
  },
};

const PERPS_PRO_HOME_TARGET = {
  routeName: Routes.PERPS.ROOT,
  params: {
    screen: Routes.PERPS.MARKET_DETAILS,
    params: {
      source: 'deeplink',
      market: { symbol: 'BTC' },
    },
  },
};

const ETH_MARKET = {
  symbol: 'ETH',
  name: 'ETH',
  price: '0',
  change24h: '0',
  change24hPercent: '0',
  volume24h: '0',
  volume: '0',
  fundingRate: 0,
  openInterest: '0',
  maxLeverage: '100',
  logoUrl: '',
  nextFundingTime: 0,
  fundingIntervalHours: 8,
};

const TSLA_MARKET = {
  ...ETH_MARKET,
  symbol: 'xyz:TSLA',
  name: 'TSLA',
  marketSource: 'xyz',
};

const SWAP_BASE_PARAMS = {
  sourcePage: 'deeplink',
  bridgeViewMode: 'Unified',
  location: 'Main View',
  initialTab: 'market',
};

const SWAP_TOKEN_ASSET =
  'eip155:1/erc20:0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48';

const PREDICT_NOT_FOUND_TARGET = {
  routeName: Routes.PREDICT.MODALS.ROOT,
  params: { screen: Routes.PREDICT.MODALS.MARKET_UNAVAILABLE },
};

/**
 * One or more rows per resolve-capable action plus state, scheme, fallback,
 * and rejection variants.
 */
export const DEEPLINK_URI_CASES: readonly DeeplinkUriCase[] = [
  // home-tab + main-stack + volatile params + https/metamask pair + dapp://
  ...toCases({
    id: 'dapp with path and encoded query',
    action: 'dapp',
    path: 'dapp/example.org/path?value=hello%20world',
    expected: dappExpectation,
  }),
  {
    id: 'dapp protocol (dapp)',
    action: 'dapp',
    scheme: 'dapp',
    url: 'dapp://example.org/path?value=hello%20world',
    state: 'baseline',
    origin: ORIGIN_EXTERNAL_DEEPLINK,
    expected: dappExpectation,
  },

  // main-stack target + prepare presence; rewards ignores untrusted params
  ...toCases({
    id: 'rewards with referral and page',
    action: 'rewards',
    path: 'rewards?referral=TESTCODE&page=benefits',
    expected: rewardsExpectation,
  }),
  {
    id: 'rewards with stale pending deeplink (https)',
    action: 'rewards',
    scheme: 'https',
    url: `${HTTPS_BASE}rewards?page=campaigns&campaign=ondo`,
    state: 'rewards-stale',
    origin: ORIGIN_EXTERNAL_DEEPLINK,
    expected: rewardsExpectation,
  },

  // Perps: home, default tab, first-time, asset, Pro request/active, fallback
  ...toCases({
    id: 'perps screen=home',
    action: 'perps',
    path: 'perps?screen=home',
    expected: mainStackIntent(PERPS_HOME_TARGET),
  }),
  {
    id: 'perps defaults to Wallet Perps tab (https)',
    action: 'perps',
    scheme: 'https',
    url: `${HTTPS_BASE}perps`,
    state: 'baseline',
    origin: ORIGIN_EXTERNAL_DEEPLINK,
    expected: homeTabIntent({
      routeName: Routes.WALLET.HOME,
      params: { initialTab: 'perps', shouldSelectPerpsTab: true },
    }),
  },
  {
    id: 'perps first-time user always lands on tutorial (https)',
    action: 'perps',
    scheme: 'https',
    url: `${HTTPS_BASE}perps?screen=asset&symbol=ETH`,
    state: 'perps-first-time',
    origin: ORIGIN_EXTERNAL_DEEPLINK,
    expected: mainStackIntent({
      routeName: Routes.PERPS.TUTORIAL,
      params: { isFromDeeplink: true },
    }),
  },
  {
    id: 'perps asset HIP-3 symbol (https)',
    action: 'perps',
    scheme: 'https',
    url: `${HTTPS_BASE}perps?screen=asset&symbol=xyz:TSLA`,
    state: 'baseline',
    origin: ORIGIN_EXTERNAL_DEEPLINK,
    expected: mainStackIntent({
      routeName: Routes.PERPS.ROOT,
      params: {
        screen: Routes.PERPS.MARKET_DETAILS,
        params: { source: 'deeplink', market: TSLA_MARKET },
      },
    }),
  },
  {
    id: 'perps home mode=pro persists Pro and opens default market (https)',
    action: 'perps',
    scheme: 'https',
    url: `${HTTPS_BASE}perps?screen=home&mode=pro`,
    state: 'perps-pro',
    origin: ORIGIN_EXTERNAL_DEEPLINK,
    expected: mainStackIntent(PERPS_PRO_HOME_TARGET, undefined, true),
  },
  {
    id: 'perps home with Pro mode already active (https)',
    action: 'perps',
    scheme: 'https',
    url: `${HTTPS_BASE}perps?screen=home`,
    state: 'perps-pro-active',
    origin: ORIGIN_EXTERNAL_DEEPLINK,
    expected: mainStackIntent(PERPS_PRO_HOME_TARGET),
  },
  {
    id: 'perps-markets screen=market-list filter (https)',
    action: 'perps-markets',
    scheme: 'https',
    url: `${HTTPS_BASE}perps-markets?screen=market-list&tab=stocks`,
    state: 'baseline',
    origin: ORIGIN_EXTERNAL_DEEPLINK,
    expected: mainStackIntent({
      routeName: Routes.PERPS.ROOT,
      params: {
        screen: Routes.PERPS.MARKET_LIST,
        params: { source: 'deeplink', defaultMarketTypeFilter: 'stock' },
      },
    }),
  },
  {
    id: 'perps-asset mode=pro opens requested market (https)',
    action: 'perps-asset',
    scheme: 'https',
    url: `${HTTPS_BASE}perps-asset?symbol=ETH&mode=pro`,
    state: 'perps-pro',
    origin: ORIGIN_EXTERNAL_DEEPLINK,
    expected: mainStackIntent(
      {
        routeName: Routes.PERPS.ROOT,
        params: {
          screen: Routes.PERPS.MARKET_DETAILS,
          params: { source: 'deeplink', market: ETH_MARKET },
        },
      },
      undefined,
      true,
    ),
  },
  ...toCases({
    id: 'perps-outreach',
    action: 'perps-outreach',
    path: 'perps-outreach',
    expected: mainStackIntent({
      routeName: Routes.PERPS.MODALS.ROOT,
      params: { screen: Routes.PERPS.MODALS.OUTREACH_DETAILS },
    }),
  }),

  // Swap: source token boundary, limit, recurring, seeded session
  {
    id: 'swap with source token and atomic amount (https)',
    action: 'swap',
    scheme: 'https',
    url: `${HTTPS_BASE}swap?from=${SWAP_TOKEN_ASSET}&amount=1500000`,
    state: 'baseline',
    origin: ORIGIN_EXTERNAL_DEEPLINK,
    boundary: 'swap-source-token',
    expected: mainStackIntent(
      {
        routeName: Routes.BRIDGE.ROOT,
        params: {
          screen: Routes.BRIDGE.BRIDGE_VIEW,
          params: {
            ...SWAP_BASE_PARAMS,
            sourceToken: {
              address: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
              symbol: 'USDC',
              name: 'USD Coin',
              decimals: 6,
              chainId: '0x1',
            },
            sourceAmount: '1.5',
          },
        },
      },
      [{ path: 'params.sourceToken.image', type: 'string' }],
      true,
    ),
  },
  {
    id: 'swap limit order params (https)',
    action: 'swap',
    scheme: 'https',
    url: `${HTTPS_BASE}swap?tab=limit&expiresInMinutes=60&priceTolerance=2.5`,
    state: 'baseline',
    origin: ORIGIN_EXTERNAL_DEEPLINK,
    expected: mainStackIntent(
      {
        routeName: Routes.BRIDGE.ROOT,
        params: {
          screen: Routes.BRIDGE.BRIDGE_VIEW,
          params: {
            ...SWAP_BASE_PARAMS,
            initialTab: 'limit',
            initialLimitOrderExpirationMinutes: 60,
            initialLimitOrderPriceTolerance: '2.5',
          },
        },
      },
      undefined,
      true,
    ),
  },
  {
    id: 'swap recurring schedule params (https)',
    action: 'swap',
    scheme: 'https',
    url: `${HTTPS_BASE}swap?tab=recurring&every=2&unit=week&repeatCount=8`,
    state: 'baseline',
    origin: ORIGIN_EXTERNAL_DEEPLINK,
    expected: mainStackIntent(
      {
        routeName: Routes.BRIDGE.ROOT,
        params: {
          screen: Routes.BRIDGE.BRIDGE_VIEW,
          params: {
            ...SWAP_BASE_PARAMS,
            initialTab: 'recurring',
            initialRecurringSchedule: {
              everyValue: '2',
              everyUnit: 'week',
              repeatCount: '8',
            },
          },
        },
      },
      undefined,
      true,
    ),
  },
  {
    id: 'swap with seeded session keeps resolve pure (https)',
    action: 'swap',
    scheme: 'https',
    url: `${HTTPS_BASE}swap`,
    state: 'swap-session-seeded',
    origin: ORIGIN_EXTERNAL_DEEPLINK,
    expected: mainStackIntent(
      {
        routeName: Routes.BRIDGE.ROOT,
        params: {
          screen: Routes.BRIDGE.BRIDGE_VIEW,
          params: SWAP_BASE_PARAMS,
        },
      },
      undefined,
      true,
    ),
  },

  // Predict legacy baseline, venue mismatch, and Kalshi Next targets
  {
    id: 'predict legacy market with utm (https)',
    action: 'predict',
    scheme: 'https',
    url: `${HTTPS_BASE}predict?market=23246&utm_source=twitter`,
    state: 'baseline',
    origin: ORIGIN_EXTERNAL_DEEPLINK,
    expected: mainStackIntent({
      routeName: Routes.PREDICT.ROOT,
      params: {
        screen: Routes.PREDICT.MARKET_DETAILS,
        params: {
          marketId: '23246',
          providerId: 'polymarket',
          entryPoint: 'deeplink_twitter',
        },
      },
    }),
  },
  {
    id: 'predict legacy list keeps tab and query only (https)',
    action: 'predict',
    scheme: 'https',
    url: `${HTTPS_BASE}predict?feed=sports&tab=crypto&filter=live&q=bitcoin`,
    state: 'baseline',
    origin: ORIGIN_EXTERNAL_DEEPLINK,
    expected: mainStackIntent({
      routeName: Routes.PREDICT.ROOT,
      params: {
        screen: Routes.PREDICT.MARKET_LIST,
        params: {
          entryPoint: 'deeplink',
          tab: 'crypto',
          query: 'bitcoin',
        },
      },
    }),
  },
  {
    id: 'predict Kalshi link while Polymarket is active opens unavailable (https)',
    action: 'predict',
    scheme: 'https',
    url: `${HTTPS_BASE}predict?venue=kalshi&event=KXNFLGAME-1`,
    state: 'baseline',
    origin: ORIGIN_EXTERNAL_DEEPLINK,
    expected: mainStackIntent(PREDICT_NOT_FOUND_TARGET),
  },
  {
    id: 'predict Kalshi event with active Kalshi venue (https)',
    action: 'predict',
    scheme: 'https',
    url: `${HTTPS_BASE}predict?venue=kalshi&event=KXNFLGAME-1&utm_source=twitter`,
    state: 'predict-kalshi',
    origin: ORIGIN_EXTERNAL_DEEPLINK,
    expected: mainStackIntent({
      routeName: Routes.PREDICT.ROOT,
      params: {
        screen: 'PredictNextEvent',
        params: {
          venueId: 'kalshi',
          eventId: 'KXNFLGAME-1',
          titleSnapshot: '',
        },
        predictEntry: {
          entryPoint: 'deeplink',
          attributionSource: 'deeplink',
          utmSource: 'twitter',
        },
      },
    }),
  },
  {
    id: 'predict Kalshi feed screen with active Kalshi venue (https)',
    action: 'predict',
    scheme: 'https',
    url: `${HTTPS_BASE}predict?venue=kalshi&feed=Sports-Football-NFL&tab=PROPS`,
    state: 'predict-kalshi',
    origin: ORIGIN_EXTERNAL_DEEPLINK,
    expected: mainStackIntent({
      routeName: Routes.PREDICT.ROOT,
      params: {
        screen: 'PredictNextFeed',
        params: {
          venueId: 'kalshi',
          feedScreenId: 'sports-football-nfl',
          selectedTabId: 'props',
        },
        predictEntry: {
          entryPoint: 'deeplink',
          attributionSource: 'deeplink',
        },
      },
    }),
  },
  {
    id: 'predict Kalshi home with active Kalshi venue (https)',
    action: 'predict',
    scheme: 'https',
    url: `${HTTPS_BASE}predict?venue=kalshi`,
    state: 'predict-kalshi',
    origin: ORIGIN_EXTERNAL_DEEPLINK,
    expected: mainStackIntent({
      routeName: Routes.PREDICT.ROOT,
      params: {
        screen: 'PredictNextHome',
        predictEntry: {
          entryPoint: 'deeplink',
          attributionSource: 'deeplink',
        },
      },
    }),
  },

  // Trending: full-screen backTab, screen params, tab index, fallback
  {
    id: 'trending screen=stocks (https)',
    action: 'trending',
    scheme: 'https',
    url: `${HTTPS_BASE}trending?screen=stocks`,
    state: 'baseline',
    origin: ORIGIN_EXTERNAL_DEEPLINK,
    expected: mainStackIntent({
      routeName: Routes.WALLET.RWA_TOKENS_FULL_VIEW,
      backTab: EXPLORE_TAB,
    }),
  },
  {
    id: 'trending tokens screen params (https)',
    action: 'trending',
    scheme: 'https',
    url: `${HTTPS_BASE}trending?screen=trending-tokens&chainId=eip155:1&timeframe=24h`,
    state: 'baseline',
    origin: ORIGIN_EXTERNAL_DEEPLINK,
    expected: mainStackIntent({
      routeName: Routes.WALLET.TRENDING_TOKENS_FULL_VIEW,
      params: { initialNetwork: ['eip155:1'], initialTimeOption: '24h' },
      backTab: EXPLORE_TAB,
    }),
  },
  {
    id: 'trending search prefers trimmed q over query (https)',
    action: 'trending',
    scheme: 'https',
    url: `${HTTPS_BASE}trending?screen=search&q=%20doge%20&query=eth`,
    state: 'baseline',
    origin: ORIGIN_EXTERNAL_DEEPLINK,
    expected: mainStackIntent({
      routeName: Routes.EXPLORE_SEARCH,
      params: { initialQuery: 'doge', entryPoint: 'deeplink' },
      backTab: EXPLORE_TAB,
    }),
  },
  {
    id: 'trending tab=crypto (https)',
    action: 'trending',
    scheme: 'https',
    url: `${HTTPS_BASE}trending?tab=crypto`,
    state: 'baseline',
    origin: ORIGIN_EXTERNAL_DEEPLINK,
    expected: homeTabIntent({
      routeName: Routes.TRENDING_VIEW,
      params: { initialTab: 1, source: 'deeplink' },
    }),
  },
  {
    id: 'trending invalid screen and tab fall back to default tab (https)',
    action: 'trending',
    scheme: 'https',
    url: `${HTTPS_BASE}trending?screen=unknown&tab=unknown`,
    state: 'baseline',
    origin: ORIGIN_EXTERNAL_DEEPLINK,
    expected: homeTabIntent({ routeName: Routes.TRENDING_VIEW }),
  },

  // Notification settings: section route and default notifications route
  {
    id: 'notifications-settings section=price-alerts (https)',
    action: 'notifications-settings',
    scheme: 'https',
    url: `${HTTPS_BASE}notifications-settings?section=price-alerts`,
    state: 'baseline',
    origin: ORIGIN_EXTERNAL_DEEPLINK,
    expected: mainStackIntent({
      routeName: Routes.SETTINGS_VIEW,
      params: {
        screen: Routes.SETTINGS.NOTIFICATION_SETTINGS_SECTION,
        params: { type: 'priceAlerts' },
      },
    }),
  },
  {
    id: 'notifications-settings unknown section falls back (https)',
    action: 'notifications-settings',
    scheme: 'https',
    url: `${HTTPS_BASE}notifications-settings?section=unknown`,
    state: 'baseline',
    origin: ORIGIN_EXTERNAL_DEEPLINK,
    expected: mainStackIntent({
      routeName: Routes.SETTINGS_VIEW,
      params: {
        screen: Routes.SETTINGS.NOTIFICATIONS,
        params: undefined,
      },
    }),
  },

  // Money account deposit: token type and no params
  {
    id: 'money-account-deposit with tokenType (https)',
    action: 'money-account-deposit',
    scheme: 'https',
    url: `${HTTPS_BASE}money-account-deposit?tokenType=usdc`,
    state: 'baseline',
    origin: ORIGIN_EXTERNAL_DEEPLINK,
    expected: mainStackIntent({
      routeName: Routes.MONEY.DEPOSIT_DEEPLINK,
      params: { tokenType: 'usdc' },
    }),
  },
  {
    id: 'money-account-deposit without params (https)',
    action: 'money-account-deposit',
    scheme: 'https',
    url: `${HTTPS_BASE}money-account-deposit`,
    state: 'baseline',
    origin: ORIGIN_EXTERNAL_DEEPLINK,
    expected: mainStackIntent({
      routeName: Routes.MONEY.DEPOSIT_DEEPLINK,
    }),
  },
];

export const NON_NAVIGATION_CASES: readonly {
  id: string;
  url: string;
  /** True when the existing alert boundary is expected to fire. */
  alerts: boolean;
}[] = [
  {
    id: 'unsupported scheme',
    url: 'unsupported-test://example',
    alerts: false,
  },
  { id: 'malformed https URL', url: 'https://', alerts: true },
];
