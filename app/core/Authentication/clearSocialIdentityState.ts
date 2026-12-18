import type { ProfileController } from '@metamask/profile-controller';
import {
  SOCIAL_LAST_TRADE_AT,
  SOCIAL_POST_TRADE_PROMPTS,
  SOCIAL_TAB_VISITED,
} from '#app/constants/storage';
import { clearLocalSocialProfile } from '#app/components/Views/SocialLeaderboard/MyProfileView/hooks/localSocialProfileStore';
import { resetSocialTermsAcceptance } from '#app/components/Views/SocialLeaderboard/terms/socialTermsAcceptance';
import StorageWrapper from '#app/store/storage-wrapper';
import Logger from '#app/util/Logger';
import { ensureError } from '#app/util/errorUtils';

export interface SocialIdentityControllers {
  ProfileController: Pick<ProfileController, 'clearState'>;
}

const PERSISTED_SOCIAL_IDENTITY_KEYS = [
  SOCIAL_TAB_VISITED,
  SOCIAL_LAST_TRADE_AT,
  SOCIAL_POST_TRADE_PROMPTS,
] as const;

const removeStorageKey = async (key: string): Promise<void> => {
  try {
    await StorageWrapper.removeItem(key);
  } catch (error) {
    Logger.error(
      ensureError(error),
      `Failed to remove persisted social key ${key}`,
    );
  }
};

/**
 * Removes MMKV entries that belong to the previous social identity.
 *
 * Terms acceptance is included: it is consent by a specific person, and the
 * terms module also keeps an in-process flag that survives deleting the key.
 * Tab visits, trades and post-trade prompts are also personal activity.
 */
const clearPersistedSocialStorage = async (): Promise<void> => {
  try {
    await resetSocialTermsAcceptance();
  } catch (error) {
    Logger.error(
      ensureError(error),
      'Failed to reset persisted social terms acceptance',
    );
  }

  await Promise.all(PERSISTED_SOCIAL_IDENTITY_KEYS.map(removeStorageKey));
};

/**
 * Drops the previous person's social profile from controller state, the
 * in-memory profile overlay, and MMKV.
 *
 * Called from wallet reset (`Authentication.resetWalletState`), not from
 * `Engine.resetState`. Password change recreates the vault through
 * `Engine.resetState` for the same SRP and must keep the cached profile.
 *
 * Failures are logged and swallowed so a storage error cannot abort reset.
 *
 * @param controllers - Profile controller for the current engine.
 */
export const clearSocialIdentityState = async (
  controllers: SocialIdentityControllers,
): Promise<void> => {
  try {
    controllers.ProfileController.clearState();
  } catch (error) {
    Logger.error(
      ensureError(error),
      'Failed to clear ProfileController during wallet reset',
    );
  }

  try {
    clearLocalSocialProfile();
  } catch (error) {
    Logger.error(
      ensureError(error),
      'Failed to clear the in-memory social profile during wallet reset',
    );
  }

  await clearPersistedSocialStorage();
};
