#!/usr/bin/env node

/**
 * Updates `tests/component-view/shard-timings.json` from recent successful
 * `main` runs of `.github/workflows/ci.yml`.
 *
 * Aggregates per-file durations across runs using the median.
 *
 * By default, runs are treated as cold-cache: the first file of each shard
 * is assumed to pay a one-time Babel transform cost, so its load time is
 * replaced with the shard's median warm load time. Pass `--warm-cache` when the
 * runs restored a warm Jest transform cache (for example after the CI cache
 * restore lands on main), so the first file's measured time is kept as-is.
 *
 * Usage:
 *   yarn test:view:update-timings [--runs 5] [--shards 10] [--output path] [--warm-cache]
 *   node scripts/update-cv-shard-timings.mjs --from-dir /tmp/cv-artifacts
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const DEFAULT_RUNS = 5;
const DEFAULT_SHARDS = 10;
const DEFAULT_OUTPUT = 'tests/component-view/shard-timings.json';

/**
 * @param {string} rawPath absolute path from a CI runner's Jest results
 * @param {string} [repoName]
 * @returns {string} POSIX path relative to the repo root
 */
export function normalizeTestPath(rawPath, repoName = 'metamask-mobile') {
  const normalized = String(rawPath).replace(/\\/g, '/');
  const marker = `/${repoName}/`;
  const lastIndex = normalized.lastIndexOf(marker);
  return lastIndex >= 0
    ? normalized.slice(lastIndex + marker.length)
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
 * @param {{ coldCache?: boolean }} [options] set `coldCache: false` for warm-cache runs
 * @returns {Map<string, number>} warm duration in ms per repo-relative test path
 */
export function extractWarmTimingsFromShard(jestResults, options = {}) {
  const coldCache = options.coldCache ?? true;
  const results = Array.isArray(jestResults?.testResults)
    ? [...jestResults.testResults]
    : [];
  const timings = new Map();
  if (results.length === 0) return timings;

  results.sort((a, b) => (a.startTime ?? 0) - (b.startTime ?? 0));
  const entries = results.map((tr) => {
    const wallMs = Math.max(0, (tr.endTime ?? 0) - (tr.startTime ?? 0));
    const assertMs = (tr.assertionResults ?? []).reduce(
      (sum, a) => sum + Math.max(0, a.duration ?? 0),
      0,
    );
    return {
      path: normalizeTestPath(tr.name),
      wallMs,
      assertMs,
      loadMs: Math.max(0, wallMs - assertMs),
    };
  });

  const warmLoads = entries.slice(1).map((e) => e.loadMs);
  const medianWarmLoad = warmLoads.length > 0 ? computeMedian(warmLoads) : 0;

  entries.forEach((entry, index) => {
    let warmMs = entry.wallMs;
    const isColdFirstFile =
      coldCache && index === 0 && warmLoads.length > 0 && entry.loadMs > medianWarmLoad;
    if (isColdFirstFile) {
      warmMs = Math.min(entry.wallMs, entry.assertMs + medianWarmLoad);
    }
    timings.set(entry.path, Math.max(1, Math.round(warmMs)));
  });

  return timings;
}

/**
 * @param {Map<string, number>[]} runMaps one map per CI run
 * @param {(relPath: string) => boolean} [existsFn] drops paths that no longer exist
 * @returns {Record<string, number>} median per path, keys sorted
 */
export function aggregateTimingsAcrossRuns(runMaps, existsFn) {
  const samplesByFile = new Map();
  for (const runMap of runMaps) {
    for (const [filePath, durationMs] of runMap.entries()) {
      if (existsFn && !existsFn(filePath)) continue;
      const list = samplesByFile.get(filePath);
      if (list) list.push(durationMs);
      else samplesByFile.set(filePath, [durationMs]);
    }
  }

  const aggregated = {};
  for (const filePath of [...samplesByFile.keys()].sort()) {
    const samples = samplesByFile.get(filePath);
    if (samples?.length) aggregated[filePath] = Math.round(computeMedian(samples));
  }
  return aggregated;
}

/**
 * @param {string[]} argv
 * @returns {{ runs: number, shards: number, output: string, fromDir: string | undefined, warmCache: boolean }}
 */
export function parseArgs(argv) {
  const parsed = {
    runs: DEFAULT_RUNS,
    shards: DEFAULT_SHARDS,
    output: DEFAULT_OUTPUT,
    fromDir: undefined,
    warmCache: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--runs') parsed.runs = Number(argv[++i]);
    else if (arg === '--shards') parsed.shards = Number(argv[++i]);
    else if (arg === '--output') parsed.output = argv[++i];
    else if (arg === '--from-dir') parsed.fromDir = argv[++i];
    else if (arg === '--warm-cache') parsed.warmCache = true;
    else throw new Error(`Unknown argument: ${arg}`);
  }
  if (!Number.isInteger(parsed.runs) || parsed.runs < 1) {
    throw new Error(`--runs must be a positive integer, got ${parsed.runs}`);
  }
  if (!Number.isInteger(parsed.shards) || parsed.shards < 1) {
    throw new Error(
      `--shards must be a positive integer, got ${parsed.shards}`,
    );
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
    for (const [filePath, ms] of extractWarmTimingsFromShard(data, { coldCache }).entries()) {
      runTimings.set(filePath, ms);
    }
  }
  return runTimings;
}

/**
 * @param {Record<string, number>} timings
 * @param {number} shardCount
 */
function printSimulatedBalance(timings, shardCount) {
  const entries = Object.entries(timings).sort(
    (a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0),
  );
  const bins = Array.from({ length: shardCount }, () => ({ count: 0, ms: 0 }));
  for (const [, ms] of entries) {
    let target = 0;
    for (let i = 1; i < bins.length; i += 1) {
      if (bins[i].ms < bins[target].ms) target = i;
    }
    bins[target].count += 1;
    bins[target].ms += ms;
  }
  const totals = bins.map((b) => b.ms);
  const summary = bins
    .map((b, i) => `${i + 1}:${b.count}/${(b.ms / 60000).toFixed(2)}m`)
    .join(' ');
  console.log(
    `Simulated ${shardCount}-shard LPT (${entries.length} files): ` +
      `min=${(Math.min(...totals) / 60000).toFixed(2)}m ` +
      `max=${(Math.max(...totals) / 60000).toFixed(2)}m ` +
      `spread=${((Math.max(...totals) - Math.min(...totals)) / 1000).toFixed(1)}s | ${summary}`,
  );
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const runMaps = [];
  let tmpRoot;
  try {
    if (args.fromDir) {
      const subdirs = fs
        .readdirSync(args.fromDir, { withFileTypes: true })
        .filter((d) => d.isDirectory());
      if (subdirs.some((d) => d.name.startsWith('coverage-cv-'))) {
        runMaps.push(loadRunDir(args.fromDir, !args.warmCache));
      } else {
        for (const subdir of subdirs) {
          const map = loadRunDir(path.join(args.fromDir, subdir.name), !args.warmCache);
          if (map.size > 0) runMaps.push(map);
        }
      }
    } else {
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
            'databaseId,createdAt',
          ],
          { encoding: 'utf8' },
        ),
      );
      tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'cv-timings-'));
      for (const run of runs) {
        const runDir = path.join(tmpRoot, String(run.databaseId));
        fs.mkdirSync(runDir, { recursive: true });
        console.log(
          `Downloading coverage-cv-* from main run ${run.databaseId} (${run.createdAt})...`,
        );
        try {
          execFileSync(
            'gh',
            ['run', 'download', String(run.databaseId), '-p', 'coverage-cv-*', '-D', runDir],
            { stdio: 'pipe' },
          );
          const map = loadRunDir(runDir, !args.warmCache);
          if (map.size > 0) {
            runMaps.push(map);
            console.log(`  Collected timings for ${map.size} files`);
          }
        } catch (error) {
          console.warn(
            `  Skipping run ${run.databaseId}: ${error instanceof Error ? error.message : String(error)}`,
          );
        }
      }
    }
    if (runMaps.length === 0) {
      throw new Error('No component-view shard timings could be collected');
    }
    const aggregated = aggregateTimingsAcrossRuns(runMaps, (p) =>
      fs.existsSync(p),
    );
    const outputPath = path.resolve(args.output);
    fs.mkdirSync(path.dirname(outputPath), { recursive: true });
    fs.writeFileSync(outputPath, `${JSON.stringify(aggregated, null, 2)}\n`, 'utf8');
    console.log(
      `Wrote ${Object.keys(aggregated).length} file timings (from ${runMaps.length} run(s)) to ${args.output}`,
    );
    printSimulatedBalance(aggregated, args.shards);
  } finally {
    if (tmpRoot) fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
}

const metaUrl =
  typeof import.meta !== 'undefined' && import.meta ? import.meta.url : null;
if (
  metaUrl &&
  process.argv[1] &&
  metaUrl === pathToFileURL(path.resolve(process.argv[1])).href
) {
  main();
}
