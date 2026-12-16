// Runs the `audit:ci` command with `--json` (production, moderate and above, as the `Dependency
// audit` CI job does) and writes the advisories to `.tmp/audit-current.json`, the file the
// MetaMask/github-tools audit autofix reads. Needs no install.
//   node .github/scripts/audit-autofix/yarn-audit.ts
import { spawnSync } from 'node:child_process';
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';

import { auditCommandArgs, auditFailed, parseAuditOutput } from './advisories.ts';

const OUT_FILE = '.tmp/audit-current.json';

const pkg = JSON.parse(readFileSync('package.json', 'utf8')) as {
  scripts?: Record<string, unknown>;
};
const run = spawnSync('yarn', [...auditCommandArgs(pkg.scripts?.['audit:ci']), '--json'], {
  encoding: 'utf8',
  maxBuffer: 64 * 1024 * 1024,
});
if (run.error) {
  throw run.error;
}
if (auditFailed(run.status, run.stdout)) {
  // On a failed run (a registry error, say) zero advisories would read as a clean audit.
  console.error(run.stdout, run.stderr);
  throw new Error(`yarn audit:ci exited with ${run.status} and printed no JSON.`);
}

const advisories = parseAuditOutput(run.stdout);
mkdirSync('.tmp', { recursive: true });
writeFileSync(OUT_FILE, `${JSON.stringify(advisories, null, 2)}\n`);

console.log(`${advisories.length} advisories written to ${OUT_FILE}.`);
for (const { moduleName, effectiveSeverity, url } of advisories) {
  console.log(`  ${effectiveSeverity.padEnd(8)} ${moduleName} ${url}`);
}
if (process.env.GITHUB_OUTPUT) {
  appendFileSync(
    process.env.GITHUB_OUTPUT,
    `count=${advisories.length}\n`,
  );
}
