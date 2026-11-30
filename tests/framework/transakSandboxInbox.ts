/* eslint-disable import-x/no-nodejs-modules */
import tls from 'node:tls';
import { readFile, stat } from 'node:fs/promises';
import { setTimeout as asyncSetTimeout } from 'node:timers/promises';
/* eslint-enable import-x/no-nodejs-modules */
import { createLogger, LogLevel } from './logger.ts';

const logger = createLogger({
  name: 'TransakSandboxInbox',
  level: LogLevel.INFO,
});

const DEFAULT_IMAP_HOST = 'imap.gmail.com';
const DEFAULT_IMAP_PORT = 993;
const DEFAULT_OTP_TIMEOUT_MS = 60_000;
const POLL_INTERVAL_MS = 3_000;
const COMMAND_TIMEOUT_MS = 20_000;
// INTERNALDATE has one-second precision and the mail server clock can drift
// from the test host, so accept messages that arrived slightly before `since`.
const CLOCK_SKEW_MS = 30_000;

export interface TransakSandboxInboxConfig {
  email: string;
  appPassword: string;
  host: string;
  port: number;
}

/**
 * Reads the sandbox inbox credentials from the environment. The `+failed`
 * alias Transak Staging uses to force a FAILED order lands in the same inbox.
 *
 * @returns The inbox config.
 * @throws When TRANSAK_SANDBOX_EMAIL is missing, or when
 * TRANSAK_SANDBOX_EMAIL_APP_PASSWORD is missing and TRANSAK_SANDBOX_OTP_FILE is unset.
 */
export function getTransakSandboxInboxConfig(): TransakSandboxInboxConfig {
  const email = process.env.TRANSAK_SANDBOX_EMAIL;
  const appPassword = process.env.TRANSAK_SANDBOX_EMAIL_APP_PASSWORD ?? '';
  if (!email || (!appPassword && !process.env.TRANSAK_SANDBOX_OTP_FILE)) {
    throw new Error(
      'TRANSAK_SANDBOX_EMAIL and TRANSAK_SANDBOX_EMAIL_APP_PASSWORD (or TRANSAK_SANDBOX_OTP_FILE) must be set to read the Transak Staging email OTP',
    );
  }
  return {
    email,
    appPassword,
    host: process.env.TRANSAK_SANDBOX_IMAP_HOST ?? DEFAULT_IMAP_HOST,
    port: Number(process.env.TRANSAK_SANDBOX_IMAP_PORT) || DEFAULT_IMAP_PORT,
  };
}

export function hasTransakSandboxInboxConfig(): boolean {
  return Boolean(
    process.env.TRANSAK_SANDBOX_EMAIL &&
      process.env.TRANSAK_SANDBOX_EMAIL_APP_PASSWORD,
  );
}

/**
 * Inserts a plus-alias before the `@`, e.g. `qa@x.com` + `failed` gives
 * `qa+failed@x.com`.
 *
 * @param email - Base mailbox address.
 * @param alias - Alias to insert.
 * @returns The aliased address.
 */
export function withEmailAlias(email: string, alias: string): string {
  const at = email.indexOf('@');
  if (at <= 0) {
    throw new Error('Expected an email address with a local part');
  }
  return `${email.slice(0, at)}+${alias}${email.slice(at)}`;
}

const decodeQuotedPrintable = (input: string): string =>
  input
    .replace(/[=]\r?\n/g, '')
    .replace(/[=]([0-9A-F]{2})/gi, (_, hex: string) =>
      String.fromCharCode(parseInt(hex, 16)),
    );

const decodeBase64Parts = (raw: string): string => {
  const sections = raw.split(/\r?\n\r?\n/);
  return sections
    .map((section) => {
      const compact = section.replace(/\s+/g, '');
      if (compact.length >= 16 && /^[A-Za-z0-9+/]+={0,2}$/.test(compact)) {
        return Buffer.from(compact, 'base64').toString('utf8');
      }
      return section;
    })
    .join('\n');
};

const toPlainText = (raw: string): string =>
  decodeQuotedPrintable(decodeBase64Parts(raw))
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/\s+/g, ' ');

/**
 * Pulls the 6-digit OTP out of a raw RFC 822 message. Prefers a code that
 * follows a "code" or "OTP" label, and ignores digits that are part of
 * colours, ids, or longer numbers.
 *
 * @param rawMessage - Full message source.
 * @returns The code, or undefined when none is found.
 */
export function extractOtpCode(rawMessage: string): string | undefined {
  const text = toPlainText(rawMessage);
  const labelled = text.match(
    /(?:code|otp|verification)[^0-9]{0,40}(?<![#\d])(\d{6})(?!\d)/i,
  );
  if (labelled) {
    return labelled[1];
  }
  return text.match(/(?<![#\d\w])(\d{6})(?![\d\w])/)?.[1];
}

/**
 * Minimal IMAP over TLS: enough for LOGIN, SELECT, UID SEARCH, and UID FETCH.
 * Avoids adding a mail client dependency for one test helper.
 */
class ImapSession {
  private socket: tls.TLSSocket | null = null;
  private buffer = Buffer.alloc(0);
  private tagCounter = 0;
  private waiter: (() => void) | null = null;
  private readonly config: TransakSandboxInboxConfig;

  constructor(config: TransakSandboxInboxConfig) {
    this.config = config;
  }

  async connect(): Promise<void> {
    await new Promise<void>((resolve, reject) => {
      const socket = tls.connect(
        {
          host: this.config.host,
          port: this.config.port,
          servername: this.config.host,
        },
        () => resolve(),
      );
      socket.once('error', reject);
      socket.on('data', (chunk: Buffer) => {
        this.buffer = Buffer.concat([this.buffer, chunk]);
        this.waiter?.();
      });
      this.socket = socket;
    });
    await this.readUntil((text) => /^\* (OK|PREAUTH)/m.test(text));
  }

  async command(command: string): Promise<string> {
    const tag = `hbs${++this.tagCounter}`;
    this.socket?.write(`${tag} ${command}\r\n`);
    const response = await this.readUntil((text) =>
      new RegExp(`^${tag} (OK|NO|BAD)`, 'm').test(text),
    );
    const status = response.match(new RegExp(`^${tag} (OK|NO|BAD)(.*)$`, 'm'));
    if (status?.[1] !== 'OK') {
      // Never echo the command: LOGIN carries the app password.
      throw new Error(
        `IMAP ${command.split(' ')[0]} failed: ${status?.[1]}${status?.[2] ?? ''}`,
      );
    }
    return response;
  }

  close(): void {
    try {
      this.socket?.write(`hbs${++this.tagCounter} LOGOUT\r\n`);
    } catch {
      /* socket already closed */
    }
    this.socket?.destroy();
    this.socket = null;
  }

  private async readUntil(done: (text: string) => boolean): Promise<string> {
    const deadline = Date.now() + COMMAND_TIMEOUT_MS;
    while (!done(this.buffer.toString('latin1'))) {
      if (Date.now() > deadline) {
        throw new Error('IMAP response timed out');
      }
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, 500);
        this.waiter = () => {
          clearTimeout(timer);
          resolve();
        };
      });
    }
    this.waiter = null;
    const text = this.buffer.toString('latin1');
    this.buffer = Buffer.alloc(0);
    return text;
  }
}

const quoteImap = (value: string): string =>
  `"${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;

const IMAP_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

const toImapDate = (date: Date): string =>
  `${date.getUTCDate()}-${IMAP_MONTHS[date.getUTCMonth()]}-${date.getUTCFullYear()}`;

const parseFetchedMessage = (
  response: string,
): { internalDate?: Date; raw?: string } => {
  const internalDate = response.match(/INTERNALDATE "([^"]+)"/)?.[1];
  const literal = response.match(/BODY\[\] \{(\d+)\}\r\n/);
  let raw: string | undefined;
  if (literal?.index !== undefined) {
    const start = literal.index + literal[0].length;
    raw = response.slice(start, start + Number(literal[1]));
  }
  return {
    internalDate: internalDate ? new Date(internalDate) : undefined,
    raw,
  };
};

async function findLatestOtp(
  config: TransakSandboxInboxConfig,
  recipient: string,
  since: Date,
): Promise<string | undefined> {
  const session = new ImapSession(config);
  try {
    await session.connect();
    await session.command(
      `LOGIN ${quoteImap(config.email)} ${quoteImap(config.appPassword)}`,
    );
    await session.command('SELECT INBOX');
    const searchDay = new Date(since.getTime() - 24 * 60 * 60 * 1000);
    const search = await session.command(
      `UID SEARCH SINCE ${toImapDate(searchDay)} TO ${quoteImap(recipient)}`,
    );
    const uids = (search.match(/^\* SEARCH([\d ]*)$/m)?.[1] ?? '')
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .map(Number)
      .sort((a, b) => b - a);

    for (const uid of uids) {
      const fetched = parseFetchedMessage(
        await session.command(`UID FETCH ${uid} (INTERNALDATE BODY.PEEK[])`),
      );
      if (
        fetched.internalDate &&
        fetched.internalDate.getTime() < since.getTime() - CLOCK_SKEW_MS
      ) {
        // UIDs are newest first, so everything after this is older too.
        return undefined;
      }
      const code = fetched.raw ? extractOtpCode(fetched.raw) : undefined;
      if (code) {
        return code;
      }
    }
    return undefined;
  } finally {
    session.close();
  }
}

/**
 * Local runs without an IMAP app password: someone reads the OTP from the
 * inbox and writes it to `TRANSAK_SANDBOX_OTP_FILE`. Only a file written at
 * or after `since` counts, so a stale code from an earlier run is ignored.
 *
 * @param path - File the code is written to.
 * @param since - Earliest accepted modification time.
 * @param timeoutMs - Give up after this long.
 * @returns The OTP code.
 */
async function waitForOtpFile(
  path: string,
  since: Date,
  timeoutMs: number,
): Promise<string> {
  logger.info(`Waiting for the Transak OTP in ${path}`);
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const stats = await stat(path);
      if (stats.mtimeMs >= since.getTime() - CLOCK_SKEW_MS) {
        const code = (await readFile(path, 'utf8')).match(/\b\d{6}\b/)?.[0];
        if (code) {
          logger.info('Received Transak sandbox OTP from file');
          return code;
        }
      }
    } catch {
      // Not written yet.
    }
    await asyncSetTimeout(POLL_INTERVAL_MS, null, { ref: false });
  }
  throw new Error(`No Transak OTP in ${path} within ${timeoutMs}ms`);
}

/**
 * Polls the sandbox inbox for the newest 6-digit Transak OTP sent to
 * `recipient` at or after `since`.
 *
 * @param options - Poll options.
 * @param options.recipient - Address the OTP was requested for (may be a `+alias`).
 * @param options.since - Only accept mail received at or after this time.
 * @param options.timeoutMs - Give up after this long. Defaults to 60s.
 * @returns The OTP code.
 */
export async function waitForTransakOtp({
  recipient,
  since,
  timeoutMs = DEFAULT_OTP_TIMEOUT_MS,
}: {
  recipient: string;
  since: Date;
  timeoutMs?: number;
}): Promise<string> {
  const otpFile = process.env.TRANSAK_SANDBOX_OTP_FILE;
  if (otpFile) {
    return waitForOtpFile(otpFile, since, timeoutMs);
  }
  const config = getTransakSandboxInboxConfig();
  const deadline = Date.now() + timeoutMs;
  let lastError: unknown;

  while (Date.now() < deadline) {
    try {
      const code = await findLatestOtp(config, recipient, since);
      if (code) {
        logger.info('Received Transak sandbox OTP email');
        return code;
      }
    } catch (error) {
      lastError = error;
      logger.warn(`IMAP poll failed: ${(error as Error).message}`);
    }
    await asyncSetTimeout(POLL_INTERVAL_MS, null, { ref: false });
  }

  throw new Error(
    `No Transak OTP email for the sandbox inbox within ${timeoutMs}ms${
      lastError ? ` (last error: ${(lastError as Error).message})` : ''
    }`,
  );
}
