// Fails when a dependency change breaks the lint, test or dependency tooling at startup, the way a
// remapped transitive package can break ESLint or Jest. It checks nothing else: `eslint
// --print-config` loads the config and every plugin, `jest --showConfig` resolves the preset and
// transforms. Rule findings, types and tests are left to CI.
//   node .github/scripts/audit-autofix/tooling-smoke.ts   (needs an installed node_modules)
import { execFileSync } from 'node:child_process';

import { pickSmokeFile } from './smoke-files.ts';

function run(name: string, args: string[]): boolean {
  const started = Date.now();
  try {
    execFileSync('yarn', args, {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      maxBuffer: 64 * 1024 * 1024,
    });
    console.log(`ok   ${name} (${((Date.now() - started) / 1000).toFixed(1)}s)`);
    return true;
  } catch (error) {
    const { stdout = '', stderr = '' } = error as {
      stdout?: string;
      stderr?: string;
    };
    console.log(`FAIL ${name}`);
    console.log(`${stdout}${stderr}`.trim().split('\n').slice(0, 30).join('\n'));
    return false;
  }
}

const tracked = execFileSync('git', ['ls-files', 'app'], {
  encoding: 'utf8',
  maxBuffer: 64 * 1024 * 1024,
})
  .split('\n')
  .filter(Boolean);

// One file per parser setup so every override and plugin loads.
const files = [pickSmokeFile(tracked, '.ts'), pickSmokeFile(tracked, '.tsx')];
if (files.some((file) => file === undefined)) {
  throw new Error('No .ts or .tsx file found under app/ to point ESLint at.');
}

const results = [
  ...(files as string[]).map((file) =>
    run(`eslint --print-config ${file}`, ['eslint', '--print-config', file]),
  ),
  run('jest --showConfig', ['jest', '--showConfig']),
  run('depcheck', ['depcheck']),
];

process.exit(results.every(Boolean) ? 0 : 1);
