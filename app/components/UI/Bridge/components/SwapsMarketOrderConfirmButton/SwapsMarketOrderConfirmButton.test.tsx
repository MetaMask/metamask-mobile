import React from 'react';
import { fireEvent, waitFor, act } from '@testing-library/react-native';
import renderWithProvider, {
  DeepPartial,
} from '../../../../../util/test/renderWithProvider';
import { SwapsMarketOrderConfirmButton } from './index';
import { BridgeViewSelectorsIDs } from '../../Views/BridgeView/BridgeView.testIds';
import { strings } from '../../../../../../locales/i18n';
import Routes from '../../../../../constants/navigation/Routes';
import { mockQuoteWithMetadata } from '../../_mocks_/bridgeQuoteWithMetadata';
import { mockUseBridgeQuoteData } from '../../_mocks_/useBridgeQuoteData.mock';
import { Hex } from '@metamask/byte-utils';
import { SolScope } from '@metamask/keyring-api';
import { isHardwareAccount } from '../../../../../util/address';
import { getDeviceIdForAddress } from '../../../../../core/HardwareWallet/helpers';
import { useBridgeQuoteData } from '../../hooks/useBridgeQuoteData';
import { useBridgeSession } from '../../hooks/useBridgeSession';
import useIsInsufficientBalance from '../../hooks/useInsufficientBalance';
import { useHasSufficientGas } from '../../hooks/useHasSufficientGas';
import { selectSourceWalletAddress } from '../../../../../selectors/bridge';
import { RootState } from '../../../../../reducers';
import { MOCK_ENTROPY_SOURCE as mockEntropySource } from '../../../../../util/test/keyringControllerTestUtils';
import { BigNumber } from 'ethers';
import {
  setSlippage,
  setSlippageUserOverride,
  setSourceAmount,
} from '../../../../../core/redux/slices/bridge';
import {
  ChainId,
  MetaMetricsSwapsEventSource,
  formatChainIdToCaip,
} from '@metamask/bridge-controller';
import { BridgeTabKey } from '../../Views/BridgeView/BridgeView.constants';
import { PriceImpactModalType } from '../PriceImpactModal/constants';
import { TokenWarningModalMode } from '../TokenWarningModal/constants';
import { SecurityDataType, BridgeToken } from '../../types';
import { FEATURE_FLAG_NAME as RWA_FEATURE_FLAG_NAME } from '../../../../../selectors/featureFlagController/rwa';
import { useInsufficientNativeReserveError } from '../../hooks/useInsufficientNativeReserveError';
import {
  STOCK_MARKET_STATUS_POLL_MS,
  __resetStockMarketHoursClockForTest,
} from '../../hooks/useStockMarketHours';
// Mock the account-tree-controller file that imports the problematic module
jest.mock(
  '../../../../../multichain-accounts/controllers/account-tree-controller',
  () => ({
    accountTreeControllerInit: jest.fn(() => ({
      controller: {
        state: { accountTree: { wallets: {} } },
      },
    })),
  }),
);

// TODO remove this mock once we have a real implementation
jest.mock('../../../../../selectors/confirmTransaction');

jest.mock('../../../../../core/Engine', () => ({
  controllerMessenger: {
    call: jest.fn(),
    subscribe: jest.fn(),
    unsubscribe: jest.fn(),
  },
  context: {
    KeyringController: {
      state: {
        keyrings: [],
      },
    },
    GasFeeController: {
      startPolling: jest.fn(),
      stopPollingByPollingToken: jest.fn(),
    },
    NetworkController: {
      getNetworkConfigurationByNetworkClientId: jest.fn(),
    },
    BridgeStatusController: {
      submitTx: jest.fn().mockResolvedValue({ success: true }),
    },
  },
}));

// Mock selectSourceWalletAddress
jest.mock('../../../../../selectors/bridge', () => ({
  ...jest.requireActual('../../../../../selectors/bridge'),
  selectSourceWalletAddress: jest.fn(),
}));

// Mock hasMinimumRequiredVersion so that selectBridgeFeatureFlags does not call
// compareVersions (which requires a real app version string unavailable in tests).
jest.mock('../../../../../util/remoteFeatureFlag', () => ({
  hasMinimumRequiredVersion: jest.fn().mockReturnValue(true),
}));

// The submit path reads the social post-trade prompt and the social flag. Their
// selectors need the version-gated flag helper, which this suite does not
// exercise.
jest.mock(
  '../../../../Views/SocialLeaderboard/PostTradeShareBottomSheet/usePostTradePromptResolver',
  () => ({
    usePostTradePromptResolver: () => () => ({ kind: 'none' }),
  }),
);
jest.mock(
  '../../../../../selectors/featureFlagController/socialLeaderboard',
  () => ({
    ...jest.requireActual(
      '../../../../../selectors/featureFlagController/socialLeaderboard',
    ),
    selectSocialLeaderboardEnabled: () => false,
  }),
);

jest.mock('../../../HardwareWallet/Swaps/useHwConnectionMonitoring', () => ({
  useHwConnectionMonitoring: jest.fn(() => ({
    isDisconnectedRef: { current: false },
    resetHandledError: jest.fn(),
  })),
}));

jest.mock('../../../HardwareWallet/Swaps/hooks/useHwQrState', () => ({
  useHwQrState: jest.fn(() => ({
    isReadingQrSignature: false,
    setIsReadingQrSignature: jest.fn(),
    isQrHardwareWallet: false,
    showInlineQrSigning: false,
    handleQrSignatureCancel: jest.fn(),
    pendingScanRequest: undefined,
  })),
}));

const mockEnsureDeviceReady = jest.fn();
const mockSetPendingOperationAddress = jest.fn();
const mockShowHardwareWalletError = jest.fn();
jest.mock('../../../../../core/HardwareWallet', () => ({
  useHardwareWallet: () => ({
    ensureDeviceReady: mockEnsureDeviceReady,
    setPendingOperationAddress: mockSetPendingOperationAddress,
    showHardwareWalletError: mockShowHardwareWalletError,
  }),
  isUserCancellation: jest.fn(
    (err: unknown) => err instanceof Error && err.name === 'UserCancellation',
  ),
}));

jest.mock('../../../../../core/HardwareWallet/helpers', () => ({
  getDeviceIdForAddress: jest.fn(),
}));

// Mock navigation
const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => {
  const actualNav = jest.requireActual('@react-navigation/native');
  return {
    ...actualNav,
    useNavigation: () => ({
      navigate: mockNavigate,
      setOptions: jest.fn(),
    }),
    useRoute: () => ({
      params: {
        location: 'Main View',
      },
    }),
  };
});

jest.mock('../../hooks/useBridgeSession', () => ({
  useBridgeSession: jest.fn(),
}));

const mockLatestSourceBalance = {
  displayBalance: '2.0',
  atomicBalance: BigNumber.from('2000000000000000000'), // 2 ETH
};

const createMockBridgeSession = (
  overrides: Partial<ReturnType<typeof useBridgeSession>> = {},
) => ({
  selectedTab: BridgeTabKey.Market,
  renderedTab: BridgeTabKey.Market,
  setSelectedTab: jest.fn(),
  setRenderedTab: jest.fn(),
  latestSourceBalance: mockLatestSourceBalance,
  quoteParams: {},
  setQuoteParams: jest.fn(),
  ...overrides,
});

// Override srcTokenAmount so it matches sourceAmount='1.0' with 18 decimals,
// preventing the quote from being detected as stale in default test scenarios.
const mockActiveQuote = {
  ...mockQuoteWithMetadata,
  quote: {
    ...mockQuoteWithMetadata.quote,
    src: {
      ...mockQuoteWithMetadata.quote.src,
      amount: '1000000000000000000', // calcTokenValue('1.0', 18)
    },
  },
};

const mockBtcQuoteWithUnavailableNetworkFee = {
  ...mockActiveQuote,
  chainId: formatChainIdToCaip(ChainId.BTC),
  quote: {
    ...mockActiveQuote.quote,
    feeData: {
      ...mockActiveQuote.quote.feeData,
      network: [
        {
          ...(mockActiveQuote.quote.feeData?.network?.[0] ?? {}),
          normalizedAmount: '0',
        },
      ],
    },
  },
};

// Mock useBridgeQuoteData
jest.mock('../../hooks/useBridgeQuoteData', () => ({
  useBridgeQuoteData: jest
    .fn()
    .mockImplementation(() => mockUseBridgeQuoteData),
}));

jest.mock('../../hooks/useBridgeQuoteData/BridgeQuoteDataContext', () => {
  const { useBridgeQuoteData } = jest.requireMock(
    '../../hooks/useBridgeQuoteData',
  );
  return {
    useBridgeQuoteDataContext: jest.fn(() => useBridgeQuoteData()),
  };
});

// Mock useIsInsufficientBalance
jest.mock('../../hooks/useInsufficientBalance', () => ({
  __esModule: true,
  default: jest.fn().mockReturnValue(false),
}));

// Mock useInsufficientNativeReserveError
jest.mock('../../hooks/useInsufficientNativeReserveError', () => ({
  __esModule: true,
  useInsufficientNativeReserveError: jest.fn().mockReturnValue(undefined),
}));

// Mock useHasSufficientGas
jest.mock('../../hooks/useHasSufficientGas', () => ({
  useHasSufficientGas: jest.fn().mockReturnValue(true),
}));

// Mock useSubmitBridgeTx hook
const mockSubmitBridgeTx = jest.fn();
jest.mock('../../../../../util/bridge/hooks/useSubmitBridgeTx', () => ({
  __esModule: true,
  default: () => ({
    submitBridgeTx: mockSubmitBridgeTx,
  }),
}));

const mockOnGetNewQuote = jest.fn();

// Mock isHardwareAccount
jest.mock('../../../../../util/address', () => ({
  ...jest.requireActual('../../../../../util/address'),
  isHardwareAccount: jest.fn(),
}));

jest.mock('react-native-fade-in-image', () => {
  const ReactModule = jest.requireActual('react');
  const { View } = jest.requireActual('react-native');
  return {
    __esModule: true,
    default: ({
      children,
      placeholderStyle,
    }: {
      children: React.ReactNode;
      placeholderStyle?: unknown;
    }) =>
      ReactModule.createElement(View, { style: placeholderStyle }, children),
  };
});

const defaultBridgeConfigV2 = {
  minimumVersion: '0.0.0',
  maxRefreshCount: 5,
  refreshRate: 30000,
  support: true,
  priceImpactThreshold: { error: 0.25, warning: 0.05 },
  chains: {},
};

const mockState: DeepPartial<RootState> = {
  engine: {
    backgroundState: {
      KeyringController: {
        keyrings: [
          {
            accounts: ['0x1234567890123456789012345678901234567890'],
            type: 'HD Key Tree',
            metadata: {
              id: mockEntropySource,
              name: '',
            },
          },
        ],
      },
      AccountsController: {
        internalAccounts: {
          selectedAccount: '30786334-3935-4563-b064-363339643939',
          accounts: {
            '30786334-3935-4563-b064-363339643939': {
              id: '30786334-3935-4563-b064-363339643939',
              address: '0x1234567890123456789012345678901234567890',
              type: 'eip155:eoa',
              scopes: ['eip155:0'],
              metadata: {
                lastSelected: 0,
                keyring: {
                  type: 'HD Key Tree',
                },
              },
            },
          },
        },
      },
      // Provides the data consumed by selectBridgeFeatureFlags via selectRemoteFeatureFlags.
      RemoteFeatureFlagController: {
        remoteFeatureFlags: {
          bridgeConfigV2: defaultBridgeConfigV2,
        },
      },
      GasFeeController: {
        gasFeeEstimatesByChainId: {},
      },
    },
  },
  bridge: {
    sourceAmount: '1.0',
    sourceToken: {
      address: '0x0000000000000000000000000000000000000000',
      chainId: '0x1' as Hex,
      decimals: 18,
      image: '',
      name: 'Ether',
      symbol: 'ETH',
    },
    isSubmittingTx: false,
  },
};

describe('SwapsMarketOrderConfirmButton', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest
      .mocked(selectSourceWalletAddress)
      .mockReturnValue('0x1234567890123456789012345678901234567890');
    jest.mocked(isHardwareAccount).mockReturnValue(false);
    jest
      .mocked(useBridgeQuoteData as unknown as jest.Mock)
      .mockImplementation(() => ({
        ...mockUseBridgeQuoteData,
        activeQuote: mockActiveQuote,
      }));
    jest.mocked(useIsInsufficientBalance).mockReturnValue(false);
    jest.mocked(useInsufficientNativeReserveError).mockReturnValue(undefined);
    jest.mocked(useHasSufficientGas).mockReturnValue(true);
    mockEnsureDeviceReady.mockResolvedValue(true);
    jest.mocked(getDeviceIdForAddress).mockResolvedValue('mock-device-id');
    jest.mocked(useBridgeSession).mockReturnValue(createMockBridgeSession());
    mockSubmitBridgeTx.mockResolvedValue({
      id: 'tx-meta-id',
      hash: '0xabc',
      status: 'submitted',
    });
  });

  afterEach(() => {
    __resetStockMarketHoursClockForTest();
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  describe('Button Label', () => {
    it('displays "Confirm swap" label by default', () => {
      const { getByText } = renderWithProvider(
        <SwapsMarketOrderConfirmButton
          location={MetaMetricsSwapsEventSource.MainView}
          onGetNewQuote={mockOnGetNewQuote}
        />,
        {
          state: mockState,
        },
      );

      expect(getByText(strings('bridge.confirm_swap'))).toBeTruthy();
    });

    it('displays "Insufficient funds" when balance is insufficient', () => {
      jest.mocked(useIsInsufficientBalance).mockReturnValue(true);

      const { getByText } = renderWithProvider(
        <SwapsMarketOrderConfirmButton
          location={MetaMetricsSwapsEventSource.MainView}
          onGetNewQuote={mockOnGetNewQuote}
        />,
        {
          state: mockState,
        },
      );

      expect(getByText(strings('bridge.insufficient_funds'))).toBeTruthy();
    });

    it('displays "Insufficient gas" when gas is insufficient', () => {
      jest.mocked(useHasSufficientGas).mockReturnValue(false);

      const { getByText } = renderWithProvider(
        <SwapsMarketOrderConfirmButton
          location={MetaMetricsSwapsEventSource.MainView}
          onGetNewQuote={mockOnGetNewQuote}
        />,
        {
          state: mockState,
        },
      );

      expect(getByText(strings('bridge.insufficient_gas'))).toBeTruthy();
    });

    it('displays "Insufficient funds" when BTC network fee is unavailable', () => {
      jest
        .mocked(useBridgeQuoteData as unknown as jest.Mock)
        .mockImplementation(() => ({
          ...mockUseBridgeQuoteData,
          activeQuote: mockBtcQuoteWithUnavailableNetworkFee,
        }));

      const { getByText } = renderWithProvider(
        <SwapsMarketOrderConfirmButton
          location={MetaMetricsSwapsEventSource.MainView}
          onGetNewQuote={mockOnGetNewQuote}
        />,
        {
          state: mockState,
        },
      );

      expect(getByText(strings('bridge.insufficient_funds'))).toBeTruthy();
      expect(useHasSufficientGas).toHaveBeenCalledWith({
        quote: mockBtcQuoteWithUnavailableNetworkFee,
      });
    });

    it('marks the button as loading when submitting', () => {
      const submittingState = {
        ...mockState,
        bridge: {
          ...mockState.bridge,
          isSubmittingTx: true,
        },
      };

      const { getByTestId } = renderWithProvider(
        <SwapsMarketOrderConfirmButton
          location={MetaMetricsSwapsEventSource.MainView}
          onGetNewQuote={mockOnGetNewQuote}
        />,
        {
          state: submittingState,
        },
      );

      const button = getByTestId(BridgeViewSelectorsIDs.CONFIRM_BUTTON);
      expect(button.props.accessibilityState?.disabled).toBe(true);
      expect(button.props.accessibilityState?.busy).toBe(true);
    });
  });

  describe('Button Disabled State', () => {
    it('disables button when loading without active quote', () => {
      jest
        .mocked(useBridgeQuoteData as unknown as jest.Mock)
        .mockImplementation(() => ({
          ...mockUseBridgeQuoteData,
          isLoading: true,
          activeQuote: null,
        }));

      const { getByTestId } = renderWithProvider(
        <SwapsMarketOrderConfirmButton
          location={MetaMetricsSwapsEventSource.MainView}
          onGetNewQuote={mockOnGetNewQuote}
        />,
        {
          state: mockState,
        },
      );

      const button = getByTestId(BridgeViewSelectorsIDs.CONFIRM_BUTTON);
      expect(button.props.accessibilityState?.disabled).toBe(true);
    });

    it('disables button when balance is insufficient', () => {
      jest.mocked(useIsInsufficientBalance).mockReturnValue(true);

      const { getByTestId } = renderWithProvider(
        <SwapsMarketOrderConfirmButton
          location={MetaMetricsSwapsEventSource.MainView}
          onGetNewQuote={mockOnGetNewQuote}
        />,
        {
          state: mockState,
        },
      );

      const button = getByTestId(BridgeViewSelectorsIDs.CONFIRM_BUTTON);
      expect(button.props.accessibilityState?.disabled).toBe(true);
    });

    it('disables button when transaction is submitting', () => {
      const submittingState = {
        ...mockState,
        bridge: {
          ...mockState.bridge,
          isSubmittingTx: true,
        },
      };

      const { getByTestId } = renderWithProvider(
        <SwapsMarketOrderConfirmButton
          location={MetaMetricsSwapsEventSource.MainView}
          onGetNewQuote={mockOnGetNewQuote}
        />,
        {
          state: submittingState,
        },
      );

      const button = getByTestId(BridgeViewSelectorsIDs.CONFIRM_BUTTON);
      expect(button.props.accessibilityState?.disabled).toBe(true);
    });

    it('disables button for hardware wallet with Solana source', () => {
      jest.mocked(isHardwareAccount).mockReturnValue(true);

      const solanaState = {
        ...mockState,
        bridge: {
          ...mockState.bridge,
          sourceToken: {
            address: 'So11111111111111111111111111111111111111112',
            chainId: SolScope.Mainnet,
            decimals: 9,
            image: '',
            name: 'Solana',
            symbol: 'SOL',
          },
        },
      };

      const { getByTestId } = renderWithProvider(
        <SwapsMarketOrderConfirmButton
          location={MetaMetricsSwapsEventSource.MainView}
          onGetNewQuote={mockOnGetNewQuote}
        />,
        {
          state: solanaState,
        },
      );

      const button = getByTestId(BridgeViewSelectorsIDs.CONFIRM_BUTTON);
      expect(button.props.accessibilityState?.disabled).toBe(true);
    });

    it('disables button for hardware wallet with a money source token', () => {
      jest.mocked(isHardwareAccount).mockReturnValue(true);

      const moneySourceState = {
        ...mockState,
        bridge: {
          ...mockState.bridge,
          sourceToken: {
            address: '0xaca92e438df0b2401ff60da7e4337b687a2435da',
            chainId: '0x1' as Hex,
            decimals: 6,
            image: '',
            name: 'Money',
            symbol: 'MUSD',
            isMoneyToken: true,
          },
        },
      };

      const { getByTestId } = renderWithProvider(
        <SwapsMarketOrderConfirmButton
          location={MetaMetricsSwapsEventSource.MainView}
          onGetNewQuote={mockOnGetNewQuote}
        />,
        {
          state: moneySourceState,
        },
      );

      const button = getByTestId(BridgeViewSelectorsIDs.CONFIRM_BUTTON);
      expect(button.props.accessibilityState?.disabled).toBe(true);
    });

    it('disables button when blockaid error exists', () => {
      jest
        .mocked(useBridgeQuoteData as unknown as jest.Mock)
        .mockImplementation(() => ({
          ...mockUseBridgeQuoteData,
          blockaidError: 'Transaction flagged as suspicious',
        }));

      const { getByTestId } = renderWithProvider(
        <SwapsMarketOrderConfirmButton
          location={MetaMetricsSwapsEventSource.MainView}
          onGetNewQuote={mockOnGetNewQuote}
        />,
        {
          state: mockState,
        },
      );

      const button = getByTestId(BridgeViewSelectorsIDs.CONFIRM_BUTTON);
      expect(button.props.accessibilityState?.disabled).toBe(true);
    });

    it('disables button when gas is insufficient', () => {
      jest.mocked(useHasSufficientGas).mockReturnValue(false);

      const { getByTestId } = renderWithProvider(
        <SwapsMarketOrderConfirmButton
          location={MetaMetricsSwapsEventSource.MainView}
          onGetNewQuote={mockOnGetNewQuote}
        />,
        {
          state: mockState,
        },
      );

      const button = getByTestId(BridgeViewSelectorsIDs.CONFIRM_BUTTON);
      expect(button.props.accessibilityState?.disabled).toBe(true);
    });

    it('disables button when walletAddress is missing', () => {
      jest.mocked(selectSourceWalletAddress).mockReturnValue(undefined);

      const { getByTestId } = renderWithProvider(
        <SwapsMarketOrderConfirmButton
          location={MetaMetricsSwapsEventSource.MainView}
          onGetNewQuote={mockOnGetNewQuote}
        />,
        {
          state: mockState,
        },
      );

      const button = getByTestId(BridgeViewSelectorsIDs.CONFIRM_BUTTON);
      expect(button.props.accessibilityState?.disabled).toBe(true);
    });

    it('disables button when dest stock market is fully closed', () => {
      jest.useFakeTimers();
      const nowMs = new Date('2024-01-02T12:00:00.000Z').getTime();
      jest.setSystemTime(nowMs);
      const hourMs = 60 * 60 * 1000;
      const closedStock: BridgeToken = {
        address: '0x1111111111111111111111111111111111111111',
        symbol: 'AAPL',
        name: 'Apple',
        decimals: 18,
        chainId: '0x1' as Hex,
        rwaData: {
          instrumentType: 'stock',
          market: {
            nextOpen: new Date(nowMs + 12 * hourMs).toISOString(),
            nextClose: new Date(nowMs + 20 * hourMs).toISOString(),
          },
        } as BridgeToken['rwaData'],
      };
      const closedMarketState = {
        ...mockState,
        engine: {
          ...mockState.engine,
          backgroundState: {
            ...mockState.engine?.backgroundState,
            RemoteFeatureFlagController: {
              remoteFeatureFlags: {
                bridgeConfigV2: defaultBridgeConfigV2,
                [RWA_FEATURE_FLAG_NAME]: true,
              },
            },
          },
        },
        bridge: {
          ...mockState.bridge,
          destToken: closedStock,
        },
      };

      const { getByTestId, getByText } = renderWithProvider(
        <SwapsMarketOrderConfirmButton
          location={MetaMetricsSwapsEventSource.MainView}
          onGetNewQuote={mockOnGetNewQuote}
        />,
        {
          state: closedMarketState,
        },
      );

      const button = getByTestId(BridgeViewSelectorsIDs.CONFIRM_BUTTON);
      expect(button.props.accessibilityState?.disabled).toBe(true);
      expect(
        getByText(strings('bridge.market_closed.title')),
      ).toBeOnTheScreen();

      fireEvent.press(button);

      expect(mockSubmitBridgeTx).not.toHaveBeenCalled();
    });

    it('keeps button enabled when dest stock is in off-hours', () => {
      jest.useFakeTimers();
      const nowMs = new Date('2024-01-01T18:00:00.000Z').getTime();
      jest.setSystemTime(nowMs);
      const hourMs = 60 * 60 * 1000;
      const offHoursStock: BridgeToken = {
        address: '0x1111111111111111111111111111111111111111',
        symbol: 'AAPL',
        name: 'Apple',
        decimals: 18,
        chainId: '0x1' as Hex,
        rwaData: {
          instrumentType: 'stock',
          market: {
            nextOpen: new Date(nowMs + 12 * hourMs).toISOString(),
            nextClose: new Date(nowMs + 20 * hourMs).toISOString(),
          },
          offhours: {
            nextOpen: new Date(nowMs - hourMs).toISOString(),
            nextClose: new Date(nowMs + 2 * hourMs).toISOString(),
          },
        } as BridgeToken['rwaData'],
      };
      const offHoursState = {
        ...mockState,
        engine: {
          ...mockState.engine,
          backgroundState: {
            ...mockState.engine?.backgroundState,
            RemoteFeatureFlagController: {
              remoteFeatureFlags: {
                bridgeConfigV2: defaultBridgeConfigV2,
                [RWA_FEATURE_FLAG_NAME]: true,
              },
            },
          },
        },
        bridge: {
          ...mockState.bridge,
          destToken: offHoursStock,
        },
      };

      const { getByTestId, queryByText } = renderWithProvider(
        <SwapsMarketOrderConfirmButton
          location={MetaMetricsSwapsEventSource.MainView}
          onGetNewQuote={mockOnGetNewQuote}
        />,
        {
          state: offHoursState,
        },
      );

      const button = getByTestId(BridgeViewSelectorsIDs.CONFIRM_BUTTON);
      expect(button.props.accessibilityState?.disabled).toBe(false);
      expect(
        queryByText(strings('bridge.market_closed.title')),
      ).not.toBeOnTheScreen();
    });

    it('blocks submit when off-hours ends after the button has already rendered', () => {
      jest.useFakeTimers();
      const nowMs = new Date('2024-01-01T18:00:00.000Z').getTime();
      jest.setSystemTime(nowMs);
      const hourMs = 60 * 60 * 1000;
      const offHoursStock: BridgeToken = {
        address: '0x1111111111111111111111111111111111111111',
        symbol: 'AAPL',
        name: 'Apple',
        decimals: 18,
        chainId: '0x1' as Hex,
        rwaData: {
          instrumentType: 'stock',
          market: {
            nextOpen: new Date(nowMs + 15 * hourMs).toISOString(),
            nextClose: new Date(nowMs + 23 * hourMs).toISOString(),
          },
          offhours: {
            nextOpen: new Date(nowMs - hourMs).toISOString(),
            nextClose: new Date(nowMs + 2 * hourMs).toISOString(),
          },
        } as BridgeToken['rwaData'],
      };
      const offHoursState = {
        ...mockState,
        engine: {
          ...mockState.engine,
          backgroundState: {
            ...mockState.engine?.backgroundState,
            RemoteFeatureFlagController: {
              remoteFeatureFlags: {
                bridgeConfigV2: defaultBridgeConfigV2,
                [RWA_FEATURE_FLAG_NAME]: true,
              },
            },
          },
        },
        bridge: {
          ...mockState.bridge,
          destToken: offHoursStock,
        },
      };

      const { getByTestId } = renderWithProvider(
        <SwapsMarketOrderConfirmButton
          location={MetaMetricsSwapsEventSource.MainView}
          onGetNewQuote={mockOnGetNewQuote}
        />,
        {
          state: offHoursState,
        },
      );

      const button = getByTestId(BridgeViewSelectorsIDs.CONFIRM_BUTTON);
      expect(button.props.accessibilityState?.disabled).toBe(false);

      act(() => {
        jest.setSystemTime(nowMs + 3 * hourMs);
      });

      fireEvent.press(button);

      expect(mockSubmitBridgeTx).not.toHaveBeenCalled();
      expect(mockNavigate).toHaveBeenCalledWith(Routes.BRIDGE.MODALS.ROOT, {
        screen: Routes.BRIDGE.MODALS.MARKET_CLOSED_MODAL,
      });
    });

    it('updates label to market closed when the poll fires after off-hours ends', () => {
      jest.useFakeTimers();
      const nowMs = new Date('2024-01-01T18:00:00.000Z').getTime();
      jest.setSystemTime(nowMs);
      const hourMs = 60 * 60 * 1000;
      const offHoursStock: BridgeToken = {
        address: '0x1111111111111111111111111111111111111111',
        symbol: 'AAPL',
        name: 'Apple',
        decimals: 18,
        chainId: '0x1' as Hex,
        rwaData: {
          instrumentType: 'stock',
          market: {
            nextOpen: new Date(nowMs + 15 * hourMs).toISOString(),
            nextClose: new Date(nowMs + 23 * hourMs).toISOString(),
          },
          offhours: {
            nextOpen: new Date(nowMs - hourMs).toISOString(),
            nextClose: new Date(nowMs + 2 * hourMs).toISOString(),
          },
        } as BridgeToken['rwaData'],
      };
      const offHoursState = {
        ...mockState,
        engine: {
          ...mockState.engine,
          backgroundState: {
            ...mockState.engine?.backgroundState,
            RemoteFeatureFlagController: {
              remoteFeatureFlags: {
                bridgeConfigV2: defaultBridgeConfigV2,
                [RWA_FEATURE_FLAG_NAME]: true,
              },
            },
          },
        },
        bridge: {
          ...mockState.bridge,
          destToken: offHoursStock,
        },
      };

      const { getByTestId, queryByText, getByText } = renderWithProvider(
        <SwapsMarketOrderConfirmButton
          location={MetaMetricsSwapsEventSource.MainView}
          onGetNewQuote={mockOnGetNewQuote}
        />,
        {
          state: offHoursState,
        },
      );

      expect(
        queryByText(strings('bridge.market_closed.title')),
      ).not.toBeOnTheScreen();

      act(() => {
        jest.setSystemTime(nowMs + 3 * hourMs);
        jest.advanceTimersByTime(STOCK_MARKET_STATUS_POLL_MS);
      });

      const button = getByTestId(BridgeViewSelectorsIDs.CONFIRM_BUTTON);
      expect(button.props.accessibilityState?.disabled).toBe(true);
      expect(
        getByText(strings('bridge.market_closed.title')),
      ).toBeOnTheScreen();
    });

    it('clears market-closed label when the poll fires after off-hours starts', () => {
      jest.useFakeTimers();
      const nowMs = new Date('2024-01-01T12:00:00.000Z').getTime();
      jest.setSystemTime(nowMs);
      const hourMs = 60 * 60 * 1000;
      const closedThenOffHoursStock: BridgeToken = {
        address: '0x1111111111111111111111111111111111111111',
        symbol: 'AAPL',
        name: 'Apple',
        decimals: 18,
        chainId: '0x1' as Hex,
        rwaData: {
          instrumentType: 'stock',
          market: {
            nextOpen: new Date(nowMs + 12 * hourMs).toISOString(),
            nextClose: new Date(nowMs + 20 * hourMs).toISOString(),
          },
          offhours: {
            nextOpen: new Date(nowMs + 5 * hourMs).toISOString(),
            nextClose: new Date(nowMs + 8 * hourMs).toISOString(),
          },
        } as BridgeToken['rwaData'],
      };
      const closedMarketState = {
        ...mockState,
        engine: {
          ...mockState.engine,
          backgroundState: {
            ...mockState.engine?.backgroundState,
            RemoteFeatureFlagController: {
              remoteFeatureFlags: {
                bridgeConfigV2: defaultBridgeConfigV2,
                [RWA_FEATURE_FLAG_NAME]: true,
              },
            },
          },
        },
        bridge: {
          ...mockState.bridge,
          destToken: closedThenOffHoursStock,
        },
      };

      const { getByTestId, getByText, queryByText } = renderWithProvider(
        <SwapsMarketOrderConfirmButton
          location={MetaMetricsSwapsEventSource.MainView}
          onGetNewQuote={mockOnGetNewQuote}
        />,
        {
          state: closedMarketState,
        },
      );

      expect(
        getByText(strings('bridge.market_closed.title')),
      ).toBeOnTheScreen();

      act(() => {
        jest.setSystemTime(nowMs + 6 * hourMs);
        jest.advanceTimersByTime(STOCK_MARKET_STATUS_POLL_MS);
      });

      const button = getByTestId(BridgeViewSelectorsIDs.CONFIRM_BUTTON);
      expect(button.props.accessibilityState?.disabled).toBe(false);
      expect(
        queryByText(strings('bridge.market_closed.title')),
      ).not.toBeOnTheScreen();
    });
  });

  describe('Button Loading State', () => {
    it('marks the button as loading when loading without active quote', () => {
      jest
        .mocked(useBridgeQuoteData as unknown as jest.Mock)
        .mockImplementation(() => ({
          ...mockUseBridgeQuoteData,
          isLoading: true,
          activeQuote: null,
        }));

      const { getByTestId } = renderWithProvider(
        <SwapsMarketOrderConfirmButton
          location={MetaMetricsSwapsEventSource.MainView}
          onGetNewQuote={mockOnGetNewQuote}
        />,
        {
          state: mockState,
        },
      );

      const button = getByTestId(BridgeViewSelectorsIDs.CONFIRM_BUTTON);
      // Button is disabled (isLoading && !activeQuote)
      expect(button.props.accessibilityState?.disabled).toBe(true);
      expect(button.props.accessibilityState?.busy).toBe(true);
    });

    it('marks the button as loading when submitting transaction', () => {
      const submittingState = {
        ...mockState,
        bridge: {
          ...mockState.bridge,
          isSubmittingTx: true,
        },
      };

      const { getByTestId } = renderWithProvider(
        <SwapsMarketOrderConfirmButton
          location={MetaMetricsSwapsEventSource.MainView}
          onGetNewQuote={mockOnGetNewQuote}
        />,
        {
          state: submittingState,
        },
      );

      const button = getByTestId(BridgeViewSelectorsIDs.CONFIRM_BUTTON);
      expect(button.props.accessibilityState?.disabled).toBe(true);
      expect(button.props.accessibilityState?.busy).toBe(true);
    });

    it('shows loading when awaiting quote (valid amount, no quote, not loading)', () => {
      jest
        .mocked(useBridgeQuoteData as unknown as jest.Mock)
        .mockImplementation(() => ({
          ...mockUseBridgeQuoteData,
          isLoading: false,
          activeQuote: null,
        }));

      const { getByTestId } = renderWithProvider(
        <SwapsMarketOrderConfirmButton
          location={MetaMetricsSwapsEventSource.MainView}
          onGetNewQuote={mockOnGetNewQuote}
        />,
        {
          state: mockState, // sourceAmount: '1.0'
        },
      );

      const button = getByTestId(BridgeViewSelectorsIDs.CONFIRM_BUTTON);
      expect(button.props.accessibilityState?.disabled).toBe(true);
      expect(button.props.accessibilityState?.busy).toBe(true);
    });

    it('is disabled when active quote is for a different token pair (stale quote during token change)', () => {
      // Regression: after flipping tokens or changing the destination token the
      // bridge controller keeps the previous quote in state until the first new
      // quote arrives. isActiveQuoteForCurrentTokenPair catches this mismatch.
      jest
        .mocked(useBridgeQuoteData as unknown as jest.Mock)
        .mockImplementation(() => ({
          ...mockUseBridgeQuoteData,
          activeQuote: mockQuoteWithMetadata,
          isLoading: true,
          isActiveQuoteForCurrentTokenPair: false,
        }));

      const { getByTestId } = renderWithProvider(
        <SwapsMarketOrderConfirmButton
          location={MetaMetricsSwapsEventSource.MainView}
          onGetNewQuote={mockOnGetNewQuote}
        />,
        {
          state: mockState,
        },
      );

      const button = getByTestId(BridgeViewSelectorsIDs.CONFIRM_BUTTON);
      expect(button.props.accessibilityState?.disabled).toBe(true);
    });

    it('does not show loading when source amount is empty', () => {
      jest
        .mocked(useBridgeQuoteData as unknown as jest.Mock)
        .mockImplementation(() => ({
          ...mockUseBridgeQuoteData,
          isLoading: false,
          activeQuote: null,
        }));

      const emptyAmountState = {
        ...mockState,
        bridge: {
          ...mockState.bridge,
          sourceAmount: undefined,
        },
      };

      const { getByText } = renderWithProvider(
        <SwapsMarketOrderConfirmButton
          location={MetaMetricsSwapsEventSource.MainView}
          onGetNewQuote={mockOnGetNewQuote}
        />,
        {
          state: emptyAmountState,
        },
      );

      // Label is visible (not in loading state) when no amount entered
      expect(getByText(strings('bridge.confirm_swap'))).toBeTruthy();
    });

    it.each(['0', '0.0', '0.00'])(
      'does not show loading when source amount is "%s"',
      (zeroAmount) => {
        jest
          .mocked(useBridgeQuoteData as unknown as jest.Mock)
          .mockImplementation(() => ({
            ...mockUseBridgeQuoteData,
            isLoading: false,
            activeQuote: null,
          }));

        const zeroAmountState = {
          ...mockState,
          bridge: {
            ...mockState.bridge,
            sourceAmount: zeroAmount,
          },
        };

        const { getByText } = renderWithProvider(
          <SwapsMarketOrderConfirmButton
            location={MetaMetricsSwapsEventSource.MainView}
            onGetNewQuote={mockOnGetNewQuote}
          />,
          {
            state: zeroAmountState,
          },
        );

        // Label is visible (not in loading state) for zero amounts
        expect(getByText(strings('bridge.confirm_swap'))).toBeTruthy();
      },
    );

    it('does not show loading when loading with active quote present', () => {
      jest
        .mocked(useBridgeQuoteData as unknown as jest.Mock)
        .mockImplementation(() => ({
          ...mockUseBridgeQuoteData,
          isLoading: true,
          activeQuote: mockActiveQuote,
        }));

      const { getByText, getByTestId } = renderWithProvider(
        <SwapsMarketOrderConfirmButton
          location={MetaMetricsSwapsEventSource.MainView}
          onGetNewQuote={mockOnGetNewQuote}
        />,
        {
          state: mockState,
        },
      );

      const button = getByTestId(BridgeViewSelectorsIDs.CONFIRM_BUTTON);
      // Not disabled because activeQuote exists
      expect(button.props.accessibilityState?.disabled).toBe(false);
      // Label is visible (no loading indicator)
      expect(getByText(strings('bridge.confirm_swap'))).toBeTruthy();
    });

    it('does not show loading when disabled due to insufficient balance', () => {
      jest.mocked(useIsInsufficientBalance).mockReturnValue(true);

      const { getByText, getByTestId } = renderWithProvider(
        <SwapsMarketOrderConfirmButton
          location={MetaMetricsSwapsEventSource.MainView}
          onGetNewQuote={mockOnGetNewQuote}
        />,
        {
          state: mockState,
        },
      );

      const button = getByTestId(BridgeViewSelectorsIDs.CONFIRM_BUTTON);
      // Button is disabled
      expect(button.props.accessibilityState?.disabled).toBe(true);
      // But not in loading state (isLoading=false, isSubmittingTx=false)
      // so the label is visible
      expect(getByText(strings('bridge.insufficient_funds'))).toBeTruthy();
    });

    it('does not show loading when disabled due to insufficientNativeReserveError', () => {
      jest.mocked(useInsufficientNativeReserveError).mockReturnValue({
        minimumNativeBalanceToBeKeptInAccount: '10',
        maxSwappableNativeBalance: '40',
      });

      const { getByText, getByTestId } = renderWithProvider(
        <SwapsMarketOrderConfirmButton
          location={MetaMetricsSwapsEventSource.MainView}
          onGetNewQuote={mockOnGetNewQuote}
        />,
        {
          state: mockState,
        },
      );

      const button = getByTestId(BridgeViewSelectorsIDs.CONFIRM_BUTTON);
      // Button is disabled
      expect(button.props.accessibilityState?.disabled).toBe(true);
      // But not in loading state (isLoading=false, isSubmittingTx=false)
      // so the label is visible
      expect(getByText(strings('bridge.insufficient_funds'))).toBeTruthy();
    });

    it('does not show loading when disabled due to insufficient gas', () => {
      jest.mocked(useHasSufficientGas).mockReturnValue(false);

      const { getByText, getByTestId } = renderWithProvider(
        <SwapsMarketOrderConfirmButton
          location={MetaMetricsSwapsEventSource.MainView}
          onGetNewQuote={mockOnGetNewQuote}
        />,
        {
          state: mockState,
        },
      );

      const button = getByTestId(BridgeViewSelectorsIDs.CONFIRM_BUTTON);
      expect(button.props.accessibilityState?.disabled).toBe(true);
      // Label visible because not loading/submitting
      expect(getByText(strings('bridge.insufficient_gas'))).toBeTruthy();
    });

    it('does not show loading when disabled due to unavailable BTC network fee', () => {
      jest
        .mocked(useBridgeQuoteData as unknown as jest.Mock)
        .mockImplementation(() => ({
          ...mockUseBridgeQuoteData,
          activeQuote: mockBtcQuoteWithUnavailableNetworkFee,
        }));

      const { getByText, getByTestId } = renderWithProvider(
        <SwapsMarketOrderConfirmButton
          location={MetaMetricsSwapsEventSource.MainView}
          onGetNewQuote={mockOnGetNewQuote}
        />,
        {
          state: mockState,
        },
      );

      const button = getByTestId(BridgeViewSelectorsIDs.CONFIRM_BUTTON);
      expect(button.props.accessibilityState?.disabled).toBe(true);
      expect(button.props.accessibilityState?.busy).not.toBe(true);
      expect(getByText(strings('bridge.insufficient_funds'))).toBeTruthy();
    });
  });

  describe('Stale Quote (isQuoteStale)', () => {
    it('shows loading when amount changes to non-zero and quote is stale', () => {
      // First render with sourceAmount='1.0' — settledAmountRef latches to '1.0'
      const { getByTestId, store } = renderWithProvider(
        <SwapsMarketOrderConfirmButton
          location={MetaMetricsSwapsEventSource.MainView}
          onGetNewQuote={mockOnGetNewQuote}
        />,
        {
          state: mockState,
        },
      );

      // Change sourceAmount via Redux so the component re-renders with a
      // different amount while the settled ref still points to '1.0'
      act(() => {
        store.dispatch(setSourceAmount('2.0'));
      });

      const button = getByTestId(BridgeViewSelectorsIDs.CONFIRM_BUTTON);
      expect(button.props.accessibilityState?.disabled).toBe(true);
      expect(button.props.accessibilityState?.busy).toBe(true);
    });

    it('disables button without loading when amount changes to zero and quote is stale', () => {
      // First render with sourceAmount='1.0' — settledAmountRef latches to '1.0'
      const { getByText, getByTestId, store } = renderWithProvider(
        <SwapsMarketOrderConfirmButton
          location={MetaMetricsSwapsEventSource.MainView}
          onGetNewQuote={mockOnGetNewQuote}
        />,
        {
          state: mockState,
        },
      );

      // Change to a zero-ish amount — stale (different from settled '1.0') but
      // hasNonZeroSourceAmount is false, so isPendingQuoteRefresh is false.
      // The button disables without entering the loading state.
      act(() => {
        store.dispatch(setSourceAmount('0.000'));
      });

      const button = getByTestId(BridgeViewSelectorsIDs.CONFIRM_BUTTON);
      expect(button.props.accessibilityState?.disabled).toBe(true);
      // Label visible (not loading) — shows default "Confirm swap"
      expect(getByText(strings('bridge.confirm_swap'))).toBeTruthy();
    });

    it('is not stale when amount matches the quote', () => {
      // sourceAmount='1.0' matches the mock quote's srcTokenAmount
      const { getByText, getByTestId } = renderWithProvider(
        <SwapsMarketOrderConfirmButton
          location={MetaMetricsSwapsEventSource.MainView}
          onGetNewQuote={mockOnGetNewQuote}
        />,
        {
          state: mockState,
        },
      );

      const button = getByTestId(BridgeViewSelectorsIDs.CONFIRM_BUTTON);
      expect(button.props.accessibilityState?.disabled).toBe(false);
      expect(getByText(strings('bridge.confirm_swap'))).toBeTruthy();
    });

    it('shows loading when user slippage changes before quote refresh starts', () => {
      const { getByTestId, store } = renderWithProvider(
        <SwapsMarketOrderConfirmButton
          location={MetaMetricsSwapsEventSource.MainView}
          onGetNewQuote={mockOnGetNewQuote}
        />,
        {
          state: mockState,
        },
      );

      act(() => {
        store.dispatch(setSlippageUserOverride('3.5'));
      });

      const button = getByTestId(BridgeViewSelectorsIDs.CONFIRM_BUTTON);
      expect(button.props.accessibilityState?.disabled).toBe(true);
      expect(button.props.accessibilityState?.busy).toBe(true);
    });

    it('enables confirmation after the custom-slippage quote settles', () => {
      const initialSlippageQuote = {
        ...mockActiveQuote,
        quote: {
          ...mockActiveQuote.quote,
          slippage: 2,
        },
      };
      const customSlippageQuote = {
        ...mockActiveQuote,
        quote: {
          ...mockActiveQuote.quote,
          slippage: 3.5,
        },
      };
      let quoteData = {
        ...mockUseBridgeQuoteData,
        activeQuote: initialSlippageQuote,
        isLoading: false,
      };
      jest
        .mocked(useBridgeQuoteData as unknown as jest.Mock)
        .mockImplementation(() => quoteData);
      const state = {
        ...mockState,
        bridge: {
          ...mockState.bridge,
          slippage: '2',
          isSlippageUserOverride: true,
        },
      };
      const { getByTestId, rerender, store } = renderWithProvider(
        <SwapsMarketOrderConfirmButton
          location={MetaMetricsSwapsEventSource.MainView}
          onGetNewQuote={mockOnGetNewQuote}
        />,
        { state },
      );
      act(() => {
        store.dispatch(setSlippageUserOverride('3.5'));
      });
      quoteData = {
        ...quoteData,
        isLoading: true,
      };
      rerender(
        <SwapsMarketOrderConfirmButton
          location={MetaMetricsSwapsEventSource.MainView}
          onGetNewQuote={mockOnGetNewQuote}
        />,
      );
      quoteData = {
        ...quoteData,
        activeQuote: customSlippageQuote,
        isLoading: false,
      };

      rerender(
        <SwapsMarketOrderConfirmButton
          location={MetaMetricsSwapsEventSource.MainView}
          onGetNewQuote={mockOnGetNewQuote}
        />,
      );

      expect(
        getByTestId(BridgeViewSelectorsIDs.CONFIRM_BUTTON).props
          .accessibilityState?.disabled,
      ).toBe(false);
    });

    it('keeps confirmation enabled when the backend hydrates slippage', () => {
      const { getByTestId, store } = renderWithProvider(
        <SwapsMarketOrderConfirmButton
          location={MetaMetricsSwapsEventSource.MainView}
          onGetNewQuote={mockOnGetNewQuote}
        />,
        {
          state: mockState,
        },
      );

      act(() => {
        store.dispatch(setSlippage('0.5'));
      });

      expect(
        getByTestId(BridgeViewSelectorsIDs.CONFIRM_BUTTON).props
          .accessibilityState?.disabled,
      ).toBe(false);
    });
  });

  describe('Quote Expired (needsNewQuote)', () => {
    it('displays "Get new quote" label when quote is expired', () => {
      jest
        .mocked(useBridgeQuoteData as unknown as jest.Mock)
        .mockImplementation(() => ({
          ...mockUseBridgeQuoteData,
          needsNewQuote: true,
          isLoading: false,
        }));

      const { getByText } = renderWithProvider(
        <SwapsMarketOrderConfirmButton
          location={MetaMetricsSwapsEventSource.MainView}
          onGetNewQuote={mockOnGetNewQuote}
        />,
        {
          state: mockState,
        },
      );

      expect(
        getByText(strings('quote_expired_modal.get_new_quote')),
      ).toBeTruthy();
    });

    it('keeps "Get new quote" enabled when BTC network fee is unavailable', () => {
      jest
        .mocked(useBridgeQuoteData as unknown as jest.Mock)
        .mockImplementation(() => ({
          ...mockUseBridgeQuoteData,
          activeQuote: mockBtcQuoteWithUnavailableNetworkFee,
          needsNewQuote: true,
          isLoading: false,
        }));

      const { getByText, getByTestId } = renderWithProvider(
        <SwapsMarketOrderConfirmButton
          location={MetaMetricsSwapsEventSource.MainView}
          onGetNewQuote={mockOnGetNewQuote}
        />,
        {
          state: mockState,
        },
      );

      const button = getByTestId(BridgeViewSelectorsIDs.CONFIRM_BUTTON);
      expect(button.props.accessibilityState?.disabled).toBe(false);
      expect(
        getByText(strings('quote_expired_modal.get_new_quote')),
      ).toBeTruthy();
    });

    it('button is not disabled when quote is expired', () => {
      jest
        .mocked(useBridgeQuoteData as unknown as jest.Mock)
        .mockImplementation(() => ({
          ...mockUseBridgeQuoteData,
          needsNewQuote: true,
          isLoading: false,
        }));

      const { getByTestId } = renderWithProvider(
        <SwapsMarketOrderConfirmButton
          location={MetaMetricsSwapsEventSource.MainView}
          onGetNewQuote={mockOnGetNewQuote}
        />,
        {
          state: mockState,
        },
      );

      const button = getByTestId(BridgeViewSelectorsIDs.CONFIRM_BUTTON);
      expect(button.props.accessibilityState?.disabled).toBe(false);
    });

    it('calls onGetNewQuote when expired quote button is pressed', async () => {
      jest
        .mocked(useBridgeQuoteData as unknown as jest.Mock)
        .mockImplementation(() => ({
          ...mockUseBridgeQuoteData,
          needsNewQuote: true,
          isLoading: false,
        }));

      const { getByTestId } = renderWithProvider(
        <SwapsMarketOrderConfirmButton
          location={MetaMetricsSwapsEventSource.MainView}
          onGetNewQuote={mockOnGetNewQuote}
        />,
        {
          state: mockState,
        },
      );

      const button = getByTestId(BridgeViewSelectorsIDs.CONFIRM_BUTTON);
      await act(async () => {
        fireEvent.press(button);
      });

      expect(mockOnGetNewQuote).toHaveBeenCalledTimes(1);
      // Should NOT call submitBridgeTx
      expect(mockSubmitBridgeTx).not.toHaveBeenCalled();
    });

    it('shows "Get new quote" when expired and loading with no active quote (escape hatch)', () => {
      jest
        .mocked(useBridgeQuoteData as unknown as jest.Mock)
        .mockImplementation(() => ({
          ...mockUseBridgeQuoteData,
          needsNewQuote: true,
          isLoading: true,
          activeQuote: null,
        }));

      const { getByText, getByTestId } = renderWithProvider(
        <SwapsMarketOrderConfirmButton
          location={MetaMetricsSwapsEventSource.MainView}
          onGetNewQuote={mockOnGetNewQuote}
        />,
        {
          state: mockState,
        },
      );

      // needsNewQuote is true because the hook computed it from isExpired=true with no activeQuote
      expect(
        getByText(strings('quote_expired_modal.get_new_quote')),
      ).toBeTruthy();
      // Button is not disabled — user can press "Get new quote"
      const button = getByTestId(BridgeViewSelectorsIDs.CONFIRM_BUTTON);
      expect(button.props.accessibilityState?.disabled).toBe(false);
    });

    it('does not show "Get new quote" when expired and loading with active quote', () => {
      jest
        .mocked(useBridgeQuoteData as unknown as jest.Mock)
        .mockImplementation(() => ({
          ...mockUseBridgeQuoteData,
          needsNewQuote: false,
          isLoading: true,
          activeQuote: mockActiveQuote,
        }));

      const { queryByText } = renderWithProvider(
        <SwapsMarketOrderConfirmButton
          location={MetaMetricsSwapsEventSource.MainView}
          onGetNewQuote={mockOnGetNewQuote}
        />,
        {
          state: mockState,
        },
      );

      // needsNewQuote is false because hook suppresses it when activeQuote exists and isLoading is true
      expect(
        queryByText(strings('quote_expired_modal.get_new_quote')),
      ).toBeNull();
    });

    it('does not show "Get new quote" when expired but submitting', () => {
      jest
        .mocked(useBridgeQuoteData as unknown as jest.Mock)
        .mockImplementation(() => ({
          ...mockUseBridgeQuoteData,
          needsNewQuote: false,
          isLoading: false,
        }));

      const submittingState = {
        ...mockState,
        bridge: {
          ...mockState.bridge,
          isSubmittingTx: true,
        },
      };

      const { queryByText } = renderWithProvider(
        <SwapsMarketOrderConfirmButton
          location={MetaMetricsSwapsEventSource.MainView}
          onGetNewQuote={mockOnGetNewQuote}
        />,
        {
          state: submittingState,
        },
      );

      // needsNewQuote is false because the hook suppresses it when isSubmittingTx is true
      expect(
        queryByText(strings('quote_expired_modal.get_new_quote')),
      ).toBeNull();
    });
  });

  describe('handleContinue', () => {
    it('submits transaction and opens the post-trade bottom sheet', async () => {
      const { getByTestId } = renderWithProvider(
        <SwapsMarketOrderConfirmButton
          location={MetaMetricsSwapsEventSource.MainView}
          onGetNewQuote={mockOnGetNewQuote}
        />,
        {
          state: mockState,
        },
      );

      const continueButton = getByTestId(BridgeViewSelectorsIDs.CONFIRM_BUTTON);
      await act(async () => {
        fireEvent.press(continueButton);
      });

      await act(async () => {
        await waitFor(() => {
          expect(mockSubmitBridgeTx).toHaveBeenCalledWith({
            quoteResponse: mockActiveQuote,
            location: 'Main View',
          });
          expect(mockNavigate).toHaveBeenCalledWith(
            Routes.BRIDGE.MODALS.ROOT,
            expect.objectContaining({
              screen: Routes.BRIDGE.MODALS.POST_TRADE_MODAL,
            }),
          );
        });
      });
    });

    it('submits transaction for Solana swap', async () => {
      // For Solana (9 decimals), sourceAmount='1.0' → atomic '1000000000'
      const solanaActiveQuote = {
        ...mockQuoteWithMetadata,
        quote: {
          ...mockQuoteWithMetadata.quote,
          srcTokenAmount: '1000000000',
        },
      };

      jest
        .mocked(useBridgeQuoteData as unknown as jest.Mock)
        .mockImplementation(() => ({
          ...mockUseBridgeQuoteData,
          activeQuote: solanaActiveQuote,
        }));

      const solanaState = {
        ...mockState,
        bridge: {
          ...mockState.bridge,
          sourceAmount: '1.0',
          sourceToken: {
            address: 'So11111111111111111111111111111111111111112',
            chainId: SolScope.Mainnet,
            decimals: 9,
            image: '',
            name: 'Solana',
            symbol: 'SOL',
          },
        },
      };

      const { getByTestId } = renderWithProvider(
        <SwapsMarketOrderConfirmButton
          location={MetaMetricsSwapsEventSource.MainView}
          onGetNewQuote={mockOnGetNewQuote}
        />,
        {
          state: solanaState,
        },
      );

      const continueButton = getByTestId(BridgeViewSelectorsIDs.CONFIRM_BUTTON);
      await act(async () => {
        fireEvent.press(continueButton);
      });

      await act(async () => {
        await waitFor(() => {
          expect(mockSubmitBridgeTx).toHaveBeenCalledWith({
            quoteResponse: solanaActiveQuote,
            location: 'Main View',
          });
        });
      });
    });

    it('handles errors gracefully during submission', async () => {
      const consoleSpy = jest.spyOn(console, 'error').mockImplementation();
      mockSubmitBridgeTx.mockRejectedValue(new Error('Network error'));

      const { getByTestId } = renderWithProvider(
        <SwapsMarketOrderConfirmButton
          location={MetaMetricsSwapsEventSource.MainView}
          onGetNewQuote={mockOnGetNewQuote}
        />,
        {
          state: mockState,
        },
      );

      const continueButton = getByTestId(BridgeViewSelectorsIDs.CONFIRM_BUTTON);
      await act(async () => {
        fireEvent.press(continueButton);
      });

      await act(async () => {
        await waitFor(() => {
          expect(consoleSpy).toHaveBeenCalledWith(
            'Error submitting bridge tx',
            expect.any(Error),
          );
          expect(mockNavigate).toHaveBeenCalledWith(
            Routes.BRIDGE.MODALS.ROOT,
            expect.objectContaining({
              screen: Routes.BRIDGE.MODALS.POST_TRADE_MODAL,
            }),
          );
        });
      });
    });

    it('does not submit when activeQuote is null', async () => {
      jest
        .mocked(useBridgeQuoteData as unknown as jest.Mock)
        .mockImplementation(() => ({
          ...mockUseBridgeQuoteData,
          activeQuote: null,
          isLoading: false,
        }));

      const { getByTestId } = renderWithProvider(
        <SwapsMarketOrderConfirmButton
          location={MetaMetricsSwapsEventSource.MainView}
          onGetNewQuote={mockOnGetNewQuote}
        />,
        {
          state: mockState,
        },
      );

      const continueButton = getByTestId(BridgeViewSelectorsIDs.CONFIRM_BUTTON);
      await act(async () => {
        fireEvent.press(continueButton);
      });

      expect(mockSubmitBridgeTx).not.toHaveBeenCalled();
    });

    it('does not submit when walletAddress is missing', async () => {
      jest.mocked(selectSourceWalletAddress).mockReturnValue(undefined);

      const { getByTestId } = renderWithProvider(
        <SwapsMarketOrderConfirmButton
          location={MetaMetricsSwapsEventSource.MainView}
          onGetNewQuote={mockOnGetNewQuote}
        />,
        {
          state: mockState,
        },
      );

      // Button should be disabled when walletAddress is missing
      const continueButton = getByTestId(BridgeViewSelectorsIDs.CONFIRM_BUTTON);
      expect(continueButton.props.accessibilityState?.disabled).toBe(true);

      // Verify submitBridgeTx is not called since button is disabled
      expect(mockSubmitBridgeTx).not.toHaveBeenCalled();
    });
  });

  describe('handleContinue — token warning routing', () => {
    const mockWarningFeatures = [
      {
        featureId: 'low_locked_liquidity',
        type: SecurityDataType.Warning,
        description: 'Low locked liquidity',
      },
    ];

    const mockMaliciousFeatures = [
      {
        featureId: 'honeypot',
        type: SecurityDataType.Malicious,
        description: 'Honeypot risk',
      },
    ];

    const stateWithWarning = (
      type: SecurityDataType = SecurityDataType.Warning,
      features = mockWarningFeatures,
    ): DeepPartial<RootState> => ({
      ...mockState,
      bridge: {
        ...mockState.bridge,
        destToken: {
          address: '0x000000000000000000000000000000000000dEaD',
          chainId: '0x1' as Hex,
          decimals: 18,
          image: '',
          name: 'Suspicious Token',
          symbol: 'SQUID',
          securityData: {
            type,
            metadata: { features },
          },
        },
      },
    });

    it('navigates to TokenWarningModal when a token warning is present', async () => {
      const { getByTestId } = renderWithProvider(
        <SwapsMarketOrderConfirmButton
          location={MetaMetricsSwapsEventSource.MainView}
          onGetNewQuote={mockOnGetNewQuote}
        />,
        { state: stateWithWarning() },
      );

      await act(async () => {
        fireEvent.press(getByTestId(BridgeViewSelectorsIDs.CONFIRM_BUTTON));
      });

      expect(mockNavigate).toHaveBeenCalledWith(Routes.BRIDGE.MODALS.ROOT, {
        screen: Routes.BRIDGE.MODALS.TOKEN_WARNING_MODAL,
        params: {
          warningType: SecurityDataType.Warning,
          features: mockWarningFeatures,
          mode: TokenWarningModalMode.Execution,
          location: MetaMetricsSwapsEventSource.MainView,
        },
      });
    });

    it('forwards transactionActiveAbTests to TokenWarningModal', async () => {
      const abTests = [
        {
          key: 'testAbFlag',
          value: 'treatment',
          key_value_pair: 'testAbFlag=treatment',
        },
      ];
      const { getByTestId } = renderWithProvider(
        <SwapsMarketOrderConfirmButton
          location={MetaMetricsSwapsEventSource.MainView}
          onGetNewQuote={mockOnGetNewQuote}
          transactionActiveAbTests={abTests}
        />,
        { state: stateWithWarning() },
      );

      await act(async () => {
        fireEvent.press(getByTestId(BridgeViewSelectorsIDs.CONFIRM_BUTTON));
      });

      expect(mockNavigate).toHaveBeenCalledWith(Routes.BRIDGE.MODALS.ROOT, {
        screen: Routes.BRIDGE.MODALS.TOKEN_WARNING_MODAL,
        params: expect.objectContaining({ transactionActiveAbTests: abTests }),
      });
    });

    it('does not submit the transaction when a token warning is present', async () => {
      const { getByTestId } = renderWithProvider(
        <SwapsMarketOrderConfirmButton
          location={MetaMetricsSwapsEventSource.MainView}
          onGetNewQuote={mockOnGetNewQuote}
        />,
        { state: stateWithWarning() },
      );

      await act(async () => {
        fireEvent.press(getByTestId(BridgeViewSelectorsIDs.CONFIRM_BUTTON));
      });

      expect(mockSubmitBridgeTx).not.toHaveBeenCalled();
    });

    it('passes Malicious type through to TokenWarningModal params', async () => {
      const { getByTestId } = renderWithProvider(
        <SwapsMarketOrderConfirmButton
          location={MetaMetricsSwapsEventSource.MainView}
          onGetNewQuote={mockOnGetNewQuote}
        />,
        {
          state: stateWithWarning(
            SecurityDataType.Malicious,
            mockMaliciousFeatures,
          ),
        },
      );

      await act(async () => {
        fireEvent.press(getByTestId(BridgeViewSelectorsIDs.CONFIRM_BUTTON));
      });

      expect(mockNavigate).toHaveBeenCalledWith(Routes.BRIDGE.MODALS.ROOT, {
        screen: Routes.BRIDGE.MODALS.TOKEN_WARNING_MODAL,
        params: expect.objectContaining({
          warningType: SecurityDataType.Malicious,
          features: mockMaliciousFeatures,
          mode: TokenWarningModalMode.Execution,
        }),
      });
    });

    it('passes an empty features array when securityData has no metadata', async () => {
      const stateWithEmptyFeatures: DeepPartial<RootState> = {
        ...mockState,
        bridge: {
          ...mockState.bridge,
          destToken: {
            address: '0x000000000000000000000000000000000000dEaD',
            chainId: '0x1' as Hex,
            decimals: 18,
            image: '',
            name: 'Suspicious Token',
            symbol: 'SQUID',
            securityData: { type: SecurityDataType.Warning },
          },
        },
      };

      const { getByTestId } = renderWithProvider(
        <SwapsMarketOrderConfirmButton
          location={MetaMetricsSwapsEventSource.MainView}
          onGetNewQuote={mockOnGetNewQuote}
        />,
        { state: stateWithEmptyFeatures },
      );

      await act(async () => {
        fireEvent.press(getByTestId(BridgeViewSelectorsIDs.CONFIRM_BUTTON));
      });

      expect(mockNavigate).toHaveBeenCalledWith(Routes.BRIDGE.MODALS.ROOT, {
        screen: Routes.BRIDGE.MODALS.TOKEN_WARNING_MODAL,
        params: expect.objectContaining({
          warningType: SecurityDataType.Warning,
          features: [],
        }),
      });
    });

    it('bypasses price impact check when token warning is present', async () => {
      jest
        .mocked(useBridgeQuoteData as unknown as jest.Mock)
        .mockImplementation(() => ({
          ...mockUseBridgeQuoteData,
          activeQuote: {
            ...mockActiveQuote,
            quote: {
              ...mockActiveQuote.quote,
              priceData: { priceImpact: { amount: '0.90' } }, // well above danger threshold
            },
          },
        }));

      const { getByTestId } = renderWithProvider(
        <SwapsMarketOrderConfirmButton
          location={MetaMetricsSwapsEventSource.MainView}
          onGetNewQuote={mockOnGetNewQuote}
        />,
        { state: stateWithWarning() },
      );

      await act(async () => {
        fireEvent.press(getByTestId(BridgeViewSelectorsIDs.CONFIRM_BUTTON));
      });

      expect(mockNavigate).toHaveBeenCalledWith(Routes.BRIDGE.MODALS.ROOT, {
        screen: Routes.BRIDGE.MODALS.TOKEN_WARNING_MODAL,
        params: expect.anything(),
      });
      expect(mockNavigate).not.toHaveBeenCalledWith(Routes.BRIDGE.MODALS.ROOT, {
        screen: Routes.BRIDGE.MODALS.PRICE_IMPACT_MODAL,
        params: expect.anything(),
      });
    });

    it('shows the token warning modal before the missing price modal when both warnings are present', async () => {
      jest
        .mocked(useBridgeQuoteData as unknown as jest.Mock)
        .mockImplementation(() => ({
          ...mockUseBridgeQuoteData,
          activeQuote: {
            ...mockActiveQuote,
            quote: {
              ...mockActiveQuote.quote,
              priceData: undefined,
            },
          },
        }));

      const { getByTestId } = renderWithProvider(
        <SwapsMarketOrderConfirmButton
          location={MetaMetricsSwapsEventSource.MainView}
          onGetNewQuote={mockOnGetNewQuote}
        />,
        { state: stateWithWarning() },
      );

      await act(async () => {
        fireEvent.press(getByTestId(BridgeViewSelectorsIDs.CONFIRM_BUTTON));
      });

      expect(mockNavigate).toHaveBeenCalledWith(Routes.BRIDGE.MODALS.ROOT, {
        screen: Routes.BRIDGE.MODALS.TOKEN_WARNING_MODAL,
        params: expect.anything(),
      });
      expect(mockNavigate).not.toHaveBeenCalledWith(Routes.BRIDGE.MODALS.ROOT, {
        screen: Routes.BRIDGE.MODALS.MISSING_PRICE_MODAL,
        params: expect.anything(),
      });
    });

    it('proceeds to normal flow when no token warning is present', async () => {
      const { getByTestId } = renderWithProvider(
        <SwapsMarketOrderConfirmButton
          location={MetaMetricsSwapsEventSource.MainView}
          onGetNewQuote={mockOnGetNewQuote}
        />,
        { state: mockState }, // no destToken securityData
      );

      await act(async () => {
        fireEvent.press(getByTestId(BridgeViewSelectorsIDs.CONFIRM_BUTTON));
      });

      expect(mockNavigate).not.toHaveBeenCalledWith(Routes.BRIDGE.MODALS.ROOT, {
        screen: Routes.BRIDGE.MODALS.TOKEN_WARNING_MODAL,
        params: expect.anything(),
      });
      await waitFor(() => {
        expect(mockSubmitBridgeTx).toHaveBeenCalledTimes(1);
      });
    });
  });

  describe('handleContinue — missing price routing', () => {
    it('navigates to MissingPriceModal when price data is unavailable', async () => {
      jest
        .mocked(useBridgeQuoteData as unknown as jest.Mock)
        .mockImplementation(() => ({
          ...mockUseBridgeQuoteData,
          activeQuote: {
            ...mockActiveQuote,
            quote: {
              ...mockActiveQuote.quote,
              priceData: undefined,
            },
          },
        }));

      const { getByTestId } = renderWithProvider(
        <SwapsMarketOrderConfirmButton
          location={MetaMetricsSwapsEventSource.MainView}
          onGetNewQuote={mockOnGetNewQuote}
        />,
        { state: mockState },
      );

      await act(async () => {
        fireEvent.press(getByTestId(BridgeViewSelectorsIDs.CONFIRM_BUTTON));
      });

      expect(mockNavigate).toHaveBeenCalledWith(Routes.BRIDGE.MODALS.ROOT, {
        screen: Routes.BRIDGE.MODALS.MISSING_PRICE_MODAL,
        params: {
          location: MetaMetricsSwapsEventSource.MainView,
        },
      });
    });

    it('forwards transactionActiveAbTests to MissingPriceModal', async () => {
      const abTests = [
        {
          key: 'testAbFlag',
          value: 'treatment',
          key_value_pair: 'testAbFlag=treatment',
        },
      ];
      jest
        .mocked(useBridgeQuoteData as unknown as jest.Mock)
        .mockImplementation(() => ({
          ...mockUseBridgeQuoteData,
          activeQuote: {
            ...mockActiveQuote,
            quote: {
              ...mockActiveQuote.quote,
              priceData: undefined,
            },
          },
        }));

      const { getByTestId } = renderWithProvider(
        <SwapsMarketOrderConfirmButton
          location={MetaMetricsSwapsEventSource.MainView}
          onGetNewQuote={mockOnGetNewQuote}
          transactionActiveAbTests={abTests}
        />,
        { state: mockState },
      );

      await act(async () => {
        fireEvent.press(getByTestId(BridgeViewSelectorsIDs.CONFIRM_BUTTON));
      });

      expect(mockNavigate).toHaveBeenCalledWith(Routes.BRIDGE.MODALS.ROOT, {
        screen: Routes.BRIDGE.MODALS.MISSING_PRICE_MODAL,
        params: {
          location: MetaMetricsSwapsEventSource.MainView,
          transactionActiveAbTests: abTests,
        },
      });
    });

    it('does not submit the transaction when navigating to MissingPriceModal', async () => {
      jest
        .mocked(useBridgeQuoteData as unknown as jest.Mock)
        .mockImplementation(() => ({
          ...mockUseBridgeQuoteData,
          activeQuote: {
            ...mockActiveQuote,
            quote: {
              ...mockActiveQuote.quote,
              priceData: undefined,
            },
          },
        }));

      const { getByTestId } = renderWithProvider(
        <SwapsMarketOrderConfirmButton
          location={MetaMetricsSwapsEventSource.MainView}
          onGetNewQuote={mockOnGetNewQuote}
        />,
        { state: mockState },
      );

      await act(async () => {
        fireEvent.press(getByTestId(BridgeViewSelectorsIDs.CONFIRM_BUTTON));
      });

      expect(mockSubmitBridgeTx).not.toHaveBeenCalled();
    });
  });

  describe('handleContinue — price impact routing', () => {
    it('navigates to PriceImpactModal when priceImpact exceeds the error threshold', async () => {
      jest
        .mocked(useBridgeQuoteData as unknown as jest.Mock)
        .mockImplementation(() => ({
          ...mockUseBridgeQuoteData,
          activeQuote: {
            ...mockActiveQuote,
            quote: {
              ...mockActiveQuote.quote,
              priceData: { priceImpact: { amount: '0.30' } }, // 0.30 > danger threshold 0.25
            },
          },
          formattedQuoteData: {
            ...mockUseBridgeQuoteData.formattedQuoteData,
            priceImpact: '30%',
          },
          shouldShowPriceImpactError: true,
        }));

      const { getByTestId } = renderWithProvider(
        <SwapsMarketOrderConfirmButton
          location={MetaMetricsSwapsEventSource.MainView}
          onGetNewQuote={mockOnGetNewQuote}
        />,
        { state: mockState },
      );

      await act(async () => {
        fireEvent.press(getByTestId(BridgeViewSelectorsIDs.CONFIRM_BUTTON));
      });

      expect(mockNavigate).toHaveBeenCalledWith(Routes.BRIDGE.MODALS.ROOT, {
        screen: Routes.BRIDGE.MODALS.PRICE_IMPACT_MODAL,
        params: {
          type: PriceImpactModalType.Execution,
          location: MetaMetricsSwapsEventSource.MainView,
        },
      });
    });

    it('forwards transactionActiveAbTests to PriceImpactModal', async () => {
      const abTests = [
        {
          key: 'testAbFlag',
          value: 'treatment',
          key_value_pair: 'testAbFlag=treatment',
        },
      ];
      jest
        .mocked(useBridgeQuoteData as unknown as jest.Mock)
        .mockImplementation(() => ({
          ...mockUseBridgeQuoteData,
          activeQuote: {
            ...mockActiveQuote,
            quote: {
              ...mockActiveQuote.quote,
              priceData: { priceImpact: { amount: '0.30' } },
            },
          },
          shouldShowPriceImpactError: true,
        }));

      const { getByTestId } = renderWithProvider(
        <SwapsMarketOrderConfirmButton
          location={MetaMetricsSwapsEventSource.MainView}
          onGetNewQuote={mockOnGetNewQuote}
          transactionActiveAbTests={abTests}
        />,
        { state: mockState },
      );

      await act(async () => {
        fireEvent.press(getByTestId(BridgeViewSelectorsIDs.CONFIRM_BUTTON));
      });

      expect(mockNavigate).toHaveBeenCalledWith(Routes.BRIDGE.MODALS.ROOT, {
        screen: Routes.BRIDGE.MODALS.PRICE_IMPACT_MODAL,
        params: {
          type: PriceImpactModalType.Execution,
          location: MetaMetricsSwapsEventSource.MainView,
          transactionActiveAbTests: abTests,
        },
      });
    });

    it('does not submit the transaction when navigating to PriceImpactModal', async () => {
      jest
        .mocked(useBridgeQuoteData as unknown as jest.Mock)
        .mockImplementation(() => ({
          ...mockUseBridgeQuoteData,
          activeQuote: {
            ...mockActiveQuote,
            quote: {
              ...mockActiveQuote.quote,
              priceData: { priceImpact: { amount: '0.30' } }, // 0.30 > danger threshold 0.25
            },
          },
          formattedQuoteData: {
            ...mockUseBridgeQuoteData.formattedQuoteData,
            priceImpact: '30%',
          },
          shouldShowPriceImpactError: true,
        }));

      const { getByTestId } = renderWithProvider(
        <SwapsMarketOrderConfirmButton
          location={MetaMetricsSwapsEventSource.MainView}
          onGetNewQuote={mockOnGetNewQuote}
        />,
        { state: mockState },
      );

      await act(async () => {
        fireEvent.press(getByTestId(BridgeViewSelectorsIDs.CONFIRM_BUTTON));
      });

      expect(mockSubmitBridgeTx).not.toHaveBeenCalled();
    });

    it('navigates to PriceImpactModal when priceImpact is exactly at the threshold', async () => {
      // 0.25 >= 0.25, so the modal IS shown and the transaction is not submitted
      jest
        .mocked(useBridgeQuoteData as unknown as jest.Mock)
        .mockImplementation(() => ({
          ...mockUseBridgeQuoteData,
          activeQuote: {
            ...mockActiveQuote,
            quote: {
              ...mockActiveQuote.quote,
              priceData: { priceImpact: { amount: '0.25' } }, // exactly at the danger threshold 0.25
            },
          },
          formattedQuoteData: {
            ...mockUseBridgeQuoteData.formattedQuoteData,
            priceImpact: '25%',
          },
          shouldShowPriceImpactError: true,
        }));

      const { getByTestId } = renderWithProvider(
        <SwapsMarketOrderConfirmButton
          location={MetaMetricsSwapsEventSource.MainView}
          onGetNewQuote={mockOnGetNewQuote}
        />,
        { state: mockState },
      );

      await act(async () => {
        fireEvent.press(getByTestId(BridgeViewSelectorsIDs.CONFIRM_BUTTON));
      });

      expect(mockNavigate).toHaveBeenCalledWith(Routes.BRIDGE.MODALS.ROOT, {
        screen: Routes.BRIDGE.MODALS.PRICE_IMPACT_MODAL,
        params: {
          type: PriceImpactModalType.Execution,
          location: MetaMetricsSwapsEventSource.MainView,
        },
      });
      expect(mockSubmitBridgeTx).not.toHaveBeenCalled();
    });

    it('submits the transaction when priceImpact is below the threshold', async () => {
      jest
        .mocked(useBridgeQuoteData as unknown as jest.Mock)
        .mockImplementation(() => ({
          ...mockUseBridgeQuoteData,
          activeQuote: {
            ...mockActiveQuote,
            quote: {
              ...mockActiveQuote.quote,
              priceData: { priceImpact: { amount: '0.10' } }, // 0.10 < danger threshold 0.25
            },
          },
          formattedQuoteData: {
            ...mockUseBridgeQuoteData.formattedQuoteData,
            priceImpact: '10%',
          },
        }));

      const { getByTestId } = renderWithProvider(
        <SwapsMarketOrderConfirmButton
          location={MetaMetricsSwapsEventSource.MainView}
          onGetNewQuote={mockOnGetNewQuote}
        />,
        { state: mockState },
      );

      await act(async () => {
        fireEvent.press(getByTestId(BridgeViewSelectorsIDs.CONFIRM_BUTTON));
      });

      await waitFor(() => {
        expect(mockSubmitBridgeTx).toHaveBeenCalledTimes(1);
      });
    });

    it('navigates to MissingPriceModal when priceImpact is undefined', async () => {
      jest
        .mocked(useBridgeQuoteData as unknown as jest.Mock)
        .mockImplementation(() => ({
          ...mockUseBridgeQuoteData,
          activeQuote: {
            ...mockActiveQuote,
            quote: {
              ...mockActiveQuote.quote,
              priceData: { priceImpact: { amount: undefined } },
            },
          },
          formattedQuoteData: {
            ...mockUseBridgeQuoteData.formattedQuoteData,
            priceImpact: undefined,
          },
        }));

      const { getByTestId } = renderWithProvider(
        <SwapsMarketOrderConfirmButton
          location={MetaMetricsSwapsEventSource.MainView}
          onGetNewQuote={mockOnGetNewQuote}
        />,
        { state: mockState },
      );

      await act(async () => {
        fireEvent.press(getByTestId(BridgeViewSelectorsIDs.CONFIRM_BUTTON));
      });

      expect(mockNavigate).toHaveBeenCalledWith(Routes.BRIDGE.MODALS.ROOT, {
        screen: Routes.BRIDGE.MODALS.MISSING_PRICE_MODAL,
        params: {
          location: MetaMetricsSwapsEventSource.MainView,
        },
      });
      expect(mockSubmitBridgeTx).not.toHaveBeenCalled();
    });

    it('submits the transaction when priceImpact is not a finite number', async () => {
      // Number.parseFloat('NaN') → NaN → Number.isFinite(NaN) = false → skip modal
      jest
        .mocked(useBridgeQuoteData as unknown as jest.Mock)
        .mockImplementation(() => ({
          ...mockUseBridgeQuoteData,
          activeQuote: {
            ...mockActiveQuote,
            quote: {
              ...mockActiveQuote.quote,
              priceData: { priceImpact: { amount: 'NaN' } },
            },
          },
          formattedQuoteData: {
            ...mockUseBridgeQuoteData.formattedQuoteData,
            priceImpact: 'NaN%',
          },
        }));

      const { getByTestId } = renderWithProvider(
        <SwapsMarketOrderConfirmButton
          location={MetaMetricsSwapsEventSource.MainView}
          onGetNewQuote={mockOnGetNewQuote}
        />,
        { state: mockState },
      );

      await act(async () => {
        fireEvent.press(getByTestId(BridgeViewSelectorsIDs.CONFIRM_BUTTON));
      });

      await waitFor(() => {
        expect(mockSubmitBridgeTx).toHaveBeenCalledTimes(1);
      });
    });

    it('passes the location prop into the PriceImpactModal params', async () => {
      jest
        .mocked(useBridgeQuoteData as unknown as jest.Mock)
        .mockImplementation(() => ({
          ...mockUseBridgeQuoteData,
          activeQuote: {
            ...mockActiveQuote,
            quote: {
              ...mockActiveQuote.quote,
              priceData: { priceImpact: { amount: '0.30' } }, // 0.30 > danger threshold 0.25
            },
          },
          formattedQuoteData: {
            ...mockUseBridgeQuoteData.formattedQuoteData,
            priceImpact: '30%',
          },
          shouldShowPriceImpactError: true,
        }));

      const { getByTestId } = renderWithProvider(
        <SwapsMarketOrderConfirmButton
          location={MetaMetricsSwapsEventSource.MainView}
          onGetNewQuote={mockOnGetNewQuote}
        />,
        { state: mockState },
      );

      await act(async () => {
        fireEvent.press(getByTestId(BridgeViewSelectorsIDs.CONFIRM_BUTTON));
      });

      expect(mockNavigate).toHaveBeenCalledWith(
        Routes.BRIDGE.MODALS.ROOT,
        expect.objectContaining({
          params: expect.objectContaining({
            location: MetaMetricsSwapsEventSource.MainView,
          }),
        }),
      );
    });

    it('navigates to PriceImpactModal when shouldShowPriceImpactError is true', async () => {
      // 0.25 >= 0.25, so the modal IS shown and the transaction is not submitted
      jest
        .mocked(useBridgeQuoteData as unknown as jest.Mock)
        .mockImplementation(() => ({
          ...mockUseBridgeQuoteData,
          activeQuote: {
            ...mockActiveQuote,
            quote: {
              ...mockActiveQuote.quote,
              priceData: { priceImpact: { amount: '0.25' } },
            },
          },
          formattedQuoteData: {
            ...mockUseBridgeQuoteData.formattedQuoteData,
            priceImpact: '25%',
          },
          shouldShowPriceImpactError: true,
        }));

      const { getByTestId } = renderWithProvider(
        <SwapsMarketOrderConfirmButton
          location={MetaMetricsSwapsEventSource.MainView}
          onGetNewQuote={mockOnGetNewQuote}
        />,
        { state: mockState },
      );

      await act(async () => {
        fireEvent.press(getByTestId(BridgeViewSelectorsIDs.CONFIRM_BUTTON));
      });

      expect(mockNavigate).toHaveBeenCalledWith(Routes.BRIDGE.MODALS.ROOT, {
        screen: Routes.BRIDGE.MODALS.PRICE_IMPACT_MODAL,
        params: {
          type: PriceImpactModalType.Execution,
          location: MetaMetricsSwapsEventSource.MainView,
        },
      });
      expect(mockSubmitBridgeTx).not.toHaveBeenCalled();
    });

    it('falls back to AppConstants threshold when feature flags danger is absent', async () => {
      // Omit priceImpactThreshold.error from feature flags → falls back to
      // AppConstants.BRIDGE.PRICE_IMPACT_ERROR_THRESHOLD = 0.25.
      const stateWithoutDangerThreshold: DeepPartial<RootState> = {
        ...mockState,
        engine: {
          ...mockState.engine,
          backgroundState: {
            ...mockState.engine?.backgroundState,
            RemoteFeatureFlagController: {
              remoteFeatureFlags: {
                bridgeConfigV2: {
                  ...defaultBridgeConfigV2,
                  priceImpactThreshold: { warning: 0.05 }, // danger absent
                },
              },
            },
          },
        },
      };

      jest
        .mocked(useBridgeQuoteData as unknown as jest.Mock)
        .mockImplementation(() => ({
          ...mockUseBridgeQuoteData,
          activeQuote: {
            ...mockActiveQuote,
            quote: {
              ...mockActiveQuote.quote,
              priceData: { priceImpact: { amount: '0.22' } }, // 0.22 < AppConstants fallback 0.25 → no modal shown
            },
          },
          formattedQuoteData: {
            ...mockUseBridgeQuoteData.formattedQuoteData,
            priceImpact: '22%',
          },
        }));

      const { getByTestId } = renderWithProvider(
        <SwapsMarketOrderConfirmButton
          location={MetaMetricsSwapsEventSource.MainView}
          onGetNewQuote={mockOnGetNewQuote}
        />,
        { state: stateWithoutDangerThreshold },
      );

      await act(async () => {
        fireEvent.press(getByTestId(BridgeViewSelectorsIDs.CONFIRM_BUTTON));
      });

      await waitFor(() => {
        expect(mockSubmitBridgeTx).toHaveBeenCalledTimes(1);
      });
    });
  });

  describe('isDeferred', () => {
    it('renders a disabled confirm button without running its checks', () => {
      const { getByTestId } = renderWithProvider(
        <SwapsMarketOrderConfirmButton
          isDeferred
          location={MetaMetricsSwapsEventSource.MainView}
          onGetNewQuote={jest.fn()}
        />,
        { state: {} },
      );

      expect(
        getByTestId(BridgeViewSelectorsIDs.CONFIRM_BUTTON).props
          .accessibilityState?.disabled,
      ).toBe(true);
    });
  });
});
