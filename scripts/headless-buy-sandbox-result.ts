#!/usr/bin/env tsx
/**
 * Writes the machine-readable result of a Headless Buy sandbox run.
 * Called by scripts/headless-buy-sandbox-run.sh; prints only the status.
 *
 * Usage:
 * yarn tsx scripts/headless-buy-sandbox-result.ts --out <result.json> [--report <playwright.json>] [--log <run.log>] [--reason <text>]
 */

import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import {
  buildSandboxRunResult,
  redactSecrets,
  type PlaywrightJsonReport,
} from '../tests/framework/transakSandboxStatus';

async function readIfExists(path: string | undefined): Promise<string> {
  return path && existsSync(path) ? readFile(path, 'utf8') : '';
}

export async function main(argv: string[]): Promise<void> {
  const flags: Record<string, string> = {};
  for (let i = 0; i < argv.length; i += 2) {
    if (argv[i]?.startsWith('--') && argv[i + 1] !== undefined) {
      flags[argv[i].slice(2)] = argv[i + 1];
    }
  }
  if (!flags.out) {
    throw new Error('Missing --out <path>');
  }

  const reportText = await readIfExists(flags.report);
  let report: PlaywrightJsonReport | undefined;
  try {
    report = reportText
      ? (JSON.parse(reportText) as PlaywrightJsonReport)
      : undefined;
  } catch {
    report = undefined;
  }

  const result = buildSandboxRunResult(report, {
    runLog: await readIfExists(flags.log),
  });
  if (flags.reason) {
    result.reason = redactSecrets(flags.reason);
  }

  await mkdir(dirname(flags.out), { recursive: true });
  await writeFile(flags.out, `${JSON.stringify(result, null, 2)}\n`, 'utf8');
  process.stdout.write(`${result.status}\n`);
}

if (require.main === module) {
  main(process.argv.slice(2)).catch((error: unknown) => {
    process.stderr.write(
      `${error instanceof Error ? error.message : 'Unknown error'}\n`,
    );
    process.exit(1);
  });
}
