import {
  Box,
  BoxAlignItems,
  BoxFlexDirection,
  FontWeight,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import React, { useEffect, useMemo } from 'react';
import { ScrollView } from 'react-native';
import { strings } from '../../../../../../locales/i18n';
import { PerpsProMarketViewSelectorsIDs } from '../../Perps.testIds';
import { usePerpsLivePrices } from '../../hooks/stream';
import { usePerpsMarketStats } from '../../hooks/usePerpsMarketStats';
import { useFundingCountdown } from '../../hooks/useFundingCountdown';
import {
  formatStatPrice,
  getFundingRateDisplay,
} from '../../utils/marketStatsDisplay';
import type { PerpsProMarketStatsBarProps } from './PerpsProMarketStatsBar.types';

interface StatItemProps {
  label: string;
  value: string;
  valueColor?: TextColor;
  testID?: string;
  valueTestID?: string;
}

/**
 * Compact inline label+value pair matching Figma "KeyValue/Base".
 *
 * MMDS KeyValueRow forces full-width padding and a fixed height, which is wrong
 * for this dense horizontal stats strip — so we compose Text directly with the
 * Figma typography (BodyMd Regular label / BodyMd Regular value) and gap-2.
 */
const StatItem: React.FC<StatItemProps> = ({
  label,
  value,
  valueColor,
  testID,
  valueTestID,
}) => (
  <Box
    flexDirection={BoxFlexDirection.Row}
    alignItems={BoxAlignItems.Center}
    className="gap-2"
    testID={testID}
  >
    <Text
      variant={TextVariant.BodyMd}
      fontWeight={FontWeight.Regular}
      color={TextColor.TextAlternative}
      numberOfLines={1}
    >
      {label}
    </Text>
    <Text
      variant={TextVariant.BodyMd}
      fontWeight={FontWeight.Regular}
      color={valueColor ?? TextColor.TextDefault}
      numberOfLines={1}
      testID={valueTestID}
    >
      {value}
    </Text>
  </Box>
);

/**
 * Pro-mode market stats bar.
 *
 * Renders Funding, 24h vol, Open interest, Mark price and Oracle price as a
 * horizontally scrollable row of inline key/value items (Figma 10041:12992),
 * sitting between the chart and the order-form/order-book columns.
 *
 * Volume/OI come from `usePerpsMarketStats`; funding, mark and oracle come from
 * the live price stream (same sources as the lite statistics card). No lite
 * behaviour or shared components are changed by this component.
 */
const PerpsProMarketStatsBar: React.FC<PerpsProMarketStatsBarProps> = ({
  symbol,
  providerId,
  nextFundingTime,
  fundingIntervalHours,
  testID = PerpsProMarketViewSelectorsIDs.STATS_BAR,
  onResolvedStateChange,
}) => {
  const tw = useTailwind();
  const marketStats = usePerpsMarketStats(symbol, providerId);

  useEffect(() => {
    if (marketStats.hasError) {
      onResolvedStateChange?.(symbol, 'error');
      return;
    }
    if (marketStats.dataSymbol !== symbol) {
      onResolvedStateChange?.(symbol, 'loading');
      return;
    }
    onResolvedStateChange?.(
      symbol,
      marketStats.hasLiveData ? 'content' : 'loading',
    );
  }, [
    marketStats.dataSymbol,
    marketStats.hasError,
    marketStats.hasLiveData,
    onResolvedStateChange,
    symbol,
  ]);

  // Live funding + mark/oracle, throttled to match PerpsMarketStatisticsCard.
  const livePrices = usePerpsLivePrices({
    providerId,
    symbols: symbol ? [symbol] : [],
    throttleMs: 2000,
  });
  const livePriceUpdate = symbol ? livePrices[symbol] : undefined;
  const liveFunding = livePriceUpdate?.funding;

  // Same funding rules as PerpsMarketStatisticsCard: live value first, then the
  // stats hook, then the unknown-rate placeholder (never shown as zero).
  const { text: fundingRateDisplay, color: fundingValueColor } = useMemo(
    () => getFundingRateDisplay(liveFunding, marketStats.fundingRate),
    [liveFunding, marketStats.fundingRate],
  );

  // Formatted as "rate / HH:MM:SS" to match the Figma value (not the
  // parenthesized lite form).
  const fundingCountdown = useFundingCountdown({
    nextFundingTime,
    fundingIntervalHours,
  });
  const fundingValue = `${fundingRateDisplay} / ${fundingCountdown}`;

  // Mark and oracle are two distinct values and must come from two distinct
  // fields (TAT-4024). In PriceUpdate, `price` is the live mid, `markPrice` is
  // the venue mark (HyperLiquid markPx) and `oraclePrice` is the exchange
  // oracle. Neither row falls back to the mid.
  const markPriceDisplay = formatStatPrice(livePriceUpdate?.markPrice);
  const oraclePriceDisplay = formatStatPrice(livePriceUpdate?.oraclePrice);

  return (
    <Box testID={testID} className="border-b border-border-muted">
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={tw.style('items-center')}
        keyboardShouldPersistTaps="handled"
        testID={PerpsProMarketViewSelectorsIDs.STATS_BAR_SCROLL}
      >
        {/* Figma: px-4 py-2 gap-4 between KeyValue/Base items */}
        <Box
          flexDirection={BoxFlexDirection.Row}
          alignItems={BoxAlignItems.Center}
          className="gap-4 px-4 py-2"
        >
          <StatItem
            label={strings('perps.market.funding')}
            value={fundingValue}
            valueColor={fundingValueColor}
            testID={PerpsProMarketViewSelectorsIDs.STATS_BAR_FUNDING_RATE}
            valueTestID={
              PerpsProMarketViewSelectorsIDs.STATS_BAR_FUNDING_COUNTDOWN
            }
          />
          <StatItem
            label={strings('perps.market.24h_vol')}
            value={marketStats.volume24h}
            testID={PerpsProMarketViewSelectorsIDs.STATS_BAR_VOLUME}
          />
          <StatItem
            label={strings('perps.market.open_interest')}
            value={marketStats.openInterest}
            testID={PerpsProMarketViewSelectorsIDs.STATS_BAR_OPEN_INTEREST}
          />
          <StatItem
            label={strings('perps.market.mark_price')}
            value={markPriceDisplay}
            testID={PerpsProMarketViewSelectorsIDs.STATS_BAR_MARK_PRICE}
          />
          <StatItem
            label={strings('perps.market.oracle_price')}
            value={oraclePriceDisplay}
            testID={PerpsProMarketViewSelectorsIDs.STATS_BAR_ORACLE_PRICE}
          />
        </Box>
      </ScrollView>
    </Box>
  );
};

export default PerpsProMarketStatsBar;
