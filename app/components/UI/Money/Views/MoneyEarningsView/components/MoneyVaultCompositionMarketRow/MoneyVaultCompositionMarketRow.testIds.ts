export const MoneyVaultCompositionMarketRowTestIds = {
  LOADING: 'money-vault-composition-market-row-loading',
  ROW: (componentKey: string): string =>
    `money-vault-composition-market-row-${componentKey}`,
  ICON: (componentKey: string): string =>
    `money-vault-composition-market-row-icon-${componentKey}`,
  PRIMARY_LABEL: (componentKey: string): string =>
    `money-vault-composition-market-row-primary-label-${componentKey}`,
  SECONDARY_LABEL: (componentKey: string): string =>
    `money-vault-composition-market-row-secondary-label-${componentKey}`,
  ALLOCATION: (componentKey: string): string =>
    `money-vault-composition-market-row-allocation-${componentKey}`,
  APY: (componentKey: string): string =>
    `money-vault-composition-market-row-apy-${componentKey}`,
} as const;
