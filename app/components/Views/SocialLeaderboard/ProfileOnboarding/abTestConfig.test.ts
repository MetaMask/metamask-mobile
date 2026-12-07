import { EVENT_NAME } from '../../../../core/Analytics/MetaMetrics.events';
import {
  SOCIAL_ONBOARDING_AB_KEY,
  SOCIAL_ONBOARDING_AB_TEST_ANALYTICS_MAPPING,
  SOCIAL_ONBOARDING_SCREEN_AB_TEST_ANALYTICS_MAPPING,
  SOCIAL_ONBOARDING_VARIANTS,
  SocialOnboardingVariant,
} from './abTestConfig';

describe('Social onboarding A/B test config', () => {
  it('keeps the intro in control and skips it in treatment', () => {
    expect(SOCIAL_ONBOARDING_VARIANTS[SocialOnboardingVariant.Control]).toEqual(
      { skipIntro: false },
    );
    expect(
      SOCIAL_ONBOARDING_VARIANTS[SocialOnboardingVariant.Treatment],
    ).toEqual({ skipIntro: true });
  });

  it('maps both variants to the experiment flag', () => {
    for (const mapping of [
      SOCIAL_ONBOARDING_AB_TEST_ANALYTICS_MAPPING,
      SOCIAL_ONBOARDING_SCREEN_AB_TEST_ANALYTICS_MAPPING,
    ]) {
      expect(mapping.flagKey).toBe(SOCIAL_ONBOARDING_AB_KEY);
      expect(mapping.validVariants).toEqual(['control', 'treatment']);
    }
  });

  it('enriches shared Social events only from the onboarding screen', () => {
    expect(
      SOCIAL_ONBOARDING_SCREEN_AB_TEST_ANALYTICS_MAPPING.eventNames,
    ).toEqual([
      EVENT_NAME.SOCIAL_UI_INTERACTION,
      EVENT_NAME.SOCIAL_SCREEN_VIEWED,
    ]);
    expect(
      SOCIAL_ONBOARDING_SCREEN_AB_TEST_ANALYTICS_MAPPING.injectWhenPropertiesMatch,
    ).toEqual({ screen_name: 'profile_onboarding' });
  });
});
