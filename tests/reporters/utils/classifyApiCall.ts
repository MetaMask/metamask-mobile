import type { ApiKind } from '../types';

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '10.0.2.2']);
const TEST_INFRA_PORT = '8000';
const TEST_INFRA_DOMAINS = ['lambdatest.com', 'hyperexecute.cloud'];

const TELEMETRY_DOMAINS = ['ingest.sentry.io', 'sentry.io'];

const OS_EXACT_HOSTS = new Set([
  'clients1.google.com',
  'clients2.google.com',
  'clients3.google.com',
  'clients4.google.com',
  'clients5.google.com',
  'clients6.google.com',
  'connectivitycheck.gstatic.com',
  'connectivitycheck.android.com',
  'android.clients.google.com',
  'android.apis.google.com',
  'mtalk.google.com',
  'play.googleapis.com',
  'android.googleapis.com',
  'www.googleapis.com',
  'update.googleapis.com',
  'safebrowsing.googleapis.com',
  'device-provisioning.googleapis.com',
  'ota.googlezip.net',
  'time.android.com',
  'dl.google.com',
  'checkin.gstatic.com',
  'www.gstatic.com',
  'fonts.gstatic.com',
  'pki.goog',
  'ocsp.pki.goog',
  'crl.pki.goog',
]);

const OS_DOMAINS = [
  'gvt1.com',
  'gvt2.com',
  'apple.com',
  'icloud.com',
  'mzstatic.com',
  'aaplimg.com',
];

const NATIVE_SDK_EXACT_HOSTS = new Set([
  'u.expo.dev',
  'exp.host',
  'api.segment.io',
  'cdn-settings.segment.com',
  'fcmregistrations.googleapis.com',
  'firebaselogging-pa.googleapis.com',
  'firebaseinstallations.googleapis.com',
  'fcm.googleapis.com',
  'firebase-settings.crashlytics.com',
  'reports.crashlytics.com',
  'app-measurement.com',
]);

const NATIVE_SDK_DOMAINS = [
  'expo.dev',
  'braze.com',
  'braze.eu',
  'branch.io',
  'app.link',
  'segment.io',
  'segment.com',
  'launchdarkly.com',
  'firebaseio.com',
  'firebaseinstallations.googleapis.com',
  'fcm.googleapis.com',
  'crashlytics.com',
  'app-measurement.com',
  'veriff.me',
  'veriff.com',
  'intercom.io',
  'intercomcdn.com',
  'appsflyer.com',
  'mixpanel.com',
  'datadoghq.com',
];

const SNAP_EXACT_HOSTS = new Set([
  'solana-api.metamask.io',
  'btc.api.cx.metamask.io',
  'tron.api.cx.metamask.io',
  'snaps.metamask.io',
  'snaps.consensys.io',
  'api.mainnet-beta.solana.com',
  'api.trongrid.io',
  'registry.npmjs.org',
]);

const SNAP_DOMAINS = [
  'solana.metamask.io',
  'btc.metamask.io',
  'bitcoin.metamask.io',
  'tron.metamask.io',
  'sui.metamask.io',
  'starknet.metamask.io',
  'solana.com',
  'helius-rpc.com',
  'jup.ag',
  'mempool.space',
  'blockstream.info',
  'trongrid.io',
];

const APP_DOMAINS = [
  'metamask.io',
  'metamask.com',
  'metamask.network',
  'consensys.io',
  'consensys.net',
  'infura.io',
  'linea.build',
  'quiknode.pro',
  'alchemy.com',
  'ankr.com',
  'cloudflare-eth.com',
  'publicnode.com',
  'llamarpc.com',
  'drpc.org',
  'blastapi.io',
  'base.org',
  'optimism.io',
  'arbitrum.io',
  'polygon-rpc.com',
  'avax.network',
  'binance.org',
  'hyperliquid.xyz',
  'polymarket.com',
  'baanx.com',
  'idos.network',
  'web3auth.io',
  'tor.us',
  'openlogin.com',
  'coingecko.com',
  'uniswap.org',
  '1inch.io',
  '0x.org',
  'lifi.li',
  'li.quest',
  'socket.tech',
  'blockaid.io',
  'ens.domains',
  'dweb.link',
  'ipfs.io',
  'pinata.cloud',
  'arweave.net',
  'onramper.com',
  'transak.com',
  'moonpay.com',
  'sardine.ai',
  'mercuryo.io',
  'banxa.com',
];

function matchesDomain(host: string, domains: readonly string[]): boolean {
  return domains.some(
    (domain) => host === domain || host.endsWith(`.${domain}`),
  );
}

/**
 * Labels a request by source so app traffic is separated from snaps, native
 * SDKs, OS traffic, proxy tunnel entries, and test/telemetry noise. Unrecognized
 * hosts are labelled `unclassified` instead of silently defaulting to `app`.
 *
 * Precedence:
 * proxy_tunnel > test_infra > telemetry > preflight > native_sdk > os > snap > app > unclassified
 *
 * @param method - Upper-cased HTTP method.
 * @param sanitizedUrl - Output of `sanitizeApiCallUrl` (`host[:port]/path`).
 * @param status - Optional HTTP response status from the HAR entry.
 */
export function classifyApiCall(
  method: string,
  sanitizedUrl: string,
  status?: number,
): ApiKind {
  const normalizedMethod = method.toUpperCase();
  const [authority, ...pathSegments] = sanitizedUrl.split('/');
  const hostWithPort = authority.slice(authority.lastIndexOf('@') + 1);
  const [host, port] = hostWithPort.toLowerCase().split(':');
  const hasPathSeparator = sanitizedUrl.includes('/');
  const isBareHostWithPort = !hasPathSeparator && Boolean(port);

  if (normalizedMethod === 'CONNECT' || (status === 0 && isBareHostWithPort)) {
    return 'proxy_tunnel';
  }

  if (
    (LOCAL_HOSTS.has(host) &&
      (port === TEST_INFRA_PORT || pathSegments.includes('health-check'))) ||
    matchesDomain(host, TEST_INFRA_DOMAINS)
  ) {
    return 'test_infra';
  }

  if (matchesDomain(host, TELEMETRY_DOMAINS)) {
    return 'telemetry';
  }

  if (normalizedMethod === 'OPTIONS') {
    return 'preflight';
  }

  if (
    NATIVE_SDK_EXACT_HOSTS.has(host) ||
    matchesDomain(host, NATIVE_SDK_DOMAINS)
  ) {
    return 'native_sdk';
  }

  if (
    OS_EXACT_HOSTS.has(host) ||
    matchesDomain(host, OS_DOMAINS) ||
    host.startsWith('ocsp.') ||
    host.startsWith('crl.')
  ) {
    return 'os';
  }

  if (SNAP_EXACT_HOSTS.has(host) || matchesDomain(host, SNAP_DOMAINS)) {
    return 'snap';
  }

  if (
    matchesDomain(host, APP_DOMAINS) ||
    (LOCAL_HOSTS.has(host) && port === '8081')
  ) {
    return 'app';
  }

  return 'unclassified';
}
