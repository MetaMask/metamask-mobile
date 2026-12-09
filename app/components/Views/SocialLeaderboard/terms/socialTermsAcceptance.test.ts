import Routes from '../../../../constants/navigation/Routes';
import { SOCIAL_TERMS_ACCEPTED } from '../../../../constants/storage';
import ReduxService from '../../../../core/redux/ReduxService';
import StorageWrapper from '../../../../store/storage-wrapper';
import {
  selectFeatureFlagThresholdGroups,
  selectRemoteFeatureFlags,
} from '../../../../selectors/featureFlagController';
import { SocialEvent } from '../analytics/socialEvents';
import {
  SOCIAL_ONBOARDING_AB_KEY,
  SocialOnboardingVariant,
} from '../ProfileOnboarding/abTestConfig';
import {
  SOCIAL_TERMS_VERSION,
  acceptSocialTerms,
  ensureSocialTermsAccepted,
  hasAcceptedSocialTerms,
  hydrateSocialTermsAcceptance,
  recordSocialTermsAcceptanceForExistingProfile,
  resetSocialTermsAcceptance,
  takePendingSocialEntry,
} from './socialTermsAcceptance';

jest.mock('../../../../store/storage-wrapper', () => ({
  __esModule: true,
  default: {
    getItemSync: jest.fn(),
    getItem: jest.fn(),
    setItem: jest.fn(() => Promise.resolve()),
    removeItem: jest.fn(() => Promise.resolve()),
  },
}));

jest.mock('../../../../selectors/featureFlagController', () => ({
  selectRemoteFeatureFlags: jest.fn(() => ({})),
  selectFeatureFlagThresholdGroups: jest.fn(() => ({})),
}));

const GATE = { trigger: SocialEvent.OnboardingTrigger.FOLLOW };

const mockGetItemSync = jest.mocked(StorageWrapper.getItemSync);
const mockGetItem = jest.mocked(StorageWrapper.getItem);
const mockSetItem = jest.mocked(StorageWrapper.setItem);
const mockRemoveItem = jest.mocked(StorageWrapper.removeItem);

describe('socialTermsAcceptance', () => {
  beforeEach(async () => {
    await resetSocialTermsAcceptance();
    takePendingSocialEntry();
    jest.clearAllMocks();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('hasAcceptedSocialTerms', () => {
    it('returns true when the stored version matches the current version', () => {
      mockGetItemSync.mockReturnValue(SOCIAL_TERMS_VERSION);

      expect(hasAcceptedSocialTerms()).toBe(true);
      expect(mockGetItemSync).toHaveBeenCalledWith(SOCIAL_TERMS_ACCEPTED);
    });

    it('returns false when nothing is stored', () => {
      mockGetItemSync.mockReturnValue(null);

      expect(hasAcceptedSocialTerms()).toBe(false);
    });

    it('returns false when an older version was accepted', () => {
      mockGetItemSync.mockReturnValue('v0');

      expect(hasAcceptedSocialTerms()).toBe(false);
    });
  });

  it('acceptSocialTerms stores the current version', async () => {
    await acceptSocialTerms();

    expect(mockSetItem).toHaveBeenCalledWith(
      SOCIAL_TERMS_ACCEPTED,
      SOCIAL_TERMS_VERSION,
    );
  });

  it('treats the terms as accepted for the session when storage cannot be read back', async () => {
    mockGetItemSync.mockReturnValue(null);

    await acceptSocialTerms();

    expect(hasAcceptedSocialTerms()).toBe(true);
  });

  describe('hydrateSocialTermsAcceptance', () => {
    it('accepts for the session when async storage holds the current version', async () => {
      mockGetItemSync.mockReturnValue(null);
      mockGetItem.mockResolvedValue(SOCIAL_TERMS_VERSION);

      await hydrateSocialTermsAcceptance();

      expect(mockGetItem).toHaveBeenCalledWith(SOCIAL_TERMS_ACCEPTED);
      expect(hasAcceptedSocialTerms()).toBe(true);
    });

    it('stays not accepted when async storage holds an older version', async () => {
      mockGetItemSync.mockReturnValue(null);
      mockGetItem.mockResolvedValue('v0');

      await hydrateSocialTermsAcceptance();

      expect(hasAcceptedSocialTerms()).toBe(false);
    });

    it('stays not accepted when the async read fails', async () => {
      mockGetItemSync.mockReturnValue(null);
      mockGetItem.mockRejectedValue(new Error('read failed'));

      await hydrateSocialTermsAcceptance();

      expect(hasAcceptedSocialTerms()).toBe(false);
    });
  });

  it('resetSocialTermsAcceptance removes the stored and session acceptance', async () => {
    mockGetItemSync.mockReturnValue(null);
    await acceptSocialTerms();

    await resetSocialTermsAcceptance();

    expect(mockRemoveItem).toHaveBeenCalledWith(SOCIAL_TERMS_ACCEPTED);
    expect(hasAcceptedSocialTerms()).toBe(false);
  });

  describe('ensureSocialTermsAccepted', () => {
    it('returns true without navigating when the terms are accepted', () => {
      mockGetItemSync.mockReturnValue(SOCIAL_TERMS_VERSION);
      const navigate = jest.fn();

      expect(ensureSocialTermsAccepted(navigate, GATE)).toBe(true);
      expect(navigate).not.toHaveBeenCalled();
    });

    it('opens profile onboarding and returns false when the terms are not accepted', () => {
      mockGetItemSync.mockReturnValue(null);
      const navigate = jest.fn();

      expect(ensureSocialTermsAccepted(navigate, GATE)).toBe(false);
      expect(navigate).toHaveBeenCalledWith(Routes.SOCIAL.PROFILE_ONBOARDING, {
        trigger: GATE.trigger,
      });
    });

    it('opens profile onboarding through runNavigation when one is given', () => {
      mockGetItemSync.mockReturnValue(null);
      const navigate = jest.fn();
      const runNavigation = jest.fn();

      expect(
        ensureSocialTermsAccepted(navigate, { ...GATE, runNavigation }),
      ).toBe(false);
      expect(navigate).not.toHaveBeenCalled();
      runNavigation.mock.calls[0][0]();
      expect(navigate).toHaveBeenCalledWith(Routes.SOCIAL.PROFILE_ONBOARDING, {
        trigger: GATE.trigger,
      });
    });

    it('passes the gated trigger to onboarding as a route param', () => {
      mockGetItemSync.mockReturnValue(null);
      const navigate = jest.fn();

      ensureSocialTermsAccepted(navigate, {
        trigger: SocialEvent.OnboardingTrigger.COPY_TRADE,
      });

      expect(navigate).toHaveBeenCalledWith(Routes.SOCIAL.PROFILE_ONBOARDING, {
        trigger: SocialEvent.OnboardingTrigger.COPY_TRADE,
      });
    });

    it('records the current version and skips the sheet when a profile exists and nothing is stored', () => {
      mockGetItemSync.mockReturnValue(null);
      jest.spyOn(ReduxService, 'store', 'get').mockReturnValue({
        getState: () => ({
          engine: {
            backgroundState: {
              ProfileController: { profile: { profileId: 'existing-profile' } },
            },
          },
        }),
      } as typeof ReduxService.store);
      const navigate = jest.fn();

      expect(ensureSocialTermsAccepted(navigate, GATE)).toBe(true);

      expect(navigate).not.toHaveBeenCalled();
      expect(mockSetItem).toHaveBeenCalledWith(
        SOCIAL_TERMS_ACCEPTED,
        SOCIAL_TERMS_VERSION,
      );
      expect(hasAcceptedSocialTerms()).toBe(true);
    });

    it('opens terms-only onboarding when a profile exists and an older version is stored', () => {
      mockGetItemSync.mockReturnValue('v0');
      jest.spyOn(ReduxService, 'store', 'get').mockReturnValue({
        getState: () => ({
          engine: {
            backgroundState: {
              ProfileController: { profile: { profileId: 'existing-profile' } },
            },
          },
        }),
      } as typeof ReduxService.store);
      const navigate = jest.fn();

      expect(ensureSocialTermsAccepted(navigate, GATE)).toBe(false);

      expect(navigate).toHaveBeenCalledWith(Routes.SOCIAL.PROFILE_ONBOARDING, {
        termsOnly: true,
        trigger: GATE.trigger,
      });
      expect(mockSetItem).not.toHaveBeenCalled();
    });

    it('holds the blocked entry until it is taken, then forgets it', () => {
      mockGetItemSync.mockReturnValue(null);
      const openEntry = jest.fn();

      ensureSocialTermsAccepted(jest.fn(), {
        ...GATE,
        onAccepted: openEntry,
      });

      expect(takePendingSocialEntry()).toBe(openEntry);
      expect(takePendingSocialEntry()).toBeUndefined();
    });

    it('replaces an older blocked entry on the next gate call', () => {
      mockGetItemSync.mockReturnValue(null);

      ensureSocialTermsAccepted(jest.fn(), {
        ...GATE,
        onAccepted: jest.fn(),
      });
      ensureSocialTermsAccepted(jest.fn(), GATE);

      expect(takePendingSocialEntry()).toBeUndefined();
    });

    describe('contextual sheet variant (TSA-1925)', () => {
      const assignContextualSheet = () => {
        jest.spyOn(ReduxService, 'store', 'get').mockReturnValue({
          getState: () => ({
            engine: {
              backgroundState: { ProfileController: { profile: {} } },
            },
          }),
        } as typeof ReduxService.store);
        jest.mocked(selectRemoteFeatureFlags).mockReturnValue({
          [SOCIAL_ONBOARDING_AB_KEY]: SocialOnboardingVariant.ContextualSheet,
        });
        jest.mocked(selectFeatureFlagThresholdGroups).mockReturnValue({});
      };

      afterEach(() => {
        jest.mocked(selectRemoteFeatureFlags).mockReturnValue({});
      });

      it('opens the gate sheet with the trader handle for a user without a profile', () => {
        mockGetItemSync.mockReturnValue(null);
        assignContextualSheet();
        const navigate = jest.fn();

        ensureSocialTermsAccepted(navigate, {
          ...GATE,
          targetUsername: 'hyeon',
        });

        expect(navigate).toHaveBeenCalledWith(
          Routes.SOCIAL.PROFILE_GATE_SHEET,
          {
            trigger: SocialEvent.OnboardingTrigger.FOLLOW,
            targetUsername: 'hyeon',
          },
        );
      });

      it('opens onboarding directly for a trigger without a designed sheet', () => {
        mockGetItemSync.mockReturnValue(null);
        assignContextualSheet();
        const navigate = jest.fn();

        ensureSocialTermsAccepted(navigate, {
          trigger: SocialEvent.OnboardingTrigger.POST_COMPOSER,
        });

        expect(navigate).toHaveBeenCalledWith(
          Routes.SOCIAL.PROFILE_ONBOARDING,
          {
            trigger: SocialEvent.OnboardingTrigger.POST_COMPOSER,
          },
        );
      });
    });

    it('holds nothing when the terms are already accepted', () => {
      mockGetItemSync.mockReturnValue(SOCIAL_TERMS_VERSION);

      ensureSocialTermsAccepted(jest.fn(), {
        ...GATE,
        onAccepted: jest.fn(),
      });

      expect(takePendingSocialEntry()).toBeUndefined();
    });
  });

  describe('recordSocialTermsAcceptanceForExistingProfile', () => {
    const mockEmptyProfileController = () => {
      jest.spyOn(ReduxService, 'store', 'get').mockReturnValue({
        getState: () => ({
          engine: {
            backgroundState: {
              ProfileController: { profile: { profileId: '' } },
            },
          },
        }),
      } as typeof ReduxService.store);
    };

    it('records the current version for a loaded profile before Redux shows it', () => {
      mockGetItemSync.mockReturnValue(null);
      mockEmptyProfileController();

      recordSocialTermsAcceptanceForExistingProfile({ profileLoaded: true });

      expect(mockSetItem).toHaveBeenCalledWith(
        SOCIAL_TERMS_ACCEPTED,
        SOCIAL_TERMS_VERSION,
      );
      expect(hasAcceptedSocialTerms()).toBe(true);
    });

    it('keeps an older stored version for a loaded profile', () => {
      mockGetItemSync.mockReturnValue('v0');

      recordSocialTermsAcceptanceForExistingProfile({ profileLoaded: true });

      expect(mockSetItem).not.toHaveBeenCalled();
      expect(hasAcceptedSocialTerms()).toBe(false);
    });

    it('records nothing without a profile in Redux by default', () => {
      mockGetItemSync.mockReturnValue(null);
      mockEmptyProfileController();

      recordSocialTermsAcceptanceForExistingProfile();

      expect(mockSetItem).not.toHaveBeenCalled();
      expect(hasAcceptedSocialTerms()).toBe(false);
    });
  });
});
