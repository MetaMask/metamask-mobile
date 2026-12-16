import React from 'react';
import {
  BottomSheet,
  Box,
  Button,
  ButtonSize,
  ButtonVariant,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../../../locales/i18n';
import { CancelMembershipTestIds } from '../CancelMembership.testIds';
import { CANCELLATION_TIMINGS } from '../CancelMembership.utils';

/** Sheet content. A period-end cancellation always includes its renewal date. */
export type CancelPostCancelSheetContent =
  | {
      timing: typeof CANCELLATION_TIMINGS.IMMEDIATE;
    }
  | {
      timing: typeof CANCELLATION_TIMINGS.PERIOD_END;
      /** Formatted period end, e.g. `Jul 20, 2027`. */
      periodEndDate: string;
    };

export type CancelPostCancelSheetProps = CancelPostCancelSheetContent & {
  onConfirm: () => void;
  /** Called when the user presses "Resume membership" on a period-end cancel. */
  onResume?: () => void;
  /** Whether a resume request is currently in flight. */
  isResuming?: boolean;
  /** Localized error message shown if resuming fails. */
  resumeErrorMessage?: string | null;
  /** Formatted premium vault APY, for example `7.1%`. */
  apy: string;
  /** Formatted cashback rate, for example `3%`. */
  rate: string;
};

/**
 * Confirmation shown after a successful cancellation.
 *
 * Not dismissable: `isInteractable={false}` disables overlay press, swipe, and
 * Android back, and there is no header close button. The action buttons are
 * the only exit.
 */
const CancelPostCancelSheet = ({
  onConfirm,
  onResume,
  isResuming = false,
  resumeErrorMessage,
  apy,
  rate,
  ...content
}: CancelPostCancelSheetProps) => {
  const isImmediate = content.timing === CANCELLATION_TIMINGS.IMMEDIATE;

  const title = isImmediate
    ? strings('pro_hub.cancel_membership.post_cancel_sheet.title')
    : strings('pro_hub.cancel_membership.post_cancel_sheet.period_end_title', {
        date: content.periodEndDate,
      });
  const description = isImmediate
    ? strings(
        'pro_hub.cancel_membership.post_cancel_sheet.immediate_description',
        { apy, rate },
      )
    : strings(
        'pro_hub.cancel_membership.post_cancel_sheet.period_end_description',
        { date: content.periodEndDate, apy, rate },
      );

  return (
    <BottomSheet
      isInteractable={false}
      testID={CancelMembershipTestIds.POST_CANCEL_SHEET}
    >
      <Box className="gap-y-4 px-6 pb-4 pt-2">
        <Text
          variant={TextVariant.HeadingMd}
          accessibilityRole="header"
          testID={CancelMembershipTestIds.POST_CANCEL_SHEET_TITLE}
        >
          {title}
        </Text>
        <Text
          variant={TextVariant.BodyMd}
          color={TextColor.TextAlternative}
          testID={CancelMembershipTestIds.POST_CANCEL_SHEET_DESCRIPTION}
        >
          {description}
        </Text>
      </Box>
      <Box className="gap-y-4 px-6 pb-6">
        {!isImmediate && onResume ? (
          <Button
            variant={ButtonVariant.Primary}
            size={ButtonSize.Lg}
            onPress={onResume}
            isLoading={isResuming}
            isDisabled={isResuming}
            isFullWidth
            testID={CancelMembershipTestIds.POST_CANCEL_SHEET_RESUME_BUTTON}
          >
            {strings('pro_hub.cancel_membership.post_cancel_sheet.resume')}
          </Button>
        ) : null}
        <Button
          variant={
            !isImmediate && onResume
              ? ButtonVariant.Secondary
              : ButtonVariant.Primary
          }
          size={ButtonSize.Lg}
          onPress={onConfirm}
          isDisabled={isResuming}
          isFullWidth
          testID={CancelMembershipTestIds.POST_CANCEL_SHEET_BUTTON}
        >
          {strings('pro_hub.cancel_membership.post_cancel_sheet.got_it')}
        </Button>
        {resumeErrorMessage ? (
          <Text
            variant={TextVariant.BodySm}
            color={TextColor.ErrorDefault}
            accessibilityRole="alert"
            accessibilityLiveRegion="polite"
            testID={CancelMembershipTestIds.POST_CANCEL_SHEET_RESUME_ERROR}
          >
            {resumeErrorMessage}
          </Text>
        ) : null}
      </Box>
    </BottomSheet>
  );
};

export default CancelPostCancelSheet;
