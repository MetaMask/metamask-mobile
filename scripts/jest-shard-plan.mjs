/**
 * Duration-balanced sharding helpers for component view tests.
 *
 * Jest's default `--shard` splits by a SHA-1 hash of each path, so shards end
 * up with similar file counts but very different wall-clock time. This
 * sequencer bin-packs files by recorded warm duration instead. Timings come
 * from `tests/component-view/shard-timings.json`, refreshed by
 * `scripts/update-cv-shard-timings.mjs`.
 *
 * Consumed by `jest-duration-sequencer.js`, which Jest loads via `testSequencer`.
 */

import fs from 'node:fs';
import path from 'node:path';

/**
 * @param {string} rootDir Jest rootDir (the repo root)
 * @returns {string}
 */
export function defaultTimingsPath(rootDir) {
  return path.join(rootDir, 'tests/component-view/shard-timings.json');
}

/**
 * @param {string} rootDir
 * @param {string} testPath
 * @returns {string} POSIX path of `testPath` relative to `rootDir`
 */
export function toRepoRelativePath(rootDir, testPath) {
  return path.posix.relative(
    String(rootDir).replace(/\\/g, '/'),
    String(testPath).replace(/\\/g, '/'),
  );
}

/**
 * @param {number[]} values non-empty
 * @returns {number}
 */
export function computeMedian(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? (sorted[mid - 1] + sorted[mid]) / 2
    : sorted[mid];
}

/**
 * Loads recorded per-file durations in ms. Missing or malformed files yield `{}`
 * so a broken timings file degrades to size-based sharding instead of failing.
 *
 * @param {string} timingsPath
 * @returns {Record<string, number>}
 */
export function loadTimings(timingsPath) {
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

/**
 * @param {{ path: string, context: { hasteFS?: { getSize(p: string): number | null } } }} testItem
 * @returns {number}
 */
function getFileSizeFallback(testItem) {
  const hasteSize = testItem.context.hasteFS?.getSize(testItem.path);
  if (typeof hasteSize === 'number' && hasteSize > 0) return hasteSize;
  try {
    const statSize = fs.statSync(testItem.path).size;
    if (statSize > 0) return statSize;
  } catch {
    // Synthetic paths (e.g. unit tests) have no file on disk.
  }
  return 1;
}

/**
 * Partitions tests into `shardCount` bins with deterministic Longest Processing
 * Time (LPT) bin-packing. Files without a recorded duration take the median of
 * the recorded ones, or their size in bytes when no timings exist. Ties break
 * on the repo-relative path, so every shard computes the same partition.
 *
 * @template {{ path: string, context: { config: { rootDir: string }, hasteFS?: { getSize(p: string): number | null } } }} T
 * @param {T[]} tests
 * @param {Record<string, number>} timings
 * @param {number} shardCount
 * @returns {{ tests: T[], totalWeight: number }[]}
 */
export function binPackByDuration(tests, timings, shardCount) {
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

  /** @type {{ tests: T[], totalWeight: number }[]} */
  const bins = Array.from({ length: shardCount }, () => ({
    tests: [],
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
