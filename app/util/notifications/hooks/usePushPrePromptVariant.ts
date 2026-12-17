import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSelector } from 'react-redux';
import {
  getIsNotificationEnabledByDefaultFeatureFlag,
  selectIsMetamaskNotificationsEnabled,
  selectIsMetamaskNotificationsFeatureSeen,
} from '../../../selectors/notifications';
import {
  selectCompletedOnboarding,
  selectPendingSocialLoginMarketingConsentBackfill,
} from '../../../selectors/onboarding';
import { selectDataCollectionForMarketingEnabled } from '../../../selectors/engagement';
import { selectBasicFunctionalityEnabled } from '../../../selectors/settings';
import {
  selectIsReferralLinkPending,
  selectPendingMoneyReferralCode,
} from '../../../reducers/rewardsMoney/selectors';
import Logger from '../../Logger';
import {
  hasPushPrePromptBeenAnswered,
  setPushPrePromptAnswered,
} from '../constants/notification-storage-keys';
import { isNotificationsFeatureEnabled } from '../constants';
import { resolveNativePushPermissionStatus } from '../utils/push-notification-status';
import { useIsHomeUnobstructed } from './useIsHomeUnobstructed';

export type PushPrePromptVariant =
  | 'push_permission'
  | 'marketing_consent'
  | null;

interface PushPrePromptResolutionState {
  isResolving: boolean;
  key: string;
  nativeOsPermissionEnabled: boolean | null;
  shouldAutoEnableNotifications: boolean;
  variant: PushPrePromptVariant;
}

interface PushPrePromptEligibility {
  canShowPrePrompt: boolean;
  hasPrePromptBeenAnswered: boolean;
  hasMarketingConsent: boolean;
  isMarketingConsentResolutionPending: boolean;
  pendingSocialLoginMarketingConsentBackfill: string | null;
}

const getResolutionKey = ({
  canShowPrePrompt,
  hasPrePromptBeenAnswered,
  hasMarketingConsent,
  isMarketingConsentResolutionPending,
  pendingSocialLoginMarketingConsentBackfill,
}: PushPrePromptEligibility) =>
  [
    `canShowPrePrompt:${canShowPrePrompt}`,
    `hasPrePromptBeenAnswered:${hasPrePromptBeenAnswered}`,
    `hasMarketingConsent:${hasMarketingConsent}`,
    `isMarketingConsentResolutionPending:${isMarketingConsentResolutionPending}`,
    `pendingSocialLoginMarketingConsentBackfill:${
      pendingSocialLoginMarketingConsentBackfill ?? 'null'
    }`,
  ].join('|');

const getResolvingState = (key: string): PushPrePromptResolutionState => ({
  isResolving: true,
  key,
  nativeOsPermissionEnabled: null,
  shouldAutoEnableNotifications: false,
  variant: null,
});

interface PushPrePromptResolutionResult {
  nativeOsPermissionEnabled: boolean | null;
  shouldAutoEnableNotifications: boolean;
  variant: PushPrePromptVariant;
}

const resolvePrePromptVariant = async (
  eligibility: PushPrePromptEligibility,
): Promise<PushPrePromptResolutionResult> => {
  if (eligibility.hasPrePromptBeenAnswered) {
    return {
      nativeOsPermissionEnabled: null,
      shouldAutoEnableNotifications: false,
      variant: null,
    };
  }

  // The prompt is ineligible, so there is nothing to show.
  if (!eligibility.canShowPrePrompt) {
    return {
      nativeOsPermissionEnabled: null,
      shouldAutoEnableNotifications: false,
      variant: null,
    };
  }

  const { nativeOsPermissionEnabled } =
    await resolveNativePushPermissionStatus();

  if (!nativeOsPermissionEnabled) {
    return {
      nativeOsPermissionEnabled,
      shouldAutoEnableNotifications: false,
      variant: 'push_permission',
    };
  }

  if (
    eligibility.isMarketingConsentResolutionPending ||
    eligibility.pendingSocialLoginMarketingConsentBackfill
  ) {
    return {
      nativeOsPermissionEnabled,
      shouldAutoEnableNotifications: false,
      variant: null,
    };
  }

  if (eligibility.hasMarketingConsent) {
    return {
      nativeOsPermissionEnabled,
      shouldAutoEnableNotifications: true,
      variant: null,
    };
  }

  return {
    nativeOsPermissionEnabled,
    shouldAutoEnableNotifications: false,
    variant: 'marketing_consent',
  };
};

/**
 * Resolves whether the startup notification pre-prompt should be shown.
 *
 * The pre-prompt presenter uses this hook to decide between the push permission
 * prompt, the marketing consent prompt, or no prompt. The hook keeps the UI in
 * a resolving state while it checks local response storage and native
 * push permission, then exposes helpers for recording an answer and
 * hiding it after the user dismisses or completes the flow.
 *
 * Eligibility is shared by both prompts. Once eligible, native OS push
 * permission decides whether to show the push-permission prompt; otherwise,
 * Redux marketing consent decides whether to show the marketing-consent prompt.
 */
export function usePushPrePromptVariant(): {
  isResolving: boolean;
  isHomeUnobstructed: boolean;
  nativeOsPermissionEnabled: boolean | null;
  shouldAutoEnableNotifications: boolean;
  variant: PushPrePromptVariant;
  markAnswered: () => Promise<void>;
  dismiss: () => void;
} {
  // Two independent gates:
  // - `isNotificationsFeatureAvailable` gates the notifications feature itself
  //   (build flag + `assetsNotificationsEnabled` remote flag).
  // - `isNotificationsByDefaultFlagOn` gates this post-onboarding nudge
  //   (`assetsEnableNotificationsByDefault` remote flag).
  const isNotificationsFeatureAvailable = isNotificationsFeatureEnabled();
  const isNotificationsByDefaultFlagOn = useSelector(
    getIsNotificationEnabledByDefaultFeatureFlag,
  );
  // v29 sets featureSeen on activation and retains it when master is disabled.
  // A previous opt-out must not look like a fresh wallet on the next launch.
  const previouslyEnabled = useSelector(
    selectIsMetamaskNotificationsFeatureSeen,
  );
  const masterEnabled = useSelector(selectIsMetamaskNotificationsEnabled);
  const completedOnboarding = useSelector(selectCompletedOnboarding);
  const isBasicFunctionalityEnabled = Boolean(
    useSelector(selectBasicFunctionalityEnabled),
  );
  const hasMarketingConsent = useSelector(
    selectDataCollectionForMarketingEnabled,
  );
  const pendingSocialLoginMarketingConsentBackfill = useSelector(
    selectPendingSocialLoginMarketingConsentBackfill,
  );
  // A referral link's destination and invite go first; the pre-prompt
  // resolves again once the link is handled and its code answered or dropped.
  const isReferralLinkPending = useSelector(selectIsReferralLinkPending);
  const hasPendingMoneyReferralCode = Boolean(
    useSelector(selectPendingMoneyReferralCode),
  );

  // The pre-prompt waits until home is unobstructed, so it never opens over the
  // trade tray, a screen the user pushed, or anything else presented on top.
  const isHomeUnobstructed = useIsHomeUnobstructed();

  const [startupMarketingConsent, setStartupMarketingConsent] = useState<
    boolean | null
  >(() =>
    pendingSocialLoginMarketingConsentBackfill ? null : hasMarketingConsent,
  );

  useEffect(() => {
    if (
      startupMarketingConsent !== null ||
      pendingSocialLoginMarketingConsentBackfill
    ) {
      return;
    }

    setStartupMarketingConsent(hasMarketingConsent);
  }, [
    hasMarketingConsent,
    pendingSocialLoginMarketingConsentBackfill,
    startupMarketingConsent,
  ]);

  const isMarketingConsentResolutionPending = startupMarketingConsent === null;
  const startupHasMarketingConsent = startupMarketingConsent === true;

  const canShowPrePrompt =
    Boolean(completedOnboarding) &&
    isNotificationsFeatureAvailable &&
    isNotificationsByDefaultFlagOn &&
    !(previouslyEnabled && !masterEnabled) &&
    isBasicFunctionalityEnabled &&
    !isReferralLinkPending &&
    !hasPendingMoneyReferralCode &&
    isHomeUnobstructed;

  // Storage resets should affect the next app session/remount, not reopen the
  // pre-prompt while this root is already mounted.
  const [hasPrePromptBeenAnswered, setHasPrePromptBeenAnswered] = useState(
    hasPushPrePromptBeenAnswered,
  );

  const eligibility = useMemo<PushPrePromptEligibility>(
    () => ({
      canShowPrePrompt,
      hasPrePromptBeenAnswered,
      hasMarketingConsent: startupHasMarketingConsent,
      isMarketingConsentResolutionPending,
      pendingSocialLoginMarketingConsentBackfill,
    }),
    [
      canShowPrePrompt,
      hasPrePromptBeenAnswered,
      isMarketingConsentResolutionPending,
      startupHasMarketingConsent,
      pendingSocialLoginMarketingConsentBackfill,
    ],
  );

  // Fingerprint the eligibility inputs used for this resolution. Native
  // permission checks are async, so this lets us ignore stale results from an
  // older onboarding, push, or marketing-consent state.
  const resolutionKey = useMemo(
    () => getResolutionKey(eligibility),
    [eligibility],
  );
  const [resolutionState, setResolutionState] =
    useState<PushPrePromptResolutionState>({
      isResolving: true,
      key: resolutionKey,
      nativeOsPermissionEnabled: null,
      shouldAutoEnableNotifications: false,
      variant: null,
    });

  useEffect(() => {
    let cancelled = false;

    // When eligibility inputs change, hold the pre-prompt in a resolving state
    // until storage/native permission checks finish.
    setResolutionState((currentState) =>
      currentState.key === resolutionKey &&
      currentState.isResolving &&
      currentState.variant === null
        ? currentState
        : getResolvingState(resolutionKey),
    );

    const applyResolvedVariant = (result: PushPrePromptResolutionResult) => {
      if (!cancelled) {
        setResolutionState({
          isResolving: false,
          key: resolutionKey,
          nativeOsPermissionEnabled: result.nativeOsPermissionEnabled,
          shouldAutoEnableNotifications: result.shouldAutoEnableNotifications,
          variant: result.variant,
        });
      }
    };

    resolvePrePromptVariant(eligibility)
      .then(applyResolvedVariant)
      .catch((error) => {
        Logger.error(
          error instanceof Error ? error : new Error(String(error)),
          'Failed to resolve push pre-prompt variant',
        );
        applyResolvedVariant({
          nativeOsPermissionEnabled: null,
          shouldAutoEnableNotifications: false,
          variant: null,
        });
      });

    return () => {
      cancelled = true;
    };
  }, [eligibility, resolutionKey]);

  const markAnswered = useCallback(async () => {
    setHasPrePromptBeenAnswered(true);
    await setPushPrePromptAnswered();
  }, []);

  const dismiss = useCallback(() => {
    setResolutionState((currentState) =>
      currentState.key === resolutionKey
        ? {
            ...currentState,
            isResolving: false,
            nativeOsPermissionEnabled: null,
            shouldAutoEnableNotifications: false,
            variant: null,
          }
        : currentState,
    );
  }, [resolutionKey]);

  const isCurrentResolution = resolutionState.key === resolutionKey;

  return {
    dismiss,
    isResolving: isCurrentResolution ? resolutionState.isResolving : true,
    isHomeUnobstructed,
    markAnswered,
    nativeOsPermissionEnabled: isCurrentResolution
      ? resolutionState.nativeOsPermissionEnabled
      : null,
    shouldAutoEnableNotifications: isCurrentResolution
      ? resolutionState.shouldAutoEnableNotifications
      : false,
    variant: isCurrentResolution ? resolutionState.variant : null,
  };
}
