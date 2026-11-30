import React, { useEffect, useState } from 'react';
import { strings } from '../../../../../../../locales/i18n';
import Engine from '../../../../../../core/Engine';
import { KALSHI_KYC_VENDOR } from '../../../vendors/kalshi';
import KalshiStepInput from '../../components/KalshiStepInput';
import KalshiStepLayout from '../../components/KalshiStepLayout';
import { useKalshiAction } from '../../hooks/useKalshiAction';
import { KALSHI_VENDOR } from '../../kalshiFlow';

interface PhoneLinkStepProps {
  onBack: () => void;
}

/**
 * The phone number and, once it was sent, its code. kyc-api cannot tell those
 * apart, so only this page knows which is showing.
 */
const PhoneLinkStep = ({ onBack }: PhoneLinkStepProps) => {
  const { run, busy, error } = useKalshiAction();
  const [codeSent, setCodeSent] = useState(false);
  const [input, setInput] = useState('');
  const { VendorOnboardingController } = Engine.context;

  useEffect(() => {
    setInput('');
  }, [codeSent]);

  const sendCode = () =>
    run(async () => {
      await VendorOnboardingController.sendPhoneOtp({
        vendor: KALSHI_VENDOR,
        phoneNumber: input.trim(),
      });
      setCodeSent(true);
    });

  const verifyCode = () =>
    run(async () =>
      VendorOnboardingController.verifyPhoneOtp({
        vendor: KALSHI_VENDOR,
        code: input.trim(),
      }),
    );

  const isEmpty = input.trim().length === 0;

  return codeSent ? (
    <KalshiStepLayout
      onBack={onBack}
      title={strings('kyc.kalshi_onboarding.phone_code_title')}
      body={strings('kyc.kalshi_onboarding.phone_code_body', {
        code: KALSHI_KYC_VENDOR.demoValues.code,
      })}
      error={error}
      busy={busy}
      primary={{
        label: strings('kyc.kalshi_onboarding.verify_phone'),
        onPress: verifyCode,
        isDisabled: isEmpty,
      }}
      secondary={{
        label: strings('kyc.kalshi_onboarding.use_another_number'),
        onPress: () => setCodeSent(false),
      }}
    >
      <KalshiStepInput
        value={input}
        onChangeText={setInput}
        placeholder="888888"
        keyboardType="number-pad"
      />
    </KalshiStepLayout>
  ) : (
    <KalshiStepLayout
      onBack={onBack}
      title={strings('kyc.kalshi_onboarding.phone_title')}
      body={strings('kyc.kalshi_onboarding.phone_body', {
        phone: KALSHI_KYC_VENDOR.demoValues.phone,
      })}
      error={error}
      busy={busy}
      primary={{
        label: strings('kyc.kalshi_onboarding.send_code'),
        onPress: sendCode,
        isDisabled: isEmpty,
      }}
    >
      <KalshiStepInput
        value={input}
        onChangeText={setInput}
        placeholder="+18888888888"
        keyboardType="phone-pad"
      />
    </KalshiStepLayout>
  );
};

export default PhoneLinkStep;
