import {
  CLIENT_CONFIG_HOST,
  ENDPOINT_MAP_PATH,
  REMOTE_FETCH_TIMEOUT_MS,
  REMOTE_REFRESH_INTERVAL_MS,
  REMOTE_RETRY_INTERVAL_MS,
  type EndpointMapConfig,
  type EndpointMapEnv,
} from './config';
import type { ProbeResponse } from './EndpointMapService';
import {
  RemoteEndpointMapLoader,
  getEndpointMapHosts,
  type EndpointMapTarget,
  type RemoteEndpointMapLoaderDeps,
} from './remoteEndpointMap';
import type {
  DnsClassification,
  EndpointMapDocument,
  PersistedRemoteEndpointMap,
} from './types';

const BOOTSTRAP_1 = 'cn-config-1.metamask.io';
const BOOTSTRAP_2 = 'cn-config-2.metamask.io';
const ENV: EndpointMapEnv = { bootstrapHosts: `${BOOTSTRAP_1},${BOOTSTRAP_2}` };

const DEFAULT_URL = `https://${CLIENT_CONFIG_HOST}${ENDPOINT_MAP_PATH}`;
const BOOTSTRAP_1_URL = `https://${BOOTSTRAP_1}${ENDPOINT_MAP_PATH}`;
const BOOTSTRAP_2_URL = `https://${BOOTSTRAP_2}${ENDPOINT_MAP_PATH}`;

const SNAPSHOT: EndpointMapDocument = {
  schemaVersion: '1.0.0',
  enabled: false,
  maps: { china: { rules: [] } },
};

function createDocument(
  timestamp: number,
  overrides: Partial<EndpointMapDocument> = {},
): EndpointMapDocument {
  return {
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
    version: `v${timestamp}`,
    timestamp,
    ...overrides,
  };
}

type Reply =
  | { status: number; body?: unknown; etag?: string }
  | 'network-error'
  | 'hang';

async function respond(
  reply: Reply,
  signal: AbortSignal,
): Promise<ProbeResponse> {
  if (reply === 'network-error') {
    throw new Error('Network request failed');
  }
  if (reply === 'hang') {
    return new Promise((_resolve, reject) => {
      signal.addEventListener('abort', () =>
        reject(Object.assign(new Error('aborted'), { name: 'AbortError' })),
      );
    });
  }
  return {
    status: reply.status,
    json: async () => reply.body,
    headers: {
      get: (name: string) => (name === 'etag' ? (reply.etag ?? null) : null),
    },
  };
}

function setup(
  options: {
    env?: EndpointMapEnv;
    dns?: DnsClassification | Error;
    replies?: Record<string, Reply>;
    persisted?: PersistedRemoteEndpointMap | string;
    snapshot?: unknown;
    publicKeys?: Record<string, string>;
  } = {},
) {
  const stored = {
    value:
      typeof options.persisted === 'string'
        ? options.persisted
        : options.persisted
          ? JSON.stringify(options.persisted)
          : null,
  };
  const nowRef = { value: 1_000_000 };
  const applied: EndpointMapConfig[] = [];
  const errors: [Error, string][] = [];
  let onForeground: (() => void) | undefined;
  const unsubscribe = jest.fn();

  const fetch = jest.fn(
    async (
      url: string,
      init: { signal: AbortSignal; headers: Record<string, string> },
    ) => respond(options.replies?.[url] ?? 'network-error', init.signal),
  );
  const getDnsClassification = jest.fn(async () => {
    const dns = options.dns ?? 'clean';
    if (dns instanceof Error) {
      throw dns;
    }
    return dns;
  });

  const deps: RemoteEndpointMapLoaderDeps = {
    env: options.env ?? ENV,
    bundledSnapshot: options.snapshot ?? SNAPSHOT,
    publicKeys: options.publicKeys ?? {},
    fetch,
    storage: {
      read: () => stored.value,
      write: (value) => {
        stored.value = value;
      },
    },
    subscribeForeground: (handler) => {
      onForeground = handler;
      return unsubscribe;
    },
    now: () => nowRef.value,
    onError: (error, context) => errors.push([error, context]),
  };

  const target: EndpointMapTarget = {
    getDnsClassification,
    updateConfig: (config) => applied.push(config),
  };
  const loader = new RemoteEndpointMapLoader(deps);

  return {
    loader,
    target,
    /** Starts the loader and waits for its first fetch. */
    run: async () => {
      loader.start(target);
      await loader.refresh();
    },
    fetch,
    getDnsClassification,
    stored,
    nowRef,
    applied,
    errors,
    unsubscribe,
    foreground: () => {
      if (!onForeground) {
        throw new Error('loader not started');
      }
      onForeground();
    },
    fetchedUrls: () => fetch.mock.calls.map(([url]) => url),
    persisted: (): PersistedRemoteEndpointMap | undefined =>
      stored.value ? JSON.parse(stored.value) : undefined,
  };
}

async function flush(times = 20): Promise<void> {
  for (let index = 0; index < times; index++) {
    // eslint-disable-next-line no-await-in-loop
    await Promise.resolve();
  }
}

describe('getEndpointMapHosts', () => {
  it('tries the default host first when DNS is clean', () => {
    expect(getEndpointMapHosts('clean', [BOOTSTRAP_1, BOOTSTRAP_2])).toEqual([
      CLIENT_CONFIG_HOST,
      BOOTSTRAP_1,
      BOOTSTRAP_2,
    ]);
  });

  it('tries the bootstrap hosts first when DNS is inconclusive', () => {
    expect(getEndpointMapHosts('inconclusive', [BOOTSTRAP_1])).toEqual([
      BOOTSTRAP_1,
      CLIENT_CONFIG_HOST,
    ]);
  });

  it('never tries the default host when DNS is forged', () => {
    expect(getEndpointMapHosts('forged', [BOOTSTRAP_1, BOOTSTRAP_2])).toEqual([
      BOOTSTRAP_1,
      BOOTSTRAP_2,
    ]);
  });
});

describe('RemoteEndpointMapLoader', () => {
  describe('initial map', () => {
    it('uses the bundled snapshot when nothing is persisted', () => {
      const { loader } = setup();

      expect(loader.getSource()).toBe('snapshot');
      expect(loader.buildConfig().enabled).toBe(false);
    });

    it('uses the persisted map when it is newer than the snapshot', () => {
      const document = createDocument(2000);
      const { loader } = setup({
        snapshot: createDocument(1000),
        persisted: { document, fetchedAt: 1, bootstrapHost: BOOTSTRAP_2 },
      });

      expect(loader.getSource()).toBe('persisted');
      expect(loader.getDocument()).toEqual(document);
      expect(loader.buildConfig().maps.china.rules[0].to).toEqual({
        host: BOOTSTRAP_2,
      });
    });

    it('uses a newer bundled snapshot after an app update', () => {
      const snapshot = createDocument(3000);
      const { loader } = setup({
        snapshot,
        persisted: { document: createDocument(2000), fetchedAt: 1 },
      });

      expect(loader.getSource()).toBe('snapshot');
      expect(loader.getDocument()).toEqual(snapshot);
    });

    it('ignores a corrupt or invalid persisted map', () => {
      expect(setup({ persisted: '{not json' }).loader.getSource()).toBe(
        'snapshot',
      );
      expect(
        setup({
          persisted: {
            document: createDocument(2000, {
              maps: {
                china: {
                  rules: [
                    {
                      match: { exact: 'price.api.cx.metamask.io' },
                      to: { host: 'evil.example.com' },
                    },
                  ],
                },
              },
            }),
            fetchedAt: 1,
          },
        }).loader.getSource(),
      ).toBe('snapshot');
    });

    it('ignores a persisted unsigned map once public keys are bundled', () => {
      const { loader } = setup({
        persisted: { document: createDocument(2000), fetchedAt: 1 },
        publicKeys: { k: '00'.repeat(32) },
      });

      expect(loader.getSource()).toBe('snapshot');
    });

    it('reports an invalid bundled snapshot and stays off', () => {
      const { loader, errors } = setup({ snapshot: { nope: true } });

      expect(loader.getSource()).toBe('none');
      expect(loader.buildConfig().enabled).toBe(false);
      expect(errors[0][1]).toBe('snapshot');
    });
  });

  describe('refresh', () => {
    it('loads from the default host when DNS is clean, persists and applies it', async () => {
      const document = createDocument(2000);
      const harness = setup({
        replies: {
          [DEFAULT_URL]: {
            status: 200,
            body: { data: document },
            etag: '"e1"',
          },
        },
      });

      await harness.run();

      expect(harness.fetchedUrls()).toEqual([DEFAULT_URL]);
      expect(harness.loader.getSource()).toBe('remote');
      expect(harness.persisted()).toEqual({
        document,
        etag: '"e1"',
        fetchedAt: harness.nowRef.value,
      });
      expect(harness.applied).toHaveLength(1);
      expect(harness.applied[0].enabled).toBe(true);
      expect(harness.applied[0].maps.china.rules[0].to).toEqual({
        host: BOOTSTRAP_1,
      });
    });

    it('falls back to the next bootstrap host and pins client-config to it', async () => {
      const harness = setup({
        dns: 'forged',
        replies: {
          [BOOTSTRAP_1_URL]: 'network-error',
          [BOOTSTRAP_2_URL]: {
            status: 200,
            body: { data: createDocument(2000) },
          },
        },
      });

      await harness.run();

      expect(harness.fetchedUrls()).toEqual([BOOTSTRAP_1_URL, BOOTSTRAP_2_URL]);
      expect(harness.persisted()?.bootstrapHost).toBe(BOOTSTRAP_2);
      expect(harness.applied[0].maps.china.rules[0].to).toEqual({
        host: BOOTSTRAP_2,
      });
    });

    it('never contacts the default host when DNS is forged', async () => {
      const harness = setup({ dns: 'forged' });

      await harness.run();

      expect(harness.fetchedUrls()).not.toContain(DEFAULT_URL);
    });

    it('treats a DNS lookup error as inconclusive', async () => {
      const harness = setup({ dns: new Error('boom') });

      await harness.run();

      expect(harness.fetchedUrls()).toEqual([
        BOOTSTRAP_1_URL,
        BOOTSTRAP_2_URL,
        DEFAULT_URL,
      ]);
    });

    it('accepts a bare document without the data envelope', async () => {
      const harness = setup({
        replies: { [DEFAULT_URL]: { status: 200, body: createDocument(2000) } },
      });

      await harness.run();

      expect(harness.loader.getSource()).toBe('remote');
    });

    it('moves to the next host on a non-200 status', async () => {
      const harness = setup({
        replies: {
          [DEFAULT_URL]: { status: 503 },
          [BOOTSTRAP_1_URL]: {
            status: 200,
            body: { data: createDocument(2000) },
          },
        },
      });

      await harness.run();

      expect(harness.fetchedUrls()).toEqual([DEFAULT_URL, BOOTSTRAP_1_URL]);
      expect(harness.loader.getSource()).toBe('remote');
    });

    it('times out a hanging host and moves on', async () => {
      jest.useFakeTimers();
      try {
        const harness = setup({
          replies: {
            [DEFAULT_URL]: 'hang',
            [BOOTSTRAP_1_URL]: {
              status: 200,
              body: { data: createDocument(2000) },
            },
          },
        });

        const done = harness.run();
        await flush();
        jest.advanceTimersByTime(REMOTE_FETCH_TIMEOUT_MS);
        await done;

        expect(harness.fetchedUrls()).toEqual([DEFAULT_URL, BOOTSTRAP_1_URL]);
        expect(harness.loader.getSource()).toBe('remote');
      } finally {
        jest.useRealTimers();
      }
    });

    it('sends the persisted ETag and keeps the map on 304', async () => {
      const document = createDocument(2000);
      const harness = setup({
        persisted: { document, etag: '"e1"', fetchedAt: 1 },
        replies: { [DEFAULT_URL]: { status: 304 } },
      });

      await harness.run();

      expect(harness.fetch.mock.calls[0][1].headers['if-none-match']).toBe(
        '"e1"',
      );
      expect(harness.loader.getDocument()).toEqual(document);
      expect(harness.applied).toHaveLength(0);
    });

    it('re-pins client-config when a 304 comes from another bootstrap host', async () => {
      const harness = setup({
        dns: 'forged',
        persisted: {
          document: createDocument(2000),
          etag: '"e1"',
          fetchedAt: 1,
          bootstrapHost: BOOTSTRAP_1,
        },
        replies: { [BOOTSTRAP_2_URL]: { status: 304 } },
      });

      await harness.run();

      expect(harness.persisted()?.bootstrapHost).toBe(BOOTSTRAP_2);
      expect(harness.applied[0].maps.china.rules[0].to).toEqual({
        host: BOOTSTRAP_2,
      });
    });

    it('does not send an ETag for the bundled snapshot', async () => {
      const harness = setup();

      await harness.run();

      expect(harness.fetch.mock.calls[0][1].headers['if-none-match']).toBe(
        undefined,
      );
    });

    it('rejects a document with a target outside MetaMask-owned domains and keeps the current map', async () => {
      const current = createDocument(2000);
      const harness = setup({
        persisted: { document: current, fetchedAt: 1 },
        replies: {
          [DEFAULT_URL]: {
            status: 200,
            body: {
              data: createDocument(3000, {
                maps: {
                  china: {
                    rules: [
                      {
                        match: { exact: 'price.api.cx.metamask.io' },
                        to: { host: 'evil.example.com' },
                      },
                    ],
                  },
                },
              }),
            },
          },
        },
      });

      await harness.run();

      expect(harness.loader.getDocument()).toEqual(current);
      expect(harness.applied).toHaveLength(0);
      expect(harness.errors.map(([, context]) => context)).toContain(
        'validate',
      );
    });

    it('rejects an unsigned document once public keys are bundled', async () => {
      const harness = setup({
        publicKeys: { k: '00'.repeat(32) },
        replies: {
          [DEFAULT_URL]: { status: 200, body: { data: createDocument(2000) } },
        },
      });

      await harness.run();

      expect(harness.loader.getSource()).toBe('snapshot');
      expect(harness.applied).toHaveLength(0);
    });

    it('rejects a document older than the current one', async () => {
      const harness = setup({
        persisted: { document: createDocument(2000), fetchedAt: 1 },
        replies: {
          [DEFAULT_URL]: { status: 200, body: { data: createDocument(1000) } },
        },
      });

      await harness.run();

      expect(harness.loader.getDocument()?.timestamp).toBe(2000);
      expect(harness.applied).toHaveLength(0);
    });

    it('shares one request between concurrent calls', async () => {
      const harness = setup({
        replies: {
          [DEFAULT_URL]: { status: 200, body: { data: createDocument(2000) } },
        },
      });

      harness.loader.start(harness.target);
      await Promise.all([harness.loader.refresh(), harness.loader.refresh()]);

      expect(harness.fetch).toHaveBeenCalledTimes(1);
    });
  });

  describe('start and refreshIfDue', () => {
    it('fetches on start and subscribes to foreground', async () => {
      const harness = setup({
        replies: {
          [DEFAULT_URL]: { status: 200, body: { data: createDocument(2000) } },
        },
      });

      harness.loader.start(harness.target);
      await flush();

      expect(harness.fetch).toHaveBeenCalledTimes(1);
      harness.loader.stop();
      expect(harness.unsubscribe).toHaveBeenCalled();
    });

    it('does nothing while the MM_EDGEONE_* override is set', async () => {
      const harness = setup({
        env: { ...ENV, edgeOneCxSuffix: '.cx.edge.example.com' },
      });

      harness.loader.start(harness.target);
      await flush();

      expect(harness.fetch).not.toHaveBeenCalled();
      expect(() => harness.foreground()).toThrow('loader not started');
    });

    it('refetches on foreground only after the refresh interval', async () => {
      const harness = setup({
        replies: {
          [DEFAULT_URL]: { status: 200, body: { data: createDocument(2000) } },
        },
      });
      harness.loader.start(harness.target);
      await flush();

      harness.nowRef.value += REMOTE_REFRESH_INTERVAL_MS - 1;
      harness.foreground();
      await flush();
      expect(harness.fetch).toHaveBeenCalledTimes(1);

      harness.nowRef.value += 1;
      harness.foreground();
      await flush();
      expect(harness.fetch).toHaveBeenCalledTimes(2);
    });

    it('retries a failed fetch on foreground after the retry interval', async () => {
      const harness = setup({ env: { bootstrapHosts: '' } });
      harness.loader.start(harness.target);
      await flush();
      expect(harness.fetch).toHaveBeenCalledTimes(1);

      harness.nowRef.value += REMOTE_RETRY_INTERVAL_MS - 1;
      harness.foreground();
      await flush();
      expect(harness.fetch).toHaveBeenCalledTimes(1);

      harness.nowRef.value += 1;
      harness.foreground();
      await flush();
      expect(harness.fetch).toHaveBeenCalledTimes(2);
    });
  });
});
