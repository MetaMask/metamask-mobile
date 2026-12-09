import Routes from '../../../../constants/navigation/Routes';
import ReduxService from '../../../../core/redux/ReduxService';
import type { AppNavigationProp } from '../../../../core/NavigationService/types';
import {
  selectFeatureFlagThresholdGroups,
  selectRemoteFeatureFlags,
} from '../../../../selectors/featureFlagController';
import { resolveABTestAssignment } from '../../../../util/abTest';
import {
  SocialEvent,
  type SocialOnboardingTrigger,
} from '../analytics/socialEvents';
import {
  SOCIAL_ONBOARDING_AB_KEY,
  SOCIAL_ONBOARDING_VARIANTS,
  type SocialOnboardingVariant,
} from './abTestConfig';

type SocialOnboardingNavigate = Pick<AppNavigationProp, 'navigate'>['navigate'];

/**
 * Taps that have a designed contextual sheet (TSA-1925, Variant B). Every other
 * trigger opens onboarding directly, as the no-intro treatment does.
 */
const GATE_SHEET_TRIGGERS: readonly SocialOnboardingTrigger[] = [
  SocialEvent.OnboardingTrigger.FOLLOW,
  SocialEvent.OnboardingTrigger.REACT,
  SocialEvent.OnboardingTrigger.COPY_TRADE,
];

export const hasSocialGateSheet = (trigger: SocialOnboardingTrigger): boolean =>
  GATE_SHEET_TRIGGERS.includes(trigger);

/**
 * Reads the assigned variant from the store at call time. Gates run from
 * handlers and non-React code, and mount once per feed row, so they must not
 * subscribe to the flags.
 */
const readAssignedVariant = (): SocialOnboardingVariant | null => {
  try {
    const state = ReduxService.store.getState();
    const { variantName } = resolveABTestAssignment(
      selectRemoteFeatureFlags(state),
      SOCIAL_ONBOARDING_AB_KEY,
      Object.keys(SOCIAL_ONBOARDING_VARIANTS),
      selectFeatureFlagThresholdGroups(state),
    );
    return variantName as SocialOnboardingVariant;
  } catch {
    // No store yet (unit tests, early startup): behave as control.
    return null;
  }
};

/**
 * Whether this tap opens the contextual sheet instead of onboarding. Only the
 * Variant B assignment does, and only for a trigger with a designed sheet.
 */
export const shouldOpenSocialGateSheet = (
  trigger: SocialOnboardingTrigger,
): boolean => {
  if (!hasSocialGateSheet(trigger)) {
    return false;
  }
  const variant = readAssignedVariant();
  return variant !== null && SOCIAL_ONBOARDING_VARIANTS[variant].gateSheet;
};

export interface SocialOnboardingEntry {
  /** The gated action the user tapped. */
  trigger: SocialOnboardingTrigger;
  /** Handle of the trader the action targets, without the `@`. */
  targetUsername?: string;
}

/**
 * Opens the first screen of profile creation for a gated tap: the contextual
 * sheet in Variant B, otherwise onboarding itself.
 */
export const navigateToSocialOnboarding = (
  navigate: SocialOnboardingNavigate,
  { trigger, targetUsername }: SocialOnboardingEntry,
): void => {
  if (shouldOpenSocialGateSheet(trigger)) {
    navigate(Routes.SOCIAL.PROFILE_GATE_SHEET, {
      trigger,
      ...(targetUsername ? { targetUsername } : {}),
    });
    return;
  }
  navigate(Routes.SOCIAL.PROFILE_ONBOARDING, { trigger });
};
