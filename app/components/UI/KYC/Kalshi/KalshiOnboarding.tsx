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
  const [refreshFailed, setRefreshFailed] = useState(false);
  const derivedScreen = deriveKalshiScreen(flow?.step, flow?.status ?? 'none');
  const screen =
    derivedScreen === 'loading' && refreshFailed ? 'error' : derivedScreen;

  useEffect(() => {
    let active = true;
    void refreshKalshiStep().then((resolved) => {
      if (active) {
        setRefreshFailed(!resolved);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  // The "code sent" flag only matters on the email step, so clear it once the
  // flow moves past it.
  useEffect(() => {
    if (derivedScreen !== 'loading' && derivedScreen !== 'email') {
      clearKalshiEmailCodeSent();
    }
  }, [derivedScreen]);

  const exit = useCallback(() => navigation.goBack(), [navigation]);

  switch (screen) {
    case 'loading':
      return <KalshiStepLayout onBack={exit} loading />;
    case 'confirm':
      return (
        <MFAStep
          mfaSession={mfaSession}
          mfaCompleted={flow?.mfaCompleted === true}
          onBack={exit}
        />
      );
    case 'terms':
      return <TermsStep onBack={exit} />;
    case 'email':
      return <EmailLinkStep mfaSession={mfaSession} onBack={exit} />;
    case 'phone':
      return <PhoneLinkStep onBack={exit} />;
    case 'sumsub':
      return <SumSubStep onBack={exit} status={flow?.status} />;
    case 'waiting':
      return <WaitingStep onBack={exit} />;
    case 'rejected':
      return <KycRejectedV2 action="contactSupport" onAction={exit} />;
    case 'done':
      return <KycIdentityVerifiedV2 onExit={exit} onContinue={exit} />;
    case 'error':
      return <ErrorStep onBack={exit} />;
  }
};

export default KalshiOnboarding;
