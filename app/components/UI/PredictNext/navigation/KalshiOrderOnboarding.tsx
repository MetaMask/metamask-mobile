import React, { useEffect } from 'react';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { strings } from '../../../../../locales/i18n';
import KalshiOnboarding from '../../KYC/Kalshi/KalshiOnboarding';
import KycPendingV2 from '../../KYC/Views/Status/KycPendingV2';
import KalshiStepLayout from '../../KYC/Kalshi/components/KalshiStepLayout';
import { useKalshiOnboardingState } from '../accountReadiness';
import { useVenueActionGuard } from '../venueRestrictions';
import {
  KalshiWalletActivationCard,
  useHomeKalshiActivationStatus,
  useKalshiActivationSetup,
} from '../walletActivation';
import { PredictNextRoutes } from './routes';
import type {
  PredictNextStackParamList,
  PredictNextKalshiOnboardingParams,
} from './types';

type Props = NativeStackScreenProps<
  PredictNextStackParamList,
  'PredictNextKalshiOnboarding'
>;

/** Approval finishes KYC, but trading also requires an active payout wallet. */
const CompleteBuySetup = ({
  navigation,
  selection,
}: {
  navigation: Props['navigation'];
  selection: NonNullable<PredictNextKalshiOnboardingParams['returnTo']>;
}): React.JSX.Element => {
  const activation = useHomeKalshiActivationStatus(selection.venueId);
  const setup = useKalshiActivationSetup();
  const guard = useVenueActionGuard(selection.venueId);
  const { read, recordedState } = useKalshiOnboardingState();
  const active =
    recordedState === 'active' &&
    read === 'idle' &&
    activation.status === 'active';
  useEffect(() => {
    if (!active || !navigation.isFocused()) {
      return;
    }
    const { marketId, side, ...event } = selection;
    const params = { ...event, resumeBuy: { marketId, side } };
    const previous = navigation.getState().routes.at(-2);
    if (
      previous?.name === PredictNextRoutes.EVENT &&
      previous.params &&
      'eventId' in previous.params &&
      previous.params.eventId === event.eventId
    ) {
      navigation.popTo(PredictNextRoutes.EVENT, params);
    } else {
      navigation.replace(PredictNextRoutes.EVENT, params);
    }
  }, [active, navigation, selection]);

  const onBack = (): void => navigation.goBack();
  if (
    activation.status === 'other' &&
    (recordedState === 'kyc_pending' || recordedState === 'kyc_review')
  ) {
    return <KycPendingV2 onLeave={onBack} />;
  }
  if (
    activation.status === 'approved' &&
    setup &&
    read !== 'failed' &&
    read !== 'unavailable'
  ) {
    return (
      <KalshiStepLayout onBack={onBack}>
        <KalshiWalletActivationCard
          setup={setup}
          setupGuard={guard}
          activationStatus={activation}
        />
        {guard.unavailableSheet}
      </KalshiStepLayout>
    );
  }
  if (
    read === 'failed' ||
    read === 'unavailable' ||
    activation.status === 'other' ||
    activation.status === 'unavailable' ||
    activation.status === 'approved'
  ) {
    return (
      <KalshiStepLayout
        onBack={onBack}
        body={strings('predict_next.account_status_unavailable.description')}
        primary={
          read === 'unavailable'
            ? undefined
            : {
                label: strings('predict_next.account_status_unavailable.retry'),
                onPress: () => {
                  activation.refresh().catch(() => undefined);
                },
              }
        }
      />
    );
  }
  return <KalshiStepLayout onBack={onBack} loading />;
};

/** Ordinary banner and step-up visits keep the KYC flow's own exit. */
export const KalshiOrderOnboarding = ({
  navigation,
  route,
}: Props): React.JSX.Element => {
  const { step, status } = useKalshiOnboardingState();
  const selection = route.params?.returnTo;
  if (selection && step?.id === 'decision' && status === 'approved') {
    return <CompleteBuySetup navigation={navigation} selection={selection} />;
  }
  return <KalshiOnboarding />;
};
