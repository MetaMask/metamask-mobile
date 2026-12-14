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

import { Linking } from 'react-native';
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import {
  createRouteNameAndParamsProbe,
  findRouteParams,
  getRouteProbeTestId,
} from '../../../../../tests/component-view/render';
import { interactionsOf } from '../../../../../tests/component-view/helpers/analytics';
import { renderProfileGateSheet } from '../../../../../tests/component-view/renderers/socialLeaderboard';
import { strings } from '../../../../../locales/i18n';
import Routes from '../../../../constants/navigation/Routes';
import { CONSENSYS_PRIVACY_POLICY } from '../../../../constants/urls';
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

const renderSheet = (
  trigger: string,
  targetUsername?: string,
  options?: { pna25Acknowledged?: boolean },
) =>
  renderProfileGateSheet(
    { trigger, targetUsername },
    [onboardingRoute],
    options,
  );

describe('ProfileGateSheet', () => {
  afterEach(() => {
    takePendingSocialEntry();
    clearPendingReactionResume();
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

      expect(
        interactionsOf(
          trackEventSpy,
          SocialEvent.Interaction.BUTTON_CLICKED,
          SocialEvent.Screen.PROFILE_GATE_SHEET,
        ),
      ).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            path: SocialEvent.Path.X,
            onboarding_trigger: OnboardingTrigger.FOLLOW,
          }),
        ]),
      );
      expect(
        interactionsOf(
          trackEventSpy,
          SocialEvent.Interaction.SHEET_DISMISSED,
          SocialEvent.Screen.PROFILE_GATE_SHEET,
        ),
      ).toEqual([]);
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
        interactionsOf(trackEventSpy, SocialEvent.Interaction.SHEET_DISMISSED),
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

    it('shows the Privacy Notice link in the footnote when not yet acknowledged', () => {
      const openURLSpy = jest
        .spyOn(Linking, 'openURL')
        .mockResolvedValue(undefined);
      try {
        renderSheet(OnboardingTrigger.FOLLOW, 'hyeon', {
          pna25Acknowledged: false,
        });

        const privacyLink = screen.getByTestId(
          ProfileGateSheetSelectorsIDs.TERMS_FOOTNOTE_PRIVACY_LINK,
        );
        expect(privacyLink).toBeOnTheScreen();

        fireEvent.press(privacyLink);

        expect(openURLSpy).toHaveBeenCalledWith(CONSENSYS_PRIVACY_POLICY);
      } finally {
        openURLSpy.mockRestore();
      }
    });

    it('omits the Privacy Notice link when already acknowledged', () => {
      renderSheet(OnboardingTrigger.FOLLOW, 'hyeon');

      expect(
        screen.queryByTestId(
          ProfileGateSheetSelectorsIDs.TERMS_FOOTNOTE_PRIVACY_LINK,
        ),
      ).not.toBeOnTheScreen();
    });
  });
});
