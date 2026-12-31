import { act, renderHook } from '@testing-library/react-hooks';
import { CHAIN_IDS } from '@metamask/transaction-controller';
import type { MoneyAccount } from '@metamask/money-account-controller';
import { selectPrimaryMoneyAccount } from '../../../../../selectors/moneyAccountController';
import {
  selectMoneyAccountVaultConfig,
  type MoneyAccountVaultConfig,
} from '../../../../../selectors/featureFlagController/moneyAccount';
import { getGasFeesSponsoredNetworkEnabled } from '../../../../../selectors/featureFlagController/gasFeesSponsored';
import Engine from '../../../../../core/Engine';
import type {
  ClaimInitiateDto,
  ClaimProofChallengeDto,
  InitiateClaimBody,
  InitiateClaimResult,
} from '../../../../../core/Engine/controllers/rewards-money-controller/types';
import {
  confirmationTimeoutMs,
  runEarningsClaim,
  submitClaimVoucher,
} from '../../../Rewards/utils/claimEarnings';
import {
  CARD_CASHBACK_CLAIM_STEP_TIMEOUT_MS,
  resetCardCashbackClaimLock,
  useCardCashbackClaim,
  type CardCashbackClaimResult,
} from './useCardCashbackClaim';

jest.mock('react-redux', () => ({
  useSelector: (selector: (state: unknown) => unknown) => selector({}),
}));

jest.mock('../../../../../selectors/moneyAccountController', () => ({
  selectPrimaryMoneyAccount: jest.fn(),
}));

jest.mock(
  '../../../../../selectors/featureFlagController/moneyAccount',
  () => ({
    selectMoneyAccountVaultConfig: jest.fn(),
  }),
);

jest.mock(
  '../../../../../selectors/featureFlagController/gasFeesSponsored',
  () => ({
    getGasFeesSponsoredNetworkEnabled: jest.fn(),
  }),
);

jest.mock('../../../../../core/Engine', () => ({
  context: {
    RewardsMoneyController: { initiateClaim: jest.fn() },
    KeyringController: {
      signPersonalMessage: jest.fn(),
      state: { keyrings: [] },
    },
  },
}));

jest.mock('../../../Rewards/utils/claimEarnings', () => {
  const actual = jest.requireActual('../../../Rewards/utils/claimEarnings');
  return {
    ...actual,
    runEarningsClaim: jest.fn(),
    submitClaimVoucher: jest.fn(),
  };
});

const moneyAccount = {
  address: '0x2222222222222222222222222222222222222222',
  options: { entropy: { type: 'mnemonic' } },
} as MoneyAccount;

const vaultConfig = {
  chainId: CHAIN_IDS.MONAD,
  boringVault: '0x4444444444444444444444444444444444444444',
  tellerAddress: '0x5555555555555555555555555555555555555555',
  accountantAddress: '0x6666666666666666666666666666666666666666',
  lensAddress: '0x7777777777777777777777777777777777777777',
} as MoneyAccountVaultConfig;

function setKeyrings(keyrings: { type: string; accounts: string[] }[]) {
  (
    Engine.context.KeyringController as unknown as {
      state: { keyrings: { type: string; accounts: string[] }[] };
    }
  ).state = { keyrings };
}

function givenAccount({
  vault = vaultConfig,
  sponsored = true,
}: {
  vault?: MoneyAccountVaultConfig;
  sponsored?: boolean;
} = {}) {
  jest.mocked(selectPrimaryMoneyAccount).mockReturnValue(moneyAccount);
  jest.mocked(selectMoneyAccountVaultConfig).mockReturnValue(vault);
  jest
    .mocked(getGasFeesSponsoredNetworkEnabled)
    .mockReturnValue(() => sponsored);
}

async function startedClaim() {
  givenAccount();
  setKeyrings([{ type: 'HD Key Tree', accounts: [moneyAccount.address] }]);
  let captured: Parameters<typeof runEarningsClaim>[0] | undefined;
  jest.mocked(runEarningsClaim).mockImplementation(async (input) => {
    captured = input;
    return [{ route: 'card-cashback', submitted: true, opened: true }];
  });
  const { result } = renderHook(() => useCardCashbackClaim());
  await act(async () => {
    await result.current.claim();
  });
  if (!captured) {
    throw new Error('claim did not start');
  }
  return captured;
}

describe('useCardCashbackClaim', () => {
  beforeEach(() => {
    resetCardCashbackClaimLock();
    jest.mocked(runEarningsClaim).mockReset();
    jest.mocked(submitClaimVoucher).mockReset();
    jest
      .mocked(Engine.context.RewardsMoneyController.initiateClaim)
      .mockReset();
    jest
      .mocked(Engine.context.KeyringController.signPersonalMessage)
      .mockReset();
    setKeyrings([{ type: 'HD Key Tree', accounts: [moneyAccount.address] }]);
  });

  it('does not offer a claim without a vault config', () => {
    jest.mocked(selectPrimaryMoneyAccount).mockReturnValue(moneyAccount);
    jest.mocked(selectMoneyAccountVaultConfig).mockReturnValue(undefined);
    jest.mocked(getGasFeesSponsoredNetworkEnabled).mockReturnValue(() => true);

    const { result } = renderHook(() => useCardCashbackClaim());

    expect(result.current.canClaim).toBe(false);
  });

  it('does not offer a claim when sponsorship is off', () => {
    givenAccount({ sponsored: false });

    const { result } = renderHook(() => useCardCashbackClaim());

    expect(result.current.canClaim).toBe(false);
  });

  it('starts one claim when pressed twice', async () => {
    givenAccount();
    let resolveClaim: (value: { submitted: boolean }[]) => void = () =>
      undefined;
    jest.mocked(runEarningsClaim).mockImplementation(
      async () =>
        new Promise((resolve) => {
          resolveClaim = resolve as typeof resolveClaim;
        }),
    );
    const { result } = renderHook(() => useCardCashbackClaim());
    let first: Promise<CardCashbackClaimResult> = Promise.resolve({
      status: 'skipped',
    });
    let second: Promise<CardCashbackClaimResult> = Promise.resolve({
      status: 'skipped',
    });

    act(() => {
      first = result.current.claim();
      second = result.current.claim();
    });

    expect(runEarningsClaim).toHaveBeenCalledTimes(1);
    await act(async () => {
      resolveClaim([{ submitted: true }]);
      await Promise.all([first, second]);
    });
    await expect(first).resolves.toEqual({ status: 'submitted' });
    await expect(second).resolves.toEqual({ status: 'skipped' });
  });

  it('lets another Money account claim while this one is still claiming', async () => {
    const otherAddress = '0x3333333333333333333333333333333333333333';
    givenAccount();
    let resolveClaim: (value: { submitted: boolean }[]) => void = () =>
      undefined;
    jest.mocked(runEarningsClaim).mockImplementation(
      async () =>
        new Promise((resolve) => {
          resolveClaim = resolve as typeof resolveClaim;
        }),
    );
    const first = renderHook(() => useCardCashbackClaim());
    let running: Promise<CardCashbackClaimResult> = Promise.resolve({
      status: 'skipped',
    });

    act(() => {
      running = first.result.current.claim();
    });

    expect(first.result.current.isClaiming).toBe(true);
    jest.mocked(selectPrimaryMoneyAccount).mockReturnValue({
      ...moneyAccount,
      address: otherAddress,
    });
    setKeyrings([{ type: 'HD Key Tree', accounts: [otherAddress] }]);
    jest
      .mocked(runEarningsClaim)
      .mockResolvedValue([
        { route: 'card-cashback', submitted: true, opened: true },
      ]);
    const second = renderHook(() => useCardCashbackClaim());
    let outcome: CardCashbackClaimResult | undefined;

    await act(async () => {
      outcome = await second.result.current.claim();
    });

    expect(outcome).toEqual({ status: 'submitted' });
    expect(runEarningsClaim).toHaveBeenCalledTimes(2);
    expect(runEarningsClaim).toHaveBeenLastCalledWith(
      expect.objectContaining({ moneyAccountAddress: otherAddress }),
    );
    expect(first.result.current.isClaiming).toBe(true);

    await act(async () => {
      resolveClaim([{ submitted: true }]);
      await running;
    });
  });

  it('releases the lock when a step before the voucher does not finish', async () => {
    jest.useFakeTimers();
    try {
      givenAccount();
      let captured: Parameters<typeof runEarningsClaim>[0] | undefined;
      jest.mocked(runEarningsClaim).mockImplementation(async (input) => {
        captured = input;
        return new Promise(() => undefined);
      });
      const { result } = renderHook(() => useCardCashbackClaim());
      let outcome: CardCashbackClaimResult | undefined;

      act(() => {
        result.current
          .claim()
          .then((value) => {
            outcome = value;
          })
          .catch(() => undefined);
      });

      expect(result.current.isClaiming).toBe(true);
      await act(async () => {
        await jest.advanceTimersByTimeAsync(
          CARD_CASHBACK_CLAIM_STEP_TIMEOUT_MS,
        );
      });

      expect(result.current.isClaiming).toBe(false);
      expect(outcome).toEqual({ status: 'failed', category: 'retry' });
      const voucher = {
        claim_id: 'claim-1',
        from: moneyAccount.address,
        to: moneyAccount.address,
        value: '1000000',
        valid_after: 0,
        valid_before: Math.floor(Date.now() / 1000) + 60,
        nonce: `0x${'11'.repeat(32)}`,
        signature: `0x${'22'.repeat(65)}`,
      };
      await expect(
        captured?.submitVoucher(voucher, moneyAccount.address),
      ).rejects.toThrow('CLAIM_ABANDONED');
      expect(submitClaimVoucher).not.toHaveBeenCalled();

      jest
        .mocked(runEarningsClaim)
        .mockResolvedValue([
          { route: 'card-cashback', submitted: true, opened: true },
        ]);
      await act(async () => {
        await result.current.claim();
      });
      expect(runEarningsClaim).toHaveBeenCalledTimes(2);
    } finally {
      jest.useRealTimers();
    }
  });

  it('keeps the lock until the voucher expires when submission does not finish', async () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-01-01T00:00:00.000Z'));
    try {
      givenAccount();
      const voucher = {
        claim_id: 'claim-1',
        from: moneyAccount.address,
        to: moneyAccount.address,
        value: '1000000',
        valid_after: 0,
        valid_before: Math.floor(Date.now() / 1000) + 60,
        nonce: `0x${'11'.repeat(32)}`,
        signature: `0x${'22'.repeat(65)}`,
      };
      jest
        .mocked(submitClaimVoucher)
        .mockImplementation(async () => new Promise(() => undefined));
      jest.mocked(runEarningsClaim).mockImplementation(async (input) => {
        await input.submitVoucher(voucher, moneyAccount.address);
        return [{ route: 'card-cashback', submitted: true, opened: true }];
      });
      const { result } = renderHook(() => useCardCashbackClaim());

      act(() => {
        result.current.claim().catch(() => undefined);
      });
      await act(async () => {
        await Promise.resolve();
      });

      expect(result.current.isClaiming).toBe(true);
      await act(async () => {
        await jest.advanceTimersByTimeAsync(
          CARD_CASHBACK_CLAIM_STEP_TIMEOUT_MS,
        );
      });
      expect(result.current.isClaiming).toBe(true);

      await act(async () => {
        await jest.advanceTimersByTimeAsync(confirmationTimeoutMs(voucher));
      });
      expect(result.current.isClaiming).toBe(false);
    } finally {
      jest.useRealTimers();
    }
  });

  it('gives each step its own time limit', async () => {
    jest.useFakeTimers();
    try {
      givenAccount();
      const delay = async (ms: number) =>
        new Promise<void>((resolve) => {
          setTimeout(resolve, ms);
        });
      jest
        .mocked(Engine.context.RewardsMoneyController.initiateClaim)
        .mockImplementation(async () => {
          await delay(6_000);
          return { kind: 'authorized', body: {} as never };
        });
      jest
        .mocked(Engine.context.KeyringController.signPersonalMessage)
        .mockImplementation(async () => {
          await delay(6_000);
          return '0xsig';
        });
      jest.mocked(runEarningsClaim).mockImplementation(async (input) => {
        await input.initiateClaim('card-cashback', {
          money_account_address: moneyAccount.address,
        });
        await input.signMessage('sign me', `eip155:${moneyAccount.address}`);
        return [{ route: 'card-cashback', submitted: true, opened: true }];
      });
      const { result } = renderHook(() => useCardCashbackClaim());
      let outcome: CardCashbackClaimResult | undefined;

      await act(async () => {
        const pending = result.current.claim();
        await jest.advanceTimersByTimeAsync(6_000);
        await jest.advanceTimersByTimeAsync(6_000);
        outcome = await pending;
      });

      expect(outcome).toEqual({ status: 'submitted' });
    } finally {
      jest.useRealTimers();
    }
  });

  it('keeps the lock until the balance has refreshed', async () => {
    givenAccount();
    let resolveRefresh: () => void = () => undefined;
    jest
      .mocked(runEarningsClaim)
      .mockResolvedValue([
        { route: 'card-cashback', submitted: true, opened: true },
      ]);
    const { result } = renderHook(() =>
      useCardCashbackClaim(
        async () =>
          new Promise<void>((resolve) => {
            resolveRefresh = resolve;
          }),
      ),
    );
    let pending: Promise<CardCashbackClaimResult> = Promise.resolve({
      status: 'skipped',
    });

    act(() => {
      pending = result.current.claim();
    });
    await act(async () => {
      await Promise.resolve();
    });

    expect(result.current.isClaiming).toBe(true);

    await act(async () => {
      resolveRefresh();
      await pending;
    });

    expect(result.current.isClaiming).toBe(false);
  });

  it('releases the lock when a voucher expiry cannot be read', async () => {
    givenAccount();
    const voucher = {
      claim_id: 'claim-1',
      from: moneyAccount.address,
      to: moneyAccount.address,
      value: '1000000',
      valid_after: 0,
      valid_before: Number.NaN,
      nonce: `0x${'11'.repeat(32)}`,
      signature: `0x${'22'.repeat(65)}`,
    };
    jest
      .mocked(submitClaimVoucher)
      .mockRejectedValue(new Error('submit failed'));
    jest.mocked(runEarningsClaim).mockImplementation(async (input) => {
      await input.submitVoucher(voucher, moneyAccount.address);
      return [{ route: 'card-cashback', submitted: true, opened: true }];
    });
    const { result } = renderHook(() => useCardCashbackClaim());
    let outcome: CardCashbackClaimResult | undefined;

    await act(async () => {
      outcome = await result.current.claim();
    });

    expect(outcome).toEqual({ status: 'failed', category: 'retry' });
    expect(result.current.isClaiming).toBe(false);
  });

  it('does not start another claim after the screen is opened again', async () => {
    givenAccount();
    let resolveClaim: (value: { submitted: boolean }[]) => void = () =>
      undefined;
    jest.mocked(runEarningsClaim).mockImplementation(
      async () =>
        new Promise((resolve) => {
          resolveClaim = resolve as typeof resolveClaim;
        }),
    );
    const first = renderHook(() => useCardCashbackClaim());
    let running: Promise<CardCashbackClaimResult> = Promise.resolve({
      status: 'skipped',
    });

    act(() => {
      running = first.result.current.claim();
    });

    expect(first.result.current.isClaiming).toBe(true);
    first.unmount();

    const reopened = renderHook(() => useCardCashbackClaim());
    let second: CardCashbackClaimResult | undefined;

    expect(reopened.result.current.isClaiming).toBe(true);
    await act(async () => {
      second = await reopened.result.current.claim();
    });

    expect(second).toEqual({ status: 'skipped' });
    expect(runEarningsClaim).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolveClaim([{ submitted: true }]);
      await running;
    });

    expect(reopened.result.current.isClaiming).toBe(false);
  });

  it('reports why a claim whose routes were not submitted failed', async () => {
    givenAccount();
    jest.mocked(runEarningsClaim).mockResolvedValue([
      {
        route: 'card-cashback',
        submitted: false,
        opened: false,
        reason: 'SIGN_FAILED',
      },
    ]);
    const { result } = renderHook(() => useCardCashbackClaim());
    let outcome: CardCashbackClaimResult | undefined;

    await act(async () => {
      outcome = await result.current.claim();
    });

    expect(outcome).toEqual({ status: 'failed', category: 'retry' });
  });

  it('holds the result when the refresh after a claim fails', async () => {
    givenAccount();
    jest.mocked(runEarningsClaim).mockResolvedValue([
      {
        route: 'card-cashback',
        submitted: true,
        opened: true,
      },
    ]);
    const { result } = renderHook(() =>
      useCardCashbackClaim(async () => {
        throw new Error('reload failed');
      }),
    );
    let outcome: CardCashbackClaimResult | undefined;

    await act(async () => {
      outcome = await result.current.claim();
    });

    expect(runEarningsClaim).toHaveBeenCalledTimes(1);
    expect(outcome).toEqual({ status: 'submitted_stale' });
  });

  it('does not offer a claim for an account that cannot sign', async () => {
    jest.mocked(selectPrimaryMoneyAccount).mockReturnValue({
      ...moneyAccount,
      address: '0x3333333333333333333333333333333333333333',
      options: { entropy: { type: 'mpc' }, exportable: false },
    });
    jest.mocked(selectMoneyAccountVaultConfig).mockReturnValue(vaultConfig);
    jest.mocked(getGasFeesSponsoredNetworkEnabled).mockReturnValue(() => true);

    const { result } = renderHook(() => useCardCashbackClaim());
    let outcome: CardCashbackClaimResult | undefined;

    await act(async () => {
      outcome = await result.current.claim();
    });

    expect(result.current.canClaim).toBe(false);
    expect(result.current.mpcAccount).toBe(true);
    expect(outcome).toEqual({ status: 'skipped' });
    expect(runEarningsClaim).not.toHaveBeenCalled();
  });

  it('starts the claim through RewardsMoneyController.initiateClaim', async () => {
    const input = await startedClaim();

    await input.initiateClaim('card-cashback', {
      money_account_address: moneyAccount.address,
    });

    expect(
      Engine.context.RewardsMoneyController.initiateClaim,
    ).toHaveBeenCalledWith('card-cashback', {
      money_account_address: moneyAccount.address,
    });
  });

  it('accepts the Money account earning address', async () => {
    const input = await startedClaim();

    expect(input.canSignEarningAddress(`eip155:${moneyAccount.address}`)).toBe(
      true,
    );
  });

  it('refuses a hardware earning address', async () => {
    const input = await startedClaim();
    setKeyrings([
      { type: 'Ledger Hardware', accounts: [moneyAccount.address] },
    ]);

    expect(input.canSignEarningAddress(`eip155:${moneyAccount.address}`)).toBe(
      false,
    );
  });

  it('refuses an earning address this phone does not hold', async () => {
    const input = await startedClaim();
    const missing = '0x9999999999999999999999999999999999999999';

    expect(input.canSignEarningAddress(`eip155:${missing}`)).toBe(false);
  });

  it('claims the addresses this phone can sign when another is missing', async () => {
    givenAccount();
    const missing = '0x9999999999999999999999999999999999999999';
    const onThisPhone = `eip155:${moneyAccount.address}`;
    const opened = (): ClaimInitiateDto => ({
      claim: { id: 'claim-1' } as ClaimInitiateDto['claim'],
      voucher: {
        claim_id: 'claim-1',
        from: moneyAccount.address,
        to: '0x4444444444444444444444444444444444444444',
        value: '1000000',
        valid_after: 0,
        valid_before: 60,
        nonce: `0x${'11'.repeat(32)}`,
        signature: `0x${'22'.repeat(65)}`,
      },
      excluded: [],
      status: 'OPENED',
    });
    const proofRequired = (
      claimIntentId: string,
      challenges: ClaimProofChallengeDto[],
    ): InitiateClaimResult => ({
      kind: 'proof_required',
      body: {
        reason: 'PROOF_REQUIRED',
        claim_intent_id: claimIntentId,
        expires_at: '2026-09-29T00:00:00.000Z',
        challenges,
      },
    });
    jest
      .mocked(Engine.context.RewardsMoneyController.initiateClaim)
      .mockImplementation(async (_route, body: InitiateClaimBody) => {
        if (body.proofs) {
          return { kind: 'authorized', body: opened() };
        }
        if (body.earning_addresses) {
          return proofRequired('intent-narrow', [
            {
              earning_address: onThisPhone,
              amount_musd_base_units: '1000000',
              message: 'sign me',
            },
          ]);
        }
        return proofRequired('intent-all', [
          {
            earning_address: onThisPhone,
            amount_musd_base_units: '1000000',
            message: 'sign me',
          },
          {
            earning_address: `eip155:${missing}`,
            amount_musd_base_units: '1000000',
            message: 'missing key',
          },
        ]);
      });
    jest
      .mocked(Engine.context.KeyringController.signPersonalMessage)
      .mockImplementation(async ({ from }) => {
        if (from.toLowerCase() === missing.toLowerCase()) {
          throw new Error('no key');
        }
        return `0x${'ab'.repeat(65)}`;
      });
    const actual = jest.requireActual<
      typeof import('../../../Rewards/utils/claimEarnings')
    >('../../../Rewards/utils/claimEarnings');
    jest
      .mocked(runEarningsClaim)
      .mockImplementation(async (input) => actual.runEarningsClaim(input));
    const { result } = renderHook(() => useCardCashbackClaim());
    let outcome: CardCashbackClaimResult | undefined;

    await act(async () => {
      outcome = await result.current.claim();
    });

    expect(outcome).toEqual({ status: 'submitted' });
    expect(
      Engine.context.RewardsMoneyController.initiateClaim,
    ).toHaveBeenCalledWith(
      'card-cashback',
      expect.objectContaining({ earning_addresses: [onThisPhone] }),
    );
    expect(
      Engine.context.KeyringController.signPersonalMessage,
    ).toHaveBeenCalledTimes(1);
    expect(
      Engine.context.KeyringController.signPersonalMessage,
    ).toHaveBeenCalledWith(
      expect.objectContaining({ from: moneyAccount.address }),
    );
  });

  it('refuses an earning address that is not EVM', async () => {
    const input = await startedClaim();

    expect(input.canSignEarningAddress('not-evm')).toBe(false);
  });

  it('returns SIGN_FAILED when the signature is declined', async () => {
    const input = await startedClaim();
    jest
      .mocked(Engine.context.KeyringController.signPersonalMessage)
      .mockRejectedValueOnce(new Error('declined'));

    await expect(
      input.signMessage('hello', `eip155:${moneyAccount.address}`),
    ).rejects.toThrow('SIGN_FAILED');
  });

  it('submits the voucher from the Money account its route used', async () => {
    const input = await startedClaim();
    const voucher = { id: 'voucher-1' } as never;

    await input.submitVoucher(voucher, '0xmigrated');

    expect(submitClaimVoucher).toHaveBeenCalledWith({
      voucher,
      vaultConfig,
      moneyAccountAddress: '0xmigrated',
    });
  });

  it('reports the current Money account for a migrated payout retry', async () => {
    const input = await startedClaim();

    expect(input.getMoneyAccountAddress()).toBe(moneyAccount.address);
  });
});
