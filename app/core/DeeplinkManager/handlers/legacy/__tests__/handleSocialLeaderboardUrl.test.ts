import NavigationService from '../../../../NavigationService';
import DevLogger from '../../../../SDKConnect/utils/DevLogger';
import { navigateToSocialLeaderboardFromDeeplink } from '../../../../../components/Views/SocialLeaderboard/Onboarding/socialLeaderboardOnboardingNavigation';
import { handleSocialLeaderboardUrl } from '../handleSocialLeaderboardUrl';

jest.mock('../../../../NavigationService', () => ({
  navigation: {
    navigate: jest.fn(),
    dispatch: jest.fn(),
    getRootState: jest.fn(),
  },
}));

jest.mock('../../../../SDKConnect/utils/DevLogger', () => ({
  log: jest.fn(),
}));

jest.mock(
  '../../../../../components/Views/SocialLeaderboard/Onboarding/socialLeaderboardOnboardingNavigation',
  () => ({
    navigateToSocialLeaderboardFromDeeplink: jest.fn(),
  }),
);

describe('handleSocialLeaderboardUrl', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('routes into Social home through the deeplink navigation helper with the deep link source', () => {
    handleSocialLeaderboardUrl();

    expect(navigateToSocialLeaderboardFromDeeplink).toHaveBeenCalledWith(
      NavigationService.navigation,
      { source: 'deep_link' },
    );
  });

  it.each([
    ['trending', 'trending'],
    ['following', 'following'],
    ['leaderboard', 'leaderboard'],
    ['live-trades', 'live'],
    ['LIVE-TRADES', 'live'],
  ] as const)('forwards tab %s as initialTab %s', (tab, initialTab) => {
    handleSocialLeaderboardUrl({ actionPath: `?tab=${tab}` });

    expect(navigateToSocialLeaderboardFromDeeplink).toHaveBeenCalledWith(
      NavigationService.navigation,
      { source: 'deep_link', initialTab },
    );
  });

  it('drops an unknown tab so V1 stays on trending', () => {
    handleSocialLeaderboardUrl({ actionPath: '?tab=feed' });

    expect(navigateToSocialLeaderboardFromDeeplink).toHaveBeenCalledWith(
      NavigationService.navigation,
      { source: 'deep_link' },
    );
  });

  it('ignores unrelated query params', () => {
    handleSocialLeaderboardUrl({ actionPath: '?ignored=true' });

    expect(navigateToSocialLeaderboardFromDeeplink).toHaveBeenCalledWith(
      NavigationService.navigation,
      { source: 'deep_link' },
    );
  });

  it('falls back to Social home when parsing throws', () => {
    const searchParamsSpy = jest
      .spyOn(global, 'URLSearchParams')
      .mockImplementationOnce(() => {
        throw new Error('Parse failed');
      });

    try {
      handleSocialLeaderboardUrl({ actionPath: '?tab=trending' });
    } finally {
      searchParamsSpy.mockRestore();
    }

    expect(navigateToSocialLeaderboardFromDeeplink).toHaveBeenCalledTimes(1);
    expect(navigateToSocialLeaderboardFromDeeplink).toHaveBeenCalledWith(
      NavigationService.navigation,
      { source: 'deep_link' },
    );
    expect(DevLogger.log).toHaveBeenCalledWith(
      '[handleSocialLeaderboardUrl] Failed to handle deeplink:',
      expect.any(Error),
    );
  });
});
