import {
  BottomSheet,
  Box,
  type BottomSheetRef,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useDispatch } from 'react-redux';
import {
  formatChainIdToHex,
  isNonEvmChainId,
} from '@metamask/bridge-controller';
import Animated, { useSharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MetaMetricsEvents } from '../../../core/Analytics';
import {
  buildQuickBuySharedAnalyticsProperties,
  QuickBuyEventProperties,
} from './analytics';
import { useSocialLeaderboardAnalytics } from '../../Views/SocialLeaderboard/analytics';
import { TOP_TRADERS_QUICK_BUY_FEATURES } from './features';
import QuickBuyAmountScreen from './QuickBuyAmountScreen';
import QuickBuyBottomSheetSkeleton from './QuickBuyBottomSheetSkeleton';
import { QuickBuyProvider } from './QuickBuyContext';
import QuickBuyPriceImpactConfirmScreen from './QuickBuyPriceImpactConfirmScreen';
import QuickBuyQuoteDetailsScreen from './QuickBuyQuoteDetailsScreen';
import QuickBuySelectQuoteScreen from './QuickBuySelectQuoteScreen';
import QuickBuyTokenSelectScreen from './QuickBuyTokenSelectScreen';
import QuickBuyNetworkListScreen from './QuickBuyNetworkListScreen';
import QuickBuySlippageScreen from './QuickBuySlippageScreen';
import QuickBuyCustomSlippageScreen from './QuickBuyCustomSlippageScreen';
import {
  makeScreenTransitions,
  SCREEN_DEPTH,
  type ScreenDirection,
} from './transitions';
import { QuickBuySheetSelectorsIDs } from './QuickBuySheet.testIds';
import type {
  QuickBuyAnalyticsContext,
  QuickBuyFeatures,
  QuickBuyRootProps,
  QuickBuyScreen,
  QuickBuyTarget,
  QuickBuyTradeMode,
} from './types';
import { SwapsFeatureIdProvider } from '../Bridge/providers/SwapsFeatureIdProvider';
import { getQuickBuyFeatureId } from './utils/getQuickBuyFeatureId';
import { getQuickBuyEntryPoint } from './utils/getQuickBuyEntryPoint';
import { setTokenSelectorNetworkFilter } from '../../../core/redux/slices/bridge';
import { BridgeSessionProvider } from '../Bridge/providers/BridgeSessionProvider';
import { SwapQuotesProvider } from '../Bridge/providers/SwapQuotesProvider';
import Engine from '../../../core/Engine';
import { TokenDetailsSource } from '../TokenDetails/constants/constants';
import { normalizeTokenAddress } from '../Bridge/utils/tokenUtils';

export type { QuickBuyRootProps } from './types';

function renderActiveScreen(
  activeScreen: QuickBuyScreen,
  children: React.ReactNode | undefined,
  slippageReturnScreen: QuickBuyScreen,
): React.ReactNode {
  if (children !== undefined && children !== null) {
    return children;
  }

  switch (activeScreen) {
    case 'payWith':
      return <QuickBuyTokenSelectScreen />;
    case 'selectNetwork':
      return <QuickBuyNetworkListScreen />;
    case 'quoteDetails':
      return <QuickBuyQuoteDetailsScreen />;
    case 'selectQuote':
      return <QuickBuySelectQuoteScreen />;
    case 'priceImpactConfirm':
      return <QuickBuyPriceImpactConfirmScreen />;
    case 'slippage':
      return <QuickBuySlippageScreen returnScreen={slippageReturnScreen} />;
    case 'customSlippage':
      return (
        <QuickBuyCustomSlippageScreen returnScreen={slippageReturnScreen} />
      );
    case 'amount':
    default:
      return <QuickBuyAmountScreen />;
  }
}

interface QuickBuyRootInnerProps {
  target: QuickBuyTarget;
  onClose: () => void;
  features: QuickBuyFeatures;
  initialTradeMode?: QuickBuyRootProps['initialTradeMode'];
  analyticsContext: QuickBuyAnalyticsContext;
  postTradeShare?: boolean;
  postTradeShareOwner?: string;
  copyTradeOrigin: QuickBuyRootProps['copyTradeOrigin'];
  children?: React.ReactNode;
}

const QuickBuyRootInner: React.FC<QuickBuyRootInnerProps> = ({
  target,
  onClose,
  features,
  initialTradeMode,
  analyticsContext,
  postTradeShare,
  postTradeShareOwner,
  copyTradeOrigin,
  children,
}) => {
  const tw = useTailwind();
  const dispatch = useDispatch();
  const { bottom: bottomInset } = useSafeAreaInsets();
  const { track } = useSocialLeaderboardAnalytics();
  const bottomSheetRef = useRef<BottomSheetRef>(null);
  const [isContentReady, setIsContentReady] = useState(false);
  const [activeScreen, setActiveScreen] = useState<QuickBuyScreen>('amount');
  // Screen the slippage flow returns to (amount or quote details).
  const [slippageReturnScreen, setSlippageReturnScreen] =
    useState<QuickBuyScreen>('amount');
  // True once a dismissal is requested via the CTA/Cancel so the content drops
  // with the sheet instead of running its horizontal screen-exit transition.
  const [isClosing, setIsClosing] = useState(false);

  const directionSV = useSharedValue<ScreenDirection>(1);
  // Suppresses the enter animation on the initial screen when the sheet opens;
  // transitions only kick in once the user navigates between screens.
  const [hasNavigated, setHasNavigated] = useState(false);
  const openingTradeMode: QuickBuyTradeMode =
    initialTradeMode && features.tradeModes.includes(initialTradeMode)
      ? initialTradeMode
      : 'buy';
  const { entering, exiting } = useMemo(
    () => makeScreenTransitions(directionSV),
    [directionSV],
  );

  const navigateToScreen = useCallback(
    (next: QuickBuyScreen) => {
      setHasNavigated(true);
      if (next === 'slippage' && activeScreen !== 'customSlippage') {
        setSlippageReturnScreen(activeScreen);
      }
      setActiveScreen((current) => {
        directionSV.value =
          SCREEN_DEPTH[next] >= SCREEN_DEPTH[current] ? 1 : -1;
        return next;
      });
    },
    [activeScreen, directionSV],
  );

  const trackSheetViewed = useCallback(() => {
    const source = analyticsContext?.source;
    if (!source || !target.tokenSymbol) {
      return;
    }
    track(MetaMetricsEvents.SOCIAL_QUICK_BUY_SHEET_VIEWED, {
      [QuickBuyEventProperties.ASSET_NAME]: target.tokenSymbol,
      ...buildQuickBuySharedAnalyticsProperties({
        ...analyticsContext,
        copyTradeOrigin,
      }),
      [QuickBuyEventProperties.TRADE_TYPE]:
        analyticsContext.traderTradeType ?? openingTradeMode,
    });
  }, [
    analyticsContext,
    copyTradeOrigin,
    openingTradeMode,
    target.tokenSymbol,
    track,
  ]);

  // The sheet animates itself open on first layout; calling onOpenBottomSheet
  // as well restarts the slide-up from the bottom mid-animation.
  const handleSheetOpened = useCallback(() => {
    setIsContentReady(true);
    trackSheetViewed();
  }, [trackSheetViewed]);

  // Animate the sheet down (then run the parent's onClose) and flag the content
  // as closing so it doesn't slide horizontally on the way out. Falls back to a
  // direct onClose when the imperative handle isn't available.
  const requestClose = useCallback(() => {
    setIsClosing(true);
    const sheet = bottomSheetRef.current;
    if (sheet?.onCloseBottomSheet) {
      sheet.onCloseBottomSheet(onClose);
    } else {
      onClose();
    }
  }, [onClose]);

  // The picker leaves the shared token-selector network filter to Quick Buy;
  // clear it however the sheet is dismissed so it can't leak into Bridge.
  useEffect(
    () => () => {
      dispatch(setTokenSelectorNetworkFilter(undefined));
    },
    [dispatch],
  );

  // Keep the bottom safe-area inset only on screens that pin a CTA at the
  // bottom; the scroll-only screens (quote details / select quote / pay with /
  // receive) sit flush to the edge instead of leaving dead space below.
  const hasBottomCta =
    activeScreen === 'amount' ||
    activeScreen === 'priceImpactConfirm' ||
    activeScreen === 'slippage' ||
    activeScreen === 'customSlippage';

  return (
    <BottomSheet
      ref={bottomSheetRef}
      onClose={onClose}
      onOpen={handleSheetOpened}
      isFullscreen
      keyboardAvoidingViewEnabled={false}
    >
      {isContentReady ? (
        <QuickBuyProvider
          target={target}
          onClose={requestClose}
          features={features}
          initialTradeMode={openingTradeMode}
          analyticsContext={analyticsContext}
          postTradeShare={postTradeShare}
          postTradeShareOwner={postTradeShareOwner}
          copyTradeOrigin={copyTradeOrigin}
          activeScreen={activeScreen}
          setActiveScreen={navigateToScreen}
        >
          <Box
            testID={QuickBuySheetSelectorsIDs.CONTENT_CONTAINER}
            className="flex-1"
            style={hasBottomCta ? undefined : { marginBottom: -bottomInset }}
          >
            <Animated.View
              key={activeScreen}
              entering={hasNavigated ? entering : undefined}
              exiting={isClosing ? undefined : exiting}
              style={tw.style('flex-1')}
            >
              <SwapsFeatureIdProvider
                featureId={getQuickBuyFeatureId(analyticsContext?.source)}
              >
                {renderActiveScreen(
                  activeScreen,
                  children,
                  slippageReturnScreen,
                )}
              </SwapsFeatureIdProvider>
            </Animated.View>
          </Box>
        </QuickBuyProvider>
      ) : (
        <QuickBuyBottomSheetSkeleton />
      )}
    </BottomSheet>
  );
};

/**
 * Compound Quick Buy root — bottom sheet, provider, and screen routing.
 */
const QuickBuyRoot: React.FC<QuickBuyRootProps> = ({
  isVisible,
  target: rawTarget,
  onClose,
  features = TOP_TRADERS_QUICK_BUY_FEATURES,
  initialTradeMode,
  analyticsContext,
  postTradeShare,
  postTradeShareOwner,
  copyTradeOrigin,
  children,
}) => {
  // Native assets are expected as the zero address downstream; Polygon's POL
  // can arrive as its 0x…1010 contract address instead.
  const target = useMemo(
    () =>
      rawTarget && !isNonEvmChainId(rawTarget.chain)
        ? {
            ...rawTarget,
            tokenAddress: normalizeTokenAddress(
              rawTarget.tokenAddress,
              formatChainIdToHex(rawTarget.chain),
            ),
          }
        : rawTarget,
    [rawTarget],
  );

  useEffect(() => {
    if (!isVisible || !target) {
      return;
    }
    // When Token Details page is opened from the Bridge asset picker, skip updating
    // the location on the bridge controller to preserve the original entry-point
    // location from the session that opened QuickBuy (e.g. "Main View").
    const isFromBridgeAssetPicker = target.source === TokenDetailsSource.Swap;
    if (isFromBridgeAssetPicker) {
      return;
    }
    const location = getQuickBuyEntryPoint(analyticsContext.source);
    Engine.context.BridgeController.setLocation(location);
  }, [analyticsContext.source, isVisible, target]);

  if (!isVisible || !target) {
    return null;
  }

  return (
    <BridgeSessionProvider
      featureId={getQuickBuyFeatureId(analyticsContext.source)}
    >
      <SwapQuotesProvider>
        <QuickBuyRootInner
          target={target}
          onClose={onClose}
          features={features}
          initialTradeMode={initialTradeMode}
          analyticsContext={analyticsContext}
          postTradeShare={postTradeShare}
          postTradeShareOwner={postTradeShareOwner}
          copyTradeOrigin={copyTradeOrigin}
        >
          {children}
        </QuickBuyRootInner>
      </SwapQuotesProvider>
    </BridgeSessionProvider>
  );
};

export default QuickBuyRoot;
