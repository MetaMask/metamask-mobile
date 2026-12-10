import React from 'react';
import {
  BannerAlert,
  BannerAlertSeverity,
  Box,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../locales/i18n';
import { NotificationSettingsViewSelectorsIDs } from './NotificationSettingsView.testIds';
import { useOsPushPermissionMissing } from './hooks/useOsPushPermissionMissing';

interface PushPermissionWarningProps {
  /** Renders only when the push channel is on and OS permission is missing. */
  visible: boolean;
  /** Wrapper spacing. Callers own the surrounding layout. */
  className?: string;
  testID?: string;
  actionButtonTestID?: string;
}

/**
 * Warns that push notifications cannot be delivered until the user grants OS
 * permission, with the recovery action for both the promptable and denied
 * states. Shared so every settings surface shows the same copy and styling.
 */
export const PushPermissionWarning = ({
  visible,
  className = 'mt-4',
  testID = NotificationSettingsViewSelectorsIDs.PUSH_PERMISSION_WARNING,
  actionButtonTestID = NotificationSettingsViewSelectorsIDs.PUSH_PERMISSION_SETTINGS_BUTTON,
}: PushPermissionWarningProps): React.JSX.Element | null => {
  const { isMissing, openPushPermissionSettings } =
    useOsPushPermissionMissing();

  if (!visible || !isMissing) {
    return null;
  }

  return (
    <Box className={className}>
      <BannerAlert
        severity={BannerAlertSeverity.Warning}
        description={strings('app_settings.push_permission_denied')}
        actionButtonLabel={strings(
          'app_settings.push_permission_open_settings',
        )}
        actionButtonOnPress={() => {
          void openPushPermissionSettings();
        }}
        actionButtonProps={{ testID: actionButtonTestID }}
        testID={testID}
      />
    </Box>
  );
};
