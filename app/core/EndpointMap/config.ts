import type { EndpointMapDefinition, EndpointMapId, HostRule } from './types';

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
 *
 * With neither China host set the China map has no rules, so the whole
 * feature stays off and the app behaves exactly as before.
 */
export interface EndpointMapEnv {
  edgeOneCxSuffix?: string;
  edgeOneMainnetHost?: string;
  probeUrl?: string;
  disabled?: string;
  force?: string;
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

export function buildEndpointMapConfig(env: EndpointMapEnv): EndpointMapConfig {
  const china = buildChinaMap(env);
  const forcedMapId =
    env.force === 'china' || env.force === 'default' ? env.force : undefined;
  const probeUrl = env.probeUrl?.trim() ?? '';
  return {
    enabled: env.disabled !== 'true' && china.rules.length > 0,
    forcedMapId,
    maps: { default: DEFAULT_MAP, china },
    probeUrl: probeUrl.length > 0 ? probeUrl : DEFAULT_PROBE_URL,
  };
}
