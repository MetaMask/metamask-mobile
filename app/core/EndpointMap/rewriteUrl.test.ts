import { buildChinaMap, buildEndpointMapConfig, DEFAULT_MAP } from './config';
import { isRewritableUrl, rewriteUrl } from './rewriteUrl';
import type { EndpointMapDefinition } from './types';

const CHINA_MAP = buildChinaMap({
  edgeOneCxSuffix: 'cx.edge.example.com',
  edgeOneMainnetHost: 'Mainnet-RPC.Edge.Example.com',
});

describe('rewriteUrl', () => {
  it('leaves every URL unchanged on the default map', () => {
    const url =
      'https://client-config.api.cx.metamask.io/v1/flags?client=mobile';

    expect(rewriteUrl(url, DEFAULT_MAP)).toBe(url);
  });

  it('rewrites a CX subdomain and keeps its leading labels, path and query', () => {
    expect(
      rewriteUrl(
        'https://price.api.cx.metamask.io/v3/spot-prices?a=1#frag',
        CHINA_MAP,
      ),
    ).toBe('https://price.api.cx.edge.example.com/v3/spot-prices?a=1#frag');
  });

  it('rewrites a single-label CX host', () => {
    expect(rewriteUrl('https://static.cx.metamask.io/a.png', CHINA_MAP)).toBe(
      'https://static.cx.edge.example.com/a.png',
    );
  });

  it('rewrites the websocket gateway and keeps the scheme', () => {
    expect(rewriteUrl('wss://gateway.api.cx.metamask.io/v1', CHINA_MAP)).toBe(
      'wss://gateway.api.cx.edge.example.com/v1',
    );
  });

  it('rewrites mainnet.infura.io and keeps the project path', () => {
    expect(rewriteUrl('https://mainnet.infura.io/v3/abc123', CHINA_MAP)).toBe(
      'https://mainnet-rpc.edge.example.com/v3/abc123',
    );
  });

  it('does not rewrite other Infura subdomains', () => {
    const url = 'https://linea-mainnet.infura.io/v3/abc123';

    expect(rewriteUrl(url, CHINA_MAP)).toBe(url);
  });

  it('keeps an explicit port', () => {
    expect(rewriteUrl('https://api.cx.metamask.io:8443/x', CHINA_MAP)).toBe(
      'https://api.cx.edge.example.com:8443/x',
    );
  });

  it('matches hostnames case-insensitively', () => {
    expect(rewriteUrl('https://API.CX.METAMASK.IO/x', CHINA_MAP)).toBe(
      'https://api.cx.edge.example.com/x',
    );
  });

  it('does not rewrite the bare suffix or look-alike hosts', () => {
    expect(rewriteUrl('https://cx.metamask.io/x', CHINA_MAP)).toBe(
      'https://cx.metamask.io/x',
    );
    expect(
      rewriteUrl('https://evilcx.metamask.io.attacker.com/x', CHINA_MAP),
    ).toBe('https://evilcx.metamask.io.attacker.com/x');
    expect(rewriteUrl('https://notcx.metamask.io/x', CHINA_MAP)).toBe(
      'https://notcx.metamask.io/x',
    );
  });

  it('does not rewrite a URL with userinfo', () => {
    const url = 'https://api.cx.metamask.io@attacker.com/x';

    expect(rewriteUrl(url, CHINA_MAP)).toBe(url);
  });

  it.each([
    'not a url',
    '',
    'https://',
    '/relative/path',
    'data:text/plain,hi',
  ])('passes %p through unchanged', (url) => {
    expect(rewriteUrl(url, CHINA_MAP)).toBe(url);
  });

  it('does not rewrite IPv6 literal hosts', () => {
    const url = 'https://[::1]:8545/rpc';

    expect(rewriteUrl(url, CHINA_MAP)).toBe(url);
  });

  describe('pathPrefix rules', () => {
    const FRONT_MAP: EndpointMapDefinition = {
      id: 'china',
      rules: [
        {
          match: { exact: 'mainnet.infura.io' },
          to: { host: 'front.example.com' },
          pathPrefix: '/infura/',
        },
      ],
    };

    it('prepends the prefix to the path', () => {
      expect(
        rewriteUrl('https://mainnet.infura.io/v3/key?x=1', FRONT_MAP),
      ).toBe('https://front.example.com/infura/v3/key?x=1');
    });

    it('prepends the prefix to a bare host', () => {
      expect(rewriteUrl('https://mainnet.infura.io', FRONT_MAP)).toBe(
        'https://front.example.com/infura/',
      );
      expect(rewriteUrl('https://mainnet.infura.io?x=1', FRONT_MAP)).toBe(
        'https://front.example.com/infura/?x=1',
      );
    });
  });
});

describe('isRewritableUrl', () => {
  it('is true for hosts the map rewrites', () => {
    expect(
      isRewritableUrl('https://price.api.cx.metamask.io/x', CHINA_MAP),
    ).toBe(true);
    expect(isRewritableUrl('https://mainnet.infura.io/v3/k', CHINA_MAP)).toBe(
      true,
    );
  });

  it('is false for other hosts and for the default map', () => {
    expect(isRewritableUrl('https://example.com/x', CHINA_MAP)).toBe(false);
    expect(
      isRewritableUrl('https://price.api.cx.metamask.io/x', DEFAULT_MAP),
    ).toBe(false);
  });
});

describe('buildEndpointMapConfig', () => {
  it('is disabled when no China host is configured', () => {
    expect(buildEndpointMapConfig({}).enabled).toBe(false);
  });

  it('is enabled when a China host is configured', () => {
    expect(
      buildEndpointMapConfig({ edgeOneCxSuffix: '.cx.edge.example.com' })
        .enabled,
    ).toBe(true);
  });

  it('is disabled by the kill switch', () => {
    expect(
      buildEndpointMapConfig({
        edgeOneCxSuffix: '.cx.edge.example.com',
        disabled: 'true',
      }).enabled,
    ).toBe(false);
  });

  it('normalizes a suffix without a leading dot', () => {
    const china = buildChinaMap({ edgeOneCxSuffix: 'cx.edge.example.com' });

    expect(china.rules[0].to.suffix).toBe('.cx.edge.example.com');
  });

  it('accepts only known forced map ids', () => {
    expect(buildEndpointMapConfig({ force: 'china' }).forcedMapId).toBe(
      'china',
    );
    expect(
      buildEndpointMapConfig({ force: 'nope' }).forcedMapId,
    ).toBeUndefined();
  });

  it('uses the configured probe URL', () => {
    expect(
      buildEndpointMapConfig({ probeUrl: 'https://x.cx.metamask.io/health' })
        .probeUrl,
    ).toBe('https://x.cx.metamask.io/health');
  });
});
