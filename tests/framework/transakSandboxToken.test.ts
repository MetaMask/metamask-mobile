/**
 * @jest-environment node
 */

/* eslint-disable import-x/no-nodejs-modules */
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
/* eslint-enable import-x/no-nodejs-modules */
import {
  DEFAULT_TOKEN_TTL_SECONDS,
  TransakApiError,
  createTransakSandboxClient,
  decodeJwtClaims,
  fetchTransakStagingApiKey,
  getTransakSandboxTokenStatus,
  hasTransakSandboxAccessToken,
  parseTransakSandboxToken,
  resolveTransakSandboxAccessToken,
  writeTransakSandboxTokenFile,
} from './transakSandboxToken';

const IAT = 1_790_000_000;
const EXP = IAT + 30 * 24 * 60 * 60;

const makeJwt = (payload: Record<string, unknown>): string =>
  [
    Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString(
      'base64url',
    ),
    Buffer.from(JSON.stringify(payload)).toString('base64url'),
    'signature',
  ].join('.');

const JWT = makeJwt({ sub: 'sandbox', iat: IAT, exp: EXP });
const API_KEY = 'test-staging-api-key';

const jsonResponse = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });

describe('transakSandboxToken', () => {
  describe('decodeJwtClaims', () => {
    it('returns exp and iat from a JWT', () => {
      expect(decodeJwtClaims(JWT)).toEqual({ iat: IAT, exp: EXP });
    });

    it('returns undefined for a non-JWT', () => {
      expect(decodeJwtClaims('opaque-token')).toBeUndefined();
      expect(decodeJwtClaims('a.!!!.c')).toBeUndefined();
    });
  });

  describe('parseTransakSandboxToken', () => {
    it('derives created and ttl from a bare JWT', () => {
      expect(parseTransakSandboxToken(JWT)).toEqual({
        accessToken: JWT,
        ttl: EXP - IAT,
        created: new Date(IAT * 1000).toISOString(),
      });
    });

    it('uses the 30 day default for an opaque token', () => {
      const now = new Date('2026-11-25T00:00:00.000Z');

      expect(parseTransakSandboxToken('opaque-token', now)).toEqual({
        accessToken: 'opaque-token',
        ttl: DEFAULT_TOKEN_TTL_SECONDS,
        created: now.toISOString(),
      });
    });

    it('reads a verify response envelope', () => {
      const token = parseTransakSandboxToken(
        JSON.stringify({
          data: {
            accessToken: 'opaque-token',
            ttl: 1000,
            created: '2026-11-01T00:00:00.000Z',
          },
        }),
      );

      expect(token).toEqual({
        accessToken: 'opaque-token',
        ttl: 1000,
        created: '2026-11-01T00:00:00.000Z',
      });
    });

    it('keeps remainingRefreshes when present', () => {
      expect(
        parseTransakSandboxToken(
          JSON.stringify({ accessToken: JWT, remainingRefreshes: 3 }),
        ).remainingRefreshes,
      ).toBe(3);
    });

    it.each([
      ['empty text', '  '],
      ['invalid JSON', '{not json'],
      ['JSON without accessToken', '{"ttl": 1}'],
    ])('throws on %s without echoing the input', (_label, raw) => {
      expect(() => parseTransakSandboxToken(raw)).toThrow(
        /Transak sandbox token/,
      );
    });
  });

  describe('resolveTransakSandboxAccessToken', () => {
    let dir: string;

    beforeEach(async () => {
      dir = await mkdtemp(join(tmpdir(), 'transak-token-'));
    });

    afterEach(async () => {
      await rm(dir, { recursive: true, force: true });
    });

    it('returns undefined when no variable is set', async () => {
      expect(await resolveTransakSandboxAccessToken({})).toBeUndefined();
      expect(hasTransakSandboxAccessToken({})).toBe(false);
    });

    it('prefers the inline variable', async () => {
      const env = { TRANSAK_SANDBOX_ACCESS_TOKEN: JWT };

      expect((await resolveTransakSandboxAccessToken(env))?.accessToken).toBe(
        JWT,
      );
      expect(hasTransakSandboxAccessToken(env)).toBe(true);
    });

    it('reads the token file for the failed-user prefix', async () => {
      const file = join(dir, 'failed.json');
      await writeFile(file, JSON.stringify({ accessToken: JWT }));
      const env = { TRANSAK_SANDBOX_FAILED_ACCESS_TOKEN_FILE: file };

      expect(
        (await resolveTransakSandboxAccessToken(env, 'TRANSAK_SANDBOX_FAILED'))
          ?.accessToken,
      ).toBe(JWT);
      expect(await resolveTransakSandboxAccessToken(env)).toBeUndefined();
    });
  });

  describe('getTransakSandboxTokenStatus', () => {
    it('reports days left from the JWT exp claim', () => {
      const now = new Date((EXP - 10 * 24 * 60 * 60) * 1000);

      expect(getTransakSandboxTokenStatus({ accessToken: JWT }, now)).toEqual({
        source: 'jwt',
        expiresAt: new Date(EXP * 1000).toISOString(),
        daysLeft: 10,
        expired: false,
      });
    });

    it('falls back to created plus ttl', () => {
      const status = getTransakSandboxTokenStatus(
        {
          accessToken: 'opaque',
          created: '2026-11-01T00:00:00.000Z',
          ttl: 24 * 60 * 60,
          remainingRefreshes: 2,
        },
        new Date('2026-11-03T00:00:00.000Z'),
      );

      expect(status).toMatchObject({
        source: 'ttl',
        expired: true,
        remainingRefreshes: 2,
      });
    });

    it('reports unknown without claims or ttl', () => {
      expect(getTransakSandboxTokenStatus({ accessToken: 'opaque' })).toEqual({
        source: 'unknown',
      });
    });
  });

  describe('writeTransakSandboxTokenFile', () => {
    it('writes the token with 0600 permissions', async () => {
      const dir = await mkdtemp(join(tmpdir(), 'transak-token-'));
      const file = join(dir, 'token.json');
      await writeFile(file, '{}', { mode: 0o644 });

      await writeTransakSandboxTokenFile(file, parseTransakSandboxToken(JWT));

      expect((await stat(file)).mode & 0o777).toBe(0o600);
      expect(JSON.parse(await readFile(file, 'utf8')).accessToken).toBe(JWT);
      await rm(dir, { recursive: true, force: true });
    });
  });

  describe('fetchTransakStagingApiKey', () => {
    it('uses TRANSAK_SANDBOX_API_KEY without fetching', async () => {
      const fetchFn = jest.fn();

      expect(
        await fetchTransakStagingApiKey(
          { TRANSAK_SANDBOX_API_KEY: API_KEY },
          fetchFn,
        ),
      ).toBe(API_KEY);
      expect(fetchFn).not.toHaveBeenCalled();
    });

    it('reads depositConfig.providerApiKey from the exp flags', async () => {
      const fetchFn = jest
        .fn()
        .mockResolvedValue(
          jsonResponse(200, [
            { other: true },
            { depositConfig: { providerApiKey: API_KEY } },
          ]),
        );

      expect(await fetchTransakStagingApiKey({}, fetchFn)).toBe(API_KEY);
    });

    it('throws when the flags have no key', async () => {
      const fetchFn = jest.fn().mockResolvedValue(jsonResponse(200, []));

      await expect(fetchTransakStagingApiKey({}, fetchFn)).rejects.toThrow(
        'exp client-config flags have no depositConfig key',
      );
    });
  });

  describe('createTransakSandboxClient', () => {
    it('requestOtp posts the email and API key to login', async () => {
      const fetchFn = jest.fn().mockResolvedValue(
        jsonResponse(200, {
          data: {
            stateToken: 'state',
            isTncAccepted: true,
            email: 'qa@example.com',
            expiresIn: 600,
          },
        }),
      );
      const client = createTransakSandboxClient({ apiKey: API_KEY, fetchFn });

      const result = await client.requestOtp('qa@example.com');

      expect(result).toEqual({
        stateToken: 'state',
        isTncAccepted: true,
        expiresIn: 600,
      });
      const [url, init] = fetchFn.mock.calls[0];
      expect(url).toBe('https://api-gateway-stg.transak.com/api/v2/auth/login');
      expect(init.method).toBe('POST');
      expect(JSON.parse(init.body)).toEqual({
        email: 'qa@example.com',
        apiKey: API_KEY,
      });
    });

    it('verifyOtp returns the token record', async () => {
      const fetchFn = jest.fn().mockResolvedValue(
        jsonResponse(200, {
          data: {
            accessToken: JWT,
            ttl: 2592000,
            created: '2026-11-01T00:00:00.000Z',
          },
        }),
      );
      const client = createTransakSandboxClient({ apiKey: API_KEY, fetchFn });

      const token = await client.verifyOtp('qa@example.com', '123456', 'state');

      expect(token).toEqual({
        accessToken: JWT,
        ttl: 2592000,
        created: '2026-11-01T00:00:00.000Z',
      });
      expect(JSON.parse(fetchFn.mock.calls[0][1].body)).toEqual({
        email: 'qa@example.com',
        otp: '123456',
        stateToken: 'state',
        apiKey: API_KEY,
      });
    });

    it('refresh sends the token, API key and user IP headers', async () => {
      const refreshed = makeJwt({ iat: IAT + 100, exp: EXP + 100 });
      const fetchFn = jest
        .fn()
        .mockResolvedValue(
          jsonResponse(200, { data: { accessToken: refreshed } }),
        );
      const client = createTransakSandboxClient({
        apiKey: API_KEY,
        fetchFn,
        userIp: '203.0.113.7',
      });

      const token = await client.refresh(JWT);

      const [url, init] = fetchFn.mock.calls[0];
      expect(url).toBe(
        'https://api-gateway-stg.transak.com/api/v2/auth/refresh',
      );
      expect(init).toMatchObject({
        method: 'GET',
        headers: {
          authorization: JWT,
          'x-api-key': API_KEY,
          'x-user-ip': '203.0.113.7',
        },
      });
      expect(token.accessToken).toBe(refreshed);
      expect(token.ttl).toBe(EXP - IAT);
    });

    it('throws TransakApiError with status and API message, not the token', async () => {
      const fetchFn = jest.fn().mockResolvedValue(
        jsonResponse(401, {
          error: { statusCode: 401, message: 'Invalid token' },
        }),
      );
      const client = createTransakSandboxClient({ apiKey: API_KEY, fetchFn });

      const error = await client.refresh(JWT).catch((e: unknown) => e);

      expect(error).toBeInstanceOf(TransakApiError);
      expect((error as TransakApiError).status).toBe(401);
      expect((error as Error).message).toBe(
        'Transak refresh failed with HTTP 401: Invalid token',
      );
      expect((error as Error).message).not.toContain(JWT);
    });

    it('handles a non-JSON error body such as a Cloudflare page', async () => {
      const fetchFn = jest
        .fn()
        .mockResolvedValue(
          new Response('<html>blocked</html>', { status: 403 }),
        );
      const client = createTransakSandboxClient({ apiKey: API_KEY, fetchFn });

      await expect(client.requestOtp('qa@example.com')).rejects.toMatchObject({
        status: 403,
        message: 'Transak login failed with HTTP 403',
      });
    });
  });
});
