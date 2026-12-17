import { NativeModules } from 'react-native';
import {
  fetch as nitroFetch,
  prefetchOnAppStart,
} from 'react-native-nitro-fetch';

jest.mock('@react-native-community/netinfo', () => ({
  addEventListener: jest.fn(() => jest.fn()),
}));

jest.mock('react-native-nitro-fetch', () => ({
  fetch: jest.fn(),
  prefetchOnAppStart: jest.fn().mockResolvedValue(undefined),
  Headers: globalThis.Headers,
  Request: globalThis.Request,
  Response: globalThis.Response,
}));

jest.mock('@metamask/phishing-controller', () => ({
  C2_DOMAIN_BLOCKLIST_URL:
    'https://client-side-detection.api.cx.metamask.io/v1/request-blocklist',
  METAMASK_STALELIST_URL:
    'https://phishing-detection.api.cx.metamask.io/v1/stalelist',
}));

jest.mock('@metamask/remote-feature-flag-controller', () => ({
  ClientType: { Mobile: 'mobile' },
}));

jest.mock('./Engine/controllers/remote-feature-flag-controller/utils', () => ({
  getFeatureFlagAppDistribution: jest.fn(() => 'main'),
  getFeatureFlagAppEnvironment: jest.fn(() => 'production'),
}));

const BOOTSTRAP_URL =
  'https://client-config-cx.cirrusway.com/v1/config/endpoint-map/china';

// Build-time env vars are inlined by Babel, so tests can override them here.
let mockEndpointMapEnv: Record<string, string | undefined> = {
  bootstrapUrl: BOOTSTRAP_URL,
};

jest.mock('./EndpointMap/config', () => ({
  ...jest.requireActual('./EndpointMap/config'),
  CIRRUSWAY_KEY: 'test-filter',
  readEndpointMapEnv: () => mockEndpointMapEnv,
}));

const mockGetItemSync = jest.fn<string | null, [string]>(() => null);
const mockSetItem = jest.fn().mockResolvedValue(undefined);

jest.mock('../store/storage-wrapper', () => ({
  __esModule: true,
  default: {
    getItemSync: (key: string) => mockGetItemSync(key),
    setItem: (...args: unknown[]) => mockSetItem(...args),
  },
}));

const mockNitroFetch = jest.mocked(nitroFetch);
const mockPrefetchOnAppStart = jest.mocked(prefetchOnAppStart);

const FORGED = { a: ['104.18.32.47'], aaaa: ['2001::'] };
const CLEAN = { a: ['104.18.32.47'], aaaa: ['2606:4700::6810:84e5'] };

const PRICE_URL = 'https://price.api.cx.metamask.io/v3/spot-prices';
const PRICE_URL_CHINA = 'https://price-cx.cirrusway.com/v3/spot-prices';
const PROBE_PATH = '/v1/flags?client=mobile&distribution=main&environment=prod';
const PROBE_DEFAULT = `https://client-config.api.cx.metamask.io${PROBE_PATH}`;
const PROBE_CHINA = `https://client-config-cx.cirrusway.com${PROBE_PATH}`;

const originalFetch = global.fetch;
const resolveHost = jest.fn();

const asUrl = (input: unknown): string =>
  typeof input === 'string' ? input : (input as URL).toString();

async function respond(url: string, reachable: string[]) {
  if (reachable.some((prefix) => url.startsWith(prefix))) {
    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  }
  throw new Error('net::ERR_CONNECTION_RESET');
}

async function installWith(options: {
  dns: typeof FORGED;
  reachable?: string[];
  persisted?: string | null;
}) {
  mockGetItemSync.mockReturnValue(options.persisted ?? null);
  resolveHost.mockResolvedValue(options.dns);
  mockNitroFetch.mockImplementation(async (input) =>
    respond(asUrl(input), options.reachable ?? ['https://']),
  );
  await jest.isolateModulesAsync(async () => {
    await import('./NitroFetchSetup');
  });
}

describe('NitroFetchSetup — endpoint map enabled', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockEndpointMapEnv = { bootstrapUrl: BOOTSTRAP_URL };
    (NativeModules as Record<string, unknown>).DnsResolver = { resolveHost };
  });

  afterEach(() => {
    delete (NativeModules as Record<string, unknown>).DnsResolver;
    global.fetch = originalFetch;
  });

  it('keys direct Cirrusway requests even with mapping disabled', async () => {
    mockEndpointMapEnv = { disabled: 'true' };
    await installWith({ dns: CLEAN });

    await global.fetch(PRICE_URL_CHINA);
    await global.fetch(PRICE_URL);

    const headersFor = (url: string): Headers =>
      new Headers(
        mockNitroFetch.mock.calls.find(
          ([input]) => input === url,
        )?.[1]?.headers,
      );
    expect(headersFor(PRICE_URL_CHINA).get('X-Cirrusway-Key')).toBe(
      'test-filter',
    );
    expect(headersFor(PRICE_URL).has('X-Cirrusway-Key')).toBe(false);
  });

  it('sends CX requests to the China host when DNS is forged', async () => {
    await installWith({ dns: FORGED });

    await global.fetch(PRICE_URL, { method: 'GET' });

    const requested = mockNitroFetch.mock.calls.map(([input]) => asUrl(input));
    expect(requested).toContain(PRICE_URL_CHINA);
    expect(requested).not.toContain(PRICE_URL);
  });

  it('confirms the China map with a probe and never probes the default host', async () => {
    await installWith({ dns: FORGED });

    await global.fetch(PRICE_URL);

    const requested = mockNitroFetch.mock.calls.map(([input]) => asUrl(input));
    expect(requested).toContain(PROBE_CHINA);
    expect(requested).not.toContain(PROBE_DEFAULT);
  });

  it('keeps the original host when DNS is clean and the probe passes', async () => {
    await installWith({ dns: CLEAN });

    await global.fetch(PRICE_URL);

    const requested = mockNitroFetch.mock.calls.map(([input]) => asUrl(input));
    expect(requested).toContain(PROBE_DEFAULT);
    expect(requested).toContain(PRICE_URL);
    expect(requested).not.toContain(PRICE_URL_CHINA);
  });

  it('falls back to the China host when DNS is clean but the default host is unreachable', async () => {
    await installWith({
      dns: CLEAN,
      reachable: ['https://price-cx.cirrusway.com', PROBE_CHINA],
    });

    await global.fetch(PRICE_URL);

    const requested = mockNitroFetch.mock.calls.map(([input]) => asUrl(input));
    expect(requested).toContain(PRICE_URL_CHINA);
    expect(requested).not.toContain(PRICE_URL);
  });

  it('uses the bundled China map without DNS detection when forced to china', async () => {
    mockEndpointMapEnv = { force: 'china' };
    await installWith({ dns: CLEAN });

    await global.fetch(PRICE_URL);

    const requested = mockNitroFetch.mock.calls.map(([input]) => asUrl(input));
    expect(requested).toContain(PRICE_URL_CHINA);
    expect(requested).not.toContain(PRICE_URL);
    expect(resolveHost).not.toHaveBeenCalled();
  });

  it('sends requests to unmapped hosts synchronously and unchanged', async () => {
    await installWith({ dns: FORGED });
    mockNitroFetch.mockClear();

    const pending = global.fetch('https://example.com/api');

    expect(mockNitroFetch).toHaveBeenCalledTimes(1);
    expect(mockNitroFetch.mock.calls[0][0]).toBe('https://example.com/api');
    await pending;
  });

  it('keeps the prefetch key for a request that was rewritten to the China host', async () => {
    await installWith({ dns: FORGED });

    await global.fetch(
      'https://phishing-detection.api.cx.metamask.io/v1/stalelist',
    );

    const call = mockNitroFetch.mock.calls.find(
      ([input]) =>
        asUrl(input) ===
        'https://phishing-detection-cx.cirrusway.com/v1/stalelist',
    );
    expect(call).toBeDefined();
    expect(new Headers(call?.[1]?.headers).get('X-Cirrusway-Key')).toBe(
      'test-filter',
    );
    expect((call?.[1]?.headers as Headers).get('prefetchKey')).toBe(
      'phishing-stalelist',
    );
  });

  it('registers startup prefetches for the persisted China map', async () => {
    await installWith({
      dns: FORGED,
      persisted: JSON.stringify({
        mapId: 'china',
        decidedAt: Date.now(),
        classification: 'forged',
      }),
    });

    expect(mockPrefetchOnAppStart).toHaveBeenCalledWith(
      `https://client-config-cx.cirrusway.com/v1/flags?client=mobile&distribution=main&environment=production`,
      expect.objectContaining({ prefetchKey: 'feature-flags' }),
    );
    expect(mockPrefetchOnAppStart).toHaveBeenCalledWith(
      'https://phishing-detection-cx.cirrusway.com/v1/stalelist',
      expect.objectContaining({ prefetchKey: 'phishing-stalelist' }),
    );
    for (const [, init] of mockPrefetchOnAppStart.mock.calls) {
      expect(init?.redirect).toBe('error');
      expect(new Headers(init?.headers).get('X-Cirrusway-Key')).toBe(
        'test-filter',
      );
    }
  });

  it('persists the chosen map', async () => {
    await installWith({ dns: FORGED });

    await global.fetch(PRICE_URL);

    expect(mockSetItem).toHaveBeenCalledWith(
      'MM_ENDPOINT_MAP_CHOICE',
      expect.stringContaining('"mapId":"china"'),
      { emitEvent: false },
    );
  });

  it('uses bundledChinaMap.json on cold start and refreshes from bootstrap URL when configured', async () => {
    const bootstrapUrl = BOOTSTRAP_URL;
    mockEndpointMapEnv = {
      bootstrapUrl,
      allowedDomains: 'cirrusway.com',
    };
    mockGetItemSync.mockReturnValue(null);
    resolveHost.mockResolvedValue(FORGED);
    mockNitroFetch.mockImplementation(async (input) => {
      const url = asUrl(input);
      if (url === bootstrapUrl) {
        return new Response(
          JSON.stringify({
            data: {
              schemaVersion: '1.0.0',
              version: 'remote-sha-1',
              timestamp: 1_700_000_000_000,
              region: 'china',
              enabled: true,
              hosts: {
                'price.api.cx.metamask.io': {
                  host: 'price-live-cx.cirrusway.com',
                  enabled: true,
                },
              },
            },
          }),
          { status: 200, headers: { ETag: '"china-v1"' } },
        );
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    });

    await jest.isolateModulesAsync(async () => {
      await import('./NitroFetchSetup');
    });

    await global.fetch(PRICE_URL, { method: 'GET' });
    // Let the background remote-config refresh settle and write the ETag cache.
    await new Promise((resolve) => setTimeout(resolve, 0));

    const requested = mockNitroFetch.mock.calls.map(([input]) => asUrl(input));
    // Bundled fallback rewrites price.api.cx.metamask.io -> price-cx.cirrusway.com
    // (or the live refreshed price-live-cx.cirrusway.com).
    expect(
      requested.some(
        (u) =>
          u === PRICE_URL_CHINA ||
          u === 'https://price-live-cx.cirrusway.com/v3/spot-prices',
      ),
    ).toBe(true);
    expect(requested).not.toContain(PRICE_URL);
    expect(requested).toContain(bootstrapUrl);
    expect(mockSetItem).toHaveBeenCalledWith(
      'MM_ENDPOINT_MAP_REMOTE_CACHE',
      expect.stringContaining('"etag":"\\"china-v1\\""'),
      { emitEvent: false },
    );
  });
});
