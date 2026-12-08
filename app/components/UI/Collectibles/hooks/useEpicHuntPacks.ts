import { strings } from '../../../../../locales/i18n';
import { useFormatters } from '../../../hooks/useFormatters';
import { useCollectiblesPackTypes } from './collectibles-api/useCollectiblesPackTypes';
import type { EpicHuntPack } from '../types/packs';
import { getPullsOverAverage, rankEpicOddsPacks } from '../utils/epicOdds';
import { catalogPackFrom } from '../utils/packTypes';

export function useEpicHuntPacks() {
  const { formatNumber } = useFormatters();
  const { data: catalogue, isPending } = useCollectiblesPackTypes();

  const machines = catalogue?.items.flatMap((pack) =>
    pack.pulledSinceLastEpic === null
      ? []
      : [
          {
            ...catalogPackFrom(pack),
            isApproved: true,
            epicOdds: pack.odds.epic,
            pullsSinceEpic: pack.pulledSinceLastEpic,
          },
        ],
  );

  const data: EpicHuntPack[] = rankEpicOddsPacks(machines ?? []).map(
    (pack) => ({
      code: pack.code,
      name: pack.name,
      openedCount: pack.openedCount,
      imageUrl: pack.imageUrl,
      imageContentFit: 'cover',
      priceUsd: pack.priceUsd,
      subtitle: strings('collectibles.epic_hunt.pulls_line', {
        count: pack.pullsSinceEpic,
        formattedCount: formatNumber(pack.pullsSinceEpic),
        odds: formatNumber(pack.epicOdds, {
          style: 'percent',
          maximumFractionDigits: 2,
        }),
      }),
      pullsOverAverage: getPullsOverAverage(pack),
      ratio: pack.ratio,
    }),
  );

  return { data, isPending };
}
