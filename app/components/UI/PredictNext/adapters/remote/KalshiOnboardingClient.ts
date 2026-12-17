import { v4 as uuidv4 } from 'uuid';
import { ensureError } from '../../../../../util/errorUtils';

import Logger from '../../../../../util/Logger';
import {
  parseKalshiActivate,
  parseKalshiOnboardingStatus,
  type KalshiOnboardingStatus,
} from '../../contracts/v1/onboarding';
import {
  buildPredictApiHeaders,
  type AnalyticsEnabledGetter,
} from '../../utils/predictApiHeaders';
import type { VenueSigningLane } from '../../auth/venueProfileContract';
import {
  buildOnboardingVenueAuthorization,
  resolveOnboardingSigningLane,
  signOnboardingRequest,
  toOnboardingSigningContext,
  VENUE_AUTHORIZATION_HEADER,
  type OnboardingSignedRequest,
  type OnboardingSigningContext,
} from './kalshiOnboardingSigner';

const ONBOARDING_SEGMENTS = ['v1', 'venues', 'kalshi', 'onboarding'] as const;

/** A predict-api onboarding failure. `code` is the body `code`, when sent. */
export class KalshiOnboardingHttpError extends Error {
  readonly status: number;
  readonly code?: string;
  readonly retryAfterSec?: number;

  constructor(status: number, code?: string, retryAfterSec?: number) {
    super(`Kalshi onboarding request failed with status ${status}.`);
    this.name = 'KalshiOnboardingHttpError';
    this.status = status;
    this.code = code;
    this.retryAfterSec = retryAfterSec;
  }
}

/** The phone refused to sign. Nothing was sent with a signature. */
export class KalshiOnboardingPolicyError extends Error {
  readonly rule: 'signing_unavailable';

  constructor(rule: 'signing_unavailable') {
    super(`Kalshi onboarding request was not signed: ${rule}.`);
    this.name = 'KalshiOnboardingPolicyError';
    this.rule = rule;
  }
}

export interface KalshiOnboardingClientOptions {
  baseUrl?: string;
  clientVersion: string;
  clientPlatform: string;
  /** Read at request time for `x-metamask-analyticsenabled`. */
  getAnalyticsEnabled: AnalyticsEnabledGetter;
  fetch?: typeof fetch;
  getBearerToken: () => Promise<string | undefined>;
  /** The A2T the `Authorization` header carries, or undefined without one. */
  getA2t: () => Promise<string | undefined>;
  /** Loads or creates the device key material, or null when unavailable. */
  getDeviceKey: () => Promise<{
    publicKey: string;
    salt: string;
  } | null>;
  /** Signs the exact signing-base bytes with the profile's device key. */
  signDeviceProof: (message: Uint8Array) => Promise<Uint8Array>;
  /** Drops the cached A2T after `venue_authorization_invalid`. */
  invalidateA2t: () => void;
  /** Signing lane; defaults to the lane of the current Predict cluster. */
  signingLane?: VenueSigningLane;
}

interface RawResponse {
  status: number;
  body: unknown;
  retryAfterSec?: number;
}

const bodyCode = (body: unknown): string | undefined => {
  if (typeof body !== 'object' || body === null || !('code' in body)) {
    return undefined;
  }
  const { code } = body as { code: unknown };
  return typeof code === 'string' ? code : undefined;
};

const parseRetryAfter = (value: string | null): number | undefined => {
  if (!value) {
    return undefined;
  }
  const seconds = Number(value);
  return Number.isFinite(seconds) && seconds >= 0 ? seconds : undefined;
};

const toHttpError = (response: RawResponse): KalshiOnboardingHttpError =>
  new KalshiOnboardingHttpError(
    response.status,
    bodyCode(response.body),
    response.retryAfterSec,
  );

/** Hermes has no `AbortSignal.throwIfAborted`. */
const throwIfAborted = (signal?: AbortSignal): void => {
  if (signal?.aborted) {
    const aborted = new Error('The request was aborted.');
    aborted.name = 'AbortError';
    throw aborted;
  }
};

/** `{onboarded:true}` — the balance probe succeeded. */
const isOnboardedPayload = (value: unknown): value is { onboarded: true } =>
  typeof value === 'object' &&
  value !== null &&
  'onboarded' in value &&
  value.onboarded === true;

/** What one response says about a stale signature or A2T. */
interface SignedAttempt {
  status: number;
  code?: string;
}

/**
 * A signature expired in flight, or the A2T went stale. Signing again is
 * correct once, and a second failure is the caller's error.
 */
const isRenewable = (attempt: SignedAttempt): boolean =>
  (attempt.status === 403 && attempt.code === 'venue_authorization_invalid') ||
  (attempt.status === 409 && attempt.code === 'venue_signature_expired');

/**
 * predict-api Kalshi onboarding routes. Each route is one fixed upstream
 * request; the client builds its exact bytes, signs them directly with the
 * phone's device key (no request templates), and attaches the
 * `Venue-Authorization` header. When predict-api says the signature or the
 * A2T is stale, it signs again and retries once.
 */
export class KalshiOnboardingClient {
  readonly #options: KalshiOnboardingClientOptions;
  readonly #fetch: typeof fetch;

  constructor(options: KalshiOnboardingClientOptions) {
    this.#options = options;
    this.#fetch = options.fetch ?? global.fetch;
  }

  /** `signal` aborts the request, including a retry after a stale signature. */
  async getStatus({
    signal,
  }: { signal?: AbortSignal } = {}): Promise<KalshiOnboardingStatus> {
    const value = await this.#signedCall({
      method: 'GET',
      route: ['onboarded'],
      signal,
      // One envelope covers the intent read and the balance probe.
      request: {
        method: 'GET',
        path: '/trade-api/v2/isv/enrollment/intents/current',
        query: '',
        body: '',
      },
      alsoSign: [
        {
          method: 'GET',
          path: '/trade-api/v2/portfolio/balance',
          query: '',
          body: '',
        },
      ],
    });
    // `{onboarded: true}` means the balance probe ran; translate it, but
    // keep the optional balanceDollars the server sends alongside it.
    const status = parseKalshiOnboardingStatus(
      isOnboardedPayload(value) ? { state: 'active', ...value } : value,
    );
    return status;
  }

  /** `walletAddress` must be the address the user confirmed on screen. */
  async activate(
    walletAddress: string,
    network: string,
    idempotencyKey: string,
  ) {
    const value = await this.#signedCall({
      method: 'POST',
      route: ['activate'],
      request: {
        method: 'POST',
        path: '/trade-api/v2/isv/wallet/register',
        query: '',
        body: JSON.stringify({ wallet_address: walletAddress, network }),
        idempotencyKey,
      },
      body: {
        walletAddress,
        network,
        idempotencyKey,
      },
    });
    return parseKalshiActivate(value);
  }

  async #resolveContext(): Promise<OnboardingSigningContext> {
    const [a2t, key] = await Promise.all([
      this.#options.getA2t(),
      this.#options.getDeviceKey(),
    ]);
    const context = toOnboardingSigningContext(a2t, key);
    if (!context) {
      throw new KalshiOnboardingPolicyError('signing_unavailable');
    }
    return context;
  }

  async #signedCall(input: {
    method: 'GET' | 'POST';
    route: readonly string[];
    request: OnboardingSignedRequest;
    /** Extra upstream requests the server relays under the same envelope. */
    alsoSign?: readonly OnboardingSignedRequest[];
    /**
     * DTO fields the server re-derives and matches against the envelope
     * `values`, byte for byte. The same JSON goes in the HTTP body.
     */
    body?: Record<string, string>;
    signal?: AbortSignal;
  }): Promise<unknown> {
    const send = async (): Promise<RawResponse> => {
      throwIfAborted(input.signal);
      const context = await this.#resolveContext();
      const lane = this.#options.signingLane ?? resolveOnboardingSigningLane();
      const signatures = await Promise.all(
        [input.request, ...(input.alsoSign ?? [])].map((request) =>
          signOnboardingRequest(request, context, {
            sign: this.#options.signDeviceProof,
            requestId: () => uuidv4(),
            now: () => Math.floor(Date.now() / 1000),
            lane,
          }),
        ),
      );
      const header = {
        name: VENUE_AUTHORIZATION_HEADER,
        value: buildOnboardingVenueAuthorization({
          step: 'default',
          context,
          values: input.body,
          signatures,
          lane,
        }),
      };
      return this.#send(
        input.method,
        input.route,
        input.body && { ...input.body },
        header,
        input.signal,
      );
    };
    const response = await this.#sendOnceThenRetry(send);
    return this.#accept(response);
  }

  // One round trip: the signed call is the first call. A response that says
  // the signature or the A2T is stale is signed again and sent once more.
  async #sendOnceThenRetry(
    send: () => Promise<RawResponse>,
  ): Promise<RawResponse> {
    const first = await send();
    const attempt: SignedAttempt = {
      status: first.status,
      code: bodyCode(first.body),
    };
    if (!isRenewable(attempt)) {
      return first;
    }
    if (attempt.code === 'venue_authorization_invalid') {
      try {
        this.#options.invalidateA2t();
      } catch (error) {
        Logger.error(
          ensureError(error, 'KalshiOnboardingClient.invalidateA2t'),
          'PredictNext: failed to invalidate the A2T',
        );
      }
    }
    return send();
  }

  #accept(response: RawResponse): unknown {
    if (response.status >= 200 && response.status < 300) {
      return response.body;
    }
    throw toHttpError(response);
  }

  async #send(
    method: 'GET' | 'POST',
    route: readonly string[],
    body: Record<string, string> | undefined,
    deviceAuth?: { name: string; value: string },
    signal?: AbortSignal,
  ): Promise<RawResponse> {
    const bearerToken = await this.#resolveBearerToken();
    throwIfAborted(signal);
    const headers: Record<string, string> = {
      Accept: 'application/json',
      ...buildPredictApiHeaders({
        clientVersion: this.#options.clientVersion,
        clientPlatform: this.#options.clientPlatform,
        getAnalyticsEnabled: this.#options.getAnalyticsEnabled,
      }),
      Authorization: `Bearer ${bearerToken}`,
    };
    if (method === 'POST') {
      headers['Content-Type'] = 'application/json';
    }
    if (deviceAuth) {
      headers[deviceAuth.name] = deviceAuth.value;
    }

    const response = await this.#fetch(this.#url(route), {
      method,
      headers,
      ...(method === 'POST' ? { body: JSON.stringify(body ?? {}) } : {}),
      ...(signal ? { signal } : {}),
    });
    const text = await response.text();
    let parsed: unknown;
    if (text.length > 0) {
      try {
        parsed = JSON.parse(text);
      } catch {
        if (response.ok) {
          throw new KalshiOnboardingHttpError(response.status);
        }
      }
    }
    // Route, status and error code only. Never bodies, codes or tokens.
    Logger.log('PredictNext: Kalshi onboarding response', {
      method,
      route: route.join('/'),
      signed: Boolean(deviceAuth),
      status: response.status,
      code: bodyCode(parsed),
    });
    return {
      status: response.status,
      body: parsed,
      retryAfterSec: parseRetryAfter(response.headers.get('Retry-After')),
    };
  }

  async #resolveBearerToken(): Promise<string> {
    const token = await this.#options
      .getBearerToken()
      .catch((error: unknown) => {
        Logger.error(
          ensureError(error, 'KalshiOnboardingClient.resolveBearerToken'),
          'PredictNext: failed to get the Predict API bearer token',
        );
        return undefined;
      });
    if (!token?.trim()) {
      throw new KalshiOnboardingHttpError(401);
    }
    return token;
  }

  #url(route: readonly string[]): string {
    const { baseUrl } = this.#options;
    if (!baseUrl) {
      throw new KalshiOnboardingHttpError(503);
    }
    let base: URL;
    try {
      base = new URL(baseUrl);
    } catch {
      throw new KalshiOnboardingHttpError(503);
    }
    base.pathname = `${base.pathname.replace(/\/$/u, '')}/`;
    return new URL(
      [...ONBOARDING_SEGMENTS, ...route].map(encodeURIComponent).join('/'),
      base,
    ).toString();
  }
}
