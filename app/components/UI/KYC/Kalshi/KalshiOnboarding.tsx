import React, { useCallback, useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import { useNavigation } from '@react-navigation/native';
import KycRejectedV2 from '../Views/Status/KycRejectedV2';
import KycIdentityVerifiedV2 from '../Views/Status/IdentityVerifiedV2';
import KalshiStepLayout from './components/KalshiStepLayout';
import { createKalshiMfaSession } from './hooks/useKalshiMfa';
import { refreshKalshiStep, selectKalshiFlow } from './kalshiFlow';
import { clearKalshiEmailCodeSent } from './kalshiEmailCodeSent';
import { deriveKalshiScreen } from './kalshiScreen';
import { getKalshiStepMetadata } from './kalshiStep';
import EmailLinkStep from './steps/EmailLinkStep/EmailLinkStep';
import MFAStep from './steps/MFAStep/MFAStep';
import ErrorStep from './steps/ErrorStep/ErrorStep';
import PhoneLinkStep from './steps/PhoneLinkStep/PhoneLinkStep';
import SumSubStep from './steps/SumSubStep/SumSubStep';
import TermsStep from './steps/TermsStep/TermsStep';
import WaitingStep from './steps/WaitingStep/WaitingStep';

/**
 * Kalshi onboarding through `VendorOnboardingController`. Shows the page for
 * whatever step kyc-api says the user is on, so it resumes wherever they left
 * off, on any device. Each page runs its own actions.
 */
const KalshiOnboarding = () => {
  const navigation = useNavigation();
  const flow = useSelector(selectKalshiFlow);
  const [mfaSession] = useState(createKalshiMfaSession);
  const step = flow?.step;
  const screen = deriveKalshiScreen(step, flow?.status ?? 'none');

  useEffect(() => {
    void refreshKalshiStep();
  }, []);

  // The "code sent" flag only matters on the email step, so clear it once the
  // flow moves past it.
  useEffect(() => {
    if (screen !== 'loading' && screen !== 'email') {
      clearKalshiEmailCodeSent();
    }
  }, [screen]);

  const exit = useCallback(() => navigation.goBack(), [navigation]);

  switch (screen) {
    case 'loading':
      return <KalshiStepLayout onBack={exit} loading />;
    case 'confirm':
      return (
        <MFAStep
          mfaSession={mfaSession}
          mfaCompleted={flow?.mfaCompleted === true}
          metadata={getKalshiStepMetadata(step, 'mfa')}
          onBack={exit}
        />
      );
    case 'terms':
      return (
        <TermsStep
          onBack={exit}
          metadata={getKalshiStepMetadata(step, 'terms')}
        />
      );
    case 'email':
      return (
        <EmailLinkStep
          mfaSession={mfaSession}
          onBack={exit}
          metadata={getKalshiStepMetadata(step, 'kalshi_email_link')}
        />
      );
    case 'phone':
      return (
        <PhoneLinkStep
          onBack={exit}
          metadata={getKalshiStepMetadata(step, 'kalshi_phone_link')}
        />
      );
    case 'sumsub':
      return (
        <SumSubStep
          onBack={exit}
          status={flow?.status}
          metadata={getKalshiStepMetadata(step, 'sumsub')}
        />
      );
    case 'waiting':
      return (
        <WaitingStep
          onBack={exit}
          metadata={getKalshiStepMetadata(step, 'decision')}
        />
      );
    case 'rejected':
      return <KycRejectedV2 action="contactSupport" onAction={exit} />;
    case 'done':
      return <KycIdentityVerifiedV2 onExit={exit} onContinue={exit} />;
    case 'error':
      return (
        <ErrorStep
          onBack={exit}
          metadata={getKalshiStepMetadata(step, 'error')}
        />
      );
  }
};

export default KalshiOnboarding;
