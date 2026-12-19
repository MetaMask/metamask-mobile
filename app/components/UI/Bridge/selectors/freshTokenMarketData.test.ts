import { toChecksumHexAddress } from '@metamask/controller-utils';
import {
  asRootState,
  bridgeTestState,
  ethChainId,
  ethToken1Address,
  ethToken2Address,
  optimismChainId,
  optimismToken1Address,
} from '../_mocks_/initialState';
import { selectFreshTokenMarketData } from './freshTokenMarketData';

const FIXTURE_LAST_UPDATED = 1700000000000;

const stateWithoutNetworkConfigurations = asRootState({
  ...bridgeTestState,
  engine: {
    ...bridgeTestState.engine,
    backgroundState: {
      ...bridgeTestState.engine.backgroundState,
      NetworkController: {
        ...bridgeTestState.engine.backgroundState.NetworkController,
        networkConfigurationsByChainId: {},
      },
    },
  },
});

describe('selectFreshTokenMarketData', () => {
  it('keeps EVM ERC-20 prices in native currency and skips native and non-EVM entries', () => {
    const state = asRootState(bridgeTestState);

    const result = selectFreshTokenMarketData(state);

    expect(result).toStrictEqual({
      [ethChainId]: {
        [toChecksumHexAddress(ethToken1Address)]: {
          price: 10,
          lastUpdated: FIXTURE_LAST_UPDATED,
        },
        [toChecksumHexAddress(ethToken2Address)]: {
          price: 50,
          lastUpdated: FIXTURE_LAST_UPDATED,
        },
      },
      [optimismChainId]: {
        [toChecksumHexAddress(optimismToken1Address)]: {
          price: 8,
          lastUpdated: FIXTURE_LAST_UPDATED,
        },
      },
    });
  });

  it('skips entries when the native currency rate is missing', () => {
    const result = selectFreshTokenMarketData(
      stateWithoutNetworkConfigurations,
    );

    expect(result).toStrictEqual({});
  });
});
