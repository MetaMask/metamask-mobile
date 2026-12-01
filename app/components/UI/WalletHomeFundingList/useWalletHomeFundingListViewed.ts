import { useEffect, useMemo, useRef } from 'react';
import { useIsFocused } from '@react-navigation/native';
import { useSelector } from 'react-redux';
import { MetaMetricsEvents } from '../../../core/Analytics';
import { selectInternalAccountsByGroupId } from '../../../selectors/multichainAccounts/accounts';
import { selectSelectedAccountGroupId } from '../../../selectors/multichainAccounts/accountTreeController';
import { getAddressListViewedAccountType } from '../../../util/analytics/addressListViewedTracking';
import { useAnalytics } from '../../hooks/useAnalytics/useAnalytics';
import { useHomepageScrollContext } from '../../Views/Homepage/context/HomepageScrollContext';
import { HOME_FUNDING_LIST_ENTRY_POINT } from './abTestConfig';
import { HOME_FUNDING_LIST_OPTION } from './useWalletHomeFundingListActions';

/**
 * Fires `Home Funding Sheet Viewed` once per Home visit while the funding rows are
 * on screen (not during the balance-loading placeholder). Deduped by `visitId`.
 */
export function useWalletHomeFundingListViewed({
  isAwaitingBalance,
}: {
  isAwaitingBalance: boolean;
}): void {
  const isFocused = useIsFocused();
  const { visitId, appSessionId } = useHomepageScrollContext();
  const { trackEvent, createEventBuilder } = useAnalytics();
  const selectedAccountGroupId = useSelector(selectSelectedAccountGroupId);
  const selectInternalAccountsByGroup = useSelector(
    selectInternalAccountsByGroupId,
  );
  const accountType = useMemo(() => {
    const accounts = selectedAccountGroupId
      ? selectInternalAccountsByGroup(selectedAccountGroupId)
      : [];
    return getAddressListViewedAccountType(accounts);
  }, [selectInternalAccountsByGroup, selectedAccountGroupId]);
  const lastTrackedVisitIdRef = useRef<number | null>(null);

  useEffect(() => {
    if (!isFocused || visitId === 0 || isAwaitingBalance) {
      return;
    }
    if (lastTrackedVisitIdRef.current === visitId) {
      return;
    }
    lastTrackedVisitIdRef.current = visitId;

    trackEvent(
      createEventBuilder(MetaMetricsEvents.HOME_FUNDING_SHEET_VIEWED)
        .addProperties({
          rows_shown: [
            HOME_FUNDING_LIST_OPTION.RECEIVE,
            HOME_FUNDING_LIST_OPTION.BUY,
          ],
          order: `${HOME_FUNDING_LIST_OPTION.RECEIVE},${HOME_FUNDING_LIST_OPTION.BUY}`,
          entry_point: HOME_FUNDING_LIST_ENTRY_POINT,
          account_type: accountType,
          app_session_id: appSessionId,
          visit_number: visitId,
        })
        .build(),
    );
  }, [
    accountType,
    appSessionId,
    createEventBuilder,
    isAwaitingBalance,
    isFocused,
    trackEvent,
    visitId,
  ]);
}
