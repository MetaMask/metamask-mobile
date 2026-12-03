import { usdFromBaseUnits } from '../../utils/format';
import type {
  CollectiblesCard,
  CollectiblesPack,
} from '../../types/collectibles';
import { getCollectiblesPackArtwork } from '../../constants/packArtwork';

export type PackSort =
  | 'priceAsc'
  | 'priceDesc'
  | 'featured'
  | 'volume'
  | 'openedCount'
  | 'epicRatio';
export type PackPriceRange = 'all' | 'under100' | '100to500' | 'over500';
export type CollectionSort = 'newest' | 'oldest' | 'valueDesc' | 'valueAsc';

/** Case and accent independent matching for pack/card searches. */
export const matchesSearch = (value: string, query: string) =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/gu, '')
    .toLowerCase()
    .replace(/dragonball/gu, 'dragon ball')
    .includes(
      query
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/gu, '')
        .toLowerCase()
        .replace(/dragonball/gu, 'dragon ball')
        .trim(),
    );

/** Catalogue filtering does not mutate provider data or infer popularity. */
export const filterPacks = <Pack extends CollectiblesPack>(
  packs: Pack[],
  options: {
    query: string;
    range: PackPriceRange;
  },
) =>
  packs.filter(
    (pack) =>
      matchesSearch(
        `${pack.name} ${getCollectiblesPackArtwork(pack.packType).name ?? ''} ${pack.category ?? ''} ${usdFromBaseUnits(pack.price)}`,
        options.query,
      ) &&
      (options.range === 'all' ||
        (options.range === 'under100' && BigInt(pack.price) < 100_000_000n) ||
        (options.range === '100to500' &&
          BigInt(pack.price) >= 100_000_000n &&
          BigInt(pack.price) <= 500_000_000n) ||
        (options.range === 'over500' && BigInt(pack.price) > 500_000_000n)),
  );

/** Unknown insured values sort last and never become fabricated zero values. */
export const sortCollection = (
  cards: CollectiblesCard[],
  sort: CollectionSort,
) =>
  [...cards].sort((left, right) => {
    if (sort === 'newest' || sort === 'oldest') {
      return (
        ((left.acquiredAt ? Date.parse(left.acquiredAt) : 0) -
          (right.acquiredAt ? Date.parse(right.acquiredAt) : 0)) *
        (sort === 'newest' ? -1 : 1)
      );
    }
    if (left.insuredValue == null) return right.insuredValue == null ? 0 : 1;
    if (right.insuredValue == null) return -1;
    return (
      (Number(left.insuredValue) - Number(right.insuredValue)) *
      (sort === 'valueDesc' ? -1 : 1)
    );
  });
