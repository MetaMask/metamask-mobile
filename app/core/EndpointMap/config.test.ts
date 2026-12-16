import {
  DEFAULT_ALLOWED_TARGET_DOMAINS,
  parseRemoteEndpointMap,
  rewriteUrl,
} from '@metamask/config-registry-controller/endpoint-map';
import bundledChinaMap from './bundledChinaMap.json';

describe('bundledChinaMap.json', () => {
  it('parses cleanly against the default target-domain allowlist', () => {
    const parsed = parseRemoteEndpointMap(bundledChinaMap, {
      allowedTargetDomains: DEFAULT_ALLOWED_TARGET_DOMAINS,
      expectedRegion: 'china',
    });

    expect(parsed).toBeDefined();
    if (!parsed) {
      throw new Error('Expected bundledChinaMap.json to parse');
    }
    expect(parsed.enabled).toBe(true);
    expect(parsed.rejectedHosts).toEqual([]);
    expect(parsed.rejectedSuffixRules).toEqual([]);
    expect(
      rewriteUrl('https://portfolio.api.cx.metamask.io/v1/tokens', parsed.map),
    ).toBe('https://portfolio-cx.cirrusway.com/v1/tokens');
    expect(
      rewriteUrl('https://static.cx.metamask.io/api/v1/icon.png', parsed.map),
    ).toBe('https://static-cx.cirrusway.com/api/v1/icon.png');
    expect(rewriteUrl('https://mainnet.infura.io/v3/abc', parsed.map)).toBe(
      'https://mainnet-rpc.cirrusway.com/v3/abc',
    );
    expect(
      rewriteUrl('https://linea-mainnet.infura.io/v3/abc', parsed.map),
    ).toBe('https://linea-mainnet-rpc.cirrusway.com/v3/abc');
    expect(
      rewriteUrl(
        'https://tx-sentinel-linea-mainnet.api.cx.metamask.io/v1/tx',
        parsed.map,
      ),
    ).toBe('https://tx-sentinel-linea-mainnet-cx.cirrusway.com/v1/tx');
    expect(rewriteUrl('wss://gateway.api.cx.metamask.io/v1', parsed.map)).toBe(
      'wss://gateway-cx.cirrusway.com/v1',
    );
    expect(
      rewriteUrl(
        'https://acl.execution.metamask.io/latest/registry.json',
        parsed.map,
      ),
    ).toBe('https://acl-execution-mm.cirrusway.com/latest/registry.json');
    // Disabled hosts stay unchanged until toggled on remotely.
    expect(rewriteUrl('https://xdc-mainnet.infura.io/v3/abc', parsed.map)).toBe(
      'https://xdc-mainnet.infura.io/v3/abc',
    );
    expect(
      rewriteUrl(
        'https://geolocation.api.cx.metamask.io/geolocation',
        parsed.map,
      ),
    ).toBe('https://geolocation.api.cx.metamask.io/geolocation');
  });
});
