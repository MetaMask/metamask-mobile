import React from 'react';
import { ScrollView } from 'react-native';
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
  IconName,
  SectionDivider,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../../../locales/i18n';
import { WithdrawFromContractTestIds } from '../WithdrawFromContract.testIds';

interface SummaryFieldProps {
  label: string;
  value: string;
}

const SummaryField = ({ label, value }: SummaryFieldProps) => (
  <Box className="gap-1">
    <Text variant={TextVariant.BodySm} color={TextColor.TextAlternative}>
      {label}
    </Text>
    <Text
      variant={TextVariant.BodyMd}
      fontWeight={FontWeight.Medium}
      color={TextColor.TextDefault}
    >
      {value}
    </Text>
  </Box>
);

export interface WithdrawConfirmationStepProps {
  confirmedAtFormatted: string;
  refundAmount: string;
  onDownloadConfirmation: () => void;
  onClose: () => void;
}

const WithdrawConfirmationStep = ({
  confirmedAtFormatted,
  refundAmount,
  onDownloadConfirmation,
  onClose,
}: WithdrawConfirmationStepProps) => {
  const tw = useTailwind();

  return (
    <Box
      className="flex-1"
      testID={WithdrawFromContractTestIds.CONFIRMATION_STEP}
    >
      <ScrollView
        contentContainerStyle={tw.style('px-4 pt-8 pb-6 gap-5')}
        showsVerticalScrollIndicator={false}
      >
        <Box className="gap-2">
          <Text variant={TextVariant.HeadingLg} color={TextColor.TextDefault}>
            {strings('pro_hub.withdraw_from_contract.confirmation_title')}
          </Text>
          <Text variant={TextVariant.BodySm} color={TextColor.TextAlternative}>
            {strings('pro_hub.withdraw_from_contract.confirmation_subtitle')}
          </Text>
        </Box>

        <Box className="gap-4 rounded-xl bg-background-muted p-4">
          <SummaryField
            label={strings('pro_hub.withdraw_from_contract.received_label')}
            value={confirmedAtFormatted}
          />
          <SummaryField
            label={strings(
              'pro_hub.withdraw_from_contract.subscription_withdrawn_label',
            )}
            value={strings('accounts_menu.metamask_orange')}
          />
          <SummaryField
            label={strings('pro_hub.withdraw_from_contract.refund_label')}
            value={strings('pro_hub.withdraw_from_contract.refund_value', {
              amount: refundAmount,
            })}
          />
          <SummaryField
            label={strings(
              'pro_hub.withdraw_from_contract.benefits_ended_label',
            )}
            value={confirmedAtFormatted}
          />
          <SummaryField
            label={strings(
              'pro_hub.withdraw_from_contract.contracting_entity_label',
            )}
            value={strings(
              'pro_hub.withdraw_from_contract.contracting_entity_value',
            )}
          />

          <SectionDivider className="-mx-4" />

          <Box
            flexDirection={BoxFlexDirection.Row}
            alignItems={BoxAlignItems.Center}
            justifyContent={BoxJustifyContent.Between}
          >
            <Text
              variant={TextVariant.BodyMd}
              color={TextColor.TextAlternative}
            >
              {strings('pro_hub.withdraw_from_contract.questions_label')}
            </Text>
            <Text
              variant={TextVariant.BodyMd}
              fontWeight={FontWeight.Medium}
              color={TextColor.PrimaryDefault}
            >
              {strings('app_settings.contact_support')}
            </Text>
          </Box>
        </Box>
      </ScrollView>

      <Box className="gap-3 px-4 pb-4 pt-2">
        <Button
          variant={ButtonVariant.Primary}
          size={ButtonSize.Lg}
          isFullWidth
          startIconName={IconName.Download}
          onPress={onDownloadConfirmation}
          testID={WithdrawFromContractTestIds.DOWNLOAD_CONFIRMATION_BUTTON}
        >
          {strings('pro_hub.withdraw_from_contract.download_confirmation')}
        </Button>
        <Button
          variant={ButtonVariant.Secondary}
          size={ButtonSize.Lg}
          isFullWidth
          onPress={onClose}
          testID={WithdrawFromContractTestIds.CLOSE_BUTTON}
        >
          {strings('pro_hub.withdraw_from_contract.close')}
        </Button>
      </Box>
    </Box>
  );
};

export default WithdrawConfirmationStep;
