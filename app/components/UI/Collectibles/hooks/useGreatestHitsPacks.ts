import { strings } from '../../../../../locales/i18n';
import { useFormatters } from '../../../hooks/useFormatters';
import { useOpenedPacks } from './collectibles-api/useOpenedPacks';
import { usePackTypes } from './collectibles-api/usePackTypes';
import {
  featuredPackTypesRequest,
  greatestHitsOpenedPacksRequest,
  homeCarouselPacksLimit,
} from '../Collectibles.constants';
import { usdFromBaseUnits } from '../providers/pack-partner/utils/format';
import type { HomePack } from '../types/packs';
import { openingsFrom } from '../utils/packOpenings';
import { homePackFrom, isPackAvailable } from '../utils/packTypes';

export function useGreatestHitsPacks() {
  const { formatCurrency } = useFormatters();

  const { data: openings, isLoading: isLoadingOpenings } = useOpenedPacks(
    greatestHitsOpenedPacksRequest,
  );

  const { data: catalogue, isLoading: isLoadingCatalogue } = usePackTypes(
    featuredPackTypesRequest,
  );

  const data: HomePack[] = [];

  for (const { packType, card } of openingsFrom(openings)) {
    const item = catalogue?.items.find(
      ({ pack }) => pack.packType === packType,
    );

    if (
      !item ||
      !isPackAvailable(item) ||
      card.insuredValue === null ||
      data.some(({ code }) => code === packType)
    ) {
      continue;
    }

    data.push({
      ...homePackFrom(item),
      subtitle: strings('collectibles.landing.top_card', {
        value: formatCurrency(usdFromBaseUnits(card.insuredValue), 'USD'),
      }),
    });
  }

  return {
    data: data.slice(0, homeCarouselPacksLimit),
    isLoading: isLoadingOpenings || isLoadingCatalogue,
  };
}
