import { PACK_PARTNER_WEBSITE_URL } from '../constants/environment';

/** Public asset page, using the native identifier supplied by the API. */
export function getPackPartnerCardUrl(
  externalId: string | undefined,
): string | undefined {
  if (!PACK_PARTNER_WEBSITE_URL || !externalId) return undefined;
  return `${PACK_PARTNER_WEBSITE_URL}/assets/solana/${encodeURIComponent(externalId)}`;
}
