import React, { useRef } from 'react';

import {
  BottomSheet,
  IconColor,
  IconName,
  IconSize,
  type BottomSheetRef,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../locales/i18n';
import ModalContent from '../../Notification/Modal';
import { toggleBasicFunctionality } from '../../../../actions/settings';
import { useParams } from '../../../../util/navigation/navUtils';
import { ConfirmTurnOnBackupAndSyncModalNavigateParams } from '../BackupAndSyncToggle/BackupAndSyncToggle';
import { useNavigation } from '@react-navigation/native';
import type { AppNavigationProp } from '../../../../core/NavigationService/types';
import useThunkDispatch from '../../../hooks/useThunkDispatch';
import { runWhenSheetCloses } from '../../../../util/navigation/runWhenSheetCloses';

const ConfirmTurnOnBackupAndSyncModal = () => {
  const bottomSheetRef = useRef<BottomSheetRef>(null);
  const navigation = useNavigation<AppNavigationProp>();
  const { enableBackupAndSync, trackEnableBackupAndSyncEvent } =
    useParams<ConfirmTurnOnBackupAndSyncModalNavigateParams>();

  const dispatch = useThunkDispatch();

  const enableBasicFunctionality = async () => {
    await dispatch(toggleBasicFunctionality(true));
  };

  const handleEnableBackupAndSync = () => {
    runWhenSheetCloses(bottomSheetRef.current?.onCloseBottomSheet, () => {
      void (async () => {
        trackEnableBackupAndSyncEvent();
        await enableBasicFunctionality();
        await enableBackupAndSync();
      })();
    });
  };

  const handleCancel = () => {
    bottomSheetRef.current?.onCloseBottomSheet();
  };

  const turnContent = {
    icon: {
      name: IconName.Check,
      color: IconColor.SuccessDefault,
    },
    bottomSheetTitle: strings('backupAndSync.enable.title'),
    bottomSheetMessage: strings('backupAndSync.enable.confirmation'),
    bottomSheetCTA: strings('default_settings.sheet.buttons.turn_on'),
  };

  return (
    <BottomSheet ref={bottomSheetRef} goBack={navigation.goBack}>
      <ModalContent
        title={turnContent.bottomSheetTitle}
        message={turnContent.bottomSheetMessage}
        iconName={turnContent.icon.name}
        iconColor={turnContent.icon.color}
        iconSize={IconSize.Xl}
        checkBoxLabel={strings('default_settings.sheet.checkbox_label')}
        btnLabelCancel={strings('default_settings.sheet.buttons.cancel')}
        btnLabelCta={turnContent.bottomSheetCTA}
        isChecked={false}
        setIsChecked={() => ({})}
        hascheckBox={false}
        handleCta={handleEnableBackupAndSync}
        handleCancel={handleCancel}
      />
    </BottomSheet>
  );
};

export default ConfirmTurnOnBackupAndSyncModal;
