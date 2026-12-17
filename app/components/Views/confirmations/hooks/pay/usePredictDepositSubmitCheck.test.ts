import { act, renderHook } from '@testing-library/react-native';
import { ToastSeverity, toast } from '@metamask/design-system-react-native';
import {
  TransactionType,
  type TransactionMeta,
} from '@metamask/transaction-controller';
import { confirmPredictDepositSubmit } from '../../../../UI/PredictNext';
import { useAlerts } from '../../context/alert-system-context';
import { useConfirmationContext } from '../../context/confirmation-context';
import { useTransactionMetadataRequest } from '../transactions/useTransactionMetadataRequest';
import {
  useIsTransactionPayLoading,
  useTransactionPayQuotesLastUpdated,
} from './useTransactionPayData';
import { useTransactionPayToken } from './useTransactionPayToken';
import { usePredictDepositSubmitCheck } from './usePredictDepositSubmitCheck';

jest.mock('@metamask/design-system-react-native', () => ({
  ...jest.requireActual('@metamask/design-system-react-native'),
  toast: Object.assign(jest.fn(), { dismiss: jest.fn() }),
}));
jest.mock('../../../../UI/PredictNext', () => ({
  confirmPredictDepositSubmit: jest.fn(),
}));
jest.mock('../transactions/useTransactionMetadataRequest');
jest.mock('../../context/confirmation-context', () => ({
  useConfirmationContext: jest.fn(),
}));
jest.mock('../../context/alert-system-context', () => ({
  useAlerts: jest.fn(),
}));
jest.mock('./useTransactionPayData', () => ({
  useIsTransactionPayLoading: jest.fn(),
  useTransactionPayQuotesLastUpdated: jest.fn(),
}));
jest.mock('./useTransactionPayToken', () => ({
  useTransactionPayToken: jest.fn(),
}));

const PAY_TOKEN_ID = 'eip155:8453/erc20:0xusdc';

const TRANSACTION_META_MOCK = {
  id: 'predict-deposit-id',
  type: TransactionType.predictKalshiDeposit,
} as TransactionMeta;

describe('usePredictDepositSubmitCheck', () => {
  const confirmPredictDepositSubmitMock = jest.mocked(
    confirmPredictDepositSubmit,
  );
  const toastMock = jest.mocked(toast);
  let isConfirmationSubmittingRef: { current: boolean };

  beforeEach(() => {
    jest.clearAllMocks();
    isConfirmationSubmittingRef = { current: false };
    jest.mocked(useConfirmationContext).mockReturnValue({
      isConfirmationSubmittingRef,
      isHeadlessBuyInProgress: false,
    } as unknown as ReturnType<typeof useConfirmationContext>);
    jest.mocked(useAlerts).mockReturnValue({
      hasBlockingAlerts: false,
    } as ReturnType<typeof useAlerts>);
    jest.mocked(useIsTransactionPayLoading).mockReturnValue(false);
    jest.mocked(useTransactionPayQuotesLastUpdated).mockReturnValue(1);
    jest.mocked(useTransactionPayToken).mockReturnValue({
      payToken: { assetId: PAY_TOKEN_ID },
    } as unknown as ReturnType<typeof useTransactionPayToken>);
    jest
      .mocked(useTransactionMetadataRequest)
      .mockReturnValue(TRANSACTION_META_MOCK);
  });

  const runCheck = async (): Promise<boolean> =>
    renderHook(() => usePredictDepositSubmitCheck()).result.current.check();

  it('passes when there is no confirmation', async () => {
    jest.mocked(useTransactionMetadataRequest).mockReturnValue(undefined);

    expect(await runCheck()).toBe(true);
    expect(confirmPredictDepositSubmitMock).not.toHaveBeenCalled();
  });

  it('passes a confirmation that is not a Predict deposit', async () => {
    const transferMeta = {
      id: 'transfer-id',
      type: TransactionType.simpleSend,
    } as TransactionMeta;
    jest.mocked(useTransactionMetadataRequest).mockReturnValue(transferMeta);
    confirmPredictDepositSubmitMock.mockResolvedValue('not_predict_deposit');

    expect(await runCheck()).toBe(true);
    expect(confirmPredictDepositSubmitMock).toHaveBeenCalledWith(transferMeta);
    expect(toastMock).not.toHaveBeenCalled();
  });

  it('passes a Predict deposit that the transfer can still pay', async () => {
    confirmPredictDepositSubmitMock.mockResolvedValue('allow');

    expect(await runCheck()).toBe(true);
    expect(confirmPredictDepositSubmitMock).toHaveBeenCalledWith(
      TRANSACTION_META_MOCK,
    );
    expect(toastMock).not.toHaveBeenCalled();
  });

  it('blocks a Predict deposit when PredictNext answers block', async () => {
    confirmPredictDepositSubmitMock.mockResolvedValue('block');

    expect(await runCheck()).toBe(false);
    expect(toastMock).not.toHaveBeenCalled();
  });

  it('blocks a Predict deposit transfer that no deposit session tracks', async () => {
    const { confirmPredictDepositSubmit: confirmWithoutMock } =
      jest.requireActual<
        typeof import('../../../../UI/PredictNext/funding/payDeposit/predictDepositConfirmation')
      >(
        '../../../../UI/PredictNext/funding/payDeposit/predictDepositConfirmation',
      );
    confirmPredictDepositSubmitMock.mockImplementation(confirmWithoutMock);

    expect(await runCheck()).toBe(false);
    expect(toastMock).not.toHaveBeenCalled();
  });

  it('blocks and shows the reason when the deposit can no longer be paid', async () => {
    confirmPredictDepositSubmitMock.mockRejectedValue(
      new Error('This deposit is no longer available.'),
    );

    expect(await runCheck()).toBe(false);
    expect(toastMock).toHaveBeenCalledWith(
      expect.objectContaining({
        description: 'This deposit is no longer available.',
        severity: ToastSeverity.Danger,
      }),
    );

    toastMock.mock.calls[0][0].onClose?.();

    expect(toastMock.dismiss).toHaveBeenCalledTimes(1);
  });

  it('blocks without a toast when the screen unmounts during the check', async () => {
    let failCheck: (error: Error) => void = () => undefined;
    confirmPredictDepositSubmitMock.mockReturnValue(
      new Promise((_resolve, reject) => {
        failCheck = reject;
      }),
    );
    const { result, unmount } = renderHook(() =>
      usePredictDepositSubmitCheck(),
    );

    const checkResult = result.current.check();
    unmount();
    failCheck(new Error('This deposit is no longer available.'));

    expect(await checkResult).toBe(false);
    expect(toastMock).not.toHaveBeenCalled();
  });
  it('blocks when the screen unmounts while PredictNext allows the deposit', async () => {
    let allow: (result: 'allow') => void = () => undefined;
    confirmPredictDepositSubmitMock.mockReturnValue(
      new Promise((resolve) => {
        allow = resolve;
      }),
    );
    const { result, unmount } = renderHook(() =>
      usePredictDepositSubmitCheck(),
    );

    const checkResult = result.current.check();
    unmount();
    allow('allow');

    expect(await checkResult).toBe(false);
  });

  it('blocks a second tap while the allowed transfer submits', async () => {
    confirmPredictDepositSubmitMock.mockResolvedValue('allow');
    const { result } = renderHook(() => usePredictDepositSubmitCheck());

    expect(await result.current.check()).toBe(true);
    isConfirmationSubmittingRef.current = true;

    expect(await result.current.check()).toBe(false);
    expect(confirmPredictDepositSubmitMock).toHaveBeenCalledTimes(1);
  });

  it('checks again once a failed submit clears the submitting flag', async () => {
    confirmPredictDepositSubmitMock.mockResolvedValue('allow');
    const { result } = renderHook(() => usePredictDepositSubmitCheck());

    expect(await result.current.check()).toBe(true);
    isConfirmationSubmittingRef.current = true;
    expect(await result.current.check()).toBe(false);
    isConfirmationSubmittingRef.current = false;

    expect(await result.current.check()).toBe(true);
    expect(confirmPredictDepositSubmitMock).toHaveBeenCalledTimes(2);
  });

  it('checks again when the button did not submit after an allowed check', async () => {
    confirmPredictDepositSubmitMock.mockResolvedValue('allow');
    const { result } = renderHook(() => usePredictDepositSubmitCheck());

    expect(await result.current.check()).toBe(true);

    expect(await result.current.check()).toBe(true);
    expect(confirmPredictDepositSubmitMock).toHaveBeenCalledTimes(2);
  });

  describe('what the user reviewed', () => {
    it.each([
      [
        'the caller blocks submission',
        { isSubmitBlocked: true },
        (): void => undefined,
      ],
      [
        'a blocking alert shows',
        {},
        (): void => {
          jest.mocked(useAlerts).mockReturnValue({
            hasBlockingAlerts: true,
          } as ReturnType<typeof useAlerts>);
        },
      ],
      [
        'a quote loads',
        {},
        (): void => {
          jest.mocked(useIsTransactionPayLoading).mockReturnValue(true);
        },
      ],
    ])(
      'blocks without reading the deposit when %s at the press',
      async (_case, options, arrange) => {
        arrange();

        const { result } = renderHook(() =>
          usePredictDepositSubmitCheck(options),
        );

        expect(await result.current.check()).toBe(false);
        expect(confirmPredictDepositSubmitMock).not.toHaveBeenCalled();
      },
    );

    it.each([
      [
        'the pay token changes',
        (): void => {
          jest.mocked(useTransactionPayToken).mockReturnValue({
            payToken: { assetId: 'eip155:8453/slip44:60' },
          } as unknown as ReturnType<typeof useTransactionPayToken>);
        },
      ],
      [
        'a new quote arrives',
        (): void => {
          jest.mocked(useTransactionPayQuotesLastUpdated).mockReturnValue(2);
        },
      ],
    ])(
      'blocks when %s during the read, and the next tap may pass',
      async (_case, change) => {
        let allow: (result: 'allow') => void = () => undefined;
        confirmPredictDepositSubmitMock.mockReturnValueOnce(
          new Promise((resolve) => {
            allow = resolve;
          }),
        );
        const { result, rerender } = renderHook(() =>
          usePredictDepositSubmitCheck(),
        );

        const checkResult = result.current.check();
        change();
        rerender({});
        await act(async () => {
          allow('allow');
        });

        expect(await checkResult).toBe(false);

        confirmPredictDepositSubmitMock.mockResolvedValueOnce('allow');
        expect(await result.current.check()).toBe(true);
      },
    );

    it.each([
      [
        'a quote starts loading',
        (): void => {
          jest.mocked(useIsTransactionPayLoading).mockReturnValue(true);
        },
      ],
      [
        'a blocking alert shows',
        (): void => {
          jest.mocked(useAlerts).mockReturnValue({
            hasBlockingAlerts: true,
          } as ReturnType<typeof useAlerts>);
        },
      ],
    ])('blocks when %s during the read', async (_case, change) => {
      let allow: (result: 'allow') => void = () => undefined;
      confirmPredictDepositSubmitMock.mockReturnValueOnce(
        new Promise((resolve) => {
          allow = resolve;
        }),
      );
      const { result, rerender } = renderHook(() =>
        usePredictDepositSubmitCheck(),
      );

      const checkResult = result.current.check();
      change();
      rerender({});
      await act(async () => {
        allow('allow');
      });

      expect(await checkResult).toBe(false);
    });

    it('blocks when the caller blocks submission during the read', async () => {
      let allow: (result: 'allow') => void = () => undefined;
      confirmPredictDepositSubmitMock.mockReturnValueOnce(
        new Promise((resolve) => {
          allow = resolve;
        }),
      );
      const { result, rerender } = renderHook(
        (props: { isSubmitBlocked: boolean }) =>
          usePredictDepositSubmitCheck(props),
        { initialProps: { isSubmitBlocked: false } },
      );

      const checkResult = result.current.check();
      rerender({ isSubmitBlocked: true });
      await act(async () => {
        allow('allow');
      });

      expect(await checkResult).toBe(false);
    });

    it('does not latch a transfer it blocked for a changed review', async () => {
      let allow: (result: 'allow') => void = () => undefined;
      confirmPredictDepositSubmitMock.mockReturnValueOnce(
        new Promise((resolve) => {
          allow = resolve;
        }),
      );
      const { result, rerender } = renderHook(() =>
        usePredictDepositSubmitCheck(),
      );

      const checkResult = result.current.check();
      jest.mocked(useTransactionPayQuotesLastUpdated).mockReturnValue(2);
      rerender({});
      await act(async () => {
        allow('allow');
      });
      expect(await checkResult).toBe(false);
      isConfirmationSubmittingRef.current = true;

      confirmPredictDepositSubmitMock.mockResolvedValueOnce('allow');
      expect(await result.current.check()).toBe(true);
    });
  });
});
