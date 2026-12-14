import React, { type ReactNode } from 'react';
import { Image } from 'react-native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useNavigation } from '@react-navigation/native';
import { useDispatch, useSelector } from 'react-redux';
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
  retryEdd: retryBannerConfig('retry_edd'),
  retryDocumentRequired: retryBannerConfig('retry_document_required'),
  retrySelfieRequired: retryBannerConfig('retry_selfie_required'),
  retryDocumentOrSelfieRequired: retryBannerConfig(
    'retry_document_or_selfie_required',
  ),
  retryPoaRequired: retryBannerConfig('retry_poa_required'),
  retryDocumentResubmit: retryBannerConfig('retry_document_resubmit'),
  retrySelfieResubmit: retryBannerConfig('retry_selfie_resubmit'),
  retryPoaResubmit: retryBannerConfig('retry_poa_resubmit'),
  retryInvalidPhone: retryBannerConfig('retry_invalid_phone'),
  retryInvalidAddress: retryBannerConfig('retry_invalid_address'),
  retryOther: retryBannerConfig('retry_other'),
  retryMultiple: retryBannerConfig('retry_multiple'),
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
 * Home's banner for the user's Kalshi account. It follows the vendor status
 * and retry reasons kyc-api reports: it invites the user in, resumes the flow,
 * shows granular retry prompts, shows when the review is pending, that Kalshi
 * can't verify them, or that their identity is verified. Only the verified
 * card can be closed.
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
  setupGuard: Pick<VenueActionGuard, 'isBlocked' | 'isSettled' | 'guard'>;
  /** Home's onboarding status read, which the activation card follows. */
  activationStatus: KalshiActivationStatusRead;
}) => {
  const { state: bannerState, reasonCount } = useKalshiBannerState();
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
  const analytics = useVerificationCardAnalytics(bannerState, isShown);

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
  const description =
    bannerState === 'retryMultiple'
      ? strings(`${copyPath}.description`, { count: reasonCount ?? 0 })
      : strings(`${copyPath}.description`);
  // `started` rides the guarded action, so a user the Venue blocks never sends
  // it: that path shows the unavailable sheet and sends `Predict Blocked`
  // instead, and no onboarding follows to report a `returned`.
  const openOnboarding = () => {
    analytics.trackStarted();
    navigation.navigate(PredictNextRoutes.KALSHI_ONBOARDING);
  };
  const handlePress = () => setupGuard.guard('setup', openOnboarding);

  return (
    <HomeBannerRow
      testID={PredictHomeTestIds.GET_STARTED_BANNER}
      dismissTestID={PredictHomeTestIds.GET_STARTED_BANNER_DISMISS}
      art={config.art}
      title={strings(`${copyPath}.title`)}
      description={description}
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
