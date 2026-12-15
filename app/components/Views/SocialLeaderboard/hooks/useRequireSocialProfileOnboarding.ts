import { useCallback } from 'react';
import { useNavigation } from '@react-navigation/native';
import { useSelector } from 'react-redux';
import ReduxService from '../../../../core/redux/ReduxService';
import type { AppNavigationProp } from '../../../../core/NavigationService/types';
import { selectProfileControllerLinkedEvmAddress } from '../../../../selectors/profileController';
import {
  SocialEvent,
  type SocialBlockedHandler,
  type SocialGate,
} from '../analytics/socialEvents';
import { isSocialProfileOnboardingRequired } from '../navigation/resolveSocialPostComposerWallet';
import { navigateToSocialOnboarding } from '../ProfileOnboarding/navigateToSocialOnboarding';
import { setPendingSocialEntry } from '../terms/socialTermsAcceptance';

export interface UseRequireSocialProfileOnboardingOptions {
  /**
   * Runs the onboarding navigation. A bottom sheet passes one that closes the
   * sheet first, so onboarding opens full screen instead of inside the sheet.
   * Defaults to navigating immediately.
   */
  runNavigation?: (navigate: () => void) => void;
  /**
   * Reports `action_blocked` when the gate redirects a tap. Build it with
   * `useTrackSocialActionBlocked` for the surface that owns the tap. Omit it
   * on a surface that has no Social analytics.
   */
  onBlocked?: SocialBlockedHandler;
}

export interface UseRequireSocialProfileOnboardingResult {
  /**
   * @param gate - The gated action the user tapped. Passed to onboarding so
   * analytics knows what opened it.
   * @param onAccepted - Runs the blocked action again once the user has
   * created a profile, so they land where they tapped.
   * @returns `true` when the caller may continue.
   */
  ensureSocialProfileOnboarding: (
    gate: SocialGate,
    onAccepted?: () => void,
  ) => boolean;
}

/**
 * Reads the linked wallet from the store at call time. A resumed action runs
 * the callback it captured before onboarding, whose hook value predates the new
 * profile and would send the user back to onboarding.
 */
const readLiveLinkedAddress = (fallback: string | null): string | null => {
  try {
    return selectProfileControllerLinkedEvmAddress(
      ReduxService.store.getState(),
    );
  } catch {
    return fallback;
  }
};

/**
 * Redirects users without an onboarding-linked wallet to social profile
 * onboarding before they can perform a profile-gated action.
 *
 * Reads the linked wallet from ProfileController state and never fetches, so
 * it is safe to mount once per list row.
 */
export const useRequireSocialProfileOnboarding = ({
  runNavigation,
  onBlocked,
}: UseRequireSocialProfileOnboardingOptions = {}): UseRequireSocialProfileOnboardingResult => {
  const navigation = useNavigation<AppNavigationProp>();
  const linkedAccountAddress = useSelector(
    selectProfileControllerLinkedEvmAddress,
  );

  const ensureSocialProfileOnboarding = useCallback(
    (gate: SocialGate, onAccepted?: () => void) => {
      if (
        !isSocialProfileOnboardingRequired(
          readLiveLinkedAddress(linkedAccountAddress),
        )
      ) {
        return true;
      }

      // Before navigating, so it always precedes the onboarding screen view.
      onBlocked?.({
        blocked_action: gate.trigger,
        blocked_reason: SocialEvent.BlockedReason.PROFILE_ONBOARDING,
        ...(gate.tradeType ? { trade_type: gate.tradeType } : {}),
      });
      const navigate = (): void => {
        setPendingSocialEntry(onAccepted);
        navigateToSocialOnboarding(navigation.navigate, {
          trigger: gate.trigger,
          targetUsername: gate.targetUsername,
        });
      };
      if (runNavigation) {
        runNavigation(navigate);
      } else {
        navigate();
      }
      return false;
    },
    [linkedAccountAddress, navigation, onBlocked, runNavigation],
  );

  return { ensureSocialProfileOnboarding };
};

export default useRequireSocialProfileOnboarding;
