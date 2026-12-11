import { CLIENT_CONFIG_HOST, ENDPOINT_MAP_PATH } from './config';

jest.mock('./config', () => ({
  ...jest.requireActual('./config'),
  readEndpointMapEnv: () => ({ bootstrapHosts: 'cn-config.metamask.io' }),
}));

const mockResolveHost = jest.fn();
jest.mock('./dnsResolver', () => ({
  resolveHost: (...args: unknown[]) => mockResolveHost(...args),
}));

jest.mock('./triggers', () => ({
  isDeviceOnline: () => true,
  subscribeToNetworkTriggers: () => jest.fn(),
  subscribeToForeground: () => jest.fn(),
}));

const mockStorage = new Map<string, string>();
jest.mock('../../store/storage-wrapper', () => ({
  __esModule: true,
  default: {
    getItemSync: (key: string) => mockStorage.get(key) ?? null,
    setItem: async (key: string, value: string) => {
      mockStorage.set(key, value);
    },
  },
}));

const FORGED = { a: ['104.18.32.47'], aaaa: ['2001::'] };
const BOOTSTRAP_URL = `https://cn-config.metamask.io${ENDPOINT_MAP_PATH}`;
const PROBE_CHINA =
  'https://cn-config.metamask.io/v1/flags?client=mobile&distribution=main&environment=prod';
const REMOTE_DOCUMENT = {
  schemaVersion: '1.0.0',
  enabled: true,
  maps: {
    china: {
      rules: [
        {
          match: { suffix: '.cx.metamask.io' },
          to: { suffix: '.cn.metamask.io' },
        },
      ],
    },
  },
  version: 'abc',
  timestamp: 2000,
};

async function flush(times = 50): Promise<void> {
  for (let index = 0; index < times; index++) {
    // eslint-disable-next-line no-await-in-loop
    await Promise.resolve();
  }
}

describe('startEndpointMap', () => {
  it('loads the registry map through the bootstrap host and turns the China map on', async () => {
    mockResolveHost.mockResolvedValue(FORGED);
    const fetch = jest.fn(async (url: string) => {
      if (url === BOOTSTRAP_URL) {
        return new Response(JSON.stringify({ data: REMOTE_DOCUMENT }), {
          status: 200,
          headers: { etag: '"e1"' },
        });
      }
      if (url === PROBE_CHINA) {
        return new Response('{}', { status: 200 });
      }
      throw new Error('Network request failed');
    });

    const {
      endpointMapLoader,
      endpointMapService,
      setEndpointMapProbeFetch,
      startEndpointMap,
    } = await import('./endpointMapInstance');
    setEndpointMapProbeFetch(fetch);

    // The bundled snapshot is disabled, so the app starts on the default map.
    expect(endpointMapService.isEnabled()).toBe(false);

    startEndpointMap();
    await flush();

    expect(fetch).toHaveBeenCalledWith(BOOTSTRAP_URL, expect.anything());
    expect(fetch).not.toHaveBeenCalledWith(
      `https://${CLIENT_CONFIG_HOST}${ENDPOINT_MAP_PATH}`,
      expect.anything(),
    );
    expect(endpointMapLoader.getSource()).toBe('remote');
    expect(endpointMapService.isEnabled()).toBe(true);
    expect(endpointMapService.getActiveMapId()).toBe('china');
    expect(
      endpointMapService.rewrite('https://price.api.cx.metamask.io/v3/x'),
    ).toBe('https://price.api.cn.metamask.io/v3/x');
    expect(
      endpointMapService.rewrite(`https://${CLIENT_CONFIG_HOST}/v1/flags`),
    ).toBe('https://cn-config.metamask.io/v1/flags');
    expect(
      JSON.parse(mockStorage.get('MM_ENDPOINT_MAP_REMOTE') ?? '{}'),
    ).toEqual(
      expect.objectContaining({
        document: REMOTE_DOCUMENT,
        etag: '"e1"',
        bootstrapHost: 'cn-config.metamask.io',
      }),
    );
  });
});
