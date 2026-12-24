import React, { useCallback, useEffect, useRef } from 'react';
import { AccessibilityInfo } from 'react-native';
import {
  BottomSheet,
  BottomSheetFooter,
  Box,
  ButtonSize,
  ButtonsAlignment,
  IconAlertSeverity,
  Text,
  TextColor,
  TextVariant,
  TitleAlert,
  type BottomSheetRef,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../locales/i18n';

export const RECOVERY_SYNC_FAILED_TEST_IDS = {
  SHEET: 'mfa-recovery-sync-failed-sheet',
  TITLE: 'mfa-recovery-sync-failed-title',
  DESCRIPTION: 'mfa-recovery-sync-failed-description',
  ERROR_CODE: 'mfa-recovery-sync-failed-error-code',
  CLOSE_BUTTON: 'mfa-recovery-sync-failed-close-button',
} as const;

interface RecoverySyncFailedBottomSheetProps {
  /** Names what failed, for example that recovery was not set up. */
  title: string;
  /** Stable code the user can share with support; never a raw backend message. */
  errorCode: string;
  onClose: () => void;
}

/**
 * Tells the user that passwordless recovery could not be set up or updated
 * after they added a method, and shows the error code to share with support.
 */
const RecoverySyncFailedBottomSheet = ({
  title,
  errorCode,
  onClose,
}: RecoverySyncFailedBottomSheetProps): React.JSX.Element => {
  const sheetRef = useRef<BottomSheetRef>(null);

  useEffect(() => {
    AccessibilityInfo.announceForAccessibility(title);
  }, [title]);

  const handleClose = useCallback(() => {
    if (!sheetRef.current) {
      onClose();
      return;
    }
    sheetRef.current.onCloseBottomSheet(onClose);
  }, [onClose]);

  return (
    <BottomSheet
      ref={sheetRef}
      isInteractable
      keyboardAvoidingViewEnabled={false}
      onClose={onClose}
      testID={RECOVERY_SYNC_FAILED_TEST_IDS.SHEET}
    >
      <Box gap={4} className="px-4">
        <TitleAlert
          severity={IconAlertSeverity.Danger}
          title={title}
          titleProps={{
            variant: TextVariant.HeadingMd,
            testID: RECOVERY_SYNC_FAILED_TEST_IDS.TITLE,
          }}
          className="pt-6"
        />
        <Text
          variant={TextVariant.BodyMd}
          color={TextColor.TextAlternative}
          testID={RECOVERY_SYNC_FAILED_TEST_IDS.DESCRIPTION}
        >
          {strings('mfa.settings.recovery_failed_description')}
        </Text>
        <Text
          variant={TextVariant.BodyMd}
          selectable
          testID={RECOVERY_SYNC_FAILED_TEST_IDS.ERROR_CODE}
        >
          {strings('mfa.settings.recovery_failed_error_code', {
            code: errorCode,
          })}
        </Text>
      </Box>
      <BottomSheetFooter
        buttonsAlignment={ButtonsAlignment.Vertical}
        primaryButtonProps={{
          children: strings('mfa.settings.got_it'),
          onPress: handleClose,
          size: ButtonSize.Lg,
          testID: RECOVERY_SYNC_FAILED_TEST_IDS.CLOSE_BUTTON,
          style: { marginTop: 0 },
        }}
        className="pt-6"
      />
    </BottomSheet>
  );
};

export default RecoverySyncFailedBottomSheet;
