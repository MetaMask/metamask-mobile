/**
 * Unit coverage: the stress helpers' gating, tagging, and delay semantics.
 * This is harness behavior, not a screen or a device journey. The helpers
 * read their gate per call, so each test flips the env and restores it.
 */

import {
  type ImplementationSettingMock,
  isStressEnabled,
  stressSettleResult,
  stressWrapDeepImplementationSetters,
  stressWrapImplementation,
  stressWrapMockImplementationSetters,
} from './stress';

const STRESS_VARS = ['CV_FLAKINESS_STRESS', 'CV_FLAKINESS_STRESS_MAX_DELAY_MS'];
const envBackup: Record<string, string | undefined> = {};

const setStressEnv = (values: Record<string, string | undefined>): void => {
  for (const key of STRESS_VARS) {
    envBackup[key] = process.env[key];
  }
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

describe('stress helpers (stress disabled)', () => {
  it('passes results and implementations through untouched', () => {
    setStressEnv({ CV_FLAKINESS_STRESS: undefined });

    expect(isStressEnabled()).toBe(false);

    const pending = Promise.resolve('value');
    expect(stressSettleResult(pending)).toBe(pending);

    const implementation = async (): Promise<string> => 'value';
    expect(stressWrapImplementation(implementation)).toBe(implementation);
    expect(stressWrapImplementation(undefined)).toBeUndefined();
  });
});

describe('stress helpers (stress enabled)', () => {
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

    mock.mockResolvedValue('resolved');
    await expect(mock()).resolves.toBe('resolved');
    expect(mock.mock.calls).toHaveLength(1);

    mock.mockReset();
    expect(mock.mock.calls).toHaveLength(0);
  });

  it('wraps the jest mocks reachable from a plain object', async () => {
    const service = {
      read: jest.fn(async (): Promise<string> => 'service'),
      sync(): string {
        return 'plain';
      },
      nested: { deep: jest.fn(async (): Promise<string> => 'deep') },
    };
    stressWrapDeepImplementationSetters({ context: { service } });

    service.read.mockResolvedValue('later');
    await expect(service.read()).resolves.toBe('later');
    // Depth 2 is the wrap limit: nested jest mocks stay native.
    (service.nested.deep as jest.Mock).mockResolvedValue('nested');
    await expect(service.nested.deep()).resolves.toBe('nested');
    expect(service.sync()).toBe('plain');
  });
});
