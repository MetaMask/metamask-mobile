import { useEffect, useRef } from 'react';
import { useIsFocused } from '@react-navigation/native';
import { MetaMetricsEvents } from '../../../core/Analytics';
import { useSelectedAccountGroupAccountType } from '../../../util/analytics/useSelectedAccountGroupAccountType';
import { useAnalytics } from '../../hooks/useAnalytics/useAnalytics';
import { useHomepageScrollContext } from '../../Views/Homepage/context/HomepageScrollContext';
import { HOME_FUNDING_LIST_ENTRY_POINT } from './abTestConfig';
import { HOME_FUNDING_LIST_OPTION } from './useWalletHomeFundingListActions';

/** Fires Home Funding Sheet Viewed once per visit while rows are visible. */
export function useWalletHomeFundingListViewed({
  isAwaitingBalance,
}: {
  isAwaitingBalance: boolean;
}): void {
  const isFocused = useIsFocused();
  const { visitId, appSessionId } = useHomepageScrollContext();
  const analytics = useAnalytics();
  const accountType = useSelectedAccountGroupAccountType();
  const lastTrackedVisitIdRef = useRef<number | null>(null);

  useEffect(() => {
    if (!isFocused || visitId === 0 || isAwaitingBalance) {
      return;
    }
    if (lastTrackedVisitIdRef.current === visitId) {
      return;
    }
    lastTrackedVisitIdRef.current = visitId;

    analytics.trackEvent(
      analytics
        .createEventBuilder(MetaMetricsEvents.HOME_FUNDING_SHEET_VIEWED)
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
    analytics,
    appSessionId,
    isAwaitingBalance,
    isFocused,
    visitId,
  ]);
}
