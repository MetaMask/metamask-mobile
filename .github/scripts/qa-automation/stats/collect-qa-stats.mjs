#!/usr/bin/env node
/**
 *
 * Collects QA metrics into a qa-stats.json file, key: value format.
 * Metrics that could not be collected (missing artifacts, tests did not run)
 * are omitted from the output, i.e., they will not appear in the output file.
 *
 * Required env vars:
 *   GITHUB_TOKEN      — GitHub Actions token for API access
 *   GITHUB_REPOSITORY — Repository in "owner/repo" format (set automatically in Actions)
 * 
 * How to add a new metric:
 *   1. Add a collector function that returns a plain object
 *   2. Register it in the collectors array in main()
 * 
 * The only rule: never rename existing keys. The DB key used for storing the metrics is (project, run_id, namespace, metric_key). 
 * Renaming a key in the JSON creates a new series in the DB while the old name stops getting new data, 
 * which breaks the Grafana time series continuity. Adding and removing keys is fine.
 *
 * Artifact names used below are coupled to `name:` fields in run-appium-e2e-workflow.yml
 * (`playwright-json-report-${test-suite-name}`). Renaming either side silently drops
 * that metric from the output.
 *
 * MetaMetrics (top-level `metametrics` namespace): static scan of
 * `tests/helpers/analytics/expectations/*.ts` plus `LEGACY_INLINE_METAMETRICS_PATHS`
 * for specs not yet using declarative expectations. Event names are picked from
 * `name:` fields, `eventNames: [...]`, `onboardingEvents.*`, and event-ish `const` arrays.
 *
 * Example output:
 *   {
 *     "unit":          { "total_tests_run": 41957, "total_tests_skipped": 17, "bridge_tests_run": 5000, "other_tests_run": 1000 },
 *     "component_view":{ "total_tests_run": 94,    "total_tests_skipped": 0 },
 *     "integration":   { "total_tests_run": 11,    "total_tests_skipped": 0 },
 *     "e2e":           { "total_tests_run": 232,   "total_tests_skipped": 29,
 *                        "main_tests_run": 200, "main_android_tests_run": 200, "main_ios_tests_run": 200,
 *                        "confirmations_tests_run": 40 },
 *     "metametrics":   { "metametrics_events_checked_unique_count": 42,
 *                        "metametrics_events_checked_names_json": "[\"Action Button Clicked\", ...]" },
 *     "performance":   { "total_tests_defined": 21, "total_tests_skipped": 1,
 *                        "login_tests_defined": 11, "onboarding_tests_defined": 4 }
 *   }
 */

import { readFile, writeFile, mkdir, readdir, access } from 'fs/promises';
import { constants as fsConstants } from 'fs';
import { execSync } from 'child_process';
import { inflateRawSync } from 'zlib';
import { join, resolve } from 'path';
import { fileURLToPath } from 'url';

import {
  getE2EArtifactDimensions,
  getAppiumTimingsArtifactDimensions,
  aggregatePhaseTimingsForQaStats,
  countExecutedTestsFromPlaywrightJson,
  aggregateTimingsFromPlaywrightJson,
  countSkips,
  countDefinedTests,
  mergePlatformTimingSamples,
  summarizeTimingSamples,
  timingSamplesFromQaStats,
} from './qa-stats-e2e.mjs';

const GITHUB_TOKEN = process.env.GITHUB_TOKEN;
const GITHUB_REPOSITORY = process.env.GITHUB_REPOSITORY ?? 'MetaMask/metamask-mobile';

function isExecutedDirectly() {
  const self = fileURLToPath(import.meta.url);
  const invoked = process.argv[1] && resolve(process.argv[1]);
  return Boolean(invoked) && invoked === self;
}


// ---------------------------------------------------------------------------
// Static-scan targets
// Update these (easy with AI) if the repository directory structure or file-naming conventions
// change — the collectors below rely on them for skip/defined counts.
// ---------------------------------------------------------------------------
const SCAN_APP_DIR        = 'app';
const SCAN_E2E_SMOKE_DIRS = ['tests/smoke-appium'];
/** Declarative MetaMetrics expectations (`AnalyticsExpectations`) — primary source for QA event coverage. */
const SCAN_ANALYTICS_EXPECTATIONS_DIR = 'tests/helpers/analytics/expectations';
/**
 * E2E sources that still assert MetaMetrics inline (not only via expectations/*.analytics.ts).
 * Remove paths here when migrated to the expectations folder so the slim parser is enough.
 */
const LEGACY_INLINE_METAMETRICS_PATHS = [
  'tests/smoke-appium/confirmations/send/metricsValidationHelper.ts',
];
const PATH_ONBOARDING_EVENTS = 'tests/helpers/analytics/helpers.ts';
const SCAN_PERFORMANCE_DIR = 'tests/performance';

const PATTERN_CV_TEST_FILE   = /\.view(?:\..+)?\.test\.[jt]sx?$/;
const PATTERN_INTEGRATION_TEST_FILE = /\.integration\.test\.[jt]sx?$/;
const PATTERN_UNIT_TEST_FILE = /\.test\.[jt]sx?$/;
const PATTERN_E2E_SPEC_FILE  = /\.spec\.[jt]sx?$/;
const PATTERN_PERF_SPEC_FILE = /\.spec\.js$/;


// ---------------------------------------------------------------------------
// GitHub artifact helpers
// ---------------------------------------------------------------------------

let _runId = null;
let _artifactList = null;

let _successfulCiRunsPromise = null;

/**
 * Successful `push`/`schedule` ci.yml runs on main, newest first.
 * Memoized: several collectors (Playwright counts, timings, phase timings,
 * platform fallback) ask for the same list in one process.
 */
function listRecentSuccessfulCiRuns() {
  _successfulCiRunsPromise ??= fetchRecentSuccessfulCiRuns();
  return _successfulCiRunsPromise;
}

async function fetchRecentSuccessfulCiRuns() {
  const headers = {
    Authorization: `Bearer ${GITHUB_TOKEN}`,
    Accept: 'application/vnd.github+json',
  };

  const fetchSuccessfulForEvent = async (event) => {
    const maxPages = 3;
    const successful = [];
    for (let page = 1; page <= maxPages; page += 1) {
      const url = `https://api.github.com/repos/${GITHUB_REPOSITORY}/actions/workflows/ci.yml/runs?branch=main&status=completed&event=${event}&per_page=30&page=${page}`;
      const res = await fetch(url, { headers });
      if (!res.ok) {
        throw new Error(`Failed to fetch CI workflow runs (event=${event}): ${res.status} ${res.statusText}`);
      }
      const data = await res.json();
      const runs = data.workflow_runs ?? [];
      successful.push(...runs.filter((r) => r.conclusion === 'success'));
      if (runs.length < 30) break;
    }
    return successful;
  };

  const [pushRuns, scheduleRuns] = await Promise.all([
    fetchSuccessfulForEvent('push'),
    fetchSuccessfulForEvent('schedule'),
  ]);

  return [...pushRuns, ...scheduleRuns].sort(
    (a, b) => new Date(b.created_at) - new Date(a.created_at),
  );
}

/**
 * Fetches the ID of the latest successful CI workflow run on `main` triggered
 * by a `push` (merge-queue merge) or `schedule` event.
 *
 * `workflow_dispatch` and `workflow_call` runs are skipped: dispatch can be
 * a Namespace trial with a different artifact store, and `workflow_call` is
 * used for PR shadow runs.
 *
 * Do not query `status=success`. That filter can return a stale cached run
 * (it pinned QA Stats to a July 2026 push on 19 Aug 2026). Page completed
 * runs and keep the newest with `conclusion === 'success'`.
 *
 * Namespace jobs dual-upload Playwright JSON and coverage results to GitHub
 * so this collector can still see them via the GitHub artifacts API.
 *
 * The GitHub API only supports a single `event` filter per request, so both
 * event types are fetched in parallel and the most recently created run wins.
 *
 * @returns {Promise<string>}
 */
async function getLatestCiRunId() {
  const [run] = await listRecentSuccessfulCiRuns();

  if (!run) {
    throw new Error('No successful CI workflow runs found on main (push or schedule)');
  }

  console.log(`[run] Using latest successful ci run #${run.run_number} (id=${run.id}, event=${run.event}, ${run.created_at})`);
  return String(run.id);
}

async function getRunId() {
  if (_runId) return _runId;
  _runId = await getLatestCiRunId();
  return _runId;
}

/**
 * Fetches (and caches) the list of artifact names for the triggering CI run.
 * First call fetches and stores, every subsequent call returns the cached value.
 * 
 * @returns {Promise<Array>}
 */
async function getArtifactList() {
  if (_artifactList) return _artifactList;

  _artifactList = await listRunArtifacts(await getRunId());
  return _artifactList;
}

const _runArtifactsPromises = new Map();

/** Memoized per run ID: the same run's artifact list is read more than once. */
function listRunArtifacts(runId) {
  if (!_runArtifactsPromises.has(runId)) {
    _runArtifactsPromises.set(runId, fetchRunArtifacts(runId));
  }
  return _runArtifactsPromises.get(runId);
}

async function fetchRunArtifacts(runId) {
  const artifacts = [];
  let page = 1;

  while (true) {
    const url = `https://api.github.com/repos/${GITHUB_REPOSITORY}/actions/runs/${runId}/artifacts?per_page=100&page=${page}`;
    const res = await fetch(url, {
      headers: {
        Authorization: `Bearer ${GITHUB_TOKEN}`,
        Accept: 'application/vnd.github+json',
      },
    });

    if (!res.ok) {
      throw new Error(`Failed to list artifacts (page ${page}): ${res.status} ${res.statusText}`);
    }

    const data = await res.json();
    artifacts.push(...data.artifacts);

    if (data.artifacts.length < 100) break;
    page++;
  }

  return artifacts.filter((a) => !a.expired);
}

/**
 * Downloads a named artifact from the triggering CI run, extracts it into a
 * local directory named after the artifact, and returns that directory path.
 *
 * @param {string} artifactName
 * @returns {Promise<string>} Path to the directory containing the extracted files
 */
async function downloadArtifact(artifactName, source = null) {
  const defaultRunId = await getRunId();
  const runId = source?.runId ?? defaultRunId;
  const artifacts = source?.artifacts ?? (await getArtifactList());
  const artifact = artifacts.find((a) => a.name === artifactName);
  const dirName = runId === defaultRunId ? artifactName : `${artifactName}-run-${runId}`;

  if (!artifact) {
    throw new Error(
      `Artifact "${artifactName}" not found in run ${runId}`,
    );
  }

  // Idempotent: if the artifact has already been downloaded and extracted in
  // this process, reuse the existing directory (collectors may request the
  // same artifact). The presence of the marker zip is enough to confirm a
  // previous successful extraction.
  const destDirCached = `./${dirName}`;
  const cachedZip = join(destDirCached, `${artifactName}.zip`);
  try {
    await access(cachedZip, fsConstants.F_OK);
    return destDirCached;
  } catch {
    // not cached — fall through to download
  }

  // GitHub redirects to a pre-signed S3 URL. Follow manually so the
  // Authorization header is not forwarded to S3.
  const redirectRes = await fetch(artifact.archive_download_url, {
    headers: {
      Authorization: `Bearer ${GITHUB_TOKEN}`,
      Accept: 'application/vnd.github+json',
    },
    redirect: 'manual',
  });

  const downloadUrl = redirectRes.headers.get('location');
  if (!downloadUrl) {
    throw new Error(`No redirect URL returned for artifact "${artifactName}"`);
  }

  const zipRes = await fetch(downloadUrl);
  if (!zipRes.ok) {
    throw new Error(
      `Failed to download artifact "${artifactName}": ${zipRes.status} ${zipRes.statusText}`,
    );
  }

  const destDir = `./${dirName}`;
  await mkdir(destDir, { recursive: true });
  const zipPath = join(destDir, `${artifactName}.zip`);
  await writeFile(zipPath, Buffer.from(await zipRes.arrayBuffer()));
  execSync(`unzip -q "${zipPath}" -d "${destDir}"`);

  return destDir;
}

// ---------------------------------------------------------------------------
// Collectors — one async function per metric source
// ---------------------------------------------------------------------------

/**
 * Recursively collects file paths under `dir` that satisfy `predicate(filename)`.
 *
 * @param {string} dir
 * @param {(name: string) => boolean} predicate
 * @returns {Promise<string[]>}
 */
async function walkFiles(dir, predicate) {
  const results = [];
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch (err) {
    if (err && err.code === 'ENOENT') return results;
    throw err;
  }
  for (const entry of entries) {
    if (entry.isDirectory() && entry.name === 'api-specs') {
      continue;
    }
    const fullPath = join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...(await walkFiles(fullPath, predicate)));
    } else if (entry.isFile() && predicate(entry.name)) {
      results.push(fullPath);
    }
  }
  return results;
}

// ---------------------------------------------------------------------------
// E2E MetaMetrics event names (static scan)
// Primary: tests/helpers/analytics/expectations/*.ts (AnalyticsExpectations).
// Legacy: explicit paths that still use getEventsPayloads / inline comparisons.
// ---------------------------------------------------------------------------

/**
 * Loads onboarding event key → display name map from tests/helpers/analytics/helpers.ts.
 *
 * @returns {Promise<Record<string, string>>}
 */
async function loadOnboardingEventsMap() {
  const raw = await readFile(PATH_ONBOARDING_EVENTS, 'utf8');
  const marker = 'export const onboardingEvents = {';
  const idx = raw.indexOf(marker);
  if (idx === -1) return {};
  const start = raw.indexOf('{', idx);
  let depth = 0;
  let i = start;
  for (; i < raw.length; i += 1) {
    const c = raw[i];
    if (c === '{') depth += 1;
    else if (c === '}') {
      depth -= 1;
      if (depth === 0) break;
    }
  }
  const body = raw.slice(start + 1, i);
  const map = {};
  for (const m of body.matchAll(/(\w+)\s*:\s*(?:\r?\n\s*)?['"]([^'"]+)['"]\s*,?/g)) {
    map[m[1]] = m[2];
  }
  return map;
}

/**
 * @param {string} source
 * @returns {Record<string, string>}
 */
function parseConstStringLiterals(source) {
  const out = {};
  for (const m of source.matchAll(/\bconst\s+(\w+)\s*=\s*['"]([^'"]+)['"]\s*;/g)) {
    out[m[1]] = m[2];
  }
  return out;
}

/**
 * Content between "[" and matching "]" at the same nesting depth (naive bracket count).
 *
 * @param {string} source
 * @param {number} openBracketIdx index of '[' opening the array
 * @returns {string|null}
 */
function sliceBalancedSquareBracketInner(source, openBracketIdx) {
  if (source[openBracketIdx] !== '[') return null;
  let depth = 0;
  for (let i = openBracketIdx; i < source.length; i += 1) {
    const c = source[i];
    if (c === '[') depth += 1;
    else if (c === ']') {
      depth -= 1;
      if (depth === 0) return source.slice(openBracketIdx + 1, i);
    }
  }
  return null;
}

/**
 * Segment from CSV inside `eventNames:` or event-ish `const` arrays. Spread/rest is skipped —
 * duplicated by a sibling `const *Names*` list when present (e.g. `...transactionEventNames`).
 *
 * @param {string} token
 * @param {Record<string, string>} onboardingMap
 * @param {Record<string, string>} strConsts
 * @returns {string|null}
 */
function resolveDeclarativeExpectationListToken(token, onboardingMap, strConsts) {
  const t = token.replace(/^\s+|\s+$/g, '');
  if (!t) return null;
  const lit = t.match(/^['"]([^'"]+)['"]$/);
  if (lit) return lit[1];
  const onb = t.match(/^onboardingEvents\.(\w+)$/);
  if (onb && onboardingMap[onb[1]]) return onboardingMap[onb[1]];
  if (/^\.\.\.\s*\w+$/.test(t)) return null;
  if (strConsts[t]) return strConsts[t];
  return null;
}

/**
 * @param {string} inner
 * @param {Record<string, string>} onboardingMap
 * @param {Record<string, string>} strConsts
 * @param {Set<string>} out
 */
function collectExpectationCsvArrayInner(inner, onboardingMap, strConsts, out) {
  for (const part of inner.split(',')) {
    const v = resolveDeclarativeExpectationListToken(part, onboardingMap, strConsts);
    if (v) out.add(v);
  }
}

/**
 * Event names from declarative `*.analytics.ts`: `eventNames:` arrays, onboarding refs,
 * `name:` entries, string/const lookups, and event-ish `const [...]` declarations.
 *
 * @param {string} source
 * @param {Record<string, string>} onboardingMap
 * @param {Set<string>} out
 */
function collectFromDeclarativeExpectationsSource(source, onboardingMap, out) {
  const strConsts = parseConstStringLiterals(source);

  for (const m of source.matchAll(/\bonboardingEvents\.(\w+)/g)) {
    const v = onboardingMap[m[1]];
    if (v) out.add(v);
  }
  for (const m of source.matchAll(/\bname:\s*['"]([^'"]+)['"]/g)) {
    out.add(m[1]);
  }
  for (const m of source.matchAll(/\bname:\s*onboardingEvents\.(\w+)/g)) {
    const v = onboardingMap[m[1]];
    if (v) out.add(v);
  }
  // Allow `name: IDENT,` (more properties follow) or `name: IDENT }` (single-field expectation object).
  for (const m of source.matchAll(/\bname:\s*(\w+)\s*[},]/g)) {
    const v = strConsts[m[1]];
    if (v) out.add(v);
  }

  for (const em of source.matchAll(/\beventNames:\s*\[/g)) {
    const openIdx = em.index + em[0].length - 1;
    const inner = sliceBalancedSquareBracketInner(source, openIdx);
    if (inner) collectExpectationCsvArrayInner(inner, onboardingMap, strConsts, out);
  }

  const reArrays = /\bconst\s+(\w+)\s*=\s*\[([\s\S]*?)\];/g;
  let am;
  while ((am = reArrays.exec(source)) !== null) {
    const varName = am[1];
    const inner = am[2];
    const looksLikeEventList =
      /(?:event|Event|Expected|expectation|analytics|Names)/.test(varName) ||
      /\bonboardingEvents\b|\bexpectedEvents\b/.test(inner);
    if (!looksLikeEventList) continue;
    collectExpectationCsvArrayInner(inner, onboardingMap, strConsts, out);
  }
}

/**
 * @param {string} source
 * @returns {Record<string, Record<string, string>>} enumName -> (member -> string value)
 */
function parseEnumStringMembers(source) {
  const enums = {};
  const re = /\benum\s+(\w+)\s*\{/g;
  let m;
  while ((m = re.exec(source)) !== null) {
    const enumName = m[1];
    const start = source.indexOf('{', m.index);
    let depth = 0;
    let i = start;
    for (; i < source.length; i += 1) {
      const c = source[i];
      if (c === '{') depth += 1;
      else if (c === '}') {
        depth -= 1;
        if (depth === 0) break;
      }
    }
    const inner = source.slice(start + 1, i);
    const members = {};
    for (const em of inner.matchAll(/\b(\w+)\s*=\s*['"]([^'"]+)['"]\s*,?/g)) {
      members[em[1]] = em[2];
    }
    if (Object.keys(members).length > 0) enums[enumName] = members;
  }
  return enums;
}

/**
 * @param {string} source
 * @returns {Record<string, Record<string, string>>}
 */
function parseConstObjectStringValues(source) {
  const maps = {};
  const re = /\bconst\s+(\w+)\s*=\s*\{/g;
  let m;
  while ((m = re.exec(source)) !== null) {
    const start = source.indexOf('{', m.index);
    let depth = 0;
    let i = start;
    for (; i < source.length; i += 1) {
      const c = source[i];
      if (c === '{') depth += 1;
      else if (c === '}') {
        depth -= 1;
        if (depth === 0) break;
      }
    }
    const inner = source.slice(start + 1, i);
    const props = {};
    for (const km of inner.matchAll(/\b(\w+)\s*:\s*['"]([^'"]+)['"]\s*,?/g)) {
      props[km[1]] = km[2];
    }
    const varName = m[1];
    if (Object.keys(props).length > 0) maps[varName] = props;
  }
  return maps;
}

/**
 * @param {string} token
 * @param {Record<string, string>} onboardingMap
 * @param {Record<string, Record<string, string>>} enums
 * @param {Record<string, Record<string, string>>} objectMaps
 * @param {Record<string, string>} strConsts
 * @returns {string|null}
 */
function resolveLegacyMetaMetricsToken(token, onboardingMap, enums, objectMaps, strConsts) {
  const t = token.replace(/^\s+|\s+$/g, '');
  if (!t) return null;
  const lit = t.match(/^['"]([^'"]+)['"]$/);
  if (lit) return lit[1];
  const onb = t.match(/^onboardingEvents\.(\w+)$/);
  if (onb && onboardingMap[onb[1]]) return onboardingMap[onb[1]];
  const qual = t.match(/^(\w+)\.(\w+)$/);
  if (qual) {
    const [, base, mem] = qual;
    if (enums[base]?.[mem]) return enums[base][mem];
    if (objectMaps[base]?.[mem]) return objectMaps[base][mem];
  }
  if (strConsts[t]) return strConsts[t];
  return null;
}

/**
 * Inline MetaMetrics checks in specs (getEventsPayloads, `event.event ===`, enums, etc.).
 *
 * @param {string} source
 * @param {Record<string, string>} onboardingMap
 * @param {Set<string>} out
 */
function collectFromLegacyInlineAnalyticsSource(source, onboardingMap, out) {
  const enums = parseEnumStringMembers(source);
  const strConsts = parseConstStringLiterals(source);
  const objectMaps = parseConstObjectStringValues(source);

  for (const m of source.matchAll(/\bonboardingEvents\.(\w+)/g)) {
    const v = onboardingMap[m[1]];
    if (v) out.add(v);
  }
  for (const m of source.matchAll(/event\.event\s*===\s*['"]([^'"]+)['"]/g)) {
    out.add(m[1]);
  }
  for (const m of source.matchAll(/event\.event\s*===\s*(\w+)\.(\w+)/g)) {
    const v = resolveLegacyMetaMetricsToken(
      `${m[1]}.${m[2]}`,
      onboardingMap,
      enums,
      objectMaps,
      strConsts,
    );
    if (v) out.add(v);
  }
  for (const m of source.matchAll(/findEvent\([^,]+,\s*['"]([^'"]+)['"]/g)) {
    out.add(m[1]);
  }
  for (const m of source.matchAll(/findEvent\([^,]+,\s*onboardingEvents\.(\w+)/g)) {
    const v = onboardingMap[m[1]];
    if (v) out.add(v);
  }
  for (const m of source.matchAll(/filterEvents\(\s*[^,]+,\s*['"]([^'"]+)['"]/g)) {
    out.add(m[1]);
  }
  for (const m of source.matchAll(/filterEvents\(\s*[^,]+,\s*onboardingEvents\.(\w+)/g)) {
    const v = onboardingMap[m[1]];
    if (v) out.add(v);
  }
  for (const m of source.matchAll(/\bevent:\s*([A-Za-z_]\w*)\s*[,}]/g)) {
    const v = strConsts[m[1]];
    if (v) out.add(v);
  }
  // Allow optional args after the event array (e.g. timeout): `], 5000)` not only `])`.
  for (const m of source.matchAll(
    /getEventsPayloads\s*\(\s*[^,]+,\s*\[([\s\S]*?)\]\s*(?:,\s*[^)]+)?\s*\)/g,
  )) {
    const inner = m[1];
    for (const sm of inner.matchAll(/['"]([^'"]+)['"]/g)) {
      out.add(sm[1]);
    }
    for (const sm of inner.matchAll(/\bonboardingEvents\.(\w+)/g)) {
      const v = onboardingMap[sm[1]];
      if (v) out.add(v);
    }
    for (const part of inner.split(',')) {
      const v = resolveLegacyMetaMetricsToken(
        part,
        onboardingMap,
        enums,
        objectMaps,
        strConsts,
      );
      if (v) out.add(v);
    }
  }

  const reArrays = /\bconst\s+(\w+)\s*=\s*\[([\s\S]*?)\];/g;
  let am;
  while ((am = reArrays.exec(source)) !== null) {
    const varName = am[1];
    const inner = am[2];
    const looksLikeEventList =
      /(?:event|Event|Expected|expectation|analytics|Names)/.test(varName) ||
      /\bonboardingEvents\b|\bexpectedEvents\b/.test(inner);
    if (!looksLikeEventList) continue;
    for (const part of inner.split(',')) {
      const v = resolveLegacyMetaMetricsToken(
        part,
        onboardingMap,
        enums,
        objectMaps,
        strConsts,
      );
      if (v) out.add(v);
    }
  }
}

/**
 * @returns {Promise<Array<{ path: string, mode: 'expectations' | 'legacy' }>>}
 */
async function gatherE2EMetaMetricsSourceFiles() {
  const out = [];

  try {
    for (const f of await walkFiles(SCAN_ANALYTICS_EXPECTATIONS_DIR, (n) => n.endsWith('.ts'))) {
      out.push({ path: f, mode: 'expectations' });
    }
  } catch {
    // Sparse checkout or missing path
  }

  for (const p of LEGACY_INLINE_METAMETRICS_PATHS) {
    try {
      await access(p, fsConstants.F_OK);
      out.push({ path: p, mode: 'legacy' });
    } catch {
      // File removed or renamed — update LEGACY_INLINE_METAMETRICS_PATHS
    }
  }

  return out;
}

/**
 * Static scan for distinct MetaMetrics event display names asserted in E2E.
 *
 * @returns {Promise<{ metametrics_events_checked_unique_count: number, metametrics_events_checked_names_json: string }>}
 */
async function collectE2EMetaMetricsEventCoverage() {
  const onboardingMap = await loadOnboardingEventsMap();
  const names = new Set();
  const entries = await gatherE2EMetaMetricsSourceFiles();
  console.log(`[metametrics] scanning ${entries.length} file(s) for referenced event names`);

  for (const { path: filePath, mode } of entries) {
    const source = await readFile(filePath, 'utf8');
    if (mode === 'expectations') {
      collectFromDeclarativeExpectationsSource(source, onboardingMap, names);
    } else {
      collectFromLegacyInlineAnalyticsSource(source, onboardingMap, names);
    }
  }

  const sorted = [...names].sort((a, b) => a.localeCompare(b));
  const payload = {
    metametrics_events_checked_unique_count: sorted.length,
    metametrics_events_checked_names_json: JSON.stringify(sorted),
  };
  console.log(
    `[metametrics] ${sorted.length} unique event name(s) referenced in E2E sources`,
  );
  return payload;
}

/**
 * Top-level `metametrics` namespace in qa-stats.json (static E2E event-name coverage).
 *
 * @returns {Promise<Record<string, unknown>>}
 */
async function collectMetametricsQaStats() {
  try {
    return await collectE2EMetaMetricsEventCoverage();
  } catch (err) {
    console.warn(`[metametrics] static scan failed, skipping namespace: ${err.message}`);
    return {};
  }
}

/**
 * Extracts a feature folder name from a Jest test file path.
 *
 * Priority:
 *   app/components/UI/<Feature>/  → <Feature> (e.g. Bridge, Perps, Earn)
 *   app/components/Views/<Feature>/ → <Feature> (e.g. Wallet, AssetDetails)
 *   app/<folder>/                 → <folder>  (e.g. util, core, hooks)
 *
 * @param {string} testFilePath
 * @returns {string}
 */
function getFeatureFolder(testFilePath) {
  const normalize = (s) => s.toLowerCase().replace(/-/g, '_');
  // app/components/UI/<Feature>/  → <Feature>
  const uiMatch = testFilePath.match(/app\/components\/UI\/([^/]+)/);
  if (uiMatch) return normalize(uiMatch[1]);
  // app/components/Views/<Feature>/ → <Feature>
  const viewsMatch = testFilePath.match(/app\/components\/Views\/([^/]+)/);
  if (viewsMatch) return normalize(viewsMatch[1]);
  // app/components/<other>/ → components_<other> (e.g. components_snaps, components_hooks)
  const componentsMatch = testFilePath.match(/app\/components\/([^/]+)/);
  if (componentsMatch) return `components_${normalize(componentsMatch[1])}`;
  // app/<folder>/ → <folder> (e.g. core, util, store, selectors, component_library)
  const appMatch = testFilePath.match(/app\/([^/]+)/);
  return appMatch ? normalize(appMatch[1]) : 'other';
}

/**
 * Downloads all shard artifacts matching artifactPattern, reads the
 * jest-results.json from each, and returns test counts grouped by feature folder.
 *
 * Folders whose total count is below minFolderCount are merged into `other`
 * to reduce noise (useful for unit tests which have hundreds of component-level folders).
 *
 * @param {RegExp} artifactPattern
 * @param {string} label — used in log messages
 * @param {number} [minFolderCount=0] — folders with fewer tests are bucketed into `other`
 * @returns {Promise<Record<string, number>>}
 */
async function collectShardCounts(artifactPattern, label, minFolderCount = 0) {
  const artifacts = await getArtifactList();
  const shardArtifacts = artifacts.filter((a) => artifactPattern.test(a.name));
  console.log(`[${label}] found ${shardArtifacts.length} shard artifact(s)`);

  if (shardArtifacts.length === 0) return {};

  const folderCounts = {};
  let total = 0;

  for (const artifact of shardArtifacts) {
    const destDir = await downloadArtifact(artifact.name);
    const raw = await readFile(join(destDir, 'jest-results.json'), 'utf8');
    const { testResults } = JSON.parse(raw);
    // Jest --json CLI output uses `name` for the file path and `assertionResults`
    // for per-test outcomes (not numPassingTests/numFailingTests which are top-level aggregates).
    for (const { name, assertionResults } of testResults) {
      const passed = assertionResults.filter((r) => r.status === 'passed').length;
      const failed = assertionResults.filter((r) => r.status === 'failed').length;
      const count = passed + failed;
      total += count;
      const folder = getFeatureFolder(name);
      folderCounts[folder] = (folderCounts[folder] ?? 0) + count;
    }
  }

  console.log(`[${label}] total: ${total}`);
  const result = { total_tests_run: total };
  for (const [folder, count] of Object.entries(folderCounts)) {
    if (minFolderCount > 0 && count < minFolderCount) {
      result.other_tests_run = (result.other_tests_run ?? 0) + count;
    } else {
      result[`${folder}_tests_run`] = count;
    }
  }
  return result;
}

async function collectComponentViewTestCount() {
  console.log('[component-view] collecting per-suite counts from shard artifacts...');
  const result = await collectShardCounts(/^coverage-cv-\d+$/, 'component-view');
  if (Object.keys(result).length === 0) return result;

  const isViewTestFile = (name) => PATTERN_CV_TEST_FILE.test(name);
  const files = await walkFiles(SCAN_APP_DIR, isViewTestFile);
  let defined = 0, skips = 0;
  for (const f of files) {
    const source = await readFile(f, 'utf8');
    defined += countDefinedTests(source);
    skips += countSkips(source);
  }
  result.total_tests_defined = defined;
  result.total_tests_skipped = skips;

  // Coverage from the pre-computed nyc json-summary report produced by
  // the merge-unit-and-component-view-tests job in ci.yml.
  try {
    const destDir = await downloadArtifact('cv-test-coverage-summary');
    const summary = JSON.parse(await readFile(join(destDir, 'coverage-summary.json'), 'utf8'));
    const { lines, statements, branches, functions } = summary.total;
    result.coverage_line = Math.round(lines.pct * 10) / 10;
    result.coverage_statement = Math.round(statements.pct * 10) / 10;
    result.coverage_branch = Math.round(branches.pct * 10) / 10;
    result.coverage_function = Math.round(functions.pct * 10) / 10;
    console.log(
      `[component-view] coverage — line: ${result.coverage_line}%, stmt: ${result.coverage_statement}%, branch: ${result.coverage_branch}%, fn: ${result.coverage_function}%`,
    );
  } catch (err) {
    console.warn(`[component-view] coverage summary not available, skipping: ${err.message}`);
  }

  return result;
}

async function collectIntegrationTestCount() {
  console.log(
    '[integration] collecting per-suite counts from shard artifacts...',
  );
  const result = await collectShardCounts(
    /^coverage-integration-\d+$/,
    'integration',
  );
  if (Object.keys(result).length === 0) return result;

  const isIntegrationTestFile = (name) =>
    PATTERN_INTEGRATION_TEST_FILE.test(name);
  const files = await walkFiles(SCAN_APP_DIR, isIntegrationTestFile);
  let defined = 0, skips = 0;
  for (const f of files) {
    const source = await readFile(f, 'utf8');
    defined += countDefinedTests(source);
    skips += countSkips(source);
  }
  result.total_tests_defined = defined;
  result.total_tests_skipped = skips;

  // Coverage from the pre-computed nyc json-summary report produced by
  // the merge-unit-and-component-view-tests job in ci.yml.
  try {
    const destDir = await downloadArtifact('integration-test-coverage-summary');
    const summary = JSON.parse(
      await readFile(join(destDir, 'coverage-summary.json'), 'utf8'),
    );
    const { lines, statements, branches, functions } = summary.total;
    result.coverage_line = Math.round(lines.pct * 10) / 10;
    result.coverage_statement = Math.round(statements.pct * 10) / 10;
    result.coverage_branch = Math.round(branches.pct * 10) / 10;
    result.coverage_function = Math.round(functions.pct * 10) / 10;
    console.log(
      `[integration] coverage — line: ${result.coverage_line}%, stmt: ${result.coverage_statement}%, branch: ${result.coverage_branch}%, fn: ${result.coverage_function}%`,
    );
  } catch (err) {
    console.warn(
      `[integration] coverage summary not available, skipping: ${err.message}`,
    );
  }

  return result;
}

async function collectUnitTestCount() {
  console.log('[unit] collecting per-suite counts from shard artifacts...');
  // minFolderCount=200: buckets individual component-level folders into `other`,
  // keeping only meaningful team-level categories (bridge, perps, confirmations, etc.)
  const result = await collectShardCounts(/^coverage-unit-\d+$/, 'unit', 200);
  if (Object.keys(result).length === 0) return result;

  // Unit test files: *.test.{ts,tsx,js} excluding view and integration suites.
  const isUnitTestFile = (name) =>
    PATTERN_UNIT_TEST_FILE.test(name) &&
    !PATTERN_CV_TEST_FILE.test(name) &&
    !PATTERN_INTEGRATION_TEST_FILE.test(name);
  const files = await walkFiles(SCAN_APP_DIR, isUnitTestFile);
  let defined = 0, skips = 0;
  for (const f of files) {
    const source = await readFile(f, 'utf8');
    defined += countDefinedTests(source);
    skips += countSkips(source);
  }
  result.total_tests_defined = defined;
  result.total_tests_skipped = skips;

  // Coverage from the pre-computed nyc json-summary report produced by
  // the merge-unit-and-component-view-tests job in ci.yml.
  try {
    const destDir = await downloadArtifact('unit-test-coverage-summary');
    const summary = JSON.parse(await readFile(join(destDir, 'coverage-summary.json'), 'utf8'));
    const { lines, statements, branches, functions } = summary.total;
    result.coverage_line = Math.round(lines.pct * 10) / 10;
    result.coverage_statement = Math.round(statements.pct * 10) / 10;
    result.coverage_branch = Math.round(branches.pct * 10) / 10;
    result.coverage_function = Math.round(functions.pct * 10) / 10;
    console.log(
      `[unit] coverage — line: ${result.coverage_line}%, stmt: ${result.coverage_statement}%, branch: ${result.coverage_branch}%, fn: ${result.coverage_function}%`,
    );
  } catch (err) {
    console.warn(`[unit] coverage summary not available, skipping: ${err.message}`);
  }

  return result;
}

/**
 * Reads Playwright JSON report from an extracted artifact directory.
 *
 * @param {string} destDir
 * @returns {Promise<object>}
 */
async function readPlaywrightJsonReport(destDir) {
  const candidates = [
    join(destDir, 'playwright-report.json'),
    join(destDir, 'tests/test-reports/playwright-json/playwright-report.json'),
  ];
  for (const candidate of candidates) {
    try {
      // Read directly — do not access() first (TOCTOU / CodeQL).
      return JSON.parse(await readFile(candidate, 'utf8'));
    } catch (err) {
      if (err && err.code !== 'ENOENT') throw err;
    }
  }
  const found = await walkFiles(destDir, (name) => name === 'playwright-report.json');
  if (found.length === 0) {
    throw new Error(`playwright-report.json not found in ${destDir}`);
  }
  return JSON.parse(await readFile(found[0], 'utf8'));
}

const MAX_FALLBACK_RUNS_TO_SCAN = 10;
const PLATFORM_FALLBACK_EVENT = { android: 'push', ios: 'schedule' };

/**
 * Pushes to main only run Android Appium; scheduled runs only run iOS. When the
 * selected run lacks a platform, pull it from the newest successful run of the
 * event that runs that platform.
 */
async function findFallbackPlatformArtifacts(
  platform,
  parseDims = getE2EArtifactDimensions,
  label = 'e2e_test_times',
) {
  const defaultRunId = await getRunId();
  const runs = (await listRecentSuccessfulCiRuns())
    .filter((r) => String(r.id) !== defaultRunId && r.event === PLATFORM_FALLBACK_EVENT[platform])
    .slice(0, MAX_FALLBACK_RUNS_TO_SCAN);

  for (const run of runs) {
    const runId = String(run.id);
    const artifacts = await listRunArtifacts(runId);
    const matching = artifacts
      .map((a) => ({ artifact: a, dims: parseDims(a.name) }))
      .filter(({ dims }) => dims?.platform === platform);
    if (matching.length > 0) {
      console.log(
        `[${label}] no ${platform} Appium artifacts on the selected run; ` +
          `using ${matching.length} from ci run #${run.run_number} (id=${runId}, event=${run.event})`,
      );
      return matching.map((m) => ({ ...m, source: { runId, artifacts } }));
    }
  }
  console.warn(
    `[${label}] no ${platform} Appium artifacts in the last ${runs.length} fallback run(s)`,
  );
  return [];
}

/**
 * Appium report artifacts for the selected run, plus a per-platform fallback to
 * the newest scheduled run for any platform the selected run lacks.
 */
let _appiumReports = null;

async function collectAppiumReportArtifacts() {
  if (_appiumReports) return _appiumReports;
  const artifacts = await getArtifactList();
  const reports = artifacts
    .map((a) => ({ artifact: a, dims: getE2EArtifactDimensions(a.name), source: null }))
    .filter(({ dims }) => dims);

  for (const platform of ['android', 'ios']) {
    if (!reports.some(({ dims }) => dims.platform === platform)) {
      reports.push(...(await findFallbackPlatformArtifacts(platform)));
    }
  }
  _appiumReports = reports;
  return reports;
}

// Collects Appium E2E test counts from Playwright JSON artifacts.
async function collectE2ECounts() {
  const platformCounts = { android: 0, ios: 0 };
  const suiteCounts = {};

  const e2eArtifacts = await collectAppiumReportArtifacts();
  console.log(`[e2e] found ${e2eArtifacts.length} Appium Playwright artifact(s)`);

  if (e2eArtifacts.length === 0) {
    console.log(
      '[e2e] no Appium Playwright report artifacts found — skipping run counts (see `metametrics` namespace for static event coverage)',
    );
  } else {
    for (const { artifact, dims, source } of e2eArtifacts) {
      const { platform, suiteTag } = dims;

      const destDir = await downloadArtifact(artifact.name, source);
      const report = await readPlaywrightJsonReport(destDir);
      const count = countExecutedTestsFromPlaywrightJson(report);
      console.log(`[e2e] ${artifact.name}: ${count} test(s)`);

      platformCounts[platform] += count;

      if (platform === 'android' && suiteTag) {
        suiteCounts[suiteTag] = (suiteCounts[suiteTag] ?? 0) + count;
      }
    }
  }

  const androidMain = platformCounts.android;
  const iosMain = platformCounts.ios;

  const result = {};

  if (e2eArtifacts.length > 0) {
    if (androidMain > 0 || iosMain > 0) {
      result.main_tests_run = androidMain;
      result.main_android_tests_run = androidMain;
      result.main_ios_tests_run = iosMain;
    }
    result.total_tests_run = androidMain;

    for (const [tag, count] of Object.entries(suiteCounts)) {
      result[`${tag}_tests_run`] = count;
    }
  }

  const isSpecTs = (name) => PATTERN_E2E_SPEC_FILE.test(name);
  let defined = 0, skips = 0;
  for (const dir of SCAN_E2E_SMOKE_DIRS) {
    const files = await walkFiles(dir, isSpecTs);
    for (const f of files) {
      const source = await readFile(f, 'utf8');
      defined += countDefinedTests(source);
      skips += countSkips(source);
    }
  }
  result.total_tests_defined = defined;
  result.total_tests_skipped = skips;

  return result;
}

async function collectE2ETestTimes() {
  const e2eArtifacts = await collectAppiumReportArtifacts();
  const defaultRunId = await getRunId();

  console.log(`[e2e_test_times] found ${e2eArtifacts.length} Appium Playwright artifact(s)`);
  const { samples: previous, sources: previousSources } = await fetchPreviousTimingSamples();

  if (e2eArtifacts.length === 0) {
    const timings = summarizeTimingSamples(previous);
    if (Object.keys(timings).length === 0) {
      console.warn(
        '[e2e_test_times] no playwright-json-report-appium-* artifacts on the selected CI run — ' +
          'Appium timing-balanced sharding will fall back to equal-count splits until the next successful collect',
      );
      return {};
    }
    console.warn(
      `[e2e_test_times] no playwright-json-report-appium-* artifacts on the selected CI run — ` +
        `republishing retained timing history for ${Object.keys(previous).length} spec file(s)`,
    );
    return { timings, samples: previous, sources: previousSources };
  }

  // A run's durations may only enter the retained window once. Fallback runs are
  // reused across collections, so skip platforms whose source run is already in.
  const sources = { ...previousSources };
  const acc = {};
  for (const { artifact, dims, source } of e2eArtifacts) {
    const runId = source?.runId ?? defaultRunId;
    if (previousSources[dims.platform] === runId) continue;
    sources[dims.platform] = runId;

    const destDir = await downloadArtifact(artifact.name, source);
    const report = await readPlaywrightJsonReport(destDir);
    aggregateTimingsFromPlaywrightJson(report, dims.platform, acc);
  }

  for (const spec of Object.keys(acc)) {
    for (const platform of Object.keys(acc[spec])) {
      acc[spec][platform] = Math.round(acc[spec][platform] * 1000) / 1000;
    }
  }

  const samples = mergePlatformTimingSamples(previous, acc);
  const timings = summarizeTimingSamples(samples);
  console.log(
    `[e2e_test_times] aggregated ${Object.keys(acc).length} spec file(s); ` +
      `publishing p75 across ${Object.keys(samples).length} retained spec history entries`,
  );
  return { timings, samples, sources };
}

/**
 * Collects granular Appium PhaseTimer timings (`appium-timings-*` artifacts)
 * into flat per-platform avg/p95 ms metrics for Grafana.
 */
async function collectE2EPhaseTimings() {
  const artifacts = await getArtifactList();
  const timingArtifacts = artifacts
    .map((a) => ({
      artifact: a,
      dims: getAppiumTimingsArtifactDimensions(a.name),
      source: null,
    }))
    .filter(({ dims }) => dims);

  for (const platform of ['android', 'ios']) {
    if (!timingArtifacts.some(({ dims }) => dims.platform === platform)) {
      timingArtifacts.push(
        ...(await findFallbackPlatformArtifacts(
          platform,
          getAppiumTimingsArtifactDimensions,
          'e2e_phase_timings',
        )),
      );
    }
  }

  console.log(
    `[e2e_phase_timings] found ${timingArtifacts.length} Appium phase-timing artifact(s)`,
  );
  if (timingArtifacts.length === 0) return {};

  const suitePayloads = [];
  for (const { artifact, dims, source } of timingArtifacts) {
    const destDir = await downloadArtifact(artifact.name, source);
    const jsonFiles = await walkFiles(destDir, (name) => name.endsWith('.json'));
    for (const file of jsonFiles) {
      try {
        const payload = JSON.parse(await readFile(file, 'utf8'));
        suitePayloads.push({
          platform: dims.platform,
          suiteTag: dims.suiteTag,
          payload,
        });
      } catch (err) {
        console.warn(
          `[e2e_phase_timings] skipping invalid JSON ${file}: ${err.message}`,
        );
      }
    }
  }

  const result = aggregatePhaseTimingsForQaStats(suitePayloads);
  console.log(
    `[e2e_phase_timings] aggregated ${Object.keys(result).length} metric(s) from ${suitePayloads.length} suite file(s)`,
  );
  return result;
}

const MAX_PREVIOUS_QA_STATS_ZIP_BYTES = 50 * 1024 * 1024;
const MAX_PREVIOUS_QA_STATS_JSON_BYTES = 10 * 1024 * 1024;

/**
 * Reads qa-stats.json from a GitHub artifact zip without writing the archive
 * to disk. Only the named entry is inflated, and only up to the size cap.
 *
 * @param {Buffer} buffer
 * @returns {string}
 */
function readQaStatsJsonFromZip(buffer) {
  if (buffer.length === 0 || buffer.length > MAX_PREVIOUS_QA_STATS_ZIP_BYTES) {
    throw new Error('qa-stats artifact is empty or larger than 50MB');
  }

  const endOfCentralDirectory = findEndOfCentralDirectory(buffer);
  const entryCount = buffer.readUInt16LE(endOfCentralDirectory + 10);
  let cursor = buffer.readUInt32LE(endOfCentralDirectory + 16);
  let jsonEntry;

  for (let index = 0; index < entryCount; index += 1) {
    if (cursor + 46 > buffer.length || buffer.readUInt32LE(cursor) !== 0x02014b50) {
      throw new Error('qa-stats artifact central directory is invalid');
    }
    const method = buffer.readUInt16LE(cursor + 10);
    const compressedSize = buffer.readUInt32LE(cursor + 20);
    const uncompressedSize = buffer.readUInt32LE(cursor + 24);
    const nameLength = buffer.readUInt16LE(cursor + 28);
    const extraLength = buffer.readUInt16LE(cursor + 30);
    const commentLength = buffer.readUInt16LE(cursor + 32);
    const localOffset = buffer.readUInt32LE(cursor + 42);
    const name = buffer.toString('utf8', cursor + 46, cursor + 46 + nameLength);
    if (name === 'qa-stats.json') {
      jsonEntry = { method, compressedSize, uncompressedSize, localOffset };
    }
    cursor += 46 + nameLength + extraLength + commentLength;
  }

  if (!jsonEntry) {
    throw new Error('qa-stats.json missing from previous qa-stats artifact');
  }
  if (
    jsonEntry.compressedSize === 0xffffffff ||
    jsonEntry.uncompressedSize === 0xffffffff ||
    jsonEntry.uncompressedSize > MAX_PREVIOUS_QA_STATS_JSON_BYTES
  ) {
    throw new Error('qa-stats.json exceeds 10MB');
  }

  const local = jsonEntry.localOffset;
  if (local + 30 > buffer.length || buffer.readUInt32LE(local) !== 0x04034b50) {
    throw new Error('qa-stats artifact local header is invalid');
  }
  const nameLength = buffer.readUInt16LE(local + 26);
  const extraLength = buffer.readUInt16LE(local + 28);
  const dataStart = local + 30 + nameLength + extraLength;
  const compressed = buffer.subarray(
    dataStart,
    dataStart + jsonEntry.compressedSize,
  );
  if (compressed.length !== jsonEntry.compressedSize) {
    throw new Error('qa-stats artifact entry is truncated');
  }

  if (jsonEntry.method === 0) return compressed.toString('utf8');
  if (jsonEntry.method === 8) {
    const inflated = inflateRawSync(compressed);
    if (inflated.length > MAX_PREVIOUS_QA_STATS_JSON_BYTES) {
      throw new Error('qa-stats.json exceeds 10MB');
    }
    return inflated.toString('utf8');
  }
  throw new Error(`unsupported qa-stats zip method ${jsonEntry.method}`);
}

/**
 * @param {Buffer} buffer
 * @returns {number}
 */
function findEndOfCentralDirectory(buffer) {
  const earliest = Math.max(0, buffer.length - 22 - 65535);
  for (let offset = buffer.length - 22; offset >= earliest; offset -= 1) {
    if (buffer.readUInt32LE(offset) === 0x06054b50) return offset;
  }
  throw new Error('qa-stats artifact is not a zip file');
}

/**
 * @param {object | null | undefined} parsed
 * @returns {{ samples: object, sources: Record<string, string> }}
 */
function previousTimingStateFromQaStats(parsed) {
  const sources = parsed?.e2e_test_time_sources;
  return {
    samples: timingSamplesFromQaStats(parsed),
    sources: sources && typeof sources === 'object' ? sources : {},
  };
}

async function fetchPreviousTimingSamples() {
  const override = process.env.PREVIOUS_QA_STATS_PATH?.trim();
  if (override) {
    const parsed = JSON.parse(await readFile(override, 'utf8'));
    return previousTimingStateFromQaStats(parsed);
  }

  if (!GITHUB_TOKEN) return { samples: {}, sources: {} };

  try {
    const headers = {
      Authorization: `Bearer ${GITHUB_TOKEN}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
    };
    const runsUrl = `https://api.github.com/repos/${GITHUB_REPOSITORY}/actions/workflows/qa-stats.yml/runs?branch=main&status=success&per_page=1`;
    const runsRes = await fetch(runsUrl, { headers });
    if (!runsRes.ok) {
      throw new Error(`qa-stats runs → ${runsRes.status} ${runsRes.statusText}`);
    }
    const run = (await runsRes.json())?.workflow_runs?.[0];
    if (!run?.id) return { samples: {}, sources: {} };

    const artifactsRes = await fetch(
      `https://api.github.com/repos/${GITHUB_REPOSITORY}/actions/runs/${run.id}/artifacts`,
      { headers },
    );
    if (!artifactsRes.ok) {
      throw new Error(`qa-stats artifacts → ${artifactsRes.status} ${artifactsRes.statusText}`);
    }
    const artifact = ((await artifactsRes.json())?.artifacts ?? []).find(
      (entry) => entry?.name === 'qa-stats' && !entry?.expired,
    );
    if (!artifact?.archive_download_url) return { samples: {}, sources: {} };

    const redirectRes = await fetch(artifact.archive_download_url, {
      headers,
      redirect: 'manual',
    });
    const downloadUrl = redirectRes.headers.get('location');
    if (!downloadUrl) return { samples: {}, sources: {} };
    const zipRes = await fetch(downloadUrl);
    if (!zipRes.ok) {
      throw new Error(`qa-stats download → ${zipRes.status} ${zipRes.statusText}`);
    }

    const declaredLength = Number(zipRes.headers.get('content-length'));
    if (
      Number.isFinite(declaredLength) &&
      declaredLength > MAX_PREVIOUS_QA_STATS_ZIP_BYTES
    ) {
      throw new Error('qa-stats artifact exceeds 50MB');
    }
    const parsed = JSON.parse(
      readQaStatsJsonFromZip(Buffer.from(await zipRes.arrayBuffer())),
    );
    console.log(`[e2e_test_times] retained timing history from qa-stats run #${run.id}`);
    return previousTimingStateFromQaStats(parsed);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.warn(`[e2e_test_times] previous timing history unavailable: ${message}`);
    return { samples: {}, sources: {} };
  }
}

/**
 * Counts executed performance scenarios by scanning *.spec.js files
 * under tests/performance/ and counting non-skipped test() calls.
 *
 * The top-level subdirectory (login, onboarding) determines the
 * category for per-category metrics.
 */
async function collectPerformanceTestCounts() {
  console.log('[performance] scanning tests/performance/ for scenarios...');

  const categoryCounts = {};
  let totalSkips = 0;

  async function scanDir(dir, category) {
    const entries = await readdir(dir, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = join(dir, entry.name);
      if (entry.isDirectory()) {
        // Top-level subdirectory determines the category
        await scanDir(fullPath, category ?? entry.name);
      } else if (entry.isFile() && PATTERN_PERF_SPEC_FILE.test(entry.name)) {
        const source = await readFile(fullPath, 'utf8');
        // Count all test() calls — including test.skip() — for total_tests_defined
        const matches = source.match(/^\s*test(?:\.skip)?\s*\(/gm) ?? [];
        const count = matches.length;
        if (count > 0 && category) {
          const key = category.replace(/-/g, '_');
          categoryCounts[key] = (categoryCounts[key] ?? 0) + count;
        }
        totalSkips += countSkips(source);
      }
    }
  }

  await scanDir(SCAN_PERFORMANCE_DIR, null);

  const total = Object.values(categoryCounts).reduce((s, n) => s + n, 0);

  const result = { total_tests_defined: total, total_tests_skipped: totalSkips };
  for (const [cat, count] of Object.entries(categoryCounts)) {
    result[`${cat}_tests_defined`] = count;
    console.log(`[performance] ${cat}: ${count}`);
  }
  console.log(`[performance] total: ${total}, skips: ${totalSkips}`);
  return result;
}

// ---------------------------------------------------------------------------
// Feature flag E2E coverage
// Delegates to tests/feature-flags/feature-flag-coverage-report.ts (single source of truth).
// Requires `yarn install` in the workflow so tsx is available.
// ---------------------------------------------------------------------------

const FF_REPORT_PATH = 'tests/artifacts/feature-flag-coverage-report.json';
const ROUTE_COVERAGE_REPORT_PATH =
  'tests/test-results/route-coverage-report.json';

async function collectFeatureFlagCoverage() {
  console.log('[feature_flags] running coverage report via tsx...');
  execSync('yarn test:e2e:feature-flag:coverage', { stdio: 'pipe' });

  const report = JSON.parse(await readFile(FF_REPORT_PATH, 'utf8'));
  const { summary } = report;

  console.log(`[feature_flags] total: ${summary.totalFlags}, active: ${summary.activeFlags}, coverage: ${summary.coveragePercentage}%`);

  return {
    total_flags: summary.totalFlags,
    active_flags: summary.activeFlags,
    deprecated_flags: summary.deprecatedFlags,
    in_prod_flags: summary.inProdFlags,
    full_coverage_flags: summary.fullCoverage,
    partial_coverage_flags: summary.partialCoverage,
    default_only_flags: summary.defaultOnlyCoverage,
    coverage_percentage: summary.coveragePercentage,
  };
}

// ---------------------------------------------------------------------------
// Route page-object coverage
// Delegates to the checked-in route coverage report (single source of truth).
// Requires `yarn install` in the workflow so tsx is available.
// ---------------------------------------------------------------------------

async function collectRoutePageObjectCoverage() {
  console.log('[route_coverage] running route coverage report via tsx...');
  execSync('yarn test:e2e:route-coverage', { stdio: 'pipe' });

  const report = JSON.parse(
    await readFile(ROUTE_COVERAGE_REPORT_PATH, 'utf8'),
  );
  const { summary } = report;

  console.log(
    `[route_coverage] total: ${summary.totalRoutes}, ` +
      `covered: ${summary.withPageObject}, ` +
      `coverage: ${summary.coveragePercentage}%`,
  );

  return {
    total_routes: summary.totalRoutes,
    covered_routes: summary.withPageObject,
    uncovered_screen_routes: summary.withoutPageObject,
    not_screen_routes: summary.notAScreen,
    unregistered_routes: summary.unregistered,
    stale_registry_entries: summary.staleEntries,
    coverage_percentage: summary.coveragePercentage,
    aliased_route_values: report.aliasedRoutes.length,
  };
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main() {
  if (!GITHUB_TOKEN) {
    throw new Error('Missing required GITHUB_TOKEN env var');
  }

  const stats = {};

  const collectors = [
    { namespace: 'unit', collect: collectUnitTestCount },
    { namespace: 'component_view', collect: collectComponentViewTestCount },
    { namespace: 'integration', collect: collectIntegrationTestCount },
    { namespace: 'e2e', collect: collectE2ECounts },
    { namespace: 'e2e_test_times', collect: collectE2ETestTimes },
    { namespace: 'e2e_phase_timings', collect: collectE2EPhaseTimings },
    { namespace: 'metametrics', collect: collectMetametricsQaStats },
    { namespace: 'performance', collect: collectPerformanceTestCounts },
    { namespace: 'feature_flags', collect: collectFeatureFlagCoverage },
    { namespace: 'route_coverage', collect: collectRoutePageObjectCoverage },
  ];

  for (const { namespace, collect } of collectors) {
    try {
      const nested = await collect();
      if (namespace === 'e2e_test_times') {
        const timings = nested?.timings ?? nested;
        const samples = nested?.samples;
        const sources = nested?.sources;
        if (!timings || Object.keys(timings).length === 0) continue;
        stats.e2e_test_times = timings;
        if (samples && Object.keys(samples).length > 0) {
          stats.e2e_test_time_samples = samples;
        }
        if (sources && Object.keys(sources).length > 0) {
          stats.e2e_test_time_sources = sources;
        }
        continue;
      }
      if (Object.keys(nested).length === 0) continue;
      stats[namespace] = nested;
    } catch (err) {
      // namespace will not be present in the output if the collector fails
      console.error(`[${namespace}] collector failed, skipping:`, err.message);
    }
  }

  const outputPath = './qa-stats.json';
  await writeFile(outputPath, JSON.stringify(stats, null, 2), 'utf8');
  console.log(`✅ QA stats written to ${outputPath}:`, stats);

  if (!stats.e2e_test_times || Object.keys(stats.e2e_test_times).length === 0) {
    console.warn(
      '⚠️  qa-stats.json has no e2e_test_times — check that Appium Playwright JSON reports ' +
        'were uploaded to GitHub Artifacts on the selected main CI run',
    );
  }
}

if (isExecutedDirectly()) {
  main().catch((err) => {
    console.error('\n❌ Unexpected error:', err);
    process.exit(1);
  });
}
