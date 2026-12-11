import { RootState } from '..';
import { ChartType } from '../../components/UI/Charts/AdvancedChart/AdvancedChart.types';
import {
  DEFAULT_TOKEN_OVERVIEW_CHART_INTERVAL,
  clampTokenOverviewChartHeightRatio,
  isTokenOverviewChartInterval,
} from '../../components/UI/AssetOverview/Price/tokenOverviewChart.constants';

/**
 * Selects the user state
 */
export const selectUserState = (state: RootState) => state.user;

/**
 * Selects the appServicesReady state
 */
export const selectAppServicesReady = (state: RootState) =>
  state.user.appServicesReady;

/**
 * Selects the userLoggedIn state
 */
export const selectUserLoggedIn = (state: RootState) => state.user.userLoggedIn;

/**
 * Selects the passwordSet state
 */
export const selectPasswordSet = (state: RootState) => state.user.passwordSet;

/**
 * Selects the seedphraseBackedUp state
 */
export const selectSeedphraseBackedUp = (state: RootState) =>
  state.user.seedphraseBackedUp;

/**
 * Selects the per-SRP backup status map (keyed by keyring id). Only generated
 * SRPs have entries; a missing key means the status is unknown / not tracked.
 */
export const selectSrpBackupState = (
  state: RootState,
): Record<string, boolean> => state.user?.srpBackupState ?? {};

/**
 * Selects the existingUser state
 */
export const selectExistingUser = (state: RootState) => state.user.existingUser;

/**
 * Selects the isConnectionRemoved state
 */
export const selectIsConnectionRemoved = (state: RootState) =>
  state.user.isConnectionRemoved;

/**
 * Selects the multichainAccountsIntroModalSeen state
 */
export const selectMultichainAccountsIntroModalSeen = (state: RootState) =>
  state.user?.multichainAccountsIntroModalSeen ?? false;

/**
 * Selects the musdConversionEducationSeen state
 */
export const selectMusdConversionEducationSeen = (state: RootState) =>
  state.user?.musdConversionEducationSeen ?? false;

/**
 * Selects the musdConversionAssetDetailCtasSeen state
 */
export const selectMusdConversionAssetDetailCtasSeen = (state: RootState) =>
  state.user?.musdConversionAssetDetailCtasSeen ?? {};

export const selectMoneySplashSeen = (state: RootState) =>
  state.user?.moneySplashSeen ?? false;

export const selectVbaSplashSeen = (state: RootState) =>
  state.user?.vbaSplashSeen ?? false;

/**
 * Selects the moneyEarnBannerDismissedTokens state
 */
export const selectMoneyEarnBannerDismissedTokens = (state: RootState) =>
  state.user?.moneyEarnBannerDismissedTokens ?? {};

/**
 * Selects the token overview chart type preference
 */
export const selectTokenOverviewChartType = (state: RootState) =>
  state.user?.tokenOverviewChartType ?? ChartType.Line;

/**
 * Selects the persisted candle interval for token overview charts (technical indicators path).
 */
export const selectTokenOverviewChartInterval = (state: RootState): string => {
  const interval = state.user?.tokenOverviewChartInterval;
  return isTokenOverviewChartInterval(interval)
    ? interval
    : DEFAULT_TOKEN_OVERVIEW_CHART_INTERVAL;
};

/**
 * Selects the token overview chart height ratio (fraction of the screen
 * height), clamped to the allowed range. Defaults when unset or invalid.
 */
export const selectTokenOverviewChartHeightRatio = (state: RootState): number =>
  clampTokenOverviewChartHeightRatio(state.user?.tokenOverviewChartHeightRatio);

/**
 * Selects the active technical indicators for token charts
 */
export const selectTokenIndicators = (state: RootState): string[] =>
  state.user?.tokenIndicators ?? [];

/**
 * Selects the onboarding stepper progress record (keyed by stepper ID)
 */
export const selectOnboardingStepperProgress = (state: RootState) =>
  state.user?.onboardingStepperProgress ?? {};

/**
 * Selects whether the App Installed analytics event has already been fired
 */
export const selectAppInstallEventFired = (state: RootState) =>
  state.user?.appInstallEventFired ?? false;

/**
 * Selects the install captured on first launch that is still awaiting an
 * analytics consent decision, or `null` when nothing is pending.
 */
export const selectPendingAppInstall = (state: RootState) =>
  state.user?.pendingAppInstall ?? null;

/**
 * Selects whether the Swaps Limit tab has been opened
 */
export const selectBridgeLimitTabSeen = (state: RootState) =>
  state.user?.bridgeLimitTabSeen ?? false;

/**
 * Selects whether the Swaps Recurring tab has been opened
 */
export const selectBridgeRecurringTabSeen = (state: RootState) =>
  state.user?.bridgeRecurringTabSeen ?? false;
