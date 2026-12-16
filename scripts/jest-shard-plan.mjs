/**
 * Duration-balanced sharding helpers for component view tests. Consumed by
 * `jest-duration-sequencer.js`; timings come from
 * `tests/component-view/shard-timings.json` (see `update-cv-shard-timings.mjs`).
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
 * Loads recorded per-file durations in ms. A missing or malformed file yields
 * `{}`, which degrades sharding to file size instead of failing the run.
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
 * Partitions tests into `shardCount` bins by deterministic Longest Processing
 * Time (LPT) bin-packing. Unrecorded files weigh the median recorded duration,
 * or their size in bytes when no timings exist. Ties break on the repo-relative
 * path, so every shard computes the same partition.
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
    return { test: testItem, relativePath, recorded: isValid ? recorded : undefined };
  });

  const knownDurations = withPaths
    .map((entry) => entry.recorded)
    .filter((value) => value !== undefined);
  const pool = knownDurations.length > 0 ? knownDurations : Object.values(timings);
  const medianFallback = pool.length > 0 ? computeMedian(pool) : undefined;

  const weighted = withPaths
    .map((entry) => ({
      test: entry.test,
      relativePath: entry.relativePath,
      weight:
        entry.recorded ??
        medianFallback ??
        entry.test.context.hasteFS?.getSize(entry.test.path) ??
        1,
    }))
    .sort(
      (a, b) =>
        b.weight - a.weight ||
        (a.relativePath < b.relativePath ? -1 : a.relativePath > b.relativePath ? 1 : 0),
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
