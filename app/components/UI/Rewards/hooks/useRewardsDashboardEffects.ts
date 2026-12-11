import { useCallback, useMemo, useRef } from 'react';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { useSelector } from 'react-redux';
import type { AppNavigationProp } from '../../../../core/NavigationService/types';
import Routes from '../../../../constants/navigation/Routes';
import { strings } from '../../../../../locales/i18n';
import { selectHideCurrentAccountNotOptedInBannerArray } from '../../../../reducers/rewards/selectors';
import { selectSelectedAccountGroup } from '../../../../selectors/multichainAccounts/accountTreeController';
import { selectInternalAccountsByGroupId } from '../../../../selectors/multichainAccounts/accounts';
import { isHardwareAccount } from '../../../../util/address';
import { useRewardOptinSummary } from './useRewardOptinSummary';
import { useBulkLinkState } from './useBulkLinkState';
import { useResumePendingMasSeriesOptIn } from './useMoneyAccountSweepstakesOptIn';
import { useReferralDetails } from './useReferralDetails';
import { useRewardsCampaignOutcomeToasts } from './useRewardsCampaignOutcomeToasts';
import {
  runAfterFocusedTransition,
  type FocusedTransitionNavigation,
} from '../utils/runAfterFocusedTransition';
import {
  hasShownNotSupportedSheet,
  markNotSupportedSheetShown,
} from '../utils/notSupportedSheetSession';

/**
 * Behaviour both Rewards dashboards run: the referral details read, the
 * opt-in summary refresh, the interrupted bulk-link resume, the Sweepstakes
 * series resume, the account-not-supported sheet and the campaign outcome
 * toasts. Each dashboard calls it once, above any early return.
 */
export function useRewardsDashboardEffects(): void {
  const navigation = useNavigation<AppNavigationProp>();
  const transitionNavigation = useNavigation<FocusedTransitionNavigation>();
  const navigationRef = useRef(transitionNavigation);
  navigationRef.current = transitionNavigation;

  useRewardsCampaignOutcomeToasts();

  // Data hooks that populate Redux for the dashboard and its pushed sub-pages.
  // The version guard and candidate-subscription fetch live one level up in
  // RewardsHome (MainNavigator), so they also cover the onboarding entry path
  // for non-enrolled users.
  useReferralDetails();

  const hideCurrentAccountNotOptedInBannerMap = useSelector(
    selectHideCurrentAccountNotOptedInBannerArray,
  );
  const selectedAccountGroup = useSelector(selectSelectedAccountGroup);
  const hideCurrentAccountNotOptedInBanner = useMemo((): boolean => {
    if (hideCurrentAccountNotOptedInBannerMap && selectedAccountGroup?.id) {
      return (
        hideCurrentAccountNotOptedInBannerMap.find(
          (item) => item.accountGroupId === selectedAccountGroup?.id,
        )?.hide ?? false
      );
    }
    return false;
  }, [selectedAccountGroup?.id, hideCurrentAccountNotOptedInBannerMap]);

  const getAccountsByGroupId = useSelector(selectInternalAccountsByGroupId);

  const {
    currentAccountGroupPartiallySupported,
    refresh: refreshOptInSummary,
  } = useRewardOptinSummary();
  const refreshOptInSummaryRef = useRef(refreshOptInSummary);
  refreshOptInSummaryRef.current = refreshOptInSummary;
  const skipNextOptInFocusRefresh = useRef(true);

  // Use the bulk link state hook for resuming interrupted opt-in processes
  const { wasInterrupted, isRunning, resumeBulkLink } = useBulkLinkState();

  // Quietly finish incomplete Money Account Sweepstakes series opt-ins
  useResumePendingMasSeriesOptIn();

  // Auto-resume interrupted bulk link process when screen comes into focus.
  // This handles the case where the app was closed during a bulk opt-in process.
  // The saga is idempotent - it re-fetches opt-in status to skip already-linked accounts.
  // The saga yields between accounts, so resume dispatches on the focus turn.
  useFocusEffect(
    useCallback(() => {
      if (wasInterrupted && !isRunning) {
        resumeBulkLink();
      }
    }, [wasInterrupted, isRunning, resumeBulkLink]),
  );

  // The opt-in summary fetches on mount. Later visits no longer remount the
  // tab, so refresh when it is focused again, after that visit's transition.
  useFocusEffect(
    useCallback(() => {
      if (skipNextOptInFocusRefresh.current) {
        skipNextOptInFocusRefresh.current = false;
        return undefined;
      }
      const handle = runAfterFocusedTransition(navigationRef.current, () => {
        void refreshOptInSummaryRef.current();
      });
      return () => handle.cancel();
    }, []),
  );

  // Tell the user when the selected account group is entirely not supported
  // (e.g. a hardware wallet account group). Shown once per account group per
  // app session: closing the sheet refocuses the dashboard, and transient
  // loading or error states must not bring it back.
  useFocusEffect(
    useCallback(() => {
      const groupId = selectedAccountGroup?.id;
      if (
        currentAccountGroupPartiallySupported !== false ||
        hideCurrentAccountNotOptedInBanner ||
        !groupId ||
        hasShownNotSupportedSheet(groupId)
      ) {
        return;
      }
      markNotSupportedSheetShown(groupId);

      const hasHardwareAccounts = getAccountsByGroupId(groupId).some(
        (account) => isHardwareAccount(account.address),
      );

      navigation.navigate(Routes.MODAL.REWARDS_INFO_SHEET_MODAL, {
        title: strings(
          'rewards.dashboard_modal_info.account_not_supported.title',
        ),
        description: hasHardwareAccounts
          ? strings(
              'rewards.dashboard_modal_info.account_not_supported.description_hardware',
            )
          : strings(
              'rewards.dashboard_modal_info.account_not_supported.description_general',
            ),
      });
    }, [
      currentAccountGroupPartiallySupported,
      hideCurrentAccountNotOptedInBanner,
      selectedAccountGroup?.id,
      getAccountsByGroupId,
      navigation,
    ]),
  );
}

export default useRewardsDashboardEffects;
