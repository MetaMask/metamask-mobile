import React, { useRef } from 'react';
import { RouteProp, useRoute } from '@react-navigation/native';
import { StyleSheet, View, Text } from 'react-native';
import ReusableModal, { ReusableModalRef } from '../../UI/ReusableModal';
import { fontStyles } from '../../../styles/common';
import {
  Box,
  Button,
  ButtonVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../locales/i18n';
import { useTheme } from '../../../util/theme';

// TODO: Replace "any" with type
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const createStyles = (colors: any) =>
  StyleSheet.create({
    screen: { justifyContent: 'center' },
    modal: {
      backgroundColor: colors.background.default,
      borderRadius: 10,
      marginHorizontal: 16,
    },
    bodyContainer: {
      paddingHorizontal: 24,
      paddingVertical: 32,
    },
    headerLabel: {
      textAlign: 'center',
      // TODO: Replace "any" with type
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      ...(fontStyles.bold as any),
      fontSize: 24,
      marginBottom: 16,
      color: colors.text.default,
    },
    description: {
      textAlign: 'center',
      fontSize: 16,
      // TODO: Replace "any" with type
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      ...(fontStyles.normal as any),
      color: colors.text.default,
    },
    divider: {
      height: 1,
      backgroundColor: colors.border.muted,
    },
  });

interface AssetHideConfirmationRouteParams {
  onConfirm: () => void;
}

const AssetHideConfirmation = () => {
  const route =
    useRoute<
      RouteProp<{ params: AssetHideConfirmationRouteParams }, 'params'>
    >();
  const { onConfirm } = route.params;
  const modalRef = useRef<ReusableModalRef>(null);
  const { colors } = useTheme();
  const styles = createStyles(colors);

  const triggerCancel = () => modalRef.current?.dismissModal();

  const triggerConfirm = () => {
    modalRef.current?.dismissModal(onConfirm);
  };

  const renderHeader = () => (
    <Text style={styles.headerLabel}>{strings('wallet.hide_token.title')}</Text>
  );

  const renderDescription = () => (
    <Text style={styles.description}>{strings('wallet.hide_token.desc')}</Text>
  );

  const renderButtons = () => (
    <Box className="flex-row gap-2 p-4">
      <Button
        variant={ButtonVariant.Secondary}
        className="flex-1"
        onPress={triggerCancel}
      >
        {strings('wallet.hide_token.cancel_cta')}
      </Button>
      <Button
        variant={ButtonVariant.Primary}
        className="flex-1"
        onPress={triggerConfirm}
      >
        {strings('wallet.hide_token.confirm_cta')}
      </Button>
    </Box>
  );

  return (
    <ReusableModal ref={modalRef} style={styles.screen}>
      <View style={styles.modal}>
        <View style={styles.bodyContainer}>
          {renderHeader()}
          {renderDescription()}
        </View>
        <View style={styles.divider} />
        {renderButtons()}
      </View>
    </ReusableModal>
  );
};

export default AssetHideConfirmation;
