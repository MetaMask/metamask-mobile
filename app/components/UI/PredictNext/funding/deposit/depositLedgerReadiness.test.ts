import { act, renderHook } from '@testing-library/react-native';
import { TransactionStatus } from '@metamask/transaction-controller';
import { useLedgerConfirm } from '../../../../Views/confirmations/hooks/useLedgerConfirm';
import { clearPayDepositSessions } from '../payDeposit/payDepositSessions';
import {
  addPayDepositTestSession,
  makePayDepositTx,
  PAY_DEPOSIT,
  PAY_DEPOSIT_NOW,
  preparePayDepositTestPlan,
} from '../payDeposit/payDeposit.testUtils';
import { checkDepositBeforeSign } from './checkDepositBeforeSign';
import { depositTestVerification } from './depositSignature.testUtils';

const mockEnsureDeviceReady = jest.fn();

jest.mock('../../../../../core/HardwareWallet', () => ({
  isUserCancellation: () => false,
  useHardwareWallet: () => ({
    ensureDeviceReady: mockEnsureDeviceReady,
    setPendingOperationAddress: jest.fn(),
    showAwaitingConfirmation: jest.fn(),
    hideAwaitingConfirmation: jest.fn(),
    showHardwareWalletError: jest.fn(),
  }),
}));
jest.mock('../../../../../core/HardwareWallet/helpers', () => ({
  getDeviceIdForAddress: jest.fn(async () => 'test-ledger'),
}));

afterEach(() => clearPayDepositSessions());

it('refuses a Pay deposit when the profile changes while Ledger readiness is pending', async () => {
  let ready!: (value: boolean) => void;
  mockEnsureDeviceReady.mockReturnValueOnce(
    new Promise<boolean>((resolve) => {
      ready = resolve;
    }),
  );
  addPayDepositTestSession();
  preparePayDepositTestPlan();
  const transaction = makePayDepositTx({ status: TransactionStatus.approved });
  const getExpectedSubject = jest.fn(
    depositTestVerification.getExpectedSubject,
  );
  const sign = jest.fn();
  const onReject = jest.fn();
  const onTransactionConfirm = async () => {
    await checkDepositBeforeSign(transaction, {
      ...depositTestVerification,
      getExpectedSubject,
      now: () => PAY_DEPOSIT_NOW,
      getDeposit: async () => PAY_DEPOSIT,
      isCurrentDeposit: () => true,
      getTransaction: () => transaction,
      getWalletAddresses: () => [],
    });
    sign();
  };
  const { result } = renderHook(() =>
    useLedgerConfirm({
      fromAddress: transaction.txParams.from,
      onReject,
      onTransactionConfirm,
      executeApproval: jest.fn(),
      isTransactionReq: true,
    }),
  );

  await act(async () => {
    const confirming = result.current.onConfirm();
    await Promise.resolve();
    expect(getExpectedSubject).not.toHaveBeenCalled();
    getExpectedSubject.mockResolvedValue('relinked-profile');
    ready(true);
    await confirming;
  });

  expect(getExpectedSubject).toHaveBeenCalledTimes(1);
  expect(sign).not.toHaveBeenCalled();
  expect(onReject).toHaveBeenCalledTimes(1);
});
