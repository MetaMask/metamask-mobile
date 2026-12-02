import type { DnsAnswers, DnsClassification } from './types';

/**
 * Cloudflare's published edge ranges (https://www.cloudflare.com/ips/).
 *
 * The list is a first-pass hint only: the classifier picks which map is tried
 * first, and the confirmation probe is the safety net. A stale list therefore
 * costs speed, never correctness. Re-check it against the published list when
 * the CX backend's CDN setup changes.
 */
export const CLOUDFLARE_RANGES: readonly string[] = [
  '173.245.48.0/20',
  '103.21.244.0/22',
  '103.22.200.0/22',
  '103.31.4.0/22',
  '141.101.64.0/18',
  '108.162.192.0/18',
  '190.93.240.0/20',
  '188.114.96.0/20',
  '197.234.240.0/22',
  '198.41.128.0/17',
  '162.158.0.0/15',
  '104.16.0.0/13',
  '104.24.0.0/14',
  '172.64.0.0/13',
  '131.0.72.0/22',
  '2400:cb00::/32',
  '2606:4700::/32',
  '2803:f800::/32',
  '2405:b500::/32',
  '2405:8100::/32',
  '2a06:98c0::/29',
  '2c0f:f248::/32',
];

/** Teredo prefix. Forged AAAA answers for blocked names come from this range. */
const TEREDO_RANGE = '2001::/32';

interface ParsedIp {
  version: 4 | 6;
  bytes: number[];
}

function parseIpv4(input: string): number[] | undefined {
  const parts = input.split('.');
  if (parts.length !== 4) {
    return undefined;
  }
  const bytes: number[] = [];
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) {
      return undefined;
    }
    const value = Number(part);
    if (value > 255) {
      return undefined;
    }
    bytes.push(value);
  }
  return bytes;
}

function parseIpv6(input: string): number[] | undefined {
  // Strip a zone id such as `fe80::1%en0`.
  let address = input.split('%')[0];
  if (address.length === 0) {
    return undefined;
  }

  // Embedded IPv4 tail (`::ffff:1.2.3.4`) becomes two hextets.
  const lastColon = address.lastIndexOf(':');
  if (address.includes('.')) {
    const ipv4 = parseIpv4(address.slice(lastColon + 1));
    if (!ipv4) {
      return undefined;
    }
    const high = ((ipv4[0] << 8) | ipv4[1]).toString(16);
    const low = ((ipv4[2] << 8) | ipv4[3]).toString(16);
    address = `${address.slice(0, lastColon + 1)}${high}:${low}`;
  }

  const halves = address.split('::');
  if (halves.length > 2) {
    return undefined;
  }

  const parseGroups = (value: string): number[] | undefined => {
    if (value === '') {
      return [];
    }
    const groups: number[] = [];
    for (const group of value.split(':')) {
      if (!/^[0-9a-f]{1,4}$/i.test(group)) {
        return undefined;
      }
      groups.push(parseInt(group, 16));
    }
    return groups;
  };

  const head = parseGroups(halves[0]);
  const tail = halves.length === 2 ? parseGroups(halves[1]) : [];
  if (!head || !tail) {
    return undefined;
  }

  let groups: number[];
  if (halves.length === 2) {
    const missing = 8 - head.length - tail.length;
    if (missing < 1) {
      return undefined;
    }
    groups = [...head, ...new Array<number>(missing).fill(0), ...tail];
  } else {
    groups = head;
  }
  if (groups.length !== 8) {
    return undefined;
  }

  return groups.flatMap((group) => [group >> 8, group & 0xff]);
}

function parseIp(input: string): ParsedIp | undefined {
  const trimmed = input.trim();
  if (trimmed.includes(':')) {
    const bytes = parseIpv6(trimmed);
    return bytes ? { version: 6, bytes } : undefined;
  }
  const bytes = parseIpv4(trimmed);
  return bytes ? { version: 4, bytes } : undefined;
}

/** IPv4-mapped IPv6 (`::ffff:a.b.c.d`) is treated as the embedded IPv4 address. */
function unmapIpv4(ip: ParsedIp): ParsedIp {
  if (
    ip.version === 6 &&
    ip.bytes.slice(0, 10).every((byte) => byte === 0) &&
    ip.bytes[10] === 0xff &&
    ip.bytes[11] === 0xff
  ) {
    return { version: 4, bytes: ip.bytes.slice(12) };
  }
  return ip;
}

function matchesCidr(ip: ParsedIp, cidr: string): boolean {
  const [network, prefixLength] = cidr.split('/');
  const parsedNetwork = parseIp(network);
  if (!parsedNetwork || parsedNetwork.version !== ip.version) {
    return false;
  }
  const prefix = Number(prefixLength);
  const fullBytes = Math.floor(prefix / 8);
  for (let index = 0; index < fullBytes; index++) {
    if (ip.bytes[index] !== parsedNetwork.bytes[index]) {
      return false;
    }
  }
  const remainingBits = prefix % 8;
  if (remainingBits === 0) {
    return true;
  }
  const mask = (0xff << (8 - remainingBits)) & 0xff;
  return (
    (ip.bytes[fullBytes] & mask) === (parsedNetwork.bytes[fullBytes] & mask)
  );
}

export function isCloudflareAddress(address: string): boolean {
  const parsed = parseIp(address);
  if (!parsed) {
    return false;
  }
  const ip = unmapIpv4(parsed);
  return CLOUDFLARE_RANGES.some((range) => matchesCidr(ip, range));
}

export function isTeredoAddress(address: string): boolean {
  const parsed = parseIp(address);
  return parsed !== undefined && matchesCidr(parsed, TEREDO_RANGE);
}

/**
 * Classifies the answers for ONE hostname.
 *
 * Anything that is not a parseable Cloudflare address counts as forged,
 * including unparseable strings, bogons, loopback and unspecified addresses.
 */
export function classifyDnsAnswers(answers: DnsAnswers): DnsClassification {
  if (answers.a.length === 0 && answers.aaaa.length === 0) {
    return 'inconclusive';
  }
  if (answers.aaaa.some(isTeredoAddress)) {
    return 'forged';
  }
  const all = [...answers.a, ...answers.aaaa];
  return all.every(isCloudflareAddress) ? 'clean' : 'forged';
}

/**
 * Combines per-hostname classifications. Any forged answer wins. Otherwise
 * one clean name is enough (the other lookup may just have failed). With no
 * usable answers at all the result is inconclusive.
 */
export function combineClassifications(
  classifications: readonly DnsClassification[],
): DnsClassification {
  if (classifications.includes('forged')) {
    return 'forged';
  }
  if (classifications.includes('clean')) {
    return 'clean';
  }
  return 'inconclusive';
}
