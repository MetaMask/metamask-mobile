import React, { useEffect } from 'react';
import { AccessibilityInfo, StyleSheet, TouchableOpacity } from 'react-native';
import {
  Box,
  BoxAlignItems,
  BoxFlexDirection,
  Button,
  ButtonSize,
  ButtonVariant,
  Icon,
  IconColor,
  IconName,
  IconSize,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../../../locales/i18n';
import { useDepositOperation } from '../../../hooks/useDepositOperation';
import type {
  PredictDepositOperation,
  PredictDepositStatus,
  PredictVenueId,
} from '../../../types';
import { formatUsd } from '../../../utils/formatUsd';
import {
  copySupportReference,
  getSupportReference,
} from '../../../utils/depositSupportReference';
import { PredictDepositScreenTestIds } from '../PredictDepositScreen.testIds';

// A BodyMd line is 24pt tall and the copy icon 12pt wide: 10pt above and
// below and 16pt on each side make a 44pt target.
const COPY_ICON_HIT_SLOP = { top: 10, bottom: 10, left: 16, right: 16 };

const styles = StyleSheet.create({
  referenceText: {
    writingDirection: 'ltr',
  },
});

const TEST_ID_BY_STATUS: Record<PredictDepositStatus, string> = {
  awaiting_transfer: PredictDepositScreenTestIds.PROCESSING,
  processing: PredictDepositScreenTestIds.PROCESSING,
  completed: PredictDepositScreenTestIds.COMPLETED,
  under_review: PredictDepositScreenTestIds.UNDER_REVIEW,
  failed: PredictDepositScreenTestIds.FAILED,
  cancelled: PredictDepositScreenTestIds.CANCELLED,
};

/** The notices VoiceOver must hear. Completed is announced by its toast. */
const noticeAnnouncement = (
  deposit: PredictDepositOperation,
): string | undefined => {
  switch (deposit.status) {
    case 'under_review':
      return strings('predict_next.deposit.status.under_review', {
        reference: getSupportReference(deposit),
      });
    case 'failed':
      return strings('predict_next.deposit.failed');
    case 'cancelled':
      return strings('predict_next.deposit.status.cancelled');
    default:
      return undefined;
  }
};

const DepositStateBody = ({
  deposit,
}: {
  deposit: PredictDepositOperation;
}): React.JSX.Element => {
  switch (deposit.status) {
    case 'completed':
      return (
        <>
          <Icon
            name={IconName.CheckBold}
            size={IconSize.Xl}
            color={IconColor.SuccessDefault}
          />
          <Text variant={TextVariant.HeadingMd} accessibilityRole="header">
            {strings('predict.deposit.ready_to_trade')}
          </Text>
          <Text
            variant={TextVariant.BodyMd}
            color={TextColor.TextAlternative}
            className="text-center"
          >
            {strings('predict.deposit.account_ready_description', {
              amount: formatUsd(deposit.amount),
            })}
          </Text>
        </>
      );
    case 'under_review': {
      const reference = getSupportReference(deposit);
      return (
        <>
          <Icon
            name={IconName.Info}
            size={IconSize.Xl}
            color={IconColor.WarningDefault}
          />
          <Box
            flexDirection={BoxFlexDirection.Row}
            alignItems={BoxAlignItems.Center}
            gap={1}
          >
            <Text variant={TextVariant.BodyMd} color={TextColor.WarningDefault}>
              {strings('predict_next.deposit.status.under_review_label')}{' '}
              <Text
                variant={TextVariant.BodyMd}
                color={TextColor.WarningDefault}
                style={styles.referenceText}
              >
                {reference}
              </Text>
            </Text>
            <TouchableOpacity
              onPress={() => copySupportReference(reference)}
              hitSlop={COPY_ICON_HIT_SLOP}
              accessibilityRole="button"
              accessibilityLabel={strings(
                'predict_next.deposit.status.copy_reference',
              )}
              testID={PredictDepositScreenTestIds.UNDER_REVIEW_COPY}
            >
              <Icon
                name={IconName.Copy}
                size={IconSize.Xs}
                color={IconColor.WarningDefault}
              />
            </TouchableOpacity>
          </Box>
        </>
      );
    }
    case 'failed':
      return (
        <>
          <Icon
            name={IconName.CircleX}
            size={IconSize.Xl}
            color={IconColor.ErrorDefault}
          />
          <Text
            variant={TextVariant.HeadingMd}
            accessibilityRole="header"
            className="text-center"
          >
            {strings('predict_next.deposit.failed')}
          </Text>
        </>
      );
    case 'cancelled':
      return (
        <>
          <Icon
            name={IconName.CircleX}
            size={IconSize.Xl}
            color={IconColor.IconAlternative}
          />
          <Text variant={TextVariant.HeadingMd} accessibilityRole="header">
            {strings('predict_next.deposit.status.cancelled')}
          </Text>
        </>
      );
    default:
      return (
        <>
          <Icon
            name={IconName.Clock}
            size={IconSize.Xl}
            color={IconColor.IconAlternative}
          />
          <Text variant={TextVariant.HeadingMd} accessibilityRole="header">
            {strings('predict_next.deposit.processing_title')}
          </Text>
          <Text
            variant={TextVariant.BodyMd}
            color={TextColor.TextAlternative}
            className="text-center"
          >
            {strings('predict_next.deposit.processing_description', {
              amount: formatUsd(deposit.amount),
            })}
          </Text>
        </>
      );
  }
};

/**
 * The submitted deposit, followed to its status. Waiting statuses show the
 * transfer is on its way; completed, under review, failed and cancelled show
 * their outcome, in the copy the toast and Home's status line already use.
 * Done closes the screen in every state.
 */
export const DepositProcessing = ({
  venueId,
  deposit: submitted,
  onDone,
}: {
  venueId: PredictVenueId;
  deposit: PredictDepositOperation;
  onDone: () => void;
}): React.JSX.Element => {
  const deposit = useDepositOperation(venueId, submitted);
  const announcement = noticeAnnouncement(deposit);

  useEffect(() => {
    if (announcement) {
      AccessibilityInfo.announceForAccessibility(announcement);
    }
  }, [announcement]);

  return (
    <Box className="flex-1 justify-between px-4 pb-4">
      <Box
        className="flex-1 items-center justify-center gap-3"
        testID={TEST_ID_BY_STATUS[deposit.status]}
      >
        <DepositStateBody deposit={deposit} />
      </Box>
      <Button
        variant={ButtonVariant.Primary}
        size={ButtonSize.Lg}
        isFullWidth
        onPress={onDone}
        testID={PredictDepositScreenTestIds.DONE}
      >
        {strings('predict_next.deposit.done')}
      </Button>
    </Box>
  );
};
