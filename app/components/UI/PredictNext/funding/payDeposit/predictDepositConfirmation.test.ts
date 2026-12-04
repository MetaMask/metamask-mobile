import { act } from '@testing-library/react-native';
import {
  TransactionStatus,
  TransactionType,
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
import { DEFAULT_DEPOSIT_SENDER as FROM } from '../deposit/testUtils';
import {
  clearPayDepositSessions,
  getPayDepositSession,
  updatePayDepositSession,
} from './payDepositSessions';
import {
  confirmPredictDepositSubmit,
  isPredictDepositTransaction,
  preparePredictDepositTransfer,
  usePredictDepositConfirmation,
} from './predictDepositConfirmation';
import {
  addPayDepositTestSession as addSession,
  makePayDepositTx,
  PAY_DEPOSIT,
  PAY_DEPOSIT_NOW,
  PAY_TRANSACTION_ID,
  preparePayDepositTestPlan,
} from './payDeposit.testUtils';

jest.mock('../../../../../core/Engine', () => ({
  context: {},
  controllerMessenger: { call: jest.fn() },
}));
jest.mock('../../../../../core/redux', () => ({
  store: { getState: jest.fn() },
}));
jest.mock('../../../../../selectors/accountsController', () => ({
  ...jest.requireActual('../../../../../selectors/accountsController'),
  selectInternalAccounts: () => [],
}));

const transaction = makePayDepositTx({ status: TransactionStatus.unapproved });
const tokenTransfer = {
  ...transaction,
  type: TransactionType.tokenMethodTransfer,
};
const walletState = (type: string) =>
  ({
    engine: {
      backgroundState: {
        KeyringController: { keyrings: [{ type, accounts: [FROM] }] },
      },
    },
  }) as unknown as RootState;
const HD_WALLET = walletState(ExtendedKeyringTypes.hd);
const MFA_WALLET = walletState(ExtendedKeyringTypes.mpcMoney);
const addOtherVenueSession = () =>
  addSession({ venueId: 'polymarket' as PredictVenueId });
const copy = (key: string) => strings(`predict_next.deposit.${key}`);
const messengerCall = () => jest.mocked(Engine.controllerMessenger.call);
const deferred = () => {
  let resolve!: (value: unknown) => void;
  const promise = new Promise<unknown>((res) => {
    resolve = res;
  });
  return { promise, resolve };
};

const renderConfirmation = (state = HD_WALLET, tx = transaction) =>
  renderHookWithProvider(() => usePredictDepositConfirmation(tx), { state });

beforeEach(() => {
  jest.clearAllMocks();
  clearPayDepositSessions();
  jest.mocked(ReduxService.store.getState).mockReturnValue(HD_WALLET);
});

it.each([
  ['true for a transfer the launcher tracks', addSession, transaction, true],
  ['false for one it does not track', jest.fn(), transaction, false],
  [
    'false for a type its Venue does not name',
    addSession,
    tokenTransfer,
    false,
  ],
  [
    'false for a Venue with no MetaMask Pay config',
    addOtherVenueSession,
    transaction,
    false,
  ],
])('isPredictDepositTransaction answers %s', (_, arrange, tx, expected) => {
  arrange();

  expect(isPredictDepositTransaction(tx)).toBe(expected);
});

describe('preparePredictDepositTransfer', () => {
  it.each([
    [
      'pay_errors.account_unsupported',
      '25.50',
      () =>
        jest.mocked(ReduxService.store.getState).mockReturnValue(MFA_WALLET),
    ],
    ['pay_errors.minimum', '0.50', jest.fn()],
    [
      'pay_errors.in_progress',
      '25.50',
      () =>
        messengerCall().mockRejectedValue(
          PredictError.from(PredictErrorCode.DEPOSIT_IN_PROGRESS),
        ),
    ],
    ['failed', '25.50', clearPayDepositSessions],
  ])('throws the %s copy', async (key, amount, arrange) => {
    addSession();
    arrange();

    await expect(
      preparePredictDepositTransfer(transaction, amount),
    ).rejects.toThrow(copy(key));
  });

  it('resolves quietly when a later Continue replaces it', async () => {
    addSession();
    messengerCall().mockRejectedValue(
      PredictError.from(PredictErrorCode.DEPOSIT_IN_PROGRESS),
    );

    const replaced = preparePredictDepositTransfer(transaction, '25.50');
    const latest = preparePredictDepositTransfer(transaction, '30');

    await expect(replaced).resolves.toBeUndefined();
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
  beforeEach(() => {
    jest.useFakeTimers({ now: PAY_DEPOSIT_NOW });
    addSession();
    preparePayDepositTestPlan();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('answers true after reading that the venue still awaits the transfer', async () => {
    messengerCall().mockResolvedValue(PAY_DEPOSIT);

    await expect(confirmPredictDepositSubmit(transaction)).resolves.toBe(true);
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

      await expect(
        confirmPredictDepositSubmit({ ...transaction, ...tx }),
      ).rejects.toThrow(copy('pay_errors.offer_expired'));
      expect(getPayDepositSession(PAY_TRANSACTION_ID)).toMatchObject({
        deposit: PAY_DEPOSIT,
        plan: undefined,
      });
    },
  );

  it('keeps the plan it read, with its updated expiry', async () => {
    const planExpiresAt = '2026-11-13T12:30:00.000Z';
    messengerCall().mockResolvedValue({
      ...PAY_DEPOSIT,
      planExpiresAt,
      next: { ...PAY_DEPOSIT.next, planExpiresAt },
    });

    await expect(confirmPredictDepositSubmit(transaction)).resolves.toBe(true);
    expect(getPayDepositSession(PAY_TRANSACTION_ID)?.plan?.planExpiresAt).toBe(
      planExpiresAt,
    );
  });

  it('forgets the client operation so the next Continue cancels the dead deposit', async () => {
    updatePayDepositSession(PAY_TRANSACTION_ID, {
      clientOperation: { amount: '25.50' as PredictAmount, id: 'old' },
    });
    messengerCall().mockResolvedValue({ ...PAY_DEPOSIT, status: 'processing' });

    await expect(confirmPredictDepositSubmit(transaction)).rejects.toThrow(
      copy('pay_errors.offer_expired'),
    );
    expect(
      getPayDepositSession(PAY_TRANSACTION_ID)?.clientOperation,
    ).toBeUndefined();

    messengerCall().mockReset();
    messengerCall()
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(
        PredictError.from(PredictErrorCode.DEPOSIT_IN_PROGRESS),
      );

    await expect(
      preparePredictDepositTransfer(transaction, '25.50'),
    ).rejects.toThrow(copy('pay_errors.in_progress'));

    expect(messengerCall()).toHaveBeenNthCalledWith(
      1,
      'PredictFundingService:cancelDeposit',
      'kalshi',
      PAY_DEPOSIT.operationId,
    );
    const prepareCall = messengerCall().mock.calls[1] as [
      string,
      string,
      { amount: string; clientOperationId: string },
    ];
    expect(prepareCall[0]).toBe('PredictFundingService:prepareDeposit');
    expect(prepareCall[2].amount).toBe('25.50');
    expect(prepareCall[2].clientOperationId).not.toBe('old');
  });

  it('answers false when the screen closes while reading the deposit', async () => {
    const read = deferred();
    messengerCall().mockReturnValue(read.promise);

    const submitted = confirmPredictDepositSubmit(transaction);
    clearPayDepositSessions();
    read.resolve(PAY_DEPOSIT);

    await expect(submitted).resolves.toBe(false);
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
    read.resolve(PAY_DEPOSIT);

    await expect(submitted).rejects.toThrow(copy('pay_errors.offer_expired'));
    expect(getPayDepositSession(PAY_TRANSACTION_ID)).toMatchObject({
      deposit: newer,
      plan: undefined,
      clientOperation: { id: 'newer' },
    });
  });

  it('keeps the plan and throws the unavailable copy when the read fails', async () => {
    messengerCall().mockRejectedValue(
      PredictError.from(PredictErrorCode.NETWORK_ERROR),
    );

    await expect(confirmPredictDepositSubmit(transaction)).rejects.toThrow(
      copy('unavailable_error'),
    );
    expect(getPayDepositSession(PAY_TRANSACTION_ID)?.plan).toBeDefined();
  });

  it('answers false without reading for a transfer that is no Predict deposit', async () => {
    await expect(confirmPredictDepositSubmit(tokenTransfer)).resolves.toBe(
      false,
    );
    expect(messengerCall()).not.toHaveBeenCalled();
  });
});

describe('usePredictDepositConfirmation', () => {
  beforeEach(() => {
    jest.useFakeTimers({ now: PAY_DEPOSIT_NOW });
  });

  afterEach(() => {
    jest.useRealTimers();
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
        decimals: 6,
      },
      submit: 'not_ready',
    });

    act(() => preparePayDepositTestPlan());
    expect(result.current).toMatchObject({ submit: 'ready' });

    act(() => {
      jest.advanceTimersByTime(13 * 60_000 + 1);
    });
    expect(result.current).toMatchObject({ submit: 'expiring' });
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
