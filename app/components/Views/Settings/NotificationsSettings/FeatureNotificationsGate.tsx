import { useCallback, useEffect, useRef, useState } from 'react';
import { useIsFocused, useNavigation } from '@react-navigation/native';
import type { AppStackNavigationProp } from '../../../../core/NavigationService/types';
import Routes from '../../../../constants/navigation/Routes';
import { useFeatureNotificationsStatus } from './hooks/useFeatureNotificationsStatus';
import type { FeatureNotificationsGateFeature } from './featureNotificationsGateConfig';
import {
  beginFeatureNotificationsGateSheetOpen,
  isFeatureNotificationsGateSheetPresented,
  subscribeFeatureNotificationsGateSheetOpenEnded,
  subscribeFeatureNotificationsGateSheetOpened,
} from './featureNotificationsGateSheetSignal';
import { promptOsPushPermissionIfNeeded } from './promptOsPushPermission';

interface FeatureNotificationsGateStatus {
  isFeatureBlocked: boolean;
  isPushEnabled: boolean;
  /**
   * An unsettled preferences read is indistinguishable from "every channel is
   * off", so nothing may act until the query has an answer.
   */
  isPreferencesReady: boolean;
}

/**
 * Presents the FeatureNotificationsGateSheet route while the gate is blocked,
 * and dismisses the host screen if the sheet is closed without satisfying
 * the gate.
 *
 * The sheet lives on the root modal stack and cannot be observed directly;
 * focus is the signal instead. Presenting the sheet takes focus away from
 * the host screen, and closing it gives focus back. So whenever the host
 * screen is focused while the gate is blocked, only two things can be true:
 *
 * - No sheet was presented yet → present it.
 * - A sheet was presented → it just closed, still blocked → dismiss.
 */
function useGateSheetPresentation({
  feature,
  autoDismiss,
  onDismiss,
  status,
}: {
  feature: FeatureNotificationsGateFeature;
  autoDismiss?: boolean;
  onDismiss?: () => void;
  status: FeatureNotificationsGateStatus;
}) {
  const navigation = useNavigation<AppStackNavigationProp>();
  const isFocused = useIsFocused();
  const { isFeatureBlocked, isPreferencesReady } = status;

  const handleDismiss = useCallback(() => {
    if (onDismiss) {
      onDismiss();
      return;
    }
    navigation.goBack();
  }, [onDismiss, navigation]);

  const wasSheetPresentedRef = useRef(false);

  useEffect(() => {
    if (!isPreferencesReady || !isFeatureBlocked || !isFocused) {
      return;
    }

    if (wasSheetPresentedRef.current) {
      handleDismiss();
      return;
    }

    wasSheetPresentedRef.current = true;
    beginFeatureNotificationsGateSheetOpen();
    navigation.navigate(Routes.MODAL.ROOT_MODAL_FLOW, {
      screen: Routes.SHEET.FEATURE_NOTIFICATIONS_GATE,
      params: { feature, autoDismiss },
    });
  }, [
    isPreferencesReady,
    isFocused,
    isFeatureBlocked,
    handleDismiss,
    navigation,
    feature,
    autoDismiss,
  ]);
}

/**
 * Prompts for the OS push permission whenever the feature push channel is on
 * but the OS permission is missing. Independent of the gate sheet: master and
 * push already on means the sheet never opens, but the user still needs the OS
 * permission to actually get notified.
 *
 * Prompts once per push-channel activation: turning push off arms the prompt
 * again for the next time it turns on.
 */
function useOsPushPermissionPrompt({
  isPushEnabled,
  isPreferencesReady,
}: FeatureNotificationsGateStatus) {
  const isFocused = useIsFocused();
  const hasPromptedRef = useRef(false);
  const isMountedRef = useRef(true);
  const [sheetSession, setSheetSession] = useState(0);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  useEffect(
    () =>
      subscribeFeatureNotificationsGateSheetOpenEnded(() => {
        setSheetSession((session) => session + 1);
      }),
    [],
  );

  useEffect(() => {
    if (!isPushEnabled) {
      hasPromptedRef.current = false;
      return undefined;
    }

    if (!isPreferencesReady || hasPromptedRef.current) {
      return undefined;
    }

    let cancelled = false;
    const prompt = () => {
      if (cancelled || !isMountedRef.current || hasPromptedRef.current) {
        return;
      }
      hasPromptedRef.current = true;
      void promptOsPushPermissionIfNeeded();
    };

    // The presentation effect runs first. While its sheet is opening, the
    // prompt waits for that generation's finished open. After the sheet is
    // cancelled or dismissed, a focused host with no sheet prompts on the
    // next microtask so unmount can still cancel it.
    if (isFeatureNotificationsGateSheetPresented()) {
      const unsubscribe = subscribeFeatureNotificationsGateSheetOpened(() => {
        if (cancelled) {
          return;
        }
        prompt();
      });
      return () => {
        cancelled = true;
        unsubscribe();
      };
    }

    if (!isFocused) {
      return undefined;
    }

    queueMicrotask(() => {
      prompt();
    });

    return () => {
      cancelled = true;
    };
  }, [isFocused, isPreferencesReady, isPushEnabled, sheetSession]);
}

export interface FeatureNotificationsGateProps {
  feature: FeatureNotificationsGateFeature;
  /**
   * Called when user dismisses the sheet without satisfying the gate condition.
   * Defaults to `navigation.goBack()`.
   */
  onDismiss?: () => void;
  /**
   * When true, closes the sheet once the gate condition is satisfied.
   * Defaults to `true`.
   */
  autoDismiss?: boolean;
}

/**
 * Renders nothing; when the feature's notifications are not fully enabled it
 * presents the FeatureNotificationsGateSheet route over the current screen,
 * and calls `onDismiss` (default: `navigation.goBack()`) if the user closes
 * the sheet without satisfying the gate.
 *
 * Mount this only on a screen that intends to stay. A screen that
 * may still redirect on its own (e.g. replace itself after a fetch) must not
 * mount the gate until that decision is made — a sheet presented by a screen
 * that then disappears is orphaned, and the replacing screen's gate will
 * re-present it once instead of dismissing on give-up.
 */
export const FeatureNotificationsGate = ({
  feature,
  onDismiss,
  autoDismiss,
}: FeatureNotificationsGateProps) => {
  const {
    isMasterEnabled,
    isPushEnabled,
    isInAppEnabled,
    hasNotificationPreferences,
    isPreferencesLoading,
  } = useFeatureNotificationsStatus(feature);

  const status: FeatureNotificationsGateStatus = {
    isFeatureBlocked: !isMasterEnabled || (!isPushEnabled && !isInAppEnabled),
    isPushEnabled,
    isPreferencesReady: hasNotificationPreferences && !isPreferencesLoading,
  };

  useGateSheetPresentation({
    feature,
    autoDismiss,
    onDismiss,
    status,
  });
  useOsPushPermissionPrompt(status);

  return null;
};
