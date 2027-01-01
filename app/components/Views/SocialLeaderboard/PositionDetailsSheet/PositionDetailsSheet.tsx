import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  Platform,
  View,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { ScrollView } from 'react-native-gesture-handler';
import { useNavigation } from '@react-navigation/native';
import { useSelector, useStore } from 'react-redux';
import type { RootState } from '../../../../reducers';
import {
  useSafeAreaFrame,
  useSafeAreaInsets,
} from 'react-native-safe-area-context';
import {
  BottomSheet,
  Box,
  type BottomSheetRef,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import {
  getPerpsDisplaySymbol,
  PERPS_EVENT_VALUE,
  type PerpsMarketData,
  type Position,
} from '@metamask/perps-controller';
import { formatAddressToAssetId } from '@metamask/bridge-controller';
import { parseCaipChainId } from '@metamask/utils';
import { strings } from '../../../../../locales/i18n';
import Routes from '../../../../constants/navigation/Routes';
import type { AppNavigationProp } from '../../../../core/NavigationService/types';
import { useParams } from '../../../../util/navigation/navUtils';
import { useNetworkTier } from '../../../../hooks/useNetworkTier';
import { selectPerpsEnabledFlag } from '../../../UI/Perps/selectors/featureFlags';
import { useIsCopyTradeAllowed } from '../../../UI/SocialFeed/hooks/useIsCopyTradeAllowed';
import type { TokenPrice } from '../../../hooks/useTokenHistoricalPrices';
import { toAssetId } from '../../../UI/Bridge/hooks/useAssetMetadata/utils';
import { useIsMemeToken } from '../../../UI/TokenDetails/hooks/useIsMemeToken';
import { toFeedAssetId } from '../../../UI/SocialFeed/data/socialFeedSource';
import TraderPositionQuickBuy, {
  positionToQuickBuyTarget,
} from '../../../UI/QuickBuy';
import { useQuickBuySetup } from '../../../UI/QuickBuy/hooks/useQuickBuySetup';
import { usePositionTokenBalance } from '../../../UI/QuickBuy/hooks/usePositionTokenBalance';
import type { QuickBuyTradeMode } from '../../../UI/QuickBuy/types';
import { EnsureAccessRestricted } from '../../../UI/Compliance/contexts/AccessRestrictedContext';
import { SocialFeedSurfaceProvider } from '../../../UI/SocialFeed/SocialFeedSurface';
import { useOpenPerpsOrder } from '../../../UI/SocialFeed/hooks/useOpenPerpsOrder';
import { chainNameToId } from '../../../UI/SocialFeed/utils/chainMapping';
import type { PerpDirection } from '../../../UI/SocialFeed/utils/perp';
import { useRequireSocialProfileOnboarding } from '../hooks/useRequireSocialProfileOnboarding';
import { useMyProfile } from '../MyProfileView/hooks';
import { navigateToSocialV1Profile } from '../navigation/navigateToSocialV1Profile';
import { useSocialTermsGate } from '../terms/useSocialTermsGate';
import {
  buildSocialTradeOgImageRequest,
  fetchPerpOgSeries,
  getEarliestTradeMs,
} from '../navigation/socialOgImageCards';
import { logSocialOgShare } from '../navigation/socialOgShareLog';
import { buildSocialPositionOpenGraph } from '../navigation/socialShareOpenGraph';
import {
  shareSocialTraderPosition,
  type SocialShareCardContext,
} from '../navigation/socialTraderDeeplink';
import { useSocialShareInProgress } from '../navigation/useSocialShareInProgress';
import {
  SocialEvent,
  getSocialEventSource,
  useSocialAnalytics,
  useSocialScreenAnalytics,
} from '../analytics';
import type {
  SocialBlockedHandler,
  SocialGate,
} from '../analytics/socialEvents';
import { resolveQuickBuyOriginalEntryPointFromPositionSource } from '../../../UI/QuickBuy/analytics/resolveQuickBuyOriginalEntryPoint';
import { buildSocialPositionAnalytics } from '../../../UI/SocialFeed/utils/socialPositionAnalytics';
import { playSelection } from '../../../../util/haptics';
import {
  formatAbbreviatedUsd,
  formatTradeUnitPrice,
} from '../../../UI/SocialFeed/utils/formatters';
import { deriveMarketCapPerPrice } from '../../../UI/SocialFeed/utils/toSocialV1FeedItem';
import PositionSheetChart, {
  POSITION_SHEET_CHART_HEIGHT,
  type PositionSheetChartAxis,
} from './components/PositionSheetChart';
import PositionSheetChartControls, {
  type HeadlineValueMode,
} from './components/PositionSheetChartControls';
import PerpsHoldingFooter from './components/PerpsHoldingFooter';
import PositionSheetFooter from './components/PositionSheetFooter';
import PositionSheetHeader from './components/PositionSheetHeader';
import PositionSheetPriceHeader from './components/PositionSheetPriceHeader';
import PositionSheetTabs, {
  SWIPE_THRESHOLD,
} from './components/PositionSheetTabs';
import PositionSheetTradeSummary from './components/PositionSheetTradeSummary';
import { useLivePosition } from './hooks/useLivePosition';
import { usePositionSheetData } from './hooks/usePositionSheetData';
import { useChartLineReveal } from './hooks/useChartLineReveal';
import { formatChartTimestamp, type ChartPeriod } from './utils/chartWindow';
import {
  formatSheetAxisMarketCap,
  formatSheetAxisPrice,
} from './utils/axisLabels';
import type { PositionDetailsSheetParams } from './PositionDetailsSheet.types';
import { PositionDetailsSheetSelectorsIDs } from './PositionDetailsSheet.testIds';

/** Leaves a strip of the screen behind the sheet visible, like an iOS page sheet. */
const SHEET_HEIGHT_RATIO = 0.9;
const MIN_CHART_HEIGHT = 160;
const MAX_CHART_HEIGHT = 400;
/** Downward finger speed at the top that counts as a fling, in points per ms. */
const DISMISS_FLING_VELOCITY = 1;
const { BlockedReason, Interaction, Screen } = SocialEvent;

const addressesMatch = (
  left: string | null | undefined,
  right: string | null | undefined,
): boolean => {
  const normalizedLeft = left?.toLowerCase();
  const normalizedRight = right?.toLowerCase();
  return Boolean(
    normalizedLeft && normalizedRight && normalizedLeft === normalizedRight,
  );
};

/**
 * Social V1 position / trade details: the header, a self-drawing price line,
 * the trade summary, the post (when there is one) and the actions.
 */
const PositionDetailsSheet = () => {
  const navigation = useNavigation<AppNavigationProp>();
  const tw = useTailwind();
  const sheetRef = useRef<BottomSheetRef>(null);
  const {
    positionId,
    position: positionParam,
    author,
    isClosed: isClosedParam,
    isSnapshotLive,
    orderSource,
    quickBuySource,
    analyticsSource,
    shareSource,
    showBackButton = false,
  } = useParams<PositionDetailsSheetParams>();

  const live = useLivePosition({
    positionId,
    snapshot: positionParam,
    isSnapshotLive,
  });
  const { position } = live;

  // `null` (unknown) is treated as online; only a confirmed `NONE` skips the
  // price fetch and the line draw.
  const networkTier = useNetworkTier();
  const copyTradeAllowed = useIsCopyTradeAllowed();
  const store = useStore<RootState>();
  const isPerpsEnabled = useSelector(selectPerpsEnabledFlag);
  const isNetworkAvailable = networkTier !== 'NONE';

  // The caller's flag describes its snapshot; a newer copy carries its own.
  const data = usePositionSheetData(
    position,
    live.isRefreshed ? undefined : isClosedParam,
    { isNetworkAvailable },
  );
  const isChartLoading = data.isPricesLoading || live.isLoading;
  // One lookup per opened spot position. Perps and a confirmed offline tier
  // skip it. The query aborts when this sheet unmounts.
  const spotAssetId =
    data.isPerp || !position
      ? null
      : toFeedAssetId({
          chain: position.chain,
          tokenAddress: position.tokenAddress,
          tokenSymbol: position.tokenSymbol,
        });
  const { isMeme } = useIsMemeToken({
    assetId: spotAssetId,
    enabled: isNetworkAvailable && spotAssetId != null,
  });
  const reveal = useChartLineReveal({
    isChartReady: !isChartLoading,
    hasChartData: data.prices.length >= 2,
  });

  const { profile } = useMyProfile();
  const isOwnPost =
    (Boolean(profile?.profileId) && author.id === profile?.profileId) ||
    addressesMatch(author.address, profile?.linkedAccountAddress);

  const analyticsAsset = data.isPerp
    ? data.perpTradeSymbol
    : position?.tokenSymbol;
  const positionAnalytics = useMemo(
    () =>
      buildSocialPositionAnalytics({
        isPerp: data.isPerp,
        asset: analyticsAsset,
        direction: data.perpDirection,
        isClosed: data.isClosed,
        author,
      }),
    [analyticsAsset, author, data.isClosed, data.isPerp, data.perpDirection],
  );
  // The view waits for the position so it carries the asset and state.
  const trackInteraction = useSocialScreenAnalytics(
    Screen.POSITION_DETAILS_SHEET,
    {
      source: analyticsSource ?? orderSource,
      properties: positionAnalytics,
      outcome: position ? undefined : null,
    },
  );

  const [scrubPoint, setScrubPoint] = useState<TokenPrice | null>(null);
  const [headlineChoice, setHeadlineChoice] =
    useState<HeadlineValueMode | null>(null);
  const [headlinePositionId, setHeadlinePositionId] = useState(
    position?.positionId,
  );
  if (headlinePositionId !== position?.positionId) {
    setHeadlinePositionId(position?.positionId);
    setHeadlineChoice(null);
  }
  const [isTabsExpanded, setIsTabsExpanded] = useState(false);
  const { height: frameHeight } = useSafeAreaFrame();
  const { top: topInset } = useSafeAreaInsets();
  const sheetHeight = Math.round(
    Math.min(frameHeight * SHEET_HEIGHT_RATIO, frameHeight - topInset),
  );

  // Collapsed, the chart takes whatever height lands the tabs just above the
  // footer. The fit is measured only while collapsed so opening a tab never
  // resizes the chart.
  const [fitViewportHeight, setFitViewportHeight] = useState(0);
  const [fitRestHeight, setFitRestHeight] = useState(0);
  const chartHeight =
    fitViewportHeight > 0 && fitRestHeight > 0
      ? Math.min(
          Math.max(fitViewportHeight - fitRestHeight, MIN_CHART_HEIGHT),
          MAX_CHART_HEIGHT,
        )
      : POSITION_SHEET_CHART_HEIGHT;
  const renderedChartHeightRef = useRef(chartHeight);
  renderedChartHeightRef.current = chartHeight;

  const handleScrollLayout = useCallback(
    (event: LayoutChangeEvent) => {
      if (!isTabsExpanded) {
        setFitViewportHeight(Math.floor(event.nativeEvent.layout.height));
      }
    },
    [isTabsExpanded],
  );
  // Measured on the content itself, not the scroll content size, which the
  // Android overflow below pads.
  const handleContentLayout = useCallback(
    (event: LayoutChangeEvent) => {
      if (!isTabsExpanded) {
        setFitRestHeight(
          Math.ceil(event.nativeEvent.layout.height) -
            renderedChartHeightRef.current,
        );
      }
    },
    [isTabsExpanded],
  );

  // Android has no bounce, so content that fits never scrolls and the scroll
  // up below never fires. Collapsed, the content overflows by just enough to
  // cross the threshold.
  const scrollContentStyle = useMemo(
    () =>
      Platform.OS === 'android' && !isTabsExpanded && fitViewportHeight > 0
        ? { minHeight: fitViewportHeight + SWIPE_THRESHOLD + 1 }
        : undefined,
    [fitViewportHeight, isTabsExpanded],
  );

  // Scrolling up past the threshold opens the active tab.
  const handleScroll = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      if (event.nativeEvent.contentOffset.y > SWIPE_THRESHOLD) {
        setIsTabsExpanded(true);
      }
    },
    [],
  );

  // iOS bounce: a pull or fling down past the top closes the open tab first,
  // then dismisses the sheet. A downward fling has a negative velocity.
  const handleScrollEndDrag = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      const { contentOffset, velocity } = event.nativeEvent;
      const isPulledDown = contentOffset.y < -SWIPE_THRESHOLD * 2;
      const isFlungDown =
        contentOffset.y < 0 && (velocity?.y ?? 0) < -DISMISS_FLING_VELOCITY;
      if (!isPulledDown && !isFlungDown) return;
      if (isTabsExpanded) {
        setIsTabsExpanded(false);
      } else {
        sheetRef.current?.onCloseBottomSheet();
      }
    },
    [isTabsExpanded],
  );

  const closeThen = useCallback((next: () => void) => {
    if (sheetRef.current) {
      sheetRef.current.onCloseBottomSheet(next);
    } else {
      next();
    }
  }, []);

  // Onboarding pushed from this transparent modal would open inside the sheet,
  // so the gates close it first and onboarding opens full screen.
  // Through the sheet's own tracker, so it carries the same position context
  // as every other interaction on this screen.
  const handleActionBlocked = useCallback<SocialBlockedHandler>(
    (blocked) => trackInteraction(Interaction.ACTION_BLOCKED, blocked),
    [trackInteraction],
  );
  const { ensureSocialProfileOnboarding } = useRequireSocialProfileOnboarding({
    runNavigation: closeThen,
    onBlocked: handleActionBlocked,
  });
  const { ensureSocialTermsAccepted } = useSocialTermsGate({
    runNavigation: closeThen,
    onBlocked: handleActionBlocked,
  });
  const tradeType = data.isPerp
    ? SocialEvent.Trade.PERPS
    : SocialEvent.Trade.SPOT;
  const positionTradeGate = useMemo<SocialGate>(
    () => ({
      trigger: SocialEvent.OnboardingTrigger.POSITION_TRADE,
      tradeType,
    }),
    [tradeType],
  );
  const copyTradeGate = useMemo<SocialGate>(
    () => ({
      trigger: SocialEvent.OnboardingTrigger.COPY_TRADE,
      tradeType,
      targetUsername: author.username,
    }),
    [author.username, tradeType],
  );

  const handleOpenAsset = useCallback(() => {
    if (data.isPerp) {
      if (!data.perpTradeSymbol) {
        return;
      }
      const symbol = data.perpTradeSymbol;
      void playSelection()?.catch(() => undefined);
      closeThen(() => {
        // Perps can be turned off while the sheet is closing.
        if (!selectPerpsEnabledFlag(store.getState())) {
          return;
        }
        navigation.navigate(Routes.PERPS.ROOT, {
          screen: Routes.PERPS.MARKET_DETAILS,
          params: {
            market: {
              symbol,
              name: getPerpsDisplaySymbol(symbol),
            } as PerpsMarketData,
            source: orderSource ?? 'trader_feed',
          },
        });
      });
      return;
    }

    if (!position?.tokenAddress) {
      return;
    }
    const caipChainId = chainNameToId(position.chain);
    if (!caipChainId) {
      return;
    }
    const { namespace, reference } = parseCaipChainId(caipChainId);
    const isEvm = namespace === 'eip155';
    const chainId = isEvm
      ? `0x${Number.parseInt(reference, 10).toString(16)}`
      : caipChainId;
    const address = isEvm
      ? position.tokenAddress
      : (toAssetId(position.tokenAddress, caipChainId) ??
        position.tokenAddress);
    let isNative = !isEvm && address.includes('/slip44:');
    if (isEvm) {
      try {
        // The zero address is how social records ETH and other native coins.
        // The asset page treats that as an ERC-20 unless this flag is set.
        isNative =
          formatAddressToAssetId(position.tokenAddress, caipChainId)?.includes(
            '/slip44:',
          ) ?? false;
      } catch {
        isNative = false;
      }
    }
    const { tokenSymbol } = position;
    const { assetName } = data;
    void playSelection()?.catch(() => undefined);
    closeThen(() => {
      navigation.navigate('Asset', {
        chainId,
        address,
        symbol: tokenSymbol,
        name: assetName,
        isNative,
      });
    });
  }, [closeThen, data, navigation, orderSource, position, store]);

  const handleOpenTraderProfile = useCallback(() => {
    void playSelection()?.catch(() => undefined);
    closeThen(() => {
      navigateToSocialV1Profile(navigation, {
        traderId: author.id,
        traderName: author.username,
        traderAddress: author.address,
        traderAvatarUri: author.avatarUri ?? undefined,
        source: getSocialEventSource(orderSource) ?? 'trader_feed',
        viewerProfileId: profile?.profileId ?? undefined,
        viewerAddress: profile?.linkedAccountAddress ?? undefined,
      });
    });
  }, [author, closeThen, navigation, orderSource, profile]);

  const { trackInteraction: trackSocialPost } = useSocialAnalytics();
  const { isSharing, runShare } = useSocialShareInProgress();
  const handleSharePosition = useCallback(() => {
    const sharedPositionId = position?.positionId ?? positionId;
    if (!sharedPositionId || !shareSource) {
      return;
    }
    const sharedPosition = position;
    const buildOgImageRequest = sharedPosition
      ? async ({ promoCode }: SocialShareCardContext) => {
          const prices = data.isPerp
            ? await fetchPerpOgSeries(
                sharedPosition.tokenSymbol,
                getEarliestTradeMs(sharedPosition.trades),
                Date.now(),
              )
            : data.prices;
          logSocialOgShare('Building trade card on the position sheet', {
            positionId: sharedPositionId,
            isPerp: data.isPerp,
            isClosed: data.isClosed,
            priceSource: data.isPerp ? 'hyperliquid candles' : 'sheet chart',
            pricePoints: prices.length,
          });
          return buildSocialTradeOgImageRequest({
            traderId: author.id,
            positionId: sharedPositionId,
            username: author.username,
            avatarUrl: author.avatarUri,
            position: sharedPosition,
            market: data.symbol,
            marketIconUrl: sharedPosition.tokenImageUrl ?? data.tokenImageUrl,
            isPerp: data.isPerp,
            isClosed: data.isClosed,
            pnlUsd: data.pnlValue,
            pnlPct: data.pnlPercent,
            markPrice: data.currentPrice,
            prices,
            promoCode,
          });
        }
      : undefined;
    runShare(() =>
      shareSocialTraderPosition(
        sharedPositionId,
        author.id,
        () => {
          trackSocialPost({
            interaction_type: SocialEvent.Interaction.POST_SHARED,
            screen_name: SocialEvent.Screen.SHARE_POSITION_SHEET,
            share_destination: SocialEvent.ShareDestination.EXTERNAL,
            source: shareSource,
          });
        },
        buildSocialPositionOpenGraph({
          traderName: author.username,
          assetSymbol: data.symbol,
        }),
        buildOgImageRequest,
      ),
    );
  }, [
    author,
    data.currentPrice,
    data.isClosed,
    data.isPerp,
    data.pnlPercent,
    data.pnlValue,
    data.prices,
    data.symbol,
    data.tokenImageUrl,
    position,
    positionId,
    runShare,
    shareSource,
    trackSocialPost,
  ]);

  // Quick Buy lives in this route, so a spot action hides the sheet but keeps
  // the route until Quick Buy closes. Popping it then lets the post-trade and
  // failure sheets, hosted at the app root, show above.
  const isHandingOffRef = useRef(false);
  const [isSheetDismissed, setIsSheetDismissed] = useState(false);
  const handleSheetClosed = useCallback(() => {
    if (isHandingOffRef.current) {
      setIsSheetDismissed(true);
      return;
    }
    navigation.goBack();
  }, [navigation]);

  // Animates the sheet out; its goBack pops this route, revealing the sheet
  // it was stacked on.
  const handleBack = useCallback(() => {
    sheetRef.current?.onCloseBottomSheet();
  }, []);

  const { openPerpsOrder, openPerpsModal, geoBlockSheet } = useOpenPerpsOrder({
    runNavigation: closeThen,
    source: orderSource,
  });

  const quickBuyTarget = useMemo(
    () =>
      position && !data.isPerp ? positionToQuickBuyTarget(position) : null,
    [position, data.isPerp],
  );
  // Sell needs the held balance. The viewer's own open spot position offers it
  // too, not only closed ones.
  const heldTarget = isOwnPost || data.isClosed ? quickBuyTarget : null;
  const { destToken } = useQuickBuySetup(heldTarget);
  const heldBalance = usePositionTokenBalance(heldTarget, destToken);
  const [quickBuyMode, setQuickBuyMode] = useState<QuickBuyTradeMode | null>(
    null,
  );
  const [quickBuyIsCopyTrade, setQuickBuyIsCopyTrade] = useState(false);
  const openQuickBuy = useCallback(
    (mode: QuickBuyTradeMode, isCopyTrade = false) => {
      isHandingOffRef.current = true;
      closeThen(() => {
        setQuickBuyIsCopyTrade(isCopyTrade);
        setQuickBuyMode(mode);
      });
    },
    [closeThen],
  );

  const openPerpsMarketOrder = useCallback(
    (direction: PerpDirection, leverage?: number, isCopyTrade = false) => {
      if (!data.perpTradeSymbol) return;
      openPerpsOrder({
        direction,
        asset: data.perpTradeSymbol,
        leverage,
        ...(isCopyTrade ? { isCopyTrade: true } : {}),
      });
    },
    [data.perpTradeSymbol, openPerpsOrder],
  );

  const handlePerpsOrder = useCallback(
    function perpsOrder(direction: PerpDirection, leverage?: number): void {
      const resume = () => perpsOrder(direction, leverage);
      if (
        !ensureSocialTermsAccepted(positionTradeGate, resume) ||
        !ensureSocialProfileOnboarding(positionTradeGate, resume)
      ) {
        return;
      }
      trackInteraction(Interaction.BUTTON_CLICKED, {
        direction:
          direction === 'short'
            ? SocialEvent.Direction.SHORT
            : SocialEvent.Direction.LONG,
      });
      openPerpsMarketOrder(direction, leverage);
    },
    [
      ensureSocialProfileOnboarding,
      ensureSocialTermsAccepted,
      openPerpsMarketOrder,
      positionTradeGate,
      trackInteraction,
    ],
  );

  // Modify and Close open the screens Perps already has, over this page. They
  // carry no copy-trade intent: the viewer is managing their own position.
  const perpsActionSource = orderSource ?? SocialEvent.Source.TRADER_FEED;
  const trackHeldPositionTap = useCallback(
    (
      interaction:
        | typeof Interaction.POSITION_MODIFY_TAPPED
        | typeof Interaction.POSITION_CLOSE_TAPPED,
      heldPosition: Position,
    ) =>
      trackInteraction(interaction, {
        direction:
          Number.parseFloat(heldPosition.size) >= 0
            ? SocialEvent.Direction.LONG
            : SocialEvent.Direction.SHORT,
      }),
    [trackInteraction],
  );

  const handleModifyPosition = useCallback(
    function modifyPosition(heldPosition: Position): void {
      if (
        !ensureSocialTermsAccepted(positionTradeGate, () =>
          modifyPosition(heldPosition),
        ) ||
        !ensureSocialProfileOnboarding(positionTradeGate)
      ) {
        return;
      }
      trackHeldPositionTap(Interaction.POSITION_MODIFY_TAPPED, heldPosition);
      openPerpsModal(Routes.PERPS.SELECT_MODIFY_ACTION, {
        position: heldPosition,
        source: perpsActionSource,
        stayOnCurrentScreen: true,
      });
    },
    [
      ensureSocialProfileOnboarding,
      ensureSocialTermsAccepted,
      openPerpsModal,
      perpsActionSource,
      positionTradeGate,
      trackHeldPositionTap,
    ],
  );

  const handleClosePosition = useCallback(
    function closePosition(heldPosition: Position): void {
      if (
        !ensureSocialTermsAccepted(positionTradeGate, () =>
          closePosition(heldPosition),
        ) ||
        !ensureSocialProfileOnboarding(positionTradeGate)
      ) {
        return;
      }
      trackHeldPositionTap(Interaction.POSITION_CLOSE_TAPPED, heldPosition);
      openPerpsModal(Routes.PERPS.CLOSE_POSITION, {
        position: heldPosition,
        source: perpsActionSource,
        buttonClicked: PERPS_EVENT_VALUE.BUTTON_CLICKED.CLOSE,
        buttonLocation: PERPS_EVENT_VALUE.BUTTON_LOCATION.SCREEN,
      });
    },
    [
      ensureSocialProfileOnboarding,
      ensureSocialTermsAccepted,
      openPerpsModal,
      perpsActionSource,
      positionTradeGate,
      trackHeldPositionTap,
    ],
  );

  const handleSpotTrade = useCallback(
    function spotTrade(mode: QuickBuyTradeMode): void {
      const resume = () => spotTrade(mode);
      if (
        !ensureSocialTermsAccepted(positionTradeGate, resume) ||
        !ensureSocialProfileOnboarding(positionTradeGate, resume)
      ) {
        return;
      }
      trackInteraction(Interaction.BUTTON_CLICKED);
      openQuickBuy(mode);
    },
    [
      ensureSocialProfileOnboarding,
      ensureSocialTermsAccepted,
      openQuickBuy,
      positionTradeGate,
      trackInteraction,
    ],
  );

  const handleCopyTrade = useCallback(
    function copyTrade(): void {
      if (!ensureSocialTermsAccepted(copyTradeGate, copyTrade)) {
        trackInteraction(Interaction.COPY_TRADE_BLOCKED, {
          blocked_reason: BlockedReason.TERMS,
        });
        return;
      }
      if (!ensureSocialProfileOnboarding(copyTradeGate, copyTrade)) {
        trackInteraction(Interaction.COPY_TRADE_BLOCKED, {
          blocked_reason: BlockedReason.PROFILE_ONBOARDING,
        });
        return;
      }
      trackInteraction(Interaction.COPY_TRADE_TAPPED);
      if (data.isPerp) {
        openPerpsMarketOrder(data.perpDirection ?? 'long', data.leverage, true);
        return;
      }
      openQuickBuy('buy', true);
    },
    [
      copyTradeGate,
      data.isPerp,
      data.perpDirection,
      data.leverage,
      ensureSocialProfileOnboarding,
      ensureSocialTermsAccepted,
      openPerpsMarketOrder,
      openQuickBuy,
      trackInteraction,
    ],
  );

  const fillMarketCapPerPrice =
    !data.isPerp && position ? deriveMarketCapPerPrice(position) : null;
  const cardQuotesMarketCap = fillMarketCapPerPrice != null;
  const showMarketCapToggle =
    !data.isPerp && ((data.marketCap ?? 0) > 0 || cardQuotesMarketCap);
  // Price until the meme check returns. A meme coin then opens on market cap.
  // A choice the user already made stays put.
  const headlineMode: HeadlineValueMode =
    headlineChoice ?? (isMeme && showMarketCapToggle ? 'marketCap' : 'price');
  const headlineIsMarketCap =
    showMarketCapToggle && headlineMode === 'marketCap';
  const quotedMarketCap =
    (data.marketCap ?? 0) > 0 ? data.marketCap : undefined;
  const marketCapPerPrice =
    quotedMarketCap != null && data.currentPrice
      ? quotedMarketCap / data.currentPrice
      : (fillMarketCapPerPrice ?? undefined);
  const firstPrice = data.prices[0]?.[1];
  const headerValue = scrubPoint
    ? headlineIsMarketCap && marketCapPerPrice
      ? scrubPoint[1] * marketCapPerPrice
      : scrubPoint[1]
    : headlineIsMarketCap
      ? (quotedMarketCap ??
        (data.currentPrice != null && marketCapPerPrice != null
          ? data.currentPrice * marketCapPerPrice
          : undefined))
      : data.currentPrice;
  const scrubChangePercent =
    firstPrice && scrubPoint
      ? ((scrubPoint[1] - firstPrice) / firstPrice) * 100
      : undefined;
  const headerChange = scrubPoint
    ? scrubChangePercent
    : data.dailyChangePercent;
  const headerLabel =
    headerValue === undefined
      ? undefined
      : headlineIsMarketCap
        ? formatAbbreviatedUsd(headerValue)
        : formatTradeUnitPrice(headerValue);
  // The axis reads in the same unit as the headline: market cap or price.
  const axisMarketCapPerPrice =
    headlineIsMarketCap && marketCapPerPrice ? marketCapPerPrice : undefined;
  const chartAxis = useMemo(
    (): PositionSheetChartAxis =>
      axisMarketCapPerPrice
        ? {
            multiplier: axisMarketCapPerPrice,
            formatLabel: formatSheetAxisMarketCap,
          }
        : { multiplier: 1, formatLabel: formatSheetAxisPrice },
    [axisMarketCapPerPrice],
  );
  const { setChartPeriod } = data;
  const handlePeriodChange = useCallback(
    (period: ChartPeriod) => {
      setScrubPoint(null);
      setChartPeriod(period);
    },
    [setChartPeriod],
  );
  const headerCaption = scrubPoint
    ? formatChartTimestamp(Number(scrubPoint[0]))
    : strings('social_leaderboard.position_sheet.today');

  // A perp the viewer holds offers Modify and Close. Otherwise Copy trade is
  // for another trader's open position, and every other position offers a
  // fresh Long, Short, Buy, or Sell in the same market. A perp offers nothing
  // while the Perps kill switch is off.
  const perpsFooter = isPerpsEnabled ? (
    <PerpsHoldingFooter
      perpTradeSymbol={data.perpTradeSymbol}
      isClosed={data.isClosed}
      isOwnPost={isOwnPost}
      canSell={false}
      showCopyTrade={copyTradeAllowed}
      onCopyTrade={handleCopyTrade}
      onPerpsOrder={handlePerpsOrder}
      onSpotTrade={handleSpotTrade}
      onModifyPosition={handleModifyPosition}
      onClosePosition={handleClosePosition}
    />
  ) : null;
  const footer = data.isPerp ? (
    perpsFooter
  ) : (
    <PositionSheetFooter
      isPerp={false}
      isClosed={data.isClosed}
      isOwnPost={isOwnPost}
      canSell={Boolean(heldBalance)}
      showCopyTrade={copyTradeAllowed}
      onCopyTrade={handleCopyTrade}
      onPerpsOrder={handlePerpsOrder}
      onSpotTrade={handleSpotTrade}
    />
  );

  const details = (
    <View>
      <Box className="px-4 py-3" gap={2}>
        <PositionSheetTradeSummary
          title={data.summaryTitle}
          tagLabel={data.summaryTagLabel}
          direction={data.perpDirection}
          isClosed={data.isClosed}
          subtitle={data.summarySubtitle}
          pnlPercentLabel={data.pnlPercentLabel}
          pnlValueLabel={data.pnlValueLabel}
          isPnlPositive={data.isPnlPositive}
        />
      </Box>
      <PositionSheetTabs
        position={position}
        author={author}
        isExpanded={isTabsExpanded}
        onExpandedChange={setIsTabsExpanded}
      />
      {isTabsExpanded ? null : footer}
    </View>
  );

  return (
    <SocialFeedSurfaceProvider showMockedFields>
      {isSheetDismissed ? null : (
        <BottomSheet
          ref={sheetRef}
          isInteractable
          goBack={handleSheetClosed}
          // eslint-disable-next-line tailwindcss/no-custom-classname
          className={`h-[${sheetHeight}px]`}
          testID={PositionDetailsSheetSelectorsIDs.CONTAINER}
        >
          <PositionSheetHeader
            author={author}
            isOwnPost={isOwnPost}
            onPressTrader={handleOpenTraderProfile}
            onShare={shareSource ? handleSharePosition : undefined}
            isSharing={isSharing}
            runNavigation={closeThen}
            onBack={showBackButton ? handleBack : undefined}
          />
          {/* Always bounces so content that fits still stretches at both ends. */}
          <ScrollView
            style={tw.style('flex-1')}
            scrollEnabled
            nestedScrollEnabled
            alwaysBounceVertical
            scrollEventThrottle={16}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={scrollContentStyle}
            onLayout={handleScrollLayout}
            onScroll={handleScroll}
            onScrollEndDrag={handleScrollEndDrag}
            testID={PositionDetailsSheetSelectorsIDs.SCROLL}
          >
            <View
              onLayout={handleContentLayout}
              testID={PositionDetailsSheetSelectorsIDs.SCROLL_CONTENT}
            >
              <PositionSheetPriceHeader
                assetName={data.assetName}
                isPerp={data.isPerp}
                valueLabel={headerLabel}
                isMarketCapMode={headlineIsMarketCap}
                changePercent={headerChange}
                changeCaption={headerCaption}
                position={position}
                onPressAsset={
                  data.isPerp && !isPerpsEnabled ? undefined : handleOpenAsset
                }
              />
              <PositionSheetChartControls
                period={data.chartPeriod}
                onPeriodChange={handlePeriodChange}
                showValueToggle={showMarketCapToggle}
                valueMode={headlineMode}
                onValueModeChange={setHeadlineChoice}
              />
              <PositionSheetChart
                prices={data.prices}
                isLoading={isChartLoading && !data.isPricesError}
                isError={data.isPricesError}
                onRetry={data.retryPrices}
                isTrendPositive={data.isTrendPositive}
                markers={data.markers}
                timeAxisLabels={data.timeAxisLabels}
                lineProgress={reveal.lineProgress}
                overlayStyle={reveal.overlayStyle}
                onScrub={setScrubPoint}
                height={chartHeight}
                axis={chartAxis}
              />
              <View testID={PositionDetailsSheetSelectorsIDs.DETAILS}>
                {details}
              </View>
            </View>
          </ScrollView>
          {isTabsExpanded ? footer : null}
        </BottomSheet>
      )}

      {!data.isPerp && position ? (
        <TraderPositionQuickBuy
          isVisible={quickBuyMode !== null}
          position={position}
          onClose={navigation.goBack}
          traderAddress={author.address}
          marketCap={data.marketCap}
          source={quickBuySource ?? orderSource ?? 'trader_feed'}
          originalEntryPoint={resolveQuickBuyOriginalEntryPointFromPositionSource(
            orderSource,
          )}
          // An open position reads as buy, so an own open position reports the
          // pressed action instead (sell or buy).
          isTraderPositionClosed={
            isOwnPost && !data.isClosed ? undefined : data.isClosed
          }
          postTradeShare
          initialTradeMode={quickBuyMode ?? undefined}
          isCopyTrade={quickBuyIsCopyTrade}
        />
      ) : null}
      {geoBlockSheet}
    </SocialFeedSurfaceProvider>
  );
};

const PositionDetailsSheetWithCompliance = () => (
  <EnsureAccessRestricted>
    <PositionDetailsSheet />
  </EnsureAccessRestricted>
);

export default PositionDetailsSheetWithCompliance;
