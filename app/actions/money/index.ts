import type { AnyAction } from 'redux';
import type { ThunkAction } from 'redux-thunk';
import { type Hex, isStrictHexString } from '@metamask/utils';
import { isMoneyAccountUpgradeStepError } from '@metamask/money-account-upgrade-controller';
import type { MoneyAccountLifecycle } from '@metamask/money-account-lifecycle-controller';
import type { RootState } from '../../reducers';
import { selectPrimaryMoneyAccount } from '../../selectors/moneyAccountController';
import Engine from '../../core/Engine';
import Logger from '../../util/Logger';
import {
  isMoneyAccountUpgradeAbortedError,
  upgradeAccountWithRetry,
} from '../../lib/Money/upgrade-account-with-retry';

const LOG_PREFIX = '[upgradeMoneyAccount]';

/** Sentry tag used to group/filter Money Account upgrade failures. */
const SENTRY_FEATURE_TAG = 'money-account-upgrade';

/**
 * How many retried failures a single upgrade run reports to Sentry. The
 * retry loop itself is unbounded — it runs until the screen blurs — so
 * without a cap a persistent backend outage would emit one Sentry event per
 * backoff interval for as long as the user stays on the screen. The first
 * few failures carry all the diagnostic signal; later ones are logged
 * locally but not reported. Failures that end the run are reported
 * separately and are not subject to the cap.
 */
const MAX_REPORTED_RETRIED_FAILURES = 3;

/**
 * Reports an upgrade failure to Sentry, tagged with the failing step when
 * the error carries one.
 *
 * @param error - The failure to report.
 * @param data - Extra context data (e.g. the attempt number for a failure
 * that is about to be retried).
 */
function reportUpgradeError(
  error: unknown,
  data: Record<string, unknown> = {},
): void {
  const wrapped = error instanceof Error ? error : new Error(String(error));
  const step = isMoneyAccountUpgradeStepError(error) ? error.step : undefined;
  Logger.error(wrapped, {
    tags: {
      feature: SENTRY_FEATURE_TAG,
      ...(step ? { step } : {}),
    },
    context: {
      name: 'money_account_upgrade',
      data: { phase: 'upgrade', ...(step ? { step } : {}), ...data },
    },
  });
}

/**
 * Reads what the upgrade recorded for `address`. `upgradeMoneyAccount()`
 * resolves without upgrading when the account is not ready or its lifecycle
 * does not call for an upgrade (e.g. it was migrated), and `upgraded` is the
 * recorded state rather than a delta, so a call only upgraded the account when
 * `upgraded` went from false at the start to true once settled.
 *
 * @param address - The Money Account address.
 * @returns The account's lifecycle type and whether its upgrade is recorded.
 */
function readUpgradeOutcome(address: Hex): {
  lifecycle: MoneyAccountLifecycle['type'] | undefined;
  upgraded: boolean;
} {
  const { MoneyAccountLifecycleController, MoneyAccountUpgradeController } =
    Engine.context;
  const accountKey = address.toLowerCase() as Hex;
  return {
    lifecycle:
      MoneyAccountLifecycleController.state.moneyAccountLifecycles[accountKey]
        ?.type,
    upgraded: Boolean(
      MoneyAccountUpgradeController.state.upgradedAccounts[accountKey],
    ),
  };
}

/**
 * Reads the live primary Money Account address, or `undefined` when there is
 * no primary account with a valid address.
 */
type GetPrimaryAddress = () => Hex | undefined;

/**
 * Ends a run whose address is no longer the primary Money Account.
 * `MoneyAccountLifecycleController.upgradeMoneyAccount()` upgrades the current
 * primary rather than a given address, so attempting on a stale run would
 * upgrade a different account while logging it under the run's address.
 */
class StalePrimaryMoneyAccountError extends Error {
  readonly primaryAddress: Hex | undefined;

  constructor(primaryAddress: Hex | undefined) {
    super('The primary Money Account changed during the upgrade run');
    this.name = 'StalePrimaryMoneyAccountError';
    this.primaryAddress = primaryAddress;
  }
}

interface InFlightUpgrade {
  /**
   * Signal of the most recent caller whose dispatch was shadowed by this run.
   * Two screens (Money home and the confirmations stack) trigger the upgrade
   * on focus; navigating between them can dispatch under the new screen's
   * signal while the old screen's run is still winding down. If this run ends
   * because it was aborted, the upgrade restarts under the takeover signal so
   * the newly focused screen still gets its attempt. A run that ends any
   * other way drops the takeover: after a success a restart would be a
   * no-op, and after a failure it would deterministically fail again.
   */
  takeoverSignal?: AbortSignal;
}

const upgradesInFlight = new Map<Hex, InFlightUpgrade>();

/** @internal For test use only. */
export const __resetUpgradesInFlightForTesting = () => {
  upgradesInFlight.clear();
};

/**
 * Runs the upgrade for `address`, deduplicating against an in-flight run and
 * restarting under the newest shadowed caller's signal when an aborted run
 * settles.
 *
 * @param address - The Money Account address to upgrade.
 * @param signal - Stops the retry loop: cancels a pending backoff wait and
 * prevents further attempts. An attempt already in flight is left to finish
 * and its outcome is still recorded. Required: retries continue for as long
 * as the signal stays live, so a run without one could never end — nor hand
 * over to a later caller.
 * @param getPrimaryAddress - Reads the live primary address. Checked before
 * every attempt: if the primary is no longer `address`, the run stops and, when
 * there is a new primary, restarts for it under the same signal.
 */
function startUpgradeRun(
  address: Hex,
  signal: AbortSignal,
  getPrimaryAddress: GetPrimaryAddress,
): void {
  const inFlight = upgradesInFlight.get(address);
  if (inFlight) {
    inFlight.takeoverSignal = signal;
    Logger.log(LOG_PREFIX, 'upgrade already in flight; queued takeover', {
      address,
    });
    return;
  }

  const entry: InFlightUpgrade = {};
  upgradesInFlight.set(address, entry);
  const startedAt = Date.now();
  // Whether the run settled with the abort rejection — as opposed to
  // succeeding, failing, or skipping while the signal happened to be
  // aborted. Only a run that actually ended because of its abort hands
  // over to a queued takeover signal.
  let endedByAbort = false;
  // Set when the run stopped because the primary Money Account changed to
  // another valid account: the new primary's address to restart for.
  let restartForPrimary: Hex | undefined;
  // Defer the body so another caller in this turn can still queue a takeover
  // before an already-aborted run settles and clears the in-flight entry.
  // Expected failures are reported inside the task; this catch covers anything
  // that still rejects the detached promise.
  Promise.resolve()
    .then(async () => {
      try {
        const { MoneyAccountLifecycleController } = Engine.context;
        Logger.log(LOG_PREFIX, 'starting upgrade', {
          address,
          ...readUpgradeOutcome(address),
        });

        await upgradeAccountWithRetry(
          () => {
            const primaryAddress = getPrimaryAddress();
            if (primaryAddress?.toLowerCase() !== address.toLowerCase()) {
              throw new StalePrimaryMoneyAccountError(primaryAddress);
            }
            return MoneyAccountLifecycleController.upgradeMoneyAccount();
          },
          {
            signal,
            // Failures that end the run are reported by the catch below.
            // Retried failures are reported here so they reach Sentry even
            // when a later attempt succeeds — but capped per run, so a
            // persistent outage cannot flood Sentry from the unbounded
            // retry loop. Beyond the cap they are only logged locally.
            onRetry: (error, attempt) => {
              Logger.log(LOG_PREFIX, 'attempt failed; will retry', {
                address,
                attempt,
              });
              if (attempt <= MAX_REPORTED_RETRIED_FAILURES) {
                reportUpgradeError(error, {
                  attempt,
                  willRetry: true,
                  ...(attempt === MAX_REPORTED_RETRIED_FAILURES
                    ? { furtherRetryReportsSuppressed: true }
                    : {}),
                });
              }
            },
          },
        );

        Logger.log(LOG_PREFIX, 'upgrade settled', {
          address,
          durationMs: Date.now() - startedAt,
          ...readUpgradeOutcome(address),
        });
      } catch (error: unknown) {
        // Reached only for errors thrown by upgradeAccountWithRetry itself.
        // An aborted run (screen lost focus) is a normal way for the retry
        // loop to end, not a failure worth reporting. Match the abort
        // rejection itself rather than `signal.aborted`, so a genuine failure
        // that lands just after the user navigates away is still reported.
        if (isMoneyAccountUpgradeAbortedError(error)) {
          endedByAbort = true;
          Logger.log(LOG_PREFIX, 'upgrade aborted; skipping', { address });
          return;
        }
        // The primary changing is expected (e.g. a migration to a successor
        // account), not a failure worth reporting.
        if (error instanceof StalePrimaryMoneyAccountError) {
          restartForPrimary = error.primaryAddress;
          Logger.log(
            LOG_PREFIX,
            'primary money account changed; stopping run',
            {
              address,
              primaryAddress: error.primaryAddress,
            },
          );
          return;
        }
        reportUpgradeError(error);
      } finally {
        upgradesInFlight.delete(address);
        const { takeoverSignal } = entry;
        if (restartForPrimary) {
          // Restart under this run's own signal. If it has aborted in the
          // meantime, the new run ends at once without attempting.
          Logger.log(LOG_PREFIX, 'restarting upgrade for new primary', {
            address: restartForPrimary,
          });
          startUpgradeRun(restartForPrimary, signal, getPrimaryAddress);
        } else if (endedByAbort && takeoverSignal && !takeoverSignal.aborted) {
          Logger.log(LOG_PREFIX, 'restarting upgrade for takeover signal', {
            address,
          });
          startUpgradeRun(address, takeoverSignal, getPrimaryAddress);
        }
      }
    })
    .catch((error: unknown) => {
      reportUpgradeError(error);
    });
}

export const upgradeMoneyAccount =
  (signal: AbortSignal): ThunkAction<void, RootState, unknown, AnyAction> =>
  (_dispatch, getState) => {
    const address = selectPrimaryMoneyAccount(getState())?.address;
    if (!address || !isStrictHexString(address)) {
      Logger.log(LOG_PREFIX, 'no valid primary money account; skipping', {
        address,
      });
      return;
    }

    const getPrimaryAddress: GetPrimaryAddress = () => {
      const primaryAddress = selectPrimaryMoneyAccount(getState())?.address;
      return primaryAddress && isStrictHexString(primaryAddress)
        ? primaryAddress
        : undefined;
    };
    startUpgradeRun(address, signal, getPrimaryAddress);
  };
