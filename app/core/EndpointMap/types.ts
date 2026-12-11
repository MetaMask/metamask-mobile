/** Identifier of an endpoint map. `default` is the identity map. */
export type EndpointMapId = 'default' | 'china';

/** What a matching host is rewritten to. */
export type HostTarget =
  | { host: string; suffix?: undefined }
  | { suffix: string; host?: undefined };

/** What a request host must look like to be rewritten. */
export type HostMatcher =
  | { exact: string; suffix?: undefined }
  | { suffix: string; exact?: undefined };

/**
 * One rewrite rule. `suffix` rules replace the matched suffix and keep the
 * labels in front of it, e.g. `*.cx.metamask.io` -> `*.cx.example.com`.
 */
export interface HostRule {
  match: HostMatcher;
  to: HostTarget;
  /** Optional path prefix prepended to the original path (single-front layouts). */
  pathPrefix?: string;
}

export interface EndpointMapDefinition {
  id: EndpointMapId;
  rules: readonly HostRule[];
}

/** Raw DNS answers for one hostname. */
export interface DnsAnswers {
  a: string[];
  aaaa: string[];
}

/**
 * Outcome of looking at DNS answers.
 * - `clean`: every answer is a real Cloudflare address
 * - `forged`: at least one answer is a Teredo AAAA (`2001::/32`) or is outside Cloudflare
 * - `inconclusive`: no usable answers (lookup failed or came back empty)
 */
export type DnsClassification = 'clean' | 'forged' | 'inconclusive';

export type EndpointMapStatus = 'unknown' | 'probing' | 'decided' | 'failed';

export type DecisionReason =
  | 'launch'
  | 'network-change'
  | 'foreground'
  | 'request-failure'
  | 'config-update';

/**
 * The endpoint map document published by mm-config-registry
 * (`endpoint-map/endpoint-map.json`, served at `/v1/config/endpoint-map`).
 */
export interface EndpointMapDocument {
  schemaVersion: string;
  enabled: boolean;
  maps: { china: { rules: HostRule[] } };
  probeUrl?: string;
  version?: string;
  timestamp?: number;
  keyId?: string;
  signature?: string;
}

/** Last good remote document, persisted so a cold start can use it at once. */
export interface PersistedRemoteEndpointMap {
  document: EndpointMapDocument;
  etag?: string;
  fetchedAt: number;
  /** Bootstrap hostname that last served the map, if one did. */
  bootstrapHost?: string;
}

export interface PersistedEndpointMapChoice {
  mapId: EndpointMapId;
  decidedAt: number;
  classification: DnsClassification;
}
