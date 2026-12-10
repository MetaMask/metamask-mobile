import devnetFixture from '../services/clients/fixtures/devnet.json';
import { USDC_DECIMALS } from '../providers/pack-partner/constants/packPartner';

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
    priceUsd: Number(pack.price) / 10 ** USDC_DECIMALS,
  };
}
