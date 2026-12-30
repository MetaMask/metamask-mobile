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

  it('emits zero energy when available is 0', () => {
    expect(
      getTronResourceAmountsFromMetadata({
        energy: { available: '0', limit: '0' },
      }),
    ).toStrictEqual({
      [energyAssetId]: '0',
    });
  });

  it.each([
    { name: 'metadata is undefined', metadata: undefined },
    { name: 'metadata is null', metadata: null },
    { name: 'metadata is an invalid string', metadata: 'invalid' },
  ])('returns empty when $name', ({ metadata }) => {
    expect(getTronResourceAmountsFromMetadata(metadata)).toStrictEqual({});
  });
});
