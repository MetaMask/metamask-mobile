import { useCallback } from 'react';
import { useSelector } from 'react-redux';
import { strings } from '../../../../locales/i18n';
import { MetaMetricsEvents } from '../../../core/Analytics';
import { ActionLocation } from '../../../util/analytics/actionButtonTracking';
import { AddressListViewedSource } from '../../../util/analytics/addressListViewedTracking';
import { useSelectedAccountGroupAccountType } from '../../../util/analytics/useSelectedAccountGroupAccountType';
import { getDetectedGeolocation } from '../../../reducers/fiatOrders';
import { useAnalytics } from '../../hooks/useAnalytics/useAnalytics';
import { useRampNavigation } from '../Ramp/hooks/useRampNavigation';
import { useRampsButtonClickData } from '../Ramp/hooks/useRampsButtonClickData';
import { useRampsUserRegion } from '../Ramp/hooks/useRampsUserRegion';
import { RAMPS_BUY_CUF_SURFACE } from '../Ramp/constants/rampsBuyCufTags';
import { useWalletHomeOnboardingFundRampIntent } from '../WalletHomeOnboardingSteps/useWalletHomeOnboardingFundRampIntent';
import { useWalletHomeOnboardingChecklistReceivePress } from '../WalletHomeOnboardingSteps/useWalletHomeOnboardingChecklistReceivePress';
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
  const accountType = useSelectedAccountGroupAccountType();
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

  const onReceiveNavigated = useCallback(() => {
    trackOptionClicked(
      HOME_FUNDING_LIST_OPTION.RECEIVE,
      HOME_FUNDING_LIST_POSITION.RECEIVE,
    );
  }, [trackOptionClicked]);

  const onReceivePress = useWalletHomeOnboardingChecklistReceivePress({
    source: AddressListViewedSource.HOME_FUNDING_SHEET,
    caller: 'WalletHomeFundingList::onReceive',
    buttonLabel: strings('wallet.home_funding_list.receive_title'),
    location: ActionLocation.HOME_FUNDING_SHEET,
    onNavigated: onReceiveNavigated,
  });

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
