import fs from 'node:fs';
import path from 'node:path';
import sequencerModule from '@jest/test-sequencer';
import {
  SNAPSHOT_RELATIVE_PATH,
  assignDurationShards,
  estimateSuiteWeight,
} from './duration-sharding.mjs';

// Node's ESM interop exposes the CJS `default` export under `.default`; Jest's
// Babel transform has already unwrapped it.
const TestSequencer = sequencerModule.default ?? sequencerModule;

const snapshotsByRoot = new Map();

function loadSnapshot(rootDir) {
  let snapshot = snapshotsByRoot.get(rootDir);
  if (!snapshot) {
    snapshot = JSON.parse(
      fs.readFileSync(path.join(rootDir, SNAPSHOT_RELATIVE_PATH), 'utf8'),
    );
    snapshotsByRoot.set(rootDir, snapshot);
  }
  return snapshot;
}

function getTestKey(test) {
  return path
    .relative(test.context.config.rootDir, test.path)
    .split(path.sep)
    .join('/');
}

function getTestSizeBytes(test) {
  const hasteSize = test.context?.hasteFS?.getSize?.(test.path);
  if (typeof hasteSize === 'number' && hasteSize >= 0) {
    return hasteSize;
  }
  try {
    return fs.statSync(test.path).size;
  } catch {
    return 0;
  }
}

function getTestWeight(test, key, snapshot) {
  const sizeBytes = Object.hasOwn(snapshot.suiteMs, key)
    ? 0
    : getTestSizeBytes(test);
  return estimateSuiteWeight({ key, sizeBytes }, snapshot);
}

/**
 * Replaces Jest's file-count shard split with a duration-weighted one and
 * orders suites within each run heaviest-first (after previously failed suites)
 * using the same snapshot. Jest calls `shard()` before `sort()`, so overriding
 * only `sort()` would not change which suites land on which shard.
 */
export default class DurationWeightedSequencer extends TestSequencer {
  shard(tests, options) {
    if (options.shardCount <= 1 || tests.length === 0) {
      return super.shard(tests, options);
    }

    if (
      !Number.isInteger(options.shardIndex) ||
      options.shardIndex < 1 ||
      options.shardIndex > options.shardCount
    ) {
      throw new Error(
        `shardIndex must be an integer between 1 and ${options.shardCount}, got ${options.shardIndex}`,
      );
    }

    const snapshot = loadSnapshot(tests[0].context.config.rootDir);
    const entries = tests.map((test, id) => {
      const key = getTestKey(test);
      return {
        id,
        key,
        weight: getTestWeight(test, key, snapshot),
      };
    });

    const shardIds = new Set(
      assignDurationShards(entries, options.shardCount)[options.shardIndex - 1],
    );

    return tests.filter((_, id) => shardIds.has(id));
  }

  sort(tests) {
    if (tests.length <= 1) {
      return tests;
    }

    const snapshot = loadSnapshot(tests[0].context.config.rootDir);
    const ranked = tests.map((test) => {
      const key = getTestKey(test);
      return {
        test,
        key,
        failed: this.hasFailed(test),
        weight: getTestWeight(test, key, snapshot),
      };
    });

    ranked.sort((a, b) => {
      if (a.failed !== b.failed) {
        return a.failed ? -1 : 1;
      }
      return (
        b.weight - a.weight || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0)
      );
    });

    return ranked.map((entry) => entry.test);
  }
}
