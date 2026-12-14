import Logger from '../../../../../util/Logger';
import {
  BASE_DEPOSIT_NETWORK,
  BASE_SEPOLIA_DEPOSIT_NETWORK,
} from '../../config/depositEnvironment';
import type {
  PredictAmount,
  PredictDepositOperation,
  PredictEntityId,
  PredictHex,
  PredictTimestamp,
} from '../../types';
import {
  DEPOSIT_PLAN_MIN_REMAINING_MS,
  checkDepositPlan as checkPlan,
  isDepositPlanPastCutoff,
  type DepositPlanExpectation,
} from './checkDepositPlan';
import {
  depositTestVerification,
  signTestDeposit,
} from './depositSignature.testUtils';

jest.mock('../../../../../util/Logger', () => ({
  error: jest.fn(),
  log: jest.fn(),
}));

const NOW = Date.parse('2026-11-13T12:00:00.000Z');
const DEPOSIT_ADDRESS: PredictHex =
  '0x3b0b371ae3cb08f272b87319684f6518b3b313a0';
const OWN_ACCOUNT: PredictHex = '0x1111111111111111111111111111111111111111';
const USDC = BASE_DEPOSIT_NETWORK.usdc.address;

interface PlanFields {
  chainId: number;
  tokenContract: PredictHex;
  amount: string;
  depositAddress: PredictHex;
  planExpiresAt: string;
}

const PLAN: PlanFields = {
  chainId: 8453,
  tokenContract: USDC,
  amount: '25.50',
  depositAddress: DEPOSIT_ADDRESS,
  planExpiresAt: '2026-11-13T12:15:00.000Z',
};

const deposit = (
  overrides: Partial<PlanFields> = {},
): PredictDepositOperation => {
  const plan = { ...PLAN, ...overrides };
  return signTestDeposit({
    operationId: '019a7c3e-5c1a-7d2e-9a40-3f1c2b0d4e5f' as PredictEntityId,
    status: 'awaiting_transfer',
    amount: plan.amount as PredictAmount,
    chainId: plan.chainId,
    tokenContract: plan.tokenContract,
    depositAddress: plan.depositAddress,
    planExpiresAt: plan.planExpiresAt as PredictTimestamp,
    txHash: null,
    createdAt: '2026-11-13T12:00:00.000Z' as PredictTimestamp,
    next: {
      kind: 'wallet_transfer',
      chainId: plan.chainId,
      tokenContract: plan.tokenContract,
      amount: plan.amount as PredictAmount,
      depositAddress: plan.depositAddress,
      planExpiresAt: plan.planExpiresAt as PredictTimestamp,
    },
  });
};

const expected = (
  overrides: Partial<DepositPlanExpectation> = {},
): DepositPlanExpectation => ({
  amount: '25.50' as PredictAmount,
  network: BASE_DEPOSIT_NETWORK,
  walletAddresses: [OWN_ACCOUNT],
  ...overrides,
});

describe('isDepositPlanPastCutoff', () => {
  const cutoff = Date.parse(PLAN.planExpiresAt) - DEPOSIT_PLAN_MIN_REMAINING_MS;

  it('uses the server clock anchored on receipt at the two-minute boundary', () => {
    const operation = {
      ...deposit(),
      actions: { cancellable: true, resumable: true },
      serverTime: new Date(NOW).toISOString() as PredictTimestamp,
      receivedAt: NOW + 10_000,
    };

    expect(isDepositPlanPastCutoff(operation, expected(), cutoff + 9_999)).toBe(
      false,
    );
    expect(
      isDepositPlanPastCutoff(operation, expected(), cutoff + 10_000),
    ).toBe(true);
  });

  it.each([
    ['another amount', { amount: '25.51' }],
    ['another chain', { chainId: 1 }],
    ['another token', { tokenContract: OWN_ACCOUNT }],
    ['an invalid address', { depositAddress: '0x1' as const }],
    [
      'the zero address',
      { depositAddress: '0x0000000000000000000000000000000000000000' as const },
    ],
    ['the token contract', { depositAddress: USDC }],
    ["the user's wallet", { depositAddress: OWN_ACCOUNT }],
  ] as const)(
    'does not classify %s as an expiry-only refusal',
    (_label, overrides) => {
      expect(
        isDepositPlanPastCutoff(deposit(overrides), expected(), cutoff),
      ).toBe(false);
    },
  );

  it('does not classify a non-resumable plan as an expiry-only refusal', () => {
    const operation = {
      ...deposit(),
      actions: { cancellable: true, resumable: false },
    };

    expect(isDepositPlanPastCutoff(operation, expected(), cutoff)).toBe(false);
  });
});
const checkDepositPlan = async (
  operation: PredictDepositOperation,
  expectation: DepositPlanExpectation,
) =>
  checkPlan(operation, expectation, {
    ...depositTestVerification,
    now: () => NOW,
  });

describe('checkDepositPlan', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('accepts a plan that matches on every field and answers it', async () => {
    expect(await checkDepositPlan(deposit(), expected())).toStrictEqual({
      ok: true,
      plan: {
        chainId: 8453,
        tokenContract: USDC,
        amount: '25.50',
        depositAddress: DEPOSIT_ADDRESS,
        planExpiresAt: '2026-11-13T12:15:00.000Z',
      },
    });
  });

  it('selects the signing keys after the profile read completes', async () => {
    let keySet = depositTestVerification.getSigningKeySet();
    const getExpectedSubject = async () => {
      await Promise.resolve();
      keySet = { status: 'unverified', reason: 'no-usable-keys' };
      return depositTestVerification.getExpectedSubject();
    };

    const result = await checkPlan(deposit(), expected(), {
      getExpectedSubject,
      getSigningKeySet: () => keySet,
      now: () => NOW,
    });

    expect(result).toStrictEqual({
      ok: false,
      reason: 'signature_unverified',
      signatureReason: 'no-usable-keys',
    });
  });

  it.each(['flags-not-loaded', 'venue-disabled'] as const)(
    'refuses the plan without alerting when the key set is %s',
    async (reason) => {
      const operation = deposit();

      const result = await checkPlan(operation, expected(), {
        ...depositTestVerification,
        getSigningKeySet: () => ({ status: 'unverified', reason }),
        now: () => NOW,
      });

      expect(result).toStrictEqual({
        ok: false,
        reason: 'signature_unverified',
        signatureReason: reason,
      });
      expect(Logger.log).toHaveBeenCalledWith(expect.any(String), {
        operationId: operation.operationId,
        reason,
      });
      expect(Logger.error).not.toHaveBeenCalled();
    },
  );

  it('refuses a signed plan without alerting when MetaMask Auth cannot read the profile', async () => {
    const operation = deposit();

    const result = await checkPlan(operation, expected(), {
      ...depositTestVerification,
      getExpectedSubject: async () => {
        throw new Error('Session unavailable');
      },
      now: () => NOW,
    });

    expect(result).toStrictEqual({
      ok: false,
      reason: 'signature_unverified',
      signatureReason: 'missing-expected-subject',
    });
    expect(Logger.log).toHaveBeenCalledWith(expect.any(String), {
      operationId: operation.operationId,
      errorType: 'Error',
    });
    expect(Logger.log).toHaveBeenCalledWith(expect.any(String), {
      operationId: operation.operationId,
      reason: 'missing-expected-subject',
    });
    expect(Logger.error).not.toHaveBeenCalled();
  });

  it('alerts when the signed subject does not match the active profile', async () => {
    const operation = deposit();

    const result = await checkPlan(operation, expected(), {
      ...depositTestVerification,
      getExpectedSubject: async () => 'different-test-profile',
      now: () => NOW,
    });

    expect(result).toStrictEqual({
      ok: false,
      reason: 'signature_unverified',
      signatureReason: 'user-mismatch',
    });
    expect(Logger.error).toHaveBeenCalledWith(expect.any(Error), {
      tags: { feature: 'predict', venue: 'kalshi', reason: 'user-mismatch' },
      extras: { operationId: operation.operationId },
    });
  });

  describe('no plan', () => {
    it.each([
      ['wait', { kind: 'wait' }],
      ['done', { kind: 'done' }],
      ['review', { kind: 'review', supportReference: 'abc' }],
      ['nothing', null],
    ] as const)(
      'refuses a deposit whose next step is %s',
      async (_label, next) => {
        expect(
          await checkDepositPlan({ ...deposit(), next }, expected()),
        ).toStrictEqual({ ok: false, reason: 'no_plan' });
      },
    );
  });

  describe('amount', () => {
    it('accepts the typed amount written with fewer decimals', async () => {
      expect(
        (
          await checkDepositPlan(
            deposit({ amount: '25.5' }),
            expected({ amount: '25.50' as PredictAmount }),
          )
        ).ok,
      ).toBe(true);
    });

    it.each(['25.49', '25.51', '255.0', '2.55', '25.501', ''])(
      'refuses a plan amount of %p for a typed $25.50',
      async (amount) => {
        expect(
          await checkDepositPlan(deposit({ amount }), expected()),
        ).toStrictEqual({ ok: false, reason: 'amount' });
      },
    );
  });

  describe('chain', () => {
    it.each([84532, 1, 137, 0])(
      'refuses chain %s when the build expects Base',
      async (chainId) => {
        expect(
          await checkDepositPlan(deposit({ chainId }), expected()),
        ).toStrictEqual({ ok: false, reason: 'chain' });
      },
    );

    it('accepts Base Sepolia when the build expects it', async () => {
      expect(
        (
          await checkDepositPlan(
            deposit({
              chainId: 84532,
              tokenContract: BASE_SEPOLIA_DEPOSIT_NETWORK.usdc.address,
            }),
            expected({ network: BASE_SEPOLIA_DEPOSIT_NETWORK }),
          )
        ).ok,
      ).toBe(true);
    });

    it('refuses Base mainnet when the build expects Base Sepolia', async () => {
      expect(
        await checkDepositPlan(
          deposit(),
          expected({ network: BASE_SEPOLIA_DEPOSIT_NETWORK }),
        ),
      ).toStrictEqual({ ok: false, reason: 'chain' });
    });
  });

  describe('token', () => {
    it('accepts the known USDC in any case', async () => {
      expect(
        (
          await checkDepositPlan(
            deposit({ tokenContract: USDC.toLowerCase() as PredictHex }),
            expected(),
          )
        ).ok,
      ).toBe(true);
    });

    it.each([
      ['Base Sepolia USDC on Base', BASE_SEPOLIA_DEPOSIT_NETWORK.usdc.address],
      ['another token', '0x50c5725949a6f0c72e6c4a641f24049a917db0cb'],
      ['the deposit address', DEPOSIT_ADDRESS],
    ] as const)('refuses %s', async (_label, tokenContract) => {
      expect(
        await checkDepositPlan(deposit({ tokenContract }), expected()),
      ).toStrictEqual({ ok: false, reason: 'token' });
    });
  });

  describe('address', () => {
    it('accepts a correctly checksummed address', async () => {
      expect(
        (
          await checkDepositPlan(
            deposit({
              depositAddress: '0x3b0b371ae3cB08F272b87319684f6518b3b313a0',
            }),
            expected(),
          )
        ).ok,
      ).toBe(true);
    });

    it.each([
      ['too short', '0x3b0b371ae3cb08f272b87319684f6518b3b313'],
      ['too long', `${DEPOSIT_ADDRESS}00`],
      ['not hex', '0x3b0b371ae3cb08f272b87319684f6518b3b313zz'],
      ['badly checksummed', '0x3B0B371ae3cb08f272b87319684f6518b3b313a0'],
    ] as const)(
      'refuses an address that is %s',
      async (_label, depositAddress) => {
        expect(
          await checkDepositPlan(
            deposit({ depositAddress: depositAddress as PredictHex }),
            expected(),
          ),
        ).toStrictEqual({ ok: false, reason: 'address' });
      },
    );
  });

  describe('expiry', () => {
    const expiringIn = (ms: number) => new Date(NOW + ms).toISOString();

    it('does not let the API rewind the clock to revive an expired signature', async () => {
      const operation = {
        ...deposit({ planExpiresAt: expiringIn(-1000) }),
        actions: { cancellable: true, resumable: true },
        serverTime: expiringIn(-300_000) as PredictTimestamp,
        receivedAt: NOW,
      };
      expect(await checkDepositPlan(operation, expected())).toMatchObject({
        ok: false,
        reason: 'signature_unverified',
        signatureReason: 'expired',
      });
    });

    it.each([-180_000, 60_000])(
      'advances server time with device clock skew of %i ms',
      async (skew) => {
        const operation = {
          ...deposit({ planExpiresAt: expiringIn(180_000) }),
          actions: { cancellable: true, resumable: true },
          serverTime: expiringIn(0) as PredictTimestamp,
          receivedAt: NOW + skew,
        };

        expect(
          (
            await checkPlan(operation, expected(), {
              ...depositTestVerification,
              now: () => NOW + skew + 59_999,
            })
          ).ok,
        ).toBe(true);
        expect(
          await checkPlan(operation, expected(), {
            ...depositTestVerification,
            now: () => NOW + skew + 60_000,
          }),
        ).toEqual({ ok: false, reason: 'expiry' });
      },
    );

    it('accepts a plan with just over two minutes left', async () => {
      expect(
        (
          await checkDepositPlan(
            deposit({
              planExpiresAt: expiringIn(DEPOSIT_PLAN_MIN_REMAINING_MS + 1000),
            }),
            expected(),
          )
        ).ok,
      ).toBe(true);
    });

    it.each([
      ['exactly two minutes left', DEPOSIT_PLAN_MIN_REMAINING_MS],
      ['one minute left', 60_000],
    ])('refuses a plan with %s', async (_label, remaining) => {
      expect(
        await checkDepositPlan(
          deposit({ planExpiresAt: expiringIn(remaining) }),
          expected(),
        ),
      ).toStrictEqual({ ok: false, reason: 'expiry' });
    });

    it('distinguishes an expired signed address from a plan with too little time left', async () => {
      const check = await checkDepositPlan(
        deposit({ planExpiresAt: expiringIn(-1000) }),
        expected(),
      );

      expect(check).toStrictEqual({
        ok: false,
        reason: 'signature_unverified',
        signatureReason: 'expired',
      });
    });

    it('alerts for a malformed deadline on an otherwise signed plan', async () => {
      const operation = deposit();
      if (operation.next?.kind !== 'wallet_transfer')
        throw new Error('Expected transfer');
      const next = {
        ...operation.next,
        planExpiresAt: 'soon' as PredictTimestamp,
      };
      expect(
        await checkDepositPlan({ ...operation, next }, expected()),
      ).toStrictEqual({
        ok: false,
        reason: 'signature_unverified',
        signatureReason: 'invalid-plan-expiry',
      });
      expect(Logger.error).toHaveBeenCalledWith(
        expect.any(Error),
        expect.objectContaining({
          tags: expect.objectContaining({ reason: 'invalid-plan-expiry' }),
        }),
      );
    });
  });

  describe('recipient', () => {
    it('refuses the zero address', async () => {
      expect(
        await checkDepositPlan(
          deposit({
            depositAddress: '0x0000000000000000000000000000000000000000',
          }),
          expected(),
        ),
      ).toStrictEqual({ ok: false, reason: 'recipient_zero' });
    });

    it('refuses the USDC contract itself', async () => {
      expect(
        await checkDepositPlan(deposit({ depositAddress: USDC }), expected()),
      ).toStrictEqual({ ok: false, reason: 'recipient_token' });
    });

    it('refuses an account in the user wallet, in any case', async () => {
      expect(
        await checkDepositPlan(
          deposit({ depositAddress: OWN_ACCOUNT }),
          expected({ walletAddresses: [OWN_ACCOUNT.toUpperCase()] }),
        ),
      ).toStrictEqual({ ok: false, reason: 'recipient_own_account' });
    });
  });

  it('reads the Funding Plan step, not the deposit fields beside it', async () => {
    const planFor99 = deposit({ amount: '99.00' });

    expect(
      await checkDepositPlan(
        { ...planFor99, amount: '25.50' as PredictAmount },
        expected(),
      ),
    ).toStrictEqual({ ok: false, reason: 'amount' });
  });
});
