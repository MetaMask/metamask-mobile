import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { KycStepStatus } from '@metamask/kyc-controller';
import {
  Box,
  BoxAlignItems,
  BoxJustifyContent,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { getMfaErrorCode } from '@metamask/profile-sync-controller/sdk';
import I18n, { strings } from '../../../../../../../locales/i18n';
import Engine from '../../../../../../core/Engine';
import VbaFoxLoader from '../../../../Ramp/Views/VirtualBankAccount/VbaFoxLoader';
import { toSumSubLocale } from '../../../utils/toSumSubLocale';
import { KalshiOnboardingTestIds } from '../../KalshiOnboarding.testIds';
import KalshiStatusScreen from '../../components/KalshiStatusScreen';
import { useKalshiAction } from '../../hooks/useKalshiAction';
import { KALSHI_VENDOR, refreshKalshiStep } from '../../kalshiFlow';
import { getKalshiRetryScreenContent } from '../../kalshiStatusScreenContent';

interface SumSubStepProps {
  onBack: () => void;
  /**
   * SumSub took a submission. The controller has already saved the step that
   * follows, and the router decides what to show for it.
   */
  onSubmitted: () => void;
  /**
   * How kyc-api reports verification. `retry` shows the reason-specific retry
   * screen before SumSub opens. Any other value, or none, opens SumSub as soon
   * as the page mounts.
   */
  status?: KycStepStatus | null;
  /** Retry reasons reported by kyc-api when `status === 'retry'`. */
  reasons?: readonly string[] | null;
  /**
   * Opens SumSub at once on a `retry` too, without the retry screen. Closing
   * SumSub then leaves the flow, as it does for a first submission.
   */
  skipRetryScreen?: boolean;
}

/**
 * Opens SumSub as soon as the phone code is accepted.
 *
 * The fox stays underneath the SumSub experience. If SumSub cannot open, the
 * step is read again, since kyc-api may have moved the user past SumSub. If
 * it has not, a dialog offers another try or a way out. Closing SumSub early
 * leaves the flow. A submission goes back to the router through `onSubmitted`.
 *
 * When kyc-api asks for a retry (`retry`), nothing opens by itself. A screen
 * mapped from `reasons` explains what is needed and the user chooses to
 * continue. Closing SumSub from that screen returns to it. With
 * `skipRetryScreen` the screen is left out and SumSub opens as it does for a
 * first submission.
 */
const SumSubStep = ({
  onBack,
  onSubmitted,
  status,
  reasons,
  skipRetryScreen = false,
}: SumSubStepProps) => {
  const tw = useTailwind();
  const { run, busy } = useKalshiAction();
  const isRetry = status === 'retry';
  /** The SDK opens by itself once per visit. Continue and Try again do not count. */
  const [autoStarted, setAutoStarted] = useState(false);
  /**
   * The retry screen has been on screen this visit. Skipping it after that
   * would open SumSub without the user asking, so the skip no longer applies.
   */
  const [retryScreenShown, setRetryScreenShown] = useState(false);
  const skipsRetryScreen = skipRetryScreen && !retryScreenShown;
  const waitsForUser = isRetry && !skipsRetryScreen;
  const launchRef = useRef<(returnToPage: boolean) => void>(() => undefined);

  const launchSumSub = useCallback(
    (returnToPage: boolean) => {
      const openRetryDialog = () => {
        Alert.alert(
          strings('kyc.sumsub_kyc.error_title'),
          strings('kyc.sumsub_kyc.error_description'),
          [
            {
              text: strings('navigation.cancel'),
              style: 'cancel',
              onPress: onBack,
            },
            {
              text: strings('kyc.sumsub_kyc.retry'),
              onPress: () => launchRef.current(returnToPage),
            },
          ],
        );
      };

      run(async () => {
        const outcome =
          await Engine.context.VendorOnboardingController.launchProviderFlow({
            vendor: KALSHI_VENDOR,
            locale: toSumSubLocale(I18n.locale),
          }).catch((error: unknown) => {
            if (getMfaErrorCode(error) === 'flow_cancelled') {
              throw error;
            }
            openRetryDialog();
            throw error;
          });

        if (outcome === 'abandoned') {
          if (!returnToPage) {
            onBack();
          }
          return;
        }
        if (outcome === 'failed') {
          // kyc-api refuses a journey for a session already past SumSub
          // (`session_already_finalized`), and the controller reports that as
          // `failed` without the code. A step that moved on routes away.
          const step = await refreshKalshiStep();
          if (step && step.id !== 'sumsub') {
            return;
          }
          openRetryDialog();
          throw new Error(strings('kyc.sumsub_kyc.error_description'));
        }
        onSubmitted();
      });
    },
    [onBack, onSubmitted, run],
  );

  launchRef.current = launchSumSub;

  useEffect(() => {
    if (busy || autoStarted) {
      return;
    }
    if (waitsForUser) {
      setRetryScreenShown(true);
      return;
    }
    setAutoStarted(true);
    launchSumSub(false);
  }, [autoStarted, busy, launchSumSub, waitsForUser]);

  const handleContinue = useCallback(() => {
    launchSumSub(true);
  }, [launchSumSub]);

  if (!isRetry || busy || skipsRetryScreen) {
    return (
      <SafeAreaView
        edges={['right', 'bottom', 'left']}
        style={tw.style('flex-1 bg-default')}
        testID={KalshiOnboardingTestIds.CONTAINER}
      >
        <Box
          className="flex-1"
          alignItems={BoxAlignItems.Center}
          justifyContent={BoxJustifyContent.Center}
        >
          <VbaFoxLoader testID={KalshiOnboardingTestIds.LOADER} />
        </Box>
      </SafeAreaView>
    );
  }

  return (
    <KalshiStatusScreen
      content={getKalshiRetryScreenContent(reasons)}
      onPrimary={handleContinue}
      onSecondary={onBack}
      onBack={onBack}
    />
  );
};

export default SumSubStep;
