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
}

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
}: MembershipBannerProps) => {
  const membershipAlert = model.alert;

  if (!membershipAlert && !actionErrorMessage) {
    return null;
  }

  return (
    <Box testID={testID}>
      {membershipAlert ? (
        <BannerAlert
          severity={membershipAlert.severity}
          startAccessory={null}
          title={strings(
            membershipAlert.titleKey,
            membershipAlert.descriptionValues ?? {},
          )}
          description={
            membershipAlert.descriptionKey
              ? strings(
                  membershipAlert.descriptionKey,
                  membershipAlert.descriptionValues ?? {},
                )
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
