import { ACTIONS, PROTOCOLS } from '../../../../constants/deeplinks';

export const MONEY_REFERRAL_CODE_MIN_LENGTH = 3;
export const MONEY_REFERRAL_CODE_MAX_LENGTH = 24;

/** Query key that carries a Money referral code on a MetaMask deeplink. */
export const MONEY_REFERRAL_CODE_QUERY_PARAM = 'ref';

/** Normalized Money codes are alphanumeric only. */
const MONEY_REFERRAL_CODE_PATTERN = /^[A-Z0-9]+$/;

/**
 * The form the API expects, and the only form the client reports or sends.
 * The API ignores hyphens (`DATA-NERD` and `DATANERD` are the same code), so
 * they are dropped here.
 */
export const normalizeMoneyReferralCode = (code: string) =>
  code.trim().toUpperCase().replaceAll('-', '');

export const isMoneyReferralCodeFormatValid = (code: string) =>
  code.length >= MONEY_REFERRAL_CODE_MIN_LENGTH &&
  code.length <= MONEY_REFERRAL_CODE_MAX_LENGTH &&
  MONEY_REFERRAL_CODE_PATTERN.test(code);

/**
 * Reads a Money referral code from a raw link value, normalized. Returns null
 * when the value is not a string or not a well-formed code, so a malformed
 * code is discarded rather than prefilled.
 */
export function parseMoneyReferralCode(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  const code = normalizeMoneyReferralCode(value);
  return isMoneyReferralCodeFormatValid(code) ? code : null;
}

/**
 * Reads the Money referral code carried by a deeplink URL, for any scheme
 * the app accepts (`https://link.metamask.io/...`, `metamask://...`).
 * On dapp links the entire query belongs to the destination website.
 * Both the onboarding saga and the accepted link must ignore its `ref`.
 */
export function parseMoneyReferralCodeFromUrl(
  input: string | URL,
): string | null {
  try {
    const url = typeof input === 'string' ? new URL(input) : input;
    const action =
      url.protocol === `${PROTOCOLS.METAMASK}:`
        ? url.hostname
        : url.pathname.split('/', 2)[1];
    if (url.protocol === `${PROTOCOLS.DAPP}:` || action === ACTIONS.DAPP) {
      return null;
    }
    return parseMoneyReferralCode(
      url.searchParams.get(MONEY_REFERRAL_CODE_QUERY_PARAM),
    );
  } catch {
    return null;
  }
}
