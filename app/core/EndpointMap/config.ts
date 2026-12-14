import {
  DEFAULT_CHINA_ENDPOINT_MAP_URL,
  DEFAULT_CHOICE_TTL_MS,
  DEFAULT_DEBOUNCE_MS,
  DEFAULT_DNS_LOOKUP_TIMEOUT_MS,
  DEFAULT_DNS_PROBE_HOSTNAMES,
  DEFAULT_ENDPOINT_MAP,
  DEFAULT_FAILURE_COOLDOWN_MS,
  DEFAULT_FAILURE_THRESHOLD,
  DEFAULT_FAILURE_WINDOW_MS,
  DEFAULT_GATE_TIMEOUT_MS,
  DEFAULT_PROBE_TIMEOUT_MS,
  DEFAULT_PROBE_URL,
  type EndpointMapConfig,
  type EndpointMapDefinition,
  type EndpointMapId,
  type HostRule,
} from '@metamask/config-registry-controller/endpoint-map';

export {
  DEFAULT_CHINA_ENDPOINT_MAP_URL,
  DEFAULT_CHOICE_TTL_MS as CHOICE_TTL_MS,
  DEFAULT_DEBOUNCE_MS as DEBOUNCE_MS,
  DEFAULT_DNS_LOOKUP_TIMEOUT_MS as DNS_LOOKUP_TIMEOUT_MS,
  DEFAULT_DNS_PROBE_HOSTNAMES as DNS_PROBE_HOSTNAMES,
  DEFAULT_ENDPOINT_MAP as DEFAULT_MAP,
  DEFAULT_FAILURE_COOLDOWN_MS as FAILURE_COOLDOWN_MS,
  DEFAULT_FAILURE_THRESHOLD as FAILURE_THRESHOLD,
  DEFAULT_FAILURE_WINDOW_MS as FAILURE_WINDOW_MS,
  DEFAULT_GATE_TIMEOUT_MS as GATE_TIMEOUT_MS,
  DEFAULT_PROBE_TIMEOUT_MS as PROBE_TIMEOUT_MS,
  DEFAULT_PROBE_URL,
};

export const PERSISTENCE_KEY = 'MM_ENDPOINT_MAP_CHOICE';
export const REMOTE_CACHE_PERSISTENCE_KEY = 'MM_ENDPOINT_MAP_REMOTE_CACHE';

/**
 * Default allowlist of MetaMask-owned domains that remote China endpoint map
 * rules may target. Any remote target outside this list is rejected.
 */
export const DEFAULT_ALLOWED_TARGET_DOMAINS: readonly string[] = ['din.dev'];

/**
 * Default-map hosts supported by optional local QA env overrides.
 */
export const CX_HOST_SUFFIX = '.cx.metamask.io';
export const INFURA_MAINNET_HOST = 'mainnet.infura.io';

/**
 * Build-time inputs for the automatic China endpoint map. Literal
 * `process.env.X` reads allow Babel to inline them at bundle time.
 *
 * - `MM_ENDPOINT_MAP_BOOTSTRAP_URL`: China-reachable Client Config API URL
 * serving `/v1/config/endpoint-map/china` (e.g.
 * `https://bootstrap.din.dev/v1/config/endpoint-map/china`). Setting this
 * activates the Client Config API + bundled fallback flow.
 * - `MM_ENDPOINT_MAP_ALLOWED_DOMAINS`: comma-separated allowlist of
 * MetaMask-owned target domains (defaults to `din.dev`).
 * - `MM_ENDPOINT_MAP_PROBE_URL`: known-good anonymous URL on the DEFAULT map
 * that returns 200 on both maps. Rewritten for the China map.
 * - `MM_ENDPOINT_MAP_DISABLED=true`: kill switch, forces the default map.
 * - `MM_ENDPOINT_MAP_FORCE=china|default`: skips detection (QA aid).
 * - `MM_EDGEONE_CX_SUFFIX` / `MM_EDGEONE_MAINNET_HOST`: optional local QA
 * static overrides layered ahead of remote/bundled rules.
 */
export interface EndpointMapEnv {
  bootstrapUrl?: string;
  allowedDomains?: string;
  edgeOneCxSuffix?: string;
  edgeOneMainnetHost?: string;
  probeUrl?: string;
  disabled?: string;
  force?: string;
}

export function readEndpointMapEnv(): EndpointMapEnv {
  return {
    bootstrapUrl: process.env.MM_ENDPOINT_MAP_BOOTSTRAP_URL,
    allowedDomains: process.env.MM_ENDPOINT_MAP_ALLOWED_DOMAINS,
    edgeOneCxSuffix: process.env.MM_EDGEONE_CX_SUFFIX,
    edgeOneMainnetHost: process.env.MM_EDGEONE_MAINNET_HOST,
    probeUrl: process.env.MM_ENDPOINT_MAP_PROBE_URL,
    disabled: process.env.MM_ENDPOINT_MAP_DISABLED,
    force: process.env.MM_ENDPOINT_MAP_FORCE,
  };
}

function normalizeSuffix(value: string): string {
  const trimmed = value.trim().toLowerCase();
  return trimmed.startsWith('.') ? trimmed : `.${trimmed}`;
}

export function parseAllowedTargetDomains(raw?: string): string[] {
  if (!raw?.trim()) {
    return [...DEFAULT_ALLOWED_TARGET_DOMAINS];
  }
  const parsed = raw
    .split(',')
    .map((entry) => entry.trim().toLowerCase().replace(/^\.+/, ''))
    .filter((entry) => entry.length > 0);
  return parsed.length > 0 ? parsed : [...DEFAULT_ALLOWED_TARGET_DOMAINS];
}

export function buildStaticOverrideRules(env: EndpointMapEnv): HostRule[] {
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
  return rules;
}

export function buildChinaMap(env: EndpointMapEnv): EndpointMapDefinition {
  return { id: 'china', rules: buildStaticOverrideRules(env) };
}

export function buildEndpointMapConfig(env: EndpointMapEnv): EndpointMapConfig {
  const china = buildChinaMap(env);
  const trimmedBootstrap = env.bootstrapUrl?.trim() ?? '';
  const bootstrapConfigUrl =
    trimmedBootstrap.length > 0 ? trimmedBootstrap : undefined;
  const forcedMapId: EndpointMapId | undefined =
    env.force === 'china' || env.force === 'default' ? env.force : undefined;
  const probeUrl = env.probeUrl?.trim() ?? '';
  const hasRemoteBootstrap = Boolean(bootstrapConfigUrl);
  const hasAnyConfiguration =
    hasRemoteBootstrap || china.rules.length > 0 || forcedMapId === 'china';

  return {
    enabled: env.disabled !== 'true' && hasAnyConfiguration,
    forcedMapId,
    maps: { default: DEFAULT_ENDPOINT_MAP, china },
    probeUrl: probeUrl.length > 0 ? probeUrl : DEFAULT_PROBE_URL,
    allowedTargetDomains: parseAllowedTargetDomains(env.allowedDomains),
    ...(hasRemoteBootstrap
      ? {
          defaultConfigUrl: DEFAULT_CHINA_ENDPOINT_MAP_URL,
          bootstrapConfigUrl,
        }
      : {}),
  };
}
