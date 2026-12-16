import {
  Box,
  BoxAlignItems,
  BoxFlexDirection,
  Button,
  ButtonVariant,
  FontWeight,
  Icon,
  IconColor,
  IconName,
  IconSize,
  Text,
  TextColor,
  TextField,
  TextVariant,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import {
  StackActions,
  useIsFocused,
  useNavigation,
  useRoute,
  type RouteProp,
} from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  AccessibilityInfo,
  KeyboardAvoidingView,
  Linking,
  Platform,
  ScrollView,
  type LayoutChangeEvent,
} from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import {
  SafeAreaInsetsContext,
  SafeAreaView,
  useSafeAreaInsets,
} from 'react-native-safe-area-context';
import { strings } from '../../../../../locales/i18n';
import Routes from '../../../../constants/navigation/Routes';
import { CONSENSYS_PRIVACY_POLICY } from '../../../../constants/urls';
import type {
  AppStackNavigationProp,
  RootStackParamList,
} from '../../../../core/NavigationService/types';
import { clearPendingReactionResume } from '../../../UI/SocialFeed/reactionResume';
import { useHaptics } from '../../../../util/haptics';
import { useABTest } from '../../../../hooks/useABTest';
import socialTermsOfUseContent from '../../../../util/termsOfUse/socialTermsOfUseContent';
import {
  connectX,
  disconnectXAccount,
  XAuthError,
  XAuthErrorType,
} from '../../../../core/XAuthService';
import { getSocialProfileId } from '../../../../util/social/getSocialProfileId';
import {
  reportSocialServiceFailure,
  type SocialEndpoint,
} from '../../../../util/social/socialServiceTelemetry';
import { finishProfileOnboardingToSocialTab } from '../Onboarding/socialLeaderboardOnboardingNavigation';
import MarketingMoment from '../../../UI/MarketingMoment';
import MarketingMomentTitle from '../../../UI/MarketingMomentTitle';
import { useProfileController } from '../ManageProfileView/hooks/useProfileController';
import { getProfileCreateErrorCopy } from '../ManageProfileView/errors/profileApiErrorMessageKeys';
import { getHandleAvailabilityRejection } from '../ManageProfileView/screens/handleAvailabilityError';
import { getXConnectError } from '../ManageProfileView/screens/xAuthError';
import ProfileVerifiedBadge from '../../../UI/SocialFeed/components/ProfileVerifiedBadge';
import ProfileAvatar from '../MyProfileView/components/ProfileAvatar';
import { saveLocalSocialProfile } from '../MyProfileView/hooks/localSocialProfileStore';
import { useAnalytics } from '../../../hooks/useAnalytics/useAnalytics';
import { UserProfileProperty } from '../../../../util/metrics/UserSettingsAnalyticsMetaData/UserProfileAnalyticsMetaData.types';
import {
  getSocialProfileCreatedAt,
  recordSocialProfileCreatedAt,
} from '../../../../util/social/socialProfileAnalytics';
import { SCROLLABLE_SCREEN_SAFE_AREA_EDGES } from '../shared/scrollableScreenSafeArea';
import {
  applyXOnboardingProfile,
  startManualOnboarding,
  buildCreateProfileParams,
  buildOnboardedSocialProfile,
  canContinueUsernameStep,
  createInitialOnboardingDraft,
  MAX_DISPLAY_NAME_LENGTH,
  displayNameFromUsername,
  getUsernameStatus,
  isUneditedXUsername,
  normalizeUsername,
  onboardingProfileFingerprint,
  withEligibleLinkedAccount,
  type ProfileOnboardingDraft,
  type ProfileOnboardingPath,
  type ProfileOnboardingStep,
} from './profileOnboardingDraft';
import { getDisplayNameError } from './utils/getDisplayNameError';
import { resolveProfileSaveFailureReason } from './utils/resolveProfileSaveFailureReason';
import { getUsernameLocalError } from './utils/getUsernameLocalError';
import { getUsernameFeedback } from './utils/getUsernameFeedback';
import UsernameStatusLine from './UsernameStatusLine';
import OnboardingProgress from './OnboardingProgress';
import ProfileOnboardingIntroAnimation from './ProfileOnboardingIntroAnimation';
import ProfileReadyAnimation from './ProfileReadyAnimation';
import { SocialProfileOnboardingSelectorsIDs } from './SocialProfileOnboardingView.testIds';
import {
  SOCIAL_ONBOARDING_AB_KEY,
  SOCIAL_ONBOARDING_EXPOSURE_METADATA,
  SOCIAL_ONBOARDING_VARIANTS,
} from './abTestConfig';
import { type LinkableSocialAccount } from '../hooks/useLinkableSocialAccounts';
import { useVerifiedLinkableSocialAccounts } from '../hooks/useVerifiedLinkableSocialAccounts';
import { lookUpExistingSocialProfile } from '../hooks/lookUpExistingSocialProfile';
import ProfileAvatarPicker from './ProfileAvatarPicker';
import {
  generateUsername,
  generateUsernameWithNumber,
  MAX_USERNAME_LENGTH,
} from './generateUsername';
import LinkedAccountPicker from './LinkedAccountPicker';
import AccountVerificationStatus from './AccountVerificationStatus';
import { useAccountVerification } from './useAccountVerification';
import UsernameShuffleDie from './UsernameShuffleDie';
import XProfileIdentityStep from './XProfileIdentityStep';
import {
  SocialEvent,
  getXSignInFailureReason,
  isSocialOnboardingTrigger,
  useSocialScreenAnalytics,
} from '../analytics';
import SocialTermsFootnote from '../terms/SocialTermsFootnote';
import SocialTermsSheet from '../terms/SocialTermsSheet';
import {
  acceptSocialTerms,
  hasAcceptedSocialTerms,
  hasPendingSocialEntry,
  takePendingSocialEntry,
} from '../terms/socialTermsAcceptance';
import { useOpenPendingSocialPreviewTarget } from '../TraderPreviewSheet/useOpenPendingSocialPreviewTarget';
import {
  getPendingSocialPreviewTarget,
  takePendingSocialPreviewTarget,
} from '../TraderPreviewSheet/pendingSocialPreviewTarget';
import { getOnboardingExitMethod } from './utils/getOnboardingExitMethod';
import { isPendingActionResumable } from './utils/isPendingActionResumable';
import { useDispatch, useSelector } from 'react-redux';
import { storePna25Acknowledged } from '../../../../actions/legalNotices';
import {
  selectIsProfileMetricsSyncing,
  selectProfileMetricsOptInBlockReason,
} from '../../../../selectors/profileMetrics';
import HeaderStandardGlass from '../../../../component-library/components-temp/HeaderStandardGlass';
import { selectGlassHeadersEnabled } from '../../../../selectors/featureFlagController/glassHeaders';

const { DismissMethod, Interaction, Outcome, Path, Screen, Step } = SocialEvent;

const onboardingPathFor = (
  path: ProfileOnboardingPath,
): (typeof Path)[keyof typeof Path] => (path === 'x' ? Path.X : Path.MANUAL);
// Future live source: https://metamask.com/terms-of-use
/** Wait until typing pauses before asking if a handle is free. */
const USERNAME_CHECK_DEBOUNCE_MS = 400;

const EXISTING_PROFILE_LOOKUP_QUERY_KEY = [
  'social',
  'profileOnboardingExistingProfile',
] as const;

const PROFILE_ONBOARDING_SOURCE = 'SocialProfileOnboardingView';

/**
 * Report a profile-onboarding failure with `feature:social` tags. Attaches
 * `profileId` on context/extras when the session has one (not as a Sentry tag).
 *
 * Fire and forget: the profile id lookup runs in the background and nothing
 * here can throw into, or delay, the flow that failed.
 */
const reportProfileOnboardingFailure = (
  error: unknown,
  {
    operation,
    extraMessage,
    endpoint,
  }: {
    operation: string;
    extraMessage: string;
    endpoint?: SocialEndpoint;
  },
): void => {
  const report = (profileId?: string) => {
    reportSocialServiceFailure(error, {
      surface: 'profile_onboarding',
      operation,
      extraMessage,
      source: PROFILE_ONBOARDING_SOURCE,
      ...(endpoint !== undefined && { endpoint }),
      ...(profileId ? { profileId } : {}),
    });
  };

  getSocialProfileId()
    .then(report, () => report())
    .catch(() => undefined);
};

/**
 * `superseded` means a newer check started before this one finished. That is
 * not the same as the name being taken, and callers must not replace the draft.
 */
type UsernameCheckOutcome = 'available' | 'unavailable' | 'superseded';

/**
 * A server answer for one handle. `taken` is the only result that means
 * another name should be suggested; `invalid` and `error` keep the name and
 * show why it can't be claimed yet.
 */
interface UsernameAvailability {
  status: 'available' | 'taken' | 'invalid' | 'error';
  claimError: string | null;
}

const LIVE_ACTIVITY = [
  {
    id: 'jilio',
    name: 'Jilio',
    action: 'bought' as const,
    asset: 'SOL',
    emoji: '🦊',
    seconds: null,
  },
  {
    id: 'sebastian',
    name: 'Sebastian',
    action: 'sold' as const,
    asset: 'ETH',
    emoji: '🐱',
    seconds: 2,
  },
  {
    id: 'pain',
    name: 'Pain',
    action: 'bought' as const,
    asset: 'BONK',
    emoji: '😎',
    seconds: 3,
  },
];

/**
 * Step title. Grotzec Cond Bold via the marketing-moment title, which is the
 * design-system hero face and falls back when the language is not in the font.
 * DisplayLg on iOS is an 80% line (32px) with 8px of clip padding. Spacing
 * stays on the wrapper.
 */
const OnboardingTitle: React.FC<{
  children: React.ReactNode;
  className?: string;
}> = ({ children, className }) => (
  <Box className={className}>
    <MarketingMomentTitle
      variant={TextVariant.DisplayLg}
      className="w-full text-center"
    >
      {children}
    </MarketingMomentTitle>
  </Box>
);

const INTRO_TITLE_KEYS = {
  1: 'social_leaderboard.profile_onboarding.intro_title_activity',
  2: 'social_leaderboard.profile_onboarding.intro_title',
  3: 'social_leaderboard.profile_onboarding.intro_title_post',
} as const;

const INTRO_TITLE_STEPS = [1, 2, 3] as const;

/** How long the outgoing and incoming intro titles crossfade. */
const INTRO_TITLE_FADE_MS = 280;

const INTRO_TITLE_FADE_EASING = Easing.out(Easing.cubic);

const IntroTitleText: React.FC<{
  step: 1 | 2 | 3;
  testID?: string;
}> = ({ step, testID }) => (
  <MarketingMomentTitle
    variant={TextVariant.DisplayLg}
    className="w-full text-center"
    testID={testID}
  >
    {strings(INTRO_TITLE_KEYS[step])}
  </MarketingMomentTitle>
);

/**
 * Scene title. Hidden copies of the three lines are measured, and the slot
 * stays as tall as the tallest one, so a longer title or a larger text size
 * stays clear of the animation. Each line keeps its own layer. A scene change
 * fades the previous layer out and the next layer in, so the text on a layer
 * never changes while that layer is visible. The first paint and Reduce Motion
 * show the current line with no fade.
 */
const IntroStepTitle: React.FC<{ step: 1 | 2 | 3 }> = ({ step }) => {
  const tw = useTailwind();
  const reducedMotion = useReducedMotion();
  const shownStepRef = useRef(step);
  const skipFade = useRef(true);
  const measuredHeights = useRef<Partial<Record<1 | 2 | 3, number>>>({});
  const [slotHeight, setSlotHeight] = useState(0);
  const [previousStep, setPreviousStep] = useState<1 | 2 | 3 | null>(null);
  const stepOneOpacity = useSharedValue(step === 1 ? 1 : 0);
  const stepTwoOpacity = useSharedValue(step === 2 ? 1 : 0);
  const stepThreeOpacity = useSharedValue(step === 3 ? 1 : 0);
  const stepOpacity = useMemo(
    () => ({
      1: stepOneOpacity,
      2: stepTwoOpacity,
      3: stepThreeOpacity,
    }),
    [stepOneOpacity, stepTwoOpacity, stepThreeOpacity],
  );

  const handleSizerLayout = useCallback(
    (sizerStep: 1 | 2 | 3, event: LayoutChangeEvent) => {
      const nextHeight = event.nativeEvent.layout.height;
      if (measuredHeights.current[sizerStep] === nextHeight) {
        return;
      }
      measuredHeights.current[sizerStep] = nextHeight;
      const tallest = Math.max(
        ...INTRO_TITLE_STEPS.map(
          (titleStep) => measuredHeights.current[titleStep] ?? 0,
        ),
      );
      setSlotHeight((current) => (current === tallest ? current : tallest));
    },
    [],
  );

  useEffect(() => {
    if (skipFade.current) {
      skipFade.current = false;
      shownStepRef.current = step;
      return;
    }

    const outgoing = shownStepRef.current;
    if (outgoing !== step) {
      setPreviousStep(outgoing);
      shownStepRef.current = step;
    }

    const timing = {
      duration: reducedMotion ? 0 : INTRO_TITLE_FADE_MS,
      easing: INTRO_TITLE_FADE_EASING,
    };
    INTRO_TITLE_STEPS.forEach((titleStep) => {
      const target = titleStep === step ? 1 : 0;
      stepOpacity[titleStep].value = reducedMotion
        ? target
        : withTiming(target, timing);
    });
  }, [reducedMotion, step, stepOpacity]);

  const stepOneStyle = useAnimatedStyle(() => ({
    opacity: stepOneOpacity.value,
  }));
  const stepTwoStyle = useAnimatedStyle(() => ({
    opacity: stepTwoOpacity.value,
  }));
  const stepThreeStyle = useAnimatedStyle(() => ({
    opacity: stepThreeOpacity.value,
  }));
  const stepStyle = {
    1: stepOneStyle,
    2: stepTwoStyle,
    3: stepThreeStyle,
  };

  return (
    <Box
      className="relative w-full"
      style={slotHeight > 0 ? { minHeight: slotHeight } : undefined}
      testID={SocialProfileOnboardingSelectorsIDs.INTRO_TITLE_SLOT}
    >
      {INTRO_TITLE_STEPS.map((sizerStep) => (
        <Box
          key={sizerStep}
          className="absolute inset-x-0 top-0 w-full opacity-0"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          pointerEvents="none"
          onLayout={(event) => handleSizerLayout(sizerStep, event)}
          testID={`${SocialProfileOnboardingSelectorsIDs.INTRO_TITLE_SIZER}-${sizerStep}`}
        >
          <IntroTitleText step={sizerStep} />
        </Box>
      ))}
      {INTRO_TITLE_STEPS.map((titleStep) => {
        const isCurrent = titleStep === step;
        const isOutgoing = titleStep === previousStep && !isCurrent;
        return (
          <Animated.View
            key={titleStep}
            style={[
              tw.style('absolute left-0 right-0 top-0'),
              stepStyle[titleStep],
            ]}
            accessibilityElementsHidden={!isCurrent}
            importantForAccessibility={
              isCurrent ? 'auto' : 'no-hide-descendants'
            }
            pointerEvents="none"
            testID={
              isCurrent
                ? SocialProfileOnboardingSelectorsIDs.INTRO_TITLE_INCOMING
                : isOutgoing
                  ? SocialProfileOnboardingSelectorsIDs.INTRO_TITLE_OUTGOING
                  : undefined
            }
          >
            <IntroTitleText
              step={titleStep}
              testID={
                isCurrent
                  ? SocialProfileOnboardingSelectorsIDs.INTRO_TITLE
                  : undefined
              }
            />
          </Animated.View>
        );
      })}
    </Box>
  );
};

/**
 * "Connect [X logo] account". The logo stands in for the word X, so the
 * label is built from parts instead of one string. The button's text color
 * only reaches string children, so the parts set the primary inverse color.
 */
const ConnectXLabel: React.FC = () => (
  <Box
    flexDirection={BoxFlexDirection.Row}
    alignItems={BoxAlignItems.Center}
    gap={1}
  >
    <Text
      variant={TextVariant.BodyMd}
      fontWeight={FontWeight.Medium}
      color={TextColor.PrimaryInverse}
    >
      {strings('social_leaderboard.profile_onboarding.connect_x_before_logo')}
    </Text>
    <Icon
      name={IconName.X}
      size={IconSize.Md}
      color={IconColor.PrimaryInverse}
      testID={SocialProfileOnboardingSelectorsIDs.CONNECT_X_LOGO}
    />
    <Text
      variant={TextVariant.BodyMd}
      fontWeight={FontWeight.Medium}
      color={TextColor.PrimaryInverse}
    >
      {strings('social_leaderboard.profile_onboarding.connect_x_after_logo')}
    </Text>
  </Box>
);

const LiveActivityFallback: React.FC = () => (
  <Box
    className="flex-1 justify-center px-8"
    gap={3}
    testID={SocialProfileOnboardingSelectorsIDs.INTRO_FALLBACK}
  >
    <Box
      flexDirection={BoxFlexDirection.Row}
      alignItems={BoxAlignItems.Center}
      gap={2}
      className="px-2"
    >
      <Box className="size-2 rounded-full bg-error-default" />
      <Text variant={TextVariant.BodySm} color={TextColor.TextAlternative}>
        {strings('social_leaderboard.profile_onboarding.live_activity')}
      </Text>
    </Box>
    {LIVE_ACTIVITY.map((trade) => (
      <Box
        key={trade.id}
        flexDirection={BoxFlexDirection.Row}
        alignItems={BoxAlignItems.Center}
        gap={2}
        className="rounded-full bg-muted px-3 py-2"
      >
        <Text variant={TextVariant.BodyLg}>{trade.emoji}</Text>
        <Text variant={TextVariant.BodyMd} fontWeight={FontWeight.Medium}>
          {trade.name}
        </Text>
        <Text
          variant={TextVariant.BodyMd}
          color={
            trade.action === 'bought'
              ? TextColor.SuccessDefault
              : TextColor.ErrorDefault
          }
        >
          {strings(`social_leaderboard.profile_onboarding.${trade.action}`)}
        </Text>
        <Text variant={TextVariant.BodyMd} fontWeight={FontWeight.Medium}>
          {trade.asset}
        </Text>
        <Box className="flex-1" />
        <Text variant={TextVariant.BodySm} color={TextColor.TextAlternative}>
          {trade.seconds == null
            ? strings('social_leaderboard.profile_onboarding.just_now')
            : strings('social_leaderboard.profile_onboarding.seconds_ago', {
                count: trade.seconds,
              })}
        </Text>
      </Box>
    ))}
  </Box>
);

const ReadyCardFallback: React.FC<{
  avatarPresetId: string | null | undefined;
  avatarBackgroundId: string | null | undefined;
  imageUrl?: string | null;
  handle: string;
  isVerified: boolean;
}> = ({ avatarPresetId, avatarBackgroundId, imageUrl, handle, isVerified }) => (
  <>
    <Text className="absolute left-6 top-6" variant={TextVariant.HeadingLg}>
      🦊
    </Text>
    <Text className="absolute right-8 top-10" variant={TextVariant.HeadingMd}>
      ✨
    </Text>
    <Text
      className="absolute bottom-16 left-10"
      variant={TextVariant.HeadingMd}
    >
      🐱
    </Text>
    <Box
      alignItems={BoxAlignItems.Center}
      className="pt-10"
      testID={SocialProfileOnboardingSelectorsIDs.READY_FALLBACK}
    >
      <Box className="mb-2 rounded-full bg-success-muted px-4 py-2">
        <Text variant={TextVariant.BodyMd} fontWeight={FontWeight.Medium}>
          {strings('social_leaderboard.profile_onboarding.hi')}
        </Text>
      </Box>
      <Box className="rounded-full border-4 border-success-default p-1">
        <ProfileAvatar
          imageUrl={imageUrl}
          avatarPresetId={avatarPresetId}
          avatarBackgroundId={avatarBackgroundId}
          size="xl"
        />
      </Box>
      <Box
        flexDirection={BoxFlexDirection.Row}
        alignItems={BoxAlignItems.Center}
        gap={2}
        className="pt-3"
      >
        <Text
          variant={TextVariant.BodyMd}
          testID={SocialProfileOnboardingSelectorsIDs.READY_HANDLE}
        >
          @{handle}
        </Text>
        {isVerified ? (
          <ProfileVerifiedBadge
            testID={SocialProfileOnboardingSelectorsIDs.READY_VERIFIED_BADGE}
          />
        ) : null}
      </Box>
    </Box>
  </>
);

const SocialProfileOnboardingView: React.FC = () => {
  const isGlassHeader = useSelector(selectGlassHeadersEnabled) === true;
  const isFocused = useIsFocused();
  const navigation = useNavigation<AppStackNavigationProp>();
  const route =
    useRoute<RouteProp<RootStackParamList, 'SocialProfileOnboardingView'>>();
  const tw = useTailwind();
  const insets = useSafeAreaInsets();
  // Zero the insets this screen already accounts for. MarketingMoment pads
  // from this context, so a second top or bottom inset would lift the actions.
  const introInsets = useMemo(
    () => ({ top: 0, bottom: 0, left: insets.left, right: insets.right }),
    [insets.left, insets.right],
  );
  const {
    accounts,
    unsupportedAccounts,
    isLoading: isVerifiedAccountsLoading,
  } = useVerifiedLinkableSocialAccounts();
  const { playSelection } = useHaptics();
  const {
    profile: controllerProfile,
    checkUsernameAvailability,
    checkDisplayNameValidity,
    createProfile,
    updateProfile,
    fetchAndUpdateProfile,
  } = useProfileController();
  const isTermsOnlyRoute = route.params?.termsOnly === true;
  const openPendingSocialPreviewTarget = useOpenPendingSocialPreviewTarget();
  // Set once this run hands the tapped action back to its caller.
  const resumedTappedActionRef = useRef(false);
  // A trader preview link and a tapped reaction are only opened by this
  // onboarding run. Leaving without finishing drops them, so a later onboarding
  // is not redirected and the reaction menu does not open out of the blue. A
  // resumed reaction is opened by its feed row, so it is kept.
  useEffect(
    () => () => {
      takePendingSocialPreviewTarget('onboarding');
      if (!resumedTappedActionRef.current) {
        clearPendingReactionResume();
      }
    },
    [],
  );
  // The entry gates only read ProfileController, which is empty on a fresh
  // install until the profile is fetched. Ask the server before offering to
  // create one, so an existing profile is never replaced.
  const existingProfileLookup = useQuery({
    queryKey: EXISTING_PROFILE_LOOKUP_QUERY_KEY,
    queryFn: async () =>
      lookUpExistingSocialProfile(
        await getSocialProfileId(),
        fetchAndUpdateProfile,
      ),
    enabled: !isTermsOnlyRoute,
    staleTime: 0,
    gcTime: 0,
    refetchOnMount: 'always',
    retry: false,
  });
  const isCheckingExistingProfile =
    !isTermsOnlyRoute && existingProfileLookup.isPending;
  const existingProfileLookupResult = existingProfileLookup.data;
  // TSA-1925: the treatment skips the intro and opens on the username step.
  // The terms-only route keeps the intro behind its sheet, and an existing
  // profile or a terms-only visit is not an exposure to the experiment.
  const { variant: onboardingVariant } = useABTest(
    SOCIAL_ONBOARDING_AB_KEY,
    SOCIAL_ONBOARDING_VARIANTS,
    {
      ...SOCIAL_ONBOARDING_EXPOSURE_METADATA,
      trackExposure:
        !isTermsOnlyRoute &&
        !isCheckingExistingProfile &&
        existingProfileLookupResult !== 'found',
    },
  );
  const skipIntro = onboardingVariant.skipIntro && !isTermsOnlyRoute;
  // Variant B: the contextual gate sheet already named the action and took the
  // choice between X and creating a profile by hand. Onboarding starts there.
  const fromGateSheet = route.params?.entry === 'gate_sheet' && skipIntro;
  const gateSheetPath = fromGateSheet ? route.params?.path : undefined;
  // Set while this screen hands the tapped action back to the gate sheet, so
  // the unmount cleanups keep it for the sheet.
  const reopenedGateSheetRef = useRef(false);
  const entryStep: ProfileOnboardingStep = skipIntro ? 'username' : 'intro';
  const entryAnalyticsStep = skipIntro ? Step.USERNAME : Step.INTRO;
  const [step, setStep] = useState<ProfileOnboardingStep>(entryStep);
  const [introSceneStep, setIntroSceneStep] = useState<1 | 2 | 3>(1);
  const handleIntroSceneStep = useCallback((nextStep: number) => {
    if (nextStep === 1 || nextStep === 2 || nextStep === 3) {
      setIntroSceneStep(nextStep);
    }
  }, []);
  const [draft, setDraft] = useState<ProfileOnboardingDraft>(
    createInitialOnboardingDraft,
  );
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [usernameClaimError, setUsernameClaimError] = useState<string | null>(
    null,
  );
  const [displayNameError, setDisplayNameError] = useState<string | null>(null);
  const displayNameCheckId = useRef(0);

  useEffect(() => {
    displayNameCheckId.current += 1;
    setDisplayNameError(null);
  }, [draft.displayName]);

  // VoiceOver keeps focus on Continue and ignores accessibilityLiveRegion, so
  // announce the error explicitly. TalkBack reads the alert live region.
  useEffect(() => {
    if (!displayNameError) {
      return;
    }
    AccessibilityInfo.announceForAccessibility(displayNameError);
  }, [displayNameError]);
  const [finishError, setFinishError] = useState<string | null>(null);
  // Path the user picked while the terms sheet is open; null when it is closed.
  const [pendingTermsPath, setPendingTermsPath] =
    useState<ProfileOnboardingPath | null>(null);
  const [pendingTermsOnly, setPendingTermsOnly] = useState(isTermsOnlyRoute);
  // Treatment only: the footnote link opens the terms for reading.
  const [isTermsLinkOpen, setIsTermsLinkOpen] = useState(false);
  const rivePaused =
    !isFocused ||
    Boolean(pendingTermsPath || pendingTermsOnly || isTermsLinkOpen);
  const [connectXError, setConnectXError] = useState<string | null>(null);
  // Same as the display name error: VoiceOver ignores the live region, so
  // announce a failed X connection explicitly.
  useEffect(() => {
    if (!connectXError) {
      return;
    }
    AccessibilityInfo.announceForAccessibility(connectXError);
  }, [connectXError]);
  const [isConnectingX, setIsConnectingX] = useState(false);
  const [profileCreated, setProfileCreated] = useState(false);
  const isProfileCreatedAndVerified =
    profileCreated && controllerProfile?.verified === true;
  const analyticsStep = step === 'x-identity' ? Step.X_IDENTITY : step;
  // The gated action that sent the user here. Rides on the screen view, every
  // interaction in onboarding and onboarding_completed.
  const routeTrigger = route.params?.trigger;
  const onboardingTrigger = isSocialOnboardingTrigger(routeTrigger)
    ? routeTrigger
    : undefined;
  const triggerProperties = useMemo(
    () =>
      onboardingTrigger ? { onboarding_trigger: onboardingTrigger } : undefined,
    [onboardingTrigger],
  );
  const trackInteraction = useSocialScreenAnalytics(Screen.PROFILE_ONBOARDING, {
    step: analyticsStep,
    properties: triggerProperties,
  });
  const usernameCheckId = useRef(0);
  const usernameCheckTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const profileCreatedRef = useRef(false);
  /** True once connectX resolves; cleared on disconnect or profile creation. */
  const xLinkedRef = useRef(false);
  /** Fingerprint of the profile already stored on the server. */
  const serverProfileFingerprintRef = useRef<string | null>(null);
  /** Last ineligible draft fingerprint that already emitted a failed claim. */
  const trackedIneligibleFingerprintRef = useRef<string | null>(null);
  /** The account step already reported its selected account to analytics. */
  const linkedAccountSelectionTrackedRef = useRef(false);
  const syncPromiseRef = useRef<Promise<void> | null>(null);
  const pendingDisconnectRef = useRef<Promise<void> | null>(null);
  const startSyncRef = useRef<() => Promise<void>>(async () => undefined);
  const connectAbortRef = useRef<AbortController | null>(null);
  const draftRef = useRef(draft);
  const accountsRef = useRef(accounts);
  const stepRef = useRef(step);
  const previousStepRef = useRef(step);
  const createProfileRef = useRef(createProfile);
  const updateProfileRef = useRef(updateProfile);
  const fetchAndUpdateProfileRef = useRef(fetchAndUpdateProfile);
  const existingProfileLookupResultRef = useRef(existingProfileLookupResult);
  const trackInteractionRef = useRef(trackInteraction);
  const analytics = useAnalytics();
  const analyticsRef = useRef(analytics);
  analyticsRef.current = analytics;
  const dispatch = useDispatch();
  // Wallets without the PNA25 flag can't sync. Fixed per visit so the sentence
  // stays after accepting. The terms-only route has no account step.
  const optInBlockReason = useSelector(selectProfileMetricsOptInBlockReason);
  const [showsPrivacyNotice] = useState(
    optInBlockReason === 'pna25_not_acknowledged' && !isTermsOnlyRoute,
  );
  const hasAcknowledgedPrivacyNoticeRef = useRef(false);
  const isProfileMetricsSyncing = useSelector(selectIsProfileMetricsSyncing);
  const verification = useAccountVerification({
    isBackgroundSyncing: isProfileMetricsSyncing,
    onStarted: ({ isRetry }) =>
      trackInteractionRef.current(Interaction.ACCOUNT_VERIFICATION_STARTED, {
        is_retry: isRetry,
      }),
    onSettled: (settled) =>
      trackInteractionRef.current(Interaction.ACCOUNT_VERIFICATION_COMPLETED, {
        outcome:
          settled.status === 'succeeded' ? Outcome.SUCCESS : Outcome.FAILED,
        verification_status: settled.status,
        ...(settled.failureReason && {
          verification_failure_reason: settled.failureReason,
        }),
        verification_duration_ms: settled.durationMs,
        verification_attempted_account_count: settled.attemptedAccountCount,
        verification_submitted_account_count: settled.submittedAccountCount,
      }),
  });
  const { start: startAccountVerification } = verification;
  /** The exit was already reported, so a second signal must not repeat it. */
  const exitTrackedRef = useRef(false);
  draftRef.current = draft;
  accountsRef.current = accounts;
  stepRef.current = step;
  createProfileRef.current = createProfile;
  updateProfileRef.current = updateProfile;
  fetchAndUpdateProfileRef.current = fetchAndUpdateProfile;
  existingProfileLookupResultRef.current = existingProfileLookupResult;
  trackInteractionRef.current = trackInteraction;

  const clearUsernameCheckTimer = useCallback(() => {
    if (usernameCheckTimer.current) {
      clearTimeout(usernameCheckTimer.current);
      usernameCheckTimer.current = null;
    }
  }, []);

  useEffect(() => clearUsernameCheckTimer, [clearUsernameCheckTimer]);

  useEffect(() => {
    // `draft.path` defaults to manual before the intro choice, so the path is
    // only reported once the user has passed the intro step.
    trackInteraction(
      Interaction.STEP_VIEWED,
      analyticsStep === Step.INTRO
        ? undefined
        : { path: onboardingPathFor(draftRef.current.path) },
    );
  }, [analyticsStep, trackInteraction]);

  useEffect(() => {
    if (pendingTermsOnly) {
      trackInteraction(Interaction.SHEET_DISPLAYED, { step: Step.TERMS });
    }
  }, [pendingTermsOnly, trackInteraction]);

  const resumePendingEntry = useCallback((): boolean => {
    const openPendingEntry = takePendingSocialEntry();
    if (!openPendingEntry) {
      return false;
    }
    resumedTappedActionRef.current = true;
    navigation.goBack();
    openPendingEntry();
    return true;
  }, [navigation]);

  const isDeeplinkEntry =
    onboardingTrigger === SocialEvent.OnboardingTrigger.DEEPLINK;

  // An existing profile skips creation. An older accepted terms version still
  // has to be accepted again, so that case keeps only the terms sheet.
  const openExistingProfile = useCallback(() => {
    if (hasAcceptedSocialTerms()) {
      if (isDeeplinkEntry && resumePendingEntry()) {
        return;
      }
      finishProfileOnboardingToSocialTab(navigation);
      return;
    }
    setPendingTermsOnly(true);
  }, [isDeeplinkEntry, navigation, resumePendingEntry]);

  useEffect(() => {
    if (
      existingProfileLookupResult !== 'found' ||
      stepRef.current !== entryStep
    ) {
      return;
    }
    openExistingProfile();
  }, [entryStep, existingProfileLookupResult, openExistingProfile]);

  useEffect(() => {
    setDraft((current) => withEligibleLinkedAccount(current, accounts));
  }, [accounts]);

  // Analytics only. The account is preselected long before the account step,
  // so report it once when that step shows it, unless the user picked first.
  useEffect(() => {
    if (
      step !== 'account' ||
      !draft.linkedAccountId ||
      linkedAccountSelectionTrackedRef.current
    ) {
      return;
    }
    linkedAccountSelectionTrackedRef.current = true;
    trackInteractionRef.current(Interaction.LINKED_ACCOUNT_SELECTED, {
      path: onboardingPathFor(draft.path),
      step: Step.ACCOUNT,
    });
  }, [draft.linkedAccountId, draft.path, step]);

  const cancelConnectX = useCallback(() => {
    connectAbortRef.current?.abort();
    connectAbortRef.current = null;
  }, []);

  useEffect(() => cancelConnectX, [cancelConnectX]);

  // A declined entry must not run after a later, unrelated onboarding.
  useEffect(
    () => () => {
      if (!reopenedGateSheetRef.current) {
        takePendingSocialEntry();
      }
    },
    [],
  );

  const handleClose = useCallback(() => {
    cancelConnectX();
    setIsConnectingX(false);
    exitTrackedRef.current = true;
    trackInteraction(Interaction.BUTTON_CLICKED, {
      outcome: Outcome.DISMISSED,
      dismiss_method: DismissMethod.CLOSE_BUTTON,
    });
    // If X was connected but the profile was never submitted, clean up the
    // orphaned x_profiles row so the user can re-link on a future onboarding.
    if (xLinkedRef.current && !profileCreatedRef.current) {
      xLinkedRef.current = false;
      disconnectXAccount().catch(() => undefined);
    }
    navigation.goBack();
  }, [cancelConnectX, navigation, trackInteraction]);

  // Swipe-back and the Android back button leave without touching a button, so
  // read how the screen is being removed instead.
  useEffect(
    () =>
      navigation.addListener('beforeRemove', (event) => {
        if (exitTrackedRef.current) {
          return;
        }
        const dismissMethod = getOnboardingExitMethod(
          event.data.action,
          Platform.OS,
        );
        if (!dismissMethod) {
          return;
        }
        exitTrackedRef.current = true;
        trackInteractionRef.current(Interaction.BUTTON_CLICKED, {
          outcome: Outcome.DISMISSED,
          dismiss_method: dismissMethod,
        });
        // If X was connected but the profile was never submitted, clean up the
        // orphaned x_profiles row so the user can re-link on a future onboarding.
        if (xLinkedRef.current && !profileCreatedRef.current) {
          xLinkedRef.current = false;
          disconnectXAccount().catch(() => undefined);
        }
      }),
    [navigation],
  );

  const reopenGateSheet = useCallback(() => {
    if (!onboardingTrigger) {
      navigation.goBack();
      return;
    }
    cancelConnectX();
    setIsConnectingX(false);
    // If X was connected but the profile was never submitted, clean up before
    // returning to the sheet so the user can re-link on a future attempt.
    if (xLinkedRef.current && !profileCreatedRef.current) {
      xLinkedRef.current = false;
      disconnectXAccount().catch(() => undefined);
    }
    // Not a dismissal, and the tapped action stays held for the sheet.
    exitTrackedRef.current = true;
    resumedTappedActionRef.current = true;
    reopenedGateSheetRef.current = true;
    navigation.dispatch(
      StackActions.replace(Routes.SOCIAL.PROFILE_GATE_SHEET, {
        trigger: onboardingTrigger,
        ...(route.params?.targetUsername
          ? { targetUsername: route.params.targetUsername }
          : {}),
      }),
    );
  }, [cancelConnectX, navigation, onboardingTrigger, route.params]);
  const reopenGateSheetRef = useRef(reopenGateSheet);
  reopenGateSheetRef.current = reopenGateSheet;

  const handleBack = useCallback(() => {
    if (fromGateSheet && stepRef.current === 'x-identity') {
      reopenGateSheet();
      return;
    }
    if (skipIntro && stepRef.current === 'x-identity') {
      // Back from the X identity returns to the manual form, not an intro.
      // Clean up the X link before switching paths: startManualOnboarding
      // clears draft.path so the later close/swipe-back check would miss it.
      if (xLinkedRef.current && !profileCreatedRef.current) {
        xLinkedRef.current = false;
        pendingDisconnectRef.current = disconnectXAccount().catch(
          () => undefined,
        );
      }
      setUsernameClaimError(null);
      setDraft((current) => startManualOnboarding(current));
    }
    setStep((current) => {
      switch (current) {
        case 'username':
        case 'x-identity':
          return entryStep;
        case 'avatar':
          return draft.path === 'x' ? 'x-identity' : 'username';
        case 'account':
          return draft.path === 'x' ? 'x-identity' : 'avatar';
        case 'ready':
          return 'account';
        default:
          return current;
      }
    });
  }, [draft.path, entryStep, fromGateSheet, reopenGateSheet, skipIntro]);

  const applyUsername = useCallback((username: string) => {
    setUsernameClaimError(null);
    setDraft((current) => ({
      ...current,
      username,
      displayName: current.displayNameEdited
        ? current.displayName
        : displayNameFromUsername(username),
    }));
  }, []);

  const fetchUsernameAvailability = useCallback(
    async (username: string): Promise<UsernameAvailability> => {
      try {
        const availability = await checkUsernameAvailability(username);
        switch (getHandleAvailabilityRejection(availability)) {
          case null:
            return { status: 'available', claimError: null };
          case 'invalidFormat':
            return {
              status: 'invalid',
              claimError: strings(
                'social_leaderboard.profile_onboarding.username_invalid',
              ),
            };
          case 'reserved':
            return {
              status: 'taken',
              claimError: strings(
                'social_leaderboard.profile_onboarding.username_reserved',
              ),
            };
          default:
            return {
              status: 'taken',
              claimError: strings(
                'social_leaderboard.profile_onboarding.username_unavailable',
              ),
            };
        }
      } catch (error) {
        reportProfileOnboardingFailure(error, {
          operation: 'check_username',
          extraMessage: 'Profile onboarding username availability check failed',
          endpoint: 'check_username',
        });
        return {
          status: 'error',
          claimError: strings(
            'social_leaderboard.profile_onboarding.username_check_error',
          ),
        };
      }
    },
    [checkUsernameAvailability],
  );

  const checkHandle = useCallback(
    async (username: string): Promise<UsernameCheckOutcome> => {
      const requestId = ++usernameCheckId.current;
      const { status, claimError } = await fetchUsernameAvailability(username);
      if (requestId !== usernameCheckId.current) {
        return 'superseded';
      }
      setUsernameClaimError(claimError);
      return status === 'available' ? 'available' : 'unavailable';
    },
    [fetchUsernameAvailability],
  );

  const scheduleUsernameCheck = useCallback(
    (username: string) => {
      clearUsernameCheckTimer();
      // Any edit makes in-flight checks stale, including a shuffle that has
      // not shown its name yet.
      usernameCheckId.current += 1;
      if (getUsernameStatus(username) !== 'available') {
        setUsernameClaimError(null);
        return;
      }
      usernameCheckTimer.current = setTimeout(() => {
        checkHandle(username).catch(() => undefined);
      }, USERNAME_CHECK_DEBOUNCE_MS);
    },
    [checkHandle, clearUsernameCheckTimer],
  );

  const handleUsernameChange = useCallback(
    (value: string) => {
      const username = value.replace(/^@+/, '');
      applyUsername(username);
      scheduleUsernameCheck(normalizeUsername(username));
    },
    [applyUsername, scheduleUsernameCheck],
  );

  const handleShuffleUsername = useCallback(() => {
    clearUsernameCheckTimer();
    trackInteraction(Interaction.USERNAME_SHUFFLED);
    // Check the suggestion before showing it, so one tap shows one name. A
    // superseded check means the user typed or continued in the meantime, and
    // the draft must stay as they left it.
    const requestId = ++usernameCheckId.current;
    const claimGeneratedUsername = async () => {
      const username = generateUsername();
      const { status, claimError } = await fetchUsernameAvailability(username);
      if (requestId !== usernameCheckId.current) {
        return;
      }
      if (status === 'taken') {
        const numberedUsername = generateUsernameWithNumber();
        applyUsername(numberedUsername);
        await checkHandle(numberedUsername);
        return;
      }
      applyUsername(username);
      setUsernameClaimError(claimError);
    };
    claimGeneratedUsername().catch(() => undefined);
  }, [
    applyUsername,
    checkHandle,
    clearUsernameCheckTimer,
    fetchUsernameAvailability,
    trackInteraction,
  ]);

  const checkDisplayName = useCallback(
    async (displayName: string): Promise<boolean> => {
      const requestId = ++displayNameCheckId.current;
      const error = await getDisplayNameError(
        displayName,
        checkDisplayNameValidity,
      );
      if (requestId !== displayNameCheckId.current) {
        return false;
      }
      setDisplayNameError(error);
      return error === null;
    },
    [checkDisplayNameValidity],
  );

  const handleDisplayNameChange = useCallback((value: string) => {
    setDraft((current) => ({
      ...current,
      displayName: value,
      displayNameEdited: true,
    }));
  }, []);

  const handleAvatarSelect = useCallback(
    (presetId: string) => {
      trackInteraction(Interaction.AVATAR_CHANGED);
      setDraft((current) => ({ ...current, avatarPresetId: presetId }));
    },
    [trackInteraction],
  );

  const handleAvatarBackgroundSelect = useCallback(
    (backgroundId: string) => {
      trackInteraction(Interaction.AVATAR_CHANGED);
      setDraft((current) => ({ ...current, avatarBackgroundId: backgroundId }));
    },
    [trackInteraction],
  );

  const startManualPath = useCallback(() => {
    setUsernameClaimError(null);
    setDraft((current) => startManualOnboarding(current));
    setStep('username');
  }, []);

  const beginConnectX = useCallback(() => {
    playSelection().catch(() => undefined);
    cancelConnectX();
    const controller = new AbortController();
    connectAbortRef.current = controller;
    setConnectXError(null);
    setIsConnectingX(true);
    const connect = async () => {
      if (pendingDisconnectRef.current) {
        await pendingDisconnectRef.current;
        pendingDisconnectRef.current = null;
      }
      if (controller.signal.aborted) {
        return;
      }
      try {
        const xProfile = await connectX({ signal: controller.signal });
        if (controller.signal.aborted) {
          return;
        }
        trackInteraction(Interaction.X_SIGN_IN, {
          path: Path.X,
          outcome: Outcome.SUCCESS,
          step: entryAnalyticsStep,
        });
        setDraft((current) =>
          applyXOnboardingProfile(current, {
            username: xProfile.username,
            displayName: xProfile.displayName,
            avatarUrl: xProfile.avatarUrl || null,
          }),
        );
        xLinkedRef.current = true;
        setStep('x-identity');
      } catch (error) {
        if (controller.signal.aborted) {
          // If the backend linked before the abort was detected, an x_profiles
          // row exists but xLinkedRef is still false so the close-path cleanup
          // won't run. A spurious disconnect when nothing was linked is safe —
          // the 404 is swallowed by .catch.
          pendingDisconnectRef.current = disconnectXAccount().catch(
            () => undefined,
          );
          return;
        }
        const isUserCancelled =
          error instanceof XAuthError &&
          error.type === XAuthErrorType.UserCancelled;
        if (isUserCancelled) {
          trackInteraction(Interaction.X_SIGN_IN, {
            path: Path.X,
            outcome: Outcome.CANCELLED,
            step: entryAnalyticsStep,
          });
          if (fromGateSheet) {
            // Cancelling X brings back the sheet that offered it.
            reopenGateSheetRef.current();
          }
          return;
        }
        trackInteraction(Interaction.X_SIGN_IN, {
          path: Path.X,
          outcome: Outcome.FAILED,
          step: entryAnalyticsStep,
          failure_reason: getXSignInFailureReason(error),
        });
        reportProfileOnboardingFailure(error, {
          operation: 'connect_x',
          extraMessage: 'Profile onboarding X connect failed',
          endpoint: 'connect_x',
        });
        setConnectXError(
          error instanceof XAuthError
            ? getXConnectError(error)
            : strings('social_leaderboard.profile_onboarding.connect_x_error'),
        );
      } finally {
        if (connectAbortRef.current === controller) {
          connectAbortRef.current = null;
        }
        if (!controller.signal.aborted) {
          setIsConnectingX(false);
        }
      }
    };
    connect().catch(() => undefined);
  }, [
    cancelConnectX,
    entryAnalyticsStep,
    fromGateSheet,
    playSelection,
    trackInteraction,
  ]);

  /**
   * Acknowledges the Privacy Notice and starts account verification. Once per
   * visit, only when the sentence was shown.
   */
  const acknowledgePrivacyNotice = useCallback(() => {
    if (!showsPrivacyNotice || hasAcknowledgedPrivacyNoticeRef.current) {
      return;
    }
    hasAcknowledgedPrivacyNoticeRef.current = true;
    dispatch(storePna25Acknowledged());
    trackInteractionRef.current(Interaction.PRIVACY_NOTICE_ACKNOWLEDGED);
    startAccountVerification();
  }, [dispatch, showsPrivacyNotice, startAccountVerification]);

  /**
   * Treatment only. Continuing under the terms footnote accepts the terms. The
   * `Terms` success click is what the Social Terms Accepted milestone listens
   * to, so the sheet path and this one report the same way.
   */
  const acceptTermsFromFootnote = useCallback(
    (path: ProfileOnboardingPath) => {
      if (hasAcceptedSocialTerms()) {
        return;
      }
      acceptSocialTerms().catch(() => undefined);
      trackInteraction(Interaction.BUTTON_CLICKED, {
        outcome: Outcome.SUCCESS,
        step: Step.TERMS,
        path: onboardingPathFor(path),
      });
    },
    [trackInteraction],
  );

  const requestPath = useCallback(
    (path: ProfileOnboardingPath) => {
      acknowledgePrivacyNotice();
      trackInteraction(Interaction.BUTTON_CLICKED, {
        step: entryAnalyticsStep,
        path: onboardingPathFor(path),
      });
      if (skipIntro) {
        // The footnote under the action is the consent, so no sheet opens.
        acceptTermsFromFootnote(path);
        if (path === 'x') {
          beginConnectX();
        } else {
          playSelection().catch(() => undefined);
          startManualPath();
        }
        return;
      }
      if (hasAcceptedSocialTerms()) {
        if (path === 'x') {
          beginConnectX();
        } else {
          playSelection().catch(() => undefined);
          startManualPath();
        }
        return;
      }
      playSelection().catch(() => undefined);
      trackInteraction(Interaction.SHEET_DISPLAYED, {
        step: Step.TERMS,
        path: onboardingPathFor(path),
      });
      setPendingTermsPath(path);
    },
    [
      acceptTermsFromFootnote,
      acknowledgePrivacyNotice,
      beginConnectX,
      entryAnalyticsStep,
      playSelection,
      skipIntro,
      startManualPath,
      trackInteraction,
    ],
  );

  const handleConnectX = useCallback(() => requestPath('x'), [requestPath]);

  // Variant B. The sheet's button was the consent, so record it as the
  // footnote would, and start X straight away when that was the choice. Waits
  // for the existing-profile lookup, which skips creation entirely.
  const gateSheetEntryHandledRef = useRef(false);
  useEffect(() => {
    if (
      !fromGateSheet ||
      gateSheetEntryHandledRef.current ||
      isCheckingExistingProfile ||
      existingProfileLookupResult === 'found'
    ) {
      return;
    }
    gateSheetEntryHandledRef.current = true;
    acknowledgePrivacyNotice();
    acceptTermsFromFootnote(gateSheetPath === 'x' ? 'x' : 'manual');
    if (gateSheetPath === 'x') {
      trackInteraction(Interaction.BUTTON_CLICKED, {
        step: entryAnalyticsStep,
        path: Path.X,
      });
      beginConnectX();
    }
  }, [
    acceptTermsFromFootnote,
    acknowledgePrivacyNotice,
    beginConnectX,
    entryAnalyticsStep,
    existingProfileLookupResult,
    fromGateSheet,
    gateSheetPath,
    isCheckingExistingProfile,
    trackInteraction,
  ]);

  const handleCreateManually = useCallback(
    () => requestPath('manual'),
    [requestPath],
  );

  const handleTermsAgree = useCallback(() => {
    if (!pendingTermsPath && !pendingTermsOnly) {
      return;
    }
    trackInteraction(Interaction.BUTTON_CLICKED, {
      outcome: Outcome.SUCCESS,
      step: Step.TERMS,
      ...(pendingTermsPath
        ? { path: onboardingPathFor(pendingTermsPath) }
        : {}),
    });
    acceptSocialTerms().catch(() => undefined);
    if (pendingTermsOnly) {
      setPendingTermsOnly(false);
      // The termsOnly route is pushed by a Social entry gate that expects to
      // return to its caller. An existing profile found on open has no caller
      // to return to, so it opens the Social tab instead.
      if (openPendingSocialPreviewTarget(navigation)) {
        return;
      }
      if (isDeeplinkEntry && resumePendingEntry()) {
        return;
      }
      if (isTermsOnlyRoute) {
        const openPendingEntry = takePendingSocialEntry();
        resumedTappedActionRef.current = openPendingEntry !== undefined;
        navigation.goBack();
        openPendingEntry?.();
      } else {
        finishProfileOnboardingToSocialTab(navigation);
      }
      return;
    }
    const path = pendingTermsPath;
    setPendingTermsPath(null);
    if (path === 'x') {
      beginConnectX();
    } else {
      startManualPath();
    }
  }, [
    beginConnectX,
    isDeeplinkEntry,
    isTermsOnlyRoute,
    navigation,
    openPendingSocialPreviewTarget,
    pendingTermsOnly,
    pendingTermsPath,
    resumePendingEntry,
    startManualPath,
    trackInteraction,
  ]);

  const handleTermsClose = useCallback(() => {
    const termsProperties = {
      step: Step.TERMS,
      ...(pendingTermsPath
        ? { path: onboardingPathFor(pendingTermsPath) }
        : {}),
    };
    // Closing the sheet is the user declining the terms.
    trackInteraction(Interaction.BUTTON_CLICKED, {
      outcome: Outcome.DECLINED,
      ...termsProperties,
    });
    trackInteraction(Interaction.SHEET_DISMISSED, {
      outcome: Outcome.DISMISSED,
      ...termsProperties,
    });
    if (pendingTermsOnly) {
      setPendingTermsOnly(false);
      navigation.goBack();
      return;
    }
    setPendingTermsPath(null);
  }, [navigation, pendingTermsOnly, pendingTermsPath, trackInteraction]);

  const handleOpenTermsLink = useCallback(() => {
    playSelection().catch(() => undefined);
    trackInteraction(Interaction.SHEET_DISPLAYED, { step: Step.TERMS });
    setIsTermsLinkOpen(true);
  }, [playSelection, trackInteraction]);

  const handleTermsLinkAgree = useCallback(() => {
    // Reading and agreeing here is the acceptance. Continuing afterwards finds
    // the terms accepted and reports nothing, so report the `Terms` success
    // click now. Reopening the sheet later does not report it again.
    if (!hasAcceptedSocialTerms()) {
      trackInteraction(Interaction.BUTTON_CLICKED, {
        outcome: Outcome.SUCCESS,
        step: Step.TERMS,
      });
    }
    acceptSocialTerms().catch(() => undefined);
    setIsTermsLinkOpen(false);
  }, [trackInteraction]);

  const handleOpenPrivacyNotice = useCallback(() => {
    playSelection().catch(() => undefined);
    Linking.openURL(CONSENSYS_PRIVACY_POLICY).catch(() => undefined);
  }, [playSelection]);

  const handleTermsLinkClose = useCallback(() => {
    trackInteraction(Interaction.SHEET_DISMISSED, {
      outcome: Outcome.DISMISSED,
      step: Step.TERMS,
    });
    setIsTermsLinkOpen(false);
  }, [trackInteraction]);

  const handleToggleXUsername = useCallback(
    (enabled: boolean) => {
      playSelection().catch(() => undefined);
      setUsernameClaimError(null);
      trackInteraction(Interaction.PROFILE_EDITED, {
        step: Step.X_IDENTITY,
        path: Path.X,
        uses_x_username: enabled,
      });
      if (enabled) {
        clearUsernameCheckTimer();
        usernameCheckId.current += 1;
        setDraft((current) => ({
          ...current,
          useXUsername: true,
          username: current.xUsername ?? current.username,
        }));
        return;
      }

      const nextUsername =
        draft.username === draft.xUsername
          ? generateUsername()
          : draft.username;
      setDraft((current) => ({
        ...current,
        useXUsername: false,
        username: nextUsername,
      }));
      scheduleUsernameCheck(normalizeUsername(nextUsername));
    },
    [
      clearUsernameCheckTimer,
      draft.username,
      draft.xUsername,
      playSelection,
      scheduleUsernameCheck,
      trackInteraction,
    ],
  );

  const handleToggleXAvatar = useCallback(
    (enabled: boolean) => {
      playSelection().catch(() => undefined);
      if (enabled === draft.useXAvatar) {
        return;
      }
      trackInteraction(Interaction.AVATAR_CHANGED, {
        step: Step.X_IDENTITY,
        path: Path.X,
      });
      setDraft((current) => ({ ...current, useXAvatar: enabled }));
    },
    [draft.useXAvatar, playSelection, trackInteraction],
  );

  const trackContinueTap = useCallback(
    (continueStep: (typeof Step)[keyof typeof Step]) => {
      trackInteraction(Interaction.BUTTON_CLICKED, {
        step: continueStep,
        path: onboardingPathFor(draft.path),
      });
    },
    [draft.path, trackInteraction],
  );

  const handleContinue = useCallback(async () => {
    playSelection().catch(() => undefined);
    if (step !== 'username' && step !== 'x-identity') {
      if (step === 'avatar') {
        trackContinueTap(Step.AVATAR);
      } else if (step === 'account') {
        trackContinueTap(Step.ACCOUNT);
      }
      setStep((current) => {
        switch (current) {
          case 'avatar':
            return draft.path === 'x' ? 'x-identity' : 'account';
          case 'account':
            return 'ready';
          default:
            return current;
        }
      });
      return;
    }

    clearUsernameCheckTimer();
    if (!canContinueUsernameStep(draft)) {
      return;
    }
    setUsernameClaimError(null);
    setIsSubmitting(true);
    try {
      const outcome = await checkHandle(normalizeUsername(draft.username));
      if (outcome !== 'available') {
        return;
      }
      if (step === 'username' && !(await checkDisplayName(draft.displayName))) {
        return;
      }
      if (step === 'username' && skipIntro) {
        acknowledgePrivacyNotice();
        acceptTermsFromFootnote('manual');
      }
      trackContinueTap(step === 'x-identity' ? Step.X_IDENTITY : Step.USERNAME);
      setStep(step === 'x-identity' ? 'account' : 'avatar');
    } finally {
      setIsSubmitting(false);
    }
  }, [
    acceptTermsFromFootnote,
    acknowledgePrivacyNotice,
    checkDisplayName,
    checkHandle,
    clearUsernameCheckTimer,
    draft,
    playSelection,
    skipIntro,
    step,
    trackContinueTap,
  ]);

  const eligibleLinkedAccount = (
    current: ProfileOnboardingDraft,
  ): LinkableSocialAccount | undefined =>
    accountsRef.current.find(
      (account) => account.id === current.linkedAccountId,
    );

  const fingerprintForDraft = (
    current: ProfileOnboardingDraft,
  ): string | null => {
    const linkedAccount = eligibleLinkedAccount(current);
    if (!linkedAccount) {
      return null;
    }
    return onboardingProfileFingerprint(current, linkedAccount.linkedAddresses);
  };

  /**
   * @returns `existing` when the session already owns a profile, so nothing
   * was written. `ineligible` when the draft account is no longer in the
   * profile, so the stale selection is not saved.
   */
  const writeOnboardingProfile = async (
    current: ProfileOnboardingDraft,
  ): Promise<'saved' | 'existing' | 'ineligible'> => {
    const profileId = await getSocialProfileId();
    if (!profileId) {
      throw new Error('Social profile id is not available');
    }
    const linkedAccount = eligibleLinkedAccount(current);
    if (!linkedAccount) {
      return 'ineligible';
    }
    const params = buildCreateProfileParams(
      current,
      profileId,
      linkedAccount.linkedAddresses,
    );
    // createProfile has no abort signal. Keep a successful in-flight create
    // and patch it when the draft changes, instead of issuing a second create
    // that fails because the username or profile already exists.
    if (serverProfileFingerprintRef.current) {
      await updateProfileRef.current({
        username: params.username,
        display_name: params.display_name,
        bio: params.bio,
        linked_addresses: params.linked_addresses,
        avatar_url: params.avatar_url,
        trading_privacy: params.trading_privacy,
      });
      return 'saved';
    }
    // The check on open ends without an answer when sign-in or the profile
    // read fails. Ask again now that there is a profile id, so a profile that
    // already exists is never replaced.
    if (
      existingProfileLookupResultRef.current !== 'not-found' &&
      (await lookUpExistingSocialProfile(
        profileId,
        fetchAndUpdateProfileRef.current,
      )) === 'found'
    ) {
      return 'existing';
    }
    const linkedAccountBeforeCreate = eligibleLinkedAccount(current);
    if (!linkedAccountBeforeCreate) {
      return 'ineligible';
    }
    await createProfileRef.current(
      buildCreateProfileParams(
        current,
        profileId,
        linkedAccountBeforeCreate.linkedAddresses,
      ),
    );
    return 'saved';
  };

  const publishCreatedProfile = (current: ProfileOnboardingDraft) => {
    const isFirstPublish = !profileCreatedRef.current;
    saveLocalSocialProfile(buildOnboardedSocialProfile(current));
    profileCreatedRef.current = true;
    xLinkedRef.current = false;
    setProfileCreated(true);
    setIsSubmitting(false);
    if (isFirstPublish) {
      // The profile trait is set now, because the linked account the trait
      // reads from may not have synced to redux yet.
      const createdAt = new Date();
      recordSocialProfileCreatedAt(createdAt)
        .then(async () =>
          analyticsRef.current.identify({
            [UserProfileProperty.HAS_SOCIAL_PROFILE]: true,
            [UserProfileProperty.SOCIAL_PROFILE_CREATED_AT]:
              getSocialProfileCreatedAt() ?? createdAt.toISOString(),
          }),
        )
        .catch(() => undefined);
      trackInteractionRef.current(Interaction.ONBOARDING_COMPLETED, {
        outcome: Outcome.SUCCESS,
        traders_followed_count: 0,
        path: onboardingPathFor(current.path),
        uses_x_username: current.useXUsername,
        // Predicted here: the user has not tapped the ready step's CTA yet.
        // Uses the same pending state, in the same order, as `handleFinish`.
        is_action_resumed: isPendingActionResumable({
          previewTarget: getPendingSocialPreviewTarget(),
          hasPendingEntry: hasPendingSocialEntry(),
        }),
      });
    }
  };

  const runSync = async (): Promise<void> => {
    while (stepRef.current === 'ready') {
      const currentDraft = draftRef.current;
      const fingerprint = fingerprintForDraft(currentDraft);
      if (!fingerprint) {
        setIsSubmitting(false);
        return;
      }
      if (serverProfileFingerprintRef.current === fingerprint) {
        publishCreatedProfile(currentDraft);
        return;
      }
      profileCreatedRef.current = false;
      setProfileCreated(false);
      setFinishError(null);
      setIsSubmitting(true);
      const hadProfile = serverProfileFingerprintRef.current !== null;
      let writeResult: 'saved' | 'existing' | 'ineligible';
      try {
        writeResult = await writeOnboardingProfile(currentDraft);
      } catch (error) {
        const operation = hadProfile ? 'update_profile' : 'create_profile';
        // Not awaited: the reporter looks up the profile id in the background
        // so the error UI below is never delayed by logging.
        reportProfileOnboardingFailure(error, {
          operation,
          extraMessage: hadProfile
            ? 'Profile onboarding update profile failed'
            : 'Profile onboarding create profile failed',
          endpoint: operation,
        });
        if (!hadProfile) {
          trackInteractionRef.current(Interaction.USERNAME_CLAIMED, {
            outcome: Outcome.FAILED,
            path: onboardingPathFor(currentDraft.path),
            step: Step.READY,
            profile_save_failure_reason: resolveProfileSaveFailureReason(error),
          });
        }
        if (stepRef.current === 'ready') {
          setFinishError(
            getProfileCreateErrorCopy(error) ??
              strings('social_leaderboard.profile_onboarding.save_error'),
          );
        }
        setIsSubmitting(false);
        return;
      }
      if (writeResult === 'existing') {
        setIsSubmitting(false);
        if (navigation.isFocused()) {
          openExistingProfile();
        }
        return;
      }
      if (writeResult === 'ineligible') {
        // Keep looping so a later eligible draft (new account pick) can write.
        // Only emit the failed claim once per fingerprint to avoid spam.
        if (
          !hadProfile &&
          trackedIneligibleFingerprintRef.current !== fingerprint
        ) {
          trackedIneligibleFingerprintRef.current = fingerprint;
          trackInteractionRef.current(Interaction.USERNAME_CLAIMED, {
            outcome: Outcome.FAILED,
            path: onboardingPathFor(currentDraft.path),
            step: Step.READY,
            profile_save_failure_reason: 'ineligible_account',
          });
        }
        continue;
      }
      serverProfileFingerprintRef.current = fingerprint;
      if (!hadProfile) {
        trackInteractionRef.current(Interaction.USERNAME_CLAIMED, {
          outcome: Outcome.SUCCESS,
          path: onboardingPathFor(currentDraft.path),
          uses_x_username: currentDraft.useXUsername,
          step: currentDraft.path === 'x' ? Step.X_IDENTITY : Step.USERNAME,
        });
      }
      if (stepRef.current !== 'ready') {
        setIsSubmitting(false);
        return;
      }
      if (fingerprintForDraft(draftRef.current) !== fingerprint) {
        continue;
      }
      publishCreatedProfile(currentDraft);
      return;
    }
    setIsSubmitting(false);
  };

  const startSync = async (): Promise<void> => {
    const inFlight = syncPromiseRef.current;
    if (inFlight) {
      return inFlight.then(async () => {
        if (stepRef.current !== 'ready') {
          return undefined;
        }
        const latest = fingerprintForDraft(draftRef.current);
        if (latest && serverProfileFingerprintRef.current === latest) {
          publishCreatedProfile(draftRef.current);
          return undefined;
        }
        if (
          latest &&
          serverProfileFingerprintRef.current &&
          serverProfileFingerprintRef.current !== latest
        ) {
          return startSync();
        }
        return undefined;
      });
    }

    const run = runSync().finally(() => {
      if (syncPromiseRef.current === run) {
        syncPromiseRef.current = null;
      }
    });
    syncPromiseRef.current = run;
    return run;
  };
  startSyncRef.current = startSync;

  const selectedLinkedAccount = accounts.find(
    (account) => account.id === draft.linkedAccountId,
  );
  const profileFingerprint = useMemo(() => {
    if (!selectedLinkedAccount) {
      return null;
    }
    return onboardingProfileFingerprint(
      draft,
      selectedLinkedAccount.linkedAddresses,
    );
  }, [draft, selectedLinkedAccount]);

  useEffect(() => {
    const previousStep = previousStepRef.current;
    previousStepRef.current = step;
    if (step !== 'ready') {
      if (previousStep === 'ready') {
        setIsSubmitting(false);
      }
      if (
        serverProfileFingerprintRef.current &&
        profileFingerprint &&
        serverProfileFingerprintRef.current !== profileFingerprint
      ) {
        profileCreatedRef.current = false;
        setProfileCreated(false);
        setFinishError(null);
      }
      return;
    }
    if (
      profileCreatedRef.current &&
      serverProfileFingerprintRef.current === profileFingerprint
    ) {
      return;
    }
    if (serverProfileFingerprintRef.current !== profileFingerprint) {
      profileCreatedRef.current = false;
      setProfileCreated(false);
    }
    setFinishError(null);
    startSyncRef.current().catch(() => undefined);
  }, [profileFingerprint, step]);

  const createOnboardingProfile = useCallback(
    async () => startSyncRef.current(),
    [],
  );

  // Set before Let's go. The native stack reads this screen's animation when
  // the transition starts, and a pop with the default option leaves to the right.
  useLayoutEffect(() => {
    if (step !== 'ready') {
      return;
    }
    navigation.setOptions({ animation: 'slide_from_left' });
  }, [navigation, step]);

  const handleFinish = useCallback(() => {
    if (!profileCreatedRef.current) {
      return;
    }
    trackInteraction(Interaction.BUTTON_CLICKED, {
      step: Step.READY,
      path: onboardingPathFor(draft.path),
      outcome: Outcome.SUCCESS,
    });
    if (openPendingSocialPreviewTarget(navigation)) {
      return;
    }
    // The tapped action resumes on either path, so the user lands where they
    // started (the copy trade sheet, the reaction menu) with an account.
    if (resumePendingEntry()) {
      return;
    }
    if (draft.path === 'x') {
      // Replace drops onboarding from the stack. My Profile's replace is a pop,
      // so this screen's slide_from_left plays and it leaves toward the left.
      navigation.dispatch(StackActions.replace(Routes.SOCIAL.MY_PROFILE));
      return;
    }
    finishProfileOnboardingToSocialTab(navigation);
  }, [
    draft.path,
    navigation,
    openPendingSocialPreviewTarget,
    resumePendingEntry,
    trackInteraction,
  ]);

  const usernameStatus = getUsernameStatus(draft.username);
  const username = normalizeUsername(draft.username);
  const usernameLocalError = getUsernameLocalError(draft, usernameStatus);
  const usernameFeedback = getUsernameFeedback({
    localError: usernameLocalError,
    claimError: usernameClaimError,
    status: usernameStatus,
    showAvailable: !isUneditedXUsername(draft),
  });
  const continueDisabled =
    ((step === 'username' || step === 'x-identity') &&
      !canContinueUsernameStep(draft)) ||
    (step === 'account' && !selectedLinkedAccount);
  // The first step of either path has no earlier step to return to, so it hides back.
  // With no intro the X identity step can go back to the form it came from.
  const hasBackStep =
    step !== 'intro' &&
    step !== 'username' &&
    (step !== 'x-identity' || skipIntro);
  const isEntryActionPending = isConnectingX || isCheckingExistingProfile;
  // The gate sheet carries the terms footnote, so onboarding does not repeat it.
  const showsTermsFootnote =
    skipIntro &&
    !fromGateSheet &&
    (step === 'username' || step === 'x-identity');
  // Verified accounts open the picker. With none, the wait or error replaces it.
  const showsAccountVerification =
    verification.status !== 'idle' && accounts.length === 0;
  const isVerifyingAccounts =
    step === 'account' &&
    showsAccountVerification &&
    verification.status === 'running';
  const loadingShownAtRef = useRef<number | null>(null);
  const hasTrackedFooterRef = useRef(false);
  const hasTrackedPickerRef = useRef(false);

  useEffect(() => {
    if (!isVerifyingAccounts || loadingShownAtRef.current !== null) {
      return;
    }
    loadingShownAtRef.current = Date.now();
    trackInteractionRef.current(Interaction.ACCOUNT_VERIFICATION_LOADING_SHOWN);
  }, [isVerifyingAccounts]);

  useEffect(() => {
    if (
      step !== 'account' ||
      showsAccountVerification ||
      isVerifiedAccountsLoading ||
      hasTrackedPickerRef.current
    ) {
      return;
    }
    hasTrackedPickerRef.current = true;
    trackInteractionRef.current(Interaction.ACCOUNT_PICKER_OPENED, {
      verified_account_count: accounts.length,
      unsupported_account_count: unsupportedAccounts.length,
      ...(loadingShownAtRef.current !== null && {
        verification_wait_ms: Date.now() - loadingShownAtRef.current,
      }),
    });
  }, [
    accounts.length,
    isVerifiedAccountsLoading,
    showsAccountVerification,
    step,
    unsupportedAccounts.length,
  ]);

  // The no-intro footnote, or the control's intro sentence.
  const showsConsentCopy =
    showsTermsFootnote || (step === 'intro' && showsPrivacyNotice);
  useEffect(() => {
    if (!showsConsentCopy || hasTrackedFooterRef.current) {
      return;
    }
    hasTrackedFooterRef.current = true;
    trackInteractionRef.current(Interaction.TERMS_FOOTER_SHOWN, {
      has_privacy_notice: showsPrivacyNotice,
    });
  }, [showsConsentCopy, showsPrivacyNotice]);
  const readyImageUrl =
    draft.useXAvatar && draft.xAvatarUrl ? draft.xAvatarUrl : null;

  return (
    <SafeAreaView
      edges={[...SCROLLABLE_SCREEN_SAFE_AREA_EDGES, 'bottom']}
      style={tw.style('flex-1 bg-default')}
      testID={SocialProfileOnboardingSelectorsIDs.CONTAINER}
    >
      {step === 'intro' ? (
        <Box style={{ paddingTop: insets.top }} />
      ) : (
        <OnboardingProgress
          step={step}
          path={draft.path}
          topInset={insets.top}
        />
      )}
      <HeaderStandardGlass
        isGlass={isGlassHeader}
        isFloating={false}
        className="px-4"
        title=""
        onBack={hasBackStep ? handleBack : undefined}
        onClose={handleClose}
        backButtonProps={
          hasBackStep
            ? { testID: SocialProfileOnboardingSelectorsIDs.BACK_BUTTON }
            : undefined
        }
        closeButtonProps={{
          testID: SocialProfileOnboardingSelectorsIDs.CLOSE_BUTTON,
        }}
        testID={SocialProfileOnboardingSelectorsIDs.HEADER}
      />

      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={tw.style('flex-1')}
      >
        <Box className="flex-1">
          {step === 'intro' ? (
            <SafeAreaInsetsContext.Provider value={introInsets}>
              <MarketingMoment
                testID={SocialProfileOnboardingSelectorsIDs.INTRO}
                title={<IntroStepTitle step={introSceneStep} />}
                // 20px matches "Claim a username": that step's progress bar
                // is an 8px inset plus a 4px track, then pt-2. The intro has
                // no progress bar, so this margin makes up the difference.
                copyClassName="mt-5"
                artwork={
                  <ProfileOnboardingIntroAnimation
                    fallback={<LiveActivityFallback />}
                    onStepChange={handleIntroSceneStep}
                    paused={rivePaused}
                  />
                }
                artworkWrapperProps={{
                  alignItems: BoxAlignItems.Stretch,
                  paddingHorizontal: 0,
                }}
                artworkWrapperAnimatedViewProps={{
                  entering: undefined,
                }}
                description={connectXError ?? undefined}
                descriptionProps={
                  connectXError
                    ? {
                        color: TextColor.ErrorDefault,
                        testID:
                          SocialProfileOnboardingSelectorsIDs.CONNECT_X_ERROR,
                      }
                    : undefined
                }
                primaryAction={{
                  label: <ConnectXLabel />,
                  accessibilityLabel: strings(
                    'social_leaderboard.profile_onboarding.connect_x',
                  ),
                  onPress: handleConnectX,
                  isLoading: isConnectingX || isCheckingExistingProfile,
                  isDisabled: isConnectingX || isCheckingExistingProfile,
                  testID: SocialProfileOnboardingSelectorsIDs.CONNECT_X_BUTTON,
                }}
                secondaryAction={{
                  label: strings(
                    'social_leaderboard.profile_onboarding.create_manually',
                  ),
                  onPress: handleCreateManually,
                  isDisabled: isConnectingX || isCheckingExistingProfile,
                  testID:
                    SocialProfileOnboardingSelectorsIDs.CREATE_MANUALLY_BUTTON,
                }}
              >
                {showsPrivacyNotice ? (
                  <Text
                    variant={TextVariant.BodySm}
                    color={TextColor.TextAlternative}
                    className="text-center"
                    testID={
                      SocialProfileOnboardingSelectorsIDs.INTRO_PRIVACY_NOTICE
                    }
                  >
                    {strings(
                      'social_leaderboard.profile_onboarding.intro_privacy_notice_before_link',
                    )}
                    <Text
                      variant={TextVariant.BodySm}
                      color={TextColor.PrimaryDefault}
                      accessibilityRole="link"
                      onPress={handleOpenPrivacyNotice}
                      testID={
                        SocialProfileOnboardingSelectorsIDs.INTRO_PRIVACY_NOTICE_LINK
                      }
                    >
                      {strings(
                        'social_leaderboard.profile_onboarding.privacy_notice_link',
                      )}
                    </Text>
                    {strings(
                      'social_leaderboard.profile_onboarding.intro_privacy_notice_after_link',
                    )}
                  </Text>
                ) : null}
              </MarketingMoment>
            </SafeAreaInsetsContext.Provider>
          ) : (
            <ScrollView
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
              contentContainerStyle={tw.style('flex-grow px-4 pb-4')}
            >
              {step === 'x-identity' ? (
                <XProfileIdentityStep
                  draft={draft}
                  usernameFeedback={usernameFeedback}
                  onToggleUsername={handleToggleXUsername}
                  onToggleAvatar={handleToggleXAvatar}
                  onUsernameChange={handleUsernameChange}
                  onShuffleUsername={handleShuffleUsername}
                  onEditAvatar={() => {
                    playSelection().catch(() => undefined);
                    setStep('avatar');
                  }}
                />
              ) : null}

              {step === 'username' ? (
                <Box
                  gap={4}
                  testID={SocialProfileOnboardingSelectorsIDs.USERNAME_STEP}
                >
                  {skipIntro && !fromGateSheet ? (
                    <Box>
                      <OnboardingTitle className="pt-4">
                        {strings(
                          'social_leaderboard.profile_onboarding.create_profile',
                        )}
                      </OnboardingTitle>
                      <Text
                        variant={TextVariant.BodyMd}
                        color={TextColor.TextAlternative}
                        className="px-4 pt-3 text-center"
                      >
                        {strings(
                          'social_leaderboard.profile_onboarding.create_profile_description',
                        )}
                      </Text>
                    </Box>
                  ) : (
                    <OnboardingTitle className="pb-5 pt-4">
                      {strings(
                        'social_leaderboard.profile_onboarding.claim_username',
                      )}
                    </OnboardingTitle>
                  )}
                  <Box gap={2}>
                    <Text
                      variant={TextVariant.BodySm}
                      color={TextColor.TextAlternative}
                    >
                      {strings(
                        'social_leaderboard.profile_onboarding.username_label',
                      )}
                    </Text>
                    <TextField
                      value={draft.username}
                      onChangeText={handleUsernameChange}
                      isError={usernameFeedback?.tone === 'error'}
                      startAccessory={
                        <Text
                          variant={TextVariant.BodyMd}
                          color={TextColor.TextAlternative}
                        >
                          @
                        </Text>
                      }
                      endAccessory={
                        <UsernameShuffleDie
                          onPress={handleShuffleUsername}
                          accessibilityLabel={strings(
                            'social_leaderboard.profile_onboarding.shuffle_username',
                          )}
                          testID={
                            SocialProfileOnboardingSelectorsIDs.SHUFFLE_USERNAME_BUTTON
                          }
                        />
                      }
                      inputProps={{
                        autoCapitalize: 'none',
                        autoCorrect: false,
                        maxLength: MAX_USERNAME_LENGTH,
                        testID:
                          SocialProfileOnboardingSelectorsIDs.USERNAME_INPUT,
                      }}
                    />
                    <UsernameStatusLine feedback={usernameFeedback} />
                  </Box>
                  <Box gap={2}>
                    <Text
                      variant={TextVariant.BodySm}
                      color={TextColor.TextAlternative}
                    >
                      {strings(
                        'social_leaderboard.profile_onboarding.display_name_label',
                      )}
                    </Text>
                    <TextField
                      value={draft.displayName}
                      onChangeText={handleDisplayNameChange}
                      isError={Boolean(displayNameError)}
                      endAccessory={
                        draft.displayName.trim() && !displayNameError ? (
                          <Icon
                            name={IconName.Check}
                            size={IconSize.Sm}
                            color={IconColor.SuccessDefault}
                          />
                        ) : undefined
                      }
                      inputProps={{
                        autoCapitalize: 'words',
                        maxLength: MAX_DISPLAY_NAME_LENGTH,
                        testID:
                          SocialProfileOnboardingSelectorsIDs.DISPLAY_NAME_INPUT,
                      }}
                    />
                    {displayNameError ? (
                      <Text
                        variant={TextVariant.BodySm}
                        color={TextColor.ErrorDefault}
                        accessibilityRole="alert"
                        accessibilityLiveRegion="polite"
                      >
                        {displayNameError}
                      </Text>
                    ) : null}
                  </Box>
                  {skipIntro ? (
                    <Box gap={3} alignItems={BoxAlignItems.Center}>
                      {fromGateSheet && !connectXError ? null : (
                        <>
                          <Box
                            flexDirection={BoxFlexDirection.Row}
                            alignItems={BoxAlignItems.Center}
                            gap={3}
                            className="w-full"
                          >
                            <Box className="h-px flex-1 bg-border-muted" />
                            <Text
                              variant={TextVariant.BodyMd}
                              color={TextColor.TextAlternative}
                            >
                              {strings(
                                'social_leaderboard.profile_onboarding.or_divider',
                              )}
                            </Text>
                            <Box className="h-px flex-1 bg-border-muted" />
                          </Box>
                          <Button
                            variant={ButtonVariant.Secondary}
                            isFullWidth
                            isLoading={isEntryActionPending}
                            isDisabled={isEntryActionPending}
                            onPress={handleConnectX}
                            accessibilityLabel={strings(
                              'social_leaderboard.profile_onboarding.use_x_profile_accessibility_label',
                            )}
                            testID={
                              SocialProfileOnboardingSelectorsIDs.USE_X_PROFILE_BUTTON
                            }
                          >
                            {strings(
                              'social_leaderboard.profile_onboarding.use_x_profile',
                            )}
                          </Button>
                        </>
                      )}
                      {connectXError ? (
                        <Text
                          variant={TextVariant.BodySm}
                          color={TextColor.ErrorDefault}
                          className="text-center"
                          accessibilityRole="alert"
                          accessibilityLiveRegion="polite"
                          testID={
                            SocialProfileOnboardingSelectorsIDs.CONNECT_X_ERROR
                          }
                        >
                          {connectXError}
                        </Text>
                      ) : null}
                    </Box>
                  ) : null}
                </Box>
              ) : null}

              {step === 'avatar' ? (
                <Box alignItems={BoxAlignItems.Center}>
                  <OnboardingTitle className="m-0.5 pb-8 pt-3">
                    {strings(
                      'social_leaderboard.profile_onboarding.customize_avatar',
                    )}
                  </OnboardingTitle>
                  <ProfileAvatarPicker
                    avatarPresetId={draft.avatarPresetId}
                    avatarBackgroundId={draft.avatarBackgroundId}
                    onSelectPreset={handleAvatarSelect}
                    onSelectBackground={handleAvatarBackgroundSelect}
                  />
                </Box>
              ) : null}

              {step === 'account' && showsAccountVerification ? (
                <AccountVerificationStatus
                  status={
                    verification.status === 'running' ||
                    verification.status === 'timed_out'
                      ? verification.status
                      : 'failed'
                  }
                  failureReason={verification.failureReason}
                  onRetry={verification.retry}
                />
              ) : null}

              {step === 'account' && !showsAccountVerification ? (
                <Box
                  gap={3}
                  className="flex-1"
                  testID={SocialProfileOnboardingSelectorsIDs.ACCOUNT_STEP}
                >
                  <OnboardingTitle className="mx-0.5 mt-0.5 p-3">
                    {strings(
                      'social_leaderboard.profile_onboarding.link_account',
                    )}
                  </OnboardingTitle>
                  <LinkedAccountPicker
                    accounts={accounts}
                    unsupportedAccounts={unsupportedAccounts}
                    selectedAccountId={draft.linkedAccountId}
                    shareTradingActivity={draft.shareTradingActivity}
                    onShareTradingActivityChange={(enabled) => {
                      playSelection().catch(() => undefined);
                      setDraft((current) => ({
                        ...current,
                        shareTradingActivity: enabled,
                      }));
                    }}
                    onSelect={(account) => {
                      linkedAccountSelectionTrackedRef.current = true;
                      trackInteraction(Interaction.LINKED_ACCOUNT_SELECTED, {
                        path: onboardingPathFor(draft.path),
                        step: Step.ACCOUNT,
                      });
                      playSelection().catch(() => undefined);
                      setDraft((current) => ({
                        ...current,
                        linkedAccountId: account.id,
                        linkedAccountAddress: account.address,
                        linkedAccountSelectionCleared: false,
                      }));
                    }}
                  />
                </Box>
              ) : null}

              {step === 'ready' ? (
                <Box
                  className="flex-1"
                  testID={SocialProfileOnboardingSelectorsIDs.READY_STEP}
                >
                  <OnboardingTitle className="pt-2">
                    {strings(
                      'social_leaderboard.profile_onboarding.feed_awaits',
                    )}
                  </OnboardingTitle>
                  <Text
                    variant={TextVariant.BodyMd}
                    color={TextColor.TextAlternative}
                    className="px-4 pt-3 text-center"
                  >
                    {strings(
                      'social_leaderboard.profile_onboarding.feed_awaits_description',
                    )}
                  </Text>
                  <Box
                    className="w-full flex-1 items-center justify-center"
                    testID={SocialProfileOnboardingSelectorsIDs.READY_CARD_SLOT}
                  >
                    <ProfileReadyAnimation
                      displayName={draft.displayName}
                      handle={username}
                      avatarPresetId={draft.avatarPresetId}
                      avatarBackgroundId={draft.avatarBackgroundId}
                      imageUrl={readyImageUrl}
                      isVerified={isProfileCreatedAndVerified}
                      paused={rivePaused}
                      fallback={
                        <ReadyCardFallback
                          avatarPresetId={draft.avatarPresetId}
                          avatarBackgroundId={draft.avatarBackgroundId}
                          imageUrl={readyImageUrl}
                          handle={username}
                          isVerified={isProfileCreatedAndVerified}
                        />
                      }
                    />
                  </Box>
                </Box>
              ) : null}
            </ScrollView>
          )}

          {step !== 'intro' ? (
            <Box paddingHorizontal={4} paddingBottom={4}>
              {finishError ? (
                <Text
                  variant={TextVariant.BodySm}
                  color={TextColor.ErrorDefault}
                  className="pb-3 text-center"
                >
                  {finishError}
                </Text>
              ) : null}
              {step === 'ready' ? (
                <Box gap={3}>
                  {finishError ? (
                    <Button
                      variant={ButtonVariant.Secondary}
                      isFullWidth
                      isLoading={isSubmitting}
                      isDisabled={isSubmitting}
                      onPress={() => {
                        createOnboardingProfile().catch(() => undefined);
                      }}
                      testID={
                        SocialProfileOnboardingSelectorsIDs.RETRY_CREATE_BUTTON
                      }
                    >
                      {strings(
                        'social_leaderboard.profile_onboarding.try_again',
                      )}
                    </Button>
                  ) : null}
                  <Button
                    variant={ButtonVariant.Primary}
                    isFullWidth
                    isLoading={!profileCreated && isSubmitting}
                    isDisabled={!profileCreated || isSubmitting}
                    onPress={handleFinish}
                    testID={SocialProfileOnboardingSelectorsIDs.LETS_GO_BUTTON}
                  >
                    {strings(
                      draft.path === 'x' && !hasPendingSocialEntry()
                        ? 'social_leaderboard.profile_onboarding.view_profile'
                        : 'social_leaderboard.profile_onboarding.lets_go',
                    )}
                  </Button>
                </Box>
              ) : (
                <Button
                  variant={ButtonVariant.Primary}
                  isFullWidth
                  isDisabled={
                    continueDisabled ||
                    isSubmitting ||
                    (skipIntro && step === 'username' && isEntryActionPending)
                  }
                  isLoading={isSubmitting}
                  onPress={() => {
                    handleContinue().catch(() => undefined);
                  }}
                  testID={SocialProfileOnboardingSelectorsIDs.CONTINUE_BUTTON}
                >
                  {strings('social_leaderboard.profile_onboarding.continue')}
                </Button>
              )}
              {showsTermsFootnote ? (
                <SocialTermsFootnote
                  className="pt-3 text-center"
                  onOpenTerms={handleOpenTermsLink}
                  testID={SocialProfileOnboardingSelectorsIDs.TERMS_FOOTNOTE}
                  linkTestID={
                    SocialProfileOnboardingSelectorsIDs.TERMS_FOOTNOTE_LINK
                  }
                  privacyNotice={
                    showsPrivacyNotice
                      ? {
                          onOpen: handleOpenPrivacyNotice,
                          testID:
                            SocialProfileOnboardingSelectorsIDs.TERMS_FOOTNOTE_PRIVACY_LINK,
                        }
                      : undefined
                  }
                />
              ) : null}
            </Box>
          ) : null}
        </Box>
      </KeyboardAvoidingView>
      {pendingTermsPath || pendingTermsOnly ? (
        <SocialTermsSheet
          html={socialTermsOfUseContent}
          onAgree={handleTermsAgree}
          onClose={handleTermsClose}
        />
      ) : null}
      {isTermsLinkOpen ? (
        <SocialTermsSheet
          html={socialTermsOfUseContent}
          onAgree={handleTermsLinkAgree}
          onClose={handleTermsLinkClose}
        />
      ) : null}
    </SafeAreaView>
  );
};

export default SocialProfileOnboardingView;
