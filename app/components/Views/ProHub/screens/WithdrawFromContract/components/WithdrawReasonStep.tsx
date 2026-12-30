import React from 'react';
import { ScrollView, TouchableOpacity } from 'react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import {
  Box,
  Button,
  ButtonSize,
  ButtonVariant,
  FontWeight,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../../../locales/i18n';
import { WITHDRAW_REASONS } from '../WithdrawFromContract.constants';
import { WithdrawFromContractTestIds } from '../WithdrawFromContract.testIds';

export interface WithdrawReasonStepProps {
  selectedReasonId: string | null;
  onSelectReason: (reasonId: string) => void;
  onContinue: () => void;
  onSkip: () => void;
}

const WithdrawReasonStep = ({
  selectedReasonId,
  onSelectReason,
  onContinue,
  onSkip,
}: WithdrawReasonStepProps) => {
  const tw = useTailwind();

  return (
    <Box className="flex-1" testID={WithdrawFromContractTestIds.REASON_STEP}>
      <ScrollView
        contentContainerStyle={tw.style('px-4 pt-4 pb-6 gap-5')}
        showsVerticalScrollIndicator={false}
      >
        <Box className="gap-2">
          <Text variant={TextVariant.HeadingLg} color={TextColor.TextDefault}>
            {strings('pro_hub.withdraw_from_contract.reason_title')}
          </Text>
          <Text variant={TextVariant.BodySm} color={TextColor.TextAlternative}>
            {strings('pro_hub.withdraw_from_contract.reason_subtitle')}
          </Text>
        </Box>

        <Box className="gap-2">
          {WITHDRAW_REASONS.map((reason) => {
            const isSelected = selectedReasonId === reason.id;
            return (
              <TouchableOpacity
                key={reason.id}
                onPress={() => onSelectReason(reason.id)}
                accessibilityRole="radio"
                accessibilityState={{ selected: isSelected }}
                testID={`${WithdrawFromContractTestIds.REASON_OPTION_PREFIX}${reason.id}`}
                style={tw.style(
                  'rounded-xl border bg-background-muted px-4 py-3.5',
                  isSelected ? 'border-primary-default' : 'border-transparent',
                )}
              >
                <Text
                  variant={TextVariant.BodyMd}
                  fontWeight={FontWeight.Medium}
                  color={TextColor.TextDefault}
                >
                  {strings(reason.labelKey)}
                </Text>
              </TouchableOpacity>
            );
          })}
        </Box>
      </ScrollView>

      <Box className="gap-3 px-4 pb-4 pt-2">
        <Button
          variant={ButtonVariant.Primary}
          size={ButtonSize.Lg}
          isFullWidth
          onPress={onContinue}
          testID={WithdrawFromContractTestIds.REASON_CONTINUE_BUTTON}
        >
          {strings('pro_hub.withdraw_from_contract.continue')}
        </Button>
        <Button
          variant={ButtonVariant.Secondary}
          size={ButtonSize.Lg}
          isFullWidth
          onPress={onSkip}
          testID={WithdrawFromContractTestIds.REASON_SKIP_BUTTON}
        >
          {strings('pro_hub.withdraw_from_contract.skip')}
        </Button>
      </Box>
    </Box>
  );
};

export default WithdrawReasonStep;
