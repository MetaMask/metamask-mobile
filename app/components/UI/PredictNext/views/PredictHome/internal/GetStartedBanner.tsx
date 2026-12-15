import React, { type ReactNode } from 'react';
import { Image } from 'react-native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useNavigation } from '@react-navigation/native';
import { useDispatch, useSelector } from 'react-redux';
import {
  Box,
  Button,
  ButtonSize,
  ButtonVariant,
  FontWeight,
  IconColor,
  IconSize,
  Skeleton,
  Spinner,
  Text,
  TextVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../../../locales/i18n';
import {
  type KalshiBannerState,
  useKalshiBannerState,
} from '../../../../KYC/Kalshi/kalshiBannerState';
import { dismissBanner } from '../../../../../../reducers/banners';
import { selectDismissedBanners } from '../../../../../../selectors/banner';
import MoneyVbaHomeCardHeroAnimation from '../../../../Money/components/MoneyVbaHomeCard/MoneyVbaHomeCardHeroAnimation';
import { MONEY_VBA_HOME_CARD_CONFIG } from '../../../../Money/components/MoneyVbaHomeCard/MoneyVbaHomeCardConfig';
import { HomeBannerRow, VerifiedArt } from '../../../components/HomeBannerRow';
import { PredictNextRoutes } from '../../../navigation/routes';
import type { PredictNextStackParamList } from '../../../navigation/types';
import type { VenueActionGuard } from '../../../venueRestrictions';
import { KalshiWalletActivationCard } from '../../../walletActivation/KalshiWalletActivationCard';
import type { KalshiActivationStatusRead } from '../../../walletActivation/useKalshiActivationStatus';
import { useKalshiActivationSetup } from '../../../walletActivation/useKalshiActivationSetup';
import { PredictHomeTestIds } from '../PredictHome.testIds';
import cantVerifyArt from './assets/cant-verify-x.png';
import { useVerificationCardAnalytics } from './useVerificationCardAnalytics';

/** The size of the art slot the row renders the art into. */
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

/** The id a closed banner state is kept under in the persisted `banners` slice. */
const getDismissedBannerId = (state: KalshiBannerState): string =>
  `predict-kalshi-kyc-${state}`;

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
const ROW_CLASSES =
  'flex-row items-start gap-4 rounded-xl bg-section px-4 py-3';

/** The copy of the get-started card, which the banner falls back to. */
const GET_STARTED_COPY_PATH = 'predict_next.get_started_banner.get_started';

/**
 * Stands in for the banner while its state is unknown: a spinner in the art
 * slot, and placeholders over the get-started card's own title, description
 * and button, laid out but not drawn. The card keeps the size of the card it
 * falls back to, so only its content changes when the state arrives.
 */
const LoadingBannerRow = () => (
  <Box
    className={ROW_CLASSES}
    accessible
    accessibilityRole="progressbar"
    accessibilityLabel={strings(
      'predict_next.get_started_banner.loading_accessibility_label',
    )}
    testID={PredictHomeTestIds.GET_STARTED_BANNER_LOADING}
  >
    <Box className="size-[72px] shrink-0 items-center justify-center">
      <Spinner
        color={IconColor.IconAlternative}
        spinnerIconProps={{ size: IconSize.Xl }}
      />
    </Box>
    <Box className="flex-1 gap-0.5">
      <Skeleton hideChildren className="self-start rounded-md">
        <Text fontWeight={FontWeight.Medium} variant={TextVariant.BodyMd}>
          {strings(`${GET_STARTED_COPY_PATH}.title`)}
        </Text>
      </Skeleton>
      <Skeleton hideChildren className="rounded-md">
        <Text variant={TextVariant.BodySm}>
          {strings(`${GET_STARTED_COPY_PATH}.description`)}
        </Text>
      </Skeleton>
      <Skeleton hideChildren className="mt-2 self-start rounded-full">
        <Button variant={ButtonVariant.Secondary} size={ButtonSize.Sm}>
          {strings(`${GET_STARTED_COPY_PATH}.action`)}
        </Button>
      </Skeleton>
    </Box>
  </Box>
);
/**
 * Home's banner for the user's Kalshi account. It follows the vendor status
 * and retry reasons kyc-api reports: it invites the user in, resumes the flow,
 * says what a retry or step-up needs, shows when the review is pending, that
 * Kalshi can't verify them, or that their identity is verified. Only the
 * verified card can be closed.
 *
 * While the payout wallet is not activated, the verified state renders the
 * activation card instead: one persistent card that opens setup, rather than
 * a "verified" confirmation and a separate setup card side by side.
 *
 * Asks kyc-api each time the screen gains focus, so a user who finished on
 * another device, before a reinstall, or in the onboarding flow sees where
 * they really are. Continuing the onboarding goes through `setupGuard`, which
 * shows the unavailable sheet instead where the Venue is blocked.
 */
export const GetStartedBanner = ({
  setupGuard,
  activationStatus,
}: {
  setupGuard: Pick<VenueActionGuard, 'guard'>;
  /** Home's onboarding status read, which the activation card follows. */
  activationStatus: KalshiActivationStatusRead;
}) => {
  const { state: bannerState, isLoading } = useKalshiBannerState();
  const setup = useKalshiActivationSetup();
  const navigation =
    useNavigation<NativeStackNavigationProp<PredictNextStackParamList>>();
  const dispatch = useDispatch();
  // A closed state stays hidden on later visits and after a restart, and a
  // different state kyc-api reports still shows.
  const dismissedBanners = useSelector(selectDismissedBanners);
  const config = BANNER_STATE_CONFIG[bannerState];
  // The activation card is persistent, so closing the verified banner does not
  // hide it: it is the way back into setup until the wallet is active.
  const showsActivationCard =
    bannerState === 'verified' &&
    setup !== undefined &&
    activationStatus.status === 'approved';
  const isShown =
    showsActivationCard ||
    !config.isDismissible ||
    !dismissedBanners.includes(getDismissedBannerId(bannerState));
  // The placeholder is not a card state, so it reports nothing.
  const analytics = useVerificationCardAnalytics(
    bannerState,
    isShown && !isLoading,
  );

  if (isLoading) {
    // A user who closed the verified card most likely gets it again, closed,
    // so a placeholder would only flash before nothing.
    return dismissedBanners.includes(
      getDismissedBannerId('verified'),
    ) ? null : (
      <LoadingBannerRow />
    );
  }

  if (!isShown) {
    return null;
  }

  if (showsActivationCard && setup) {
    return (
      <KalshiWalletActivationCard
        setup={setup}
        setupGuard={setupGuard}
        activationStatus={activationStatus}
      />
    );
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
    <HomeBannerRow
      testID={PredictHomeTestIds.GET_STARTED_BANNER}
      dismissTestID={PredictHomeTestIds.GET_STARTED_BANNER_DISMISS}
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
