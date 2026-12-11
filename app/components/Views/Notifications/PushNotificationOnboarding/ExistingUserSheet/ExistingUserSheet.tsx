import React, { useCallback } from 'react';
import ButtonIcon, {
  ButtonIconSizes,
} from '../../../../../component-library/components/Buttons/ButtonIcon';
import { IconName } from '../../../../../component-library/components/Icons/Icon';
import {
  Box,
  BottomSheet,
  Button,
  ButtonVariant,
  ButtonSize,
  Text,
  TextVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../../locales/i18n';
import { ExistingUserSheetSelectorsIDs } from './ExistingUserSheet.testIds';
import NotifCard from '../../../../UI/Notification/NotifCard';
import { usePrePromptSheetClose } from '../usePrePromptSheetClose';
import CapsuleGlass from '../../../../../component-library/components-temp/CapsuleGlass';

export interface ExistingUserSheetProps {
  isVisible: boolean;
  onClose: (hasPendingAction?: boolean) => void;
  onConfirm?: () => void;
  onNotNow?: () => void;
  /** Records a response before the button's close animation starts. */
  onUserAnswered?: () => void;
  testID?: string;
}

const ExistingUserSheet: React.FC<ExistingUserSheetProps> = ({
  isVisible,
  onClose,
  onConfirm,
  onNotNow,
  onUserAnswered,
  testID,
}) => {
  const { bottomSheetRef, closeFromIcon, closeWithAction } =
    usePrePromptSheetClose(onUserAnswered);

  const handleConfirm = useCallback(() => {
    closeWithAction(onConfirm);
  }, [closeWithAction, onConfirm]);

  const handleNotNow = useCallback(() => {
    closeWithAction(onNotNow);
  }, [closeWithAction, onNotNow]);

  if (!isVisible) return null;

  return (
    <BottomSheet
      ref={bottomSheetRef}
      onClose={onClose}
      testID={testID ?? ExistingUserSheetSelectorsIDs.CONTAINER}
    >
      <Box className="pb-5 pt-0">
        <Box className="mb-1 items-end pr-2">
          <CapsuleGlass className="size-10 justify-center">
            <ButtonIcon
              iconName={IconName.Close}
              size={ButtonIconSizes.Lg}
              onPress={closeFromIcon}
            />
          </CapsuleGlass>
        </Box>
        <Box className="mb-2 px-6">
          <NotifCard />
        </Box>

        <Box className="px-4">
          <Text
            variant={TextVariant.HeadingLg}
            className="mb-2 text-center"
            testID={ExistingUserSheetSelectorsIDs.TITLE}
          >
            {strings('notifications.push_onboarding.existing_user.title')}
          </Text>

          <Text
            variant={TextVariant.BodyMd}
            className="mb-7 text-center text-alternative"
            testID={ExistingUserSheetSelectorsIDs.BODY}
          >
            {strings('notifications.push_onboarding.existing_user.body')}
          </Text>

          <Box className="gap-3">
            <Button
              variant={ButtonVariant.Primary}
              size={ButtonSize.Lg}
              isFullWidth
              onPress={handleConfirm}
              className="rounded-xl"
              testID={ExistingUserSheetSelectorsIDs.BUTTON_CONFIRM}
            >
              {strings(
                'notifications.push_onboarding.existing_user.button_confirm',
              )}
            </Button>
            <Button
              variant={ButtonVariant.Primary}
              size={ButtonSize.Lg}
              isFullWidth
              onPress={handleNotNow}
              className="rounded-xl"
              testID={ExistingUserSheetSelectorsIDs.BUTTON_NOT_NOW}
            >
              {strings(
                'notifications.push_onboarding.existing_user.button_not_now',
              )}
            </Button>
          </Box>
        </Box>
      </Box>
    </BottomSheet>
  );
};

export default ExistingUserSheet;
