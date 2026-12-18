import type { Position, TraderProfile } from '../client/types';

/**
 * The profile id to attribute a position to. A link's `traderId` is only a
 * hint, and may be an address, so it is compared through the profile it
 * resolved to; a failed profile read falls back to `traderId` itself. Without
 * an owner (older API) the hint is trusted, as before.
 */
export const resolvePositionAuthorProfileId = (
  position: Pick<Position, 'profileId'>,
  traderId: string,
  profile?: Pick<TraderProfile, 'profileId'> | null,
): string => {
  const { profileId: ownerProfileId } = position;
  if (!ownerProfileId || ownerProfileId === (profile?.profileId ?? traderId)) {
    return traderId;
  }
  return ownerProfileId;
};
