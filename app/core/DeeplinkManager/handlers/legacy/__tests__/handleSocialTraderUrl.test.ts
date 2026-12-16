import Routes from '../../../../../constants/navigation/Routes';
import NavigationService from '../../../../NavigationService';
import DevLogger from '../../../../SDKConnect/utils/DevLogger';
import { handleSocialTraderUrl } from '../handleSocialTraderUrl';
import { navigateToSocialV1Profile } from '../../../../../components/Views/SocialLeaderboard/navigation/navigateToSocialV1Profile';
import { openSocialTraderPreviewIfNotJoined } from '../../../../../components/Views/SocialLeaderboard/TraderPreviewSheet/openSocialTraderPreview';

jest.mock(
  '../../../../../components/Views/SocialLeaderboard/TraderPreviewSheet/openSocialTraderPreview',
  () => ({ openSocialTraderPreviewIfNotJoined: jest.fn(() => false) }),
);

jest.mock('../../../../NavigationService', () => ({
  navigation: {
    navigate: jest.fn(),
  },
}));

jest.mock('../../../../SDKConnect/utils/DevLogger', () => ({
  log: jest.fn(),
}));

jest.mock(
  '../../../../../components/Views/SocialLeaderboard/navigation/navigateToSocialV1Profile',
  () => ({
    navigateToSocialV1Profile: jest.fn(),
  }),
);

describe('handleSocialTraderUrl', () => {
  const mockNavigate = NavigationService.navigation.navigate as jest.Mock;
  const mockOpenPreview = jest.mocked(openSocialTraderPreviewIfNotJoined);

  beforeEach(() => {
    jest.clearAllMocks();
    mockOpenPreview.mockReturnValue(false);
  });

  it('opens the trader preview instead of the profile when the user has not joined Social', () => {
    mockOpenPreview.mockReturnValue(true);

    handleSocialTraderUrl({ actionPath: '?traderId=trader-1' });

    expect(mockOpenPreview).toHaveBeenCalledWith(NavigationService.navigation, {
      kind: 'trader',
      traderId: 'trader-1',
    });
    expect(navigateToSocialV1Profile).not.toHaveBeenCalled();
  });

  it('opens the Social V1 trader profile when the user has joined Social', () => {
    handleSocialTraderUrl({ actionPath: '?traderId=trader-1' });

    expect(mockOpenPreview).toHaveBeenCalledTimes(1);
    expect(navigateToSocialV1Profile).toHaveBeenCalledWith(
      NavigationService.navigation,
      {
        traderId: 'trader-1',
        source: 'deep_link',
      },
    );
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('decodes an encoded traderId', () => {
    handleSocialTraderUrl({
      actionPath: '?traderId=trader%20id%2Fwith%20reserved%3Fchars',
    });

    expect(navigateToSocialV1Profile).toHaveBeenCalledWith(
      NavigationService.navigation,
      expect.objectContaining({
        traderId: 'trader id/with reserved?chars',
      }),
    );
  });

  it('ignores a URL fragment after the traderId', () => {
    handleSocialTraderUrl({ actionPath: '?traderId=trader-1#preview' });

    expect(navigateToSocialV1Profile).toHaveBeenCalledWith(
      NavigationService.navigation,
      expect.objectContaining({ traderId: 'trader-1' }),
    );
  });

  it('falls back to Social home when traderId is missing', () => {
    handleSocialTraderUrl({ actionPath: '' });

    expect(mockNavigate).toHaveBeenCalledWith(
      Routes.HOME_TABS,
      { screen: Routes.SOCIAL.TAB },
      { pop: true },
    );
    expect(navigateToSocialV1Profile).not.toHaveBeenCalled();
    expect(DevLogger.log).toHaveBeenCalledWith(
      '[handleSocialTraderUrl] Missing traderId, falling back to social home',
    );
  });

  it('falls back to the Social tab when traderId is blank', () => {
    handleSocialTraderUrl({ actionPath: '?traderId=%20%20' });

    expect(mockNavigate).toHaveBeenCalledWith(
      Routes.HOME_TABS,
      { screen: Routes.SOCIAL.TAB },
      { pop: true },
    );
  });

  it('falls back to the Social tab when navigation throws', () => {
    jest.mocked(navigateToSocialV1Profile).mockImplementationOnce(() => {
      throw new Error('Navigation failed');
    });

    handleSocialTraderUrl({ actionPath: '?traderId=trader-1' });

    expect(mockNavigate).toHaveBeenLastCalledWith(
      Routes.HOME_TABS,
      { screen: Routes.SOCIAL.TAB },
      { pop: true },
    );
  });
});
