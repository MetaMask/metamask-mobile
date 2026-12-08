import {
  CLIENT_CONFIG_HOST,
  CX_HOST_SUFFIX,
  INFURA_MAINNET_HOST,
  SUPPORTED_ENDPOINT_MAP_SCHEMA_MAJOR,
  isAllowedTargetHost,
} from './config';
import { verifyEndpointMapSignature } from './endpointMapSignature';
import type { EndpointMapDocument } from './types';

export type EndpointMapValidationResult =
  | { ok: true; document: EndpointMapDocument }
  | { ok: false; reason: string };

export interface EndpointMapValidationOptions {
  /** `keyId` to raw Ed25519 public key (hex). Non-empty means signatures are required. */
  publicKeys: Readonly<Record<string, string>>;
  /** The snapshot bundled in the app is trusted and skips the signature check. */
  bundled?: boolean;
}

const HOSTNAME_PATTERN = /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/;
const SCHEMA_VERSION_PATTERN = /^(\d+)\.\d+\.\d+$/;
const PATH_PREFIX_PATTERN = /^\/[A-Za-z0-9._~/-]*$/;
const HTTPS_URL_PATTERN = /^https:\/\/([^/?#@:]+)(?:[/?#].*)?$/;
const RULE_KEYS = new Set(['match', 'to', 'pathPrefix']);

class InvalidEndpointMapError extends Error {}

function fail(reason: string): never {
  throw new InvalidEndpointMapError(reason);
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isHostname(value: string): boolean {
  return value.length <= 253 && HOSTNAME_PATTERN.test(value);
}

function isDefaultMapHost(host: string): boolean {
  return host.endsWith(CX_HOST_SUFFIX) || host === INFURA_MAINNET_HOST;
}

/** Exactly one of `keys` is a string on `value`; returns that key. */
function pickOne<K extends string>(
  value: unknown,
  keys: readonly [K, K],
  label: string,
): K {
  if (!isPlainObject(value) || Object.keys(value).length !== 1) {
    fail(`${label} must have exactly one of ${keys.join(', ')}`);
  }
  const key = keys.find((candidate) => typeof value[candidate] === 'string');
  if (!key) {
    fail(`${label} must have exactly one of ${keys.join(', ')}`);
  }
  return key;
}

function checkMatch(match: unknown, label: string): 'exact' | 'suffix' {
  const kind = pickOne(match, ['exact', 'suffix'], `${label}.match`);
  const value = (match as Record<string, string>)[kind];
  if (kind === 'exact') {
    if (!isHostname(value) || !isDefaultMapHost(value)) {
      fail(
        `${label}.match.exact must be a *.cx.metamask.io host or mainnet.infura.io`,
      );
    }
    if (value === CLIENT_CONFIG_HOST) {
      fail(`${label} cannot remap ${CLIENT_CONFIG_HOST}`);
    }
  } else if (
    !value.startsWith('.') ||
    !value.endsWith(CX_HOST_SUFFIX) ||
    (value !== CX_HOST_SUFFIX && !isHostname(value.slice(1)))
  ) {
    fail(`${label}.match.suffix must be a .cx.metamask.io suffix`);
  }
  return kind;
}

function checkTarget(
  to: unknown,
  matchKind: 'exact' | 'suffix',
  label: string,
): void {
  const kind = pickOne(to, ['host', 'suffix'], `${label}.to`);
  const value = (to as Record<string, string>)[kind];
  const host = kind === 'suffix' ? value.slice(1) : value;
  if (kind === 'suffix' && (!value.startsWith('.') || matchKind !== 'suffix')) {
    fail(`${label}.to.suffix needs a suffix match and a leading dot`);
  }
  if (!isHostname(host) || !isAllowedTargetHost(host)) {
    fail(`${label}.to target "${value}" is not under a MetaMask-owned domain`);
  }
}

function checkRule(rule: unknown, index: number): void {
  const label = `maps.china.rules[${index}]`;
  if (!isPlainObject(rule)) {
    fail(`${label} must be an object`);
  }
  for (const key of Object.keys(rule)) {
    if (!RULE_KEYS.has(key)) {
      fail(`${label} has unknown field "${key}"`);
    }
  }
  const matchKind = checkMatch(rule.match, label);
  checkTarget(rule.to, matchKind, label);
  if (
    rule.pathPrefix !== undefined &&
    (typeof rule.pathPrefix !== 'string' ||
      !PATH_PREFIX_PATTERN.test(rule.pathPrefix))
  ) {
    fail(`${label}.pathPrefix is invalid`);
  }
}

function checkDocument(
  raw: unknown,
  options: EndpointMapValidationOptions,
): EndpointMapDocument {
  if (!isPlainObject(raw)) {
    fail('document must be an object');
  }

  const schemaMatch =
    typeof raw.schemaVersion === 'string'
      ? SCHEMA_VERSION_PATTERN.exec(raw.schemaVersion)
      : null;
  if (!schemaMatch) {
    fail('schemaVersion must be semver');
  }
  if (Number(schemaMatch[1]) !== SUPPORTED_ENDPOINT_MAP_SCHEMA_MAJOR) {
    fail(`unsupported schemaVersion ${String(raw.schemaVersion)}`);
  }

  if (typeof raw.enabled !== 'boolean') {
    fail('enabled must be a boolean');
  }

  const { maps } = raw;
  if (
    !isPlainObject(maps) ||
    !isPlainObject(maps.china) ||
    !Array.isArray(maps.china.rules)
  ) {
    fail('maps.china.rules must be an array');
  }
  maps.china.rules.forEach((rule, index) => checkRule(rule, index));

  if (raw.probeUrl !== undefined) {
    const probeHost =
      typeof raw.probeUrl === 'string'
        ? HTTPS_URL_PATTERN.exec(raw.probeUrl)?.[1]
        : undefined;
    if (!probeHost || !probeHost.endsWith(CX_HOST_SUFFIX)) {
      fail('probeUrl must be an https URL on a *.cx.metamask.io host');
    }
  }
  if (raw.version !== undefined && typeof raw.version !== 'string') {
    fail('version must be a string');
  }
  if (
    raw.timestamp !== undefined &&
    (typeof raw.timestamp !== 'number' || !Number.isFinite(raw.timestamp))
  ) {
    fail('timestamp must be a number');
  }

  const signatureRequired =
    !options.bundled && Object.keys(options.publicKeys).length > 0;
  if (
    signatureRequired &&
    !verifyEndpointMapSignature(raw, options.publicKeys)
  ) {
    fail('signature is missing or invalid');
  }

  return raw as unknown as EndpointMapDocument;
}

/**
 * Validates an endpoint map document from the registry, storage or the app
 * bundle. Any failure rejects the whole document, so a partly bad map is
 * never applied.
 */
export function validateEndpointMapDocument(
  raw: unknown,
  options: EndpointMapValidationOptions,
): EndpointMapValidationResult {
  try {
    return { ok: true, document: checkDocument(raw, options) };
  } catch (error) {
    if (error instanceof InvalidEndpointMapError) {
      return { ok: false, reason: error.message };
    }
    throw error;
  }
}
