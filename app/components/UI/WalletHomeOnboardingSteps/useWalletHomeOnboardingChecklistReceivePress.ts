import { useCallback } from 'react';
import { useSelector } from 'react-redux';
import { useNavigation } from '@react-navigation/native';
import { strings } from '../../../../locales/i18n';
import type { AppNavigationProp } from '../../../core/NavigationService/types';
import { selectSelectedAccountGroupId } from '../../../selectors/multichainAccounts/accountTreeController';
import {
  ActionButtonType,
  ActionLocation,
  ActionPosition,
  trackActionButtonClick,
} from '../../../util/analytics/actionButtonTracking';
import type { IMetaMetricsEvent } from '../../../util/analytics/analytics.types';
import type { AnalyticsTrackingEvent } from '../../../util/analytics/AnalyticsEventBuilder';
import { AddressListViewedSource } from '../../../util/analytics/addressListViewedTracking';
import { useAnalytics } from '../../hooks/useAnalytics/useAnalytics';
import { navigateToReceiveAddressList } from '../../Views/MultichainAccounts/AddressList/navigateToReceiveAddressList';

type AddressListViewedSourceValue =
  (typeof AddressListViewedSource)[keyof typeof AddressListViewedSource];

export interface UseWalletHomeReceivePressOptions {
  source?: AddressListViewedSourceValue;
  caller?: string;
  buttonLabel?: string;
  location?: ActionLocation;
  /** Invoked after successful navigation, before Action Button Clicked. */
  onNavigated?: () => void;
}

/**
 * Opens the receiving address list from wallet-home funding entry points
 * (onboarding checklist fund step by default; TMCU-1950 funding list can
 * override source / location / label). Tracks `Action Button Clicked` after
 * navigation succeeds.
 *
 * Navigation only for the checklist: the fund step advances on a completed buy
 * flow or a positive balance, never from this press.
 */
export function useWalletHomeOnboardingChecklistReceivePress(
  options: UseWalletHomeReceivePressOptions = {},
): () => void {
  const {
    source = AddressListViewedSource.ONBOARDING_CHECKLIST,
    caller = 'WalletHomeOnboardingSteps::onReceive',
    buttonLabel = strings('asset_overview.receive_button'),
    location = ActionLocation.ONBOARDING_CHECKLIST,
    onNavigated,
  } = options;
  const navigation = useNavigation<AppNavigationProp>();
  const selectedAccountGroupId = useSelector(selectSelectedAccountGroupId);
  const analytics = useAnalytics();

  return useCallback(() => {
    const didNavigate = navigateToReceiveAddressList({
      navigation,
      groupId: selectedAccountGroupId,
      source,
      caller,
    });
    if (!didNavigate) {
      return;
    }

    onNavigated?.();

    // Wrapped rather than passing `analytics.trackEvent` / `createEventBuilder`
    // by reference, so no unbound method is handed to the helper.
    trackActionButtonClick(
      (event: AnalyticsTrackingEvent) => analytics.trackEvent(event),
      (event: IMetaMetricsEvent) => analytics.createEventBuilder(event),
      {
        action_name: ActionButtonType.RECEIVE,
        action_position: ActionPosition.FIRST_POSITION,
        button_label: buttonLabel,
        location,
      },
    );
  }, [
    analytics,
    buttonLabel,
    caller,
    location,
    navigation,
    onNavigated,
    selectedAccountGroupId,
    source,
  ]);
}
