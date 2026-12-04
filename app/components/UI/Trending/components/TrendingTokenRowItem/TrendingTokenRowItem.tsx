import React, { useCallback, useMemo } from 'react';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import {
  getTrendingTokenRowAddButtonTestId,
  getTrendingTokenRowItemTestId,
} from './TrendingTokenRowItem.testIds';
import { Pressable, TouchableOpacity, View } from 'react-native';
import { useSelector } from 'react-redux';
import { strings } from '../../../../../../locales/i18n';
import Text, {
  TextColor,
  TextVariant,
} from '../../../../../component-library/components/Texts/Text';
import { useStyles } from '../../../../../component-library/hooks';
import styleSheet from './TrendingTokenRowItem.styles';
import {
  BadgeNetwork,
  BadgeWrapper,
  BadgeWrapperPosition,
  ButtonIcon,
  ButtonIconSize,
  Icon,
  IconName,
  IconSize,
} from '@metamask/design-system-react-native';
import { TrendingAsset } from '@metamask/assets-controllers';
import TrendingTokenLogo from '../TrendingTokenLogo';
import { isCaipAssetType, isCaipChainId } from '@metamask/utils';
import { getResultTypeConfig } from '../../../SecurityTrust/utils/securityUtils';
import {
  caipChainIdToHex,
  getCaipChainIdFromAssetId,
  getNetworkBadgeSrc,
  formatMarketStats,
  formatSearchStats,
  getPriceChangeFieldKey,
} from './utils';
import { NATIVE_SWAPS_TOKEN_ADDRESS } from '../../../../../constants/bridge';
import type { TransactionActiveAbTestEntry } from '../../../../../util/transactions/transaction-active-ab-test-attribution-registry';
import { formatPriceWithSubscriptNotation } from '../../../../../util/number/subscriptNotation';
import { TimeOption } from '../TrendingTokensBottomSheet';
import { getTrendingTokenImageUrl } from '../../utils/getTrendingTokenImageUrl';
import type { TrendingFilterContext } from '../TrendingTokensList/TrendingTokensList';
import { TokenDetailsSource } from '../../../TokenDetails/constants/constants';
import { useTrendingTokenPress } from '../../hooks/useTrendingTokenPress/useTrendingTokenPress';
import SecurityTrustInlineBadge from '../../../SecurityTrust/components/SecurityTrustInlineBadge/SecurityTrustInlineBadge';
import { selectCurrentCurrency } from '../../../../../selectors/currencyRateController';
/**
 * Gets the text color for price percentage change
 */
const getPriceChangeColor = (priceChange: number): TextColor => {
  if (priceChange === 0) return TextColor.Default;
  return priceChange > 0 ? TextColor.Success : TextColor.Error;
};

/**
 * Gets the prefix symbol for price percentage change
 */
const getPriceChangePrefix = (
  priceChange: number,
  isPositive: boolean,
): string => {
  if (priceChange === 0) return '';
  return isPositive ? '+' : '-';
};

export type TrendingTokenRowSubtitle = 'marketStats' | 'search';

interface TrendingTokenRowItemProps {
  token: TrendingAsset;
  selectedTimeOption?: TimeOption;
  /** 0-indexed position in the list for analytics */
  position?: number;
  /** Filter context for analytics tracking */
  filterContext?: TrendingFilterContext;
  /**
   * Token Details `source` for MetaMetrics (e.g. Explore trending vs Swaps trending).
   * @default TokenDetailsSource.Trending
   */
  tokenDetailsSource?: TokenDetailsSource;
  /** Passed through to Asset navigation for tx-scoped `active_ab_tests` */
  transactionActiveAbTests?: TransactionActiveAbTestEntry[];
  /**
   * Custom press handler. When provided, bypasses default navigation to the
   * asset details screen (including network-add logic and analytics tracking).
   */
  onPress?: (token: TrendingAsset) => void;
  /**
   * Called synchronously before the card's press handler fires.
   * Useful for injecting analytics without overriding navigation.
   */
  onCardPress?: () => void;
  /**
   * When the same token row appears in multiple Explore sections, set this to keep
   * `testID` (and E2E selectors) unique per instance.
   */
  testIdInstanceKey?: string;
  /** Optional trailing action button rendered on the right of the row. */
  endAction?: QuickActionButton;
  /** Optional utility classes applied to the interactive row root. */
  className?: string;
  /** @deprecated Use `className` instead. */
  twClassName?: string;
  /**
   * Subtitle layout. `marketStats` is market cap and volume.
   * `search` is the token symbol and market cap.
   */
  subtitle?: TrendingTokenRowSubtitle;
}

/**
 * Trailing action button variants for {@link TrendingTokenRowItem}.
 *
 * - `quick-trade`: circular Quick Trade button.
 * - `watchlist`: outline star button (add to watchlist), matching perps.
 */
export type QuickActionButton =
  | { type: 'quick-trade'; onPress: (token: TrendingAsset) => void }
  | { type: 'watchlist'; onPress: (token: TrendingAsset) => void };

/**
 * Converts a TrendingAsset to Asset navigation params
 */
export const getAssetNavigationParams = (
  token: TrendingAsset,
  source: TokenDetailsSource,
  transactionActiveAbTests?: TransactionActiveAbTestEntry[],
) => {
  const [caipChainId, assetIdentifier] = token.assetId.split('/');
  if (!isCaipChainId(caipChainId)) return undefined;

  const isEvmChain = caipChainId.startsWith('eip155:');
  const isNativeToken = assetIdentifier?.startsWith('slip44:');
  const address = isNativeToken
    ? NATIVE_SWAPS_TOKEN_ADDRESS
    : assetIdentifier?.split(':')[1];

  const hexChainId = caipChainIdToHex(caipChainId);

  return {
    chainId: hexChainId,
    address: isEvmChain ? address : token.assetId,
    symbol: token.symbol,
    name: token.name,
    decimals: token.decimals,
    image: getTrendingTokenImageUrl(token.assetId),
    pricePercentChange1d: token.priceChangePct?.h24
      ? parseFloat(token.priceChangePct.h24)
      : undefined,
    isNative: isNativeToken,
    isETH: isNativeToken && hexChainId === '0x1',
    isStaked: false,
    isFromTrending: true,
    source,
    rwaData: token.rwaData,
    securityData: token.securityData,
    ...(isCaipAssetType(token.assetId) && { caipAssetId: token.assetId }),
    ...(transactionActiveAbTests?.length && { transactionActiveAbTests }),
  };
};

const TrendingTokenRowItem = ({
  token,
  selectedTimeOption = TimeOption.TwentyFourHours,
  position,
  filterContext,
  tokenDetailsSource = TokenDetailsSource.Trending,
  transactionActiveAbTests,
  onPress,
  onCardPress,
  testIdInstanceKey,
  endAction,
  className,
  twClassName,
  subtitle: subtitleVariant = 'marketStats',
}: TrendingTokenRowItemProps) => {
  const { styles } = useStyles(styleSheet, {});
  const tw = useTailwind();
  const currentCurrency = useSelector(selectCurrentCurrency) || 'usd';

  const caipChainId = useMemo(
    () => getCaipChainIdFromAssetId(token.assetId),
    [token.assetId],
  );

  const networkBadgeImageSource = useMemo(
    () => getNetworkBadgeSrc(caipChainId),
    [caipChainId],
  );

  const securityBadge = useMemo(
    () => getResultTypeConfig(token.securityData?.resultType).badge,
    [token.securityData?.resultType],
  );

  const subtitle =
    subtitleVariant === 'search'
      ? formatSearchStats(token.symbol, token.marketCap ?? 0, currentCurrency)
      : formatMarketStats(
          token.marketCap ?? 0,
          token.aggregatedUsdVolume ?? 0,
          currentCurrency,
        );

  const priceChangeFieldKey = getPriceChangeFieldKey(selectedTimeOption);
  const pricePercentChangeString = token.priceChangePct?.[priceChangeFieldKey];
  const pricePercentChange = pricePercentChangeString
    ? parseFloat(pricePercentChangeString)
    : undefined;

  const hasPercentageChange =
    pricePercentChange !== undefined && !isNaN(pricePercentChange);
  const isPositiveChange = hasPercentageChange && pricePercentChange > 0;

  const { onPress: defaultOnPress } = useTrendingTokenPress({
    token,
    index: position,
    filterContext,
    tokenDetailsSource,
    transactionActiveAbTests,
    selectedTimeOption,
  });

  const handlePress = useCallback(async () => {
    onCardPress?.();
    if (onPress) {
      onPress(token);
      return;
    }
    await defaultOnPress();
  }, [onPress, onCardPress, token, defaultOnPress]);

  const rowClassName = [twClassName, className].filter(Boolean).join(' ');

  const rowTestId = testIdInstanceKey
    ? getTrendingTokenRowItemTestId(`${testIdInstanceKey}-${token.assetId}`)
    : getTrendingTokenRowItemTestId(token.assetId);

  return (
    <TouchableOpacity
      style={[
        styles.container,
        rowClassName ? tw.style(rowClassName) : undefined,
      ]}
      onPress={handlePress}
      testID={rowTestId}
    >
      <BadgeWrapper
        position={BadgeWrapperPosition.BottomRight}
        badge={
          <BadgeNetwork src={networkBadgeImageSource} className="size-5" />
        }
      >
        <TrendingTokenLogo
          assetId={token.assetId}
          symbol={token.symbol}
          size={40}
          recyclingKey={token.assetId}
        />
      </BadgeWrapper>
      <View style={styles.leftContainer}>
        <View style={styles.tokenHeaderRow}>
          <Text
            variant={TextVariant.BodyMDMedium}
            color={TextColor.Default}
            numberOfLines={1}
            ellipsizeMode="tail"
            style={styles.tokenName}
          >
            {token?.name ?? token?.symbol}
          </Text>
          {securityBadge && (
            <SecurityTrustInlineBadge
              badge={securityBadge}
              iconTestID={
                securityBadge.label === null ? 'security-badge-icon' : undefined
              }
            />
          )}
        </View>
        <Text
          variant={TextVariant.BodySM}
          color={TextColor.Alternative}
          numberOfLines={1}
          ellipsizeMode="tail"
          style={styles.marketStats}
        >
          {subtitle}
        </Text>
      </View>
      <View style={styles.rightContainer}>
        <Text variant={TextVariant.BodyMDMedium} color={TextColor.Default}>
          {formatPriceWithSubscriptNotation(token.price, currentCurrency)}
        </Text>
        {parseFloat(token.price) === 0 ? (
          <Text variant={TextVariant.BodySM} color={TextColor.Alternative}>
            —
          </Text>
        ) : (
          hasPercentageChange && (
            <Text
              variant={TextVariant.BodySM}
              color={getPriceChangeColor(pricePercentChange)}
            >
              {getPriceChangePrefix(pricePercentChange, isPositiveChange)}
              {Math.abs(pricePercentChange).toFixed(2)}%
            </Text>
          )
        )}
      </View>
      {endAction?.type === 'watchlist' && (
        <ButtonIcon
          iconName={IconName.Star}
          size={ButtonIconSize.Md}
          onPress={() => endAction.onPress(token)}
          accessibilityLabel={strings('token_watchlist.add_to_watchlist')}
          testID={getTrendingTokenRowAddButtonTestId(token.assetId)}
          className="self-center"
        />
      )}
      {endAction?.type === 'quick-trade' && (
        <Pressable
          onPress={(e) => {
            e?.stopPropagation?.();
            endAction.onPress(token);
          }}
          hitSlop={8}
          testID="quick-trade-button"
          accessibilityRole="button"
          style={({ pressed }) => [
            styles.quickTradeButton,
            pressed && { opacity: 0.5 },
          ]}
        >
          <Icon
            name={IconName.Flash}
            size={IconSize.Md}
            className="text-icon-default"
          />
        </Pressable>
      )}
    </TouchableOpacity>
  );
};

TrendingTokenRowItem.displayName = 'TrendingTokenRowItem';

export default React.memo(TrendingTokenRowItem);
