#!/usr/bin/env tsx
/**
 * Mints, refreshes and inspects the Transak Staging user access token used by
 * the Headless Buy sandbox E2E (TRANSAK_SANDBOX_ACCESS_TOKEN_FILE). Prints
 * status only; tokens, OTPs and API keys are never printed.
 *
 * Usage (login and refresh only work from a Transak-whitelisted IP):
 * yarn tsx scripts/transak-sandbox-token.ts request-otp --state <path> [--email <addr>] [--alias <alias>]
 * yarn tsx scripts/transak-sandbox-token.ts verify --otp-file <path> --state <path> --out <path>
 * yarn tsx scripts/transak-sandbox-token.ts refresh --in <path> --out <path>
 * yarn tsx scripts/transak-sandbox-token.ts status --in <path> [--json]
 *
 * Env: TRANSAK_SANDBOX_API_KEY (else the exp client-config flags),
 * TRANSAK_SANDBOX_EMAIL (request-otp default), TRANSAK_SANDBOX_USER_IP
 * (x-user-ip; else looked up from api.ipify.org).
 *
 * Exit codes: 0 ok, 1 error, 2 token rejected (re-mint), 3 blocked (HTTP 403).
 */

import { readFile } from 'node:fs/promises';
import {
  TransakApiError,
  createTransakSandboxClient,
  fetchTransakStagingApiKey,
  getTransakSandboxTokenStatus,
  parseTransakSandboxToken,
  writeSecretJsonFile,
  writeTransakSandboxTokenFile,
} from '../tests/framework/transakSandboxToken';

export const EXIT = { ok: 0, error: 1, needsRemint: 2, blocked: 3 } as const;

interface OtpState {
  email: string;
  stateToken: string;
  requestedAt: string;
}

/**
 * @param email - Base address.
 * @param alias - Plus-address tag, e.g. `failed`.
 * @returns The address with `+alias` in the local part.
 */
export function withEmailAlias(email: string, alias: string): string {
  const at = email.indexOf('@');
  if (at <= 0) {
    throw new Error('Expected an email address with a local part');
  }
  return `${email.slice(0, at)}+${alias}${email.slice(at)}`;
}

/**
 * Reads the code a person copied from the Transak email into --otp-file.
 *
 * @param text - File contents.
 * @returns The 6-digit code, or undefined when the file has none.
 */
export function parseOtpFile(text: string): string | undefined {
  return text.match(/(?<!\d)(\d{6})(?!\d)/)?.[1];
}

export function parseFlags(argv: string[]): {
  command?: string;
  flags: Record<string, string | true>;
} {
  const [command, ...rest] = argv;
  const flags: Record<string, string | true> = {};
  for (let i = 0; i < rest.length; i++) {
    const arg = rest[i];
    if (!arg.startsWith('--')) {
      continue;
    }
    const next = rest[i + 1];
    if (next !== undefined && !next.startsWith('--')) {
      flags[arg.slice(2)] = next;
      i++;
    } else {
      flags[arg.slice(2)] = true;
    }
  }
  return { command, flags };
}

function requireFlag(flags: Record<string, string | true>, name: string) {
  const value = flags[name];
  if (typeof value !== 'string' || !value) {
    throw new Error(`Missing --${name} <value>`);
  }
  return value;
}

async function resolveUserIp(): Promise<string | undefined> {
  if (process.env.TRANSAK_SANDBOX_USER_IP) {
    return process.env.TRANSAK_SANDBOX_USER_IP;
  }
  try {
    const response = await fetch('https://api.ipify.org');
    return response.ok ? (await response.text()).trim() : undefined;
  } catch {
    return undefined;
  }
}

async function createClient() {
  return createTransakSandboxClient({
    apiKey: await fetchTransakStagingApiKey(),
    userIp: await resolveUserIp(),
  });
}

const out = (line: string) => process.stdout.write(`${line}\n`);

function formatStatus(
  status: ReturnType<typeof getTransakSandboxTokenStatus>,
): string {
  if (status.source === 'unknown') {
    return 'expiry: unknown';
  }
  const parts = [
    `expires ${status.expiresAt}`,
    `days left ${status.daysLeft}`,
    status.expired ? 'EXPIRED' : 'valid',
  ];
  if (status.remainingRefreshes !== undefined) {
    parts.push(`refreshes left ${status.remainingRefreshes}`);
  }
  return parts.join(', ');
}

export async function run(argv: string[]): Promise<number> {
  const { command, flags } = parseFlags(argv);

  switch (command) {
    case 'request-otp': {
      const statePath = requireFlag(flags, 'state');
      const baseEmail =
        typeof flags.email === 'string'
          ? flags.email
          : process.env.TRANSAK_SANDBOX_EMAIL;
      if (!baseEmail) {
        throw new Error('Pass --email or set TRANSAK_SANDBOX_EMAIL');
      }
      const email =
        typeof flags.alias === 'string'
          ? withEmailAlias(baseEmail, flags.alias)
          : baseEmail;
      const client = await createClient();
      const { stateToken } = await client.requestOtp(email);
      const state: OtpState = {
        email,
        stateToken,
        requestedAt: new Date().toISOString(),
      };
      await writeSecretJsonFile(statePath, state);
      out(`request-otp: ok, OTP email sent, state written to ${statePath}`);
      return EXIT.ok;
    }

    case 'verify': {
      const otpPath = requireFlag(flags, 'otp-file');
      const statePath = requireFlag(flags, 'state');
      const outPath = requireFlag(flags, 'out');
      const state = JSON.parse(await readFile(statePath, 'utf8')) as OtpState;
      const otp = parseOtpFile(await readFile(otpPath, 'utf8'));
      if (!otp) {
        throw new Error(`No 6-digit OTP found in ${otpPath}`);
      }
      const client = await createClient();
      const token = await client.verifyOtp(state.email, otp, state.stateToken);
      await writeTransakSandboxTokenFile(outPath, token);
      out(
        `verify: ok, token written to ${outPath} (0600); ${formatStatus(getTransakSandboxTokenStatus(token))}`,
      );
      return EXIT.ok;
    }

    case 'refresh': {
      const inPath = requireFlag(flags, 'in');
      const outPath = requireFlag(flags, 'out');
      const current = parseTransakSandboxToken(await readFile(inPath, 'utf8'));
      if (getTransakSandboxTokenStatus(current).expired) {
        out('refresh: token already expired; re-mint with request-otp');
        return EXIT.needsRemint;
      }
      const client = await createClient();
      const refreshed = await client.refresh(current.accessToken);
      await writeTransakSandboxTokenFile(outPath, refreshed);
      out(
        `refresh: ok, token written to ${outPath} (0600); ${formatStatus(getTransakSandboxTokenStatus(refreshed))}`,
      );
      return EXIT.ok;
    }

    case 'status': {
      const inPath = requireFlag(flags, 'in');
      const token = parseTransakSandboxToken(await readFile(inPath, 'utf8'));
      const status = getTransakSandboxTokenStatus(token);
      out(flags.json ? JSON.stringify(status) : `status: ${formatStatus(status)}`);
      return status.expired ? EXIT.needsRemint : EXIT.ok;
    }

    default:
      out(
        'Usage: transak-sandbox-token.ts <request-otp|verify|refresh|status> [flags]',
      );
      return EXIT.error;
  }
}

export function exitCodeForError(error: unknown): number {
  if (error instanceof TransakApiError) {
    if (error.status === 401) return EXIT.needsRemint;
    if (error.status === 403) return EXIT.blocked;
  }
  return EXIT.error;
}

if (require.main === module) {
  run(process.argv.slice(2))
    .then((code) => process.exit(code))
    .catch((error: unknown) => {
      process.stderr.write(
        `${error instanceof Error ? error.message : 'Unknown error'}\n`,
      );
      process.exit(exitCodeForError(error));
    });
}
