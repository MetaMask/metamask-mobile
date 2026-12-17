import { Theme } from '@metamask/design-tokens';
import { parseCaipAssetType } from '@metamask/utils';
import {
  useFocusEffect,
  useNavigation,
  useRoute,
} from '@react-navigation/native';
import type { AppNavigationProp } from '../../../../core/NavigationService/types';
import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  AppState,
  ScrollView,
  StyleSheet,
  type LayoutChangeEvent,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { useSelector } from 'react-redux';
import { GestureDetector } from 'react-native-gesture-handler';
import Animated, { useSharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MetaMetricsEvents } from '../../../../core/Analytics';
import { useABTest } from '../../../../hooks/useABTest';
import { useNetworkTier } from '../../../../hooks/useNetworkTier';
import { useAddNetworkIfMissingQuery } from '../../../hooks/useAddNetworkIfMissing/useAddNetworkIfMissing';
import { RootState } from '../../../../reducers';
import {
  selectNetworkConfigurationByChainId,
  selectNetworkConfigurations,
} from '../../../../selectors/networkController';
import { selectCurrencyRates } from '../../../../selectors/currencyRateController';
import { calcUsdAmountFromFiat } from '../../Bridge/utils/exchange-rates';
import { getHardwareTier } from '../../../../util/deviceCapability';
import { TraceName, endTrace } from '../../../../util/trace';
import { useAnalytics } from '../../../hooks/useAnalytics/useAnalytics';
import { useStyles } from '../../../hooks/useStyles';
import { TokenOverviewSelectorsIDs } from '../../AssetOverview/TokenOverview.testIds';
import { useTokenDetailsFeedCopyTrade } from '../hooks/useTokenDetailsFeedCopyTrade';
import { useStickyQuickBuy } from '../hooks/useStickyQuickBuy';
import {
  SWAPS5094_QUICK_BUY_ENTRYPOINTS_AB_KEY,
  SWAPS5094_QUICK_BUY_ENTRYPOINTS_EXPOSURE_METADATA,
  SWAPS5094_QUICK_BUY_ENTRYPOINTS_VARIANTS,
} from '../../QuickBuy/abTestConfig';
import PriceChartContext, {
  PriceChartProvider,
} from '../../AssetOverview/PriceChart/PriceChart.context';
import { getAssetsPrice } from '../../../../selectors/assets/assets-controller';
import AssetOverviewContent from '../components/AssetOverviewContent';
import ActivitySection from '../components/sections/ActivitySection';
import TokenDetailsV1TabBar, {
  HIDDEN_TAB_PAGE_STYLE,
  usePinnedTokenDetailsV1TabBar,
  useTokenDetailsV1ScrollStabilization,
  useTokenDetailsV1Tabs,
} from '../components/TokenDetailsV1TabBar';
import SecurityTab from '../components/V1/SecurityTab/SecurityTab';
import { SduiOverviewSectionsContainer } from '../components/tabs/sdui/SduiOverviewSections';
import { SduiSurface } from '../../sdui/SduiSurface';
import { useTdpSduiSpec } from '../hooks/useTdpSduiSpec';
import { selectSduiTokenDetailsEnabled } from '../../../../selectors/featureFlagController/sduiTokenDetails';
import { useTokenDetailsSocialTabs } from '../hooks/useTokenDetailsSocialTabs';
import TokenDetailsFeedTab from '../components/tabs/FeedTab';
import TokenSecurityHoldersTab from '../components/tabs/TokenSecurityHoldersTab';
import { TokenStatKey } from '../constants/tokenStats';
import { Box, Text, TextVariant } from '@metamask/design-system-react-native';
import { EXPLAINER_KEYS_BY_ROW } from '../components/V1/SecurityTab/SecurityTab.constants';
import type { SecurityRowKey } from '../components/V1/SecurityTab/SecurityTab.types';
import { SECURITY_ATTRIBUTION_EXPLAINER } from '../components/V1/SecurityAttribution/SecurityAttribution';
import TokenExplainerSheet from '../components/V1/TokenExplainerSheet/TokenExplainerSheet';
import type { ExplainerCopy } from '../components/V1/TokenExplainerSheet/TokenExplainerSheet.types';
import { useSecurityFacts } from '../hooks/useSecurityFacts';
import { useTokenStats } from '../hooks/useTokenStats';
import { useElapsedTime } from '../hooks/useElapsedTime';
import { TokenDetailsIds } from '../testIds';
import { TokenDetailsInlineHeader } from '../components/TokenDetailsInlineHeader';
import ShareTokenBottomSheet from '../components/ShareTokenBottomSheet';
import TokenDetailsStickyFooter from '../components/TokenDetailsStickyFooter';
import { TokenDetailsTestIds } from './TokenDetails.testIds';
import { useHeaderGlassInset } from '../../../../component-library/components-temp/HeaderGlass';
import { selectTokenDetailsBrandRefreshEnabled } from '../../../../selectors/featureFlagController/tokenDetailsBrandRefresh';
import { TokenDetailsV1 } from './TokenDetailsV1';
import {
  TokenDetailsSource,
  type TokenDetailsV1TabKey,
  TokenDetailsAction,
  type TokenDetailsRouteParams,
  type TokenDetailsExitAction,
} from '../constants/constants';
import { getTdpAnalyticsBase } from '../analytics/getTdpAnalyticsBase';
import { useLivePriceHeaderDescription } from '../hooks/useLivePriceHeaderDescription';
import { useTokenActions } from '../hooks/useTokenActions';
import { useTokenBalance } from '../hooks/useTokenBalance';
import { useTokenCaipAssetId } from '../hooks/useTokenCaipAssetId';
import { isTronNativeToken } from '../utils/isTronNativeToken';
import { useTokenDetailsActionTracking } from '../hooks/useTokenDetailsActionTracking';
import { useTokenDetailsVariant } from '../hooks/useTokenDetailsVariant';
import { useTraderPositionPnl } from '../TraderPositionPnl/useTraderPositionPnl';
import { selectAssetsMemecoinTdpV1Enabled } from '../../../../selectors/featureFlagController/assetsMemecoinTdpV1';
import { PriceApiHostProvider } from '../context/PriceApiHostProvider';
import { usePrefetchTokenDetails } from '../queries/prefetchTokenDetailsQueries';
import { useTokenPrice } from '../hooks/useTokenPrice';
import { useMarketStatsSubscription } from '../../../../hooks/assets/market-stats';
import { useFreshTronAssets } from '../hooks/useFreshTronAssets';
import { useTokenSecurityData } from '../hooks/useTokenSecurityData';
import Routes from '../../../../constants/navigation/Routes';
import { useIsPriceAlertsChainSupported } from '../../Assets/PriceAlerts/hooks/useIsPriceAlertsChainSupported';
import WatchlistStarButton from '../../Assets/watchlist/components/WatchlistStarButton';
import {
  MoneyAssetOverviewBalanceCta,
  MoneyAssetOverviewBalanceCtaSkeleton,
  MoneyAssetOverviewBalanceDescription,
  MoneyAssetOverviewBalanceDescriptionSkeleton,
} from '../../Money/components/MoneyAssetOverviewBalanceCta';
import { useMoneyAssetOverviewCtas } from '../../Money/hooks/useMoneyAssetOverviewCtas';
import { selectPrivacyMode } from '../../../../selectors/preferencesController';
import { selectSelectedInternalAccountByScope } from '../../../../selectors/multichainAccounts/accounts';
import { EVM_SCOPE } from '../../Earn/constants/networks';
import {
  selectBridgeLimitOrderFeatureFlags,
  selectBridgeRecurringBuyFeatureFlags,
} from '../../../../selectors/bridge/featureFlags';
import { TextColor } from '../../../../component-library/components/Texts/Text';
import { strings } from '../../../../../locales/i18n';
import { useMostRecentOrder } from '../../Bridge/hooks/useMostRecentOrder';
import TokenDetailsPagePending from './TokenDetailsPagePending';
import Logger from '../../../../util/Logger';
import { ActivitiesViewSelectorsIDs } from '../../../Views/ActivityView/ActivitiesView.testIds';

const styleSheet = (params: { theme: Theme }) => {
  const { theme } = params;
  const { colors } = theme;
  return StyleSheet.create({
    wrapper: {
      backgroundColor: colors.background.default,
      flex: 1,
    },
    content: {
      flex: 1,
      isolation: 'isolate',
    },
    contentScroll: { flex: 1 },
    scrollArea: { flex: 1 },
    pinnedTabBar: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
    },
  });
};

/**
 * Fires TOKEN_DETAILS_OPENED for the Token Details view.
 */
const useTokenDetailsOpenedTracking = (params: TokenDetailsRouteParams) => {
  const { trackEvent, createEventBuilder } = useAnalytics();
  const lastTrackedTokenKeyRef = useRef<string | null>(null);

  // Legacy page is always `v2` / `standard`; computed from the shared helper so
  // both pages derive these the same way.
  const { tdp_version, token_category } = getTdpAnalyticsBase(params, null);

  return useCallback(
    ({
      isMarketInsightsDisplayed,
      severity,
      hasPerpsMarket,
      stickyButtonsShown,
    }: {
      isMarketInsightsDisplayed: boolean;
      severity: string | undefined;
      hasPerpsMarket: boolean;
      stickyButtonsShown:
        | 'both'
        | 'buy'
        | 'swap'
        | 'money_swap'
        | 'money'
        | 'buy_sell'
        | undefined;
    }) => {
      const source = params.source ?? TokenDetailsSource.Unknown;
      const tokenTrackingKey = `${params.chainId ?? ''}:${params.address ?? ''}:${params.symbol ?? ''}:${source}`;

      if (lastTrackedTokenKeyRef.current === tokenTrackingKey) {
        return;
      }

      const hasBalance =
        params.balance !== undefined &&
        params.balance !== null &&
        params.balance !== '0' &&
        params.balance !== '';

      const eventProperties = {
        source,
        chain_id: params.chainId,
        tdp_version,
        token_category,
        token_symbol: params.symbol,
        token_address: params.address,
        token_name: params.name,
        has_balance: hasBalance,
        market_insights_displayed: isMarketInsightsDisplayed,
        severity,
        has_perps_market: hasPerpsMarket,
        ...(stickyButtonsShown !== undefined && {
          sticky_buttons_shown: stickyButtonsShown,
        }),
      };
      const event = createEventBuilder(MetaMetricsEvents.TOKEN_DETAILS_OPENED)
        .addProperties(eventProperties)
        .build();
      trackEvent(event);
      lastTrackedTokenKeyRef.current = tokenTrackingKey;
    },
    [
      createEventBuilder,
      params.address,
      params.balance,
      params.chainId,
      params.name,
      params.source,
      params.symbol,
      tdp_version,
      token_category,
      trackEvent,
    ],
  );
};

interface ShareTokenBottomSheetControllerRef {
  open: () => void;
}

const ShareTokenBottomSheetController = forwardRef<
  ShareTokenBottomSheetControllerRef,
  Omit<React.ComponentProps<typeof ShareTokenBottomSheet>, 'onClose'>
>((props, ref) => {
  const [isVisible, setIsVisible] = useState(false);

  useImperativeHandle(ref, () => ({ open: () => setIsVisible(true) }), []);

  return isVisible ? (
    <ShareTokenBottomSheet {...props} onClose={() => setIsVisible(false)} />
  ) : null;
});

ShareTokenBottomSheetController.displayName = 'ShareTokenBottomSheetController';

/**
 * Legacy-TDP sticky footer that also mounts the trader-position P&L line.
 *
 * The trader-position machinery (open position, profile, share-to-feed) is
 * isolated in its own component so it only runs when the legacy page actually
 * renders this variant — i.e. when the memecoin flag is on. A flag-off page
 * renders the plain {@link TokenDetailsStickyFooter} and never mounts these
 * hooks, so it fires no Social/profile/open-position requests and shows no
 * position line (today's footer). The line is appended once it resolves; the
 * action buttons render immediately either way.
 */
const TokenDetailsStickyFooterWithTraderPosition: React.FC<
  Omit<
    React.ComponentProps<typeof TokenDetailsStickyFooter>,
    'traderPositionPnl'
  > & {
    /** Identity of the token on screen; resets the expanded state when it changes. */
    tokenKey: string;
  }
> = ({ tokenKey, ...footerProps }) => {
  const { traderPositionPnl } = useTraderPositionPnl({
    token: footerProps.token,
    tokenKey,
  });

  return (
    <TokenDetailsStickyFooter
      {...footerProps}
      reserveTraderPositionLayout
      traderPositionPnl={traderPositionPnl}
    />
  );
};

const isOrderLookupEnabledForChain = (
  flags: { enabled?: boolean; enabledChainIds?: string[] } | undefined,
  chainId: string | undefined,
): boolean =>
  Boolean(
    flags?.enabled && chainId && flags.enabledChainIds?.includes(chainId),
  );

/**
 * TokenDetails component - Clean orchestrator that fetches data and sets layout.
 * All business logic is delegated to hooks and presentation to AssetOverviewContent.
 */
const TokenDetails: React.FC<{
  token: TokenDetailsRouteParams;
  onMarketInsightsDisplayResolved?: (params: {
    isDisplayed: boolean;
    severity: string | undefined;
  }) => void;
  onStickyButtonsResolved?: (
    shown: 'both' | 'buy' | 'swap' | 'money_swap' | 'money' | 'buy_sell' | null,
  ) => void;
  onCtaClicked?: () => void;
  onPerpsMarketResolved?: (result: {
    hasPerpsMarket: boolean;
    isLoading: boolean;
  }) => void;
}> = ({
  token,
  onMarketInsightsDisplayResolved,
  onStickyButtonsResolved,
  onCtaClicked,
  onPerpsMarketResolved,
}) => {
  const { styles } = useStyles(styleSheet, {});
  const navigation = useNavigation<AppNavigationProp>();
  useAddNetworkIfMissingQuery({ chainId: token.chainId });
  const { trackEvent, createEventBuilder } = useAnalytics();

  const shareSheetRef = useRef<ShareTokenBottomSheetControllerRef>(null);
  const { variant: quickBuyEntrypointVariant } = useABTest(
    SWAPS5094_QUICK_BUY_ENTRYPOINTS_AB_KEY,
    SWAPS5094_QUICK_BUY_ENTRYPOINTS_VARIANTS,
    SWAPS5094_QUICK_BUY_ENTRYPOINTS_EXPOSURE_METADATA,
  );
  const { onQuickBuyPress, openQuickBuy, quickBuySheet } = useStickyQuickBuy({
    token,
    source: 'asset_details',
  });
  const caip19AssetId = useTokenCaipAssetId(token);

  // Port the memecoin TDP V1 position line to the legacy page, gated on the
  // same flag. Flag off renders the plain footer, so the position machinery
  // (Social/profile/open-position) is never mounted — today's footer.
  const isMemecoinTdpEnabled = useSelector(selectAssetsMemecoinTdpV1Enabled);
  const traderPositionTokenKey = `${token.chainId ?? ''}:${token.address ?? ''}:${token.symbol ?? ''}`;

  const shareUrl = useMemo(
    () =>
      caip19AssetId
        ? `https://link.metamask.io/asset?assetId=${encodeURIComponent(caip19AssetId)}`
        : null,
    [caip19AssetId],
  );

  const getSelectedAccountByScope = useSelector(
    selectSelectedInternalAccountByScope,
  );
  const walletAddress = getSelectedAccountByScope(EVM_SCOPE)?.address;
  const limitOrderFeatureFlags = useSelector(
    selectBridgeLimitOrderFeatureFlags,
  );
  const recurringBuyFeatureFlags = useSelector(
    selectBridgeRecurringBuyFeatureFlags,
  );
  const orderAssetChainId = useMemo(() => {
    if (!caip19AssetId) return undefined;
    try {
      return parseCaipAssetType(caip19AssetId).chainId;
    } catch {
      return undefined;
    }
  }, [caip19AssetId]);
  const isLimitOrderLookupEnabled = isOrderLookupEnabledForChain(
    limitOrderFeatureFlags,
    orderAssetChainId,
  );
  const isRecurringOrderLookupEnabled = isOrderLookupEnabledForChain(
    recurringBuyFeatureFlags,
    orderAssetChainId,
  );
  const hardwareTier = getHardwareTier();
  const networkTier = useNetworkTier();

  const handleShare = useCallback(() => {
    if (!shareUrl) {
      return;
    }

    trackEvent(
      createEventBuilder(MetaMetricsEvents.TOKEN_DETAILS_SHARED)
        .addProperties({
          chain_id: token.chainId,
          token_symbol: token.symbol,
          token_address: token.address,
        })
        .build(),
    );

    shareSheetRef.current?.open();
  }, [
    shareUrl,
    createEventBuilder,
    token.address,
    token.chainId,
    token.symbol,
    trackEvent,
  ]);

  const isPriceAlertsChainSupported =
    useIsPriceAlertsChainSupported(caip19AssetId);

  const {
    securityData,
    isLoading: isSecurityDataLoading,
    error: securityDataError,
    fetchedAt: securityFetchedAt,
  } = useTokenSecurityData({
    assetId: caip19AssetId,
    prefetchedData: token.securityData,
  });

  const networkConfigurationByChainId = useSelector((state: RootState) =>
    selectNetworkConfigurationByChainId(state, token.chainId),
  );
  const networkName = networkConfigurationByChainId?.name;

  const networkConfigurationsByChainId = useSelector(
    selectNetworkConfigurations,
  );
  const evmMultiChainCurrencyRates = useSelector(selectCurrencyRates);

  // The polled price drives the line chart and everything outside the balance
  // row and the candle header, exactly as on main. Streamed stats reach those
  // two through `marketStatsAssetId`.
  // The price poll only opens channels for holdings. The details page also
  // opens tokens from Explore, Trending, and Search.
  const marketStatsAssetIds = useMemo(
    () => (caip19AssetId ? [caip19AssetId] : []),
    [caip19AssetId],
  );
  useMarketStatsSubscription(marketStatsAssetIds);
  const {
    currentPrice,
    priceDiff,
    comparePrice,
    prices,
    isLoading,
    currentCurrency,
    timePeriod,
    setTimePeriod,
    chartNavigationButtons,
    hasInsufficientCoverage,
    historicalPricesApiMs,
    exchangeRateApiMs,
    spotMarketData,
  } = useTokenPrice({ token });
  const isOrderLookupEnabled = !(
    hardwareTier === 'LOW' &&
    networkTier === 'SLOW_CELLULAR' &&
    isLoading
  );
  const { mostRecentOrder } = useMostRecentOrder({
    walletAddress,
    assetId: caip19AssetId,
    isLimitOrderEnabled: isOrderLookupEnabled && isLimitOrderLookupEnabled,
    isRecurringOrderEnabled:
      isOrderLookupEnabled && isRecurringOrderLookupEnabled,
  });

  const { description: headerDescription, onScrollOffset } =
    useLivePriceHeaderDescription({ currentPrice, currentCurrency });

  // The glass header floats over the list and fades its backdrop in on scroll.
  const isGlassHeader =
    useSelector(selectTokenDetailsBrandRefreshEnabled) === true;
  const headerScrollY = useSharedValue(0);
  const safeAreaInsets = useSafeAreaInsets();
  const { inset: headerInset, onLayout: handleHeaderLayout } =
    useHeaderGlassInset(isGlassHeader, safeAreaInsets.top);

  const pinnedTabBar = usePinnedTokenDetailsV1TabBar(headerScrollY);
  const { onScrollOffset: onPinnedScroll, onTabBarOffsetY } = pinnedTabBar;
  const handleScroll = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      const y = event.nativeEvent.contentOffset.y;
      headerScrollY.set(y);
      onScrollOffset(y);
      onPinnedScroll(y);
    },
    [headerScrollY, onScrollOffset, onPinnedScroll],
  );
  const {
    scrollViewRef,
    handleScroll: onScroll,
    handleTabBarLayout,
    clampScrollToTabBar,
  } = useTokenDetailsV1ScrollStabilization({
    onScroll: handleScroll,
    topInset: headerInset,
  });
  const [viewportHeight, setViewportHeight] = useState(0);
  const [tabBarHeight, setTabBarHeight] = useState(0);
  const [footerHeight, setFooterHeight] = useState(0);
  const handleScrollLayout = useCallback((event: LayoutChangeEvent) => {
    setViewportHeight(event.nativeEvent.layout.height);
  }, []);
  const handleTabSlotLayout = useCallback(
    (event: LayoutChangeEvent) => {
      const { y, height } = event.nativeEvent.layout;
      const offset = Math.max(0, y - headerInset);
      setTabBarHeight(height);
      onTabBarOffsetY(offset);
      handleTabBarLayout(event);
    },
    [handleTabBarLayout, headerInset, onTabBarOffsetY],
  );

  const { handleFeedCopyTrade, feedCopyTradeSheet } =
    useTokenDetailsFeedCopyTrade();
  const topHolders = securityData?.financialStats?.topHolders;
  const { tabConfigOrder, showFeedTab, showHoldersTab } =
    useTokenDetailsSocialTabs({
      caip19AssetId,
      orderAssetChainId,
      topHolders,
      symbol: token.symbol,
    });
  const isSduiEnabled = useSelector(selectSduiTokenDetailsEnabled);
  const { data: tdpSdui } = useTdpSduiSpec({
    assetId: caip19AssetId,
    enabled: isSduiEnabled,
  });
  const effectiveTabConfigOrder =
    isSduiEnabled && tdpSdui?.tabs ? tdpSdui.tabs : tabConfigOrder;
  const tabs = useMemo<TokenDetailsV1TabKey[]>(() => {
    const visibleTabs = effectiveTabConfigOrder.filter((tab) => {
      if (tab === 'feed') return showFeedTab;
      if (tab === 'holders') return showHoldersTab;
      return true;
    });
    const coreTabs = ['overview', 'security'] as const;
    return [
      ...visibleTabs,
      ...coreTabs.filter((tab) => !visibleTabs.includes(tab)),
    ];
  }, [showFeedTab, showHoldersTab, effectiveTabConfigOrder]);
  const landingTab = tabs[0];
  const userPickedTabRef = useRef(false);
  const recordTabPick = useCallback((): void => {
    userPickedTabRef.current = true;
  }, []);
  const { activeTab, activateTab, mountedTabs, swipeGesture } =
    useTokenDetailsV1Tabs({
      initialTab: landingTab,
      tabs,
      onTabChange: clampScrollToTabBar,
      onSwipeTab: recordTabPick,
    });
  const selectedTab = tabs.includes(activeTab) ? activeTab : landingTab;
  useEffect(() => {
    if (
      selectedTab !== activeTab ||
      (!userPickedTabRef.current && activeTab !== landingTab)
    ) {
      activateTab(landingTab);
    }
  }, [activeTab, activateTab, landingTab, selectedTab]);
  const isFeedActive = selectedTab === 'feed';
  const isOffline = networkTier === 'NONE';
  const allowFeedMotion =
    !isOffline && hardwareTier !== 'LOW' && networkTier !== 'SLOW_CELLULAR';
  const handleTabPress = useCallback(
    (tab: TokenDetailsV1TabKey) => {
      recordTabPick();
      trackEvent(
        createEventBuilder(MetaMetricsEvents.TOKEN_DETAILS_TAB_VIEWED)
          .addProperties({ ...getTdpAnalyticsBase(token, null), tab_name: tab })
          .build(),
      );
      activateTab(tab);
    },
    [activateTab, createEventBuilder, recordTabPick, token, trackEvent],
  );

  const [explainer, setExplainer] = useState<ExplainerCopy | null>(null);
  const handleExplain = useCallback((row: SecurityRowKey) => {
    setExplainer(EXPLAINER_KEYS_BY_ROW[row]);
  }, []);
  const handleExplainAttribution = useCallback(
    () => setExplainer(SECURITY_ATTRIBUTION_EXPLAINER),
    [],
  );
  const closeExplainer = useCallback(() => setExplainer(null), []);
  const openContractDetails = useCallback(() => {
    navigation.navigate(Routes.CONTRACT_SECURITY, {
      token,
      tdpVersion: 'v2',
      tokenCategory: 'standard',
    });
  }, [navigation, token]);
  const securityFacts = useSecurityFacts({
    securityData,
    isLoading: isSecurityDataLoading,
    error: securityDataError,
  });
  const cachedPrice = useSelector((state: RootState) =>
    caip19AssetId ? getAssetsPrice(state)?.[caip19AssetId] : undefined,
  );
  const marketData =
    spotMarketData ??
    (cachedPrice?.assetPriceType === 'fungible' ? cachedPrice : null);
  const tokenStats = useTokenStats({
    marketData: marketData ?? null,
    isMarketDataLoading: !marketData && isLoading,
    securityData,
    currentCurrency,
  });
  const fetchedMinutesAgo = useElapsedTime({
    since: selectedTab === 'security' ? securityFetchedAt : undefined,
  });

  const hasEndedAssetDetailsTraceRef = useRef(false);

  useEffect(() => {
    if (hasEndedAssetDetailsTraceRef.current || isLoading) {
      return;
    }
    hasEndedAssetDetailsTraceRef.current = true;
    endTrace({
      name: TraceName.AssetDetails,
      data: {
        ...(caip19AssetId ? { asset_id: caip19AssetId } : {}),
        ...(historicalPricesApiMs !== undefined
          ? { historical_prices_api_ms: historicalPricesApiMs }
          : {}),
        ...(exchangeRateApiMs !== undefined
          ? { exchange_rate_api_ms: exchangeRateApiMs }
          : {}),
      },
    });
  }, [isLoading, caip19AssetId, historicalPricesApiMs, exchangeRateApiMs]);

  // If the screen unmounts before price data finishes loading, close the
  // pending span here instead of leaving it open. Otherwise it stays pending
  // until the next `AssetDetails` trace is started (e.g. opening another
  // asset), which silently finishes it as a normal completion with a
  // duration measuring time-until-next-open and no API timing data,
  // skewing Asset Details performance metrics.
  useEffect(
    () => () => {
      if (hasEndedAssetDetailsTraceRef.current) {
        return;
      }
      hasEndedAssetDetailsTraceRef.current = true;
      endTrace({ name: TraceName.AssetDetails });
    },
    [],
  );

  const currentPriceUsd = useMemo(() => {
    if (!Number.isFinite(currentPrice)) {
      return null;
    }
    return (
      calcUsdAmountFromFiat({
        tokenFiatValue: currentPrice,
        chainId: token.chainId ?? undefined,
        networkConfigurationsByChainId,
        evmMultiChainCurrencyRates,
      }) ?? null
    );
  }, [
    currentPrice,
    token.chainId,
    networkConfigurationsByChainId,
    evmMultiChainCurrencyRates,
  ]);

  const refreshTronAssets = useFreshTronAssets(token.chainId);
  useFocusEffect(
    useCallback(() => {
      if (isTronNativeToken(token)) {
        refreshTronAssets().catch(() => undefined);
      }
    }, [refreshTronAssets, token]),
  );

  const {
    balance,
    balanceAmount,
    fiatBalance,
    balanceFiatUsd,
    tokenFormattedBalance,
    stakedTrxAsset,
    inLockPeriodBalance,
    readyForWithdrawalBalance,
  } = useTokenBalance(token, { calculateUsdBalance: true });

  const hasBalanceValue = Boolean(balance) && balance !== '0';
  const isNativeToken = Boolean(token.isETH || token.isNative);
  const privacyMode = useSelector(selectPrivacyMode);
  const moneyAssetOverviewCtas = useMoneyAssetOverviewCtas({
    asset: token,
    balanceFiatUsd,
    hasBalance: hasBalanceValue,
  });
  const isMoneyFooterCtaActive =
    moneyAssetOverviewCtas.isFooterCtaLoading ||
    moneyAssetOverviewCtas.isFooterCtaVisible;
  const trackActionTapped = useTokenDetailsActionTracking({
    token,
    hasBalance: hasBalanceValue,
    severity: securityData?.resultType,
  });

  const { onBuy, onSend, onReceive } = useTokenActions({
    token,
    networkName,
    tdpVersion: 'v2',
  });

  const { moneyBalanceCta, moneyBalanceDescription } = useMemo(() => {
    if (moneyAssetOverviewCtas.isBalanceCtaLoading) {
      return {
        moneyBalanceCta: <MoneyAssetOverviewBalanceCtaSkeleton />,
        moneyBalanceDescription: (
          <MoneyAssetOverviewBalanceDescriptionSkeleton />
        ),
      };
    }

    if (
      !moneyAssetOverviewCtas.isBalanceCtaVisible ||
      moneyAssetOverviewCtas.apyPercent === undefined ||
      moneyAssetOverviewCtas.projectedEarningsFormatted === undefined
    ) {
      return {
        moneyBalanceCta: undefined,
        moneyBalanceDescription: undefined,
      };
    }

    return {
      moneyBalanceCta: (
        <MoneyAssetOverviewBalanceCta
          onStartEarning={moneyAssetOverviewCtas.onBalancePress}
        />
      ),
      moneyBalanceDescription: (
        <MoneyAssetOverviewBalanceDescription
          privacyMode={privacyMode}
          projectedEarnings={moneyAssetOverviewCtas.projectedEarningsFormatted}
          tokenSymbol={token.symbol}
        />
      ),
    };
  }, [
    moneyAssetOverviewCtas.apyPercent,
    moneyAssetOverviewCtas.isBalanceCtaLoading,
    moneyAssetOverviewCtas.isBalanceCtaVisible,
    moneyAssetOverviewCtas.onBalancePress,
    moneyAssetOverviewCtas.projectedEarningsFormatted,
    privacyMode,
    token.symbol,
  ]);

  const handleBuy = useCallback(() => {
    onCtaClicked?.();
    onBuy().catch((error) => {
      Logger.error(error, 'TokenDetails: buy failed');
    });
  }, [onBuy, onCtaClicked]);

  const handleSend = useCallback(async () => {
    onCtaClicked?.();
    await onSend();
  }, [onSend, onCtaClicked]);

  const handlePriceAlertPress = useCallback(() => {
    if (!caip19AssetId) {
      return;
    }
    navigation.navigate(Routes.MANAGE_PRICE_ALERTS, {
      symbol: token.symbol,
      ticker: token.ticker,
      currentPrice: currentPriceUsd ?? 0,
      currentCurrency: 'usd',
      assetId: caip19AssetId,
    });
  }, [navigation, token.symbol, token.ticker, currentPriceUsd, caip19AssetId]);

  const handleBackPress = useCallback(() => {
    navigation.goBack();
  }, [navigation]);

  const handleCopyAddress = useCallback(() => {
    trackActionTapped(TokenDetailsAction.CopyTokenAddress);
  }, [trackActionTapped]);

  const starButton = useMemo(
    () => (
      <WatchlistStarButton
        assetId={caip19AssetId}
        assetType={isNativeToken ? 'native' : 'erc20'}
        hasBalance={hasBalanceValue}
        source="token_details"
      />
    ),
    [caip19AssetId, isNativeToken, hasBalanceValue],
  );

  const moneyDepositCta = useMemo(
    () =>
      isMoneyFooterCtaActive
        ? {
            isLoading: moneyAssetOverviewCtas.isFooterCtaLoading,
            label: moneyAssetOverviewCtas.footerLabelLocalized,
            onPress: moneyAssetOverviewCtas.onFooterPress,
          }
        : undefined,
    [
      isMoneyFooterCtaActive,
      moneyAssetOverviewCtas.isFooterCtaLoading,
      moneyAssetOverviewCtas.footerLabelLocalized,
      moneyAssetOverviewCtas.onFooterPress,
    ],
  );

  const renderTabs = (overview: React.ReactNode) => (
    <>
      <View
        {...pinnedTabBar.inFlowProps}
        onLayout={handleTabSlotLayout}
        testID={TokenDetailsIds.tabBarSlot}
      >
        <TokenDetailsV1TabBar
          activeTab={selectedTab}
          onTabPress={handleTabPress}
          tabs={tabs}
        />
      </View>
      <GestureDetector gesture={swipeGesture}>
        <View
          collapsable={false}
          style={{
            minHeight: Math.max(
              0,
              viewportHeight - tabBarHeight - headerInset - footerHeight,
            ),
          }}
          testID={TokenDetailsIds.tabContent}
        >
          <View
            style={
              selectedTab === 'overview' ? undefined : HIDDEN_TAB_PAGE_STYLE
            }
            testID={TokenDetailsIds.tabPage('overview')}
          >
            {isSduiEnabled && caip19AssetId ? (
              <Box className="px-4 pb-6 pt-5">
                <SduiOverviewSectionsContainer
                  assetId={caip19AssetId}
                  vsCurrency={currentCurrency}
                  balanceState={{
                    asset: token,
                    tokenName: token.name || token.symbol,
                    mainBalance: fiatBalance ?? '',
                    secondaryBalance: tokenFormattedBalance,
                    privacyMode,
                  }}
                  onCopyAddress={handleCopyAddress}
                  fallback={overview}
                />
              </Box>
            ) : (
              overview
            )}
            <ActivitySection token={token} includeNonEvm showEvmFooter />
          </View>
          {showFeedTab && caip19AssetId !== null && mountedTabs.has('feed') && (
            <View
              style={isFeedActive ? undefined : HIDDEN_TAB_PAGE_STYLE}
              testID={TokenDetailsIds.tabPage('feed')}
            >
              {isOffline ? (
                <Text variant={TextVariant.BodyMd} className="p-4">
                  {strings('offline_mode.title')}
                </Text>
              ) : (
                <TokenDetailsFeedTab
                  key={caip19AssetId}
                  assetId={caip19AssetId}
                  onCopyTrade={handleFeedCopyTrade}
                  token={token}
                  hasBalance={hasBalanceValue}
                  isActive={isFeedActive}
                  animateEmptyState={allowFeedMotion && isFeedActive}
                />
              )}
            </View>
          )}
          {selectedTab === 'holders' && topHolders && (
            <View testID={TokenDetailsIds.tabPage('holders')}>
              <TokenSecurityHoldersTab
                chainId={orderAssetChainId ?? token.chainId}
                holders={topHolders}
                holdersCount={tokenStats[TokenStatKey.Holders]?.value}
                topTen={tokenStats[TokenStatKey.Top10]?.value}
              />
            </View>
          )}
          {selectedTab === 'security' && (
            <View testID={TokenDetailsIds.tabPage('security')}>
              {isSduiEnabled && tdpSdui?.securitySpec ? (
                <SduiSurface
                  spec={tdpSdui.securitySpec}
                  className="px-4 pb-6 pt-4"
                  handlers={{
                    explainRow: (params) => {
                      if (typeof params?.rowKey === 'string') {
                        handleExplain(params.rowKey as SecurityRowKey);
                      }
                    },
                  }}
                />
              ) : (
                <SecurityTab
                  facts={securityFacts}
                  stats={tokenStats}
                  onExplain={handleExplain}
                  onOpenContractDetails={openContractDetails}
                  onExplainAttribution={handleExplainAttribution}
                  fetchedMinutesAgo={fetchedMinutesAgo}
                />
              )}
            </View>
          )}
        </View>
      </GestureDetector>
    </>
  );

  const overviewContent = (
    <AssetOverviewContent
      token={token}
      balance={balance}
      balanceCta={moneyBalanceCta}
      balanceDescription={moneyBalanceDescription}
      balancePriceChangeOverride={
        moneyAssetOverviewCtas.isBalanceCtaVisible &&
        moneyAssetOverviewCtas.apyPercent !== undefined
          ? strings('money.asset_overview.balance_cta.earn_apy', {
              apy: moneyAssetOverviewCtas.apyPercent,
            })
          : undefined
      }
      balancePriceChangeOverrideColor={
        moneyAssetOverviewCtas.isBalanceCtaVisible
          ? TextColor.Success
          : undefined
      }
      mainBalance={fiatBalance ?? ''}
      balanceAmount={balanceAmount}
      marketStatsAssetId={caip19AssetId ?? undefined}
      secondaryBalance={tokenFormattedBalance}
      currentPrice={currentPrice}
      priceDiff={priceDiff}
      comparePrice={comparePrice}
      prices={prices}
      isLoading={isLoading}
      hasInsufficientCoverage={hasInsufficientCoverage}
      timePeriod={timePeriod}
      setTimePeriod={setTimePeriod}
      chartNavigationButtons={chartNavigationButtons}
      currentCurrency={currentCurrency}
      onBuy={handleBuy}
      onSend={handleSend}
      onReceive={onReceive}
      onMarketInsightsDisplayResolved={onMarketInsightsDisplayResolved}
      securityData={securityData}
      renderTabs={renderTabs}
      headerSpacer={
        headerInset > 0 && (
          <View
            style={{ height: headerInset }}
            testID={TokenDetailsTestIds.HEADER_SPACER}
          />
        )
      }
      onExitAction={onCtaClicked}
      onPerpsMarketResolved={onPerpsMarketResolved}
      mostRecentOrder={mostRecentOrder}
      stakedTrxAsset={stakedTrxAsset}
      inLockPeriodBalance={inLockPeriodBalance}
      readyForWithdrawalBalance={readyForWithdrawalBalance}
    />
  );

  return (
    <View style={styles.wrapper}>
      <View style={styles.content} testID={TokenDetailsTestIds.CONTENT}>
        <TokenDetailsInlineHeader
          token={token}
          securityData={securityData}
          tdpVersion="v2"
          onBackPress={handleBackPress}
          onSharePress={handleShare}
          starButton={starButton}
          onPriceAlertPress={
            isPriceAlertsChainSupported &&
            (currentPriceUsd ?? 0) > 0 &&
            caip19AssetId
              ? handlePriceAlertPress
              : undefined
          }
          onCopyAddress={handleCopyAddress}
          description={headerDescription}
          isGlass={isGlassHeader}
          onLayout={handleHeaderLayout}
          scrollY={headerScrollY}
        />

        <PriceChartProvider>
          <View style={styles.scrollArea}>
            <PriceChartContext.Consumer>
              {({ isChartBeingTouched }) => (
                <ScrollView
                  ref={scrollViewRef}
                  style={styles.contentScroll}
                  contentContainerStyle={{ paddingBottom: footerHeight }}
                  onScroll={onScroll}
                  onLayout={handleScrollLayout}
                  scrollEnabled={!isChartBeingTouched}
                  scrollEventThrottle={16}
                  showsVerticalScrollIndicator={false}
                  testID={ActivitiesViewSelectorsIDs.CONTAINER}
                >
                  {overviewContent}
                </ScrollView>
              )}
            </PriceChartContext.Consumer>
            <Animated.View
              style={[styles.pinnedTabBar, pinnedTabBar.pinnedStyle]}
              {...pinnedTabBar.pinnedProps}
              testID={TokenDetailsIds.pinnedTabBarOverlay}
            >
              <TokenDetailsV1TabBar
                activeTab={selectedTab}
                onTabPress={handleTabPress}
                tabs={tabs}
                topInset={headerInset}
                isPinnedCopy
              />
            </Animated.View>
          </View>
        </PriceChartProvider>
      </View>
      {/* Outside the isolated content, so its sheets open above the glass header. */}
      {isMemecoinTdpEnabled ? (
        <TokenDetailsStickyFooterWithTraderPosition
          token={token}
          securityData={securityData}
          balanceFiatUsd={balanceFiatUsd}
          networkName={networkName}
          currentTokenBalance={balance}
          hasTokenBalance={hasBalanceValue}
          moneyDepositCta={moneyDepositCta}
          onStickyButtonsResolved={onStickyButtonsResolved}
          sourcePage="TokenDetailsView"
          onSwapPress={onCtaClicked}
          onBuyPress={onCtaClicked}
          onQuickBuyPress={onQuickBuyPress}
          quickBuyTestID={TokenOverviewSelectorsIDs.QUICK_BUY_BUTTON}
          quickBuyEntrypointLayout={quickBuyEntrypointVariant.footerLayout}
          onOpenQuickBuy={openQuickBuy}
          tokenKey={traderPositionTokenKey}
          onFooterLayout={setFooterHeight}
        />
      ) : (
        <TokenDetailsStickyFooter
          token={token}
          securityData={securityData}
          balanceFiatUsd={balanceFiatUsd}
          networkName={networkName}
          currentTokenBalance={balance}
          hasTokenBalance={hasBalanceValue}
          moneyDepositCta={moneyDepositCta}
          onStickyButtonsResolved={onStickyButtonsResolved}
          sourcePage="TokenDetailsView"
          onSwapPress={onCtaClicked}
          onBuyPress={onCtaClicked}
          onQuickBuyPress={onQuickBuyPress}
          quickBuyTestID={TokenOverviewSelectorsIDs.QUICK_BUY_BUTTON}
          quickBuyEntrypointLayout={quickBuyEntrypointVariant.footerLayout}
          onOpenQuickBuy={openQuickBuy}
          onFooterLayout={setFooterHeight}
        />
      )}

      {explainer && (
        <TokenExplainerSheet
          title={strings(explainer.title)}
          description={strings(explainer.description)}
          onClose={closeExplainer}
        />
      )}
      {shareUrl && (
        <ShareTokenBottomSheetController
          ref={shareSheetRef}
          shareUrl={shareUrl}
          token={token}
          currentPrice={currentPrice}
          priceDiff={priceDiff}
          comparePrice={comparePrice}
          currentCurrency={currentCurrency}
          securityData={securityData}
          networkName={networkName}
        />
      )}
      {quickBuySheet}
      {feedCopyTradeSheet}
    </View>
  );
};

/**
 * Legacy Token Details page.
 *
 * Owns the analytics lifecycle (TOKEN_DETAILS_OPENED / TOKEN_DETAILS_CLOSED)
 * and the perps / sticky-button / market-insights state that gates it. All of
 * it is specific to this page, so none of it runs for a V1 variant.
 */
const TokenDetailsLegacy: React.FC<{ token: TokenDetailsRouteParams }> = ({
  token,
}) => {
  const navigation = useNavigation<AppNavigationProp>();

  const [perpsMarket, setPerpsMarket] = useState<{
    hasPerpsMarket: boolean;
    isLoading: boolean;
  }>({ hasPerpsMarket: false, isLoading: true });
  const { hasPerpsMarket, isLoading: isPerpsMarketLoading } = perpsMarket;

  // undefined = not yet resolved; null = footer won't render; string = resolved value
  const [resolvedStickyButtons, setResolvedStickyButtons] = useState<
    | 'both'
    | 'buy'
    | 'swap'
    | 'money_swap'
    | 'money'
    | 'buy_sell'
    | null
    | undefined
  >(undefined);

  const trackTokenDetailsOpened = useTokenDetailsOpenedTracking(token);

  const { trackEvent, createEventBuilder } = useAnalytics();
  const openedAtRef = useRef<number>(Date.now());
  const closeSourceRef = useRef<TokenDetailsExitAction | null>(null);

  const firedRef = useRef(false);

  const fireClosedRef = useRef<() => void>(() => undefined);
  useLayoutEffect(() => {
    fireClosedRef.current = () => {
      if (firedRef.current) return;
      firedRef.current = true;

      trackEvent(
        createEventBuilder(MetaMetricsEvents.TOKEN_DETAILS_CLOSED)
          .addProperties({
            chain_id: token.chainId,
            token_symbol: token.symbol,
            token_address: token.address,
            exit_action: closeSourceRef.current ?? 'back_navigation',
            time_on_screen_ms: Date.now() - openedAtRef.current,
          })
          .build(),
      );
    };
  });

  useEffect(() => {
    // On iOS, `inactive` is transient (Control Center, notifications, Face ID, etc.)
    // and does not background the app. Only `background` means the user left the app.
    // Returning from background may pass through `inactive` before `active`; preserve
    // `lastAppState` across that intermediate state (see AppStateEventListener).
    let lastAppState = AppState.currentState;

    const subscription = AppState.addEventListener('change', (nextAppState) => {
      const prevAppState = lastAppState;

      if (nextAppState === 'background') {
        closeSourceRef.current = 'app_backgrounded';
        fireClosedRef.current();
      } else if (nextAppState === 'active' && prevAppState === 'background') {
        closeSourceRef.current = null;
        openedAtRef.current = Date.now();
        firedRef.current = false;
      }

      if (!(nextAppState === 'inactive' && prevAppState === 'background')) {
        lastAppState = nextAppState;
      }
    });

    return () => {
      subscription.remove();
    };
  }, []);

  // Fire on back-button / stack pop (screen actually removed, not just blurred by a modal)
  useEffect(() => {
    const unsubscribe = navigation.addListener('beforeRemove', () => {
      fireClosedRef.current();
    });

    return unsubscribe;
  }, [navigation]);

  // Fire on CTA-driven blur (screen stays in stack but loses focus to a new route)
  useFocusEffect(
    useCallback(() => {
      closeSourceRef.current = null;
      openedAtRef.current = Date.now();
      firedRef.current = false;

      return () => {
        if (closeSourceRef.current === 'cta_clicked') {
          fireClosedRef.current();
        }
      };
    }, []),
  );

  /**
   * Defer TOKEN_DETAILS_OPENED until both market insights and perps market
   * data have settled. Using plain state instead of ref+nonce keeps
   * `handleMarketInsightsDisplayResolved` stable (setState identity is
   * guaranteed by React) so the child effect in AssetOverviewContent
   * doesn't re-trigger.
   */
  const [pendingInsights, setPendingInsights] = useState<{
    tokenKey: string;
    isDisplayed: boolean;
    severity: string | undefined;
  } | null>(null);

  const tokenKey = `${token.chainId ?? ''}:${token.address ?? ''}:${token.symbol ?? ''}`;

  // Reset perps market state when the token changes so stale results from a
  // previously viewed token never reach TOKEN_DETAILS_OPENED for the new one.
  const [prevTokenKey, setPrevTokenKey] = useState<string | null>(null);
  if (prevTokenKey !== tokenKey) {
    setPrevTokenKey(tokenKey);
    if (perpsMarket.hasPerpsMarket || !perpsMarket.isLoading) {
      setPerpsMarket({ hasPerpsMarket: false, isLoading: true });
    }
  }

  const handleMarketInsightsDisplayResolved = useCallback(
    (payload: { isDisplayed: boolean; severity: string | undefined }) => {
      setPendingInsights({
        tokenKey,
        ...payload,
      });
    },
    [tokenKey],
  );

  useEffect(() => {
    if (!pendingInsights) {
      return;
    }
    if (pendingInsights.tokenKey !== tokenKey) {
      // Ignore stale payloads from a previously viewed token.
      setPendingInsights(null);
      return;
    }
    if (isPerpsMarketLoading) {
      return;
    }
    if (resolvedStickyButtons === undefined) {
      // Wait until sticky buttons have settled before firing the event.
      return;
    }
    trackTokenDetailsOpened({
      isMarketInsightsDisplayed: pendingInsights.isDisplayed,
      severity: pendingInsights.severity,
      hasPerpsMarket,
      stickyButtonsShown: resolvedStickyButtons ?? undefined,
    });
    setPendingInsights(null);
  }, [
    pendingInsights,
    hasPerpsMarket,
    isPerpsMarketLoading,
    resolvedStickyButtons,
    tokenKey,
    trackTokenDetailsOpened,
  ]);

  const handleCtaClicked = useCallback(() => {
    closeSourceRef.current = 'cta_clicked';
    fireClosedRef.current();
  }, []);

  return (
    <TokenDetails
      key={tokenKey}
      token={token}
      onMarketInsightsDisplayResolved={handleMarketInsightsDisplayResolved}
      onStickyButtonsResolved={setResolvedStickyButtons}
      onCtaClicked={handleCtaClicked}
      onPerpsMarketResolved={setPerpsMarket}
    />
  );
};

export const TokenDetailsLegacyRouteWrapper: React.FC = () => {
  const route = useRoute();
  const token = route.params as TokenDetailsRouteParams;

  return <TokenDetailsLegacy token={token} />;
};

/**
 * TokenDetailsRouteWrapper screen
 *
 * Reads the token from React Navigation route.params and picks the page to
 * render. Swapping component types rather than returning early keeps the two
 * pages' hooks fully independent: neither page's hooks run for the other, and
 * Swapping component types keeps the two pages' hooks fully independent.
 */
export const TokenDetailsRouteWrapper: React.FC = () => {
  const route = useRoute();
  const token = route.params as TokenDetailsRouteParams;
  const { variant, isLoading, asset } = useTokenDetailsVariant(token);
  usePrefetchTokenDetails(token);
  const pageToken = { ...token, ...asset };

  if (isLoading) {
    return <TokenDetailsPagePending token={token} />;
  }

  // Only the V1 branch is wrapped. The legacy page is a sibling here rather
  // than a child, which is what keeps it on the prod price API without
  // needing to read the flag or pass anything down.
  return variant ? (
    <PriceApiHostProvider>
      <TokenDetailsV1 token={pageToken} variant={variant} />
    </PriceApiHostProvider>
  ) : (
    <TokenDetailsLegacy token={pageToken} />
  );
};

export { TokenDetailsLegacy, TokenDetailsRouteWrapper as TokenDetails };
