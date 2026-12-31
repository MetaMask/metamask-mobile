import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, ScrollView, TouchableOpacity } from 'react-native';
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
  Icon,
  IconColor,
  IconName,
  IconSize,
  SectionDivider,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../../../locales/i18n';
import ClipboardManager from '../../../../../../core/ClipboardManager';
import Logger from '../../../../../../util/Logger';
import { ensureError } from '../../../../../../util/errorUtils';
import { useOpenSocialSupport } from '../../../../../UI/SocialFeed/hooks/useOpenSocialSupport';
import {
  useWithdrawAnalytics,
  WITHDRAW_EVENT_TYPES,
} from '../../../hooks/useWithdrawAnalytics';
import { formatRefundReference } from '../WithdrawFromContract.utils';
import { WithdrawFromContractTestIds } from '../WithdrawFromContract.testIds';

interface SummaryFieldProps {
  label: string;
  value: string;
  testID?: string;
}

const SummaryField = ({ label, value, testID }: SummaryFieldProps) => (
  <Box className="gap-1" testID={testID}>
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

const COPIED_FEEDBACK_DURATION_MS = 2000;

export interface WithdrawConfirmationStepProps {
  /** When the refund request was accepted, formatted for display. */
  receivedAt: string;
  /** Formatted refund amount. */
  refundAmount: string;
  /** Formatted payout deadline. Omitted when the API sent none. */
  refundDeadline?: string;
  /** When the benefits ended, formatted for display. */
  benefitsEndedAt: string;
  /** Full refund ID. The screen shows a masked form and copies this value. */
  refundId: string;
  onClose: () => void;
}

const WithdrawConfirmationStep = ({
  receivedAt,
  refundAmount,
  refundDeadline,
  benefitsEndedAt,
  refundId,
  onClose,
}: WithdrawConfirmationStepProps) => {
  const tw = useTailwind();
  const openSupport = useOpenSocialSupport();
  const { trackWithdrawEvent } = useWithdrawAnalytics();
  const [copied, setCopied] = useState(false);
  const resetTimeout = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );

  useEffect(() => () => clearTimeout(resetTimeout.current), []);

  const handleCopyReference = useCallback(async () => {
    try {
      await ClipboardManager.setString(refundId);
      AccessibilityInfo.announceForAccessibility(
        strings('pro_hub.withdraw_from_contract.reference_copied'),
      );
      trackWithdrawEvent(WITHDRAW_EVENT_TYPES.REFERENCE_COPIED);
      setCopied(true);
      clearTimeout(resetTimeout.current);
      resetTimeout.current = setTimeout(
        () => setCopied(false),
        COPIED_FEEDBACK_DURATION_MS,
      );
    } catch (error) {
      Logger.error(ensureError(error, 'WithdrawConfirmationStep.copy'));
    }
  }, [refundId, trackWithdrawEvent]);

  // TODO(refund-confirmation): add "Download confirmation" (durable medium)
  // once Product and Legal choose a backend PDF, an email, or a device PDF.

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
            value={receivedAt}
          />
          <SummaryField
            label={strings(
              'pro_hub.withdraw_from_contract.subscription_withdrawn_label',
            )}
            value={strings('accounts_menu.metamask_orange')}
          />
          <SummaryField
            label={strings('pro_hub.withdraw_from_contract.refund_label')}
            value={
              refundDeadline
                ? strings('pro_hub.withdraw_from_contract.refund_value', {
                    amount: refundAmount,
                    date: refundDeadline,
                  })
                : strings(
                    'pro_hub.withdraw_from_contract.refund_value_no_date',
                    { amount: refundAmount },
                  )
            }
          />
          <SummaryField
            label={strings(
              'pro_hub.withdraw_from_contract.benefits_ended_label',
            )}
            value={benefitsEndedAt}
          />
          <SummaryField
            label={strings(
              'pro_hub.withdraw_from_contract.contracting_entity_label',
            )}
            value={strings(
              'pro_hub.withdraw_from_contract.contracting_entity_value',
            )}
          />
          <Box
            flexDirection={BoxFlexDirection.Row}
            alignItems={BoxAlignItems.Center}
            justifyContent={BoxJustifyContent.Between}
          >
            <SummaryField
              label={strings('pro_hub.withdraw_from_contract.reference_label')}
              value={formatRefundReference(refundId)}
              testID={WithdrawFromContractTestIds.REFERENCE_VALUE}
            />
            <TouchableOpacity
              onPress={() => {
                void handleCopyReference();
              }}
              accessibilityRole="button"
              accessibilityLabel={strings(
                'pro_hub.withdraw_from_contract.copy_reference',
              )}
              testID={WithdrawFromContractTestIds.COPY_REFERENCE_BUTTON}
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            >
              <Icon
                name={copied ? IconName.Check : IconName.Copy}
                size={IconSize.Md}
                color={IconColor.IconDefault}
              />
            </TouchableOpacity>
          </Box>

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
            <TouchableOpacity
              onPress={openSupport}
              accessibilityRole="link"
              testID={WithdrawFromContractTestIds.CONTACT_SUPPORT_LINK}
            >
              <Text
                variant={TextVariant.BodyMd}
                fontWeight={FontWeight.Medium}
                color={TextColor.PrimaryDefault}
              >
                {strings('app_settings.contact_support')}
              </Text>
            </TouchableOpacity>
          </Box>
        </Box>
      </ScrollView>

      <Box className="gap-3 px-4 pt-2">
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
