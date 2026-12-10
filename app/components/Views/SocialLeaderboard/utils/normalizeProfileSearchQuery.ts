/** The profile search API rejects queries shorter than this after normalization. */
export const PROFILE_SEARCH_MIN_QUERY_LENGTH = 2;

/** The profile search API rejects queries longer than this after normalization. */
export const PROFILE_SEARCH_MAX_QUERY_LENGTH = 50;

/**
 * Normalizes profile search text the same way the profile API does: trim,
 * lowercase and strip one leading `@`. Trimmed again afterwards, so `@ alice`
 * does not keep the space the strip reveals.
 *
 * Returns `null` when the result is outside the 2 to 50 character range the
 * API accepts, so callers can skip a request that would only return a 400.
 */
export const normalizeProfileSearchQuery = (query: string): string | null => {
  const normalized = query.trim().toLowerCase().replace(/^@/, '').trim();

  if (
    normalized.length < PROFILE_SEARCH_MIN_QUERY_LENGTH ||
    normalized.length > PROFILE_SEARCH_MAX_QUERY_LENGTH
  ) {
    return null;
  }

  return normalized;
};
