import Routes from '../../../../../constants/navigation/Routes';
import { selectSocialLeaderboardEnabled } from '../../../../../selectors/featureFlagController/socialLeaderboard';
import { selectProfileControllerLinkedEvmAddress } from '../../../../../selectors/profileController';
import { navigateToSocialOnboarding } from '../../../../../components/Views/SocialLeaderboard/ProfileOnboarding/navigateToSocialOnboarding';
import { setPendingSocialEntry } from '../../../../../components/Views/SocialLeaderboard/terms/socialTermsAcceptance';
import NavigationService from '../../../../NavigationService';
import { handleSocialLeaderboardUrl } from '../handleSocialLeaderboardUrl';
import { handleSocialPostPageUrl } from '../handleSocialPostPageUrl';

jest.mock('../../../../NavigationService', () => ({
  navigation: { navigate: jest.fn() },
}));
jest.mock('../../../../redux', () => ({
  store: { getState: jest.fn() },
}));
jest.mock(
  '../../../../../selectors/featureFlagController/socialLeaderboard',
  () => ({
    selectSocialLeaderboardEnabled: jest.fn(),
  }),
);
jest.mock('../../../../../selectors/profileController', () => ({
  selectProfileControllerLinkedEvmAddress: jest.fn(),
}));
jest.mock(
  '../../../../../components/Views/SocialLeaderboard/ProfileOnboarding/navigateToSocialOnboarding',
  () => ({ navigateToSocialOnboarding: jest.fn() }),
);
jest.mock(
  '../../../../../components/Views/SocialLeaderboard/terms/socialTermsAcceptance',
  () => ({ setPendingSocialEntry: jest.fn() }),
);
jest.mock('../../../../SDKConnect/utils/DevLogger', () => ({ log: jest.fn() }));
jest.mock('../handleSocialLeaderboardUrl', () => ({
  handleSocialLeaderboardUrl: jest.fn(),
}));

const commentId = '81fe2047-87cc-460e-ad3e-d1768d34e165';
const actionPath = `/post/${commentId}`;
const navigate = jest.mocked(NavigationService.navigation.navigate);

describe('handleSocialPostPageUrl', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(selectSocialLeaderboardEnabled).mockReturnValue(true);
    jest
      .mocked(selectProfileControllerLinkedEvmAddress)
      .mockReturnValue('0x1111111111111111111111111111111111111111');
  });

  it('opens the post with the decoded optional author ID', () => {
    handleSocialPostPageUrl({
      actionPath: `${actionPath}?traderId=trader%2D1#preview`,
    });

    expect(navigate).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledWith(Routes.SOCIAL.POST_PAGE, {
      commentId,
      traderId: 'trader-1',
    });
  });

  it('opens the post without a trader ID if one was not supplied', () => {
    handleSocialPostPageUrl({ actionPath });

    expect(navigate).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledWith(Routes.SOCIAL.POST_PAGE, {
      commentId,
    });
  });

  it('selects the Social feed before opening the post on cold start', () => {
    handleSocialPostPageUrl({ actionPath, isColdStart: true });

    expect(navigate).toHaveBeenNthCalledWith(
      1,
      Routes.HOME_TABS,
      {
        screen: Routes.SOCIAL.TAB,
        params: { source: 'deep_link', initialTab: 'trending' },
      },
      { pop: true },
    );
    expect(navigate).toHaveBeenNthCalledWith(2, Routes.SOCIAL.POST_PAGE, {
      commentId,
    });
  });

  it('resumes the original post after Social profile onboarding', () => {
    jest.mocked(selectProfileControllerLinkedEvmAddress).mockReturnValue(null);

    handleSocialPostPageUrl({ actionPath: `${actionPath}?traderId=trader-1` });

    expect(navigateToSocialOnboarding).toHaveBeenCalledWith(
      expect.any(Function),
      { trigger: 'deeplink' },
    );
    expect(navigate).not.toHaveBeenCalled();

    const [resume] = jest.mocked(setPendingSocialEntry).mock.lastCall ?? [];
    resume?.();

    expect(navigate).toHaveBeenCalledWith(Routes.SOCIAL.POST_PAGE, {
      commentId,
      traderId: 'trader-1',
    });
  });

  it('holds the pending entry before opening Social onboarding', () => {
    jest.mocked(selectProfileControllerLinkedEvmAddress).mockReturnValue(null);

    handleSocialPostPageUrl({ actionPath });

    const setPendingOrder = jest.mocked(setPendingSocialEntry).mock
      .invocationCallOrder[0];
    const onboardingOrder = jest.mocked(navigateToSocialOnboarding).mock
      .invocationCallOrder[0];
    expect(setPendingOrder).toBeLessThan(onboardingOrder);
  });

  it('falls back to Social home without Social V1 access', () => {
    jest.mocked(selectSocialLeaderboardEnabled).mockReturnValue(false);

    handleSocialPostPageUrl({ actionPath });

    expect(handleSocialLeaderboardUrl).toHaveBeenCalled();
    expect(navigate).not.toHaveBeenCalled();
  });

  it('falls back to Social home for a malformed comment ID', () => {
    handleSocialPostPageUrl({ actionPath: '/post/%ZZ' });

    expect(handleSocialLeaderboardUrl).toHaveBeenCalled();
    expect(navigate).not.toHaveBeenCalled();
  });

  it('falls back to Social home if navigation throws', () => {
    navigate.mockImplementationOnce(() => {
      throw new Error('Navigation unavailable');
    });

    handleSocialPostPageUrl({ actionPath });

    expect(handleSocialLeaderboardUrl).toHaveBeenCalled();
  });
});
