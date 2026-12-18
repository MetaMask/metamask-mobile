import { renderHook } from '@testing-library/react-hooks';
import {
  TransactionMeta,
  TransactionType,
} from '@metamask/transaction-controller';
import { useInsufficientBalanceAlert } from './useInsufficientBalanceAlert';
import { useTransactionMetadataRequest } from '../transactions/useTransactionMetadataRequest';
import { useAccountNativeBalance } from '../useAccountNativeBalance';
import { strings } from '../../../../../../locales/i18n';
import { AlertKeys } from '../../constants/alerts';
import { RowAlertKey } from '../../components/UI/info-row/alert-row/constants';
import { Severity } from '../../types/alerts';
import { useConfirmReject } from '../useConfirmReject';
import { useConfirmationContext } from '../../context/confirmation-context';
import { useRampNavigation } from '../../../../UI/Ramp/hooks/useRampNavigation';
import { useIsGaslessSupported } from '../gas/useIsGaslessSupported';
import { useTransactionPayHasSourceAmount } from '../pay/useTransactionPayHasSourceAmount';
import { useHasInsufficientBalance } from '../useHasInsufficientBalance';
import { usePredictWithdrawGasFeeToken } from '../gas/usePredictWithdrawGasFeeToken';
import { selectUseTransactionSimulations } from '../../../../../selectors/preferencesController';
import {
  useIsTransactionPayLoading,
  useTransactionPayFiatPayment,
} from '../pay/useTransactionPayData';
import { Hex } from '@metamask/byte-utils';
import Logger from '../../../../../util/Logger';

jest.mock('../../../../../util/navigation/navUtils', () => ({
  ...jest.requireActual('../../../../../util/navigation/navUtils'),
  useParams: jest.fn().mockReturnValue({
    params: {
      maxValueMode: false,
    },
  }),
}));

jest.mock('react-redux', () => ({
  ...jest.requireActual('react-redux'),
  useSelector: jest.fn().mockImplementation((selector) => selector()),
}));

jest.mock('@react-navigation/native', () => {
  const actualNav = jest.requireActual('@react-navigation/native');
  return {
    ...actualNav,
    useNavigation: () => ({
      navigate: jest.fn(),
    }),
  };
});

jest.mock('../../../../../selectors/preferencesController');
jest.mock('../useHasInsufficientBalance');
jest.mock('../useConfirmReject');
jest.mock('../transactions/useTransactionMetadataRequest');
jest.mock('../useAccountNativeBalance');
jest.mock('../../../../../../locales/i18n');
jest.mock('../../../../../selectors/networkController');
jest.mock('../../context/confirmation-context');
jest.mock('../../../../UI/Ramp/hooks/useRampNavigation', () => ({
  useRampNavigation: jest.fn(),
}));
jest.mock('../gas/useIsGaslessSupported');
jest.mock('../pay/useTransactionPayHasSourceAmount');
jest.mock('../pay/useTransactionPayData');
jest.mock('../gas/usePredictWithdrawGasFeeToken');
jest.mock('../../../../../util/Logger');

describe('useInsufficientBalanceAlert', () => {
  const mockUseTransactionMetadataRequest = jest.mocked(
    useTransactionMetadataRequest,
  );
  const mockUseAccountNativeBalance = jest.mocked(useAccountNativeBalance);
  const mockUseConfirmReject = jest.mocked(useConfirmReject);
  const mockSelectUseTransactionSimulations = jest.mocked(
    selectUseTransactionSimulations,
  );
  const mockUseConfirmationContext = jest.mocked(useConfirmationContext);
  const mockUseRampNavigation = jest.mocked(useRampNavigation);
  const mockGoToBuy = jest.fn().mockResolvedValue(undefined);
  const useIsGaslessSupportedMock = jest.mocked(useIsGaslessSupported);
  const useTransactionPayHasSourceAmountMock = jest.mocked(
    useTransactionPayHasSourceAmount,
  );
  const useHasInsufficientBalanceMock = jest.mocked(useHasInsufficientBalance);
  const useIsTransactionPayLoadingMock = jest.mocked(
    useIsTransactionPayLoading,
  );
  const useTransactionPayFiatPaymentMock = jest.mocked(
    useTransactionPayFiatPayment,
  );
  const usePredictWithdrawGasFeeTokenMock = jest.mocked(
    usePredictWithdrawGasFeeToken,
  );

  const mockChainId = '0x1' as Hex;
  const mockFromAddress = '0x123';
  const mockNativeCurrency = 'ETH';
  const mockTransaction = {
    chainId: mockChainId,
    txParams: {
      from: mockFromAddress,
      value: '0x5',
      gas: '0x2',
      maxFeePerGas: '0x3',
    },
  } as unknown as TransactionMeta;

  beforeEach(() => {
    jest.clearAllMocks();

    useIsGaslessSupportedMock.mockReturnValue({
      isSmartTransaction: false,
      isSupported: false,
      pending: false,
    });
    mockUseAccountNativeBalance.mockReturnValue({
      balanceWeiInHex: '0x8', // 8 wei
    } as unknown as ReturnType<typeof useAccountNativeBalance>);
    mockUseTransactionMetadataRequest.mockReturnValue(mockTransaction);
    mockSelectUseTransactionSimulations.mockReturnValue(false);

    (strings as jest.Mock).mockImplementation((key, params) => {
      if (key === 'alert_system.insufficient_balance.buy_action') {
        return `Buy ${params.nativeCurrency}`;
      }
      if (key === 'alert_system.insufficient_balance.message') {
        return `Insufficient ${params.nativeCurrency} balance`;
      }
      if (key === 'alert_system.insufficient_balance.title') {
        return 'Insufficient Balance';
      }
      return key;
    });
    mockUseConfirmReject.mockReturnValue({
      onReject: jest.fn(),
    });
    mockUseConfirmationContext.mockReturnValue({
      isTransactionValueUpdating: false,
    } as unknown as ReturnType<typeof useConfirmationContext>);
    mockUseRampNavigation.mockReturnValue({
      goToBuy: mockGoToBuy,
      goToAggregator: jest.fn(),
      goToSell: jest.fn(),
    });

    useTransactionPayHasSourceAmountMock.mockReturnValue(false);

    useHasInsufficientBalanceMock.mockReturnValue({
      hasInsufficientBalance: true,
      nativeCurrency: mockNativeCurrency,
    });

    useIsTransactionPayLoadingMock.mockReturnValue(false);
    useTransactionPayFiatPaymentMock.mockReturnValue(undefined);
    usePredictWithdrawGasFeeTokenMock.mockReturnValue({
      isPending: false,
      isUnavailable: false,
      recheck: jest.fn(),
    });
  });

  it('return empty array when no transaction metadata is available', () => {
    mockUseTransactionMetadataRequest.mockReturnValue(undefined);

    const { result } = renderHook(() => useInsufficientBalanceAlert());
    expect(result.current).toEqual([]);
  });

  it('return empty array when isTransactionValueUpdating is true', () => {
    mockUseConfirmationContext.mockReturnValue({
      isTransactionValueUpdating: true,
    } as unknown as ReturnType<typeof useConfirmationContext>);

    const { result } = renderHook(() => useInsufficientBalanceAlert());
    expect(result.current).toEqual([]);
  });

  it('return alert when balance is insufficient and has GasFeeTokens but not selected gas fee token', () => {
    useIsGaslessSupportedMock.mockReturnValueOnce({
      isSmartTransaction: true,
      isSupported: true,
      pending: false,
    });
    mockSelectUseTransactionSimulations.mockReturnValueOnce(true);
    const txWithGasFeeTokens = {
      ...mockTransaction,
      gasFeeTokens: [
        {
          tokenAddress: '0xabc' as Hex,
          symbol: 'GFT',
          decimals: 18,
        },
      ],
    } as unknown as TransactionMeta;
    mockUseTransactionMetadataRequest.mockReturnValue(txWithGasFeeTokens);

    const { result } = renderHook(() => useInsufficientBalanceAlert());

    expect(result.current).toEqual([
      {
        action: {
          label: `Buy ${mockNativeCurrency}`,
          callback: expect.any(Function),
        },
        isBlocking: true,
        field: RowAlertKey.EstimatedFee,
        key: AlertKeys.InsufficientBalance,
        message: `Insufficient ${mockNativeCurrency} balance`,
        title: 'Insufficient Balance',
        severity: Severity.Danger,
        skipConfirmation: true,
      },
    ]);
  });

  it('return alert when balance is insufficient (with maxFeePerGas)', () => {
    // Transaction needs: value (5) + (maxFeePerGas (3) * gas (2)) = 11 wei
    // Balance is only 8 wei, so should show alert
    const { result } = renderHook(() => useInsufficientBalanceAlert());

    expect(result.current).toEqual([
      {
        action: {
          label: `Buy ${mockNativeCurrency}`,
          callback: expect.any(Function),
        },
        isBlocking: true,
        field: RowAlertKey.EstimatedFee,
        key: AlertKeys.InsufficientBalance,
        message: `Insufficient ${mockNativeCurrency} balance`,
        title: 'Insufficient Balance',
        severity: Severity.Danger,
        skipConfirmation: true,
      },
    ]);
  });

  it('onReject is called when callback is called', () => {
    const onRejectMock = jest.fn().mockResolvedValue(undefined);
    mockUseConfirmReject.mockReturnValue({
      onReject: onRejectMock,
    });
    const { result } = renderHook(() => useInsufficientBalanceAlert());

    const callback = result?.current[0]?.action?.callback;
    callback?.();
    expect(onRejectMock).toHaveBeenCalled();
    expect(onRejectMock).toHaveBeenCalledWith(undefined, true);
  });

  it('logs when the buy or reject actions fail', async () => {
    const buyError = new Error('buy failed');
    const rejectError = new Error('reject failed');
    mockGoToBuy.mockRejectedValueOnce(buyError);
    mockUseConfirmReject.mockReturnValue({
      onReject: jest.fn().mockRejectedValue(rejectError),
    });
    const { result } = renderHook(() => useInsufficientBalanceAlert());

    result.current[0]?.action?.callback?.();
    await new Promise(process.nextTick);

    expect(Logger.error).toHaveBeenCalledWith(
      buyError,
      'Insufficient balance alert: failed to open buy',
    );
    expect(Logger.error).toHaveBeenCalledWith(
      rejectError,
      'Insufficient balance alert: failed to reject confirmation',
    );
  });

  it('return alert when balance is insufficient (with gasPrice)', () => {
    const txWithGasPrice = {
      ...mockTransaction,
      txParams: {
        ...mockTransaction.txParams,
        maxFeePerGas: undefined,
        gasPrice: '0x3', // 3 wei per gas
      },
    };
    mockUseTransactionMetadataRequest.mockReturnValue(txWithGasPrice);

    const { result } = renderHook(() => useInsufficientBalanceAlert());
    expect(result.current).toHaveLength(1);
    expect(result.current[0].key).toBe(AlertKeys.InsufficientBalance);
  });

  it('handle transaction with no value but with gas fees', () => {
    const txWithNoValue = {
      ...mockTransaction,
      txParams: {
        ...mockTransaction.txParams,
        value: '0x0',
      },
    };
    mockUseTransactionMetadataRequest.mockReturnValue(txWithNoValue);
    mockUseAccountNativeBalance.mockReturnValue({
      balanceWeiInHex: '0x5',
    } as unknown as ReturnType<typeof useAccountNativeBalance>);

    const { result } = renderHook(() => useInsufficientBalanceAlert());

    expect(result.current).toHaveLength(1);
    expect(result.current[0].key).toBe(AlertKeys.InsufficientBalance);
  });

  it('returns empty array if transaction type is predictWithdraw', () => {
    mockUseTransactionMetadataRequest.mockReturnValue({
      ...mockTransaction,
      type: TransactionType.predictWithdraw,
    } as unknown as TransactionMeta);

    const { result } = renderHook(() => useInsufficientBalanceAlert());

    expect(result.current).toStrictEqual([]);
  });

  it('returns empty array for predict withdraw without a selected gas fee token', () => {
    useIsGaslessSupportedMock.mockReturnValue({
      isSmartTransaction: true,
      isSupported: true,
      pending: false,
    });
    mockSelectUseTransactionSimulations.mockReturnValue(true);
    mockUseTransactionMetadataRequest.mockReturnValue({
      ...mockTransaction,
      type: TransactionType.predictWithdraw,
      selectedGasFeeToken: undefined,
      gasFeeTokens: [
        {
          tokenAddress: '0xabc' as Hex,
          symbol: 'GFT',
          decimals: 18,
        },
      ],
    } as unknown as TransactionMeta);

    const { result } = renderHook(() => useInsufficientBalanceAlert());

    expect(result.current).toStrictEqual([]);
  });

  it('returns empty array for predict withdraw when the Safe withdraw can pay gas in pUSD despite an empty gas fee token list', () => {
    useIsGaslessSupportedMock.mockReturnValue({
      isSmartTransaction: true,
      isSupported: true,
      pending: false,
    });
    mockSelectUseTransactionSimulations.mockReturnValue(true);
    mockUseTransactionMetadataRequest.mockReturnValue({
      ...mockTransaction,
      type: TransactionType.predictWithdraw,
      selectedGasFeeToken: '0xabc' as Hex,
      isGasFeeTokenIgnoredIfBalance: true,
      gasFeeTokens: [],
    } as unknown as TransactionMeta);

    const { result } = renderHook(() => useInsufficientBalanceAlert());

    expect(result.current).toStrictEqual([]);
  });

  it('returns empty array for predict withdraw while the Safe withdraw gas fee token check is pending', () => {
    useIsGaslessSupportedMock.mockReturnValue({
      isSmartTransaction: true,
      isSupported: true,
      pending: false,
    });
    mockSelectUseTransactionSimulations.mockReturnValue(true);
    usePredictWithdrawGasFeeTokenMock.mockReturnValue({
      isPending: true,
      isUnavailable: false,
      recheck: jest.fn(),
    });
    mockUseTransactionMetadataRequest.mockReturnValue({
      ...mockTransaction,
      type: TransactionType.predictWithdraw,
      selectedGasFeeToken: '0xabc' as Hex,
      isGasFeeTokenIgnoredIfBalance: true,
      gasFeeTokens: [],
    } as unknown as TransactionMeta);

    const { result } = renderHook(() => useInsufficientBalanceAlert());

    expect(result.current).toStrictEqual([]);
  });

  it('returns alert for predict withdraw when the Safe withdraw cannot pay gas in pUSD', () => {
    useIsGaslessSupportedMock.mockReturnValue({
      isSmartTransaction: true,
      isSupported: true,
      pending: false,
    });
    mockSelectUseTransactionSimulations.mockReturnValue(true);
    usePredictWithdrawGasFeeTokenMock.mockReturnValue({
      isPending: false,
      isUnavailable: true,
      recheck: jest.fn(),
    });
    mockUseTransactionMetadataRequest.mockReturnValue({
      ...mockTransaction,
      type: TransactionType.predictWithdraw,
      selectedGasFeeToken: '0xabc' as Hex,
      isGasFeeTokenIgnoredIfBalance: true,
      gasFeeTokens: [],
    } as unknown as TransactionMeta);

    const { result } = renderHook(() => useInsufficientBalanceAlert());

    expect(result.current).toHaveLength(1);
    expect(result.current[0].key).toBe(AlertKeys.InsufficientBalance);
  });

  it('returns alert for non-withdraw transaction when the forced gas fee token is missing from an empty gas fee token list', () => {
    useIsGaslessSupportedMock.mockReturnValue({
      isSmartTransaction: true,
      isSupported: true,
      pending: false,
    });
    mockSelectUseTransactionSimulations.mockReturnValue(true);
    mockUseTransactionMetadataRequest.mockReturnValue({
      ...mockTransaction,
      type: TransactionType.contractInteraction,
      selectedGasFeeToken: '0xabc' as Hex,
      isGasFeeTokenIgnoredIfBalance: true,
      gasFeeTokens: [],
    } as unknown as TransactionMeta);

    const { result } = renderHook(() => useInsufficientBalanceAlert());

    expect(result.current).toHaveLength(1);
    expect(result.current[0].key).toBe(AlertKeys.InsufficientBalance);
  });

  it.each([
    TransactionType.perpsWithdraw,
    TransactionType.perpsLighterWithdraw,
  ])('returns empty array if transaction type is %s', (type) => {
    mockUseTransactionMetadataRequest.mockReturnValue({
      ...mockTransaction,
      type,
    } as unknown as TransactionMeta);

    const { result } = renderHook(() => useInsufficientBalanceAlert());

    expect(result.current).toStrictEqual([]);
  });

  it('returns empty array if transaction type is moneyAccountWithdraw', () => {
    mockUseTransactionMetadataRequest.mockReturnValue({
      ...mockTransaction,
      type: TransactionType.moneyAccountWithdraw,
    } as unknown as TransactionMeta);

    const { result } = renderHook(() => useInsufficientBalanceAlert());

    expect(result.current).toStrictEqual([]);
  });

  it('returns empty array when using pay source amounts', () => {
    useTransactionPayHasSourceAmountMock.mockReturnValue(true);

    const { result } = renderHook(() => useInsufficientBalanceAlert());

    expect(result.current).toEqual([]);
  });

  it('returns empty array when fiat payment method is selected', () => {
    useTransactionPayFiatPaymentMock.mockReturnValue({
      selectedPaymentMethodId: 'apple-pay-123',
    } as ReturnType<typeof useTransactionPayFiatPayment>);

    const { result } = renderHook(() => useInsufficientBalanceAlert());

    expect(result.current).toEqual([]);
  });

  describe('when ignoreGasFeeToken is true', () => {
    it('returns empty array', () => {
      useHasInsufficientBalanceMock.mockReturnValue({
        hasInsufficientBalance: false,
        nativeCurrency: mockNativeCurrency,
      });

      const { result } = renderHook(() =>
        useInsufficientBalanceAlert({ ignoreGasFeeToken: true }),
      );
      expect(result.current).toEqual([]);
    });

    it('returns alert when balance is insufficient', () => {
      const { result } = renderHook(() =>
        useInsufficientBalanceAlert({ ignoreGasFeeToken: true }),
      );

      expect(result.current).toEqual([
        {
          action: {
            label: `Buy ${mockNativeCurrency}`,
            callback: expect.any(Function),
          },
          isBlocking: true,
          field: RowAlertKey.EstimatedFee,
          key: AlertKeys.InsufficientBalance,
          message: `Insufficient ${mockNativeCurrency} balance`,
          title: 'Insufficient Balance',
          severity: Severity.Danger,
          skipConfirmation: true,
        },
      ]);
    });
  });

  describe('when isGasFeeSponsored is true', () => {
    it('returns empty array', () => {
      useIsGaslessSupportedMock.mockReturnValue({
        isSmartTransaction: true,
        isSupported: true,
        pending: false,
      });
      mockUseAccountNativeBalance.mockReturnValue({
        balanceWeiInHex: '0xC',
      } as unknown as ReturnType<typeof useAccountNativeBalance>);
      const txWithGasFeeSponsored = {
        ...mockTransaction,
        isGasFeeSponsored: true,
      };
      mockUseTransactionMetadataRequest.mockReturnValue(txWithGasFeeSponsored);

      const { result } = renderHook(() => useInsufficientBalanceAlert());
      expect(result.current).toEqual([]);
    });

    it('returns alert when transaction is revoke delegation', () => {
      useIsGaslessSupportedMock.mockReturnValue({
        isSmartTransaction: true,
        isSupported: true,
        pending: false,
      });
      const txWithGasFeeSponsored = {
        ...mockTransaction,
        isGasFeeSponsored: true,
        type: TransactionType.revokeDelegation,
      };
      mockUseTransactionMetadataRequest.mockReturnValue(txWithGasFeeSponsored);

      const { result } = renderHook(() => useInsufficientBalanceAlert());

      expect(result.current).toEqual([
        {
          action: {
            label: `Buy ${mockNativeCurrency}`,
            callback: expect.any(Function),
          },
          isBlocking: true,
          field: RowAlertKey.EstimatedFee,
          key: AlertKeys.InsufficientBalance,
          message: `Insufficient ${mockNativeCurrency} balance`,
          title: 'Insufficient Balance',
          severity: Severity.Danger,
          skipConfirmation: true,
        },
      ]);
    });
  });

  describe('isQuotesLoading', () => {
    it('returns empty array when quotes are loading and gas fee tokens exist but none selected', () => {
      useIsGaslessSupportedMock.mockReturnValueOnce({
        isSmartTransaction: true,
        isSupported: true,
        pending: false,
      });
      mockSelectUseTransactionSimulations.mockReturnValueOnce(true);
      useIsTransactionPayLoadingMock.mockReturnValue(true);

      const txWithGasFeeTokens = {
        ...mockTransaction,
        gasFeeTokens: [
          {
            tokenAddress: '0xabc' as Hex,
            symbol: 'GFT',
            decimals: 18,
          },
        ],
        selectedGasFeeToken: undefined,
      } as unknown as TransactionMeta;
      mockUseTransactionMetadataRequest.mockReturnValue(txWithGasFeeTokens);

      const { result } = renderHook(() => useInsufficientBalanceAlert());

      expect(result.current).toEqual([]);
    });

    it('returns alert when quotes are not loading and gas fee tokens exist but none selected', () => {
      useIsGaslessSupportedMock.mockReturnValueOnce({
        isSmartTransaction: true,
        isSupported: true,
        pending: false,
      });
      mockSelectUseTransactionSimulations.mockReturnValueOnce(true);
      useIsTransactionPayLoadingMock.mockReturnValue(false);

      const txWithGasFeeTokens = {
        ...mockTransaction,
        gasFeeTokens: [
          {
            tokenAddress: '0xabc' as Hex,
            symbol: 'GFT',
            decimals: 18,
          },
        ],
        selectedGasFeeToken: undefined,
      } as unknown as TransactionMeta;
      mockUseTransactionMetadataRequest.mockReturnValue(txWithGasFeeTokens);

      const { result } = renderHook(() => useInsufficientBalanceAlert());

      expect(result.current).toEqual([
        {
          action: {
            label: `Buy ${mockNativeCurrency}`,
            callback: expect.any(Function),
          },
          isBlocking: true,
          field: RowAlertKey.EstimatedFee,
          key: AlertKeys.InsufficientBalance,
          message: `Insufficient ${mockNativeCurrency} balance`,
          title: 'Insufficient Balance',
          severity: Severity.Danger,
          skipConfirmation: true,
        },
      ]);
    });

    it('returns alert when quotes loading is undefined (default case)', () => {
      useIsGaslessSupportedMock.mockReturnValueOnce({
        isSmartTransaction: true,
        isSupported: true,
        pending: false,
      });
      mockSelectUseTransactionSimulations.mockReturnValueOnce(true);
      useIsTransactionPayLoadingMock.mockReturnValue(
        undefined as unknown as ReturnType<typeof useIsTransactionPayLoading>,
      );

      const txWithGasFeeTokens = {
        ...mockTransaction,
        gasFeeTokens: [
          {
            tokenAddress: '0xabc' as Hex,
            symbol: 'GFT',
            decimals: 18,
          },
        ],
        selectedGasFeeToken: undefined,
      } as unknown as TransactionMeta;
      mockUseTransactionMetadataRequest.mockReturnValue(txWithGasFeeTokens);

      const { result } = renderHook(() => useInsufficientBalanceAlert());

      expect(result.current).toEqual([
        {
          action: {
            label: `Buy ${mockNativeCurrency}`,
            callback: expect.any(Function),
          },
          isBlocking: true,
          field: RowAlertKey.EstimatedFee,
          key: AlertKeys.InsufficientBalance,
          message: `Insufficient ${mockNativeCurrency} balance`,
          title: 'Insufficient Balance',
          severity: Severity.Danger,
          skipConfirmation: true,
        },
      ]);
    });
  });
});
