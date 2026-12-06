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
  /** The retry page's Try again, which reopens SumSub over the page. */
  const [retryingSumSub, setRetryingSumSub] = useState(false);
  const screen = deriveKalshiScreen(flow?.step, flow?.status ?? 'none');

  useEffect(() => {
    void refreshKalshiStep();
  }, []);

  // The "code sent" flag only matters on the email step, so clear it once the
  // flow moves past it.
  useEffect(() => {
    // kyc-api can move the step while the retry overlay is open. Clear the flag
    // then, so a later return to the retry page starts on that page again.
    if (screen !== 'retry') {
      setRetryingSumSub(false);
    }
    // The "code sent" flag only matters on the email step, so clear it once the
    // flow moves past it.
    if (screen !== 'loading' && screen !== 'email') {
      clearKalshiEmailCodeSent();
    }
  }, [screen]);

  const exit = useCallback(() => navigation.goBack(), [navigation]);
  const startSumSubRetry = useCallback(() => setRetryingSumSub(true), []);
  const endSumSubRetry = useCallback(() => setRetryingSumSub(false), []);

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
    case 'retry':
      // Closing SumSub, or a launch the user gives up on, returns to the retry
      // page. A submission ends the retry too, and kyc-api's next answer picks
      // the page.
      return retryingSumSub ? (
        <SumSubStep onBack={endSumSubRetry} onSubmitted={endSumSubRetry} />
      ) : (
        <KycRejectedV2 action="retry" onAction={startSumSubRetry} />
      );
    case 'done':
      return <KycIdentityVerifiedV2 onExit={exit} onContinue={exit} />;
    case 'error':
      return <ErrorStep onBack={exit} />;
  }
};

export default KalshiOnboarding;
