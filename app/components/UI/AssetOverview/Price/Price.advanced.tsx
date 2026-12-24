import React from 'react';
import { TokenI } from '../../Tokens/types';
import type {
  TimePeriod,
  TokenPrice,
} from '../../../../components/hooks/useTokenHistoricalPrices';
import { PriceProvider } from './Price.context';
import { PriceHeader } from './Price.Header';
import { PriceChartSection } from './Price.Chart';

export interface PriceAdvancedProps {
  asset: TokenI;
  currentPrice: number;
  currentCurrency: string;
  /** Historical-prices change, used for the line-mode title and as the candle fallback. */
  priceDiff: number;
  /** Historical-prices reference price, used for the line-mode title. */
  comparePrice: number;
  isLoading: boolean;
  /** Historical Prices API series; drives the line chart. Candles come from OHLCV. */
  prices?: TokenPrice[];
  timePeriod?: TimePeriod;
  setTimePeriod?: (period: TimePeriod) => void;
  onPriceDirectionChange?: (isPositive: boolean) => void;
  /** CAIP-19 id whose streamed market-stats quote drives the resting header in both modes. */
  marketStatsAssetId?: string;
  /** Polled 24h % change, used when the market-stats quote has none. */
  pricePercentChange1d?: number;
  hasInsufficientCoverage?: boolean;
  /** Draws the controls under the chart as glass; the screen passes its flag. */
  isGlass?: boolean;
}

/**
 * Default composition of the price header and chart. Callers that need to place
 * their own sections between the two should compose `Price.Provider`,
 * `Price.Header`, and `Price.Chart` directly.
 */
const PriceAdvanced = ({ isGlass, ...props }: PriceAdvancedProps) => (
  <PriceProvider {...props}>
    <PriceHeader />
    <PriceChartSection uniformSpacing isGlass={isGlass} />
  </PriceProvider>
);

export default PriceAdvanced;
