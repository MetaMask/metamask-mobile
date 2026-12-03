import React, { useCallback, useEffect, useRef } from 'react';
import { Alert } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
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
import { useKalshiAction } from '../../hooks/useKalshiAction';
import { KALSHI_VENDOR } from '../../kalshiFlow';

interface SumSubStepProps {
  onBack: () => void;
  /** Called once the user submitted their documents to SumSub. */
  onSubmitted?: () => void;
}

/**
 * Opens SumSub as soon as the phone code is accepted.
 *
 * The fox stays underneath the SumSub experience. If SumSub cannot open, a
 * dialog offers another try or a way out. Closing SumSub early leaves the flow.
 */
const SumSubStep = ({ onBack, onSubmitted }: SumSubStepProps) => {
  const tw = useTailwind();
  const { run } = useKalshiAction();
  /** The SDK starts once per visit. Try again calls the launcher directly. */
  const startedRef = useRef(false);
  const launchRef = useRef<() => void>(() => undefined);

  const launchSumSub = useCallback(() => {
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
            onPress: () => launchRef.current(),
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
        onBack();
        return;
      }
      if (outcome === 'failed') {
        openRetryDialog();
        throw new Error(strings('kyc.sumsub_kyc.error_description'));
      }
      onSubmitted?.();
    });
  }, [onBack, onSubmitted, run]);

  launchRef.current = launchSumSub;

  useEffect(() => {
    if (startedRef.current) {
      return;
    }
    startedRef.current = true;
    launchSumSub();
  }, [launchSumSub]);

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
};

export default SumSubStep;
