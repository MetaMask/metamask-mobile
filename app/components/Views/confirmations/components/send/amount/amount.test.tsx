import React from 'react';
import { StyleSheet } from 'react-native';
import { fireEvent, waitFor } from '@testing-library/react-native';
import { merge } from 'lodash';

import { mockTheme } from '../../../../../../util/theme';
import renderWithProvider, {
  ProviderValues,
} from '../../../../../../util/test/renderWithProvider';
import {
  ETHEREUM_ADDRESS,
  MOCK_NFT1155,
  MOCK_NFT721,
  SOLANA_ASSET,
  TOKEN_ADDRESS_MOCK_1,
  evmSendStateMock,
  solanaSendStateMock,
} from '../../../__mocks__/send.mock';
import { useAmountSelectionMetrics } from '../../../hooks/send/metrics/useAmountSelectionMetrics';
import {
  getNarrowCurrencyAffix,
  useCurrencyConversions,
} from '../../../hooks/send/useCurrencyConversions';
import I18n from '../../../../../../../locales/i18n';
import { useSendContext } from '../../../context/send-context';
import { useParams } from '../../../../../../util/navigation/navUtils';
import { InitSendLocation } from '../../../constants/send';
import { Amount } from './amount';
import { getFontSizeForInputLength } from '../../../../../../component-library/components-temp/AnimatedAmountDisplay';
import { getFormatters } from '../../../../../../components/hooks/useFormatters';
import { fromHexWithDecimals } from '../../../utils/send';

jest.mock('../../../context/send-context', () => ({
  useSendContext: jest.fn(),
}));

jest.mock('../../../hooks/send/useCurrencyConversions', () => ({
  ...jest.requireActual('../../../hooks/send/useCurrencyConversions'),
  useCurrencyConversions: jest.fn(),
}));

jest.mock('../../../hooks/send/useSendNavbar', () => ({
  useSendNavbar: () => ({
    Amount: { header: () => null },
    Asset: { header: () => null },
    Recipient: { header: () => null },
  }),
}));

jest.mock('../../../hooks/send/useRouteParams', () => ({
  useRouteParams: jest.fn().mockReturnValue({ isLoading: false }),
}));

jest.mock('../../../../../../util/navigation/navUtils', () => ({
  useParams: jest.fn().mockReturnValue({}),
  createNavigationDetails: jest.fn(
    (name: string, screen?: string) => (params?: unknown) =>
      [name, screen ? { screen, params } : params] as const,
  ),
}));

jest.mock('../../../../../../core/Engine', () => ({
  context: {
    NetworkController: {
      findNetworkClientIdByChainId: jest.fn().mockReturnValue('mainnet'),
    },
    AssetsContractController: {
      getERC721AssetSymbol: () => Promise.resolve(undefined),
    },
    CurrencyRateController: {
      currentCurrency: 'usd',
      currencyRates: {
        ETH: {
          conversionRate: 2000,
          conversionDate: 1700000000000,
        },
      },
    },
  },
}));

jest.mock(
  '../../../../../../components/Views/confirmations/hooks/gas/useGasFeeEstimates',
  () => ({
    useGasFeeEstimates: () => ({
      gasFeeEstimates: { medium: { suggestedMaxFeePerGas: 1.5 } },
    }),
  }),
);

jest.mock(
  '../../../../../../components/hooks/useAnalytics/useAnalytics',
  () => ({
    useAnalytics: () => ({
      trackEvent: jest.fn(),
      createEventBuilder: jest.fn(() => ({
        addProperties: jest.fn().mockReturnThis(),
        build: jest.fn().mockReturnValue({}),
      })),
    }),
  }),
);

jest.mock('../../../hooks/send/metrics/useAmountSelectionMetrics', () => ({
  useAmountSelectionMetrics: jest.fn(),
}));

jest.mock('../../../../../hooks/useIpfsGateway', () => ({
  __esModule: true,
  default: () => 'https://cloudflare-ipfs.com/ipfs/',
}));

jest.mock('@metamask/assets-controllers', () => ({
  ...jest.requireActual('@metamask/assets-controllers'),
  getFormattedIpfsUrl: jest
    .fn()
    .mockResolvedValue(
      'https://cloudflare-ipfs.com/ipfs/QmY783gjv6wcX44G3qB2G8rJQAJ63hFi7ZwGeTTVVMrCrm',
    ),
}));

const mockSetOptions = jest.fn();
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({
    goBack: jest.fn(),
    navigate: jest.fn(),
    setOptions: mockSetOptions,
  }),
  useRoute: () => ({
    params: {},
  }),
}));

const mockedUseAmountSelectionMetrics = jest.mocked(useAmountSelectionMetrics);
const mockUseCurrencyConversion = jest.mocked(useCurrencyConversions);
const mockUseSendContext = useSendContext as jest.MockedFunction<
  typeof useSendContext
>;
const mockUseParams = jest.mocked(useParams);
const mockUpdateValue = jest.fn();
const mockAmountSelectionMetrics = {
  captureAmountSelected: jest.fn(),
  setAmountInputMethodManual: jest.fn(),
  setAmountInputMethodPressedMax: jest.fn(),
  setAmountInputTypeFiat: jest.fn(),
  setAmountInputTypeToken: jest.fn(),
};

const renderComponent = (mockState?: ProviderValues['state']) => {
  const state = mockState
    ? merge(evmSendStateMock, mockState)
    : evmSendStateMock;

  return renderWithProvider(<Amount />, { state });
};

describe('Amount', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockSetOptions.mockClear();
    mockUseParams.mockReturnValue({});
    mockedUseAmountSelectionMetrics.mockReturnValue(mockAmountSelectionMetrics);
    mockUseSendContext.mockReturnValue({
      asset: {
        chainId: '0x1',
        address: ETHEREUM_ADDRESS,
        isNative: true,
        symbol: 'ETH',
        decimals: 18,
      },
      updateValue: mockUpdateValue,
    } as unknown as ReturnType<typeof useSendContext>);
    mockUseCurrencyConversion.mockReturnValue({
      conversionSupportedForAsset: true,
      fiatCurrencySymbol: 'USD',
      getFiatValue: '4500',
      getFiatDisplayValue: () => '$ 4500.00',
      getNativeValue: () => '1',
    } as unknown as ReturnType<typeof useCurrencyConversions>);
  });

  afterEach(() => {
    jest.clearAllTimers();
  });

  it('renders correctly', () => {
    const { getByTestId } = renderComponent();
    expect(getByTestId('send_amount')).toBeTruthy();
  });

  it('uses the rendered suffix for font sizing and accessibility', () => {
    mockUseSendContext.mockReturnValue({
      asset: {
        chainId: '0x1',
        address: ETHEREUM_ADDRESS,
        isNative: true,
        symbol: 'LONGTOKEN',
        decimals: 18,
      },
      updateValue: mockUpdateValue,
    } as unknown as ReturnType<typeof useSendContext>);

    const { getByRole, getByTestId, getByText } = renderComponent();

    const tokenFontSize = getFontSizeForInputLength(1 + 'LONGTOKEN'.length + 2);

    expect(getByRole('text', { name: '0 LONGTOKEN' })).toBeOnTheScreen();
    expect(
      StyleSheet.flatten(getByText('LONGTOKEN').props.style),
    ).toMatchObject({
      fontSize: tokenFontSize,
      lineHeight: tokenFontSize,
    });

    fireEvent.press(getByTestId('fiat_toggle'));

    const fiatFontSize = getFontSizeForInputLength(4 + '$'.length + 2);

    expect(getByRole('text', { name: '$0.00' })).toBeOnTheScreen();
    expect(StyleSheet.flatten(getByText('$').props.style)).toMatchObject({
      fontSize: fiatFontSize,
      lineHeight: fiatFontSize,
    });
  });

  it('announces a postfix currency amount with the affix separator', () => {
    const originalLocale = I18n.locale;
    I18n.locale = 'fr';
    const { suffix } = getNarrowCurrencyAffix('EUR');
    mockUseCurrencyConversion.mockReturnValue({
      conversionSupportedForAsset: true,
      fiatCurrencySymbol: 'EUR',
      getFiatValue: '4500',
      getFiatDisplayValue: () => '4 500,00 €',
      getNativeValue: () => '1',
    } as unknown as ReturnType<typeof useCurrencyConversions>);

    try {
      const { getByRole, getByTestId } = renderComponent();
      fireEvent.press(getByTestId('fiat_toggle'));

      expect(suffix).toMatch(/^\s/u);
      expect(getByRole('text', { name: `0.00${suffix}` })).toBeOnTheScreen();
    } finally {
      I18n.locale = originalLocale;
    }
  });

  it('sizes the cursor to the Hero amount', () => {
    const { getByTestId } = renderComponent();
    const fontSize = getFontSizeForInputLength(1 + 'ETH'.length + 2);

    expect(getByTestId('send-amount-cursor')).toHaveStyle({
      backgroundColor: mockTheme.colors.text.muted,
      height: Math.round(fontSize * 0.95),
      marginHorizontal: 0,
      width: 1,
    });
  });

  it('display default value of amount as placeholder', () => {
    const { getByTestId } = renderComponent();
    expect(getByTestId('send_amount')).toHaveTextContent('0');
    fireEvent.press(getByTestId('fiat_toggle'));
    expect(getByTestId('send_amount')).toHaveTextContent('0.00');
  });

  it('formats the main input with animated thousands commas', () => {
    const { getByRole, getByTestId } = renderComponent();

    fireEvent.press(getByRole('button', { name: '1' }));
    fireEvent.press(getByRole('button', { name: '2' }));
    fireEvent.press(getByRole('button', { name: '3' }));
    fireEvent.press(getByRole('button', { name: '4' }));

    expect(getByTestId('send_amount')).toHaveTextContent('1,234');
  });

  it('seeds display and send-context value from predefinedAmount', () => {
    mockUseParams.mockReturnValue({ predefinedAmount: '25.515000' });

    const { getByTestId } = renderComponent();

    expect(getByTestId('send_amount')).toHaveTextContent('25.515000');
    expect(mockUpdateValue).toHaveBeenCalledWith('25.515000');
  });

  it('switches predefinedAmount entry to token mode', () => {
    mockUseParams.mockReturnValue({ predefinedAmount: '25.515000' });

    renderComponent();

    expect(
      mockAmountSelectionMetrics.setAmountInputTypeToken,
    ).toHaveBeenCalled();
  });

  it('does not restore predefinedAmount after the user clears the field', () => {
    mockUseParams.mockReturnValue({ predefinedAmount: '25.515000' });

    const { getByTestId } = renderComponent();

    expect(getByTestId('send_amount')).toHaveTextContent('25.515000');

    // Clear every digit until the keypad reports an empty value.
    const deleteButton = getByTestId('keypad-delete-button');
    for (let i = 0; i < 10; i++) {
      fireEvent.press(deleteButton);
    }

    expect(getByTestId('send_amount')).toHaveTextContent('0');
    expect(
      mockAmountSelectionMetrics.setAmountInputTypeToken,
    ).toHaveBeenCalledTimes(1);
  });

  it('asset passed in nav params should be used if present', () => {
    mockUseSendContext.mockReturnValue({
      asset: {
        name: 'Ethereum',
        address: TOKEN_ADDRESS_MOCK_1,
        ticker: 'ETH',
      },
      updateValue: jest.fn(),
    } as unknown as ReturnType<typeof useSendContext>);

    const { getByText } = renderComponent();
    expect(getByText('ETH')).toBeTruthy();
  });

  it('display fiat conversion of amount entered', () => {
    mockUseSendContext.mockReturnValue({
      asset: {
        name: 'Ethereum',
        address: ETHEREUM_ADDRESS,
        isNative: true,
        chainId: '0x1',
        symbol: 'ETH',
        decimals: 18,
      },
      updateValue: jest.fn(),
    } as unknown as ReturnType<typeof useSendContext>);

    const { getByRole, getByText } = renderComponent();
    fireEvent.press(getByRole('button', { name: '1' }));
    expect(getByText('$ 4500.00')).toBeOnTheScreen();
  });

  it('display fiat conversion of amount entered for solana asset', () => {
    mockUseCurrencyConversion.mockReturnValue({
      conversionSupportedForAsset: true,
      fiatConversionRate: 10,
      fiatCurrencySymbol: 'USD',
      getFiatValue: '250',
      getFiatDisplayValue: () => '$ 250.00',
      getNativeValue: () => '1',
    } as unknown as ReturnType<typeof useCurrencyConversions>);

    mockUseSendContext.mockReturnValue({
      asset: SOLANA_ASSET,
      updateValue: jest.fn(),
    } as unknown as ReturnType<typeof useSendContext>);

    const { getByRole, getByText } = renderComponent();
    fireEvent.press(getByRole('button', { name: '1' }));
    expect(getByText('$ 250.00')).toBeOnTheScreen();
  });

  it('if fiatmode is enabled display native conversion of amount entered', () => {
    mockUseCurrencyConversion.mockReturnValue({
      conversionSupportedForAsset: true,
      fiatConversionRate: 10,
      fiatCurrencySymbol: 'USD',
      getFiatValue: () => '250',
      getFiatDisplayValue: () => '$ 250.00',
      getNativeValue: () => '1',
    } as unknown as ReturnType<typeof useCurrencyConversions>);

    mockUseSendContext.mockReturnValue({
      asset: {
        name: 'Ethereum',
        address: ETHEREUM_ADDRESS,
        isNative: true,
        chainId: '0x1',
        symbol: 'ETH',
        decimals: 18,
        rawBalance: '0x5',
      },
      updateValue: jest.fn(),
      value: '1',
    } as unknown as ReturnType<typeof useSendContext>);

    const { getByRole, getByText, getByTestId } = renderComponent();
    fireEvent.press(getByTestId('fiat_toggle'));
    fireEvent.press(getByRole('button', { name: '5' }));
    expect(getByText('1 ETH')).toBeOnTheScreen();
    expect(getByText('$ 250.00 available')).toBeOnTheScreen();
  });

  it('calls metrics methods on changing fiat mode', () => {
    const mockSetAmountInputTypeFiat = jest.fn();
    const mockSetAmountInputTypeToken = jest.fn();

    mockedUseAmountSelectionMetrics.mockReturnValue({
      ...mockAmountSelectionMetrics,
      setAmountInputTypeFiat: mockSetAmountInputTypeFiat,
      setAmountInputTypeToken: mockSetAmountInputTypeToken,
    });

    mockUseSendContext.mockReturnValue({
      asset: {
        name: 'Ethereum',
        address: ETHEREUM_ADDRESS,
        isNative: true,
        chainId: '0x1',
        symbol: 'ETH',
        decimals: 18,
      },
      updateValue: jest.fn(),
    } as unknown as ReturnType<typeof useSendContext>);

    const { getByTestId } = renderComponent();
    fireEvent.press(getByTestId('fiat_toggle'));
    expect(mockSetAmountInputTypeFiat).toHaveBeenCalled();
    fireEvent.press(getByTestId('fiat_toggle'));
    expect(mockSetAmountInputTypeToken).toHaveBeenCalled();
  });

  it('fiatmode toggling is not avaialble is conversion rate is not available for asset', () => {
    mockUseCurrencyConversion.mockReturnValue({
      conversionSupportedForAsset: false,
      fiatCurrencySymbol: 'USD',
      getFiatValue: '4500',
      getFiatDisplayValue: () => '$ 4500.00',
      getNativeValue: () => '1',
    } as unknown as ReturnType<typeof useCurrencyConversions>);

    mockUseSendContext.mockReturnValue({
      asset: MOCK_NFT1155,
      updateValue: jest.fn(),
    } as unknown as ReturnType<typeof useSendContext>);

    const { queryByTestId } = renderComponent();
    expect(queryByTestId('fiat_toggle')).toBeNull();
  });

  it('display image and NFT details for NFT asset', async () => {
    mockUseSendContext.mockReturnValue({
      asset: MOCK_NFT1155,
      updateValue: jest.fn(),
    } as unknown as ReturnType<typeof useSendContext>);

    const { getByTestId, getByText } = renderComponent();

    // Wait for IPFS URL to be resolved and image to render
    await waitFor(() => {
      expect(getByTestId('nft-image')).toBeTruthy();
    });

    expect(getByText('Doodleverse (Draw Me Closer) Pack')).toBeTruthy();
    expect(getByText('17')).toBeTruthy();
  });

  it('displays NFT image and details for ERC721 asset', async () => {
    mockUseSendContext.mockReturnValue({
      asset: MOCK_NFT721,
      updateValue: jest.fn(),
    } as unknown as ReturnType<typeof useSendContext>);

    const { getByTestId, getByText, queryByText } = renderComponent();

    await waitFor(() => {
      expect(getByTestId('nft-image')).toBeTruthy();
    });

    expect(getByText('Bored Ape Yacht Club #1')).toBeTruthy();
    // ERC721 has no ticker/symbol — display symbol must be 'NFT', not empty
    expect(queryByText('NFT')).toBeTruthy();
  });

  // it('display total balance correctly for ERC20 token', () => {
  //   mockUseRoute.mockReturnValue({
  //     params: {
  //       asset: {
  //         address: TOKEN_ADDRESS_MOCK_1,
  //         decimals: 2,
  //         symbol: 'TKN',
  //       },
  //     },
  //   } as RouteProp<ParamListBase, string>);

  //   const { getByText } = renderComponent();
  //   expect(getByText('0.05 TKN available')).toBeTruthy();
  // });

  it('formats the available token balance with the shared quantity formatter', () => {
    const rawBalance = '0x1E240';
    const decimals = 5;
    const tokenAmount = fromHexWithDecimals(rawBalance, decimals);

    mockUseSendContext.mockReturnValue({
      asset: { ...SOLANA_ASSET, rawBalance, decimals },
      updateValue: jest.fn(),
    } as unknown as ReturnType<typeof useSendContext>);

    const { getByText } = renderComponent(solanaSendStateMock);

    expect(
      getByText(
        `${getFormatters().formatTokenQuantity(tokenAmount as `${number}`, 'SOL')} available`,
      ),
    ).toBeOnTheScreen();
  });

  it('shows a dust balance below the quantity threshold', () => {
    mockUseSendContext.mockReturnValue({
      asset: { ...SOLANA_ASSET, rawBalance: '0x1', decimals: 9 },
      updateValue: jest.fn(),
    } as unknown as ReturnType<typeof useSendContext>);

    const { getByText } = renderComponent(solanaSendStateMock);

    expect(getByText('<0.00001 SOL available')).toBeOnTheScreen();
  });

  it('display total balance correctly for non-evm token', () => {
    mockUseSendContext.mockReturnValue({
      asset: { ...SOLANA_ASSET, rawBalance: '0x17D78400', decimals: 6 },
      updateValue: jest.fn(),
    } as unknown as ReturnType<typeof useSendContext>);

    const { getByText } = renderComponent(solanaSendStateMock);
    expect(getByText('400 SOL available')).toBeOnTheScreen();
  });

  it('on amount page options - 25%, 50%, 75%, Max are present', () => {
    mockUseSendContext.mockReturnValue({
      asset: {
        address: TOKEN_ADDRESS_MOCK_1,
        decimals: 2,
        symbol: 'TKN',
      },
      updateValue: jest.fn(),
    } as unknown as ReturnType<typeof useSendContext>);

    const { getByText } = renderComponent();
    expect(getByText('25%')).toBeTruthy();
    expect(getByText('50%')).toBeTruthy();
    expect(getByText('75%')).toBeTruthy();
    expect(getByText('Max')).toBeTruthy();
  });

  it('percentage options are not present as amount value is entered', () => {
    mockUseSendContext.mockReturnValue({
      asset: SOLANA_ASSET,
      updateValue: jest.fn(),
    } as unknown as ReturnType<typeof useSendContext>);

    const { getByRole, queryByText } = renderComponent();
    fireEvent.press(getByRole('button', { name: '1' }));
    expect(queryByText('25%')).toBeNull();
    expect(queryByText('50%')).toBeNull();
    expect(queryByText('75%')).toBeNull();
    expect(queryByText('Max')).toBeNull();
  });

  it('percentage options are not present for NFT send', () => {
    mockUseSendContext.mockReturnValue({
      asset: MOCK_NFT1155,
      updateValue: jest.fn(),
    } as unknown as ReturnType<typeof useSendContext>);

    const { getByText, queryByText } = renderComponent();
    expect(getByText('Next')).toBeTruthy();
    expect(queryByText('25%')).toBeNull();
    expect(queryByText('50%')).toBeNull();
    expect(queryByText('75%')).toBeNull();
    expect(queryByText('Max')).toBeNull();
  });

  it('on amount page options optionMax is not visible for non-evm native tokens', () => {
    mockUseSendContext.mockReturnValue({
      asset: SOLANA_ASSET,
      updateValue: jest.fn(),
    } as unknown as ReturnType<typeof useSendContext>);

    const { queryByText } = renderComponent(solanaSendStateMock);
    expect(queryByText('25%')).toBeTruthy();
    expect(queryByText('50%')).toBeTruthy();
    expect(queryByText('75%')).toBeTruthy();
    expect(queryByText('Max')).toBeNull();
  });

  it('hides back button when navigating from AssetOverview', () => {
    mockUseParams.mockReturnValue({ location: InitSendLocation.AssetOverview });
    renderComponent();
    expect(mockSetOptions).toHaveBeenCalledWith({
      headerRight: expect.any(Function),
    });
  });
});
