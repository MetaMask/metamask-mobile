import React from 'react';
import {
  Box,
  Text,
  TextColor,
  TextVariant,
  BannerAlert,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../../locales/i18n';
import { ProHubTestIds } from '../../ProHub.testIds';
import {
  MembershipAlertAction,
  type MembershipBannerModel,
} from './MembershipBanner.utils';

interface MembershipBannerProps {
  testID?: string;
  model: MembershipBannerModel;
  onAction: (action: MembershipAlertAction) => void;
  /** True while a membership alert action is in progress. */
  isActionBusy?: boolean;
  /** Shown under the alert when resume fails. */
  actionErrorMessage?: string | null;
  /** Live member rate such as `7.1%`. Without it, the text names no number. */
  rate?: string;
}

/** Description keys that name the rate, and the copy to use without it. */
const RATE_FALLBACK_KEYS: Record<string, string> = {
  'pro_hub.membership_alert.cancelled.description':
    'pro_hub.membership_alert.cancelled.description_no_rate',
  'pro_hub.membership_alert.pending_cancel.description':
    'pro_hub.membership_alert.pending_cancel.description_no_rate',
};

/**
 * Payment alert for the membership. The status itself shows in the header
 * pill, so this renders nothing for a membership with no alert.
 */
const MembershipBanner = ({
  testID = ProHubTestIds.MEMBERSHIP_BANNER,
  model,
  onAction,
  isActionBusy = false,
  actionErrorMessage = null,
  rate,
}: MembershipBannerProps) => {
  const membershipAlert = model.alert;
  const descriptionValues = {
    ...membershipAlert?.descriptionValues,
    ...(rate === undefined ? {} : { rate }),
  };
  const descriptionKey =
    membershipAlert?.descriptionKey && rate === undefined
      ? (RATE_FALLBACK_KEYS[membershipAlert.descriptionKey] ??
        membershipAlert.descriptionKey)
      : membershipAlert?.descriptionKey;

  if (!membershipAlert && !actionErrorMessage) {
    return null;
  }

  return (
    <Box testID={testID}>
      {membershipAlert ? (
        <BannerAlert
          severity={membershipAlert.severity}
          startAccessory={null}
          title={strings(membershipAlert.titleKey, descriptionValues)}
          description={
            descriptionKey
              ? strings(descriptionKey, descriptionValues)
              : undefined
          }
          actionButtonLabel={strings(membershipAlert.actionKey)}
          actionButtonOnPress={() => onAction(membershipAlert.action)}
          actionButtonProps={{
            testID: ProHubTestIds.MEMBERSHIP_ALERT_ACTION(model.statusKind),
            isDisabled: isActionBusy,
            isLoading: isActionBusy,
          }}
          testID={ProHubTestIds.MEMBERSHIP_ALERT_BANNER(model.statusKind)}
        />
      ) : null}
      {actionErrorMessage ? (
        <Text
          variant={TextVariant.BodySm}
          color={TextColor.ErrorDefault}
          testID={ProHubTestIds.MEMBERSHIP_RESUME_ERROR}
          accessibilityRole="alert"
          accessibilityLiveRegion="polite"
          className="mt-2"
        >
          {actionErrorMessage}
        </Text>
      ) : null}
    </Box>
  );
};

export default MembershipBanner;
