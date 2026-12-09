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
import { ORANGE_LIME, type PlanOption } from '../Benefits.constants';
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

interface PlanSelectorDetailsProps {
  plan: PlanOption;
  copy: PlanSelectorCardCopy;
  isSelected: boolean;
}

interface PlanSelectorRadioProps {
  planId: PlanOption['id'];
}

const getPlanCardAccessibilityLabel = (
  plan: PlanOption,
  copy: PlanSelectorCardCopy,
) =>
  [strings(plan.label), copy.savingsBadge, copy.price, copy.subPrice]
    .filter((part): part is string => part !== undefined && part.length > 0)
    .join(', ');

const PlanSelectorDetails = ({
  plan,
  copy,
  isSelected,
}: PlanSelectorDetailsProps) => {
  const primaryTextColor = isSelected
    ? TextColor.TextDefault
    : TextColor.TextAlternative;

  return (
    <Box className="flex min-w-0 flex-1 flex-col gap-y-1">
      <Box className="flex flex-row flex-wrap items-center gap-x-2 gap-y-1">
        <Text
          variant={TextVariant.BodyMd}
          fontWeight={FontWeight.Bold}
          color={primaryTextColor}
        >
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
          fontWeight={FontWeight.Medium}
          color={primaryTextColor}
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
};

const PlanSelectorRadio = ({ planId }: PlanSelectorRadioProps) => (
  <Box
    className="size-8 shrink-0 items-center justify-center rounded-full"
    style={{ backgroundColor: ORANGE_LIME }}
    testID={BenefitsTestIds.PLAN_CARD_RADIO(planId)}
  >
    <Icon name={IconName.CheckBold} size={IconSize.Sm} className="text-black" />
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
        className={`overflow-hidden rounded-2xl border ${
          isSelected
            ? 'border-transparent bg-background-muted shadow-lg'
            : 'border-border-muted bg-transparent'
        }`}
      >
        <Box
          flexDirection={BoxFlexDirection.Row}
          alignItems={BoxAlignItems.Center}
          className="flex flex-row items-center justify-between gap-3 p-4"
        >
          <PlanSelectorDetails
            plan={plan}
            copy={copy}
            isSelected={isSelected}
          />
          {isSelected ? <PlanSelectorRadio planId={plan.id} /> : null}
        </Box>
      </Box>
    </TouchableOpacity>
  );
};

export default PlanSelectorCard;
