import { renderHook } from '@testing-library/react-native';
import { ToastSeverity, toast } from '@metamask/design-system-react-native';
import {
  TransactionType,
  type TransactionMeta,
} from '@metamask/transaction-controller';
import { confirmPredictDepositSubmit } from '../../../../UI/PredictNext';
import { useTransactionMetadataRequest } from '../transactions/useTransactionMetadataRequest';
import { usePredictDepositSubmitCheck } from './usePredictDepositSubmitCheck';

jest.mock('@metamask/design-system-react-native', () => ({
  ...jest.requireActual('@metamask/design-system-react-native'),
  toast: Object.assign(jest.fn(), { dismiss: jest.fn() }),
}));
jest.mock('../../../../UI/PredictNext', () => ({
  confirmPredictDepositSubmit: jest.fn(),
}));
jest.mock('../transactions/useTransactionMetadataRequest');

const TRANSACTION_META_MOCK = {
  id: 'predict-deposit-id',
  type: TransactionType.predictKalshiDeposit,
} as TransactionMeta;

describe('usePredictDepositSubmitCheck', () => {
  const confirmPredictDepositSubmitMock = jest.mocked(
    confirmPredictDepositSubmit,
  );
  const toastMock = jest.mocked(toast);

  beforeEach(() => {
    jest.clearAllMocks();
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
});
