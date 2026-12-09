import React from 'react';
import { TouchableOpacity } from 'react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import {
  Box,
  BoxAlignItems,
  BoxFlexDirection,
  Icon,
  IconName,
  IconSize,
  Text,
  TextColor,
  TextVariant,
  Tag,
  TagSeverity,
  FontWeight,
} from '@metamask/design-system-react-native';
import { ORANGE_LIME, PLAN_IDS, type PlanOption } from '../Benefits.constants';
import { BenefitsTestIds } from '../Benefits.testIds';
import { strings } from '../../../../../../../locales/i18n';
import type { PlanSelectorCardCopy } from '../utils/getMoneyAccountPlusPricingCopy';

interface PlanSelectorCardProps {
  plan: PlanOption;
  copy: PlanSelectorCardCopy;
  isSelected: boolean;
  isDisabled?: boolean;
  onPress: (planId: PlanOption['id']) => void;
}

interface TrialBannerProps {
  planId: PlanOption['id'];
  trialLabel?: string;
  isSelected: boolean;
}

interface PlanSelectorDetailsProps {
  plan: PlanOption;
  copy: PlanSelectorCardCopy;
}

interface PlanSelectorRadioProps {
  planId: PlanOption['id'];
  isSelected: boolean;
}

const getPlanCardAccessibilityLabel = (
  plan: PlanOption,
  copy: PlanSelectorCardCopy,
) =>
  [
    copy.trialLabel,
    strings(plan.label),
    copy.savingsBadge,
    copy.price,
    copy.subPrice,
  ]
    .filter((part): part is string => part !== undefined && part.length > 0)
    .join(', ');

// Only the selected plan shows the free trial. The banner is inverted
// (light surface in dark mode), so the label needs the inverse foreground.
const TrialBanner = ({ planId, trialLabel, isSelected }: TrialBannerProps) => {
  if (!isSelected || !trialLabel) {
    return null;
  }

  return (
    <Box
      className="items-center bg-icon-default py-0.5"
      testID={BenefitsTestIds.PLAN_CARD_TRIAL(planId)}
    >
      <Text
        variant={TextVariant.BodyXs}
        fontWeight={FontWeight.Medium}
        className="text-center text-icon-inverse"
      >
        {trialLabel}
      </Text>
    </Box>
  );
};

const PlanSelectorDetails = ({ plan, copy }: PlanSelectorDetailsProps) => (
  <Box className="flex min-w-0 flex-1 flex-col gap-y-1">
    <Box className="flex flex-row flex-wrap items-center gap-x-2 gap-y-1">
      <Text variant={TextVariant.BodyMd} fontWeight={FontWeight.Bold}>
        {strings(plan.label)}
      </Text>

      {copy.savingsBadge ? (
        <Tag
          severity={TagSeverity.Info}
          startIconName={IconName.Tag}
          className="self-center"
          testID={BenefitsTestIds.PLAN_CARD_SAVINGS_BADGE(plan.id)}
        >
          {copy.savingsBadge}
        </Tag>
      ) : null}
    </Box>

    <Box className="flex flex-row flex-wrap items-center gap-1">
      <Text
        variant={TextVariant.BodyMd}
        fontWeight={FontWeight.Bold}
        className="shrink"
        testID={BenefitsTestIds.PLAN_CARD_PRICE(plan.id)}
      >
        {copy.price}
      </Text>
      {copy.subPrice ? (
        <Text
          variant={TextVariant.BodyMd}
          color={TextColor.TextAlternative}
          className="shrink"
          testID={BenefitsTestIds.PLAN_CARD_SUB_PRICE(plan.id)}
        >
          {copy.subPrice}
        </Text>
      ) : null}
    </Box>
  </Box>
);

const PlanSelectorRadio = ({ planId, isSelected }: PlanSelectorRadioProps) => (
  <Box
    className={`size-8 shrink-0 items-center justify-center rounded-full ${isSelected ? '' : 'border border-border-muted bg-background-muted'}`}
    style={isSelected ? { backgroundColor: ORANGE_LIME } : undefined}
    testID={BenefitsTestIds.PLAN_CARD_RADIO(planId)}
  >
    {isSelected && (
      <Icon
        name={IconName.CheckBold}
        size={IconSize.Sm}
        className="text-black"
      />
    )}
  </Box>
);

const PlanSelectorCard = ({
  plan,
  copy,
  isSelected,
  isDisabled = false,
  onPress,
}: PlanSelectorCardProps) => {
  const tw = useTailwind();

  return (
    <TouchableOpacity
      onPress={() => onPress(plan.id)}
      disabled={isDisabled}
      style={tw.style(isDisabled && 'opacity-50')}
      accessibilityRole="radio"
      accessibilityState={{ checked: isSelected, disabled: isDisabled }}
      accessibilityLabel={getPlanCardAccessibilityLabel(plan, copy)}
      testID={BenefitsTestIds.PLAN_CARD(plan.id)}
      activeOpacity={1}
    >
      <Box
        className={`overflow-hidden rounded-2xl border bg-background-muted ${isSelected ? 'border-border-default' : 'border-border-muted'}`}
      >
        {plan.id === PLAN_IDS.monthly ? (
          <TrialBanner
            planId={plan.id}
            trialLabel={copy.trialLabel}
            isSelected={isSelected}
          />
        ) : null}
        <Box
          flexDirection={BoxFlexDirection.Row}
          alignItems={BoxAlignItems.Center}
          className="flex flex-row items-center justify-between gap-3 p-4"
        >
          <PlanSelectorDetails plan={plan} copy={copy} />
          <PlanSelectorRadio planId={plan.id} isSelected={isSelected} />
        </Box>
        {plan.id === PLAN_IDS.annual ? (
          <TrialBanner
            planId={plan.id}
            trialLabel={copy.trialLabel}
            isSelected={isSelected}
          />
        ) : null}
      </Box>
    </TouchableOpacity>
  );
};

export default PlanSelectorCard;
