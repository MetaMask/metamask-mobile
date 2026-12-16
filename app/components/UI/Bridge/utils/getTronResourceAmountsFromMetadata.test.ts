import { TrxScope } from '@metamask/keyring-api';
import { getTronResourceAmountsFromMetadata } from './getTronResourceAmountsFromMetadata';

const chainId = TrxScope.Mainnet;
const energyAssetId = `${chainId}/slip44:energy`;
const bandwidthAssetId = `${chainId}/slip44:bandwidth`;

const fullMetadata = {
  staking: {
    bandwidth: '6000000',
    energy: '5000000',
  },
  bandwidth: {
    limit: '34851',
    available: '34851',
  },
  energy: {
    limit: '422103',
    available: '422103',
  },
};

describe('getTronResourceAmountsFromMetadata', () => {
  it('emits current energy and bandwidth amounts as special-asset ids', () => {
    expect(getTronResourceAmountsFromMetadata(fullMetadata)).toStrictEqual({
      [energyAssetId]: '422103',
      [bandwidthAssetId]: '34851',
    });
  });

  it('omits keys when the current value is unavailable', () => {
    expect(
      getTronResourceAmountsFromMetadata({
        bandwidth: { available: '300', limit: '600' },
      }),
    ).toStrictEqual({
      [bandwidthAssetId]: '300',
    });
  });

  it('emits zero amounts and returns empty when metadata is unused', () => {
    expect(
      getTronResourceAmountsFromMetadata({
        energy: { available: '0', limit: '0' },
      }),
    ).toStrictEqual({
      [energyAssetId]: '0',
    });
    expect(getTronResourceAmountsFromMetadata(undefined)).toStrictEqual({});
    expect(getTronResourceAmountsFromMetadata(null)).toStrictEqual({});
    expect(getTronResourceAmountsFromMetadata('invalid')).toStrictEqual({});
  });
});
