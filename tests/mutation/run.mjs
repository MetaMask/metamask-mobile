#!/usr/bin/env node
/**
 * Wrapper for StrykerJS mutation testing runs (see docs/testing/mutation-testing.md).
 *
 * Stryker's CLI cannot receive custom flags, so the mutation scope is passed
 * through the `STRYKER_SCOPE` environment variable. This wrapper resolves and
 * validates the scope before Stryker starts:
 *
 *   yarn test:mutation --scope earn-input-view
 *   yarn test:mutation --list
 *   yarn test:mutation --check --scope earn-input-view
 *
 * Any other arguments are forwarded to the `stryker run` CLI (for example
 * `--dryRunOnly` to verify the test setup without doing a full run).
 */

import { spawn } from 'node:child_process';
import { existsSync, globSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { mutationScopes, resolveMutationScope } from './scopes.mjs';

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../..',
);
const requireFromRepoRoot = createRequire(path.join(repoRoot, 'package.json'));

function parseArgs(argv) {
  const parsed = { forwarded: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--scope') {
      parsed.scope = argv[i + 1];
      i += 1;
    } else if (arg.startsWith('--scope=')) {
      parsed.scope = arg.slice('--scope='.length);
    } else if (arg === '--list') {
      parsed.list = true;
    } else if (arg === '--check') {
      parsed.check = true;
    } else {
      parsed.forwarded.push(arg);
    }
  }
  return parsed;
}

function listScopes() {
  console.log('Available mutation scopes:\n');
  for (const [id, scope] of Object.entries(mutationScopes)) {
    console.log(`  ${id}`);
    console.log(`    layer: ${scope.layer}`);
    console.log(`    ${scope.description}`);
    for (const pattern of scope.mutate) {
      console.log(`    mutates: ${pattern}`);
    }
    console.log('');
  }
}

function filesForMutatePatterns(patterns) {
  return patterns.map((pattern) => {
    if (pattern.includes('*')) {
      return { pattern, files: globSync(pattern, { cwd: repoRoot }) };
    }
    return {
      pattern,
      files: existsSync(path.join(repoRoot, pattern)) ? [pattern] : [],
    };
  });
}

/**
 * Config-load sanity check: resolves the scope, loads the Stryker config and
 * the referenced Jest config, and verifies the mutate patterns match files.
 * No tests run in this mode.
 */
async function checkScope(scopeId) {
  process.env.STRYKER_SCOPE = scopeId;
  await import(path.join(repoRoot, 'stryker.conf.mjs'));

  const scope = resolveMutationScope(scopeId);
  requireFromRepoRoot(path.join(repoRoot, scope.jestConfigFile));

  const matches = filesForMutatePatterns(scope.mutate);
  const missing = matches.filter(({ files }) => files.length === 0);

  console.log(`Scope "${scope.id}" (${scope.layer}) resolved successfully.`);
  console.log(`  Jest config: ${scope.jestConfigFile}`);
  console.log(`  Concurrency: ${scope.concurrency}`);
  console.log(`  Mutate patterns:`);
  for (const { pattern, files } of matches) {
    console.log(`    ${pattern} -> ${files.length} file(s)`);
    for (const file of files) {
      console.log(`      ${file}`);
    }
  }
  console.log(`  JSON report:      reports/mutation/${scope.id}.json`);
  console.log(`  HTML report:      reports/mutation/${scope.id}.html`);
  console.log(
    `  Incremental file: reports/mutation/${scope.id}.incremental.json`,
  );

  if (missing.length > 0) {
    console.error(
      `\nError: mutate patterns matched no files: ${missing
        .map(({ pattern }) => pattern)
        .join(', ')}`,
    );
    process.exitCode = 1;
  }
}

function runStryker(scopeId, forwardedArgs) {
  const strykerBin = path.join(
    repoRoot,
    'node_modules',
    '@stryker-mutator',
    'core',
    'bin',
    'stryker.js',
  );
  if (!existsSync(strykerBin)) {
    console.error(
      'Stryker is not installed. Run `yarn install` to add the @stryker-mutator packages.',
    );
    process.exitCode = 1;
    return;
  }
  const child = spawn(process.execPath, [strykerBin, 'run', ...forwardedArgs], {
    cwd: repoRoot,
    env: { ...process.env, STRYKER_SCOPE: scopeId },
    stdio: 'inherit',
  });
  child.on('exit', (code) => {
    process.exitCode = code ?? 1;
  });
}

async function main() {
  const { scope, list, check, forwarded } = parseArgs(process.argv.slice(2));

  if (list) {
    listScopes();
    return;
  }

  const scopeId = scope ?? process.env.STRYKER_SCOPE;
  if (!scopeId) {
    console.error(
      'No mutation scope selected. Pass one explicitly, e.g.:\n\n' +
        '  yarn test:mutation --scope earn-input-view\n\n' +
        `Available scopes: ${Object.keys(mutationScopes).join(', ')}`,
    );
    process.exitCode = 1;
    return;
  }

  // Resolve before doing anything else so an unknown scope fails fast with
  // the available options in the message.
  try {
    resolveMutationScope(scopeId);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
    return;
  }

  if (check) {
    await checkScope(scopeId);
    return;
  }

  runStryker(scopeId, forwarded);
}

await main();
