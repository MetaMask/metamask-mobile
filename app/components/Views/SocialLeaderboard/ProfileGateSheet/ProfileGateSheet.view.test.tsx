/**
 * Component-view coverage for the TSA-1925 Variant B gate sheet.
 *
 * The sheet runs on a real navigator, so the tests read the route and params
 * it hands to onboarding.
 *
 * Run with:
 * yarn jest -c jest.config.view.js app/components/Views/SocialLeaderboard/ProfileGateSheet/ProfileGateSheet.view.test.tsx --runInBand --silent --coverage=false
 */
import '../../../../../tests/component-view/mocks';

import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import {
  createRouteNameAndParamsProbe,
  findRouteParams,
  getRouteProbeTestId,
} from '../../../../../tests/component-view/render';
import { renderProfileGateSheet } from '../../../../../tests/component-view/renderers/socialLeaderboard';
import { strings } from '../../../../../locales/i18n';
import Routes from '../../../../constants/navigation/Routes';
import { analytics } from '../../../../util/analytics/analytics';
import { clearPendingReactionResume } from '../../../UI/SocialFeed/reactionResume';
import { SocialEvent } from '../analytics/socialEvents';
import {
  hasPendingSocialEntry,
  setPendingSocialEntry,
  takePendingSocialEntry,
} from '../terms/socialTermsAcceptance';
import { SocialTermsSheetSelectorsIDs } from '../terms/SocialTermsSheet';
import { ProfileGateSheetSelectorsIDs } from './ProfileGateSheet.testIds';

const onboardingRoute = {
  name: Routes.SOCIAL.PROFILE_ONBOARDING,
  Component: createRouteNameAndParamsProbe(Routes.SOCIAL.PROFILE_ONBOARDING),
};

const { OnboardingTrigger } = SocialEvent;

const renderSheet = (trigger: string, targetUsername?: string) =>
  renderProfileGateSheet({ trigger, targetUsername }, [onboardingRoute]);

describe('ProfileGateSheet', () => {
  afterEach(() => {
    takePendingSocialEntry();
    clearPendingReactionResume();
  });

  describe('copy', () => {
    it('names the trader being followed', () => {
      renderSheet(OnboardingTrigger.FOLLOW, 'hyeon');

      expect(screen.getByText('Follow @hyeon')).toBeOnTheScreen();
      expect(
        screen.getByText(
          'Create your Social profile to follow hyeon and see their trades in your feed.',
        ),
      ).toBeOnTheScreen();
    });

    it('names the author whose post is being reacted to', () => {
      renderSheet(OnboardingTrigger.REACT, 'hyeon');

      expect(screen.getByText('React to @hyeon’s post')).toBeOnTheScreen();
      expect(
        screen.getByText(
          'Create your Social profile to react to posts and join the conversation.',
        ),
      ).toBeOnTheScreen();
    });

    it('names the trader whose trade is being copied', () => {
      renderSheet(OnboardingTrigger.COPY_TRADE, 'hyeon');

      expect(screen.getByText('Copy @hyeon’s trade')).toBeOnTheScreen();
      expect(
        screen.getByText(
          'Create your Social profile to copy this trade and see your result next to theirs.',
        ),
      ).toBeOnTheScreen();
    });

    it('words the title generically when the handle is unknown', () => {
      renderSheet(OnboardingTrigger.FOLLOW);

      expect(screen.getByText('Follow this trader')).toBeOnTheScreen();
      expect(
        screen.getByText(
          'Create your Social profile to follow traders and see their trades in your feed.',
        ),
      ).toBeOnTheScreen();
    });

    it('does not repeat an @ already in the handle', () => {
      renderSheet(OnboardingTrigger.FOLLOW, '@hyeon');

      expect(screen.getByText('Follow @hyeon')).toBeOnTheScreen();
    });

    it('offers both ways to create a profile and the terms footnote', () => {
      renderSheet(OnboardingTrigger.FOLLOW, 'hyeon');

      expect(
        screen.getByTestId(ProfileGateSheetSelectorsIDs.CREATE_MANUALLY_BUTTON),
      ).toBeOnTheScreen();
      expect(
        screen.getByTestId(ProfileGateSheetSelectorsIDs.CONTINUE_WITH_X_BUTTON),
      ).toBeOnTheScreen();
      expect(
        screen.getByTestId(ProfileGateSheetSelectorsIDs.TERMS_FOOTNOTE),
      ).toBeOnTheScreen();
    });
  });

  describe('choosing a path', () => {
    it('opens onboarding on the manual form and keeps the tapped action', async () => {
      const resume = jest.fn();
      setPendingSocialEntry(resume);
      renderSheet(OnboardingTrigger.FOLLOW, 'hyeon');

      fireEvent.press(
        screen.getByTestId(ProfileGateSheetSelectorsIDs.CREATE_MANUALLY_BUTTON),
      );

      expect(
        await findRouteParams(
          screen.findByTestId,
          Routes.SOCIAL.PROFILE_ONBOARDING,
        ),
      ).toEqual({
        trigger: OnboardingTrigger.FOLLOW,
        entry: 'gate_sheet',
        path: 'manual',
        targetUsername: 'hyeon',
      });
      expect(takePendingSocialEntry()).toBe(resume);
    });

    it('opens onboarding on X sign-in when Continue with X is chosen', async () => {
      renderSheet(OnboardingTrigger.COPY_TRADE, 'hyeon');

      fireEvent.press(
        screen.getByTestId(ProfileGateSheetSelectorsIDs.CONTINUE_WITH_X_BUTTON),
      );

      expect(
        await findRouteParams(
          screen.findByTestId,
          Routes.SOCIAL.PROFILE_ONBOARDING,
        ),
      ).toEqual({
        trigger: OnboardingTrigger.COPY_TRADE,
        entry: 'gate_sheet',
        path: 'x',
        targetUsername: 'hyeon',
      });
    });

    it('leaves the handle out of the onboarding params when it is unknown', async () => {
      renderSheet(OnboardingTrigger.REACT);

      fireEvent.press(
        screen.getByTestId(ProfileGateSheetSelectorsIDs.CREATE_MANUALLY_BUTTON),
      );

      expect(
        await findRouteParams(
          screen.findByTestId,
          Routes.SOCIAL.PROFILE_ONBOARDING,
        ),
      ).toEqual({
        trigger: OnboardingTrigger.REACT,
        entry: 'gate_sheet',
        path: 'manual',
      });
    });

    it('does not report a dismissal when onboarding takes over', async () => {
      const trackEventSpy = jest.spyOn(analytics, 'trackEvent');
      renderSheet(OnboardingTrigger.FOLLOW, 'hyeon');

      fireEvent.press(
        screen.getByTestId(ProfileGateSheetSelectorsIDs.CONTINUE_WITH_X_BUTTON),
      );
      await screen.findByTestId(
        getRouteProbeTestId(Routes.SOCIAL.PROFILE_ONBOARDING),
      );

      const interactions = trackEventSpy.mock.calls
        .map(([event]) => event.properties)
        .filter(
          (properties) =>
            properties?.screen_name === SocialEvent.Screen.PROFILE_GATE_SHEET,
        );
      expect(interactions).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            interaction_type: SocialEvent.Interaction.BUTTON_CLICKED,
            path: SocialEvent.Path.X,
            onboarding_trigger: OnboardingTrigger.FOLLOW,
          }),
        ]),
      );
      expect(interactions).not.toContainEqual(
        expect.objectContaining({
          interaction_type: SocialEvent.Interaction.SHEET_DISMISSED,
        }),
      );
      trackEventSpy.mockRestore();
    });
  });

  describe('closing', () => {
    it('drops the tapped action and reports the dismissal', async () => {
      const trackEventSpy = jest.spyOn(analytics, 'trackEvent');
      setPendingSocialEntry(jest.fn());
      renderSheet(OnboardingTrigger.FOLLOW, 'hyeon');

      fireEvent.press(
        screen.getByTestId(ProfileGateSheetSelectorsIDs.CLOSE_BUTTON),
      );

      await waitFor(() => expect(hasPendingSocialEntry()).toBe(false));
      expect(
        screen.queryByTestId(
          getRouteProbeTestId(Routes.SOCIAL.PROFILE_ONBOARDING),
        ),
      ).not.toBeOnTheScreen();
      expect(
        trackEventSpy.mock.calls
          .map(([event]) => event.properties)
          .filter(
            (properties) =>
              properties?.interaction_type ===
              SocialEvent.Interaction.SHEET_DISMISSED,
          ),
      ).toEqual([
        expect.objectContaining({
          screen_name: SocialEvent.Screen.PROFILE_GATE_SHEET,
          outcome: SocialEvent.Outcome.DISMISSED,
          dismiss_method: SocialEvent.DismissMethod.CLOSE_BUTTON,
          onboarding_trigger: OnboardingTrigger.FOLLOW,
        }),
      ]);
      trackEventSpy.mockRestore();
    });
  });

  describe('terms', () => {
    it('opens the terms for reading from the footnote link', () => {
      renderSheet(OnboardingTrigger.FOLLOW, 'hyeon');
      expect(
        screen.queryByTestId(SocialTermsSheetSelectorsIDs.SHEET),
      ).not.toBeOnTheScreen();

      fireEvent.press(
        screen.getByTestId(ProfileGateSheetSelectorsIDs.TERMS_FOOTNOTE_LINK),
      );

      expect(
        screen.getByTestId(SocialTermsSheetSelectorsIDs.SHEET),
      ).toBeOnTheScreen();
      expect(
        screen.getByText(
          strings('social_leaderboard.profile_onboarding.terms_footnote_link'),
        ),
      ).toBeOnTheScreen();
    });
  });
});
