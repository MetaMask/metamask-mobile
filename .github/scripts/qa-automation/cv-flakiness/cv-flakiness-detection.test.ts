import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import path from 'node:path';

import { collectIterationFailures } from './cv-flakiness-detection.mjs';
import { cleanupTempDirs, makeCvFile, newTempDir, readStubCalls, writeJestStub, type JestStubCall } from './test-helpers';

const REPOSITORY_ROOT = process.cwd();
const SCRIPT_PATH = path.join(
  REPOSITORY_ROOT,
  '.github/scripts/qa-automation/cv-flakiness/cv-flakiness-detection.mjs',
);

/** Fetch stub injected with NODE_OPTIONS=--require for the PR label check and the PR files listing. */
function writeFetchStub(
  stubDir: string,
  options: {
    ok: boolean;
    labelNames: string[];
    files?: Array<{ filename: string; status: string; patch?: string }>;
    filesOk?: boolean;
  },
): string {
  const fetchStubPath = path.join(stubDir, 'fetch-stub.cjs');
  const labelBody = JSON.stringify({
    data: {
      repository: {
        pullRequest: { labels: { nodes: options.labelNames.map((name) => ({ name })) } },
      },
    },
  });
  const filesPayload = JSON.stringify(options.files ?? null);
  const filesOk = options.filesOk ?? true;
  writeFileSync(
    fetchStubPath,
    `global.fetch = async (url) => {
  const href = String(url);
  const respond = (ok, status, payload) => ({
    ok,
    status,
    statusText: ok ? 'OK' : 'Bad Gateway',
    json: async () => payload,
  });
  if (href.includes('/graphql')) {
    return respond(${options.ok}, ${options.ok ? 200 : 502}, ${labelBody});
  }
  if (href.includes('/pulls/123/files')) {
    if (${filesPayload} === null) {
      // No files configured: serve a working empty page unless filesOk is false.
      return respond(${filesOk}, ${filesOk ? 200 : 502}, []);
    }
    if (!${filesOk}) {
      return respond(false, 502, []);
    }
    const page = Number((/[?&]page=(\\d+)/.exec(href) || [])[1] || '1');
    return respond(true, 200, page === 1 ? ${filesPayload} : []);
  }
  return respond(false, 404, {});
};
`,
  );
  return fetchStubPath;
}

interface RunOptions {
  changedFiles: string;
  repeatCount?: string;
  targetedRepeatCount?: string;
  maxFiles?: string;
  maxChangedBlocksPerFile?: string;
  maxTargetedFiles?: string;
  deadlineMs?: string;
  hangTimeoutMinutes?: string;
  labels?: string[];
  fetchOk?: boolean;
  /** PR files API entries for the targeted changed-block mode. */
  files?: Array<{ filename: string; status: string; patch?: string }>;
  /** When false, the PR files API errors and the script falls back. */
  filesOk?: boolean;
  failSubstring?: string;
  sleepMs?: number;
  hangAfterReport?: boolean;
  allPending?: boolean;
  stubExitCode?: string;
  stubReport?: string;
  jestNodePath?: string;
}

interface RunResult {
  status: number | null;
  stdout: string;
  stderr: string;
  calls: JestStubCall[];
  output: string;
  summary: string;
}

function runScript(options: RunOptions): RunResult {
  const stubDir = newTempDir('cv-flakiness-stub-');
  const callsPath = path.join(stubDir, 'calls.jsonl');
  const outputPath = path.join(stubDir, 'github-output');
  const summaryPath = path.join(stubDir, 'step-summary');
  const jestStubPath = writeJestStub(stubDir, {
    failSubstring: options.failSubstring,
    sleepMs: options.sleepMs,
    hangAfterReport: options.hangAfterReport,
    allPending: options.allPending,
  });
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    CHANGED_CV_TEST_FILES: options.changedFiles,
    GITHUB_OUTPUT: outputPath,
    GITHUB_STEP_SUMMARY: summaryPath,
    JEST_BIN_PATH: jestStubPath,
    MAX_FILES: options.maxFiles ?? '10',
    REPEAT_COUNT: options.repeatCount ?? '5',
    TARGETED_REPEAT_COUNT: options.targetedRepeatCount ?? '0',
    MAX_CHANGED_BLOCKS_PER_FILE: options.maxChangedBlocksPerFile ?? '25',
    MAX_TARGETED_FILES: options.maxTargetedFiles ?? '4',
    PR_NUMBER: '123',
    // The PR files listing needs a token even though the fetch stub ignores it.
    GITHUB_TOKEN: 'stub-token',
    STUB_CALLS_PATH: callsPath,
    STUB_EXIT_CODE: options.stubExitCode ?? '',
    STUB_REPORT: options.stubReport ?? '',
    TIME_BUDGET_MINUTES: '60',
    // Keep per-run Jest JSON reports out of the shared repository tree so a
    // killed run cannot read a previous test's stale report.
    CV_FLAKINESS_RESULTS_DIR: path.join(stubDir, 'cv-flakiness-results'),
  };
  if (options.deadlineMs !== undefined) {
    env.CV_FLAKINESS_DEADLINE_MS = options.deadlineMs;
  }
  if (options.hangTimeoutMinutes !== undefined) {
    env.HANG_TIMEOUT_MINUTES = options.hangTimeoutMinutes;
  }
  if (options.jestNodePath !== undefined) {
    env.JEST_NODE_PATH = options.jestNodePath;
  }
  const fetchStubPath = writeFetchStub(stubDir, {
    ok: options.fetchOk ?? true,
    labelNames: options.labels ?? [],
    files: options.files,
    filesOk: options.filesOk,
  });
  env.NODE_OPTIONS = `${process.env.NODE_OPTIONS || ''} --require ${fetchStubPath}`;

  const result = spawnSync(process.execPath, [SCRIPT_PATH], {
    cwd: REPOSITORY_ROOT,
    env,
    encoding: 'utf8',
  });
  if (result.status !== 0) {
    console.error('[cv-flakiness-detection test] script failed:', result.status, '\nstdout:', result.stdout, '\nstderr:', result.stderr);
  }
  return {
    status: result.status,
    stdout: result.stdout ?? '',
    stderr: result.stderr ?? '',
    calls: readStubCalls(callsPath),
    output: existsSync(outputPath) ? readFileSync(outputPath, 'utf8') : '',
    summary: existsSync(summaryPath) ? readFileSync(summaryPath, 'utf8') : '',
  };
}

describe('cv-flakiness-detection', () => {
  let tempDir: string;

  beforeEach(() => {
    tempDir = newTempDir('cv-flakiness-files-');
  });

  afterEach(() => {
    cleanupTempDirs();
  });

  it('skips without running jest when no component view test files changed', () => {
    const { status, calls, output } = runScript({ changedFiles: '' });

    expect(status).toBe(0);
    expect(calls).toHaveLength(0);
    expect(output).toContain('status=skipped');
    expect(output).toContain('cv_files_to_repeat=');
  });

  it('ignores files that are not component view tests', () => {
    const specFile = makeCvFile(tempDir, 'NotAViewTest.spec.ts');
    const { status, calls } = runScript({ changedFiles: specFile });

    expect(status).toBe(0);
    expect(calls).toHaveLength(0);
  });

  it('runs changed component view tests once per repetition', () => {
    const first = makeCvFile(tempDir, 'First.view.test.tsx');
    const second = makeCvFile(tempDir, 'Second.view.test.tsx');
    const tsOnly = makeCvFile(tempDir, 'Third.view.test.ts');
    const { status, calls, output, summary } = runScript({
      changedFiles: `${first} ${second} ${tsOnly}`,
      repeatCount: '2',
    });

    expect(status).toBe(0);
    expect(calls).toHaveLength(2);
    calls.forEach((call) => expect(call.files).toHaveLength(3));
    expect(output).toContain(path.relative(REPOSITORY_ROOT, tsOnly));
    expect(output).toContain('cv_files_to_repeat=');
    expect(output).toContain('completed_iterations=2');
    expect(output).toContain('budget_exhausted=false');
    expect(output).toContain('status=passed');
    expect(summary).toContain('First.view.test.tsx');
    expect(summary).toContain('Second.view.test.tsx');
    expect(summary).toContain('Third.view.test.ts');
    expect(summary).toContain('| 1 |');
    expect(summary).toContain('| 2 |');
  });

  it('fails and names the test when a repetition fails', () => {
    const passing = makeCvFile(tempDir, 'Stable.view.test.tsx');
    const failing = makeCvFile(tempDir, 'Flaky.view.test.tsx');
    const { status, output, summary, stderr } = runScript({
      changedFiles: `${passing} ${failing}`,
      repeatCount: '2',
      failSubstring: 'Flaky',
    });

    expect(status).toBe(1);
    expect(output).toContain('status=failed');
    expect(summary).toContain('Flaky.view.test.tsx › Stub failing test name');
    expect(summary).toContain('Stable.view.test.tsx` | 2 | 0 |');
    expect(stderr).toContain('CV flakiness detected');
    expect(stderr).toContain('Flaky.view.test.tsx');
  });

  // A repetition that does not end cleanly must fail the job (Bugbot).
  it.each([
    ['non-zero exit, passing assertions', { stubExitCode: '1' }, 'non-zero status'],
    ['unparsable report', { stubExitCode: '1', stubReport: 'invalid' }, 'unparsable'],
    ['suite runtime error', { stubReport: 'runtime' }, 'suite failed to run'],
  ])('fails the job on %s', (_description, options, expectedReason) => {
    const file = makeCvFile(tempDir, 'Crashy.view.test.tsx');
    const { status, output, stderr } = runScript({
      changedFiles: file,
      repeatCount: '1',
      ...options,
    });

    expect(status).toBe(1);
    expect(output).toContain('status=failed');
    expect(stderr).toContain(expectedReason);
  });

  // A repetition killed by the remaining time budget is a warning-only budget
  // stop, never a hang failure — the budget must not fail a healthy run
  // (Bugbot r4681021621).
  it('treats a repetition killed by the budget as a warning-only budget stop', () => {
    const file = makeCvFile(tempDir, 'Hung.view.test.tsx');
    const { status, calls, output, stdout, summary } = runScript({
      changedFiles: file,
      repeatCount: '2',
      // The stub outlasts the whole remaining budget; the 5s deadline leaves room for slow startups.
      sleepMs: 30000,
      deadlineMs: String(new Date().getTime() + 5000),
    });

    expect(status).toBe(0);
    // The budget was spent killing the repetition; the second one never starts.
    expect(calls).toHaveLength(1);
    expect(output).toContain('budget_exhausted=true');
    expect(output).toContain('completed_iterations=0');
    expect(output).toContain('status=budget-limited');
    expect(stdout).toContain('was stopped by the remaining time budget');
    expect(stdout).toContain('did not get all of their planned repetitions');
    expect(summary).toContain('⏱️ stopped by budget');
  });

  it('still fails the job when a budget-killed run had already reported failing tests', () => {
    const file = makeCvFile(tempDir, 'ReportedThenKilled.view.test.tsx');
    const { status, output, stderr } = runScript({
      changedFiles: file,
      repeatCount: '1',
      failSubstring: 'ReportedThenKilled',
      // The stub writes its failing report, then outlives the deadline so the
      // budget kills the run after the report exists.
      hangAfterReport: true,
      sleepMs: 30000,
      deadlineMs: String(new Date().getTime() + 5000),
    });

    expect(status).toBe(1);
    expect(output).toContain('status=failed');
    expect(stderr).toContain('ReportedThenKilled.view.test.tsx › Stub failing test name');
  });

  // With budget still remaining, a kill at the spawn timeout is the hang limit
  // firing: a hung run must fail the job, not ride the budget as a stop
  // (Bugbot r4681021621 follow-up).
  it('fails the job when a hung run exceeds the hang limit with budget remaining', () => {
    const file = makeCvFile(tempDir, 'Hangs.view.test.tsx');
    const { status, calls, output, stderr } = runScript({
      changedFiles: file,
      repeatCount: '1',
      // The stub outlasts the 6-second hang limit; the 10-minute deadline
      // keeps the budget from binding, so the kill is a hang.
      sleepMs: 30000,
      hangTimeoutMinutes: '0.1',
      deadlineMs: String(new Date().getTime() + 10 * 60 * 1000),
    });

    expect(status).toBe(1);
    expect(calls).toHaveLength(1);
    expect(output).toContain('status=failed');
    expect(output).toContain('budget_exhausted=false');
    expect(stderr).toContain('suspected hang');
    expect(stderr).toContain('0.1 minute(s) without finishing');
  });

  it('fails the job when Jest cannot be spawned at all', () => {
    const file = makeCvFile(tempDir, 'Unspawnable.view.test.tsx');
    const missingNode = path.join(tmpdir(), 'cv-flakiness-no-such-node');
    const { status, output, stderr } = runScript({
      changedFiles: file,
      repeatCount: '1',
      jestNodePath: missingNode,
    });

    expect(status).toBe(1);
    expect(output).toContain('status=failed');
    expect(stderr).toContain('Jest could not be started');
  });

  it('stops before starting when the budget is already exhausted', () => {
    const file = makeCvFile(tempDir, 'Slow.view.test.tsx');
    const { status, output, stdout } = runScript({
      changedFiles: file,
      repeatCount: '3',
      // Real-clock deadline (Date.now is mocked); a past deadline exercises the deliberate pre-start stop.
      deadlineMs: String(new Date().getTime() - 1000),
    });

    expect(status).toBe(0);
    expect(output).toContain('budget_exhausted=true');
    expect(output).toContain('completed_iterations=0');
    expect(output).toContain('status=budget-limited');
    expect(stdout).toContain('did not get all of their planned repetitions');
  });

  it('drops deleted component view test files without failing', () => {
    const existing = makeCvFile(tempDir, 'Kept.view.test.tsx');
    const deleted = path.join(tempDir, 'Deleted.view.test.tsx');
    const { status, calls, output, summary } = runScript({
      changedFiles: `${existing} ${deleted}`,
      repeatCount: '1',
    });

    expect(status).toBe(0);
    expect(calls).toHaveLength(1);
    expect(calls[0].files).toEqual([existing]);
    expect(output).toContain(`cv_files_to_repeat=${path.relative(REPOSITORY_ROOT, existing)}`);
    expect(summary).toContain('Not repeated');
    expect(summary).toContain('deleted: `');
    expect(summary).toContain('Deleted.view.test.tsx');
  });

  it('caps the number of repeated files', () => {
    const first = makeCvFile(tempDir, 'A-first.view.test.tsx');
    const second = makeCvFile(tempDir, 'B-second.view.test.tsx');
    const { status, calls, summary, stdout } = runScript({
      changedFiles: `${second} ${first}`,
      maxFiles: '1',
      repeatCount: '1',
    });

    expect(status).toBe(0);
    expect(calls).toHaveLength(1);
    expect(calls[0].files).toEqual([first]);
    expect(summary).toContain('capped at 1 files');
    expect(stdout).toContain('CV flakiness detection capped at 1 files');
  });

  it('skips flakiness detection when the skip label is present', () => {
    const file = makeCvFile(tempDir, 'Skipped.view.test.tsx');
    const { status, calls, output, summary } = runScript({
      changedFiles: file,
      labels: ['skip-cv-flakiness-detection'],
    });

    expect(status).toBe(0);
    expect(calls).toHaveLength(0);
    expect(output).toContain('status=skipped');
    expect(summary).toContain('skip-cv-flakiness-detection');
    expect(summary).toContain('Skipped.view.test.tsx');
  });

  it('skips flakiness detection when the GitHub API is unavailable', () => {
    const file = makeCvFile(tempDir, 'ApiDown.view.test.tsx');
    const { status, calls, output } = runScript({ changedFiles: file, fetchOk: false });

    expect(status).toBe(0);
    expect(calls).toHaveLength(0);
    expect(output).toContain('status=skipped');
  });

  it('shuffles the file order between repetitions', () => {
    const files = ['a', 'b', 'c', 'd', 'e', 'f'].map((name) =>
      makeCvFile(tempDir, `${name}Test.view.test.tsx`),
    );
    const { status, calls } = runScript({ changedFiles: files.join(' '), repeatCount: '5' });

    expect(status).toBe(0);
    expect(calls).toHaveLength(5);
    const orders = new Set(calls.map((call) => call.files.join(',')));
    // One identical order across five shuffled repetitions would be astronomically unlikely.
    expect(orders.size).toBeGreaterThan(1);
  });

  describe('targeted changed it blocks', () => {
    const patchInsideSecondBlock = `--- a/Second.view.test.tsx
+++ b/Second.view.test.tsx
@@ -1,7 +1,10 @@
 it('first unchanged test', () => {});
 
-it('second test', () => {
-  expect(1).toBe(1);
-});
+it('second test', async () => {
+  const view = renderSecond();
+  expect(await view.findByTestId('value')).toHaveTextContent('2');
+  expect(view.getByTestId('label')).toHaveTextContent('Two');
+});
`;

    /** The changed it block's title is extractable from the file the stubbed diff points at. */
    const makeModifiedCvFile = (dir: string, name: string): string => {
      const filePath = path.join(dir, name);
      writeFileSync(
        filePath,
        `it('first unchanged test', () => {});

it('second test', async () => {
  const view = renderSecond();
  expect(await view.findByTestId('value')).toHaveTextContent('2');
  expect(view.getByTestId('label')).toHaveTextContent('Two');
});
`,
      );
      return filePath;
    };

    it('repeats only the changed it blocks at the targeted count', () => {
      const first = makeModifiedCvFile(tempDir, 'First.view.test.tsx');
      const { status, calls, output, summary } = runScript({
        changedFiles: first,
        repeatCount: '3',
        targetedRepeatCount: '2',
        files: [
          {
            filename: path.relative(REPOSITORY_ROOT, first),
            status: 'modified',
            patch: patchInsideSecondBlock,
          },
        ],
      });

      expect(status).toBe(0);
      expect(calls).toHaveLength(2);
      for (const call of calls) {
        expect(call.files).toEqual([first]);
        expect(call.testNamePattern).toContain('second test');
        expect(call.testNamePattern).not.toContain('first unchanged test');
      }
      expect(output).toContain('completed_iterations=2');
      expect(output).toContain('targeted_repeat_count=2');
      expect(output).toContain('status=passed');
      expect(summary).toContain('Targeted repetitions');
      expect(summary).toContain('second test');
    });

    it('fails the job when the targeted pattern matches no runnable test', () => {
      const file = makeModifiedCvFile(tempDir, 'Vacuous.view.test.tsx');
      const { status, output, summary } = runScript({
        changedFiles: file,
        repeatCount: '3',
        targetedRepeatCount: '2',
        allPending: true,
        files: [
          {
            filename: path.relative(REPOSITORY_ROOT, file),
            status: 'modified',
            patch: patchInsideSecondBlock,
          },
        ],
      });

      expect(status).toBe(1);
      expect(output).toContain('status=failed');
      expect(summary).toContain('matched no runnable test');
      expect(summary).toContain('Vacuous.view.test.tsx');
    });

    it('falls back to whole-file repetitions when the PR files API is unavailable', () => {
      const file = makeModifiedCvFile(tempDir, 'Fallback.view.test.tsx');
      const { status, calls, output } = runScript({
        changedFiles: file,
        repeatCount: '2',
        targetedRepeatCount: '2',
        filesOk: false,
      });

      expect(status).toBe(0);
      expect(calls).toHaveLength(2);
      for (const call of calls) {
        expect(call.files).toEqual([file]);
        expect(call.testNamePattern ?? '').toBe('');
      }
      expect(output).toContain('completed_iterations=2');
    });

    it('falls back to whole-file repetitions for an added file', () => {
      const file = makeModifiedCvFile(tempDir, 'Added.view.test.tsx');
      const { status, calls } = runScript({
        changedFiles: file,
        repeatCount: '1',
        targetedRepeatCount: '2',
        files: [
          {
            filename: path.relative(REPOSITORY_ROOT, file),
            status: 'added',
            patch: patchInsideSecondBlock,
          },
        ],
      });

      expect(status).toBe(0);
      expect(calls).toHaveLength(1);
      expect(calls[0].testNamePattern ?? '').toBe('');
    });

    it('repeats the whole file when the changed blocks exceed the per-file cap', () => {
      const file = path.join(tempDir, 'ManyBlocks.view.test.tsx');
      writeFileSync(
        file,
        [
          "it('first unchanged test', () => {});",
          '',
          "it('second test edited', async () => {",
          '  const view = renderSecond();',
          "  expect(await view.findByTestId('value')).toHaveTextContent('2');",
          "  expect(view.getByTestId('label')).toHaveTextContent('Two');",
          '});',
          '',
          "it('third test', () => {});",
          '',
          "it('fourth test edited', () => {});",
        ].join('\n'),
      );
      const patch = `--- a/ManyBlocks.view.test.tsx
+++ b/ManyBlocks.view.test.tsx
@@ -3,5 +3,5 @@
-it('second test', async () => {
+it('second test edited', async () => {
   const view = renderSecond();
   expect(await view.findByTestId('value')).toHaveTextContent('2');
   expect(view.getByTestId('label')).toHaveTextContent('Two');
 });
@@ -11,1 +11,1 @@
-it('fourth test', () => {});
+it('fourth test edited', () => {});
`;
      const { status, calls, stdout } = runScript({
        changedFiles: file,
        repeatCount: '1',
        targetedRepeatCount: '2',
        maxChangedBlocksPerFile: '1',
        files: [
          {
            filename: path.relative(REPOSITORY_ROOT, file),
            status: 'modified',
            patch,
          },
        ],
      });

      expect(status).toBe(0);
      expect(calls).toHaveLength(1);
      expect(calls[0].testNamePattern ?? '').toBe('');
      expect(stdout).toContain('Repeating whole (');
    });

    it('caps how many files get targeted repetitions and repeats the rest whole', () => {
      const first = makeModifiedCvFile(tempDir, 'C-first.view.test.tsx');
      const second = makeModifiedCvFile(tempDir, 'D-second.view.test.tsx');
      const patch = patchInsideSecondBlock.replace(
        /Second\.view\.test\.tsx/g,
        'D-second.view.test.tsx',
      );
      const { status, calls } = runScript({
        changedFiles: `${first} ${second}`,
        repeatCount: '1',
        targetedRepeatCount: '2',
        maxTargetedFiles: '1',
        files: [
          { filename: path.relative(REPOSITORY_ROOT, first), status: 'modified', patch },
          { filename: path.relative(REPOSITORY_ROOT, second), status: 'modified', patch },
        ],
      });

      expect(status).toBe(0);
      // Two targeted repetitions of the first file, then one whole-file
      // repetition of the second.
      expect(calls).toHaveLength(3);
      expect(calls[0].files).toEqual([first]);
      expect(calls[1].files).toEqual([first]);
      expect(calls[0].testNamePattern).toContain('second test');
      expect(calls[2].files).toEqual([second]);
      expect(calls[2].testNamePattern ?? '').toBe('');
    });
  });
});

describe('collectIterationFailures budget-kill classification', () => {
  const unreadableReport = {
    suites: [],
    crashedSuites: [],
    runtimeErrorSuites: 0,
    suitesFound: 0,
    unreadable: 'ENOENT: no such file',
  };

  it('does not report a budget-driven kill as a failure', () => {
    const failures = collectIterationFailures({ signal: 'SIGTERM' }, unreadableReport, {
      budgetKilled: true,
    });

    expect(failures).toHaveLength(0);
  });

  it('still reports a kill at the hang limit as a failure', () => {
    const failures = collectIterationFailures({ signal: 'SIGTERM' }, unreadableReport, {
      killLimitMinutes: 20,
    });

    expect(failures).toEqual([
      {
        kind: 'clean-run',
        reason: 'Jest was killed after 20 minute(s) without finishing (suspected hang)',
      },
    ]);
  });
});
