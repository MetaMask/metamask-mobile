/* eslint-disable @typescript-eslint/naming-convention */
import { GasFeeToken, TransactionMeta } from '@metamask/transaction-controller';
import { Hex } from '@metamask/byte-utils';
import { act } from '@testing-library/react-native';

import { useAutomaticGasFeeTokenSelect } from './useAutomaticGasFeeTokenSelect';
import { useIsGaslessSupported } from './gas/useIsGaslessSupported';
import { merge } from 'lodash';
import { contractDeploymentTransactionStateMock } from '../__mocks__/contract-deployment-transaction-mock';
import { toHex } from 'viem';
import {
  ProviderValues,
  renderHookWithProvider,
} from '../../../../util/test/renderWithProvider';
import { updateSelectedGasFeeToken } from '../../../../util/transaction-controller';
import { NATIVE_TOKEN_ADDRESS } from '../constants/tokens';
import { useHasInsufficientBalance } from './useHasInsufficientBalance';

jest.mock('./useHasInsufficientBalance');
jest.mock('../../../../util/transaction-controller');
jest.mock('./gas/useIsGaslessSupported');

const mockSetConfirmationMetric = jest.fn();
jest.mock('./metrics/useConfirmationMetricEvents', () => ({
  useConfirmationMetricEvents: () => ({
    setConfirmationMetric: mockSetConfirmationMetric,
  }),
}));

const FROM_MOCK = '0x0dcd5d886577d5081b0c52e242ef29e70be3e7bc';
export const GAS_FEE_TOKEN_MOCK: GasFeeToken = {
  amount: toHex(1000),
  balance: toHex(2345),
  decimals: 3,
  gas: '0x3',
  gasTransfer: '0x3a',
  maxFeePerGas: '0x4',
  maxPriorityFeePerGas: '0x5',
  rateWei: toHex('1798170000000000000'),
  recipient: '0x1234567890123456789012345678901234567890',
  symbol: 'TEST',
  tokenAddress: '0x1234567890123456789012345678901234567890',
};

function getState({
  gasFeeTokens,
  selectedGasFeeToken,
  excludeNativeTokenForFee,
}: {
  gasFeeTokens?: GasFeeToken[];
  selectedGasFeeToken?: Hex;
  excludeNativeTokenForFee?: Boolean;
} = {}): {
  state: ProviderValues['state'];
} {
  const state = merge({}, contractDeploymentTransactionStateMock, {
    engine: {
      backgroundState: {
        TransactionController: {
          transactions: [
            {
              id: '699ca2f0-e459-11ef-b6f6-d182277cf5e1',
              address: FROM_MOCK,
              gasFeeTokens: gasFeeTokens ?? [GAS_FEE_TOKEN_MOCK],
              selectedGasFeeToken,
              excludeNativeTokenForFee,
            },
          ],
        },
        CurrencyRateController: {
          currentCurrency: 'USD',
          currencyRates: {
            ETH: {
              conversionDate: 1732887955.694,
              conversionRate: 556.12,
              usdConversionRate: 556.12,
            },
          },
        },
      },
    },
  });
  return { state };
}

function runHook({
  gasFeeTokens,
  selectedGasFeeToken,
  excludeNativeTokenForFee,
}: {
  gasFeeTokens?: GasFeeToken[];
  selectedGasFeeToken?: Hex;
  excludeNativeTokenForFee?: Boolean;
} = {}) {
  const { state } = getState({
    gasFeeTokens,
    selectedGasFeeToken,
    excludeNativeTokenForFee,
  });

  const result = renderHookWithProvider(useAutomaticGasFeeTokenSelect, {
    state,
  });

  return { ...result, state };
}

describe('useAutomaticGasFeeTokenSelect', () => {
  const updateSelectedGasFeeTokenMock = jest.mocked(updateSelectedGasFeeToken);
  const useIsGaslessSupportedMock = jest.mocked(useIsGaslessSupported);

  const useHasInsufficientBalanceMock = jest.mocked(useHasInsufficientBalance);

  beforeEach(() => {
    jest.resetAllMocks();
    useHasInsufficientBalanceMock.mockReturnValue({
      hasInsufficientBalance: false,
    });
    updateSelectedGasFeeTokenMock.mockReturnValue();

    useIsGaslessSupportedMock.mockReturnValue({
      isSupported: true,
      isSmartTransaction: true,
      pending: false,
    });
  });

  it('selects first gas fee token', () => {
    useHasInsufficientBalanceMock.mockReturnValue({
      hasInsufficientBalance: true,
    });
    runHook();

    expect(updateSelectedGasFeeTokenMock).toHaveBeenCalledTimes(1);
    expect(updateSelectedGasFeeTokenMock).toHaveBeenCalledWith(
      expect.any(String),
      GAS_FEE_TOKEN_MOCK.tokenAddress,
    );
    expect(mockSetConfirmationMetric).toHaveBeenCalledTimes(1);
    expect(mockSetConfirmationMetric).toHaveBeenCalledWith({
      properties: {
        gas_payment_token_default: true,
        gas_payment_token_default_symbol: GAS_FEE_TOKEN_MOCK.symbol,
      },
    });
  });

  it('does not select first gas fee token if gas fee token already selected', () => {
    runHook({ selectedGasFeeToken: GAS_FEE_TOKEN_MOCK.tokenAddress });
    expect(updateSelectedGasFeeTokenMock).toHaveBeenCalledTimes(0);
    expect(mockSetConfirmationMetric).not.toHaveBeenCalled();
  });

  it('selects first gas fee token if gas fee token already selected but doesnt correspond to any gasFeeTokens (only if `excludeNativeTokenForFee` is set', () => {
    runHook({
      selectedGasFeeToken: GAS_FEE_TOKEN_MOCK.tokenAddress,
      gasFeeTokens: [
        {
          // When a gasFeeToken is available but is not the same as `selectedGasFeeToken`.
          tokenAddress: NATIVE_TOKEN_ADDRESS,
        } as unknown as GasFeeToken,
        {
          // When a gasFeeToken is available but is not the same as `selectedGasFeeToken`.
          tokenAddress: '0x9876543210000000000000000000000000000000',
        } as unknown as GasFeeToken,
      ],
      excludeNativeTokenForFee: true,
    });
    expect(updateSelectedGasFeeTokenMock).toHaveBeenCalledTimes(1);
    expect(updateSelectedGasFeeTokenMock).toHaveBeenCalledWith(
      expect.any(String),
      '0x9876543210000000000000000000000000000000',
    );
    expect(mockSetConfirmationMetric).toHaveBeenCalledTimes(1);
    expect(mockSetConfirmationMetric).toHaveBeenCalledWith({
      properties: {
        gas_payment_token_default: true,
        gas_payment_token_default_symbol: undefined,
      },
    });
  });

  it('does not select first gas fee token if no gas fee tokens', () => {
    runHook({ gasFeeTokens: [] });
    expect(updateSelectedGasFeeTokenMock).toHaveBeenCalledTimes(0);
    expect(mockSetConfirmationMetric).not.toHaveBeenCalled();
  });

  it('does not select first gas fee token if not first load', () => {
    const { rerender, state } = runHook({
      selectedGasFeeToken: GAS_FEE_TOKEN_MOCK.tokenAddress,
    });

    const transactionMeta = state?.engine?.backgroundState
      ?.TransactionController?.transactions?.[0] as unknown as TransactionMeta;

    act(() => {
      transactionMeta.selectedGasFeeToken = undefined;
    });

    rerender({});

    expect(updateSelectedGasFeeTokenMock).toHaveBeenCalledTimes(0);
    expect(mockSetConfirmationMetric).not.toHaveBeenCalled();
  });

  it('does not select first gas fee token if gasless not supported', () => {
    useIsGaslessSupportedMock.mockReturnValue({
      isSupported: false,
      isSmartTransaction: false,
      pending: false,
    });

    runHook();

    expect(updateSelectedGasFeeTokenMock).toHaveBeenCalledTimes(0);
    expect(mockSetConfirmationMetric).not.toHaveBeenCalled();
  });

  it('does not select first gas fee token if sufficient balance', () => {
    runHook();
    expect(updateSelectedGasFeeTokenMock).toHaveBeenCalledTimes(0);
    expect(mockSetConfirmationMetric).not.toHaveBeenCalled();
  });

  it('does not select first gas fee token after firstCheck is set to false', () => {
    useHasInsufficientBalanceMock.mockReturnValue({
      hasInsufficientBalance: true,
    });
    const { rerender, state } = runHook();
    // Simulate a rerender with new state that would otherwise trigger selection
    act(() => {
      (
        state?.engine?.backgroundState?.TransactionController
          ?.transactions?.[0] as unknown as TransactionMeta
      ).selectedGasFeeToken = undefined;
    });
    rerender({});
    expect(updateSelectedGasFeeTokenMock).toHaveBeenCalledTimes(1); // Only first run
    expect(mockSetConfirmationMetric).toHaveBeenCalledTimes(1); // Only first run
  });

  it('does not select if gasFeeTokens is falsy', () => {
    runHook({ gasFeeTokens: [] });
    expect(updateSelectedGasFeeTokenMock).toHaveBeenCalledTimes(0);
    expect(mockSetConfirmationMetric).not.toHaveBeenCalled();
  });

  it('does not select first gas fee token if 7702 and future native token', () => {
    useIsGaslessSupportedMock.mockReturnValue({
      isSupported: true,
      isSmartTransaction: false,
      pending: false,
    });

    runHook({
      gasFeeTokens: [
        {
          ...GAS_FEE_TOKEN_MOCK,
          tokenAddress: NATIVE_TOKEN_ADDRESS,
        },
      ],
    });

    expect(updateSelectedGasFeeTokenMock).toHaveBeenCalledTimes(0);
    expect(mockSetConfirmationMetric).not.toHaveBeenCalled();
  });

  it('selects second gas fee token if 7702 and future native token', () => {
    useIsGaslessSupportedMock.mockReturnValue({
      isSupported: true,
      isSmartTransaction: false,
      pending: false,
    });
    useHasInsufficientBalanceMock.mockReturnValue({
      hasInsufficientBalance: true,
    });

    runHook({
      gasFeeTokens: [
        {
          ...GAS_FEE_TOKEN_MOCK,
          tokenAddress: NATIVE_TOKEN_ADDRESS,
        },
        GAS_FEE_TOKEN_MOCK,
      ],
    });

    expect(updateSelectedGasFeeTokenMock).toHaveBeenCalledTimes(1);
    expect(mockSetConfirmationMetric).toHaveBeenCalledTimes(1);
    expect(mockSetConfirmationMetric).toHaveBeenCalledWith({
      properties: {
        gas_payment_token_default: true,
        gas_payment_token_default_symbol: GAS_FEE_TOKEN_MOCK.symbol,
      },
    });
  });
});
