// CI runs this file with plain `node` (built-in TypeScript type stripping) and no
// node_modules, so it must import only Node built-ins and use only erasable
// TypeScript syntax: no enums, namespaces, or constructor parameter properties.
import { appendFileSync, readFileSync } from 'node:fs';

/**
 * A path rule for changes that make rolling an OTA back unsafe, because the
 * older bundle would run on persisted state the newer bundle already changed.
 */
export interface RollbackUnsafeRule {
  id: string;
  description: string;
  matches(path: string): boolean;
}

/** A changed file that matched a {@link RollbackUnsafeRule}. */
export interface PathFinding {
  path: string;
  ruleId: string;
}

/** A controller package whose resolved versions differ between two lockfiles. */
export interface ControllerFinding {
  name: string;
  before: string[];
  after: string[];
}

export type PublishReportInput =
  | { baseRef: string; paths: PathFinding[]; controllers: ControllerFinding[] }
  | { baseRef: string; error: string };

export interface Report {
  annotation: string | null;
  summary: string;
}

/** Environment variables read by the CLI. `process.env` satisfies this type. */
export type Env = Readonly<Record<string, string | undefined>>;

const MIGRATIONS_DIR = 'app/store/migrations/';
const PERSIST_CONFIG_DIR = 'app/store/persistConfig/';

const isTestFile = (path: string): boolean =>
  (path.split('/').pop() ?? '').includes('.test.');

/** Path rules, reviewed in one place. Deleted files count too. */
export const ROLLBACK_UNSAFE_RULES: readonly RollbackUnsafeRule[] = [
  {
    id: 'migration',
    description: 'Persisted-state migration',
    matches: (path) =>
      path.startsWith(MIGRATIONS_DIR) &&
      !isTestFile(path) &&
      !path.includes('/__snapshots__/'),
  },
  {
    id: 'persist-config',
    description: 'Persist config',
    matches: (path) =>
      path.startsWith(PERSIST_CONFIG_DIR) &&
      !isTestFile(path) &&
      !path.endsWith('.md'),
  },
];

/**
 * Packages whose persisted state shape can change with a version bump,
 * including library packages such as `base-controller`.
 */
export const CONTROLLER_PACKAGE_PATTERN = /^@metamask\/[a-z0-9-]+-controllers?$/u;

const RESOLUTION_LINE = /^\s+resolution: "(@[^@"]+\/[^@"]+)@([^"]+)"\s*$/u;

/**
 * Returns the changed files that match a rollback-unsafe rule, sorted by path.
 *
 * @param changedFiles - Paths from `git diff --name-only`. Blank lines are ignored.
 * @returns One finding per matching path.
 */
export function findRollbackUnsafeChanges(
  changedFiles: readonly string[],
): PathFinding[] {
  const findings: PathFinding[] = [];
  for (const rawPath of changedFiles) {
    const path = rawPath.trim();
    if (!path) {
      continue;
    }
    const rule = ROLLBACK_UNSAFE_RULES.find(({ matches }) => matches(path));
    if (rule) {
      findings.push({ path, ruleId: rule.id });
    }
  }
  return findings.sort((a, b) => a.path.localeCompare(b.path));
}

/**
 * Maps each controller package in a Yarn Berry lockfile to its set of full
 * resolution strings, so a patch hash change counts as a change.
 *
 * @param yarnLock - Contents of `yarn.lock`.
 * @returns Package name to resolutions, for names matching {@link CONTROLLER_PACKAGE_PATTERN}.
 */
export function extractControllerResolutions(
  yarnLock: string,
): Map<string, Set<string>> {
  const resolutions = new Map<string, Set<string>>();
  for (const line of yarnLock.split('\n')) {
    const match = RESOLUTION_LINE.exec(line);
    if (!match) {
      continue;
    }
    const [, name, rest] = match;
    if (!CONTROLLER_PACKAGE_PATTERN.test(name)) {
      continue;
    }
    const entries = resolutions.get(name) ?? new Set<string>();
    entries.add(`${name}@${rest}`);
    resolutions.set(name, entries);
  }
  return resolutions;
}

/**
 * Returns every controller package whose resolutions differ between two
 * lockfiles, sorted by name.
 *
 * @param baseLock - `yarn.lock` at the comparison ref.
 * @param headLock - `yarn.lock` at the OTA commit.
 * @returns Changed packages. `before` or `after` is empty for an added or removed package.
 * @throws If either lockfile has no controller resolutions, which means it couldn't be read.
 */
export function findControllerVersionChanges(
  baseLock: string,
  headLock: string,
): ControllerFinding[] {
  const before = extractControllerResolutions(baseLock);
  const after = extractControllerResolutions(headLock);
  if (before.size === 0) {
    throw new Error('The base yarn.lock has no controller resolutions.');
  }
  if (after.size === 0) {
    throw new Error('The OTA yarn.lock has no controller resolutions.');
  }

  const names = [...new Set([...before.keys(), ...after.keys()])].sort();
  const findings: ControllerFinding[] = [];
  for (const name of names) {
    const beforeList = [...(before.get(name) ?? [])].sort();
    const afterList = [...(after.get(name) ?? [])].sort();
    if (beforeList.join('\n') !== afterList.join('\n')) {
      findings.push({ name, before: beforeList, after: afterList });
    }
  }
  return findings;
}

const pluralize = (count: number, singular: string, plural: string): string =>
  `${count} ${count === 1 ? singular : plural}`;

const singleLine = (text: string): string => text.replace(/\s+/gu, ' ').trim();

const listVersions = (resolutions: string[]): string =>
  resolutions.length === 0
    ? '_none_'
    : resolutions.map((resolution) => `\`${resolution}\``).join('<br>');

/** Store release tags, as Runway passes them (`v` + the `package.json` version). */
const STORE_TAG_PATTERN = /^v\d+\.\d+\.\d+$/u;

/**
 * Builds the run-page warning and summary for the publish-time check. The
 * comparison ref is called "the store version" only when it looks like a store
 * tag, because a manual dispatch can pass any branch or tag.
 *
 * @param input - Findings against the comparison ref, or the error that stopped the check.
 * @returns A one-line annotation (`null` when nothing was found) and a Markdown summary.
 */
export function formatPublishReport(input: PublishReportInput): Report {
  const baseRef = singleLine(input.baseRef);
  const base = STORE_TAG_PATTERN.test(baseRef)
    ? 'the store version'
    : 'the base ref';
  const heading = '### OTA rollback safety';

  if ('error' in input) {
    const error = singleLine(input.error);
    return {
      annotation: `Could not check rollback safety against ${base} (${baseRef}): ${error} The publish continues.`,
      summary: [
        heading,
        '',
        `⚠️ Could not check whether rolling this OTA back to ${base} (\`${baseRef}\`) is safe.`,
        '',
        `**Error:** ${error}`,
        '',
        'The publish continues. Before rolling this OTA back, compare the rollback target with this OTA by hand.',
        '',
      ].join('\n'),
    };
  }

  const { paths, controllers } = input;
  if (paths.length === 0 && controllers.length === 0) {
    return {
      annotation: null,
      summary: [
        heading,
        '',
        `✅ No migration, persist-config, or controller version changes since ${base} (\`${baseRef}\`).`,
        '',
      ].join('\n'),
    };
  }

  const migrationCount = paths.filter(
    ({ ruleId }) => ruleId === 'migration',
  ).length;
  const persistConfigCount = paths.length - migrationCount;
  const counts = [
    migrationCount > 0 &&
      pluralize(migrationCount, 'migration file', 'migration files'),
    persistConfigCount > 0 &&
      pluralize(
        persistConfigCount,
        'persist-config file',
        'persist-config files',
      ),
    controllers.length > 0 &&
      pluralize(controllers.length, 'controller change', 'controller changes'),
  ].filter((part): part is string => Boolean(part));

  const lines = [
    heading,
    '',
    `⚠️ **Rolling this OTA back to ${base} (\`${baseRef}\`) is not safe.**`,
    '',
    'This OTA changes persisted wallet state. After a rollback, the older code would run on data this OTA already changed.',
    '',
  ];

  if (paths.length > 0) {
    const descriptions = new Map(
      ROLLBACK_UNSAFE_RULES.map(({ id, description }) => [id, description]),
    );
    lines.push('| File | Rule |', '| --- | --- |');
    for (const { path, ruleId } of paths) {
      lines.push(`| \`${path}\` | ${descriptions.get(ruleId) ?? ruleId} |`);
    }
    lines.push('');
  }

  if (controllers.length > 0) {
    lines.push('| Controller package | Before | After |', '| --- | --- | --- |');
    for (const { name, before, after } of controllers) {
      lines.push(
        `| \`${name}\` | ${listVersions(before)} | ${listVersions(after)} |`,
      );
    }
    lines.push('');
  }

  lines.push(
    'Each OTA contains every earlier OTA for the same store version, so these changes may come from an earlier OTA. Check the exact rollback target before rolling back.',
    '',
    'The publish continues.',
    '',
  );

  return {
    annotation: `Rolling this OTA back to ${base} (${baseRef}) is not safe: ${counts.join(', ')}. See the run summary.`,
    summary: lines.join('\n'),
  };
}

type RollbackUnsafe = 'true' | 'false' | 'unknown';

const escapeAnnotation = (message: string): string =>
  message
    .replace(/%/gu, '%25')
    .replace(/\r/gu, '%0D')
    .replace(/\n/gu, '%0A');

function writeResult(
  env: Env,
  rollbackUnsafe: RollbackUnsafe,
  report: Report,
): void {
  if (env.GITHUB_OUTPUT) {
    appendFileSync(env.GITHUB_OUTPUT, `rollback_unsafe=${rollbackUnsafe}\n`);
  }
  if (report.annotation) {
    console.log(
      `::warning title=OTA rollback safety::${escapeAnnotation(report.annotation)}`,
    );
  }
  if (env.GITHUB_STEP_SUMMARY) {
    appendFileSync(env.GITHUB_STEP_SUMMARY, `${report.summary}\n`);
  } else {
    console.log(report.summary);
  }
}

const errorMessage = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

/**
 * Runs the publish-time check and writes its result to the run page.
 * Never fails: any error becomes a "could not check" warning.
 *
 * Env: `BASE_BRANCH_REF`, `CHANGED_FILES_PATH`, `BASE_YARN_LOCK_PATH`, optional
 * `CHECK_ERROR`, optional `HEAD_YARN_LOCK_PATH` (default `yarn.lock`), and the
 * GitHub-provided `GITHUB_OUTPUT` and `GITHUB_STEP_SUMMARY`.
 *
 * @param env - Process environment.
 * @returns Always 0.
 */
export function runPublishReport(env: Env = process.env): 0 {
  const baseRef = env.BASE_BRANCH_REF || 'unknown';
  try {
    if (env.CHECK_ERROR) {
      writeResult(
        env,
        'unknown',
        formatPublishReport({ baseRef, error: env.CHECK_ERROR }),
      );
      return 0;
    }
    if (!env.CHANGED_FILES_PATH || !env.BASE_YARN_LOCK_PATH) {
      throw new Error('CHANGED_FILES_PATH and BASE_YARN_LOCK_PATH are required.');
    }

    const changedFiles = readFileSync(env.CHANGED_FILES_PATH, 'utf8').split('\n');
    const baseLock = readFileSync(env.BASE_YARN_LOCK_PATH, 'utf8');
    const headLock = readFileSync(env.HEAD_YARN_LOCK_PATH || 'yarn.lock', 'utf8');

    const paths = findRollbackUnsafeChanges(changedFiles);
    const controllers = findControllerVersionChanges(baseLock, headLock);
    const unsafe = paths.length > 0 || controllers.length > 0;
    writeResult(
      env,
      unsafe ? 'true' : 'false',
      formatPublishReport({ baseRef, paths, controllers }),
    );
  } catch (error) {
    try {
      writeResult(
        env,
        'unknown',
        formatPublishReport({ baseRef, error: errorMessage(error) }),
      );
    } catch (writeError) {
      console.log(
        `::warning title=OTA rollback safety::${escapeAnnotation(
          `Could not check rollback safety: ${errorMessage(writeError)}`,
        )}`,
      );
    }
  }
  return 0;
}

/**
 * CLI entry: `node .github/scripts/ota-rollback-safety/rollback-unsafe-changes.ts publish-report`.
 *
 * @param argv - Process arguments.
 * @param env - Process environment.
 * @returns The process exit code.
 */
export function main(
  argv: readonly string[] = process.argv,
  env: Env = process.env,
): number {
  const command = argv[2];
  if (command === 'publish-report') {
    return runPublishReport(env);
  }
  console.error(`Unknown command: ${command ?? '(none)'}. Expected: publish-report.`);
  return 1;
}

if (
  process.env.JEST_WORKER_ID === undefined &&
  typeof process.argv[1] === 'string' &&
  process.argv[1].endsWith('rollback-unsafe-changes.ts')
) {
  process.exit(main());
}
