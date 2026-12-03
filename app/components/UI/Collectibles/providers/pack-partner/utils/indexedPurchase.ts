import type { IndexedPack } from '../../../services/clients/CollectiblesApi.types';
import { getPackPartnerSettlement } from './network';

/** Search three hours of indexed purchases; the partner enforces its shorter opening window. */
export const INDEXED_PURCHASE_LOOKBACK = 3 * 60 * 60_000;

/** Select paid, undelivered purchases returned for the buyer or recipient. */
export function isRecentPartnerPurchase(
  pack: IndexedPack,
  address: string,
  now: number,
): pack is IndexedPack & {
  // eslint-disable-next-line @typescript-eslint/naming-convention -- Match the public API contract.
  external_id: string;
  purchase: NonNullable<IndexedPack['purchase']>;
} {
  const purchasedAt = Date.parse(pack.purchase?.occurredAt ?? '');
  return (
    getPackPartnerSettlement(pack.purchase?.token.id)?.chainId ===
      pack.chainId &&
    pack.packType.startsWith('pack_partner:') &&
    pack.status === 'purchased' &&
    (pack.buyer?.address === address || pack.recipient?.address === address) &&
    Boolean(pack.external_id?.trim() && pack.purchase?.transactionId.trim()) &&
    !pack.opening &&
    !pack.refund &&
    !pack.buyback &&
    purchasedAt <= now &&
    purchasedAt >= now - INDEXED_PURCHASE_LOOKBACK
  );
}
