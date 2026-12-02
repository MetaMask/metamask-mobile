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
import { strings } from '../../../../../../locales/i18n';
import { METAMASK_SUPPORT_URL } from '../../../../../constants/urls';
import type { AppNavigationProp } from '../../../../../core/NavigationService/types';
import Logger from '../../../../../util/Logger';
import Routes from '../../../../../constants/navigation/Routes';
import MoneyVbaRiveHero from './MoneyVbaRiveHero';
import { setVbaSplashContinue } from '../../Views/MoneyVbaSplashView/vbaSplashBridge';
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
import {
  MONEY_VBA_HOME_CARD_CONFIG,
  type MoneyVbaHomeCardVariant,
} from './MoneyVbaHomeCardConfig';
import { MONEY_VBA_HOME_CARD_TEST_IDS } from './MoneyVbaHomeCard.testIds';
import MoneyVbaHomeCardHeroAnimation from './MoneyVbaHomeCardHeroAnimation';

const styles = StyleSheet.create({
  heroContainer: {
    alignSelf: 'stretch',
    height: 185,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  vbaHero: {
    alignSelf: 'stretch',
    height: 185,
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

/**
 * VBA identity-status card on Money home. Renders every card variant
 * (get_started, identity_verified, account_is_ready, kyc_pending,
 * finish_verification, kyc_decision, kyc_retry). Per-variant differences —
 * copy, analytics names, CTA treatment, hero art, and optional Rive hero —
 * live in {@link MONEY_VBA_HOME_CARD_CONFIG}.
 *
 * The card variant is chosen by {@link useVbaHomeCard}. The CTA hydrates while
 * this card remains visible, then opens the resolved onboarding destination.
 * This avoids flashing a standalone full-screen loading route. For `kyc_retry`
 * that destination is the retry screen. The terminal `kyc_decision` card opens
 * the MetaMask support article through the support consent sheet instead.
 */
/** PROTOTYPE: max wait for VBA onboarding hydration before showing the error screen. */
const VBA_RESOLVE_TIMEOUT_MS = 10000;

const MoneyVbaHomeCard = ({
  variant,
  sourceCurrency,
  onDismiss,
}: {
  variant: MoneyVbaHomeCardVariant;
  /** Market currency serving the user, when one resolved. */
  sourceCurrency?: VbaSourceCurrency;
  /** Called after the dismissible variant hides itself. */
  onDismiss?: () => void;
}) => {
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

  useEffect(() => {
    // Re-set on mount so Fast Refresh (which re-runs effects) can't leave it
    // false on a card that's still mounted.
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const runCtaFlow = useCallback(
    async (fromSplash = false) => {
      // A status-only CTA (KYC_PENDING) is disabled and never fires.
      if (hasPendingCtaOpenRef.current || config.cta.isDisabled) {
        return;
      }
      fireImpact(ImpactMoment.SecondaryCTA);
      const trackCtaClicked = (
        redirectTarget:
          | typeof SCREEN_NAMES.VBA_ONBOARDING
          | typeof MONEY_URLS.METAMASK_SUPPORT,
      ): void => {
        // Nested functions do not keep the disabled narrowing from above.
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

      if (config.cta.opensSupportArticle) {
        trackCtaClicked(MONEY_URLS.METAMASK_SUPPORT);
        openSupportWithConsent(
          (url) => openInAppBrowser(navigation, url),
          METAMASK_SUPPORT_URL,
        );
        return;
      }
      trackCtaClicked(SCREEN_NAMES.VBA_ONBOARDING);
      startVbaCufJourney(VBA_CUF_ENTRY_SURFACE.HOME_CARD);
      hasPendingCtaOpenRef.current = true;

      // The pending card is itself derived from current KYC state, so its
      // destination is already known. Re-hydrating here only makes the card
      // flicker before opening the same screen.
      if (variant === 'kyc_pending') {
        navigateToVbaOnboardingDestination(navigation, 'kycPending');
        hasPendingCtaOpenRef.current = false;
        return;
      }

      // Only an Approved autoramp can open details from persisted state.
      // identity_verified is the no-autoramp case and hydrates below. This path
      // is synchronous, same as the pending card, and Money home stays mounted
      // under details, so the guard has to clear or the CTA stays dead after
      // the user comes back.
      if (variant === 'account_is_ready' && canOpenPersistedVbaDetails()) {
        openVbaEntry(navigation, { source: config.source });
        hasPendingCtaOpenRef.current = false;
        return;
      }

      // PROTOTYPE: from the splash, its own button shows the loading state, so
      // the banner underneath never gets stuck on a spinner.
      if (!fromSplash) setIsRouting(true);
      try {
        // PROTOTYPE: never wait forever on hydration (it can hang); fall back
        // to the error screen instead of leaving the CTA spinning.
        const resolved = await Promise.race([
          resolveVbaOnboarding(config.source),
          new Promise<{ status: 'error' }>((resolve) =>
            setTimeout(
              () => resolve({ status: 'error' }),
              VBA_RESOLVE_TIMEOUT_MS,
            ),
          ),
        ]);
        if (!isMountedRef.current) {
          return;
        }
        if (resolved.status === 'error') {
          endVbaCufJourney(false, VBA_CUF_END_REASON.ERROR);
          navigateToVbaOnboardingDestination(navigation, 'error');
          return;
        }

        Logger.log('[vba-onboarding] resume', {
          source: config.source,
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
      } catch (error) {
        Logger.error(error as Error, {
          tags: { feature: 'vba-onboarding' },
          context: {
            name: 'MoneyVbaHomeCard',
            data: { source: config.source },
          },
        });
        if (isMountedRef.current) {
          endVbaCufJourney(false, VBA_CUF_END_REASON.ERROR);
          navigateToVbaOnboardingDestination(navigation, 'error');
        }
      } finally {
        hasPendingCtaOpenRef.current = false;
        if (isMountedRef.current) {
          setIsRouting(false);
        }
      }
    },
    [
      chooseCurrency,
      config,
      navigation,
      openSupportWithConsent,
      sourceCurrency,
      trackButtonClicked,
      variant,
    ],
  );

  // PROTOTYPE: get_started opens the VBA splash first; its "Get started"
  // continues into the original flow above.
  const [heroWidth, setHeroWidth] = useState(0);

  const handleCtaPress = useCallback(() => {
    if (variant === 'get_started') {
      setVbaSplashContinue(() => {
        return runCtaFlow(true);
      });
      navigation.navigate(Routes.MONEY.VBA_SPLASH);
      return;
    }
    runCtaFlow();
  }, [navigation, runCtaFlow, variant]);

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
      onPress={handleCtaPress}
      testID={testIds.CTA_BUTTON}
    >
      {ctaLabel}
    </ButtonBase>
  );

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
        {variant === 'get_started' ? (
          // PROTOTYPE: VBA Rive hero (Intro, then device-tilt parallax).
          <Box
            style={styles.vbaHero}
            onLayout={(e) => setHeroWidth(e.nativeEvent.layout.width)}
          >
            {heroWidth > 0 ? (
              <MoneyVbaRiveHero
                mode="banner"
                width={heroWidth}
                height={185}
                fallback={config.heroArt}
              />
            ) : null}
          </Box>
        ) : config.heroAnimation ? (
          <MoneyVbaHomeCardHeroAnimation
            animation={config.heroAnimation}
            fallback={config.heroArt}
          />
        ) : (
          <Image
            source={config.heroArt.source}
            style={{
              width: config.heroArt.width,
              height: config.heroArt.height,
            }}
            resizeMode="contain"
          />
        )}
      </LinearGradient>
      <Box className="gap-1 py-4">
        <Text
          variant={TextVariant.HeadingLg}
          fontWeight={FontWeight.Bold}
          color={TextColor.TextDefault}
          testID={testIds.TITLE}
        >
          {strings(`${config.i18nPrefix}.title`)}
        </Text>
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
              textProps={{ twClassName: 'text-default' }}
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
