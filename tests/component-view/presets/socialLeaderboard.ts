/**
 * Redux state preset for Top Traders / Social Leaderboard component view tests.
 *
 * Enables all social-leaderboard remote feature flags, seeds an unlocked keyring,
 * and notification service state. Configure the viewer's following list with
 * setupLeaderboardApiMock({ following }) rather than seeding Redux.
 */

import type { Profile } from '@metamask/profile-controller';
import type { DeepPartial } from '../../../app/util/test/renderWithProvider';
import type { RootState } from '../../../app/reducers';
import { createStateFixture } from '../stateFixture';

export interface SocialLeaderboardPresetOptions {
  /** Master feature gate. Default: true. */
  featureEnabled?: boolean;
  /** Perps tab gate. Default: true. */
  perpsEnabled?: boolean;
  /**
   * Whether MetaMask notifications are enabled at the master level.
   * Default: true.
   */
  notificationsEnabled?: boolean;
  /**
   * Seeds an onboarding-linked social profile. Social V1 copy-trade / Follow
   * gates need this. Leave off for homepage and V0 so the viewer is not a
   * leaderboard trader and notification prefs stay on the old path.
   * Default: false.
   */
  linkedSocialProfile?: boolean;
  /**
   * Composer GIF picker gate. When on, the picker loads GIFs through the
   * social API. Default: false, so existing leaderboard tests stay on Klipy.
   */
  gifApiEnabled?: boolean;
}

/** A version-gated remote flag that every app version satisfies. */
export function makeVersionFlag(enabled: boolean) {
  return { enabled, minimumVersion: '0.0.1' };
}

/**
 * Linked EVM wallet for Social V1 copy-trade / Follow gates. Distinct from
 * `withMinimalAccounts()` and the fixture traders (`0x…0001`–`0003`) so the
 * homepage carousel does not treat the viewer as alpha.eth.
 */
const CV_SOCIAL_LINKED_ADDRESS = '0x00000000000000000000000000000000000000aa';

/** Complete controller profile shared by the preset and owner-profile tests. */
export const CV_SOCIAL_PROFILE: Profile = {
  profileId: 'cv-social-profile',
  username: 'cv_trader',
  displayName: 'cv_trader',
  bio: '',
  linkedAddresses: [`eip155:1:${CV_SOCIAL_LINKED_ADDRESS}`],
  avatarUrl: '',
  tradingPrivacy: 'public',
  connectedToX: false,
  verified: false,
  createdAt: '',
  updatedAt: '',
};

/**
 * Returns a `StateFixtureBuilder` configured for Social Leaderboard CV tests.
 * Call `.build()` to produce the state object, or chain `.withOverrides(...)`.
 */
export function initialStateSocialLeaderboard(
  options: SocialLeaderboardPresetOptions = {},
) {
  const {
    featureEnabled = true,
    perpsEnabled = true,
    notificationsEnabled = true,
    linkedSocialProfile = false,
    gifApiEnabled = false,
  } = options;

  return createStateFixture()
    .withMinimalAccounts()
    .withMinimalMainnetNetwork()
    .withMinimalKeyringController()
    .withRemoteFeatureFlags({
      aiSocialLeaderboardEnabled: makeVersionFlag(featureEnabled),
      aiSocialLeaderboardPerpsEnabled: makeVersionFlag(perpsEnabled),
      // Cache-refresh flag: off by default to avoid extra calls in tests.
      aiSocialAusCacheRefreshEnabled: makeVersionFlag(false),
      aiSocialGifApi: makeVersionFlag(gifApiEnabled),
    })
    .withOverrides({
      engine: {
        backgroundState: {
          // isUnlocked: true so useTopTraders query is enabled.
          KeyringController: { isUnlocked: true, keyrings: [] },
          // A resolved non-UK IP so Copy trade stays visible. UK and an
          // unfinished lookup hide it.
          GeolocationController: { location: 'US', status: 'complete' },
          NotificationServicesController: {
            isNotificationServicesEnabled: notificationsEnabled,
            isFeatureAnnouncementsEnabled: true,
            isMetamaskNotificationsFeatureSeen: true,
            isUpdatingMetamaskNotifications: false,
            isFetchingMetamaskNotifications: false,
            isUpdatingMetamaskNotificationsAccount: [],
            metamaskNotificationsReadList: [],
            metamaskNotificationsList: [],
          },
          NotificationServicesPushController: {
            isPushEnabled: notificationsEnabled,
            isUpdatingFCMToken: false,
            fcmToken: 'mock-fcm-token',
          },
          ...(linkedSocialProfile
            ? {
                ProfileController: {
                  profile: CV_SOCIAL_PROFILE,
                },
              }
            : {}),
        },
      },
      settings: {
        basicFunctionalityEnabled: true,
      },
    } as DeepPartial<RootState>);
}
