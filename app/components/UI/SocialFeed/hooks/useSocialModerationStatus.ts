import { useQuery } from '@tanstack/react-query';
import {
  moderationStatusOptions,
  useSocialReady,
  useSocialScope,
} from '#app/core/Social';

export interface SocialModerationStatusState {
  /** Whether the moderation team banned the viewer. */
  isBanned: boolean;
  /** The reason they gave the viewer, if any. */
  reason: string | null;
}

const NOT_BANNED: SocialModerationStatusState = {
  isBanned: false,
  reason: null,
};

/**
 * Whether the viewer's social account is disabled by the moderation team.
 *
 * Not banned while the wallet is locked, while loading, and on a failed
 * fetch: the social API still refuses a banned viewer's writes, so failing
 * open only delays the explanation.
 */
export const useSocialModerationStatus = (): SocialModerationStatusState => {
  const scope = useSocialScope();
  const ready = useSocialReady();
  const { data } = useQuery({
    ...moderationStatusOptions(scope),
    enabled: ready,
  });

  if (!ready || !data?.banned) {
    return NOT_BANNED;
  }
  return { isBanned: true, reason: data.reason?.trim() || null };
};
