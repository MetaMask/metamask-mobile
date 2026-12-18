import { renderHook, act } from '@testing-library/react-hooks';

import { useFiatConfirm } from './useFiatConfirm';
import { useTransactionMetadataRequest } from '../transactions/useTransactionMetadataRequest';
import {
  useTransactionPayFiatPayment,
  useTransactionPayTotals,
} from './useTransactionPayData';
import { useHeadlessBuy } from '../../../../UI/Ramp/headless';
import { useConfirmationContext } from '../../context/confirmation-context';
import Engine from '../../../../../core/Engine';
import { TransactionMeta } from '@metamask/transaction-controller';
import { getTransactionPayFiatTestOptions } from '../../../../../util/environment';

jest.mock('../transactions/useTransactionMetadataRequest');
jest.mock('./useTransactionPayData');
jest.mock('../../../../UI/Ramp/headless');
jest.mock('../../context/confirmation-context');
jest.mock('../../../../../util/environment');
jest.mock('../../../../../core/Engine', () => ({
  context: {
    TransactionPayController: {
      updateFiatPayment: jest.fn(),
    },
  },
}));

const TRANSACTION_ID_MOCK = 'tx-123';

describe('useFiatConfirm', () => {
  const startHeadlessBuyMock = jest.fn();
  const setHeadlessBuyErrorMock = jest.fn();
  const setIsConfirmationSubmittingMock = jest.fn();
  const setIsHeadlessBuyInProgressMock = jest.fn();

  beforeEach(() => {
    jest.resetAllMocks();

    jest.mocked(useHeadlessBuy).mockReturnValue({
      startHeadlessBuy: startHeadlessBuyMock,
    } as unknown as ReturnType<typeof useHeadlessBuy>);

    jest.mocked(useConfirmationContext).mockReturnValue({
      setHeadlessBuyError: setHeadlessBuyErrorMock,
      setIsConfirmationSubmitting: setIsConfirmationSubmittingMock,
      setIsHeadlessBuyInProgress: setIsHeadlessBuyInProgressMock,
    } as unknown as ReturnType<typeof useConfirmationContext>);

    jest.mocked(useTransactionMetadataRequest).mockReturnValue({
      id: TRANSACTION_ID_MOCK,
      txParams: {},
    } as unknown as TransactionMeta);

    jest.mocked(useTransactionPayFiatPayment).mockReturnValue(undefined);
    jest.mocked(getTransactionPayFiatTestOptions).mockReturnValue(undefined);

    jest.mocked(useTransactionPayTotals).mockReturnValue({
      total: { fiat: '55.00', usd: '55.00' },
      fees: {
        metaMask: { fiat: '0.50', usd: '0.50' },
        provider: { fiat: '1.00', usd: '1.00' },
        providerFiat: { fiat: '3.00', usd: '3.00' },
        sourceNetwork: {
          estimate: { fiat: '0.50', usd: '0.50', raw: '0', human: '0' },
          max: { fiat: '0.50', usd: '0.50', raw: '0', human: '0' },
        },
        targetNetwork: { fiat: '0', usd: '0' },
      },
    } as never);
  });

  it('returns isFiatPaymentSelected as false when no fiat payment', () => {
    const { result } = renderHook(() => useFiatConfirm());

    expect(result.current.isFiatPaymentSelected).toBe(false);
    expect(result.current.orderId).toBeUndefined();
  });

  it('returns isFiatPaymentSelected as true when payment method selected', () => {
    jest.mocked(useTransactionPayFiatPayment).mockReturnValue({
      selectedPaymentMethodId: 'pm-123',
    } as never);

    const { result } = renderHook(() => useFiatConfirm());

    expect(result.current.isFiatPaymentSelected).toBe(true);
  });

  it('returns orderId from fiat payment', () => {
    jest.mocked(useTransactionPayFiatPayment).mockReturnValue({
      selectedPaymentMethodId: 'pm-123',
      orderId: 'order-abc',
    } as never);

    const { result } = renderHook(() => useFiatConfirm());

    expect(result.current.orderId).toBe('order-abc');
  });

  describe('onFiatConfirm', () => {
    it('does nothing when rampsQuote is missing', () => {
      jest.mocked(useTransactionPayFiatPayment).mockReturnValue({
        selectedPaymentMethodId: 'pm-123',
        amountFiat: '50.00',
        caipAssetId: 'eip155:1/erc20:0xabc',
      } as never);

      const { result } = renderHook(() => useFiatConfirm());

      act(() => {
        result.current.onFiatConfirm();
      });

      expect(startHeadlessBuyMock).not.toHaveBeenCalled();
      expect(setIsHeadlessBuyInProgressMock).not.toHaveBeenCalled();
    });

    it('does nothing when assetId is missing', () => {
      jest.mocked(useTransactionPayFiatPayment).mockReturnValue({
        selectedPaymentMethodId: 'pm-123',
        amountFiat: '50.00',
        rampsQuote: { id: 'quote-1' },
      } as never);

      const { result } = renderHook(() => useFiatConfirm());

      act(() => {
        result.current.onFiatConfirm();
      });

      expect(startHeadlessBuyMock).not.toHaveBeenCalled();
    });

    it('does nothing when amountFiat is missing', () => {
      jest.mocked(useTransactionPayFiatPayment).mockReturnValue({
        selectedPaymentMethodId: 'pm-123',
        rampsQuote: { id: 'quote-1' },
        caipAssetId: 'eip155:1/erc20:0xabc',
      } as never);

      const { result } = renderHook(() => useFiatConfirm());

      act(() => {
        result.current.onFiatConfirm();
      });

      expect(startHeadlessBuyMock).not.toHaveBeenCalled();
    });

    it('clears the preparing spinner when startHeadlessBuy throws before a session exists', () => {
      startHeadlessBuyMock.mockImplementation(() => {
        throw new Error(
          'Token with asset ID "eip155:143/erc20:0xabc" not found',
        );
      });
      jest.mocked(useTransactionPayFiatPayment).mockReturnValue({
        selectedPaymentMethodId: 'pm-123',
        amountFiat: '50.00',
        rampsQuote: { id: 'quote-1' },
        caipAssetId: 'eip155:143/erc20:0xabc',
      } as never);

      const { result } = renderHook(() => useFiatConfirm());

      act(() => {
        result.current.onFiatConfirm();
      });

      expect(setIsHeadlessBuyInProgressMock).toHaveBeenCalledWith(false);
      expect(setHeadlessBuyErrorMock).toHaveBeenCalledWith(
        expect.stringContaining('not found'),
      );
    });

    it('calls startHeadlessBuy with correct params when all data present', () => {
      const mockQuote = { id: 'quote-1', provider: 'test' };

      jest.mocked(useTransactionPayFiatPayment).mockReturnValue({
        selectedPaymentMethodId: 'pm-123',
        amountFiat: '50.00',
        rampsQuote: mockQuote,
        caipAssetId: 'eip155:1/erc20:0xabc',
      } as never);

      const { result } = renderHook(() => useFiatConfirm());

      act(() => {
        result.current.onFiatConfirm();
      });

      expect(setIsHeadlessBuyInProgressMock).toHaveBeenCalledWith(true);
      expect(startHeadlessBuyMock).toHaveBeenCalledWith(
        {
          quote: mockQuote,
          assetId: 'eip155:1/erc20:0xabc',
          amount: 52,
          paymentMethodId: 'pm-123',
          currency: 'USD',
          walletAddress: undefined,
        },
        expect.objectContaining({
          onOrderCreated: expect.any(Function),
          onError: expect.any(Function),
          onClose: expect.any(Function),
        }),
      );
    });

    it('uses the fee-on-top amount for a Brazil Transak aggregator checkout', () => {
      const rampsQuote = {
        provider: '/providers/transak',
        providerInfo: { type: 'aggregator' },
        quote: {
          amountIn: 15,
          amountOut: 14.2,
          paymentMethod: '/payments/debit-credit-card',
          providerFee: 0.8,
        },
      };
      jest.mocked(useTransactionPayFiatPayment).mockReturnValue({
        selectedPaymentMethodId: '/payments/debit-credit-card',
        amountFiat: '15',
        rampsQuote,
        caipAssetId:
          'eip155:143/erc20:0xaca92e438df0b2401ff60da7e4337b687a2435da',
      } as never);

      const { result } = renderHook(() => useFiatConfirm());

      act(() => {
        result.current.onFiatConfirm();
      });

      expect(startHeadlessBuyMock).toHaveBeenCalledWith(
        expect.objectContaining({
          amount: 52,
          quote: rampsQuote,
        }),
        expect.any(Object),
      );
    });

    it('updates fiat payment with orderId on onOrderCreated callback', () => {
      jest.mocked(useTransactionPayFiatPayment).mockReturnValue({
        selectedPaymentMethodId: 'pm-123',
        amountFiat: '50.00',
        rampsQuote: { id: 'quote-1' },
        caipAssetId: 'eip155:1/erc20:0xabc',
      } as never);

      const { result } = renderHook(() => useFiatConfirm());

      act(() => {
        result.current.onFiatConfirm();
      });

      const callbacks = startHeadlessBuyMock.mock.calls[0][1];

      act(() => {
        callbacks.onOrderCreated('order-xyz');
      });

      expect(
        Engine.context.TransactionPayController.updateFiatPayment,
      ).toHaveBeenCalledWith({
        transactionId: TRANSACTION_ID_MOCK,
        callback: expect.any(Function),
      });

      const updateCall = jest.mocked(
        Engine.context.TransactionPayController.updateFiatPayment,
      ).mock.calls[0][0];
      const fiatPaymentObj = {} as { orderId?: string };
      (
        updateCall as { callback: (fp: typeof fiatPaymentObj) => void }
      ).callback(fiatPaymentObj);
      expect(fiatPaymentObj.orderId).toBe('order-xyz');
    });

    it('skips headless buy and sets a synthetic orderId when fiat test funding source is configured', () => {
      jest.mocked(getTransactionPayFiatTestOptions).mockReturnValue({
        testFundingSource: '0x1234567890123456789012345678901234567890',
      });

      jest.mocked(useTransactionPayFiatPayment).mockReturnValue({
        selectedPaymentMethodId: 'pm-123',
        amountFiat: '50.00',
        rampsQuote: { id: 'quote-1' },
        caipAssetId: 'eip155:1/erc20:0xabc',
      } as never);

      const { result } = renderHook(() => useFiatConfirm());

      act(() => {
        result.current.onFiatConfirm();
      });

      expect(startHeadlessBuyMock).not.toHaveBeenCalled();
      expect(setHeadlessBuyErrorMock).toHaveBeenCalledWith(undefined);
      expect(setIsHeadlessBuyInProgressMock).toHaveBeenCalledWith(false);
      expect(
        Engine.context.TransactionPayController.updateFiatPayment,
      ).toHaveBeenCalledWith({
        transactionId: TRANSACTION_ID_MOCK,
        callback: expect.any(Function),
      });

      const updateCall = jest.mocked(
        Engine.context.TransactionPayController.updateFiatPayment,
      ).mock.calls[0][0];
      const fiatPaymentObj = {} as { orderId?: string };
      (
        updateCall as { callback: (fp: typeof fiatPaymentObj) => void }
      ).callback(fiatPaymentObj);
      expect(fiatPaymentObj.orderId).toBe('fiat-test-funding-source');
    });

    it('does not set a synthetic orderId when fiat test funding source is configured without transaction metadata', () => {
      jest.mocked(getTransactionPayFiatTestOptions).mockReturnValue({
        testFundingSource: '0x1234567890123456789012345678901234567890',
      });
      jest
        .mocked(useTransactionMetadataRequest)
        .mockReturnValue(undefined as unknown as TransactionMeta);

      jest.mocked(useTransactionPayFiatPayment).mockReturnValue({
        selectedPaymentMethodId: 'pm-123',
        amountFiat: '50.00',
        rampsQuote: { id: 'quote-1' },
        caipAssetId: 'eip155:1/erc20:0xabc',
      } as never);

      const { result } = renderHook(() => useFiatConfirm());

      act(() => {
        result.current.onFiatConfirm();
      });

      expect(startHeadlessBuyMock).not.toHaveBeenCalled();
      expect(
        Engine.context.TransactionPayController.updateFiatPayment,
      ).not.toHaveBeenCalled();
    });

    it('does not update fiat payment when transactionMetadata is missing', () => {
      jest
        .mocked(useTransactionMetadataRequest)
        .mockReturnValue(undefined as unknown as TransactionMeta);

      jest.mocked(useTransactionPayFiatPayment).mockReturnValue({
        selectedPaymentMethodId: 'pm-123',
        amountFiat: '50.00',
        rampsQuote: { id: 'quote-1' },
        caipAssetId: 'eip155:1/erc20:0xabc',
      } as never);

      const { result } = renderHook(() => useFiatConfirm());

      act(() => {
        result.current.onFiatConfirm();
      });

      const callbacks = startHeadlessBuyMock.mock.calls[0][1];

      act(() => {
        callbacks.onOrderCreated('order-xyz');
      });

      expect(
        Engine.context.TransactionPayController.updateFiatPayment,
      ).not.toHaveBeenCalled();
    });

    it('clears previous error when starting a new fiat confirm', () => {
      jest.mocked(useTransactionPayFiatPayment).mockReturnValue({
        selectedPaymentMethodId: 'pm-123',
        amountFiat: '50.00',
        rampsQuote: { id: 'quote-1' },
        caipAssetId: 'eip155:1/erc20:0xabc',
      } as never);

      const { result } = renderHook(() => useFiatConfirm());

      act(() => {
        result.current.onFiatConfirm();
      });

      expect(setHeadlessBuyErrorMock).toHaveBeenCalledWith(undefined);
    });

    it('sets headless buy error with error.message on error callback', () => {
      jest.mocked(useTransactionPayFiatPayment).mockReturnValue({
        selectedPaymentMethodId: 'pm-123',
        amountFiat: '50.00',
        rampsQuote: { id: 'quote-1' },
        caipAssetId: 'eip155:1/erc20:0xabc',
      } as never);

      const { result } = renderHook(() => useFiatConfirm());

      act(() => {
        result.current.onFiatConfirm();
      });

      const callbacks = startHeadlessBuyMock.mock.calls[0][1];

      act(() => {
        callbacks.onError({
          code: 'AUTH_FAILED',
          message: 'Authentication failed',
        });
      });

      expect(setIsConfirmationSubmittingMock).toHaveBeenCalledWith(false);
      expect(setIsHeadlessBuyInProgressMock).toHaveBeenCalledWith(false);
      expect(setHeadlessBuyErrorMock).toHaveBeenCalledWith(
        'Authentication failed',
      );
    });

    it('sets headless buy error with fallback message when error.message is absent', () => {
      jest.mocked(useTransactionPayFiatPayment).mockReturnValue({
        selectedPaymentMethodId: 'pm-123',
        amountFiat: '50.00',
        rampsQuote: { id: 'quote-1' },
        caipAssetId: 'eip155:1/erc20:0xabc',
      } as never);

      const { result } = renderHook(() => useFiatConfirm());

      act(() => {
        result.current.onFiatConfirm();
      });

      const callbacks = startHeadlessBuyMock.mock.calls[0][1];

      act(() => {
        callbacks.onError({ code: 'UNKNOWN' });
      });

      expect(setIsHeadlessBuyInProgressMock).toHaveBeenCalledWith(false);
      expect(setHeadlessBuyErrorMock).toHaveBeenCalledWith(expect.any(String));
    });

    it('uses zero amount when totals are unavailable', () => {
      jest.mocked(useTransactionPayTotals).mockReturnValue(undefined);

      jest.mocked(useTransactionPayFiatPayment).mockReturnValue({
        selectedPaymentMethodId: 'pm-123',
        amountFiat: '50.00',
        rampsQuote: { id: 'quote-1' },
        caipAssetId: 'eip155:1/erc20:0xabc',
      } as never);

      const { result } = renderHook(() => useFiatConfirm());

      act(() => {
        result.current.onFiatConfirm();
      });

      expect(startHeadlessBuyMock).toHaveBeenCalledWith(
        expect.objectContaining({ amount: 0 }),
        expect.any(Object),
      );
    });

    it('subtracts providerFiat fee from total for buy amount', () => {
      jest.mocked(useTransactionPayTotals).mockReturnValue({
        total: { fiat: '100.00', usd: '100.00' },
        fees: {
          metaMask: { fiat: '0', usd: '0' },
          provider: { fiat: '0', usd: '0' },
          providerFiat: { fiat: '15.00', usd: '15.00' },
          sourceNetwork: {
            estimate: { fiat: '0', usd: '0', raw: '0', human: '0' },
            max: { fiat: '0', usd: '0', raw: '0', human: '0' },
          },
          targetNetwork: { fiat: '0', usd: '0' },
        },
      } as never);

      jest.mocked(useTransactionPayFiatPayment).mockReturnValue({
        selectedPaymentMethodId: 'pm-123',
        amountFiat: '50.00',
        rampsQuote: { id: 'quote-1' },
        caipAssetId: 'eip155:1/erc20:0xabc',
      } as never);

      const { result } = renderHook(() => useFiatConfirm());

      act(() => {
        result.current.onFiatConfirm();
      });

      expect(startHeadlessBuyMock).toHaveBeenCalledWith(
        expect.objectContaining({ amount: 85 }),
        expect.any(Object),
      );
    });

    it('clears error and resets headless buy in progress on close', () => {
      jest.mocked(useTransactionPayFiatPayment).mockReturnValue({
        selectedPaymentMethodId: 'pm-123',
        amountFiat: '50.00',
        rampsQuote: { id: 'quote-1' },
        caipAssetId: 'eip155:1/erc20:0xabc',
      } as never);

      const { result } = renderHook(() => useFiatConfirm());

      act(() => {
        result.current.onFiatConfirm();
      });

      const callbacks = startHeadlessBuyMock.mock.calls[0][1];

      act(() => {
        callbacks.onClose({ reason: 'user-closed' });
      });

      expect(setIsConfirmationSubmittingMock).toHaveBeenCalledWith(false);
      expect(setIsHeadlessBuyInProgressMock).toHaveBeenCalledWith(false);
      expect(setHeadlessBuyErrorMock).toHaveBeenCalledWith(undefined);
    });

    it('does not reset confirmation submitting on close after order creation', () => {
      jest.mocked(useTransactionPayFiatPayment).mockReturnValue({
        selectedPaymentMethodId: 'pm-123',
        amountFiat: '50.00',
        rampsQuote: { id: 'quote-1' },
        caipAssetId: 'eip155:1/erc20:0xabc',
      } as never);

      const { result } = renderHook(() => useFiatConfirm());

      act(() => {
        result.current.onFiatConfirm();
      });

      const callbacks = startHeadlessBuyMock.mock.calls[0][1];

      act(() => {
        callbacks.onOrderCreated('order-xyz');
        callbacks.onClose({ reason: 'order-created' });
      });

      expect(setIsConfirmationSubmittingMock).not.toHaveBeenCalled();
    });
  });
});
