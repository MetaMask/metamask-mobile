import type { CubistSessionTokenProvider } from '../cubist-escrow-provider';
import { MfaRecoveryControllerError } from '../errors';

/** The parts of an Auth social login exchange the Cubist session needs. */
export interface SocialProfileSession {
  token: { accessToken: string; expiresIn: number; obtainedAt: number };
  profile: { canonicalProfileId: string };
}

export interface SessionTokenProviderOptions {
  isUnlocked: () => boolean;
  /** Unlocked wallets: the SRP profile's canonical ID. */
  getCanonicalProfileId: () => Promise<string>;
  /** Unlocked wallets: the SRP profile's access token. */
  getBearerToken: () => Promise<string>;
  /** Locked wallets: exchanges the seedless social token for a profile session. */
  exchangeSocialAccessToken: () => Promise<SocialProfileSession>;
  now?: () => number;
}

/** Refresh the exchanged session this long before it expires. */
const EXPIRY_SKEW_MS = 60_000;

/**
 * Builds the Cubist session token source. The registration service accepts
 * the profile JWT. An unlocked wallet gets it from the SRP sign-in; a locked
 * wallet cannot sign, so it exchanges the seedless social login instead and
 * reuses that session until it is about to expire.
 */
export function createCubistSessionTokenProvider({
  isUnlocked,
  getCanonicalProfileId,
  getBearerToken,
  exchangeSocialAccessToken,
  now = Date.now,
}: SessionTokenProviderOptions): CubistSessionTokenProvider & {
  clear: () => void;
} {
  let cached: SocialProfileSession | undefined;
  // The exchange in progress. Concurrent callers are rejected while it runs.
  let inFlight: Promise<SocialProfileSession> | undefined;

  const clear = (): void => {
    cached = undefined;
    inFlight = undefined;
  };

  const getSocialSession = async (): Promise<SocialProfileSession> => {
    if (
      cached &&
      cached.token.obtainedAt + cached.token.expiresIn * 1000 - EXPIRY_SKEW_MS >
        now()
    ) {
      return cached;
    }
    if (inFlight) {
      throw new MfaRecoveryControllerError(
        'Social session exchange is already in progress',
        'session_in_progress',
      );
    }

    const request = exchangeSocialAccessToken();
    inFlight = request;
    try {
      const session = await request;
      // Skip caching if clear() ran while the exchange was in flight.
      if (inFlight === request) {
        cached = session;
      }
      return session;
    } finally {
      // Failures are not cached, so the next call retries.
      if (inFlight === request) {
        inFlight = undefined;
      }
    }
  };

  return {
    clear,
    getAuthenticatedProfileId: async () => {
      if (isUnlocked()) {
        clear();
        return await getCanonicalProfileId();
      }
      return (await getSocialSession()).profile.canonicalProfileId;
    },
    getAccessToken: async () => {
      if (isUnlocked()) {
        clear();
        return await getBearerToken();
      }
      return (await getSocialSession()).token.accessToken;
    },
  };
}
