import React, { useCallback } from 'react';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import {
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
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
 * identity check. It explains the refusal before the person is sent into the
 * KYC flow, and it never replays the refused operation.
 */
export const PredictKalshiStepUpScreen = ({
  onClose,
  onContinue,
}: PredictKalshiStepUpScreenProps) => (
  <KalshiStepLayout
    onBack={onClose}
    title={strings('kyc.kalshi_onboarding.sumsub_retry_title')}
    primary={{
      label: strings('kyc.kalshi_onboarding.continue'),
      onPress: onContinue,
    }}
    secondary={{
      label: strings('kyc.kalshi_onboarding.not_now'),
      onPress: onClose,
    }}
  >
    <Text
      variant={TextVariant.BodyMd}
      color={TextColor.TextAlternative}
      className="mt-2"
    >
      {strings('kyc.kalshi_onboarding.sumsub_retry_body')}
    </Text>
  </KalshiStepLayout>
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
