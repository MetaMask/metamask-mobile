import { act } from '@testing-library/react-native';
import { AppState, type AppStateStatus } from 'react-native';
import {
  TransactionStatus,
  TransactionType,
  type TransactionMeta,
} from '@metamask/transaction-controller';
import ExtendedKeyringTypes from '../../../../../constants/keyringTypes';
import Engine from '../../../../../core/Engine';
import ReduxService from '../../../../../core/redux';
import type { RootState } from '../../../../../reducers';
import { renderHookWithProvider } from '../../../../../util/test/renderWithProvider';
import { strings } from '../../../../../../locales/i18n';
import { PredictError, PredictErrorCode } from '../../errors';
import type {
  PredictAmount,
  PredictEntityId,
  PredictTimestamp,
  PredictVenueId,
} from '../../types';
import {
  DEPOSIT_TEST_SUBJECT,
  depositTestFeatureFlags,
  signTestDeposit,
} from '../deposit/depositSignature.testUtils';
import { DEFAULT_DEPOSIT_SENDER as FROM } from '../deposit/testUtils';
import {
  clearPayDepositSessions,
  getPayDepositSession,
  subscribePayDepositSessions,
  updatePayDepositSession,
} from './payDepositSessions';
import {
  confirmPredictDepositSubmit,
  preparePredictDepositTransfer,
  usePredictDepositConfirmation,
  usePredictDepositMinimumUsd,
} from './predictDepositConfirmation';
import {
  addPayDepositTestSession as addSession,
  makePayDepositTx,
  PAY_DEPOSIT,
  PAY_DEPOSIT_NOW,
  PAY_TRANSACTION_ID,
  preparePayDepositTestPlan,
} from './payDeposit.testUtils';

const mockApiCall = jest.fn();
const mockGetSessionProfile = jest.fn();

jest.mock('../../../../../core/Engine', () => ({
  context: {
    TransactionController: {
      state: { transactions: [] },
      estimateGasBuffered: jest.fn(),
      updateTransactionMetadata: jest.fn(),
      updateEditableParams: jest.fn(),
    },
  },
  controllerMessenger: {
    call: (action: string, ...args: unknown[]) =>
      action === 'AuthenticationController:getSessionProfile'
        ? mockGetSessionProfile()
        : mockApiCall(action, ...args),
  },
}));
jest.mock('../../../../../util/Logger', () => ({
  error: jest.fn(),
  log: jest.fn(),
}));
jest.mock('../../../../../core/redux', () => ({
  store: { getState: jest.fn() },
}));
jest.mock('../../../../../selectors/accountsController', () => ({
  ...jest.requireActual('../../../../../selectors/accountsController'),
  selectInternalAccounts: () => [],
}));

const transaction = makePayDepositTx({
  status: TransactionStatus.unapproved,
  hash: undefined,
});
const tokenTransfer = {
  ...transaction,
  type: TransactionType.tokenMethodTransfer,
};
const walletState = (type: string) =>
  ({
    engine: {
      backgroundState: {
        KeyringController: { keyrings: [{ type, accounts: [FROM] }] },
        RemoteFeatureFlagController: {
          cacheTimestamp: 1,
          remoteFeatureFlags: depositTestFeatureFlags,
        },
      },
    },
  }) as unknown as RootState;
const HD_WALLET = walletState(ExtendedKeyringTypes.hd);
const MFA_WALLET = walletState(ExtendedKeyringTypes.mpcMoney);
const addOtherVenueSession = () =>
  addSession({ venueId: 'polymarket' as PredictVenueId });
const copy = (key: string) => strings(`predict_next.deposit.${key}`);
const messengerCall = () => mockApiCall;
const deferred = () => {
  let resolve!: (value: unknown) => void;
  const promise = new Promise<unknown>((res) => {
    resolve = res;
  });
  return { promise, resolve };
};

/** The transfers the wallet holds, as `findPayDepositTransaction` reads them. */
const holdTransfers = (...transactions: TransactionMeta[]) =>
  Object.assign(Engine.context.TransactionController, {
    state: { transactions },
  });
const expired = () => copy('pay_errors.offer_expired');
const minimum = () =>
  strings('predict_next.deposit.pay_errors.minimum', { amount: '$1.00' });

/** A listener that records every write to the deposit sessions from now on. */
const unsubscribes: (() => void)[] = [];
const watchSessionWrites = () => {
  const listener = jest.fn();
  unsubscribes.push(subscribePayDepositSessions(listener));
  return listener;
};

const renderConfirmation = (state = HD_WALLET, tx = transaction) =>
  renderHookWithProvider(() => usePredictDepositConfirmation(tx), { state });

beforeEach(() => {
  jest.clearAllMocks();
  mockGetSessionProfile.mockResolvedValue({
    canonicalProfileId: DEPOSIT_TEST_SUBJECT,
  });
  clearPayDepositSessions();
  jest.mocked(ReduxService.store.getState).mockReturnValue(HD_WALLET);
  holdTransfers(transaction);
});

afterEach(() => {
  unsubscribes.splice(0).forEach((unsubscribe) => unsubscribe());
});

describe('preparePredictDepositTransfer', () => {
  it.each([
    [
      'pay_errors.account_unsupported',
      '25.50',
      () =>
        jest.mocked(ReduxService.store.getState).mockReturnValue(MFA_WALLET),
    ],
    ['pay_errors.precision', '25.555', jest.fn()],
    [
      'pay_errors.in_progress',
      '25.50',
      () =>
        messengerCall().mockRejectedValue(
          PredictError.from(PredictErrorCode.DEPOSIT_IN_PROGRESS),
        ),
    ],
    ['failed', '25.50', clearPayDepositSessions],
    [
      'pay_errors.amount_rejected',
      '25.50',
      () =>
        messengerCall().mockRejectedValue(
          PredictError.from(PredictErrorCode.DEPOSIT_AMOUNT_REJECTED),
        ),
    ],
    [
      'pay_errors.signing_refused',
      '25.50',
      () =>
        messengerCall().mockRejectedValue(
          PredictError.from(PredictErrorCode.VENUE_SIGNING_REFUSED),
        ),
    ],
    [
      'unavailable_error',
      '25.50',
      () =>
        messengerCall().mockRejectedValue(
          PredictError.from(PredictErrorCode.NETWORK_ERROR),
        ),
    ],
    [
      'plan_mismatch',
      '30',
      () => messengerCall().mockResolvedValue(PAY_DEPOSIT),
    ],
    [
      'failed',
      '25.50',
      () =>
        jest.mocked(ReduxService.store.getState).mockImplementation(() => {
          throw new Error('The store is gone');
        }),
    ],
  ])('throws the %s copy', async (key, amount, arrange) => {
    addSession();
    arrange();

    await expect(
      preparePredictDepositTransfer(transaction, amount),
    ).rejects.toThrow(copy(key));
  });

  it('throws the minimum copy with the minimum amount', async () => {
    addSession();

    await expect(
      preparePredictDepositTransfer(transaction, '0.50'),
    ).rejects.toThrow(minimum());
    expect(minimum()).toBe('The minimum deposit is $1.00.');
  });

  it.each([
    [0, '62.50'],
    [1, '25.51'],
  ])(
    'rejects excess precision on Continue for a %i-decimal catalog',
    async (amountDecimals, amount) => {
      addSession({
        amountPolicy: {
          minimumAmount: '1',
          amountCurrency: 'USD',
          amountDecimals,
        },
        deposit: PAY_DEPOSIT,
      });

      await expect(
        preparePredictDepositTransfer(transaction, amount),
      ).rejects.toThrow(copy('pay_errors.amount_rejected'));
      expect(messengerCall()).not.toHaveBeenCalled();
    },
  );

  it('throws the address_pending copy when the venue has no address yet', async () => {
    jest.useFakeTimers();
    addSession();
    messengerCall().mockResolvedValue({
      ...PAY_DEPOSIT,
      status: 'awaiting_transfer',
      depositAddress: null,
      planExpiresAt: null,
      next: { kind: 'wait' },
    });

    await Promise.all([
      expect(
        preparePredictDepositTransfer(transaction, '25.50'),
      ).rejects.toThrow(copy('pay_errors.address_pending')),
      jest.runAllTimersAsync(),
    ]);
    jest.useRealTimers();
  });

  it('answers not superseded after it writes a plan the venue still awaits', async () => {
    jest.useFakeTimers({ now: PAY_DEPOSIT_NOW });
    addSession();
    preparePayDepositTestPlan();
    messengerCall().mockResolvedValue(PAY_DEPOSIT);

    await expect(
      preparePredictDepositTransfer(transaction, '25.50'),
    ).resolves.toStrictEqual({ superseded: false });
    expect(
      Engine.context.TransactionController.updateEditableParams,
    ).toHaveBeenCalledWith(
      PAY_TRANSACTION_ID,
      expect.objectContaining({ data: transaction.txParams.data }),
    );
    jest.useRealTimers();
  });

  it('answers superseded when a later Continue replaces it', async () => {
    addSession();
    messengerCall().mockRejectedValue(
      PredictError.from(PredictErrorCode.DEPOSIT_IN_PROGRESS),
    );

    const replaced = preparePredictDepositTransfer(transaction, '25.50');
    const latest = preparePredictDepositTransfer(transaction, '30');

    await expect(replaced).resolves.toStrictEqual({ superseded: true });
    await expect(latest).rejects.toThrow(copy('pay_errors.in_progress'));
    expect(messengerCall()).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['a token transfer', tokenTransfer, addSession],
    ['a Venue with no MetaMask Pay config', transaction, addOtherVenueSession],
  ])('refuses %s without creating a deposit', async (_, tx, arrange) => {
    arrange();

    await expect(preparePredictDepositTransfer(tx, '25.50')).rejects.toThrow(
      copy('failed'),
    );
    expect(messengerCall()).not.toHaveBeenCalled();
  });
});

describe('confirmPredictDepositSubmit', () => {
  const clientOperation = { amount: '25.50' as PredictAmount, id: 'kept' };

  beforeEach(() => {
    jest.useFakeTimers({ now: PAY_DEPOSIT_NOW });
    addSession({ clientOperation });
    preparePayDepositTestPlan();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('allows the submit after reading that the venue still awaits the transfer', async () => {
    messengerCall().mockResolvedValue(PAY_DEPOSIT);

    await expect(confirmPredictDepositSubmit(transaction)).resolves.toBe(
      'allow',
    );
    expect(messengerCall()).toHaveBeenCalledWith(
      'PredictFundingService:getDeposit',
      'kalshi',
      PAY_DEPOSIT.operationId,
    );
    expect(getPayDepositSession(PAY_TRANSACTION_ID)?.plan).toBeDefined();
  });

  it.each([
    ['the venue moved past the transfer', { status: 'processing' }, {}, 0],
    ['the plan has two minutes left', {}, {}, 13 * 60_000],
    ['the transfer pays another deposit', {}, { requestId: 'other' }, 0],
  ])(
    'drops the plan and throws the expired copy when %s',
    async (_, deposit, tx, elapsedMs) => {
      messengerCall().mockResolvedValue({ ...PAY_DEPOSIT, ...deposit });
      jest.advanceTimersByTime(elapsedMs);
      const submitted = { ...transaction, ...tx };
      holdTransfers(submitted);

      await expect(confirmPredictDepositSubmit(submitted)).rejects.toThrow(
        expired(),
      );
      expect(getPayDepositSession(PAY_TRANSACTION_ID)).toMatchObject({
        deposit: PAY_DEPOSIT,
        plan: undefined,
        clientOperation: undefined,
      });
    },
  );

  it('keeps the plan it read, with its updated expiry', async () => {
    const planExpiresAt = '2026-11-13T12:14:00.000Z' as PredictTimestamp;
    const { next } = PAY_DEPOSIT;
    if (next?.kind !== 'wallet_transfer') {
      throw new Error('Expected a wallet transfer');
    }
    messengerCall().mockResolvedValue(
      signTestDeposit({
        ...PAY_DEPOSIT,
        planExpiresAt,
        next: { ...next, planExpiresAt },
      }),
    );

    await expect(confirmPredictDepositSubmit(transaction)).resolves.toBe(
      'allow',
    );
    const session = getPayDepositSession(PAY_TRANSACTION_ID);
    expect(session?.plan?.planExpiresAt).toBe(planExpiresAt);
    expect(session?.deposit?.next).toMatchObject({ planExpiresAt });
  });

  it('rechecks the current profile at submit and cancels after a relink', async () => {
    messengerCall().mockResolvedValue(PAY_DEPOSIT);
    await expect(
      preparePredictDepositTransfer(transaction, '25.50'),
    ).resolves.toStrictEqual({ superseded: false });
    mockGetSessionProfile.mockResolvedValue({
      canonicalProfileId: 'different-profile',
    });
    messengerCall()
      .mockResolvedValueOnce(PAY_DEPOSIT)
      .mockResolvedValueOnce(PAY_DEPOSIT)
      .mockResolvedValueOnce({
        ...PAY_DEPOSIT,
        status: 'cancelled',
        next: null,
      });

    await expect(confirmPredictDepositSubmit(transaction)).rejects.toThrow(
      copy('verification_unavailable'),
    );

    expect(mockGetSessionProfile).toHaveBeenCalledTimes(2);
    expect(messengerCall()).toHaveBeenCalledWith(
      'PredictFundingService:cancelDeposit',
      'kalshi',
      PAY_DEPOSIT.operationId,
    );
    expect(getPayDepositSession(PAY_TRANSACTION_ID)?.plan).toBeUndefined();
    expect(messengerCall().mock.calls.map(([action]) => action)).not.toContain(
      'PredictFundingService:reportDepositTransfer',
    );
  });

  it('refuses submission and asks for a fresh address when the signature has expired', async () => {
    messengerCall()
      .mockResolvedValueOnce(PAY_DEPOSIT)
      .mockResolvedValueOnce(PAY_DEPOSIT)
      .mockResolvedValueOnce({
        ...PAY_DEPOSIT,
        status: 'cancelled',
        next: null,
      });
    jest.setSystemTime(Date.parse(PAY_DEPOSIT.planExpiresAt ?? '') + 1000);

    await expect(confirmPredictDepositSubmit(transaction)).rejects.toThrow(
      copy('pay_errors.address_expired'),
    );

    expect(messengerCall()).toHaveBeenCalledWith(
      'PredictFundingService:cancelDeposit',
      'kalshi',
      PAY_DEPOSIT.operationId,
    );
    expect(getPayDepositSession(PAY_TRANSACTION_ID)).toMatchObject({
      plan: undefined,
      reopenAmount: true,
    });
  });

  it('forgets the create key but only reads the same operation if its transfer is processing', async () => {
    messengerCall().mockResolvedValue({
      ...PAY_DEPOSIT,
      status: 'processing',
      next: { kind: 'wait', reason: 'processing_transfer' },
      actions: { cancellable: false, resumable: false },
    });

    await expect(confirmPredictDepositSubmit(transaction)).rejects.toThrow(
      expired(),
    );
    expect(
      getPayDepositSession(PAY_TRANSACTION_ID)?.clientOperation,
    ).toBeUndefined();

    messengerCall().mockClear();

    await expect(
      preparePredictDepositTransfer(transaction, '25.50'),
    ).rejects.toThrow(copy('pay_errors.in_progress'));

    expect(messengerCall()).toHaveBeenCalledTimes(1);
    expect(messengerCall()).toHaveBeenCalledWith(
      'PredictFundingService:getDeposit',
      'kalshi',
      PAY_DEPOSIT.operationId,
    );
  });

  it('blocks the submit, without writing, when the screen closes while reading the deposit', async () => {
    const read = deferred();
    messengerCall().mockImplementation(async () => read.promise);

    const submitted = confirmPredictDepositSubmit(transaction);
    clearPayDepositSessions();
    const writes = watchSessionWrites();
    read.resolve(PAY_DEPOSIT);

    await expect(submitted).resolves.toBe('block');
    expect(writes).not.toHaveBeenCalled();
  });

  it('does not touch a newer deposit prepared while reading', async () => {
    const read = deferred();
    messengerCall().mockReturnValue(read.promise);
    const newer = {
      ...PAY_DEPOSIT,
      operationId: 'newer-deposit' as PredictEntityId,
    };

    const submitted = confirmPredictDepositSubmit(transaction);
    updatePayDepositSession(PAY_TRANSACTION_ID, {
      deposit: newer,
      plan: undefined,
      clientOperation: { amount: '30.00' as PredictAmount, id: 'newer' },
    });
    const writes = watchSessionWrites();
    read.resolve(PAY_DEPOSIT);

    await expect(submitted).rejects.toThrow(expired());
    expect(writes).not.toHaveBeenCalled();
    expect(getPayDepositSession(PAY_TRANSACTION_ID)).toMatchObject({
      deposit: newer,
      plan: undefined,
      clientOperation: { id: 'newer' },
    });
  });

  it('keeps the session and throws the unavailable copy when the read fails', async () => {
    messengerCall().mockRejectedValue(
      PredictError.from(PredictErrorCode.NETWORK_ERROR),
    );
    const writes = watchSessionWrites();

    await expect(confirmPredictDepositSubmit(transaction)).rejects.toThrow(
      copy('unavailable_error'),
    );
    expect(writes).not.toHaveBeenCalled();
    expect(getPayDepositSession(PAY_TRANSACTION_ID)).toMatchObject({
      deposit: PAY_DEPOSIT,
      plan: expect.any(Object),
      clientOperation,
    });
  });

  it('throws the expired copy without reading or forgetting a deposit that has no plan', async () => {
    updatePayDepositSession(PAY_TRANSACTION_ID, { plan: undefined });
    const writes = watchSessionWrites();

    await expect(confirmPredictDepositSubmit(transaction)).rejects.toThrow(
      expired(),
    );
    expect(messengerCall()).not.toHaveBeenCalled();
    expect(writes).not.toHaveBeenCalled();
    expect(getPayDepositSession(PAY_TRANSACTION_ID)).toMatchObject({
      deposit: PAY_DEPOSIT,
      clientOperation,
    });
  });

  it('throws the expired copy without reading or writing while a Continue runs', async () => {
    const read = deferred();
    messengerCall().mockReturnValue(read.promise);
    const continued = preparePredictDepositTransfer(transaction, '25.50');
    const writes = watchSessionWrites();

    await expect(confirmPredictDepositSubmit(transaction)).rejects.toThrow(
      expired(),
    );
    expect(messengerCall()).toHaveBeenCalledTimes(1);
    expect(writes).not.toHaveBeenCalled();

    read.resolve(PAY_DEPOSIT);
    await expect(continued).resolves.toStrictEqual({ superseded: false });
  });

  it('leaves the session to a Continue that ran while it read the deposit', async () => {
    const read = deferred();
    messengerCall().mockReturnValue(read.promise);
    const writes = watchSessionWrites();

    const submitted = confirmPredictDepositSubmit(transaction);
    await expect(
      preparePredictDepositTransfer(transaction, '0.50'),
    ).rejects.toThrow(minimum());
    read.resolve({ ...PAY_DEPOSIT, status: 'processing' });

    await expect(submitted).rejects.toThrow(expired());
    expect(writes).not.toHaveBeenCalled();
    expect(getPayDepositSession(PAY_TRANSACTION_ID)).toMatchObject({
      plan: expect.any(Object),
      clientOperation,
    });
  });

  it('keeps the check in flight valid when Continue refuses a wrong-type transfer with the same ID', async () => {
    const read = deferred();
    messengerCall().mockReturnValue(read.promise);

    const submitted = confirmPredictDepositSubmit(transaction);
    await expect(
      preparePredictDepositTransfer(tokenTransfer, '25.50'),
    ).rejects.toThrow(copy('failed'));
    read.resolve(PAY_DEPOSIT);

    await expect(submitted).resolves.toBe('allow');
    expect(messengerCall()).toHaveBeenCalledTimes(1);
  });

  it('throws the expired copy when the plan is dropped while it reads the same deposit', async () => {
    const read = deferred();
    messengerCall().mockReturnValue(read.promise);

    const submitted = confirmPredictDepositSubmit(transaction);
    updatePayDepositSession(PAY_TRANSACTION_ID, { plan: undefined });
    const writes = watchSessionWrites();
    read.resolve(PAY_DEPOSIT);

    await expect(submitted).rejects.toThrow(expired());
    expect(writes).not.toHaveBeenCalled();
    expect(getPayDepositSession(PAY_TRANSACTION_ID)).toMatchObject({
      deposit: PAY_DEPOSIT,
      plan: undefined,
      clientOperation,
    });
  });

  it('keeps a plan replaced while it reads the deposit', async () => {
    const read = deferred();
    messengerCall().mockReturnValue(read.promise);
    const plan = getPayDepositSession(PAY_TRANSACTION_ID)?.plan;
    const replacement = {
      ...plan,
      planExpiresAt: '2026-11-13T12:20:00.000Z',
    } as typeof plan;

    const submitted = confirmPredictDepositSubmit(transaction);
    updatePayDepositSession(PAY_TRANSACTION_ID, { plan: replacement });
    const writes = watchSessionWrites();
    read.resolve({ ...PAY_DEPOSIT, status: 'processing' });

    await expect(submitted).rejects.toThrow(expired());
    expect(writes).not.toHaveBeenCalled();
    expect(getPayDepositSession(PAY_TRANSACTION_ID)?.plan).toBe(replacement);
  });

  it.each([
    [
      'call data',
      {
        txParams: { ...transaction.txParams, data: '0xa9059cbb00' as const },
      },
    ],
    ['request ID', { requestId: 'predict-deposit:other' }],
  ])(
    'throws the expired copy and keeps the plan when the transfer in the wallet has a different %s',
    async (_, change) => {
      messengerCall().mockResolvedValue(PAY_DEPOSIT);
      holdTransfers({ ...transaction, ...change });
      const writes = watchSessionWrites();

      await expect(confirmPredictDepositSubmit(transaction)).rejects.toThrow(
        expired(),
      );
      expect(writes).not.toHaveBeenCalled();
      expect(getPayDepositSession(PAY_TRANSACTION_ID)).toMatchObject({
        plan: expect.any(Object),
        clientOperation,
      });
    },
  );

  it.each([
    ['is no longer unapproved', [{ ...transaction, status: 'submitted' }]],
    ['is gone', []],
  ])(
    'blocks the submit, without writing, when the wallet transfer %s after the read',
    async (_, transfers) => {
      messengerCall().mockResolvedValue(PAY_DEPOSIT);
      holdTransfers(...(transfers as TransactionMeta[]));
      const writes = watchSessionWrites();

      await expect(confirmPredictDepositSubmit(transaction)).resolves.toBe(
        'block',
      );
      expect(writes).not.toHaveBeenCalled();
    },
  );

  it('blocks a second check while the first is in flight, then checks again', async () => {
    const read = deferred();
    messengerCall().mockReturnValue(read.promise);
    const writes = watchSessionWrites();

    const first = confirmPredictDepositSubmit(transaction);
    await expect(confirmPredictDepositSubmit(transaction)).resolves.toBe(
      'block',
    );
    expect(writes).not.toHaveBeenCalled();
    read.resolve(PAY_DEPOSIT);

    await expect(first).resolves.toBe('allow');
    expect(messengerCall()).toHaveBeenCalledTimes(1);
    messengerCall().mockResolvedValue(PAY_DEPOSIT);
    await expect(confirmPredictDepositSubmit(transaction)).resolves.toBe(
      'allow',
    );
    expect(messengerCall()).toHaveBeenCalledTimes(2);
  });

  it('answers not_predict_deposit, without reading, for a transfer no deposit owns', async () => {
    const writes = watchSessionWrites();

    await expect(
      confirmPredictDepositSubmit({
        ...tokenTransfer,
        id: 'other-transaction',
      }),
    ).resolves.toBe('not_predict_deposit');
    expect(messengerCall()).not.toHaveBeenCalled();
    expect(writes).not.toHaveBeenCalled();
  });

  it.each([
    [
      'a deposit transfer with no session',
      transaction,
      clearPayDepositSessions,
    ],
    ['a token transfer with a session', tokenTransfer, jest.fn()],
    [
      'a deposit transfer for a Venue with no MetaMask Pay config',
      transaction,
      (): void => {
        clearPayDepositSessions();
        addOtherVenueSession();
      },
    ],
  ])('blocks, without reading or writing, %s', async (_, tx, arrange) => {
    arrange();
    const writes = watchSessionWrites();

    await expect(confirmPredictDepositSubmit(tx)).resolves.toBe('block');
    expect(messengerCall()).not.toHaveBeenCalled();
    expect(writes).not.toHaveBeenCalled();
  });
});

describe('usePredictDepositConfirmation', () => {
  beforeEach(() => {
    jest.useFakeTimers({ now: PAY_DEPOSIT_NOW });
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('gives amount alerts the same unrounded session minimum as Continue', () => {
    addSession({
      amountPolicy: {
        minimumAmount: '2.125',
        amountCurrency: 'USD',
        amountDecimals: 3,
      },
    });
    const { result } = renderHookWithProvider(() => ({
      minimum: usePredictDepositMinimumUsd(transaction),
      unrelated: usePredictDepositMinimumUsd(tokenTransfer),
    }));

    expect(result.current).toStrictEqual({
      minimum: 2.125,
      unrelated: undefined,
    });
  });

  it.each([
    ['a transfer without a session', jest.fn(), transaction],
    ['a token transfer with a session', addSession, tokenTransfer],
    ['a Venue with no MetaMask Pay config', addOtherVenueSession, transaction],
  ])('answers that %s is no Predict deposit', (_, arrange, tx) => {
    arrange();

    const { result } = renderConfirmation(HD_WALLET, tx);

    expect(result.current).toStrictEqual({ isPredictDeposit: false });
  });

  it('blocks Add funds until Continue prepares a plan, and again two minutes before it expires', () => {
    addSession();
    const { result } = renderConfirmation();
    expect(result.current).toStrictEqual({
      isPredictDeposit: true,
      isAccountSupported: true,
      minimumAmountUsd: 1,
      depositToken: {
        chainId: '0x14a34',
        tokenAddress: '0x036CbD53842c5426634e7929541eC2318f3dCF7e',
        symbol: 'USDC',
        name: 'USD Coin',
        decimals: 6,
      },
      submit: 'not_ready',
      reopenAmount: false,
    });

    act(() => preparePayDepositTestPlan());
    expect(result.current).toMatchObject({ submit: 'ready' });

    act(() => {
      jest.advanceTimersByTime(13 * 60_000 + 1);
    });
    expect(result.current).toMatchObject({ submit: 'expiring' });
  });

  it('distinguishes an offer rejected by Add funds from a deposit that has not run Continue', async () => {
    addSession();
    preparePayDepositTestPlan();
    const { result } = renderConfirmation();
    expect(result.current).toMatchObject({ submit: 'ready' });

    messengerCall().mockResolvedValue({ ...PAY_DEPOSIT, status: 'processing' });
    await act(async () => {
      await expect(confirmPredictDepositSubmit(transaction)).rejects.toThrow(
        expired(),
      );
    });

    expect(result.current).toMatchObject({ submit: 'invalidated' });

    messengerCall().mockClear();
    messengerCall().mockResolvedValue(PAY_DEPOSIT);
    await act(async () => {
      await preparePredictDepositTransfer(transaction, '25.50');
    });

    expect(getPayDepositSession(PAY_TRANSACTION_ID)?.planInvalidated).toBe(
      false,
    );
    expect(messengerCall()).toHaveBeenCalledTimes(1);
    expect(messengerCall()).toHaveBeenCalledWith(
      'PredictFundingService:getDeposit',
      'kalshi',
      PAY_DEPOSIT.operationId,
    );
    expect(result.current).toMatchObject({ submit: 'ready' });
  });

  it('sees a plan expire when a render happens after the cutoff', () => {
    addSession();
    act(() => preparePayDepositTestPlan());
    const { result } = renderConfirmation();
    expect(result.current).toMatchObject({ submit: 'ready' });

    jest.setSystemTime(PAY_DEPOSIT_NOW + 13 * 60_000 + 1);
    act(() => {
      updatePayDepositSession(PAY_TRANSACTION_ID, {});
    });

    expect(result.current).toMatchObject({ submit: 'expiring' });
  });

  it.each([-180_000, 180_000])(
    'expires an open confirmation at the server cutoff with %i ms of clock skew',
    (skew) => {
      jest.setSystemTime(PAY_DEPOSIT_NOW + skew);
      addSession();
      preparePayDepositTestPlan();
      updatePayDepositSession(PAY_TRANSACTION_ID, {
        deposit: {
          ...PAY_DEPOSIT,
          actions: { cancellable: true, resumable: true },
          serverTime: PAY_DEPOSIT.createdAt,
          receivedAt: Date.now(),
        },
      });
      const { result } = renderConfirmation();

      act(() => jest.advanceTimersByTime(13 * 60_000 - 1));
      expect(result.current).toMatchObject({ submit: 'ready' });
      act(() => jest.advanceTimersByTime(2));
      expect(result.current).toMatchObject({ submit: 'expiring' });
    },
  );

  it('schedules the rest of the wait when the timer fires before the cutoff', () => {
    addSession();
    act(() => preparePayDepositTestPlan());
    const { result } = renderConfirmation();
    jest.setSystemTime(PAY_DEPOSIT_NOW - 60_000);

    act(() => {
      jest.advanceTimersByTime(13 * 60_000 + 1);
    });
    expect(result.current).toMatchObject({ submit: 'ready' });

    act(() => {
      jest.advanceTimersByTime(60_000);
    });
    expect(result.current).toMatchObject({ submit: 'expiring' });
  });

  it('sees a plan that expired in the background when the app becomes active', () => {
    let onChange: ((state: AppStateStatus) => void) | undefined;
    const remove = jest.fn();
    jest
      .spyOn(AppState, 'addEventListener')
      .mockImplementation((_type, listener) => {
        onChange = listener;
        return { remove };
      });
    addSession();
    act(() => preparePayDepositTestPlan());
    const { result, unmount } = renderConfirmation();
    jest.setSystemTime(PAY_DEPOSIT_NOW + 13 * 60_000 + 1);

    act(() => onChange?.('background'));
    expect(result.current).toMatchObject({ submit: 'ready' });
    act(() => onChange?.('active'));
    expect(result.current).toMatchObject({ submit: 'expiring' });

    unmount();
    expect(remove).toHaveBeenCalled();
    jest.restoreAllMocks();
  });

  it('re-renders when the cutoff passes between a ready render and its effect', () => {
    addSession();
    act(() => preparePayDepositTestPlan());
    const cutoff = PAY_DEPOSIT_NOW + 13 * 60_000;
    let reads = 0;
    jest
      .spyOn(Date, 'now')
      .mockImplementation(() => (reads++ === 0 ? cutoff - 1 : cutoff + 1));

    const { result } = renderConfirmation();

    expect(result.current).toMatchObject({ submit: 'expiring' });
    jest.restoreAllMocks();
  });

  it('waits at most the longest timer delay for a far cutoff', () => {
    const setTimeoutSpy = jest.spyOn(global, 'setTimeout');
    addSession();
    act(() => preparePayDepositTestPlan());
    const plan = getPayDepositSession(PAY_TRANSACTION_ID)?.plan;
    if (!plan) {
      throw new Error('Continue did not prepare a plan');
    }
    act(() => {
      updatePayDepositSession(PAY_TRANSACTION_ID, {
        plan: {
          ...plan,
          planExpiresAt: '2100-01-01T00:00:00.000Z' as PredictTimestamp,
        },
      });
    });

    const { result } = renderConfirmation();
    act(() => {
      jest.advanceTimersByTime(60_000);
    });

    expect(setTimeoutSpy).toHaveBeenCalledWith(
      expect.any(Function),
      2 ** 31 - 1,
    );
    expect(result.current).toMatchObject({ submit: 'ready' });
    jest.restoreAllMocks();
  });

  it('schedules nothing for a transfer that is no Venue transfer', () => {
    const addEventListener = jest.spyOn(AppState, 'addEventListener');
    addSession();
    act(() => preparePayDepositTestPlan());

    renderConfirmation(HD_WALLET, tokenTransfer);

    expect(addEventListener).not.toHaveBeenCalled();
    jest.restoreAllMocks();
  });

  it('treats a plan with an invalid expiry as expiring', () => {
    addSession();
    act(() => preparePayDepositTestPlan());
    const plan = getPayDepositSession(PAY_TRANSACTION_ID)?.plan;
    if (!plan) {
      throw new Error('Continue did not prepare a plan');
    }
    act(() => {
      updatePayDepositSession(PAY_TRANSACTION_ID, {
        plan: { ...plan, planExpiresAt: 'not-a-date' as PredictTimestamp },
      });
    });

    const { result } = renderConfirmation();

    expect(result.current).toMatchObject({ submit: 'expiring' });
  });

  it('marks a Funding Wallet whose signing requires MFA as unsupported', () => {
    addSession();

    const { result } = renderConfirmation(MFA_WALLET);

    expect(result.current).toMatchObject({ isAccountSupported: false });
  });
});

describe('usePredictDepositMinimumUsd', () => {
  it('reads the minimum only for a tracked deposit without listening for plan expiry', () => {
    const addEventListener = jest.spyOn(AppState, 'addEventListener');
    addSession();
    preparePayDepositTestPlan();

    const { result } = renderHookWithProvider(() => ({
      deposit: usePredictDepositMinimumUsd(transaction),
      otherTransfer: usePredictDepositMinimumUsd(tokenTransfer),
    }));

    expect(result.current).toEqual({ deposit: 1, otherTransfer: undefined });
    expect(addEventListener).not.toHaveBeenCalled();
    addEventListener.mockRestore();
  });
});
