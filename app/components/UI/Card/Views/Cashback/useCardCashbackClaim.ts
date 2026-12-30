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
  evmAddressFromEarningAddress,
  isClaimSubmittable,
  runEarningsClaim,
  submitClaimVoucher,
} from '../../../Rewards/utils/claimEarnings';
import type { ClaimVoucherDto } from '../../../../../core/Engine/controllers/rewards-money-controller/types';

/**
 * Claim lock for card cashback. It lives outside the screen, as the Rewards
 * claim lock does, so leaving mUSD back and opening it again cannot start a
 * second claim while the first is still running.
 */
let cardCashbackClaimLocked = false;
const cardCashbackClaimLockListeners = new Set<() => void>();

function subscribeCardCashbackClaimLock(listener: () => void): () => void {
  cardCashbackClaimLockListeners.add(listener);
  return () => {
    cardCashbackClaimLockListeners.delete(listener);
  };
}

function readCardCashbackClaimLock(): boolean {
  return cardCashbackClaimLocked;
}

function setCardCashbackClaimLock(locked: boolean): void {
  if (cardCashbackClaimLocked === locked) {
    return;
  }
  cardCashbackClaimLocked = locked;
  cardCashbackClaimLockListeners.forEach((listener) => listener());
}

/** Clears a lock left behind by a test that did not finish its claim. */
export function resetCardCashbackClaimLock(): void {
  setCardCashbackClaimLock(false);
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
  const isClaiming = useSyncExternalStore(
    subscribeCardCashbackClaimLock,
    readCardCashbackClaimLock,
    readCardCashbackClaimLock,
  );
  const softwareAccount =
    moneyAccount !== undefined && isMnemonicMoneyAccount(moneyAccount);
  const moneyAccountAddress = softwareAccount
    ? moneyAccount.address
    : undefined;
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
      readCardCashbackClaimLock()
    ) {
      return { status: 'skipped' };
    }
    setCardCashbackClaimLock(true);
    try {
      const outcomes = await runEarningsClaim({
        moneyAccountAddress,
        routes: ['card-cashback'],
        initiateClaim: async (route, body) =>
          Engine.context.RewardsMoneyController.initiateClaim(route, body),
        canSignEarningAddress,
        signMessage: async (message, earningAddress) => {
          const from = evmAddressFromEarningAddress(earningAddress);
          if (!from) throw new Error('SIGN_FAILED');
          const data = ('0x' +
            Buffer.from(message, 'utf8').toString('hex')) as Hex;
          try {
            return await Engine.context.KeyringController.signPersonalMessage({
              data,
              from,
            });
          } catch {
            throw new Error('SIGN_FAILED');
          }
        },
        getMoneyAccountAddress: () => moneyAccountRef.current?.address,
        submitVoucher: async (
          voucher: ClaimVoucherDto,
          voucherMoneyAccountAddress: string,
        ) => {
          await submitClaimVoucher({
            voucher,
            vaultConfig,
            moneyAccountAddress: voucherMoneyAccountAddress,
          });
        },
      });
      if (outcomes.some((outcome) => outcome.submitted)) {
        try {
          await onSubmitted?.();
        } catch {
          return { status: 'submitted_stale' };
        }
        return { status: 'submitted' };
      }
      const reason = outcomes.find((outcome) => outcome.reason)?.reason;
      return {
        status: 'failed',
        category: reason ? claimFailureReason(reason) : 'other',
      };
    } catch {
      return { status: 'failed', category: 'retry' };
    } finally {
      setCardCashbackClaimLock(false);
    }
  }, [moneyAccountAddress, onSubmitted, submittable, vaultConfig]);

  return {
    claim,
    isClaiming,
    canClaim: Boolean(vaultConfig) && submittable,
    mpcAccount: moneyAccount !== undefined && !softwareAccount,
  };
}
