import Engine from '../../../core/Engine';
import StorageWrapper from '../../../store/storage-wrapper';
import {
  MIGRATION_COMPLETION_GRACE_ATTEMPTS,
  MIGRATION_POLL_INTERVAL_MS,
  MIGRATION_POLL_TIMEOUT_MS,
  MONEY_ACCOUNT_MIGRATION_STORAGE_KEY,
  moneyAccountMigration,
} from './moneyAccountMigration';
import Logger from '../../../util/Logger';
import { trackMoneyMfaSetupStatus } from '../../../util/analytics/moneyMfaTracking';
import { endTrace, TraceName } from '../../../util/trace';

jest.mock('../../../store/storage-wrapper', () => ({
  __esModule: true,
  default: {
    getItem: jest.fn(async () => Promise.resolve(null)),
    getItemSync: jest.fn(() => null),
    setItem: jest.fn(async () => Promise.resolve()),
  },
}));

jest.mock('../../../core/Engine', () => ({
  __esModule: true,
  default: {
    context: {
      KeyringController: { isUnlocked: jest.fn() },
      MoneyAccountLifecycleController: {
        startMigration: jest.fn(),
        refresh: jest.fn(),
        state: { moneyAccounts: {} },
      },
    },
  },
}));

jest.mock('../../../util/Logger', () => ({
  __esModule: true,
  default: { error: jest.fn() },
}));

jest.mock('../../../util/analytics/moneyMfaTracking', () => ({
  ...jest.requireActual('../../../util/analytics/moneyMfaTracking'),
  trackMoneyMfaSetupStatus: jest.fn(),
}));

jest.mock('../../../util/trace', () => ({
  ...jest.requireActual('../../../util/trace'),
  trace: jest.fn((_request: unknown, fn?: () => unknown) =>
    fn ? fn() : { name: 'parent' },
  ),
  endTrace: jest.fn(),
}));

const mockTrackStatus = jest.mocked(trackMoneyMfaSetupStatus);
const mockEndTrace = jest.mocked(endTrace);
const mockLoggerError = jest.mocked(Logger.error);

const upgradeStepError = (step: string, terminal = false) =>
  Object.assign(new Error(`Money Account upgrade failed at step "${step}"`), {
    name: 'MoneyAccountUpgradeStepError',
    step,
    terminal,
    cause: Object.assign(new Error('unauthorized'), { name: 'HttpError' }),
  });

const mockSetItem = jest.mocked(StorageWrapper.setItem);
const mockGetItemSync = jest.mocked(StorageWrapper.getItemSync);
const mockStartMigration = jest.mocked(
  Engine.context.MoneyAccountLifecycleController.startMigration,
);
const mockRefresh = jest.mocked(
  Engine.context.MoneyAccountLifecycleController.refresh,
);
const mockIsUnlocked = jest.mocked(Engine.context.KeyringController.isUnlocked);
interface MockLifecycleState {
  moneyAccounts: Record<
    string,
    { type: string; identity?: { migration: null } }
  >;
  bindingMigrations?: {
    migrationId: `0x${string}`;
    previousAddress: `0x${string}`;
    currentAddress: `0x${string}`;
    migrators: Record<
      string,
      {
        phase: 'afterLink' | 'afterDone';
        status: 'pending' | 'completed';
        details: null;
        lastResult: null;
        lastError: null;
      }
    >;
  } | null;
}
const setLifecycleState = (patch: Partial<MockLifecycleState>) => {
  const current = Engine.context.MoneyAccountLifecycleController
    .state as unknown as MockLifecycleState;
  Engine.context.MoneyAccountLifecycleController.state = {
    ...current,
    ...patch,
  } as unknown as typeof Engine.context.MoneyAccountLifecycleController.state;
};
const setMoneyAccountType = (type: string) => {
  setLifecycleState({
    moneyAccounts: {
      '0xabc': { type, identity: { migration: null } },
    },
  });
};
const setPendingBindingMigration = (phase: 'afterLink' | 'afterDone') => {
  setLifecycleState({
    bindingMigrations: {
      migrationId: '0x1',
      previousAddress: '0xabc',
      currentAddress: '0xdef',
      migrators: {
        'money-account-plus-payer': {
          phase,
          status: 'pending',
          details: null,
          lastResult: null,
          lastError: null,
        },
      },
    },
  });
};

describe('moneyAccountMigration', () => {
  beforeEach(() => {
    // Not yet MFA: turn_on must call startMigration. Completing migration
    // marks the account MFA so wait/finish succeeds without grace polls.
    setLifecycleState({ bindingMigrations: null });
    setMoneyAccountType('sfa');
    mockStartMigration.mockReset();
    mockStartMigration.mockImplementation(async () => {
      setMoneyAccountType('mfa');
    });
    mockRefresh.mockReset();
    mockRefresh.mockResolvedValue(undefined);
    mockIsUnlocked.mockReturnValue(true);
  });

  afterEach(() => {
    moneyAccountMigration.reset();
    jest.clearAllMocks();
    jest.useRealTimers();
  });

  it('starts as not started', () => {
    expect(moneyAccountMigration.getStatus()).toBe('not_started');
  });

  it('starts the Money account migration in the lifecycle controller', async () => {
    await moneyAccountMigration.start();

    expect(mockRefresh).toHaveBeenCalled();
    expect(mockStartMigration).toHaveBeenCalledTimes(1);
    expect(moneyAccountMigration.getStatus()).toBe('done');
  });

  it('skips startMigration on turn_on when CHOMP already migrated the Money account', async () => {
    setMoneyAccountType('mfa');

    await moneyAccountMigration.start('turn_on');

    expect(mockRefresh).toHaveBeenCalled();
    expect(mockStartMigration).not.toHaveBeenCalled();
    expect(moneyAccountMigration.getStatus()).toBe('done');
  });

  it('finishes a resumed run without restarting when CHOMP already migrated the Money account', async () => {
    setMoneyAccountType('mfa');

    await moneyAccountMigration.start('resume');

    expect(mockRefresh).toHaveBeenCalled();
    expect(mockStartMigration).not.toHaveBeenCalled();
    expect(moneyAccountMigration.getStatus()).toBe('done');
  });

  it('skips startMigration when CHOMP is already migrating and polls until MFA', async () => {
    jest.useFakeTimers();
    setMoneyAccountType('migrating');
    mockRefresh
      .mockResolvedValueOnce(undefined)
      .mockImplementationOnce(async () => {
        setMoneyAccountType('mfa');
      });

    const run = moneyAccountMigration.start('resume');
    await jest.advanceTimersByTimeAsync(MIGRATION_POLL_INTERVAL_MS);
    await run;

    expect(mockStartMigration).not.toHaveBeenCalled();
    expect(moneyAccountMigration.getStatus()).toBe('done');
    jest.useRealTimers();
  });

  it('skips startMigration on turn_on when CHOMP is already migrating', async () => {
    jest.useFakeTimers();
    setMoneyAccountType('migrating');
    mockRefresh
      .mockResolvedValueOnce(undefined)
      .mockImplementationOnce(async () => {
        setMoneyAccountType('mfa');
      });

    const run = moneyAccountMigration.start('turn_on');
    await jest.advanceTimersByTimeAsync(MIGRATION_POLL_INTERVAL_MS);
    await run;

    expect(mockStartMigration).not.toHaveBeenCalled();
    expect(moneyAccountMigration.getStatus()).toBe('done');
    jest.useRealTimers();
  });

  it('starts a resumed run that CHOMP has not started', async () => {
    setMoneyAccountType('sfa');
    mockStartMigration.mockImplementationOnce(async () => {
      setMoneyAccountType('mfa');
    });

    await moneyAccountMigration.start('resume');

    expect(mockStartMigration).toHaveBeenCalledTimes(1);
    expect(moneyAccountMigration.getStatus()).toBe('done');
  });

  it('is migrating while the lifecycle controller migrates', async () => {
    let finish: () => void = () => undefined;
    // Promise must exist before start() awaits refresh, so finish() is ready.
    mockStartMigration.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = () => {
          setMoneyAccountType('mfa');
          resolve(undefined);
        };
      }),
    );

    const promise = moneyAccountMigration.start();

    expect(moneyAccountMigration.getStatus()).toBe('migrating');
    finish();
    await promise;
    expect(moneyAccountMigration.getStatus()).toBe('done');
  });

  it('fails and rejects when the migration fails', async () => {
    const error = new Error('Money Account migration is not available');
    mockStartMigration.mockReset();
    mockStartMigration.mockRejectedValueOnce(error);

    await expect(moneyAccountMigration.start()).rejects.toThrow(error);

    expect(moneyAccountMigration.getStatus()).toBe('failed');
  });

  it('rejects without saving a result when reset during the migration', async () => {
    let finish: () => void = () => undefined;
    mockStartMigration.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = () => {
          setMoneyAccountType('mfa');
          resolve(undefined);
        };
      }),
    );
    const promise = moneyAccountMigration.start();
    moneyAccountMigration.reset();
    mockSetItem.mockClear();

    finish();

    await expect(promise).rejects.toThrow('cancelled');
    expect(moneyAccountMigration.getStatus()).toBe('not_started');
    expect(mockSetItem).not.toHaveBeenCalled();
  });

  it('saves each status and notifies subscribers', async () => {
    const listener = jest.fn();
    moneyAccountMigration.subscribe(listener);

    await moneyAccountMigration.start();

    expect(mockSetItem).toHaveBeenCalledWith(
      MONEY_ACCOUNT_MIGRATION_STORAGE_KEY,
      'migrating',
    );
    expect(mockSetItem).toHaveBeenCalledWith(
      MONEY_ACCOUNT_MIGRATION_STORAGE_KEY,
      'done',
    );
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it.each(['migrating', 'done', 'failed'] as const)(
    'reads a saved %s status at startup',
    (saved) => {
      mockGetItemSync.mockReturnValueOnce(saved);

      jest.isolateModules(() => {
        const { moneyAccountMigration: fresh } = jest.requireActual<
          typeof import('./moneyAccountMigration')
        >('./moneyAccountMigration');

        expect(fresh.getStatus()).toBe(saved);
      });
    },
  );

  it('ignores an unknown saved status', () => {
    mockGetItemSync.mockReturnValueOnce('paused');

    jest.isolateModules(() => {
      const { moneyAccountMigration: fresh } = jest.requireActual<
        typeof import('./moneyAccountMigration')
      >('./moneyAccountMigration');

      expect(fresh.getStatus()).toBe('not_started');
    });
  });

  it('refreshes until the Money account is no longer migrating', async () => {
    jest.useFakeTimers();
    setMoneyAccountType('migrating');
    mockStartMigration.mockImplementationOnce(async () => undefined);
    // startMigrationUnlessDone refresh, then poll refresh that lands MFA.
    mockRefresh
      .mockResolvedValueOnce(undefined)
      .mockImplementationOnce(async () => {
        setMoneyAccountType('mfa');
      });

    const run = moneyAccountMigration.start();
    await jest.advanceTimersByTimeAsync(MIGRATION_POLL_INTERVAL_MS);
    await run;

    expect(mockRefresh).toHaveBeenCalledTimes(2);
    expect(moneyAccountMigration.getStatus()).toBe('done');
    jest.useRealTimers();
  });

  it('waits through completion grace when migration stops before MFA is visible', async () => {
    jest.useFakeTimers();
    setMoneyAccountType('standard');
    mockStartMigration.mockImplementationOnce(async () => undefined);
    let refreshCount = 0;
    mockRefresh.mockImplementation(async () => {
      refreshCount += 1;
      // After startMigrationUnlessDone refresh + grace polls, MFA appears.
      if (refreshCount > MIGRATION_COMPLETION_GRACE_ATTEMPTS) {
        setMoneyAccountType('mfa');
      }
    });

    const run = moneyAccountMigration.start();
    await jest.advanceTimersByTimeAsync(
      MIGRATION_POLL_INTERVAL_MS * MIGRATION_COMPLETION_GRACE_ATTEMPTS,
    );
    await run;

    expect(moneyAccountMigration.getStatus()).toBe('done');
    expect(mockStartMigration).toHaveBeenCalledTimes(1);
    jest.useRealTimers();
  });

  it('restores completion grace when CHOMP reports migrating again', async () => {
    jest.useFakeTimers();
    setMoneyAccountType('standard');
    mockStartMigration.mockImplementationOnce(async () => undefined);
    // Poll refreshes after startMigrationUnlessDone:
    // 1–2: not-migrating blips burn grace; 3: migrating restores it;
    // 4–6: full grace window; 7: MFA visible.
    const pollTypes = [
      'standard',
      'standard',
      'migrating',
      'standard',
      'standard',
      'standard',
      'mfa',
    ] as const;
    let pollIndex = 0;
    mockRefresh
      .mockResolvedValueOnce(undefined)
      .mockImplementation(async () => {
        if (pollIndex < pollTypes.length) {
          setMoneyAccountType(pollTypes[pollIndex]);
          pollIndex += 1;
        }
      });

    const run = moneyAccountMigration.start();
    await jest.advanceTimersByTimeAsync(
      MIGRATION_POLL_INTERVAL_MS * pollTypes.length,
    );
    await run;

    expect(moneyAccountMigration.getStatus()).toBe('done');
    expect(mockStartMigration).toHaveBeenCalledTimes(1);
    jest.useRealTimers();
  });

  it('fails when the Money account is still migrating after the timeout', async () => {
    jest.useFakeTimers();
    setMoneyAccountType('migrating');
    mockStartMigration.mockImplementationOnce(async () => undefined);

    const result = moneyAccountMigration.start().catch((error: Error) => error);
    await jest.advanceTimersByTimeAsync(
      MIGRATION_POLL_TIMEOUT_MS + MIGRATION_POLL_INTERVAL_MS,
    );

    expect((await result) as Error).toHaveProperty(
      'message',
      'Money account migration did not finish in time',
    );

    expect(moneyAccountMigration.getStatus()).toBe('failed');
    jest.useRealTimers();
  });

  it('pauses polling and the timeout while the wallet is locked', async () => {
    jest.useFakeTimers();
    setMoneyAccountType('migrating');
    mockStartMigration.mockImplementationOnce(async () => undefined);
    mockIsUnlocked.mockReturnValue(false);

    const run = moneyAccountMigration.start();
    await jest.advanceTimersByTimeAsync(
      MIGRATION_POLL_TIMEOUT_MS + MIGRATION_POLL_INTERVAL_MS,
    );

    // Only the pre-start refresh ran; poll refreshes wait for unlock.
    expect(mockRefresh).toHaveBeenCalledTimes(1);
    expect(moneyAccountMigration.getStatus()).toBe('migrating');

    mockIsUnlocked.mockReturnValue(true);
    mockRefresh.mockImplementationOnce(async () => {
      setMoneyAccountType('mfa');
    });
    await jest.advanceTimersByTimeAsync(MIGRATION_POLL_INTERVAL_MS);
    await run;

    expect(moneyAccountMigration.getStatus()).toBe('done');
    jest.useRealTimers();
  });

  it('keeps polling when one refresh fails', async () => {
    jest.useFakeTimers();
    setMoneyAccountType('migrating');
    mockRefresh
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error('network'))
      .mockImplementationOnce(async () => {
        setMoneyAccountType('mfa');
      });

    const run = moneyAccountMigration.start();
    await jest.advanceTimersByTimeAsync(MIGRATION_POLL_INTERVAL_MS);
    await run;

    expect(moneyAccountMigration.getStatus()).toBe('done');
    jest.useRealTimers();
  });

  it('stops polling when CHOMP rejects the refresh with a 4xx', async () => {
    jest.useFakeTimers();
    setMoneyAccountType('migrating');
    mockRefresh
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(
        Object.assign(new Error('Unauthorized'), { httpStatus: 401 }),
      );

    const run = moneyAccountMigration.start().catch(() => undefined);
    await jest.advanceTimersByTimeAsync(0);
    await run;

    expect(mockRefresh).toHaveBeenCalledTimes(2);
    expect(moneyAccountMigration.getStatus()).toBe('failed');
    jest.useRealTimers();
  });

  it.each([408, 429])(
    'keeps polling when the refresh fails with HTTP %i',
    async (httpStatus) => {
      jest.useFakeTimers();
      setMoneyAccountType('migrating');
      mockRefresh
        .mockResolvedValueOnce(undefined)
        .mockRejectedValueOnce(
          Object.assign(new Error('Transient'), { httpStatus }),
        )
        .mockImplementationOnce(async () => {
          setMoneyAccountType('mfa');
        });

      const run = moneyAccountMigration.start();
      await jest.advanceTimersByTimeAsync(MIGRATION_POLL_INTERVAL_MS);
      await run;

      expect(moneyAccountMigration.getStatus()).toBe('done');
      jest.useRealTimers();
    },
  );

  it('marks a failed migration done when CHOMP finished it later', async () => {
    setMoneyAccountType('migrating');
    mockRefresh.mockRejectedValue(new Error('network'));
    jest.useFakeTimers();
    const run = moneyAccountMigration.start().catch(() => undefined);
    await jest.advanceTimersByTimeAsync(
      MIGRATION_POLL_TIMEOUT_MS + MIGRATION_POLL_INTERVAL_MS,
    );
    await run;
    jest.useRealTimers();
    mockRefresh.mockImplementation(async () => {
      setMoneyAccountType('mfa');
    });

    const finished = await moneyAccountMigration.recheckFailed();

    expect(finished).toBe(true);
    expect(moneyAccountMigration.getStatus()).toBe('done');
  });

  it('retries startMigration when migrating has unfinished binding migrations', async () => {
    setMoneyAccountType('migrating');
    setPendingBindingMigration('afterLink');
    mockStartMigration.mockImplementationOnce(async () => {
      setLifecycleState({ bindingMigrations: null });
      setMoneyAccountType('mfa');
    });

    await moneyAccountMigration.start('retry');

    expect(mockStartMigration).toHaveBeenCalledTimes(1);
    expect(moneyAccountMigration.getStatus()).toBe('done');
  });

  it('keeps a failed migration failed when binding migrations are still unfinished', async () => {
    setMoneyAccountType('standard');
    mockStartMigration.mockRejectedValueOnce(new Error('boom'));
    await moneyAccountMigration.start().catch(() => undefined);
    setMoneyAccountType('mfa');
    setPendingBindingMigration('afterDone');

    const finished = await moneyAccountMigration.recheckFailed();

    expect(finished).toBe(false);
    expect(moneyAccountMigration.getStatus()).toBe('failed');
  });

  it('keeps a failed migration failed while CHOMP is still migrating', async () => {
    setMoneyAccountType('standard');
    mockStartMigration.mockRejectedValueOnce(new Error('boom'));
    await moneyAccountMigration.start().catch(() => undefined);
    setMoneyAccountType('migrating');

    const finished = await moneyAccountMigration.recheckFailed();

    expect(finished).toBe(false);
    expect(moneyAccountMigration.getStatus()).toBe('failed');
  });

  it('fails when the migration finishes with unfinished binding migrations', async () => {
    jest.useFakeTimers();
    setMoneyAccountType('mfa');
    setPendingBindingMigration('afterDone');
    mockStartMigration.mockImplementationOnce(async () => undefined);

    const result = moneyAccountMigration.start().catch((error: Error) => error);
    await jest.advanceTimersByTimeAsync(
      MIGRATION_POLL_INTERVAL_MS * MIGRATION_COMPLETION_GRACE_ATTEMPTS,
    );

    await expect(result).resolves.toEqual(
      expect.objectContaining({
        message:
          'Money account migration finished with unfinished binding migrations',
      }),
    );

    expect(moneyAccountMigration.getStatus()).toBe('failed');
    jest.useRealTimers();
  });

  it('fails when the migration stops without an MFA Money account', async () => {
    jest.useFakeTimers();
    setMoneyAccountType('standard');
    mockStartMigration.mockImplementationOnce(async () => undefined);

    const result = moneyAccountMigration.start().catch((error: Error) => error);
    await jest.advanceTimersByTimeAsync(
      MIGRATION_POLL_INTERVAL_MS * MIGRATION_COMPLETION_GRACE_ATTEMPTS,
    );

    await expect(result).resolves.toEqual(
      expect.objectContaining({
        message: 'Money account migration finished without an MFA account',
      }),
    );

    expect(moneyAccountMigration.getStatus()).toBe('failed');
    jest.useRealTimers();
  });

  describe('tracking', () => {
    it('tracks started and completed with the trigger and attempt', async () => {
      await moneyAccountMigration.start('retry');

      expect(mockTrackStatus).toHaveBeenNthCalledWith(1, {
        status: 'started',
        trigger: 'retry',
        attempt: 1,
      });
      expect(mockTrackStatus).toHaveBeenNthCalledWith(2, {
        status: 'completed',
        trigger: 'retry',
        attempt: 1,
        duration_ms: expect.any(Number),
      });
      expect(mockEndTrace).toHaveBeenCalledWith({
        name: TraceName.MoneyMfaSetup,
        status: 'ok',
      });
    });

    it('tracks the upgrade step that failed and counts the next attempt', async () => {
      mockStartMigration.mockReset();
      mockStartMigration
        .mockRejectedValueOnce(upgradeStepError('associate-address'))
        .mockImplementationOnce(async () => {
          setMoneyAccountType('mfa');
        });

      await moneyAccountMigration.start().catch(() => undefined);
      await moneyAccountMigration.start('retry');

      expect(mockTrackStatus).toHaveBeenCalledWith({
        status: 'failed',
        trigger: 'turn_on',
        attempt: 1,
        duration_ms: expect.any(Number),
        failed_step: 'associate_address',
        error_name: 'HttpError',
        is_terminal: false,
      });
      expect(mockTrackStatus).toHaveBeenLastCalledWith(
        expect.objectContaining({ status: 'completed', attempt: 2 }),
      );
    });

    it('reports the failed step and trigger to Sentry', async () => {
      mockStartMigration.mockReset();
      mockStartMigration.mockRejectedValueOnce(
        upgradeStepError('register-intents', true),
      );

      await moneyAccountMigration.start().catch(() => undefined);

      expect(mockLoggerError).toHaveBeenCalledWith(expect.any(Error), {
        tags: {
          feature: 'money-mfa',
          money_mfa_failed_step: 'register_intents',
          money_mfa_trigger: 'turn_on',
        },
        context: {
          name: 'money_mfa_setup',
          data: expect.objectContaining({
            attempt: 1,
            is_terminal: true,
            error_name: 'HttpError',
          }),
        },
      });
      expect(mockEndTrace).toHaveBeenCalledWith({
        name: TraceName.MoneyMfaSetup,
        status: 'error',
        data: { failed_step: 'register_intents' },
      });
    });

    it('tracks start_migration when the failure names no upgrade step', async () => {
      mockStartMigration.mockReset();
      mockStartMigration.mockRejectedValueOnce(new Error('boom'));

      await moneyAccountMigration.start().catch(() => undefined);

      expect(mockTrackStatus).toHaveBeenLastCalledWith(
        expect.objectContaining({
          status: 'failed',
          failed_step: 'start_migration',
          error_name: 'Error',
        }),
      );
    });

    it('tracks funds_transfer_timeout when refreshing keeps failing until the timeout', async () => {
      jest.useFakeTimers();
      setMoneyAccountType('migrating');
      mockStartMigration.mockImplementationOnce(async () => undefined);
      // Pre-start refresh succeeds; every poll refresh in the funds_transfer phase fails.
      mockRefresh
        .mockResolvedValueOnce(undefined)
        .mockRejectedValue(new Error('network'));

      const run = moneyAccountMigration.start().catch(() => undefined);
      await jest.advanceTimersByTimeAsync(
        MIGRATION_POLL_TIMEOUT_MS + MIGRATION_POLL_INTERVAL_MS,
      );
      await run;
      jest.useRealTimers();

      expect(mockTrackStatus).toHaveBeenLastCalledWith(
        expect.objectContaining({
          failed_step: 'funds_transfer_timeout',
          error_name: 'MigrationTimeoutError',
        }),
      );
    });

    it('tracks funds_transfer_status when CHOMP rejects the refresh', async () => {
      setMoneyAccountType('migrating');
      mockStartMigration.mockImplementationOnce(async () => undefined);
      mockRefresh
        .mockResolvedValueOnce(undefined)
        .mockRejectedValueOnce(
          Object.assign(new Error('Unauthorized'), { httpStatus: 401 }),
        );

      await moneyAccountMigration.start().catch(() => undefined);

      expect(mockTrackStatus).toHaveBeenLastCalledWith(
        expect.objectContaining({ failed_step: 'funds_transfer_status' }),
      );
    });

    it('tracks funds_transfer_timeout when the transfer outlives the timeout', async () => {
      jest.useFakeTimers();
      setMoneyAccountType('migrating');
      mockStartMigration.mockImplementationOnce(async () => undefined);

      const run = moneyAccountMigration.start().catch(() => undefined);
      await jest.advanceTimersByTimeAsync(
        MIGRATION_POLL_TIMEOUT_MS + MIGRATION_POLL_INTERVAL_MS,
      );
      await run;

      expect(mockTrackStatus).toHaveBeenLastCalledWith(
        expect.objectContaining({
          failed_step: 'funds_transfer_timeout',
          error_name: 'MigrationTimeoutError',
        }),
      );
      jest.useRealTimers();
    });

    it('tracks no result when a reset cancels the migration', async () => {
      let finish: () => void = () => undefined;
      mockStartMigration.mockReturnValueOnce(
        new Promise((resolve) => {
          finish = () => {
            setMoneyAccountType('mfa');
            resolve(undefined);
          };
        }),
      );

      const run = moneyAccountMigration.start().catch(() => undefined);
      moneyAccountMigration.reset();
      finish();
      await run;

      expect(mockTrackStatus).toHaveBeenCalledTimes(1);
      expect(mockTrackStatus).toHaveBeenCalledWith(
        expect.objectContaining({ status: 'started' }),
      );
    });
  });
});
