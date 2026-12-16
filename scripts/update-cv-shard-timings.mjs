#!/usr/bin/env node

/**
 * Refreshes `tests/component-view/shard-timings.json` from the per-shard
 * `coverage-cv-*` Jest results of recent successful `main` runs of ci.yml.
 *
 * Per file, the median across runs is kept. Cold-cache runs (the default) are
 * corrected for the first file of each shard, which pays a one-time Babel
 * transform cost: its load time is replaced with the shard's median warm load.
 * Pass `--warm-cache` when the runs restored a warm Jest transform cache, so
 * the measured time is kept as-is.
 *
 * Usage: yarn test:view:update-timings [--runs 5] [--output path] [--warm-cache]
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const DEFAULT_RUNS = 5;
const DEFAULT_OUTPUT = 'tests/component-view/shard-timings.json';

/**
 * @param {string} rawPath absolute path from a CI runner's Jest results
 * @returns {string} POSIX path relative to the repo root
 */
export function normalizeTestPath(rawPath) {
  const normalized = String(rawPath).replace(/\\/g, '/');
  const marker = '/metamask-mobile/';
  const index = normalized.lastIndexOf(marker);
  return index >= 0
    ? normalized.slice(index + marker.length)
    : normalized.replace(/^\/+/, '');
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
 * @typedef {{ name: string, startTime?: number, endTime?: number, assertionResults?: { duration?: number | null }[] }} JestFileResult
 */

/**
 * @param {{ testResults?: JestFileResult[] }} jestResults one shard's Jest JSON output
 * @param {{ coldCache?: boolean }} [options] pass `coldCache: false` for warm-cache runs
 * @returns {Map<string, number>} warm duration in ms per repo-relative path
 */
export function extractWarmTimingsFromShard(jestResults, options = {}) {
  const coldCache = options.coldCache ?? true;
  const results = [...(jestResults.testResults ?? [])].sort(
    (a, b) => (a.startTime ?? 0) - (b.startTime ?? 0),
  );
  const entries = results.map((result) => {
    const wallMs = Math.max(0, (result.endTime ?? 0) - (result.startTime ?? 0));
    const assertMs = (result.assertionResults ?? []).reduce(
      (sum, assertion) => sum + Math.max(0, assertion.duration ?? 0),
      0,
    );
    return {
      path: normalizeTestPath(result.name),
      wallMs,
      assertMs,
      loadMs: Math.max(0, wallMs - assertMs),
    };
  });

  const warmLoads = entries.slice(1).map((entry) => entry.loadMs);
  const medianWarmLoad = warmLoads.length > 0 ? computeMedian(warmLoads) : 0;

  return new Map(
    entries.map((entry, index) => {
      const isColdFirstFile =
        coldCache &&
        index === 0 &&
        warmLoads.length > 0 &&
        entry.loadMs > medianWarmLoad;
      const warmMs = isColdFirstFile
        ? Math.min(entry.wallMs, entry.assertMs + medianWarmLoad)
        : entry.wallMs;
      return [entry.path, Math.max(1, Math.round(warmMs))];
    }),
  );
}

/**
 * @param {Map<string, number>[]} runMaps one map per CI run
 * @param {(relPath: string) => boolean} [existsFn] drops paths that no longer exist
 * @returns {Record<string, number>} median per path, keys sorted
 */
export function aggregateTimingsAcrossRuns(runMaps, existsFn) {
  /** @type {Map<string, number[]>} */
  const samplesByFile = new Map();
  for (const runMap of runMaps) {
    for (const [filePath, durationMs] of runMap) {
      if (existsFn && !existsFn(filePath)) continue;
      samplesByFile.set(filePath, [
        ...(samplesByFile.get(filePath) ?? []),
        durationMs,
      ]);
    }
  }
  /** @type {Record<string, number>} */
  const aggregated = {};
  for (const filePath of [...samplesByFile.keys()].sort()) {
    aggregated[filePath] = Math.round(
      computeMedian(samplesByFile.get(filePath) ?? []),
    );
  }
  return aggregated;
}

/**
 * @param {string[]} argv
 * @returns {{ runs: number, output: string, warmCache: boolean }}
 */
export function parseArgs(argv) {
  const parsed = { runs: DEFAULT_RUNS, output: DEFAULT_OUTPUT, warmCache: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--runs') parsed.runs = Number(argv[++i]);
    else if (arg === '--output') parsed.output = argv[++i];
    else if (arg === '--warm-cache') parsed.warmCache = true;
    else throw new Error(`Unknown argument: ${arg}`);
  }
  if (!Number.isInteger(parsed.runs) || parsed.runs < 1) {
    throw new Error(`--runs must be a positive integer, got ${parsed.runs}`);
  }
  return parsed;
}

/**
 * @param {string} runDir directory holding `coverage-cv-*` shard folders
 * @param {boolean} coldCache
 * @returns {Map<string, number>}
 */
function loadRunDir(runDir, coldCache) {
  const runTimings = new Map();
  for (const entry of fs.readdirSync(runDir, { withFileTypes: true })) {
    if (!entry.isDirectory() || !entry.name.startsWith('coverage-cv-')) continue;
    const resultsPath = path.join(runDir, entry.name, 'jest-results.json');
    if (!fs.existsSync(resultsPath)) continue;
    const data = JSON.parse(fs.readFileSync(resultsPath, 'utf8'));
    for (const [filePath, ms] of extractWarmTimingsFromShard(data, { coldCache })) {
      runTimings.set(filePath, ms);
    }
  }
  return runTimings;
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'cv-timings-'));
  try {
    const runs = JSON.parse(
      execFileSync(
        'gh',
        [
          'run',
          'list',
          '--workflow=ci.yml',
          '--branch=main',
          '--status=success',
          `--limit=${args.runs}`,
          '--json',
          'databaseId',
        ],
        { encoding: 'utf8' },
      ),
    );
    /** @type {Map<string, number>[]} */
    const runMaps = [];
    for (const run of runs) {
      const runDir = path.join(tmpRoot, String(run.databaseId));
      fs.mkdirSync(runDir, { recursive: true });
      try {
        execFileSync(
          'gh',
          ['run', 'download', String(run.databaseId), '-p', 'coverage-cv-*', '-D', runDir],
          { stdio: 'pipe' },
        );
        runMaps.push(loadRunDir(runDir, !args.warmCache));
      } catch (error) {
        console.warn(`Skipping run ${run.databaseId}: ${error.message}`);
      }
    }
    if (runMaps.length === 0) {
      throw new Error('No component-view shard timings could be collected');
    }
    const aggregated = aggregateTimingsAcrossRuns(runMaps, (p) => fs.existsSync(p));
    fs.mkdirSync(path.dirname(path.resolve(args.output)), { recursive: true });
    fs.writeFileSync(args.output, `${JSON.stringify(aggregated, null, 2)}\n`, 'utf8');
    console.log(
      `Wrote ${Object.keys(aggregated).length} file timings from ${runMaps.length} run(s) to ${args.output}`,
    );
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
}

if (process.argv[1]?.endsWith('update-cv-shard-timings.mjs')) {
  main();
}
