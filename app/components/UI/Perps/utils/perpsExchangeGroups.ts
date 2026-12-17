import type { PerpsProviderType } from '@metamask/perps-controller';

/**
 * Exchange names shown on the per-exchange summary sheets. The design copy
 * capitalises the brand as "Hyperliquid", unlike `PROVIDER_DISPLAY_INFO`'s
 * "HyperLiquid" used on the venue picker, so the sheets keep their own map.
 */
export const PERPS_EXCHANGE_LABELS: Record<PerpsProviderType, string> = {
  hyperliquid: 'Hyperliquid',
  lighter: 'Lighter',
};

/** Exchanges in the order the sheet lists them. */
const EXCHANGE_ORDER: PerpsProviderType[] = ['hyperliquid', 'lighter'];

export interface PerpsExchangeGroup<TItem> {
  providerId: PerpsProviderType;
  items: TItem[];
}

const orderOf = (providerId: PerpsProviderType): number => {
  const index = EXCHANGE_ORDER.indexOf(providerId);
  return index === -1 ? EXCHANGE_ORDER.length : index;
};

/**
 * Splits a sheet's positions or orders by exchange, preserving row order.
 * Rows without a `providerId` come from a single-venue provider and belong to
 * `fallbackProviderId`.
 *
 * @param rows - Positions or orders the sheet lists.
 * @param fallbackProviderId - Exchange for untagged rows.
 * @returns One group per exchange that has rows, in display order.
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
  })).sort((a, b) => orderOf(a.providerId) - orderOf(b.providerId));
};
