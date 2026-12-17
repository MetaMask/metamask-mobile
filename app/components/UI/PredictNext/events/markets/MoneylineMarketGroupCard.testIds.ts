export const MoneylineMarketGroupCardTestIds = {
  card: (groupKey: string) => `predict-next-moneyline-${groupKey}`,
  row: (groupKey: string, marketId: string) =>
    `predict-next-moneyline-${groupKey}-${marketId}`,
  logo: (groupKey: string, marketId: string) =>
    `predict-next-moneyline-${groupKey}-${marketId}-logo`,
  logoFallback: (groupKey: string, marketId: string) =>
    `predict-next-moneyline-${groupKey}-${marketId}-logo-fallback`,
  drawBadge: (groupKey: string, marketId: string) =>
    `predict-next-moneyline-${groupKey}-${marketId}-draw-badge`,
  label: (groupKey: string, marketId: string) =>
    `predict-next-moneyline-${groupKey}-${marketId}-label`,
  line: (groupKey: string, marketId: string) =>
    `predict-next-moneyline-${groupKey}-${marketId}-line`,
  price: (groupKey: string, marketId: string) =>
    `predict-next-moneyline-${groupKey}-${marketId}-price`,
} as const;
