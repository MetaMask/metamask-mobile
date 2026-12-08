import type {
  EndpointMapDefinition,
  EndpointMapDocument,
  EndpointMapId,
  HostRule,
} from './types';

/** Hosts whose DNS answers are inspected to detect forged results. */
export const DNS_PROBE_HOSTNAMES: readonly string[] = [
  'client-config.api.cx.metamask.io',
  'accounts.api.cx.metamask.io',
];

/** Timeout for one DNS lookup. Must stay well below `GATE_TIMEOUT_MS`. */
export const DNS_LOOKUP_TIMEOUT_MS = 800;

/** Timeout for the confirmation request against one map. */
export const PROBE_TIMEOUT_MS = 2500;

/** Longest a mapped request waits for a decision before using the current map. */
export const GATE_TIMEOUT_MS = 1500;

/** Network changes closer together than this are coalesced into one decision. */
export const DEBOUNCE_MS = 400;

/** A confirmed choice younger than this skips the HTTP probe when DNS is unchanged. */
export const CHOICE_TTL_MS = 10 * 60 * 1000;

/** Request-failure trigger: failures needed inside the window to try the China map. */
export const FAILURE_THRESHOLD = 2;
export const FAILURE_WINDOW_MS = 10 * 1000;
/** Minimum time between failure-triggered probes of the China map. */
export const FAILURE_COOLDOWN_MS = 30 * 1000;

export const PERSISTENCE_KEY = 'MM_ENDPOINT_MAP_CHOICE';

/** Last good endpoint map document from the registry. */
export const REMOTE_PERSISTENCE_KEY = 'MM_ENDPOINT_MAP_REMOTE';

/** Timeout for one endpoint map request to one host. */
export const REMOTE_FETCH_TIMEOUT_MS = 5000;
/** A successful fetch is reused for this long before the next foreground refetch. */
export const REMOTE_REFRESH_INTERVAL_MS = 6 * 60 * 60 * 1000;
/** After a failed fetch, the next attempt waits at least this long. */
export const REMOTE_RETRY_INTERVAL_MS = 5 * 60 * 1000;

/**
 * The default map is the identity: today's `*.cx.metamask.io` hosts and
 * `mainnet.infura.io` are used as they are.
 */
export const DEFAULT_MAP: EndpointMapDefinition = {
  id: 'default',
  rules: [],
};

/**
 * Default-map hosts that the China map replaces. They also decide which
 * requests are gated and which failures count towards the failure trigger.
 */
export const CX_HOST_SUFFIX = '.cx.metamask.io';
export const INFURA_MAINNET_HOST = 'mainnet.infura.io';

/**
 * Serves the remote feature flags and the endpoint map. Its China name is
 * bundled (the bootstrap hosts) so the map can always be loaded, and this
 * pinned rule can never be replaced by the remote map.
 */
export const CLIENT_CONFIG_HOST = 'client-config.api.cx.metamask.io';
export const ENDPOINT_MAP_PATH = '/v1/config/endpoint-map';

/** Major version of the registry document shape this build understands. */
export const SUPPORTED_ENDPOINT_MAP_SCHEMA_MAJOR = 1;

/**
 * A remote map can only send traffic to domains MetaMask owns. Any rule,
 * bootstrap host or probe target outside these suffixes rejects the whole
 * document. Adding a domain here needs an app release on purpose.
 */
export const ALLOWED_TARGET_SUFFIXES: readonly string[] = ['.metamask.io'];

/**
 * Ed25519 public keys (raw 32 bytes, hex) by `keyId` for the registry's
 * endpoint map signature. While this is empty, unsigned documents are
 * accepted (TLS only). Once a key is added, every remote document must carry
 * a valid signature from one of these keys.
 */
export const ENDPOINT_MAP_PUBLIC_KEYS: Readonly<Record<string, string>> = {};

/**
 * Build-time inputs for the China map. They are literal `process.env.X`
 * reads so the build can inline them.
 *
 * - `MM_EDGEONE_CX_SUFFIX`: suffix that replaces `.cx.metamask.io`, e.g.
 * `.cx.example.com`. Every CX subdomain keeps its leading labels.
 * - `MM_EDGEONE_MAINNET_HOST`: hostname that replaces `mainnet.infura.io`.
 * The `/v3/<projectId>` path is kept.
 * - `MM_ENDPOINT_MAP_PROBE_URL`: known-good URL on the DEFAULT map (an
 * anonymous GET that returns 200 on both maps). Rewritten for the China map.
 * - `MM_ENDPOINT_MAP_DISABLED=true`: kill switch, forces the default map.
 * - `MM_ENDPOINT_MAP_FORCE=china|default`: skips detection (QA aid).
 * - `MM_ENDPOINT_MAP_BOOTSTRAP_HOSTS`: comma-separated China names for
 * `client-config.api.cx.metamask.io`, tried in order. They load the endpoint
 * map from the registry. Hosts outside `ALLOWED_TARGET_SUFFIXES` are dropped.
 *
 * The two `MM_EDGEONE_*` values are a development and QA override: when either
 * is set, the China map comes from them and the registry map is ignored.
 * Production builds leave them unset and take the China map from the registry.
 */
export interface EndpointMapEnv {
  edgeOneCxSuffix?: string;
  edgeOneMainnetHost?: string;
  probeUrl?: string;
  disabled?: string;
  force?: string;
  bootstrapHosts?: string;
}

export const DEFAULT_PROBE_URL =
  'https://client-config.api.cx.metamask.io/v1/flags?client=mobile&distribution=main&environment=prod';

export function readEndpointMapEnv(): EndpointMapEnv {
  return {
    edgeOneCxSuffix: process.env.MM_EDGEONE_CX_SUFFIX,
    edgeOneMainnetHost: process.env.MM_EDGEONE_MAINNET_HOST,
    probeUrl: process.env.MM_ENDPOINT_MAP_PROBE_URL,
    disabled: process.env.MM_ENDPOINT_MAP_DISABLED,
    force: process.env.MM_ENDPOINT_MAP_FORCE,
    bootstrapHosts: process.env.MM_ENDPOINT_MAP_BOOTSTRAP_HOSTS,
  };
}

/** True when `host` is under a domain MetaMask owns (see `ALLOWED_TARGET_SUFFIXES`). */
export function isAllowedTargetHost(host: string): boolean {
  const normalized = host.trim().toLowerCase();
  if (
    normalized.endsWith(CX_HOST_SUFFIX) ||
    normalized === INFURA_MAINNET_HOST
  ) {
    return false;
  }
  return ALLOWED_TARGET_SUFFIXES.some((suffix) =>
    `.${normalized}`.endsWith(suffix),
  );
}

export function parseBootstrapHosts(env: EndpointMapEnv): string[] {
  const hosts = (env.bootstrapHosts ?? '')
    .split(',')
    .map((host) => host.trim().toLowerCase())
    .filter((host) => host.length > 0 && isAllowedTargetHost(host));
  return [...new Set(hosts)];
}

export function hasEnvChinaOverride(env: EndpointMapEnv): boolean {
  const cxSuffix = env.edgeOneCxSuffix?.trim() ?? '';
  const mainnetHost = env.edgeOneMainnetHost?.trim() ?? '';
  return cxSuffix.length > 0 || mainnetHost.length > 0;
}

export function buildPinnedBootstrapRule(bootstrapHost: string): HostRule {
  return {
    match: { exact: CLIENT_CONFIG_HOST },
    to: { host: bootstrapHost },
  };
}

function normalizeSuffix(value: string): string {
  const trimmed = value.trim().toLowerCase();
  return trimmed.startsWith('.') ? trimmed : `.${trimmed}`;
}

export function buildChinaMap(env: EndpointMapEnv): EndpointMapDefinition {
  const rules: HostRule[] = [];

  if (env.edgeOneCxSuffix?.trim()) {
    rules.push({
      match: { suffix: CX_HOST_SUFFIX },
      to: { suffix: normalizeSuffix(env.edgeOneCxSuffix) },
    });
  }
  if (env.edgeOneMainnetHost?.trim()) {
    rules.push({
      match: { exact: INFURA_MAINNET_HOST },
      to: { host: env.edgeOneMainnetHost.trim().toLowerCase() },
    });
  }
  return { id: 'china', rules };
}

export interface EndpointMapConfig {
  enabled: boolean;
  forcedMapId?: EndpointMapId;
  maps: Record<EndpointMapId, EndpointMapDefinition>;
  probeUrl: string;
}

export interface RemoteEndpointMapInput {
  /** Validated registry document: fresh, persisted or the bundled snapshot. */
  document?: EndpointMapDocument;
  /** Bootstrap host to pin `client-config` to. Defaults to the first one. */
  bootstrapHost?: string;
}

/**
 * Builds the runtime config. Source order for the China map:
 * 1. `MM_EDGEONE_*` (development and QA override)
 * 2. the registry document (the caller passes the freshest valid one), with
 * the pinned bootstrap rule first so `client-config` always resolves
 *
 * The feature is on only when the document says `enabled: true` (or the env
 * override is set) and the China map has at least one rule.
 */
export function buildEndpointMapConfig(
  env: EndpointMapEnv,
  remote: RemoteEndpointMapInput = {},
): EndpointMapConfig {
  const forcedMapId =
    env.force === 'china' || env.force === 'default' ? env.force : undefined;
  const envProbeUrl = env.probeUrl?.trim() ?? '';

  if (hasEnvChinaOverride(env)) {
    const china = buildChinaMap(env);
    return {
      enabled: env.disabled !== 'true' && china.rules.length > 0,
      forcedMapId,
      maps: { default: DEFAULT_MAP, china },
      probeUrl: envProbeUrl.length > 0 ? envProbeUrl : DEFAULT_PROBE_URL,
    };
  }

  const bootstrapHosts = parseBootstrapHosts(env);
  const bootstrapHost =
    remote.bootstrapHost && bootstrapHosts.includes(remote.bootstrapHost)
      ? remote.bootstrapHost
      : bootstrapHosts[0];
  const { document } = remote;
  const rules: HostRule[] = [
    ...(bootstrapHost ? [buildPinnedBootstrapRule(bootstrapHost)] : []),
    ...(document?.maps.china.rules ?? []),
  ];
  const probeUrl =
    envProbeUrl.length > 0
      ? envProbeUrl
      : (document?.probeUrl ?? DEFAULT_PROBE_URL);

  return {
    enabled:
      env.disabled !== 'true' && document?.enabled === true && rules.length > 0,
    forcedMapId,
    maps: { default: DEFAULT_MAP, china: { id: 'china', rules } },
    probeUrl,
  };
}
