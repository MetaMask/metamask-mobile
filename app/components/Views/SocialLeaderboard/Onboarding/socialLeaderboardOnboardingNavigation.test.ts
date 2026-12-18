import Routes from '../../../../constants/navigation/Routes';
import {
  finishProfileOnboardingToSocialTab,
  navigateToSocialLeaderboard,
  navigateToSocialTab,
  popToSocialTab,
} from './socialLeaderboardOnboardingNavigation';

describe('socialLeaderboardOnboardingNavigation', () => {
  describe('navigateToSocialLeaderboard', () => {
    it('selects the Social tab under Home with the source', () => {
      const navigate = jest.fn();

      navigateToSocialLeaderboard(navigate, { source: 'home_carousel' });

      expect(navigate).toHaveBeenCalledTimes(1);
      expect(navigate).toHaveBeenCalledWith(
        Routes.HOME_TABS,
        { screen: Routes.SOCIAL.TAB, params: { source: 'home_carousel' } },
        { pop: true },
      );
    });

    it('selects the Social tab without params when none are provided', () => {
      const navigate = jest.fn();

      navigateToSocialLeaderboard(navigate);

      expect(navigate).toHaveBeenCalledWith(
        Routes.HOME_TABS,
        { screen: Routes.SOCIAL.TAB, params: undefined },
        { pop: true },
      );
    });

    it('forwards the initial tab to the Social tab', () => {
      const navigate = jest.fn();

      navigateToSocialLeaderboard(navigate, {
        source: 'perps_home',
        initialTab: 'leaderboard',
      });

      expect(navigate).toHaveBeenCalledWith(
        Routes.HOME_TABS,
        {
          screen: Routes.SOCIAL.TAB,
          params: { source: 'perps_home', initialTab: 'leaderboard' },
        },
        { pop: true },
      );
    });
  });

  describe('navigateToSocialTab', () => {
    it('selects the Social tab with the source', () => {
      const navigate = jest.fn();

      navigateToSocialTab(navigate, { source: 'nav_tab' });

      expect(navigate).toHaveBeenCalledTimes(1);
      expect(navigate).toHaveBeenCalledWith(Routes.SOCIAL.TAB, {
        source: 'nav_tab',
      });
    });
  });

  describe('finishProfileOnboardingToSocialTab', () => {
    it('pops onboarding back to Home and selects the Social tab', () => {
      const navigate = jest.fn();

      finishProfileOnboardingToSocialTab({ navigate });

      expect(navigate).toHaveBeenCalledTimes(1);
      expect(navigate).toHaveBeenCalledWith(
        Routes.HOME_TABS,
        { screen: Routes.SOCIAL.TAB },
        { pop: true },
      );
    });
  });

  describe('popToSocialTab', () => {
    it('pops the current flow back to Home and selects the Social tab', () => {
      const navigate = jest.fn();

      popToSocialTab({ navigate });

      expect(navigate).toHaveBeenCalledTimes(1);
      expect(navigate).toHaveBeenCalledWith(
        Routes.HOME_TABS,
        { screen: Routes.SOCIAL.TAB },
        { pop: true },
      );
    });
  });
});
