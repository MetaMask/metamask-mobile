import type { UiSlotsScreenId } from './types';
import { UI_SLOTS_REQUEST_TIMEOUT_MS } from './config';
import type { Json } from '@metamask/type-utils';

const encodeArtifactPart = (value: string): string =>
  encodeURIComponent(value).replace(
    /[.!'()*]/gu,
    (character) =>
      `%${(character.codePointAt(0) as number).toString(16).toUpperCase()}`,
  );

export type FetchUiSlotsScreenResult =
  | {
      status: 'modified';
      etag?: string;
      value: Json;
    }
  | {
      status: 'not-modified';
      etag?: string;
    };

export interface FetchUiSlotsScreenRequest {
  screenId: UiSlotsScreenId;
  locale: string;
  etag?: string;
  signal?: AbortSignal;
}

export interface UiSlotsReadTransport {
  fetchScreen(
    request: FetchUiSlotsScreenRequest,
  ): Promise<FetchUiSlotsScreenResult>;
}

export class UiSlotsHttpError extends Error {
  readonly status: number;

  constructor(status: number) {
    super(`UI Slots API request failed with status ${status}.`);
    this.name = 'UiSlotsHttpError';
    this.status = status;
  }
}

export class UiSlotsInvalidResponseError extends Error {
  constructor() {
    super('UI Slots API returned an invalid response body.');
    this.name = 'UiSlotsInvalidResponseError';
  }
}

export class UiSlotsTimeoutError extends Error {
  constructor() {
    super('UI Slots API request timed out.');
    this.name = 'UiSlotsTimeoutError';
  }
}

export class UiSlotsNetworkError extends Error {
  constructor(cause: TypeError) {
    super('UI Slots API network request failed.', { cause });
    this.name = 'UiSlotsNetworkError';
  }
}

export const isRetryableUiSlotsError = (error: unknown): boolean =>
  error instanceof UiSlotsInvalidResponseError ||
  error instanceof UiSlotsNetworkError ||
  error instanceof UiSlotsTimeoutError ||
  (error instanceof UiSlotsHttpError
    ? error.status === 429 || error.status >= 500
    : false);

export class UiSlotsApiReadClient implements UiSlotsReadTransport {
  readonly #baseUrl: URL;
  readonly #clientVersion: string;
  readonly #fetch: typeof fetch;

  constructor({
    baseUrl,
    clientVersion,
    fetch: fetchFn = global.fetch,
  }: {
    baseUrl: string;
    clientVersion: string;
    fetch?: typeof fetch;
  }) {
    const url = new URL(baseUrl);
    url.pathname = `${url.pathname.replace(/\/$/u, '')}/`;
    this.#baseUrl = url;
    this.#clientVersion = clientVersion;
    this.#fetch = fetchFn;
  }

  async fetchScreen({
    screenId,
    locale,
    etag,
    signal,
  }: FetchUiSlotsScreenRequest): Promise<FetchUiSlotsScreenResult> {
    const url = new URL(
      `v1/config/ui-slots/${encodeArtifactPart(
        screenId,
      )}.${encodeArtifactPart(locale)}`,
      this.#baseUrl,
    );

    const requestController = new AbortController();
    const abortRequest = () => requestController.abort();
    signal?.addEventListener('abort', abortRequest, { once: true });
    if (signal?.aborted) {
      abortRequest();
    }
    let timedOut = false;
    const timeout = setTimeout(() => {
      timedOut = true;
      requestController.abort();
    }, UI_SLOTS_REQUEST_TIMEOUT_MS);

    try {
      const response = await this.#fetch(url.toString(), {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          'Accept-Language': locale,
          'x-metamask-clientproduct': 'metamask-mobile',
          'x-metamask-clientversion': this.#clientVersion,
          ...(etag ? { 'If-None-Match': etag } : {}),
        },
        signal: requestController.signal,
      });

      if (response.status === 304) {
        return {
          status: 'not-modified',
          etag: response.headers.get('etag') ?? etag,
        };
      }

      if (!response.ok) {
        throw new UiSlotsHttpError(response.status);
      }

      try {
        return {
          status: 'modified',
          etag: response.headers.get('etag') ?? undefined,
          value: (await response.json()) as Json,
        };
      } catch (error) {
        if (error instanceof Error && error.name === 'AbortError') {
          throw error;
        }
        throw new UiSlotsInvalidResponseError();
      }
    } catch (error) {
      if (timedOut) {
        throw new UiSlotsTimeoutError();
      }
      if (error instanceof TypeError) {
        throw new UiSlotsNetworkError(error);
      }
      throw error;
    } finally {
      clearTimeout(timeout);
      signal?.removeEventListener('abort', abortRequest);
    }
  }
}
