import React from 'react';
import { ChartType } from '../../Charts/AdvancedChart/AdvancedChart.types';
import { OHLCVBar } from '../../Charts/AdvancedChart/OHLCVBar/OHLCVBar';
import { TokenPriceTitleHub } from './TokenPriceTitleHub';
import { usePriceChartContext } from './Price.context';

/**
 * Where the period label ("Today", "Past week") shows next to the change:
 * - `always`: in both chart types.
 * - `candle`: only in candle mode, where the change is always 24h ("Today").
 * - `never`: hidden.
 */
export type PriceHeaderPeriodLabel = 'always' | 'candle' | 'never';

export interface PriceHeaderProps {
  periodLabel?: PriceHeaderPeriodLabel;
}

/**
 * Price, change, and period label above the chart. Swaps between the line-mode
 * title, the candle crosshair readout, and the default candle title.
 */
export const PriceHeader = ({ periodLabel = 'always' }: PriceHeaderProps) => {
  const {
    ambientColor,
    changePercent,
    changePercentColor,
    chartLoading,
    chartType,
    comparePrice,
    crosshairData,
    currentCurrency,
    currentPrice,
    displayDate,
    displayDiff,
    displayPrice,
    getLinePriceDiffStyle,
    getPriceDiffStyle,
    headerComparePrice,
    isCrosshairActive,
    isLineMode,
    isLoading,
    lineAmbientColor,
    lineTitleComparePrice,
    lineTitleDate,
    lineTitleDiff,
    lineTitlePrice,
  } = usePriceChartContext();

  if (Number.isNaN(currentPrice)) {
    return null;
  }

  const showLinePeriodLabel = periodLabel === 'always';
  const showCandlePeriodLabel = periodLabel !== 'never';

  if (isLineMode) {
    return (
      <TokenPriceTitleHub
        price={lineTitlePrice}
        displayDiff={lineTitleDiff}
        comparePrice={lineTitleComparePrice}
        periodLabel={showLinePeriodLabel ? lineTitleDate : undefined}
        currentCurrency={currentCurrency}
        isLoading={isLoading}
        ambientColor={lineAmbientColor}
        getPriceDiffStyle={getLinePriceDiffStyle}
      />
    );
  }

  if (isCrosshairActive && crosshairData) {
    return (
      <OHLCVBar
        data={crosshairData}
        currency={currentCurrency}
        changePercent={changePercent}
        changePercentColor={changePercentColor}
      />
    );
  }

  return (
    <TokenPriceTitleHub
      price={displayPrice}
      displayDiff={displayDiff}
      comparePrice={
        headerComparePrice ??
        (chartType === ChartType.Candles ? comparePrice : null)
      }
      periodLabel={showCandlePeriodLabel ? displayDate : undefined}
      currentCurrency={currentCurrency}
      isLoading={isLoading}
      isChangeLoading={chartLoading}
      ambientColor={ambientColor}
      getPriceDiffStyle={getPriceDiffStyle}
      changeFormat="signedCurrency"
    />
  );
};
