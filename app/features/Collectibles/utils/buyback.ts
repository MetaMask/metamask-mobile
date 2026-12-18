import type { ApiCard } from '#app/features/Collectibles/services/clients/CollectiblesApiCard.schema';
import { usdFromBaseUnits } from '#app/features/Collectibles/providers/pack-partner/utils/format';

export function getActiveBuybackUsd(
  buyback: ApiCard['buyback'],
  now = Date.now(),
) {
  if (buyback?.status !== 'available' || buyback.amount === undefined) {
    return undefined;
  }

  if (buyback.expiresAt !== undefined && buyback.expiresAt <= now) {
    return undefined;
  }

  return usdFromBaseUnits(buyback.amount);
}
