import {
  TransactionStatus,
  TransactionType,
  type TransactionMeta,
} from '@metamask/transaction-controller';
import { BASE_DEPOSIT_NETWORK } from '../../config/depositEnvironment';
import transferReported from '../../contracts/v1/fixtures/funding-contract/transfer-reported.json';
import { PredictError, PredictErrorCode } from '../../errors';
import type {
  PredictAmount,
  PredictDepositOperation,
  PredictEntityId,
  PredictFundingPlan,
  PredictHex,
  PredictTimestamp,
  PredictVenueId,
} from '../../types';
import {
  depositTestVerification,
  signTestDeposit,
} from '../deposit/depositSignature.testUtils';
import { depositTransferRequestId } from '../deposit/depositTransferExecutor';
import type { DepositFunding } from '../deposit/runDeposit';
import { encodeUsdcTransfer } from '../deposit/usdcTransfer';
import {
  addPayDepositSession,
  clearPayDepositSessions,
  getPayDepositSession,
  removePayDepositSession,
  updatePayDepositSession,
  type PayDepositSession,
} from './payDepositSessions';
import {
  checkPayDepositSubmit,
  PayDepositContinueError,
  preparePayDepositTransfer,
  toPayDepositAmount,
  type PayDepositContinueDeps,
  type PayDepositFailure,
} from './payDepositTransfer';

const NOW = Date.parse('2026-11-30T12:00:00.000Z');
const TRANSACTION_ID = 'tx-pay-deposit';
const VENUE_ID = 'kalshi' as PredictVenueId;
const FROM: PredictHex = '0x1111111111111111111111111111111111111111';
const USDC = BASE_DEPOSIT_NETWORK.usdc.address;
const DEPOSIT_ADDRESS: PredictHex =
  '0x3b0b371ae3cb08f272b87319684f6518b3b313a0';
const OPERATION_ID = '019a7c3e-5c1a-7d2e-9a40-3f1c2b0d4e5f';
const SECOND_OPERATION_ID = '019a7c3e-5c1a-7d2e-9a40-3f1c2b0d4e60';
const PLAN: PredictFundingPlan = {
  chainId: 8453,
  tokenContract: USDC,
  amount: '25.50' as PredictAmount,
  depositAddress: DEPOSIT_ADDRESS,
  planExpiresAt: '2026-11-30T12:15:00.000Z' as PredictTimestamp,
};

const awaitingTransfer = ({
  amount = PLAN.amount,
  operationId = OPERATION_ID,
  planExpiresAt = PLAN.planExpiresAt,
  depositAddress = PLAN.depositAddress,
}: {
  amount?: string;
  operationId?: string;
  planExpiresAt?: string;
  depositAddress?: PredictHex;
} = {}): PredictDepositOperation => {
  const plan = {
    ...PLAN,
    amount: amount as PredictAmount,
    planExpiresAt: planExpiresAt as PredictTimestamp,
    depositAddress,
  };
  return signTestDeposit({
    ...plan,
    operationId: operationId as PredictEntityId,
    status: 'awaiting_transfer',
    txHash: null,
    createdAt: '2026-11-30T12:00:00.000Z' as PredictTimestamp,
    next: { kind: 'wallet_transfer', ...plan },
  });
};

const requestingAddress = (): PredictDepositOperation => ({
  ...awaitingTransfer(),
  status: 'processing',
  depositAddress: null,
  planExpiresAt: null,
  next: { kind: 'wait' },
});

const closedPlan = (): PredictDepositOperation => ({
  ...awaitingTransfer(),
  depositAddress: null,
  next: { kind: 'wait', reason: 'plan_closed' },
  actions: { cancellable: true, resumable: false },
});

const addSession = (amountPolicy?: PayDepositSession['amountPolicy']) =>
  addPayDepositSession({
    transactionId: TRANSACTION_ID,
    venueId: VENUE_ID,
    from: FROM,
    network: BASE_DEPOSIT_NETWORK,
    networkClientId: 'base-mainnet',
    amountPolicy,
  });

const setup = () => {
  let nextId = 0;
  const funding = {
    prepareDeposit: jest
      .fn()
      .mockImplementation(async () => awaitingTransfer()),
    getDeposit: jest.fn().mockImplementation(async () => awaitingTransfer()),
    cancelDeposit: jest.fn().mockImplementation(async () => ({
      ...awaitingTransfer(),
      status: 'cancelled' as const,
      next: null,
    })),
  } as jest.Mocked<
    Pick<DepositFunding, 'prepareDeposit' | 'getDeposit' | 'cancelDeposit'>
  >;
  const deps: PayDepositContinueDeps = {
    funding,
    walletAddresses: [FROM],
    requiresMfa: jest.fn(() => false),
    ...depositTestVerification,
    now: () => NOW,
    wait: jest.fn(async () => undefined),
    addressPoll: { intervalMs: 2000, attempts: 3 },
    newClientOperationId: jest.fn(() => {
      nextId += 1;
      return `client-operation-${nextId}`;
    }),
    logError: jest.fn(),
    getSession: getPayDepositSession,
    updateSession: updatePayDepositSession,
    writeTransfer: jest.fn(async () => undefined),
    getTransferRequestId: jest.fn(() => undefined),
    getTransactions: jest.fn(() => []),
  };
  return { deps, funding };
};

const expectFailure = async (
  promise: Promise<void>,
  reason: PayDepositFailure,
): Promise<void> => {
  await expect(promise).rejects.toBeInstanceOf(PayDepositContinueError);
  await expect(promise).rejects.toMatchObject({ reason });
};

const transferTo = (recipient: PredictHex): TransactionMeta['txParams'] => ({
  from: FROM,
  to: USDC,
  data: encodeUsdcTransfer(recipient, '25.50' as PredictAmount),
  value: '0x0',
});

const makeTransaction = (
  overrides: Partial<TransactionMeta> = {},
): TransactionMeta => ({
  id: TRANSACTION_ID,
  chainId: '0x2105',
  networkClientId: 'base-mainnet',
  status: TransactionStatus.unapproved,
  time: NOW,
  type: TransactionType.tokenMethodTransfer,
  requestId: depositTransferRequestId(OPERATION_ID),
  txParams: transferTo(DEPOSIT_ADDRESS),
  ...overrides,
});

describe('Pay deposit signature enforcement', () => {
  it('does not write a transfer for a deposit addressed to another user', async () => {
    clearPayDepositSessions();
    addSession();
    const { deps, funding } = setup();
    funding.prepareDeposit.mockResolvedValue(
      signTestDeposit(awaitingTransfer(), 'another-user'),
    );

    await expectFailure(
      preparePayDepositTransfer(TRANSACTION_ID, '25.50', deps),
      'verification_unavailable',
    );

    expect(deps.writeTransfer).not.toHaveBeenCalled();
    expect(funding.cancelDeposit).toHaveBeenCalledWith(OPERATION_ID);
    expect(getPayDepositSession(TRANSACTION_ID)?.plan).toBeUndefined();
    clearPayDepositSessions();
  });
});

describe('toPayDepositAmount', () => {
  it.each([
    ['10', '10.00'],
    ['0.52', '0.52'],
    ['10.5', '10.50'],
    ['10.500', '10.50'],
    ['007', '7.00'],
  ])('formats %s as %s', (input, expected) => {
    const result = toPayDepositAmount(input);

    expect(result).toBe(expected);
  });

  it.each(['1.005', '', 'abc', '-1', '1e3'])(
    'refuses %s, which is not an exact USD amount',
    (input) => {
      const result = toPayDepositAmount(input);

      expect(result).toBeUndefined();
    },
  );
});

describe('preparePayDepositTransfer', () => {
  beforeEach(() => {
    clearPayDepositSessions();
    addSession();
  });

  it('creates the deposit, writes the transfer that pays its plan, and keeps the plan', async () => {
    const { deps, funding } = setup();

    await preparePayDepositTransfer(TRANSACTION_ID, '25.5', deps);

    expect(funding.prepareDeposit).toHaveBeenCalledWith({
      amount: '25.50',
      clientOperationId: 'client-operation-1',
    });
    expect(deps.writeTransfer).toHaveBeenCalledWith({
      transactionId: TRANSACTION_ID,
      data: encodeUsdcTransfer(DEPOSIT_ADDRESS, '25.50' as PredictAmount),
      requestId: depositTransferRequestId(OPERATION_ID),
      canWrite: expect.any(Function),
    });
    expect(getPayDepositSession(TRANSACTION_ID)?.plan).toStrictEqual(PLAN);
  });

  it('refuses a Funding Wallet whose signing requires MFA before creating the deposit', async () => {
    const { deps, funding } = setup();
    jest.mocked(deps.requiresMfa).mockReturnValue(true);

    await expectFailure(
      preparePayDepositTransfer(TRANSACTION_ID, '25.50', deps),
      'account_unsupported',
    );

    expect(deps.requiresMfa).toHaveBeenCalledWith(FROM);
    expect(funding.prepareDeposit).not.toHaveBeenCalled();
    expect(deps.writeTransfer).not.toHaveBeenCalled();
  });

  it('enforces the catalog floor and precision, but still lets create reject an accepted input', async () => {
    const { deps, funding } = setup();
    addSession({
      minimumAmount: '2.125',
      amountCurrency: 'USD',
      amountDecimals: 3,
    });

    await expectFailure(
      preparePayDepositTransfer(TRANSACTION_ID, '2.12', deps),
      'minimum',
    );
    await expectFailure(
      preparePayDepositTransfer(TRANSACTION_ID, '2.125', deps),
      'precision',
    );
    expect(funding.prepareDeposit).not.toHaveBeenCalled();

    funding.prepareDeposit.mockRejectedValueOnce(
      PredictError.from(PredictErrorCode.DEPOSIT_AMOUNT_REJECTED),
    );
    await expectFailure(
      preparePayDepositTransfer(TRANSACTION_ID, '2.13', deps),
      'amount_rejected',
    );
    expect(funding.prepareDeposit).toHaveBeenCalledWith({
      amount: '2.13',
      clientOperationId: 'client-operation-1',
    });
    expect(deps.writeTransfer).not.toHaveBeenCalled();
  });

  it('reads the deposit again until the venue prepares its address', async () => {
    const { deps, funding } = setup();
    funding.prepareDeposit.mockResolvedValueOnce(requestingAddress());
    funding.getDeposit
      .mockResolvedValueOnce(requestingAddress())
      .mockResolvedValueOnce(awaitingTransfer());

    await preparePayDepositTransfer(TRANSACTION_ID, '25.50', deps);

    expect(funding.getDeposit).toHaveBeenCalledTimes(2);
    expect(deps.writeTransfer).toHaveBeenCalledTimes(1);
  });

  it('answers in_progress for a conflicting deposit of another amount and never cancels it', async () => {
    const { deps, funding } = setup();
    funding.prepareDeposit.mockRejectedValueOnce(
      PredictError.from(PredictErrorCode.DEPOSIT_IN_PROGRESS, {
        metadata: { depositOperationId: OPERATION_ID },
      }),
    );

    await expectFailure(
      preparePayDepositTransfer(TRANSACTION_ID, '30', deps),
      'in_progress',
    );
    await expectFailure(
      preparePayDepositTransfer(TRANSACTION_ID, '30', deps),
      'in_progress',
    );

    expect(funding.cancelDeposit).not.toHaveBeenCalled();
    expect(funding.prepareDeposit).toHaveBeenCalledTimes(1);
    expect(deps.writeTransfer).not.toHaveBeenCalled();
    expect(getPayDepositSession(TRANSACTION_ID)).toMatchObject({
      deposit: { operationId: OPERATION_ID },
      ownsDeposit: false,
    });
  });

  it('never cancels a deposit adopted when its own replacement hit a conflict', async () => {
    const { deps, funding } = setup();
    await preparePayDepositTransfer(TRANSACTION_ID, '25.50', deps);
    funding.getDeposit.mockResolvedValueOnce(closedPlan());
    funding.getDeposit.mockResolvedValueOnce(closedPlan());
    funding.prepareDeposit.mockRejectedValueOnce(
      PredictError.from(PredictErrorCode.DEPOSIT_IN_PROGRESS, {
        metadata: { depositOperationId: SECOND_OPERATION_ID },
      }),
    );

    await expectFailure(
      preparePayDepositTransfer(TRANSACTION_ID, '25.50', deps),
      'in_progress',
    );
    expect(getPayDepositSession(TRANSACTION_ID)).toMatchObject({
      knownOperationId: SECOND_OPERATION_ID,
      ownsDeposit: false,
    });

    funding.getDeposit.mockResolvedValue(
      awaitingTransfer({ operationId: SECOND_OPERATION_ID }),
    );
    await expectFailure(
      preparePayDepositTransfer(TRANSACTION_ID, '30', deps),
      'in_progress',
    );
    await expectFailure(
      preparePayDepositTransfer(TRANSACTION_ID, '30', deps),
      'in_progress',
    );

    expect(funding.cancelDeposit).toHaveBeenCalledTimes(1);
    expect(funding.cancelDeposit).toHaveBeenCalledWith(OPERATION_ID);
    expect(funding.prepareDeposit).toHaveBeenCalledTimes(2);
  });

  it('replaces its own closed plan when the amount also changed', async () => {
    const { deps, funding } = setup();
    await preparePayDepositTransfer(TRANSACTION_ID, '25.50', deps);
    funding.getDeposit.mockResolvedValue(closedPlan());
    funding.prepareDeposit.mockResolvedValueOnce(
      awaitingTransfer({ amount: '30.00', operationId: SECOND_OPERATION_ID }),
    );

    await preparePayDepositTransfer(TRANSACTION_ID, '30', deps);

    expect(funding.cancelDeposit).toHaveBeenCalledWith(OPERATION_ID);
    expect(getPayDepositSession(TRANSACTION_ID)).toMatchObject({
      deposit: { operationId: SECOND_OPERATION_ID },
      plan: { amount: '30.00' },
    });
  });

  it('keeps the deposit as read after a failed cancel, not the earlier snapshot', async () => {
    const { deps, funding } = setup();
    await preparePayDepositTransfer(TRANSACTION_ID, '25.50', deps);
    const observed: PredictDepositOperation = {
      ...awaitingTransfer(),
      status: 'processing',
      next: { kind: 'wait' },
    };
    funding.getDeposit
      .mockResolvedValueOnce(awaitingTransfer())
      .mockResolvedValueOnce(awaitingTransfer())
      .mockResolvedValueOnce(observed);
    funding.cancelDeposit.mockRejectedValueOnce(new Error('offline'));

    await expectFailure(
      preparePayDepositTransfer(TRANSACTION_ID, '30', deps),
      'in_progress',
    );

    expect(getPayDepositSession(TRANSACTION_ID)?.deposit).toStrictEqual(
      observed,
    );
  });

  it('does not write or cancel when a payment dispatches during the trust read', async () => {
    const { deps, funding } = setup();
    await preparePayDepositTransfer(TRANSACTION_ID, '25.50', deps);
    const getSubject = deps.getExpectedSubject;
    deps.getExpectedSubject = async () => {
      deps.getTransactions = () => [
        makeTransaction({ status: TransactionStatus.approved }),
      ];
      return getSubject();
    };

    await expectFailure(
      preparePayDepositTransfer(TRANSACTION_ID, '25.50', deps),
      'in_progress',
    );

    expect(deps.writeTransfer).toHaveBeenCalledTimes(1);
    expect(funding.cancelDeposit).not.toHaveBeenCalled();
    expect(funding.prepareDeposit).toHaveBeenCalledTimes(1);
  });

  it('reuses a plan prepared for the same amount without signing again', async () => {
    const { deps, funding } = setup();
    await preparePayDepositTransfer(TRANSACTION_ID, '25.50', deps);
    funding.prepareDeposit.mockClear();

    await preparePayDepositTransfer(TRANSACTION_ID, '25.5', deps);

    expect(funding.getDeposit).toHaveBeenCalledWith(OPERATION_ID);
    expect(funding.prepareDeposit).not.toHaveBeenCalled();
    expect(funding.cancelDeposit).not.toHaveBeenCalled();
    expect(deps.writeTransfer).toHaveBeenCalledTimes(2);
  });

  it('replaces a closed plan only after an exact read and confirmed cancel', async () => {
    const { deps, funding } = setup();
    await preparePayDepositTransfer(TRANSACTION_ID, '25.50', deps);
    funding.getDeposit.mockResolvedValue(closedPlan());
    funding.prepareDeposit.mockResolvedValueOnce(
      awaitingTransfer({ operationId: SECOND_OPERATION_ID }),
    );

    await preparePayDepositTransfer(TRANSACTION_ID, '25.50', deps);

    expect(funding.cancelDeposit).toHaveBeenCalledWith(OPERATION_ID);
    expect(funding.prepareDeposit).toHaveBeenCalledTimes(2);
  });

  it('stops when wallet dispatch appears during cancellation, even if the server confirms it', async () => {
    const { deps, funding } = setup();
    updatePayDepositSession(TRANSACTION_ID, { deposit: closedPlan() });
    funding.getDeposit.mockResolvedValue(closedPlan());
    funding.cancelDeposit.mockImplementationOnce(async () => {
      deps.getTransactions = () => [
        makeTransaction({ status: TransactionStatus.signed }),
      ];
      return { ...closedPlan(), status: 'cancelled', next: null };
    });

    await expectFailure(
      preparePayDepositTransfer(TRANSACTION_ID, '25.50', deps),
      'in_progress',
    );

    expect(funding.getDeposit.mock.calls).toEqual([
      [OPERATION_ID],
      [OPERATION_ID],
      [OPERATION_ID],
    ]);
    expect(funding.prepareDeposit).not.toHaveBeenCalled();
    expect(deps.writeTransfer).not.toHaveBeenCalled();
  });

  it.each([
    { status: TransactionStatus.signed, hash: undefined },
    {
      status: TransactionStatus.failed,
      hash: undefined,
      requiredTransactionIds: ['missing-payment-leg'],
    },
  ])(
    'does not replace an addressless plan after restart with wallet state %j',
    async (walletState) => {
      const { deps, funding } = setup();
      deps.getTransactions = () => [makeTransaction(walletState)];
      funding.prepareDeposit.mockRejectedValueOnce(
        PredictError.from(PredictErrorCode.DEPOSIT_IN_PROGRESS, {
          metadata: { depositOperationId: OPERATION_ID },
        }),
      );
      funding.getDeposit.mockResolvedValue(closedPlan());

      await expectFailure(
        preparePayDepositTransfer(TRANSACTION_ID, '25.50', deps),
        'in_progress',
      );

      expect(funding.getDeposit).toHaveBeenCalledWith(OPERATION_ID);
      expect(funding.cancelDeposit).not.toHaveBeenCalled();
      expect(funding.prepareDeposit).toHaveBeenCalledTimes(1);
      expect(deps.writeTransfer).not.toHaveBeenCalled();
    },
  );

  it('keeps the conflict ID when its details cannot be read', async () => {
    const { deps, funding } = setup();
    funding.prepareDeposit.mockRejectedValueOnce(
      PredictError.from(PredictErrorCode.DEPOSIT_IN_PROGRESS, {
        metadata: { depositOperationId: OPERATION_ID },
      }),
    );
    funding.getDeposit.mockRejectedValueOnce(new Error('offline'));

    await expect(
      preparePayDepositTransfer(TRANSACTION_ID, '25.50', deps),
    ).rejects.toBeInstanceOf(PayDepositContinueError);
    expect(deps.writeTransfer).not.toHaveBeenCalled();

    await preparePayDepositTransfer(TRANSACTION_ID, '25.50', deps);

    expect(funding.getDeposit.mock.calls).toEqual([
      [OPERATION_ID],
      [OPERATION_ID],
    ]);
    expect(funding.prepareDeposit).toHaveBeenCalledTimes(1);
    expect(funding.cancelDeposit).not.toHaveBeenCalled();
    expect(deps.writeTransfer).toHaveBeenCalledTimes(1);
  });

  it('fails a reused plan whose transfer could not be written, and cancels it when the screen closed', async () => {
    const { deps, funding } = setup();
    await preparePayDepositTransfer(TRANSACTION_ID, '25.50', deps);
    jest.mocked(deps.writeTransfer).mockRejectedValueOnce(new Error('gone'));
    await expectFailure(
      preparePayDepositTransfer(TRANSACTION_ID, '25.50', deps),
      'failed',
    );
    jest.mocked(deps.writeTransfer).mockImplementationOnce(async () => {
      removePayDepositSession(TRANSACTION_ID);
    });

    await expectFailure(
      preparePayDepositTransfer(TRANSACTION_ID, '25.50', deps),
      'dismissed',
    );

    expect(deps.logError).toHaveBeenCalledTimes(1);
    expect(funding.cancelDeposit).toHaveBeenCalledWith(OPERATION_ID);
  });

  it.each([true, false])(
    'never cancels the deposit a transfer submitted during Continue carries (write throws: %s)',
    async (writeThrows) => {
      const { deps, funding } = setup();
      await preparePayDepositTransfer(TRANSACTION_ID, '25.50', deps);
      jest
        .mocked(deps.getTransferRequestId)
        .mockReturnValue(depositTransferRequestId(OPERATION_ID));
      jest.mocked(deps.writeTransfer).mockImplementationOnce(async () => {
        removePayDepositSession(TRANSACTION_ID);
        if (writeThrows) {
          throw new Error('The deposit transfer is no longer pending');
        }
      });

      await expectFailure(
        preparePayDepositTransfer(TRANSACTION_ID, '25.50', deps),
        'dismissed',
      );

      expect(deps.getTransferRequestId).toHaveBeenCalledWith(TRANSACTION_ID);
      expect(funding.cancelDeposit).not.toHaveBeenCalled();
    },
  );

  it('refuses same-amount reuse when the signing key is revoked', async () => {
    const { deps, funding } = setup();
    await preparePayDepositTransfer(TRANSACTION_ID, '25.50', deps);
    deps.getSigningKeySet = () => {
      const keys = depositTestVerification.getSigningKeySet();
      if (keys.status !== 'ready') return keys;
      return { ...keys, keys: [{ ...keys.keys[0], revoked: true }] };
    };

    await expectFailure(
      preparePayDepositTransfer(TRANSACTION_ID, '25.50', deps),
      'signature_unverified',
    );

    expect(deps.writeTransfer).toHaveBeenCalledTimes(1);
    expect(funding.prepareDeposit).toHaveBeenCalledTimes(1);
    expect(funding.cancelDeposit).toHaveBeenCalledWith(OPERATION_ID);
    expect(getPayDepositSession(TRANSACTION_ID)?.plan).toBeUndefined();
  });

  it('replaces a signature that expires on the fresh read without asking for a second Continue', async () => {
    const { deps, funding } = setup();
    await preparePayDepositTransfer(TRANSACTION_ID, '25.50', deps);
    funding.getDeposit.mockResolvedValue(
      awaitingTransfer({ planExpiresAt: '2026-11-30T11:59:00.000Z' }),
    );
    funding.prepareDeposit.mockResolvedValueOnce(
      awaitingTransfer({ operationId: SECOND_OPERATION_ID }),
    );

    await preparePayDepositTransfer(TRANSACTION_ID, '25.50', deps);

    expect(funding.cancelDeposit).toHaveBeenCalledTimes(1);
    expect(funding.cancelDeposit).toHaveBeenCalledWith(OPERATION_ID);
    expect(funding.prepareDeposit).toHaveBeenLastCalledWith({
      amount: '25.50',
      clientOperationId: 'client-operation-2',
    });
    expect(deps.writeTransfer).toHaveBeenLastCalledWith(
      expect.objectContaining({
        requestId: depositTransferRequestId(SECOND_OPERATION_ID),
      }),
    );
  });

  it.each([false, true])(
    'replaces the earlier deposit for an amount edit (hints: %s)',
    async (hinted) => {
      const { deps, funding } = setup();
      const deposit = {
        ...awaitingTransfer(),
        ...(hinted && { actions: { cancellable: true, resumable: true } }),
      };
      funding.prepareDeposit.mockResolvedValueOnce(deposit);
      funding.getDeposit.mockResolvedValue(deposit);
      await preparePayDepositTransfer(TRANSACTION_ID, '25.50', deps);
      funding.prepareDeposit.mockResolvedValueOnce(
        awaitingTransfer({ amount: '30.00', operationId: SECOND_OPERATION_ID }),
      );

      await preparePayDepositTransfer(TRANSACTION_ID, '30', deps);

      expect(funding.cancelDeposit).toHaveBeenCalledWith(OPERATION_ID);
      expect(funding.prepareDeposit).toHaveBeenLastCalledWith({
        amount: '30.00',
        clientOperationId: 'client-operation-2',
      });
      const reads = funding.getDeposit.mock.invocationCallOrder;
      expect(funding.getDeposit.mock.calls).toEqual([
        [OPERATION_ID],
        [OPERATION_ID],
      ]);
      expect(reads[1]).toBeLessThan(
        funding.cancelDeposit.mock.invocationCallOrder[0],
      );
      expect(funding.cancelDeposit.mock.invocationCallOrder[0]).toBeLessThan(
        funding.prepareDeposit.mock.invocationCallOrder[1],
      );
      expect(deps.writeTransfer).toHaveBeenLastCalledWith({
        transactionId: TRANSACTION_ID,
        data: encodeUsdcTransfer(DEPOSIT_ADDRESS, '30.00' as PredictAmount),
        requestId: depositTransferRequestId(SECOND_OPERATION_ID),
        canWrite: expect.any(Function),
      });
    },
  );

  it.each([
    'uncertain cancel',
    'other approval',
    'dispatch',
    'not cancellable',
    'wrong operation',
  ])(
    'does not replace a hinted deposit on amount edit after %s',
    async (blocker) => {
      const { deps, funding } = setup();
      const deposit = {
        ...awaitingTransfer(),
        actions: { cancellable: true, resumable: true },
      };
      funding.prepareDeposit.mockResolvedValueOnce(deposit);
      await preparePayDepositTransfer(TRANSACTION_ID, '25.50', deps);
      funding.getDeposit.mockResolvedValue({
        ...awaitingTransfer({
          operationId:
            blocker === 'wrong operation' ? SECOND_OPERATION_ID : OPERATION_ID,
        }),
        actions: {
          cancellable: blocker !== 'not cancellable',
          resumable: true,
        },
      });
      if (blocker === 'uncertain cancel') {
        funding.cancelDeposit.mockRejectedValueOnce(new Error('offline'));
      } else if (blocker === 'other approval' || blocker === 'dispatch') {
        deps.getTransactions = () => [
          makeTransaction({
            id: 'other-transaction',
            status:
              blocker === 'dispatch'
                ? TransactionStatus.signed
                : TransactionStatus.unapproved,
          }),
        ];
      }

      await expect(
        preparePayDepositTransfer(TRANSACTION_ID, '30', deps),
      ).rejects.toBeInstanceOf(PayDepositContinueError);

      expect(funding.prepareDeposit).toHaveBeenCalledTimes(1);
      expect(deps.writeTransfer).toHaveBeenCalledTimes(1);
      expect(funding.cancelDeposit).toHaveBeenCalledTimes(
        blocker === 'uncertain cancel' ? 1 : 0,
      );
      if (blocker === 'uncertain cancel') {
        expect(funding.getDeposit.mock.calls).toEqual([
          [OPERATION_ID],
          [OPERATION_ID],
          [OPERATION_ID],
        ]);
      }
    },
  );

  it('cancels a plan with two minutes or less left and creates a new deposit', async () => {
    const { deps, funding } = setup();
    funding.prepareDeposit.mockResolvedValueOnce(
      awaitingTransfer({ planExpiresAt: '2026-11-30T12:05:00.000Z' }),
    );
    await preparePayDepositTransfer(TRANSACTION_ID, '25.50', deps);
    deps.now = () => NOW + 3 * 60 * 1000 + 1;
    funding.getDeposit.mockResolvedValue(
      awaitingTransfer({ planExpiresAt: '2026-11-30T12:05:00.000Z' }),
    );

    await preparePayDepositTransfer(TRANSACTION_ID, '25.50', deps);

    expect(funding.cancelDeposit).toHaveBeenCalledWith(OPERATION_ID);
    expect(funding.prepareDeposit).toHaveBeenLastCalledWith({
      amount: '25.50',
      clientOperationId: 'client-operation-2',
    });
  });

  it('does not cancel or replace an expiring plan if the fresh recipient is invalid', async () => {
    const { deps, funding } = setup();
    const deposit = awaitingTransfer({
      planExpiresAt: '2026-11-30T12:05:00.000Z',
    });
    funding.prepareDeposit.mockResolvedValueOnce(deposit);
    await preparePayDepositTransfer(TRANSACTION_ID, '25.50', deps);
    deps.now = () => NOW + 3 * 60 * 1000;
    funding.getDeposit.mockResolvedValueOnce(deposit).mockResolvedValueOnce(
      awaitingTransfer({
        planExpiresAt: '2026-11-30T12:05:00.000Z',
        depositAddress: '0x0000000000000000000000000000000000000000',
      }),
    );

    await expectFailure(
      preparePayDepositTransfer(TRANSACTION_ID, '25.50', deps),
      'in_progress',
    );

    expect(funding.getDeposit.mock.calls).toEqual([
      [OPERATION_ID],
      [OPERATION_ID],
    ]);
    expect(funding.cancelDeposit).not.toHaveBeenCalled();
    expect(funding.prepareDeposit).toHaveBeenCalledTimes(1);
    expect(deps.writeTransfer).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['under the minimum', '0.99', 'minimum'],
    ['with more than two decimals', '25.555', 'precision'],
  ] as const)(
    'refuses an amount %s before signing anything',
    async (_, amount, reason) => {
      const { deps, funding } = setup();

      await expectFailure(
        preparePayDepositTransfer(TRANSACTION_ID, amount, deps),
        reason,
      );

      expect(funding.prepareDeposit).not.toHaveBeenCalled();
    },
  );

  it.each([
    [PredictErrorCode.DEPOSIT_IN_PROGRESS, 'in_progress'],
    [PredictErrorCode.DEPOSIT_AMOUNT_REJECTED, 'amount_rejected'],
    [PredictErrorCode.VENUE_SIGNING_REFUSED, 'signing_refused'],
    [PredictErrorCode.NETWORK_ERROR, 'unavailable'],
    [PredictErrorCode.DEPOSIT_FAILED, 'failed'],
  ] as const)('answers %s from the Predict API as %s', async (code, reason) => {
    const { deps, funding } = setup();
    funding.prepareDeposit.mockRejectedValueOnce(PredictError.from(code));

    await expectFailure(
      preparePayDepositTransfer(TRANSACTION_ID, '25.50', deps),
      reason,
    );

    expect(deps.writeTransfer).not.toHaveBeenCalled();
  });

  it.each([
    ['keeps', PredictErrorCode.NETWORK_ERROR, 'client-operation-1'],
    ['replaces', PredictErrorCode.DEPOSIT_IN_PROGRESS, 'client-operation-2'],
  ] as const)(
    '%s the Client Operation ID after a prepare answered %s',
    async (_, code, clientOperationId) => {
      const { deps, funding } = setup();
      funding.prepareDeposit.mockRejectedValueOnce(PredictError.from(code));
      await expect(
        preparePayDepositTransfer(TRANSACTION_ID, '25.50', deps),
      ).rejects.toBeInstanceOf(PayDepositContinueError);

      await preparePayDepositTransfer(TRANSACTION_ID, '25.50', deps);

      expect(funding.prepareDeposit).toHaveBeenLastCalledWith({
        amount: '25.50',
        clientOperationId,
      });
    },
  );

  it('resumes a deposit still waiting for its address on the next Continue', async () => {
    const { deps, funding } = setup();
    funding.prepareDeposit.mockResolvedValueOnce(requestingAddress());
    funding.getDeposit.mockResolvedValue(requestingAddress());
    await expectFailure(
      preparePayDepositTransfer(TRANSACTION_ID, '25.50', deps),
      'address_pending',
    );

    funding.getDeposit.mockResolvedValue(awaitingTransfer());
    await preparePayDepositTransfer(TRANSACTION_ID, '25.50', deps);

    expect(funding.cancelDeposit).not.toHaveBeenCalled();
    expect(funding.prepareDeposit).toHaveBeenCalledTimes(1);
    expect(funding.getDeposit).toHaveBeenLastCalledWith(OPERATION_ID);
    expect(deps.writeTransfer).toHaveBeenCalledTimes(1);
  });

  it('fails a deposit the venue closed without a plan', async () => {
    const { deps, funding } = setup();
    funding.prepareDeposit.mockResolvedValueOnce({
      ...requestingAddress(),
      status: 'failed',
      next: null,
    });

    await expectFailure(
      preparePayDepositTransfer(TRANSACTION_ID, '25.50', deps),
      'failed',
    );

    expect(getPayDepositSession(TRANSACTION_ID)?.deposit).toBeUndefined();
  });

  it.each([
    { kind: 'review', supportReference: 'support-1' },
    { kind: 'done' },
    { kind: 'wait', reason: 'future_reason' },
  ] as const)(
    'answers in_progress and keeps the exact operation at %j',
    async (next) => {
      const { deps, funding } = setup();
      const deposit = {
        ...awaitingTransfer(),
        next,
        actions: { cancellable: true, resumable: true },
      };
      funding.prepareDeposit.mockResolvedValueOnce(deposit);

      await expectFailure(
        preparePayDepositTransfer(TRANSACTION_ID, '25.50', deps),
        'in_progress',
      );
      const session = getPayDepositSession(TRANSACTION_ID);
      expect(session?.deposit).toEqual(deposit);
      expect(session?.clientOperation).toBeUndefined();
      expect(funding.cancelDeposit).not.toHaveBeenCalled();
    },
  );

  it('answers in_progress for a deposit processing a transfer and keeps its operation', async () => {
    const { deps, funding } = setup();
    funding.prepareDeposit.mockResolvedValueOnce(
      transferReported as PredictDepositOperation,
    );

    await expectFailure(
      preparePayDepositTransfer(TRANSACTION_ID, '25.50', deps),
      'in_progress',
    );

    expect(getPayDepositSession(TRANSACTION_ID)).toMatchObject({
      deposit: transferReported,
      clientOperation: undefined,
    });
  });

  it('lets the later of two overlapping Continues write its amount', async () => {
    const { deps, funding } = setup();
    let second: Promise<void> | undefined;
    funding.prepareDeposit.mockImplementationOnce(async () => {
      second = preparePayDepositTransfer(TRANSACTION_ID, '30', deps);
      return awaitingTransfer();
    });
    funding.prepareDeposit.mockResolvedValueOnce(
      awaitingTransfer({ amount: '30.00', operationId: SECOND_OPERATION_ID }),
    );

    await expectFailure(
      preparePayDepositTransfer(TRANSACTION_ID, '25.50', deps),
      'superseded',
    );
    await second;
    expect(funding.cancelDeposit).toHaveBeenCalledWith(OPERATION_ID);
    expect(getPayDepositSession(TRANSACTION_ID)?.plan?.amount).toBe('30.00');
  });

  it('cancels a deposit whose plan pays an account in the wallet, and writes nothing', async () => {
    const { deps, funding } = setup();
    deps.walletAddresses = [FROM, DEPOSIT_ADDRESS];

    await expectFailure(
      preparePayDepositTransfer(TRANSACTION_ID, '25.50', deps),
      'plan_mismatch',
    );

    expect(funding.cancelDeposit).toHaveBeenCalledWith(OPERATION_ID);
    expect(deps.writeTransfer).not.toHaveBeenCalled();
    expect(getPayDepositSession(TRANSACTION_ID)?.plan).toBeUndefined();
  });

  it('re-reads a refused deposit after a lost cancel and reuses it if now payable', async () => {
    const { deps, funding } = setup();
    deps.walletAddresses = [FROM, DEPOSIT_ADDRESS];
    funding.cancelDeposit.mockRejectedValueOnce(new Error('offline'));

    await expectFailure(
      preparePayDepositTransfer(TRANSACTION_ID, '25.50', deps),
      'cancel_failed',
    );

    expect(getPayDepositSession(TRANSACTION_ID)).toMatchObject({
      deposit: { operationId: OPERATION_ID },
      plan: undefined,
      clientOperation: undefined,
    });
    expect(deps.writeTransfer).not.toHaveBeenCalled();

    deps.walletAddresses = [FROM];
    funding.prepareDeposit.mockResolvedValueOnce(
      awaitingTransfer({ operationId: SECOND_OPERATION_ID }),
    );

    await preparePayDepositTransfer(TRANSACTION_ID, '25.50', deps);

    expect(funding.cancelDeposit).toHaveBeenCalledTimes(1);
    expect(funding.cancelDeposit).toHaveBeenLastCalledWith(OPERATION_ID);
    expect(getPayDepositSession(TRANSACTION_ID)?.deposit?.operationId).toBe(
      OPERATION_ID,
    );
  });

  it('fails Continue and keeps the earlier deposit with no plan when its cancel fails', async () => {
    const { deps, funding } = setup();
    await preparePayDepositTransfer(TRANSACTION_ID, '25.50', deps);
    funding.cancelDeposit.mockRejectedValueOnce(new Error('offline'));

    await expectFailure(
      preparePayDepositTransfer(TRANSACTION_ID, '30', deps),
      'cancel_failed',
    );

    expect(funding.prepareDeposit).toHaveBeenCalledTimes(1);
    expect(getPayDepositSession(TRANSACTION_ID)).toMatchObject({
      deposit: { operationId: OPERATION_ID },
      plan: undefined,
      clientOperation: undefined,
    });
  });

  it.each([
    PredictErrorCode.DEPOSIT_NOT_CANCELLABLE,
    PredictErrorCode.DEPOSIT_NOT_FOUND,
  ])(
    're-reads a raced cancellation (%s) and does not replace',
    async (code) => {
      const { deps, funding } = setup();
      await preparePayDepositTransfer(TRANSACTION_ID, '25.50', deps);
      funding.cancelDeposit.mockRejectedValueOnce(PredictError.from(code));
      funding.prepareDeposit.mockResolvedValueOnce(
        awaitingTransfer({ amount: '30.00', operationId: SECOND_OPERATION_ID }),
      );

      await expectFailure(
        preparePayDepositTransfer(TRANSACTION_ID, '30', deps),
        'in_progress',
      );

      expect(funding.getDeposit).toHaveBeenLastCalledWith(OPERATION_ID);
      expect(funding.prepareDeposit).toHaveBeenCalledTimes(1);
      expect(getPayDepositSession(TRANSACTION_ID)?.deposit?.operationId).toBe(
        OPERATION_ID,
      );
    },
  );

  it('answers dismissed when the screen closed while the earlier deposit was cancelled', async () => {
    const { deps, funding } = setup();
    await preparePayDepositTransfer(TRANSACTION_ID, '25.50', deps);
    funding.cancelDeposit.mockImplementationOnce(async () => {
      removePayDepositSession(TRANSACTION_ID);
      return awaitingTransfer();
    });

    await expectFailure(
      preparePayDepositTransfer(TRANSACTION_ID, '30', deps),
      'dismissed',
    );

    expect(funding.prepareDeposit).toHaveBeenCalledTimes(1);
  });

  it('cancels the deposit it made when the screen closed during Continue', async () => {
    const { deps, funding } = setup();
    funding.prepareDeposit.mockImplementationOnce(async () => {
      removePayDepositSession(TRANSACTION_ID);
      return awaitingTransfer();
    });

    await expectFailure(
      preparePayDepositTransfer(TRANSACTION_ID, '25.50', deps),
      'dismissed',
    );

    expect(funding.cancelDeposit).toHaveBeenCalledWith(OPERATION_ID);
    expect(deps.writeTransfer).not.toHaveBeenCalled();
  });

  it('leaves a deposit adopted from a conflict open when the screen closed during Continue', async () => {
    const { deps, funding } = setup();
    funding.prepareDeposit.mockRejectedValueOnce(
      PredictError.from(PredictErrorCode.DEPOSIT_IN_PROGRESS, {
        metadata: { depositOperationId: OPERATION_ID },
      }),
    );
    funding.getDeposit.mockImplementationOnce(async () => {
      removePayDepositSession(TRANSACTION_ID);
      return awaitingTransfer();
    });

    await expectFailure(
      preparePayDepositTransfer(TRANSACTION_ID, '25.50', deps),
      'dismissed',
    );

    expect(funding.cancelDeposit).not.toHaveBeenCalled();
    expect(deps.writeTransfer).not.toHaveBeenCalled();
  });

  it('keeps no plan when the transfer could not be written', async () => {
    const { deps } = setup();
    jest.mocked(deps.writeTransfer).mockRejectedValueOnce(new Error('gone'));

    await expectFailure(
      preparePayDepositTransfer(TRANSACTION_ID, '25.50', deps),
      'failed',
    );

    expect(getPayDepositSession(TRANSACTION_ID)?.plan).toBeUndefined();
  });

  it('answers dismissed for a transaction without a session', async () => {
    const { deps, funding } = setup();
    clearPayDepositSessions();

    await expectFailure(
      preparePayDepositTransfer(TRANSACTION_ID, '25.50', deps),
      'dismissed',
    );

    expect(funding.prepareDeposit).not.toHaveBeenCalled();
  });
});

describe('checkPayDepositSubmit', () => {
  const sessionWithPlan = (): PayDepositSession => {
    clearPayDepositSessions();
    addSession();
    const deposit = awaitingTransfer();
    return updatePayDepositSession(TRANSACTION_ID, {
      deposit,
      plan: PLAN,
    }) as PayDepositSession;
  };

  it('allows Add funds when the transfer pays the plan with time to spare', () => {
    const session = sessionWithPlan();

    const result = checkPayDepositSubmit(session, makeTransaction(), NOW);

    expect(result).toBe('ready');
  });

  it('blocks Add funds before Continue prepared a plan', () => {
    clearPayDepositSessions();
    addSession();
    const session = getPayDepositSession(TRANSACTION_ID) as never;

    const result = checkPayDepositSubmit(
      session,
      makeTransaction({ requestId: undefined, txParams: transferTo(FROM) }),
      NOW,
    );

    expect(result).toBe('not_ready');
  });

  it.each([
    ['still pays the placeholder', { txParams: transferTo(FROM) }],
    [
      'carries another deposit request ID',
      { requestId: depositTransferRequestId(SECOND_OPERATION_ID) },
    ],
  ])('blocks Add funds when the transfer %s', (_, overrides) => {
    const session = sessionWithPlan();

    const result = checkPayDepositSubmit(
      session,
      makeTransaction(overrides),
      NOW,
    );

    expect(result).toBe('not_ready');
  });

  it('blocks Add funds as expiring when two minutes or less remain', () => {
    const session = sessionWithPlan();

    const result = checkPayDepositSubmit(
      session,
      makeTransaction(),
      Date.parse('2026-11-30T12:13:00.000Z'),
    );

    expect(result).toBe('expiring');
  });
});
