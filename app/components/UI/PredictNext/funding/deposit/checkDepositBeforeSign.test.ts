import {
  TransactionStatus,
  TransactionType,
} from '@metamask/transaction-controller';
import { BASE_DEPOSIT_NETWORK } from '../../config/depositEnvironment';
import { parsePredictDepositOperation } from '../../contracts/v1/funding';
import awaitingTransfer from '../../contracts/v1/fixtures/funding-contract/awaiting-transfer.json';
import {
  addPayDepositSession,
  clearPayDepositSessions,
} from '../payDeposit/payDepositSessions';
import type { PredictVenueId } from '../../types';
import { checkDepositBeforeSign } from './checkDepositBeforeSign';
import {
  depositTestVerification,
  signTestDeposit,
} from './depositSignature.testUtils';
import { DEFAULT_DEPOSIT_SENDER, makeDepositTransferTx } from './testUtils';

function setup(pay = false) {
  const network = BASE_DEPOSIT_NETWORK;
  const rail = {
    chainId: network.chainId,
    tokenContract: network.usdc.address,
  };
  const unsigned = parsePredictDepositOperation({
    ...awaitingTransfer,
    ...rail,
    next: { ...awaitingTransfer.next, ...rail },
  });
  const deposit = signTestDeposit(unsigned);
  const transaction = makeDepositTransferTx(deposit, {
    type: pay
      ? TransactionType.predictKalshiDeposit
      : TransactionType.tokenMethodTransfer,
    status: TransactionStatus.approved,
    hash: undefined,
  });
  if (pay && deposit.next?.kind === 'wallet_transfer') {
    addPayDepositSession({
      transactionId: transaction.id,
      from: DEFAULT_DEPOSIT_SENDER,
      venueId: 'kalshi' as PredictVenueId,
      network,
      networkClientId: transaction.networkClientId,
      deposit,
      plan: deposit.next,
    });
  }
  const deps = {
    ...depositTestVerification,
    now: () => Date.parse(deposit.createdAt),
    getDeposit: jest.fn(async () => deposit),
    isCurrentDeposit: jest.fn(() => true),
    getTransaction: jest.fn(() => transaction),
    getWalletAddresses: () => [DEFAULT_DEPOSIT_SENDER],
  };
  return { deps, transaction, deposit, unsigned };
}

afterEach(() => clearPayDepositSessions());

it.each([false, true])(
  'accepts a fresh signed deposit at the wallet boundary (Pay: %s)',
  async (pay) => {
    const { deps, transaction, deposit } = setup(pay);

    await checkDepositBeforeSign(transaction, deps);

    expect(deps.getDeposit).toHaveBeenCalledWith('kalshi', deposit.operationId);
  },
);

it('refuses a direct transaction when the fresh plan no longer carries a signature', async () => {
  const { deps, transaction, unsigned } = setup();
  deps.getDeposit.mockResolvedValue(unsigned);

  await expect(checkDepositBeforeSign(transaction, deps)).rejects.toThrow(
    'signature_unverified',
  );
});

it('refuses an expired plan before publishing a signed direct transaction', async () => {
  const { deps, transaction, deposit } = setup();
  const signed = {
    ...transaction,
    status: TransactionStatus.signed,
    rawTx: '0x02f8' as const,
  };
  deps.getTransaction.mockReturnValue(signed);
  deps.now = () => Date.parse(deposit.planExpiresAt ?? '') + 1000;

  await expect(
    checkDepositBeforeSign(signed, { ...deps, phase: 'publish' }),
  ).rejects.toThrow('address_expired');
});

it('refuses a new genuinely signed recipient that does not match the reviewed transaction', async () => {
  const { deps, transaction, deposit } = setup();
  const { next } = deposit;
  if (next?.kind !== 'wallet_transfer')
    throw new Error('Expected a wallet transfer');
  const depositAddress = '0x2222222222222222222222222222222222222222';
  deps.getDeposit.mockResolvedValue(
    signTestDeposit({
      ...deposit,
      depositAddress,
      next: { ...next, depositAddress },
    }),
  );

  await expect(checkDepositBeforeSign(transaction, deps)).rejects.toThrow(
    'plan_mismatch',
  );
});

it('blocks publication when an exact-ID read has been superseded while verifying', async () => {
  const { deps, transaction } = setup();
  const getExpectedSubject = async () => {
    deps.isCurrentDeposit.mockReturnValue(false);
    return deps.getExpectedSubject();
  };

  await expect(
    checkDepositBeforeSign(transaction, {
      ...deps,
      phase: 'publish',
      getExpectedSubject,
    }),
  ).rejects.toThrow('plan_mismatch');
});

it('rechecks the live wallet transaction after the profile read', async () => {
  const { deps, transaction } = setup();
  const getExpectedSubject = async () => {
    deps.getTransaction.mockReturnValue({
      ...transaction,
      txParams: { ...transaction.txParams, value: '0x1' },
    });
    return deps.getExpectedSubject();
  };

  await expect(
    checkDepositBeforeSign(transaction, { ...deps, getExpectedSubject }),
  ).rejects.toThrow('plan_mismatch');
});
