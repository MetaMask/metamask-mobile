export const MoneyEarningsViewTestIds = {
  CONTAINER: 'money-earnings-view-container',
  VAULT_LOADING: 'money-earnings-view-vault-loading',
  VAULT_LOADING_SPINNER: 'money-earnings-view-vault-loading-spinner',
  EARNINGS_PANEL: 'money-earnings-view-panel-earnings',
  ALLOCATION_PANEL: 'money-earnings-view-panel-allocation',
  BACK_BUTTON: 'money-earnings-view-back-button',
  TAB_EARNINGS: 'money-earnings-view-tab-earnings',
  TAB_APY: 'money-earnings-view-tab-apy',
  TAB_ALLOCATION: 'money-earnings-view-tab-allocation',
  APY_PANEL: 'money-earnings-view-panel-apy',
  APY_HERO: 'money-earnings-view-apy-hero',
  APY_CURRENT_LABEL: 'money-earnings-view-apy-current-label',
  APY_PAST_LABEL: 'money-earnings-view-apy-past-label',
  APY_PERCENTAGE: 'money-earnings-view-apy-percentage',
  APY_CHANGE: 'money-earnings-view-apy-change',
  APY_DATE_RANGE: 'money-earnings-view-apy-date-range',
  APY_CHART: 'money-earnings-view-apy-chart',
  APY_CHART_PLOT: 'money-earnings-view-apy-chart-plot',
  APY_CHART_LINE: 'money-earnings-view-apy-chart-line',
  APY_CHART_MARKER: 'money-earnings-view-apy-chart-marker',
  APY_CHART_MARKER_INNER: 'money-earnings-view-apy-chart-marker-inner',
  APY_CHART_SELECTOR_LINE: 'money-earnings-view-apy-chart-selector-line',
  APY_CHART_AXIS_LABEL: (index: number): string =>
    `money-earnings-view-apy-chart-axis-label-${index}`,
  APY_CHART_POINT: (index: number): string =>
    `money-earnings-view-apy-chart-point-${index}`,
  APY_CHART_GRIDLINE: (index: number): string =>
    `money-earnings-view-apy-chart-gridline-${index}`,
  APY_RANGE_SELECTOR: 'money-earnings-view-apy-range-selector',
  APY_RANGE_OPTION: (range: string): string =>
    `money-earnings-view-apy-range-option-${range}`,
  APY_LOADING: 'money-earnings-view-apy-loading',
  APY_CHART_LOADING: 'money-earnings-view-apy-chart-loading',
  APY_EMPTY: 'money-earnings-view-apy-empty',
  APY_ERROR: 'money-earnings-view-apy-error',
  APY_RETRY: 'money-earnings-view-apy-retry',
  AVERAGE_APY_SECTION: 'money-earnings-view-average-apy-section',
  AVERAGE_APY_HEADER: 'money-earnings-view-average-apy-header',
  AVERAGE_APY_ROW: (period: string): string =>
    `money-earnings-view-average-apy-row-${period}`,
  AVERAGE_APY_VALUE: (period: string): string =>
    `money-earnings-view-average-apy-value-${period}`,
  AVERAGE_APY_VALUE_LOADING: (period: string): string =>
    `money-earnings-view-average-apy-value-loading-${period}`,
  AVERAGE_APY_CHANGE: (period: string): string =>
    `money-earnings-view-average-apy-change-${period}`,
  AVERAGE_APY_CHANGE_LOADING: (period: string): string =>
    `money-earnings-view-average-apy-change-loading-${period}`,
  AVERAGE_APY_DISCLAIMER: 'money-earnings-view-average-apy-disclaimer',
  HERO: 'money-earnings-view-hero',
  HERO_TOTAL: 'money-earnings-view-hero-total',
  HERO_TOTAL_SKELETON: 'money-earnings-view-hero-total-skeleton',
  HERO_PERIOD_DATE: 'money-earnings-view-hero-period-date',
  HERO_PERIOD_DATE_SKELETON: 'money-earnings-view-hero-period-date-skeleton',
  CHART: 'money-earnings-view-chart',
  CHART_PLOT: 'money-earnings-view-chart-plot',
  CHART_SLOT: (index: number): string =>
    `money-earnings-view-chart-slot-${index}`,
  CHART_FILL: (index: number): string =>
    `money-earnings-view-chart-fill-${index}`,
  CHART_X_LABEL: (index: number): string =>
    `money-earnings-view-chart-x-label-${index}`,
  CHART_Y_LABEL: (index: number): string =>
    `money-earnings-view-chart-y-label-${index}`,
  CHART_GRIDLINE: (index: number): string =>
    `money-earnings-view-chart-gridline-${index}`,
  RANGE_SELECTOR: 'money-earnings-view-range-selector',
  ALLOCATION_ERROR: 'money-earnings-view-allocation-error',
  ALLOCATION_EMPTY: 'money-earnings-view-allocation-empty',
  ALLOCATION_DEGRADED: 'money-earnings-view-allocation-degraded',
  ALLOCATION_DETAILS_DIVIDER: 'money-earnings-view-allocation-details-divider',
  ALLOCATION_RISKS_DIVIDER: 'money-earnings-view-allocation-risks-divider',
  SUMMARY: 'money-earnings-view-summary',
  SUMMARY_ROW: (index: number): string =>
    `money-earnings-view-summary-row-${index}`,
  SUMMARY_ROW_DATE: (index: number): string =>
    `money-earnings-view-summary-row-date-${index}`,
  SUMMARY_ROW_VALUE: (index: number): string =>
    `money-earnings-view-summary-row-value-${index}`,
  SUMMARY_ROW_SKELETON: (index: number): string =>
    `money-earnings-view-summary-row-skeleton-${index}`,
  SUMMARY_NOTE: 'money-earnings-view-summary-note',
  ADD_BUTTON: 'money-earnings-view-add-button',
  LOADING: 'money-earnings-view-loading',
  ERROR: 'money-earnings-view-error',
  EMPTY: 'money-earnings-view-empty',
} as const;
