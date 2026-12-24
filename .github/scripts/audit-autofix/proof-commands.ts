export type FailedJobSummary = { name: string; kind: string };

// Keep in step with the `lint-shards` matrix in ci.yml.
const LINT_SHARDS = 4;

// `Run \`<script>\`` jobs of the ci.yml scripts matrix whose script the proof may run.
const PROVABLE_SCRIPTS = new Set([
  'lint:tsc',
  'constraints',
  'format:check',
  'test:depcheck',
]);

/** `yarn` argument lists that re-run the failed lint-like jobs; built only from fixed names, never from the job text. */
export function proofCommands(jobs: FailedJobSummary[]): string[][] {
  const commands = new Map<string, string[]>();
  for (const { name, kind } of jobs) {
    if (!['lint', 'lint-heap', 'depcheck'].includes(kind)) {
      continue;
    }
    const shard = /^Run lint \((\d+)\)$/u.exec(name)?.[1];
    if (shard !== undefined && Number(shard) >= 1 && Number(shard) <= LINT_SHARDS) {
      const args = ['lint:shard', '--shard', String(Number(shard)), '--shards', String(LINT_SHARDS)];
      commands.set(args.join(' '), args);
      continue;
    }
    const script = /^Run `([^`]+)`$/u.exec(name)?.[1];
    if (script !== undefined && PROVABLE_SCRIPTS.has(script)) {
      commands.set(script, [script]);
    }
  }
  return [...commands.values()];
}
