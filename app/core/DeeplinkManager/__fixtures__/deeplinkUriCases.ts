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
  | 'predict-kalshi';

export type DeeplinkScheme = 'https' | 'metamask' | 'dapp';

/** Entry-surface origins passed to the parser (never user-controlled). */
export const ORIGIN_EXTERNAL_DEEPLINK = 'deeplink';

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

const SCHEMES: readonly [DeeplinkScheme, string][] = [
  ['https', HTTPS_BASE],
  ['metamask', METAMASK_BASE],
];

/** Duplicate a logical case across https and metamask://. */
export const toCases = (spec: PathSpec): DeeplinkUriCase[] =>
  SCHEMES.map(([scheme, base]) => ({
    id: `${spec.id} (${scheme})`,
    action: spec.action,
    scheme,
    url: `${base}${spec.path}`,
    state: spec.state ?? 'baseline',
    origin: spec.origin ?? ORIGIN_EXTERNAL_DEEPLINK,
    expected: spec.expected,
    boundary: spec.boundary,
  }));

/** Single https row; state defaults to baseline. */
const httpsCase = (
  id: string,
  action: string,
  path: string,
  expected: DeeplinkExpectation,
  options: {
    state?: DeeplinkFixtureState;
    boundary?: DeeplinkUriCase['boundary'];
  } = {},
): DeeplinkUriCase => ({
  id: `${id} (https)`,
  action,
  scheme: 'https',
  url: `${HTTPS_BASE}${path}`,
  state: options.state ?? 'baseline',
  origin: ORIGIN_EXTERNAL_DEEPLINK,
  expected,
  boundary: options.boundary,
});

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
const dappExpectation = mainStackIntent(
  {
    routeName: Routes.BROWSER.HOME,
    params: { newTabUrl: DAPP_URL, linkType: 'external-link' },
  },
  [{ path: 'timestamp', type: 'number' }],
);

const rewardsExpectation = mainStackIntent(
  { routeName: Routes.REWARDS_VIEW },
  undefined,
  true,
);

const perpsStack = (
  screen: string,
  params: Record<string, unknown>,
  hasPrepare = false,
): DeeplinkExpectation =>
  mainStackIntent(
    { routeName: Routes.PERPS.ROOT, params: { screen, params } },
    undefined,
    hasPrepare,
  );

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
const SWAP_BASE_PARAMS = {
  sourcePage: 'deeplink',
  bridgeViewMode: 'Unified',
  location: 'Main View',
  initialTab: 'market',
};
const SWAP_TOKEN_ASSET =
  'eip155:1/erc20:0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48';
const swapStack = (
  params: Record<string, unknown> = {},
  volatile?: VolatileParam[],
): DeeplinkExpectation =>
  mainStackIntent(
    {
      routeName: Routes.BRIDGE.ROOT,
      params: {
        screen: Routes.BRIDGE.BRIDGE_VIEW,
        params: { ...SWAP_BASE_PARAMS, ...params },
      },
    },
    volatile,
    true,
  );

const predictEntry = (
  utmSource?: string,
): { entryPoint: string; attributionSource: string; utmSource?: string } => ({
  entryPoint: 'deeplink',
  attributionSource: 'deeplink',
  ...(utmSource === undefined ? {} : { utmSource }),
});
const predictLegacy = (
  screen: string,
  params: Record<string, unknown>,
): DeeplinkExpectation =>
  mainStackIntent({
    routeName: Routes.PREDICT.ROOT,
    params: { screen, params },
  });
const predictNext = (
  screen: string,
  params: Record<string, unknown> | undefined,
  utmSource?: string,
): DeeplinkExpectation =>
  mainStackIntent({
    routeName: Routes.PREDICT.ROOT,
    params: {
      screen,
      ...(params === undefined ? {} : { params }),
      predictEntry: predictEntry(utmSource),
    },
  });

const trendingStack = (
  routeName: string,
  params?: Record<string, unknown>,
): DeeplinkExpectation =>
  mainStackIntent({
    routeName,
    ...(params === undefined ? {} : { params }),
    backTab: EXPLORE_TAB,
  });

const settingsStack = (
  screen: string,
  params?: Record<string, unknown>,
): DeeplinkExpectation =>
  mainStackIntent({
    routeName: Routes.SETTINGS_VIEW,
    params: { screen, params },
  });

const moneyDeposit = (tokenType?: string): DeeplinkExpectation =>
  mainStackIntent({
    routeName: Routes.MONEY.DEPOSIT_DEEPLINK,
    ...(tokenType === undefined ? {} : { params: { tokenType } }),
  });

/**
 * One or more rows per resolve-capable action plus state, scheme, fallback,
 * and rejection variants.
 */
export const DEEPLINK_URI_CASES: readonly DeeplinkUriCase[] = [
  // Dapp: home-tab/volatile contract across https/metamask and dapp://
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

  // Rewards: main-stack target + prepare presence; state and params ignored
  ...toCases({
    id: 'rewards with referral and page',
    action: 'rewards',
    path: 'rewards?referral=TESTCODE&page=benefits',
    expected: rewardsExpectation,
  }),

  // Perps: home, default tab, first-time, asset, Pro request/active, fallback
  httpsCase(
    'perps screen=home',
    'perps',
    'perps?screen=home',
    perpsStack(Routes.PERPS.PERPS_HOME, { source: 'deeplink' }),
  ),
  httpsCase(
    'perps defaults to Wallet Perps tab',
    'perps',
    'perps',
    homeTabIntent({
      routeName: Routes.WALLET.HOME,
      params: { initialTab: 'perps', shouldSelectPerpsTab: true },
    }),
  ),
  httpsCase(
    'perps first-time user always lands on tutorial',
    'perps',
    'perps?screen=asset&symbol=ETH',
    mainStackIntent({
      routeName: Routes.PERPS.TUTORIAL,
      params: { isFromDeeplink: true },
    }),
    { state: 'perps-first-time' },
  ),
  httpsCase(
    'perps home mode=pro persists Pro and opens default market',
    'perps',
    'perps?screen=home&mode=pro',
    perpsStack(
      Routes.PERPS.MARKET_DETAILS,
      { source: 'deeplink', market: { symbol: 'BTC' } },
      true,
    ),
    { state: 'perps-pro' },
  ),
  httpsCase(
    'perps home with Pro mode already active',
    'perps',
    'perps?screen=home',
    perpsStack(Routes.PERPS.MARKET_DETAILS, {
      source: 'deeplink',
      market: { symbol: 'BTC' },
    }),
    { state: 'perps-pro-active' },
  ),
  httpsCase(
    'perps-markets screen=market-list filter',
    'perps-markets',
    'perps-markets?screen=market-list&tab=stocks',
    perpsStack(Routes.PERPS.MARKET_LIST, {
      source: 'deeplink',
      defaultMarketTypeFilter: 'stock',
    }),
  ),
  httpsCase(
    'perps-asset mode=pro opens requested market',
    'perps-asset',
    'perps-asset?symbol=ETH&mode=pro',
    perpsStack(
      Routes.PERPS.MARKET_DETAILS,
      { source: 'deeplink', market: ETH_MARKET },
      true,
    ),
    { state: 'perps-pro' },
  ),
  httpsCase(
    'perps-outreach',
    'perps-outreach',
    'perps-outreach',
    mainStackIntent({
      routeName: Routes.PERPS.MODALS.ROOT,
      params: { screen: Routes.PERPS.MODALS.OUTREACH_DETAILS },
    }),
  ),

  // Swap: source token boundary, limit, recurring, seeded session
  httpsCase(
    'swap with source token and atomic amount',
    'swap',
    `swap?from=${SWAP_TOKEN_ASSET}&amount=1500000`,
    swapStack(
      {
        sourceToken: {
          address: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
          symbol: 'USDC',
          name: 'USD Coin',
          decimals: 6,
          chainId: '0x1',
        },
        sourceAmount: '1.5',
      },
      [{ path: 'params.sourceToken.image', type: 'string' }],
    ),
    { boundary: 'swap-source-token' },
  ),
  httpsCase(
    'swap limit order params',
    'swap',
    'swap?tab=limit&expiresInMinutes=60&priceTolerance=2.5',
    swapStack({
      initialTab: 'limit',
      initialLimitOrderExpirationMinutes: 60,
      initialLimitOrderPriceTolerance: '2.5',
    }),
  ),

  // Predict legacy baseline, venue mismatch, and Kalshi Next targets
  httpsCase(
    'predict legacy market with utm',
    'predict',
    'predict?market=23246&utm_source=twitter',
    predictLegacy(Routes.PREDICT.MARKET_DETAILS, {
      marketId: '23246',
      providerId: 'polymarket',
      entryPoint: 'deeplink_twitter',
    }),
  ),
  httpsCase(
    'predict Kalshi link while Polymarket is active opens unavailable',
    'predict',
    'predict?venue=kalshi&event=KXNFLGAME-1',
    mainStackIntent({
      routeName: Routes.PREDICT.MODALS.ROOT,
      params: { screen: Routes.PREDICT.MODALS.MARKET_UNAVAILABLE },
    }),
  ),
  httpsCase(
    'predict Kalshi event with active Kalshi venue',
    'predict',
    'predict?venue=kalshi&event=KXNFLGAME-1&utm_source=twitter',
    predictNext(
      'PredictNextEvent',
      { venueId: 'kalshi', eventId: 'KXNFLGAME-1', titleSnapshot: '' },
      'twitter',
    ),
    { state: 'predict-kalshi' },
  ),
  httpsCase(
    'predict Kalshi home with active Kalshi venue',
    'predict',
    'predict?venue=kalshi',
    predictNext('PredictNextHome', undefined),
    { state: 'predict-kalshi' },
  ),

  // Trending: full-screen backTab, screen params, tab index, fallback
  httpsCase(
    'trending tokens screen params',
    'trending',
    'trending?screen=trending-tokens&chainId=eip155:1&timeframe=24h',
    trendingStack(Routes.WALLET.TRENDING_TOKENS_FULL_VIEW, {
      initialNetwork: ['eip155:1'],
      initialTimeOption: '24h',
    }),
  ),
  httpsCase(
    'trending search prefers trimmed q over query',
    'trending',
    'trending?screen=search&q=%20doge%20&query=eth',
    trendingStack(Routes.EXPLORE_SEARCH, {
      initialQuery: 'doge',
      entryPoint: 'deeplink',
    }),
  ),
  httpsCase(
    'trending tab=crypto',
    'trending',
    'trending?tab=crypto',
    homeTabIntent({
      routeName: Routes.TRENDING_VIEW,
      params: { initialTab: 1, source: 'deeplink' },
    }),
  ),
  httpsCase(
    'trending invalid screen and tab fall back to default tab',
    'trending',
    'trending?screen=unknown&tab=unknown',
    homeTabIntent({ routeName: Routes.TRENDING_VIEW }),
  ),

  // Notification settings: section route and default notifications route
  httpsCase(
    'notifications-settings section=price-alerts',
    'notifications-settings',
    'notifications-settings?section=price-alerts',
    settingsStack(Routes.SETTINGS.NOTIFICATION_SETTINGS_SECTION, {
      type: 'priceAlerts',
    }),
  ),
  httpsCase(
    'notifications-settings unknown section falls back',
    'notifications-settings',
    'notifications-settings?section=unknown',
    settingsStack(Routes.SETTINGS.NOTIFICATIONS),
  ),

  // Money account deposit: token type and no params
  httpsCase(
    'money-account-deposit with tokenType',
    'money-account-deposit',
    'money-account-deposit?tokenType=usdc',
    moneyDeposit('usdc'),
  ),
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
