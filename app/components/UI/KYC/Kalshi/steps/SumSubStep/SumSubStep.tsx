import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Linking } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { KycStepStatus } from '@metamask/kyc-controller';
import {
  AvatarIcon,
  AvatarIconSeverity,
  AvatarIconSize,
  Box,
  BoxAlignItems,
  BoxJustifyContent,
  IconName,
  ListItem,
  ListItemVariant,
  Text,
  TextButton,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { getMfaErrorCode } from '@metamask/profile-sync-controller/sdk';
import I18n, { strings } from '../../../../../../../locales/i18n';
import Engine from '../../../../../../core/Engine';
import VbaFoxLoader from '../../../../Ramp/Views/VirtualBankAccount/VbaFoxLoader';
import { IDENTITY_VERIFICATION_LEARN_MORE_URL } from '../../../constants';
import { toSumSubLocale } from '../../../utils/toSumSubLocale';
import { KalshiOnboardingTestIds } from '../../KalshiOnboarding.testIds';
import KalshiStepLayout from '../../components/KalshiStepLayout';
import { useKalshiAction } from '../../hooks/useKalshiAction';
import { KALSHI_VENDOR } from '../../kalshiFlow';
import {
  getRecentKalshiSumSubSubmission,
  markKalshiSumSubSubmitted,
} from '../../kalshiSumSubSubmitted';
import WaitingStep from '../WaitingStep/WaitingStep';

/**
 * What SumSub still asks for is not known here, so the retry page names only
 * the first two checks and never changes with the missing piece.
 */
const RETRY_ROWS = [
  {
    id: 'photograph-id',
    icon: IconName.Card,
    title: 'kyc.verify_identity.step_photograph_id',
  },
  {
    id: 'take-selfie',
    icon: IconName.FaceId,
    title: 'kyc.verify_identity.step_take_selfie',
  },
] as const;

/**
 * kyc-api can still report the SumSub step for a while after a submission,
 * until the relay hears about it. Each read makes kyc-api read the relay, so
 * the pace slows down the way the controller's decision wait does: every 5
 * seconds for a minute, every 15 seconds for six more, then every 30 seconds.
 */
const SUBMITTED_QUICK_READS = 12;
const SUBMITTED_MIDDLE_READS = 24;
const SUBMITTED_QUICK_DELAY_MS = 5_000;
const SUBMITTED_MIDDLE_DELAY_MS = 15_000;
const SUBMITTED_SLOW_DELAY_MS = 30_000;

/**
 * After a resubmission from the retry page, kyc-api keeps reporting `retry`
 * until the relay moves off its `kyc` step. For this long a `retry` is taken
 * as that lag rather than a new request.
 */
const STALE_RETRY_MS = 60_000;

const nextSubmittedReadDelayMs = (reads: number): number => {
  if (reads < SUBMITTED_QUICK_READS) {
    return SUBMITTED_QUICK_DELAY_MS;
  }
  if (reads < SUBMITTED_QUICK_READS + SUBMITTED_MIDDLE_READS) {
    return SUBMITTED_MIDDLE_DELAY_MS;
  }
  return SUBMITTED_SLOW_DELAY_MS;
};

interface SumSubStepProps {
  onBack: () => void;
  /**
   * How kyc-api reports verification. `retry` shows a page before SumSub
   * opens. Any other value, or none, opens SumSub as soon as the page mounts.
   */
  status?: KycStepStatus | null;
}

/**
 * Opens SumSub as soon as the phone code is accepted.
 *
 * The fox stays underneath the SumSub experience. If SumSub cannot open, a
 * dialog offers another try or a way out. Closing SumSub early leaves the flow.
 *
 * When SumSub still wants something after a submission (`retry`), nothing
 * opens by itself. A page says so and the user chooses to continue. Closing
 * SumSub from that page returns to it.
 *
 * After a submission the pending page shows until kyc-api moves past SumSub,
 * and the step is read again meanwhile, because the controller only keeps
 * reading once the step is `decision`. That includes a resubmission from the
 * retry page, until kyc-api stops reporting `retry` or {@link STALE_RETRY_MS}
 * passes. A submission this app run is remembered for a while, so reopening
 * the flow in that time shows the pending page instead of opening SumSub.
 */
const SumSubStep = ({ onBack, status }: SumSubStepProps) => {
  const tw = useTailwind();
  const { run, busy } = useKalshiAction();
  const [recentSubmission] = useState(getRecentKalshiSumSubSubmission);
  const [submitted, setSubmitted] = useState(recentSubmission !== undefined);
  /** Until when a `retry` is taken as kyc-api lagging, in milliseconds. */
  const [staleRetryUntil, setStaleRetryUntil] = useState(() =>
    recentSubmission?.fromRetry
      ? recentSubmission.at + STALE_RETRY_MS
      : undefined,
  );
  const isRetry = status === 'retry';
  const staleRetry = staleRetryUntil !== undefined;
  const awaitingDecision = submitted && (!isRetry || staleRetry);
  /** The SDK opens by itself once per visit. Continue and Try again do not count. */
  const autoStartedRef = useRef(false);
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

      const fromRetry = isRetry;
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
          openRetryDialog();
          throw new Error(strings('kyc.sumsub_kyc.error_description'));
        }
        const now = Date.now();
        markKalshiSumSubSubmitted(fromRetry, now);
        setSubmitted(true);
        setStaleRetryUntil(fromRetry ? now + STALE_RETRY_MS : undefined);
      });
    },
    [isRetry, onBack, run],
  );

  launchRef.current = launchSumSub;

  useEffect(() => {
    if (!isRetry) {
      setStaleRetryUntil(undefined);
    }
  }, [isRetry]);

  useEffect(() => {
    if (staleRetryUntil === undefined) {
      return undefined;
    }
    const timer = setTimeout(
      () => setStaleRetryUntil(undefined),
      Math.max(0, staleRetryUntil - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [staleRetryUntil]);

  useEffect(() => {
    if (!awaitingDecision) {
      return undefined;
    }
    let reads = 0;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const schedule = () => {
      if (stopped) {
        return;
      }
      timer = setTimeout(() => {
        reads += 1;
        // Failures are not logged: during an outage every read would report
        // one. The saved step stays and the next read tries again.
        void Engine.context.VendorOnboardingController.refreshStep({
          vendor: KALSHI_VENDOR,
        })
          .catch(() => undefined)
          .finally(schedule);
      }, nextSubmittedReadDelayMs(reads));
    };
    schedule();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [awaitingDecision]);

  useEffect(() => {
    if (isRetry || busy || submitted || autoStartedRef.current) {
      return;
    }
    autoStartedRef.current = true;
    launchSumSub(false);
  }, [busy, isRetry, launchSumSub, submitted]);

  const handleContinue = useCallback(() => {
    launchSumSub(true);
  }, [launchSumSub]);

  const handleLearnMore = useCallback(() => {
    void Linking.openURL(IDENTITY_VERIFICATION_LEARN_MORE_URL);
  }, []);

  if (awaitingDecision && !busy) {
    return <WaitingStep onBack={onBack} />;
  }

  if (!isRetry || busy) {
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
    <KalshiStepLayout
      onBack={onBack}
      title={strings('kyc.kalshi_onboarding.sumsub_retry_title')}
      primary={{
        label: strings('kyc.kalshi_onboarding.continue'),
        onPress: handleContinue,
      }}
      secondary={{
        label: strings('kyc.kalshi_onboarding.not_now'),
        onPress: onBack,
      }}
    >
      <Text
        variant={TextVariant.BodyMd}
        color={TextColor.TextAlternative}
        className="mt-2"
      >
        {strings('kyc.kalshi_onboarding.sumsub_retry_body')}{' '}
        <TextButton
          variant={TextVariant.BodyMd}
          onPress={handleLearnMore}
          testID={KalshiOnboardingTestIds.LEARN_MORE}
        >
          {strings('kyc.verify_identity.learn_more')}
        </TextButton>
      </Text>
      <Box className="mt-4">
        {RETRY_ROWS.map((row) => (
          <ListItem
            key={row.id}
            variant={ListItemVariant.OneLine}
            avatar={
              <AvatarIcon
                iconName={row.icon}
                severity={AvatarIconSeverity.Neutral}
                size={AvatarIconSize.Lg}
              />
            }
            title={strings(row.title)}
          />
        ))}
      </Box>
    </KalshiStepLayout>
  );
};

export default SumSubStep;
