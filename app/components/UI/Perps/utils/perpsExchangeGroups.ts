import type { PerpsProviderType } from '@metamask/perps-controller';

export interface PerpsExchangeGroup<TItem> {
  providerId: PerpsProviderType;
  items: TItem[];
}

/**
 * Splits a sheet's positions or orders by exchange, preserving row order.
 * Rows without a `providerId` come from a single-venue provider and belong to
 * `fallbackProviderId`.
 *
 * @param rows - Positions or orders the sheet lists.
 * @param fallbackProviderId - Exchange for untagged rows.
 * @returns One group per exchange that has rows, in the order the rows arrive.
 */
export const groupRowsByExchange = <
  TItem extends { providerId?: PerpsProviderType },
>(
  rows: TItem[],
  fallbackProviderId?: PerpsProviderType | null,
): PerpsExchangeGroup<TItem>[] => {
  const groups = new Map<PerpsProviderType, TItem[]>();
  for (const row of rows) {
    const providerId = row.providerId ?? fallbackProviderId;
    if (!providerId) continue; // An untagged aggregated row has no safe write route.
    const item = row.providerId ? row : { ...row, providerId };
    const items = groups.get(providerId);
    if (items) {
      items.push(item);
    } else {
      groups.set(providerId, [item]);
    }
  }
  return Array.from(groups, ([providerId, items]) => ({
    providerId,
    items,
  }));
};
