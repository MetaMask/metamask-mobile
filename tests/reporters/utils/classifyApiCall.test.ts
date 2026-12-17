import { classifyApiCall } from './classifyApiCall';

describe('classifyApiCall', () => {
  it.each([
    // App traffic
    ['GET', 'portfolio.api.cx.metamask.io/v1/accounts', 200, 'app'],
    ['GET', 'price.api.cx.metamask.io/v2/spot-prices', 200, 'app'],
    ['POST', 'mainnet.infura.io/v3/***', 200, 'app'],
    ['POST', 'api.hyperliquid.xyz/info', 200, 'app'],
    ['GET', 'gamma-api.polymarket.com/events', 200, 'app'],
    ['GET', 'localhost:8081/index.bundle', 200, 'app'],

    // Snap traffic (must win over general *.metamask.io app rule)
    ['POST', 'solana-api.metamask.io/v1/rpc', 200, 'snap'],
    ['POST', 'rpc.solana.metamask.io/', 200, 'snap'],
    ['GET', 'btc.api.cx.metamask.io/v1/address', 200, 'snap'],
    ['POST', 'api.mainnet-beta.solana.com/', 200, 'snap'],
    ['GET', 'snaps.metamask.io/registry.json', 200, 'snap'],
    ['GET', 'registry.npmjs.org/@metamask/solana-wallet-snap', 200, 'snap'],

    // Native SDKs
    ['GET', 'u.expo.dev/project-id', 200, 'native_sdk'],
    ['POST', 'sdk.iad-01.braze.com/api/v3/data', 200, 'native_sdk'],
    ['POST', 'api2.branch.io/v1/open', 200, 'native_sdk'],
    ['POST', 'api.segment.io/v1/batch', 200, 'native_sdk'],
    ['GET', 'app.launchdarkly.com/msdk/evalx/users/abc', 200, 'native_sdk'],
    [
      'POST',
      'firebaseinstallations.googleapis.com/v1/projects/mm/installations',
      200,
      'native_sdk',
    ],
    ['POST', 'stationapi.veriff.com/v1/sessions', 200, 'native_sdk'],

    // OS traffic
    ['POST', 'clients2.google.com/time/1/current', 200, 'os'],
    ['GET', 'connectivitycheck.gstatic.com/generate_204', 204, 'os'],
    ['POST', 'play.googleapis.com/log/batch', 200, 'os'],
    ['GET', 'ocsp.digicert.com/', 200, 'os'],
    ['GET', 'captive.apple.com/hotspot-detect.html', 200, 'os'],

    // Proxy tunnel entries (CONNECT or bare host:port status 0 with no path separator)
    ['CONNECT', 'price.api.cx.metamask.io:443', 200, 'proxy_tunnel'],
    ['CONNECT', 'mainnet.infura.io:443', 0, 'proxy_tunnel'],
    ['GET', 'price.api.cx.metamask.io:443', 0, 'proxy_tunnel'],

    // Status-0 failures on origin-only / root-path RPC URLs must NOT be misclassified as proxy_tunnel
    ['POST', 'polygon-rpc.com', 0, 'app'],
    ['POST', 'cloudflare-eth.com', 0, 'app'],
    ['POST', 'polygon-rpc.com/', 0, 'app'],
    ['POST', 'api.mainnet-beta.solana.com/', 0, 'snap'],

    // Test infra
    ['GET', 'localhost:8000/mock', 200, 'test_infra'],
    ['POST', '10.0.2.2:8000/', 200, 'test_infra'],
    ['GET', '10.0.2.2:12345/health-check', 200, 'test_infra'],
    ['GET', 'mobile-api.lambdatest.com/v1/status', 200, 'test_infra'],

    // Telemetry
    ['POST', 'o123.ingest.sentry.io/api/1/envelope/', 200, 'telemetry'],

    // Preflight
    ['OPTIONS', 'portfolio.api.cx.metamask.io/v1/accounts', 204, 'preflight'],
    ['OPTIONS', 'localhost:8000/mock', 204, 'test_infra'],
    ['OPTIONS', 'o123.ingest.sentry.io/api/1/envelope/', 204, 'telemetry'],

    // Explicit unclassified bucket for unknown hosts
    ['GET', 'api.example.com/v1/accounts', 200, 'unclassified'],
    ['GET', 'api.example.com/health-check', 200, 'unclassified'],
    ['GET', 'unknown-third-party.org/data', 0, 'unclassified'],
  ] as const)(
    'classifies %s %s (status %s) as %s',
    (method, url, status, kind) => {
      expect(classifyApiCall(method, url, status)).toBe(kind);
    },
  );
});
