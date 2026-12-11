import type { DeFiProtocolPositionGroup } from '@metamask/assets-controllers';
import type { CaipChainId } from '@metamask/utils';
import { getDeFiV2BalanceAggregate } from './balances';

const position = (
  marketValue: number,
  chainId: CaipChainId = 'eip155:1',
): DeFiProtocolPositionGroup => ({
  protocolId: 'aave',
  productName: 'Aave',
  protocolIconUrl: '',
  chainId,
  marketValue,
  iconGroup: [],
  sections: [],
});

describe('getDeFiV2BalanceAggregate', () => {
  it('uses the popular network scope and preserves net debt', () => {
    const result = getDeFiV2BalanceAggregate({
      positions: [
        position(100),
        position(-25),
        position(Number.NaN),
        position(500, 'eip155:137'),
      ],
      popularNetworks: ['eip155:1'],
      enabledNetworkMap: { eip155: { '0x89': true } },
    });

    expect(result).toEqual({ valueFiat: 75, hasPositions: true });
  });

  it('distinguishes zero net value from no in-scope positions', () => {
    const positions = [position(10), position(-10)];

    expect(
      getDeFiV2BalanceAggregate({ positions, enabledNetworkMap: undefined }),
    ).toEqual({ valueFiat: 0, hasPositions: true });
    expect(
      getDeFiV2BalanceAggregate({
        positions,
        enabledNetworkMap: { eip155: { '0x89': true } },
      }),
    ).toEqual({ valueFiat: 0, hasPositions: false });
  });
});
