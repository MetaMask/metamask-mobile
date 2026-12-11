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
import { NewUserSheetSelectorsIDs } from './NewUserSheet.testIds';
import NotifCard from '../../../../UI/Notification/NotifCard';
import { usePrePromptSheetClose } from '../usePrePromptSheetClose';
import CapsuleGlass from '../../../../../component-library/components-temp/CapsuleGlass';

export interface NewUserSheetProps {
  isVisible: boolean;
  onClose: (hasPendingAction?: boolean) => void;
  onYes?: () => void;
  onNotNow?: () => void;
  /** Records a response before the button's close animation starts. */
  onUserAnswered?: () => void;
  testID?: string;
  /** Optional heading override. Defaults to the push-onboarding copy. */
  title?: string;
  /** Optional body override. Defaults to the push-onboarding copy. */
  body?: string;
  /** Optional primary-button label override. */
  yesLabel?: string;
  /** Whether to render the notification preview card. Defaults to true. */
  showPreview?: boolean;
  /** Optional notification-preview content overrides. */
  previewTitle?: string;
  previewMessage?: string;
  previewTimestamp?: string;
}

const NewUserSheet: React.FC<NewUserSheetProps> = ({
  isVisible,
  onClose,
  onYes,
  onNotNow,
  onUserAnswered,
  testID,
  title = strings('notifications.push_onboarding.new_user.title'),
  body = strings('notifications.push_onboarding.new_user.body'),
  yesLabel = strings('notifications.push_onboarding.new_user.button_yes'),
  showPreview = true,
  previewTitle,
  previewMessage,
  previewTimestamp,
}) => {
  const { bottomSheetRef, closeFromIcon, closeWithAction } =
    usePrePromptSheetClose(onUserAnswered);

  const handleYes = useCallback(() => {
    closeWithAction(onYes);
  }, [closeWithAction, onYes]);

  const handleNotNow = useCallback(() => {
    closeWithAction(onNotNow);
  }, [closeWithAction, onNotNow]);

  if (!isVisible) return null;

  return (
    <BottomSheet
      ref={bottomSheetRef}
      onClose={onClose}
      testID={testID ?? NewUserSheetSelectorsIDs.CONTAINER}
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
        {showPreview && (
          <Box className="mb-2 px-6">
            <NotifCard
              title={previewTitle}
              message={previewMessage}
              timestamp={previewTimestamp}
            />
          </Box>
        )}

        <Box className="px-4">
          <Text
            variant={TextVariant.HeadingLg}
            className="mb-2 text-center"
            testID={NewUserSheetSelectorsIDs.TITLE}
          >
            {title}
          </Text>

          <Text
            variant={TextVariant.BodyMd}
            className="mb-7 text-center text-alternative"
            testID={NewUserSheetSelectorsIDs.BODY}
          >
            {body}
          </Text>

          <Box className="gap-3">
            <Button
              variant={ButtonVariant.Primary}
              size={ButtonSize.Lg}
              isFullWidth
              onPress={handleYes}
              className="rounded-xl"
              testID={NewUserSheetSelectorsIDs.BUTTON_YES}
            >
              {yesLabel}
            </Button>
            <Button
              variant={ButtonVariant.Tertiary}
              size={ButtonSize.Lg}
              isFullWidth
              onPress={handleNotNow}
              testID={NewUserSheetSelectorsIDs.BUTTON_NOT_NOW}
            >
              {strings('notifications.push_onboarding.new_user.button_not_now')}
            </Button>
          </Box>
        </Box>
      </Box>
    </BottomSheet>
  );
};

export default NewUserSheet;
