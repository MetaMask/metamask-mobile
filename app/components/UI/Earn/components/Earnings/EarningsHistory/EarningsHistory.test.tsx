import React from 'react';
import { Hex } from '@metamask/utils';
import { fireEvent } from '@testing-library/react-native';
import StakingEarningsHistory from './EarningsHistory';
import useEarningsHistory from '../../../hooks/useEarningsHistory';

import renderWithProvider from '../../../../../../util/test/renderWithProvider';
import { MOCK_ACCOUNTS_CONTROLLER_STATE } from '../../../../../../util/test/accountsControllerTestUtils';
import { backgroundState } from '../../../../../../util/test/initial-root-state';
import { TokenI } from '../../../../Tokens/types';
import { MOCK_STAKED_ETH_MAINNET_ASSET } from '../../../../Stake/__mocks__/stakeMockData';

jest.mock('../../../hooks/useEarningsHistory');
jest.mock('react-native-svg-charts', () => {
  const reactNativeSvgCharts = jest.requireActual('react-native-svg-charts');
  return {
    ...reactNativeSvgCharts,
    Grid: () => <></>,
  };
});

const mockInitialState = {
  settings: {},
  engine: {
    backgroundState: {
      ...backgroundState,
      AccountsController: MOCK_ACCOUNTS_CONTROLLER_STATE,
      AssetsController: {
        selectedCurrency: 'usd' as const,
        assetsBalance: {},
        customAssets: {},
        assetPreferences: {},
        assetsInfo: {
          'eip155:1/slip44:60': {
            type: 'native' as const,
            decimals: 18,
            symbol: 'ETH',
            name: 'Ether',
          },
          'eip155:1/erc20:0xUSDC000000000000000000000000000000000000': {
            type: 'erc20' as const,
            decimals: 6,
            symbol: 'USDC',
            name: 'USD Coin',
          },
        },
        assetsPrice: {
          'eip155:1/slip44:60': {
            assetPriceType: 'fungible' as const,
            price: 3363.79,
            usdPrice: 3363.79,
            lastUpdated: Date.now(),
          },
          // 1.0059461157224108 USD per USDC == 0.0002990514020561363 ETH per
          // USDC at the ETH/USD rate above; matches the previous
          // TokenRatesController marketData fixture (native-denominated).
          'eip155:1/erc20:0xUSDC000000000000000000000000000000000000': {
            assetPriceType: 'fungible' as const,
            price: 1.0059461157224108,
            lastUpdated: Date.now(),
          },
        },
      },
      NetworkController: {
        selectedNetworkClientId: 'selectedNetworkClientId',
        networkConfigurationsByChainId: {
          '0x1': {
            nativeCurrency: 'ETH',
            chainId: '0x1' as Hex,
            rpcEndpoints: [
              {
                networkClientId: 'selectedNetworkClientId',
              },
            ],
            defaultRpcEndpointIndex: 0,
          },
        },
      },
    },
  },
};

describe('EarningsHistory', () => {
  beforeEach(() => {
    (useEarningsHistory as jest.Mock).mockReturnValue({
      earningsHistory: [
        {
          dateStr: '2022-12-31',
          dailyRewards: '442219562575615',
          sumRewards: '442219562575615',
        },
        {
          dateStr: '2023-01-01',
          dailyRewards: '542219562575615',
          sumRewards: '984439125151230',
        },
      ],
      isLoading: false,
      error: null,
    });
  });

  it('renders correctly with earnings history', () => {
    const { getByText } = renderWithProvider(
      <StakingEarningsHistory
        asset={{ ...MOCK_STAKED_ETH_MAINNET_ASSET, ticker: 'ETH' }}
      />,
      {
        state: mockInitialState,
      },
    );

    expect(getByText('7D')).toBeTruthy();
    expect(getByText('M')).toBeTruthy();
    expect(getByText('Y')).toBeTruthy();
    expect(getByText('Lifetime earnings')).toBeTruthy();
    expect(getByText('0.00098 ETH')).toBeTruthy();
    expect(getByText('December')).toBeTruthy();
    expect(getByText('$1.49')).toBeTruthy();
    expect(getByText('+ 0.00044 ETH')).toBeTruthy();
    expect(getByText('January')).toBeTruthy();
    expect(getByText('$1.82')).toBeTruthy();
    expect(getByText('+ 0.00054 ETH')).toBeTruthy();
  });

  it('renders correctly with trailing zero values', () => {
    (useEarningsHistory as jest.Mock).mockReturnValue({
      earningsHistory: [
        {
          dateStr: '2022-11-02',
          dailyRewards: '0',
          sumRewards: '0',
        },
        {
          dateStr: '2022-12-31',
          dailyRewards: '442219562575615',
          sumRewards: '442219562575615',
        },
        {
          dateStr: '2023-01-01',
          dailyRewards: '542219562575615',
          sumRewards: '984439125151230',
        },
      ],
      isLoading: false,
      error: null,
    });

    const { getByText, queryByText } = renderWithProvider(
      <StakingEarningsHistory asset={MOCK_STAKED_ETH_MAINNET_ASSET} />,
      {
        state: mockInitialState,
      },
    );

    expect(getByText('Lifetime earnings')).toBeTruthy();
    expect(getByText('0.00098 ETH')).toBeTruthy();
    expect(getByText('December')).toBeTruthy();
    expect(getByText('$1.49')).toBeTruthy();
    expect(getByText('+ 0.00044 ETH')).toBeTruthy();
    expect(getByText('January')).toBeTruthy();
    expect(getByText('$1.82')).toBeTruthy();
    expect(getByText('+ 0.00054 ETH')).toBeTruthy();
    expect(queryByText('November')).toBeFalsy();
  });

  it('should render correctly with an erc20 token asset', () => {
    (useEarningsHistory as jest.Mock).mockReturnValue({
      earningsHistory: [
        {
          dateStr: '2022-12-31',
          dailyRewards: '100000000',
          sumRewards: '100000000',
        },
        {
          dateStr: '2023-01-01',
          dailyRewards: '300000000',
          sumRewards: '400000000',
        },
      ],
      isLoading: false,
      error: null,
    });

    const erc20Asset = {
      address: '0xUSDC000000000000000000000000000000000000',
      chainId: '0x1',
      name: 'USD Coin',
      symbol: 'USD Coin',
      ticker: 'USDC',
      isETH: false,
      decimals: 6,
    } as TokenI;

    const { getByText, queryByText } = renderWithProvider(
      <StakingEarningsHistory asset={erc20Asset} />,
      {
        state: mockInitialState,
      },
    );

    expect(getByText('Lifetime earnings')).toBeTruthy();
    expect(getByText('400 USDC')).toBeTruthy();
    expect(getByText('December')).toBeTruthy();
    expect(getByText('$100.59')).toBeTruthy();
    expect(getByText('+ 100 USDC')).toBeTruthy();
    expect(getByText('January')).toBeTruthy();
    expect(getByText('$301.78')).toBeTruthy();
    expect(getByText('+ 300 USDC')).toBeTruthy();
    expect(queryByText('November')).toBeFalsy();
  });

  it('should render correctly when switching currency setting', () => {
    (useEarningsHistory as jest.Mock).mockReturnValue({
      earningsHistory: [
        {
          dateStr: '2022-12-31',
          dailyRewards: '100000000',
          sumRewards: '100000000',
        },
        {
          dateStr: '2023-01-01',
          dailyRewards: '300000000',
          sumRewards: '400000000',
        },
      ],
      isLoading: false,
      error: null,
    });

    const erc20Asset = {
      address: '0xUSDC000000000000000000000000000000000000',
      chainId: '0x1',
      name: 'USD Coin',
      symbol: 'USD Coin',
      ticker: 'USDC',
      isETH: false,
      decimals: 6,
    } as TokenI;

    const { getByText, queryByText } = renderWithProvider(
      <StakingEarningsHistory asset={erc20Asset} />,
      {
        state: {
          ...mockInitialState,
          engine: {
            ...mockInitialState.engine,
            backgroundState: {
              ...mockInitialState.engine.backgroundState,
              AssetsController: {
                ...mockInitialState.engine.backgroundState.AssetsController,
                selectedCurrency: 'xlm' as const,
                // assetsPrice is denominated in the currently selected
                // fiat currency, so both entries are re-priced in XLM here
                // (the underlying ETH-denominated token price is unchanged:
                // 0.0002990514020561363 ETH per USDC * 7683.22 XLM/ETH).
                assetsPrice: {
                  'eip155:1/slip44:60': {
                    assetPriceType: 'fungible',
                    price: 7683.22,
                    usdPrice: 7683.22,
                    lastUpdated: Date.now(),
                  },
                  'eip155:1/erc20:0xUSDC000000000000000000000000000000000000': {
                    assetPriceType: 'fungible',
                    price: 2.2976777133057475,
                    lastUpdated: Date.now(),
                  },
                },
              },
            },
          },
        },
      },
    );

    expect(getByText('Lifetime earnings')).toBeTruthy();
    expect(getByText('400 USDC')).toBeTruthy();
    expect(getByText('December')).toBeTruthy();
    expect(getByText('XLM\u00a0229.77')).toBeTruthy();
    expect(getByText('+ 100 USDC')).toBeTruthy();
    expect(getByText('January')).toBeTruthy();
    expect(getByText('XLM\u00a0689.30')).toBeTruthy();
    expect(getByText('+ 300 USDC')).toBeTruthy();
    expect(queryByText('November')).toBeFalsy();
  });

  it('renders correctly with inner and trailing zero values', () => {
    (useEarningsHistory as jest.Mock).mockReturnValue({
      earningsHistory: [
        {
          dateStr: '2022-10-02',
          dailyRewards: '0',
          sumRewards: '0',
        },
        {
          dateStr: '2022-11-30',
          dailyRewards: '442219562575615',
          sumRewards: '442219562575615',
        },
        {
          dateStr: '2022-12-31',
          dailyRewards: '0',
          sumRewards: '442219562575615',
        },
        {
          dateStr: '2023-01-01',
          dailyRewards: '542219562575615',
          sumRewards: '984439125151230',
        },
      ],
      isLoading: false,
      error: null,
    });

    const { getByText, queryByText } = renderWithProvider(
      <StakingEarningsHistory asset={MOCK_STAKED_ETH_MAINNET_ASSET} />,
      {
        state: mockInitialState,
      },
    );

    expect(getByText('Lifetime earnings')).toBeTruthy();
    expect(getByText('0.00098 ETH')).toBeTruthy();
    expect(getByText('November')).toBeTruthy();
    expect(getByText('$1.49')).toBeTruthy();
    expect(getByText('+ 0.00044 ETH')).toBeTruthy();
    expect(getByText('December')).toBeTruthy();
    expect(getByText('+ 0 ETH')).toBeTruthy();
    expect(getByText('$0.00')).toBeTruthy();
    expect(getByText('January')).toBeTruthy();
    expect(getByText('$1.82')).toBeTruthy();
    expect(getByText('+ 0.00054 ETH')).toBeTruthy();
    expect(queryByText('October')).toBeFalsy();
  });

  it('calls onTimePeriodChange and updates the selected time period', () => {
    const { getByText } = renderWithProvider(
      <StakingEarningsHistory asset={MOCK_STAKED_ETH_MAINNET_ASSET} />,
      {
        state: mockInitialState,
      },
    );

    const timePeriodButton7D = getByText('7D');
    fireEvent.press(timePeriodButton7D);

    expect(getByText('December 31')).toBeTruthy();
    expect(getByText('$1.49')).toBeTruthy();
    expect(getByText('+ 0.00044 ETH')).toBeTruthy();
    expect(getByText('January 1')).toBeTruthy();
    expect(getByText('$1.82')).toBeTruthy();
    expect(getByText('+ 0.00054 ETH')).toBeTruthy();

    const timePeriodButtonY = getByText('Y');
    fireEvent.press(timePeriodButtonY);

    expect(getByText('2022')).toBeTruthy();
    expect(getByText('$1.49')).toBeTruthy();
    expect(getByText('+ 0.00044 ETH')).toBeTruthy();
    expect(getByText('2023')).toBeTruthy();
    expect(getByText('$1.82')).toBeTruthy();
    expect(getByText('+ 0.00054 ETH')).toBeTruthy();
  });
});
