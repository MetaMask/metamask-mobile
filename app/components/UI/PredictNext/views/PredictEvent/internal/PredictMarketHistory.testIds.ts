import type { PredictMarketHistoryRange } from '../../../types';

const RANGE_PREFIX = 'predict-market-history-range-';

export const PredictMarketHistoryTestIds = {
  VIEW: 'predict-market-history',
  LOADING: 'predict-market-history-loading',
  ERROR: 'predict-market-history-error',
  ERROR_MESSAGE: 'predict-market-history-error-message',
  RETRY: 'predict-market-history-retry',
  EMPTY: 'predict-market-history-empty',
  EMPTY_MESSAGE: 'predict-market-history-empty-message',
  CHART: 'predict-market-history-chart',
  RANGES: 'predict-market-history-ranges',
  RANGE_PREFIX,
  range: (range: PredictMarketHistoryRange) => `${RANGE_PREFIX}${range}`,
  LEGEND: 'predict-market-history-legend',
  legendItem: (marketId: string) =>
    `predict-market-history-legend-item-${marketId}`,
  legendValue: (marketId: string) =>
    `predict-market-history-legend-value-${marketId}`,
  chartLabel: (id: string) => `predict-market-history-chart-label-${id}`,
  chartValue: (id: string) => `predict-market-history-chart-value-${id}`,
} as const;
