import React from 'react';
import { strings } from '../../../../../../../locales/i18n';
import Engine from '../../../../../../core/Engine';
import KalshiStepLayout from '../../components/KalshiStepLayout';
import { useKalshiAction } from '../../hooks/useKalshiAction';
import { KALSHI_VENDOR } from '../../kalshiFlow';
import type { KycStepMetadata } from '../../../utils/stepMetadata';

interface ErrorStepProps {
  /** The step's own data, from `step.metadata`. */
  metadata?: KycStepMetadata<'error'>;
  onBack: () => void;
}

/** A step the app has no page for. The user can ask kyc-api again. */
const ErrorStep = ({ onBack }: ErrorStepProps) => {
  const { run, busy, error } = useKalshiAction();

  const checkAgain = () =>
    run(async () =>
      Engine.context.VendorOnboardingController.refreshStep({
        vendor: KALSHI_VENDOR,
      }),
    );

  return (
    <KalshiStepLayout
      onBack={onBack}
      title={strings('kyc.kalshi_onboarding.error_title')}
      body={strings('kyc.kalshi_onboarding.error_body')}
      error={error}
      busy={busy}
      primary={{
        label: strings('kyc.kalshi_onboarding.check_again'),
        onPress: checkAgain,
      }}
    />
  );
};

export default ErrorStep;
