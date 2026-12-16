import React from 'react';
import { act, fireEvent, waitFor } from '@testing-library/react-native';
import { merge } from 'lodash';
import { mockTheme } from '../../../../../../../util/theme';
import renderWithProvider, {
  ProviderValues,
} from '../../../../../../../util/test/renderWithProvider';
import {
  ETHEREUM_ADDRESS,
  evmSendStateMock,
  MOCK_NFT1155,
  SOLANA_ASSET,
} from '../../../../__mocks__/send.mock';
import { usePercentageAmount } from '../../../../hooks/send/usePercentageAmount';
import { useSendContext } from '../../../../context/send-context';
import { useRouteParams } from '../../../../hooks/send/useRouteParams';
import { useSendType } from '../../../../hooks/send/useSendType';
import { useParams } from '../../../../../../../util/navigation/navUtils';
import { useSendActions } from '../../../../hooks/send/useSendActions';
// eslint-disable-next-line import-x/no-namespace
import * as AmountValidation from '../../../../hooks/send/useAmountValidation';
import { useUnreliableNetworkAlert } from '../../../../hooks/send/alerts/useUnreliableNetworkAlert';
import { useAmountSelectionMetrics } from '../../../../hooks/send/metrics/useAmountSelectionMetrics';
import { getBackgroundColor } from './amount-keyboard.styles';
import { AmountKeyboard } from './amount-keyboard';

jest.mock('../../../../../../../core/Engine', () => ({
  context: {
    NetworkController: {
      findNetworkClientIdByChainId: jest.fn().mockReturnValue('mainnet'),
    },
    AssetsContractController: {
      getERC721AssetSymbol: () => Promise.resolve(undefined),
    },
  },
}));

jest.mock(
  '../../../../../../../components/Views/confirmations/hooks/gas/useGasFeeEstimates',
  () => ({
    useGasFeeEstimates: () => ({
      gasFeeEstimates: { medium: { suggestedMaxFeePerGas: 1.5 } },
    }),
  }),
);

jest.mock('../../../../context/send-context', () => ({
  useSendContext: jest.fn(),
}));

jest.mock('../../../../hooks/send/usePercentageAmount', () => ({
  usePercentageAmount: jest.fn(),
}));

jest.mock('../../../../hooks/send/useSendType', () => ({
  useSendType: jest.fn(),
}));

jest.mock('../../../../../../../util/navigation/navUtils', () => ({
  useParams: jest.fn(),
}));

jest.mock('../../../../hooks/send/useSendActions', () => ({
  useSendActions: jest.fn(),
}));

jest.mock('../../../../hooks/send/alerts/useUnreliableNetworkAlert', () => ({
  useUnreliableNetworkAlert: jest.fn(),
}));

jest.mock('../../../../hooks/send/metrics/useAmountSelectionMetrics', () => ({
  useAmountSelectionMetrics: jest.fn(),
}));

const mockGoBack = jest.fn();
const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({
    goBack: mockGoBack,
    navigate: mockNavigate,
  }),
  useRoute: jest.fn().mockReturnValue({
    params: {
      asset: {
        chainId: '0x1',
      },
    },
    name: 'send_route',
  }),
}));

const MOCK_EVM_ASSET = {
  chainId: '0x1',
  address: ETHEREUM_ADDRESS,
  isNative: true,
  symbol: 'ETH',
  decimals: 18,
};

const mockUseSendContext = useSendContext as jest.MockedFunction<
  typeof useSendContext
>;

const mockUsePercentageAmount = usePercentageAmount as jest.MockedFunction<
  typeof usePercentageAmount
>;

const mockUseParams = jest.mocked(useParams);
const mockUseSendActions = jest.mocked(useSendActions);
const mockUseUnreliableNetworkAlert = jest.mocked(useUnreliableNetworkAlert);
const mockUseAmountSelectionMetrics = jest.mocked(useAmountSelectionMetrics);

const renderComponent = (
  mockState?: ProviderValues['state'],
  amount = '100',
  updateAmount: (value: string) => void = () => undefined,
) => {
  const state = mockState
    ? merge(evmSendStateMock, mockState)
    : evmSendStateMock;

  const Comp = () => {
    useRouteParams();
    return (
      <AmountKeyboard
        amount={amount}
        fiatMode={false}
        updateAmount={updateAmount}
      />
    );
  };

  return renderWithProvider(<Comp />, {
    state,
  });
};

describe('Amount', () => {
  const mockUseSendType = jest.mocked(useSendType);
  const mockHandleSubmitPress = jest.fn();
  const mockSetAmountInputMethodPressedMax = jest.fn();
  const mockCaptureAmountSelected = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    mockUseSendType.mockReturnValue({
      isNonEvmSendType: false,
    } as unknown as ReturnType<typeof useSendType>);
    mockUsePercentageAmount.mockReturnValue({
      getPercentageAmount: () => 10,
      getMaxAmount: async () => 10,
      isMaxAmountSupported: true,
    } as unknown as ReturnType<typeof usePercentageAmount>);
    mockUseParams.mockReturnValue({});
    mockUseSendActions.mockReturnValue({
      handleSubmitPress: mockHandleSubmitPress,
    } as unknown as ReturnType<typeof useSendActions>);
    mockUseUnreliableNetworkAlert.mockReturnValue({
      alert: null,
      navigateToEditNetwork: jest.fn(),
    });
    mockUseAmountSelectionMetrics.mockReturnValue({
      captureAmountSelected: mockCaptureAmountSelected,
      setAmountInputMethodPressedMax: mockSetAmountInputMethodPressedMax,
    } as unknown as ReturnType<typeof useAmountSelectionMetrics>);
  });

  it('renders correctly', () => {
    mockUseSendContext.mockReturnValue({
      asset: MOCK_EVM_ASSET,
      updateAsset: jest.fn(),
    } as unknown as ReturnType<typeof useSendContext>);

    const { getByText } = renderComponent();
    expect(getByText('Continue')).toBeTruthy();
  });

  it('next button is disabled for NFT if amount is undefined', () => {
    mockUseSendContext.mockReturnValue({
      asset: MOCK_NFT1155,
      updateAsset: jest.fn(),
    } as unknown as ReturnType<typeof useSendContext>);

    const { getByRole } = renderComponent(undefined, '');
    expect(getByRole('button', { name: 'Next' })).toBeDisabled();
  });

  it('call updateValue with MaxMode true when Max button is pressed', async () => {
    const mockUpdateValue = jest.fn();
    const mockGetMaxAmount = jest.fn().mockResolvedValue(10);
    mockUsePercentageAmount.mockReturnValue({
      getPercentageAmount: () => 10,
      getMaxAmount: mockGetMaxAmount,
      isMaxAmountSupported: true,
    } as unknown as ReturnType<typeof usePercentageAmount>);
    mockUseSendContext.mockReturnValue({
      asset: MOCK_EVM_ASSET,
      updateValue: mockUpdateValue,
      updateAsset: jest.fn(),
    } as unknown as ReturnType<typeof useSendContext>);

    const { getByRole } = renderComponent(undefined, '');
    fireEvent.press(getByRole('button', { name: 'Max' }));
    await waitFor(() => expect(mockUpdateValue).toHaveBeenCalledWith(10, true));
    expect(mockGetMaxAmount).toHaveBeenCalled();
  });

  it('fills the amount with the async Max quote and marks Max as input method', async () => {
    const mockUpdateAmount = jest.fn();
    const mockUpdateValue = jest.fn();
    const mockGetMaxAmount = jest.fn().mockResolvedValue('9.5');
    mockUsePercentageAmount.mockReturnValue({
      getPercentageAmount: jest.fn(),
      getMaxAmount: mockGetMaxAmount,
      isMaxAmountSupported: true,
    });
    mockUseSendContext.mockReturnValue({
      asset: MOCK_EVM_ASSET,
      updateValue: mockUpdateValue,
      updateAsset: jest.fn(),
    } as unknown as ReturnType<typeof useSendContext>);

    const { getByRole } = renderComponent(undefined, '', mockUpdateAmount);
    fireEvent.press(getByRole('button', { name: 'Max' }));

    await waitFor(() =>
      expect(mockUpdateValue).toHaveBeenCalledWith('9.5', true),
    );
    expect(mockUpdateAmount).toHaveBeenCalledWith('9.5');
    expect(mockSetAmountInputMethodPressedMax).toHaveBeenCalledTimes(1);
  });

  it('updates 25 percent from the plain balance without requesting Max', async () => {
    const mockUpdateAmount = jest.fn();
    const mockUpdateValue = jest.fn();
    const mockGetPercentageAmount = jest.fn().mockReturnValue('0.25');
    const mockGetMaxAmount = jest.fn();
    mockUsePercentageAmount.mockReturnValue({
      getPercentageAmount: mockGetPercentageAmount,
      getMaxAmount: mockGetMaxAmount,
      isMaxAmountSupported: true,
    });
    mockUseSendContext.mockReturnValue({
      asset: MOCK_EVM_ASSET,
      updateValue: mockUpdateValue,
      updateAsset: jest.fn(),
    } as unknown as ReturnType<typeof useSendContext>);

    const { getByRole } = renderComponent(undefined, '', mockUpdateAmount);
    fireEvent.press(getByRole('button', { name: '25%' }));

    await waitFor(() =>
      expect(mockUpdateValue).toHaveBeenCalledWith('0.25', false),
    );
    expect(mockUpdateAmount).toHaveBeenCalledWith('0.25');
    expect(mockGetPercentageAmount).toHaveBeenCalledWith(25);
    expect(mockGetMaxAmount).not.toHaveBeenCalled();
    expect(mockSetAmountInputMethodPressedMax).not.toHaveBeenCalled();
  });

  it('ignores a stale Max quote when another percentage is pressed first', async () => {
    const mockUpdateAmount = jest.fn();
    const mockUpdateValue = jest.fn();
    let resolveMaxAmount: (amount: string) => void = () => undefined;
    const maxAmountPromise = new Promise<string>((resolve) => {
      resolveMaxAmount = resolve;
    });
    mockUsePercentageAmount.mockReturnValue({
      getPercentageAmount: jest.fn().mockReturnValue('0.25'),
      getMaxAmount: jest.fn().mockReturnValue(maxAmountPromise),
      isMaxAmountSupported: true,
    });
    mockUseSendContext.mockReturnValue({
      asset: MOCK_EVM_ASSET,
      updateValue: mockUpdateValue,
      updateAsset: jest.fn(),
    } as unknown as ReturnType<typeof useSendContext>);

    const { getByRole } = renderComponent(undefined, '', mockUpdateAmount);
    fireEvent.press(getByRole('button', { name: 'Max' }));
    fireEvent.press(getByRole('button', { name: '25%' }));
    await waitFor(() =>
      expect(mockUpdateValue).toHaveBeenCalledWith('0.25', false),
    );

    await act(async () => {
      resolveMaxAmount('9.5');
      await maxAmountPromise;
    });

    expect(mockUpdateAmount).toHaveBeenCalledTimes(1);
    expect(mockUpdateAmount).toHaveBeenCalledWith('0.25');
    expect(mockUpdateValue).toHaveBeenCalledTimes(1);
    expect(mockSetAmountInputMethodPressedMax).not.toHaveBeenCalled();
  });

  it('keeps the latest Max quote when Max is pressed twice', async () => {
    const mockUpdateAmount = jest.fn();
    const mockUpdateValue = jest.fn();
    let resolveFirstMax: (amount: string) => void = () => undefined;
    let resolveSecondMax: (amount: string) => void = () => undefined;
    const firstMaxPromise = new Promise<string>((resolve) => {
      resolveFirstMax = resolve;
    });
    const secondMaxPromise = new Promise<string>((resolve) => {
      resolveSecondMax = resolve;
    });
    const mockGetMaxAmount = jest
      .fn()
      .mockReturnValueOnce(firstMaxPromise)
      .mockReturnValueOnce(secondMaxPromise);
    mockUsePercentageAmount.mockReturnValue({
      getPercentageAmount: jest.fn(),
      getMaxAmount: mockGetMaxAmount,
      isMaxAmountSupported: true,
    });
    mockUseSendContext.mockReturnValue({
      asset: MOCK_EVM_ASSET,
      updateValue: mockUpdateValue,
      updateAsset: jest.fn(),
    } as unknown as ReturnType<typeof useSendContext>);

    const { getByRole } = renderComponent(undefined, '', mockUpdateAmount);
    const maxButton = getByRole('button', { name: 'Max' });
    fireEvent.press(maxButton);
    fireEvent.press(maxButton);

    await act(async () => {
      resolveSecondMax('8.5');
      await secondMaxPromise;
    });
    await waitFor(() =>
      expect(mockUpdateValue).toHaveBeenCalledWith('8.5', true),
    );

    await act(async () => {
      resolveFirstMax('9.5');
      await firstMaxPromise;
    });

    expect(mockUpdateAmount).toHaveBeenCalledTimes(1);
    expect(mockUpdateAmount).toHaveBeenCalledWith('8.5');
    expect(mockUpdateValue).toHaveBeenCalledTimes(1);
  });

  it('falls back to the plain balance when the Max quote fails', async () => {
    const mockUpdateAmount = jest.fn();
    const mockUpdateValue = jest.fn();
    const mockGetPercentageAmount = jest.fn().mockReturnValue('10');
    mockUsePercentageAmount.mockReturnValue({
      getPercentageAmount: mockGetPercentageAmount,
      getMaxAmount: jest.fn().mockRejectedValue(new Error('Snap unavailable')),
      isMaxAmountSupported: true,
    });
    mockUseSendContext.mockReturnValue({
      asset: MOCK_EVM_ASSET,
      updateValue: mockUpdateValue,
      updateAsset: jest.fn(),
    } as unknown as ReturnType<typeof useSendContext>);

    const { getByRole } = renderComponent(undefined, '', mockUpdateAmount);
    fireEvent.press(getByRole('button', { name: 'Max' }));

    await waitFor(() =>
      expect(mockUpdateValue).toHaveBeenCalledWith('10', true),
    );
    expect(mockUpdateAmount).toHaveBeenCalledWith('10');
    expect(mockGetPercentageAmount).toHaveBeenCalledWith(100);
    expect(mockSetAmountInputMethodPressedMax).toHaveBeenCalledTimes(1);
  });

  it('call validateNonEvmAmountAsync when continue button is pressed', () => {
    const mockValidateNonEvmAmountAsync = jest.fn();
    mockUseSendType.mockReturnValue({
      isNonEvmSendType: true,
    } as unknown as ReturnType<typeof useSendType>);
    mockUseSendContext.mockReturnValue({
      asset: SOLANA_ASSET,
      updateAsset: jest.fn(),
    } as unknown as ReturnType<typeof useSendContext>);
    jest.spyOn(AmountValidation, 'useAmountValidation').mockReturnValue({
      validateNonEvmAmountAsync: mockValidateNonEvmAmountAsync,
    } as unknown as ReturnType<typeof AmountValidation.useAmountValidation>);
    const { getByText } = renderComponent();
    fireEvent.press(getByText('Continue'));
    expect(mockValidateNonEvmAmountAsync).toHaveBeenCalled();
  });

  it('disables the Continue button when the network is unreliable', () => {
    mockUseSendContext.mockReturnValue({
      asset: MOCK_EVM_ASSET,
      updateAsset: jest.fn(),
    } as unknown as ReturnType<typeof useSendContext>);
    mockUseUnreliableNetworkAlert.mockReturnValue({
      alert: {
        key: 'unreliableNetwork',
        title: 'Unavailable network connection',
        message: 'The connection with Ethereum is unreliable.',
        acknowledgeButtonLabel: 'Update',
      },
      navigateToEditNetwork: jest.fn(),
    });

    const { getByRole } = renderComponent();

    expect(getByRole('button', { name: 'Continue' })).toBeDisabled();
  });

  it('calls updateTo and handleSubmitPress when predefinedRecipient is provided', () => {
    const mockUpdateTo = jest.fn();
    const predefinedRecipientAddress =
      '0x1234567890123456789012345678901234567890';

    mockUseParams.mockReturnValue({
      predefinedRecipient: {
        address: predefinedRecipientAddress,
        chainType: 'evm',
      },
    });
    mockUseSendContext.mockReturnValue({
      asset: MOCK_EVM_ASSET,
      updateAsset: jest.fn(),
      updateTo: mockUpdateTo,
    } as unknown as ReturnType<typeof useSendContext>);

    const { getByText } = renderComponent();
    fireEvent.press(getByText('Continue'));

    expect(mockUpdateTo).toHaveBeenCalledWith(predefinedRecipientAddress);
    expect(mockHandleSubmitPress).toHaveBeenCalledWith(
      predefinedRecipientAddress,
    );
    expect(mockNavigate).not.toHaveBeenCalled();
  });
});

describe('getBackgroundColor', () => {
  it('return correct color depending on amount value and error', () => {
    expect(getBackgroundColor(mockTheme, false, false)).toEqual(
      mockTheme.colors.text.default,
    );
    expect(getBackgroundColor(mockTheme, true, false)).toEqual(
      mockTheme.colors.error.default,
    );
    expect(getBackgroundColor(mockTheme, false, true)).toEqual(
      mockTheme.colors.text.muted,
    );
    expect(getBackgroundColor(mockTheme, true, true)).toEqual(
      mockTheme.colors.error.default,
    );
  });
});
