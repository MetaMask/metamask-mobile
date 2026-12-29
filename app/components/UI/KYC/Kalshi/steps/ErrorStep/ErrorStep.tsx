import React from 'react';
import KalshiStatusScreen from '../../components/KalshiStatusScreen';
import { useKalshiAction } from '../../hooks/useKalshiAction';
import { getKalshiErrorScreenContent } from '../../kalshiStatusScreenContent';

interface ErrorStepProps {
  onBack: () => void;
  onRetry: () => Promise<void>;
}

/** Shown when kyc-api cannot be reached or returns an unknown step. */
const ErrorStep = ({ onBack, onRetry }: ErrorStepProps) => {
  const { run, busy } = useKalshiAction();

  const tryAgain = () => run(onRetry);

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
