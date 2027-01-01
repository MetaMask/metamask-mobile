import { useEffect, useRef, useState } from 'react';
import { useSelector } from 'react-redux';
import { BigNumber } from 'bignumber.js';
import { toHex } from '@metamask/controller-utils';
import { InitializationState } from '@metamask/perps-controller';
import { TransactionMeta } from '@metamask/transaction-controller';

import Engine from '../../../../../core/Engine';
import Logger from '../../../../../util/Logger';
import { selectPerpsInitializationState } from '../../../../UI/Perps/selectors/perpsController';
import { MAINNET_USDC } from '../../constants/perps';
import {
  isLighterPerpsDeposit,
  toPerpsEvmCalls,
} from '../../utils/perps-lighter-transaction-type';

const MAX_CLAMP_COMMIT_RETRIES = 3;
const CLAMP_RETRY_BACKOFF_MS = 500;

/**
 * Checks via `PerpsController:isDepositAccountCreation` whether `transactionMeta`
 * creates a new Lighter account.
 *
 * @param transactionMeta - Open confirmation.
 * @param initializationState - Current PerpsController initialization state.
 * @returns Whether this confirmation creates the Lighter account.
 */
export function isLighterDepositAccountCreation(
  transactionMeta: TransactionMeta | undefined,
  initializationState: InitializationState,
): boolean {
  if (
    initializationState !== InitializationState.Initialized ||
    !isLighterPerpsDeposit(transactionMeta?.type) ||
    !transactionMeta?.nestedTransactions?.length
  ) {
    return false;
  }

  const nestedCalls = toPerpsEvmCalls(transactionMeta.nestedTransactions);
  if (!nestedCalls) {
    return false;
  }

  try {
    return Engine.controllerMessenger.call(
      'PerpsController:isDepositAccountCreation',
      {
        nestedCalls,
        providerId: 'lighter',
      },
    ).isDepositAccountCreation;
  } catch (error) {
    Logger.error(
      error instanceof Error ? error : new Error(String(error)),
      'Failed to identify Lighter account creation',
    );
    return false;
  }
}

function getFirstDepositCap({
  balanceUsd,
  initializationState,
  transactionMeta,
}: {
  balanceUsd: number | string | undefined;
  initializationState: InitializationState;
  transactionMeta: TransactionMeta | undefined;
}): { cap: BigNumber } | { isBelowMinimum: true } | undefined {
  if (
    !balanceUsd ||
    !transactionMeta ||
    !isLighterDepositAccountCreation(transactionMeta, initializationState)
  ) {
    return undefined;
  }

  const availableUnits = new BigNumber(balanceUsd)
    .shiftedBy(MAINNET_USDC.decimals)
    .decimalPlaces(0, BigNumber.ROUND_DOWN);

  if (!availableUnits.isFinite() || availableUnits.isNegative()) {
    return undefined;
  }

  try {
    const result = Engine.controllerMessenger.call(
      'PerpsController:getMaxDepositAmount',
      {
        accountExists: false,
        availableBalance: toHex(availableUnits.toFixed(0)),
        providerId: 'lighter',
      },
    );

    if ('errorCode' in result) {
      return { isBelowMinimum: true };
    }

    return {
      cap: new BigNumber(result.amount, 16)
        .shiftedBy(-MAINNET_USDC.decimals)
        .decimalPlaces(2, BigNumber.ROUND_DOWN),
    };
  } catch (error: unknown) {
    Logger.error(
      error instanceof Error ? error : new Error(String(error)),
      'Failed to get max deposit amount for Lighter account creation',
    );
    return { isBelowMinimum: true };
  }
}

/**
 * Keeps a replaced confirmation's amount, and commits the first-deposit cap
 * onto that confirmation. The screen stays mounted across a Perps provider
 * switch, so the keypad amount has to be written onto the new transaction.
 *
 * @param params - Amount, balance, and the replacement refs owned by the keypad.
 * @param params.amountFiat - Fiat amount on the keypad.
 * @param params.amountHumanFromFiat - Converts a fiat amount to the pay-token amount.
 * @param params.balanceUsd - Current balance in USD.
 * @param params.disabled - When true, the cap is never written, for a flow
 * that writes its amount only when the user commits it.
 * @param params.ignoreNextAutomaticTokenChangeRef - Set so the automatic token
 * change that follows a provider switch does not clear the kept amount.
 * @param params.keepAmountAfterReplacementRef - Set so prefill does not
 * overwrite the kept amount.
 * @param params.setAmountFiat - Updates the keypad amount.
 * @param params.skipFiatRateConversion - When true, the fiat amount is already the token amount.
 * @param params.tokenFiatRate - Fiat value of one pay token. Absent until the rate loads.
 * @param params.transactionId - Open confirmation id.
 * @param params.transactionMeta - Open confirmation.
 * @param params.updateTransactionPayAmount - Writes the pay amount onto the confirmation.
 * @returns Whether a cap commit is in flight or has exhausted its retries.
 */
export function useFirstDepositAmountClamp({
  amountFiat,
  amountHumanFromFiat,
  balanceUsd,
  disabled = false,
  ignoreNextAutomaticTokenChangeRef,
  keepAmountAfterReplacementRef,
  setAmountFiat,
  skipFiatRateConversion,
  tokenFiatRate,
  transactionId,
  transactionMeta,
  updateTransactionPayAmount,
}: {
  amountFiat: string;
  amountHumanFromFiat: (amountFiat: string) => string;
  balanceUsd: number | undefined;
  disabled?: boolean;
  ignoreNextAutomaticTokenChangeRef: { current: boolean };
  keepAmountAfterReplacementRef: { current: boolean };
  setAmountFiat: (amountFiat: string) => void;
  skipFiatRateConversion: boolean;
  tokenFiatRate: number | undefined;
  transactionId: string;
  transactionMeta: TransactionMeta | undefined;
  updateTransactionPayAmount: (amountHuman: string) => Promise<boolean>;
}): {
  isClampCommitFailed: boolean;
  isClampCommitPending: boolean;
} {
  const initializationState = useSelector(selectPerpsInitializationState);
  const previousTransactionIdRef = useRef(transactionId);
  const pendingClampRef = useRef(false);
  const clampCommitInFlightRef = useRef(false);
  const clampRetryAttemptsRef = useRef(0);
  const clampRetryTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(
    null,
  );
  // Bumped on each confirmation replacement so an in-flight commit from the
  // previous transaction cannot clear the new attempt.
  const clampCommitGenerationRef = useRef(0);
  const [clampRetryCounter, setClampRetryCounter] = useState(0);
  const [isClampCommitPending, setIsClampCommitPending] = useState(false);
  const [isClampCommitFailed, setIsClampCommitFailed] = useState(false);

  useEffect((): void => {
    if (previousTransactionIdRef.current === transactionId) {
      return;
    }

    previousTransactionIdRef.current = transactionId;

    // Drop the previous attempt before arming the new one. Clearing the
    // pending flag after this would skip the cap commit.
    if (clampRetryTimeoutRef.current) {
      clearTimeout(clampRetryTimeoutRef.current);
      clampRetryTimeoutRef.current = null;
    }
    clampCommitGenerationRef.current += 1;
    clampCommitInFlightRef.current = false;
    clampRetryAttemptsRef.current = 0;
    setIsClampCommitFailed(false);

    if (amountFiat !== '0') {
      keepAmountAfterReplacementRef.current = true;
      pendingClampRef.current = !disabled;
      ignoreNextAutomaticTokenChangeRef.current = true;
      // The replacement is built from the uncapped amount, so a first Lighter
      // deposit is unsafe to confirm from now until the cap is written. Block
      // Continue while the balance and fiat rate load, not only once the
      // commit starts.
      setIsClampCommitPending(
        !disabled &&
          isLighterDepositAccountCreation(transactionMeta, initializationState),
      );
    } else {
      pendingClampRef.current = false;
      setIsClampCommitPending(false);
    }
  }, [
    amountFiat,
    disabled,
    ignoreNextAutomaticTokenChangeRef,
    initializationState,
    keepAmountAfterReplacementRef,
    transactionId,
    transactionMeta,
  ]);

  // Commit once per replacement, deferring until the balance, fiat rate, and
  // new confirmation are available. keepAmountAfterReplacementRef stays true
  // until a genuine pay-token change or manual edit clears it.
  useEffect((): void => {
    if (disabled || !pendingClampRef.current || !transactionMeta) {
      return;
    }

    if (amountFiat === '0') {
      if (!clampCommitInFlightRef.current) {
        pendingClampRef.current = false;
        setIsClampCommitPending(false);
        setIsClampCommitFailed(false);
      }
      return;
    }

    if (!balanceUsd) {
      return;
    }

    // Wait for tokenFiatRate (or skipFiatRateConversion) before proceeding, so
    // we don't commit a zero amount. The effect retries when the rate loads.
    if (!tokenFiatRate && !skipFiatRateConversion) {
      return;
    }

    if (clampCommitInFlightRef.current) {
      return;
    }

    const capResult = getFirstDepositCap({
      balanceUsd,
      initializationState,
      transactionMeta,
    });

    if (!capResult) {
      if (!clampCommitInFlightRef.current) {
        pendingClampRef.current = false;
        setIsClampCommitPending(false);
        setIsClampCommitFailed(false);
      }
      return;
    }

    if ('isBelowMinimum' in capResult) {
      // Keep pendingClampRef armed so choosing a funded token or receiving a
      // higher balance re-evaluates the cap without replacing the transaction.
      clampCommitInFlightRef.current = false;
      setIsClampCommitPending(false);
      setIsClampCommitFailed(true);
      return;
    }

    const { cap } = capResult;
    const clampedAmount = new BigNumber(amountFiat).isGreaterThan(cap)
      ? cap.toString(10)
      : amountFiat;
    const needsKeypadUpdate = clampedAmount !== amountFiat;
    // The keypad can already show the cap while the previous commit is in
    // flight or has failed. The replacement confirmation is still built from
    // the uncapped amount, so write the cap again.
    const needsCommit =
      needsKeypadUpdate || new BigNumber(amountFiat).isEqualTo(cap);

    if (needsCommit) {
      if (needsKeypadUpdate) {
        setAmountFiat(clampedAmount);
      }

      const clampedAmountHuman = amountHumanFromFiat(clampedAmount);
      clampCommitInFlightRef.current = true;
      setIsClampCommitPending(true);
      setIsClampCommitFailed(false);
      const commitGeneration = clampCommitGenerationRef.current;

      const commitClampedAmount = async (): Promise<void> => {
        try {
          const isApplied =
            await updateTransactionPayAmount(clampedAmountHuman);
          if (clampCommitGenerationRef.current !== commitGeneration) {
            return;
          }
          // `false` means nothing was written, for example a newer amount took
          // over. The transaction can still carry the uncapped amount.
          if (!isApplied) {
            throw new Error('Clamped pay amount was not applied');
          }
          pendingClampRef.current = false;
          clampCommitInFlightRef.current = false;
          setIsClampCommitPending(false);
          clampRetryAttemptsRef.current = 0;
          setIsClampCommitFailed(false);
        } catch (error: unknown) {
          if (clampCommitGenerationRef.current !== commitGeneration) {
            return;
          }
          Logger.error(
            error as Error,
            'Failed to update transaction pay amount with clamped value',
          );
          clampCommitInFlightRef.current = false;
          // Hold the ref false during backoff so this effect does not start
          // another commit before the timeout. The timeout sets it true again.
          pendingClampRef.current = false;

          // Stay pending through the backoff: the transaction still carries
          // the uncapped amount until a retry lands.
          if (clampRetryAttemptsRef.current >= MAX_CLAMP_COMMIT_RETRIES) {
            setIsClampCommitPending(false);
            setIsClampCommitFailed(true);
            Logger.error(
              new Error('Clamp commit retry limit reached'),
              'Failed to commit clamped amount after retries',
            );
          } else {
            clampRetryAttemptsRef.current += 1;
            if (clampRetryTimeoutRef.current) {
              clearTimeout(clampRetryTimeoutRef.current);
            }
            clampRetryTimeoutRef.current = setTimeout((): void => {
              pendingClampRef.current = true;
              setClampRetryCounter((previous: number): number => previous + 1);
            }, CLAMP_RETRY_BACKOFF_MS);
          }
        }
      };

      commitClampedAmount().catch((error: unknown): void => {
        Logger.error(
          error as Error,
          'Unexpected error in clamp commit handler',
        );
      });
    } else if (!clampCommitInFlightRef.current) {
      pendingClampRef.current = false;
      setIsClampCommitPending(false);
      setIsClampCommitFailed(false);
    }
  }, [
    amountFiat,
    amountHumanFromFiat,
    balanceUsd,
    clampRetryCounter,
    disabled,
    initializationState,
    setAmountFiat,
    skipFiatRateConversion,
    tokenFiatRate,
    transactionMeta,
    updateTransactionPayAmount,
  ]);

  return { isClampCommitFailed, isClampCommitPending };
}
