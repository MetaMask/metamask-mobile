import {
  TransactionStatus,
  TransactionType,
} from '@metamask/transaction-controller';
import {
  depositTestVerification,
  signTestDeposit,
} from './depositSignature.testUtils';
import { makeDepositTransferTx } from './testUtils';
import { findMatchingDepositTransaction } from './reconcileDepositTransfer';
import {
  BASE_DEPOSIT_NETWORK,
  BASE_SEPOLIA_DEPOSIT_NETWORK,
} from '../../config/depositEnvironment';
import { PredictError, PredictErrorCode } from '../../errors';
import type {
  PredictAmount,
  PredictDepositOperation,
  PredictEntityId,
  PredictHex,
  PredictTimestamp,
} from '../../types';
import type { DepositTransferExecutor } from './depositTransferExecutor';
import {
  cancelQuietly,
  canReuseClientOperationId,
  continueDeposit,
  payDeposit,
  startDeposit,
  type DepositFunding,
  type DepositOutcome,
  type DepositWorkflowDeps,
} from './runDeposit';
import { encodeUsdcTransfer } from './usdcTransfer';

const NOW = Date.parse('2026-11-13T12:00:00.000Z');
const OPERATION_ID = '019a7c3e-5c1a-7d2e-9a40-3f1c2b0d4e5f';
const FROM: PredictHex = '0x1111111111111111111111111111111111111111';
const USDC = BASE_DEPOSIT_NETWORK.usdc.address;
const DEPOSIT_ADDRESS: PredictHex =
  '0x3b0b371ae3cb08f272b87319684f6518b3b313a0';
const HASH: PredictHex = `0x${'ab'.repeat(32)}`;
const AMOUNT = '25.50' as PredictAmount;
const CLIENT_OPERATION_ID = '6f1c7a52-8f3e-4d8b-9c1e-2a4b5c6d7e8f';

const awaitingTransfer = (
  overrides: {
    amount?: string;
    planExpiresAt?: string;
    signed?: boolean;
    network?: typeof BASE_DEPOSIT_NETWORK;
  } = {},
): PredictDepositOperation => {
  const amount = (overrides.amount ?? '25.50') as PredictAmount;
  const planExpiresAt = (overrides.planExpiresAt ??
    '2026-11-13T12:15:00.000Z') as PredictTimestamp;
  const network = overrides.network ?? BASE_DEPOSIT_NETWORK;
  const deposit: PredictDepositOperation = {
    operationId: OPERATION_ID as PredictEntityId,
    status: 'awaiting_transfer',
    amount,
    chainId: network.chainId,
    tokenContract: network.usdc.address,
    depositAddress: DEPOSIT_ADDRESS,
    planExpiresAt,
    txHash: null,
    createdAt: '2026-11-13T12:00:00.000Z' as PredictTimestamp,
    next: {
      kind: 'wallet_transfer',
      chainId: network.chainId,
      tokenContract: network.usdc.address,
      amount,
      depositAddress: DEPOSIT_ADDRESS,
      planExpiresAt,
    },
  };
  return overrides.signed === false ? deposit : signTestDeposit(deposit);
};

const requestingAddress = (): PredictDepositOperation => ({
  ...awaitingTransfer(),
  status: 'processing',
  depositAddress: null,
  planExpiresAt: null,
  next: { kind: 'wait' },
});

const transferReported = (): PredictDepositOperation => ({
  ...awaitingTransfer(),
  status: 'processing',
  txHash: HASH,
  next: { kind: 'wait' },
});

const paying = (data = encodeUsdcTransfer(DEPOSIT_ADDRESS, AMOUNT)) => ({
  txHash: HASH,
  chainId: 8453,
  to: USDC,
  data,
});

const setup = ({
  funding: fundingOverrides = {},
  send = jest.fn(async () => paying()),
}: {
  funding?: Partial<DepositFunding>;
  send?: DepositTransferExecutor['send'];
} = {}) => {
  const funding: jest.Mocked<DepositFunding> = {
    prepareDeposit: jest.fn(async () => awaitingTransfer()),
    getDeposit: jest.fn(async () => awaitingTransfer()),
    listOpenDeposits: jest.fn(async () => []),
    reportDepositTransfer: jest.fn(async () => transferReported()),
    cancelDeposit: jest.fn(async () => ({
      ...awaitingTransfer(),
      status: 'cancelled' as const,
      next: null,
    })),
    ...fundingOverrides,
  } as jest.Mocked<DepositFunding>;
  const executor = { mode: 'wallet' as const, send: jest.fn(send) };
  const deps: DepositWorkflowDeps = {
    funding,
    executor,
    network: BASE_DEPOSIT_NETWORK,
    from: FROM,
    walletAddresses: [FROM],
    ...depositTestVerification,
    now: () => NOW,
    wait: jest.fn(async () => undefined),
    addressPoll: { intervalMs: 2000, attempts: 3 },
    isUserRejection: (error) => (error as { code?: number })?.code === 4001,
    logError: jest.fn(),
  };
  return { deps, funding, executor };
};

const start = (deps: DepositWorkflowDeps) =>
  startDeposit(deps, {
    amount: AMOUNT,
    clientOperationId: CLIENT_OPERATION_ID,
  });

describe('startDeposit', () => {
  it.each([
    ['production', BASE_DEPOSIT_NETWORK, 'wallet'],
    ['sandbox', BASE_SEPOLIA_DEPOSIT_NETWORK, 'simulated'],
  ] as const)(
    'cancels a %s plan with no signature before sending or reporting it',
    async (_lane, network, mode) => {
      const { deps, funding, executor } = setup();
      funding.prepareDeposit.mockResolvedValue(
        awaitingTransfer({ network, signed: false }),
      );
      deps.network = network;
      deps.executor = { ...executor, mode };

      const result = await start(deps);

      expect(result).toStrictEqual({
        kind: 'signature_unverified',
        reason: 'missing-signature',
      });
      expect(funding.cancelDeposit).toHaveBeenCalledWith(OPERATION_ID);
      expect(executor.send).not.toHaveBeenCalled();
      expect(funding.reportDepositTransfer).not.toHaveBeenCalled();
    },
  );
  it('cancels a validly signed plan whose destination was changed', async () => {
    const { deps, funding, executor } = setup();
    const deposit = awaitingTransfer();
    const { next } = deposit;
    if (next?.kind !== 'wallet_transfer') {
      throw new Error('Expected a wallet transfer');
    }
    const depositAddress = '0x2222222222222222222222222222222222222222';
    funding.prepareDeposit.mockResolvedValue({
      ...deposit,
      depositAddress,
      next: { ...next, depositAddress },
    });

    const result = await start(deps);

    expect(result).toStrictEqual({
      kind: 'signature_unverified',
      reason: 'address-mismatch',
    });
    expect(funding.cancelDeposit).toHaveBeenCalledWith(OPERATION_ID);
    expect(executor.send).not.toHaveBeenCalled();
    expect(funding.reportDepositTransfer).not.toHaveBeenCalled();
  });

  it('prepares, sends exactly the plan, and reports the hash on the plan chain', async () => {
    const { deps, funding, executor } = setup();

    const outcome = await start(deps);

    expect(funding.prepareDeposit).toHaveBeenCalledWith({
      amount: AMOUNT,
      clientOperationId: CLIENT_OPERATION_ID,
    });
    expect(executor.send).toHaveBeenCalledWith({
      operationId: OPERATION_ID,
      from: FROM,
      chainId: 8453,
      tokenContract: USDC,
      recipient: DEPOSIT_ADDRESS,
      amount: '25.50',
    });
    expect(funding.reportDepositTransfer).toHaveBeenCalledWith(OPERATION_ID, {
      txHash: HASH,
      chainId: 8453,
    });
    expect(funding.cancelDeposit).not.toHaveBeenCalled();
    expect(outcome).toStrictEqual({
      kind: 'submitted',
      deposit: transferReported(),
      reported: true,
    });
  });

  it('does not choose an operation from the list when a conflict names none', async () => {
    const { deps, funding, executor } = setup({
      funding: {
        prepareDeposit: jest.fn(async () => {
          throw PredictError.from(PredictErrorCode.DEPOSIT_IN_PROGRESS);
        }),
      },
    });

    await expect(start(deps)).resolves.toStrictEqual({
      kind: 'in_progress',
      deposit: null,
    });
    expect(funding.getDeposit).not.toHaveBeenCalled();
    expect(funding.listOpenDeposits).not.toHaveBeenCalled();
    expect(executor.send).not.toHaveBeenCalled();
    expect(funding.cancelDeposit).not.toHaveBeenCalled();
  });

  it('reads only the deposit named in the conflict', async () => {
    const blocked = awaitingTransfer({ amount: '2.00' });
    const { deps, funding, executor } = setup({
      funding: {
        prepareDeposit: jest.fn(async () => {
          throw PredictError.from(PredictErrorCode.DEPOSIT_IN_PROGRESS, {
            metadata: { depositOperationId: blocked.operationId },
          });
        }),
        getDeposit: jest.fn(async () => blocked),
      },
    });

    await expect(start(deps)).resolves.toStrictEqual({
      kind: 'in_progress',
      deposit: blocked,
    });
    expect(funding.getDeposit.mock.calls).toEqual([[blocked.operationId]]);
    expect(executor.send).not.toHaveBeenCalled();
  });

  it('answers in_progress without a deposit when the exact detail cannot be read', async () => {
    const { deps } = setup({
      funding: {
        prepareDeposit: jest.fn(async () => {
          throw PredictError.from(PredictErrorCode.DEPOSIT_IN_PROGRESS, {
            metadata: { depositOperationId: OPERATION_ID },
          });
        }),
        getDeposit: jest.fn(async () => {
          throw new Error('offline');
        }),
      },
    });

    await expect(start(deps)).resolves.toStrictEqual({
      kind: 'in_progress',
      deposit: null,
    });
  });

  it('answers a failed prepare with its product error and sends nothing', async () => {
    const refused = PredictError.from(PredictErrorCode.DEPOSIT_AMOUNT_REJECTED);
    const { deps, executor } = setup({
      funding: {
        prepareDeposit: jest.fn(async () => {
          throw refused;
        }),
      },
    });

    await expect(start(deps)).resolves.toStrictEqual({
      kind: 'failed',
      stage: 'prepare',
      error: refused,
    });
    expect(executor.send).not.toHaveBeenCalled();
  });

  it('reads the deposit again while the venue prepares its address', async () => {
    const { deps, funding, executor } = setup({
      funding: {
        prepareDeposit: jest.fn(async () => requestingAddress()),
        getDeposit: jest
          .fn()
          .mockResolvedValueOnce(requestingAddress())
          .mockResolvedValueOnce(awaitingTransfer()),
      },
    });

    const outcome = await start(deps);

    expect(deps.wait).toHaveBeenCalledTimes(2);
    expect(deps.wait).toHaveBeenCalledWith(2000);
    expect(funding.getDeposit).toHaveBeenCalledWith(OPERATION_ID);
    expect(executor.send).toHaveBeenCalledTimes(1);
    expect(outcome.kind).toBe('submitted');
  });

  it('stops waiting after the last attempt and shows the deposit as in progress', async () => {
    const { deps, funding, executor } = setup({
      funding: {
        prepareDeposit: jest.fn(async () => requestingAddress()),
        getDeposit: jest.fn(async () => requestingAddress()),
      },
    });

    await expect(start(deps)).resolves.toStrictEqual({
      kind: 'in_progress',
      deposit: requestingAddress(),
    });
    expect(funding.getDeposit).toHaveBeenCalledTimes(3);
    expect(executor.send).not.toHaveBeenCalled();
    expect(funding.cancelDeposit).not.toHaveBeenCalled();
  });

  it('fails a deposit the venue refused while waiting for its address', async () => {
    const { deps, executor } = setup({
      funding: {
        prepareDeposit: jest.fn(async () => requestingAddress()),
        getDeposit: jest.fn(async () => ({
          ...requestingAddress(),
          status: 'failed' as const,
          next: null,
        })),
      },
    });

    const outcome = await start(deps);

    expect(outcome).toMatchObject({ kind: 'failed', stage: 'prepare' });
    expect((outcome as { error: PredictError }).error.code).toBe(
      PredictErrorCode.DEPOSIT_FAILED,
    );
    expect(executor.send).not.toHaveBeenCalled();
  });
});

describe('payDeposit', () => {
  it.each([
    ['amount', awaitingTransfer({ amount: '30.00' }), 'amount'],
    [
      'chain',
      {
        ...awaitingTransfer(),
        chainId: BASE_SEPOLIA_DEPOSIT_NETWORK.chainId,
        next: {
          ...awaitingTransfer().next,
          kind: 'wallet_transfer' as const,
          chainId: BASE_SEPOLIA_DEPOSIT_NETWORK.chainId,
        },
      } as PredictDepositOperation,
      'chain',
    ],
    [
      'token',
      {
        ...awaitingTransfer(),
        tokenContract: BASE_SEPOLIA_DEPOSIT_NETWORK.usdc.address,
        next: {
          ...awaitingTransfer().next,
          kind: 'wallet_transfer' as const,
          tokenContract: BASE_SEPOLIA_DEPOSIT_NETWORK.usdc.address,
        },
      } as PredictDepositOperation,
      'token',
    ],
  ])(
    'refuses a plan whose %s does not match the request, cancels it, and signs nothing',
    async (_label, mismatchedDeposit, reason) => {
      const { deps, funding, executor } = setup();

      const outcome = await payDeposit(deps, mismatchedDeposit, AMOUNT);

      expect(outcome).toStrictEqual({ kind: 'plan_mismatch', reason });
      expect(executor.send).not.toHaveBeenCalled();
      expect(funding.cancelDeposit).toHaveBeenCalledWith(OPERATION_ID);
      expect(funding.reportDepositTransfer).not.toHaveBeenCalled();
    },
  );

  it('refuses a plan with two minutes or less left', async () => {
    const { deps, funding, executor } = setup();

    const outcome = await payDeposit(
      deps,
      awaitingTransfer({ planExpiresAt: '2026-11-13T12:01:30.000Z' }),
      AMOUNT,
    );

    expect(outcome).toStrictEqual({ kind: 'plan_mismatch', reason: 'expiry' });
    expect(executor.send).not.toHaveBeenCalled();
    expect(funding.cancelDeposit).toHaveBeenCalledWith(OPERATION_ID);
  });

  it.each(['cancelled', 'failed', 'not cancellable'] as const)(
    'does not offer a cancellation retry for a %s refusal',
    async (status) => {
      const { deps, funding, executor } = setup();
      const operation = awaitingTransfer({ signed: false });
      funding.getDeposit.mockResolvedValue(
        status === 'not cancellable'
          ? { ...operation, actions: { cancellable: false, resumable: true } }
          : { ...operation, status, next: null },
      );
      await expect(payDeposit(deps, operation, AMOUNT)).resolves.toStrictEqual({
        kind: 'signature_unverified',
        reason: 'missing-signature',
      });
      expect(funding.cancelDeposit).not.toHaveBeenCalled();
      expect(executor.send).not.toHaveBeenCalled();
    },
  );

  it('keeps a cancellable deposit without a plan when cancellation fails', async () => {
    const { deps, funding, executor } = setup();
    const closed: PredictDepositOperation = {
      ...awaitingTransfer(),
      next: { kind: 'wait', reason: 'plan_closed' },
      actions: { cancellable: true, resumable: false },
    };
    deps.getTransactions = () => [];
    funding.getDeposit.mockResolvedValue(closed);
    funding.cancelDeposit.mockRejectedValue(new Error('offline'));
    await expect(payDeposit(deps, closed, AMOUNT)).resolves.toStrictEqual({
      kind: 'plan_mismatch',
      reason: 'no_plan',
      unpaidDeposit: closed,
    });
    expect(funding.cancelDeposit).toHaveBeenCalledWith(OPERATION_ID);
    expect(executor.send).not.toHaveBeenCalled();
  });

  it('still answers plan_mismatch when the cancel fails', async () => {
    const { deps } = setup({
      funding: {
        cancelDeposit: jest.fn(async () => {
          throw new Error('offline');
        }),
      },
    });

    await expect(
      payDeposit(deps, awaitingTransfer({ amount: '30.00' }), AMOUNT),
    ).resolves.toMatchObject({
      kind: 'plan_mismatch',
      reason: 'amount',
      unpaidDeposit: { operationId: OPERATION_ID },
    });
    expect(deps.logError).toHaveBeenCalled();
  });

  it('cancels the deposit when the user rejects the transfer', async () => {
    const { deps, funding } = setup({
      send: jest.fn(async () => {
        throw Object.assign(new Error('User rejected'), { code: 4001 });
      }),
    });

    await expect(
      payDeposit(deps, awaitingTransfer(), AMOUNT),
    ).resolves.toStrictEqual({ kind: 'rejected' });
    expect(funding.cancelDeposit).toHaveBeenCalledWith(OPERATION_ID);
    expect(funding.reportDepositTransfer).not.toHaveBeenCalled();
  });

  it('cancels the deposit when the transfer fails', async () => {
    const { deps, funding } = setup({
      send: jest.fn(async () => {
        throw new Error('nonce too low');
      }),
    });

    const outcome = await payDeposit(deps, awaitingTransfer(), AMOUNT);

    expect(outcome).toMatchObject({ kind: 'failed', stage: 'transfer' });
    expect((outcome as { error: PredictError }).error.code).toBe(
      PredictErrorCode.DEPOSIT_FAILED,
    );
    expect(funding.cancelDeposit).toHaveBeenCalledWith(OPERATION_ID);
  });

  it.each([
    [
      'another recipient',
      paying(
        encodeUsdcTransfer(
          '0x2222222222222222222222222222222222222222',
          AMOUNT,
        ),
      ),
    ],
    [
      'another amount',
      paying(encodeUsdcTransfer(DEPOSIT_ADDRESS, '25.49' as PredictAmount)),
    ],
    ['another token', { ...paying(), to: DEPOSIT_ADDRESS }],
    ['another chain', { ...paying(), chainId: 1 }],
    ['other call data', { ...paying(), data: '0x' }],
    ['no call data', { ...paying(), data: undefined }],
  ])(
    'never reports a submitted transfer that pays %s',
    async (_label, submitted) => {
      const { deps, funding } = setup({
        send: jest.fn(async () => submitted),
      });

      const outcome = await payDeposit(deps, awaitingTransfer(), AMOUNT);

      expect(outcome).toMatchObject({ kind: 'failed', stage: 'transfer' });
      expect((outcome as { error: PredictError }).error.code).toBe(
        PredictErrorCode.DEPOSIT_TRANSFER_MISMATCH,
      );
      expect(funding.reportDepositTransfer).not.toHaveBeenCalled();
      expect(funding.cancelDeposit).not.toHaveBeenCalled();
    },
  );

  it('keeps the deposit open when the report is lost after the transfer went out', async () => {
    const { deps, funding } = setup({
      funding: {
        reportDepositTransfer: jest.fn(async () => {
          throw PredictError.from(PredictErrorCode.NETWORK_ERROR);
        }),
      },
    });
    const deposit = awaitingTransfer();

    await expect(payDeposit(deps, deposit, AMOUNT)).resolves.toStrictEqual({
      kind: 'submitted',
      deposit,
      reported: false,
    });
    expect(funding.cancelDeposit).not.toHaveBeenCalled();
  });

  it('answers the backend refusing the reported transfer without cancelling', async () => {
    const refused = PredictError.from(
      PredictErrorCode.DEPOSIT_TRANSFER_MISMATCH,
    );
    const { deps, funding } = setup({
      funding: {
        reportDepositTransfer: jest.fn(async () => {
          throw refused;
        }),
      },
    });

    await expect(
      payDeposit(deps, awaitingTransfer(), AMOUNT),
    ).resolves.toStrictEqual({
      kind: 'failed',
      stage: 'report',
      error: refused,
    });
    expect(funding.cancelDeposit).not.toHaveBeenCalled();
  });

  it('reconciles a lost report on retry without sending a second wallet transfer', async () => {
    const deposit = awaitingTransfer();
    const reportDepositTransfer = jest
      .fn()
      .mockRejectedValueOnce(PredictError.from(PredictErrorCode.NETWORK_ERROR))
      .mockResolvedValueOnce(transferReported());
    const { deps, executor } = setup({
      funding: {
        prepareDeposit: jest.fn(async () => deposit),
        reportDepositTransfer,
      },
    });

    const firstOutcome = await start(deps);
    const secondOutcome = await payDeposit(deps, deposit, AMOUNT);

    expect(firstOutcome).toStrictEqual({
      kind: 'submitted',
      deposit,
      reported: false,
    });
    expect(secondOutcome).toStrictEqual({
      kind: 'submitted',
      deposit: transferReported(),
      reported: true,
    });
    expect(executor.send).toHaveBeenCalledTimes(1);
    expect(reportDepositTransfer).toHaveBeenCalledTimes(2);
    expect(reportDepositTransfer).toHaveBeenLastCalledWith(OPERATION_ID, {
      txHash: HASH,
      chainId: 8453,
    });
  });

  it('reports an existing submitted transfer recovered from the wallet even near expiry without sending again', async () => {
    const deposit = awaitingTransfer({
      planExpiresAt: '2026-11-13T12:01:00.000Z',
    });
    const { deps, funding, executor } = setup();
    deps.findExistingTransfer = jest.fn(() => ({
      kind: 'submitted',
      transfer: paying(),
    }));

    const outcome = await payDeposit(deps, deposit, AMOUNT);

    expect(outcome).toStrictEqual({
      kind: 'submitted',
      deposit: transferReported(),
      reported: true,
    });
    expect(executor.send).not.toHaveBeenCalled();
    expect(funding.cancelDeposit).not.toHaveBeenCalled();
    expect(funding.reportDepositTransfer).toHaveBeenCalledWith(OPERATION_ID, {
      txHash: HASH,
      chainId: 8453,
    });
  });

  it('waits for an existing pending transfer instead of sending a second one', async () => {
    const deposit = awaitingTransfer();
    const { deps, funding, executor } = setup();
    const wait = jest.fn(async () => paying());
    deps.findExistingTransfer = jest.fn(() => ({
      kind: 'pending',
      status: TransactionStatus.signed,
      wait,
    }));

    const outcome = await payDeposit(deps, deposit, AMOUNT);

    expect(outcome).toStrictEqual({
      kind: 'submitted',
      deposit: transferReported(),
      reported: true,
    });
    expect(wait).toHaveBeenCalledTimes(1);
    expect(executor.send).not.toHaveBeenCalled();
    expect(funding.reportDepositTransfer).toHaveBeenCalledWith(OPERATION_ID, {
      txHash: HASH,
      chainId: 8453,
    });
  });

  it.each([
    ['with time to spare', awaitingTransfer()],
    [
      'past its plan',
      awaitingTransfer({ planExpiresAt: '2026-11-13T11:59:00.000Z' }),
    ],
  ])(
    'answers in_progress for a deposit whose MetaMask Pay route went out %s, and sends or cancels nothing',
    async (_label, deposit) => {
      const { deps, funding, executor } = setup();
      deps.findExistingTransfer = jest.fn(() => ({ kind: 'dispatched' }));

      const outcome = await payDeposit(deps, deposit, AMOUNT);

      expect(outcome).toStrictEqual({ kind: 'in_progress', deposit });
      expect(executor.send).not.toHaveBeenCalled();
      expect(funding.cancelDeposit).not.toHaveBeenCalled();
      expect(funding.reportDepositTransfer).not.toHaveBeenCalled();
    },
  );

  it('cancels the deposit when an existing pending transfer is rejected by the user', async () => {
    const deposit = awaitingTransfer();
    const { deps, funding, executor } = setup();
    deps.findExistingTransfer = jest.fn(() => ({
      kind: 'pending',
      status: TransactionStatus.unapproved,
      wait: jest.fn(async () => {
        throw Object.assign(new Error('User rejected'), { code: 4001 });
      }),
    }));

    await expect(payDeposit(deps, deposit, AMOUNT)).resolves.toStrictEqual({
      kind: 'rejected',
    });
    expect(executor.send).not.toHaveBeenCalled();
    expect(funding.cancelDeposit).toHaveBeenCalledWith(OPERATION_ID);
    expect(funding.reportDepositTransfer).not.toHaveBeenCalled();
  });

  it('does not cancel or resend when a transfer dispatches during verification', async () => {
    const deposit = awaitingTransfer();
    const { deps, funding, executor } = setup();
    let dispatched = false;
    deps.findExistingTransfer = () =>
      dispatched ? { kind: 'dispatched' } : undefined;
    deps.getExpectedSubject = async () => {
      dispatched = true;
      return undefined;
    };

    const result = await payDeposit(deps, deposit, AMOUNT);

    expect(result).toStrictEqual({ kind: 'in_progress', deposit });
    expect(funding.cancelDeposit).not.toHaveBeenCalled();
    expect(executor.send).not.toHaveBeenCalled();
    expect(funding.reportDepositTransfer).not.toHaveBeenCalled();
  });

  it('keeps the deposit open across a lost publish response and a second payment attempt', async () => {
    const deposit = awaitingTransfer();
    const { deps, funding, executor } = setup();
    const tx = makeDepositTransferTx(deposit, {
      type: TransactionType.tokenMethodTransfer,
      hash: undefined,
      status: TransactionStatus.signed,
      rawTx: '0x02f8',
    });
    deps.findExistingTransfer = (query) => {
      const match = findMatchingDepositTransaction({
        ...query,
        transactions: [tx],
      });
      return match?.kind === 'pending'
        ? {
            kind: 'pending',
            status: tx.status,
            wait: async () => {
              tx.status = TransactionStatus.failed;
              throw new Error('Publish response lost');
            },
          }
        : match;
    };

    await expect(payDeposit(deps, deposit, AMOUNT)).resolves.toEqual({
      kind: 'in_progress',
      deposit,
    });
    await expect(payDeposit(deps, deposit, AMOUNT)).resolves.toEqual({
      kind: 'in_progress',
      deposit,
    });
    expect(executor.send).not.toHaveBeenCalled();
    expect(funding.cancelDeposit).not.toHaveBeenCalled();
    expect(funding.reportDepositTransfer).not.toHaveBeenCalled();
  });

  it('refuses and cancels an unapproved pending transfer when the plan has two minutes or less left', async () => {
    const deposit = awaitingTransfer({
      planExpiresAt: '2026-11-13T12:01:30.000Z',
    });
    const { deps, funding, executor } = setup();
    const wait = jest.fn(async () => paying());
    const cancel = jest.fn(async () => undefined);
    deps.findExistingTransfer = jest.fn(() => ({
      kind: 'pending',
      status: TransactionStatus.unapproved,
      wait,
      cancel,
    }));

    await expect(payDeposit(deps, deposit, AMOUNT)).resolves.toStrictEqual({
      kind: 'plan_mismatch',
      reason: 'expiry',
    });
    expect(wait).not.toHaveBeenCalled();
    expect(executor.send).not.toHaveBeenCalled();
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(funding.cancelDeposit).toHaveBeenCalledWith(OPERATION_ID);
  });

  it('still cancels the backend deposit when cancelling the unapproved transfer throws', async () => {
    const deposit = awaitingTransfer({
      planExpiresAt: '2026-11-13T12:01:30.000Z',
    });
    const { deps, funding } = setup();
    const cancel = jest.fn(async () => {
      throw new Error('approval missing');
    });
    deps.findExistingTransfer = jest.fn(() => ({
      kind: 'pending',
      status: TransactionStatus.unapproved,
      wait: jest.fn(async () => paying()),
      cancel,
    }));

    await expect(payDeposit(deps, deposit, AMOUNT)).resolves.toStrictEqual({
      kind: 'plan_mismatch',
      reason: 'expiry',
    });
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(deps.logError).toHaveBeenCalled();
    expect(funding.cancelDeposit).toHaveBeenCalledWith(OPERATION_ID);
  });
});

describe('cancelQuietly', () => {
  it('answers true once the backend cancels the deposit', async () => {
    const { deps, funding } = setup();

    await expect(cancelQuietly(deps, awaitingTransfer())).resolves.toBe(true);
    expect(funding.cancelDeposit).toHaveBeenCalledWith(OPERATION_ID);
  });

  it('answers false and logs when the cancel fails', async () => {
    const { deps } = setup({
      funding: {
        cancelDeposit: jest.fn(async () => {
          throw new Error('offline');
        }),
      },
    });

    await expect(cancelQuietly(deps, awaitingTransfer())).resolves.toBe(false);
    expect(deps.logError).toHaveBeenCalledWith(
      expect.any(Error),
      'PredictNext: failed to cancel an unpaid deposit',
    );
  });
});

describe('canReuseClientOperationId', () => {
  const failedPrepare = (code: PredictErrorCode): DepositOutcome => ({
    kind: 'failed',
    stage: 'prepare',
    error: PredictError.from(code),
  });

  it.each([
    PredictErrorCode.NETWORK_ERROR,
    PredictErrorCode.UNKNOWN,
    PredictErrorCode.VENUE_UNAVAILABLE,
  ])('reuses the ID after a prepare that failed with %s', (code) => {
    expect(canReuseClientOperationId(failedPrepare(code))).toBe(true);
  });

  it.each([
    PredictErrorCode.DEPOSIT_FAILED,
    PredictErrorCode.DEPOSIT_MISMATCH,
    PredictErrorCode.DEPOSIT_AMOUNT_REJECTED,
    PredictErrorCode.STEP_UP_VERIFICATION_REQUIRED,
  ])('makes a new ID after a prepare refused with %s', (code) => {
    expect(canReuseClientOperationId(failedPrepare(code))).toBe(false);
  });

  it.each<DepositOutcome>([
    { kind: 'rejected' },
    { kind: 'plan_mismatch', reason: 'amount' },
    { kind: 'in_progress', deposit: null },
    {
      kind: 'failed',
      stage: 'transfer',
      error: PredictError.from(PredictErrorCode.DEPOSIT_FAILED),
    },
  ])('makes a new ID after a $kind outcome', (outcome) => {
    expect(canReuseClientOperationId(outcome)).toBe(false);
  });
});

describe('continueDeposit', () => {
  it('answers with the deposit as read after a failed cancel of a closed plan', async () => {
    const stale = awaitingTransfer();
    const closed: PredictDepositOperation = {
      ...stale,
      depositAddress: null,
      next: { kind: 'wait', reason: 'plan_closed' },
      actions: { cancellable: true, resumable: false },
    };
    const observed = transferReported();
    const { deps, funding, executor } = setup({
      funding: {
        getDeposit: jest
          .fn()
          .mockResolvedValueOnce(closed)
          .mockResolvedValueOnce(closed)
          .mockResolvedValueOnce(observed),
        cancelDeposit: jest.fn(async () => {
          throw new Error('offline');
        }),
      },
    });
    deps.newClientOperationId = jest.fn(() => CLIENT_OPERATION_ID);
    deps.getTransactions = jest.fn(() => []);

    await expect(continueDeposit(deps, stale)).resolves.toStrictEqual({
      kind: 'in_progress',
      deposit: observed,
    });
    expect(funding.getDeposit).toHaveBeenCalledTimes(3);
    expect(funding.prepareDeposit).not.toHaveBeenCalled();
    expect(executor.send).not.toHaveBeenCalled();
  });

  it('does not pay the stale address on a closed plan', async () => {
    const stale = awaitingTransfer();
    const latest: PredictDepositOperation = {
      ...stale,
      depositAddress: null,
      next: { kind: 'wait', reason: 'plan_closed' },
      actions: { cancellable: false, resumable: false },
    };
    const { deps, funding, executor } = setup({
      funding: { getDeposit: jest.fn(async () => latest) },
    });

    await expect(continueDeposit(deps, stale)).resolves.toStrictEqual({
      kind: 'in_progress',
      deposit: latest,
    });
    expect(funding.getDeposit.mock.calls).toEqual([[OPERATION_ID]]);
    expect(executor.send).not.toHaveBeenCalled();
    expect(funding.cancelDeposit).not.toHaveBeenCalled();
    expect(funding.prepareDeposit).not.toHaveBeenCalled();
  });

  it.each([
    ['completed', { status: 'completed' as const, next: null }],
    ['cancelled', { status: 'cancelled' as const, next: null }],
    ['failed', { status: 'failed' as const, next: null }],
  ])(
    're-reads the deposit and creates no wallet transfer when already %s',
    async (_label, overrides) => {
      const stale = awaitingTransfer();
      const latest: PredictDepositOperation = {
        ...awaitingTransfer(),
        ...overrides,
      };
      const { deps, funding, executor } = setup({
        funding: {
          getDeposit: jest.fn(async () => latest),
        },
      });

      const outcome = await continueDeposit(deps, stale);

      expect(funding.getDeposit).toHaveBeenCalledWith(OPERATION_ID);
      expect(outcome).toStrictEqual({
        kind: 'already_resolved',
        deposit: latest,
      });
      expect(executor.send).not.toHaveBeenCalled();
      expect(funding.cancelDeposit).not.toHaveBeenCalled();
    },
  );

  it('returns in_progress without sending when the deposit already moved to processing', async () => {
    const stale = awaitingTransfer();
    const latest: PredictDepositOperation = {
      ...awaitingTransfer(),
      status: 'processing',
      next: { kind: 'wait' },
    };
    const { deps, funding, executor } = setup({
      funding: {
        getDeposit: jest.fn(async () => latest),
      },
    });

    const outcome = await continueDeposit(deps, stale);

    expect(outcome).toStrictEqual({ kind: 'in_progress', deposit: latest });
    expect(executor.send).not.toHaveBeenCalled();
    expect(funding.cancelDeposit).not.toHaveBeenCalled();
  });

  it('rejects an unapproved transfer when the resumed plan belongs to another profile', async () => {
    const { deps, funding, executor } = setup();
    funding.getDeposit.mockResolvedValue(
      signTestDeposit(awaitingTransfer(), 'another-profile'),
    );
    const wait = jest.fn(async () => paying());
    const cancel = jest.fn();
    deps.findExistingTransfer = () => ({
      kind: 'pending',
      status: TransactionStatus.unapproved,
      wait,
      cancel,
    });

    const result = await continueDeposit(deps, awaitingTransfer());

    expect(result).toStrictEqual({
      kind: 'signature_unverified',
      reason: 'user-mismatch',
    });
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(wait).not.toHaveBeenCalled();
    expect(executor.send).not.toHaveBeenCalled();
    expect(funding.cancelDeposit).toHaveBeenCalledWith(OPERATION_ID);
    expect(funding.reportDepositTransfer).not.toHaveBeenCalled();
  });

  it('fails cleanly without sending when the live re-read fails', async () => {
    const stale = awaitingTransfer();
    const { deps, executor } = setup({
      funding: {
        getDeposit: jest.fn(async () => {
          throw PredictError.from(PredictErrorCode.NETWORK_ERROR);
        }),
      },
    });

    const outcome = await continueDeposit(deps, stale);

    expect(outcome).toMatchObject({ kind: 'failed', stage: 'prepare' });
    expect(executor.send).not.toHaveBeenCalled();
  });

  it('reconciles a lost report for an already-submitted Base transfer even after the catalog switches to sandbox', async () => {
    const baseDeposit = awaitingTransfer();
    const { deps, funding, executor } = setup();
    deps.findExistingTransfer = jest.fn(() => ({
      kind: 'submitted',
      transfer: paying(),
    }));
    const sandboxSend = jest.fn();
    const sandboxDeps: DepositWorkflowDeps = {
      ...deps,
      network: BASE_SEPOLIA_DEPOSIT_NETWORK,
      executor: { mode: 'simulated', send: sandboxSend },
    };

    const outcome = await continueDeposit(sandboxDeps, baseDeposit);

    expect(outcome).toStrictEqual({
      kind: 'submitted',
      deposit: transferReported(),
      reported: true,
    });
    expect(funding.cancelDeposit).not.toHaveBeenCalled();
    expect(executor.send).not.toHaveBeenCalled();
    expect(sandboxSend).not.toHaveBeenCalled();
    expect(funding.reportDepositTransfer).toHaveBeenCalledWith(OPERATION_ID, {
      txHash: HASH,
      chainId: 8453,
    });
  });

  it('reconciles an already-submitted transfer without a resolved catalog environment or executor', async () => {
    const baseDeposit = awaitingTransfer();
    const { deps, funding } = setup();
    deps.findExistingTransfer = jest.fn(() => ({
      kind: 'submitted',
      transfer: paying(),
    }));
    const noEnvDeps: DepositWorkflowDeps = {
      ...deps,
      network: undefined,
      executor: undefined,
    };

    const outcome = await continueDeposit(noEnvDeps, baseDeposit);

    expect(outcome).toStrictEqual({
      kind: 'submitted',
      deposit: transferReported(),
      reported: true,
    });
    expect(funding.cancelDeposit).not.toHaveBeenCalled();
    expect(funding.reportDepositTransfer).toHaveBeenCalledWith(OPERATION_ID, {
      txHash: HASH,
      chainId: 8453,
    });
  });

  it('waits for and reports a committed pending transfer without a resolved catalog environment or executor', async () => {
    const baseDeposit = awaitingTransfer();
    const { deps, funding } = setup();
    const wait = jest.fn(async () => paying());
    deps.findExistingTransfer = jest.fn(() => ({
      kind: 'pending',
      status: TransactionStatus.signed,
      wait,
    }));
    const noEnvDeps: DepositWorkflowDeps = {
      ...deps,
      network: undefined,
      executor: undefined,
    };

    const outcome = await continueDeposit(noEnvDeps, baseDeposit);

    expect(outcome).toStrictEqual({
      kind: 'submitted',
      deposit: transferReported(),
      reported: true,
    });
    expect(wait).toHaveBeenCalledTimes(1);
    expect(funding.cancelDeposit).not.toHaveBeenCalled();
    expect(funding.reportDepositTransfer).toHaveBeenCalledWith(OPERATION_ID, {
      txHash: HASH,
      chainId: 8453,
    });
  });

  it('refuses to continue an unpaid deposit without cancelling when catalog environment is missing', async () => {
    const baseDeposit = awaitingTransfer();
    const cancel = jest.fn(async () => undefined);
    const { deps, funding } = setup();
    deps.findExistingTransfer = jest.fn(() => ({
      kind: 'pending',
      status: TransactionStatus.unapproved,
      wait: jest.fn(async () => paying()),
      cancel,
    }));
    const noEnvDeps: DepositWorkflowDeps = {
      ...deps,
      network: undefined,
      executor: undefined,
    };

    const outcome = await continueDeposit(noEnvDeps, baseDeposit);

    expect(outcome).toMatchObject({ kind: 'failed', stage: 'prepare' });
    expect((outcome as { error: PredictError }).error.code).toBe(
      PredictErrorCode.VENUE_UNAVAILABLE,
    );
    expect(cancel).not.toHaveBeenCalled();
    expect(funding.cancelDeposit).not.toHaveBeenCalled();
    expect(funding.reportDepositTransfer).not.toHaveBeenCalled();
  });

  it('refuses startDeposit before prepareDeposit when catalog environment is missing', async () => {
    const { deps, funding } = setup();
    const noEnvDeps: DepositWorkflowDeps = {
      ...deps,
      network: undefined,
      executor: undefined,
    };

    const outcome = await start(noEnvDeps);

    expect(outcome).toMatchObject({ kind: 'failed', stage: 'prepare' });
    expect((outcome as { error: PredictError }).error.code).toBe(
      PredictErrorCode.VENUE_UNAVAILABLE,
    );
    expect(funding.prepareDeposit).not.toHaveBeenCalled();
    expect(funding.cancelDeposit).not.toHaveBeenCalled();
  });

  it('still rejects and cancels a mismatched deposit when no transfer was submitted yet', async () => {
    const baseDeposit = awaitingTransfer();
    const cancel = jest.fn(async () => undefined);
    const { deps, funding } = setup();
    deps.findExistingTransfer = jest.fn(() => ({
      kind: 'pending',
      status: TransactionStatus.unapproved,
      wait: jest.fn(async () => paying()),
      cancel,
    }));
    const sandboxSend = jest.fn();
    const sandboxDeps: DepositWorkflowDeps = {
      ...deps,
      network: BASE_SEPOLIA_DEPOSIT_NETWORK,
      executor: { mode: 'simulated', send: sandboxSend },
    };

    await expect(
      continueDeposit(sandboxDeps, baseDeposit),
    ).resolves.toStrictEqual({
      kind: 'plan_mismatch',
      reason: 'chain',
    });
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(sandboxSend).not.toHaveBeenCalled();
    expect(funding.cancelDeposit).toHaveBeenCalledWith(OPERATION_ID);
    expect(funding.reportDepositTransfer).not.toHaveBeenCalled();
  });
});
