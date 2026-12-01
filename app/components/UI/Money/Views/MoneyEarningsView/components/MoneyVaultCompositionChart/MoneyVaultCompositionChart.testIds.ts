export const MoneyVaultCompositionChartTestIds = {
  LOADING: 'money-vault-composition-chart-loading',
  CHART: 'money-vault-composition-chart',
  BAR: 'money-vault-composition-chart-bar',
  EMPTY: 'money-vault-composition-chart-empty',
  INVALID: 'money-vault-composition-chart-invalid',
  SEGMENT: (componentKey: string): string =>
    `money-vault-composition-chart-segment-${componentKey}`,
} as const;
