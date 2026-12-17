import { CommonActions, type NavigationState } from '@react-navigation/native';
import Routes from '../../../../../constants/navigation/Routes';
import type { AppNavigationProp } from '../../../../../core/NavigationService/types';

/**
 * Removes the screens that sit above Home in the main stack, such as the
 * Accounts menu that opened Pro Hub. Pro Hub stays on top and does not change.
 *
 * Call this before you leave Pro Hub for a screen in the main stack. Pro Hub
 * closes and the new screen opens. Without this, the Accounts menu shows
 * below the new screen during that change.
 */
export const trimMainStackToHome = (navigation: AppNavigationProp): void => {
  const currentState = navigation.getState();
  const needsTrim = currentState?.routes.some((route) => {
    if (route.name !== Routes.ONBOARDING.HOME_NAV || !route.state) {
      return false;
    }

    const homeIndex = route.state.routes.findIndex(
      (mainRoute) => mainRoute.name === Routes.HOME_TABS,
    );
    return homeIndex !== -1 && homeIndex < route.state.routes.length - 1;
  });

  if (!needsTrim) {
    return;
  }

  navigation.dispatch((state: NavigationState) => {
    const routes = state.routes.map((route) => {
      if (route.name !== Routes.ONBOARDING.HOME_NAV || !route.state) {
        return route;
      }

      const mainState = route.state;
      const homeIndex = mainState.routes.findIndex(
        (mainRoute) => mainRoute.name === Routes.HOME_TABS,
      );
      if (homeIndex === -1 || homeIndex === mainState.routes.length - 1) {
        return route;
      }

      return {
        ...route,
        state: {
          ...mainState,
          routes: mainState.routes.slice(0, homeIndex + 1),
          index: homeIndex,
        },
      };
    });

    return CommonActions.reset({ ...state, routes });
  });
};
