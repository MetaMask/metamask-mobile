import { useOpenedPacks } from './collectibles-api/useOpenedPacks';
import {
  greatestHitsOpenedPacksRequest,
  homeCarouselPacksLimit,
} from '../Collectibles.constants';
import type { CollectiblesInventoryCard } from '../types/collectibles';
import { openingsFrom } from '../utils/packOpenings';

export function useGreatestHits() {
  const { data: openings, isLoading } = useOpenedPacks(
    greatestHitsOpenedPacksRequest,
  );

  const data: CollectiblesInventoryCard[] = [];

  for (const { card } of openingsFrom(openings)) {
    if (!data.some(({ cardId }) => cardId === card.cardId)) {
      data.push(card);
    }
  }

  return { data: data.slice(0, homeCarouselPacksLimit), isLoading };
}
