import React, { useCallback, useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import {
  Box,
  BoxFlexDirection,
  Button,
  ButtonIconSize,
  ButtonSize,
  ButtonVariant,
  FontWeight,
  IconName,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import ButtonIconGlass from '../../../../../component-library/components-temp/ButtonIconGlass';
import HeroGraphic from '../../../../../images/orange-splash-hero.svg';
import CheckIcon from '../../../../../images/orange-splash-check.svg';
import useMoneyPremiumVaultRate from '../../../../UI/Money/hooks/useMoneyPremiumVaultRate';
import {
  DEFAULT_PLAN,
  PLANS,
  SPLASH_BENEFITS,
  type PlanId,
} from './Benefits.constants';
import { BenefitsTestIds } from './Benefits.testIds';
import PlanSelectionSheet from './components/PlanSelectionSheet';
import { strings } from '../../../../../../locales/i18n';
import { useSubscriptionPricing } from './hooks/useSubscriptionPricing';
import { useMoneyAccountPlusTrialEligibility } from './hooks/useMoneyAccountPlusTrialEligibility';
import {
  getPlanSelectorCardCopy,
  resolveSelectedPlanId,
} from './utils/getMoneyAccountPlusPricingCopy';
import {
  getSelectedPlusPlan,
  type SelectedPlusPlan,
} from './utils/getSelectedPlusPlan';
import { useStartProSubscription } from '../../hooks/useStartProSubscription';
import { isSubscriptionAlreadyStartingError } from '../../hooks/isSubscriptionAlreadyStartingError';
import { StartProSubscriptionOutcome } from '../../utils/proSubscriptionPaymentStatus';
import {
  PLUS_PRICING_STATUS,
  type PlusPricingStatus,
} from './utils/mapMoneyAccountPlusPricing';

// Figma: hero starts 72px below the status bar, close button 16px below it.
const HERO_TOP_OFFSET = 72;
const CLOSE_BUTTON_TOP_OFFSET = 16;
const HERO_ASPECT_RATIO = 361 / 203;
const FOOTER_BOTTOM_PADDING = 8;

interface BenefitsProps {
  onSuccess: (plan: SelectedPlusPlan) => void;
  /** On-ramp or bridge funding is still in flight. Caller opens Pro Hub. */
  onProcessing: () => void;
  onCheckoutStart: () => void;
  onCheckoutError: () => void;
  onPlanChange?: (planId: PlanId) => void;
  initialPlan?: PlanId;
  onClose: () => void;
}

/**
 * Plan cards stay hidden while prices load, and while the trial check is
 * still running. A pricing error, or a price list that cannot be shown,
 * does not wait on the trial check.
 *
 * @param isPricingLoading - True while subscription prices are loading.
 * @param isTrialEligibilityLoading - True while the trial check is loading.
 * @param hasError - True when prices failed to load.
 * @param pricingStatus - Resolved price-list status.
 * @returns Whether the plan cards and trial copy should stay hidden.
 */
function isBenefitsPlanListLoading(
  isPricingLoading: boolean,
  isTrialEligibilityLoading: boolean,
  hasError: boolean,
  pricingStatus: PlusPricingStatus,
): boolean {
  if (isPricingLoading) {
    return true;
  }
  if (
    hasError ||
    pricingStatus === PLUS_PRICING_STATUS.unavailable ||
    pricingStatus === PLUS_PRICING_STATUS.malformed
  ) {
    return false;
  }
  return isTrialEligibilityLoading;
}

/**
 * Subtitle for the plan sheet. Shows the trial duration when the selected plan
 * offers a trial; otherwise falls back to the no-commitment copy.
 *
 * @param isPlansLoading - True while plan cards are still hidden.
 * @param trialDays - Free-trial length in days for the selected plan, if any.
 * @returns The localized sheet subtitle.
 */
function getSheetSubtitle(
  isPlansLoading: boolean,
  trialDays: number | undefined,
): string {
  if (!isPlansLoading && trialDays !== undefined) {
    return strings('pro_subscription.plan_sheet.subtitle_trial', {
      days: String(trialDays),
    });
  }
  return strings('pro_subscription.plan_sheet.subtitle');
}

/**
 * Label for the plan sheet button. Loading copy is shown until the trial
 * check finishes.
 *
 * @param isPlansLoading - True while plan cards are still hidden.
 * @param trialDays - Free-trial length in days for the selected plan, if any.
 * @returns The localized button label.
 */
function getContinueLabel(
  isPlansLoading: boolean,
  trialDays: number | undefined,
): string {
  if (isPlansLoading) {
    return strings('pro_subscription.pricing.loading');
  }
  if (trialDays !== undefined) {
    return strings('pro_subscription.plan_sheet.cta_trial', {
      days: String(trialDays),
    });
  }
  return strings('pro_subscription.plan_sheet.continue');
}

/**
 * Label for the splash CTA. Shows the trial length when the user can start a
 * trial on the default plan; otherwise shows the join copy.
 *
 * @param trialDays - Free-trial length in days for the splash plan, if any.
 * @returns The localized button label.
 */
function getSplashCtaLabel(trialDays: number | undefined): string {
  if (trialDays !== undefined) {
    return strings('pro_subscription.plan_sheet.cta_trial', {
      days: String(trialDays),
    });
  }
  return strings('pro_subscription.join_orange');
}

/**
 * Body copy for a splash benefit row. The member rate row shows the live
 * premium vault APY. When no rate is loaded it shows copy without a number.
 *
 * @param benefit - Splash benefit row, with its i18n body key.
 * @param ratePercentFormatted - Live premium rate, for example `7.1%`.
 * @returns The localized body text.
 */
function getSplashBenefitBody(
  benefit: { id: string; body: string },
  ratePercentFormatted: string | undefined,
): string {
  if (benefit.id !== 'rate') {
    return strings(benefit.body);
  }
  if (ratePercentFormatted === undefined) {
    return strings('pro_subscription.splash.benefits.rate.body_unavailable');
  }
  return strings(benefit.body, { rate: ratePercentFormatted });
}

const Benefits = ({
  onSuccess,
  onProcessing,
  onCheckoutStart,
  onCheckoutError,
  onPlanChange,
  initialPlan,
  onClose,
}: BenefitsProps) => {
  const tw = useTailwind();
  const insets = useSafeAreaInsets();
  const { plusPricing, isLoading, hasError, retry } = useSubscriptionPricing();
  const { isEligibleForTrial, isLoading: isTrialEligibilityLoading } =
    useMoneyAccountPlusTrialEligibility();
  const { startSubscription, isSubmitting, errorMessage } =
    useStartProSubscription();
  const { ratePercentFormatted } = useMoneyPremiumVaultRate();
  const [selectedPlan, setSelectedPlan] = useState<string>(
    initialPlan ?? DEFAULT_PLAN,
  );

  const [enableTestClocks, setEnableTestClocks] = useState(false);
  const [isPlanSheetOpen, setIsPlanSheetOpen] = useState(false);

  const resolvedPlan = resolveSelectedPlanId(selectedPlan, plusPricing);
  const isPricingReady = plusPricing.status === PLUS_PRICING_STATUS.ready;

  const visiblePlans = useMemo(
    () =>
      PLANS.flatMap((plan) => {
        const copy = getPlanSelectorCardCopy(
          plan.id,
          plusPricing,
          isEligibleForTrial,
        );
        if (copy === undefined) {
          return [];
        }
        return [{ plan, copy }];
      }),
    [plusPricing, isEligibleForTrial],
  );

  const selectedPlanTrialDays = visiblePlans.find(
    ({ plan }) => plan.id === resolvedPlan,
  )?.copy.trialDays;

  const selectedPlanOffersTrial = selectedPlanTrialDays !== undefined;

  const isPlansLoading = isBenefitsPlanListLoading(
    isLoading,
    isTrialEligibilityLoading,
    hasError,
    plusPricing.status,
  );
  const canSelectPlans =
    !isPlansLoading && !hasError && isPricingReady && visiblePlans.length > 0;
  const sheetTrialDays = canSelectPlans ? selectedPlanTrialDays : undefined;
  const isContinueDisabled = !canSelectPlans || isSubmitting;

  const handleJoinPress = useCallback(() => {
    setIsPlanSheetOpen(true);
  }, []);

  const handlePlanSheetClose = useCallback(() => {
    setIsPlanSheetOpen(false);
  }, []);

  const handleClosePress = useCallback(() => {
    if (isPlanSheetOpen || isSubmitting) {
      return;
    }
    onClose();
  }, [isPlanSheetOpen, isSubmitting, onClose]);

  const handleContinuePress = useCallback(async () => {
    if (isContinueDisabled) {
      return;
    }

    const checkoutPlan = getSelectedPlusPlan(resolvedPlan, plusPricing);
    if (checkoutPlan === undefined) {
      return;
    }

    onCheckoutStart();

    try {
      const { outcome } = await startSubscription(checkoutPlan, {
        isTrial: selectedPlanOffersTrial,
        enableTestClocks,
      });
      if (outcome === StartProSubscriptionOutcome.Processing) {
        onProcessing();
        return;
      }
      onSuccess(checkoutPlan);
    } catch (error) {
      // A second tap rejects while the first checkout is still running.
      // Treating that as a failure clears checkout and skips Success.
      if (isSubscriptionAlreadyStartingError(error)) {
        return;
      }
      // The hook logs the failure and exposes localized error state. The
      // error banner lives in the plan sheet, so reopen it when the user
      // dismissed the sheet while checkout was running.
      setIsPlanSheetOpen(true);
      onCheckoutError();
    }
  }, [
    isContinueDisabled,
    onCheckoutError,
    onCheckoutStart,
    onProcessing,
    onSuccess,
    enableTestClocks,
    plusPricing,
    resolvedPlan,
    selectedPlanOffersTrial,
    startSubscription,
  ]);

  const handlePlanPress = useCallback(
    (planId: PlanId) => {
      setSelectedPlan(planId);
      onPlanChange?.(planId);
    },
    [onPlanChange],
  );

  return (
    <View
      style={tw.style('flex-1 bg-background-default')}
      testID={BenefitsTestIds.CONTAINER}
    >
      <ScrollView
        showsVerticalScrollIndicator={false}
        style={tw.style('flex-1')}
        contentContainerStyle={tw.style('pb-8', {
          paddingTop: insets.top + HERO_TOP_OFFSET,
        })}
      >
        <Box className="px-4">
          <View
            style={tw.style('w-full', { aspectRatio: HERO_ASPECT_RATIO })}
            testID={BenefitsTestIds.HERO}
          >
            <HeroGraphic name="orange-splash-hero" width="100%" height="100%" />
          </View>
          <Text
            variant={TextVariant.BodyMd}
            fontWeight={FontWeight.Medium}
            className="mt-6"
            testID={BenefitsTestIds.EYEBROW}
          >
            {strings('pro_subscription.splash.eyebrow')}
          </Text>
          <Text
            variant={TextVariant.DisplayMd}
            fontWeight={FontWeight.Bold}
            className="mt-3"
            accessibilityRole="header"
            testID={BenefitsTestIds.TITLE}
          >
            {strings('pro_subscription.splash.title')}
          </Text>
          <Text
            variant={TextVariant.BodyMd}
            color={TextColor.TextAlternative}
            className="mt-4"
            testID={BenefitsTestIds.BODY}
          >
            {strings('pro_subscription.splash.body')}
          </Text>
        </Box>

        <Box className="mt-6 gap-4 px-4">
          {SPLASH_BENEFITS.map((benefit) => (
            <Box
              key={benefit.id}
              flexDirection={BoxFlexDirection.Row}
              className="gap-4"
              testID={BenefitsTestIds.BENEFIT_ROW(benefit.id)}
            >
              <CheckIcon name="orange-splash-check" width={24} height={24} />
              <Box className="min-w-0 flex-1 gap-1">
                <Text
                  variant={TextVariant.BodyMd}
                  fontWeight={FontWeight.Medium}
                >
                  {strings(benefit.title)}
                </Text>
                <Text
                  variant={TextVariant.BodySm}
                  color={TextColor.TextAlternative}
                >
                  {getSplashBenefitBody(benefit, ratePercentFormatted)}
                </Text>
              </Box>
            </Box>
          ))}
        </Box>
      </ScrollView>

      <Box
        className="bg-background-default px-4 pt-4"
        style={{ paddingBottom: insets.bottom + FOOTER_BOTTOM_PADDING }}
      >
        <Button
          variant={ButtonVariant.Primary}
          size={ButtonSize.Lg}
          onPress={handleJoinPress}
          testID={BenefitsTestIds.CTA_BUTTON}
          isFullWidth
        >
          {getSplashCtaLabel(selectedPlanTrialDays)}
        </Button>
      </Box>

      <View
        style={tw.style('absolute right-4', {
          top: insets.top + CLOSE_BUTTON_TOP_OFFSET,
        })}
        pointerEvents={isPlanSheetOpen ? 'none' : 'auto'}
      >
        <ButtonIconGlass
          isCapsule
          iconName={IconName.Close}
          size={ButtonIconSize.Md}
          onPress={handleClosePress}
          accessibilityLabel={strings('pro_subscription.splash.close')}
          testID={BenefitsTestIds.CLOSE_BUTTON}
        />
      </View>

      {isPlanSheetOpen ? (
        <PlanSelectionSheet
          visiblePlans={visiblePlans}
          selectedPlanId={resolvedPlan}
          isPlansLoading={isPlansLoading}
          isPricingLoading={isLoading}
          hasError={hasError}
          pricingStatus={plusPricing.status}
          canSelectPlans={canSelectPlans}
          isSubmitting={isSubmitting}
          isContinueDisabled={isContinueDisabled}
          subtitle={getSheetSubtitle(isPlansLoading, sheetTrialDays)}
          continueLabel={getContinueLabel(isPlansLoading, sheetTrialDays)}
          errorMessage={errorMessage}
          enableTestClocks={enableTestClocks}
          onEnableTestClocksChange={setEnableTestClocks}
          onPlanPress={handlePlanPress}
          onRetry={retry}
          onContinue={handleContinuePress}
          onClose={handlePlanSheetClose}
        />
      ) : null}
    </View>
  );
};

export default Benefits;
