import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Linking } from 'react-native';
import { useSelector } from 'react-redux';
import { useNavigation } from '@react-navigation/native';
import {
  BottomSheet,
  Box,
  Button,
  ButtonSize,
  ButtonVariant,
  Text,
  TextColor,
  TextVariant,
  type BottomSheetRef,
} from '@metamask/design-system-react-native';
import BottomSheetHeaderGlass from '../../../../component-library/components-temp/BottomSheetHeaderGlass';
import { strings } from '../../../../../locales/i18n';
import Routes from '../../../../constants/navigation/Routes';
import { CONSENSYS_PRIVACY_POLICY } from '../../../../constants/urls';
import type { AppNavigationProp } from '../../../../core/NavigationService/types';
import { useABTest } from '../../../../hooks/useABTest';
import { selectProfileMetricsOptInBlockReason } from '../../../../selectors/profileMetrics';
import { useHaptics } from '../../../../util/haptics';
import { useParams } from '../../../../util/navigation/navUtils';
import socialTermsOfUseContent from '../../../../util/termsOfUse/socialTermsOfUseContent';
import { clearPendingReactionResume } from '../../../UI/SocialFeed/reactionResume';
import { SocialEvent, useSocialScreenAnalytics } from '../analytics';
import type { SocialOnboardingTrigger } from '../analytics/socialEvents';
import {
  SOCIAL_ONBOARDING_AB_KEY,
  SOCIAL_ONBOARDING_EXPOSURE_METADATA,
  SOCIAL_ONBOARDING_VARIANTS,
} from '../ProfileOnboarding/abTestConfig';
import SocialTermsFootnote from '../terms/SocialTermsFootnote';
import SocialTermsSheet from '../terms/SocialTermsSheet';
import { takePendingSocialEntry } from '../terms/socialTermsAcceptance';
import { ProfileGateSheetSelectorsIDs } from './ProfileGateSheet.testIds';
import { getProfileGateSheetCopy } from './profileGateSheetCopy';

const { DismissMethod, Interaction, Outcome, Path, Screen } = SocialEvent;

export interface ProfileGateSheetParams {
  trigger: SocialOnboardingTrigger;
  /** Handle without the `@`. Worded generically when absent. */
  targetUsername?: string;
}

/**
 * Contextual sheet of the Social onboarding A/B test (TSA-1925, Variant B).
 *
 * Names the action the user just tapped (Follow, React, Copy trade) and offers
 * the two ways to create a profile. Choosing one opens onboarding, which takes
 * over the tapped action. Closing the sheet drops it.
 *
 * Continuing is the consent to the Social terms, as in the no-intro treatment.
 * Onboarding records the acceptance when it opens, so the milestone is sent
 * from the onboarding screen like in every other variant.
 */
const ProfileGateSheet = () => {
  const navigation = useNavigation<AppNavigationProp>();
  const sheetRef = useRef<BottomSheetRef>(null);
  const { playSelection } = useHaptics();
  const { trigger, targetUsername } = useParams<ProfileGateSheetParams>();
  const optInBlockReason = useSelector(selectProfileMetricsOptInBlockReason);
  const showsPrivacyNotice = optInBlockReason === 'pna25_not_acknowledged';
  const [isTermsOpen, setIsTermsOpen] = useState(false);
  // Set once the user picked a way forward. Onboarding then owns the tapped
  // action, so closing the sheet must not drop it or report a dismissal.
  const hasChosenRef = useRef(false);
  const closeButtonTappedRef = useRef(false);

  // The sheet is the first thing a Variant B user sees, so it is the exposure.
  useABTest(
    SOCIAL_ONBOARDING_AB_KEY,
    SOCIAL_ONBOARDING_VARIANTS,
    SOCIAL_ONBOARDING_EXPOSURE_METADATA,
  );

  const properties = useMemo(
    () => ({ onboarding_trigger: trigger }),
    [trigger],
  );
  const trackInteraction = useSocialScreenAnalytics(Screen.PROFILE_GATE_SHEET, {
    properties,
  });
  const trackInteractionRef = useRef(trackInteraction);
  trackInteractionRef.current = trackInteraction;

  // A held-back entry or reaction would otherwise run after a later,
  // unrelated onboarding.
  const dropTappedAction = useCallback(() => {
    if (hasChosenRef.current) {
      return;
    }
    takePendingSocialEntry();
    clearPendingReactionResume();
  }, []);
  // Also covers the sheet being removed without going through its own close.
  useEffect(() => dropTappedAction, [dropTappedAction]);

  const { title, description } = getProfileGateSheetCopy(
    trigger,
    targetUsername,
  );

  // Runs for every way the sheet closes: the close button, a swipe down, a tap
  // on the scrim, and the handoff to onboarding.
  const handleSheetGone = useCallback(() => {
    if (!hasChosenRef.current) {
      trackInteractionRef.current(Interaction.SHEET_DISMISSED, {
        outcome: Outcome.DISMISSED,
        dismiss_method: closeButtonTappedRef.current
          ? DismissMethod.CLOSE_BUTTON
          : DismissMethod.SWIPE,
      });
    }
    dropTappedAction();
    navigation.goBack();
  }, [dropTappedAction, navigation]);

  const handleClose = useCallback(() => {
    closeButtonTappedRef.current = true;
    sheetRef.current?.onCloseBottomSheet();
  }, []);

  const choosePath = useCallback(
    (path: 'manual' | 'x') => {
      playSelection().catch(() => undefined);
      hasChosenRef.current = true;
      trackInteractionRef.current(Interaction.BUTTON_CLICKED, {
        path: path === 'x' ? Path.X : Path.MANUAL,
      });
      sheetRef.current?.onCloseBottomSheet(() => {
        navigation.navigate(Routes.SOCIAL.PROFILE_ONBOARDING, {
          trigger,
          entry: 'gate_sheet',
          path,
          ...(targetUsername ? { targetUsername } : {}),
        });
      });
    },
    [navigation, playSelection, targetUsername, trigger],
  );
  const handleCreateManually = useCallback(
    () => choosePath('manual'),
    [choosePath],
  );
  const handleContinueWithX = useCallback(() => choosePath('x'), [choosePath]);

  const handleOpenTerms = useCallback(() => {
    playSelection().catch(() => undefined);
    trackInteractionRef.current(Interaction.SHEET_DISPLAYED, {
      step: SocialEvent.Step.TERMS,
    });
    setIsTermsOpen(true);
  }, [playSelection]);
  // Reading the terms here is not the acceptance. Continuing is, and
  // onboarding records it, so the milestone keeps one source.
  const handleCloseTerms = useCallback(() => setIsTermsOpen(false), []);

  const handleOpenPrivacyNotice = useCallback(() => {
    playSelection().catch(() => undefined);
    Linking.openURL(CONSENSYS_PRIVACY_POLICY).catch(() => undefined);
  }, [playSelection]);

  return (
    <>
      <BottomSheet
        ref={sheetRef}
        goBack={handleSheetGone}
        testID={ProfileGateSheetSelectorsIDs.CONTAINER}
      >
        <BottomSheetHeaderGlass
          onClose={handleClose}
          closeButtonProps={{
            accessibilityLabel: strings('navigation.close'),
            testID: ProfileGateSheetSelectorsIDs.CLOSE_BUTTON,
          }}
        >
          {title}
        </BottomSheetHeaderGlass>
        <Box className="gap-4 px-4 pb-4 pt-3">
          <Text
            variant={TextVariant.BodyMd}
            color={TextColor.TextAlternative}
            testID={ProfileGateSheetSelectorsIDs.DESCRIPTION}
          >
            {description}
          </Text>
          <Box className="gap-4">
            <Button
              variant={ButtonVariant.Secondary}
              size={ButtonSize.Lg}
              isFullWidth
              onPress={handleCreateManually}
              testID={ProfileGateSheetSelectorsIDs.CREATE_MANUALLY_BUTTON}
            >
              {strings('social_leaderboard.profile_gate_sheet.create_manually')}
            </Button>
            <Button
              variant={ButtonVariant.Primary}
              size={ButtonSize.Lg}
              isFullWidth
              accessibilityLabel={strings(
                'social_leaderboard.profile_gate_sheet.continue_with_x_accessibility_label',
              )}
              onPress={handleContinueWithX}
              testID={ProfileGateSheetSelectorsIDs.CONTINUE_WITH_X_BUTTON}
            >
              {strings('social_leaderboard.profile_gate_sheet.continue_with_x')}
            </Button>
          </Box>
          <SocialTermsFootnote
            onOpenTerms={handleOpenTerms}
            testID={ProfileGateSheetSelectorsIDs.TERMS_FOOTNOTE}
            linkTestID={ProfileGateSheetSelectorsIDs.TERMS_FOOTNOTE_LINK}
            privacyNotice={
              showsPrivacyNotice
                ? {
                    onOpen: handleOpenPrivacyNotice,
                    testID:
                      ProfileGateSheetSelectorsIDs.TERMS_FOOTNOTE_PRIVACY_LINK,
                  }
                : undefined
            }
          />
        </Box>
      </BottomSheet>
      {isTermsOpen ? (
        <SocialTermsSheet
          html={socialTermsOfUseContent}
          onAgree={handleCloseTerms}
          onClose={handleCloseTerms}
        />
      ) : null}
    </>
  );
};

export default ProfileGateSheet;
