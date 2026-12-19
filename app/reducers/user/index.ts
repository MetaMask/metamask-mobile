import { UserAction, UserActionType } from '../../actions/user/types';
import { AppThemeKey } from '../../util/theme/models';
import { UserState } from './types';
import { ChartType } from '../../components/UI/Charts/AdvancedChart/AdvancedChart.types';
import { DEFAULT_TOKEN_OVERVIEW_CHART_INTERVAL } from '../../components/UI/AssetOverview/Price/tokenOverviewChart.constants';
import {
  CLEAR_ONBOARDING,
  type ClearOnboardingAction,
} from '../../actions/onboarding';

export * from './types';

export * from './selectors';

/**
 * Initial user state
 */
export const userInitialState: UserState = {
  loadingMsg: '',
  loadingSet: false,
  passwordSet: false,
  seedphraseBackedUp: false,
  srpBackupState: {},
  backUpSeedphraseVisible: false,
  protectWalletModalVisible: false,
  gasEducationCarouselSeen: false,
  userLoggedIn: false,
  isAuthChecked: false,
  initialScreen: '',
  appTheme: AppThemeKey.os,
  ambiguousAddressEntries: {},
  appServicesReady: false,
  existingUser: false,
  isConnectionRemoved: false,
  multichainAccountsIntroModalSeen: false,
  musdConversionEducationSeen: false,
  musdConversionAssetDetailCtasSeen: {},
  moneySplashSeen: false,
  vbaSplashSeen: false,
  moneyAccountSrpBackupBannerDismissed: false,
  moneyEarnBannerDismissedTokens: {},
  tokenOverviewChartType: ChartType.Line,
  tokenOverviewChartInterval: DEFAULT_TOKEN_OVERVIEW_CHART_INTERVAL,
  tokenIndicators: [],
  onboardingStepperProgress: {},
  appInstallEventFired: false,
  pendingAppInstall: null,
  bridgeLimitTabSeen: false,
  bridgeRecurringTabSeen: false,
};

/**
 * User reducer
 */
/* eslint-disable @typescript-eslint/default-param-last */
const userReducer = (
  state: UserState = userInitialState,
  action: UserAction | ClearOnboardingAction,
): UserState => {
  switch (action.type) {
    case UserActionType.LOGIN:
      return {
        ...state,
        userLoggedIn: true,
      };
    case UserActionType.LOGOUT:
      return {
        ...state,
        userLoggedIn: false,
      };
    case UserActionType.LOADING_SET:
      return {
        ...state,
        loadingSet: true,
        loadingMsg: action.loadingMsg,
      };
    case UserActionType.LOADING_UNSET:
      return {
        ...state,
        loadingSet: false,
      };
    case UserActionType.PASSWORD_SET:
      return {
        ...state,
        passwordSet: true,
      };
    case UserActionType.PASSWORD_UNSET:
      return {
        ...state,
        passwordSet: false,
      };
    case UserActionType.SEEDPHRASE_NOT_BACKED_UP:
      return {
        ...state,
        seedphraseBackedUp: false,
        backUpSeedphraseVisible: true,
      };
    case UserActionType.SEEDPHRASE_BACKED_UP:
      return {
        ...state,
        seedphraseBackedUp: true,
        backUpSeedphraseVisible: false,
      };
    case UserActionType.SRP_NOT_BACKED_UP:
      return {
        ...state,
        srpBackupState: {
          ...state.srpBackupState,
          [action.payload.keyringId]: false,
        },
      };
    case UserActionType.SRP_BACKED_UP:
      return {
        ...state,
        srpBackupState: {
          ...state.srpBackupState,
          [action.payload.keyringId]: true,
        },
      };
    case UserActionType.BACK_UP_SEEDPHRASE_VISIBLE:
      return {
        ...state,
        backUpSeedphraseVisible: true,
      };
    case UserActionType.BACK_UP_SEEDPHRASE_NOT_VISIBLE:
      return {
        ...state,
        backUpSeedphraseVisible: false,
      };
    case UserActionType.PROTECT_MODAL_VISIBLE:
      if (!state.seedphraseBackedUp) {
        return {
          ...state,
          protectWalletModalVisible: true,
        };
      }
      return state;
    case UserActionType.PROTECT_MODAL_NOT_VISIBLE:
      return {
        ...state,
        protectWalletModalVisible: false,
      };
    case UserActionType.SET_GAS_EDUCATION_CAROUSEL_SEEN:
      return {
        ...state,
        gasEducationCarouselSeen: true,
      };
    case UserActionType.SET_APP_THEME:
      return {
        ...state,
        appTheme: action.payload.theme,
      };
    case UserActionType.SET_APP_SERVICES_READY:
      return {
        ...state,
        appServicesReady: true,
      };
    case UserActionType.SET_EXISTING_USER:
      return {
        ...state,
        existingUser: action.payload.existingUser,
      };
    case UserActionType.SET_IS_CONNECTION_REMOVED:
      return {
        ...state,
        isConnectionRemoved: action.payload.isConnectionRemoved,
      };
    case UserActionType.SET_MULTICHAIN_ACCOUNTS_INTRO_MODAL_SEEN:
      return {
        ...state,
        multichainAccountsIntroModalSeen: action.payload.seen,
      };
    case UserActionType.SET_MUSD_CONVERSION_EDUCATION_SEEN:
      return {
        ...state,
        musdConversionEducationSeen: action.payload.seen,
      };
    case UserActionType.SET_MUSD_CONVERSION_ASSET_DETAIL_CTA_SEEN:
      return {
        ...state,
        musdConversionAssetDetailCtasSeen: {
          ...state.musdConversionAssetDetailCtasSeen,
          [action.payload.key]: true,
        },
      };
    case UserActionType.CLEAR_MUSD_CONVERSION_ASSET_DETAIL_CTAS_SEEN:
      return {
        ...state,
        musdConversionAssetDetailCtasSeen: {},
      };
    case UserActionType.SET_MONEY_SPLASH_SEEN:
      return {
        ...state,
        moneySplashSeen: action.payload.seen,
      };
    case UserActionType.SET_VBA_SPLASH_SEEN:
      return {
        ...state,
        vbaSplashSeen: action.payload.seen,
      };
    case UserActionType.SET_MONEY_ACCOUNT_SRP_BACKUP_BANNER_DISMISSED:
      return {
        ...state,
        moneyAccountSrpBackupBannerDismissed: action.payload.dismissed,
      };
    case CLEAR_ONBOARDING:
      return {
        ...state,
        moneySplashSeen: userInitialState.moneySplashSeen,
        vbaSplashSeen: userInitialState.vbaSplashSeen,
        moneyAccountSrpBackupBannerDismissed:
          userInitialState.moneyAccountSrpBackupBannerDismissed,
      };
    case UserActionType.SET_MONEY_EARN_BANNER_DISMISSED:
      return {
        ...state,
        moneyEarnBannerDismissedTokens: {
          ...state.moneyEarnBannerDismissedTokens,
          [action.payload.key]: true,
        },
      };
    case UserActionType.CLEAR_MONEY_EARN_BANNER_DISMISSED_TOKENS:
      return {
        ...state,
        moneyEarnBannerDismissedTokens: {},
      };
    case UserActionType.SET_TOKEN_OVERVIEW_CHART_TYPE:
      return {
        ...state,
        tokenOverviewChartType: action.payload.chartType,
      };
    case UserActionType.SET_TOKEN_OVERVIEW_CHART_INTERVAL:
      return {
        ...state,
        tokenOverviewChartInterval: action.payload.interval,
      };
    case UserActionType.SET_TOKEN_INDICATORS:
      return {
        ...state,
        tokenIndicators: action.payload.indicators,
      };
    case UserActionType.SET_ONBOARDING_STEPPER_STEP:
      return {
        ...state,
        onboardingStepperProgress: {
          ...state.onboardingStepperProgress,
          [action.payload.stepperId]: action.payload.step,
        },
      };
    case UserActionType.SET_APP_INSTALL_EVENT_FIRED:
      return {
        ...state,
        appInstallEventFired: true,
      };
    case UserActionType.SET_PENDING_APP_INSTALL:
      return {
        ...state,
        pendingAppInstall: action.payload.pendingAppInstall,
      };
    case UserActionType.CLEAR_PENDING_APP_INSTALL:
      // Return the same reference when there is nothing pending so declining
      // analytics does not trigger a redundant persist write.
      return state.pendingAppInstall === null
        ? state
        : { ...state, pendingAppInstall: null };
    case UserActionType.SET_BRIDGE_LIMIT_TAB_SEEN:
      return {
        ...state,
        bridgeLimitTabSeen: true,
      };
    case UserActionType.SET_BRIDGE_RECURRING_TAB_SEEN:
      return {
        ...state,
        bridgeRecurringTabSeen: true,
      };
    default:
      return state;
  }
};
export default userReducer;
