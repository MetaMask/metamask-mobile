import {
  TabActions,
  type NavigationContainerRef,
  type NavigationState,
  type ParamListBase,
  type PartialState,
} from '@react-navigation/native';
import Routes from '../../../../constants/navigation/Routes';
import type { AppNavigationProp } from '../../../../core/NavigationService/types';
import type { SocialLeaderboardTabParams } from '../../../Nav/Main/types/navigation';
import type { SocialShellTab } from '../shell/types';

/**
 * Params forwarded to Follow Trading home.
 * Only `SocialV1View` reads `initialTab`.
 */
interface SocialLeaderboardViewParams {
  source?: string;
  showNotificationsBanner?: boolean;
  initialTab?: SocialShellTab;
}

/**
 * The app's typed `navigate`, shared by React (`useNavigation<AppNavigationProp>()`)
 * and the deeplink layer (`NavigationService.navigation`, whose base
 * `ParamListBase` navigate is assignable here).
 */
type SocialLeaderboardNavigate = AppNavigationProp['navigate'];

type SocialLeaderboardDeeplinkNavigation = Pick<
  NavigationContainerRef<ParamListBase>,
  'dispatch' | 'getRootState'
> & {
  navigate: SocialLeaderboardNavigate;
};

type NavigationRouteState = NavigationState | PartialState<NavigationState>;

const findHomeTabsTargetKey = (
  state: NavigationRouteState | undefined,
): string | undefined => {
  if (!state?.routes) {
    return undefined;
  }
  const activeIndex = state.index ?? 0;
  const activeRouteName = state.routes[activeIndex]?.name;
  const underlyingRouteName =
    activeIndex > 0 ? state.routes[activeIndex - 1]?.name : undefined;
  const canUpdateTabInPlace =
    activeRouteName === Routes.HOME_TABS ||
    (activeRouteName === Routes.MODAL.REWARDS_MONEY_INVITE_SHEET &&
      underlyingRouteName === Routes.HOME_TABS);
  if (canUpdateTabInPlace) {
    const homeTabsRoute = state.routes.find(
      (route) => route.name === Routes.HOME_TABS,
    );
    const homeTabsState = homeTabsRoute?.state;
    if (
      homeTabsState?.key &&
      homeTabsState.routes?.some((route) => route.name === Routes.SOCIAL.TAB)
    ) {
      return homeTabsState.key;
    }
  }
  for (const route of state.routes) {
    const nestedTarget = findHomeTabsTargetKey(route.state);
    if (nestedTarget) {
      return nestedTarget;
    }
  }
  return undefined;
};

/**
 * Entry point into the Social Leaderboard feature. Opens the Social tab under
 * Home with the caller's `source`, so the bottom tab bar stays visible.
 *
 * @param navigate - The caller's navigate function (React or deeplink).
 * @param params - Params forwarded to the Social tab.
 */
export const navigateToSocialLeaderboard = (
  navigate: SocialLeaderboardNavigate,
  params?: SocialLeaderboardViewParams,
): void => {
  navigate(
    Routes.HOME_TABS,
    { screen: Routes.SOCIAL.TAB, params },
    { pop: true },
  );
};

/**
 * Deeplink entry into Social home. When HomeTabs is already mounted with the
 * Social tab and either Home or the Money invite sheet is active, targets the
 * existing tab navigator in place so the sheet stays visible and HomeTabs is
 * not duplicated. Falls back to `navigateToSocialLeaderboard` otherwise.
 */
export const navigateToSocialLeaderboardFromDeeplink = (
  navigation: SocialLeaderboardDeeplinkNavigation,
  params?: SocialLeaderboardViewParams,
): void => {
  const homeTabsTargetKey = findHomeTabsTargetKey(navigation.getRootState());

  if (homeTabsTargetKey) {
    // `jumpTo` switches tabs and updates params without triggering
    // `shouldActionChangeFocus`, which would otherwise pop the invite sheet.
    navigation.dispatch({
      ...TabActions.jumpTo(Routes.SOCIAL.TAB, params),
      target: homeTabsTargetKey,
    });
    return;
  }

  navigateToSocialLeaderboard(navigation.navigate, params);
};

/**
 * Navbar Social tab entry. Lands on `SOCIAL.TAB` so the floating bar selects
 * the tab.
 */
export const navigateToSocialTab = (
  navigate: SocialLeaderboardNavigate,
  params?: SocialLeaderboardViewParams,
): void => {
  navigate(Routes.SOCIAL.TAB, params);
};

/**
 * Pops the root stack and selects the Social tab under Home (Social V1 only).
 *
 * @param navigation - The caller's navigation object.
 * @param params - Optional Social tab params, such as the V1 `initialTab`.
 */
export const popToSocialTab = (
  navigation: Pick<AppNavigationProp, 'navigate'>,
  params?: SocialLeaderboardTabParams,
): void => {
  navigation.navigate(
    Routes.HOME_TABS,
    params
      ? { screen: Routes.SOCIAL.TAB, params }
      : { screen: Routes.SOCIAL.TAB },
    { pop: true },
  );
};

/**
 * Leaves profile onboarding after **Let's go** on the manual path. Pops the
 * onboarding screen off the stack and selects the Social tab under Home, so the
 * bottom tab bar stays visible and Back returns to the previous screen.
 *
 * The pop uses the onboarding screen's animation. The ready step sets that to
 * `slide_from_left` before Let's go, so the ready screen leaves to the left.
 *
 * @param navigation - The onboarding screen's navigation object.
 */
export const finishProfileOnboardingToSocialTab = (
  navigation: Pick<AppNavigationProp, 'navigate'>,
): void => {
  popToSocialTab(navigation);
};
