import React, { useCallback, useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import {
  useNavigation,
  useRoute,
  type RouteProp,
} from '@react-navigation/native';
import KycIdentityVerifiedV2 from '../Views/Status/IdentityVerifiedV2';
import KalshiStatusScreen from './components/KalshiStatusScreen';
import KalshiStepLayout from './components/KalshiStepLayout';
import { createKalshiMfaSession } from './hooks/useKalshiMfa';
import { refreshKalshiStep, selectKalshiFlow } from './kalshiFlow';
import { clearKalshiEmailCodeSent } from './kalshiEmailCodeSent';
import { getKalshiRejectedScreenContent } from './kalshiStatusScreenContent';
import { planKalshiRetry } from './kalshiRetryPlan';
import { deriveKalshiScreen } from './kalshiScreen';
import { getStepMetadata } from '../utils/stepMetadata';
import EmailLinkStep from './steps/EmailLinkStep/EmailLinkStep';
import MFAStep from './steps/MFAStep/MFAStep';
import ErrorStep from './steps/ErrorStep/ErrorStep';
import PhoneLinkStep from './steps/PhoneLinkStep/PhoneLinkStep';
import SumSubStep from './steps/SumSubStep/SumSubStep';
import TermsStep from './steps/TermsStep/TermsStep';
import VendorMfaStep from './steps/VendorMfaStep/VendorMfaStep';
import WaitingStep from './steps/WaitingStep/WaitingStep';

interface KalshiOnboardingParams {
  /**
   * The banner already said what to redo, so go straight to SumSub on a
   * SumSub retry. Ignored when the retry needs more than one thing.
   */
  skipRetryScreen?: boolean;
}

/**
 * Kalshi onboarding through `VendorOnboardingController`. Shows the page for
 * whatever step kyc-api says the user is on, so it resumes wherever they left
 * off, on any device. Each page runs its own actions.
 */
const KalshiOnboarding = () => {
  const navigation = useNavigation();
  const { params } =
    useRoute<
      RouteProp<Record<string, KalshiOnboardingParams | undefined>, string>
    >();
  const flow = useSelector(selectKalshiFlow);
  const [mfaSession] = useState(createKalshiMfaSession);
  const [stepReadFailed, setStepReadFailed] = useState(false);
  // kyc-api has no step before the vendor MFA code to go back to, so Back on
  // it shows the email step here until the user checks an email code again.
  const [emailReopened, setEmailReopened] = useState(false);
  const step = flow?.step;
  const stepScreen = deriveKalshiScreen(
    step,
    flow?.status ?? 'none',
    stepReadFailed,
  );
  const screen =
    stepScreen === 'vendorMfa' && emailReopened ? 'email' : stepScreen;
  const skipRetryScreen =
    params?.skipRetryScreen === true &&
    planKalshiRetry(flow?.reasons).screen !== 'list';

  // The banner spoke to the retry the user came in for. Anything SumSub still
  // wants after a submission is news, so it gets the retry screen.
  const handleSumSubSubmitted = useCallback(() => {
    navigation.setParams({ skipRetryScreen: undefined });
  }, [navigation]);

  const retryStepRead = useCallback(async () => {
    const nextStep = await refreshKalshiStep();
    setStepReadFailed(nextStep === undefined);
  }, []);

  useEffect(() => {
    let cancelled = false;
    void refreshKalshiStep().then((nextStep) => {
      if (!cancelled) {
        setStepReadFailed(nextStep === undefined);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // The "code sent" flag only matters on the email step, so clear it once the
  // flow moves past it.
  useEffect(() => {
    if (screen !== 'loading' && screen !== 'email') {
      clearKalshiEmailCodeSent();
    }
  }, [screen]);

  const exit = useCallback(() => navigation.goBack(), [navigation]);
  const backToEmail = useCallback(() => setEmailReopened(true), []);

  // System back (Android hardware back, iOS swipe) would otherwise leave the
  // flow from the vendor MFA page without reaching its Back button.
  useEffect(() => {
    if (screen !== 'vendorMfa') {
      return undefined;
    }
    return navigation.addListener('beforeRemove', (event) => {
      const { type } = event.data.action;
      if (type !== 'GO_BACK' && type !== 'POP') {
        return;
      }
      event.preventDefault();
      backToEmail();
    });
  }, [navigation, screen, backToEmail]);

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
      return (
        <EmailLinkStep
          mfaSession={mfaSession}
          onBack={exit}
          onVerified={() => setEmailReopened(false)}
          reopened={emailReopened}
        />
      );
    case 'vendorMfa':
      return (
        <VendorMfaStep
          onBack={backToEmail}
          metadata={getStepMetadata(step, 'kalshi_mfa_challenge')}
        />
      );
    case 'phone':
      return <PhoneLinkStep onBack={exit} />;
    case 'sumsub':
      return (
        <SumSubStep
          onBack={exit}
          onSubmitted={handleSumSubSubmitted}
          status={flow?.status}
          reasons={flow?.reasons}
          skipRetryScreen={skipRetryScreen}
        />
      );
    case 'waiting':
      return <WaitingStep onBack={exit} />;
    case 'rejected':
      return (
        <KalshiStatusScreen
          content={getKalshiRejectedScreenContent()}
          onPrimary={exit}
          onBack={exit}
        />
      );
    case 'done':
      return <KycIdentityVerifiedV2 onExit={exit} onContinue={exit} />;
    case 'error':
      return <ErrorStep onBack={exit} onRetry={retryStepRead} />;
  }
};

export default KalshiOnboarding;
