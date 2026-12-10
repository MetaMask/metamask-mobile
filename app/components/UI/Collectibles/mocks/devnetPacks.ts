import devnetFixture from '../services/clients/fixtures/devnet.json';
import { usdFromBaseUnits } from '../providers/pack-partner/utils/format';

export const devnetPacks = devnetFixture.catalogue.items;

export function devnetPack(packType: string) {
  const pack = devnetPacks.find(
    (item) => item.pack.packType === packType,
  )?.pack;
  if (!pack) throw new Error(`Unknown devnet pack type: ${packType}`);

  return {
    code: pack.packType,
    name: pack.name,
    category: pack.category,
    priceUsd: usdFromBaseUnits(pack.price),
  };
}
