// Prints, as a JSON array of `yarn` argument lists, the checks the audit repair workflow re-runs
// itself after an agent repair: the failed lint, type, format, constraints and depcheck jobs named
// in the repair planner's failure.json. Read before the agent runs, because the agent can write
// that file. Other failures are left to CI running again.
//   node .github/scripts/audit-autofix/repair-proof.ts <failure.json>
import { readFileSync } from 'node:fs';

import { proofCommands } from './proof-commands.ts';
import type { FailedJobSummary } from './proof-commands.ts';

const file = process.argv[2];
if (!file) {
  throw new Error('Usage: repair-proof.ts <failure.json>');
}
const { jobs } = JSON.parse(readFileSync(file, 'utf8')) as {
  jobs: FailedJobSummary[];
};
console.log(JSON.stringify(proofCommands(jobs)));
