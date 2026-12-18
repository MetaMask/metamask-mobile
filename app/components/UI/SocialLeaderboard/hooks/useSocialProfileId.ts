import {
  useSocialReady,
  useSocialScope,
  useSocialSessionPending,
} from '#app/core/Social';

interface UseSocialProfileIdResult {
  profileId: string | undefined;
  isLoading: boolean;
}

/** Passive projection of the viewer; mounting a reader must never sign in. */
export function useSocialProfileId(): UseSocialProfileIdResult {
  const [, , profileId] = useSocialScope();
  const ready = useSocialReady();
  const pending = useSocialSessionPending();

  return {
    profileId: ready ? (profileId ?? undefined) : undefined,
    isLoading: !ready && pending,
  };
}
