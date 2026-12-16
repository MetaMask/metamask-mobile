import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Test } from '@jest/test-result';
import DurationTestSequencer from './jest-duration-sequencer';

const REPO_ROOT = path.resolve(__dirname, '..');

function makeTest(
  relativePath: string,
  options: { rootDir?: string; fileSize?: number } = {},
): Test {
  const rootDir = options.rootDir ?? REPO_ROOT;
  return {
    path: path.join(rootDir, relativePath),
    context: {
      config: { rootDir },
      hasteFS: { getSize: () => options.fileSize ?? null },
    },
  } as unknown as Test;
}

describe('DurationTestSequencer', () => {
  const originalTimingsEnv = process.env.JEST_SHARD_TIMINGS_PATH;

  afterEach(() => {
    if (originalTimingsEnv === undefined) {
      delete process.env.JEST_SHARD_TIMINGS_PATH;
    } else {
      process.env.JEST_SHARD_TIMINGS_PATH = originalTimingsEnv;
    }
  });

  describe('binPackByDuration', () => {
    it('balances uneven test durations across shards using LPT bin-packing', () => {
      const timings = {
        'app/a.view.test.tsx': 100000,
        'app/b.view.test.tsx': 90000,
        'app/c.view.test.tsx': 50000,
        'app/d.view.test.tsx': 40000,
        'app/e.view.test.tsx': 30000,
        'app/f.view.test.tsx': 20000,
      };
      const tests = Object.keys(timings).map((p) => makeTest(p));

      const bins = DurationTestSequencer.binPackByDuration(tests, timings, 3);
      const totals = bins.map((bin) => bin.totalWeight).sort((a, b) => a - b);

      expect(totals).toEqual([100000, 110000, 120000]);
    });

    it('produces identical shards regardless of input test order', () => {
      const timings = {
        'app/a.view.test.tsx': 50000,
        'app/b.view.test.tsx': 50000,
        'app/c.view.test.tsx': 20000,
        'app/d.view.test.tsx': 20000,
        'app/e.view.test.tsx': 10000,
      };
      const paths = Object.keys(timings);

      const forward = DurationTestSequencer.binPackByDuration(
        paths.map((p) => makeTest(p)),
        timings,
        3,
      ).map((bin) => bin.tests.map((t) => t.path));
      const reversed = DurationTestSequencer.binPackByDuration(
        [...paths].reverse().map((p) => makeTest(p)),
        timings,
        3,
      ).map((bin) => bin.tests.map((t) => t.path));

      expect(reversed).toEqual(forward);
    });

    it('falls back to median known duration for unrecorded files', () => {
      const timings = {
        'app/k1.view.test.tsx': 10000,
        'app/k2.view.test.tsx': 20000,
        'app/k3.view.test.tsx': 90000,
      };
      const tests = [
        ...Object.keys(timings).map((p) => makeTest(p)),
        makeTest('app/new.view.test.tsx'),
      ];

      const bins = DurationTestSequencer.binPackByDuration(tests, timings, 2);

      expect(bins[0].totalWeight).toBe(90000);
      expect(bins[1].totalWeight).toBe(50000);
    });

    it('falls back to file size when no timing data exists', () => {
      const tests = [
        makeTest('app/small.view.test.tsx', { fileSize: 100 }),
        makeTest('app/medium.view.test.tsx', { fileSize: 300 }),
        makeTest('app/large.view.test.tsx', { fileSize: 500 }),
      ];

      const bins = DurationTestSequencer.binPackByDuration(tests, {}, 2);

      expect(bins[0].totalWeight).toBe(500);
      expect(bins[1].totalWeight).toBe(400);
    });

    it('handles empty lists, fewer tests than shards, and invalid counts', () => {
      expect(
        DurationTestSequencer.binPackByDuration([], {}, 4).every(
          (b) => b.tests.length === 0,
        ),
      ).toBe(true);

      const single = DurationTestSequencer.binPackByDuration(
        [makeTest('app/only.view.test.tsx')],
        { 'app/only.view.test.tsx': 15000 },
        4,
      );
      expect(single[0].tests).toHaveLength(1);
      expect(single.slice(1).every((b) => b.tests.length === 0)).toBe(true);

      expect(() =>
        DurationTestSequencer.binPackByDuration([], {}, 0),
      ).toThrow(/positive integer/);
    });
  });

  describe('loadTimings', () => {
    it('returns `{}` for missing/malformed files and filters invalid entries', () => {
      const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cv-seq-'));
      try {
        expect(
          DurationTestSequencer.loadTimings(path.join(tmpDir, 'missing.json')),
        ).toEqual({});

        const bad = path.join(tmpDir, 'bad.json');
        fs.writeFileSync(bad, '{not valid', 'utf8');
        expect(DurationTestSequencer.loadTimings(bad)).toEqual({});

        const mixed = path.join(tmpDir, 'mixed.json');
        fs.writeFileSync(
          mixed,
          JSON.stringify({
            'app/valid.view.test.tsx': 12345,
            'app/zero.view.test.tsx': 0,
            'app/neg.view.test.tsx': -50,
            'app/str.view.test.tsx': '100',
          }),
          'utf8',
        );
        expect(DurationTestSequencer.loadTimings(mixed)).toEqual({
          'app/valid.view.test.tsx': 12345,
        });
      } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      }
    });
  });

  describe('shard partition invariant', () => {
    it.each([1, 2, 5, 10])(
      'runs every test file exactly once across %i shards with no drops or duplicates',
      (shardCount) => {
        const sequencer = new DurationTestSequencer();
        const timings = DurationTestSequencer.loadTimings(
          DurationTestSequencer.DEFAULT_TIMINGS_PATH,
        );
        const realPaths = Object.keys(timings);
        expect(realPaths.length).toBeGreaterThan(0);

        const tests = [
          ...realPaths.map((relPath) => makeTest(relPath)),
          makeTest('app/unrecorded-new-screen.view.test.tsx'),
        ];

        const seen = new Set<string>();
        const duplicates: string[] = [];
        for (let shardIndex = 1; shardIndex <= shardCount; shardIndex += 1) {
          for (const item of sequencer.shard(tests, {
            shardIndex,
            shardCount,
          })) {
            if (seen.has(item.path)) duplicates.push(item.path);
            seen.add(item.path);
          }
        }

        const expected = new Set(tests.map((item) => item.path));
        expect(duplicates).toEqual([]);
        expect([...expected].filter((p) => !seen.has(p))).toEqual([]);
        expect([...seen].filter((p) => !expected.has(p))).toEqual([]);
        expect(seen.size).toBe(tests.length);
      },
    );

    it('rejects out-of-range shardIndex values', () => {
      const sequencer = new DurationTestSequencer();
      const tests = [makeTest('app/a.view.test.tsx')];
      expect(() =>
        sequencer.shard(tests, { shardIndex: 0, shardCount: 10 }),
      ).toThrow(/Invalid shard options/);
      expect(() =>
        sequencer.shard(tests, { shardIndex: 11, shardCount: 10 }),
      ).toThrow(/Invalid shard options/);
    });
  });

  describe('sort', () => {
    it('sorts tests by recorded duration descending when timings exist', () => {
      const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cv-seq-'));
      try {
        const timingsPath = path.join(tmpDir, 'timings.json');
        fs.writeFileSync(
          timingsPath,
          JSON.stringify({
            'app/fast.view.test.tsx': 5000,
            'app/slow.view.test.tsx': 90000,
            'app/mid.view.test.tsx': 30000,
          }),
          'utf8',
        );
        process.env.JEST_SHARD_TIMINGS_PATH = timingsPath;

        const sorted = new DurationTestSequencer().sort([
          makeTest('app/fast.view.test.tsx'),
          makeTest('app/mid.view.test.tsx'),
          makeTest('app/slow.view.test.tsx'),
        ]);

        expect(
          sorted.map((t) =>
            DurationTestSequencer.toRepoRelativePath(REPO_ROOT, t.path),
          ),
        ).toEqual([
          'app/slow.view.test.tsx',
          'app/mid.view.test.tsx',
          'app/fast.view.test.tsx',
        ]);
      } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      }
    });
  });
});
