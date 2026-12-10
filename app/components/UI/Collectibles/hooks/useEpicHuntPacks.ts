import { strings } from '../../../../../locales/i18n';
import { useFormatters } from '../../../hooks/useFormatters';
import { usePackTypes } from './collectibles-api/usePackTypes';
import {
  epicHuntPackTypesRequest,
  homeCarouselPacksLimit,
} from '../Collectibles.constants';
import type { EpicHuntPack } from '../types/packs';
import { homePackFrom, isPackAvailable } from '../utils/packTypes';

export function useEpicHuntPacks() {
  const { formatNumber } = useFormatters();
  const { data: catalogue, isLoading } = usePackTypes(epicHuntPackTypesRequest);

  const data: EpicHuntPack[] = (catalogue?.items ?? [])
    .flatMap((item) => {
      const { epicRatio, epicDelta, pulledSinceLastEpic } = item.stats;

      return !isPackAvailable(item) ||
        epicRatio === null ||
        epicDelta === null ||
        pulledSinceLastEpic === null
        ? []
        : [
            {
              ...homePackFrom(item),
              subtitle: strings('collectibles.epic_hunt.pulls_line', {
                count: pulledSinceLastEpic,
                formattedCount: formatNumber(pulledSinceLastEpic),
                odds: formatNumber(item.pack.odds.epic, {
                  style: 'percent',
                  maximumFractionDigits: 2,
                }),
              }),
              pullsOverAverage: epicDelta,
              ratio: epicRatio,
            },
          ];
    })
    .slice(0, homeCarouselPacksLimit);

  return { data, isLoading };
}
