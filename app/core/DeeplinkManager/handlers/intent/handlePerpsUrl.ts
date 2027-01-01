import { CommonActions, type NavigationState } from '@react-navigation/native';
import NavigationService from '../../../NavigationService';
import Routes from '../../../../constants/navigation/Routes';
import {
  getPerpsDexFromSymbol,
  getPerpsDisplaySymbol,
  PerpsMode,
  type PerpsMarketData,
  type PerpsProviderType,
  type MarketTypeFilter,
} from '@metamask/perps-controller';
import DevLogger from '../../../SDKConnect/utils/DevLogger';
import Engine from '../../../Engine';
import ReduxService from '../../../redux';
import {
  selectIsFirstTimePerpsUser,
  selectPerpsDefaultProvider,
  selectPerpsLastViewedMarketSymbol,
} from '../../../../components/UI/Perps/selectors/perpsController';
import {
  selectPerpsEnabledFlag,
  selectPerpsLighterProviderEnabledFlag,
  selectPerpsProModeEnabledFlag,
} from '../../../../components/UI/Perps/selectors/featureFlags';
import { isLighterProviderEnabled } from '../../../../components/UI/Perps/utils/lighterFeatureFlags';
import {
  parsePerpsUtmFromPath,
  setPerpsUtmAttribution,
} from '../../../../components/UI/Perps/utils/perpsAnalyticsAttribution';
import {
  dropPerpsHomeFromStackHistory,
  getPerpsHomeNavigationTarget,
  isPerpsProModeActive,
  PERPS_DEFAULT_PRO_MARKET_SYMBOL,
  resolvePerpsHomeNavigationTarget,
} from '../../../../components/UI/Perps/utils/perpsModeSwitch';
import type { DeeplinkIntent } from '../../types/DeeplinkIntent';
import { executeDeeplinkIntent } from '../../utils/executeDeeplinkIntent';
import { PROVIDER_CONFIG } from '../../../../components/UI/Perps/constants/perpsConfig';
import { analytics } from '../../../../util/analytics/analytics';
import { AnalyticsEventBuilder } from '../../../../util/analytics/AnalyticsEventBuilder';
import { MetaMetricsEvents } from '../../../Analytics';
import { parseTimeToOpenSeconds } from '../legacy/handleAssetUrl';
import { TokenDetailsSource } from '../../../../components/UI/TokenDetails/constants/constants';
import { PriceAlertAnalytics } from '../../../../components/UI/Assets/PriceAlerts/constants';

interface HandlePerpsUrlParams {
  perpsPath: string;
}

/**
 * Maps URL tab parameter to internal MarketTypeFilter values
 * - 'all' → 'all' (shows all markets)
 * - 'crypto' → 'crypto' (crypto-only markets)
 * - 'stocks' → 'stock' (HIP3 equities; URL key kept for backward compat)
 * - 'commodities' → 'commodity' (HIP3 commodities; URL key kept for backward compat)
 * - 'forex' → 'forex' (HIP3 forex)
 * - 'new' → 'new' (uncategorized HIP3 markets)
 */
const TAB_TO_FILTER_MAP: Record<string, MarketTypeFilter> = {
  all: 'all',
  crypto: 'crypto',
  stocks: 'stock',
  commodities: 'commodity',
  forex: 'forex',
  new: 'new',
};

const PERPS_PRO_MODE = 'pro' as const;

type PerpsNavigationMode = typeof PERPS_PRO_MODE;

/**
 * Extensible interface for parsed perps navigation parameters
 * Supports current screens and can be easily extended for future screens
 */
interface PerpsNavigationParams {
  screen?: 'tabs' | 'home' | 'markets' | 'market-list' | 'asset' | 'tutorial';
  symbol?: string;
  /** Market category tab filter: 'all' | 'crypto' | 'stock' */
  tab?: string;
  /** `pro` asks the handler to persist Pro mode before opening the screen. */
  mode?: PerpsNavigationMode;
}

const readPerpsQueryParams = (perpsPath: string): URLSearchParams =>
  new URLSearchParams(perpsPath.includes('?') ? perpsPath.split('?')[1] : '');

/**
 * Parse URL parameters into typed navigation parameters
 * @param perpsPath The perps URL path with query parameters
 * @returns Typed navigation parameters
 */
const parsePerpsNavigationParams = (
  perpsPath: string,
): PerpsNavigationParams => {
  const urlParams = readPerpsQueryParams(perpsPath);

  return {
    screen:
      (urlParams.get('screen') as PerpsNavigationParams['screen']) || undefined,
    symbol: urlParams.get('symbol') || undefined,
    tab: urlParams.get('tab') || undefined,
    mode: (urlParams.get('mode') as PerpsNavigationMode) || undefined,
  };
};

/**
 * A `mode=pro` query param asks to persist Pro mode (e.g.
 * `perps-asset?symbol=ETH&mode=pro` or `perps?screen=asset&mode=pro`). The
 * remote flag still gates the layout, so a disabled flag leaves the current
 * mode unchanged.
 */
const isProModeRequested = (navParams: PerpsNavigationParams): boolean =>
  navParams.mode === PERPS_PRO_MODE;

const activateProMode = (): boolean => {
  try {
    Engine.context.PerpsController.setPerpsMode(PerpsMode.Pro);
    return true;
  } catch (error) {
    DevLogger.log('[handlePerpsUrl] Failed to set Pro mode:', error);
    return false;
  }
};

interface DeeplinkStackState {
  key?: string;
  index: number;
  routes: {
    key?: string;
    name: string;
    params?: object;
    state?: DeeplinkStackState;
  }[];
}

const isDeeplinkStackState = (value: unknown): value is DeeplinkStackState =>
  Boolean(
    value &&
      typeof value === 'object' &&
      'routes' in value &&
      Array.isArray((value as DeeplinkStackState).routes),
  );

/**
 * The Perps stack that still contains Lite home. Root `getState()` is the
 * main stack, so Home is one level down on `Routes.PERPS.ROOT`.
 */
const findPerpsStackContainingHome = (
  state: DeeplinkStackState | undefined,
): DeeplinkStackState | undefined => {
  if (!state?.routes) {
    return undefined;
  }

  for (const route of state.routes) {
    if (route.name === Routes.PERPS.ROOT && isDeeplinkStackState(route.state)) {
      const containsHome = route.state.routes.some(
        (entry) => entry.name === Routes.PERPS.PERPS_HOME,
      );
      if (containsHome) {
        return route.state;
      }
    }
    if (isDeeplinkStackState(route.state)) {
      const nested = findPerpsStackContainingHome(route.state);
      if (nested) {
        return nested;
      }
    }
  }

  return undefined;
};

/**
 * `navigate` on NavigationService is deferred to the next frame. Read the
 * stack after that frame so Home is dropped only once the requested market
 * is already on it. `dropPerpsHomeFromStackHistory` no-ops when Home is the
 * only entry, which would be the pre-navigate stack.
 */
const scheduleDropPerpsHomeFromDeeplinkHistory = (): void => {
  requestAnimationFrame(() => {
    try {
      const navigation = NavigationService.navigation;
      if (typeof navigation.getState !== 'function') {
        return;
      }
      const perpsState = findPerpsStackContainingHome(
        navigation.getState() as DeeplinkStackState | undefined,
      );
      if (!perpsState?.key) {
        return;
      }
      dropPerpsHomeFromStackHistory({
        getState: () => perpsState as NavigationState,
        reset: (nextState) => {
          if (typeof navigation.dispatch !== 'function') {
            return;
          }
          navigation.dispatch({
            ...CommonActions.reset(nextState),
            target: perpsState.key,
          });
        },
      });
    } catch (error) {
      DevLogger.log(
        '[handlePerpsUrl] Failed to drop Lite home from history:',
        error,
      );
    }
  });
};

/** Whether the target pushes a screen inside the Perps stack. */
const isPerpsRootTarget = (target: DeeplinkIntent['target']): boolean =>
  target.type === 'main-stack' && target.routeName === Routes.PERPS.ROOT;

/**
 * Parse HIP-3 symbol format (dex:symbol) into marketSource and symbol
 * @param rawSymbol The raw symbol which may be in HIP-3 format (e.g., 'xyz:TSLA')
 * @returns Object with marketSource (if HIP-3) and parsed symbol
 */
const parseHip3Symbol = (
  rawSymbol: string,
): { marketSource?: string; symbol: string } => {
  if (rawSymbol.includes(':')) {
    const [marketSource, symbol] = rawSymbol.split(':');
    return {
      marketSource: marketSource.toLowerCase(),
      symbol: symbol.toUpperCase(),
    };
  }
  return { symbol: rawSymbol.toUpperCase() };
};

/**
 * Deadline for the standalone market fetch. The startup deeplink awaits this
 * intent after unlock, so a slow or stalled request must not hold navigation.
 */
const MARKET_FETCH_TIMEOUT_MS = 2_000;

interface ResolvedPerpsMarket {
  symbol: string;
  /** Venue of the matched market row, when the list names one. */
  providerId?: PerpsProviderType;
}

/**
 * Resolve a deeplink symbol to its canonical market symbol. Market symbols are
 * case-sensitive (e.g. 'kPEPE', 'kLUNC'), so match the market list
 * case-insensitively: the preloaded list first, otherwise a standalone fetch
 * that works before Perps is initialized (e.g. cold start). The fetch is
 * skipped when the input already matches the normalized symbol (e.g. 'BTC').
 * The match also names its venue, so the market opens where it is listed:
 * the saved default's row, then any other. Lighter rows are skipped while
 * the Lighter provider is off, so a stale cached row cannot open Lighter.
 * Falls back to the normalized symbol (lowercase dex, uppercase asset) when
 * the fetch is skipped, fails, misses its deadline, or nothing matches;
 * PerpsMarketDetailsView matches case-insensitively once its markets load.
 * @param rawSymbol The asset symbol from the deeplink (may include a dex prefix for HIP-3)
 */
const resolvePerpsSymbol = async (
  rawSymbol: string,
): Promise<ResolvedPerpsMarket> => {
  const { marketSource, symbol } = parseHip3Symbol(rawSymbol);
  const normalizedSymbol = marketSource ? `${marketSource}:${symbol}` : symbol;
  const lowerSymbol = rawSymbol.toLowerCase();
  const resolve = (
    markets: { symbol: string; providerId?: PerpsProviderType }[],
  ): ResolvedPerpsMarket | undefined => {
    const state = ReduxService.store.getState();
    // Same gate as the in-app venue selector. The details screen keeps
    // `market.providerId` when multi-provider is off, so a Lighter row must
    // not be picked while Lighter is disabled.
    const lighterEnabled =
      isLighterProviderEnabled() &&
      selectPerpsLighterProviderEnabledFlag(state);
    const matches = markets.filter(
      (market) =>
        market.symbol.toLowerCase() === lowerSymbol &&
        (lighterEnabled ||
          market.providerId !== PROVIDER_CONFIG.LighterProvider),
    );
    if (matches.length === 0) {
      return undefined;
    }
    // The details screen falls back to a fixed venue, not the saved default,
    // so carry the venue of the row that is opened: the saved default's when
    // it lists the market, otherwise the venue that does. An unresolved
    // default is the product default, as on the details screen and streams.
    const defaultProvider =
      selectPerpsDefaultProvider(state) ?? PROVIDER_CONFIG.DefaultProvider;
    const market =
      matches.find((match) => match.providerId === defaultProvider) ??
      matches[0];
    return {
      symbol: market.symbol,
      ...(market.providerId && { providerId: market.providerId }),
    };
  };

  try {
    const controller = Engine.context.PerpsController;
    const cached = resolve(
      controller.getCachedMarketDataForActiveProvider({ skipTTL: true }) ?? [],
    );
    if (cached || rawSymbol === normalizedSymbol) {
      return cached ?? { symbol: normalizedSymbol };
    }

    const markets = await Promise.race([
      controller.getMarkets({
        standalone: true,
        useTerminalApi: true,
      }),
      new Promise<never>((_, reject) =>
        setTimeout(
          () => reject(new Error('Market fetch timeout')),
          MARKET_FETCH_TIMEOUT_MS,
        ),
      ),
    ]);
    return (
      resolve(
        markets.map((market) => ({
          symbol: market.name,
          providerId: market.providerId,
        })),
      ) ?? { symbol: normalizedSymbol }
    );
    // Market discovery is best-effort: on failure, log and keep the legacy
    // normalized symbol so the deeplink still opens the market page.
  } catch (error) {
    DevLogger.log('[handlePerpsUrl] Failed to resolve market symbol:', error);
    return { symbol: normalizedSymbol };
  }
};

/**
 * Build a minimal market object from a resolved market symbol.
 * Supports both standard crypto symbols (BTC, kPEPE) and HIP-3 format (xyz:TSLA).
 * The PerpsMarketDetailsView fetches the full data; we only need the symbol
 * (and optional marketSource for HIP-3) to route.
 * @param market The resolved market symbol (dex:symbol for HIP-3, matching the API format) and the venue of the matched market, if any
 * @param market.symbol The market symbol
 * @param market.providerId The venue of the matched market, if any
 */
const buildPerpsMarket = ({
  symbol,
  providerId,
}: ResolvedPerpsMarket): PerpsMarketData => {
  const marketSource = getPerpsDexFromSymbol(symbol);

  if (marketSource) {
    DevLogger.log('[handlePerpsUrl] Detected HIP-3 market:', {
      marketSource,
      symbol,
    });
  }

  return {
    symbol,
    name: getPerpsDisplaySymbol(symbol),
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
    ...(marketSource && { marketSource }),
    ...(providerId && { providerId }),
  } as PerpsMarketData;
};

/**
 * Build a `main-stack` target into the Perps stack for a specific screen.
 */
const perpsScreenTarget = (
  screen: string,
  params: object,
): DeeplinkIntent['target'] => ({
  type: 'main-stack',
  routeName: Routes.PERPS.ROOT,
  params: { screen, params: { source: 'deeplink', ...params } },
});

/**
 * Build the Perps home target. While Pro mode is active this resolves to the
 * default Pro market instead of `PerpsHomeView`, which must never be shown
 * while Pro mode is on (TAT-3612).
 *
 * `activatePro` covers links that will persist Pro in `prepare`: the store
 * still holds the pre-prepare mode when the target is resolved.
 */
const perpsHomeTarget = (activatePro = false): DeeplinkIntent['target'] => {
  const state = ReduxService.store.getState();
  const { screen, params } = resolvePerpsHomeNavigationTarget(
    activatePro || isPerpsProModeActive(state),
    {},
    selectPerpsLastViewedMarketSymbol(state),
  );
  return perpsScreenTarget(screen, params);
};

/**
 * Resolve the navigation target for a perps deeplink.
 *
 * Supported URL formats:
 * - https://link.metamask.io/perps                                    → Wallet home with Perps tab
 * - https://link.metamask.io/perps?screen=tabs                        → Wallet home with Perps tab
 * - https://link.metamask.io/perps?screen=home                        → PerpsHomeView (explicit)
 * - https://link.metamask.io/perps?screen=markets                     → PerpsHomeView (backwards compat)
 * - https://link.metamask.io/perps?screen=market-list                 → PerpsMarketListView (all markets)
 * - https://link.metamask.io/perps?screen=market-list&tab=all         → PerpsMarketListView (all markets)
 * - https://link.metamask.io/perps?screen=market-list&tab=crypto      → PerpsMarketListView (crypto only)
 * - https://link.metamask.io/perps?screen=market-list&tab=stocks      → PerpsMarketListView (HIP3 stocks)
 * - https://link.metamask.io/perps?screen=asset&symbol=BTC            → PerpsMarketDetailsView (crypto)
 * - https://link.metamask.io/perps?screen=asset&symbol=kpepe          → PerpsMarketDetailsView (kPEPE, case-insensitive)
 * - https://link.metamask.io/perps?screen=asset&symbol=xyz:TSLA       → PerpsMarketDetailsView (HIP3)
 * - https://link.metamask.io/perps-asset?symbol=ETH&mode=pro          → Pro mode, ETH market
 * - https://link.metamask.io/perps-asset?mode=pro                     → Pro mode, BTC market (default)
 * - https://link.metamask.io/perps?screen=asset&mode=pro&symbol=ETH   → Pro mode, ETH market
 *
 * Navigation behavior:
 * - Perps kill switch off: Always navigate to wallet home
 * - First-time users: Always navigate to tutorial (regardless of parameters)
 * - Returning users: Route based on screen parameter
 * - No screen param: Defaults to screen=tabs behavior
 * - screen=tabs: Navigate to wallet home with Perps tab selected
 * - screen=home: Navigate directly to PerpsHomeView, or the Pro home market when mode=pro will be persisted
 * - screen=markets: Navigate to PerpsHomeView (backwards compatibility), or the Pro home market when mode=pro will be persisted
 * - screen=market-list: Navigate to PerpsMarketListView with optional tab filter
 * - screen=asset&symbol=X: Navigate directly to asset market details
 *
 * HIP-3 Symbol Format:
 * - Standard crypto: 'BTC', 'ETH'
 * - HIP-3 (dex:symbol): 'xyz:TSLA', 'xyz:xyz100' → marketSource='xyz'
 */
const resolvePerpsTarget = async (
  navParams: PerpsNavigationParams,
  activatePro: boolean,
): Promise<DeeplinkIntent['target']> => {
  DevLogger.log('[handlePerpsUrl] Parsed navigation parameters:', navParams);

  // Check if user is first-time perps user - always goes to tutorial first
  const isFirstTime = selectIsFirstTimePerpsUser(ReduxService.store.getState());
  DevLogger.log('[handlePerpsUrl] isFirstTimeUser:', isFirstTime);

  if (isFirstTime) {
    DevLogger.log(
      '[handlePerpsUrl] First-time user, navigating to tutorial regardless of URL parameters',
    );
    return {
      type: 'main-stack',
      routeName: Routes.PERPS.TUTORIAL,
      params: { isFromDeeplink: true },
    };
  }

  // Returning users: route based on screen parameter
  switch (navParams.screen) {
    case 'home':
      // Explicit navigation to Perps home (Lite hub, or the Pro market).
      DevLogger.log('[handlePerpsUrl] Navigating to Perps home');
      return perpsHomeTarget(activatePro);

    case 'markets':
      // Backwards compatibility: screen=markets → Perps home
      DevLogger.log(
        '[handlePerpsUrl] Navigating to Perps home (backwards compat)',
      );
      return perpsHomeTarget(activatePro);

    case 'market-list': {
      // Navigate to PerpsMarketListView with optional market type filter
      const marketTypeFilter =
        navParams.tab &&
        Object.prototype.hasOwnProperty.call(TAB_TO_FILTER_MAP, navParams.tab)
          ? TAB_TO_FILTER_MAP[navParams.tab]
          : undefined;
      DevLogger.log(
        '[handlePerpsUrl] Navigating to PerpsMarketListView with filter:',
        marketTypeFilter,
      );
      return perpsScreenTarget(Routes.PERPS.MARKET_LIST, {
        ...(marketTypeFilter && { defaultMarketTypeFilter: marketTypeFilter }),
      });
    }

    case 'asset': {
      DevLogger.log('[handlePerpsUrl] Navigating to asset details');
      // A Pro link without a symbol still opens a market: the default one.
      const rawSymbol =
        navParams.symbol ||
        (isProModeRequested(navParams) ? PERPS_DEFAULT_PRO_MARKET_SYMBOL : '');
      if (!rawSymbol) {
        DevLogger.log(
          '[handlePerpsUrl] No symbol provided, fallback to markets list',
        );
        return perpsHomeTarget();
      }
      return perpsScreenTarget(Routes.PERPS.MARKET_DETAILS, {
        market: buildPerpsMarket(await resolvePerpsSymbol(rawSymbol)),
      });
    }

    case 'tabs':
    default:
      // No screen parameter: default to tabs behavior for consistency. The
      // Wallet home reads these params via useHomeDeepLinkEffects and selects
      // the Perps tab once focused.
      /* DevLogger.log(
        '[handlePerpsUrl] Navigating to wallet home with perps tab selected',
      ); */
      DevLogger.log(
        '[handlePerpsUrl] Navigating to wallet home with perps tab selected',
      );
      return {
        type: 'home-tab',
        routeName: Routes.WALLET.HOME,
        params: {
          initialTab: 'perps',
          shouldSelectPerpsTab: true,
          ...(navParams.tab && { specificTab: navParams.tab }),
        },
      };
  }
};

/**
 * Fires `PRICE_ALERT_NOTIFICATION_OPENED` when a perps deeplink originates from
 * a price-alert push notification (`source=price_alert_notification`, `screen=asset`).
 *
 * Called from `buildPerpsDeeplinkIntent`. Cold start reaches that through
 * `createPerpsDeeplinkIntent`; the warm path calls the builder directly.
 */
const trackPriceAlertNotificationIfApplicable = (perpsPath: string): void => {
  try {
    const urlParams = readPerpsQueryParams(perpsPath);
    const source = urlParams.get('source');
    const screen = urlParams.get('screen');
    if (
      source === TokenDetailsSource.PriceAlertNotification &&
      screen === 'asset'
    ) {
      const rawSymbol = urlParams.get('symbol') ?? '';
      // Strip any dex prefix (e.g. "xyz:XYZ100" → "XYZ100") for the display symbol.
      const displaySymbol = rawSymbol.includes(':')
        ? rawSymbol.split(':')[1]
        : rawSymbol;
      analytics.trackEvent(
        AnalyticsEventBuilder.createEventBuilder(
          MetaMetricsEvents.PRICE_ALERT_NOTIFICATION_OPENED,
        )
          .addProperties({
            asset_id: rawSymbol,
            token_symbol: displaySymbol.toUpperCase(),
            alert_type: urlParams.get('alert_type'),
            alert_market_type: PriceAlertAnalytics.MARKET_TYPE.PERPS,
            price_at_trigger: Number.parseFloat(
              urlParams.get('price_at_trigger') as string,
            ),
            time_to_open: parseTimeToOpenSeconds(urlParams.get('triggered_at')),
          })
          .build(),
      );
    }
  } catch {
    // Analytics must never block notification navigation.
  }
};

/** Perps routes are not registered while the kill switch is off. */
const isPerpsEnabled = (): boolean =>
  selectPerpsEnabledFlag(ReduxService.store.getState());

interface PerpsIntentPreparation {
  /** Whether `prepare` persisted Pro mode; drives warm-path stack cleanup. */
  proModeActivated: boolean;
}

interface PerpsDeeplinkIntentResult {
  intent: DeeplinkIntent;
  preparation: PerpsIntentPreparation;
}

const buildWalletHomeIntent = (): PerpsDeeplinkIntentResult => {
  DevLogger.log('[handlePerpsUrl] Perps is disabled, opening wallet home');
  return {
    preparation: { proModeActivated: false },
    intent: { target: { type: 'home-tab', routeName: Routes.WALLET.HOME } },
  };
};

/**
 * Build the deeplink intent plus the outcome of its `prepare` step. The warm
 * path needs that outcome to decide whether to drop Lite home from the Perps
 * stack, so it is returned alongside the intent instead of being part of the
 * intent's public API.
 */
const buildPerpsDeeplinkIntent = async (
  perpsPath: string,
): Promise<PerpsDeeplinkIntentResult> => {
  // Track notification-opened on every entry path:
  //  - Cold/startup path: called directly from handleUniversalLink (locked/killed app)
  //  - Warm path: called via handlePerpsUrl → executeDeeplinkIntent (app already running)
  trackPriceAlertNotificationIfApplicable(perpsPath);

  if (!isPerpsEnabled()) {
    return buildWalletHomeIntent();
  }

  const navParams = parsePerpsNavigationParams(perpsPath);
  const activatePro =
    isProModeRequested(navParams) &&
    selectPerpsProModeEnabledFlag(ReduxService.store.getState());
  const preparation: PerpsIntentPreparation = { proModeActivated: false };

  const target = await resolvePerpsTarget(navParams, activatePro);
  // Resolving a market can take seconds, and a flag refresh may land meanwhile.
  if (!isPerpsEnabled()) {
    return buildWalletHomeIntent();
  }

  return {
    preparation,
    intent: {
      target,
      // prepare runs before navigation on both the warm and cold-start paths,
      // so the market screen mounts the Pro layout once. The destination above
      // already uses this same requested mode, so it does not wait on prepare.
      ...(activatePro && {
        prepare: () => {
          preparation.proModeActivated = activateProMode();
        },
      }),
    },
  };
};

export const createPerpsDeeplinkIntent = async ({
  perpsPath,
}: HandlePerpsUrlParams): Promise<DeeplinkIntent> =>
  (await buildPerpsDeeplinkIntent(perpsPath)).intent;

export const handlePerpsUrl = async ({ perpsPath }: HandlePerpsUrlParams) => {
  DevLogger.log(
    '[handlePerpsUrl] Starting perps deeplink handling with path:',
    perpsPath,
  );

  // Propagate UTM params into controller attribution context.
  try {
    if (isPerpsEnabled()) {
      setPerpsUtmAttribution(parsePerpsUtmFromPath(perpsPath));
    }
    // Attribution is best-effort: Engine/controller may be unavailable during
    // early deeplink handling; never block navigation if UTM write fails.
  } catch (attributionError) {
    DevLogger.log(
      '[handlePerpsUrl] Failed to set attribution context:',
      attributionError,
    );
  }

  const { intent, preparation } = await buildPerpsDeeplinkIntent(perpsPath);

  try {
    // buildPerpsDeeplinkIntent calls trackPriceAlertNotificationIfApplicable
    // internally, covering both warm (here) and cold/startup paths consistently.
    await executeDeeplinkIntent(intent);
    // Drop Lite home only after the market is on the stack. A single Home
    // entry cannot be removed first: that reset would leave Perps with no
    // screen. Cold start builds a fresh stack and does not come through here.
    if (preparation.proModeActivated && isPerpsRootTarget(intent.target)) {
      scheduleDropPerpsHomeFromDeeplinkHistory();
    }
  } catch (error) {
    DevLogger.log('Failed to handle perps deeplink:', error);
    if (!isPerpsEnabled()) {
      NavigationService.navigation.navigate(Routes.WALLET.HOME);
      return;
    }
    // Fallback to markets list on error
    const { screen, params } = getPerpsHomeNavigationTarget(
      ReduxService.store.getState(),
      { source: 'deeplink' },
    );
    NavigationService.navigation.navigate(Routes.PERPS.ROOT, {
      screen,
      params,
    });
  }
};
