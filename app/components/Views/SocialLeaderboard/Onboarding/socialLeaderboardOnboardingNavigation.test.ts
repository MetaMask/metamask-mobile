import { TabActions } from '@react-navigation/native';
import Routes from '../../../../constants/navigation/Routes';
import {
  finishProfileOnboardingToSocialTab,
  navigateToSocialLeaderboard,
  navigateToSocialLeaderboardFromDeeplink,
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

  describe('navigateToSocialLeaderboardFromDeeplink', () => {
    it('jumps to the Social tab in place when HomeTabs is active', () => {
      const navigate = jest.fn();
      const dispatch = jest.fn();
      const getRootState = jest.fn().mockReturnValue({
        index: 0,
        routes: [
          {
            name: Routes.HOME_TABS,
            state: {
              key: 'tab-key',
              routes: [{ name: Routes.SOCIAL.TAB }],
            },
          },
        ],
      });

      navigateToSocialLeaderboardFromDeeplink(
        { navigate, dispatch, getRootState },
        { source: 'deep_link', initialTab: 'following' },
      );

      expect(dispatch).toHaveBeenCalledTimes(1);
      expect(dispatch).toHaveBeenCalledWith({
        ...TabActions.jumpTo(Routes.SOCIAL.TAB, {
          source: 'deep_link',
          initialTab: 'following',
        }),
        target: 'tab-key',
      });
      expect(navigate).not.toHaveBeenCalled();
    });

    it('jumps to the Social tab in place when the invite sheet is open over HomeTabs', () => {
      const navigate = jest.fn();
      const dispatch = jest.fn();
      const getRootState = jest.fn().mockReturnValue({
        index: 1,
        routes: [
          {
            name: Routes.HOME_TABS,
            state: {
              key: 'tab-key',
              routes: [{ name: Routes.SOCIAL.TAB }],
            },
          },
          { name: Routes.MODAL.REWARDS_MONEY_INVITE_SHEET },
        ],
      });

      navigateToSocialLeaderboardFromDeeplink(
        { navigate, dispatch, getRootState },
        { source: 'deep_link' },
      );

      expect(dispatch).toHaveBeenCalledTimes(1);
      expect(dispatch).toHaveBeenCalledWith({
        ...TabActions.jumpTo(Routes.SOCIAL.TAB, { source: 'deep_link' }),
        target: 'tab-key',
      });
      expect(navigate).not.toHaveBeenCalled();
    });

    it('falls back to navigateToSocialLeaderboard when another screen is active', () => {
      const navigate = jest.fn();
      const dispatch = jest.fn();
      const getRootState = jest.fn().mockReturnValue({
        index: 1,
        routes: [
          {
            name: Routes.HOME_TABS,
            state: {
              key: 'tab-key',
              routes: [{ name: Routes.SOCIAL.TAB }],
            },
          },
          { name: Routes.SETTINGS_VIEW },
        ],
      });

      navigateToSocialLeaderboardFromDeeplink(
        { navigate, dispatch, getRootState },
        { source: 'deep_link' },
      );

      expect(dispatch).not.toHaveBeenCalled();
      expect(navigate).toHaveBeenCalledWith(
        Routes.HOME_TABS,
        { screen: Routes.SOCIAL.TAB, params: { source: 'deep_link' } },
        { pop: true },
      );
    });

    it('falls back to navigateToSocialLeaderboard when HomeTabs does not mount Social', () => {
      const navigate = jest.fn();
      const dispatch = jest.fn();
      const getRootState = jest.fn().mockReturnValue({
        index: 0,
        routes: [
          {
            name: Routes.HOME_TABS,
            state: {
              key: 'tab-key',
              routes: [{ name: Routes.WALLET.HOME }],
            },
          },
        ],
      });

      navigateToSocialLeaderboardFromDeeplink(
        { navigate, dispatch, getRootState },
        { source: 'deep_link' },
      );

      expect(dispatch).not.toHaveBeenCalled();
      expect(navigate).toHaveBeenCalledWith(
        Routes.HOME_TABS,
        { screen: Routes.SOCIAL.TAB, params: { source: 'deep_link' } },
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
