#!/usr/bin/env node

/**
 * Reconciles raw TestMu session HAR files against per-scenario
 * `app-profiling-*.json` summaries under a performance reports directory.
 *
 * Checks per scenario:
 * 1. Raw HAR exists and its entry count matches parsed `apiCalls.length`.
 * 2. Lifecycle split (`preTest + test + teardown + missingTimestamp`) equals
 *    `sessionTotal` and matches raw HAR count; `lifecycle.test` matches
 *    `summary.total` when the HAR has timestamps.
 * 3. Sum of scenario `topEndpoints[].count` equals `summary.total`.
 * 4. Sum of each step's `topEndpoints[].count` equals `step.total`, and sum of
 *    all step buckets (`pre_test`, steps, `unattributed`, `teardown`) equals
 *    raw HAR entry count.
 * 5. Raw HAR does not end before the test (or last measured step) ends,
 *    beyond `earlyEndToleranceMs`.
 *
 * Usage:
 *   node .github/scripts/qa-automation/performance-tests/reconcile-network-har.mjs <reportsDir> [--json] [--early-end-tolerance-ms 5000]
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const DEFAULT_EARLY_END_TOLERANCE_MS = 5_000;

export function extractRawHarEntries(har) {
  const log = har?.log ?? har;
  const entries = Array.isArray(log) ? log : (log?.entries ?? log?.data);
  return Array.isArray(entries) ? entries : null;
}

export function computeRawHarTimespan(entries) {
  let start = Number.POSITIVE_INFINITY;
  let end = Number.NEGATIVE_INFINITY;
  let hasTimestamp = false;

  for (const entry of entries) {
    const startedAt = Date.parse(entry?.startedDateTime ?? '');
    if (Number.isNaN(startedAt)) {
      continue;
    }
    hasTimestamp = true;
    const duration =
      typeof entry?.time === 'number' && Number.isFinite(entry.time)
        ? Math.max(0, entry.time)
        : 0;
    if (startedAt < start) start = startedAt;
    if (startedAt + duration > end) end = startedAt + duration;
  }

  return hasTimestamp ? { start, end } : null;
}

function findAppProfilingFiles(dir, files = []) {
  if (!fs.existsSync(dir)) {
    return files;
  }
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      findAppProfilingFiles(fullPath, files);
    } else if (
      entry.name.startsWith('app-profiling-') &&
      entry.name.endsWith('.json')
    ) {
      files.push(fullPath);
    }
  }
  return files;
}

function resolveRawHarPath(reportsDir, artifactPath, artifact) {
  const candidates = [];
  if (typeof artifact.rawHarFile === 'string' && artifact.rawHarFile.trim()) {
    candidates.push(path.resolve(reportsDir, artifact.rawHarFile));
    candidates.push(
      path.resolve(path.dirname(artifactPath), '..', artifact.rawHarFile),
    );
  }
  const baseHarName = path
    .basename(artifactPath)
    .replace(/^app-profiling-/, 'network-har-')
    .replace(/\.json$/, '.har');
  candidates.push(path.join(reportsDir, 'network-hars', baseHarName));
  candidates.push(
    path.resolve(path.dirname(artifactPath), '..', 'network-hars', baseHarName),
  );

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return null;
}

export function reconcileScenario({
  artifact,
  rawHar,
  earlyEndToleranceMs = DEFAULT_EARLY_END_TOLERANCE_MS,
}) {
  const issues = [];
  const summary = artifact?.apiCallsSummary;

  if (!summary || summary.status !== 'captured') {
    return {
      testName: artifact?.testName ?? 'unknown',
      skipped: true,
      ok: true,
      issues,
    };
  }

  const rawEntries = rawHar != null ? extractRawHarEntries(rawHar) : null;
  if (!rawEntries) {
    issues.push({
      code: 'missing_raw_har',
      message: 'Raw HAR file is missing or unreadable',
    });
  }

  const parsedCount = Array.isArray(artifact.apiCalls)
    ? artifact.apiCalls.length
    : null;
  const rawCount = rawEntries ? rawEntries.length : null;

  if (rawCount !== null && parsedCount !== null && rawCount !== parsedCount) {
    issues.push({
      code: 'har_vs_parsed_mismatch',
      message: `Raw HAR has ${rawCount} entries, but parsed apiCalls has ${parsedCount}`,
      expected: rawCount,
      actual: parsedCount,
    });
  }

  const harTimespan = rawEntries
    ? computeRawHarTimespan(rawEntries)
    : (summary.harTimespan ?? null);

  if (summary.lifecycle) {
    const { preTest, test, teardown, missingTimestamp, sessionTotal } =
      summary.lifecycle;
    const lifecycleSum = preTest + test + teardown + missingTimestamp;
    if (lifecycleSum !== sessionTotal) {
      issues.push({
        code: 'lifecycle_sum_mismatch',
        message: `Lifecycle buckets sum to ${lifecycleSum}, expected sessionTotal ${sessionTotal}`,
        expected: sessionTotal,
        actual: lifecycleSum,
      });
    }
    if (rawCount !== null && sessionTotal !== rawCount) {
      issues.push({
        code: 'lifecycle_session_mismatch',
        message: `lifecycle.sessionTotal (${sessionTotal}) does not match raw HAR count (${rawCount})`,
        expected: rawCount,
        actual: sessionTotal,
      });
    }
    if (harTimespan !== null && test !== summary.total) {
      issues.push({
        code: 'lifecycle_test_mismatch',
        message: `summary.total (${summary.total}) does not match lifecycle.test (${test})`,
        expected: test,
        actual: summary.total,
      });
    }
  } else if (rawCount !== null && summary.total !== rawCount) {
    issues.push({
      code: 'summary_vs_har_mismatch',
      message: `summary.total (${summary.total}) does not match raw HAR count (${rawCount})`,
      expected: rawCount,
      actual: summary.total,
    });
  }

  const scenarioEndpointSum = (summary.topEndpoints ?? []).reduce(
    (sum, endpoint) => sum + (endpoint.count ?? 0),
    0,
  );
  if (scenarioEndpointSum !== summary.total) {
    issues.push({
      code: 'scenario_endpoints_mismatch',
      message: `Scenario endpoint counts sum to ${scenarioEndpointSum}, expected summary.total ${summary.total}`,
      expected: summary.total,
      actual: scenarioEndpointSum,
    });
  }

  const steps = summary.steps ?? [];
  for (const step of steps) {
    const stepEndpointSum = (step.topEndpoints ?? []).reduce(
      (sum, endpoint) => sum + (endpoint.count ?? 0),
      0,
    );
    if (stepEndpointSum !== step.total) {
      issues.push({
        code: 'step_endpoints_mismatch',
        step: step.step,
        phase: step.phase,
        message: `Step "${step.step}" (${step.phase}) endpoint counts sum to ${stepEndpointSum}, expected step.total ${step.total}`,
        expected: step.total,
        actual: stepEndpointSum,
      });
    }
  }

  if (steps.length > 0 && rawCount !== null) {
    const allStepsSum = steps.reduce((sum, step) => sum + (step.total ?? 0), 0);
    if (allStepsSum !== rawCount) {
      issues.push({
        code: 'steps_total_mismatch',
        message: `All step buckets sum to ${allStepsSum}, expected raw HAR count ${rawCount}`,
        expected: rawCount,
        actual: allStepsSum,
      });
    }
  }

  if (harTimespan !== null) {
    const testEndedAt = artifact.testEndedAt;
    if (
      typeof testEndedAt === 'number' &&
      Number.isFinite(testEndedAt) &&
      harTimespan.end < testEndedAt - earlyEndToleranceMs
    ) {
      const gapMs = Math.round(testEndedAt - harTimespan.end);
      issues.push({
        code: 'har_ended_before_test_end',
        message: `HAR ended ${gapMs}ms before testEndedAt (tolerance ${earlyEndToleranceMs}ms)`,
        gapMs,
      });
    }

    const stepEndTimes = (artifact.stepWindows ?? [])
      .map((win) => win?.endedAt)
      .filter((t) => typeof t === 'number' && Number.isFinite(t));
    if (stepEndTimes.length > 0) {
      const lastStepEndedAt = Math.max(...stepEndTimes);
      if (harTimespan.end < lastStepEndedAt - earlyEndToleranceMs) {
        const gapMs = Math.round(lastStepEndedAt - harTimespan.end);
        issues.push({
          code: 'har_ended_before_last_step',
          message: `HAR ended ${gapMs}ms before last step ended (tolerance ${earlyEndToleranceMs}ms)`,
          gapMs,
        });
      }
    }
  }

  return {
    testName: artifact.testName ?? 'unknown',
    skipped: false,
    ok: issues.length === 0,
    rawCount,
    summaryTotal: summary.total,
    harTimespan,
    issues,
  };
}

export function reconcileReportsDir(
  reportsDir,
  { earlyEndToleranceMs = DEFAULT_EARLY_END_TOLERANCE_MS } = {},
) {
  const artifactFiles = findAppProfilingFiles(reportsDir).sort();
  const results = [];

  for (const artifactPath of artifactFiles) {
    const artifact = JSON.parse(fs.readFileSync(artifactPath, 'utf8'));
    const rawHarPath = resolveRawHarPath(reportsDir, artifactPath, artifact);
    let rawHar = null;
    if (rawHarPath) {
      try {
        rawHar = JSON.parse(fs.readFileSync(rawHarPath, 'utf8'));
      } catch {
        rawHar = null;
      }
    }
    results.push({
      artifactPath,
      rawHarPath,
      ...reconcileScenario({ artifact, rawHar, earlyEndToleranceMs }),
    });
  }

  const checked = results.filter((r) => !r.skipped);
  const failed = checked.filter((r) => !r.ok);

  return {
    ok: failed.length === 0,
    checkedCount: checked.length,
    failedCount: failed.length,
    results,
  };
}

function parseCliArgs(argv) {
  let reportsDir = null;
  let json = false;
  let earlyEndToleranceMs = DEFAULT_EARLY_END_TOLERANCE_MS;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--json') {
      json = true;
    } else if (arg === '--early-end-tolerance-ms' && argv[i + 1]) {
      const parsed = Number.parseInt(argv[++i], 10);
      if (Number.isFinite(parsed) && parsed >= 0) {
        earlyEndToleranceMs = parsed;
      }
    } else if (!arg.startsWith('--') && !reportsDir) {
      reportsDir = arg;
    }
  }

  return { reportsDir, json, earlyEndToleranceMs };
}

function main() {
  const { reportsDir, json, earlyEndToleranceMs } = parseCliArgs(
    process.argv.slice(2),
  );
  if (!reportsDir) {
    console.error(
      'Usage: node reconcile-network-har.mjs <reportsDir> [--json] [--early-end-tolerance-ms 5000]',
    );
    process.exit(2);
  }

  const report = reconcileReportsDir(reportsDir, { earlyEndToleranceMs });
  if (json) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    console.log(
      `Reconciled ${report.checkedCount} scenario(s): ${report.checkedCount - report.failedCount} passed, ${report.failedCount} failed.`,
    );
    for (const item of report.results) {
      if (item.skipped) continue;
      if (item.ok) {
        console.log(
          `  PASS  ${item.testName} (raw=${item.rawCount}, testWindow=${item.summaryTotal})`,
        );
      } else {
        console.log(`  FAIL  ${item.testName}`);
        for (const issue of item.issues) {
          console.log(`        - [${issue.code}] ${issue.message}`);
        }
      }
    }
  }

  process.exit(report.ok ? 0 : 1);
}

const isMain =
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  main();
}
