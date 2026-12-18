import {
  SOCIAL_LAST_TRADE_AT,
  SOCIAL_POST_TRADE_PROMPTS,
  SOCIAL_TAB_VISITED,
  SOCIAL_TERMS_ACCEPTED,
} from '#app/constants/storage';
import {
  getLocalSocialProfileSnapshot,
  saveLocalSocialProfile,
} from '#app/components/Views/SocialLeaderboard/MyProfileView/hooks/localSocialProfileStore';
import {
  acceptSocialTerms,
  hasAcceptedSocialTerms,
  resetSocialTermsAcceptance,
} from '#app/components/Views/SocialLeaderboard/terms/socialTermsAcceptance';
import StorageWrapper from '#app/store/storage-wrapper';
import Logger from '#app/util/Logger';
import { clearSocialIdentityState } from './clearSocialIdentityState';

const mockStorage = new Map<string, string>();

jest.mock('#app/store/storage-wrapper', () => ({
  __esModule: true,
  default: {
    getItemSync: jest.fn((key: string) => mockStorage.get(key) ?? null),
    setItem: jest.fn(async (key: string, value: string) => {
      mockStorage.set(key, value);
    }),
    removeItem: jest.fn(async (key: string) => {
      mockStorage.delete(key);
    }),
  },
}));

jest.mock('#app/util/Logger', () => ({
  __esModule: true,
  default: {
    error: jest.fn(),
    log: jest.fn(),
  },
}));

const onboardedProfile = {
  profileId: 'old-profile',
  displayName: 'Flash Sky Monk',
  handle: 'flash_sky_monk',
  bio: null,
  imageUrl: null,
  avatarPresetId: 'fox',
  rankingTag: null,
  xHandle: null,
  followerCount: 0,
  linkedAccountId: 'account-1',
  shareTradingActivity: true,
};

describe('clearSocialIdentityState', () => {
  const clearState = jest.fn();
  const controllers = { ProfileController: { clearState } };

  beforeEach(async () => {
    mockStorage.clear();
    clearState.mockReset();
    jest.mocked(Logger.error).mockClear();
    await resetSocialTermsAcceptance();
    saveLocalSocialProfile(onboardedProfile);
  });

  it('clears the persisted profile and in-memory overlay', async () => {
    await clearSocialIdentityState(controllers);

    expect(clearState).toHaveBeenCalledTimes(1);
    expect(getLocalSocialProfileSnapshot().profile).toBeNull();
  });

  it('removes per-identity consent and activity without removing unrelated storage', async () => {
    mockStorage.set(SOCIAL_TAB_VISITED, 'true');
    mockStorage.set(SOCIAL_LAST_TRADE_AT, '1700000000000');
    mockStorage.set(SOCIAL_POST_TRADE_PROMPTS, '{}');
    mockStorage.set(SOCIAL_TERMS_ACCEPTED, 'v1');
    mockStorage.set('@MetaMask:unrelated', 'keep');

    await clearSocialIdentityState(controllers);

    expect(mockStorage.has(SOCIAL_TAB_VISITED)).toBe(false);
    expect(mockStorage.has(SOCIAL_LAST_TRADE_AT)).toBe(false);
    expect(mockStorage.has(SOCIAL_POST_TRADE_PROMPTS)).toBe(false);
    expect(mockStorage.has(SOCIAL_TERMS_ACCEPTED)).toBe(false);
    expect(mockStorage.get('@MetaMask:unrelated')).toBe('keep');
    expect(StorageWrapper.removeItem).toHaveBeenCalledWith(
      SOCIAL_TERMS_ACCEPTED,
    );
  });

  it('forgets an in-process terms acceptance that storage no longer has', async () => {
    await acceptSocialTerms();

    expect(hasAcceptedSocialTerms()).toBe(true);

    mockStorage.delete(SOCIAL_TERMS_ACCEPTED);

    await clearSocialIdentityState(controllers);

    expect(hasAcceptedSocialTerms()).toBe(false);
  });

  it('still removes storage when clearing the profile controller throws', async () => {
    clearState.mockImplementation(() => {
      throw new Error('profile clear failed');
    });
    mockStorage.set(SOCIAL_TAB_VISITED, 'true');

    await expect(
      clearSocialIdentityState(controllers),
    ).resolves.toBeUndefined();

    expect(mockStorage.has(SOCIAL_TAB_VISITED)).toBe(false);
    expect(Logger.error).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'profile clear failed' }),
      'Failed to clear ProfileController during wallet reset',
    );
  });
});
