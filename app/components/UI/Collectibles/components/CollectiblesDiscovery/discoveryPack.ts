import type {
  CollectiblesPack,
  CollectiblesInventoryCard,
} from '../../types/collectibles';

/** Resolve an exact source first. A category recommendation is never provenance. */
export function resolveDiscoveryPack(
  card: CollectiblesInventoryCard,
  packs: CollectiblesPack[],
  sourcePackType = card.sourcePackType,
) {
  const source = packs.find((pack) =>
    sourcePackType ? sourcePackType === pack.packType : false,
  );
  const category = card.category;
  const recommended = category
    ? packs
        .filter(
          (pack) =>
            pack.category?.localeCompare(category, 'en', {
              sensitivity: 'base',
            }) === 0,
        )
        .sort((left, right) => Number(left.price) - Number(right.price))[0]
    : undefined;
  return { source, buyPack: source ?? recommended };
}
