import React, { useCallback } from 'react';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { strings } from '../../../../../../locales/i18n';
import KalshiStepLayout from '../../../KYC/Kalshi/components/KalshiStepLayout';
import { PredictNextRoutes } from '../../navigation/routes';
import type { PredictNextStackParamList } from '../../navigation/types';

interface PredictKalshiStepUpScreenProps {
  /** Leaves the refused operation and returns to Home. */
  onClose: () => void;
  /** Continues into the existing Kalshi identity flow. */
  onContinue: () => void;
}

/**
 * Shown when a deposit or withdrawal is refused because Kalshi wants another
 * identity check. It explains the refusal, says no funds moved, and never
 * replays the refused operation.
 */
export const PredictKalshiStepUpScreen = ({
  onClose,
  onContinue,
}: PredictKalshiStepUpScreenProps) => (
  <KalshiStepLayout
    onBack={onClose}
    title={strings('predict_next.step_up.title')}
    body={strings('predict_next.step_up.body')}
    primary={{
      label: strings('kyc.kalshi_onboarding.continue'),
      onPress: onContinue,
    }}
    secondary={{
      label: strings('kyc.kalshi_onboarding.not_now'),
      onPress: onClose,
    }}
  />
);

const PredictKalshiStepUp = () => {
  const navigation =
    useNavigation<NativeStackNavigationProp<PredictNextStackParamList>>();

  const onClose = useCallback(
    () => navigation.popTo(PredictNextRoutes.HOME),
    [navigation],
  );
  const onContinue = useCallback(
    () => navigation.replace(PredictNextRoutes.KALSHI_ONBOARDING),
    [navigation],
  );

  return (
    <PredictKalshiStepUpScreen onClose={onClose} onContinue={onContinue} />
  );
};

export default PredictKalshiStepUp;
