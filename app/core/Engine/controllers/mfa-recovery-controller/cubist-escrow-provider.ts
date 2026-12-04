import type {
  CubeSignerClient,
  SessionData,
} from '@cubist-labs/cubesigner-sdk';
import Logger from '../../../../util/Logger';
import { getCubistConfig, type CubistConfig } from './config';
import { MfaRecoveryControllerError } from './errors';

/** Refresh the cached CubeSigner client this many seconds before expiry. */
const EXPIRY_SKEW_SECONDS = 60;

/** Upper bound on the registration service OIDC token request. */
const REGISTRATION_TIMEOUT_MS = 15_000;

interface SessionResult {
  client: CubeSignerClient;
  expiresAt: number;
}

/** Source of the registration-service access token used to open a session. */
export interface CubistSessionTokenProvider {
  getAccessToken: () => Promise<string>;
  getAuthenticatedProfileId: () => Promise<string>;
  clear?: () => void;
}

export interface CubistClientGetter {
  (): Promise<CubeSignerClient>;
  clear: () => void;
}

interface CreateCubistClientGetterOptions {
  tokenProvider: CubistSessionTokenProvider;
  isEnabled: () => boolean;
  getConfig?: () => CubistConfig;
  fetchFn?: typeof fetch;
}

interface OidcTokenResponse {
  idToken: string;
  expiresAt: number;
}

/**
 * Returns a getter that creates a CubeSigner session only when the recovery
 * feature is used, and reuses it for the same profile until it nears expiry.
 */
export function createCubistClientGetter({
  tokenProvider,
  isEnabled,
  getConfig = getCubistConfig,
  fetchFn = fetch,
}: CreateCubistClientGetterOptions): CubistClientGetter {
  let client: CubeSignerClient | undefined;
  let clientProfileId: string | undefined;
  let expiresAt = 0;
  // The session being created. Concurrent callers are rejected while it runs.
  let inFlight: Promise<SessionResult> | undefined;

  const clear = (): void => {
    client = undefined;
    clientProfileId = undefined;
    expiresAt = 0;
    inFlight = undefined;
  };

  const createClient = async (config: CubistConfig): Promise<SessionResult> => {
    const oidcToken = await requestOidcToken(
      config,
      await tokenProvider.getAccessToken(),
      fetchFn,
    );
    // Loaded on first use so the ESM-only CubeSigner SDK is not evaluated at app start.
    const cubeSigner = await import('@cubist-labs/cubesigner-sdk');
    const sessionResponse = await cubeSigner.CubeSignerClient.createOidcSession(
      cubeSigner.envs[config.environment],
      config.orgId,
      oidcToken.idToken,
      config.scopes,
    );
    const sessionData = sessionResponse.data();
    return {
      client: await cubeSigner.CubeSignerClient.create(sessionData),
      expiresAt: resolveSessionExpiry(sessionData, oidcToken.expiresAt),
    };
  };

  const getClient = async (): Promise<CubeSignerClient> => {
    try {
      if (!isEnabled()) {
        throw new MfaRecoveryControllerError(
          'MFA recovery is disabled',
          'feature_disabled',
        );
      }

      const config = getConfig();
      const profileId = await tokenProvider.getAuthenticatedProfileId();
      if (
        client &&
        clientProfileId === profileId &&
        expiresAt - EXPIRY_SKEW_SECONDS > Math.floor(Date.now() / 1000)
      ) {
        return client;
      }

      if (inFlight) {
        throw new MfaRecoveryControllerError(
          'MFA recovery session is already being created',
          'session_in_progress',
        );
      }

      const promise = createClient(config);
      inFlight = promise;
      try {
        const session = await promise;
        // Skip caching if clear() ran while the session was being created.
        if (inFlight === promise) {
          client = session.client;
          clientProfileId = profileId;
          expiresAt = session.expiresAt;
        }
        return session.client;
      } finally {
        // Failures are not cached, so the next call retries.
        if (inFlight === promise) {
          inFlight = undefined;
        }
      }
    } catch (error) {
      Logger.log('MfaRecovery Cubist getClient failed', {
        code:
          error instanceof MfaRecoveryControllerError ? error.code : undefined,
        message: error instanceof Error ? error.message : String(error),
      });
      throw error;
    }
  };

  getClient.clear = clear;
  return getClient;
}

function resolveSessionExpiry(
  sessionData: Partial<SessionData> | undefined,
  fallbackExpiresAt: number,
): number {
  const candidates = [
    sessionData?.session_exp,
    sessionData?.session_info?.refresh_token_exp,
    sessionData?.session_info?.auth_token_exp,
  ].filter(
    (value): value is number =>
      typeof value === 'number' && Number.isFinite(value),
  );
  return candidates.length > 0
    ? Math.min(...candidates, fallbackExpiresAt)
    : fallbackExpiresAt;
}

/**
 * Requests an OIDC token authorized by the recovery registration service. The
 * request is aborted after `timeoutMs`, including while the body is read.
 */
export async function requestOidcToken(
  config: Pick<CubistConfig, 'registrationUrl'>,
  accessToken: string,
  fetchFn: typeof fetch = fetch,
  timeoutMs: number = REGISTRATION_TIMEOUT_MS,
): Promise<OidcTokenResponse> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let body: unknown;
  try {
    // Relative path, so a path prefix in `registrationUrl` is kept.
    const response = await fetchFn(
      new URL(
        'v1/recovery/registration/oidc-token',
        `${config.registrationUrl}/`,
      ).toString(),
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${accessToken}` },
        signal: controller.signal,
      },
    );
    if (!response.ok) {
      throw new MfaRecoveryControllerError(
        `Recovery registration failed with HTTP ${response.status}`,
        'registration_request_failed',
      );
    }
    body = await response.json();
  } catch (error) {
    if (controller.signal.aborted) {
      throw new MfaRecoveryControllerError(
        'Recovery registration timed out',
        'registration_timeout',
      );
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
  if (
    !isRecord(body) ||
    typeof body.idToken !== 'string' ||
    body.idToken.trim().length === 0 ||
    typeof body.expiresAt !== 'number' ||
    !Number.isFinite(body.expiresAt)
  ) {
    throw new MfaRecoveryControllerError(
      'Recovery registration returned an invalid OIDC token',
      'registration_response_invalid',
    );
  }
  if (body.expiresAt <= Math.floor(Date.now() / 1000)) {
    throw new MfaRecoveryControllerError(
      'Recovery registration returned an expired OIDC token',
      'registration_token_expired',
    );
  }
  return { idToken: body.idToken, expiresAt: body.expiresAt };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}
