import React, { useEffect, type ReactNode } from 'react';
import { Image, Pressable } from 'react-native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useNavigation } from '@react-navigation/native';
import { useDispatch, useSelector } from 'react-redux';
import {
  Box,
  Button,
  ButtonIcon,
  ButtonIconSize,
  ButtonSize,
  ButtonVariant,
  FontWeight,
  IconName,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { strings } from '../../../../../../../locales/i18n';
import {
  type KalshiBannerState,
  useKalshiBannerState,
} from '../../../../KYC/Kalshi/kalshiBannerState';
import {
  dismissBanner,
  restoreBanner,
} from '../../../../../../reducers/banners';
import { selectDismissedBanners } from '../../../../../../selectors/banner';
import type { RootState } from '../../../../../../reducers';
import { KALSHI_KYC_VENDOR } from '../../../../KYC/vendors/kalshi';
import VerifiedCheckAnimation from '../../../../KYC/components/VerifiedCheckAnimation';
import MoneyVbaHomeCardHeroAnimation from '../../../../Money/components/MoneyVbaHomeCard/MoneyVbaHomeCardHeroAnimation';
import { MONEY_VBA_HOME_CARD_CONFIG } from '../../../../Money/components/MoneyVbaHomeCard/MoneyVbaHomeCardConfig';
import { useReduceMotionState } from '../../../../Money/hooks/useReduceMotion';
import { PredictNextRoutes } from '../../../navigation/routes';
import type { PredictNextStackParamList } from '../../../navigation/types';
import type { VenueActionGuard } from '../../../venueRestrictions';
import { PredictHomeTestIds } from '../PredictHome.testIds';
import cantVerifyArt from './assets/cant-verify-x.png';
import { useVerificationCardAnalytics } from './useVerificationCardAnalytics';

/** The size of the art slot. The art sits directly on the card, and anything larger is clipped. */
const ART_SIZE = 72;

/** The scanner Rive the Money VBA card shows while KYC is under review. */
const IDENTITY_HERO = MONEY_VBA_HOME_CARD_CONFIG.kyc_pending;
const IDENTITY_FALLBACK = {
  ...IDENTITY_HERO.heroArt,
  width: ART_SIZE,
  height: Math.round(
    (IDENTITY_HERO.heroArt.height / IDENTITY_HERO.heroArt.width) * ART_SIZE,
  ),
};

const IDENTITY_ART = IDENTITY_HERO.heroAnimation ? (
  <MoneyVbaHomeCardHeroAnimation
    animation={IDENTITY_HERO.heroAnimation}
    fallback={IDENTITY_FALLBACK}
  />
) : undefined;

/** How large the can't-verify X sits in the 72pt art slot. */
const STATUS_GLYPH_SIZE = 56;

const CANT_VERIFY_ART = (
  <Image
    source={cantVerifyArt}
    style={{ width: STATUS_GLYPH_SIZE, height: STATUS_GLYPH_SIZE }}
    resizeMode="contain"
    accessible={false}
  />
);

/** The verified tick is drawn at the 140×107 size of the KYC checkmark. */
const VERIFIED_CHECK_WIDTH = 140;
const VERIFIED_CHECK_HEIGHT = 107;

const noop = () => undefined;

/** The id a closed banner state is kept under in the persisted `banners` slice. */
const getDismissedBannerId = (state: KalshiBannerState): string =>
  `predict-kalshi-kyc-${state}`;

const VERIFIED_DISMISSED_BANNER_ID = getDismissedBannerId('verified');

const selectKalshiStatus = (state: RootState) =>
  state.engine.backgroundState.VendorOnboardingController?.vendors?.[
    KALSHI_KYC_VENDOR.id
  ]?.status;

/**
 * The green verified tick, from `VerifiedCheckAnimation`. The tick and its
 * Rive view are drawn at 140×107 and scaled as one into the 72pt slot, so the
 * static checkmark and the Rive artboard keep their proportions and neither is
 * cropped. Withheld until Reduce Motion resolves, so it never flashes static.
 */
const VerifiedArt = () => {
  const reduceMotion = useReduceMotionState();
  const mode =
    reduceMotion === null ? 'pending' : reduceMotion ? 'static' : 'animate';

  return (
    <Box
      style={{
        width: VERIFIED_CHECK_WIDTH,
        height: VERIFIED_CHECK_HEIGHT,
        transform: [{ scale: ART_SIZE / VERIFIED_CHECK_WIDTH }],
      }}
    >
      <VerifiedCheckAnimation mode={mode} onEntranceStart={noop} />
    </Box>
  );
};

/**
 * Per state: the art, the copy key (no action key means no button) and what
 * the banner allows. Only the states the flow continues from are pressable.
 * Only the verified state can be dismissed.
 */
const retryBannerConfig = (copyKey: string) => ({
  art: IDENTITY_ART,
  copyKey,
  hasAction: true,
  isPressable: true,
  isDismissible: false,
});

const BANNER_STATE_CONFIG: Record<
  KalshiBannerState,
  {
    art?: ReactNode;
    copyKey: string;
    hasAction: boolean;
    isPressable: boolean;
    isDismissible?: boolean;
  }
> = {
  getStarted: {
    art: IDENTITY_ART,
    copyKey: 'get_started',
    hasAction: true,
    isPressable: true,
    isDismissible: false,
  },
  needMoreInfo: {
    art: IDENTITY_ART,
    copyKey: 'need_more_info',
    hasAction: true,
    isPressable: true,
    isDismissible: false,
  },
  retryStepUp: retryBannerConfig('retry_step_up'),
  retryIdentity: retryBannerConfig('retry_identity'),
  retrySelfie: retryBannerConfig('retry_selfie'),
  retryDetails: retryBannerConfig('retry_details'),
  retryGeneric: retryBannerConfig('retry_generic'),
  retryList: retryBannerConfig('retry_list'),
  verifying: {
    art: IDENTITY_ART,
    copyKey: 'verifying',
    hasAction: false,
    isPressable: false,
    isDismissible: false,
  },
  cantVerify: {
    art: CANT_VERIFY_ART,
    copyKey: 'cant_verify',
    hasAction: false,
    // Final rejection: no CTA, and not dismissible.
    isPressable: false,
  },
  verified: {
    art: <VerifiedArt />,
    copyKey: 'verified',
    hasAction: false,
    // A confirmation: nothing to continue.
    isPressable: false,
    isDismissible: true,
  },
};

/**
 * The retry banners that already say what to redo, so the tap goes straight to
 * SumSub. The list banner only counts the groups, so its tap keeps the retry
 * screen that names them.
 */
const SKIP_RETRY_SCREEN_STATES: ReadonlySet<KalshiBannerState> = new Set([
  'retryStepUp',
  'retryIdentity',
  'retrySelfie',
  'retryDetails',
  'retryGeneric',
]);

interface BannerRowProps {
  /** Decorative art for the 72pt slot. The slot is left out when it is missing. */
  art?: ReactNode;
  title: string;
  description: string;
  /** Small secondary button under the description. */
  actionLabel?: string;
  /** Called when the whole row is pressed. Without it the row is static. */
  onPress?: () => void;
  /** Hides the banner. Without it there is no close button. */
  onDismiss?: () => void;
}

/**
 * The banner's layout: a 72x72 art slot beside a title, a description and an
 * optional secondary button. The whole row is one press target when `onPress`
 * is given. The close button is laid over the row's top-right corner as a
 * sibling rather than nested inside it, because on Android a press on a nested
 * pressable can also press the row.
 */
const BannerRow = ({
  art,
  title,
  description,
  actionLabel,
  onPress,
  onDismiss,
}: BannerRowProps) => {
  const tw = useTailwind();
  const rowClasses =
    'flex-row items-start gap-4 rounded-xl bg-section px-4 py-3';

  const content = (
    <>
      {art === undefined || art === null ? null : (
        // The art is decorative, so it stays out of the accessibility tree.
        <Box
          accessible={false}
          importantForAccessibility="no-hide-descendants"
          className="size-[72px] shrink-0 items-center justify-center overflow-hidden rounded-lg"
        >
          {art}
        </Box>
      )}
      <Box className="flex-1 gap-0.5">
        {/* pr-8 keeps the title clear of the close button over its row. */}
        <Text
          fontWeight={FontWeight.Medium}
          className={onDismiss ? 'pr-8' : undefined}
          variant={TextVariant.BodyMd}
        >
          {title}
        </Text>
        <Text color={TextColor.TextAlternative} variant={TextVariant.BodySm}>
          {description}
        </Text>
        {actionLabel ? (
          // The row is the one press target, so the button only shows the
          // action and passes touches through to it.
          <Box className="mt-2 self-start" pointerEvents="none">
            <Button variant={ButtonVariant.Secondary} size={ButtonSize.Sm}>
              {actionLabel}
            </Button>
          </Box>
        ) : null}
      </Box>
    </>
  );

  return (
    <Box>
      {onPress ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={actionLabel ? `${title}, ${actionLabel}` : title}
          onPress={onPress}
          style={({ pressed }) => tw.style(rowClasses, pressed && 'opacity-80')}
          testID={PredictHomeTestIds.GET_STARTED_BANNER}
        >
          {content}
        </Pressable>
      ) : (
        <Box
          className={rowClasses}
          testID={PredictHomeTestIds.GET_STARTED_BANNER}
        >
          {content}
        </Box>
      )}
      {onDismiss ? (
        <ButtonIcon
          accessibilityLabel={strings('navigation.close')}
          iconName={IconName.Close}
          onPress={onDismiss}
          size={ButtonIconSize.Sm}
          testID={PredictHomeTestIds.GET_STARTED_BANNER_DISMISS}
          className="absolute right-4 top-3"
        />
      ) : null}
    </Box>
  );
};

/**
 * Home's banner for the user's Kalshi account. It follows the vendor status
 * and retry reasons kyc-api reports: it invites the user in, resumes the flow,
 * says what a retry or step-up needs, shows when the review is pending, that
 * Kalshi can't verify them, or that their identity is verified. Only the
 * verified card can be closed.
 *
 * Asks kyc-api each time the screen gains focus, so a user who finished on
 * another device, before a reinstall, or in the onboarding flow sees where
 * they really are. Continuing the onboarding goes through `setupGuard`, which
 * shows the unavailable sheet instead where the Venue is blocked.
 */
export const GetStartedBanner = ({
  setupGuard,
}: {
  setupGuard: Pick<VenueActionGuard, 'guard'>;
}) => {
  const bannerState = useKalshiBannerState();
  const navigation =
    useNavigation<NativeStackNavigationProp<PredictNextStackParamList>>();
  const dispatch = useDispatch();
  // A closed state stays hidden on later visits and after a restart, and a
  // different state kyc-api reports still shows.
  const dismissedBanners = useSelector(selectDismissedBanners);
  const config = BANNER_STATE_CONFIG[bannerState];
  const isShown =
    !config.isDismissible ||
    !dismissedBanners.includes(getDismissedBannerId(bannerState));
  const analytics = useVerificationCardAnalytics(bannerState, isShown);
  // A closed verified card applies to that verification only. Once kyc-api
  // reports another status (after identity data is deleted, a wallet reset or
  // a step-up), the next verification shows the card again. Without a saved
  // status kyc-api has not answered yet, so the dismissal is kept.
  const kalshiStatus = useSelector(selectKalshiStatus);
  const hasClosedVerified = dismissedBanners.includes(
    VERIFIED_DISMISSED_BANNER_ID,
  );
  useEffect(() => {
    if (kalshiStatus && kalshiStatus !== 'approved' && hasClosedVerified) {
      dispatch(restoreBanner(VERIFIED_DISMISSED_BANNER_ID));
    }
  }, [kalshiStatus, hasClosedVerified, dispatch]);

  if (!isShown) {
    return null;
  }

  const copyPath = `predict_next.get_started_banner.${config.copyKey}`;
  // `started` rides the guarded action, so a user the Venue blocks never sends
  // it: that path shows the unavailable sheet and sends `Predict Blocked`
  // instead, and no onboarding follows to report a `returned`.
  const openOnboarding = () => {
    analytics.trackStarted();
    if (SKIP_RETRY_SCREEN_STATES.has(bannerState)) {
      navigation.navigate(PredictNextRoutes.KALSHI_ONBOARDING, {
        skipRetryScreen: true,
      });
      return;
    }
    navigation.navigate(PredictNextRoutes.KALSHI_ONBOARDING);
  };
  const handlePress = () => setupGuard.guard('setup', openOnboarding);

  return (
    <BannerRow
      art={config.art}
      title={strings(`${copyPath}.title`)}
      description={strings(`${copyPath}.description`)}
      actionLabel={config.hasAction ? strings(`${copyPath}.action`) : undefined}
      onPress={config.isPressable ? handlePress : undefined}
      onDismiss={
        config.isDismissible
          ? () => {
              analytics.trackDismissed();
              dispatch(dismissBanner(getDismissedBannerId(bannerState)));
            }
          : undefined
      }
    />
  );
};
