import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { buildSlackMessage } from './generate-slack-summary.mjs';
import { fileURLToPath } from 'node:url';

const scriptPath = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  'generate-slack-summary.sh',
);

const RUN_ENV = {
  GITHUB_SERVER_URL: 'https://github.com',
  GITHUB_REPOSITORY: 'MetaMask/metamask-mobile',
  GITHUB_RUN_ID: '44319093875',
};

const RUN_LINK =
  '<https://github.com/MetaMask/metamask-mobile/actions/runs/44319093875|View full results>';

/**
 * The script prints JSON-escaped text. Decode it the way the Slack payload does.
 */
function render(summary, env = RUN_ENV) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'slack-summary-'));
  const file = path.join(dir, 'summary.json');
  fs.writeFileSync(file, JSON.stringify(summary));

  const result = spawnSync('bash', [scriptPath, file], {
    encoding: 'utf8',
    env: {
      ...process.env,
      ...env,
      GITHUB_TOKEN: '',
      GH_TOKEN: '',
    },
  });
  assert.equal(result.status, 0, result.stderr);

  return JSON.parse(`"${result.stdout.trimEnd()}"`);
}

function summary(overrides) {
  return {
    uniqueTests: 25,
    failedTestsStats: { failedTestsByTeam: {} },
    ...overrides,
  };
}

test('lists each failure with its error and TestMu link', () => {
  const text = render(
    summary({
      failedTestsStats: {
        failedTestsByTeam: {
          accounts: {
            tests: [
              {
                testName: 'Import SRP with +50 accounts',
                failureReason: 'no_performance_metrics',
                failureMessage:
                  'Wallet home not ready within 30000ms (Android wallet readiness indicators not satisfied)',
                recordingLink: 'https://example.test/video.mp4',
              },
            ],
          },
          predict: {
            tests: [
              {
                testName: 'Predict Available Balance',
                failureReason: 'no_performance_metrics',
                recordingLink: 'https://example.test/predict.mp4',
              },
            ],
          },
        },
      },
    }),
  );

  assert.equal(
    text,
    [
      '*Performance E2E: 2 of 25 tests failed*',
      '• *Import SRP with +50 accounts* — No performance metrics: Wallet home not ready within 30000ms (Android wallet readiness indicators not satisfied) — <https://example.test/video.mp4|TestMu>',
      '• *Predict Available Balance* — No performance metrics — <https://example.test/predict.mp4|TestMu>',
      '',
      RUN_LINK,
    ].join('\n'),
  );
});

test('uses the same quality-gate sentence as the PR comment', () => {
  const text = render(
    summary({
      failedTestsStats: {
        failedTestsByTeam: {
          onboarding: {
            tests: [
              {
                testName: 'Seedless Onboarding: Apple Login New User',
                failureReason: 'quality_gates_exceeded',
                failureMessage: null,
                recordingLink: 'https://example.test/apple.mp4',
                qualityGates: {
                  passed: false,
                  hasThresholds: true,
                  violations: [
                    {
                      type: 'step',
                      stepName:
                        'Apple: Final onboarding action → wallet main screen visible',
                      actual: 6817,
                      threshold: 5750,
                    },
                  ],
                },
              },
            ],
          },
        },
      },
    }),
  );

  assert.match(
    text,
    /• \*Seedless Onboarding: Apple Login New User\* — Quality gates exceeded: "Apple: Final onboarding action → wallet main screen visible" took 6817 ms > max of 5750 ms — <https:\/\/example\.test\/apple\.mp4\|TestMu>/,
  );
});

test('counts a test that fails on two platforms against the per-platform total', () => {
  const text = buildSlackMessage({
    uniqueTests: 2,
    failedTestsStats: {
      failedTestsByTeam: {
        swaps: {
          tests: [
            { testName: 'Swap flow', platform: 'iOS', failureReason: 'failed' },
            {
              testName: 'Swap flow',
              platform: 'Android',
              failureReason: 'failed',
            },
          ],
        },
      },
    },
  });

  assert.match(text, /^\*Performance E2E: 2 of 2 tests failed\*/);
});

test('says all tests passed when there are no failures', () => {
  const text = render(summary({ uniqueTests: 25 }));

  assert.equal(
    text,
    `:white_check_mark: Performance E2E: all 25 tests passed\n\n${RUN_LINK}`,
  );
});

test('escapes characters that would break the Slack JSON payload', () => {
  const text = render(
    summary({
      failedTestsStats: {
        failedTestsByTeam: {
          team: {
            tests: [
              {
                testName: 'Swap "ETH"',
                failureMessage: 'line one\nline two',
                recordingLink: '',
              },
            ],
          },
        },
      },
    }),
  );

  assert.match(text, /Swap "ETH"/);
  assert.match(text, /line one\nline two/);
});

test('does not call a crashed run a pass', () => {
  const text = buildSlackMessage(
    { uniqueTests: 0, failedTestsStats: { failedTestsByTeam: {} } },
    { runIncomplete: true, runUrl: 'https://github.com/MetaMask/metamask-mobile/actions/runs/1' },
  );

  assert.match(text, /a test job failed before its results were recorded/);
  assert.doesNotMatch(text, /all .* tests passed/);
});

test('does not call a cancelled run a pass', () => {
  const text = buildSlackMessage(
    { uniqueTests: 0, failedTestsStats: { failedTestsByTeam: {} } },
    { runCancelled: true, runUrl: 'https://github.com/MetaMask/metamask-mobile/actions/runs/1' },
  );

  assert.match(text, /run was cancelled/);
  assert.doesNotMatch(text, /all .* tests passed/);
});

test('prioritizes job failure over cancellation when both flags are set', () => {
  const text = buildSlackMessage(
    { uniqueTests: 0, failedTestsStats: { failedTestsByTeam: {} } },
    {
      runIncomplete: true,
      runCancelled: true,
      runUrl: 'https://github.com/MetaMask/metamask-mobile/actions/runs/1',
    },
  );

  assert.match(text, /a test job failed before its results were recorded/);
  assert.doesNotMatch(text, /run was cancelled/);
});

test('does not call a zero-result run a pass', () => {
  const text = buildSlackMessage(
    { uniqueTests: 0, failedTestsStats: { failedTestsByTeam: {} } },
    { runUrl: 'https://github.com/MetaMask/metamask-mobile/actions/runs/1' },
  );

  assert.match(text, /no test results were recorded/);
  assert.doesNotMatch(text, /all 0 tests passed/);
});

test('reports the last failing attempt when duplicate failure rows exist for a retried test', () => {
  const text = buildSlackMessage({
    uniqueTests: 1,
    failedTestsStats: {
      failedTestsByTeam: {
        perps: {
          tests: [
            {
              testName: 'Perps add funds',
              platform: 'Android',
              device: 'Pixel 8 Pro',
              failureReason: 'no_performance_metrics',
              failureMessage: 'first attempt transient error',
            },
            {
              testName: 'Perps add funds',
              platform: 'Android',
              device: 'Pixel 8 Pro',
              failureReason: 'failed',
              failureMessage:
                'element ("android=new UiSelector().resourceId("keypad-key-1")") still not displayed after 10000ms',
            },
          ],
        },
      },
    },
  });

  assert.match(text, /^\*Performance E2E: 1 of 1 tests failed\*/);
  assert.match(text, /Element "keypad-key-1" not found/);
  assert.doesNotMatch(text, /first attempt transient error/);
});

test('keeps the original quality-gate violation when a later duplicate row is a retry-abort', () => {
  const text = buildSlackMessage({
    uniqueTests: 1,
    failedTestsStats: {
      failedTestsByTeam: {
        perps: {
          tests: [
            {
              testName: 'Perps add funds',
              platform: 'Android',
              device: 'Pixel 8 Pro',
              failureReason: 'quality_gates_exceeded',
              failureMessage: null,
              recordingLink: 'https://example.test/measured.mp4',
              qualityGates: {
                passed: false,
                hasThresholds: true,
                violations: [
                  {
                    type: 'step',
                    stepName: 'Add funds tap → Add funds screen',
                    actual: 7368,
                    threshold: 4600,
                  },
                ],
              },
            },
            {
              testName: 'Perps add funds',
              platform: 'Android',
              device: 'Pixel 8 Pro',
              failureReason: 'failed',
              failureMessage:
                'QualityGateError: Quality Gates failed on a previous attempt for "Perps add funds". Retries are not allowed for quality gate failures.',
              recordingLink: 'https://example.test/aborted.mp4',
            },
          ],
        },
      },
    },
  });

  assert.match(text, /^\*Performance E2E: 1 of 1 tests failed\*/);
  assert.match(
    text,
    /• \*Perps add funds\* — Quality gates exceeded: "Add funds tap → Add funds screen" took 7368 ms > max of 4600 ms — <https:\/\/example\.test\/measured\.mp4\|TestMu>/,
  );
  assert.doesNotMatch(text, /Retries are not allowed/);
});

test('fails when summary.json is not valid JSON', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'slack-summary-'));
  const file = path.join(dir, 'summary.json');
  fs.writeFileSync(file, '{');

  const result = spawnSync('bash', [scriptPath, file], { encoding: 'utf8' });

  assert.notEqual(result.status, 0);
});

test('reports a missing summary without a run link', () => {
  const result = spawnSync('bash', [scriptPath, '/no/such/summary.json'], {
    encoding: 'utf8',
    env: { ...process.env, ...RUN_ENV },
  });

  assert.equal(result.status, 0);
  assert.equal(
    result.stdout.trimEnd(),
    '⚠️ Performance E2E: no test results available',
  );
});
