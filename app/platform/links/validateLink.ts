import { METAMASK_DEEPLINK_HOSTS } from '../../core/DeeplinkManager/util/deeplinks';
import type { OpenLinkMode, OpenLinkResult } from './types';

type RejectionReason = Extract<
  OpenLinkResult,
  { status: 'rejected' }
>['reason'];

type LinkValidation =
  | { valid: true; urlDomain: string }
  | { valid: false; reason: Exclude<RejectionReason, 'in-flight'> };

const ALLOWED_SCHEMES: Record<OpenLinkMode, readonly string[]> = {
  system: ['https:', 'mailto:', 'tel:', 'itms-apps:', 'market:'],
  sheet: ['https:'],
};

const METAMASK_SELF_SCHEMES: readonly string[] = [
  'metamask:',
  'ethereum:',
  'wc:',
  'dapp:',
  'solana:',
  'expo-metamask:',
];

const SCHEME_PATTERN = /^([a-z][a-z0-9+.-]*:)/i;

// Explicit `https://` followed by a non-empty authority.
const HTTPS_AUTHORITY_PATTERN = /^https:\/\/([^/?#\\]+)/i;

const INVALID: LinkValidation = { valid: false, reason: 'invalid-url' };

const hasWhitespaceOrControl = (url: string): boolean => {
  if (/\s/.test(url)) {
    return true;
  }
  return url.split('').some((character) => {
    const code = character.charCodeAt(0);
    return code < 0x20 || (code >= 0x7f && code <= 0x9f);
  });
};

const normalizeHostname = (hostname: string): string =>
  hostname.toLowerCase().replace(/\.$/, '');

const isValidHttpsAuthority = (url: string): boolean => {
  if (url.includes('\\')) {
    return false;
  }
  const authority = HTTPS_AUTHORITY_PATTERN.exec(url)?.[1];
  if (!authority) {
    return false;
  }
  return !authority.includes('@');
};

/**
 * Validates a link against the fixed scheme allowlist for the mode and rejects
 * MetaMask-owned links. Parses once; callers dispatch the original string.
 */
export function validateLink(url: string, mode: OpenLinkMode): LinkValidation {
  if (typeof url !== 'string' || hasWhitespaceOrControl(url)) {
    return INVALID;
  }

  const scheme = SCHEME_PATTERN.exec(url)?.[1].toLowerCase();
  if (!scheme) {
    return INVALID;
  }
  if (METAMASK_SELF_SCHEMES.includes(scheme)) {
    return { valid: false, reason: 'metamask-link' };
  }

  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return INVALID;
  }

  const urlDomain = normalizeHostname(parsed.hostname);
  if (METAMASK_DEEPLINK_HOSTS.includes(urlDomain)) {
    return { valid: false, reason: 'metamask-link' };
  }

  if (!ALLOWED_SCHEMES[mode].includes(scheme)) {
    return { valid: false, reason: 'blocked-scheme' };
  }

  if (scheme === 'https:' && (!isValidHttpsAuthority(url) || !urlDomain)) {
    return INVALID;
  }

  return { valid: true, urlDomain };
}
