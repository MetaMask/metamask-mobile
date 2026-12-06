import { strings } from '../../../../../locales/i18n';
import type { CollectiblesCard } from '../types/collectibles';

const minuteMs = 60 * 1000;
const hourMs = 60 * minuteMs;
const buybackWindowMs = 72 * hourMs;
const usdcBaseUnits = 1e6;

const getAcquiredAtMs = (card: CollectiblesCard) =>
  card.acquiredAt ? Date.parse(card.acquiredAt) || 0 : 0;

export const getCollectionValue = (cards: CollectiblesCard[]) =>
  cards.reduce((total, card) => total + Number(card.insuredValue ?? 0), 0) /
  usdcBaseUnits;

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
