import React from 'react';
import Engine from '../../../../../../core/Engine';
import KalshiStatusScreen from '../../components/KalshiStatusScreen';
import { useKalshiAction } from '../../hooks/useKalshiAction';
import { KALSHI_VENDOR } from '../../kalshiFlow';
import { getKalshiErrorScreenContent } from '../../kalshiStatusScreenContent';

interface ErrorStepProps {
  onBack: () => void;
}

/** Shown when kyc-api cannot be reached or returns an unknown step. */
const ErrorStep = ({ onBack }: ErrorStepProps) => {
  const { run, busy } = useKalshiAction();

  const tryAgain = () =>
    run(async () =>
      Engine.context.VendorOnboardingController.refreshStep({
        vendor: KALSHI_VENDOR,
      }),
    );

  return (
    <KalshiStatusScreen
      content={getKalshiErrorScreenContent()}
      onPrimary={tryAgain}
      onBack={onBack}
      busy={busy}
    />
  );
};

export default ErrorStep;
