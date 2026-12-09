import { strings } from '../../../../../locales/i18n';
import { useFormatters } from '../../../hooks/useFormatters';
import { usePackTypes } from './collectibles-api/usePackTypes';
import type { EpicHuntPack } from '../types/packs';
import { featuredPackTypesRequest, homePackFrom } from '../utils/packTypes';

const maxEpicHuntPacks = 10;

export function useEpicHuntPacks() {
  const { formatNumber } = useFormatters();
  const { data: catalogue, isPending } = usePackTypes(featuredPackTypesRequest);

  const data: EpicHuntPack[] = (catalogue?.items ?? [])
    .flatMap((pack) =>
      pack.availableCount === 0 ||
      pack.epicRatio === null ||
      pack.epicDelta === null ||
      pack.pulledSinceLastEpic === null
        ? []
        : [
            {
              ...homePackFrom(pack),
              subtitle: strings('collectibles.epic_hunt.pulls_line', {
                count: pack.pulledSinceLastEpic,
                formattedCount: formatNumber(pack.pulledSinceLastEpic),
                odds: formatNumber(pack.odds.epic, {
                  style: 'percent',
                  maximumFractionDigits: 2,
                }),
              }),
              pullsOverAverage: pack.epicDelta,
              ratio: pack.epicRatio,
            },
          ],
    )
    .sort((a, b) => b.ratio - a.ratio || a.priceUsd - b.priceUsd)
    .slice(0, maxEpicHuntPacks);

  return { data, isPending };
}
