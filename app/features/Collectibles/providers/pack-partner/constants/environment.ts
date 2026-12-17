/**
 * Accepts HTTPS base URLs only, including an optional API path. Missing or
 * malformed local configuration leaves the provider unavailable, not the wallet.
 */
export function resolvePackPartnerUrl(
  value: string | undefined,
): string | undefined {
  if (!value?.trim() || value.includes('?') || value.includes('#'))
    return undefined;
  try {
    const url = new URL(value);
    if (
      url.protocol !== 'https:' ||
      !url.hostname ||
      url.username ||
      url.password ||
      url.search ||
      url.hash
    )
      return undefined;
    return url.toString().replace(/\/+$/u, '');
  } catch {
    return undefined;
  }
}

/** Optional link for external browsing. Signing never depends on this URL. */
export const PACK_PARTNER_WEBSITE_URL = resolvePackPartnerUrl(
  process.env.MM_PACK_PARTNER_WEBSITE_URL,
);
