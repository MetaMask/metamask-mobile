import React, { useCallback } from 'react';
import {
  Box,
  Text,
  TextVariant,
  Button,
  ButtonVariant,
  Icon,
  IconName,
  IconSize,
  IconColor,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../locales/i18n';
import { useNavigation } from '@react-navigation/native';
import type { AppNavigationProp } from '../../../../core/NavigationService/types';
import Routes from '../../../../constants/navigation/Routes';

interface BasicFunctionalityEmptyStateProps {
  title?: string;
  iconName?: IconName;
}

const BasicFunctionalityEmptyState = ({
  title,
  iconName,
}: BasicFunctionalityEmptyStateProps) => {
  const navigation = useNavigation<AppNavigationProp>();

  const handleEnableBasicFunctionality = useCallback(() => {
    navigation.navigate(Routes.MODAL.ROOT_MODAL_FLOW, {
      screen: Routes.SHEET.BASIC_FUNCTIONALITY,
    });
  }, [navigation]);

  return (
    <Box
      testID="basic-functionality-empty-state"
      className="flex-1 flex-col items-center justify-center gap-3"
    >
      <Box className="w-[337px] flex-col items-stretch">
        {iconName && (
          <Box
            className="mb-4 items-center"
            testID="basic-functionality-empty-state-icon-container"
          >
            <Icon
              name={iconName}
              color={IconColor.IconMuted}
              size={IconSize.Xl}
            />
          </Box>
        )}
        <Text
          variant={TextVariant.HeadingSm}
          className="mb-2 self-stretch text-center text-default"
        >
          {title || strings('trending.basic_functionality_disabled_title')}
        </Text>
        <Text
          variant={TextVariant.BodyMd}
          className="self-stretch text-center font-medium text-alternative"
        >
          {strings('trending.basic_functionality_disabled_description')}
        </Text>
        <Button
          variant={ButtonVariant.Primary}
          className="mt-6 self-stretch"
          onPress={handleEnableBasicFunctionality}
        >
          {strings('trending.enable_basic_functionality')}
        </Button>
      </Box>
    </Box>
  );
};

export default BasicFunctionalityEmptyState;
