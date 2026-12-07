import { renderHook, act } from '@testing-library/react-hooks';
import { useSelector } from 'react-redux';
import { PaymentOverride } from '@metamask/transaction-pay-controller';
import { TransactionType } from '@metamask/transaction-controller';
import Engine from '../../../../../../core/Engine';
import { useTransactionMetadataRequest } from '../../transactions/useTransactionMetadataRequest';
import { useClearPaymentOverride } from './useClearPaymentOverride';
import type { RootState } from '../../../../../../reducers';

jest.mock('react-redux', () => ({
  ...jest.requireActual('react-redux'),
  useSelector: jest.fn(),
}));
jest.mock('../../transactions/useTransactionMetadataRequest');
jest.mock('../../../../../../core/Engine', () => ({
  context: {
    TransactionPayController: {
      setTransactionConfig: jest.fn(),
    },
  },
}));

const TRANSACTION_ID = 'tx-1';

describe('useClearPaymentOverride', () => {
  const useSelectorMock = jest.mocked(useSelector);
  const useTransactionMetadataRequestMock = jest.mocked(
    useTransactionMetadataRequest,
  );
  const setTransactionConfigMock = jest.mocked(
    Engine.context.TransactionPayController.setTransactionConfig,
  );

  function mockSelectors({
    paymentOverride,
    isMaxAmount = false,
  }: {
    paymentOverride?: PaymentOverride;
    isMaxAmount?: boolean;
  }) {
    const state = {
      engine: {
        backgroundState: {
          TransactionPayController: {
            transactionData: {
              [TRANSACTION_ID]: {
                paymentOverride,
                isMaxAmount,
              },
            },
          },
        },
      },
    } as unknown as RootState;

    useSelectorMock.mockImplementation((selector) =>
      (selector as (s: RootState) => unknown)(state),
    );
  }

  beforeEach(() => {
    jest.clearAllMocks();
    useTransactionMetadataRequestMock.mockReturnValue({
      id: TRANSACTION_ID,
    } as never);
  });

  it('clears paymentOverride, refundTo, and atomic when override is active', () => {
    mockSelectors({ paymentOverride: PaymentOverride.MoneyAccount });

    const { result } = renderHook(() => useClearPaymentOverride());

    act(() => {
      result.current();
    });

    expect(setTransactionConfigMock).toHaveBeenCalledWith(
      TRANSACTION_ID,
      expect.any(Function),
    );

    const config = {
      paymentOverride: PaymentOverride.MoneyAccount,
      refundTo: '0xsomeaddress',
      atomic: false,
    } as Record<string, unknown>;
    setTransactionConfigMock.mock.calls[0][1](config as never);

    expect(config.paymentOverride).toBeUndefined();
    expect(config.refundTo).toBeUndefined();
    expect(config.atomic).toBeUndefined();
  });

  it('keeps atomic false for a max-amount membership subscription deposit', () => {
    useTransactionMetadataRequestMock.mockReturnValue({
      id: TRANSACTION_ID,
      type: TransactionType.membershipSubscription,
    } as never);
    mockSelectors({
      paymentOverride: PaymentOverride.MoneyAccount,
      isMaxAmount: true,
    });

    const { result } = renderHook(() => useClearPaymentOverride());

    act(() => {
      result.current();
    });

    const config = {
      paymentOverride: PaymentOverride.MoneyAccount,
      refundTo: '0xsomeaddress',
      atomic: false,
    } as Record<string, unknown>;
    setTransactionConfigMock.mock.calls[0][1](config as never);

    expect(config.paymentOverride).toBeUndefined();
    expect(config.refundTo).toBeUndefined();
    expect(config.atomic).toBe(false);
  });

  it('keeps atomic false for a max-amount money account deposit', () => {
    useTransactionMetadataRequestMock.mockReturnValue({
      id: TRANSACTION_ID,
      type: TransactionType.moneyAccountDeposit,
    } as never);
    mockSelectors({
      paymentOverride: PaymentOverride.MoneyAccount,
      isMaxAmount: true,
    });

    const { result } = renderHook(() => useClearPaymentOverride());

    act(() => {
      result.current();
    });

    const config = {
      paymentOverride: PaymentOverride.MoneyAccount,
      refundTo: '0xsomeaddress',
      atomic: false,
    } as Record<string, unknown>;
    setTransactionConfigMock.mock.calls[0][1](config as never);

    expect(config.paymentOverride).toBeUndefined();
    expect(config.refundTo).toBeUndefined();
    expect(config.atomic).toBe(false);
  });

  it.each([
    ['the atomic hint of a fixed-spread Max', true, undefined],
    ['a premium non-atomic deposit', false, false],
  ])('keeps %s on a money account deposit', (_case, isMaxAmount, atomic) => {
    useTransactionMetadataRequestMock.mockReturnValue({
      id: TRANSACTION_ID,
      type: TransactionType.moneyAccountDeposit,
    } as never);
    mockSelectors({
      paymentOverride: PaymentOverride.MoneyAccount,
      isMaxAmount,
    });

    const { result } = renderHook(() => useClearPaymentOverride());

    act(() => {
      result.current();
    });

    const config = { atomic } as Record<string, unknown>;
    setTransactionConfigMock.mock.calls[0][1](config as never);

    expect(config.atomic).toBe(atomic);
  });

  it('clears atomic for a max-amount non-deposit transaction', () => {
    useTransactionMetadataRequestMock.mockReturnValue({
      id: TRANSACTION_ID,
      type: TransactionType.perpsWithdraw,
    } as never);
    mockSelectors({
      paymentOverride: PaymentOverride.MoneyAccount,
      isMaxAmount: true,
    });

    const { result } = renderHook(() => useClearPaymentOverride());

    act(() => {
      result.current();
    });

    const config = { atomic: false } as Record<string, unknown>;
    setTransactionConfigMock.mock.calls[0][1](config as never);

    expect(config.atomic).toBeUndefined();
  });

  it('does not call setTransactionConfig when no override is active', () => {
    mockSelectors({ paymentOverride: undefined });

    const { result } = renderHook(() => useClearPaymentOverride());

    act(() => {
      result.current();
    });

    expect(setTransactionConfigMock).not.toHaveBeenCalled();
  });

  it('does not call setTransactionConfig when transactionId is empty', () => {
    useTransactionMetadataRequestMock.mockReturnValue(undefined);
    mockSelectors({ paymentOverride: PaymentOverride.MoneyAccount });

    const { result } = renderHook(() => useClearPaymentOverride());

    act(() => {
      result.current();
    });

    expect(setTransactionConfigMock).not.toHaveBeenCalled();
  });

  it('clears isMaxAmount for a max-amount predict deposit', () => {
    useTransactionMetadataRequestMock.mockReturnValue({
      id: TRANSACTION_ID,
      type: TransactionType.predictDeposit,
    } as never);
    mockSelectors({
      paymentOverride: PaymentOverride.MoneyAccount,
      isMaxAmount: true,
    });

    const { result } = renderHook(() => useClearPaymentOverride());

    act(() => {
      result.current();
    });

    const config: Record<string, unknown> = {
      paymentOverride: PaymentOverride.MoneyAccount,
      refundTo: '0xsomeaddress',
      atomic: false,
      isMaxAmount: true,
    };
    setTransactionConfigMock.mock.calls[0][1](config);

    expect(config.paymentOverride).toBeUndefined();
    expect(config.refundTo).toBeUndefined();
    expect(config.atomic).toBeUndefined();
    expect(config.isMaxAmount).toBe(false);
  });

  it.each([
    TransactionType.moneyAccountDeposit,
    TransactionType.perpsWithdraw,
    TransactionType.predictWithdraw,
  ] as const)('preserves isMaxAmount for a max-amount %s', (type) => {
    useTransactionMetadataRequestMock.mockReturnValue({
      id: TRANSACTION_ID,
      type,
    } as never);
    mockSelectors({
      paymentOverride: PaymentOverride.MoneyAccount,
      isMaxAmount: true,
    });

    const { result } = renderHook(() => useClearPaymentOverride());

    act(() => {
      result.current();
    });

    const config: Record<string, unknown> = {
      paymentOverride: PaymentOverride.MoneyAccount,
      isMaxAmount: true,
    };
    setTransactionConfigMock.mock.calls[0][1](config);

    expect(config.isMaxAmount).toBe(true);
  });
});
