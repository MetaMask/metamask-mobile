import { EVENT_NAME } from '../../../../core/Analytics/MetaMetrics.events';
import type { ABTestAnalyticsMapping } from '../../../../util/analytics/abTestAnalytics.types';
import { SocialEvent } from '../analytics/socialEvents';

// --- Social Profile Onboarding A/B Test (TSA-1925) ---
//
// Remote flag key pattern: `{team}{TICKET}Abtest{TestName}`.
// The flag is version-gated (`versions`) and supports a percentage split via
// threshold scopes. Adjust the rollout in LaunchDarkly without a code change.
//
// - control: current onboarding. An animated intro screen with "Connect X
//   account" / "Create profile manually" choices, and a terms sheet the user
//   must read and agree to before either path starts.
// - treatment ("Variant A - No intro"): no intro screen. Onboarding opens on
//   "Create your profile" with an "or Use your X profile" shortcut. The terms
//   are a footnote under the primary action, accepted implicitly when the
//   user continues.
// - contextualSheet ("Variant B - Contextual sheet"): like treatment, plus a
//   bottom sheet over the screen the user tapped on. For Follow, React and
//   Copy trade it names the action ("Follow @trader") and offers "Create
//   manually" or "Continue with X" before onboarding opens. Every other
//   trigger opens the treatment onboarding directly.

export const SOCIAL_ONBOARDING_AB_KEY = 'socialAiTSA1925AbtestSocialOnboarding';

export enum SocialOnboardingVariant {
  Control = 'control',
  Treatment = 'treatment',
  ContextualSheet = 'contextualSheet',
}

interface SocialOnboardingVariantConfig {
  /** When true, onboarding skips the intro and opens on the username step. */
  skipIntro: boolean;
  /**
   * When true, Follow, React and Copy trade open a contextual bottom sheet
   * before onboarding instead of opening onboarding directly.
   */
  gateSheet: boolean;
}

export const SOCIAL_ONBOARDING_VARIANTS: Record<
  SocialOnboardingVariant,
  SocialOnboardingVariantConfig
> = {
  [SocialOnboardingVariant.Control]: { skipIntro: false, gateSheet: false },
  [SocialOnboardingVariant.Treatment]: { skipIntro: true, gateSheet: false },
  [SocialOnboardingVariant.ContextualSheet]: {
    skipIntro: true,
    gateSheet: true,
  },
};

export const SOCIAL_ONBOARDING_EXPOSURE_METADATA: {
  experimentName: string;
  variationNames: Partial<Record<SocialOnboardingVariant, string>>;
} = {
  experimentName: 'Social Onboarding',
  variationNames: {
    [SocialOnboardingVariant.Control]: 'Intro screen',
    [SocialOnboardingVariant.Treatment]: 'No intro',
    [SocialOnboardingVariant.ContextualSheet]: 'Contextual sheet',
  },
};

/** Onboarding-only milestone events. */
export const SOCIAL_ONBOARDING_AB_TEST_ANALYTICS_MAPPING: ABTestAnalyticsMapping =
  {
    flagKey: SOCIAL_ONBOARDING_AB_KEY,
    validVariants: Object.values(SocialOnboardingVariant),
    eventNames: [
      EVENT_NAME.SOCIAL_ONBOARDING_VIEWED,
      EVENT_NAME.SOCIAL_ONBOARDING_STEP_VIEWED,
      EVENT_NAME.SOCIAL_ONBOARDING_DISMISSED,
      EVENT_NAME.SOCIAL_TERMS_ACCEPTED,
      EVENT_NAME.SOCIAL_X_SIGN_IN_STARTED,
      EVENT_NAME.SOCIAL_X_SIGN_IN_COMPLETED,
      EVENT_NAME.SOCIAL_X_SIGN_IN_CANCELLED,
      EVENT_NAME.SOCIAL_X_SIGN_IN_FAILED,
      EVENT_NAME.SOCIAL_PROFILE_CREATED,
      EVENT_NAME.SOCIAL_PROFILE_CREATION_FAILED,
    ],
  };

/**
 * Shared Social events, enriched only when they come from the onboarding
 * screen or the contextual gate sheet, so the rest of Social is not
 * attributed to this test.
 */
export const SOCIAL_ONBOARDING_SCREEN_AB_TEST_ANALYTICS_MAPPING: ABTestAnalyticsMapping =
  {
    flagKey: SOCIAL_ONBOARDING_AB_KEY,
    validVariants: Object.values(SocialOnboardingVariant),
    eventNames: [
      EVENT_NAME.SOCIAL_UI_INTERACTION,
      EVENT_NAME.SOCIAL_SCREEN_VIEWED,
    ],
    injectWhenPropertiesMatch: {
      screen_name: [
        SocialEvent.Screen.PROFILE_ONBOARDING,
        SocialEvent.Screen.PROFILE_GATE_SHEET,
      ],
    },
  };
