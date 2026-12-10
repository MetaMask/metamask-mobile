import { strings } from '../../../../../locales/i18n';
import { buybackWindowMs, hourMs, minuteMs } from '../Collectibles.constants';
import {
  parseBaseUnits,
  usdFromBaseUnits,
} from '../providers/pack-partner/utils/format';
import type { CollectiblesCard } from '../types/collectibles';

const getAcquiredAtMs = (card: CollectiblesCard) =>
  card.acquiredAt ? Date.parse(card.acquiredAt) || 0 : 0;

export const getCollectionValue = (cards: CollectiblesCard[]) =>
  usdFromBaseUnits(
    cards
      .reduce(
        (total, card) => total + parseBaseUnits(card.insuredValue ?? ''),
        0n,
      )
      .toString(),
  );

export const sortNewestFirst = (cards: CollectiblesCard[]) =>
  [...cards].sort((a, b) => getAcquiredAtMs(b) - getAcquiredAtMs(a));

export function searchCardsByName(cards: CollectiblesCard[], query: string) {
  const term = query.trim().toLowerCase();

  if (!term) {
    return cards;
  }

  return cards.filter((card) => (card.name ?? '').toLowerCase().includes(term));
}

export function getBuybackLabel(card: CollectiblesCard, now: number) {
  const acquiredAtMs = getAcquiredAtMs(card);

  if (card.buyback?.status !== 'available' || !acquiredAtMs) {
    return undefined;
  }

  const timeLeftMs = acquiredAtMs + buybackWindowMs - now;

  if (timeLeftMs <= 0) {
    return undefined;
  }

  if (timeLeftMs < hourMs) {
    return strings('collectibles.collection.buyback_minutes', {
      count: Math.max(1, Math.floor(timeLeftMs / minuteMs)),
    });
  }

  return strings('collectibles.collection.buyback_hours', {
    count: Math.floor(timeLeftMs / hourMs),
  });
}
