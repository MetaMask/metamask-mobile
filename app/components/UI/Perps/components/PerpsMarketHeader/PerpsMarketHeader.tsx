import {
  BadgeWrapper,
  BadgeWrapperPosition,
  BadgeWrapperPositionAnchorShape,
  Box,
  BoxAlignItems,
  BoxFlexDirection,
  BoxJustifyContent,
  ButtonIcon,
  ButtonIconSize,
  FontWeight,
  IconName,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { AnimationDuration } from '@metamask/design-tokens';
import { getPerpsDisplaySymbol } from '@metamask/perps-controller';
import { PERPS_EVENT_VALUE } from '@metamask/perps-controller/constants';
import React, { useCallback } from 'react';
import { useSelector } from 'react-redux';
import { StyleSheet } from 'react-native';
import Animated, {
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { strings } from '../../../../../../locales/i18n';
import { ImpactMoment, useHaptics } from '../../../../../util/haptics';
import {
  PERPS_COLLATERAL_SYMBOL,
  PROVIDER_CONFIG,
} from '../../constants/perpsConfig';
import { usePerpsProvider } from '../../hooks/usePerpsProvider';
import LivePriceHeader from '../LivePriceDisplay/LivePriceHeader';
import PerpsMarketIdentity from '../PerpsMarketIdentity';
import { usePerpsMarketChartPrice } from '../PerpsMarketChartPrice';
import PerpsModeToggle from '../PerpsModeToggle';
import ButtonIconGlass from '../../../../../component-library/components-temp/ButtonIconGlass';
import CapsuleGlass from '../../../../../component-library/components-temp/CapsuleGlass';
import HeaderGlass from '../../../../../component-library/components-temp/HeaderGlass';
import { selectPerpsBrandRefreshEnabled } from '../../../../../selectors/featureFlagController/perpsBrandRefresh';
import { usePerpsLivePrices } from '../../hooks/stream';
import { getCrossMarginRatioAlert } from '../../utils/crossMarginSummary';
import {
  PERPS_MARKET_HEADER_HEIGHT,
  type PerpsMarketHeaderProps,
} from './PerpsMarketHeader.types';

export { PERPS_MARKET_HEADER_HEIGHT };

/**
 * Cross margin risk badge on the wallet button. The "!" is the non-colour cue.
 * The spoken name is the Figma label for the metric.
 */
const WALLET_RISK_BADGE = {
  warning: {
    backgroundClassName: 'bg-warning-default',
  },
  danger: {
    backgroundClassName: 'bg-error-default',
  },
} as const;

const COMPACT_PRICE_ENTER_OFFSET_PX = 8;
const SUBTITLE_CROSSFADE_HEIGHT = 20;

const styles = StyleSheet.create({
  container: {
    height: PERPS_MARKET_HEADER_HEIGHT,
  },
  subtitleCrossfade: {
    height: SUBTITLE_CROSSFADE_HEIGHT,
    justifyContent: 'center',
  },
  crossfadeLayer: {
    ...StyleSheet.absoluteFill,
    justifyContent: 'center',
  },
  sizer: {
    opacity: 0,
  },
  walletRiskBadgeText: {
    fontSize: 10,
    lineHeight: 12,
  },
});

const PerpsMarketIdentitySubtitle = ({
  symbol,
  testID,
}: {
  symbol: string;
  testID?: string;
}) => (
  <Text
    variant={TextVariant.BodySm}
    fontWeight={FontWeight.Medium}
    color={TextColor.TextAlternative}
    numberOfLines={1}
    testID={testID}
  >
    {strings('perps.market_details.perp_pair', {
      ticker: getPerpsDisplaySymbol(symbol),
      collateral: PERPS_COLLATERAL_SYMBOL,
    })}
  </Text>
);

const PerpsMarketHeaderCompactPrice = ({
  symbol,
  currentPrice,
  percentChange24h,
  testIDPrice,
  testIDChange,
}: {
  symbol: string;
  currentPrice: number;
  percentChange24h?: number | null;
  testIDPrice?: string;
  testIDChange?: string;
}) => (
  <LivePriceHeader
    symbol={symbol}
    currentPrice={currentPrice}
    percentChange24h={percentChange24h ?? null}
    testIDPrice={testIDPrice}
    testIDChange={testIDChange}
  />
);

/**
 * Fixed market-detail header shared by Lite and Pro screens.
 *
 * Left: back button. Center: tappable asset identity with optional
 * subtitle/compact-price crossfade. Right: default action row or
 * `endAccessory` override.
 */
const PerpsMarketHeader = ({
  market,
  testIDs,
  onBackPress,
  onIdentityPress,
  showMarketIdentity = true,
  endAccessory,
  onWalletPress,
  walletRiskTone,
  onFavoritePress,
  isFavorite = false,
  mode,
  onModeChange,
  enableHaptics = false,
  enableModeHaptics = false,
  providerId,
  scrollY,
  priceSectionHeight,
  currentPrice: currentPriceProp,
  topInset,
}: PerpsMarketHeaderProps) => {
  const chartPrice = usePerpsMarketChartPrice();
  const currentPriceOverride =
    currentPriceProp ?? chartPrice?.syncedChartCurrentPrice;
  const { playImpact, playSelection } = useHaptics();
  const isBrandRefresh = useSelector(selectPerpsBrandRefreshEnabled) === true;
  const { isMultiProviderEnabled } = usePerpsProvider();
  const badgeProviderId = isMultiProviderEnabled
    ? (providerId ?? market.providerId ?? PROVIDER_CONFIG.DefaultProvider)
    : undefined;
  const shouldEnableModeHaptics = enableModeHaptics || enableHaptics;
  const fallbackScrollY = useSharedValue(0);
  const fallbackPriceSectionHeight = useSharedValue(0);
  const scrollYSv = scrollY ?? fallbackScrollY;
  const priceSectionHeightSv = priceSectionHeight ?? fallbackPriceSectionHeight;

  const handleBackPress = useCallback(() => {
    if (enableHaptics) {
      playImpact(ImpactMoment.PageNavigation).catch(() => undefined);
    }
    onBackPress?.();
  }, [enableHaptics, onBackPress, playImpact]);

  const handleIdentityPress = useCallback(() => {
    if (!onIdentityPress) {
      return;
    }
    if (enableHaptics) {
      playImpact(ImpactMoment.PageNavigation).catch(() => undefined);
    }
    onIdentityPress();
  }, [enableHaptics, onIdentityPress, playImpact]);

  const handleWalletPress = useCallback(() => {
    if (enableHaptics) {
      playImpact(ImpactMoment.PageNavigation).catch(() => undefined);
    }
    onWalletPress?.();
  }, [enableHaptics, onWalletPress, playImpact]);

  const handleFavoritePress = useCallback(() => {
    if (enableHaptics) {
      playSelection().catch(() => undefined);
    }
    onFavoritePress?.();
  }, [enableHaptics, onFavoritePress, playSelection]);

  const compactProgress = useSharedValue(0);

  useAnimatedReaction(
    () => {
      const hasMeasured = priceSectionHeightSv.value > 0;
      return hasMeasured && scrollYSv.value >= priceSectionHeightSv.value;
    },
    (isCompact, previousIsCompact) => {
      if (isCompact === previousIsCompact) return;
      compactProgress.value = withTiming(isCompact ? 1 : 0, {
        duration: AnimationDuration.Fast,
      });
    },
  );

  const subtitleLayerStyle = useAnimatedStyle(() => ({
    opacity: 1 - compactProgress.value,
    transform: [
      {
        translateY: compactProgress.value * COMPACT_PRICE_ENTER_OFFSET_PX,
      },
    ],
  }));

  const priceLayerStyle = useAnimatedStyle(() => ({
    opacity: compactProgress.value,
    transform: [
      {
        translateY: (1 - compactProgress.value) * COMPACT_PRICE_ENTER_OFFSET_PX,
      },
    ],
  }));

  const livePrices = usePerpsLivePrices({
    providerId: market.providerId,
    symbols: [market.symbol],
    throttleMs: 1000,
  });
  const priceData = livePrices[market.symbol];
  // Same as Lite: when the parent passes the chart-synced price, display it
  // as-is (including 0 → "$---"). Live mids are only used when the parent
  // does not supply a price.
  const currentPrice =
    currentPriceOverride !== undefined
      ? currentPriceOverride
      : priceData?.price
        ? parseFloat(priceData.price)
        : 0;
  const percentChange24h =
    priceData?.percentChange24h !== undefined
      ? parseFloat(priceData.percentChange24h)
      : undefined;

  const displaySubtitleAndPrice = (
    <Box style={styles.subtitleCrossfade}>
      <Box style={styles.sizer} pointerEvents="none">
        <PerpsMarketIdentitySubtitle symbol={market.symbol} testID="" />
        <PerpsMarketHeaderCompactPrice
          symbol={market.symbol}
          currentPrice={currentPrice}
          percentChange24h={percentChange24h ?? null}
          testIDPrice=""
          testIDChange=""
        />
      </Box>
      <Animated.View style={[styles.crossfadeLayer, subtitleLayerStyle]}>
        <PerpsMarketIdentitySubtitle
          symbol={market.symbol}
          testID={testIDs.subtitle}
        />
      </Animated.View>
      <Animated.View style={[styles.crossfadeLayer, priceLayerStyle]}>
        <PerpsMarketHeaderCompactPrice
          symbol={market.symbol}
          currentPrice={currentPrice}
          percentChange24h={percentChange24h ?? null}
          testIDPrice={testIDs.headerPrice}
          testIDChange={testIDs.headerPriceChange}
        />
      </Animated.View>
    </Box>
  );

  const walletRiskAlert = getCrossMarginRatioAlert(walletRiskTone);
  const walletRiskBadge = walletRiskAlert
    ? WALLET_RISK_BADGE[walletRiskAlert]
    : undefined;

  const iconButtons = [
    onWalletPress ? (
      <BadgeWrapper
        key="wallet"
        // The wrapper pins itself to the top of the row. Center it with the star.
        className="self-center"
        testID={
          testIDs.walletButton ? `${testIDs.walletButton}-wrapper` : undefined
        }
        position={BadgeWrapperPosition.TopRight}
        positionAnchorShape={BadgeWrapperPositionAnchorShape.Circular}
        // Pull the badge in so it hugs the wallet glyph's top-right corner and
        // stays inside the capsule instead of straddling its top edge.
        positionXOffset={-6}
        positionYOffset={8}
        badge={
          walletRiskBadge ? (
            <Box
              accessible={false}
              importantForAccessibility="no-hide-descendants"
              alignItems={BoxAlignItems.Center}
              justifyContent={BoxJustifyContent.Center}
              className={`size-3 rounded-full ${walletRiskBadge.backgroundClassName}`}
              testID={
                testIDs.walletButton
                  ? `${testIDs.walletButton}-risk-badge`
                  : undefined
              }
            >
              <Text
                variant={TextVariant.BodyXs}
                fontWeight={FontWeight.Bold}
                color={TextColor.PrimaryInverse}
                style={styles.walletRiskBadgeText}
              >
                !
              </Text>
            </Box>
          ) : null
        }
      >
        <ButtonIcon
          iconName={IconName.Wallet}
          size={ButtonIconSize.Md}
          onPress={handleWalletPress}
          accessibilityLabel={
            walletRiskBadge
              ? `${strings('perps.market_details.wallet')}, ${strings(
                  'perps.crossMarginSummary.account_ratio',
                )}`
              : strings('perps.market_details.wallet')
          }
          testID={testIDs.walletButton}
        />
      </BadgeWrapper>
    ) : null,
    onFavoritePress ? (
      <ButtonIcon
        key="favorite"
        iconName={isFavorite ? IconName.StarFilled : IconName.Star}
        size={ButtonIconSize.Md}
        onPress={handleFavoritePress}
        accessibilityLabel={strings(
          isFavorite
            ? 'perps.market_details.remove_from_watchlist'
            : 'perps.market_details.add_to_watchlist',
        )}
        testID={testIDs.favoriteButton}
      />
    ) : null,
  ].filter(Boolean);

  const rightActions =
    endAccessory ??
    (iconButtons.length > 0 || (onModeChange && mode) ? (
      <Box
        flexDirection={BoxFlexDirection.Row}
        alignItems={BoxAlignItems.Center}
        className="gap-2"
      >
        {/* On glass the icons share one capsule, as on the home header. */}
        {isBrandRefresh && iconButtons.length > 0 ? (
          <CapsuleGlass
            className="gap-1 px-1.5"
            testID={`${testIDs.container}-actions-capsule`}
          >
            {iconButtons}
          </CapsuleGlass>
        ) : (
          iconButtons
        )}
        {onModeChange && mode ? (
          <PerpsModeToggle
            mode={mode}
            onChange={onModeChange}
            enableHaptics={shouldEnableModeHaptics}
            isCapsule={isBrandRefresh}
            source={PERPS_EVENT_VALUE.SOURCE.PERP_ASSET_SCREEN}
          />
        ) : null}
      </Box>
    ) : null);

  const header = (
    <Box
      testID={testIDs.container}
      style={styles.container}
      // The glass backdrop replaces the solid background.
      className={isBrandRefresh ? 'px-4' : 'bg-default px-4'}
      flexDirection={BoxFlexDirection.Row}
      alignItems={BoxAlignItems.Center}
      gap={2}
    >
      {onBackPress ? (
        <ButtonIconGlass
          isCapsule={isBrandRefresh}
          iconName={IconName.ArrowLeft}
          onPress={handleBackPress}
          accessibilityLabel={strings('perps.market_details.back')}
          testID={testIDs.backButton}
        />
      ) : null}

      <Box className="flex-1">
        {showMarketIdentity ? (
          <PerpsMarketIdentity
            symbol={market.symbol}
            name={market.name}
            maxLeverage={market.maxLeverage}
            providerId={badgeProviderId}
            marketKey={market.marketKey}
            iconProviderId={market.providerId}
            size={32}
            gap={2}
            onPress={onIdentityPress ? handleIdentityPress : undefined}
            subtitleContent={displaySubtitleAndPrice}
            testIDs={{
              assetIcon: testIDs.assetIcon,
              assetName: testIDs.assetName,
              subtitle: testIDs.subtitle,
              marketListButton: testIDs.marketListButton,
            }}
          />
        ) : null}
      </Box>

      {rightActions}
    </Box>
  );

  if (!isBrandRefresh) {
    return header;
  }

  return (
    <HeaderGlass
      topInset={topInset}
      scrollDistance={scrollY}
      testID={`${testIDs.container}-glass`}
    >
      {header}
    </HeaderGlass>
  );
};

export default PerpsMarketHeader;
