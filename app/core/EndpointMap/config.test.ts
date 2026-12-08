import {
  CLIENT_CONFIG_HOST,
  DEFAULT_PROBE_URL,
  buildEndpointMapConfig,
  isAllowedTargetHost,
  parseBootstrapHosts,
} from './config';
import { rewriteUrl } from './rewriteUrl';
import type { EndpointMapDocument, HostRule } from './types';

const SUFFIX_RULE: HostRule = {
  match: { suffix: '.cx.metamask.io' },
  to: { suffix: '.cn.metamask.io' },
};

function createDocument(
  overrides: Partial<EndpointMapDocument> = {},
): EndpointMapDocument {
  return {
    schemaVersion: '1.0.0',
    enabled: true,
    maps: { china: { rules: [SUFFIX_RULE] } },
    ...overrides,
  };
}

const BOOTSTRAP_ENV = {
  bootstrapHosts: 'cn-config-1.metamask.io, cn-config-2.metamask.io',
};

describe('isAllowedTargetHost', () => {
  it.each([
    ['cn.metamask.io', true],
    ['price.api.cn.metamask.io', true],
    ['CN.MetaMask.io', true],
    ['metamask.io', true],
    ['evilmetamask.io', false],
    ['metamask.io.example.com', false],
    ['price.api.cx.metamask.io', false],
    ['mainnet.infura.io', false],
    ['example.com', false],
  ])('%s -> %s', (host, expected) => {
    expect(isAllowedTargetHost(host)).toBe(expected);
  });
});

describe('parseBootstrapHosts', () => {
  it('keeps order, trims, lowercases and drops duplicates', () => {
    expect(
      parseBootstrapHosts({
        bootstrapHosts:
          ' CN-Config-1.metamask.io,cn-config-2.metamask.io,,cn-config-1.metamask.io',
      }),
    ).toEqual(['cn-config-1.metamask.io', 'cn-config-2.metamask.io']);
  });

  it('drops hosts outside MetaMask-owned domains', () => {
    expect(
      parseBootstrapHosts({
        bootstrapHosts:
          'cn.example.com,client-config.api.cx.metamask.io,cn.metamask.io',
      }),
    ).toEqual(['cn.metamask.io']);
  });

  it('returns nothing when unset', () => {
    expect(parseBootstrapHosts({})).toEqual([]);
  });
});

describe('buildEndpointMapConfig with a registry document', () => {
  it('puts the pinned client-config rule before the registry rules', () => {
    const config = buildEndpointMapConfig(BOOTSTRAP_ENV, {
      document: createDocument(),
    });

    expect(config.enabled).toBe(true);
    expect(config.maps.china.rules).toEqual([
      {
        match: { exact: CLIENT_CONFIG_HOST },
        to: { host: 'cn-config-1.metamask.io' },
      },
      SUFFIX_RULE,
    ]);
    expect(
      rewriteUrl(`https://${CLIENT_CONFIG_HOST}/v1/flags`, config.maps.china),
    ).toBe('https://cn-config-1.metamask.io/v1/flags');
    expect(
      rewriteUrl('https://price.api.cx.metamask.io/v3/x', config.maps.china),
    ).toBe('https://price.api.cn.metamask.io/v3/x');
  });

  it('pins the bootstrap host that last served the map', () => {
    const config = buildEndpointMapConfig(BOOTSTRAP_ENV, {
      document: createDocument(),
      bootstrapHost: 'cn-config-2.metamask.io',
    });

    expect(config.maps.china.rules[0].to).toEqual({
      host: 'cn-config-2.metamask.io',
    });
  });

  it('ignores a remembered bootstrap host that this build no longer bundles', () => {
    const config = buildEndpointMapConfig(BOOTSTRAP_ENV, {
      document: createDocument(),
      bootstrapHost: 'cn-config-old.metamask.io',
    });

    expect(config.maps.china.rules[0].to).toEqual({
      host: 'cn-config-1.metamask.io',
    });
  });

  it('is off when the document is disabled', () => {
    const config = buildEndpointMapConfig(BOOTSTRAP_ENV, {
      document: createDocument({ enabled: false }),
    });

    expect(config.enabled).toBe(false);
  });

  it('is off without a document', () => {
    expect(buildEndpointMapConfig(BOOTSTRAP_ENV).enabled).toBe(false);
  });

  it('is off with the kill switch', () => {
    const config = buildEndpointMapConfig(
      { ...BOOTSTRAP_ENV, disabled: 'true' },
      { document: createDocument() },
    );

    expect(config.enabled).toBe(false);
  });

  it('stays on with only registry rules when no bootstrap host is bundled', () => {
    const config = buildEndpointMapConfig({}, { document: createDocument() });

    expect(config.enabled).toBe(true);
    expect(config.maps.china.rules).toEqual([SUFFIX_RULE]);
  });

  it('uses the document probe URL unless the env sets one', () => {
    const probeUrl = 'https://digest.api.cx.metamask.io/health';
    const document = createDocument({ probeUrl });

    expect(buildEndpointMapConfig(BOOTSTRAP_ENV, { document }).probeUrl).toBe(
      probeUrl,
    );
    expect(
      buildEndpointMapConfig(
        { ...BOOTSTRAP_ENV, probeUrl: 'https://x.cx.metamask.io/h' },
        { document },
      ).probeUrl,
    ).toBe('https://x.cx.metamask.io/h');
    expect(
      buildEndpointMapConfig(BOOTSTRAP_ENV, { document: createDocument() })
        .probeUrl,
    ).toBe(DEFAULT_PROBE_URL);
  });

  it('lets the MM_EDGEONE_* override win over the registry document', () => {
    const config = buildEndpointMapConfig(
      { ...BOOTSTRAP_ENV, edgeOneCxSuffix: '.cx.edge.example.com' },
      { document: createDocument({ enabled: false }) },
    );

    expect(config.enabled).toBe(true);
    expect(config.maps.china.rules).toEqual([
      {
        match: { suffix: '.cx.metamask.io' },
        to: { suffix: '.cx.edge.example.com' },
      },
    ]);
  });
});
