import React from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  TextInput,
} from 'react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import {
  Box,
  BoxAlignItems,
  BoxFlexDirection,
  BoxJustifyContent,
  Button,
  ButtonSize,
  ButtonVariant,
  FontWeight,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { useTheme } from '../../../../../../util/theme';
import { strings } from '../../../../../../../locales/i18n';
import { WithdrawFromContractTestIds } from '../WithdrawFromContract.testIds';

export interface WithdrawStatementStepProps {
  consumerName: string;
  consumerAddress: string;
  subscribedOn: string;
  todayDate: string;
  onChangeName: (value: string) => void;
  onChangeAddress: (value: string) => void;
  onContinue: () => void;
}

const WithdrawStatementStep = ({
  consumerName,
  consumerAddress,
  subscribedOn,
  todayDate,
  onChangeName,
  onChangeAddress,
  onContinue,
}: WithdrawStatementStepProps) => {
  const tw = useTailwind();
  const { colors } = useTheme();

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={tw.style('flex-1')}
      testID={WithdrawFromContractTestIds.STATEMENT_STEP}
    >
      <ScrollView
        contentContainerStyle={tw.style('px-4 pt-4 pb-6 gap-5')}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <Box className="gap-2">
          <Text variant={TextVariant.HeadingLg} color={TextColor.TextDefault}>
            {strings('pro_hub.withdraw_from_contract.statement_title')}
          </Text>
          <Text variant={TextVariant.BodySm} color={TextColor.TextAlternative}>
            {strings('pro_hub.withdraw_from_contract.statement_subtitle')}
          </Text>
        </Box>

        <Box className="rounded-xl bg-background-muted p-4">
          <Text variant={TextVariant.BodyMd} color={TextColor.TextDefault}>
            {strings('pro_hub.withdraw_from_contract.notice_text')}
          </Text>
        </Box>

        <Box className="gap-4">
          <Box className="gap-2">
            <Text
              variant={TextVariant.BodyMd}
              fontWeight={FontWeight.Medium}
              color={TextColor.TextDefault}
            >
              {strings('pro_hub.withdraw_from_contract.name_label')}
            </Text>
            <TextInput
              value={consumerName}
              onChangeText={onChangeName}
              placeholder={strings(
                'pro_hub.withdraw_from_contract.name_placeholder',
              )}
              placeholderTextColor={colors.text.muted}
              style={tw.style(
                'rounded-xl border border-border-muted bg-background-muted px-4 py-3 text-base text-text-default',
              )}
              testID={WithdrawFromContractTestIds.NAME_INPUT}
            />
          </Box>

          <Box className="gap-2">
            <Text
              variant={TextVariant.BodyMd}
              fontWeight={FontWeight.Medium}
              color={TextColor.TextDefault}
            >
              {strings('pro_hub.withdraw_from_contract.address_label')}
            </Text>
            <TextInput
              value={consumerAddress}
              onChangeText={onChangeAddress}
              placeholder={strings(
                'pro_hub.withdraw_from_contract.address_placeholder',
              )}
              placeholderTextColor={colors.text.muted}
              multiline
              textAlignVertical="top"
              style={tw.style(
                'min-h-[100px] rounded-xl border border-border-muted bg-background-muted px-4 py-3 text-base text-text-default',
              )}
              testID={WithdrawFromContractTestIds.ADDRESS_INPUT}
            />
          </Box>
        </Box>

        <Box>
          <Box
            flexDirection={BoxFlexDirection.Row}
            alignItems={BoxAlignItems.Center}
            justifyContent={BoxJustifyContent.Between}
            className="py-3"
            testID={WithdrawFromContractTestIds.SUBSCRIBED_ON_ROW}
          >
            <Text
              variant={TextVariant.BodyMd}
              fontWeight={FontWeight.Medium}
              color={TextColor.TextAlternative}
            >
              {strings('pro_hub.withdraw_from_contract.subscribed_on')}
            </Text>
            <Text
              variant={TextVariant.BodyMd}
              fontWeight={FontWeight.Medium}
              color={TextColor.TextDefault}
            >
              {subscribedOn}
            </Text>
          </Box>

          <Box
            flexDirection={BoxFlexDirection.Row}
            alignItems={BoxAlignItems.Center}
            justifyContent={BoxJustifyContent.Between}
            className="py-3"
            testID={WithdrawFromContractTestIds.TODAY_DATE_ROW}
          >
            <Text
              variant={TextVariant.BodyMd}
              fontWeight={FontWeight.Medium}
              color={TextColor.TextAlternative}
            >
              {strings('pro_hub.withdraw_from_contract.today_date')}
            </Text>
            <Text
              variant={TextVariant.BodyMd}
              fontWeight={FontWeight.Medium}
              color={TextColor.TextDefault}
            >
              {todayDate}
            </Text>
          </Box>
        </Box>
      </ScrollView>

      <Box className="px-4 pb-4 pt-2">
        <Button
          variant={ButtonVariant.Primary}
          size={ButtonSize.Lg}
          isFullWidth
          onPress={onContinue}
          testID={WithdrawFromContractTestIds.STATEMENT_CONTINUE_BUTTON}
        >
          {strings('pro_hub.withdraw_from_contract.continue')}
        </Button>
      </Box>
    </KeyboardAvoidingView>
  );
};

export default WithdrawStatementStep;
