/**
 * Unit coverage: the stress helpers' gating, tagging, and delay semantics.
 * This is harness behavior, not a screen or a device journey.
 */

import {
  isStressEnabled,
  stressSettleResult,
  stressWrapDeepImplementationSetters,
  stressWrapImplementation,
  stressWrapMockImplementationSetters,
} from './stress';

const envBackup: Record<string, string | undefined> = {};

const withStressEnv = (
  values: Record<string, string | undefined>,
  run: () => void | Promise<void>,
): void => {
  for (const [key, value] of Object.entries(values)) {
    envBackup[key] = process.env[key];
    if (value === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = value;
    }
  }
  // The module reads the env once at import; each scenario needs a fresh copy.
  jest.resetModules();
};

afterEach(() => {
  for (const [key, value] of Object.entries(envBackup)) {
    if (value === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = value;
    }
  }
  for (const key of Object.keys(envBackup)) {
    delete envBackup[key];
  }
  jest.resetModules();
});

const loadStressModule = async () => import('./stress');

describe('stress helpers (stress disabled)', () => {
  it('passes results and implementations through untouched', async () => {
    withStressEnv({ CV_FLAKINESS_STRESS: undefined }, () => {});
    const stress = await loadStressModule();

    expect(stress.isStressEnabled()).toBe(false);

    const pending = Promise.resolve('value');
    expect(stress.stressSettleResult(pending)).toBe(pending);

    const implementation = () => Promise.resolve('value');
    expect(stress.stressWrapImplementation(implementation)).toBe(
      implementation,
    );
    expect(stress.stressWrapImplementation(undefined)).toBeUndefined();
  });
});

describe('stress helpers (stress enabled)', () => {
  it('delays thenable results and keeps synchronous values synchronous', async () => {
    withStressEnv(
      { CV_FLAKINESS_STRESS: '1', CV_FLAKINESS_STRESS_MAX_DELAY_MS: '30' },
      () => {},
    );
    const stress = await loadStressModule();

    expect(stress.isStressEnabled()).toBe(true);

    const syncValue = { marker: true };
    expect(stress.stressSettleResult(syncValue)).toBe(syncValue);
    expect(stress.stressSettleResult(undefined)).toBeUndefined();

    await expect(
      stress.stressSettleResult(Promise.resolve('late')),
    ).resolves.toBe('late');
    await expect(
      stress.stressSettleResult(Promise.reject(new Error('still rejects'))),
    ).rejects.toThrow('still rejects');
  });

  it('never delays a promise that already carries the stress delay', async () => {
    withStressEnv(
      { CV_FLAKINESS_STRESS: '1', CV_FLAKINESS_STRESS_MAX_DELAY_MS: '30' },
      () => {},
    );
    const stress = await loadStressModule();

    const once = stress.stressSettleResult(Promise.resolve('inner'));
    // A layered test implementation calls a wrapped one; the outer settle
    // must return the already-delayed promise, not delay the chain again.
    expect(stress.stressSettleResult(once)).toBe(once);
    await expect(once).resolves.toBe('inner');
  });

  it('routes later mock implementations through the same delay', async () => {
    withStressEnv(
      { CV_FLAKINESS_STRESS: '1', CV_FLAKINESS_STRESS_MAX_DELAY_MS: '30' },
      () => {},
    );
    const stress = await loadStressModule();

    const mock = jest.fn(() => 'base');
    stress.stressWrapMockImplementationSetters(
      mock as unknown as Parameters<
        typeof stress.stressWrapMockImplementationSetters
      >[0],
    );

    mock.mockResolvedValue('resolved');
    await expect(mock()).resolves.toBe('resolved');
    expect(mock.mock.calls).toHaveLength(1);

    mock.mockReset();
    expect(mock.mock.calls).toHaveLength(0);
  });

  it('wraps the jest mocks reachable from a plain object', async () => {
    withStressEnv(
      { CV_FLAKINESS_STRESS: '1', CV_FLAKINESS_STRESS_MAX_DELAY_MS: '30' },
      () => {},
    );
    const stress = await loadStressModule();

    const service = {
      read: jest.fn(() => Promise.resolve('service')),
      sync() {
        return 'plain';
      },
      nested: { deep: jest.fn(() => Promise.resolve('deep')) },
    };
    stress.stressWrapDeepImplementationSetters({ context: { service } });

    service.read.mockResolvedValue('later');
    await expect(service.read()).resolves.toBe('later');
    // Depth 2 is the wrap limit: nested jest mocks stay native.
    (service.nested.deep as jest.Mock).mockResolvedValue('nested');
    await expect(service.nested.deep()).resolves.toBe('nested');
    expect(service.sync()).toBe('plain');
  });
});
