import { resolveSocialProfileId } from './resolveSocialProfileId';

/**
 * Best-effort lookup for explicit onboarding and X actions. This can sign
 * in; passive consumers must read the Social session snapshot instead.
 */
export async function getSocialProfileId(): Promise<string | undefined> {
  try {
    const { default: Engine } = await import('#app/core/Engine');
    const { AuthenticationController } = Engine.context;
    const sessionProfile = await AuthenticationController.getSessionProfile();
    return resolveSocialProfileId(sessionProfile);
  } catch {
    return undefined;
  }
}
