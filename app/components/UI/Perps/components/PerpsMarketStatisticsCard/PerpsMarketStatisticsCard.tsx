import React, { useMemo } from 'react';
import {
  Box,
  BoxAlignItems,
  BoxFlexDirection,
  Button,
  ButtonSize,
  ButtonVariant,
  FontWeight,
  KeyValueColumn,
  SectionHeader,
  Tag,
  TagSeverity,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { PERPS_CONSTANTS } from '@metamask/perps-controller';
import { Pressable } from 'react-native';
import { strings } from '../../../../../../locales/i18n';
import { useTheme } from '../../../../../util/theme';
import type { PerpsMarketStatisticsCardProps } from './PerpsMarketStatisticsCard.types';
import {
  PerpsMarketDetailsViewSelectorsIDs,
  PerpsOrderBookViewSelectorsIDs,
} from '../../Perps.testIds';
import DottedUnderline from '../../../DottedUnderline';
import FundingCountdown from '../FundingCountdown';
import { usePerpsLivePrices } from '../../hooks/stream';
import {
  formatFundingRate,
  formatPerpsFiat,
  PRICE_RANGES_UNIVERSAL,
} from '../../utils/formatUtils';
import { FUNDING_RATE_CONFIG } from '../../constants/perpsConfig';
import type { PerpsTooltipContentKey } from '../PerpsBottomSheetTooltip';

interface TooltipStatLabelProps {
  label: string;
  tooltipContentKey: PerpsTooltipContentKey;
  onTooltipPress: (contentKey: PerpsTooltipContentKey) => void;
  testID: string;
}

/**
 * Stat label that opens the market tooltip sheet when tapped, in place of the
 * former info icon. Follows the dotted-underline tooltip label pattern used by
 * the Money tab's APY label (Pressable + DottedUnderline + BodyMd text).
 */
const TooltipStatLabel = ({
  label,
  tooltipContentKey,
  onTooltipPress,
  testID,
}: TooltipStatLabelProps) => {
  const tw = useTailwind();
  const { colors } = useTheme();

  return (
    <Pressable
      onPress={() => onTooltipPress(tooltipContentKey)}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={strings('bridge.tooltip_accessibility_hint')}
      hitSlop={8}
      style={({ pressed }) =>
        tw.style('max-w-full pb-px', pressed && 'opacity-50')
      }
      testID={testID}
    >
      <DottedUnderline color={colors.text.alternative}>
        <Text
          variant={TextVariant.BodyMd}
          fontWeight={FontWeight.Regular}
          color={TextColor.TextAlternative}
          numberOfLines={1}
        >
          {label}
        </Text>
      </DottedUnderline>
    </Pressable>
  );
};

const PerpsMarketStatisticsCard: React.FC<PerpsMarketStatisticsCardProps> = ({
  symbol,
  providerId,
  marketStats,
  onTooltipPress,
  nextFundingTime,
  fundingIntervalHours,
  dexName,
  onOrderBookPress,
}) => {
  const livePrices = usePerpsLivePrices({
    providerId,
    symbols: symbol ? [symbol] : [],
    throttleMs: 2000,
  });

  const liveFunding = symbol ? livePrices[symbol]?.funding : undefined;
  const liveOraclePrice = symbol ? livePrices[symbol]?.oraclePrice : undefined;

  const { fundingRate } = marketStats;

  // A missing rate has no numeric value, so only text and color are derived.
  const fundingRateData = useMemo(() => {
    if (liveFunding !== undefined) {
      return {
        displayText: formatFundingRate(liveFunding),
        color:
          liveFunding >= 0 ? TextColor.SuccessDefault : TextColor.ErrorDefault,
      };
    }

    if (fundingRate === PERPS_CONSTANTS.FallbackPercentageDisplay) {
      return {
        displayText: PERPS_CONSTANTS.FallbackPercentageDisplay,
        color: TextColor.TextDefault,
      };
    }

    if (fundingRate && fundingRate !== FUNDING_RATE_CONFIG.ZeroDisplay) {
      return {
        displayText: fundingRate,
        color: fundingRate.startsWith('-')
          ? TextColor.ErrorDefault
          : TextColor.SuccessDefault,
      };
    }

    return {
      displayText: FUNDING_RATE_CONFIG.ZeroDisplay,
      color: TextColor.SuccessDefault,
    };
  }, [liveFunding, fundingRate]);

  const fundingValueContent = useMemo(
    () => (
      <Box
        flexDirection={BoxFlexDirection.Row}
        alignItems={BoxAlignItems.Baseline}
        className="gap-1.5"
      >
        <Text
          variant={TextVariant.BodyMd}
          fontWeight={FontWeight.Regular}
          color={fundingRateData.color}
        >
          {fundingRateData.displayText}
        </Text>
        <FundingCountdown
          variant={TextVariant.BodySm}
          color={TextColor.TextAlternative}
          nextFundingTime={nextFundingTime}
          fundingIntervalHours={fundingIntervalHours}
          testID={
            PerpsMarketDetailsViewSelectorsIDs.STATISTICS_FUNDING_COUNTDOWN
          }
        />
      </Box>
    ),
    [fundingRateData, nextFundingTime, fundingIntervalHours],
  );

  const oraclePriceContent = useMemo(
    () => (
      <Text
        variant={TextVariant.BodyMd}
        fontWeight={FontWeight.Regular}
        color={TextColor.TextDefault}
        testID={PerpsMarketDetailsViewSelectorsIDs.STATISTICS_ORACLE_PRICE}
      >
        {liveOraclePrice
          ? formatPerpsFiat(parseFloat(liveOraclePrice), {
              ranges: PRICE_RANGES_UNIVERSAL,
            })
          : '-'}
      </Text>
    ),
    [liveOraclePrice],
  );

  const statsTitle = useMemo(
    () => (
      <Box
        flexDirection={BoxFlexDirection.Row}
        alignItems={BoxAlignItems.Center}
        gap={2}
      >
        <Text variant={TextVariant.HeadingMd} color={TextColor.TextDefault}>
          {strings('perps.market.stats')}
        </Text>
        {dexName ? (
          <Tag severity={TagSeverity.Neutral}>{dexName.toUpperCase()}</Tag>
        ) : null}
      </Box>
    ),
    [dexName],
  );

  return (
    <Box paddingBottom={3}>
      <SectionHeader title={statsTitle} />

      <Box paddingHorizontal={4}>
        <Box gap={3}>
          <Box flexDirection={BoxFlexDirection.Row} gap={3}>
            <KeyValueColumn
              className="flex-1"
              keyLabel={strings('perps.market.24h_volume')}
              keyTextProps={{ fontWeight: FontWeight.Regular }}
              value={marketStats.volume24h}
              valueTextProps={{ fontWeight: FontWeight.Regular }}
            />
            <KeyValueColumn
              className="flex-1"
              keyLabel={
                <TooltipStatLabel
                  label={strings('perps.market.open_interest')}
                  tooltipContentKey="open_interest"
                  onTooltipPress={onTooltipPress}
                  testID={
                    PerpsMarketDetailsViewSelectorsIDs.OPEN_INTEREST_INFO_ICON
                  }
                />
              }
              value={marketStats.openInterest}
              valueTextProps={{ fontWeight: FontWeight.Regular }}
            />
          </Box>

          <Box flexDirection={BoxFlexDirection.Row} gap={3}>
            <KeyValueColumn
              className="flex-1"
              keyLabel={
                <TooltipStatLabel
                  label={strings('perps.market.funding_rate')}
                  tooltipContentKey="funding_rate"
                  onTooltipPress={onTooltipPress}
                  testID={
                    PerpsMarketDetailsViewSelectorsIDs.FUNDING_RATE_INFO_ICON
                  }
                />
              }
              style={styles.statisticsItem}
              keyLabel={strings('perps.market.funding_rate')}
              keyTextProps={{ className: 'flex-1 min-w-0' }}
              keyEndButtonIconProps={{
                iconName: IconName.Info,
                onPress: () => onTooltipPress('funding_rate'),
                testID:
                  PerpsMarketDetailsViewSelectorsIDs.FUNDING_RATE_INFO_ICON,
              }}
              value={fundingValueContent}
            />
            <KeyValueColumn
              className="flex-1"
              keyLabel={
                <TooltipStatLabel
                  label={strings('perps.market.oracle_price')}
                  tooltipContentKey="oracle_price"
                  onTooltipPress={onTooltipPress}
                  testID="perps-market-details-oracle-price-info-icon"
                />
              }
              value={oraclePriceContent}
            />
          </Box>
        </Box>

        {onOrderBookPress ? (
          <Button
            variant={ButtonVariant.Secondary}
            isFullWidth
            size={ButtonSize.Lg}
            onPress={onOrderBookPress}
            className="mt-3"
            testID={PerpsOrderBookViewSelectorsIDs.CONTAINER}
          >
            {strings('perps.market.order_book')}
          </Button>
        ) : null}
      </Box>
    </Box>
  );
};

export default PerpsMarketStatisticsCard;
