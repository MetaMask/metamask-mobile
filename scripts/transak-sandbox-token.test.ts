/**
 * @jest-environment node
 */

import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { TransakApiError } from '../tests/framework/transakSandboxToken';
import {
  EXIT,
  exitCodeForError,
  parseFlags,
  parseOtpFile,
  run,
  withEmailAlias,
} from './transak-sandbox-token';

const makeJwt = (payload: Record<string, unknown>): string =>
  [
    Buffer.from('{"alg":"HS256"}').toString('base64url'),
    Buffer.from(JSON.stringify(payload)).toString('base64url'),
    'signature',
  ].join('.');

describe('transak-sandbox-token CLI', () => {
  let dir: string;
  let stdout: jest.SpyInstance;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'transak-cli-'));
    stdout = jest.spyOn(process.stdout, 'write').mockImplementation(() => true);
  });

  afterEach(async () => {
    stdout.mockRestore();
    await rm(dir, { recursive: true, force: true });
  });

  const printed = (): string =>
    stdout.mock.calls.map((call) => String(call[0])).join('');

  it('parses the subcommand and flags', () => {
    expect(
      parseFlags(['refresh', '--in', 'a.json', '--out', 'b.json', '--json']),
    ).toEqual({
      command: 'refresh',
      flags: { in: 'a.json', out: 'b.json', json: true },
    });
  });

  it('adds a plus-address alias to the local part', () => {
    expect(withEmailAlias('qa@example.com', 'failed')).toBe(
      'qa+failed@example.com',
    );
    expect(() => withEmailAlias('example.com', 'failed')).toThrow(
      'Expected an email address with a local part',
    );
  });

  it('reads a 6-digit code from the OTP file', () => {
    expect(parseOtpFile('482913\n')).toBe('482913');
    expect(parseOtpFile('code: 907153')).toBe('907153');
    expect(parseOtpFile('1234567')).toBeUndefined();
    expect(parseOtpFile('')).toBeUndefined();
  });

  it('verify rejects an OTP file without a code', async () => {
    const otpFile = join(dir, 'otp.txt');
    const stateFile = join(dir, 'state.json');
    await writeFile(otpFile, 'no code here');
    await writeFile(
      stateFile,
      JSON.stringify({ email: 'qa@example.com', stateToken: 's' }),
    );

    await expect(
      run([
        'verify',
        '--otp-file',
        otpFile,
        '--state',
        stateFile,
        '--out',
        join(dir, 'out.json'),
      ]),
    ).rejects.toThrow(`No 6-digit OTP found in ${otpFile}`);
  });

  it('maps 401 to needs-remint and 403 to blocked', () => {
    expect(exitCodeForError(new TransakApiError('refresh', 401))).toBe(
      EXIT.needsRemint,
    );
    expect(exitCodeForError(new TransakApiError('login', 403))).toBe(
      EXIT.blocked,
    );
    expect(exitCodeForError(new Error('other'))).toBe(EXIT.error);
  });

  it('status prints days left without the token', async () => {
    // testSetup pins Date.now(); the CLI reads the clock via new Date().
    const nowSeconds = Math.floor(new Date().getTime() / 1000);
    const token = makeJwt({
      iat: nowSeconds,
      exp: nowSeconds + 20 * 24 * 60 * 60,
    });
    const file = join(dir, 'token.json');
    await writeFile(file, JSON.stringify({ accessToken: token }));

    const code = await run(['status', '--in', file]);

    expect(code).toBe(EXIT.ok);
    expect(printed()).toMatch(/days left 19\.9|days left 20/);
    expect(printed()).not.toContain(token);
  });

  it('status exits with needs-remint for an expired token', async () => {
    const token = makeJwt({ iat: 1_000, exp: 2_000 });
    const file = join(dir, 'token.json');
    await writeFile(file, token);

    expect(await run(['status', '--in', file])).toBe(EXIT.needsRemint);
    expect(printed()).toContain('EXPIRED');
  });

  it('refresh refuses an expired token without calling the API', async () => {
    const fetchSpy = jest.spyOn(global, 'fetch');
    const file = join(dir, 'token.json');
    await writeFile(file, makeJwt({ iat: 1_000, exp: 2_000 }));

    const code = await run([
      'refresh',
      '--in',
      file,
      '--out',
      join(dir, 'out.json'),
    ]);

    expect(code).toBe(EXIT.needsRemint);
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });

  it('rejects a missing required flag', async () => {
    await expect(run(['status'])).rejects.toThrow('Missing --in <value>');
  });
});
