import React, { useEffect } from 'react';
import { AccessibilityInfo } from 'react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import {
  BannerAlert,
  BannerAlertSeverity,
  BottomSheet,
  Box,
  Button,
  ButtonSize,
  ButtonVariant,
  Checkbox,
  FontWeight,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../../../locales/i18n';
import { isProduction } from '../../../../../../util/environment';
import { PLANS, type PlanId, type PlanOption } from '../Benefits.constants';
import { BenefitsTestIds } from '../Benefits.testIds';
import type { PlanSelectorCardCopy } from '../utils/getMoneyAccountPlusPricingCopy';
import {
  PLUS_PRICING_STATUS,
  type PlusPricingStatus,
} from '../utils/mapMoneyAccountPlusPricing';
import PlanSelectorCard from './PlanSelectorCard';
import PlanSelectorCardSkeleton from './PlanSelectorCardSkeleton';

export interface VisiblePlan {
  plan: PlanOption;
  copy: PlanSelectorCardCopy;
}

interface PlanSelectionSheetProps {
  visiblePlans: VisiblePlan[];
  selectedPlanId: PlanId;
  isPlansLoading: boolean;
  /** True while the price request is loading. Hides the empty-state banners. */
  isPricingLoading: boolean;
  hasError: boolean;
  pricingStatus: PlusPricingStatus;
  canSelectPlans: boolean;
  isSubmitting: boolean;
  isContinueDisabled: boolean;
  continueLabel: string;
  errorMessage?: string;
  enableTestClocks: boolean;
  onEnableTestClocksChange: (value: boolean) => void;
  onPlanPress: (planId: PlanId) => void;
  onRetry: () => void;
  onContinue: () => void;
  onClose: () => void;
}

interface PricingNoticeProps {
  testID: string;
  severity: BannerAlertSeverity;
  description: string;
  onRetry: () => void;
}

// Figma places the title 23px below the drag handle container.
const TITLE_TOP_OFFSET = 23;

const PricingNotice = ({
  testID,
  severity,
  description,
  onRetry,
}: PricingNoticeProps) => (
  <Box className="flex flex-col gap-y-3" testID={testID}>
    <BannerAlert severity={severity} description={description} />
    <Button
      variant={ButtonVariant.Secondary}
      size={ButtonSize.Lg}
      onPress={onRetry}
      testID={BenefitsTestIds.PRICING_RETRY_BUTTON}
      isFullWidth
    >
      {strings('pro_subscription.pricing.retry')}
    </Button>
  </Box>
);

/**
 * Bottom sheet that lets the member pick a plan before checkout starts.
 * Layout follows the "Choose plan" Figma frame: 24px title block, 12px gap
 * between cards, 24px above the Continue button.
 */
const PlanSelectionSheet = ({
  visiblePlans,
  selectedPlanId,
  isPlansLoading,
  isPricingLoading,
  hasError,
  pricingStatus,
  canSelectPlans,
  isSubmitting,
  isContinueDisabled,
  continueLabel,
  errorMessage,
  enableTestClocks,
  onEnableTestClocksChange,
  onPlanPress,
  onRetry,
  onContinue,
  onClose,
}: PlanSelectionSheetProps) => {
  const tw = useTailwind();
  const showPricingNotice = !isPricingLoading && !hasError;

  // A live region alone is not read on iOS. The sheet mounts when it reopens
  // after a failed checkout, so this also covers the reopen case
  // (WCAG 4.1.3 status messages).
  useEffect(() => {
    if (!errorMessage) {
      return;
    }
    AccessibilityInfo.announceForAccessibility(errorMessage);
  }, [errorMessage]);

  return (
    <BottomSheet
      onClose={onClose}
      className="rounded-t-3xl"
      testID={BenefitsTestIds.PLAN_SHEET}
    >
      <Box
        className="px-4 pb-6"
        style={tw.style({ paddingTop: TITLE_TOP_OFFSET })}
      >
        <Text
          variant={TextVariant.HeadingLg}
          fontWeight={FontWeight.Bold}
          accessibilityRole="header"
          testID={BenefitsTestIds.PLAN_SHEET_TITLE}
        >
          {strings('pro_subscription.plan_sheet.title')}
        </Text>
        <Text
          variant={TextVariant.BodySm}
          fontWeight={FontWeight.Medium}
          color={TextColor.TextAlternative}
          className="mt-2"
          testID={BenefitsTestIds.PLAN_SHEET_SUBTITLE}
        >
          {strings('pro_subscription.plan_sheet.subtitle')}
        </Text>

        <Box className="mt-6 flex flex-col gap-y-3">
          {isPlansLoading ? (
            <Box
              className="flex flex-col gap-y-3"
              testID={BenefitsTestIds.PRICING_LOADING}
              accessibilityLabel={strings('pro_subscription.pricing.loading')}
            >
              {PLANS.map((plan) => (
                <PlanSelectorCardSkeleton key={plan.id} />
              ))}
            </Box>
          ) : null}

          {hasError ? (
            <PricingNotice
              testID={BenefitsTestIds.PRICING_ERROR}
              severity={BannerAlertSeverity.Danger}
              description={strings('pro_subscription.pricing.error')}
              onRetry={onRetry}
            />
          ) : null}

          {showPricingNotice &&
          pricingStatus === PLUS_PRICING_STATUS.unavailable ? (
            <PricingNotice
              testID={BenefitsTestIds.PRICING_UNAVAILABLE}
              severity={BannerAlertSeverity.Warning}
              description={strings('pro_subscription.pricing.unavailable')}
              onRetry={onRetry}
            />
          ) : null}

          {showPricingNotice &&
          pricingStatus === PLUS_PRICING_STATUS.malformed ? (
            <PricingNotice
              testID={BenefitsTestIds.PRICING_MALFORMED}
              severity={BannerAlertSeverity.Danger}
              description={strings('pro_subscription.pricing.malformed')}
              onRetry={onRetry}
            />
          ) : null}

          {canSelectPlans
            ? visiblePlans.map(({ plan, copy }) => (
                <PlanSelectorCard
                  key={plan.id}
                  plan={plan}
                  copy={copy}
                  isSelected={selectedPlanId === plan.id}
                  isDisabled={isSubmitting}
                  onPress={onPlanPress}
                />
              ))
            : null}
        </Box>

        <Box className="mt-6 flex flex-col gap-y-4">
          {!isProduction() ? (
            <Checkbox
              label={strings('pro_subscription.enable_stripe_test_clocks')}
              labelProps={{ style: tw.style('flex-1') }}
              isSelected={enableTestClocks}
              onChange={onEnableTestClocksChange}
              testID={BenefitsTestIds.TEST_CLOCKS_CHECKBOX}
              className="items-start"
            />
          ) : null}

          {errorMessage ? (
            <BannerAlert
              severity={BannerAlertSeverity.Danger}
              description={errorMessage}
              testID={BenefitsTestIds.JOIN_ERROR}
            />
          ) : null}

          <Button
            variant={ButtonVariant.Primary}
            size={ButtonSize.Lg}
            onPress={onContinue}
            testID={BenefitsTestIds.PLAN_SHEET_CTA_BUTTON}
            isDisabled={isContinueDisabled}
            isLoading={isSubmitting}
            isFullWidth
          >
            {continueLabel}
          </Button>
        </Box>
      </Box>
    </BottomSheet>
  );
};

export default PlanSelectionSheet;
