// TEMP (refactor/tdp-indicator-config verification) — do not merge.
//
// Indicators that are NOT part of the built-in registry, supplied purely via
// the AdvancedChart `indicatorDefinitions` prop. No WebView changes: if these
// render with legend pills, the registry refactor works end to end.
//
// Plot titles / input ids are from TradingView v30.1.0 study metainfo.

import type { IndicatorDefinitions } from '../../../Charts/AdvancedChart/AdvancedChart.types';
import type { ToggleIndicatorOption } from '../../../Charts/AdvancedChart/indicatorRegistry';
import type { Colors } from '../../../../../util/theme/models';

export const PERPS_SPIKE_TOGGLE_INDICATORS: readonly ToggleIndicatorOption[] = [
  { name: 'RSI' },
  { name: 'MACD', showDividerAfter: true },
  { name: 'EMA21' },
  { name: 'VWAP' },
  { name: 'STOCH' },
  { name: 'ATR' },
];

export const buildPerpsSpikeIndicatorDefinitions = (
  colors: Colors,
): IndicatorDefinitions => ({
  // Main pane, single plot.
  EMA21: {
    study: {
      name: 'Moving Average Exponential',
      inputs: { length: 21 },
      overrides: { 'Plot.color': colors.warning.default },
    },
    legend: {
      plots: [
        { tvTitle: 'Plot', label: 'EMA(21)', color: colors.warning.default },
      ],
    },
  },
  // Main pane, plot titled "VWAP" (not "Plot").
  VWAP: {
    study: {
      name: 'VWAP',
      overrides: { 'VWAP.color': colors.primary.default },
    },
    legend: {
      plots: [
        { tvTitle: 'VWAP', label: 'VWAP', color: colors.primary.default },
      ],
    },
  },
  // Sub pane, two plots combined into one titled pill.
  STOCH: {
    study: {
      name: 'Stochastic',
      inputs: { in_0: 14, in_1: 1, in_2: 3 },
      overrides: {
        '%K.color': colors.success.default,
        '%D.color': colors.error.default,
      },
      pane: 'sub',
    },
    legend: {
      title: 'Stoch(14,1,3)',
      plots: [
        { tvTitle: '%K', label: '%K', color: colors.success.default },
        { tvTitle: '%D', label: '%D', color: colors.error.default },
      ],
    },
  },
  // Sub pane, no legend block → chart only, no pill, no legend retry.
  ATR: {
    study: {
      name: 'Average True Range',
      inputs: { in_0: 14 },
      overrides: { 'Plot.color': colors.text.alternative },
      pane: 'sub',
    },
  },
});
