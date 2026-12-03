import { MAINNET_ASSET, DEVNET_ASSET } from '../testUtils/settlement';
import { isCollectiblesDevEnabled } from './devTools';

describe('Collectibles Dev tools', () => {
  it.each([
    [DEVNET_ASSET, true],
    [MAINNET_ASSET, false],
    [undefined, false],
  ] as const)(
    'uses the catalogue settlement asset %s to gate the faucet',
    (assetId, enabled) =>
      expect(isCollectiblesDevEnabled(assetId)).toBe(enabled),
  );
});
