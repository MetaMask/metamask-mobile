/**
 * Unit coverage: the stress helpers' gating, tagging, and delay semantics.
 * This is harness behavior, not a screen or a device journey. The helpers
 * read their gate per call, so each test flips the env and restores it.
 */

import {
  type ImplementationSettingMock,
  isStressEnabled,
  stressSettleResult,
  stressWrapImplementation,
  stressWrapMockImplementationSetters,
} from './stress';

const envBackup: Record<string, string | undefined> = {};

const setStressEnv = (values: Record<string, string | undefined>): void => {
  envBackup.CV_FLAKINESS_STRESS = process.env.CV_FLAKINESS_STRESS;
  envBackup.CV_FLAKINESS_STRESS_MAX_DELAY_MS =
    process.env.CV_FLAKINESS_STRESS_MAX_DELAY_MS;
  for (const [key, value] of Object.entries(values)) {
    if (value === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = value;
    }
  }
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
});

describe('stress helpers', () => {
  it('passes results and implementations through untouched when disabled', () => {
    setStressEnv({ CV_FLAKINESS_STRESS: undefined });

    expect(isStressEnabled()).toBe(false);

    const pending = Promise.resolve('value');
    expect(stressSettleResult(pending)).toBe(pending);

    const implementation = async (): Promise<string> => 'value';
    expect(stressWrapImplementation(implementation)).toBe(implementation);
  });

  beforeEach(() => {
    setStressEnv({
      CV_FLAKINESS_STRESS: '1',
      CV_FLAKINESS_STRESS_MAX_DELAY_MS: '30',
    });
  });

  it('delays thenable results and keeps synchronous values synchronous', async () => {
    expect(isStressEnabled()).toBe(true);

    const syncValue = { marker: true };
    expect(stressSettleResult(syncValue)).toBe(syncValue);
    expect(stressSettleResult(undefined)).toBeUndefined();

    await expect(stressSettleResult(Promise.resolve('late'))).resolves.toBe(
      'late',
    );
    await expect(
      stressSettleResult(Promise.reject(new Error('still rejects'))),
    ).rejects.toThrow('still rejects');
  });

  it('never delays a promise that already carries the stress delay', async () => {
    const once = stressSettleResult(Promise.resolve('inner'));
    // A layered test implementation calls a wrapped one; the outer settle
    // must return the already-delayed promise, not delay the chain again.
    expect(stressSettleResult(once)).toBe(once);
    await expect(once).resolves.toBe('inner');
  });

  it('routes later mock implementations through the same delay', async () => {
    const mock = jest.fn(async (): Promise<string> => 'base');
    stressWrapMockImplementationSetters(
      mock as unknown as ImplementationSettingMock,
    );

    // Each shorthand still returns the mock, so calls chain like native Jest.
    expect(mock.mockResolvedValue('resolved')).toBe(mock);
    await expect(mock()).resolves.toBe('resolved');
    expect(mock.mock.calls).toHaveLength(1);
    expect(mock.mockRejectedValue(new Error('no'))).toBe(mock);

    mock.mockReset();
    expect(mock.mock.calls).toHaveLength(0);
  });
});
