import devnetFixture from '../services/clients/fixtures/devnet.json';
import { catalogPackFrom } from '../utils/packTypes';

export function devnetPack(packType: string) {
  const item = devnetFixture.catalogue.items.find(
    ({ pack }) => pack.packType === packType,
  );
  if (!item) throw new Error(`Unknown devnet pack type: ${packType}`);

  return catalogPackFrom(item);
}
