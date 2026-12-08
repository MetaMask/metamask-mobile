import Routes from '../../../../constants/navigation/Routes';
import ReduxService from '../../../../core/redux/ReduxService';
import {
  selectFeatureFlagThresholdGroups,
  selectRemoteFeatureFlags,
} from '../../../../selectors/featureFlagController';
import { SocialEvent } from '../analytics/socialEvents';
import {
  SOCIAL_ONBOARDING_AB_KEY,
  SocialOnboardingVariant,
} from './abTestConfig';
import {
  hasSocialGateSheet,
  navigateToSocialOnboarding,
  shouldOpenSocialGateSheet,
} from './navigateToSocialOnboarding';

jest.mock('../../../../selectors/featureFlagController', () => ({
  selectRemoteFeatureFlags: jest.fn(),
  selectFeatureFlagThresholdGroups: jest.fn(),
}));

const { OnboardingTrigger } = SocialEvent;

const assignVariant = (variant?: string) => {
  jest
    .mocked(selectRemoteFeatureFlags)
    .mockReturnValue(variant ? { [SOCIAL_ONBOARDING_AB_KEY]: variant } : {});
  jest.mocked(selectFeatureFlagThresholdGroups).mockReturnValue({});
};

describe('navigateToSocialOnboarding', () => {
  const navigate = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(ReduxService, 'store', 'get').mockReturnValue({
      getState: () => ({}),
    } as typeof ReduxService.store);
    assignVariant(SocialOnboardingVariant.ContextualSheet);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('hasSocialGateSheet', () => {
    it.each([
      [OnboardingTrigger.FOLLOW, true],
      [OnboardingTrigger.REACT, true],
      [OnboardingTrigger.COPY_TRADE, true],
      [OnboardingTrigger.POST_COMPOSER, false],
      [OnboardingTrigger.POSITION_TRADE, false],
      [OnboardingTrigger.MODERATION, false],
      [OnboardingTrigger.MY_PROFILE_AVATAR, false],
      [OnboardingTrigger.TRADER_PREVIEW_JOIN, false],
      [OnboardingTrigger.DEEPLINK, false],
      [OnboardingTrigger.TAB_ENTRY, false],
    ])('for %s is %s', (trigger, expected) => {
      expect(hasSocialGateSheet(trigger)).toBe(expected);
    });
  });

  describe('shouldOpenSocialGateSheet', () => {
    it('is true for a designed trigger in the contextual sheet variant', () => {
      expect(shouldOpenSocialGateSheet(OnboardingTrigger.FOLLOW)).toBe(true);
    });

    it.each([
      ['control', SocialOnboardingVariant.Control],
      ['treatment', SocialOnboardingVariant.Treatment],
      ['an unassigned user', undefined],
      ['an unknown variant', 'somethingElse'],
    ])('is false for %s', (_label, variant) => {
      assignVariant(variant);

      expect(shouldOpenSocialGateSheet(OnboardingTrigger.FOLLOW)).toBe(false);
    });

    it('is false for a trigger without a designed sheet', () => {
      expect(shouldOpenSocialGateSheet(OnboardingTrigger.POST_COMPOSER)).toBe(
        false,
      );
    });

    it('is false when the app store is not available', () => {
      const storeSpy = jest
        .spyOn(ReduxService, 'store', 'get')
        .mockImplementation(() => {
          throw new Error('store is not set');
        });

      expect(shouldOpenSocialGateSheet(OnboardingTrigger.FOLLOW)).toBe(false);
      storeSpy.mockRestore();
    });
  });

  describe('navigateToSocialOnboarding', () => {
    it('opens the gate sheet with the trader handle in the contextual sheet variant', () => {
      navigateToSocialOnboarding(navigate, {
        trigger: OnboardingTrigger.FOLLOW,
        targetUsername: 'hyeon',
      });

      expect(navigate).toHaveBeenCalledWith(Routes.SOCIAL.PROFILE_GATE_SHEET, {
        trigger: OnboardingTrigger.FOLLOW,
        targetUsername: 'hyeon',
      });
    });

    it('opens the gate sheet without a handle when none is known', () => {
      navigateToSocialOnboarding(navigate, {
        trigger: OnboardingTrigger.REACT,
      });

      expect(navigate).toHaveBeenCalledWith(Routes.SOCIAL.PROFILE_GATE_SHEET, {
        trigger: OnboardingTrigger.REACT,
      });
    });

    it('opens onboarding directly for a trigger without a designed sheet', () => {
      navigateToSocialOnboarding(navigate, {
        trigger: OnboardingTrigger.POST_COMPOSER,
        targetUsername: 'hyeon',
      });

      expect(navigate).toHaveBeenCalledWith(Routes.SOCIAL.PROFILE_ONBOARDING, {
        trigger: OnboardingTrigger.POST_COMPOSER,
      });
    });

    it.each([
      ['control', SocialOnboardingVariant.Control],
      ['treatment', SocialOnboardingVariant.Treatment],
    ])('opens onboarding directly in %s', (_label, variant) => {
      assignVariant(variant);

      navigateToSocialOnboarding(navigate, {
        trigger: OnboardingTrigger.FOLLOW,
        targetUsername: 'hyeon',
      });

      expect(navigate).toHaveBeenCalledWith(Routes.SOCIAL.PROFILE_ONBOARDING, {
        trigger: OnboardingTrigger.FOLLOW,
      });
    });
  });
});
