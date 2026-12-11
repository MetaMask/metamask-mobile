import {
  Text,
  TextVariant,
  Box,
  BoxAlignItems,
  BoxFlexDirection,
  BoxJustifyContent,
  BottomSheet,
  BottomSheetRef,
  ButtonIcon,
  Icon,
  IconColor,
  IconName,
  IconSize,
  Button,
  ButtonVariant,
  ButtonSize,
} from '@metamask/design-system-react-native';
import { useNavigation } from '@react-navigation/native';
import React, { useCallback, useRef } from 'react';
import { strings } from '../../../../../../locales/i18n';
import { useParams } from '../../../../../util/navigation/navUtils';
import CapsuleGlass from '../../../../../component-library/components-temp/CapsuleGlass';

interface ModalAction {
  label: string;
  onPress: () => void | Promise<void>;
  variant?: ButtonVariant;
  disabled?: boolean;
  isLoading?: boolean;
  loadOnPress?: boolean;
}

export interface ConfirmModalParams {
  title: string;
  description: string;
  icon: IconName;
  confirmAction: ModalAction;
  onClose?: () => void;
}

const ConfirmModal = () => {
  const { title, description, icon, confirmAction, onClose } =
    useParams<ConfirmModalParams>();
  const navigation = useNavigation();
  const sheetRef = useRef<BottomSheetRef>(null);

  const handleCancel = useCallback(() => {
    sheetRef.current?.onCloseBottomSheet();
  }, [sheetRef]);

  const handleConfirm = useCallback(() => {
    sheetRef.current?.onCloseBottomSheet(confirmAction.onPress);
  }, [sheetRef, confirmAction.onPress]);

  const renderIcon = () => (
    <Icon
      name={icon}
      size={IconSize.Xl}
      color={IconColor.IconDefault}
      testID="confirm-modal-icon"
    />
  );

  const renderTitle = () => (
    <Text
      variant={TextVariant.HeadingMd}
      className="text-center"
      testID="confirm-modal-title"
    >
      {title}
    </Text>
  );

  const renderDescription = () => (
    <Text
      variant={TextVariant.BodyMd}
      className="text-center text-alternative"
      testID="confirm-modal-description"
    >
      {description}
    </Text>
  );

  const renderActions = () => (
    <Box className="mt-2 w-full" testID="confirm-modal-actions">
      <Button
        onPress={handleConfirm}
        variant={confirmAction.variant || ButtonVariant.Primary}
        size={ButtonSize.Lg}
        className="w-full"
      >
        {confirmAction.label || strings('card.card_onboarding.confirm_button')}
      </Button>
    </Box>
  );

  return (
    <BottomSheet
      ref={sheetRef}
      goBack={navigation.goBack}
      onClose={onClose}
      testID="confirm-modal"
    >
      <Box
        flexDirection={BoxFlexDirection.Column}
        alignItems={BoxAlignItems.Center}
        justifyContent={BoxJustifyContent.Center}
        className="flex flex-col gap-3 px-4 py-2"
      >
        <Box className="-mt-2 w-full flex-row justify-end">
          <CapsuleGlass className="size-10 justify-center">
            <ButtonIcon
              onPress={handleCancel}
              iconName={IconName.Close}
              iconProps={{
                color: IconColor.IconDefault,
              }}
              testID="confirm-modal-close-button"
            />
          </CapsuleGlass>
        </Box>

        {renderIcon()}
        {renderTitle()}
        {renderDescription()}
        {renderActions()}
      </Box>
    </BottomSheet>
  );
};

export default ConfirmModal;
