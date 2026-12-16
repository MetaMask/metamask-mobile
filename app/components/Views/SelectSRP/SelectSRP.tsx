import React from 'react';
import { useSelector } from 'react-redux';
import SRPList from '../../UI/SRPList';
import { useNavigation } from '@react-navigation/native';
import type { AppNavigationProp } from '../../../core/NavigationService/types';
import Routes from '../../../constants/navigation/Routes';
import { RootState } from '../../../reducers';
import { useHdKeyringsWithSnapAccounts } from '../../hooks/useHdKeyringsWithSnapAccounts';
import type { ViewStyle } from 'react-native';

const SelectSRP = ({
  containerStyle,
  showArrowName,
  onKeyringSelect: onKeyringSelectProp,
}: {
  containerStyle?: ViewStyle;
  showArrowName?: string;
  onKeyringSelect?: (keyringId: string) => void;
}) => {
  const navigation = useNavigation<AppNavigationProp>();
  const seedphraseBackedUp = useSelector(
    (state: RootState) => state.user.seedphraseBackedUp,
  );
  const srpBackupState = useSelector(
    (state: RootState) => state.user.srpBackupState,
  );
  const hdKeyrings = useHdKeyringsWithSnapAccounts();

  const onKeyringSelect = (keyringId: string) => {
    if (onKeyringSelectProp) {
      onKeyringSelectProp(keyringId);
      return;
    }

    const isPrimaryUnbackedUp =
      !seedphraseBackedUp && hdKeyrings[0]?.metadata?.id === keyringId;
    if (isPrimaryUnbackedUp) {
      navigation.navigate(Routes.ACCOUNT_BACKUP.STEP_1_B);
      return;
    }

    const isSecondaryUnbackedUp =
      Object.prototype.hasOwnProperty.call(srpBackupState ?? {}, keyringId) &&
      !srpBackupState?.[keyringId];
    if (isSecondaryUnbackedUp) {
      navigation.navigate(Routes.SET_PASSWORD_FLOW.MANUAL_BACKUP_STEP_1, {
        isNewWallet: true,
        settingsBackup: true,
        keyringId,
      });
      return;
    }

    navigation.navigate(Routes.SETTINGS.REVEAL_PRIVATE_CREDENTIAL, {
      shouldUpdateNav: true,
      keyringId,
    });
  };

  return (
    <SRPList
      onKeyringSelect={onKeyringSelect}
      containerStyle={containerStyle}
      showArrowName={showArrowName}
    />
  );
};

export default SelectSRP;
