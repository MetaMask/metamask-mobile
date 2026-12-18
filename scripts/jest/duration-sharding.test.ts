import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  MIN_RECORDED_SUITE_MS,
  assignDurationShards,
  buildSuiteDurationSnapshot,
  estimateSuiteWeight,
  getSuiteType,
} from './duration-sharding.mjs';
import {
  collectMeasurements,
  parseArgs,
} from './refresh-suite-durations.mjs';

const REPO_ROOT = path.resolve(__dirname, '..', '..');

describe('assignDurationShards', () => {
  it('places every entry on exactly one shard', () => {
    const entries = Array.from({ length: 37 }, (_, id) => ({
      id,
      key: `suite-${id}.test.ts`,
      weight: (id * 7919) % 101,
    }));

    const shards = assignDurationShards(entries, 10);
    const placed = shards.flat().sort((a, b) => a - b);

    expect(shards).toHaveLength(10);
    expect(placed).toEqual(entries.map((entry) => entry.id));
  });

  it('keeps the spread between shard loads within the heaviest entry', () => {
    const weights = [900, 800, 700, 600, 500, 400, 300, 200, 100, 50, 50, 25];
    const entries = weights.map((weight, id) => ({
      id,
      key: `suite-${id}.test.ts`,
      weight,
    }));

    const shards = assignDurationShards(entries, 4);
    const loads = shards.map((ids) =>
      ids.reduce((sum, id) => sum + weights[id], 0),
    );

    expect(Math.max(...loads) - Math.min(...loads)).toBeLessThanOrEqual(
      Math.max(...weights),
    );
  });

  it('does not stack contiguous heavy suites on one shard', () => {
    const weights = [1000, 1000, 1000, 1000, 1, 1, 1, 1];
    const entries = weights.map((weight, id) => ({
      id,
      key: `suite-${id}.test.ts`,
      weight,
    }));

    const loads = assignDurationShards(entries, 2).map((ids) =>
      ids.reduce((sum, id) => sum + weights[id], 0),
    );

    expect(Math.max(...loads)).toBe(2002);
  });

  it('is deterministic regardless of input order', () => {
    const entries = [
      { id: 0, key: 'b.test.ts', weight: 10 },
      { id: 1, key: 'a.test.ts', weight: 10 },
      { id: 2, key: 'c.test.ts', weight: 5 },
    ];

    const forward = assignDurationShards(entries, 2);
    const reversed = assignDurationShards([...entries].reverse(), 2);

    expect(reversed).toEqual(forward);
  });

  it('returns empty shards when there are more shards than entries', () => {
    const shards = assignDurationShards(
      [{ id: 0, key: 'only.test.ts', weight: 1 }],
      3,
    );

    expect(shards).toEqual([[0], [], []]);
  });

  it.each([0, -1, 1.5, Number.NaN])(
    'rejects an invalid shard count of %p',
    (shardCount) => {
      expect(() => assignDurationShards([], shardCount)).toThrow(
        'shardCount must be a positive integer',
      );
    },
  );
});

describe('getSuiteType', () => {
  it.each([
    ['app/components/Foo.test.tsx', 'unit'],
    ['app/components/Foo.view.test.tsx', 'view'],
    ['app/components/Foo.view.ios.test.tsx', 'view'],
    ['app/controllers/Foo.integration.test.ts', 'integration'],
  ])('classifies %s as %s', (key, expected) => {
    expect(getSuiteType(key)).toBe(expected);
  });
});

describe('estimateSuiteWeight', () => {
  const snapshot = {
    fallbackMsPerKiB: 100,
    fallbackMsPerKiBByType: {
      unit: 80,
      view: 400,
      integration: 250,
    },
    suiteMs: { 'app/known.test.ts': 4321 },
  };

  it('uses the recorded duration when the suite is in the snapshot', () => {
    const weight = estimateSuiteWeight(
      { key: 'app/known.test.ts', sizeBytes: 999_999 },
      snapshot,
    );

    expect(weight).toBe(4321);
  });

  it('uses the per-suite-type fallback rate when available', () => {
    expect(
      estimateSuiteWeight(
        { key: 'app/new.test.ts', sizeBytes: 10 * 1024 },
        snapshot,
      ),
    ).toBe(800);
    expect(
      estimateSuiteWeight(
        { key: 'app/new.view.test.tsx', sizeBytes: 10 * 1024 },
        snapshot,
      ),
    ).toBe(4000);
    expect(
      estimateSuiteWeight(
        { key: 'app/new.integration.test.ts', sizeBytes: 10 * 1024 },
        snapshot,
      ),
    ).toBe(2500);
  });

  it('falls back to the global rate when the suite type has no dedicated rate', () => {
    const weight = estimateSuiteWeight(
      { key: 'app/new.test.ts', sizeBytes: 10 * 1024 },
      { fallbackMsPerKiB: 100, suiteMs: {} },
    );

    expect(weight).toBe(1000);
  });

  it('ignores prototype properties when looking up recorded durations', () => {
    const weight = estimateSuiteWeight(
      { key: 'toString', sizeBytes: 10 * 1024 },
      { fallbackMsPerKiB: 100, suiteMs: {} },
    );

    expect(weight).toBe(1000);
  });

  it('never returns a weight below one millisecond', () => {
    const weight = estimateSuiteWeight(
      { key: 'app/empty.test.ts', sizeBytes: 0 },
      snapshot,
    );

    expect(weight).toBe(1);
  });
});

describe('buildSuiteDurationSnapshot', () => {
  it('stores only suites at or above the recording threshold', () => {
    const snapshot = buildSuiteDurationSnapshot([
      {
        key: 'app/slow.test.ts',
        durationMs: MIN_RECORDED_SUITE_MS,
        sizeBytes: 1024,
      },
      {
        key: 'app/fast.test.ts',
        durationMs: MIN_RECORDED_SUITE_MS - 1,
        sizeBytes: 1024,
      },
    ]);

    expect(snapshot.suiteMs).toEqual({
      'app/slow.test.ts': MIN_RECORDED_SUITE_MS,
    });
  });

  it('calibrates the size fallback on the suites that are not recorded', () => {
    const snapshot = buildSuiteDurationSnapshot([
      {
        key: 'app/slow.test.ts',
        durationMs: MIN_RECORDED_SUITE_MS * 10,
        sizeBytes: 1024,
      },
      { key: 'app/a.test.ts', durationMs: 1000, sizeBytes: 1024 },
      { key: 'app/b.test.ts', durationMs: 3000, sizeBytes: 3 * 1024 },
    ]);

    expect(snapshot.fallbackMsPerKiB).toBe(1000);
  });

  it('calibrates the size fallback on every suite when all are recorded', () => {
    const snapshot = buildSuiteDurationSnapshot([
      {
        key: 'app/a.test.ts',
        durationMs: MIN_RECORDED_SUITE_MS * 3,
        sizeBytes: 1024,
      },
      {
        key: 'app/b.test.ts',
        durationMs: MIN_RECORDED_SUITE_MS,
        sizeBytes: 3 * 1024,
      },
    ]);

    expect(snapshot.fallbackMsPerKiB).toBe(MIN_RECORDED_SUITE_MS);
  });

  it('writes recorded keys in sorted order with rounded durations', () => {
    const snapshot = buildSuiteDurationSnapshot([
      {
        key: 'app/z.test.ts',
        durationMs: MIN_RECORDED_SUITE_MS + 0.6,
        sizeBytes: 1024,
      },
      {
        key: 'app/a.test.ts',
        durationMs: MIN_RECORDED_SUITE_MS + 0.4,
        sizeBytes: 1024,
      },
    ]);

    expect(Object.keys(snapshot.suiteMs)).toEqual([
      'app/a.test.ts',
      'app/z.test.ts',
    ]);
    expect(snapshot.suiteMs['app/z.test.ts']).toBe(MIN_RECORDED_SUITE_MS + 1);
  });

  it('calibrates separate fallback rates per suite type', () => {
    const snapshot = buildSuiteDurationSnapshot([
      { key: 'app/a.test.ts', durationMs: 100, sizeBytes: 1024 },
      { key: 'app/b.view.test.tsx', durationMs: 2000, sizeBytes: 2 * 1024 },
      {
        key: 'app/c.integration.test.ts',
        durationMs: 1500,
        sizeBytes: 3 * 1024,
      },
    ]);

    expect(snapshot.fallbackMsPerKiBByType).toEqual({
      integration: 500,
      unit: 100,
      view: 1000,
    });
  });

  it('reports a zero fallback when there is nothing to calibrate from', () => {
    expect(buildSuiteDurationSnapshot([])).toEqual({
      fallbackMsPerKiB: 0,
      suiteMs: {},
    });
  });
});

describe('collectMeasurements', () => {
  const root = '/ci/checkout';
  const suite = (
    name: string,
    startTime: number,
    endTime: number,
    status = 'passed',
  ) => ({ name, startTime, endTime, status });

  let dir: string;

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jest-durations-'));
  });

  afterEach(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('averages a suite across reports', () => {
    const first = path.join(dir, 'first.json');
    const second = path.join(dir, 'second.json');
    fs.writeFileSync(
      first,
      JSON.stringify({
        testResults: [suite(`${root}/app/a.test.ts`, 0, 1000)],
      }),
    );
    fs.writeFileSync(
      second,
      JSON.stringify({
        testResults: [suite(`${root}/app/a.test.ts`, 0, 3000)],
      }),
    );

    expect(collectMeasurements([first, second], root, REPO_ROOT)).toEqual([
      { key: 'app/a.test.ts', durationMs: 2000, sizeBytes: 0 },
    ]);
  });

  it('skips out-of-root, root, failed, negative, and missing-time entries', () => {
    const report = path.join(dir, 'report.json');
    fs.writeFileSync(
      report,
      JSON.stringify({
        testResults: [
          suite(`${root}/app/valid.test.ts`, 0, 1500),
          suite('/elsewhere/b.test.ts', 0, 5000),
          suite(root, 0, 5000),
          suite(`${root}/app/failed.test.ts`, 0, 30000, 'failed'),
          suite(`${root}/app/negative.test.ts`, 5000, 1000),
          { name: `${root}/app/missing-times.test.ts`, status: 'passed' },
        ],
      }),
    );

    expect(collectMeasurements([report], root, REPO_ROOT)).toEqual([
      { key: 'app/valid.test.ts', durationMs: 1500, sizeBytes: 0 },
    ]);
  });
});

describe('parseArgs', () => {
  it('reads the root and the report paths', () => {
    expect(parseArgs(['--root', '/ci/root', 'a.json', 'b.json'])).toEqual({
      root: path.resolve('/ci/root'),
      reports: ['a.json', 'b.json'],
    });
  });

  it('requires a root', () => {
    expect(() => parseArgs(['a.json'])).toThrow('Missing required --root');
  });

  it('requires at least one report', () => {
    expect(() => parseArgs(['--root', '/ci/root'])).toThrow(
      'Pass at least one jest-results.json path',
    );
  });
});
