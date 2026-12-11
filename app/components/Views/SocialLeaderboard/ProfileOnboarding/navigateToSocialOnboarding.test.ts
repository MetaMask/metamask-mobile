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

  describe('shouldOpenSocialGateSheet', () => {
    it.each([
      OnboardingTrigger.FOLLOW,
      OnboardingTrigger.REACT,
      OnboardingTrigger.COPY_TRADE,
      OnboardingTrigger.POST_COMPOSER,
      OnboardingTrigger.POSITION_TRADE,
      OnboardingTrigger.MODERATION,
      OnboardingTrigger.MY_PROFILE_AVATAR,
      OnboardingTrigger.TRADER_PREVIEW_JOIN,
      OnboardingTrigger.DEEPLINK,
      OnboardingTrigger.TAB_ENTRY,
    ])('is true for %s in the contextual sheet variant', (trigger) => {
      expect(shouldOpenSocialGateSheet(trigger)).toBe(true);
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

    it('opens the gate sheet for other triggers like post composer and my profile avatar', () => {
      navigateToSocialOnboarding(navigate, {
        trigger: OnboardingTrigger.MY_PROFILE_AVATAR,
      });

      expect(navigate).toHaveBeenCalledWith(Routes.SOCIAL.PROFILE_GATE_SHEET, {
        trigger: OnboardingTrigger.MY_PROFILE_AVATAR,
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
