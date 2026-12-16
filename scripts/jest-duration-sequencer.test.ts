import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Test } from '@jest/test-result';
import DurationTestSequencer from './jest-duration-sequencer.js';
import {
  binPackByDuration,
  defaultTimingsPath,
  loadTimings,
  toRepoRelativePath,
} from './jest-shard-plan.mjs';

const REPO_ROOT = path.resolve(__dirname, '..');

function makeTest(
  relativePath: string,
  options: { fileSize?: number } = {},
): Test {
  return {
    path: path.join(REPO_ROOT, relativePath),
    context: {
      config: { rootDir: REPO_ROOT },
      hasteFS: { getSize: () => options.fileSize ?? null },
    },
  } as unknown as Test;
}

function writeTempJson(content: string): { dir: string; file: string } {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cv-seq-'));
  const file = path.join(dir, 'timings.json');
  fs.writeFileSync(file, content, 'utf8');
  return { dir, file };
}

describe('binPackByDuration', () => {
  it('balances uneven durations across shards using LPT', () => {
    const timings = {
      'app/a.view.test.tsx': 100000,
      'app/b.view.test.tsx': 90000,
      'app/c.view.test.tsx': 50000,
      'app/d.view.test.tsx': 40000,
      'app/e.view.test.tsx': 30000,
      'app/f.view.test.tsx': 20000,
    };
    const tests = Object.keys(timings).map((p) => makeTest(p));

    const bins = binPackByDuration(tests, timings, 3);

    expect(bins.map((bin) => bin.totalWeight).sort((a, b) => a - b)).toEqual([
      100000, 110000, 120000,
    ]);
  });

  it('produces identical shards regardless of input order', () => {
    const timings = {
      'app/a.view.test.tsx': 50000,
      'app/b.view.test.tsx': 50000,
      'app/c.view.test.tsx': 20000,
      'app/d.view.test.tsx': 20000,
      'app/e.view.test.tsx': 10000,
    };
    const paths = Object.keys(timings);
    const shardPaths = (order: string[]): string[][] =>
      binPackByDuration(
        order.map((p) => makeTest(p)),
        timings,
        3,
      ).map((bin) => bin.tests.map((t) => t.path));

    expect(shardPaths([...paths].reverse())).toEqual(shardPaths(paths));
  });

  it('weights unrecorded files with the median of recorded durations', () => {
    const timings = {
      'app/k1.view.test.tsx': 10000,
      'app/k2.view.test.tsx': 20000,
      'app/k3.view.test.tsx': 90000,
    };
    const tests = [
      ...Object.keys(timings).map((p) => makeTest(p)),
      makeTest('app/new.view.test.tsx'),
    ];

    const bins = binPackByDuration(tests, timings, 2);

    expect(bins.map((bin) => bin.totalWeight)).toEqual([90000, 50000]);
  });

  it('weights files by size in bytes when no timings exist', () => {
    const tests = [
      makeTest('app/small.view.test.tsx', { fileSize: 100 }),
      makeTest('app/medium.view.test.tsx', { fileSize: 300 }),
      makeTest('app/large.view.test.tsx', { fileSize: 500 }),
    ];

    const bins = binPackByDuration(tests, {}, 2);

    expect(bins.map((bin) => bin.totalWeight)).toEqual([500, 400]);
  });

  it('returns empty bins for an empty test list', () => {
    const bins = binPackByDuration([], {}, 4);

    expect(bins).toHaveLength(4);
    expect(bins.every((bin) => bin.tests.length === 0)).toBe(true);
  });

  it('places a single test on the first shard and leaves the rest empty', () => {
    const bins = binPackByDuration(
      [makeTest('app/only.view.test.tsx')],
      { 'app/only.view.test.tsx': 15000 },
      4,
    );

    expect(bins[0].tests).toHaveLength(1);
    expect(bins.slice(1).every((bin) => bin.tests.length === 0)).toBe(true);
  });

  it.each([0, -2, 1.5])('throws for invalid shard count %p', (shardCount) => {
    expect(() => binPackByDuration([], {}, shardCount)).toThrow(
      /positive integer/,
    );
  });
});

describe('loadTimings', () => {
  it('returns an empty object when the file is missing', () => {
    const { dir } = writeTempJson('{}');
    try {
      expect(loadTimings(path.join(dir, 'missing.json'))).toEqual({});
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('returns an empty object when the file is not valid JSON', () => {
    const { dir, file } = writeTempJson('{not valid');
    try {
      expect(loadTimings(file)).toEqual({});
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('returns an empty object when the JSON is not an object map', () => {
    const { dir, file } = writeTempJson('[1, 2, 3]');
    try {
      expect(loadTimings(file)).toEqual({});
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('keeps only positive finite numeric entries', () => {
    const { dir, file } = writeTempJson(
      JSON.stringify({
        'app/valid.view.test.tsx': 12345,
        'app/zero.view.test.tsx': 0,
        'app/neg.view.test.tsx': -50,
        'app/str.view.test.tsx': '100',
      }),
    );
    try {
      expect(loadTimings(file)).toEqual({ 'app/valid.view.test.tsx': 12345 });
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('toRepoRelativePath', () => {
  it('returns a POSIX path relative to the root', () => {
    expect(toRepoRelativePath('/repo', '/repo/app/a.view.test.tsx')).toBe(
      'app/a.view.test.tsx',
    );
  });

  it('normalizes Windows separators', () => {
    expect(
      toRepoRelativePath('C:\\repo', 'C:\\repo\\app\\a.view.test.tsx'),
    ).toBe('app/a.view.test.tsx');
  });
});

describe('DurationTestSequencer.shard', () => {
  it.each([1, 2, 5, 10])(
    'runs every committed view test exactly once across %i shards',
    (shardCount) => {
      const sequencer = new DurationTestSequencer();
      const realPaths = Object.keys(loadTimings(defaultTimingsPath(REPO_ROOT)));
      expect(realPaths.length).toBeGreaterThan(0);
      const tests = [
        ...realPaths.map((p) => makeTest(p)),
        makeTest('app/unrecorded-new-screen.view.test.tsx'),
      ];

      const seen: string[] = [];
      for (let shardIndex = 1; shardIndex <= shardCount; shardIndex += 1) {
        for (const item of sequencer.shard(tests, { shardIndex, shardCount })) {
          seen.push(item.path);
        }
      }

      expect([...seen].sort()).toEqual(tests.map((t) => t.path).sort());
    },
  );

  it.each([0, 11])('rejects shardIndex %p outside 1..10', (shardIndex) => {
    const sequencer = new DurationTestSequencer();

    expect(() =>
      sequencer.shard([makeTest('app/a.view.test.tsx')], {
        shardIndex,
        shardCount: 10,
      }),
    ).toThrow(/Invalid shard options/);
  });
});

describe('DurationTestSequencer.sort', () => {
  it('runs the slowest recorded file first', () => {
    const { dir, file } = writeTempJson(
      JSON.stringify({
        'app/fast.view.test.tsx': 5000,
        'app/slow.view.test.tsx': 90000,
        'app/mid.view.test.tsx': 30000,
      }),
    );
    const previous = process.env.JEST_SHARD_TIMINGS_PATH;
    process.env.JEST_SHARD_TIMINGS_PATH = file;
    try {
      const sequencer = new DurationTestSequencer();

      const first = sequencer.sort([
        makeTest('app/fast.view.test.tsx'),
        makeTest('app/slow.view.test.tsx'),
        makeTest('app/mid.view.test.tsx'),
      ])[0];

      expect(toRepoRelativePath(REPO_ROOT, first.path)).toBe(
        'app/slow.view.test.tsx',
      );
    } finally {
      if (previous === undefined) delete process.env.JEST_SHARD_TIMINGS_PATH;
      else process.env.JEST_SHARD_TIMINGS_PATH = previous;
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
