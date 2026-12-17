import { useEffect, useRef } from 'react';
import { hasPushPrePromptBeenAnswered } from '../../../../util/notifications/constants/notification-storage-keys';
import { useSelector } from 'react-redux';
import { usePushPrePromptVariant } from '../../../../util/notifications/hooks/usePushPrePromptVariant';
import { useEnableNotifications } from '../../../../util/notifications/hooks/useNotifications';
import {
  selectPushNotificationOsPromptRequested,
  selectShouldShowWalletHomeOnboardingSteps,
} from '../../../../selectors/onboarding';
import { canShowOsPushPermissionDialog } from '../../../../util/notifications/utils/promptOsPushPermission';

/**
 * Rendered when the `prePushPromptEnabled` flag is OFF. Suppresses the soft pre-prompt
 * sheets but preserves the normal behavior: an eligible new user is still asked for native
 * OS push permission via the canonical notifications enable path. Renders nothing.
 *
 * `usePushPrePromptVariant` is reused for eligibility resolution. `markAnswered` is NOT
 * called here, so the soft prompt remains available if the flag is later enabled.
 *
 * Held off while the wallet home onboarding checklist is active, which owns the notifications
 * ask in its own step. Without it this auto-request would ask for OS push behind the
 * checklist and drop its notifications step.
 */
const PushNotificationPermissionFallback = () => {
  const { variant, shouldAutoEnableNotifications } = usePushPrePromptVariant();
  const { enableNotifications, data: masterEnabled } = useEnableNotifications({
    pushPromptMode: 'dialog-only',
  });
  const hasRequestedOsPrompt = useSelector(
    selectPushNotificationOsPromptRequested,
  );
  const isWalletHomeOnboardingChecklistActive = useSelector(
    selectShouldShowWalletHomeOnboardingSteps,
  );
  const handledRef = useRef(false);

  useEffect(() => {
    if (
      (variant !== 'push_permission' && !shouldAutoEnableNotifications) ||
      masterEnabled ||
      hasPushPrePromptBeenAnswered() ||
      isWalletHomeOnboardingChecklistActive ||
      handledRef.current
    ) {
      return;
    }
    // The visible pre-prompt can offer Settings after a previous denial.
    // This passive fallback cannot: without a dialog there is no user action.
    let cancelled = false;
    const run = async () => {
      if (
        !shouldAutoEnableNotifications &&
        !(await canShowOsPushPermissionDialog(hasRequestedOsPrompt))
      ) {
        return;
      }
      if (!cancelled && !hasPushPrePromptBeenAnswered()) {
        handledRef.current = true;
        await enableNotifications();
      }
    };
    void run().catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [
    variant,
    shouldAutoEnableNotifications,
    masterEnabled,
    hasRequestedOsPrompt,
    enableNotifications,
    isWalletHomeOnboardingChecklistActive,
  ]);

  return null;
};

export default PushNotificationPermissionFallback;
