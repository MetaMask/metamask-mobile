import React from 'react';
import I18n, { strings } from '../../../../../../../locales/i18n';
import Engine from '../../../../../../core/Engine';
import { toSumSubLocale } from '../../../utils/toSumSubLocale';
import KalshiStepLayout from '../../components/KalshiStepLayout';
import { useKalshiAction } from '../../hooks/useKalshiAction';
import { KALSHI_VENDOR } from '../../kalshiFlow';

interface SumSubStepProps {
  onBack: () => void;
}

/** Opens SumSub. A retry is the same page as the first attempt. */
const SumSubStep = ({ onBack }: SumSubStepProps) => {
  const { run, busy, error } = useKalshiAction();

  const launchSumSub = () =>
    run(async () => {
      const outcome =
        await Engine.context.VendorOnboardingController.launchProviderFlow({
          vendor: KALSHI_VENDOR,
          locale: toSumSubLocale(I18n.locale),
        });
      if (outcome === 'failed') {
        throw new Error(strings('kyc.kalshi_onboarding.sumsub_failed'));
      }
    });

  return (
    <KalshiStepLayout
      onBack={onBack}
      title={strings('kyc.kalshi_onboarding.sumsub_title')}
      body={strings('kyc.kalshi_onboarding.sumsub_body')}
      error={error}
      busy={busy}
      primary={{
        label: strings('kyc.kalshi_onboarding.start_verification'),
        onPress: launchSumSub,
      }}
    />
  );
};

export default SumSubStep;
