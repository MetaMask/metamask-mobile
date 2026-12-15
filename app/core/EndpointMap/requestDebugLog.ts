import {
  getInputUrl,
  type EndpointMapFetchInput,
  type EndpointMapService,
} from '@metamask/config-registry-controller/endpoint-map';
import Logger from '../../util/Logger';

const LOG_PREFIX = '[EndpointMapRequest]';

/**
 * Build-time flag. The literal `process.env` read must stay here so Babel can
 * inline it. Set `MM_ENDPOINT_MAP_REQUEST_LOG=true` to log every mapped request.
 */
export function isEndpointMapRequestLogEnabled(): boolean {
  return process.env.MM_ENDPOINT_MAP_REQUEST_LOG === 'true';
}

export interface EndpointMapRequestLogEntry {
  timestamp: string;
  durationMs: number;
  classification: 'clean' | 'forged' | 'inconclusive' | 'unknown';
  mapId: 'default' | 'china';
  originalUrl: string;
  requestUrl: string;
  status: number | 'network_error';
  error?: string;
}

/**
 * Writes one structured request log line.
 *
 * @param entry - Fields for the mapped request.
 */
export function logEndpointMapRequest(entry: EndpointMapRequestLogEntry): void {
  Logger.log(LOG_PREFIX, entry);
}

function readClassification(
  service: EndpointMapService,
): EndpointMapRequestLogEntry['classification'] {
  const value = service.getClassification();
  if (value === 'clean' || value === 'forged' || value === 'inconclusive') {
    return value;
  }
  return 'unknown';
}

function readStatus(result: unknown): number | undefined {
  if (!result || typeof result !== 'object' || !('status' in result)) {
    return undefined;
  }
  const { status } = result;
  return typeof status === 'number' ? status : undefined;
}

type EndpointMapSend<Input extends EndpointMapFetchInput, Init, Result> = (
  input: Input | string | URL,
  init: Init,
  originalInput: Input,
) => Promise<Result>;

export interface WrapSendWithEndpointMapRequestLogOptions {
  /**
   * Optional override for tests. Production callers omit this and use
   * {@link isEndpointMapRequestLogEnabled}.
   */
  enabled?: boolean;
}

/**
 * Wraps a `createEndpointMapFetch` send callback so mapped requests are logged
 * when {@link isEndpointMapRequestLogEnabled} is true. Returns `send` unchanged
 * when the flag is off.
 *
 * @param service - Active endpoint map service.
 * @param send - Underlying transport send callback.
 * @param options - Optional overrides (tests only).
 * @returns Possibly wrapped send callback.
 */
export function wrapSendWithEndpointMapRequestLog<
  Input extends EndpointMapFetchInput,
  Init,
  Result,
>(
  service: EndpointMapService,
  send: EndpointMapSend<Input, Init, Result>,
  options?: WrapSendWithEndpointMapRequestLogOptions,
): EndpointMapSend<Input, Init, Result> {
  const enabled = options?.enabled ?? isEndpointMapRequestLogEnabled();
  if (!enabled) {
    return send;
  }

  return async (input, init, originalInput) => {
    const originalUrl = getInputUrl(originalInput);
    if (!service.isMappedUrl(originalUrl)) {
      return await send(input, init, originalInput);
    }

    const timestamp = new Date().toISOString();
    const startedAt = Date.now();
    const requestUrl = getInputUrl(input);
    const mapId = service.getActiveMapId();
    const classification = readClassification(service);

    try {
      const result = await send(input, init, originalInput);
      logEndpointMapRequest({
        timestamp,
        durationMs: Date.now() - startedAt,
        classification,
        mapId,
        originalUrl,
        requestUrl,
        status: readStatus(result) ?? 'network_error',
      });
      return result;
    } catch (error) {
      logEndpointMapRequest({
        timestamp,
        durationMs: Date.now() - startedAt,
        classification,
        mapId,
        originalUrl,
        requestUrl,
        status: 'network_error',
        error: error instanceof Error ? error.message : String(error),
      });
      throw error;
    }
  };
}
