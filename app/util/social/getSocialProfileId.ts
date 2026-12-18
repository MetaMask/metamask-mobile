import Engine from '#app/core/Engine';
import { resolveSocialProfileId } from '#app/core/Social';

/**
 * {@link resolveSocialProfileId} for the current session.
 *
 * Can sign in; use only for explicit actions. Returns `undefined` when the
 * session is unavailable or the lookup fails.
 */
export async function getSocialProfileId(): Promise<string | undefined> {
  try {
    const { AuthenticationController } = Engine.context;
    const sessionProfile = await AuthenticationController.getSessionProfile();
    return resolveSocialProfileId(sessionProfile);
  } catch {
    return undefined;
  }
}
