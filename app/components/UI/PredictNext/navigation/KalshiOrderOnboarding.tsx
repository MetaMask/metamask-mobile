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
  const wallet = useKalshiActivationSetup();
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
  const needsWallet =
    activation.status === 'approved' &&
    read !== 'failed' &&
    read !== 'unavailable';
  if (needsWallet && wallet.status === 'loading') {
    return <KalshiStepLayout onBack={onBack} loading />;
  }
  if (needsWallet && wallet.status === 'ready') {
    return (
      <KalshiStepLayout onBack={onBack}>
        <KalshiWalletActivationCard
          setup={wallet.setup}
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
    needsWallet
  ) {
    const retry =
      needsWallet && wallet.status === 'unavailable' && wallet.retry
        ? {
            label: strings('predict_next.wallet_activation.sheet.try_again'),
            onPress: wallet.retry,
          }
        : {
            label: strings('predict_next.account_status_unavailable.retry'),
            onPress: (): void => {
              activation.refresh().catch(() => undefined);
            },
          };
    return (
      <KalshiStepLayout
        onBack={onBack}
        body={strings('predict_next.account_status_unavailable.description')}
        primary={read === 'unavailable' ? undefined : retry}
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
