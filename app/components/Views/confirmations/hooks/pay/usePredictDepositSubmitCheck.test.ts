import { renderHook } from '@testing-library/react-native';
import { ToastSeverity, toast } from '@metamask/design-system-react-native';
import {
  TransactionType,
  type TransactionMeta,
} from '@metamask/transaction-controller';
import {
  confirmPredictDepositSubmit,
  isPredictDepositTransaction,
} from '../../../../UI/PredictNext';
import { useTransactionMetadataRequest } from '../transactions/useTransactionMetadataRequest';
import { usePredictDepositSubmitCheck } from './usePredictDepositSubmitCheck';

jest.mock('@metamask/design-system-react-native', () => ({
  ...jest.requireActual('@metamask/design-system-react-native'),
  toast: Object.assign(jest.fn(), { dismiss: jest.fn() }),
}));
jest.mock('../../../../UI/PredictNext', () => ({
  confirmPredictDepositSubmit: jest.fn(),
  isPredictDepositTransaction: jest.fn(),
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
  const isPredictDepositTransactionMock = jest.mocked(
    isPredictDepositTransaction,
  );
  const toastMock = jest.mocked(toast);

  beforeEach(() => {
    jest.clearAllMocks();
    jest
      .mocked(useTransactionMetadataRequest)
      .mockReturnValue(TRANSACTION_META_MOCK);
    isPredictDepositTransactionMock.mockReturnValue(true);
  });

  const runCheck = async (): Promise<boolean> =>
    renderHook(() => usePredictDepositSubmitCheck()).result.current.check();

  it('passes a confirmation that is not a Predict deposit without reading it', async () => {
    isPredictDepositTransactionMock.mockReturnValue(false);

    expect(await runCheck()).toBe(true);
    expect(confirmPredictDepositSubmitMock).not.toHaveBeenCalled();
  });

  it('passes when there is no confirmation', async () => {
    jest.mocked(useTransactionMetadataRequest).mockReturnValue(undefined);

    expect(await runCheck()).toBe(true);
    expect(isPredictDepositTransactionMock).not.toHaveBeenCalled();
  });

  it('passes a Predict deposit that the transfer can still pay', async () => {
    confirmPredictDepositSubmitMock.mockResolvedValue(true);

    expect(await runCheck()).toBe(true);
    expect(confirmPredictDepositSubmitMock).toHaveBeenCalledWith(
      TRANSACTION_META_MOCK,
    );
    expect(toastMock).not.toHaveBeenCalled();
  });

  it('blocks a Predict deposit that PredictNext no longer tracks', async () => {
    confirmPredictDepositSubmitMock.mockResolvedValue(false);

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
});
