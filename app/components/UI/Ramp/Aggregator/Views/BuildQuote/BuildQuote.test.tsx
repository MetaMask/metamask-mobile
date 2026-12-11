import React from 'react';
import { Limits, Payment } from '@metamask/money-mvmt-sdk';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { BackHandler, Pressable, Text } from 'react-native';
import { renderScreen } from '../../../../../../util/test/renderWithProvider';
import BuildQuote from './BuildQuote';
import useRegions from '../../hooks/useRegions';
import { RampSDK } from '../../sdk';
import Routes from '../../../../../../constants/navigation/Routes';
import { backgroundState } from '../../../../../../util/test/initial-root-state';
import useCryptoCurrencies from '../../hooks/useCryptoCurrencies';
import useFiatCurrencies from '../../hooks/useFiatCurrencies';
import usePaymentMethods from '../../hooks/usePaymentMethods';
import useRampSellGasFee, {
  RampSellGasFee,
} from '../../hooks/useRampSellGasFee';
import useRampNetworkClientId from '../../hooks/useRampNetworkClientId';
import { BuildQuoteSelectors } from './BuildQuote.testIds';
import {
  mockCryptoCurrenciesData,
  mockFiatCurrenciesData,
  mockPaymentMethods,
  mockRegionsData,
} from './BuildQuote.constants';
import useLimits from '../../hooks/useLimits';
import useAddressBalance from '../../../../../hooks/useAddressBalance/useAddressBalance';
import useBalance from '../../hooks/useBalance';
import {
  signedBigIntToHex as bigIntToHex,
  fromTokenMinimalUnitString,
  toTokenMinimalUnit,
} from '@metamask/utils';
import { generateTransferData } from '../../../../../../util/transactions';
import { GasFeeEstimateLevel } from '@metamask/transaction-controller';
import { RampType } from '../../../../../../reducers/fiatOrders/types';
import { getMaxSendableAmountMultichain } from '../../../../../Views/confirmations/utils/multichain-snaps';
import { NATIVE_ADDRESS } from '../../../../../../constants/on-ramp';
import { MOCK_ACCOUNTS_CONTROLLER_STATE } from '../../../../../../util/test/accountsControllerTestUtils';
import { trace, endTrace, TraceName } from '../../../../../../util/trace';
import { createTokenSelectModalNavigationDetails } from '../../components/TokenSelectModal/TokenSelectModal';
import { createFiatSelectorModalNavigationDetails } from '../../components/FiatSelectorModal';
import { mockNetworkState } from '../../../../../../util/test/network';
import { RampIntent } from '../../types';
import { SolScope } from '@metamask/keyring-api';
import { BottomSheetDialog } from '@metamask/design-system-react-native';
import { KeypadTestIds } from '../../../../../Base/Keypad/Keypad.testIds';

const mockSetActiveNetwork = jest.fn();
const mockEngineContext = {
  MultichainNetworkController: {
    setActiveNetwork: mockSetActiveNetwork,
  },
};
jest.mock('../../../../../../core/Engine', () => ({
  get context() {
    return mockEngineContext;
  },
}));

jest.mock('../../../../../Views/confirmations/utils/multichain-snaps', () => ({
  validateAmountMultichain: jest.fn(),
  getMaxSendableAmountMultichain: jest.fn(),
}));

const KEYPAD_TEST_IDS_BY_LABEL: Record<string, string> = {
  '0': KeypadTestIds.KEY_0,
  '1': KeypadTestIds.KEY_1,
  '2': KeypadTestIds.KEY_2,
  '3': KeypadTestIds.KEY_3,
  '4': KeypadTestIds.KEY_4,
  '5': KeypadTestIds.KEY_5,
  '6': KeypadTestIds.KEY_6,
  '7': KeypadTestIds.KEY_7,
  '8': KeypadTestIds.KEY_8,
  '9': KeypadTestIds.KEY_9,
  '.': KeypadTestIds.KEY_DOT,
};

const getByRoleButton = (name?: string | RegExp) => {
  const matches = screen.getAllByRole('button', { name });
  if (matches.length === 1 || typeof name !== 'string') {
    return matches[0];
  }

  const keypadTestID = KEYPAD_TEST_IDS_BY_LABEL[name];
  return (
    matches.find(({ props }) => props.testID === keypadTestID) ?? matches[0]
  );
};

function render(Component: React.ComponentType) {
  return renderScreen(
    Component,
    {
      name: Routes.RAMP.BUILD_QUOTE,
    },
    {
      state: {
        engine: {
          backgroundState: {
            ...backgroundState,
            AccountsController: MOCK_ACCOUNTS_CONTROLLER_STATE,
            NetworkController: {
              ...mockNetworkState(
                {
                  chainId: '0x1',
                  id: 'mainnet',
                  nickname: 'Ethereum Mainnet',
                  ticker: 'ETH',
                },
                {
                  chainId: '0x89',
                  id: 'polygon',
                  nickname: 'Polygon Mainnet',
                  ticker: 'POL',
                },
              ),
            },
          },
        },
      },
    },
  );
}

const mockSetOptions = jest.fn();
const mockNavigate = jest.fn();
const mockGoBack = jest.fn();
const mockReset = jest.fn();
const mockPop = jest.fn();
const mockTrackEvent = jest.fn();
const mockSetIntent = jest.fn();

jest.mock('@react-navigation/native', () => {
  const actualReactNavigation = jest.requireActual('@react-navigation/native');
  return {
    ...actualReactNavigation,
    useNavigation: () => ({
      navigate: mockNavigate,
      setOptions: mockSetOptions.mockImplementation(
        actualReactNavigation.useNavigation().setOptions,
      ),
      goBack: mockGoBack,
      reset: mockReset,
      pop: mockPop,
      getParent: () => ({
        pop: mockPop,
      }),
    }),
  };
});

const mockQueryGetCountries = jest.fn();

const mockUseRegionsInitialValues: Partial<ReturnType<typeof useRegions>> = {
  data: mockRegionsData,
  isFetching: false,
  error: null,
  query: mockQueryGetCountries,
  selectedRegion: mockRegionsData[0],
};

let mockUseRegionsValues: Partial<ReturnType<typeof useRegions>> = {
  ...mockUseRegionsInitialValues,
};
jest.mock('../../hooks/useRegions', () => jest.fn(() => mockUseRegionsValues));

const mockGetCryptoCurrencies = jest.fn();

const mockUseCryptoCurrenciesInitialValues: Partial<
  ReturnType<typeof useCryptoCurrencies>
> = {
  cryptoCurrencies: mockCryptoCurrenciesData,
  errorCryptoCurrencies: null,
  isFetchingCryptoCurrencies: false,
  queryGetCryptoCurrencies: mockGetCryptoCurrencies,
};

let mockUseCryptoCurrenciesValues: Partial<
  ReturnType<typeof useCryptoCurrencies>
> = {
  ...mockUseCryptoCurrenciesInitialValues,
};
jest.mock('../../hooks/useCryptoCurrencies', () =>
  jest.fn(() => mockUseCryptoCurrenciesValues),
);

const mockGetFiatCurrencies = jest.fn();
const mockGetDefaultFiatCurrencies = jest.fn().mockResolvedValue(undefined);

const mockUseFiatCurrenciesInitialValues: Partial<
  ReturnType<typeof useFiatCurrencies>
> = {
  defaultFiatCurrency: mockFiatCurrenciesData[0],
  queryDefaultFiatCurrency: mockGetDefaultFiatCurrencies,
  fiatCurrencies: mockFiatCurrenciesData,
  queryGetFiatCurrencies: mockGetFiatCurrencies,
  errorFiatCurrency: null,
  isFetchingFiatCurrency: false,
  currentFiatCurrency: mockFiatCurrenciesData[0],
};

let mockUseFiatCurrenciesValues: Partial<ReturnType<typeof useFiatCurrencies>> =
  {
    ...mockUseFiatCurrenciesInitialValues,
  };
jest.mock('../../hooks/useFiatCurrencies', () =>
  jest.fn(() => mockUseFiatCurrenciesValues),
);

const mockQueryGetPaymentMethods = jest.fn();

const mockUsePaymentMethodsInitialValues: Partial<
  ReturnType<typeof usePaymentMethods>
> = {
  data: mockPaymentMethods as Payment[],
  isFetching: false,
  error: null,
  query: mockQueryGetPaymentMethods,
  currentPaymentMethod: mockPaymentMethods[0] as Payment,
};

let mockUsePaymentMethodsValues = {
  ...mockUsePaymentMethodsInitialValues,
};

jest.mock('../../hooks/usePaymentMethods', () =>
  jest.fn(() => mockUsePaymentMethodsValues),
);

const MAX_LIMIT = 4;
const VALID_AMOUNT = 3;
const MIN_LIMIT = 2;
const mockUseLimitsInitialValues: Partial<ReturnType<typeof useLimits>> = {
  limits: {
    minAmount: MIN_LIMIT,
    maxAmount: MAX_LIMIT,
    feeDynamicRate: 1,
    feeFixedRate: 1,
    quickAmounts: [100, 500, 1000],
  },
  isFetching: false,
  isAmountBelowMinimum: jest
    .fn()
    .mockImplementation((amount) => amount < MIN_LIMIT),
  isAmountAboveMaximum: jest
    .fn()
    .mockImplementation((amount) => amount > MAX_LIMIT),
  isAmountValid: jest.fn(),
};

let mockUseLimitsValues = {
  ...mockUseLimitsInitialValues,
};

jest.mock('../../hooks/useLimits', () => jest.fn(() => mockUseLimitsValues));

const mockUseAddressBalanceInitialValue: ReturnType<typeof useAddressBalance> =
  {
    addressBalance: '5.36385 ETH',
  };

jest.mock('../../../../../hooks/useAddressBalance/useAddressBalance', () =>
  jest.fn(() => mockUseAddressBalanceInitialValue),
);

const mockUseBalanceInitialValue: Partial<ReturnType<typeof useBalance>> = {
  balance: '5.36385',
  balanceFiat: '$27.02',
  balanceBN: toTokenMinimalUnit('5.36385', 18),
};

let mockUseBalanceValues: Partial<ReturnType<typeof useBalance>> = {
  ...mockUseBalanceInitialValue,
};

jest.mock('../../hooks/useBalance', () => jest.fn(() => mockUseBalanceValues));

const mockSetSelectedPaymentMethodId = jest.fn();
const mockSetSelectedAsset = jest.fn();
const mockSetSelectedFiatCurrencyId = jest.fn();

const mockTronAsset = {
  ...mockCryptoCurrenciesData[0],
  network: {
    ...mockCryptoCurrenciesData[0].network,
    chainId: 'tron:728126428',
    chainName: 'Tron',
    shortName: 'TRX',
  },
  symbol: 'TRX',
  assetId: 'slip44:195',
};

const mockStellarAsset = {
  ...mockCryptoCurrenciesData[0],
  network: {
    ...mockCryptoCurrenciesData[0].network,
    chainId: 'stellar:pubnet',
    chainName: 'Stellar',
    shortName: 'XLM',
  },
  symbol: 'XLM',
  assetId: 'slip44:148',
  decimals: 7,
};

const mockUseRampSDKInitialValues: Partial<RampSDK> = {
  selectedPaymentMethodId: mockPaymentMethods[0].id,
  selectedRegion: mockRegionsData[0],
  selectedAsset: mockCryptoCurrenciesData[0],
  setSelectedAsset: mockSetSelectedAsset,
  selectedFiatCurrencyId: mockFiatCurrenciesData[0].id,
  setSelectedFiatCurrencyId: mockSetSelectedFiatCurrencyId,
  selectedAddress: '0xC4955C0d639D99699Bfd7Ec54d9FaFEe40e4D272',
  sdkError: undefined,
  setSelectedPaymentMethodId: mockSetSelectedPaymentMethodId,
  setIntent: mockSetIntent,
  rampType: RampType.BUY,
  isBuy: true,
  isSell: false,
};

let mockUseRampSDKValues: Partial<RampSDK> = {
  ...mockUseRampSDKInitialValues,
};

jest.mock('../../sdk', () => ({
  ...jest.requireActual('../../sdk'),
  useRampSDK: () => mockUseRampSDKValues,
}));

let mockUseParamsValues:
  | {
      showBack?: boolean;
    }
  | RampIntent = {
  showBack: undefined,
};

const mockRecipient = '0x1111111111111111111111111111111111111111';

const mockUseRampSellGasFeeInitialValue: RampSellGasFee = {
  status: 'ready',
  gasFeeWei: toTokenMinimalUnit('0.01', 18),
};

let mockUseRampSellGasFeeValue: RampSellGasFee =
  mockUseRampSellGasFeeInitialValue;

jest.mock('../../hooks/useRampSellGasFee', () =>
  jest.fn(() => mockUseRampSellGasFeeValue),
);

jest.mock('../../hooks/useRampNetworkClientId', () => jest.fn(() => 'mainnet'));

jest.mock('../../utils/createUnfundedRecipient', () => ({
  createUnfundedRecipient: jest.fn(() => mockRecipient),
}));

jest.mock('../../hooks/useIntentAmount');

const mockUseOffRampNonEvmEnabled = jest.fn(() => false);
jest.mock('../../hooks/useOffRampNonEvmEnabled', () =>
  jest.fn(() => mockUseOffRampNonEvmEnabled()),
);

jest.mock('../../../../../../util/navigation/navUtils', () => ({
  ...jest.requireActual('../../../../../../util/navigation/navUtils'),
  useParams: jest.fn(() => mockUseParamsValues),
}));

jest.mock('../../../hooks/useAnalytics', () => () => mockTrackEvent);

let mockGlassHeadersEnabled = false;
jest.mock(
  '../../../../../../selectors/featureFlagController/glassHeaders',
  () => ({
    selectGlassHeadersEnabled: () => mockGlassHeadersEnabled,
  }),
);

const mockHeaderStandardGlassProps = jest.fn();
jest.mock(
  '../../../../../../component-library/components-temp/HeaderStandardGlass',
  () => {
    const ActualReact = jest.requireActual('react');
    const ActualHeaderStandardGlass = jest.requireActual(
      '../../../../../../component-library/components-temp/HeaderStandardGlass',
    ).default;
    return {
      __esModule: true,
      default: (props: Record<string, unknown>) => {
        mockHeaderStandardGlassProps(props);
        return ActualReact.createElement(ActualHeaderStandardGlass, props);
      },
    };
  },
);

jest.mock('../../../../../../util/trace', () => ({
  ...jest.requireActual('../../../../../../util/trace'),
  trace: jest.fn(),
  endTrace: jest.fn(),
  TraceName: {
    RampQuoteLoading: 'Ramp Quote Loading',
    LoadRampExperience: 'Load Ramp Experience',
  },
}));

jest.mock('../../../../../../selectors/accountsController', () => ({
  ...jest.requireActual('../../../../../../selectors/accountsController'),
}));

jest.mock('../../../../../../selectors/multichainAccounts/accounts', () => ({
  ...jest.requireActual(
    '../../../../../../selectors/multichainAccounts/accounts',
  ),
}));

jest.mock('../../../../../../selectors/networkController', () => ({
  ...jest.requireActual('../../../../../../selectors/networkController'),
}));

const mockIsNonEvmAddress = jest.fn();
jest.mock('../../../../../../core/Multichain/utils', () => ({
  ...jest.requireActual('../../../../../../core/Multichain/utils'),
  isNonEvmAddress: (address: string) => mockIsNonEvmAddress(address),
}));

describe('BuildQuote View', () => {
  afterEach(() => {
    mockNavigate.mockClear();
    mockGoBack.mockClear();
    mockSetOptions.mockClear();
    mockReset.mockClear();
    mockPop.mockClear();
    mockTrackEvent.mockClear();
    jest.clearAllMocks();
    jest.restoreAllMocks();
  });

  beforeEach(() => {
    mockUseRampSDKValues = {
      ...mockUseRampSDKInitialValues,
    };
    mockUseRegionsValues = {
      ...mockUseRegionsInitialValues,
    };
    mockUseCryptoCurrenciesValues = {
      ...mockUseCryptoCurrenciesInitialValues,
    };
    mockUseFiatCurrenciesValues = {
      ...mockUseFiatCurrenciesInitialValues,
    };
    mockUsePaymentMethodsValues = {
      ...mockUsePaymentMethodsInitialValues,
    };
    mockUseLimitsValues = {
      ...mockUseLimitsInitialValues,
    };
    mockUseBalanceValues = {
      ...mockUseBalanceInitialValue,
    };
    mockUseParamsValues = {
      showBack: undefined,
    };
    mockUseRampSellGasFeeValue = {
      ...mockUseRampSellGasFeeInitialValue,
    };
    jest.mocked(useRampSellGasFee).mockClear();
    jest.mocked(useRampNetworkClientId).mockReturnValue('mainnet');
    mockIsNonEvmAddress.mockReturnValue(false);
    mockGlassHeadersEnabled = false;
  });

  //
  // RENDER & SDK TESTS
  //
  it('renders correctly', () => {
    render(BuildQuote);
    expect(
      screen.getByRole('button', { name: 'Get quotes' }),
    ).toBeOnTheScreen();

    mockUseRampSDKValues.isBuy = false;
    mockUseRampSDKValues.isSell = true;
    render(BuildQuote);
    expect(
      screen.getByRole('button', { name: 'Get quotes' }),
    ).toBeOnTheScreen();
  });

  it('renders correctly when sdkError is present', () => {
    mockUseRampSDKValues = {
      ...mockUseRampSDKInitialValues,
      sdkError: new Error('sdkError'),
    };
    render(BuildQuote);
    expect(
      screen.getByRole('button', { name: 'Return to home screen' }),
    ).toBeOnTheScreen();

    mockUseRampSDKValues = {
      ...mockUseRampSDKInitialValues,
      isBuy: false,
      isSell: true,
      sdkError: new Error('sdkError in sell'),
    };
    render(BuildQuote);
    expect(
      screen.getByRole('button', { name: 'Return to home screen' }),
    ).toBeOnTheScreen();
  });

  it('navigates to home when clicking sdKError button', () => {
    mockUseRampSDKValues = {
      ...mockUseRampSDKInitialValues,
      sdkError: new Error('sdkError'),
    };
    render(BuildQuote);
    fireEvent.press(
      screen.getByRole('button', { name: 'Return to home screen' }),
    );
    expect(mockPop).toBeCalledTimes(1);

    mockPop.mockReset();

    mockUseRampSDKValues = {
      ...mockUseRampSDKInitialValues,
      isBuy: false,
      isSell: true,
      sdkError: new Error('sdkError in sell'),
    };
    render(BuildQuote);
    fireEvent.press(
      screen.getByRole('button', { name: 'Return to home screen' }),
    );
    expect(mockPop).toBeCalledTimes(1);
  });

  it('calls setIntent when params have intent', () => {
    mockUseParamsValues = {
      assetId: 'eip155:1/er20:0x6b175474e89094c44da98b954eedeac495271d0f',
    };
    render(BuildQuote);
    expect(mockSetIntent).toHaveBeenCalledWith({
      assetId: 'eip155:1/er20:0x6b175474e89094c44da98b954eedeac495271d0f',
    });
  });

  it('navigates and tracks event on back button press', () => {
    render(BuildQuote);
    fireEvent.press(screen.getByTestId('deposit-back-navbar-button'));
    expect(mockPop).toHaveBeenCalled();
    expect(mockTrackEvent).toHaveBeenCalledWith('ONRAMP_CANCELED', {
      chain_id_destination: '1',
      location: 'Amount to Buy Screen',
    });

    mockPop.mockReset();
    mockTrackEvent.mockReset();

    mockUseRampSDKValues.isBuy = false;
    mockUseRampSDKValues.isSell = true;
    mockUseRampSDKValues.rampType = RampType.SELL;
    render(BuildQuote);
    fireEvent.press(screen.getByTestId('deposit-back-navbar-button'));
    expect(mockPop).toHaveBeenCalled();
    expect(mockTrackEvent).toHaveBeenCalledWith('OFFRAMP_CANCELED', {
      chain_id_source: '1',
      location: 'Amount to Sell Screen',
    });
  });

  it('hides back button when showBack is false', () => {
    mockUseParamsValues = { showBack: false };
    render(BuildQuote);
    expect(
      screen.queryByTestId('deposit-back-navbar-button'),
    ).not.toBeOnTheScreen();
  });

  it('renders the plain header when glass headers are disabled', () => {
    render(BuildQuote);

    expect(mockHeaderStandardGlassProps).toHaveBeenCalledWith(
      expect.objectContaining({ isGlass: false, isFloating: false }),
    );
  });

  it('renders the glass header with a working back button when glass headers are enabled', () => {
    mockGlassHeadersEnabled = true;
    render(BuildQuote);

    fireEvent.press(screen.getByTestId('deposit-back-navbar-button'));

    expect(mockHeaderStandardGlassProps).toHaveBeenCalledWith(
      expect.objectContaining({ isGlass: true, isFloating: false }),
    );
    expect(mockPop).toHaveBeenCalled();
  });

  it('calls endTrace when the conditions are met', () => {
    render(BuildQuote);
    expect(endTrace).toHaveBeenCalledWith({
      name: TraceName.LoadRampExperience,
    });
  });

  it('does not call endTrace if conditions are not met', () => {
    mockUseRampSDKValues = {
      ...mockUseRampSDKInitialValues,
      sdkError: new Error('sdkError'),
    };
    render(BuildQuote);
    expect(endTrace).not.toHaveBeenCalled();
  });

  it('only calls endTrace once', () => {
    render(BuildQuote);
    act(() => {
      mockUseRegionsValues = {
        ...mockUseRegionsInitialValues,
        isFetching: true,
      };
    });
    expect(endTrace).toHaveBeenCalledTimes(1);
  });

  describe('Balance display', () => {
    it('displays balance from useBalance for non-EVM addresses', () => {
      mockIsNonEvmAddress.mockReturnValue(true);
      mockUseRampSDKValues.selectedAddress =
        'bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh';
      mockUseBalanceValues.balance = '1.5';
      render(BuildQuote);
      expect(screen.getByText(/Current balance/)).toBeOnTheScreen();
      expect(screen.getByText(/1\.5/)).toBeOnTheScreen();
    });
  });

  describe('Regions data', () => {
    it('renders the loading page when regions are loading', () => {
      mockUseRegionsValues = {
        ...mockUseRegionsInitialValues,
        isFetching: true,
      };
      render(BuildQuote);
      const quotesButton = getByRoleButton(
        BuildQuoteSelectors.GET_QUOTES_BUTTON,
      );
      expect(
        quotesButton.props.accessibilityState?.disabled ??
          quotesButton.props.disabled,
      ).toBe(true);
      expect(
        screen.queryByTestId(BuildQuoteSelectors.REGION_DROPDOWN),
      ).not.toBeOnTheScreen();
    });

    it('renders an error page when there is a region error', () => {
      mockUseRegionsValues = {
        ...mockUseRegionsInitialValues,
        error: 'Test error',
      };
      render(BuildQuote);
      expect(
        screen.getByRole('button', { name: 'Try again' }),
      ).toBeOnTheScreen();
    });

    it('queries region data when error CTA is clicked', () => {
      mockUseRegionsValues = {
        ...mockUseRegionsInitialValues,
        error: 'Test error',
      };
      render(BuildQuote);
      fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
      expect(mockQueryGetCountries).toBeCalledTimes(1);
    });

    it('navigates to region selector modal when region button is pressed', async () => {
      render(BuildQuote);
      await act(async () =>
        fireEvent.press(
          getByRoleButton(mockUseRegionsValues.selectedRegion?.emoji),
        ),
      );
      expect(mockNavigate).toHaveBeenCalledWith('RampModals', {
        screen: 'RampRegionSelectorModal',
        params: {
          regions: mockRegionsData,
        },
      });
    });
  });

  describe('Crypto Currency Data', () => {
    it('renders the loading page when cryptos are loading', () => {
      mockUseCryptoCurrenciesValues = {
        ...mockUseCryptoCurrenciesInitialValues,
        isFetchingCryptoCurrencies: true,
      };
      render(BuildQuote);
      const quotesButton = getByRoleButton(
        BuildQuoteSelectors.GET_QUOTES_BUTTON,
      );
      expect(
        quotesButton.props.accessibilityState?.disabled ??
          quotesButton.props.disabled,
      ).toBe(true);
      expect(
        screen.getByTestId(BuildQuoteSelectors.AMOUNT_INPUT),
      ).toBeOnTheScreen();
      expect(
        screen.getByTestId(BuildQuoteSelectors.REGION_DROPDOWN),
      ).toBeOnTheScreen();
    });

    it('renders a special error page if crypto currencies are not available', () => {
      mockUseCryptoCurrenciesValues = {
        ...mockUseCryptoCurrenciesInitialValues,
        cryptoCurrencies: [],
      };
      render(BuildQuote);
      expect(screen.getByText('No tokens available')).toBeOnTheScreen();
      expect(
        screen.getByRole('button', { name: 'Change payment method' }),
      ).toBeOnTheScreen();

      mockUseRampSDKValues.isBuy = false;
      mockUseRampSDKValues.isSell = true;
      mockUseRampSDKValues.rampType = RampType.SELL;
      render(BuildQuote);
      expect(screen.getAllByText('No tokens available')[0]).toBeOnTheScreen();
      expect(
        screen.getByRole('button', { name: 'Change cash destination' }),
      ).toBeOnTheScreen();
    });

    it('renders an error page when there is a cryptos error', () => {
      mockUseCryptoCurrenciesValues = {
        ...mockUseCryptoCurrenciesInitialValues,
        errorCryptoCurrencies: 'Test error',
      };
      render(BuildQuote);
      expect(
        screen.getByRole('button', { name: 'Try again' }),
      ).toBeOnTheScreen();
    });

    it('queries crypto data when error CTA is clicked', () => {
      mockUseCryptoCurrenciesValues = {
        ...mockUseCryptoCurrenciesInitialValues,
        errorCryptoCurrencies: 'Test error',
      };
      render(BuildQuote);
      fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
      expect(mockGetCryptoCurrencies).toBeCalledTimes(1);
    });

    it('navigates to token select modal when pressing asset selector', () => {
      render(BuildQuote);
      fireEvent.press(getByRoleButton(mockCryptoCurrenciesData[0].name));
      expect(mockNavigate).toHaveBeenCalledWith(
        ...createTokenSelectModalNavigationDetails({
          tokens: mockCryptoCurrenciesData,
        }),
      );
    });
  });

  describe('Payment Method Data', () => {
    it('renders the loading page when payment methods are loading', () => {
      mockUsePaymentMethodsValues = {
        ...mockUsePaymentMethodsInitialValues,
        isFetching: true,
      };
      render(BuildQuote);
      const quotesButton = getByRoleButton(
        BuildQuoteSelectors.GET_QUOTES_BUTTON,
      );
      expect(
        quotesButton.props.accessibilityState?.disabled ??
          quotesButton.props.disabled,
      ).toBe(true);
      expect(
        screen.getByTestId(BuildQuoteSelectors.AMOUNT_INPUT),
      ).toBeOnTheScreen();
      expect(
        screen.getByTestId(BuildQuoteSelectors.REGION_DROPDOWN),
      ).toBeOnTheScreen();
    });

    it('renders no icons if there are no payment methods', () => {
      mockUsePaymentMethodsValues = {
        ...mockUsePaymentMethodsInitialValues,
        data: null,
      };
      render(BuildQuote);
      expect(
        screen.getByRole('button', { name: 'Get quotes' }),
      ).toBeOnTheScreen();
    });

    it('renders an error page when there is a payment method error', () => {
      mockUsePaymentMethodsValues = {
        ...mockUsePaymentMethodsInitialValues,
        error: 'Test error',
      };
      render(BuildQuote);
      expect(
        screen.getByRole('button', { name: 'Try again' }),
      ).toBeOnTheScreen();
    });

    it('queries for payment methods when error CTA is clicked', () => {
      mockUsePaymentMethodsValues = {
        ...mockUsePaymentMethodsInitialValues,
        error: 'Test error',
      };
      render(BuildQuote);
      fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
      expect(mockQueryGetPaymentMethods).toBeCalledTimes(1);
    });

    it('navigates to payment method selector when payment method button is pressed', () => {
      render(BuildQuote);
      fireEvent.press(getByRoleButton('Change'));
      expect(mockNavigate).toHaveBeenCalledWith(
        'RampModals',
        expect.objectContaining({
          screen: 'RampPaymentMethodSelectorModal',
          params: expect.objectContaining({
            paymentMethods: mockPaymentMethods,
            location: 'Amount to Buy Screen',
          }),
        }),
      );
    });
  });

  describe('Fiat Currency Data', () => {
    it('renders the loading page when fiats are loading', () => {
      mockUseFiatCurrenciesValues = {
        ...mockUseFiatCurrenciesInitialValues,
        isFetchingFiatCurrency: true,
      };
      render(BuildQuote);
      const quotesButton = getByRoleButton(
        BuildQuoteSelectors.GET_QUOTES_BUTTON,
      );
      expect(
        quotesButton.props.accessibilityState?.disabled ??
          quotesButton.props.disabled,
      ).toBe(true);
      expect(
        screen.getByTestId(BuildQuoteSelectors.REGION_DROPDOWN),
      ).toBeOnTheScreen();
    });

    it('renders an error page when there is a fiat error', () => {
      mockUseFiatCurrenciesValues = {
        ...mockUseFiatCurrenciesInitialValues,
        errorFiatCurrency: 'Test error',
      };
      render(BuildQuote);
      expect(
        screen.getByRole('button', { name: 'Try again' }),
      ).toBeOnTheScreen();
    });

    it('queries for fiats when error CTA is clicked', () => {
      mockUseFiatCurrenciesValues = {
        ...mockUseFiatCurrenciesInitialValues,
        errorFiatCurrency: 'Test error',
      };
      render(BuildQuote);
      fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
      expect(mockGetFiatCurrencies).toBeCalledTimes(1);
    });

    it('navigates to fiat select modal when pressing fiat selector', () => {
      render(BuildQuote);
      fireEvent.press(getByRoleButton(mockFiatCurrenciesData[0].symbol));
      expect(mockNavigate).toHaveBeenCalledWith(
        ...createFiatSelectorModalNavigationDetails({
          currencies: mockFiatCurrenciesData,
        }),
      );
    });
  });

  describe('Amount to buy input', () => {
    it('updates the amount input', () => {
      render(BuildQuote);
      const initialAmount = '0';
      const validAmount = VALID_AMOUNT.toString();
      const symbol =
        mockUseFiatCurrenciesValues.currentFiatCurrency?.denomSymbol;
      fireEvent.press(getByRoleButton(`${symbol}${initialAmount}`));
      fireEvent.press(getByRoleButton(validAmount));
      expect(getByRoleButton(`${symbol}${validAmount}`)).toBeTruthy();
    });

    it('groups EUR input without reusing its decimal separator', () => {
      mockUseFiatCurrenciesValues = {
        ...mockUseFiatCurrenciesInitialValues,
        currentFiatCurrency: mockFiatCurrenciesData[1],
      };
      render(BuildQuote);

      fireEvent.press(screen.getByTestId(BuildQuoteSelectors.AMOUNT_INPUT));
      for (const key of ['1', '2', '3', '4']) {
        fireEvent.press(getByRoleButton(key));
      }
      expect(
        screen.getByTestId(BuildQuoteSelectors.AMOUNT_INPUT),
      ).toHaveTextContent('€1.234');

      fireEvent.press(screen.getByTestId(KeypadTestIds.KEY_DOT));
      fireEvent.press(getByRoleButton('5'));
      fireEvent.press(getByRoleButton('6'));

      expect(
        screen.getByTestId(BuildQuoteSelectors.AMOUNT_INPUT),
      ).toHaveTextContent('€1.234,56');
    });

    it('updates the amount input with quick amount buttons', () => {
      render(BuildQuote);
      const initialAmount = '0';
      const quickAmount =
        mockUseLimitsInitialValues?.limits?.quickAmounts?.[0].toString();
      const symbol =
        mockUseFiatCurrenciesValues.currentFiatCurrency?.denomSymbol;
      fireEvent.press(getByRoleButton(`${symbol}${initialAmount}`));
      fireEvent.press(getByRoleButton(`${symbol}${quickAmount}`));
      expect(getByRoleButton(`${symbol}${quickAmount}`)).toBeOnTheScreen();
      expect(
        screen.getByTestId(BuildQuoteSelectors.AMOUNT_KEYPAD_CONFIRM_BUTTON),
      ).toBeOnTheScreen();
      expect(
        screen.queryByRole('button', {
          name: `${symbol}${mockUseLimitsInitialValues?.limits?.quickAmounts?.[1]}`,
        }),
      ).not.toBeOnTheScreen();
    });

    it('validates the max limit', () => {
      render(BuildQuote);
      const initialAmount = '0';
      const invalidMaxAmount = (MAX_LIMIT + 1).toString();
      const denomSymbol =
        mockUseFiatCurrenciesValues.currentFiatCurrency?.denomSymbol;
      fireEvent.press(getByRoleButton(`${denomSymbol}${initialAmount}`));
      fireEvent.press(getByRoleButton(invalidMaxAmount));
      expect(
        screen.getByText(`Maximum deposit is ${denomSymbol}${MAX_LIMIT}`),
      ).toBeTruthy();
    });

    it('validates the min limit', () => {
      render(BuildQuote);
      const initialAmount = '0';
      const invalidMinAmount = (MIN_LIMIT - 1).toString();
      const denomSymbol =
        mockUseFiatCurrenciesValues.currentFiatCurrency?.denomSymbol;
      fireEvent.press(getByRoleButton(`${denomSymbol}${initialAmount}`));
      fireEvent.press(getByRoleButton(invalidMinAmount));
      expect(
        screen.getByText(`Minimum deposit is ${denomSymbol}${MIN_LIMIT}`),
      ).toBeTruthy();
    });

    it('clears the amount when the keyboard is freshly opened', () => {
      render(BuildQuote);
      const denomSymbol =
        mockUseFiatCurrenciesValues.currentFiatCurrency?.denomSymbol;

      fireEvent.press(screen.getByTestId(BuildQuoteSelectors.AMOUNT_INPUT));
      fireEvent.press(getByRoleButton('1'));
      fireEvent.press(getByRoleButton('0'));
      fireEvent.press(getByRoleButton('0'));
      fireEvent.press(getByRoleButton('Done'));

      expect(
        screen.getByTestId(BuildQuoteSelectors.AMOUNT_INPUT),
      ).toHaveTextContent(`${denomSymbol}100`);

      fireEvent.press(screen.getByTestId(BuildQuoteSelectors.AMOUNT_INPUT));
      fireEvent.press(getByRoleButton('2'));

      expect(
        screen.getByTestId(BuildQuoteSelectors.AMOUNT_INPUT),
      ).toHaveTextContent(`${denomSymbol}2`);
    });

    it('shows and hides the live input cursor based on focus', () => {
      render(BuildQuote);

      expect(
        screen.queryByTestId(BuildQuoteSelectors.AMOUNT_INPUT_CURSOR),
      ).not.toBeOnTheScreen();

      fireEvent.press(screen.getByTestId(BuildQuoteSelectors.AMOUNT_INPUT));
      expect(
        screen.getByTestId(BuildQuoteSelectors.AMOUNT_KEYPAD_BOTTOM_SHEET),
      ).toBeOnTheScreen();
      expect(
        screen.getByTestId(BuildQuoteSelectors.AMOUNT_INPUT_CURSOR),
      ).toBeOnTheScreen();

      fireEvent.press(getByRoleButton('1'));
      fireEvent.press(getByRoleButton('Done'));
      expect(
        screen.queryByTestId(BuildQuoteSelectors.AMOUNT_KEYPAD_BOTTOM_SHEET),
      ).not.toBeOnTheScreen();
      expect(
        screen.queryByTestId(BuildQuoteSelectors.AMOUNT_INPUT_CURSOR),
      ).not.toBeOnTheScreen();
    });

    it('does not claim the native responder for amount keypad touches', () => {
      render(BuildQuote);

      fireEvent.press(screen.getByTestId(BuildQuoteSelectors.AMOUNT_INPUT));
      const bottomSheet = screen.UNSAFE_getByType(BottomSheetDialog);

      expect(bottomSheet.props.onStartShouldSetResponder).toBeUndefined();
    });

    it('replaces quick amounts with Done confirm when an amount is entered', () => {
      render(BuildQuote);
      const denomSymbol =
        mockUseFiatCurrenciesValues.currentFiatCurrency?.denomSymbol;
      const quickAmount =
        mockUseLimitsInitialValues?.limits?.quickAmounts?.[0]?.toString();

      fireEvent.press(getByRoleButton(`${denomSymbol}0`));

      expect(getByRoleButton(`${denomSymbol}${quickAmount}`)).toBeOnTheScreen();
      expect(
        screen.queryByTestId(BuildQuoteSelectors.AMOUNT_KEYPAD_CONFIRM_BUTTON),
      ).not.toBeOnTheScreen();

      fireEvent.press(getByRoleButton('1'));

      expect(
        screen.queryByRole('button', {
          name: `${denomSymbol}${quickAmount}`,
        }),
      ).not.toBeOnTheScreen();
      expect(
        screen.getByTestId(BuildQuoteSelectors.AMOUNT_KEYPAD_CONFIRM_BUTTON),
      ).toBeOnTheScreen();
    });

    it('dismisses the amount keypad when hardware back is pressed', () => {
      let backPressHandler: (() => boolean | undefined) | undefined;
      jest
        .spyOn(BackHandler, 'addEventListener')
        .mockImplementation((_event, handler) => {
          backPressHandler = handler as () => boolean | undefined;
          return { remove: jest.fn() };
        });

      render(BuildQuote);
      const denomSymbol =
        mockUseFiatCurrenciesValues.currentFiatCurrency?.denomSymbol;

      fireEvent.press(getByRoleButton(`${denomSymbol}0`));
      expect(
        screen.getByTestId(BuildQuoteSelectors.AMOUNT_KEYPAD_BOTTOM_SHEET),
      ).toBeOnTheScreen();

      let handled: boolean | undefined;
      act(() => {
        handled = backPressHandler?.();
      });

      expect(handled).toBe(true);
      expect(
        screen.queryByTestId(BuildQuoteSelectors.AMOUNT_KEYPAD_BOTTOM_SHEET),
      ).not.toBeOnTheScreen();
    });

    it('closes the amount keypad before opening the region selector', async () => {
      render(BuildQuote);
      const denomSymbol =
        mockUseFiatCurrenciesValues.currentFiatCurrency?.denomSymbol;

      fireEvent.press(getByRoleButton(`${denomSymbol}0`));
      expect(
        screen.getByTestId(BuildQuoteSelectors.AMOUNT_KEYPAD_BOTTOM_SHEET),
      ).toBeOnTheScreen();

      await act(async () =>
        fireEvent.press(
          getByRoleButton(mockUseRegionsValues.selectedRegion?.emoji),
        ),
      );

      expect(
        screen.queryByTestId(BuildQuoteSelectors.AMOUNT_KEYPAD_BOTTOM_SHEET),
      ).not.toBeOnTheScreen();
      expect(mockNavigate).toHaveBeenCalledWith('RampModals', {
        screen: 'RampRegionSelectorModal',
        params: {
          regions: mockRegionsData,
        },
      });
    });

    it('closes the amount keypad before opening the asset selector', () => {
      render(BuildQuote);
      const denomSymbol =
        mockUseFiatCurrenciesValues.currentFiatCurrency?.denomSymbol;

      fireEvent.press(getByRoleButton(`${denomSymbol}0`));
      expect(
        screen.getByTestId(BuildQuoteSelectors.AMOUNT_KEYPAD_BOTTOM_SHEET),
      ).toBeOnTheScreen();

      fireEvent.press(getByRoleButton(mockCryptoCurrenciesData[0].name));

      expect(
        screen.queryByTestId(BuildQuoteSelectors.AMOUNT_KEYPAD_BOTTOM_SHEET),
      ).not.toBeOnTheScreen();
      expect(mockNavigate).toHaveBeenCalledWith(
        ...createTokenSelectModalNavigationDetails({
          tokens: mockCryptoCurrenciesData,
        }),
      );
    });

    it('closes the amount keypad before opening the payment method selector', () => {
      render(BuildQuote);
      const denomSymbol =
        mockUseFiatCurrenciesValues.currentFiatCurrency?.denomSymbol;

      fireEvent.press(getByRoleButton(`${denomSymbol}0`));
      expect(
        screen.getByTestId(BuildQuoteSelectors.AMOUNT_KEYPAD_BOTTOM_SHEET),
      ).toBeOnTheScreen();

      fireEvent.press(getByRoleButton('Change'));

      expect(
        screen.queryByTestId(BuildQuoteSelectors.AMOUNT_KEYPAD_BOTTOM_SHEET),
      ).not.toBeOnTheScreen();
      expect(mockNavigate).toHaveBeenCalledWith(
        'RampModals',
        expect.objectContaining({
          screen: 'RampPaymentMethodSelectorModal',
        }),
      );
    });

    it('removes the hardware back listener on unmount', () => {
      const mockRemove = jest.fn();
      jest
        .spyOn(BackHandler, 'addEventListener')
        .mockReturnValue({ remove: mockRemove });

      const { unmount } = render(BuildQuote);
      unmount();

      expect(mockRemove).toHaveBeenCalled();
    });

    it('does not reset the amount when switching assets in the buy flow', () => {
      const AssetSwitcher = () => {
        const [, setSelectedAssetVersion] = React.useState(0);

        return (
          <>
            <Pressable
              testID="switch-asset"
              onPress={() => {
                mockUseRampSDKValues = {
                  ...mockUseRampSDKValues,
                  selectedAsset: mockCryptoCurrenciesData[1],
                };
                setSelectedAssetVersion((version) => version + 1);
              }}
            >
              <Text>Switch asset</Text>
            </Pressable>
            <BuildQuote />
          </>
        );
      };

      render(AssetSwitcher);
      const symbol =
        mockUseFiatCurrenciesValues.currentFiatCurrency?.denomSymbol;
      const validAmount = VALID_AMOUNT.toString();

      fireEvent.press(getByRoleButton(`${symbol}0`));
      fireEvent.press(getByRoleButton(validAmount));
      expect(
        screen.getByTestId(BuildQuoteSelectors.AMOUNT_INPUT),
      ).toHaveTextContent(`${symbol}${validAmount}`);

      fireEvent.press(screen.getByTestId('switch-asset'));

      // The reset is sell-only, so the buy flow keeps the entered fiat amount.
      expect(
        screen.getByTestId(BuildQuoteSelectors.AMOUNT_INPUT),
      ).toHaveTextContent(`${symbol}${validAmount}`);
    });
  });

  describe('Amount to sell input', () => {
    beforeEach(() => {
      mockUseRampSDKValues.isBuy = false;
      mockUseRampSDKValues.isSell = true;
    });

    afterEach(() => {
      jest
        .mocked(useBalance)
        .mockImplementation(
          () => mockUseBalanceValues as ReturnType<typeof useBalance>,
        );
    });

    it('opens the amount keypad bottom sheet when the sell amount input is pressed', () => {
      render(BuildQuote);
      const symbol = mockUseRampSDKValues.selectedAsset?.symbol;

      expect(
        screen.queryByTestId(BuildQuoteSelectors.AMOUNT_KEYPAD_BOTTOM_SHEET),
      ).not.toBeOnTheScreen();

      fireEvent.press(getByRoleButton(`0 ${symbol}`));

      expect(
        screen.getByTestId(BuildQuoteSelectors.AMOUNT_KEYPAD_BOTTOM_SHEET),
      ).toBeOnTheScreen();
    });

    it('closes the amount keypad before opening the fiat selector in sell mode', () => {
      render(BuildQuote);
      const symbol = mockUseRampSDKValues.selectedAsset?.symbol;

      fireEvent.press(getByRoleButton(`0 ${symbol}`));
      expect(
        screen.getByTestId(BuildQuoteSelectors.AMOUNT_KEYPAD_BOTTOM_SHEET),
      ).toBeOnTheScreen();

      fireEvent.press(getByRoleButton(mockFiatCurrenciesData[0].symbol));

      expect(
        screen.queryByTestId(BuildQuoteSelectors.AMOUNT_KEYPAD_BOTTOM_SHEET),
      ).not.toBeOnTheScreen();
      expect(mockNavigate).toHaveBeenCalledWith(
        ...createFiatSelectorModalNavigationDetails({
          currencies: mockFiatCurrenciesData,
        }),
      );
    });

    it('updates the amount input', () => {
      render(BuildQuote);
      const initialAmount = '0';
      const validAmount = VALID_AMOUNT.toString();
      const symbol = mockUseRampSDKValues.selectedAsset?.symbol;
      fireEvent.press(getByRoleButton(`${initialAmount} ${symbol}`));
      fireEvent.press(getByRoleButton(validAmount));
      expect(getByRoleButton(`${validAmount} ${symbol}`)).toBeTruthy();
    });

    it('validates the max limit', () => {
      render(BuildQuote);
      const initialAmount = '0';
      const invalidMaxAmount = (MAX_LIMIT + 1).toString();
      const symbol = mockUseRampSDKValues.selectedAsset?.symbol;
      fireEvent.press(getByRoleButton(`${initialAmount} ${symbol}`));
      fireEvent.press(getByRoleButton(invalidMaxAmount));
      expect(
        screen.getByText('Enter a smaller amount to continue'),
      ).toBeTruthy();
    });

    it('validates the min limit', () => {
      render(BuildQuote);
      const initialAmount = '0';
      const invalidMinAmount = (MIN_LIMIT - 1).toString();
      const symbol = mockUseRampSDKValues.selectedAsset?.symbol;
      fireEvent.press(getByRoleButton(`${initialAmount} ${symbol}`));
      fireEvent.press(getByRoleButton(invalidMinAmount));
      expect(
        screen.getByText('Enter a larger amount to continue'),
      ).toBeTruthy();
    });

    it('validates the insufficient balance', () => {
      mockUseLimitsValues.limits = {
        ...mockUseLimitsValues.limits,
        maxAmount: 10,
      } as Limits;

      mockUseBalanceValues.balanceBN = toTokenMinimalUnit(
        '5',
        mockUseRampSDKValues.selectedAsset?.decimals || 18,
      );
      render(BuildQuote);
      const initialAmount = '0';
      const overBalanceAmout = '6';
      const symbol = mockUseRampSDKValues.selectedAsset?.symbol;
      fireEvent.press(getByRoleButton(`${initialAmount} ${symbol}`));
      fireEvent.press(getByRoleButton(overBalanceAmout));
      expect(
        screen.getByText('This amount is higher than your balance'),
      ).toBeTruthy();
    });

    it('does not show insufficient balance error when amount is 0', () => {
      mockUseLimitsValues.limits = {
        ...mockUseLimitsValues.limits,
        maxAmount: 10,
      } as Limits;

      mockUseBalanceValues.balanceBN = toTokenMinimalUnit(
        '0',
        mockUseRampSDKValues.selectedAsset?.decimals || 18,
      );
      render(BuildQuote);
      const initialAmount = '0';
      const symbol = mockUseRampSDKValues.selectedAsset?.symbol;
      fireEvent.press(getByRoleButton(`${initialAmount} ${symbol}`));
      expect(
        screen.queryByText('This amount is higher than your balance'),
      ).not.toBeOnTheScreen();
    });

    it('updates the amount input with quick amount buttons', () => {
      render(BuildQuote);
      const initialAmount = '0';

      mockUseBalanceValues.balanceBN = toTokenMinimalUnit(
        '1',
        mockUseRampSDKValues.selectedAsset?.decimals || 18,
      );
      const symbol = mockUseRampSDKValues.selectedAsset?.symbol;
      fireEvent.press(getByRoleButton(`${initialAmount} ${symbol}`));
      fireEvent.press(getByRoleButton('25%'));
      expect(getByRoleButton(`0.25 ${symbol}`)).toBeTruthy();
      expect(
        screen.getByTestId(BuildQuoteSelectors.AMOUNT_KEYPAD_CONFIRM_BUTTON),
      ).toBeOnTheScreen();
      expect(
        screen.queryByRole('button', { name: 'Max' }),
      ).not.toBeOnTheScreen();
    });

    it('sets max amount from quick amount when amount is zero', () => {
      render(BuildQuote);

      mockUseBalanceValues.balanceBN = toTokenMinimalUnit(
        '1',
        mockUseRampSDKValues.selectedAsset?.decimals || 18,
      );
      const symbol = mockUseRampSDKValues.selectedAsset?.symbol;
      fireEvent.press(getByRoleButton(`0 ${symbol}`));
      fireEvent.press(getByRoleButton('Max'));
      expect(getByRoleButton(`1 ${symbol}`)).toBeTruthy();
      expect(
        screen.getByTestId(BuildQuoteSelectors.AMOUNT_KEYPAD_CONFIRM_BUTTON),
      ).toBeOnTheScreen();
    });

    it('replaces quick amounts with Done confirm when a sell amount is entered', () => {
      mockUseBalanceValues.balanceBN = toTokenMinimalUnit(
        '1',
        mockUseRampSDKValues.selectedAsset?.decimals || 18,
      );
      render(BuildQuote);
      const symbol = mockUseRampSDKValues.selectedAsset?.symbol;

      fireEvent.press(getByRoleButton(`0 ${symbol}`));

      expect(getByRoleButton('25%')).toBeOnTheScreen();
      expect(
        screen.queryByTestId(BuildQuoteSelectors.AMOUNT_KEYPAD_CONFIRM_BUTTON),
      ).not.toBeOnTheScreen();

      fireEvent.press(getByRoleButton('1'));

      expect(
        screen.queryByRole('button', { name: '25%' }),
      ).not.toBeOnTheScreen();
      expect(
        screen.getByTestId(BuildQuoteSelectors.AMOUNT_KEYPAD_CONFIRM_BUTTON),
      ).toBeOnTheScreen();
    });

    it('updates the amount input up to the max considering gas for native asset', () => {
      const initialAmount = '0';
      const quickAmount = 'Max';
      mockUseRampSDKValues = {
        ...mockUseRampSDKInitialValues,
        isBuy: false,
        isSell: true,
        selectedAsset: {
          ...mockCryptoCurrenciesData[0],
          address: NATIVE_ADDRESS,
        },
      };

      mockUseBalanceValues = {
        balance: '1',
        balanceFiat: '$1.00',
        balanceBN: toTokenMinimalUnit(
          '1',
          mockUseRampSDKValues.selectedAsset?.decimals || 18,
        ),
      };
      mockUseRampSellGasFeeValue = {
        status: 'ready',
        gasFeeWei: toTokenMinimalUnit(
          '0.27',
          mockUseRampSDKValues.selectedAsset?.decimals || 18,
        ),
      };
      render(BuildQuote);
      const symbol = mockUseRampSDKValues.selectedAsset?.symbol;
      fireEvent.press(getByRoleButton(`${initialAmount} ${symbol}`));
      fireEvent.press(getByRoleButton(quickAmount));
      expect(getByRoleButton(`0.73 ${symbol}`)).toBeTruthy();
    });

    it('updates the amount input up to the percentage considering gas', () => {
      const initialAmount = '0';
      mockUseRampSDKValues = {
        ...mockUseRampSDKInitialValues,
        isBuy: false,
        isSell: true,
        selectedAsset: {
          ...mockCryptoCurrenciesData[0],
          address: NATIVE_ADDRESS,
        },
      };

      mockUseBalanceValues = {
        balance: '1',
        balanceFiat: '$1.00',
        balanceBN: toTokenMinimalUnit(
          '1',
          mockUseRampSDKValues.selectedAsset?.decimals || 18,
        ),
      };
      mockUseRampSellGasFeeValue = {
        status: 'ready',
        gasFeeWei: toTokenMinimalUnit(
          '0.27',
          mockUseRampSDKValues.selectedAsset?.decimals || 18,
        ),
      };
      render(BuildQuote);
      const symbol = mockUseRampSDKValues.selectedAsset?.symbol;
      fireEvent.press(getByRoleButton(`${initialAmount} ${symbol}`));
      fireEvent.press(getByRoleButton('75%'));
      expect(getByRoleButton(`0.73 ${symbol}`)).toBeTruthy();

      // Quick percentages are replaced by Done once an amount is set.
      for (let i = 0; i < 4; i++) {
        fireEvent.press(
          screen.getByTestId(BuildQuoteSelectors.KEYPAD_DELETE_BUTTON),
        );
      }

      fireEvent.press(getByRoleButton('50%'));
      expect(getByRoleButton(`0.5 ${symbol}`)).toBeTruthy();
    });

    it('sets native Max to balance minus the node reservation', () => {
      mockUseRampSDKValues = {
        ...mockUseRampSDKInitialValues,
        isBuy: false,
        isSell: true,
        selectedAsset: {
          ...mockCryptoCurrenciesData[0],
          address: NATIVE_ADDRESS,
          decimals: 18,
        },
      };
      mockUseBalanceValues = {
        balance: '1',
        balanceFiat: '$1.00',
        balanceBN: 10n ** 18n,
      };
      mockUseRampSellGasFeeValue = {
        status: 'ready',
        gasFeeWei: 409_200_000_000_000n,
      };

      render(BuildQuote);
      fireEvent.press(getByRoleButton('0 ETH'));
      fireEvent.press(getByRoleButton('Max'));

      expect(getByRoleButton('0.9995908 ETH')).toBeOnTheScreen();
    });

    it('estimates the native shape with the unfunded recipient and one wei', () => {
      mockUseRampSDKValues = {
        ...mockUseRampSDKInitialValues,
        isBuy: false,
        isSell: true,
        selectedAsset: {
          ...mockCryptoCurrenciesData[0],
          address: NATIVE_ADDRESS,
          decimals: 18,
        },
      };

      render(BuildQuote);

      expect(useRampSellGasFee).toHaveBeenCalledWith(
        expect.objectContaining({
          chainId: '0x1',
          networkClientId: 'mainnet',
          level: GasFeeEstimateLevel.High,
          transaction: expect.objectContaining({
            to: mockRecipient,
            value: '0x1',
          }),
        }),
      );
    });

    it('skips the estimate when the selected address is not an EVM address', () => {
      mockUseRampSDKValues = {
        ...mockUseRampSDKInitialValues,
        isBuy: false,
        isSell: true,
        selectedAddress: 'bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh',
      };

      expect(() => render(BuildQuote)).not.toThrow();

      expect(useRampSellGasFee).toHaveBeenLastCalledWith(
        expect.objectContaining({ transaction: undefined }),
      );
    });

    it('disables native Max while the estimate is loading or failed', () => {
      mockUseRampSDKValues = {
        ...mockUseRampSDKInitialValues,
        isBuy: false,
        isSell: true,
        selectedAsset: {
          ...mockCryptoCurrenciesData[0],
          address: NATIVE_ADDRESS,
          decimals: 18,
        },
      };
      mockUseRampSellGasFeeValue = { status: 'loading' };

      const { unmount } = render(BuildQuote);
      fireEvent.press(getByRoleButton('0 ETH'));

      expect(getByRoleButton('Max')).toBeDisabled();
      expect(getByRoleButton('25%')).toBeEnabled();
      unmount();

      mockUseRampSellGasFeeValue = { status: 'error' };
      render(BuildQuote);
      fireEvent.press(getByRoleButton('0 ETH'));

      expect(getByRoleButton('Max')).toBeDisabled();

      fireEvent.press(getByRoleButton('1'));

      expect(
        screen.getByText(
          "We couldn't estimate the network fee. You'll review it before you send.",
        ),
      ).toBeOnTheScreen();
    });

    it('disables native Max when the balance does not cover the fee', () => {
      mockUseRampSDKValues = {
        ...mockUseRampSDKInitialValues,
        isBuy: false,
        isSell: true,
        selectedAsset: {
          ...mockCryptoCurrenciesData[0],
          address: NATIVE_ADDRESS,
          decimals: 18,
        },
      };
      mockUseBalanceValues = {
        balance: '0.000000000000001',
        balanceFiat: undefined,
        balanceBN: 1000n,
      };
      mockUseRampSellGasFeeValue = { status: 'ready', gasFeeWei: 5000n };

      render(BuildQuote);
      fireEvent.press(getByRoleButton('0 ETH'));

      expect(getByRoleButton('Max')).toBeDisabled();
      fireEvent.press(getByRoleButton('Max'));
      expect(getByRoleButton('0 ETH')).toBeOnTheScreen();
    });

    it('disables native Max once the estimate goes stale', () => {
      mockUseRampSDKValues = {
        ...mockUseRampSDKInitialValues,
        isBuy: false,
        isSell: true,
        selectedAsset: {
          ...mockCryptoCurrenciesData[0],
          address: NATIVE_ADDRESS,
          decimals: 18,
        },
      };
      mockUseBalanceValues = {
        balance: '1',
        balanceFiat: '$1.00',
        balanceBN: 10n ** 18n,
      };
      mockUseRampSellGasFeeValue = {
        status: 'ready',
        gasFeeWei: 409_200_000_000_000n,
      };

      const { unmount } = render(BuildQuote);
      fireEvent.press(getByRoleButton('0 ETH'));
      expect(getByRoleButton('Max')).toBeEnabled();
      unmount();

      mockUseRampSellGasFeeValue = { status: 'error' };
      render(BuildQuote);
      fireEvent.press(getByRoleButton('0 ETH'));

      expect(getByRoleButton('Max')).toBeDisabled();
    });

    it('does not fall back to a fixed gas value when the ERC-20 estimate fails', () => {
      mockUseBalanceValues = {
        balance: '5',
        balanceFiat: '$5.00',
        balanceBN: toTokenMinimalUnit('5', 18),
      };
      jest
        .mocked(useBalance)
        .mockImplementation((asset) =>
          asset?.address === NATIVE_ADDRESS
            ? { balance: '0', balanceFiat: undefined, balanceBN: 0n }
            : (mockUseBalanceValues as ReturnType<typeof useBalance>),
        );
      mockUseRampSellGasFeeValue = { status: 'error' };

      render(BuildQuote);
      fireEvent.press(getByRoleButton('0 ETH'));
      fireEvent.press(getByRoleButton('1'));

      expect(
        screen.queryByText(
          "You don't have enough ETH to cover the network fees.",
        ),
      ).not.toBeOnTheScreen();
      expect(
        screen.getByText(
          "We couldn't estimate the network fee. You'll review it before you send.",
        ),
      ).toBeOnTheScreen();
    });

    it('estimates ERC-20 transfer calldata with a one-unit amount', () => {
      const tokenAddress = '0x2222222222222222222222222222222222222222';
      mockUseRampSDKValues.selectedAsset = {
        ...mockCryptoCurrenciesData[0],
        address: tokenAddress,
      };
      render(BuildQuote);

      const expectedData = generateTransferData('transfer', {
        toAddress: mockRecipient,
        amount: bigIntToHex(1n),
      });

      expect(useRampSellGasFee).toHaveBeenCalledWith(
        expect.objectContaining({
          networkClientId: 'mainnet',
          chainId: '0x1',
          level: GasFeeEstimateLevel.High,
          transaction: expect.objectContaining({
            to: tokenAddress,
            value: '0x0',
            data: expectedData,
          }),
        }),
      );

      fireEvent.press(getByRoleButton('0 ETH'));
      fireEvent.press(getByRoleButton('1'));

      const lastCall = jest.mocked(useRampSellGasFee).mock.lastCall?.[0];
      expect(lastCall?.transaction?.data).toBe(expectedData);
    });

    it('reads the native balance on the asset chain for ERC-20 sells', () => {
      mockUseBalanceValues = {
        balance: '5',
        balanceFiat: '$5.00',
        balanceBN: toTokenMinimalUnit('5', 18),
      };
      jest
        .mocked(useBalance)
        .mockImplementation((asset) =>
          asset?.address === NATIVE_ADDRESS
            ? { balance: '0', balanceFiat: undefined, balanceBN: 1n }
            : (mockUseBalanceValues as ReturnType<typeof useBalance>),
        );
      mockUseRampSellGasFeeValue = { status: 'ready', gasFeeWei: 2n };

      render(BuildQuote);

      expect(useBalance).toHaveBeenCalledWith({
        address: NATIVE_ADDRESS,
        decimals: 18,
        chainId: '0x1',
      });

      fireEvent.press(getByRoleButton('0 ETH'));
      fireEvent.press(getByRoleButton('1'));

      expect(
        screen.getByText(
          "You don't have enough ETH to cover the network fees.",
        ),
      ).toBeOnTheScreen();
    });

    it('does not estimate for buy', () => {
      mockUseRampSDKValues = {
        ...mockUseRampSDKInitialValues,
        isBuy: true,
        isSell: false,
      };

      render(BuildQuote);

      expect(useRampSellGasFee).toHaveBeenCalledWith(
        expect.objectContaining({
          level: GasFeeEstimateLevel.High,
          transaction: undefined,
        }),
      );
    });

    describe('non-EVM asset', () => {
      const solanaNetwork = {
        ...mockCryptoCurrenciesData[0].network,
        chainId: SolScope.Mainnet,
        chainName: 'Solana',
        shortName: 'SOL',
      };

      beforeEach(() => {
        mockUseRampSellGasFeeValue = {
          status: 'ready',
          gasFeeWei: toTokenMinimalUnit('0.27', 9),
        };
      });

      afterEach(() => {
        jest
          .mocked(useBalance)
          .mockImplementation(
            () => mockUseBalanceValues as ReturnType<typeof useBalance>,
          );
      });

      it('sets max to the full native balance without subtracting EVM gas', () => {
        mockUseRampSDKValues = {
          ...mockUseRampSDKInitialValues,
          isBuy: false,
          isSell: true,
          selectedAsset: {
            ...mockCryptoCurrenciesData[0],
            symbol: 'SOL',
            decimals: 9,
            address: NATIVE_ADDRESS,
            network: solanaNetwork,
          },
        };
        mockUseBalanceValues = {
          balance: '1 SOL',
          balanceFiat: undefined,
          balanceBN: toTokenMinimalUnit('1', 9),
        };

        render(BuildQuote);
        fireEvent.press(getByRoleButton('0 SOL'));
        fireEvent.press(getByRoleButton('Max'));

        expect(getByRoleButton('1 SOL')).toBeOnTheScreen();
      });

      it('does not show the EVM network fee error for a non-EVM token', () => {
        mockUseLimitsValues.limits = {
          ...mockUseLimitsValues.limits,
          maxAmount: 10,
        } as Limits;
        mockUseRampSDKValues = {
          ...mockUseRampSDKInitialValues,
          isBuy: false,
          isSell: true,
          selectedAsset: {
            ...mockCryptoCurrenciesData[0],
            symbol: 'USDC',
            decimals: 6,
            address: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
            network: solanaNetwork,
          },
        };
        jest.mocked(useBalance).mockImplementation((asset) =>
          asset?.address === NATIVE_ADDRESS
            ? { balance: '0', balanceFiat: undefined, balanceBN: 0n }
            : {
                balance: '5 USDC',
                balanceFiat: undefined,
                balanceBN: toTokenMinimalUnit('5', 6),
              },
        );

        render(BuildQuote);
        fireEvent.press(getByRoleButton('0 USDC'));
        fireEvent.press(getByRoleButton(VALID_AMOUNT.toString()));

        expect(
          screen.queryByText(/enough .* to cover the network fees/),
        ).not.toBeOnTheScreen();
      });
    });

    it('resets the sell amount when switching assets', () => {
      const AssetSwitcher = () => {
        const [, setSelectedAssetVersion] = React.useState(0);

        return (
          <>
            <Pressable
              testID="switch-asset"
              onPress={() => {
                mockUseRampSDKValues = {
                  ...mockUseRampSDKValues,
                  selectedAsset: mockCryptoCurrenciesData[1],
                };
                mockUseBalanceValues.balanceBN = toTokenMinimalUnit(
                  '5.36385',
                  mockCryptoCurrenciesData[1].decimals || 18,
                );
                setSelectedAssetVersion((version) => version + 1);
              }}
            >
              <Text>Switch asset</Text>
            </Pressable>
            <BuildQuote />
          </>
        );
      };

      render(AssetSwitcher);
      const initialSymbol = mockUseRampSDKValues.selectedAsset?.symbol;

      fireEvent.press(getByRoleButton(`0 ${initialSymbol}`));
      fireEvent.press(getByRoleButton('50%'));

      expect(
        screen.getByTestId(BuildQuoteSelectors.AMOUNT_INPUT),
      ).not.toHaveTextContent(`0 ${initialSymbol}`);

      fireEvent.press(screen.getByTestId('switch-asset'));

      expect(
        screen.getByTestId(BuildQuoteSelectors.AMOUNT_INPUT),
      ).toHaveTextContent(`0 ${mockCryptoCurrenciesData[1].symbol}`);
    });

    it('does not reset the sell amount on re-render when the asset is unchanged', () => {
      const Rerenderer = () => {
        const [, setVersion] = React.useState(0);

        return (
          <>
            <Pressable
              testID="force-rerender"
              onPress={() => setVersion((version) => version + 1)}
            >
              <Text>Re-render</Text>
            </Pressable>
            <BuildQuote />
          </>
        );
      };

      render(Rerenderer);
      const symbol = mockUseRampSDKValues.selectedAsset?.symbol;

      fireEvent.press(getByRoleButton(`0 ${symbol}`));
      fireEvent.press(getByRoleButton('50%'));
      expect(
        screen.getByTestId(BuildQuoteSelectors.AMOUNT_INPUT),
      ).not.toHaveTextContent(`0 ${symbol}`);

      fireEvent.press(screen.getByTestId('force-rerender'));

      // Same asset key on re-render: the guard prevents a spurious reset, which
      // is the same mechanism that preserves an intent/deeplink amount on mount.
      expect(
        screen.getByTestId(BuildQuoteSelectors.AMOUNT_INPUT),
      ).not.toHaveTextContent(`0 ${symbol}`);
    });

    it('clears the amount when the keyboard is freshly opened', () => {
      render(BuildQuote);
      const symbol = mockUseRampSDKValues.selectedAsset?.symbol;

      fireEvent.press(screen.getByTestId(BuildQuoteSelectors.AMOUNT_INPUT));
      fireEvent.press(getByRoleButton('1'));
      fireEvent.press(getByRoleButton('0'));
      fireEvent.press(getByRoleButton('0'));
      fireEvent.press(getByRoleButton('Done'));

      expect(
        screen.getByTestId(BuildQuoteSelectors.AMOUNT_INPUT),
      ).toHaveTextContent(`100 ${symbol}`);

      fireEvent.press(screen.getByTestId(BuildQuoteSelectors.AMOUNT_INPUT));
      fireEvent.press(getByRoleButton('2'));

      expect(
        screen.getByTestId(BuildQuoteSelectors.AMOUNT_INPUT),
      ).toHaveTextContent(`2 ${symbol}`);
    });
  });

  //
  // SUBMIT BUTTON TEST
  //
  it('Directs the user to the quotes page with correct parameters', () => {
    render(BuildQuote);

    const submitBtn = getByRoleButton('Get quotes');
    expect(submitBtn).toBeTruthy();
    expect(submitBtn).toBeDisabled();

    const initialAmount = '0';
    const validAmount = VALID_AMOUNT.toString();
    const denomSymbol =
      mockUseFiatCurrenciesValues.currentFiatCurrency?.denomSymbol;
    fireEvent.press(getByRoleButton(`${denomSymbol}${initialAmount}`));
    fireEvent.press(getByRoleButton(validAmount));
    fireEvent.press(getByRoleButton('Done'));
    expect(submitBtn).toBeEnabled();

    fireEvent.press(submitBtn);

    expect(mockNavigate).toHaveBeenCalledWith(Routes.RAMP.QUOTES, {
      amount: VALID_AMOUNT,
      asset: mockUseRampSDKValues.selectedAsset,
      fiatCurrency: mockUseFiatCurrenciesValues.currentFiatCurrency,
    });

    expect(mockTrackEvent).toHaveBeenCalledWith('ONRAMP_QUOTES_REQUESTED', {
      amount: VALID_AMOUNT,
      currency_source: mockUseFiatCurrenciesValues?.currentFiatCurrency?.symbol,
      currency_destination: mockUseRampSDKValues?.selectedAsset?.symbol,
      currency_destination_symbol: mockUseRampSDKValues?.selectedAsset?.symbol,
      currency_destination_network:
        mockUseRampSDKValues?.selectedAsset?.network.shortName,
      payment_method_id: mockUsePaymentMethodsValues.currentPaymentMethod?.id,
      chain_id_destination: '1',
      location: 'Amount to Buy Screen',
    });

    expect(trace).toHaveBeenCalledWith({
      name: TraceName.RampQuoteLoading,
      tags: {
        rampType: RampType.BUY,
      },
    });
  });

  it('Directs the user to the sell quotes page with correct parameters', () => {
    mockUseRampSDKValues.rampType = RampType.SELL;
    mockUseRampSDKValues.isBuy = false;
    mockUseRampSDKValues.isSell = true;
    render(BuildQuote);

    const submitBtn = getByRoleButton('Get quotes');
    expect(submitBtn).toBeTruthy();
    expect(submitBtn).toBeDisabled();

    const initialAmount = '0';
    const validAmount = VALID_AMOUNT.toString();
    const symbol = mockUseRampSDKValues.selectedAsset?.symbol;
    fireEvent.press(getByRoleButton(`${initialAmount} ${symbol}`));
    fireEvent.press(getByRoleButton(validAmount));
    fireEvent.press(getByRoleButton('Done'));
    expect(submitBtn).toBeEnabled();

    fireEvent.press(submitBtn);

    expect(mockNavigate).toHaveBeenCalledWith(Routes.RAMP.QUOTES, {
      amount: validAmount,
      asset: mockUseRampSDKValues.selectedAsset,
      fiatCurrency: mockUseFiatCurrenciesValues.currentFiatCurrency,
    });

    expect(mockTrackEvent).toHaveBeenCalledWith('OFFRAMP_QUOTES_REQUESTED', {
      amount: VALID_AMOUNT,
      currency_source: mockUseRampSDKValues?.selectedAsset?.symbol,
      currency_source_symbol: mockUseRampSDKValues?.selectedAsset?.symbol,
      currency_source_network:
        mockUseRampSDKValues?.selectedAsset?.network?.shortName,
      currency_destination:
        mockUseFiatCurrenciesValues?.currentFiatCurrency?.symbol,
      payment_method_id: mockUsePaymentMethodsValues.currentPaymentMethod?.id,
      chain_id_source: '1',
      location: 'Amount to Sell Screen',
    });

    expect(trace).toHaveBeenCalledWith({
      name: TraceName.RampQuoteLoading,
      tags: {
        rampType: RampType.SELL,
      },
    });
  });

  describe('Stellar Max quick amount', () => {
    let savedBalanceBN: bigint | null | undefined;
    let savedOffRampNonEvmEnabled: boolean;

    beforeEach(() => {
      savedBalanceBN = mockUseBalanceValues.balanceBN;
      savedOffRampNonEvmEnabled = mockUseOffRampNonEvmEnabled();

      mockUseRampSDKValues.rampType = RampType.SELL;
      mockUseRampSDKValues.isBuy = false;
      mockUseRampSDKValues.isSell = true;
      mockUseRampSDKValues.selectedAsset = mockStellarAsset;
      mockUseOffRampNonEvmEnabled.mockReturnValue(true);
      mockUseBalanceValues.balanceBN = toTokenMinimalUnit(
        '10',
        mockStellarAsset.decimals,
      );
    });

    afterEach(() => {
      mockUseBalanceValues.balanceBN = savedBalanceBN;
      mockUseOffRampNonEvmEnabled.mockReturnValue(savedOffRampNonEvmEnabled);
    });

    it('uses the Stellar Snap max (balance minus reserve and fee) for Max', async () => {
      (getMaxSendableAmountMultichain as jest.Mock).mockResolvedValue({
        amount: '7.5',
      });

      render(BuildQuote);

      const symbol = mockStellarAsset.symbol;
      fireEvent.press(getByRoleButton(`0 ${symbol}`));
      fireEvent.press(getByRoleButton('Max'));

      await waitFor(() => {
        expect(
          getByRoleButton(new RegExp(`7\\.5.*${symbol}`)),
        ).toBeOnTheScreen();
      });
      expect(getMaxSendableAmountMultichain).toHaveBeenCalled();
    });
  });

  describe('Tron Max quick amount race condition', () => {
    let savedBalanceBN: bigint | null | undefined;
    let savedOffRampNonEvmEnabled: boolean;

    beforeEach(() => {
      // Save state
      savedBalanceBN = mockUseBalanceValues.balanceBN;
      savedOffRampNonEvmEnabled = mockUseOffRampNonEvmEnabled();

      mockUseRampSDKValues.rampType = RampType.SELL;
      mockUseRampSDKValues.isBuy = false;
      mockUseRampSDKValues.isSell = true;
      mockUseRampSDKValues.selectedAsset = mockTronAsset;
      mockUseOffRampNonEvmEnabled.mockReturnValue(true);
      // Update balance to use Tron's 8 decimals
      mockUseBalanceValues.balanceBN = toTokenMinimalUnit(
        '5.36385',
        mockTronAsset.decimals,
      );
    });

    afterEach(() => {
      // Restore state
      mockUseBalanceValues.balanceBN = savedBalanceBN;
      mockUseOffRampNonEvmEnabled.mockReturnValue(savedOffRampNonEvmEnabled);
    });

    it('discards Max result when user presses another quick amount during Max request', async () => {
      let maxResolve!: (value: { amount: string }) => void;
      const maxPromise = new Promise<{ amount: string }>((resolve) => {
        maxResolve = resolve;
      });

      (getMaxSendableAmountMultichain as jest.Mock).mockReturnValue(maxPromise);

      render(BuildQuote);

      // Open keypad
      const symbol = mockTronAsset.symbol;
      fireEvent.press(getByRoleButton(`0 ${symbol}`));

      // Press Max (100%)
      fireEvent.press(getByRoleButton('Max'));

      // While Max is resolving, press 75%
      fireEvent.press(getByRoleButton('75%'));

      // Resolve Max with a value and wait for it to settle
      await act(async () => {
        maxResolve({ amount: '1000' });
        await maxPromise;
      });

      // Amount should be 75% of balance, not the Max result
      const balanceBN = mockUseBalanceValues.balanceBN as bigint;
      const expected75 = (balanceBN * 75n) / 100n;
      const expectedAmount = fromTokenMinimalUnitString(
        expected75.toString(10),
        mockTronAsset.decimals,
      );

      await waitFor(() => {
        expect(
          getByRoleButton(new RegExp(`${expectedAmount}.*${symbol}`)),
        ).toBeOnTheScreen();
      });
    });

    it('discards Max result when user inputs keypad value during Max request', async () => {
      let maxResolve!: (value: { amount: string }) => void;
      const maxPromise = new Promise<{ amount: string }>((resolve) => {
        maxResolve = resolve;
      });

      (getMaxSendableAmountMultichain as jest.Mock).mockReturnValue(maxPromise);

      render(BuildQuote);

      // Open keypad
      const symbol = mockTronAsset.symbol;
      fireEvent.press(getByRoleButton(`0 ${symbol}`));

      // Press Max (100%)
      fireEvent.press(getByRoleButton('Max'));

      // While Max is resolving, user types a number
      fireEvent.press(getByRoleButton('5'));

      // Resolve Max with a different value and wait for it to settle
      await act(async () => {
        maxResolve({ amount: '1000' });
        await maxPromise;
      });

      // Amount should be the user's input (5), not the Max result
      // Use exact match to ensure it's the typed value, not the fallback 5.36385
      await waitFor(() => {
        expect(getByRoleButton(`5 ${symbol}`)).toBeOnTheScreen();
      });
    });

    it('falls back to balance-based calculation when Snap returns undefined', async () => {
      (getMaxSendableAmountMultichain as jest.Mock).mockResolvedValue(
        undefined,
      );

      render(BuildQuote);

      // Open keypad
      const symbol = mockTronAsset.symbol;
      fireEvent.press(getByRoleButton(`0 ${symbol}`));

      // Press Max (100%)
      fireEvent.press(getByRoleButton('Max'));

      // Amount should be 100% of balance (balance-based fallback)
      const balanceBN = mockUseBalanceValues.balanceBN as bigint;
      const expectedAmount = fromTokenMinimalUnitString(
        balanceBN.toString(10),
        mockTronAsset.decimals,
      );

      await waitFor(() => {
        expect(
          getByRoleButton(new RegExp(`${expectedAmount}.*${symbol}`)),
        ).toBeOnTheScreen();
      });
    });

    it('falls back to balance-based calculation when Snap returns empty result', async () => {
      (getMaxSendableAmountMultichain as jest.Mock).mockResolvedValue({});

      render(BuildQuote);

      // Open keypad
      const symbol = mockTronAsset.symbol;
      fireEvent.press(getByRoleButton(`0 ${symbol}`));

      // Press Max (100%)
      fireEvent.press(getByRoleButton('Max'));

      // Amount should be 100% of balance (balance-based fallback)
      const balanceBN = mockUseBalanceValues.balanceBN as bigint;
      const expectedAmount = fromTokenMinimalUnitString(
        balanceBN.toString(10),
        mockTronAsset.decimals,
      );

      await waitFor(() => {
        expect(
          getByRoleButton(new RegExp(`${expectedAmount}.*${symbol}`)),
        ).toBeOnTheScreen();
      });
    });
  });
});
