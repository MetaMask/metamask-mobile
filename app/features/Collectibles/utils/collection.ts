import { strings } from '../../../../locales/i18n';
import {
  buybackWindowMs,
  hourMs,
  minuteMs,
  rarities,
} from '#app/features/Collectibles/Collectibles.constants';
import {
  parseBaseUnits,
  usdFromBaseUnits,
} from '../providers/pack-partner/utils/format';
import type { CollectiblesCard } from '../types/collectibles';
import { isInPriceRange, type PriceRange } from './price';

export const collectionSorts = [
  'newest',
  'oldest',
  'highest_value',
  'lowest_value',
  'rarity',
  'grade',
  'name',
] as const;

interface CollectionFilters {
  priceRange: PriceRange;
  sort: (typeof collectionSorts)[number];
}

export const defaultCollectionFilters: CollectionFilters = {
  priceRange: 'all',
  sort: 'newest',
};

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

const getInsuredValue = (card: CollectiblesCard) =>
  card.insuredValue === null ? null : usdFromBaseUnits(card.insuredValue);

const getGrade = (card: CollectiblesCard) => {
  const grade = card.grade?.match(/\d+(?:\.\d+)?$/u)?.[0];
  return grade ? Number(grade) : null;
};

function getRarityRank(rarity: CollectiblesCard['rarity']) {
  const index = rarity ? rarities.indexOf(rarity) : -1;
  return index === -1 ? Infinity : index;
}

function compareValues(
  a: number | null,
  b: number | null,
  descending: boolean,
) {
  if (a === null || b === null) {
    return Number(a === null) - Number(b === null);
  }
  return descending ? b - a : a - b;
}

export function getVisibleCollectionCards(
  cards: CollectiblesCard[],
  { priceRange, sort }: CollectionFilters,
  query: string,
  categoryId?: string,
) {
  const matchingCards = searchCardsByName(
    cards.filter(
      (card) =>
        (!categoryId || card.categoryId === categoryId) &&
        isInPriceRange(getInsuredValue(card), priceRange),
    ),
    query,
  );

  const sorted = sortNewestFirst(matchingCards);
  if (sort === 'newest') {
    return sorted;
  }

  // Stable sorting keeps the newest card first when the selected values tie.
  return sorted.sort((a, b) => {
    switch (sort) {
      case 'oldest':
        return getAcquiredAtMs(a) - getAcquiredAtMs(b);
      case 'highest_value':
      case 'lowest_value':
        return compareValues(
          getInsuredValue(a),
          getInsuredValue(b),
          sort === 'highest_value',
        );
      case 'rarity':
        return getRarityRank(a.rarity) - getRarityRank(b.rarity);
      case 'grade':
        return compareValues(getGrade(a), getGrade(b), true);
      case 'name':
        return (a.name ?? '').localeCompare(b.name ?? '');
      default:
        return 0;
    }
  });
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

export function getActiveBuybackUsd(
  buyback: CollectiblesCard['buyback'],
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
