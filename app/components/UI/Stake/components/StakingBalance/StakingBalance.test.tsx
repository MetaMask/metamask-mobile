import { act, fireEvent } from '@testing-library/react-native';
import React from 'react';
import { Image } from 'react-native';
import { strings } from '../../../../../../locales/i18n';
import Routes from '../../../../../constants/navigation/Routes';
import { createMockAccountsControllerState } from '../../../../../util/test/accountsControllerTestUtils';
import { backgroundState } from '../../../../../util/test/initial-root-state';
import renderWithProvider from '../../../../../util/test/renderWithProvider';
import {
  MOCK_ETH_MAINNET_ASSET,
  MOCK_GET_POOLED_STAKES_API_RESPONSE,
  MOCK_GET_VAULT_RESPONSE,
  MOCK_STAKED_ETH_MAINNET_ASSET,
} from '../../__mocks__/stakeMockData';
import StakingBalance from './StakingBalance';
import { END_OF_SERVICE_BANNER_TEST_IDS } from './StakingBanners/EndOfServiceBanner/EndOfServiceBanner';
import { GLASS_SURFACE_SHEEN_TEST_ID } from '../../../../../component-library/components-temp/BoxGlass';

// The glass test needs the OS to draw glass, which Jest can't.
jest.mock('../../../../../component-library/hooks/useLiquidGlass', () => {
  const actual = jest.requireActual(
    '../../../../../component-library/hooks/useLiquidGlass',
  );
  return {
    ...actual,
    useLiquidGlass: () => ({
      ...actual.useLiquidGlass(),
      isGlassEnabled: true,
    }),
  };
});
import { CHAIN_IDS } from '@metamask/transaction-controller';
import { earnSelectors } from '../../../../../selectors/earnController';
import { mockNetworkState } from '../../../../../util/test/network';
import {
  getMockEarnControllerState,
  getMockUseEarnTokens,
} from '../../../Earn/__mocks__/earnMockData';
import { EARN_EXPERIENCES } from '../../../Earn/constants/experiences';
import {
  selectPooledStakingEnabledFlag,
  selectPooledStakingServiceInterruptionBannerEnabledFlag,
} from '../../../Earn/selectors/featureFlags';
import { TokenI } from '../../../Tokens/types';
import usePooledStakes from '../../hooks/usePooledStakes';
import useStakingEligibility from '../../hooks/useStakingEligibility';
import { useAnalytics } from '../../../../hooks/useAnalytics/useAnalytics';
import { createMockUseAnalyticsHook } from '../../../../../util/test/analyticsMock';

const mockEarnTokenPair = getMockUseEarnTokens(EARN_EXPERIENCES.POOLED_STAKING);
jest.mock('../../../Earn/hooks/useEarnings', () => ({
  __esModule: true,
  default: () => ({
    annualRewardRate: '2.6%',
    lifetimeRewards: '2.5 ETH',
    lifetimeRewardsFiat: '$5000',
    estimatedAnnualEarnings: '2.5 ETH',
    estimatedAnnualEarningsFiat: '$5000',
    isLoadingEarningsData: false,
    hasEarnLendingPositions: false,
    hasEarnings: true,
    hasEarnPooledStakes: true,
  }),
}));

jest.mock('../../../../../selectors/earnController', () => ({
  ...jest.requireActual('../../../../../selectors/earnController'),
  earnSelectors: {
    selectEarnToken: jest.fn(),
    selectEarnTokenPair: jest.fn(),
    selectEarnOutputToken: jest.fn(),
  },
}));

type MockSelectPooledStakingEnabledFlagSelector = jest.MockedFunction<
  typeof selectPooledStakingEnabledFlag
>;

const MOCK_ADDRESS_1 = '0x0';

const MOCK_ACCOUNTS_CONTROLLER_STATE = createMockAccountsControllerState([
  MOCK_ADDRESS_1,
]);

const mockPooledStakeData = MOCK_GET_POOLED_STAKES_API_RESPONSE.accounts[0];
const mockExchangeRate = MOCK_GET_POOLED_STAKES_API_RESPONSE.exchangeRate;

const mockInitialState = {
  settings: {},
  engine: {
    backgroundState: {
      ...backgroundState,
      AccountsController: MOCK_ACCOUNTS_CONTROLLER_STATE,
      EarnController: {
        ...getMockEarnControllerState(),
      },
      RemoteFeatureFlagController: {
        remoteFeatureFlags: {
          earnPooledStakingEnabled: true,
        },
      },
    },
  },
};

const MOCK_APR_VALUES: { [symbol: string]: string } = {
  Ethereum: '2.3',
  USDC: '4.5',
  USDT: '4.1',
  DAI: '5.0',
};

jest.mock('../../../../hooks/useAnalytics/useAnalytics');

jest.mock('../../../../hooks/useIpfsGateway', () => jest.fn());

Image.getSize = jest
  .fn()
  .mockImplementation(
    (_uri: string, success?: (width: number, height: number) => void) => {
      if (success) {
        success(100, 100);
      }
      return Promise.resolve({ width: 100, height: 100 });
    },
  );

const mockNavigate = jest.fn();

jest.mock('@react-navigation/native', () => {
  const actualReactNavigation = jest.requireActual('@react-navigation/native');
  return {
    ...actualReactNavigation,
    useNavigation: () => ({
      navigate: mockNavigate,
    }),
    useFocusEffect: jest.fn((callback) => callback()),
  };
});

const mockVaultMetadata = MOCK_GET_VAULT_RESPONSE;
// Mock hooks
jest.mock('../../hooks/usePooledStakes', () => ({
  __esModule: true,
  default: jest.fn(),
}));

const mockUsePooledStakes = usePooledStakes as jest.MockedFunction<
  typeof usePooledStakes
>;

jest.mock('../../hooks/useStakingEligibility', () => ({
  __esModule: true,
  default: jest.fn(),
}));

const mockUseStakingEligibility = useStakingEligibility as jest.MockedFunction<
  typeof useStakingEligibility
>;

jest.mock('../../hooks/useVaultMetadata', () => ({
  __esModule: true,
  default: () => ({
    vaultMetadata: mockVaultMetadata,
    isLoadingVaultMetadata: false,
    error: null,
    annualRewardRate: '2.5%',
    annualRewardRateDecimal: 0.025,
  }),
}));

jest.mock('../../hooks/useBalance', () => ({
  __esModule: true,
  default: () => ({
    stakedBalanceWei: MOCK_STAKED_ETH_MAINNET_ASSET.balance,
    stakedBalanceFiat: MOCK_STAKED_ETH_MAINNET_ASSET.balanceFiat,
  }),
}));

jest.mock('../../../../../core/Engine', () => ({
  context: {
    NetworkController: {
      getNetworkClientById: () => ({
        configuration: {
          chainId: '0x1',
          rpcUrl: 'https://mainnet.infura.io/v3',
          ticker: 'ETH',
          type: 'custom',
        },
      }),
      findNetworkClientIdByChainId: () => 'mainnet',
    },
  },
}));

jest.mock('../../../Earn/selectors/featureFlags', () => ({
  selectPooledStakingEnabledFlag: jest.fn(),
  selectStablecoinLendingEnabledFlag: jest.fn(),
  selectPooledStakingServiceInterruptionBannerEnabledFlag: jest
    .fn()
    .mockReturnValue(false),
  selectMusdConversionBlockedCountries: jest.fn(() => []),
}));

afterEach(() => {
  jest.clearAllMocks();
});

describe('StakingBalance', () => {
  beforeEach(() => {
    jest.resetAllMocks();
    jest.mocked(useAnalytics).mockReturnValue(createMockUseAnalyticsHook());
    mockUsePooledStakes.mockReturnValue({
      pooledStakesData: mockPooledStakeData,
      exchangeRate: mockExchangeRate,
      isLoadingPooledStakesData: false,
      error: null,
      refreshPooledStakes: jest.fn(),
      hasStakedPositions: true,
      hasEthToUnstake: true,
      hasNeverStaked: false,
      hasRewards: true,
      hasRewardsOnly: false,
    });
    mockUseStakingEligibility.mockReturnValue({
      isEligible: true,
      isLoadingEligibility: false,
      error: null,
      refreshPooledStakingEligibility: jest.fn(),
    });
    (
      selectPooledStakingEnabledFlag as MockSelectPooledStakingEnabledFlagSelector
    ).mockReturnValue(true);
    (
      selectPooledStakingServiceInterruptionBannerEnabledFlag as jest.MockedFunction<
        typeof selectPooledStakingServiceInterruptionBannerEnabledFlag
      >
    ).mockReturnValue(false);
    (earnSelectors.selectEarnToken as unknown as jest.Mock).mockImplementation(
      (_token: TokenI) => {
        const experienceType =
          _token.symbol === 'USDC' ? 'STABLECOIN_LENDING' : 'POOLED_STAKING';
        const experiences = [
          {
            type: experienceType as EARN_EXPERIENCES,
            apr: MOCK_APR_VALUES?.[_token.symbol] ?? '',
            estimatedAnnualRewardsFormatted: '',
            estimatedAnnualRewardsFiatNumber: 0,
          },
        ];

        return {
          ..._token,
          balanceFormatted: _token.symbol === 'USDC' ? '6.84314 USDC' : '0',
          balanceFiat: _token.symbol === 'USDC' ? '$6.84' : '$0.00',
          balanceMinimalUnit: _token.symbol === 'USDC' ? '6.84314' : '0',
          balanceFiatNumber: _token.symbol === 'USDC' ? 6.84314 : 0,
          experiences,
          tokenUsdExchangeRate: 0,
          experience: experiences[0],
        };
      },
    );
    (
      earnSelectors.selectEarnTokenPair as unknown as jest.Mock
    ).mockImplementation((_token: TokenI) => mockEarnTokenPair);
    (
      earnSelectors.selectEarnOutputToken as unknown as jest.Mock
    ).mockImplementation((_token: TokenI) => mockEarnTokenPair.outputToken);
  });

  it('renders claim and unstake banners when user is not eligible', () => {
    mockUseStakingEligibility.mockReturnValue({
      isEligible: false,
      isLoadingEligibility: false,
      error: null,
      refreshPooledStakingEligibility: jest.fn(),
    });

    const { getByTestId, getByText, queryByText } = renderWithProvider(
      <StakingBalance asset={MOCK_STAKED_ETH_MAINNET_ASSET} />,
      { state: mockInitialState },
    );

    // Assert: component renders
    expect(getByTestId('staking-balance-container')).toBeOnTheScreen();

    // Assert: claim/unstake banners remain visible even if ineligible
    expect(getByTestId('unstaking-banner')).toBeOnTheScreen();
    expect(getByText(`${strings('stake.claim')} ETH`)).toBeOnTheScreen();

    // Assert: deposit action is gated off when ineligible
    expect(queryByText(strings('stake.stake_more'))).toBeNull();
  });

  it('renders staking balance container', () => {
    const { getByTestId } = renderWithProvider(
      <StakingBalance asset={MOCK_STAKED_ETH_MAINNET_ASSET} />,
      { state: mockInitialState },
    );
    expect(getByTestId('staking-balance-container')).toBeOnTheScreen();
  });

  it('renders pooled-staking maintenance banner without a staking position', () => {
    mockUsePooledStakes.mockReturnValue({
      pooledStakesData: mockPooledStakeData,
      exchangeRate: mockExchangeRate,
      isLoadingPooledStakesData: false,
      error: null,
      refreshPooledStakes: jest.fn(),
      hasStakedPositions: false,
      hasEthToUnstake: false,
      hasNeverStaked: true,
      hasRewards: false,
      hasRewardsOnly: false,
    });
    (
      selectPooledStakingServiceInterruptionBannerEnabledFlag as jest.MockedFunction<
        typeof selectPooledStakingServiceInterruptionBannerEnabledFlag
      >
    ).mockReturnValue(true);

    const { getByText } = renderWithProvider(
      <StakingBalance asset={MOCK_ETH_MAINNET_ASSET} />,
      { state: mockInitialState },
    );

    expect(
      getByText(
        strings('earn.service_interruption_banner.maintenance_message', {
          experienceName: 'Pooled Staking',
        }),
      ),
    ).toBeOnTheScreen();
  });

  it('redirects to StakeInputView on stake button click', async () => {
    const { getByText } = renderWithProvider(
      <StakingBalance asset={MOCK_ETH_MAINNET_ASSET} />,
      { state: mockInitialState },
    );

    await act(() => {
      fireEvent.press(getByText(strings('stake.stake_more')));
    });

    expect(mockNavigate).toHaveBeenCalledTimes(1);
    expect(mockNavigate).toHaveBeenCalledWith('StakeScreens', {
      screen: Routes.STAKING.STAKE,
      params: {
        token: MOCK_ETH_MAINNET_ASSET,
      },
    });
  });

  it('redirects to UnstakeInputView on unstake button click', async () => {
    const { getByText } = renderWithProvider(
      <StakingBalance asset={MOCK_STAKED_ETH_MAINNET_ASSET} />,
      { state: mockInitialState },
    );

    await act(() => {
      fireEvent.press(getByText(strings('stake.unstake')));
    });

    expect(mockNavigate).toHaveBeenCalledTimes(1);

    expect(mockNavigate).toHaveBeenCalledWith('StakeScreens', {
      screen: Routes.STAKING.UNSTAKE,
      params: {
        token: mockEarnTokenPair.outputToken,
      },
    });
  });

  it('should not render if asset chainId is not a staking supporting chain', () => {
    const { queryByText, queryByTestId } = renderWithProvider(
      <StakingBalance
        asset={{ ...MOCK_STAKED_ETH_MAINNET_ASSET, chainId: '0x4' }}
      />,
      { state: mockInitialState },
    );
    expect(queryByTestId('staking-balance-container')).toBeNull();
    expect(queryByText(strings('stake.stake_more'))).toBeNull();
    expect(queryByText(strings('stake.unstake'))).toBeNull();
    expect(queryByText(`${strings('stake.claim')} ETH`)).toBeNull();
  });

  it('should not render stake cta if pooled staking is disabled', () => {
    (
      selectPooledStakingEnabledFlag as MockSelectPooledStakingEnabledFlagSelector
    ).mockReturnValue(false);

    const { getByText, getByTestId, queryByText } = renderWithProvider(
      <StakingBalance asset={MOCK_STAKED_ETH_MAINNET_ASSET} />,
      { state: mockInitialState },
    );

    expect(queryByText(strings('stake.stake_more'))).toBeNull();
    expect(queryByText(strings('stake.stake_eth_and_earn'))).toBeNull();

    expect(getByTestId('staking-balance-container')).toBeOnTheScreen();
    expect(getByText(`${strings('stake.claim')} ETH`)).toBeOnTheScreen();
  });

  it('should render claim link and action buttons if supported asset.chainId is not selected chainId', () => {
    const { queryByText, queryByTestId } = renderWithProvider(
      <StakingBalance asset={MOCK_STAKED_ETH_MAINNET_ASSET} />,
      {
        state: {
          ...mockInitialState,
          engine: {
            ...mockInitialState.engine,
            backgroundState: {
              ...mockInitialState.engine.backgroundState,
              NetworkController: {
                ...mockNetworkState({
                  chainId: CHAIN_IDS.SEPOLIA,
                  id: 'sepolia',
                  nickname: 'Sepolia',
                  ticker: 'ETH',
                }),
              },
            },
          },
        },
      },
    );

    expect(queryByTestId('staking-balance-container')).toBeTruthy();
    expect(queryByText(strings('stake.stake_more'))).toBeTruthy();
    expect(queryByText(strings('stake.unstake'))).toBeTruthy();
    expect(queryByText(`${strings('stake.claim')} ETH`)).toBeTruthy();
  });

  // We don't want to prevent users from withdrawing their ETH regardless of feature flags.
  it('should render unstake and claim buttons even if pooled-staking feature flag is disabled', () => {
    (
      selectPooledStakingEnabledFlag as MockSelectPooledStakingEnabledFlagSelector
    ).mockReturnValue(false);

    const { getByText, getByTestId, queryByText } = renderWithProvider(
      <StakingBalance asset={MOCK_STAKED_ETH_MAINNET_ASSET} />,
      { state: mockInitialState },
    );

    expect(queryByText(strings('stake.stake_more'))).toBeNull();
    expect(queryByText(strings('stake.stake_eth_and_earn'))).toBeNull();

    expect(getByTestId('staking-balance-container')).toBeOnTheScreen();
    expect(getByText(`${strings('stake.claim')} ETH`)).toBeOnTheScreen();
  });

  it('passes glass to the stake buttons', () => {
    const { queryAllByTestId, rerender } = renderWithProvider(
      <StakingBalance asset={MOCK_STAKED_ETH_MAINNET_ASSET} />,
      { state: mockInitialState },
    );
    expect(queryAllByTestId(GLASS_SURFACE_SHEEN_TEST_ID)).toHaveLength(0);

    rerender(<StakingBalance asset={MOCK_STAKED_ETH_MAINNET_ASSET} isGlass />);

    expect(
      queryAllByTestId(GLASS_SURFACE_SHEEN_TEST_ID).length,
    ).toBeGreaterThan(0);
  });

  it('renders the end-of-service warning banner when user has staked ETH to unstake', () => {
    const { getByTestId, getByText } = renderWithProvider(
      <StakingBalance asset={MOCK_STAKED_ETH_MAINNET_ASSET} />,
      { state: mockInitialState },
    );

    expect(
      getByTestId(END_OF_SERVICE_BANNER_TEST_IDS.BANNER),
    ).toBeOnTheScreen();
    expect(
      getByText(strings('stake.end_of_service_banner.description')),
    ).toBeOnTheScreen();
    expect(
      getByText(strings('stake.end_of_service_banner.cta')),
    ).toBeOnTheScreen();
  });

  it('does not render the end-of-service warning banner when user has no ETH to unstake', () => {
    (usePooledStakes as jest.Mock).mockReturnValue({
      pooledStakesData: {
        ...mockPooledStakeData,
        assets: '0',
        exitRequests: [],
      },
      exchangeRate: mockExchangeRate,
      hasStakedPositions: false,
      hasEthToUnstake: false,
      isLoadingPooledStakesData: false,
    });

    const { queryByTestId } = renderWithProvider(
      <StakingBalance asset={MOCK_ETH_MAINNET_ASSET} />,
      { state: mockInitialState },
    );

    expect(queryByTestId(END_OF_SERVICE_BANNER_TEST_IDS.BANNER)).toBeNull();
  });
});
