import { useCallback, useRef, useSyncExternalStore } from 'react';
import { useSelector } from 'react-redux';
import { Hex } from '@metamask/utils';
import Engine from '../../../../../core/Engine';
import { isMnemonicMoneyAccount } from '../../../../../lib/Money/money-accounts';
import { selectPrimaryMoneyAccount } from '../../../../../selectors/moneyAccountController';
import { selectMoneyAccountVaultConfig } from '../../../../../selectors/featureFlagController/moneyAccount';
import { getGasFeesSponsoredNetworkEnabled } from '../../../../../selectors/featureFlagController/gasFeesSponsored';
import { isMonadMainnetChainId } from '../../../../../util/networks';
import {
  canSignEarningAddress,
  claimFailureReason,
  confirmationTimeoutMs,
  evmAddressFromEarningAddress,
  isClaimSubmittable,
  runEarningsClaim,
  submitClaimVoucher,
} from '../../../Rewards/utils/claimEarnings';
import type { ClaimVoucherDto } from '../../../../../core/Engine/controllers/rewards-money-controller/types';

/**
 * How long one step before a voucher may hang before this account can claim
 * again. Each step gets its own limit. A voucher, once issued, keeps the
 * lock until it expires: it can still be submitted, so another claim must
 * not start.
 */
export const CARD_CASHBACK_CLAIM_STEP_TIMEOUT_MS = 10_000;

interface CardCashbackClaimLock {
  address: string;
  /** A timed-out step must not submit a voucher that arrives afterwards. */
  abandoned: boolean;
  releaseTimer?: ReturnType<typeof setTimeout>;
}

/**
 * One lock per Money account. It lives outside the screen, as the Rewards
 * claim lock does, so leaving mUSD back and opening it again cannot start a
 * second claim for the same account while the first is still running.
 */
const cardCashbackClaimLocks = new Map<string, CardCashbackClaimLock>();
const cardCashbackClaimLockListeners = new Set<() => void>();

function claimLockKey(address: string): string {
  return address.toLowerCase();
}

function subscribeCardCashbackClaimLock(listener: () => void): () => void {
  cardCashbackClaimLockListeners.add(listener);
  return () => {
    cardCashbackClaimLockListeners.delete(listener);
  };
}

function notifyCardCashbackClaimLock(): void {
  cardCashbackClaimLockListeners.forEach((listener) => listener());
}

function readCardCashbackClaimLock(address: string | undefined): boolean {
  return (
    address !== undefined && cardCashbackClaimLocks.has(claimLockKey(address))
  );
}

function lockCardCashbackClaim(address: string): CardCashbackClaimLock {
  const lock: CardCashbackClaimLock = {
    address: claimLockKey(address),
    abandoned: false,
  };
  cardCashbackClaimLocks.set(lock.address, lock);
  notifyCardCashbackClaimLock();
  return lock;
}

function unlockCardCashbackClaim(lock: CardCashbackClaimLock): void {
  if (cardCashbackClaimLocks.get(lock.address) !== lock) {
    return;
  }
  if (lock.releaseTimer) {
    clearTimeout(lock.releaseTimer);
  }
  cardCashbackClaimLocks.delete(lock.address);
  notifyCardCashbackClaimLock();
}

function holdCardCashbackClaimUntil(
  lock: CardCashbackClaimLock,
  releaseAt: number,
): void {
  if (lock.releaseTimer) {
    clearTimeout(lock.releaseTimer);
  }
  lock.releaseTimer = setTimeout(
    () => unlockCardCashbackClaim(lock),
    Math.max(0, releaseAt - Date.now()),
  );
}

/** Clears locks left behind by a test that did not finish its claim. */
export function resetCardCashbackClaimLock(): void {
  for (const lock of cardCashbackClaimLocks.values()) {
    if (lock.releaseTimer) {
      clearTimeout(lock.releaseTimer);
    }
  }
  if (cardCashbackClaimLocks.size === 0) {
    return;
  }
  cardCashbackClaimLocks.clear();
  notifyCardCashbackClaimLock();
}

/**
 * `failed` carries the refusal category from `claimFailureReason`
 * (`not_claimable`, `paused`, `below_minimum`, `nothing_to_claim`, `wait`,
 * `retry`, `other`…), so the screen can say why.
 */
export type CardCashbackClaimResult =
  | { status: 'submitted' | 'submitted_stale' | 'skipped' }
  | { status: 'failed'; category: string };

/**
 * Card cashback claim. Reuses the Rewards claim stack and only the
 * `card-cashback` route. An MPC Money account cannot sign the challenge.
 */
export function useCardCashbackClaim(onSubmitted?: () => Promise<void>) {
  const moneyAccount = useSelector(selectPrimaryMoneyAccount);
  const moneyAccountRef = useRef(moneyAccount);
  moneyAccountRef.current = moneyAccount;
  const vaultConfig = useSelector(selectMoneyAccountVaultConfig);
  const isSponsorshipEnabled = useSelector(getGasFeesSponsoredNetworkEnabled);
  const softwareAccount =
    moneyAccount !== undefined && isMnemonicMoneyAccount(moneyAccount);
  const moneyAccountAddress = softwareAccount
    ? moneyAccount.address
    : undefined;
  const isClaiming = useSyncExternalStore(
    subscribeCardCashbackClaimLock,
    () => readCardCashbackClaimLock(moneyAccountAddress),
    () => readCardCashbackClaimLock(moneyAccountAddress),
  );
  const chainId = vaultConfig?.chainId;
  const submittable = isClaimSubmittable({
    moneyAccountAddress,
    chainId,
    isMonadMainnet: Boolean(chainId && isMonadMainnetChainId(chainId)),
    isSponsored: Boolean(chainId && isSponsorshipEnabled(chainId)),
  });

  const claim = useCallback(async (): Promise<CardCashbackClaimResult> => {
    if (
      !moneyAccountAddress ||
      !vaultConfig ||
      !submittable ||
      readCardCashbackClaimLock(moneyAccountAddress)
    ) {
      return { status: 'skipped' };
    }
    const lock = lockCardCashbackClaim(moneyAccountAddress);
    let voucherHeld = false;
    let stepTimer: ReturnType<typeof setTimeout> | undefined;
    let rejectStep: ((error: Error) => void) | undefined;
    const stepExpired = new Promise<never>((_, reject) => {
      rejectStep = reject;
    });
    const abandonStep = () => {
      if (lock.abandoned) {
        return;
      }
      lock.abandoned = true;
      unlockCardCashbackClaim(lock);
      rejectStep?.(new Error('CLAIM_ABANDONED'));
    };
    const armStep = () => {
      if (stepTimer) {
        clearTimeout(stepTimer);
      }
      stepTimer = setTimeout(abandonStep, CARD_CASHBACK_CLAIM_STEP_TIMEOUT_MS);
    };
    const clearStep = () => {
      if (stepTimer) {
        clearTimeout(stepTimer);
      }
      stepTimer = undefined;
    };
    const runStep = async <T>(step: () => Promise<T>): Promise<T> => {
      if (lock.abandoned) {
        throw new Error('CLAIM_ABANDONED');
      }
      armStep();
      try {
        const value = await step();
        if (lock.abandoned) {
          throw new Error('CLAIM_ABANDONED');
        }
        return value;
      } finally {
        if (!lock.abandoned) {
          armStep();
        }
      }
    };
    const timedOut = (): CardCashbackClaimResult => ({
      status: 'failed',
      category: 'retry',
    });
    try {
      armStep();
      const claimRun = runEarningsClaim({
        moneyAccountAddress,
        routes: ['card-cashback'],
        initiateClaim: async (route, body) =>
          runStep(async () =>
            Engine.context.RewardsMoneyController.initiateClaim(route, body),
          ),
        canSignEarningAddress,
        signMessage: async (message, earningAddress) =>
          runStep(async () => {
            const from = evmAddressFromEarningAddress(earningAddress);
            if (!from) throw new Error('SIGN_FAILED');
            const data = ('0x' +
              Buffer.from(message, 'utf8').toString('hex')) as Hex;
            try {
              return await Engine.context.KeyringController.signPersonalMessage(
                {
                  data,
                  from,
                },
              );
            } catch {
              throw new Error('SIGN_FAILED');
            }
          }),
        getMoneyAccountAddress: () => moneyAccountRef.current?.address,
        submitVoucher: async (
          voucher: ClaimVoucherDto,
          voucherMoneyAccountAddress: string,
        ) => {
          if (lock.abandoned) {
            throw new Error('CLAIM_ABANDONED');
          }
          const releaseAt = Date.now() + confirmationTimeoutMs(voucher);
          const submit = async () =>
            submitClaimVoucher({
              voucher,
              vaultConfig,
              moneyAccountAddress: voucherMoneyAccountAddress,
            });
          // A readable expiry bounds the lock, so the on-chain submit is
          // not cut off at the step limit. An unreadable expiry does not
          // get that hold: the step limit still applies, and the lock
          // ends with the attempt.
          if (Number.isFinite(releaseAt)) {
            clearStep();
            voucherHeld = true;
            holdCardCashbackClaimUntil(lock, releaseAt);
            await submit();
            return;
          }
          await runStep(submit);
        },
      }).then(
        (value) => value,
        async (error: unknown) => {
          if (lock.abandoned) {
            return [];
          }
          throw error;
        },
      );
      const outcomes = await Promise.race([claimRun, stepExpired]);
      clearStep();
      if (lock.abandoned) {
        return timedOut();
      }
      if (outcomes.some((outcome) => outcome.submitted)) {
        try {
          await onSubmitted?.();
        } catch {
          return { status: 'submitted_stale' };
        }
        unlockCardCashbackClaim(lock);
        voucherHeld = false;
        return { status: 'submitted' };
      }
      const reason = outcomes.find((outcome) => outcome.reason)?.reason;
      return {
        status: 'failed',
        category: reason ? claimFailureReason(reason) : 'other',
      };
    } catch {
      if (lock.abandoned) {
        return timedOut();
      }
      return { status: 'failed', category: 'retry' };
    } finally {
      clearStep();
      if (!voucherHeld) {
        unlockCardCashbackClaim(lock);
      }
    }
  }, [moneyAccountAddress, onSubmitted, submittable, vaultConfig]);

  return {
    claim,
    isClaiming,
    canClaim: Boolean(vaultConfig) && submittable,
    mpcAccount: moneyAccount !== undefined && !softwareAccount,
  };
}
