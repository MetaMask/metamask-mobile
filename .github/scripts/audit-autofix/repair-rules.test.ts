import { readFileSync } from 'node:fs';
import { join } from 'node:path';

type Rule = { kind: string; job?: string; step?: string; log?: string };
type Job = { name: string; failedSteps: string[]; log?: string };

const rules = JSON.parse(
  readFileSync(join(__dirname, 'repair-rules.json'), 'utf8'),
) as Rule[];

// The matching of MetaMask/github-tools `classifyJob`: first rule whose patterns all match.
function classify(job: Job): string {
  const test = (source: string | undefined, text: string): boolean =>
    source === undefined || new RegExp(source, 'iu').test(text);
  const rule = rules.find(
    ({ job: jobPattern, step, log }) =>
      test(jobPattern, job.name) &&
      (step === undefined || job.failedSteps.some((name) => test(step, name))) &&
      test(log, job.log ?? ''),
  );
  return rule?.kind ?? 'unknown';
}

const SETUP = 'Clean state and following up dependencies installation';

describe('repair-rules.json', () => {
  it.each<[Job, string]>([
    [{ name: 'Check all jobs pass', failedSteps: ['Evaluate CI status'] }, 'cascade'],
    [{ name: 'Run `lint`', failedSteps: ['Require every lint shard to pass'] }, 'cascade'],
    [{ name: 'SonarCloud Scan', failedSteps: ['Scan'] }, 'cascade'],
    [
      {
        name: 'Unit tests (3)',
        failedSteps: [SETUP],
        log: '@lavamoat/allow-scripts has detected dependencies without configuration. explicit configuration required.',
      },
      'allow-scripts',
    ],
    [
      {
        name: 'Run lint (1)',
        failedSteps: [SETUP],
        log: '**ERROR** Failed to apply patch for package react-native-webview',
      },
      'build',
    ],
    [{ name: 'Unit tests (3)', failedSteps: [SETUP], log: 'YN0001: network error' }, 'unknown'],
    [{ name: 'Build iOS Apps', failedSteps: ['Install Yarn dependencies with retry'] }, 'unknown'],
    [{ name: 'Dedupe', failedSteps: ['Print error if duplicates found'] }, 'dedupe'],
    [{ name: 'Dedupe', failedSteps: ['Install Yarn dependencies with retry'] }, 'unknown'],
    [{ name: 'Run `test:depcheck`', failedSteps: ['Run yarn test:depcheck'] }, 'depcheck'],
    [
      {
        name: 'Run lint (4)',
        failedSteps: ['Lint shard'],
        log: 'FATAL ERROR: Reached heap limit Allocation failed',
      },
      'lint-heap',
    ],
    [{ name: 'Run lint (4)', failedSteps: ['Lint shard'], log: '' }, 'lint'],
    [{ name: 'Run `lint:tsc`', failedSteps: ['Run yarn lint:tsc'] }, 'lint'],
    [{ name: 'Run `lint:tsc`', failedSteps: ['Require clean working directory'] }, 'unknown'],
    [
      {
        name: 'Unit tests (7)',
        failedSteps: ['Run node .github/scripts/selective-unit-tests.mjs'],
      },
      'unit-test',
    ],
    [{ name: 'Component view tests (2)', failedSteps: ['Run tests'] }, 'unit-test'],
    [{ name: 'Appium Smoke Tests (Android)', failedSteps: ['Run'] }, 'e2e'],
    [{ name: 'Build Android APKs', failedSteps: ['Build'] }, 'build'],
    [{ name: 'Check workflows', failedSteps: ['actionlint'] }, 'unknown'],
  ])('classifies %j as %s', (job, kind) => {
    expect(classify(job)).toBe(kind);
  });

  it('uses only the kinds github-tools knows', () => {
    const kinds = new Set([
      'cascade',
      'allow-scripts',
      'dedupe',
      'lavamoat-policy',
      'depcheck',
      'lint',
      'lint-heap',
      'e2e',
      'unit-test',
      'build',
      'unknown',
    ]);

    expect(rules.filter(({ kind }) => !kinds.has(kind))).toEqual([]);
  });
});
