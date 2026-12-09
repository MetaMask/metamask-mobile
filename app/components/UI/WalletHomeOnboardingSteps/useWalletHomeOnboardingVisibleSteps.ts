import { useMemo } from 'react';
import { useSelector } from 'react-redux';
import { selectPushNotificationOsPromptRequested } from '../../../selectors/onboarding';
import { selectIsMetamaskNotificationsEnabled } from '../../../selectors/notifications';
import {
  walletHomeOnboardingVisibleSteps,
  type WalletHomeOnboardingVisibleStep,
} from './walletHomeOnboardingStepsModel';

export interface WalletHomeOnboardingVisibleStepsResult {
  /** Ordered steps to show; `notifications` is omitted once OS prompt was requested or notifications are enabled. */
  steps: WalletHomeOnboardingVisibleStep[];
  includeNotificationsStep: boolean;
}

/**
 * Resolves the checklist steps for the current user.
 *
 * The notifications step only belongs in the checklist when neither the OS push
 * permission prompt has been requested nor MetaMask notifications are enabled
 * (covers Android < 13 where no OS prompt runs when enabling from Settings).
 *
 * @see https://consensyssoftware.atlassian.net/browse/TMCU-924
 */
export function useWalletHomeOnboardingVisibleSteps(): WalletHomeOnboardingVisibleStepsResult {
  const pushNotificationOsPromptRequested = useSelector(
    selectPushNotificationOsPromptRequested,
  );
  const isMetamaskNotificationsEnabled = useSelector(
    selectIsMetamaskNotificationsEnabled,
  );
  const includeNotificationsStep =
    !pushNotificationOsPromptRequested && !isMetamaskNotificationsEnabled;

  const steps = useMemo(
    () => walletHomeOnboardingVisibleSteps({ includeNotificationsStep }),
    [includeNotificationsStep],
  );

  return { includeNotificationsStep, steps };
}
