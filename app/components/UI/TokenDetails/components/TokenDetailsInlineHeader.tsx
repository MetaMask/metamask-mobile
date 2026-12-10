import type { TokenSecurityData } from '@metamask/assets-controllers';
import type { Hex } from '@metamask/utils';
import { AnimationDuration } from '@metamask/design-tokens';
import React, { useMemo, type ReactNode } from 'react';
import type { LayoutChangeEvent } from 'react-native';
import Animated, {
  FadeIn,
  FadeOut,
  type SharedValue,
} from 'react-native-reanimated';
import {
  BadgeNetwork,
  BadgeWrapper,
  BadgeWrapperPosition,
  Box,
  BoxFlexDirection,
  BoxAlignItems,
  ButtonIcon,
  ButtonIconSize,
  IconName,
  IconColor,
  IconSize,
  Text,
  TextVariant,
  FontWeight,
  TextColor,
} from '@metamask/design-system-react-native';
import { NetworkBadgeSource } from '../../AssetOverview/Balance/Balance';
import { strings } from '../../../../../locales/i18n';
import CapsuleGlass from '../../../../component-library/components-temp/CapsuleGlass';
import HeaderHubGlass from '../../../../component-library/components-temp/HeaderHubGlass';
import { toFormattedAddress } from '../../../../util/address';
import { CommonSelectorsIDs } from '../../../../util/Common.testIds';
import AssetLogo from '../../Assets/components/AssetLogo/AssetLogo';
import { resolveTokenContractAddress } from '../../AssetOverview/utils/getTokenDetails';
import { TokenOverviewSelectorsIDs } from '../../AssetOverview/TokenOverview.testIds';
import { useRWAToken } from '../../Bridge/hooks/useRWAToken';
import { BridgeToken } from '../../Bridge/types';
import StockBadge from '../../shared/StockBadge/StockBadge';
import type { TokenDetailsRouteParams } from '../constants/constants';
import { useCopyTokenContractAddress } from '../hooks/useCopyTokenContractAddress';
import { useTokenSecurityBadgePress } from '../hooks/useTokenSecurityBadgePress';
import type { TdpVersion } from '../analytics/getTdpAnalyticsBase';
import { TokenDetailsIds } from '../testIds';

const COMPACT_ADDRESS_EDGE_LENGTH = 4;

const formatCompactContractAddress = (address: string): string => {
  const formatted = toFormattedAddress(address);
  const tail = formatted.slice(-COMPACT_ADDRESS_EDGE_LENGTH);
  if (formatted.toLowerCase().startsWith('0x')) {
    return `0x..${tail}`;
  }
  if (formatted.length <= COMPACT_ADDRESS_EDGE_LENGTH * 2) {
    return formatted;
  }
  return `${formatted.slice(0, COMPACT_ADDRESS_EDGE_LENGTH)}..${tail}`;
};

export interface TokenDetailsAssetIdentityProps {
  token: TokenDetailsRouteParams;
  securityData: TokenSecurityData | null | undefined;
  titleEndAccessory?: ReactNode;
  description?: ReactNode;
  tdpVersion?: TdpVersion;
  hideContractAddress?: boolean;
  onCopyAddress?: () => void;
  className?: string;
}

export const TokenDetailsAssetIdentity = ({
  token,
  securityData,
  titleEndAccessory,
  description,
  tdpVersion,
  hideContractAddress = false,
  onCopyAddress,
  className = 'px-4 mt-3 mb-3',
}: TokenDetailsAssetIdentityProps) => {
  const { securityConfig, handleSecurityBadgePress } =
    useTokenSecurityBadgePress(token, securityData, tdpVersion);
  const { isStockToken } = useRWAToken();

  const isNativeToken = token.isETH || token.isNative;
  const contractAddress = useMemo(() => {
    if (hideContractAddress || isNativeToken) {
      return null;
    }
    return resolveTokenContractAddress(token);
  }, [token, isNativeToken, hideContractAddress]);
  const handleCopyContractAddress = useCopyTokenContractAddress(
    contractAddress,
    onCopyAddress,
  );

  const networkBadgeSource = token.chainId
    ? NetworkBadgeSource(token.chainId as Hex)
    : undefined;

  const defaultTitleEndAccessory = useMemo(() => {
    const verifiedBadgeConfig =
      securityData?.resultType === 'Verified'
        ? securityConfig.badge
        : undefined;
    const showStock = isStockToken(token as BridgeToken);

    const verifiedBadge = verifiedBadgeConfig ? (
      <ButtonIcon
        iconName={verifiedBadgeConfig.icon}
        size={ButtonIconSize.Sm}
        onPress={handleSecurityBadgePress}
        iconProps={{ color: verifiedBadgeConfig.iconColor }}
        testID="security-badge-verified"
        accessibilityLabel={securityConfig.label}
      />
    ) : null;

    const stockBadge = showStock ? (
      <StockBadge token={token as BridgeToken} />
    ) : null;

    if (!verifiedBadge && !stockBadge) {
      return undefined;
    }

    if (verifiedBadge && stockBadge) {
      return (
        <Box
          flexDirection={BoxFlexDirection.Row}
          className="items-center gap-1"
        >
          {verifiedBadge}
          {stockBadge}
        </Box>
      );
    }

    return verifiedBadge ?? stockBadge;
  }, [
    securityData?.resultType,
    securityConfig.badge,
    securityConfig.label,
    handleSecurityBadgePress,
    isStockToken,
    token,
  ]);

  const tokenName = token.name?.trim() ?? token.ticker ?? token.symbol;
  const tokenTicker = token.ticker ?? token.symbol;
  const showTickerBelowName = Boolean(
    tokenTicker && tokenName && tokenTicker !== tokenName,
  );

  const trailingDetail = useMemo(() => {
    if (description) {
      return (
        <Animated.View
          key="live-price"
          entering={FadeIn.duration(AnimationDuration.Fast)}
          exiting={FadeOut.duration(AnimationDuration.Fast)}
        >
          {description}
        </Animated.View>
      );
    }

    if (contractAddress) {
      return (
        <Animated.View
          key="contract-address"
          entering={FadeIn.duration(AnimationDuration.Fast)}
          exiting={FadeOut.duration(AnimationDuration.Fast)}
        >
          <Box
            flexDirection={BoxFlexDirection.Row}
            alignItems={BoxAlignItems.Center}
            className="shrink-0 gap-1"
            testID={TokenDetailsIds.header.address}
          >
            <Text
              variant={TextVariant.BodySm}
              fontWeight={FontWeight.Medium}
              color={TextColor.TextAlternative}
              numberOfLines={1}
            >
              {formatCompactContractAddress(contractAddress)}
            </Text>
            <ButtonIcon
              iconName={IconName.Copy}
              size={ButtonIconSize.Xs}
              onPress={handleCopyContractAddress}
              iconProps={{
                color: IconColor.IconAlternative,
                size: IconSize.Sm,
              }}
              testID={TokenDetailsIds.header.copyAddressButton}
              accessibilityLabel={strings('token.contract_address')}
            />
          </Box>
        </Animated.View>
      );
    }

    return null;
  }, [description, contractAddress, handleCopyContractAddress]);

  const hasSubtitle = showTickerBelowName || trailingDetail;

  const subtitleAccessory = useMemo(() => {
    if (!hasSubtitle) {
      return undefined;
    }

    return (
      <Box
        flexDirection={BoxFlexDirection.Row}
        alignItems={BoxAlignItems.Center}
        className="w-full min-w-0 gap-1"
        testID={TokenDetailsIds.header.subtitle}
      >
        {showTickerBelowName ? (
          <Text
            variant={TextVariant.BodySm}
            fontWeight={FontWeight.Medium}
            color={TextColor.TextDefault}
            numberOfLines={1}
            ellipsizeMode="tail"
            className="min-w-0 shrink"
            testID={TokenDetailsIds.header.ticker}
          >
            {tokenTicker}
          </Text>
        ) : null}
        {trailingDetail}
      </Box>
    );
  }, [hasSubtitle, showTickerBelowName, tokenTicker, trailingDetail]);

  return (
    <Box className={className}>
      <Box
        flexDirection={BoxFlexDirection.Row}
        alignItems={BoxAlignItems.Center}
        className="gap-2"
      >
        <BadgeWrapper
          position={BadgeWrapperPosition.BottomRight}
          badge={
            networkBadgeSource ? (
              <BadgeNetwork src={networkBadgeSource} className="size-5" />
            ) : undefined
          }
        >
          <AssetLogo asset={token} />
        </BadgeWrapper>
        <Box flexDirection={BoxFlexDirection.Column} className="min-w-0 flex-1">
          <Box
            flexDirection={BoxFlexDirection.Row}
            alignItems={BoxAlignItems.Center}
            className="gap-1"
          >
            <Text
              variant={TextVariant.BodyMd}
              fontWeight={FontWeight.Bold}
              color={TextColor.TextDefault}
              numberOfLines={1}
              ellipsizeMode="tail"
              className="min-w-0 shrink"
              testID="token-details-title"
            >
              {tokenName}
            </Text>
            {titleEndAccessory ?? defaultTitleEndAccessory}
          </Box>
          {subtitleAccessory}
        </Box>
      </Box>
    </Box>
  );
};

export const TokenDetailsInlineHeader = ({
  token,
  onBackPress,
  onPriceAlertPress,
  onSharePress,
  starButton,
  isGlass = false,
  onLayout,
  scrollY,
}: {
  token: TokenDetailsRouteParams;
  onBackPress: () => void;
  onPriceAlertPress?: () => void;
  onSharePress?: () => void;
  /** Self-contained watchlist star button ReactNode (e.g. WatchlistStarButton). */
  starButton?: ReactNode;
  /**
   * Floats the header over the page on its glass backdrop, with the buttons in
   * capsules, as on the brand refresh.
   */
  isGlass?: boolean;
  /** Reports the floating header's height; pair with `useHeaderGlassInset`. */
  onLayout?: (event: LayoutChangeEvent) => void;
  /** The page's scroll offset, which fades the glass backdrop in. */
  scrollY?: SharedValue<number>;
}) => {
  // Left → right: watchlist star, price alert, share.
  const endAccessory = useMemo(() => {
    const buttons: ReactNode[] = [];

    if (starButton) {
      buttons.push(<React.Fragment key="star">{starButton}</React.Fragment>);
    }
    if (onPriceAlertPress) {
      buttons.push(
        <ButtonIcon
          key="alert"
          iconName={IconName.Notification}
          size={ButtonIconSize.Md}
          onPress={onPriceAlertPress}
          testID={TokenOverviewSelectorsIDs.PRICE_ALERT_BUTTON}
          accessibilityLabel="Create price alert"
        />,
      );
    }
    if (onSharePress) {
      buttons.push(
        <ButtonIcon
          key="share"
          iconName={IconName.Share}
          size={ButtonIconSize.Md}
          onPress={onSharePress}
          testID="share-button"
          accessibilityLabel="Share token"
        />,
      );
    }

    if (buttons.length === 0) return undefined;
    // On glass the actions share one capsule, as on the home header.
    if (isGlass) {
      return <CapsuleGlass className="gap-1 px-1">{buttons}</CapsuleGlass>;
    }
    return (
      <Box flexDirection={BoxFlexDirection.Row} className="gap-2">
        {buttons}
      </Box>
    );
  }, [starButton, onPriceAlertPress, onSharePress, isGlass]);

  const tokenName = token.name?.trim() ?? token.ticker ?? token.symbol;

  return (
    <HeaderHubGlass
      isGlass={isGlass}
      onLayout={onLayout}
      scrollY={scrollY}
      includesTopInset
      leadingItem="back"
      onLeadingPress={onBackPress}
      leadingAccessibilityLabel="Back"
      leadingTestID={CommonSelectorsIDs.BACK_ARROW_BUTTON}
      endAccessory={endAccessory}
      title={tokenName}
      titleMode="scroll"
    />
  );
};
