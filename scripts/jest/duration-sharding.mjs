/**
 * Duration-weighted shard assignment for Jest `--shard`.
 *
 * Suites with a recorded duration use that duration as their weight. Suites
 * without one (new or renamed files) are weighted by file size, scaled by a
 * calibration factor taken from the same snapshot, so every shard sees the same
 * weights for the same checkout. Kept free of Jest imports so it can be tested
 * directly.
 */

export const SNAPSHOT_RELATIVE_PATH = 'scripts/jest/suite-durations.json';

/**
 * Suites faster than this are not stored in the snapshot. The file has one line
 * per recorded suite, so the threshold keeps it to a few hundred lines while
 * covering over half of total suite time; unrecorded suites fall back to a
 * per-suite-type file-size rate calibrated on the same snapshot.
 */
export const MIN_RECORDED_SUITE_MS = 3500;

const VIEW_TEST_RE = /\.view(?:\.[^/]+)?\.test\.[^/]+$/i;
const INTEGRATION_TEST_RE = /\.integration\.test\.[^/]+$/i;

/**
 * Classifies a repo-relative test path into its Jest runner bucket so size
 * fallback rates are calibrated per suite type rather than letting fast unit
 * tests pull down component-view or integration estimates.
 *
 * @param {string} key Repo-relative suite path.
 * @returns {'unit' | 'view' | 'integration'}
 */
export function getSuiteType(key) {
  if (VIEW_TEST_RE.test(key)) {
    return 'view';
  }
  if (INTEGRATION_TEST_RE.test(key)) {
    return 'integration';
  }
  return 'unit';
}

/**
 * Longest-processing-time greedy bin packing. The heaviest entry goes to the
 * currently lightest shard. Ties break on key, then on input order, so the same
 * entries always produce the same split.
 *
 * @param {{ id: number, key: string, weight: number }[]} entries
 * @param {number} shardCount
 * @returns {number[][]} Entry ids for each shard. Index 0 is shard 1.
 */
export function assignDurationShards(entries, shardCount) {
  if (!Number.isInteger(shardCount) || shardCount < 1) {
    throw new Error(`shardCount must be a positive integer, got ${shardCount}`);
  }

  const ordered = [...entries].sort(
    (a, b) =>
      b.weight - a.weight || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0),
  );

  const bins = Array.from({ length: shardCount }, () => ({
    load: 0,
    ids: [],
  }));

  for (const entry of ordered) {
    let target = bins[0];
    for (const bin of bins) {
      if (bin.load < target.load) {
        target = bin;
      }
    }
    target.load += entry.weight;
    target.ids.push(entry.id);
  }

  return bins.map((bin) => bin.ids);
}

/**
 * @typedef {object} SuiteDurationSnapshot
 * @property {number} fallbackMsPerKiB Milliseconds per KiB of source, used for suites missing from `suiteMs`.
 * @property {Partial<Record<'unit' | 'view' | 'integration', number>>} [fallbackMsPerKiBByType] Per-suite-type fallback rate in ms/KiB.
 * @property {Record<string, number>} suiteMs Recorded duration by repo-relative suite path.
 */

/**
 * @param {{ key: string, sizeBytes: number }} suite
 * @param {SuiteDurationSnapshot} snapshot
 * @returns {number}
 */
export function estimateSuiteWeight(suite, snapshot) {
  if (Object.hasOwn(snapshot.suiteMs, suite.key)) {
    const recorded = snapshot.suiteMs[suite.key];
    if (Number.isFinite(recorded) && recorded > 0) {
      return recorded;
    }
  }
  const suiteType = getSuiteType(suite.key);
  const rate =
    snapshot.fallbackMsPerKiBByType?.[suiteType] ?? snapshot.fallbackMsPerKiB;
  if (!Number.isFinite(rate) || rate <= 0) {
    return 1;
  }
  return Math.max(1, (suite.sizeBytes / 1024) * rate);
}

function calibrateFallbackRate({
  totalMs,
  totalKiB,
  unrecordedMs,
  unrecordedKiB,
}) {
  // The size fallback weights suites that are not recorded, so calibrate it on
  // those suites. Fall back to every suite when all of them are recorded.
  const calibrationMs = unrecordedKiB > 0 ? unrecordedMs : totalMs;
  const calibrationKiB = unrecordedKiB > 0 ? unrecordedKiB : totalKiB;
  return calibrationKiB > 0
    ? Number((calibrationMs / calibrationKiB).toFixed(3))
    : 0;
}

/**
 * Builds the committed snapshot from per-suite measurements of one CI run.
 *
 * @param {{ key: string, durationMs: number, sizeBytes: number }[]} measurements
 * @returns {SuiteDurationSnapshot}
 */
export function buildSuiteDurationSnapshot(measurements) {
  const overall = { totalMs: 0, totalKiB: 0, unrecordedMs: 0, unrecordedKiB: 0 };
  const byType = new Map();

  for (const { key, durationMs, sizeBytes } of measurements) {
    const sizeKiB = sizeBytes / 1024;
    const type = getSuiteType(key);
    const bucket = byType.get(type) ?? {
      totalMs: 0,
      totalKiB: 0,
      unrecordedMs: 0,
      unrecordedKiB: 0,
    };

    overall.totalMs += durationMs;
    overall.totalKiB += sizeKiB;
    bucket.totalMs += durationMs;
    bucket.totalKiB += sizeKiB;
    if (durationMs < MIN_RECORDED_SUITE_MS) {
      overall.unrecordedMs += durationMs;
      overall.unrecordedKiB += sizeKiB;
      bucket.unrecordedMs += durationMs;
      bucket.unrecordedKiB += sizeKiB;
    }
    byType.set(type, bucket);
  }

  const fallbackMsPerKiBByType = {};
  for (const type of [...byType.keys()].sort()) {
    const rate = calibrateFallbackRate(byType.get(type));
    if (rate > 0) {
      fallbackMsPerKiBByType[type] = rate;
    }
  }

  const suiteMs = {};
  for (const { key, durationMs } of measurements) {
    if (durationMs >= MIN_RECORDED_SUITE_MS) {
      suiteMs[key] = Math.round(durationMs);
    }
  }

  const sortedKeys = Object.keys(suiteMs).sort();
  const sortedSuiteMs = {};
  for (const key of sortedKeys) {
    sortedSuiteMs[key] = suiteMs[key];
  }

  return {
    fallbackMsPerKiB: calibrateFallbackRate(overall),
    ...(Object.keys(fallbackMsPerKiBByType).length > 0 && {
      fallbackMsPerKiBByType,
    }),
    suiteMs: sortedSuiteMs,
  };
}
