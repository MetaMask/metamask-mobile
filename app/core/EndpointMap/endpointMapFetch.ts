import type { EndpointMapService } from './EndpointMapService';

export type EndpointMapFetchInput = string | URL | { url: string };

export function getInputUrl(input: EndpointMapFetchInput): string {
  if (typeof input === 'string') {
    return input;
  }
  if (input instanceof URL) {
    return input.href;
  }
  return input.url ?? '';
}

function rebuildInput<I extends EndpointMapFetchInput>(
  input: I,
  target: string,
): I | string | URL {
  if (typeof input === 'string') {
    return target;
  }
  if (input instanceof URL) {
    return new URL(target);
  }
  if (typeof Request !== 'undefined' && input instanceof Request) {
    try {
      // `I` is the caller's input type and already admits a Request here.
      return new Request(target, input) as unknown as I;
    } catch {
      // A Request that cannot be cloned keeps its original host.
      return input;
    }
  }
  return target;
}

/** True when the request must go through the endpoint-map gate. */
export function shouldUseEndpointMap(
  service: EndpointMapService,
  input: EndpointMapFetchInput,
): boolean {
  return service.isMappedUrl(getInputUrl(input));
}

/**
 * Sends one request through the endpoint map: waits (bounded) for an
 * in-flight decision, rewrites the host for the active map, and reports
 * network-level failures so the service can try the China map.
 *
 * `send` is the underlying transport (nitro fetch, expo fetch, ...).
 */
export async function fetchWithEndpointMap<
  I extends EndpointMapFetchInput,
  Init,
  Result,
>(
  service: EndpointMapService,
  input: I,
  init: Init,
  send: (input: I | string | URL, init: Init) => Promise<Result>,
): Promise<Result> {
  const url = getInputUrl(input);
  await service.waitUntilReady();
  const target = service.rewrite(url);
  const nextInput = target === url ? input : rebuildInput(input, target);
  try {
    return await send(nextInput, init);
  } catch (error) {
    service.reportFailure(url, error);
    throw error;
  }
}
