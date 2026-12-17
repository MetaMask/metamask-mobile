import { analytics } from '../../../../util/analytics/analytics';
import { buildPredictApiHeaders } from '../utils/predictApiHeaders';

/** Hard ceiling on one profile body, matching predict-api. */
export const VENUE_PROFILE_MAX_BYTES = 64 * 1024;

/** One profile request cannot hold a resolve for long. */
export const VENUE_PROFILE_REQUEST_TIMEOUT_MS = 10_000;

/** Reason codes only: never a body, envelope or signature. */
export type VenueProfileFetchReason =
  | 'http'
  | 'network'
  | 'timeout'
  | 'oversize'
  | 'invalid_body';

export class VenueProfileFetchError extends Error {
  readonly reason: VenueProfileFetchReason;
  readonly status?: number;

  constructor(reason: VenueProfileFetchReason, status?: number) {
    super(
      status === undefined
        ? `Venue profile fetch failed (${reason}).`
        : `Venue profile fetch failed (${reason} ${status}).`,
    );
    this.name = 'VenueProfileFetchError';
    this.reason = reason;
    this.status = status;
  }
}

const RFC3986_EXTRA = "!'()*.";

const encode = (value: string): string =>
  Array.from(encodeURIComponent(value), (character) =>
    RFC3986_EXTRA.includes(character)
      ? `%${(character.codePointAt(0) as number).toString(16).toUpperCase()}`
      : character,
  ).join('');

export class RemoteVenueProfileClient {
  readonly #baseUrl: URL;
  readonly #clientVersion: string;
  readonly #clientPlatform: string;
  readonly #fetch: typeof fetch;

  constructor({
    baseUrl,
    clientVersion,
    clientPlatform,
    fetch: fetchFn = global.fetch,
  }: {
    baseUrl: string;
    clientVersion: string;
    clientPlatform: string;
    fetch?: typeof fetch;
  }) {
    const url = new URL(baseUrl);
    let pathname = url.pathname;
    while (pathname.endsWith('/')) {
      pathname = pathname.slice(0, -1);
    }
    url.pathname = `${pathname}/`;
    this.#baseUrl = url;
    this.#clientVersion = clientVersion;
    this.#clientPlatform = clientPlatform;
    this.#fetch = fetchFn;
  }

  async fetchProfile({
    id,
    version,
    signal,
  }: {
    id: string;
    version: number;
    signal?: AbortSignal;
  }): Promise<Uint8Array> {
    const url = new URL(
      `v1/venues/kalshi/signing-profiles/${encode(id)}/versions/${version}`,
      this.#baseUrl,
    );
    const controller = new AbortController();
    const abort = () => controller.abort();
    signal?.addEventListener('abort', abort, { once: true });
    if (signal?.aborted) {
      abort();
    }
    let timedOut = false;
    const timeout = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, VENUE_PROFILE_REQUEST_TIMEOUT_MS);

    try {
      const response = await this.#fetch(url.toString(), {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          ...buildPredictApiHeaders({
            getAnalyticsEnabled: () => analytics.isEnabled(),
            clientVersion: this.#clientVersion,
            clientPlatform: this.#clientPlatform,
          }),
        },
        signal: controller.signal,
      });

      if (!response.ok) {
        throw new VenueProfileFetchError('http', response.status);
      }
      return await this.#readBody(response);
    } catch (error) {
      throw this.#classifyError(error, timedOut);
    } finally {
      clearTimeout(timeout);
      signal?.removeEventListener('abort', abort);
    }
  }

  async #readBody(response: Response): Promise<Uint8Array> {
    const declared = Number(response.headers.get('content-length'));
    if (Number.isFinite(declared) && declared > VENUE_PROFILE_MAX_BYTES) {
      throw new VenueProfileFetchError('oversize');
    }
    let bytes: Uint8Array;
    try {
      if (response.body) {
        const reader = response.body.getReader();
        const chunks: Uint8Array[] = [];
        let length = 0;
        while (true) {
          const { done, value } = await reader.read();
          if (done) {
            break;
          }
          length += value.byteLength;
          if (length > VENUE_PROFILE_MAX_BYTES) {
            // Cancellation must not replace the size error.
            void reader.cancel().catch(() => undefined);
            throw new VenueProfileFetchError('oversize');
          }
          chunks.push(value);
        }
        bytes = new Uint8Array(length);
        let offset = 0;
        for (const chunk of chunks) {
          bytes.set(chunk, offset);
          offset += chunk.byteLength;
        }
      } else {
        bytes = new Uint8Array(await response.arrayBuffer());
      }
    } catch (error) {
      if (error instanceof VenueProfileFetchError) {
        throw error;
      }
      throw new VenueProfileFetchError('invalid_body');
    }
    if (bytes.byteLength > VENUE_PROFILE_MAX_BYTES) {
      throw new VenueProfileFetchError('oversize');
    }
    return bytes;
  }

  #classifyError(error: unknown, timedOut: boolean): Error {
    if (error instanceof VenueProfileFetchError) {
      return error;
    }
    if (timedOut) {
      return new VenueProfileFetchError('timeout');
    }
    if (error instanceof Error && error.name === 'AbortError') {
      return error;
    }
    return new VenueProfileFetchError('network');
  }
}
