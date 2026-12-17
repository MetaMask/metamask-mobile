import type { Theme } from '@metamask/design-tokens';
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
// eslint-disable-next-line import-x/no-restricted-paths -- TODO(ADR-0020): route-isolation backlog
import type { SectionRefreshHandle } from '../Homepage/types';
import {
  useArcUsageNoticeToast,
  useBalanceRefresh,
  useHomepageEntryPoint,
} from './hooks';
import { usePrefetchMoneyAccountPlusSubscriptions } from '../../../hooks/usePrefetchMoneyAccountPlusSubscriptions';

import {
  ActivityIndicator,
  DeviceEventEmitter,
  Linking,
  ScrollView,
  StyleSheet as RNStyleSheet,
  unstable_batchedUpdates,
  View,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import HeaderGlass, {
  useHeaderGlassInset,
} from '../../../component-library/components-temp/HeaderGlass';
import Animated, { useSharedValue } from 'react-native-reanimated';
import { useAccountsDrawerSurfaceStyle } from '../../Nav/Main/HomeTabs/AccountsDrawerHost';
import { setHomepageScrollOffset } from '../../Nav/Main/HomeTabs/homepageScrollOffset';
import {
  SafeAreaView,
  useSafeAreaInsets,
} from 'react-native-safe-area-context';
import { connect, useDispatch, useSelector } from 'react-redux';
import { strings } from '../../../../locales/i18n';
import { CONSENSYS_PRIVACY_POLICY } from '../../../constants/urls';
import { isPastPrivacyPolicyDate } from '../../../reducers/legalNotices';
import { shouldShowNewPrivacyToastSelector } from '../../../selectors/legalNotices';
import {
  storePrivacyPolicyClickedOrClosed as storePrivacyPolicyClickedOrClosedAction,
  storePrivacyPolicyShownDate as storePrivacyPolicyShownDateAction,
} from '../../../actions/legalNotices';
import StorageWrapper from '../../../store/storage-wrapper';
import { HOMEPAGE_APP_SESSION_ID } from '../../../util/analytics/homepageSessionId';
import { baseStyles } from '../../../styles/common';
import { PERPS_GTM_MODAL_SHOWN } from '../../../constants/storage';
import {
  selectIsMoneyDepositBrazeCampaignEnabledFlag,
  selectMoneyEnableMoneyAccountFlag,
} from '../../UI/Money/selectors/featureFlags';
import { selectIsMoneyAccountVisible } from '../../UI/Money/selectors/visibility';
import MoneyBalanceCard from '../../UI/Money/components/MoneyBalanceCard';
import MoneyDepositBrazeCampaignObserver from '../../UI/Money/components/MoneyDepositBrazeCampaignObserver/MoneyDepositBrazeCampaignObserver';
import WalletHeader from './components/WalletHeader/WalletHeader';
import WalletHeaderAccountPickerRow from './components/WalletHeader/WalletHeaderAccountPickerRow';
import WalletHeaderCompact from './components/WalletHeader/WalletHeaderCompact';
import { useWalletHeaderNativeHeader } from './components/WalletHeader/useWalletHeaderNativeHeader';
import HeaderHubGlass from '../../../component-library/components-temp/HeaderHubGlass';
import CapsuleGlass from '../../../component-library/components-temp/CapsuleGlass';
import { useAccountsMenuAttention } from '../../hooks/useAccountsMenuAttention';
import { NATIVE_HEADER_BAR_HEIGHT } from '../../hooks/useNativeHeader';
import HomepageSearchReturnTransition from './components/HomepageSearchReturnTransition/HomepageSearchReturnTransition';
import { AnalyticsEventBuilder } from '../../../util/analytics/AnalyticsEventBuilder';
import {
  BannerAlert,
  BannerAlertSeverity,
  Box,
  BoxAlignItems,
  BoxFlexDirection,
  ButtonAnimated,
  FontWeight,
  Icon as MMDSIcon,
  IconColor as MMDSIconColor,
  IconName as MMDSIconName,
  IconSize as MMDSIconSize,
  Text as CustomText,
  TextColor,
  TextVariant,
  toast,
} from '@metamask/design-system-react-native';

import {
  NavigationProp,
  ParamListBase,
  RouteProp,
  useFocusEffect,
  useIsFocused,
  useNavigation,
  useRoute,
} from '@react-navigation/native';
import type { AppNavigationProp } from '../../../core/NavigationService/types';
import type { HomeTabsParamList } from '../../Nav/Main/types/navigation';
import { WalletViewSelectorsIDs } from './WalletView.testIds';
import { useIsGlassSurfaceEnabled } from '../../hooks/useIsGlassSurfaceEnabled';
import { selectHomeBrandRefreshSurfacesEnabled } from '../../../selectors/featureFlagController/homeBrandRefreshSurfaces';
import { useFloatingTabBarInset } from '../../../component-library/components/Navigation/TabBarFloating';
import { useAnalytics } from '../../../components/hooks/useAnalytics/useAnalytics';
import Routes from '../../../constants/navigation/Routes';
import { MetaMetricsEvents } from '../../../core/Analytics';
import { ActivityScreenEntryPoint } from '../../../core/Analytics/events/activity';
import {
  trackActionButtonClick,
  ActionButtonType,
  ActionLocation,
  ActionPosition,
} from '../../../util/analytics/actionButtonTracking';
import { RootState } from '../../../reducers';
import { selectSelectedInternalAccount } from '../../../selectors/accountsController';
import {
  selectChainId,
  selectEvmChainId,
  selectProviderConfig,
} from '../../../selectors/networkController';
import { selectSelectedAccountGroupId } from '../../../selectors/multichainAccounts/accountTreeController';
import {
  selectShouldShowWalletHomeOnboardingSteps,
  selectWalletHomeOnboardingSteps,
} from '../../../selectors/onboarding';
import {
  selectAccountGroupBalanceForEmptyState,
  selectIsAccountGroupFunded,
} from '../../../selectors/assets/balances';
import { selectAvatarAccountType } from '../../../selectors/settings';
import { TEST_NETWORK_IDS } from '../../../constants/network';
import {
  HOME_FUNDING_LIST_AB_KEY,
  HOME_FUNDING_LIST_AB_TEST_EXPOSURE_OPTIONS,
  HOME_FUNDING_LIST_VARIANTS,
} from '../../UI/WalletHomeFundingList/abTestConfig';
import NotificationsService from '../../../util/notifications/services/NotificationService';
import { useTheme } from '../../../util/theme';
import { useAccountGroupName } from '../../hooks/multichainAccounts/useAccountGroupName';
import { useAccountName } from '../../hooks/useAccountName';
import { PERFORMANCE_CONFIG } from '@metamask/perps-controller';
// eslint-disable-next-line import-x/no-restricted-paths -- TODO(ADR-0020): route-isolation backlog
import ErrorBoundary from '../ErrorBoundary';
// eslint-disable-next-line import-x/no-restricted-paths -- TODO(ADR-0020): route-isolation backlog
import { createAccountSelectorNavDetails } from '../AccountSelector';

// eslint-disable-next-line import-x/no-restricted-paths -- TODO(ADR-0020): route-isolation backlog
import Homepage from '../Homepage';
import {
  HOMEPAGE_ACTION_BUTTONS_GRID_AB_KEY,
  HOMEPAGE_ACTION_BUTTONS_GRID_AB_TEST_EXPOSURE_OPTIONS,
  HOMEPAGE_ACTION_BUTTONS_GRID_VARIANTS,
  HOMEPAGE_BALANCE_BREAKDOWN_AB_KEY,
  HOMEPAGE_BALANCE_BREAKDOWN_AB_TEST_EXPOSURE_OPTIONS,
  HOMEPAGE_BALANCE_BREAKDOWN_VARIANTS,
  getHomepageBalanceBreakdownTransactionActiveAbTests,
  HOMEPAGE_DISCOVERY_PILLS_AB_KEY,
  HOMEPAGE_DISCOVERY_PILLS_AB_TEST_EXPOSURE_OPTIONS,
  HOMEPAGE_DISCOVERY_PILLS_VARIANTS,
  // eslint-disable-next-line import-x/no-restricted-paths -- TODO(ADR-0020): route-isolation backlog
} from '../Homepage/abTestConfig';
// eslint-disable-next-line import-x/no-restricted-paths -- TODO(ADR-0020): route-isolation backlog
import { HomepageDiscoveryPills } from '../Homepage/components/HomepageDiscoveryPills';
// eslint-disable-next-line import-x/no-restricted-paths -- TODO(ADR-0020): route-isolation backlog
import { HomepageActionButtonsGrid } from '../Homepage/components/HomepageActionButtonsGrid';
// eslint-disable-next-line import-x/no-restricted-paths -- TODO(ADR-0020): route-isolation backlog
import { useHomepageSearchPaste } from '../TrendingView/search/useHomepageSearchPaste';
import {
  consumeHomepageSearchReturnTransition,
  subscribeToHomepageSearchReturnTransition,
  type HomepageSearchReturnTransition as HomepageSearchReturnTransitionState,
  type SearchOrigin,
} from '../../../util/homepageSearchTransition';
import { navigateToExploreSearch } from './walletSearchNavigation';
import { useABTest } from '../../../hooks';
// eslint-disable-next-line import-x/no-restricted-paths -- TODO(ADR-0020): route-isolation backlog
import { HomepageScrollContext } from '../Homepage/context/HomepageScrollContext';
import { PullToRefreshScrollView } from '../../../component-library/components-temp/PullToRefresh';
// eslint-disable-next-line import-x/no-restricted-paths -- TODO(ADR-0020): route-isolation backlog
import type { HomeSectionName } from '../Homepage/hooks/useHomeViewedEvent';
// eslint-disable-next-line import-x/no-restricted-paths -- TODO(ADR-0020): route-isolation backlog
import { useHomeNavBarConfig } from '../Homepage/hooks/useHomeNavBarConfig';
import AccountGroupBalance from '../../UI/Assets/components/Balance/AccountGroupBalance';
import { useAssetsHaveLoaded } from '../../UI/Assets/hooks/useAssetsHaveLoaded';
import useCheckNftAutoDetectionModal from '../../hooks/useCheckNftAutoDetectionModal';
import useCheckMultiRpcModal from '../../hooks/useCheckMultiRpcModal';
import { useMultichainAccountsIntroModal } from '../../hooks/useMultichainAccountsIntroModal';
import { useAccountsWithNetworkActivitySync } from '../../hooks/useAccountsWithNetworkActivitySync';
import Logger from '../../../util/Logger';
import BrazeBanner from '../../UI/BrazeBanner';
import ComponentErrorBoundary from '../../UI/ComponentErrorBoundary';
import { BRAZE_BANNER_WALLET_HOME_PLACEMENT_ID } from '../../../core/Braze/constants';
import { NetworkConnectionBannerContent } from '../../UI/NetworkConnectionBanner';
import { useNetworkConnectionBanner } from '../../hooks/useNetworkConnectionBanner';

// eslint-disable-next-line import-x/no-restricted-paths -- TODO(ADR-0020): route-isolation backlog
import AssetDetailsActions from '../AssetDetails/AssetDetailsActions';
import AppConstants from '../../../core/AppConstants';
import { useSendNonEvmAsset } from '../../hooks/useSendNonEvmAsset';
import { suppressWalletHomeOnboardingSteps } from '../../../actions/onboarding';
import { useWalletHomeOnboardingChecklistTradePress } from '../../UI/WalletHomeOnboardingSteps/useWalletHomeOnboardingChecklistTradePress';
import {
  IconColor,
  IconName,
} from '../../../component-library/components/Icons/Icon';
import { setIsConnectionRemoved } from '../../../actions/user';
import { selectIsConnectionRemoved } from '../../../reducers/user';
import { selectSeedlessOnboardingLoginFlow } from '../../../selectors/seedlessOnboardingController';
import {
  selectPerpsEnabledFlag,
  selectPerpsGtmOnboardingModalEnabledFlag,
} from '../../UI/Perps';
import { PerpsAlwaysOnProvider } from '../../UI/Perps/providers/PerpsAlwaysOnProvider';
import { useGetPerpsHomeNavigationTarget } from '../../UI/Perps/utils/perpsModeSwitch';
// eslint-disable-next-line import-x/no-restricted-paths -- TODO(ADR-0020): route-isolation backlog
import { InitSendLocation } from '../confirmations/constants/send';
// eslint-disable-next-line import-x/no-restricted-paths -- TODO(ADR-0020): route-isolation backlog
import { useSendNavigation } from '../confirmations/hooks/useSendNavigation';
import { Carousel } from '../../UI/Carousel';
import { useMoneyMfaHomePrompt } from '../../UI/Money/hooks/useMoneyMfaHomePrompt';
// eslint-disable-next-line import-x/no-restricted-paths -- TODO(ADR-0020): route-isolation backlog
import { navigateToReceiveAddressList } from '../../Views/MultichainAccounts/AddressList/navigateToReceiveAddressList';
import { selectSocialLeaderboardEnabled } from '../../../selectors/featureFlagController/socialLeaderboard';
import { AddressListViewedSource } from '../../../util/analytics/addressListViewedTracking';
import { AssetPollingProvider } from '../../hooks/AssetPolling/AssetPollingProvider';
import { usePna25BottomSheet } from '../../hooks/usePna25BottomSheet';
import { useSafeChains } from '../../hooks/useSafeChains';
import { useNetworkEnablement } from '../../hooks/useNetworkEnablement/useNetworkEnablement';
import { useHomeGrowthBanner } from './hooks/useHomeGrowthBanner';

// Extra space under the account pill. The 40px capsule is already centered
// in the 56px bar, which leaves 8px, so 16px here makes a 24px gap.
// This is the only gap: the portfolio cluster must not add another inset.
const FLOATING_HEADER_BALANCE_TOP_GAP = 16;

const createStyles = ({ colors }: Theme) =>
  RNStyleSheet.create({
    base: {
      paddingHorizontal: 16,
    },
    wrapper: {
      flex: 1,
      flexDirection: 'column',
    },
    portfolioHeaderCluster: {
      flexDirection: 'column',
      gap: 16,
      paddingBottom: 12,
    },
    treatmentBannerContainer: {
      paddingBottom: 16,
    },
    tabContainer: {
      flex: 1,
    },
    loader: {
      backgroundColor: colors.background.default,
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
    },
    banner: {
      flexDirection: 'column',
      gap: 16,
      paddingHorizontal: 16,
    },
    carousel: {
      overflow: 'hidden', // Allow for smooth height animations
    },
    headerActionButtonsContainer: {
      flexDirection: 'row',
      gap: 8,
    },
    headerAccountPickerStyle: {
      marginRight: 16,
      backgroundColor: 'transparent',
    },
    compactHeaderAccountName: {
      marginTop: 12,
      marginHorizontal: 16,
      marginBottom: 4,
      maxWidth: '70%',
    },
  });

interface WalletProps {
  navigation: NavigationProp<ParamListBase>;
  storePrivacyPolicyShownDate: () => void;
  shouldShowNewPrivacyToast: boolean;
  currentRouteName: string;
  storePrivacyPolicyClickedOrClosed: () => void;
}

export const useHomeDeepLinkEffects = (opts: {
  isPerpsEnabled: boolean;
  onPerpsTabSelected: () => void;
  onNetworkSelectorSelected: () => void;
  navigation: NavigationProp<ParamListBase>;
}) => {
  const {
    isPerpsEnabled,
    onPerpsTabSelected,
    onNetworkSelectorSelected,
    navigation,
  } = opts;

  const route = useRoute<RouteProp<HomeTabsParamList, 'WalletTabHome'>>();

  // Handle tab selection from navigation params (e.g., from deeplinks)
  // This uses useFocusEffect to ensure the tab selection happens when the screen receives focus
  useFocusEffect(
    useCallback(() => {
      const params = route.params;

      const clearParams = () => {
        if (params) {
          // Clear consumed deeplink params before Wallet receives focus again.
          navigation.setParams({
            ...('initialTab' in params && { initialTab: null }),
            ...('shouldSelectPerpsTab' in params && {
              shouldSelectPerpsTab: null,
            }),
            ...('openNetworkSelector' in params && {
              openNetworkSelector: null,
            }),
          });
        }
      };

      const handleDelayedDeeplinkAction = (action: () => void) => {
        const timer = setTimeout(() => {
          // Call action
          action();

          // Clear all deeplink params
          clearParams();
          return;
        }, PERFORMANCE_CONFIG.NavigationParamsDelayMs);

        return () => clearTimeout(timer);
      };

      // Perps Tab Selection Deeplink
      const shouldSelectPerpsTab = params?.shouldSelectPerpsTab;
      const initialTab = params?.initialTab;
      if ((shouldSelectPerpsTab || initialTab === 'perps') && isPerpsEnabled) {
        return handleDelayedDeeplinkAction(() => onPerpsTabSelected());
      }

      // Network Picker Deeplink
      if (params?.openNetworkSelector) {
        return handleDelayedDeeplinkAction(() => onNetworkSelectorSelected());
      }
    }, [
      route.params,
      isPerpsEnabled,
      navigation,
      onPerpsTabSelected,
      onNetworkSelectorSelected,
    ]),
  );
};

/**
 * Main view for the wallet
 */
const Wallet = ({
  navigation,
  storePrivacyPolicyShownDate,
  shouldShowNewPrivacyToast,
  storePrivacyPolicyClickedOrClosed,
}: WalletProps) => {
  // Fills SubscriptionController before the accounts menu or profile drawer
  // opens, so the Orange row can use the stored membership.
  usePrefetchMoneyAccountPlusSubscriptions();
  const appNavigation = useNavigation<AppNavigationProp>();
  const { navigate } = appNavigation;
  useMoneyMfaHomePrompt();
  const scrollViewRef = useRef<ScrollView>(null);
  const isMountedRef = useRef(true);
  const refreshInProgressRef = useRef(false);
  const shouldShowWalletHomeOnboardingSteps = useSelector(
    selectShouldShowWalletHomeOnboardingSteps,
  );

  const walletHomeOnboardingStepIndex =
    useSelector(selectWalletHomeOnboardingSteps).stepIndex ?? 0;
  const assetsHaveLoaded = useAssetsHaveLoaded();
  const hasPositiveAccountGroupBalance = useSelector(
    selectIsAccountGroupFunded,
  );
  // Gate with the latched load signal so background refreshes do not drop
  // funded and hide/show the growth banner incorrectly.
  const isAccountGroupFunded =
    assetsHaveLoaded && hasPositiveAccountGroupBalance;

  const inWalletHomePostOnboardingFlow = shouldShowWalletHomeOnboardingSteps;

  const [refreshing, setRefreshing] = useState(false);
  /** Pauses checklist Rive while Wallet finishes the coordinated post-onboarding handoff. */
  const [postOnboardingExitAnimating, setPostOnboardingExitAnimating] =
    useState(false);
  const walletHomePostOnboardingExitInProgressRef = useRef(false);
  const { refreshBalance } = useBalanceRefresh();
  const theme = useTheme();

  // ─── Homepage scroll context state ───────────────────────────────────────
  const [viewportHeight, setViewportHeight] = useState(0);
  const [containerScreenY, setContainerScreenY] = useState(0);
  const { entryPoint, visitId } = useHomepageEntryPoint(navigation);

  // Ref to the scroll container View — used to measure its absolute screen Y
  // position so the visibility check in sections can use correct bounds.
  const containerViewRef = useRef<View>(null);
  // Timestamp of the last scroll event — used for JS-level throttling.
  const lastScrollTickTimeRef = useRef(0);
  // Callbacks registered by sections to be notified of scroll events.
  // Using a ref+Set avoids any React state updates (and re-renders) on scroll.
  const scrollSubscribersRef = useRef<Set<() => void>>(new Set());
  // Tracks which sections have been viewed this visit (reset on each focus).
  const viewedSectionsRef = useRef<Set<string>>(new Set());
  // Max section index reached this visit (reset on each focus).
  const maxDepthThisVisitRef = useRef<number>(-1);
  // ─────────────────────────────────────────────────────────────────────────

  const isPerpsFlagEnabled = useSelector(selectPerpsEnabledFlag);
  const isSocialV1Enabled = useSelector(selectSocialLeaderboardEnabled);
  const isPerpsGTMModalEnabled = useSelector(
    selectPerpsGtmOnboardingModalEnabledFlag,
  );

  useArcUsageNoticeToast();
  const { trackEvent, createEventBuilder } = useAnalytics();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { colors } = theme;
  const dispatch = useDispatch();
  const { navigateToSendPage } = useSendNavigation();

  const { popularEvmNetworks: evmChainIds } = useNetworkEnablement();

  /**
   * A string that represents the selected address
   */
  const selectedInternalAccount = useSelector(selectSelectedInternalAccount);

  const isMoneyAccountEnabled = useSelector(selectMoneyEnableMoneyAccountFlag);
  const isMoneyDepositBrazeCampaignEnabled = useSelector(
    selectIsMoneyDepositBrazeCampaignEnabledFlag,
  );
  const isMoneyAccountVisible = useSelector(selectIsMoneyAccountVisible);

  const chainId = useSelector(selectChainId);
  const selectedEvmChainId = useSelector(selectEvmChainId);
  const accountGroupBalanceForEmptyState = useSelector(
    selectAccountGroupBalanceForEmptyState,
  );

  const selectedAccountGroupId = useSelector(selectSelectedAccountGroupId);

  const onTradePrimaryPress = useWalletHomeOnboardingChecklistTradePress();
  const handleWalletHomeOnboardingNotificationsPrimary = useCallback(() => {
    navigation.navigate(Routes.SETTINGS_VIEW, {
      screen: Routes.SETTINGS.NOTIFICATIONS,
    });
  }, [navigation]);

  // Hook for handling non-EVM asset sending. `useSendNonEvmAsset` stabilizes
  // `asset` internally, so `sendNonEvmAsset`'s identity stays stable across
  // `Wallet` re-renders without needing to memoize this object here.
  const { sendNonEvmAsset } = useSendNonEvmAsset({
    asset: {
      chainId: chainId as string,
      address: undefined,
    },
  });

  const displayBuyButton = true;
  const displaySwapsButton = AppConstants.SWAPS.ACTIVE;

  /**
   * After the last-step checklist fade: complete the flow and show actions. Homepage uses
   * `WALLET_HOME_MAIN_BELOW_CLUSTER_LAYOUT` on the main column below the cluster.
   */
  const runWalletHomePostOnboardingComplete = useCallback(async () => {
    if (walletHomePostOnboardingExitInProgressRef.current) {
      return;
    }
    walletHomePostOnboardingExitInProgressRef.current = true;
    setPostOnboardingExitAnimating(true);

    try {
      unstable_batchedUpdates(() => {
        dispatch(suppressWalletHomeOnboardingSteps('flow_completed'));
      });
      await new Promise<void>((resolve) => {
        requestAnimationFrame(() => resolve());
      });
    } catch (error) {
      setPostOnboardingExitAnimating(false);
      walletHomePostOnboardingExitInProgressRef.current = false;
      throw error;
    }
    setPostOnboardingExitAnimating(false);
    walletHomePostOnboardingExitInProgressRef.current = false;
  }, [dispatch]);

  /** Navigation-only receive for AB treatment buttons (they own ACTION_BUTTON_CLICKED). */
  const onReceiveWithoutTracking = useCallback(() => {
    navigateToReceiveAddressList({
      navigation: appNavigation,
      groupId: selectedAccountGroupId,
      source: AddressListViewedSource.RECEIVE_BUTTON,
      caller: 'Wallet::onReceive',
    });
  }, [appNavigation, selectedAccountGroupId]);

  const onReceive = useCallback(() => {
    trackActionButtonClick(trackEvent, createEventBuilder, {
      action_name: ActionButtonType.RECEIVE,
      action_position: ActionPosition.FOURTH_POSITION,
      button_label: strings('asset_overview.receive_button'),
      location: ActionLocation.HOME,
    });

    onReceiveWithoutTracking();
  }, [trackEvent, createEventBuilder, onReceiveWithoutTracking]);

  const onSend = useCallback(async () => {
    try {
      trackActionButtonClick(trackEvent, createEventBuilder, {
        action_name: ActionButtonType.SEND,
        action_position: ActionPosition.THIRD_POSITION,
        button_label: strings('asset_overview.send_button'),
        location: ActionLocation.HOME,
      });

      // Try non-EVM first, if handled, return early
      const wasHandledAsNonEvm = await sendNonEvmAsset(
        InitSendLocation.HomePage,
      );
      if (wasHandledAsNonEvm) {
        return;
      }

      navigateToSendPage({ location: InitSendLocation.HomePage });
    } catch (error) {
      console.error('Error initiating send flow:', error);
      navigateToSendPage({ location: InitSendLocation.HomePage });
    }
  }, [trackEvent, createEventBuilder, navigateToSendPage, sendNonEvmAsset]);

  /** Navigation-only send for AB treatment buttons (they own ACTION_BUTTON_CLICKED). */
  const onSendWithoutTracking = useCallback(async () => {
    try {
      const wasHandledAsNonEvm = await sendNonEvmAsset(
        InitSendLocation.HomePage,
      );
      if (wasHandledAsNonEvm) {
        return;
      }

      navigateToSendPage({ location: InitSendLocation.HomePage });
    } catch (error) {
      console.error('Error initiating send flow:', error);
      navigateToSendPage({ location: InitSendLocation.HomePage });
    }
  }, [navigateToSendPage, sendNonEvmAsset]);

  const isDataCollectionForMarketingEnabled = useSelector(
    (state: RootState) => state.security.dataCollectionForMarketing,
  );
  /**
   * Is basic functionality enabled
   */
  const basicFunctionalityEnabled = useSelector(
    (state: RootState) => state.settings.basicFunctionalityEnabled,
  );

  const accountName = useAccountName();
  const accountGroupName = useAccountGroupName();

  useSafeChains();

  const displayName = accountGroupName || accountName;
  useAccountsWithNetworkActivitySync();

  const isSocialLogin = useSelector(selectSeedlessOnboardingLoginFlow);

  // Track component mount state to prevent state updates after unmount
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (
      isDataCollectionForMarketingEnabled === null &&
      isPastPrivacyPolicyDate
    ) {
      navigate(Routes.MODAL.ROOT_MODAL_FLOW, {
        screen: Routes.SHEET.EXPERIENCE_ENHANCER,
      });
    }
  }, [isDataCollectionForMarketingEnabled, navigate]);

  const checkAndNavigateToPerpsGTM = useCallback(async () => {
    const hasSeenModal = await StorageWrapper.getItem(PERPS_GTM_MODAL_SHOWN);

    if (hasSeenModal !== 'true') {
      navigate(Routes.PERPS.MODALS.ROOT, {
        screen: Routes.PERPS.MODALS.GTM_MODAL,
      });
    }
  }, [navigate]);

  useEffect(() => {
    // With basic functionality off the Perps modal stack only renders its
    // "turn it back on" empty state, which would block the wallet.
    if (
      basicFunctionalityEnabled &&
      isPerpsFlagEnabled &&
      isPerpsGTMModalEnabled
    ) {
      void checkAndNavigateToPerpsGTM();
    }
  }, [
    basicFunctionalityEnabled,
    isPerpsFlagEnabled,
    isPerpsGTMModalEnabled,
    checkAndNavigateToPerpsGTM,
  ]);

  const isConnectionRemoved = useSelector(selectIsConnectionRemoved);

  useEffect(() => {
    if (isConnectionRemoved && isSocialLogin) {
      navigation.navigate(Routes.MODAL.ROOT_MODAL_FLOW, {
        screen: Routes.SHEET.SUCCESS_ERROR_SHEET,
        params: {
          title: strings('connection_removed_modal.title'),
          description: strings('connection_removed_modal.content'),
          primaryButtonLabel: strings('connection_removed_modal.tryAgain'),
          type: 'error',
          icon: IconName.Danger,
          iconColor: IconColor.Warning,
          isInteractable: false,
          closeOnPrimaryButtonPress: true,
          onPrimaryButtonPress: () => {
            dispatch(setIsConnectionRemoved(false));
          },
        },
      });
    }
  }, [navigation, isConnectionRemoved, dispatch, isSocialLogin]);

  useEffect(() => {
    if (!shouldShowNewPrivacyToast) return;

    storePrivacyPolicyShownDate();
    toast({
      title: strings('privacy_policy.toast_message'),
      hasNoTimeout: true,
      onClose: storePrivacyPolicyClickedOrClosed,
      actionButtonLabel: strings('privacy_policy.toast_read_more'),
      actionButtonOnPress: () => {
        storePrivacyPolicyClickedOrClosed();
        toast.dismiss();
        Linking.openURL(CONSENSYS_PRIVACY_POLICY).catch((error) =>
          Logger.error(error as Error, 'Error opening privacy policy URL'),
        );
      },
    });
  }, [
    storePrivacyPolicyShownDate,
    shouldShowNewPrivacyToast,
    storePrivacyPolicyClickedOrClosed,
  ]);

  const homeGrowthBanner = useHomeGrowthBanner();

  /**
   * Shows Nft auto detect modal if the user is on mainnet, never saw the modal and have nft detection off
   */
  useCheckNftAutoDetectionModal();

  /**
   * Show multi rpc modal if there are networks duplicated and if never showed before
   */
  useCheckMultiRpcModal();

  /**
   * Show multichain accounts intro modal if state 2 is enabled and never showed before
   */
  useMultichainAccountsIntroModal();

  /**
   * Show PNA25 bottom sheet if remote feature flag is enabled and never showed before
   */
  usePna25BottomSheet();

  /**
   * Check to see if notifications are enabled
   */
  useEffect(() => {
    async function checkIfNotificationsAreEnabled() {
      await NotificationsService.isDeviceNotificationEnabled();
    }
    checkIfNotificationsAreEnabled();
  });

  const { variant: discoveryPillsVariant } = useABTest(
    HOMEPAGE_DISCOVERY_PILLS_AB_KEY,
    HOMEPAGE_DISCOVERY_PILLS_VARIANTS,
    HOMEPAGE_DISCOVERY_PILLS_AB_TEST_EXPOSURE_OPTIONS,
  );

  const { variant: actionButtonsGridVariant } = useABTest(
    HOMEPAGE_ACTION_BUTTONS_GRID_AB_KEY,
    HOMEPAGE_ACTION_BUTTONS_GRID_VARIANTS,
    HOMEPAGE_ACTION_BUTTONS_GRID_AB_TEST_EXPOSURE_OPTIONS,
  );

  const {
    variant: balanceBreakdownVariant,
    variantName: balanceBreakdownVariantName,
    isActive: isBalanceBreakdownExperimentActive,
  } = useABTest(
    HOMEPAGE_BALANCE_BREAKDOWN_AB_KEY,
    HOMEPAGE_BALANCE_BREAKDOWN_VARIANTS,
    HOMEPAGE_BALANCE_BREAKDOWN_AB_TEST_EXPOSURE_OPTIONS,
  );
  const isBalanceBreakdownEnabled =
    isBalanceBreakdownExperimentActive &&
    balanceBreakdownVariant.showBalanceBreakdown;
  const balanceBreakdownTransactionActiveAbTests =
    getHomepageBalanceBreakdownTransactionActiveAbTests(
      isBalanceBreakdownEnabled,
      balanceBreakdownVariantName,
    );
  // Assignment only — exposure stays on the funding-list surfaces.
  const { variant: homeFundingListVariant } = useABTest(
    HOME_FUNDING_LIST_AB_KEY,
    HOME_FUNDING_LIST_VARIANTS,
    {
      ...HOME_FUNDING_LIST_AB_TEST_EXPOSURE_OPTIONS,
      trackExposure: false,
    },
  );
  // Non-breakdown path only; HomepageBalanceBreakdown hides chrome when enabled.
  // Wait for the latched load (same signal as AccountGroupBalance) so treatment
  // does not hide actions while the balance row is still a loading skeleton.
  const isCurrentNetworkTestnet = TEST_NETWORK_IDS.includes(selectedEvmChainId);
  const shouldShowZeroBalanceEmpty =
    assetsHaveLoaded &&
    accountGroupBalanceForEmptyState?.totalBalanceInUserCurrency === 0 &&
    !isCurrentNetworkTestnet;
  const hideChromeForZeroBalanceFundingList =
    !inWalletHomePostOnboardingFlow &&
    !isBalanceBreakdownEnabled &&
    shouldShowZeroBalanceEmpty &&
    homeFundingListVariant.showFundingList;
  const showWalletHomeMainActions =
    !inWalletHomePostOnboardingFlow && !hideChromeForZeroBalanceFundingList;
  const showMoneyBalanceCard =
    isMoneyAccountEnabled &&
    !inWalletHomePostOnboardingFlow &&
    !hideChromeForZeroBalanceFundingList;

  const {
    isCompactHeader,
    isInterimHeader,
    isSocialHeader,
    isHeaderSearchEnabled,
  } = useHomeNavBarConfig({ trackExposure: true });
  // TMCU-1969 prototype: replace the Home header with HeaderHubGlass.
  const isHeaderHubPrototype = true;
  const hasAccountsMenuAttention = useAccountsMenuAttention();
  const isHomeGlass = useIsGlassSurfaceEnabled(
    selectHomeBrandRefreshSurfacesEnabled,
  );
  const avatarAccountType = useSelector(selectAvatarAccountType);

  const homepageScrollY = useSharedValue(0);
  const accountNameSectionBottom = useSharedValue(0);
  const [homepageSearchReturnTransition, setHomepageSearchReturnTransition] =
    useState<HomepageSearchReturnTransitionState>();

  useEffect(
    () =>
      subscribeToHomepageSearchReturnTransition((transition) => {
        setHomepageSearchReturnTransition(transition);
      }),
    [],
  );

  useFocusEffect(
    useCallback(() => {
      const pendingTransition = consumeHomepageSearchReturnTransition();
      if (pendingTransition) {
        setHomepageSearchReturnTransition(pendingTransition);
      }
    }, []),
  );

  const handleHomepageSearchReturnComplete = useCallback(() => {
    setHomepageSearchReturnTransition(undefined);
  }, []);

  const handleAccountNameLayout = useCallback(
    (event: LayoutChangeEvent) => {
      accountNameSectionBottom.value =
        event.nativeEvent.layout.y + event.nativeEvent.layout.height;
    },
    [accountNameSectionBottom],
  );

  const discoveryPillsIconStyle = discoveryPillsVariant.iconStyle;
  const showDiscoveryPills =
    discoveryPillsVariant.showPills &&
    showWalletHomeMainActions &&
    discoveryPillsIconStyle !== null;

  const isPerpsEnabled = isPerpsFlagEnabled;

  const getPerpsHomeNavigationTarget = useGetPerpsHomeNavigationTarget();

  const handlePerpsTabDeepLink = useCallback(() => {
    const { screen, params } = getPerpsHomeNavigationTarget({
      source: 'deeplink',
    });
    navigation.navigate(Routes.PERPS.ROOT, { screen, params });
  }, [navigation, getPerpsHomeNavigationTarget]);

  const handleNetworkSelectorDeepLink = useCallback(() => {
    navigation.navigate(Routes.MODAL.ROOT_MODAL_FLOW, {
      screen: Routes.SHEET.NETWORK_SELECTOR,
    });
  }, [navigation]);

  useHomeDeepLinkEffects({
    navigation,
    isPerpsEnabled,
    onPerpsTabSelected: handlePerpsTabDeepLink,
    onNetworkSelectorSelected: handleNetworkSelectorDeepLink,
  });

  const isFocused = useIsFocused();

  const homepageRef = useRef<SectionRefreshHandle>(null);

  // Notifies scroll subscribers directly (no React state update = no re-renders).
  const handleHomepageScroll = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      // Drives the compact header, the floating header's backdrop, and the
      // HeaderHubGlass scroll-reveal title.
      homepageScrollY.value = event.nativeEvent.contentOffset.y;
      // Bridges the offset to the floating search bar in MainNavigator, which
      // shares no provider with this view.
      setHomepageScrollOffset(homepageScrollY.value);
      const now = Date.now();
      if (now - lastScrollTickTimeRef.current >= 100) {
        lastScrollTickTimeRef.current = now;
        scrollSubscribersRef.current.forEach((cb) => cb());
      }
    },
    [homepageScrollY],
  );

  const touchAreaSlop = useMemo(
    () => ({ top: 12, bottom: 12, left: 12, right: 12 }),
    [],
  );

  const handleHamburgerPress = useCallback(() => {
    trackEvent(
      AnalyticsEventBuilder.createEventBuilder(
        MetaMetricsEvents.NAVIGATION_TAPS_SETTINGS,
      )
        .addProperties({ action: 'Navigation Drawer', name: 'Settings' })
        .build(),
    );
    navigation.navigate(Routes.SETTINGS_VIEW);
  }, [navigation, trackEvent]);

  const handleCardPress = useCallback(() => {
    trackEvent(
      AnalyticsEventBuilder.createEventBuilder(
        MetaMetricsEvents.CARD_HOME_CLICKED,
      ).build(),
    );
    navigation.navigate(Routes.CARD.ROOT);
  }, [navigation, trackEvent]);

  const handleActivityPress = useCallback(() => {
    trackEvent(
      AnalyticsEventBuilder.createEventBuilder(
        MetaMetricsEvents.ACTIVITY_CLICKED,
      ).build(),
    );
    navigation.navigate(Routes.TRANSACTIONS_VIEW, {
      screen: Routes.TRANSACTIONS_VIEW,
      params: { entryPoint: ActivityScreenEntryPoint.WalletHomeHeader },
    });
  }, [navigation, trackEvent]);

  const handleAccountHubPress = useCallback(() => {
    navigation.navigate(Routes.ACCOUNT_HUB_VIEW);
  }, [navigation]);

  // Social V1 hides the account name in the header, so switching accounts moves
  // to this row pinned under the header.
  const handleHeaderAccountPickerPress = useCallback(() => {
    navigation.navigate(...createAccountSelectorNavDetails({}));
  }, [navigation]);

  const handleAccountSelectorPress = useCallback(() => {
    navigation.navigate(...createAccountSelectorNavDetails({}));
  }, [navigation]);

  const handleRewardsPress = useCallback(() => {
    navigation.navigate(Routes.REWARDS_VIEW);
  }, [navigation]);

  const {
    isSearchHeaderEnabled: isHomepageSearchHeaderEnabled,
    showPastePill,
    handlePastePress,
  } = useHomepageSearchPaste({
    enabled: !isSocialHeader,
    onPaste: (initialQuery, searchOrigin) => {
      navigation.navigate(Routes.EXPLORE_SEARCH, {
        entryPoint: 'home',
        initialQuery,
        initialQuerySource: 'clipboard',
        ...(searchOrigin ? { searchOrigin } : {}),
      });
    },
  });
  const isSearchHeaderEnabled =
    isHomepageSearchHeaderEnabled && !isSocialHeader;

  const handleSearchPress = useCallback(
    (
      initialQuery?: string,
      searchOrigin?: SearchOrigin,
      pastePillVisible?: boolean,
    ) => {
      navigateToExploreSearch(
        navigation,
        isSearchHeaderEnabled,
        initialQuery,
        searchOrigin,
        pastePillVisible,
      );
    },
    [isSearchHeaderEnabled, navigation],
  );

  // iOS 26 only; elsewhere the JS `WalletHeader` renders the interim layout.
  // TMCU-1969 prototype: skip the native header so HeaderHubGlass always renders.
  const isNativeHeader = useWalletHeaderNativeHeader({
    displayName,
    isMoneyAccountVisible,
    handleActivityPress,
    handleSearchPress,
    handleHamburgerPress,
    touchAreaSlop,
    isEnabled:
      !isHeaderHubPrototype &&
      isInterimHeader &&
      !isSocialHeader &&
      !isSearchHeaderEnabled &&
      Boolean(selectedInternalAccount),
  });
  const safeAreaInsets = useSafeAreaInsets();
  // Content scrolls under the transparent bar, so sections behind it are not in view.
  const nativeHeaderInset = isNativeHeader
    ? safeAreaInsets.top + NATIVE_HEADER_BAR_HEIGHT
    : 0;
  // TMCU-1969 prototype: HeaderHubGlass floats over the Home content.
  const isFloatingJsHeader = isHeaderHubPrototype
    ? true
    : isInterimHeader && !isNativeHeader && !isSearchHeaderEnabled;
  const { inset: floatingHeaderInset, onLayout: handleFloatingHeaderLayout } =
    useHeaderGlassInset(isFloatingJsHeader, safeAreaInsets.top);
  const contentPaddingTop =
    floatingHeaderInset +
    (isFloatingJsHeader || isNativeHeader
      ? FLOATING_HEADER_BALANCE_TOP_GAP
      : 0);
  const viewportTopInset = nativeHeaderInset + floatingHeaderInset;

  // Listen for scroll-to-token events (e.g., after claiming mUSD rewards)
  // This handles scrolling in the homepage .map() mode where TokenList can't scroll directly
  useEffect(() => {
    const subscription = DeviceEventEmitter.addListener(
      'scrollToTokenIndex',
      ({ offset }: { index: number; offset: number }) => {
        // Add offset for content above tokens (balance, carousel, etc.)
        // Approximate: AccountGroupBalance (~200px) + Carousel (~150px) + padding
        const CONTENT_OFFSET_ABOVE_TOKENS = 400;
        scrollViewRef.current?.scrollTo({
          // Content offsets include the bar's automatic inset, so land below it.
          y: CONTENT_OFFSET_ABOVE_TOKENS + offset - nativeHeaderInset,
          animated: true,
        });
      },
    );

    return () => {
      subscription.remove();
    };
  }, [nativeHeaderInset]);

  const turnOnBasicFunctionality = useCallback(() => {
    navigation.navigate(Routes.MODAL.ROOT_MODAL_FLOW, {
      screen: Routes.SHEET.BASIC_FUNCTIONALITY,
    });
  }, [navigation]);

  const floatingTabBarInset = useFloatingTabBarInset();
  const drawerSurfaceStyle = useAccountsDrawerSurfaceStyle();

  const scrollViewContentStyle = useMemo(
    () => [
      styles.wrapper,
      {
        flex: undefined,
        flexGrow: 0,
        overflow: 'visible' as const,
        paddingBottom: floatingTabBarInset,
        paddingTop: contentPaddingTop,
      },
    ],
    [styles.wrapper, floatingTabBarInset, contentPaddingTop],
  );

  const handleRefresh = useCallback(async () => {
    // Prevent concurrent refreshes
    if (refreshInProgressRef.current) {
      return;
    }

    refreshInProgressRef.current = true;
    setRefreshing(true);

    try {
      await Promise.all([refreshBalance(), homepageRef.current?.refresh()]);
    } catch (error) {
      Logger.error(error as Error, 'Error refreshing wallet');
    }

    refreshInProgressRef.current = false;

    // Only update state if component is still mounted
    if (isMountedRef.current) {
      setRefreshing(false);
    }
  }, [refreshBalance]);

  const subscribeToScroll = useCallback((cb: () => void) => {
    scrollSubscribersRef.current.add(cb);
    return () => scrollSubscribersRef.current.delete(cb);
  }, []);

  // Reset viewed sections and visit depth synchronously on focus, before the
  // new visitId propagates to child effects that re-add sections. A useEffect
  // on [visitId] runs after children's effects (React runs children before
  // parents), so sections would add themselves then the parent would clear
  // them — causing total_sections_viewed to always be 0 on the second+ visit.
  useFocusEffect(
    useCallback(() => {
      viewedSectionsRef.current.clear();
      maxDepthThisVisitRef.current = -1;
    }, []),
  );

  const notifySectionViewed = useCallback(
    (
      sectionName: HomeSectionName,
      sectionIndex: number,
      recordDepth: boolean,
    ) => {
      viewedSectionsRef.current.add(sectionName);
      // Only update depth for sections that required the user to scroll to them.
      // Non-rendered sections (sectionRef === null) pass recordDepth=false so they
      // are counted in total_sections_viewed without inflating depth metrics.
      if (recordDepth && sectionIndex > maxDepthThisVisitRef.current) {
        maxDepthThisVisitRef.current = sectionIndex;
      }
    },
    [],
  );

  const getViewedSectionCount = useCallback(
    () => viewedSectionsRef.current.size,
    [],
  );

  const getVisitMaxDepth = useCallback(() => maxDepthThisVisitRef.current, []);

  const homepageScrollContextValue = useMemo(
    () => ({
      subscribeToScroll,
      viewportHeight: Math.max(0, viewportHeight - viewportTopInset),
      containerScreenY: containerScreenY + viewportTopInset,
      entryPoint,
      visitId,
      notifySectionViewed,
      getViewedSectionCount,
      getVisitMaxDepth,
      appSessionId: HOMEPAGE_APP_SESSION_ID,
    }),
    [
      subscribeToScroll,
      viewportHeight,
      containerScreenY,
      viewportTopInset,
      entryPoint,
      visitId,
      notifySectionViewed,
      getViewedSectionCount,
      getVisitMaxDepth,
    ],
  );

  const renderWalletHeader = () =>
    isHeaderHubPrototype ? (
      <HeaderHubGlass
        testID={WalletViewSelectorsIDs.WALLET_HEADER_ROOT}
        leadingItem="avatar"
        leadingAccessibilityLabel={displayName}
        hasUnreadDot={hasAccountsMenuAttention}
        titleMode="scroll"
        scrollY={homepageScrollY}
        titleSectionHeight={accountNameSectionBottom}
        topInset={safeAreaInsets.top}
        startAccessory={
          <CapsuleGlass>
            <ButtonAnimated
              onPress={handleAccountSelectorPress}
              testID="wallet-header-account-selector"
              accessibilityRole="button"
              accessibilityLabel={displayName}
            >
              <Box
                className="flex-row items-center gap-1 px-4"
                flexDirection={BoxFlexDirection.Row}
                alignItems={BoxAlignItems.Center}
              >
                <CustomText
                  variant={TextVariant.BodyMd}
                  fontWeight={FontWeight.Medium}
                  color={TextColor.TextDefault}
                  numberOfLines={1}
                  className="max-w-28"
                >
                  {displayName}
                </CustomText>
                <MMDSIcon
                  name={MMDSIconName.ArrowDown}
                  size={MMDSIconSize.Sm}
                  color={MMDSIconColor.IconDefault}
                />
              </Box>
            </ButtonAnimated>
          </CapsuleGlass>
        }
        endActions={[
          {
            iconName: MMDSIconName.Gift,
            onPress: handleRewardsPress,
            accessibilityLabel: strings('wallet.rewards_accessibility_label'),
            testID: WalletViewSelectorsIDs.WALLET_REWARDS_BUTTON,
          },
        ]}
        onLayout={handleFloatingHeaderLayout}
      />
    ) : (
      <WalletHeader
        displayName={displayName}
        navigation={navigation}
        isMoneyAccountVisible={isMoneyAccountVisible}
        handleSearchPress={handleSearchPress}
        useSearchHeaderLayout={isSearchHeaderEnabled}
        isSearchReturnTransitionActive={Boolean(homepageSearchReturnTransition)}
        showSearchPastePill={showPastePill}
        handleSearchPastePress={(origin) => {
          handlePastePress(origin).catch((error) =>
            Logger.error(
              error as Error,
              'Error handling homepage search paste',
            ),
          );
        }}
        handleActivityPress={handleActivityPress}
        handleCardPress={handleCardPress}
        handleHamburgerPress={handleHamburgerPress}
        handleRewardsPress={handleRewardsPress}
        touchAreaSlop={touchAreaSlop}
        headerActionButtonsContainerStyle={styles.headerActionButtonsContainer}
        headerAccountPickerStyle={styles.headerAccountPickerStyle}
        isInterimLayout={isInterimHeader}
        isSocialLayout={isSocialHeader}
      />
    );

  // On iOS 26 UIKit draws the header, so `WalletHeader` never renders and the
  // screen pins the named picker under the bar itself. Everywhere else the JS
  // header owns the row, which keeps it out of the layout math below. Compact is
  // a scrolling nav-bar title, so it is out of scope.
  const showHeaderAccountPickerRow =
    isSocialV1Enabled &&
    isNativeHeader &&
    !isCompactHeader &&
    Boolean(selectedInternalAccount);

  // The native bar is a transparent overlay, so the row clears it itself.
  const renderHeaderAccountPickerRow = () =>
    showHeaderAccountPickerRow ? (
      <WalletHeaderAccountPickerRow
        displayName={displayName}
        onPress={handleHeaderAccountPickerPress}
        hitSlop={touchAreaSlop}
        style={{ paddingTop: nativeHeaderInset }}
      />
    ) : null;

  const handleBannerError = useCallback(() => {
    // Log the error but don't block the UI
    Logger.error(new Error('Banner rendering error in wallet home'));
  }, []);

  const homeGrowthBannerContent =
    homeGrowthBanner === 'braze' ? (
      <ComponentErrorBoundary
        componentLabel="BrazeBanner"
        onError={handleBannerError}
      >
        <BrazeBanner
          placementId={BRAZE_BANNER_WALLET_HOME_PLACEMENT_ID}
          isGlass={isHomeGlass}
        />
      </ComponentErrorBoundary>
    ) : homeGrowthBanner === 'carousel' ? (
      <View accessible={false}>
        <Carousel style={styles.carousel} />
      </View>
    ) : null;

  const networkConnectionBanner = useNetworkConnectionBanner();
  const hasBannerContent =
    !basicFunctionalityEnabled || networkConnectionBanner.isVisible;
  const bannerContent = hasBannerContent ? (
    <View
      style={styles.banner}
      testID={WalletViewSelectorsIDs.HOMEPAGE_BANNER_CONTENT}
    >
      {!basicFunctionalityEnabled ? (
        <BannerAlert
          severity={BannerAlertSeverity.Danger}
          title={strings('wallet.banner.title')}
          description={
            <CustomText
              color={TextColor.InfoDefault}
              onPress={turnOnBasicFunctionality}
            >
              {strings('wallet.banner.link')}
            </CustomText>
          }
        />
      ) : null}
      <NetworkConnectionBannerContent {...networkConnectionBanner} />
    </View>
  ) : null;

  /**
   * Same wiring as legacy `content` cluster — homepage v1 header paths must hide main actions and pass checklist callbacks.
   * Memoized so `AccountGroupBalance` (wrapped in React.memo) doesn't re-render on every
   * `Wallet` render — a fresh object here would defeat that memoization on every unrelated
   * state change (e.g. the balance/price update bursts that occur right after unlock).
   */
  const walletHomeAccountGroupBalanceProps = useMemo(
    () => ({
      onCoordinatedFlowExit: runWalletHomePostOnboardingComplete,
      suspendRiveForCurtain: postOnboardingExitAnimating,
      onTradePrimaryPress,
      onNotificationsPrimaryPress:
        handleWalletHomeOnboardingNotificationsPrimary,
    }),
    [
      runWalletHomePostOnboardingComplete,
      postOnboardingExitAnimating,
      onTradePrimaryPress,
      handleWalletHomeOnboardingNotificationsPrimary,
    ],
  );

  const walletHomeMainAssetDetailsActions = showWalletHomeMainActions ? (
    actionButtonsGridVariant.layout === 'eightCircular' ? (
      <HomepageActionButtonsGrid
        onSend={() => {
          onSendWithoutTracking().catch((error) =>
            Logger.error(error as Error, 'Error initiating send flow'),
          );
        }}
        onReceive={onReceiveWithoutTracking}
        rowOrder={actionButtonsGridVariant.rowOrder}
      />
    ) : (
      <AssetDetailsActions
        displayBuyButton={displayBuyButton}
        displaySwapsButton={displaySwapsButton}
        onReceive={onReceive}
        onSend={() => {
          onSend().catch((error) =>
            Logger.error(error as Error, 'Error initiating send flow'),
          );
        }}
        buyButtonActionID={WalletViewSelectorsIDs.WALLET_BUY_BUTTON}
        swapButtonActionID={WalletViewSelectorsIDs.WALLET_SWAP_BUTTON}
        sendButtonActionID={WalletViewSelectorsIDs.WALLET_SEND_BUTTON}
        receiveButtonActionID={WalletViewSelectorsIDs.WALLET_RECEIVE_BUTTON}
        containerTestID={WalletViewSelectorsIDs.ACTION_BUTTONS_CONTAINER}
        isGlass={isHomeGlass}
      />
    )
  ) : null;

  // Match breakdown treatment: hide discovery pills with the funding list.
  const homepageDiscoveryPills =
    showDiscoveryPills && !hideChromeForZeroBalanceFundingList ? (
      <HomepageDiscoveryPills iconStyle={discoveryPillsIconStyle} />
    ) : null;

  // The fund step can outlast incoming funds, so check both (TMCU-1264).
  const hideGrowthBannerForChecklist =
    inWalletHomePostOnboardingFlow &&
    (walletHomeOnboardingStepIndex === 0 || !isAccountGroupFunded);

  // Hide growth banners when money account is enabled but user is geo-blocked,
  // and match breakdown treatment by clearing them for the zero-balance list.
  const growthBanner =
    !hideGrowthBannerForChecklist &&
    !hideChromeForZeroBalanceFundingList &&
    (!isMoneyAccountEnabled || isMoneyAccountVisible)
      ? homeGrowthBannerContent
      : null;

  const hasContentBeforeBalanceBreakdown = Boolean(
    walletHomeMainAssetDetailsActions || growthBanner || homepageDiscoveryPills,
  );
  const contentBeforeBalanceBreakdown = hasContentBeforeBalanceBreakdown ? (
    <>
      {walletHomeMainAssetDetailsActions}
      {growthBanner}
      {homepageDiscoveryPills}
    </>
  ) : null;

  const compactHeaderAccountName =
    !isSocialHeader &&
    (isCompactHeader || isSearchHeaderEnabled) &&
    !inWalletHomePostOnboardingFlow ? (
      <ButtonAnimated
        onPress={
          isSocialHeader ? handleAccountSelectorPress : handleAccountHubPress
        }
        style={styles.compactHeaderAccountName}
        onLayout={handleAccountNameLayout}
        testID={WalletViewSelectorsIDs.WALLET_ACCOUNT_NAME_BUTTON}
        accessibilityRole="button"
        accessibilityLabel={displayName}
      >
        <Box
          flexDirection={BoxFlexDirection.Row}
          alignItems={BoxAlignItems.Center}
          className="gap-1"
        >
          <CustomText
            variant={TextVariant.HeadingSm}
            fontWeight={FontWeight.Regular}
            numberOfLines={1}
            className="shrink"
            testID={WalletViewSelectorsIDs.WALLET_ACCOUNT_NAME_HEADING}
          >
            {displayName}
          </CustomText>
          <MMDSIcon
            name={
              isSocialHeader ? MMDSIconName.ArrowDown : MMDSIconName.ArrowRight
            }
            size={MMDSIconSize.Md}
            color={MMDSIconColor.IconAlternative}
          />
        </Box>
      </ButtonAnimated>
    ) : null;

  const portfolioHeader = isBalanceBreakdownEnabled ? (
    <>
      {hasBannerContent ? (
        <View
          style={styles.treatmentBannerContainer}
          testID={WalletViewSelectorsIDs.HOMEPAGE_BANNER_CONTAINER}
        >
          {bannerContent}
        </View>
      ) : null}
      {compactHeaderAccountName}
      {isSearchHeaderEnabled && inWalletHomePostOnboardingFlow && (
        <Box paddingTop={4} className="flex-none" />
      )}
    </>
  ) : (
    <>
      {hasBannerContent ? (
        <View style={styles.treatmentBannerContainer}>{bannerContent}</View>
      ) : null}
      {compactHeaderAccountName}
      <Box
        style={styles.portfolioHeaderCluster}
        paddingTop={
          isSearchHeaderEnabled && inWalletHomePostOnboardingFlow ? 4 : 0
        }
        testID={WalletViewSelectorsIDs.WALLET_PORTFOLIO_HEADER_CLUSTER}
      >
        <AccountGroupBalance {...walletHomeAccountGroupBalanceProps} />
        {walletHomeMainAssetDetailsActions}
        {growthBanner}
        {homepageDiscoveryPills}
        {showMoneyBalanceCard && (
          <MoneyBalanceCard isGlass={isHomeGlass} pollingEnabled={isFocused} />
        )}
      </Box>
    </>
  );

  const balanceBreakdownSectionProps = isBalanceBreakdownEnabled
    ? {
        accountGroupBalanceProps: walletHomeAccountGroupBalanceProps,
        hideRows: inWalletHomePostOnboardingFlow,
        transactionActiveAbTests: balanceBreakdownTransactionActiveAbTests,
        children: contentBeforeBalanceBreakdown,
      }
    : undefined;

  const renderLoader = useCallback(
    () => (
      <View style={styles.loader}>
        <ActivityIndicator size="small" />
      </View>
    ),
    [styles],
  );

  return (
    <ErrorBoundary navigation={navigation} view="Wallet">
      <PerpsAlwaysOnProvider>
        <Animated.View style={[baseStyles.flexGrow, drawerSurfaceStyle]}>
          <SafeAreaView
            style={baseStyles.flexGrow}
            // The native bar or the floating header owns the top inset; content scrolls under it.
            edges={
              isNativeHeader || isFloatingJsHeader ? [] : { top: 'additive' }
            }
            testID={WalletViewSelectorsIDs.WALLET_SAFE_AREA}
          >
            {selectedInternalAccount ? (
              <>
                {isMoneyAccountVisible &&
                  isMoneyDepositBrazeCampaignEnabled && (
                    <MoneyDepositBrazeCampaignObserver />
                  )}
                {isNativeHeader ? null : isHeaderHubPrototype ? null : isCompactHeader ? (
                  <WalletHeaderCompact
                    accountAddress={selectedInternalAccount.address}
                    avatarAccountType={avatarAccountType}
                    displayName={displayName}
                    handleRewardsPress={handleRewardsPress}
                    handleAccountHubPress={handleAccountHubPress}
                    handleSearchPress={
                      isHeaderSearchEnabled || isSearchHeaderEnabled
                        ? handleSearchPress
                        : undefined
                    }
                    useSearchHeaderLayout={isSearchHeaderEnabled}
                    isSearchReturnTransitionActive={Boolean(
                      homepageSearchReturnTransition,
                    )}
                    showSearchPastePill={showPastePill}
                    handleSearchPastePress={() => {
                      handlePastePress().catch((error) =>
                        Logger.error(
                          error as Error,
                          'Error handling homepage search paste',
                        ),
                      );
                    }}
                    touchAreaSlop={touchAreaSlop}
                    scrollY={homepageScrollY}
                    titleSectionHeight={accountNameSectionBottom}
                  />
                ) : isFloatingJsHeader ? null : (
                  renderWalletHeader()
                )}

                <View
                  ref={containerViewRef}
                  style={styles.wrapper}
                  testID={WalletViewSelectorsIDs.WALLET_CONTAINER}
                  onLayout={(e) => {
                    setViewportHeight(e.nativeEvent.layout.height);
                    containerViewRef.current?.measureInWindow((_x, y) => {
                      setContainerScreenY(y);
                    });
                  }}
                >
                  {isFloatingJsHeader && !isHeaderHubPrototype && (
                    // Mounted before the content so assistive tech reads the header first.
                    <HeaderGlass
                      onLayout={handleFloatingHeaderLayout}
                      topInset={safeAreaInsets.top}
                      scrollDistance={homepageScrollY}
                      testID={WalletViewSelectorsIDs.WALLET_FLOATING_HEADER}
                    >
                      {renderWalletHeader()}
                    </HeaderGlass>
                  )}
                  {isFloatingJsHeader &&
                    isHeaderHubPrototype &&
                    renderWalletHeader()}
                  {isFocused && <AssetPollingProvider chainIds={evmChainIds} />}
                  {showHeaderAccountPickerRow
                    ? renderHeaderAccountPickerRow()
                    : null}
                  <HomepageScrollContext.Provider
                    value={homepageScrollContextValue}
                  >
                    <PullToRefreshScrollView
                      ref={scrollViewRef}
                      refreshing={refreshing}
                      onRefresh={handleRefresh}
                      isActive={isFocused}
                      indicatorTopInset={viewportTopInset}
                      refreshControlTopInset={floatingHeaderInset}
                      indicatorBottomInset={
                        isFloatingJsHeader || isNativeHeader
                          ? FLOATING_HEADER_BALANCE_TOP_GAP
                          : 0
                      }
                      scrollViewProps={{
                        testID: WalletViewSelectorsIDs.WALLET_SCROLL_VIEW,
                        contentInsetAdjustmentBehavior: isNativeHeader
                          ? 'automatic'
                          : undefined,
                        contentContainerStyle: scrollViewContentStyle,
                        showsVerticalScrollIndicator: false,
                        onScroll: handleHomepageScroll,
                        scrollEventThrottle: 16,
                      }}
                    >
                      {portfolioHeader}
                      <Homepage
                        ref={homepageRef}
                        balanceBreakdownSectionProps={
                          balanceBreakdownSectionProps
                        }
                      />
                    </PullToRefreshScrollView>
                  </HomepageScrollContext.Provider>
                </View>
              </>
            ) : (
              renderLoader()
            )}
            {homepageSearchReturnTransition && isFocused ? (
              <HomepageSearchReturnTransition
                transition={homepageSearchReturnTransition}
                onComplete={handleHomepageSearchReturnComplete}
              />
            ) : null}
          </SafeAreaView>
        </Animated.View>
      </PerpsAlwaysOnProvider>
    </ErrorBoundary>
  );
};

// TODO: Replace "any" with type
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const mapStateToProps = (state: any) => ({
  shouldShowNewPrivacyToast: shouldShowNewPrivacyToastSelector(state),
});

// TODO: Replace "any" with type
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const mapDispatchToProps = (dispatch: any) => ({
  storePrivacyPolicyShownDate: () =>
    dispatch(storePrivacyPolicyShownDateAction(Date.now())),
  storePrivacyPolicyClickedOrClosed: () =>
    dispatch(storePrivacyPolicyClickedOrClosedAction()),
});

export default connect(mapStateToProps, mapDispatchToProps)(Wallet);
