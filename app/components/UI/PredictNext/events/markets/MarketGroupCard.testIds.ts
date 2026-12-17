export const MarketGroupCardTestIds = {
  card: (groupKey: string) => `predict-next-market-group-${groupKey}`,
  title: (groupKey: string) => `predict-next-market-group-${groupKey}-title`,
  selector: (groupKey: string) =>
    `predict-next-market-group-${groupKey}-selector`,
  selectionMarker: (groupKey: string) =>
    `predict-next-market-group-${groupKey}-selection-marker`,
  option: (groupKey: string, marketId: string) =>
    `predict-next-market-group-${groupKey}-option-${marketId}`,
  row: (groupKey: string, marketId: string, side: 'yes' | 'no') =>
    `predict-next-market-group-${groupKey}-${marketId}-${side}-row`,
  label: (groupKey: string, marketId: string, side: 'yes' | 'no') =>
    `predict-next-market-group-${groupKey}-${marketId}-${side}-label`,
  quoteBar: (groupKey: string, marketId: string, side: 'yes' | 'no') =>
    `predict-next-market-group-${groupKey}-${marketId}-${side}-quote-bar`,
  outcomeButton: (groupKey: string, marketId: string, side: 'yes' | 'no') =>
    `predict-next-market-group-${groupKey}-${marketId}-${side}`,
  percentage: (groupKey: string) =>
    `predict-next-market-group-${groupKey}-percentage`,
} as const;
