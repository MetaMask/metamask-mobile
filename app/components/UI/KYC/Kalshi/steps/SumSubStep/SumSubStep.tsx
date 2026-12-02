import React, { useCallback, useEffect, useRef } from 'react';
import I18n, { strings } from '../../../../../../../locales/i18n';
import Engine from '../../../../../../core/Engine';
import { toSumSubLocale } from '../../../utils/toSumSubLocale';
import KalshiStepLayout from '../../components/KalshiStepLayout';
import { useKalshiAction } from '../../hooks/useKalshiAction';
import { KALSHI_VENDOR } from '../../kalshiFlow';

interface SumSubStepProps {
  onBack: () => void;
}

/**
 * Opens SumSub as soon as the phone code is accepted.
 *
 * The start page comes back only when SumSub fails, so the user can try
 * again. Closing SumSub early leaves the flow.
 */
const SumSubStep = ({ onBack }: SumSubStepProps) => {
  const { run, busy, error } = useKalshiAction();
  /** The SDK starts once per visit. A retry uses the button. */
  const startedRef = useRef(false);

  const launchSumSub = useCallback(() => {
    run(async () => {
      const outcome =
        await Engine.context.VendorOnboardingController.launchProviderFlow({
          vendor: KALSHI_VENDOR,
          locale: toSumSubLocale(I18n.locale),
        });
      if (outcome === 'abandoned') {
        onBack();
        return;
      }
      if (outcome === 'failed') {
        throw new Error(strings('kyc.kalshi_onboarding.sumsub_failed'));
      }
    });
  }, [onBack, run]);

  useEffect(() => {
    if (startedRef.current) {
      return;
    }
    startedRef.current = true;
    launchSumSub();
  }, [launchSumSub]);

  return (
    <KalshiStepLayout
      onBack={onBack}
      title={strings('kyc.kalshi_onboarding.sumsub_title')}
      body={strings('kyc.kalshi_onboarding.sumsub_body')}
      error={error}
      busy={busy}
      loading={!error}
      primary={{
        label: strings('kyc.kalshi_onboarding.start_verification'),
        onPress: launchSumSub,
      }}
    />
  );
};

export default SumSubStep;
