import { buildEndpointMapConfig } from './config';
import {
  fetchWithEndpointMap,
  getInputUrl,
  shouldUseEndpointMap,
} from './endpointMapFetch';
import { EndpointMapService } from './EndpointMapService';
import type { DnsAnswers } from './types';

const CX_URL = 'https://price.api.cx.metamask.io/v3/spot-prices?x=1';
const CHINA_URL = 'https://price.api.cx.edge.example.com/v3/spot-prices?x=1';

function createService(
  options: {
    enabled?: boolean;
    dns?: DnsAnswers;
    probeOk?: boolean;
  } = {},
) {
  const { enabled = true, dns, probeOk = true } = options;
  const resolveHost = jest.fn(
    async () => dns ?? { a: ['104.18.32.47'], aaaa: [] },
  );
  const service = new EndpointMapService({
    config: buildEndpointMapConfig(
      enabled ? { edgeOneCxSuffix: '.cx.edge.example.com' } : {},
    ),
    resolveHost,
    probeFetch: jest.fn(async () => {
      if (!probeOk) {
        throw new Error('down');
      }
      return { status: 200, json: async () => ({}) };
    }),
    storage: { read: () => null, write: jest.fn() },
    subscribe: () => () => undefined,
    isOnline: () => true,
  });
  return { service, resolveHost };
}

describe('getInputUrl', () => {
  it('reads a string, a URL and a Request-like object', () => {
    expect(getInputUrl('https://a.example/x')).toBe('https://a.example/x');
    expect(getInputUrl(new URL('https://a.example/x'))).toBe(
      'https://a.example/x',
    );
    expect(getInputUrl({ url: 'https://a.example/x' })).toBe(
      'https://a.example/x',
    );
  });

  it('returns an empty string for a Request-like object without a url', () => {
    expect(getInputUrl({} as { url: string })).toBe('');
  });
});

describe('shouldUseEndpointMap', () => {
  it('is true for mapped hosts when the feature is on', () => {
    const { service } = createService();

    expect(shouldUseEndpointMap(service, CX_URL)).toBe(true);
  });

  it('is false for unmapped hosts', () => {
    const { service } = createService();

    expect(shouldUseEndpointMap(service, 'https://example.com')).toBe(false);
  });

  it('is false for every host when the feature is off', () => {
    const { service } = createService({ enabled: false });

    expect(shouldUseEndpointMap(service, CX_URL)).toBe(false);
  });
});

describe('fetchWithEndpointMap', () => {
  it('sends to the original host on the default map', async () => {
    const { service } = createService();
    const send = jest.fn(async () => 'response');

    const result = await fetchWithEndpointMap(service, CX_URL, undefined, send);

    expect(result).toBe('response');
    expect(send).toHaveBeenCalledWith(CX_URL, undefined);
  });

  it('rewrites the host on the China map and keeps the init', async () => {
    const { service } = createService({
      dns: { a: ['104.18.32.47'], aaaa: ['2001::'] },
    });
    service.start();
    await service.waitUntilReady();
    const init = { method: 'POST', body: '{}' };
    const send = jest.fn(async () => 'ok');

    await fetchWithEndpointMap(service, CX_URL, init, send);

    expect(send).toHaveBeenCalledWith(CHINA_URL, init);
  });

  it('rebuilds a URL object input with the rewritten host', async () => {
    const { service } = createService({
      dns: { a: ['104.18.32.47'], aaaa: ['2001::'] },
    });
    service.start();
    await service.waitUntilReady();
    const send = jest.fn(async () => 'ok');

    await fetchWithEndpointMap(service, new URL(CX_URL), undefined, send);

    const [sentInput] = send.mock.calls[0] as unknown as [URL];
    expect(sentInput).toBeInstanceOf(URL);
    expect(sentInput.href).toBe(CHINA_URL);
  });

  it('waits for an in-flight decision before sending', async () => {
    const { service, resolveHost } = createService({
      dns: { a: ['104.18.32.47'], aaaa: ['2001::'] },
    });
    // One lookup per DNS name: release them all.
    const releases: (() => void)[] = [];
    resolveHost.mockImplementation(
      async () =>
        new Promise<DnsAnswers>((resolve) => {
          releases.push(() =>
            resolve({ a: ['104.18.32.47'], aaaa: ['2001::'] }),
          );
        }),
    );
    service.start();
    const send = jest.fn(async () => 'ok');

    const pending = fetchWithEndpointMap(service, CX_URL, undefined, send);
    await Promise.resolve();
    expect(send).not.toHaveBeenCalled();

    releases.forEach((release) => release());
    await pending;

    expect(send).toHaveBeenCalledWith(CHINA_URL, undefined);
  });

  it('reports a network failure and rethrows the original error', async () => {
    const { service } = createService();
    const reportFailure = jest.spyOn(service, 'reportFailure');
    const failure = new Error('net::ERR_CONNECTION_RESET');
    const send = jest.fn(async () => {
      throw failure;
    });

    await expect(
      fetchWithEndpointMap(service, CX_URL, undefined, send),
    ).rejects.toBe(failure);

    expect(reportFailure).toHaveBeenCalledWith(CX_URL, failure);
  });

  it('passes the response of the transport through untouched', async () => {
    const { service } = createService();
    const response = { status: 500 };

    await expect(
      fetchWithEndpointMap(service, CX_URL, undefined, async () => response),
    ).resolves.toBe(response);
  });
});
