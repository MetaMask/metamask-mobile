import React from 'react';
import { ChartType } from '../../Charts/AdvancedChart/AdvancedChart.types';
import { OHLCVBar } from '../../Charts/AdvancedChart/OHLCVBar/OHLCVBar';
import { TokenPriceTitleHub } from './TokenPriceTitleHub';
import { usePriceChartContext } from './Price.context';

export interface PriceHeaderProps {
  /**
   * Show the range label ("Past week") next to the change in line mode.
   * Candle mode always shows "Today", since its change is always 24h.
   */
  showPeriodLabel?: boolean;
}

/**
 * Price, change, and period label above the chart. Swaps between the line-mode
 * title, the candle crosshair readout, and the default candle title.
 */
export const PriceHeader = ({ showPeriodLabel = true }: PriceHeaderProps) => {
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

  if (isLineMode) {
    return (
      <TokenPriceTitleHub
        price={lineTitlePrice}
        displayDiff={lineTitleDiff}
        comparePrice={lineTitleComparePrice}
        periodLabel={showPeriodLabel ? lineTitleDate : undefined}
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
      periodLabel={displayDate}
      currentCurrency={currentCurrency}
      isLoading={isLoading}
      isChangeLoading={chartLoading}
      ambientColor={ambientColor}
      getPriceDiffStyle={getPriceDiffStyle}
      changeFormat="signedCurrency"
    />
  );
};
