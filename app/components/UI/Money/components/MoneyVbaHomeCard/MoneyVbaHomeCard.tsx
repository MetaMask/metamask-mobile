import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Image, StyleSheet } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useSelector } from 'react-redux';
import LinearGradient from 'react-native-linear-gradient';
import { brandColor } from '@metamask/design-tokens';
import {
  Box,
  ButtonBase,
  ButtonBaseSize,
  FontWeight,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { strings } from '../../../../../../locales/i18n';
import { METAMASK_SUPPORT_URL } from '../../../../../constants/urls';
import type { AppNavigationProp } from '../../../../../core/NavigationService/types';
import Logger from '../../../../../util/Logger';
import { fireImpact, ImpactMoment } from '../../../../../util/haptics';
import {
  canOpenPersistedVbaDetails,
  navigateToVbaOnboardingDestination,
  openVbaAccountSetup,
  openVbaEntry,
  resolveVbaOnboarding,
} from '../../../Ramp/Views/VirtualBankAccount/hooks/useVbaOnboardingRouting';
import { selectMoneyMovementNeobank } from '../../../../../selectors/featureFlagController/moneyAccount';
import type { VbaSourceCurrency } from '../../../../../util/region/getVbaSourceCurrency';
import {
  endVbaCufJourney,
  startVbaCufJourney,
} from '../../../Ramp/Views/VirtualBankAccount/vbaCufTrace';
import {
  VBA_CUF_END_REASON,
  VBA_CUF_ENTRY_SURFACE,
} from '../../../Ramp/Views/VirtualBankAccount/vbaCufTags';
import { useSupportConsent } from '../../../../hooks/useSupportConsent';
import { useMoneyAnalytics } from '../../hooks/useMoneyAnalytics';
import { openInAppBrowser } from '../../utils/openInAppBrowser';
import {
  MONEY_BUTTON_INTENTS,
  MONEY_BUTTON_TYPES,
  MONEY_URLS,
  SCREEN_NAMES,
} from '../../constants/moneyEvents';
import MarketingMomentTitle from '../../../MarketingMomentTitle';
import { getAndroidVbaButtonRipple } from '../../../Ramp/Views/VirtualBankAccount/androidPressFeedback';
import {
  MONEY_VBA_HOME_CARD_CONFIG,
  type MoneyVbaHomeCardVariant,
} from './MoneyVbaHomeCardConfig';
import { MONEY_VBA_HOME_CARD_TEST_IDS } from './MoneyVbaHomeCard.testIds';
import MoneyVbaHomeCardHeroAnimation from './MoneyVbaHomeCardHeroAnimation';
import VbaModuleAnimation from '../VbaModuleAnimation';

const HERO_HEIGHT = 185;
/**
 * The hero art keeps the size it was designed at (the card is half the old
 * 658 x 370 artboard). The artboard is now larger than the card and draws past
 * it, so `heroContainer` crops it with the rounded corners.
 */
const HERO_ARTBOARD_SCALE = 0.5;

const styles = StyleSheet.create({
  heroContainer: {
    alignSelf: 'stretch',
    height: HERO_HEIGHT,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
});

/**
 * Hero background gradient, from the card's Figma spec (node 2158-5306):
 * `linear-gradient(224deg, #C66EF5 31.62%, #73A6FF 87.04%)` over a
 * `#C66EF5` fallback. React Native renders a single gradient layer, so the
 * spec's second layer is dropped.
 */
const HERO_GRADIENT_COLORS = [brandColor.purple300, brandColor.indigo200];
const HERO_GRADIENT_LOCATIONS = [0.3162, 0.8704];
const HERO_GRADIENT_ANGLE = 224;

type VbaHomeCardConfig =
  (typeof MONEY_VBA_HOME_CARD_CONFIG)[MoneyVbaHomeCardVariant];
type TrackButtonClicked = ReturnType<
  typeof useMoneyAnalytics
>['trackButtonClicked'];
type ResolvedVbaCardOnboarding = Awaited<
  ReturnType<typeof resolveVbaOnboarding>
>;

const trackVbaHomeCardCtaClick = (
  trackButtonClicked: TrackButtonClicked,
  config: VbaHomeCardConfig,
  redirectTarget:
    | typeof SCREEN_NAMES.VBA_ONBOARDING
    | typeof MONEY_URLS.METAMASK_SUPPORT,
): void => {
  if (config.cta.isDisabled) {
    return;
  }
  if (config.analyticsCtaLabel) {
    trackButtonClicked({
      button_type: MONEY_BUTTON_TYPES.TEXT,
      button_intent: config.cta.buttonIntent,
      label_en: config.analyticsCtaLabel,
      label_localized: config.analyticsCtaLabel,
      redirect_target: redirectTarget,
    });
    return;
  }
  trackButtonClicked({
    button_type: MONEY_BUTTON_TYPES.TEXT,
    button_intent: config.cta.buttonIntent,
    label_key: `${config.i18nPrefix}.cta`,
    redirect_target: redirectTarget,
  });
};

const tryOpenSyncVbaHomeCard = (
  variant: MoneyVbaHomeCardVariant,
  source: string,
  navigation: AppNavigationProp,
): boolean => {
  // The pending card is itself derived from current KYC state, so its
  // destination is already known. Re-hydrating here only makes the card
  // flicker before opening the same screen.
  if (variant === 'kyc_pending') {
    navigateToVbaOnboardingDestination(navigation, 'kycPending');
    return true;
  }

  // Only an Approved autoramp can open details from persisted state.
  // identity_verified is the no-autoramp case and hydrates asynchronously.
  // Money home stays mounted under details, so callers must not leave a
  // pending guard behind after returning.
  if (variant === 'account_is_ready' && canOpenPersistedVbaDetails()) {
    openVbaEntry(navigation, { source });
    return true;
  }

  // Always open the loading screen from get_started so VbaOnboardingLoading
  // owns hydration (and decides splash vs fox from shouldShowVbaSplash)
  // instead of waiting on the home card CTA.
  if (variant === 'get_started') {
    openVbaEntry(navigation, { source });
    return true;
  }

  return false;
};

const navigateResolvedVbaHomeCard = ({
  resolved,
  variant,
  source,
  navigation,
  chooseCurrency,
  sourceCurrency,
}: {
  resolved: ResolvedVbaCardOnboarding;
  variant: MoneyVbaHomeCardVariant;
  source: string;
  navigation: AppNavigationProp;
  chooseCurrency: boolean;
  sourceCurrency?: VbaSourceCurrency;
}): void => {
  if (resolved.status === 'error') {
    endVbaCufJourney(false, VBA_CUF_END_REASON.ERROR);
    navigateToVbaOnboardingDestination(navigation, 'error');
    return;
  }

  Logger.log('[vba-onboarding] resume', {
    source,
    snapshot: resolved.snapshot,
    destinationId: resolved.destinationId,
  });
  // The identity_verified card already tells the user they passed KYC,
  // so skip the Identity verified screen and go where its Continue goes.
  // Any other resolved destination (e.g. KYC changed since the card
  // rendered) opens as usual.
  if (
    variant === 'identity_verified' &&
    resolved.destinationId === 'identityVerified'
  ) {
    openVbaAccountSetup(navigation, chooseCurrency, sourceCurrency);
    return;
  }
  navigateToVbaOnboardingDestination(
    navigation,
    resolved.destinationId,
    resolved.snapshot,
  );
};

/**
 * VBA identity-status card on Money home. Renders every card variant
 * (get_started, identity_verified, account_is_ready, kyc_pending,
 * finish_verification, kyc_decision, kyc_retry). Every title uses
 * {@link MarketingMomentTitle} at DisplayMd so Grotzec locales get the hero
 * face and other locales fall back. Remaining per-variant differences — copy,
 * analytics names, CTA treatment, hero art, and optional Rive hero — live in
 * {@link MONEY_VBA_HOME_CARD_CONFIG}.
 *
 * The card variant is chosen by {@link useVbaHomeCard}. The CTA hydrates while
 * this card remains visible, then opens the resolved onboarding destination.
 * This avoids flashing a standalone full-screen loading route. For `kyc_retry`
 * that destination is the retry screen. The terminal `kyc_decision` card opens
 * the MetaMask support article through the support consent sheet instead.
 */
const MoneyVbaHomeCard = ({
  variant,
  sourceCurrency,
  onDismiss,
  onRoutingChange,
}: {
  variant: MoneyVbaHomeCardVariant;
  /** Market currency serving the user, when one resolved. */
  sourceCurrency?: VbaSourceCurrency;
  /** Called after the dismissible variant hides itself. */
  onDismiss?: () => void;
  /** Called when the CTA starts and stops resolving its destination. */
  onRoutingChange?: (isRouting: boolean) => void;
}) => {
  const tw = useTailwind();
  const config = MONEY_VBA_HOME_CARD_CONFIG[variant];
  const testIds = MONEY_VBA_HOME_CARD_TEST_IDS[variant];
  const navigation = useNavigation<AppNavigationProp>();
  const { chooseCurrency } = useSelector(selectMoneyMovementNeobank);
  const { openSupportWithConsent } = useSupportConsent();
  const { trackButtonClicked, trackComponentViewed } = useMoneyAnalytics({
    screen_name: SCREEN_NAMES.MONEY_HOME,
    component_name: config.componentName,
  });
  const hasTrackedCardViewRef = useRef(false);
  const hasPendingCtaOpenRef = useRef(false);
  const isMountedRef = useRef(true);
  const [isDismissed, setIsDismissed] = useState(false);
  const [isRouting, setIsRouting] = useState(false);

  useEffect(() => {
    if (hasTrackedCardViewRef.current) {
      return;
    }
    hasTrackedCardViewRef.current = true;
    trackComponentViewed();
  }, [trackComponentViewed]);

  useEffect(
    () => () => {
      isMountedRef.current = false;
    },
    [],
  );

  const handleCtaPress = useCallback(async (): Promise<void> => {
    // A status-only CTA (KYC_PENDING) is disabled and never fires.
    if (hasPendingCtaOpenRef.current || config.cta.isDisabled) {
      return;
    }
    fireImpact(ImpactMoment.SecondaryCTA);

    if (config.cta.opensSupportArticle) {
      trackVbaHomeCardCtaClick(
        trackButtonClicked,
        config,
        MONEY_URLS.METAMASK_SUPPORT,
      );
      openSupportWithConsent(
        (url): void => openInAppBrowser(navigation, url),
        METAMASK_SUPPORT_URL,
      );
      return;
    }
    trackVbaHomeCardCtaClick(
      trackButtonClicked,
      config,
      SCREEN_NAMES.VBA_ONBOARDING,
    );
    startVbaCufJourney(VBA_CUF_ENTRY_SURFACE.HOME_CARD);

    if (tryOpenSyncVbaHomeCard(variant, config.source, navigation)) {
      return;
    }

    hasPendingCtaOpenRef.current = true;
    setIsRouting(true);
    onRoutingChange?.(true);
    try {
      const resolved = await resolveVbaOnboarding(config.source);
      // Navigate only while Money home is in front. The card may have
      // unmounted (resolving can change the state that picks it), or the user
      // may have switched tabs while it stayed mounted.
      if (!navigation.isFocused()) {
        endVbaCufJourney(false, VBA_CUF_END_REASON.BAILED);
        return;
      }
      navigateResolvedVbaHomeCard({
        resolved,
        variant,
        source: config.source,
        navigation,
        chooseCurrency,
        sourceCurrency,
      });
    } catch (error) {
      Logger.error(error as Error, {
        tags: { feature: 'vba-onboarding' },
        context: {
          name: 'MoneyVbaHomeCard',
          data: { source: config.source },
        },
      });
      if (navigation.isFocused()) {
        endVbaCufJourney(false, VBA_CUF_END_REASON.ERROR);
        navigateToVbaOnboardingDestination(navigation, 'error');
      } else {
        endVbaCufJourney(false, VBA_CUF_END_REASON.BAILED);
      }
    } finally {
      hasPendingCtaOpenRef.current = false;
      if (isMountedRef.current) {
        setIsRouting(false);
      }
      onRoutingChange?.(false);
    }
  }, [
    chooseCurrency,
    config,
    navigation,
    onRoutingChange,
    openSupportWithConsent,
    sourceCurrency,
    trackButtonClicked,
    variant,
  ]);

  const handleDismissPress = useCallback(() => {
    trackButtonClicked({
      button_type: MONEY_BUTTON_TYPES.TEXT,
      button_intent: MONEY_BUTTON_INTENTS.DISMISS,
      label_key: `${config.i18nPrefix}.dismiss`,
    });
    setIsDismissed(true);
    onDismiss?.();
  }, [config, onDismiss, trackButtonClicked]);

  if (isDismissed) {
    return null;
  }

  const { cta } = config;
  const ctaLabel = strings(`${config.i18nPrefix}.cta`);
  const description =
    config.currencyDescriptionI18nKey && sourceCurrency
      ? strings(config.currencyDescriptionI18nKey, {
          currency: sourceCurrency,
        })
      : strings(`${config.i18nPrefix}.description`);
  const ctaButton = cta.isDisabled ? (
    <ButtonBase
      size={ButtonBaseSize.Lg}
      isFullWidth
      isDisabled
      testID={testIds.CTA_BUTTON}
    >
      {ctaLabel}
    </ButtonBase>
  ) : (
    <ButtonBase
      size={ButtonBaseSize.Lg}
      isFullWidth
      className={cta.className}
      textClassName={() => cta.textClassName}
      isLoading={isRouting}
      // The loading state toggles whether Fabric flattens this row. Navigating
      // away while resetting `isRouting` in `finally` can otherwise crash
      // Android re-parenting the label ("addViewAt: ... View already has a parent").
      contentWrapperProps={{ collapsable: false }}
      android_ripple={getAndroidVbaButtonRipple()}
      onPress={handleCtaPress}
      testID={testIds.CTA_BUTTON}
    >
      {ctaLabel}
    </ButtonBase>
  );

  let hero: React.ReactNode;
  if (config.hasVbaModuleHero) {
    hero = (
      <VbaModuleAnimation
        mode="banner"
        height={HERO_HEIGHT}
        artboardScale={HERO_ARTBOARD_SCALE}
        fallback={config.heroArt.source}
        fallbackSize={{
          width: config.heroArt.width,
          height: config.heroArt.height,
        }}
      />
    );
  } else if (config.heroAnimation) {
    hero = (
      <MoneyVbaHomeCardHeroAnimation
        animation={config.heroAnimation}
        fallback={config.heroArt}
      />
    );
  } else {
    hero = (
      <Image
        source={config.heroArt.source}
        style={{
          width: config.heroArt.width,
          height: config.heroArt.height,
        }}
        resizeMode="contain"
      />
    );
  }

  return (
    <Box
      testID={testIds.CONTAINER}
      className="mx-4 mt-2 rounded-2xl bg-muted p-4"
    >
      <LinearGradient
        colors={HERO_GRADIENT_COLORS}
        locations={HERO_GRADIENT_LOCATIONS}
        useAngle
        angle={HERO_GRADIENT_ANGLE}
        style={styles.heroContainer}
      >
        {hero}
      </LinearGradient>
      <Box className="gap-1 py-4">
        <MarketingMomentTitle
          variant={TextVariant.DisplayMd}
          color={TextColor.TextDefault}
          // `style` overrides the default title classes.
          // These classes match the StepperCard title line box.
          style={tw.style('leading-[32px] tracking-[0px] py-0 mb-0')}
          testID={testIds.TITLE}
        >
          {strings(`${config.i18nPrefix}.title`)}
        </MarketingMomentTitle>
        <Text
          variant={TextVariant.BodyMd}
          fontWeight={FontWeight.Medium}
          color={TextColor.TextAlternative}
          testID={testIds.DESCRIPTION}
        >
          {description}
        </Text>
      </Box>
      {config.isDismissible ? (
        <Box className="flex-row gap-3">
          <Box className="flex-1">
            <ButtonBase
              size={ButtonBaseSize.Lg}
              isFullWidth
              className="bg-muted"
              textProps={{ className: 'text-default' }}
              onPress={handleDismissPress}
              testID={testIds.DISMISS_BUTTON}
            >
              {strings(`${config.i18nPrefix}.dismiss`)}
            </ButtonBase>
          </Box>
          <Box className="flex-1">{ctaButton}</Box>
        </Box>
      ) : (
        ctaButton
      )}
    </Box>
  );
};

export default MoneyVbaHomeCard;
