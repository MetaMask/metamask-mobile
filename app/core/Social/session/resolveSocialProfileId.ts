interface SessionProfileIds {
  profileId?: string;
  canonicalProfileId?: string;
}

/**
 * Both APIs identify the caller by the access token's `sub`. For merged
 * profiles `profileId` is a pre-merge alias, only useful on legacy sessions
 * that don't have a canonical id yet.
 */
export function resolveSocialProfileId(
  profile: SessionProfileIds | null | undefined,
): string | undefined {
  if (profile?.canonicalProfileId) {
    return profile.canonicalProfileId;
  }
  return profile?.profileId === '' ? undefined : profile?.profileId;
}
