import {
  DEFAULT_CHINA_ENDPOINT_MAP_URL,
  parseRemoteEndpointMap,
  rewriteUrl,
} from '@metamask/config-registry-controller/endpoint-map';
import bundledChinaMap from './bundledChinaMap.json';
import {
  DEFAULT_ALLOWED_TARGET_DOMAINS,
  DEFAULT_PROBE_URL,
  buildChinaMap,
  buildEndpointMapConfig,
  parseAllowedTargetDomains,
} from './config';

describe('EndpointMap config', () => {
  describe('parseAllowedTargetDomains', () => {
    it('returns the default allowlist when env is empty', () => {
      expect(parseAllowedTargetDomains(undefined)).toEqual([
        ...DEFAULT_ALLOWED_TARGET_DOMAINS,
      ]);
      expect(parseAllowedTargetDomains('   ')).toEqual([
        ...DEFAULT_ALLOWED_TARGET_DOMAINS,
      ]);
    });

    it('parses, lowercases, and strips leading dots from comma-separated domains', () => {
      expect(
        parseAllowedTargetDomains(' .DIN.DEV , example.org , , .sub.test '),
      ).toEqual(['din.dev', 'example.org', 'sub.test']);
    });
  });

  describe('buildChinaMap', () => {
    it('builds suffix and exact rules from local QA env overrides', () => {
      const map = buildChinaMap({
        edgeOneCxSuffix: 'CX.EDGE.EXAMPLE.COM',
        edgeOneMainnetHost: 'MAINNET-RPC.EXAMPLE.COM',
      });
      expect(map).toEqual({
        id: 'china',
        rules: [
          {
            match: { suffix: '.cx.metamask.io' },
            to: { suffix: '.cx.edge.example.com' },
          },
          {
            match: { exact: 'mainnet.infura.io' },
            to: { host: 'mainnet-rpc.example.com' },
          },
        ],
      });
    });
  });

  describe('buildEndpointMapConfig', () => {
    it('disables the feature when no bootstrap URL or overrides are set', () => {
      const config = buildEndpointMapConfig({});
      expect(config.enabled).toBe(false);
      expect(config.defaultConfigUrl).toBeUndefined();
      expect(config.bootstrapConfigUrl).toBeUndefined();
      expect(config.probeUrl).toBe(DEFAULT_PROBE_URL);
      expect(config.allowedTargetDomains).toEqual([
        ...DEFAULT_ALLOWED_TARGET_DOMAINS,
      ]);
    });

    it('enables remote config loading when bootstrapUrl is set', () => {
      const config = buildEndpointMapConfig({
        bootstrapUrl: 'https://bootstrap.din.dev/v1/config/endpoint-map/china',
      });
      expect(config.enabled).toBe(true);
      expect(config.defaultConfigUrl).toBe(DEFAULT_CHINA_ENDPOINT_MAP_URL);
      expect(config.bootstrapConfigUrl).toBe(
        'https://bootstrap.din.dev/v1/config/endpoint-map/china',
      );
    });

    it('enables the feature with local QA overrides', () => {
      expect(
        buildEndpointMapConfig({ edgeOneCxSuffix: '.cx.edge.example.com' })
          .enabled,
      ).toBe(true);
    });

    it('respects the build-time kill switch even when bootstrapUrl is set', () => {
      expect(
        buildEndpointMapConfig({
          bootstrapUrl:
            'https://bootstrap.din.dev/v1/config/endpoint-map/china',
          disabled: 'true',
        }).enabled,
      ).toBe(false);
    });

    it('reads force and custom probeUrl from env', () => {
      expect(buildEndpointMapConfig({ force: 'china' }).forcedMapId).toBe(
        'china',
      );
      expect(buildEndpointMapConfig({ force: 'china' }).enabled).toBe(true);
      expect(
        buildEndpointMapConfig({ force: 'nope' }).forcedMapId,
      ).toBeUndefined();
      expect(
        buildEndpointMapConfig({ probeUrl: 'https://x.cx.metamask.io/health' })
          .probeUrl,
      ).toBe('https://x.cx.metamask.io/health');
    });
  });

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
        rewriteUrl(
          'https://portfolio.api.cx.metamask.io/v1/tokens',
          parsed.map,
        ),
      ).toBe('https://portfolio-api.din.dev/v1/tokens');
      expect(rewriteUrl('https://mainnet.infura.io/v3/abc', parsed.map)).toBe(
        'https://mainnet-rpc.din.dev/v3/abc',
      );
      expect(
        rewriteUrl('wss://gateway.api.cx.metamask.io/v1', parsed.map),
      ).toBe('wss://gateway-api.din.dev/v1');
      // Disabled Infura chains stay unchanged until toggled on remotely.
      expect(
        rewriteUrl('https://linea-mainnet.infura.io/v3/abc', parsed.map),
      ).toBe('https://linea-mainnet.infura.io/v3/abc');
    });
  });
});
