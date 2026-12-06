import type { EndpointMapDefinition, HostRule } from './types';

// Dependency-free URL split. It runs on every request, so it avoids the URL
// polyfill and its import order. Userinfo (user:pass@host) is rejected so
// credentials can never be mistaken for the hostname.
const URL_PATTERN = /^([a-z][a-z0-9+.-]*:\/\/)([^/?#@]*)([/?#].*)?$/i;

interface ParsedUrl {
  scheme: string;
  hostname: string;
  port: string;
  rest: string;
}

function parseUrl(url: string): ParsedUrl | undefined {
  const match = URL_PATTERN.exec(url);
  if (!match) {
    return undefined;
  }
  const [, scheme, authority, rest = ''] = match;
  // IPv6 literals are never rewrite candidates.
  if (authority.startsWith('[')) {
    return undefined;
  }
  const portIndex = authority.lastIndexOf(':');
  const hostname = (
    portIndex === -1 ? authority : authority.slice(0, portIndex)
  ).toLowerCase();
  const port = portIndex === -1 ? '' : authority.slice(portIndex);
  if (!hostname) {
    return undefined;
  }
  return { scheme, hostname, port, rest };
}

function findRule(
  hostname: string,
  rules: readonly HostRule[],
): HostRule | undefined {
  return rules.find(({ match }) => {
    if (match.exact !== undefined) {
      return hostname === match.exact.toLowerCase();
    }
    const suffix = match.suffix.toLowerCase();
    return hostname.length > suffix.length && hostname.endsWith(suffix);
  });
}

function applyRule(
  hostname: string,
  rule: HostRule,
  rest: string,
): { hostname: string; rest: string } {
  const nextHostname =
    rule.to.host ??
    hostname.slice(0, hostname.length - (rule.match.suffix ?? '').length) +
      rule.to.suffix;

  if (!rule.pathPrefix) {
    return { hostname: nextHostname, rest };
  }
  // `rest` starts with `/`, `?` or `#` (or is empty).
  const prefix = rule.pathPrefix.replace(/\/+$/, '');
  if (rest === '' || rest.startsWith('?') || rest.startsWith('#')) {
    return { hostname: nextHostname, rest: `${prefix}/${rest}` };
  }
  return { hostname: nextHostname, rest: `${prefix}${rest}` };
}

/** True when `url` has a host that the given map would rewrite. */
export function isRewritableUrl(
  url: string,
  map: EndpointMapDefinition,
): boolean {
  const parsed = parseUrl(url);
  return (
    parsed !== undefined && findRule(parsed.hostname, map.rules) !== undefined
  );
}

/**
 * Rewrites the host (and optionally the path prefix) of `url` according to
 * `map`. URLs without a matching rule are returned unchanged.
 */
export function rewriteUrl(url: string, map: EndpointMapDefinition): string {
  const parsed = parseUrl(url);
  if (!parsed) {
    return url;
  }
  const rule = findRule(parsed.hostname, map.rules);
  if (!rule) {
    return url;
  }
  const next = applyRule(parsed.hostname, rule, parsed.rest);
  return `${parsed.scheme}${next.hostname}${parsed.port}${next.rest}`;
}
