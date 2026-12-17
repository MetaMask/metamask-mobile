import {
  BindingMigrationRefusedError,
  moneyAccountLifecycleControllerSelectors,
} from '@metamask/money-account-lifecycle-controller';
import Engine from '../../../core/Engine';
import StorageWrapper from '../../../store/storage-wrapper';
import Logger from '../../../util/Logger';
import {
  endTrace,
  trace,
  TraceName,
  TraceOperation,
} from '../../../util/trace';
import {
  getErrorName,
  getMoneyUpgradeStepFailure,
  trackMoneyMfaSetupStatus,
  type MoneyMfaSetupFailedStep,
  type MoneyMfaSetupTrigger,
} from '../../../util/analytics/moneyMfaTracking';

export type MoneyAccountMigrationStatus =
  | 'not_started'
  | 'migrating'
  | 'done'
  | 'failed';

export const MONEY_ACCOUNT_MIGRATION_STORAGE_KEY =
  '@MetaMask:moneyAccountMigration';

export const MIGRATION_POLL_INTERVAL_MS = 4_000;
export const MIGRATION_POLL_TIMEOUT_MS = 5 * 60_000;
export const MIGRATION_COMPLETION_GRACE_ATTEMPTS = 3;

const STATUSES: MoneyAccountMigrationStatus[] = [
  'not_started',
  'migrating',
  'done',
  'failed',
];

const readPersisted = (): MoneyAccountMigrationStatus => {
  const saved = StorageWrapper.getItemSync(MONEY_ACCOUNT_MIGRATION_STORAGE_KEY);
  return STATUSES.find((value) => value === saved) ?? 'not_started';
};

let status: MoneyAccountMigrationStatus = readPersisted();
// Failed runs since the last success, so each run reports its attempt number.
let failedAttempts = 0;
// Bumped by reset and clear so a migration already running can't write its result.
let generation = 0;
const listeners = new Set<() => void>();

const isAnyMoneyAccountMigrating = () =>
  Object.values(
    Engine.context.MoneyAccountLifecycleController.state.moneyAccountLifecycles,
  ).some((lifecycle) => lifecycle.type === 'migrating');

const hasMigratedMoneyAccount = () =>
  Object.values(
    Engine.context.MoneyAccountLifecycleController.state.moneyAccountLifecycles,
  ).some((lifecycle) => lifecycle.type === 'mfa');

const hasUnfinishedBindingMigrations = (): boolean =>
  moneyAccountLifecycleControllerSelectors.selectHasUnfinishedBindingMigrations(
    Engine.context.MoneyAccountLifecycleController.state,
  );

/**
 * Refreshes lifecycle state and starts migration only when needed. Same for
 * `turn_on`, `retry`, and `resume`. Skips when an MFA account already exists,
 * or when CHOMP is already `migrating`, unless the lifecycle controller still
 * has binding migrations to run or a funds transfer to start: then
 * `startMigration` resumes the migration.
 */
const startMigrationUnlessDone = async (): Promise<void> => {
  await Engine.context.MoneyAccountLifecycleController.refresh();
  if (
    (hasMigratedMoneyAccount() || isAnyMoneyAccountMigrating()) &&
    !hasUnfinishedBindingMigrations()
  ) {
    return;
  }
  await Engine.context.MoneyAccountLifecycleController.startMigration();
};

class MigrationTimeoutError extends Error {
  constructor() {
    super('Money account migration did not finish in time');
    this.name = 'MigrationTimeoutError';
  }
}

const wait = async (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

// A 4xx other than 429 means CHOMP rejected the request itself, so polling again won't fix it.
const isRejectedRequest = (error: unknown) => {
  const { httpStatus } = (error ?? {}) as { httpStatus?: unknown };
  return (
    typeof httpStatus === 'number' &&
    httpStatus >= 400 &&
    httpStatus < 500 &&
    httpStatus !== 429
  );
};

const waitForMigrationToFinish = async (startedIn: number): Promise<void> => {
  let deadline = Date.now() + MIGRATION_POLL_TIMEOUT_MS;
  let completionGraceRemaining = MIGRATION_COMPLETION_GRACE_ATTEMPTS;
  for (;;) {
    if (startedIn !== generation) {
      return;
    }
    // Refresh does nothing while locked, so pause the poll and its timeout until unlock.
    if (!Engine.context.KeyringController.isUnlocked()) {
      await wait(MIGRATION_POLL_INTERVAL_MS);
      deadline += MIGRATION_POLL_INTERVAL_MS;
      continue;
    }
    try {
      await Engine.context.MoneyAccountLifecycleController.refresh();
    } catch (error) {
      // CHOMP keeps moving funds through a dropped request, so keep polling until the deadline.
      if (isRejectedRequest(error) || Date.now() >= deadline) {
        throw error;
      }
      await wait(MIGRATION_POLL_INTERVAL_MS);
      continue;
    }
    if (hasMigratedMoneyAccount()) {
      return;
    }
    if (isAnyMoneyAccountMigrating()) {
      // Still in flight: keep the full grace budget for when CHOMP leaves
      // `migrating`, so earlier not-migrating blips do not burn it.
      completionGraceRemaining = MIGRATION_COMPLETION_GRACE_ATTEMPTS;
    } else if (completionGraceRemaining <= 0) {
      return;
    } else {
      completionGraceRemaining -= 1;
    }
    if (Date.now() >= deadline) {
      throw new MigrationTimeoutError();
    }
    await wait(MIGRATION_POLL_INTERVAL_MS);
  }
};

const getFailedStep = (
  error: unknown,
  phase: MoneyMfaSetupFailedStep,
): MoneyMfaSetupFailedStep => {
  if (error instanceof MigrationTimeoutError) {
    return 'funds_transfer_timeout';
  }
  if (error instanceof BindingMigrationRefusedError) {
    return 'binding_migration_refused';
  }
  return phase;
};

const setStatus = (next: MoneyAccountMigrationStatus) => {
  status = next;
  StorageWrapper.setItem(MONEY_ACCOUNT_MIGRATION_STORAGE_KEY, next).catch(
    (error: Error) => Logger.error(error, 'Money migration status not saved'),
  );
  listeners.forEach((listener) => listener());
};

export const moneyAccountMigration = {
  getStatus: (): MoneyAccountMigrationStatus => status,
  subscribe: (listener: () => void) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
  start: async (trigger: MoneyMfaSetupTrigger = 'turn_on'): Promise<void> => {
    const startedIn = generation;
    const attempt = failedAttempts + 1;
    const startedAt = Date.now();
    let phase: MoneyMfaSetupFailedStep = 'start_migration';
    setStatus('migrating');
    trackMoneyMfaSetupStatus({ status: 'started', trigger, attempt });
    const setupTrace = trace({
      name: TraceName.MoneyMfaSetup,
      op: TraceOperation.MoneyMfaSetup,
      tags: { trigger, attempt },
      maxLifetimeMs: MIGRATION_POLL_TIMEOUT_MS + 60_000,
    });
    try {
      await trace(
        {
          name: TraceName.MoneyMfaMigrationStart,
          op: TraceOperation.MoneyMfaSetup,
          parentContext: setupTrace,
        },
        async () => startMigrationUnlessDone(),
      );
      phase = 'funds_transfer_status';
      await trace(
        {
          name: TraceName.MoneyMfaMigrationTransfer,
          op: TraceOperation.MoneyMfaSetup,
          parentContext: setupTrace,
        },
        async () => waitForMigrationToFinish(startedIn),
      );
      if (startedIn !== generation) {
        throw new Error('Money account migration was cancelled');
      }
      if (!hasMigratedMoneyAccount()) {
        throw new Error(
          'Money account migration finished without an MFA account',
        );
      }
    } catch (error) {
      if (startedIn === generation) {
        const upgradeFailure = getMoneyUpgradeStepFailure(error);
        const failedStep = upgradeFailure?.step ?? getFailedStep(error, phase);
        const errorName = getErrorName(upgradeFailure?.cause ?? error);
        const isTerminal = upgradeFailure?.isTerminal ?? false;
        const durationMs = Date.now() - startedAt;
        failedAttempts += 1;
        Logger.error(error as Error, {
          tags: {
            feature: 'money-mfa',
            money_mfa_failed_step: failedStep,
            money_mfa_trigger: trigger,
          },
          context: {
            name: 'money_mfa_setup',
            data: {
              attempt,
              duration_ms: durationMs,
              is_terminal: isTerminal,
              error_name: errorName,
            },
          },
        });
        trackMoneyMfaSetupStatus({
          status: 'failed',
          trigger,
          attempt,
          duration_ms: durationMs,
          failed_step: failedStep,
          error_name: errorName,
          is_terminal: isTerminal,
        });
        endTrace({
          name: TraceName.MoneyMfaSetup,
          status: 'error',
          data: { failed_step: failedStep },
        });
        setStatus('failed');
      } else {
        endTrace({ name: TraceName.MoneyMfaSetup, status: 'error' });
      }
      throw error;
    }
    failedAttempts = 0;
    trackMoneyMfaSetupStatus({
      status: 'completed',
      trigger,
      attempt,
      duration_ms: Date.now() - startedAt,
    });
    endTrace({ name: TraceName.MoneyMfaSetup, status: 'ok' });
    setStatus('done');
  },
  // A timed-out run can still finish on CHOMP; returns whether it did.
  recheckFailed: async (): Promise<boolean> => {
    if (status !== 'failed') {
      return false;
    }
    const startedIn = generation;
    await Engine.context.MoneyAccountLifecycleController.refresh();
    if (
      startedIn !== generation ||
      status !== 'failed' ||
      isAnyMoneyAccountMigrating() ||
      !hasMigratedMoneyAccount()
    ) {
      return false;
    }
    failedAttempts = 0;
    setStatus('done');
    return true;
  },
  reset: () => {
    generation += 1;
    failedAttempts = 0;
    status = 'not_started';
    listeners.forEach((listener) => listener());
  },
  clear: async () => {
    generation += 1;
    failedAttempts = 0;
    status = 'not_started';
    listeners.forEach((listener) => listener());
    await StorageWrapper.removeItem(MONEY_ACCOUNT_MIGRATION_STORAGE_KEY);
  },
};
