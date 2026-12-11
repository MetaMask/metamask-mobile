import { type AppThemeKey } from '../../util/theme/models';
import { type ChartType } from '../../components/UI/Charts/AdvancedChart/AdvancedChart.types';
import {
  type CheckForDeeplinkAction,
  type PasswordSetAction,
  type PasswordUnsetAction,
  type SeedphraseBackedUpAction,
  type SeedphraseNotBackedUpAction,
  type SrpBackedUpAction,
  type SrpNotBackedUpAction,
  type BackUpSeedphraseVisibleAction,
  type BackUpSeedphraseNotVisibleAction,
  type ProtectModalVisibleAction,
  type ProtectModalNotVisibleAction,
  type LoadingSetAction,
  type LoadingUnsetAction,
  type SetGasEducationCarouselSeenAction,
  type LoginAction,
  type LogoutAction,
  type SetAppThemeAction,
  type CheckedAuthAction,
  type PersistedDataLoadedAction,
  type SetAppServicesReadyAction,
  type SetExistingUserAction,
  type SetIsConnectionRemovedAction,
  type SetMultichainAccountsIntroModalSeenAction,
  type SetMusdConversionEducationSeenAction,
  type SetMusdConversionAssetDetailCtaSeenAction,
  type ClearMusdConversionAssetDetailCtasSeenAction,
  type SetMoneySplashSeenAction,
  type SetVbaSplashSeenAction,
  type SetMoneyEarnBannerDismissedAction,
  type ClearMoneyEarnBannerDismissedTokensAction,
  type SetTokenOverviewChartTypeAction,
  type SetTokenOverviewChartIntervalAction,
  type SetTokenOverviewChartHeightRatioAction,
  type SetTokenIndicatorsAction,
  type SetOnboardingStepperStepAction,
  type SetAppInstallEventFiredAction,
  type SetPendingAppInstallAction,
  type ClearPendingAppInstallAction,
  type SetBridgeLimitTabSeenAction,
  type SetBridgeRecurringTabSeenAction,
  UserActionType,
} from './types';
import { type PendingAppInstall } from '../../reducers/user/types';

export * from './types';

export function checkForDeeplink(): CheckForDeeplinkAction {
  return {
    type: UserActionType.CHECK_FOR_DEEPLINK,
  };
}

export function passwordSet(): PasswordSetAction {
  return {
    type: UserActionType.PASSWORD_SET,
  };
}

export function passwordUnset(): PasswordUnsetAction {
  return {
    type: UserActionType.PASSWORD_UNSET,
  };
}

export function seedphraseBackedUp(): SeedphraseBackedUpAction {
  return {
    type: UserActionType.SEEDPHRASE_BACKED_UP,
  };
}

export function seedphraseNotBackedUp(): SeedphraseNotBackedUpAction {
  return {
    type: UserActionType.SEEDPHRASE_NOT_BACKED_UP,
  };
}

/**
 * Marks a specific (generated) SRP as backed up, keyed by its keyring id.
 *
 * @param keyringId - The keyring id (entropy source) of the backed-up SRP.
 */
export function srpBackedUp(keyringId: string): SrpBackedUpAction {
  return {
    type: UserActionType.SRP_BACKED_UP,
    payload: { keyringId },
  };
}

/**
 * Marks a specific (generated) SRP as not yet backed up, keyed by its keyring
 * id. Only generated SRPs should be tracked here; imported SRPs are never
 * recorded.
 *
 * @param keyringId - The keyring id (entropy source) of the generated SRP.
 */
export function srpNotBackedUp(keyringId: string): SrpNotBackedUpAction {
  return {
    type: UserActionType.SRP_NOT_BACKED_UP,
    payload: { keyringId },
  };
}

export function backUpSeedphraseAlertVisible(): BackUpSeedphraseVisibleAction {
  return {
    type: UserActionType.BACK_UP_SEEDPHRASE_VISIBLE,
  };
}

export function backUpSeedphraseAlertNotVisible(): BackUpSeedphraseNotVisibleAction {
  return {
    type: UserActionType.BACK_UP_SEEDPHRASE_NOT_VISIBLE,
  };
}

export function protectWalletModalVisible(): ProtectModalVisibleAction {
  return {
    type: UserActionType.PROTECT_MODAL_VISIBLE,
  };
}

export function protectWalletModalNotVisible(): ProtectModalNotVisibleAction {
  return {
    type: UserActionType.PROTECT_MODAL_NOT_VISIBLE,
  };
}

export function loadingSet(loadingMsg: string): LoadingSetAction {
  return {
    type: UserActionType.LOADING_SET,
    loadingMsg,
  };
}

export function loadingUnset(): LoadingUnsetAction {
  return {
    type: UserActionType.LOADING_UNSET,
  };
}

export function setGasEducationCarouselSeen(): SetGasEducationCarouselSeenAction {
  return {
    type: UserActionType.SET_GAS_EDUCATION_CAROUSEL_SEEN,
  };
}

export function logIn(): LoginAction {
  return {
    type: UserActionType.LOGIN,
  };
}

export function logOut(): LogoutAction {
  return {
    type: UserActionType.LOGOUT,
  };
}

export function setAppTheme(theme: AppThemeKey): SetAppThemeAction {
  return {
    type: UserActionType.SET_APP_THEME,
    payload: { theme },
  };
}

/**
 * Temporary action to control auth flow
 *
 * @param initialScreen - "login" or "onboarding"
 */
export function checkedAuth(initialScreen: string): CheckedAuthAction {
  return {
    type: UserActionType.CHECKED_AUTH,
    payload: {
      initialScreen,
    },
  };
}

/**
 * Action to signal that persisted data has been loaded
 */
export function onPersistedDataLoaded(): PersistedDataLoadedAction {
  return {
    type: UserActionType.ON_PERSISTED_DATA_LOADED,
  };
}

/**
 * Action to signal that app services are ready
 */
export function setAppServicesReady(): SetAppServicesReadyAction {
  return {
    type: UserActionType.SET_APP_SERVICES_READY,
  };
}

/**
 * Action to set existing user flag
 */
export function setExistingUser(existingUser: boolean): SetExistingUserAction {
  return {
    type: UserActionType.SET_EXISTING_USER,
    payload: { existingUser },
  };
}

/**
 * Action to set isConnectionRemoved state
 */
export function setIsConnectionRemoved(
  isConnectionRemoved: boolean,
): SetIsConnectionRemovedAction {
  return {
    type: UserActionType.SET_IS_CONNECTION_REMOVED,
    payload: { isConnectionRemoved },
  };
}

/**
 * Action to set multichain accounts intro modal as seen
 */
export function setMultichainAccountsIntroModalSeen(
  seen: boolean,
): SetMultichainAccountsIntroModalSeenAction {
  return {
    type: UserActionType.SET_MULTICHAIN_ACCOUNTS_INTRO_MODAL_SEEN,
    payload: { seen },
  };
}

/**
 * Action to set mUSD conversion education as seen
 */
export function setMusdConversionEducationSeen(
  seen: boolean,
): SetMusdConversionEducationSeenAction {
  return {
    type: UserActionType.SET_MUSD_CONVERSION_EDUCATION_SEEN,
    payload: { seen },
  };
}

export function setMusdConversionAssetDetailCtaSeen(
  key: string,
): SetMusdConversionAssetDetailCtaSeenAction {
  return {
    type: UserActionType.SET_MUSD_CONVERSION_ASSET_DETAIL_CTA_SEEN,
    payload: { key },
  };
}

/**
 * Clears persisted mUSD asset-detail CTA dismissals (fresh-install behavior for CTAs).
 */
export function clearMusdConversionAssetDetailCtasSeen(): ClearMusdConversionAssetDetailCtasSeenAction {
  return {
    type: UserActionType.CLEAR_MUSD_CONVERSION_ASSET_DETAIL_CTAS_SEEN,
  };
}

export function setMoneySplashSeen(seen: boolean): SetMoneySplashSeenAction {
  return {
    type: UserActionType.SET_MONEY_SPLASH_SEEN,
    payload: { seen },
  };
}

export function setVbaSplashSeen(seen: boolean): SetVbaSplashSeenAction {
  return {
    type: UserActionType.SET_VBA_SPLASH_SEEN,
    payload: { seen },
  };
}

export function setMoneyEarnBannerDismissed(
  key: string,
): SetMoneyEarnBannerDismissedAction {
  return {
    type: UserActionType.SET_MONEY_EARN_BANNER_DISMISSED,
    payload: { key },
  };
}

/**
 * Clears persisted Earn banner dismissals (fresh-install behavior for the banner).
 */
export function clearMoneyEarnBannerDismissedTokens(): ClearMoneyEarnBannerDismissedTokensAction {
  return {
    type: UserActionType.CLEAR_MONEY_EARN_BANNER_DISMISSED_TOKENS,
  };
}

/**
 * Action to set token overview chart type preference
 */
export function setTokenOverviewChartType(
  chartType: ChartType,
): SetTokenOverviewChartTypeAction {
  return {
    type: UserActionType.SET_TOKEN_OVERVIEW_CHART_TYPE,
    payload: { chartType },
  };
}

/**
 * Action to set token overview candle interval preference (technical indicators path).
 */
export function setTokenOverviewChartInterval(
  interval: string,
): SetTokenOverviewChartIntervalAction {
  return {
    type: UserActionType.SET_TOKEN_OVERVIEW_CHART_INTERVAL,
    payload: { interval },
  };
}

/**
 * Action to set the token overview chart height (fraction of the screen
 * height). Applies to every token.
 */
export function setTokenOverviewChartHeightRatio(
  ratio: number,
): SetTokenOverviewChartHeightRatioAction {
  return {
    type: UserActionType.SET_TOKEN_OVERVIEW_CHART_HEIGHT_RATIO,
    payload: { ratio },
  };
}

/**
 * Action to set active technical indicators for token charts
 */
export function setTokenIndicators(
  indicators: string[],
): SetTokenIndicatorsAction {
  return {
    type: UserActionType.SET_TOKEN_INDICATORS,
    payload: { indicators },
  };
}

/**
 * Action to set the current step for a named onboarding stepper.
 * Keyed by stepperId to support multiple independent steppers without
 * adding new Redux fields per product.
 */
export function setOnboardingStepperStep(
  stepperId: string,
  step: number,
): SetOnboardingStepperStepAction {
  return {
    type: UserActionType.SET_ONBOARDING_STEPPER_STEP,
    payload: { stepperId, step },
  };
}

export function setAppInstallEventFired(): SetAppInstallEventFiredAction {
  return {
    type: UserActionType.SET_APP_INSTALL_EVENT_FIRED,
  };
}

/**
 * Action to record an install that is waiting for an analytics consent decision.
 */
export function setPendingAppInstall(
  pendingAppInstall: PendingAppInstall,
): SetPendingAppInstallAction {
  return {
    type: UserActionType.SET_PENDING_APP_INSTALL,
    payload: { pendingAppInstall },
  };
}

/**
 * Action to drop a pending install, used when the user declines analytics.
 */
export function clearPendingAppInstall(): ClearPendingAppInstallAction {
  return {
    type: UserActionType.CLEAR_PENDING_APP_INSTALL,
  };
}

/**
 * Action to mark the Swaps Limit tab as opened, dismissing its discovery dot.
 */
export function setBridgeLimitTabSeen(): SetBridgeLimitTabSeenAction {
  return {
    type: UserActionType.SET_BRIDGE_LIMIT_TAB_SEEN,
  };
}

/**
 * Action to mark the Swaps Recurring tab as opened, dismissing its discovery dot.
 */
export function setBridgeRecurringTabSeen(): SetBridgeRecurringTabSeenAction {
  return {
    type: UserActionType.SET_BRIDGE_RECURRING_TAB_SEEN,
  };
}
