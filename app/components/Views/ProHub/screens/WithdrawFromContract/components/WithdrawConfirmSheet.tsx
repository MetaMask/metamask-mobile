import React from 'react';
import {
  BottomSheet,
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
import { MUSD_BACK_RATE_LABEL } from '../../../ProHub.constants';
import { WithdrawFromContractTestIds } from '../WithdrawFromContract.testIds';

export interface WithdrawConfirmSheetProps {
  refundAmount: string;
  /** Shown above the buttons, for example when the amount changed. */
  errorMessage?: string | null;
  isSubmitting?: boolean;
  onConfirm: () => void;
  onKeepOrange: () => void;
}

const WithdrawConfirmSheet = ({
  refundAmount,
  errorMessage = null,
  isSubmitting = false,
  onConfirm,
  onKeepOrange,
}: WithdrawConfirmSheetProps) => (
  <BottomSheet
    isInteractable={false}
    testID={WithdrawFromContractTestIds.CONFIRM_SHEET}
  >
    <Box className="gap-6 px-6 pb-4 pt-2">
      <Text variant={TextVariant.HeadingMd} color={TextColor.TextDefault}>
        {strings('pro_hub.withdraw_from_contract.confirm_sheet_title')}
      </Text>

      <Box className="gap-4">
        <Box className="gap-1">
          <Text
            variant={TextVariant.BodyMd}
            fontWeight={FontWeight.Medium}
            color={TextColor.TextDefault}
          >
            {strings(
              'pro_hub.withdraw_from_contract.confirm_sheet_benefits_title',
            )}
          </Text>
          <Text variant={TextVariant.BodyMd} color={TextColor.TextAlternative}>
            {strings(
              'pro_hub.withdraw_from_contract.confirm_sheet_benefits_body',
              { rate: MUSD_BACK_RATE_LABEL },
            )}
          </Text>
        </Box>

        <Box className="gap-1">
          <Text
            variant={TextVariant.BodyMd}
            fontWeight={FontWeight.Medium}
            color={TextColor.TextDefault}
          >
            {strings(
              'pro_hub.withdraw_from_contract.confirm_sheet_refund_title',
              { amount: refundAmount },
            )}
          </Text>
          <Text variant={TextVariant.BodyMd} color={TextColor.TextAlternative}>
            {strings(
              'pro_hub.withdraw_from_contract.confirm_sheet_refund_body',
            )}
          </Text>
        </Box>
      </Box>

      {errorMessage ? (
        <Text
          variant={TextVariant.BodySm}
          color={TextColor.ErrorDefault}
          accessibilityRole="alert"
          accessibilityLiveRegion="polite"
          testID={WithdrawFromContractTestIds.ERROR_MESSAGE}
        >
          {errorMessage}
        </Text>
      ) : null}

      <Box className="gap-3">
        <Button
          variant={ButtonVariant.Primary}
          size={ButtonSize.Lg}
          isFullWidth
          onPress={onConfirm}
          isDisabled={isSubmitting}
          isLoading={isSubmitting}
          testID={WithdrawFromContractTestIds.CONFIRM_WITHDRAWAL_BUTTON}
        >
          {strings('pro_hub.withdraw_from_contract.confirm_withdrawal')}
        </Button>
        <Button
          variant={ButtonVariant.Secondary}
          size={ButtonSize.Lg}
          isFullWidth
          onPress={onKeepOrange}
          isDisabled={isSubmitting}
          testID={WithdrawFromContractTestIds.KEEP_ORANGE_BUTTON}
        >
          {strings('pro_hub.withdraw_from_contract.keep_orange')}
        </Button>
      </Box>
    </Box>
  </BottomSheet>
);

export default WithdrawConfirmSheet;
