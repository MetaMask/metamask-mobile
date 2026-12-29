/**
 * Appium E2E metric extraction helpers for collect-qa-stats.mjs
 * (CI Health dashboard).
 *
 * Executed-test counts come from Playwright JSON artifacts named
 * `playwright-json-report-appium-*-smoke-*`. Defined/skip counts scan
 * `tests/smoke-appium` and include the `appiumTest` Playwright alias.
 */

'use strict';

const TEST_CALL_SOURCE = String.raw`\b(?:it|test|appiumTest)(?:\.skip)?\s*\(`;
const TEST_SKIP_SOURCE = String.raw`\b(?:it|test|appiumTest)\.skip\s*\(`;
const DESCRIBE_SKIP_SOURCE =
  String.raw`\b(?:(?:it|test|appiumTest)\.describe|describe)\.skip\s*\(`;

/**
 * Parses an Appium Playwright JSON artifact name into E2E dimensions.
 *
 * @param {string} artifactName
 * @returns {{
 *   platform: 'android'|'ios',
 *   suiteTag: string,
 * } | null}
 */
function getE2EArtifactDimensions(artifactName) {
  const match = artifactName.match(
    /^playwright-json-report-appium-(.+)-(android|ios)-smoke-\d+$/,
  );
  if (!match) return null;

  return {
    platform: match[2],
    suiteTag: match[1].replace(/-/g, '_'),
  };
}

/**
 * Flattens Playwright JSON reporter suites into leaf test objects.
 *
 * @param {object} node
 * @param {object[]} [acc]
 * @returns {object[]}
 */
function collectPlaywrightTests(node, acc = []) {
  if (!node || typeof node !== 'object') return acc;
  if (Array.isArray(node.suites)) {
    for (const suite of node.suites) {
      collectPlaywrightTests(suite, acc);
    }
  }
  if (Array.isArray(node.specs)) {
    for (const spec of node.specs) {
      if (Array.isArray(spec.tests)) {
        acc.push(...spec.tests);
      }
    }
  }
  return acc;
}

/**
 * Counts tests that ran (passed, failed, or flaky). Skipped tests are excluded.
 *
 * @param {object} report Playwright JSON reporter payload
 * @returns {number}
 */
function countExecutedTestsFromPlaywrightJson(report) {
  return collectPlaywrightTests(report).filter(
    (test) => test.status !== 'skipped' && test.expectedStatus !== 'skipped',
  ).length;
}

/**
 * Maps a Playwright `file` path to a repo-relative Appium spec path.
 *
 * Playwright JSON reports `file` relative to `testDir` (`tests/smoke-appium`),
 * e.g. `accounts/foo.spec.ts`. Absolute paths that already contain
 * `tests/smoke-appium/` are also accepted.
 *
 * @param {string} filePath
 * @returns {string|null}
 */
function normalizeSpecPath(filePath) {
  if (!filePath) return null;
  const unified = filePath.replace(/\\/g, '/').replace(/^\.\//, '');
  if (!/\.spec\.(ts|tsx|js|jsx)$/.test(unified)) return null;

  let rel;
  const testsIdx = unified.indexOf('tests/');
  if (testsIdx !== -1) {
    rel = unified.slice(testsIdx);
  } else if (unified.includes('smoke-appium/')) {
    rel = `tests/${unified.slice(unified.indexOf('smoke-appium/'))}`;
  } else {
    rel = `tests/smoke-appium/${unified.replace(/^\/+/, '')}`;
  }

  if (!rel.startsWith('tests/smoke-appium/') || rel.includes('/api-specs/')) {
    return null;
  }
  return rel;
}

/**
 * Folds Playwright JSON test durations (ms) into `{ spec: { android, ios } }`
 * with times in seconds. Every attempt is included: a failed try still occupies
 * the shard until the passing retry finishes.
 *
 * @param {object} report
 * @param {'android' | 'ios'} platform
 * @param {Record<string, Record<string, number>>} acc
 */
function aggregateTimingsFromPlaywrightJson(report, platform, acc) {
  const visit = (suite) => {
    for (const spec of suite.specs ?? []) {
      const specPath = normalizeSpecPath(spec.file || suite.file || '');
      if (!specPath) continue;
      for (const test of spec.tests ?? []) {
        if (test.status === 'skipped' || test.expectedStatus === 'skipped') {
          continue;
        }
        const results = test.results ?? [];
        for (const result of results) {
          const durationMs = result?.duration;
          if (!Number.isFinite(durationMs) || durationMs <= 0) continue;
          const timeSec = durationMs / 1000;
          const entry = acc[specPath] ?? (acc[specPath] = {});
          entry[platform] = (entry[platform] ?? 0) + timeSec;
        }
      }
    }
    for (const child of suite.suites ?? []) {
      visit(child);
    }
  };

  for (const suite of report.suites ?? []) {
    visit(suite);
  }
}

/**
 * Counts skipped tests, including Playwright `appiumTest.skip` /
 * `appiumTest.describe.skip`.
 *
 * @param {string} source
 * @returns {number}
 */
function countSkips(source) {
  const describeBlocks = [];
  const re = new RegExp(DESCRIBE_SKIP_SOURCE, 'g');
  let m;
  while ((m = re.exec(source)) !== null) {
    const braceStart = source.indexOf('{', m.index + m[0].length);
    if (braceStart === -1) continue;
    let depth = 1;
    let pos = braceStart + 1;
    while (pos < source.length && depth > 0) {
      if (source[pos] === '{') depth += 1;
      else if (source[pos] === '}') depth -= 1;
      pos += 1;
    }
    describeBlocks.push({
      start: m.index,
      end: pos,
      content: source.slice(braceStart + 1, pos - 1),
    });
  }

  let outside = source;
  for (let i = describeBlocks.length - 1; i >= 0; i -= 1) {
    outside =
      outside.slice(0, describeBlocks[i].start) +
      outside.slice(describeBlocks[i].end);
  }

  const explicitSkips = (outside.match(new RegExp(TEST_SKIP_SOURCE, 'g')) ?? [])
    .length;
  const implicitSkips = describeBlocks.reduce(
    (sum, { content }) =>
      sum + (content.match(new RegExp(TEST_CALL_SOURCE, 'g')) ?? []).length,
    0,
  );

  return explicitSkips + implicitSkips;
}

/**
 * Counts `it` / `test` / `appiumTest` definitions (including `.skip`).
 *
 * @param {string} source
 * @returns {number}
 */
function countDefinedTests(source) {
  return (source.match(new RegExp(TEST_CALL_SOURCE, 'g')) ?? []).length;
}

const MAX_TIMING_SAMPLES = 20;
const SHARD_TIMING_PERCENTILE = 0.75;
const TIMING_PLATFORMS = ['android', 'ios'];

/**
 * Nearest-rank percentile. p75 is the shard weight: one slow run does not
 * permanently pin a spec, and a single fast run does not hide its usual cost.
 *
 * @param {number[]} values
 * @param {number} p
 * @returns {number | undefined}
 */
function percentile(values, p) {
  const sorted = values
    .filter((value) => typeof value === 'number' && Number.isFinite(value) && value > 0)
    .sort((a, b) => a - b);
  if (sorted.length === 0) return undefined;
  const rank = Math.ceil(p * sorted.length);
  return sorted[Math.min(sorted.length, Math.max(1, rank)) - 1];
}

/**
 * @param {unknown} value
 * @returns {number[]}
 */
function asSampleList(value) {
  if (Array.isArray(value)) {
    return value.filter(
      (sample) => typeof sample === 'number' && Number.isFinite(sample) && sample > 0,
    );
  }
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
    return [value];
  }
  return [];
}

/**
 * Reads retained samples, or seeds one sample from a legacy scalar map.
 *
 * @param {object | null | undefined} parsed
 * @returns {Record<string, { android?: number[], ios?: number[] }>}
 */
function timingSamplesFromQaStats(parsed) {
  const stored = parsed?.e2e_test_time_samples;
  if (stored && typeof stored === 'object') {
    return mergePlatformTimingSamples(stored, {}, MAX_TIMING_SAMPLES);
  }

  const legacy = parsed?.e2e_test_times;
  if (!legacy || typeof legacy !== 'object') return {};
  return mergePlatformTimingSamples({}, legacy, MAX_TIMING_SAMPLES);
}

/**
 * Keeps each platform's own history. An Android-only collection appends
 * Android samples and leaves the retained iOS samples in place.
 *
 * @param {Record<string, { android?: number[] | number, ios?: number[] | number }>} previous
 * @param {Record<string, { android?: number[] | number, ios?: number[] | number }>} current
 * @param {number} [maxSamples]
 * @returns {Record<string, { android?: number[], ios?: number[] }>}
 */
function mergePlatformTimingSamples(previous, current, maxSamples = MAX_TIMING_SAMPLES) {
  const specs = new Set([
    ...Object.keys(previous ?? {}),
    ...Object.keys(current ?? {}),
  ]);
  const merged = {};

  for (const spec of specs) {
    const platforms = {};
    for (const platform of TIMING_PLATFORMS) {
      const history = asSampleList(previous?.[spec]?.[platform]);
      const latest = asSampleList(current?.[spec]?.[platform]);
      if (history.length === 0 && latest.length === 0) continue;
      platforms[platform] = [...history, ...latest].slice(-maxSamples);
    }
    if (Object.keys(platforms).length > 0) merged[spec] = platforms;
  }

  return merged;
}

/**
 * @param {Record<string, { android?: number[], ios?: number[] }>} samples
 * @param {number} [p]
 * @returns {Record<string, { android?: number, ios?: number }>}
 */
function summarizeTimingSamples(samples, p = SHARD_TIMING_PERCENTILE) {
  const timings = {};
  for (const [spec, platforms] of Object.entries(samples ?? {})) {
    const summary = {};
    for (const platform of TIMING_PLATFORMS) {
      const value = percentile(asSampleList(platforms?.[platform]), p);
      if (value === undefined) continue;
      summary[platform] = Math.round(value * 1000) / 1000;
    }
    if (Object.keys(summary).length > 0) timings[spec] = summary;
  }
  return timings;
}

/**
 * Parses an Appium phase-timings artifact name into E2E dimensions.
 *
 * @param {string} artifactName
 * @returns {{
 *   platform: 'android'|'ios',
 *   suiteTag: string,
 * } | null}
 */
function getAppiumTimingsArtifactDimensions(artifactName) {
  const match = artifactName.match(
    /^appium-timings-appium-(.+)-(android|ios)-smoke-\d+$/,
  );
  if (!match) return null;

  return {
    platform: match[2],
    suiteTag: match[1].replace(/-/g, '_'),
  };
}

/**
 * Normalizes a PhaseTimer phase name into a flat metric key segment.
 *
 * @param {string} phase
 * @returns {string}
 */
function normalizePhaseKey(phase) {
  return String(phase)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

/**
 * Aggregates Appium phase-timing suite payloads into flat numeric metrics
 * suitable for `qa-stats.json` (Grafana time series).
 *
 * Emits per-platform `<platform>_<phase>_avg_ms`, `<platform>_<phase>_p95_ms`,
 * `<platform>_<suiteTag>_test_body_{avg,p95}_ms`,
 * `<platform>_session_creation_{avg,p95}_ms`, `<platform>_tests_timed`, and
 * `<platform>_session_reuse_pct`. Skipped tests are excluded: they record no
 * phases and no session, so they would otherwise skew counts and reuse rate.
 *
 * @param {Array<{ platform: 'android'|'ios', suiteTag?: string, payload: { tests?: Array<{ outcome?: string, phases?: Record<string, number>, meta?: Record<string, unknown> }> } }>} suitePayloads
 * @returns {Record<string, number>}
 */
function aggregatePhaseTimingsForQaStats(suitePayloads) {
  const phaseBuckets = new Map();
  const suiteTestBodyBuckets = new Map();
  const testCounts = new Map();
  const sessionReuse = new Map();

  for (const { platform, suiteTag, payload } of suitePayloads ?? []) {
    if (!platform || !Array.isArray(payload?.tests)) continue;
    const normalizedSuite = suiteTag ? normalizePhaseKey(suiteTag) : '';
    for (const test of payload.tests) {
      const outcome = test?.outcome ?? test?.meta?.outcome;
      if (outcome === 'skipped') continue;

      testCounts.set(platform, (testCounts.get(platform) ?? 0) + 1);

      if (typeof test?.meta?.sessionReused === 'boolean') {
        const stats = sessionReuse.get(platform) ?? { known: 0, reused: 0 };
        stats.known += 1;
        if (test.meta.sessionReused) stats.reused += 1;
        sessionReuse.set(platform, stats);
      }

      const timings = { ...(test?.phases ?? {}) };
      const sessionCreationMs = test?.meta?.sessionCreationMs;
      // deviceProvider is worker-scoped and keeps the last creation time, so
      // reused sessions report a stale value. Only fresh creations count.
      if (
        test?.meta?.sessionReused !== true &&
        typeof sessionCreationMs === 'number' &&
        sessionCreationMs > 0
      ) {
        timings.session_creation = sessionCreationMs;
      }

      for (const [phase, ms] of Object.entries(timings)) {
        if (typeof ms !== 'number' || !Number.isFinite(ms) || ms < 0) continue;
        const normalized = normalizePhaseKey(phase);
        if (!normalized) continue;
        const key = `${platform}::${normalized}`;
        const bucket = phaseBuckets.get(key) ?? [];
        bucket.push(ms);
        phaseBuckets.set(key, bucket);

        if (normalized === 'test_body' && normalizedSuite) {
          const suiteKey = `${platform}::${normalizedSuite}`;
          const suiteBucket = suiteTestBodyBuckets.get(suiteKey) ?? [];
          suiteBucket.push(ms);
          suiteTestBodyBuckets.set(suiteKey, suiteBucket);
        }
      }
    }
  }

  const result = {};

  for (const platform of [...testCounts.keys()].sort()) {
    result[`${platform}_tests_timed`] = testCounts.get(platform);
    const reuse = sessionReuse.get(platform);
    if (reuse && reuse.known > 0) {
      result[`${platform}_session_reuse_pct`] =
        Math.round((reuse.reused / reuse.known) * 1000) / 10;
    }
  }

  for (const key of [...phaseBuckets.keys()].sort()) {
    const values = phaseBuckets.get(key);
    const [platform, phase] = key.split('::');
    const sum = values.reduce((acc, v) => acc + v, 0);
    const avg = sum / values.length;
    const sorted = [...values].sort((a, b) => a - b);
    const p95Index = Math.min(
      sorted.length - 1,
      Math.max(0, Math.ceil(0.95 * sorted.length) - 1),
    );
    const p95 = sorted[p95Index];

    result[`${platform}_${phase}_avg_ms`] = Math.round(avg);
    result[`${platform}_${phase}_p95_ms`] = Math.round(p95);
  }

  for (const key of [...suiteTestBodyBuckets.keys()].sort()) {
    const values = suiteTestBodyBuckets.get(key);
    const [platform, suite] = key.split('::');
    const sum = values.reduce((acc, v) => acc + v, 0);
    const avg = sum / values.length;
    const sorted = [...values].sort((a, b) => a - b);
    const p95Index = Math.min(
      sorted.length - 1,
      Math.max(0, Math.ceil(0.95 * sorted.length) - 1),
    );
    const p95 = sorted[p95Index];

    result[`${platform}_${suite}_test_body_avg_ms`] = Math.round(avg);
    result[`${platform}_${suite}_test_body_p95_ms`] = Math.round(p95);
  }

  return result;
}

export {
  getE2EArtifactDimensions,
  getAppiumTimingsArtifactDimensions,
  normalizePhaseKey,
  aggregatePhaseTimingsForQaStats,
  countExecutedTestsFromPlaywrightJson,
  normalizeSpecPath,
  aggregateTimingsFromPlaywrightJson,
  countSkips,
  countDefinedTests,
  MAX_TIMING_SAMPLES,
  SHARD_TIMING_PERCENTILE,
  percentile,
  timingSamplesFromQaStats,
  mergePlatformTimingSamples,
  summarizeTimingSamples,
};
