// eslint-disable-next-line import-x/no-nodejs-modules
import { chmod, readFile, writeFile } from 'node:fs/promises';

/**
 * Transak Staging user access token helpers for the Headless Buy sandbox E2E.
 * Covers the OTP login, token refresh, and the token file the E2E run reads
 * through `TRANSAK_SANDBOX_ACCESS_TOKEN` or `TRANSAK_SANDBOX_ACCESS_TOKEN_FILE`.
 *
 * Nothing here logs or returns a token in an error message.
 */

export const TRANSAK_STAGING_GATEWAY = 'https://api-gateway-stg.transak.com';

const EXP_CLIENT_CONFIG_FLAGS_URL =
  'https://client-config.api.cx.metamask.io/v1/flags?client=mobile&distribution=main&environment=exp';

/** Transak user tokens last 30 days when the API omits a TTL. */
export const DEFAULT_TOKEN_TTL_SECONDS = 30 * 24 * 60 * 60;

const SECONDS_PER_DAY = 24 * 60 * 60;

type EnvSource = Record<string, string | undefined>;

/** Token file shape. `created` is ISO 8601, `ttl` is seconds. */
export interface TransakSandboxToken {
  accessToken: string;
  ttl: number;
  created: string;
  /** Present only if the refresh API ever reports it. */
  remainingRefreshes?: number;
}

export interface TransakSandboxTokenStatus {
  /** `jwt`: from the token's `exp` claim; `ttl`: from created + ttl. */
  source: 'jwt' | 'ttl' | 'unknown';
  expiresAt?: string;
  daysLeft?: number;
  expired?: boolean;
  remainingRefreshes?: number;
}

export class TransakApiError extends Error {
  readonly status: number;

  constructor(operation: string, status: number, detail?: string) {
    super(
      `Transak ${operation} failed with HTTP ${status}${detail ? `: ${detail}` : ''}`,
    );
    this.name = 'TransakApiError';
    this.status = status;
  }
}

interface JwtClaims {
  exp?: number;
  iat?: number;
}

/**
 * Reads `exp` and `iat` from a JWT payload without verifying the signature.
 *
 * @param token - Candidate JWT.
 * @returns The numeric claims, or undefined when the token is not a JWT.
 */
export function decodeJwtClaims(token: string): JwtClaims | undefined {
  const parts = token.split('.');
  if (parts.length !== 3) {
    return undefined;
  }
  try {
    const payload = JSON.parse(
      Buffer.from(parts[1], 'base64url').toString('utf8'),
    ) as Record<string, unknown>;
    const claims: JwtClaims = {};
    if (typeof payload.exp === 'number') {
      claims.exp = payload.exp;
    }
    if (typeof payload.iat === 'number') {
      claims.iat = payload.iat;
    }
    return claims;
  } catch {
    return undefined;
  }
}

/**
 * Builds a token record from a bare access token, deriving created and TTL
 * from the JWT claims when present.
 *
 * @param accessToken - The access token string.
 * @param now - Clock for tokens without claims.
 * @returns The token record.
 */
export function tokenFromAccessToken(
  accessToken: string,
  now = new Date(),
): TransakSandboxToken {
  const claims = decodeJwtClaims(accessToken);
  if (claims?.exp && claims.iat && claims.exp > claims.iat) {
    return {
      accessToken,
      ttl: claims.exp - claims.iat,
      created: new Date(claims.iat * 1000).toISOString(),
    };
  }
  return {
    accessToken,
    ttl: DEFAULT_TOKEN_TTL_SECONDS,
    created: now.toISOString(),
  };
}

/**
 * Accepts a token file (JSON), a Transak verify response (`{ data: {...} }`),
 * or a bare access token.
 *
 * @param raw - Token text.
 * @param now - Clock for tokens without a creation time.
 * @returns The token record.
 */
export function parseTransakSandboxToken(
  raw: string,
  now = new Date(),
): TransakSandboxToken {
  const text = raw.trim();
  if (!text) {
    throw new Error('Transak sandbox token is empty');
  }
  if (!text.startsWith('{')) {
    return tokenFromAccessToken(text, now);
  }
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(text) as Record<string, unknown>;
  } catch {
    throw new Error('Transak sandbox token JSON is not valid JSON');
  }
  const record = (
    parsed.data && typeof parsed.data === 'object' ? parsed.data : parsed
  ) as Record<string, unknown>;
  if (typeof record.accessToken !== 'string' || !record.accessToken) {
    throw new Error('Transak sandbox token JSON has no accessToken');
  }
  const derived = tokenFromAccessToken(record.accessToken, now);
  const created =
    typeof record.created === 'string' || typeof record.created === 'number'
      ? new Date(record.created)
      : undefined;
  return {
    accessToken: record.accessToken,
    ttl:
      typeof record.ttl === 'number' && record.ttl > 0
        ? record.ttl
        : derived.ttl,
    created:
      created && !Number.isNaN(created.getTime())
        ? created.toISOString()
        : derived.created,
    ...(typeof record.remainingRefreshes === 'number'
      ? { remainingRefreshes: record.remainingRefreshes }
      : {}),
  };
}

/** Env prefix for the main sandbox user and for its `+failed` alias user. */
export type TransakSandboxTokenPrefix =
  | 'TRANSAK_SANDBOX'
  | 'TRANSAK_SANDBOX_FAILED';

/**
 * Token for the E2E run, from `<prefix>_ACCESS_TOKEN` (bare token or JSON) or
 * the file at `<prefix>_ACCESS_TOKEN_FILE`.
 *
 * @param env - Environment to read.
 * @param prefix - Which sandbox user's variables to read.
 * @returns The token, or undefined when neither variable is set.
 */
export async function resolveTransakSandboxAccessToken(
  env: EnvSource = process.env,
  prefix: TransakSandboxTokenPrefix = 'TRANSAK_SANDBOX',
): Promise<TransakSandboxToken | undefined> {
  const inline = env[`${prefix}_ACCESS_TOKEN`]?.trim();
  if (inline) {
    return parseTransakSandboxToken(inline);
  }
  const file = env[`${prefix}_ACCESS_TOKEN_FILE`]?.trim();
  if (file) {
    return parseTransakSandboxToken(await readFile(file, 'utf8'));
  }
  return undefined;
}

/**
 * True when the run should sign in with a stored token instead of OTP.
 *
 * @param env - Environment to read.
 * @param prefix - Which sandbox user's variables to read.
 * @returns Whether a token variable is set.
 */
export function hasTransakSandboxAccessToken(
  env: EnvSource = process.env,
  prefix: TransakSandboxTokenPrefix = 'TRANSAK_SANDBOX',
): boolean {
  return (
    Boolean(env[`${prefix}_ACCESS_TOKEN`]?.trim()) ||
    Boolean(env[`${prefix}_ACCESS_TOKEN_FILE`]?.trim())
  );
}

/**
 * Expiry details for a token. Prefers the JWT `exp` claim.
 *
 * @param token - Token record.
 * @param now - Current time.
 * @returns Status without the token value.
 */
export function getTransakSandboxTokenStatus(
  token: Pick<TransakSandboxToken, 'accessToken'> &
    Partial<TransakSandboxToken>,
  now = new Date(),
): TransakSandboxTokenStatus {
  const claims = decodeJwtClaims(token.accessToken);
  let expiresAtMs: number | undefined;
  let source: TransakSandboxTokenStatus['source'] = 'unknown';
  if (claims?.exp) {
    expiresAtMs = claims.exp * 1000;
    source = 'jwt';
  } else if (token.created && token.ttl) {
    const createdMs = new Date(token.created).getTime();
    if (!Number.isNaN(createdMs)) {
      expiresAtMs = createdMs + token.ttl * 1000;
      source = 'ttl';
    }
  }
  const remaining =
    typeof token.remainingRefreshes === 'number'
      ? { remainingRefreshes: token.remainingRefreshes }
      : {};
  if (expiresAtMs === undefined) {
    return { source, ...remaining };
  }
  const secondsLeft = (expiresAtMs - now.getTime()) / 1000;
  return {
    source,
    expiresAt: new Date(expiresAtMs).toISOString(),
    daysLeft: Math.floor((secondsLeft / SECONDS_PER_DAY) * 10) / 10,
    expired: secondsLeft <= 0,
    ...remaining,
  };
}

/**
 * Writes JSON readable only by the owner.
 *
 * @param path - Destination.
 * @param data - Value to serialize.
 */
export async function writeSecretJsonFile(
  path: string,
  data: unknown,
): Promise<void> {
  await writeFile(path, `${JSON.stringify(data, null, 2)}\n`, {
    encoding: 'utf8',
    mode: 0o600,
  });
  // `mode` only applies when the file is created.
  await chmod(path, 0o600);
}

/**
 * Writes the token file readable only by the owner.
 *
 * @param path - Destination.
 * @param token - Token record.
 */
export async function writeTransakSandboxTokenFile(
  path: string,
  token: TransakSandboxToken,
): Promise<void> {
  await writeSecretJsonFile(path, token);
}

/**
 * The Transak Staging partner key. The `exp` (UAT) client-config flags serve
 * it as `depositConfig.providerApiKey`; `TRANSAK_SANDBOX_API_KEY` overrides it.
 *
 * @param env - Environment to read.
 * @param fetchFn - Fetch implementation.
 * @returns The Staging API key.
 */
export async function fetchTransakStagingApiKey(
  env: EnvSource = process.env,
  fetchFn: typeof fetch = fetch,
): Promise<string> {
  if (env.TRANSAK_SANDBOX_API_KEY) {
    return env.TRANSAK_SANDBOX_API_KEY;
  }
  const response = await fetchFn(EXP_CLIENT_CONFIG_FLAGS_URL);
  if (!response.ok) {
    throw new Error(`exp client-config flags returned ${response.status}`);
  }
  const flags = (await response.json()) as Record<string, unknown>[];
  for (const flag of flags) {
    const depositConfig = flag.depositConfig as
      | { providerApiKey?: string }
      | undefined;
    if (depositConfig?.providerApiKey) {
      return depositConfig.providerApiKey;
    }
  }
  throw new Error('exp client-config flags have no depositConfig key');
}

export interface TransakOtpRequest {
  stateToken: string;
  isTncAccepted?: boolean;
  expiresIn?: number;
}

export interface TransakSandboxClientOptions {
  apiKey: string;
  baseUrl?: string;
  fetchFn?: typeof fetch;
  /** Sent as `x-user-ip`; the refresh endpoint requires it. */
  userIp?: string;
}

async function readErrorDetail(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as {
      error?: { message?: unknown };
      message?: unknown;
    };
    const message = body.error?.message ?? body.message;
    return typeof message === 'string' ? message.slice(0, 200) : '';
  } catch {
    return '';
  }
}

async function readData(
  response: Response,
  operation: string,
): Promise<Record<string, unknown>> {
  if (!response.ok) {
    throw new TransakApiError(
      operation,
      response.status,
      await readErrorDetail(response),
    );
  }
  const body = (await response.json()) as { data?: Record<string, unknown> };
  if (!body.data || typeof body.data !== 'object') {
    throw new TransakApiError(
      operation,
      response.status,
      'response has no data',
    );
  }
  return body.data;
}

/**
 * Minimal Transak user auth client: login (send OTP), verify OTP, refresh.
 *
 * @param options - Client options.
 * @returns The client.
 */
export function createTransakSandboxClient({
  apiKey,
  baseUrl = TRANSAK_STAGING_GATEWAY,
  fetchFn = fetch,
  userIp,
}: TransakSandboxClientOptions) {
  const jsonHeaders = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
    ...(userIp ? { 'x-user-ip': userIp } : {}),
  };

  return {
    async requestOtp(email: string): Promise<TransakOtpRequest> {
      const response = await fetchFn(`${baseUrl}/api/v2/auth/login`, {
        method: 'POST',
        headers: jsonHeaders,
        body: JSON.stringify({ email, apiKey }),
      });
      const data = await readData(response, 'login');
      if (typeof data.stateToken !== 'string') {
        throw new TransakApiError('login', response.status, 'no stateToken');
      }
      return {
        stateToken: data.stateToken,
        isTncAccepted:
          typeof data.isTncAccepted === 'boolean'
            ? data.isTncAccepted
            : undefined,
        expiresIn:
          typeof data.expiresIn === 'number' ? data.expiresIn : undefined,
      };
    },

    async verifyOtp(
      email: string,
      otp: string,
      stateToken: string,
    ): Promise<TransakSandboxToken> {
      const response = await fetchFn(`${baseUrl}/api/v2/auth/verify`, {
        method: 'POST',
        headers: jsonHeaders,
        body: JSON.stringify({ email, otp, stateToken, apiKey }),
      });
      return parseTransakSandboxToken(
        JSON.stringify(await readData(response, 'verify')),
      );
    },

    async refresh(accessToken: string): Promise<TransakSandboxToken> {
      const response = await fetchFn(`${baseUrl}/api/v2/auth/refresh`, {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          'x-api-key': apiKey,
          authorization: accessToken,
          ...(userIp ? { 'x-user-ip': userIp } : {}),
        },
      });
      return parseTransakSandboxToken(
        JSON.stringify(await readData(response, 'refresh')),
      );
    },
  };
}
