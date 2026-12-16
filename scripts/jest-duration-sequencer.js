/* eslint-disable import-x/no-commonjs */
const fs = require('node:fs');
const path = require('node:path');
// Provided transitively by `jest` (declared in devDependencies).
// eslint-disable-next-line import-x/no-extraneous-dependencies
const TestSequencer = require('@jest/test-sequencer').default;

const DEFAULT_TIMINGS_PATH = path.resolve(
  __dirname,
  '../tests/component-view/shard-timings.json',
);

/** Convert an absolute test path to a POSIX repo-relative path. */
function toRepoRelativePath(rootDir, testPath) {
  return path.posix.relative(
    String(rootDir).replace(/\\/g, '/'),
    String(testPath).replace(/\\/g, '/'),
  );
}

/** Compute the median of a non-empty array of finite numbers. */
function computeMedian(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? (sorted[mid - 1] + sorted[mid]) / 2
    : sorted[mid];
}

/** Load recorded per-file durations (ms) from JSON, or `{}` if unavailable. */
function loadTimings(timingsPath) {
  try {
    if (!fs.existsSync(timingsPath)) return {};
    const raw = JSON.parse(fs.readFileSync(timingsPath, 'utf8'));
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
    /** @type {Record<string, number>} */
    const valid = {};
    for (const [key, value] of Object.entries(raw)) {
      if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
        valid[key] = value;
      }
    }
    return valid;
  } catch {
    return {};
  }
}

function getFileSizeFallback(testItem) {
  const hasteSize = testItem.context?.hasteFS?.getSize(testItem.path);
  if (typeof hasteSize === 'number' && hasteSize > 0) return hasteSize;
  try {
    const statSize = fs.statSync(testItem.path).size;
    if (statSize > 0) return statSize;
  } catch {
    // Ignore missing files (e.g. synthetic paths in unit tests).
  }
  return 1;
}

/**
 * Partition tests into `shardCount` duration-balanced bins via deterministic
 * Longest Processing Time (LPT) bin-packing. Unknown files fall back to the
 * median known duration (or file size in bytes when no timings exist).
 */
function binPackByDuration(tests, timings, shardCount) {
  if (!Number.isInteger(shardCount) || shardCount < 1) {
    throw new Error(
      `shardCount must be a positive integer, got ${String(shardCount)}`,
    );
  }

  const withPaths = tests.map((testItem) => {
    const relativePath = toRepoRelativePath(
      testItem.context.config.rootDir,
      testItem.path,
    );
    const recorded = timings[relativePath];
    const isValid =
      typeof recorded === 'number' && Number.isFinite(recorded) && recorded > 0;
    return {
      test: testItem,
      relativePath,
      recorded: isValid ? recorded : undefined,
    };
  });

  const knownDurations = withPaths
    .map((entry) => entry.recorded)
    .filter((value) => value !== undefined);
  const pool =
    knownDurations.length > 0 ? knownDurations : Object.values(timings);
  const medianFallback = pool.length > 0 ? computeMedian(pool) : undefined;

  const weighted = withPaths
    .map((entry) => ({
      test: entry.test,
      relativePath: entry.relativePath,
      weight:
        entry.recorded ?? medianFallback ?? getFileSizeFallback(entry.test),
    }))
    .sort(
      (a, b) =>
        b.weight - a.weight ||
        (a.relativePath < b.relativePath
          ? -1
          : a.relativePath > b.relativePath
            ? 1
            : 0),
    );

  const bins = Array.from({ length: shardCount }, () => ({
    tests: /** @type {import('@jest/test-result').Test[]} */ ([]),
    totalWeight: 0,
  }));

  for (const entry of weighted) {
    let targetIndex = 0;
    for (let i = 1; i < bins.length; i += 1) {
      if (bins[i].totalWeight < bins[targetIndex].totalWeight) targetIndex = i;
    }
    bins[targetIndex].tests.push(entry.test);
    bins[targetIndex].totalWeight += entry.weight;
  }

  return bins;
}

/** Jest TestSequencer that shards tests by historical duration using LPT. */
class DurationTestSequencer extends TestSequencer {
  _loadTimings() {
    // Avoid direct `process.env.X` member access so babel's
    // inline-environment-variables plugin does not freeze this at transform time.
    const { JEST_SHARD_TIMINGS_PATH: customPath } = process.env;
    return loadTimings(customPath || DEFAULT_TIMINGS_PATH);
  }

  shard(tests, { shardIndex, shardCount }) {
    if (
      !Number.isInteger(shardCount) ||
      shardCount < 1 ||
      !Number.isInteger(shardIndex) ||
      shardIndex < 1 ||
      shardIndex > shardCount
    ) {
      throw new Error(
        `Invalid shard options: shardIndex=${String(shardIndex)}, shardCount=${String(shardCount)}`,
      );
    }
    if (shardCount === 1) return [...tests];
    const bins = binPackByDuration(tests, this._loadTimings(), shardCount);
    return bins[shardIndex - 1].tests;
  }

  sort(tests) {
    const timings = this._loadTimings();
    if (Object.keys(timings).length === 0) return super.sort(tests);
    return binPackByDuration(tests, timings, 1)[0].tests;
  }
}

Object.assign(DurationTestSequencer, {
  binPackByDuration,
  computeMedian,
  loadTimings,
  toRepoRelativePath,
  DEFAULT_TIMINGS_PATH,
});

module.exports = DurationTestSequencer;
