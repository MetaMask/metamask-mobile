import React, { useState, useCallback, useRef } from 'react';
import { View } from 'react-native';
import {
  BottomSheet,
  Button,
  ButtonBaseSize,
  ButtonIcon,
  ButtonVariant,
  Checkbox,
  IconName,
  Text,
  TextColor,
  TextVariant,
  type BottomSheetRef,
} from '@metamask/design-system-react-native';
import { useNavigation, useTheme } from '@react-navigation/native';
import type { AppNavigationProp } from '../../../../core/NavigationService/types';
import { strings } from '../../../../../locales/i18n';
import { useStyles } from '../../../../component-library/hooks';
import styleSheet from './LearnMoreBottomSheet.styles';
import Routes from '../../../../constants/navigation/Routes';
import { RootState } from '../../../../reducers';
import { useDispatch, useSelector } from 'react-redux';
import { setMultichainAccountsIntroModalSeen } from '../../../../actions/user';
import { LEARN_MORE_BOTTOM_SHEET_TEST_IDS } from './LearnMoreBottomSheet.testIds';
import CapsuleGlass from '../../../../component-library/components-temp/CapsuleGlass';

interface LearnMoreBottomSheetProps {
  onClose?: () => void;
}

const LearnMoreBottomSheet: React.FC<LearnMoreBottomSheetProps> = ({
  onClose,
}) => {
  const { styles } = useStyles(styleSheet, { theme: useTheme() });
  const [isCheckboxChecked, setIsCheckboxChecked] = useState(false);
  const sheetRef = useRef<BottomSheetRef>(null);
  const navigation = useNavigation<AppNavigationProp>();
  const dispatch = useDispatch();

  const isBasicFunctionalityEnabled = useSelector(
    (state: RootState) => state?.settings?.basicFunctionalityEnabled,
  );

  const handleBack = useCallback(() => {
    sheetRef.current?.onCloseBottomSheet();
  }, []);

  const handleClose = useCallback(() => {
    sheetRef.current?.onCloseBottomSheet();
  }, []);

  const handleConfirm = useCallback(() => {
    if (isCheckboxChecked) {
      navigation.goBack(); // close bottom sheet
      navigation.goBack(); // close modal
      if (isBasicFunctionalityEnabled) {
        dispatch(setMultichainAccountsIntroModalSeen(true));
        navigation.navigate(Routes.MODAL.ROOT_MODAL_FLOW, {
          screen: Routes.SHEET.BASIC_FUNCTIONALITY,
        });
      }
    }
  }, [isCheckboxChecked, navigation, isBasicFunctionalityEnabled, dispatch]);

  return (
    <BottomSheet
      ref={sheetRef}
      onClose={onClose}
      testID={LEARN_MORE_BOTTOM_SHEET_TEST_IDS.BOTTOM_SHEET}
    >
      <View style={styles.container}>
        <View style={styles.header}>
          <CapsuleGlass className="size-10 justify-center">
            <ButtonIcon
              onPress={handleBack}
              iconName={IconName.ArrowLeft}
              testID={LEARN_MORE_BOTTOM_SHEET_TEST_IDS.BACK_BUTTON}
            />
          </CapsuleGlass>
          <Text
            variant={TextVariant.HeadingMd}
            style={styles.title}
            testID={LEARN_MORE_BOTTOM_SHEET_TEST_IDS.TITLE}
          >
            {strings('multichain_accounts.learn_more.title')}
          </Text>
          <CapsuleGlass className="size-10 justify-center">
            <ButtonIcon
              onPress={handleClose}
              iconName={IconName.Close}
              testID={LEARN_MORE_BOTTOM_SHEET_TEST_IDS.CLOSE_BUTTON}
            />
          </CapsuleGlass>
        </View>

        <View style={styles.content}>
          <Text
            variant={TextVariant.BodyMd}
            color={TextColor.TextDefault}
            style={styles.description}
            testID={LEARN_MORE_BOTTOM_SHEET_TEST_IDS.DESCRIPTION}
          >
            {strings('multichain_accounts.learn_more.description')}
          </Text>

          <Checkbox
            isSelected={isCheckboxChecked}
            onChange={setIsCheckboxChecked}
            label={strings('multichain_accounts.learn_more.checkbox_label')}
            testID={LEARN_MORE_BOTTOM_SHEET_TEST_IDS.CHECKBOX}
          />
        </View>

        <View style={styles.footer}>
          <Button
            variant={ButtonVariant.Primary}
            size={ButtonBaseSize.Lg}
            isFullWidth
            onPress={handleConfirm}
            isDisabled={!isCheckboxChecked}
            testID={LEARN_MORE_BOTTOM_SHEET_TEST_IDS.CONFIRM_BUTTON}
          >
            {strings('multichain_accounts.learn_more.confirm_button')}
          </Button>
        </View>
      </View>
    </BottomSheet>
  );
};

export default LearnMoreBottomSheet;
