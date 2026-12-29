/**
 * Shadow of the Jest jobs in ci.yml. Lists, for each Jest config, the suites
 * `--findRelatedTests` selects for the changed files next to all suites, and
 * writes them to related-tests-shadow/ for the workflow to upload. Runs no tests.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';

const OUT = 'related-tests-shadow';
const SUITES = {
  unit: 'test:unit',
  view: 'test:view:ci',
  integration: 'test:integration:ci',
};
// --findRelatedTests ignores the unit script's path roots, so restrict it to the same roots.
const UNIT_ROOTS_ONLY =
  '--testPathIgnorePatterns=^(?!<rootDir>/(app|locales)/)(?!<rootDir>/(tests|scripts|\\.github)/.*\\.test\\.ts$)';

const run = (command, args) =>
  execFileSync(command, args, {
    encoding: 'utf8',
    maxBuffer: 1 << 28,
    stdio: ['ignore', 'pipe', 'inherit'],
  });

// A pull request checks out its merge commit, whose first parent is the base branch tip
// it was merged into. The event's base.sha can be older than that.
let base = 'HEAD^1';
if (process.env.GITHUB_EVENT_NAME === 'merge_group') {
  base = process.env.MERGE_GROUP_BASE_SHA;
  run('git', ['fetch', '--no-tags', '--depth=1', 'origin', base]);
}
const changed = run('git', ['diff', '--name-only', '--no-renames', '-z', base, 'HEAD'])
  .split('\0')
  .filter(Boolean);

const listTests = (script, extraArgs = []) =>
  run('yarn', [script, '--listTests', ...extraArgs])
    .split('\n')
    .filter((line) => line.startsWith(`${process.cwd()}/`))
    .map((line) => line.slice(process.cwd().length + 1))
    .sort();

fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(`${OUT}/changed-files.txt`, changed.map((file) => `${file}\n`).join(''));

const counts = Object.entries(SUITES).map(([suite, script]) => {
  // The "./" prefix keeps a path that starts with "-" from being read as an option.
  const related = [
    ...(suite === 'unit' ? [UNIT_ROOTS_ONLY] : []),
    '--findRelatedTests',
    ...changed.map((file) => `./${file}`),
  ];
  const selected = changed.length ? listTests(script, related) : [];
  fs.writeFileSync(`${OUT}/${suite}-selected.txt`, selected.map((test) => `${test}\n`).join(''));
  return `${suite} selected=${selected.length} total=${listTests(script).length}`;
});
fs.writeFileSync(`${OUT}/counts.txt`, `${counts.join('\n')}\n`);

const summary = `Related tests shadow, ${changed.length} changed files: ${counts.join(', ')}\n`;
if (process.env.GITHUB_STEP_SUMMARY) {
  fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary);
}
console.log(summary.trim());
