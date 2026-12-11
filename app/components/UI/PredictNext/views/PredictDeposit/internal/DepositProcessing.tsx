import React, { useEffect, useRef } from 'react';
import { AccessibilityInfo, StyleSheet, TouchableOpacity } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import {
  Box,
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

// The copy icon is 20pt: 12pt on every side makes a 44pt target.
const COPY_ICON_HIT_SLOP = { top: 12, bottom: 12, left: 12, right: 12 };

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
          <Text
            variant={TextVariant.HeadingMd}
            accessibilityRole="header"
            className="text-center"
          >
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
          <Text
            variant={TextVariant.BodyMd}
            color={TextColor.WarningDefault}
            accessibilityRole="header"
            className="text-center"
          >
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
              size={IconSize.Md}
              color={IconColor.WarningDefault}
            />
          </TouchableOpacity>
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
          <Text
            variant={TextVariant.HeadingMd}
            accessibilityRole="header"
            className="text-center"
          >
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
          <Text
            variant={TextVariant.HeadingMd}
            accessibilityRole="header"
            className="text-center"
          >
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
  const isFocused = useIsFocused();
  const deposit = useDepositOperation(venueId, submitted);
  const announcement = noticeAnnouncement(deposit);

  const announcedRef = useRef<string | undefined>(undefined);

  // Only the visible screen speaks, once per notice. A notice that arrives
  // while something covers the screen is spoken when it is back in focus.
  useEffect(() => {
    if (isFocused && announcement && announcement !== announcedRef.current) {
      announcedRef.current = announcement;
      AccessibilityInfo.announceForAccessibility(announcement);
    }
  }, [announcement, isFocused]);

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
