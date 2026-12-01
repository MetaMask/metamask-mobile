import { useCallback, useMemo } from 'react';
import { useSelector } from 'react-redux';
import { useNavigation } from '@react-navigation/native';
import { strings } from '../../../../locales/i18n';
import type { AppNavigationProp } from '../../../core/NavigationService/types';
import { MetaMetricsEvents } from '../../../core/Analytics';
import { selectInternalAccountsByGroupId } from '../../../selectors/multichainAccounts/accounts';
import { selectSelectedAccountGroupId } from '../../../selectors/multichainAccounts/accountTreeController';
import {
  ActionButtonType,
  ActionLocation,
  ActionPosition,
  trackActionButtonClick,
} from '../../../util/analytics/actionButtonTracking';
import type { IMetaMetricsEvent } from '../../../util/analytics/analytics.types';
import type { AnalyticsTrackingEvent } from '../../../util/analytics/AnalyticsEventBuilder';
import {
  AddressListViewedSource,
  getAddressListViewedAccountType,
} from '../../../util/analytics/addressListViewedTracking';
import { getDetectedGeolocation } from '../../../reducers/fiatOrders';
import { useAnalytics } from '../../hooks/useAnalytics/useAnalytics';
import { navigateToReceiveAddressList } from '../../Views/MultichainAccounts/AddressList/navigateToReceiveAddressList';
import { useRampNavigation } from '../Ramp/hooks/useRampNavigation';
import { useRampsButtonClickData } from '../Ramp/hooks/useRampsButtonClickData';
import { useRampsUserRegion } from '../Ramp/hooks/useRampsUserRegion';
import { RAMPS_BUY_CUF_SURFACE } from '../Ramp/constants/rampsBuyCufTags';
import { useWalletHomeOnboardingFundRampIntent } from '../WalletHomeOnboardingSteps/useWalletHomeOnboardingFundRampIntent';
import { HOME_FUNDING_LIST_ENTRY_POINT } from './abTestConfig';

export const HOME_FUNDING_LIST_OPTION = {
  RECEIVE: 'receive',
  BUY: 'buy',
} as const;

export const HOME_FUNDING_LIST_POSITION = {
  RECEIVE: 0,
  BUY: 1,
} as const;

export interface UseWalletHomeFundingListActionsResult {
  onReceivePress: () => void;
  onBuyPress: () => void;
}

/** Receive / Buy row handlers for the TMCU-1950 treatment list. */
export function useWalletHomeFundingListActions(): UseWalletHomeFundingListActionsResult {
  const navigation = useNavigation<AppNavigationProp>();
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
  const region = useSelector(getDetectedGeolocation);
  const analytics = useAnalytics();
  const buttonClickData = useRampsButtonClickData();
  const { goToBuy } = useRampNavigation();
  const { rampIntent } = useWalletHomeOnboardingFundRampIntent();
  const { userRegion } = useRampsUserRegion();

  const trackOptionClicked = useCallback(
    (option: string, position: number) => {
      analytics.trackEvent(
        analytics
          .createEventBuilder(MetaMetricsEvents.HOME_FUNDING_OPTION_CLICKED)
          .addProperties({
            option,
            position,
            pay_method_label: null,
            entry_point: HOME_FUNDING_LIST_ENTRY_POINT,
            account_type: accountType,
          })
          .build(),
      );
    },
    [accountType, analytics],
  );

  const onReceivePress = useCallback(() => {
    const didNavigate = navigateToReceiveAddressList({
      navigation,
      groupId: selectedAccountGroupId,
      source: AddressListViewedSource.HOME_FUNDING_SHEET,
      caller: 'WalletHomeFundingList::onReceive',
    });
    if (!didNavigate) {
      return;
    }
    trackOptionClicked(
      HOME_FUNDING_LIST_OPTION.RECEIVE,
      HOME_FUNDING_LIST_POSITION.RECEIVE,
    );
    // Wrapped rather than passing analytics methods by reference (unbound-method).
    trackActionButtonClick(
      (event: AnalyticsTrackingEvent) => analytics.trackEvent(event),
      (event: IMetaMetricsEvent) => analytics.createEventBuilder(event),
      {
        action_name: ActionButtonType.RECEIVE,
        action_position: ActionPosition.FIRST_POSITION,
        button_label: strings('wallet.home_funding_list.receive_title'),
        location: ActionLocation.HOME_FUNDING_SHEET,
      },
    );
  }, [analytics, navigation, selectedAccountGroupId, trackOptionClicked]);

  const onBuyPress = useCallback(() => {
    trackOptionClicked(
      HOME_FUNDING_LIST_OPTION.BUY,
      HOME_FUNDING_LIST_POSITION.BUY,
    );
    analytics.trackEvent(
      analytics
        .createEventBuilder(MetaMetricsEvents.RAMPS_BUTTON_CLICKED)
        .addProperties({
          button_text: strings('wallet.home_funding_list.buy_title'),
          location: HOME_FUNDING_LIST_ENTRY_POINT,
          ramp_type: 'UNIFIED_BUY_2',
          region,
          is_authenticated: buttonClickData.is_authenticated,
          preferred_provider: buttonClickData.preferred_provider,
          order_count: buttonClickData.order_count,
        })
        .build(),
    );
    const defaultAmount = userRegion?.country?.defaultAmount;
    goToBuy(
      rampIntent
        ? {
            ...rampIntent,
            amount: defaultAmount != null ? String(defaultAmount) : undefined,
          }
        : undefined,
      { surface: RAMPS_BUY_CUF_SURFACE.HOME },
    ).catch(() => undefined);
  }, [
    analytics,
    buttonClickData.is_authenticated,
    buttonClickData.order_count,
    buttonClickData.preferred_provider,
    goToBuy,
    rampIntent,
    region,
    trackOptionClicked,
    userRegion?.country?.defaultAmount,
  ]);

  return { onReceivePress, onBuyPress };
}
