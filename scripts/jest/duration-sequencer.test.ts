import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import TestSequencer from '@jest/test-sequencer';

import suiteDurations from './suite-durations.json';
import DurationWeightedSequencer from './duration-sequencer.mjs';

const REPO_ROOT = path.resolve(__dirname, '..', '..');

interface TestLike {
  path: string;
  context: {
    config: { rootDir: string };
    hasteFS?: { getSize: (filePath: string) => number | null };
  };
}

interface SequencerWithCache {
  hasFailed: (test: TestLike) => boolean;
  time: (test: TestLike) => number | undefined;
}

const makeTests = (relativePaths: string[]): TestLike[] =>
  relativePaths.map((relativePath) => ({
    path: path.join(REPO_ROOT, relativePath),
    context: { config: { rootDir: REPO_ROOT } },
  }));

describe('DurationWeightedSequencer', () => {
  const recordedEntries = Object.entries(suiteDurations.suiteMs).sort(
    ([, a], [, b]) => b - a,
  );
  const recordedKeys = recordedEntries.slice(0, 40).map(([key]) => key);
  const tests = makeTests([
    ...recordedKeys,
    'scripts/jest/brand-new-suite.test.ts',
  ]);

  it('assigns every test to exactly one shard', () => {
    const sequencer = new DurationWeightedSequencer();
    const shardCount = 4;

    const shards = Array.from({ length: shardCount }, (_, index) =>
      sequencer.shard(tests, { shardIndex: index + 1, shardCount }),
    );
    const assigned = shards.flat().map((suite: TestLike) => suite.path);

    expect(assigned).toHaveLength(tests.length);
    expect(new Set(assigned)).toEqual(
      new Set(tests.map((suite: TestLike) => suite.path)),
    );
  });

  it('places the heaviest recorded suites on different shards', () => {
    const sequencer = new DurationWeightedSequencer();
    const [heaviestA, heaviestB] = recordedEntries.slice(0, 2);
    const subset = makeTests([
      heaviestA[0],
      heaviestB[0],
      'scripts/jest/brand-new-suite.test.ts',
    ]);

    const shard1 = sequencer
      .shard(subset, { shardIndex: 1, shardCount: 2 })
      .map((suite: TestLike) => suite.path);
    const shard2 = sequencer
      .shard(subset, { shardIndex: 2, shardCount: 2 })
      .map((suite: TestLike) => suite.path);

    expect(shard1).toContain(path.join(REPO_ROOT, heaviestA[0]));
    expect(shard2).toContain(path.join(REPO_ROOT, heaviestB[0]));
  });

  it('gives the same partition on every call', () => {
    const sequencer = new DurationWeightedSequencer();
    const first = sequencer.shard(tests, { shardIndex: 2, shardCount: 3 });
    const second = sequencer.shard(tests, { shardIndex: 2, shardCount: 3 });

    expect(second.map((suite: TestLike) => suite.path)).toEqual(
      first.map((suite: TestLike) => suite.path),
    );
  });

  it('returns every test when no sharding is requested', () => {
    const sequencer = new DurationWeightedSequencer();

    expect(sequencer.shard(tests, { shardIndex: 1, shardCount: 1 })).toHaveLength(
      tests.length,
    );
  });

  it('handles empty test lists and shards exceeding test count', () => {
    const sequencer = new DurationWeightedSequencer();

    expect(
      sequencer.shard([], { shardIndex: 1, shardCount: 4 }),
    ).toEqual([]);

    const twoTests = makeTests(recordedKeys.slice(0, 2));
    const shards = Array.from({ length: 4 }, (_, index) =>
      sequencer.shard(twoTests, { shardIndex: index + 1, shardCount: 4 }),
    );
    expect(shards.map((shard) => shard.length)).toEqual([1, 1, 0, 0]);
  });

  it.each([0, 5, 1.5])(
    'rejects an out-of-range shardIndex of %p',
    (shardIndex) => {
      const sequencer = new DurationWeightedSequencer();

      expect(() =>
        sequencer.shard(tests, { shardIndex, shardCount: 4 }),
      ).toThrow('shardIndex must be an integer between 1 and 4');
    },
  );

  it('sorts suites heaviest-first using the snapshot', () => {
    const sequencer = new DurationWeightedSequencer();
    const [heaviest, lighter] = [
      recordedEntries[0][0],
      recordedEntries[recordedEntries.length - 1][0],
    ];
    const unordered = makeTests([
      'scripts/jest/brand-new-suite.test.ts',
      lighter,
      heaviest,
    ]);

    const sorted = sequencer
      .sort(unordered)
      .map((suite: TestLike) => path.relative(REPO_ROOT, suite.path));

    expect(sorted).toEqual([
      heaviest,
      lighter,
      'scripts/jest/brand-new-suite.test.ts',
    ]);
  });

  it('sorts previously failed suites ahead of heavier passing suites', () => {
    const sequencer = new DurationWeightedSequencer();
    const [heaviest, lighter] = [
      recordedEntries[0][0],
      recordedEntries[recordedEntries.length - 1][0],
    ];
    const failedSuite = 'scripts/jest/brand-new-suite.test.ts';
    const unordered = makeTests([heaviest, lighter, failedSuite]);
    const failedPath = path.join(REPO_ROOT, failedSuite);
    jest
      .spyOn(sequencer as unknown as SequencerWithCache, 'hasFailed')
      .mockImplementation((test) => test.path === failedPath);

    const sorted = sequencer
      .sort(unordered)
      .map((suite: TestLike) => path.relative(REPO_ROOT, suite.path));

    expect(sorted).toEqual([failedSuite, heaviest, lighter]);
  });

  it('prefers cached Jest test.duration over snapshot estimates in sort()', () => {
    const sequencer = new DurationWeightedSequencer();
    const heaviest = recordedEntries[0][0];
    const cachedSuite = 'scripts/jest/brand-new-suite.test.ts';
    const unordered = makeTests([heaviest, cachedSuite]);
    const cachedPath = path.join(REPO_ROOT, cachedSuite);
    jest
      .spyOn(sequencer as unknown as SequencerWithCache, 'time')
      .mockImplementation((test) =>
        test.path === cachedPath ? 999_999 : undefined,
      );

    const sorted = sequencer
      .sort(unordered)
      .map((suite: TestLike) => path.relative(REPO_ROOT, suite.path));

    expect(sorted).toEqual([cachedSuite, heaviest]);
  });

  describe('when the snapshot is missing or invalid', () => {
    let tempDir: string;

    beforeEach(() => {
      tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jest-seq-fallback-'));
    });

    afterEach(() => {
      fs.rmSync(tempDir, { recursive: true, force: true });
    });

    const makeTempTests = (rootDir: string): TestLike[] =>
      ['a.test.ts', 'b.test.ts', 'c.test.ts', 'd.test.ts'].map((name) => ({
        path: path.join(rootDir, name),
        context: {
          config: { rootDir },
          hasteFS: { getSize: () => 100 },
        },
      }));

    it('falls back to TestSequencer when the snapshot file is missing', async () => {
      const sequencer = new DurationWeightedSequencer();
      const baseSequencer = new TestSequencer();
      const tempTests = makeTempTests(tempDir);
      const expected = await baseSequencer.shard(tempTests as never, {
        shardIndex: 1,
        shardCount: 2,
      });

      expect(
        sequencer
          .shard(tempTests, { shardIndex: 1, shardCount: 2 })
          .map((suite: TestLike) => suite.path),
      ).toEqual(expected.map((suite) => suite.path));
      expect(sequencer.sort([...tempTests])).toHaveLength(tempTests.length);
    });

    it('falls back to TestSequencer when the snapshot file contains invalid JSON', async () => {
      const snapshotDir = path.join(tempDir, 'scripts', 'jest');
      fs.mkdirSync(snapshotDir, { recursive: true });
      fs.writeFileSync(
        path.join(snapshotDir, 'suite-durations.json'),
        '{not valid json',
      );
      const sequencer = new DurationWeightedSequencer();
      const baseSequencer = new TestSequencer();
      const tempTests = makeTempTests(tempDir);
      const expected = await baseSequencer.shard(tempTests as never, {
        shardIndex: 2,
        shardCount: 2,
      });

      expect(
        sequencer
          .shard(tempTests, { shardIndex: 2, shardCount: 2 })
          .map((suite: TestLike) => suite.path),
      ).toEqual(expected.map((suite) => suite.path));
      expect(sequencer.sort([...tempTests])).toHaveLength(tempTests.length);
    });
  });
});
