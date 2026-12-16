import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  reconcileReportsDir,
  reconcileScenario,
} from './reconcile-network-har.mjs';

const iso = (ms) => new Date(ms).toISOString();

const makeHar = (entries) => ({
  log: {
    version: '1.2',
    entries: entries.map(({ url, method = 'GET', status = 200, startedAt, time = 50 }) => ({
      startedDateTime: iso(startedAt),
      time,
      request: { method, url },
      response: { status },
    })),
  },
});

const makeValidArtifact = () => ({
  testName: 'Swap flow',
  rawHarFile: 'network-hars/network-har-Swap_flow.har',
  testStartedAt: 10_000,
  testEndedAt: 20_000,
  stepWindows: [{ name: 'open swap', startedAt: 12_000, endedAt: 15_000 }],
  apiCalls: [
    { method: 'GET', url: 'https://price.api.cx.metamask.io/a', status: 200, startedAt: 5_000, time: 50 },
    { method: 'GET', url: 'https://price.api.cx.metamask.io/b', status: 200, startedAt: 13_000, time: 50 },
    { method: 'GET', url: 'https://price.api.cx.metamask.io/c', status: 200, startedAt: 19_500, time: 50 },
    { method: 'GET', url: 'https://price.api.cx.metamask.io/d', status: 200, startedAt: 25_000, time: 50 },
  ],
  apiCallsSummary: {
    status: 'captured',
    total: 2,
    unique: 2,
    duplicates: 0,
    failed: 0,
    byHost: { 'price.api.cx.metamask.io': 2 },
    app: { total: 2, unique: 2, duplicates: 0, failed: 0 },
    topEndpoints: [
      { method: 'GET', kind: 'app', url: 'price.api.cx.metamask.io/b', count: 1, failed: 0 },
      { method: 'GET', kind: 'app', url: 'price.api.cx.metamask.io/c', count: 1, failed: 0 },
    ],
    lifecycle: {
      preTest: 1,
      test: 2,
      teardown: 1,
      missingTimestamp: 0,
      sessionTotal: 4,
    },
    steps: [
      {
        step: 'pre_test',
        source: 'lifecycle',
        phase: 'none',
        total: 1,
        appTotal: 1,
        failed: 0,
        topEndpoints: [
          { method: 'GET', kind: 'app', url: 'price.api.cx.metamask.io/a', count: 1, failed: 0 },
        ],
      },
      {
        step: 'open swap',
        source: 'timed',
        phase: 'during',
        total: 1,
        appTotal: 1,
        failed: 0,
        topEndpoints: [
          { method: 'GET', kind: 'app', url: 'price.api.cx.metamask.io/b', count: 1, failed: 0 },
        ],
      },
      {
        step: 'unattributed',
        source: 'none',
        phase: 'none',
        total: 1,
        appTotal: 1,
        failed: 0,
        topEndpoints: [
          { method: 'GET', kind: 'app', url: 'price.api.cx.metamask.io/c', count: 1, failed: 0 },
        ],
      },
      {
        step: 'teardown',
        source: 'lifecycle',
        phase: 'none',
        total: 1,
        appTotal: 1,
        failed: 0,
        topEndpoints: [
          { method: 'GET', kind: 'app', url: 'price.api.cx.metamask.io/d', count: 1, failed: 0 },
        ],
      },
    ],
  },
});

const makeValidHar = () =>
  makeHar([
    { url: 'https://price.api.cx.metamask.io/a', startedAt: 5_000 },
    { url: 'https://price.api.cx.metamask.io/b', startedAt: 13_000 },
    { url: 'https://price.api.cx.metamask.io/c', startedAt: 19_500 },
    { url: 'https://price.api.cx.metamask.io/d', startedAt: 25_000 },
  ]);

test('passes when raw HAR, lifecycle, endpoints, steps, and timespan all match', () => {
  const result = reconcileScenario({
    artifact: makeValidArtifact(),
    rawHar: makeValidHar(),
  });

  assert.equal(result.ok, true);
  assert.deepEqual(result.issues, []);
});

test('flags missing raw HAR file', () => {
  const result = reconcileScenario({
    artifact: makeValidArtifact(),
    rawHar: null,
  });

  assert.equal(result.ok, false);
  assert.ok(result.issues.some((i) => i.code === 'missing_raw_har'));
});

test('flags mismatch between raw HAR entries and parsed apiCalls / summary', () => {
  const har = makeHar([
    { url: 'https://price.api.cx.metamask.io/a', startedAt: 5_000 },
    { url: 'https://price.api.cx.metamask.io/b', startedAt: 13_000 },
    { url: 'https://price.api.cx.metamask.io/c', startedAt: 19_500 },
    { url: 'https://price.api.cx.metamask.io/d', startedAt: 25_000 },
    { url: 'https://price.api.cx.metamask.io/extra', startedAt: 26_000 },
  ]);

  const result = reconcileScenario({
    artifact: makeValidArtifact(),
    rawHar: har,
  });

  assert.equal(result.ok, false);
  assert.ok(result.issues.some((i) => i.code === 'har_vs_parsed_mismatch'));
  assert.ok(result.issues.some((i) => i.code === 'lifecycle_session_mismatch'));
  assert.ok(result.issues.some((i) => i.code === 'steps_total_mismatch'));
});

test('flags truncated step endpoints where sum(topEndpoints) != step.total', () => {
  const artifact = makeValidArtifact();
  artifact.apiCallsSummary.steps[1].total = 5;

  const result = reconcileScenario({
    artifact,
    rawHar: makeValidHar(),
  });

  assert.equal(result.ok, false);
  assert.ok(result.issues.some((i) => i.code === 'step_endpoints_mismatch'));
});

test('flags a HAR that ends before the test and last step end', () => {
  const artifact = makeValidArtifact();
  artifact.testEndedAt = 60_000;
  artifact.stepWindows = [{ name: 'final step', startedAt: 40_000, endedAt: 55_000 }];

  const result = reconcileScenario({
    artifact,
    rawHar: makeValidHar(),
    earlyEndToleranceMs: 5_000,
  });

  assert.equal(result.ok, false);
  assert.ok(result.issues.some((i) => i.code === 'har_ended_before_test_end'));
  assert.ok(result.issues.some((i) => i.code === 'har_ended_before_last_step'));
});

test('reconcileReportsDir scans app-profiling and network-hars directories', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'reconcile-har-'));
  try {
    fs.mkdirSync(path.join(tmpDir, 'app-profiling'), { recursive: true });
    fs.mkdirSync(path.join(tmpDir, 'network-hars'), { recursive: true });
    fs.writeFileSync(
      path.join(tmpDir, 'app-profiling', 'app-profiling-Swap_flow.json'),
      JSON.stringify(makeValidArtifact()),
    );
    fs.writeFileSync(
      path.join(tmpDir, 'network-hars', 'network-har-Swap_flow.har'),
      JSON.stringify(makeValidHar()),
    );

    const report = reconcileReportsDir(tmpDir);

    assert.equal(report.ok, true);
    assert.equal(report.checkedCount, 1);
    assert.equal(report.failedCount, 0);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
