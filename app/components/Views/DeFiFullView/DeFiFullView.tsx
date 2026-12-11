import React, { useCallback } from 'react';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { AppNavigationProp } from '../../../core/NavigationService/types';
import {
  SafeAreaView,
  useSafeAreaInsets,
} from 'react-native-safe-area-context';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { strings } from '../../../../locales/i18n';
import {
  Box,
  ButtonIcon,
  ButtonIconSize,
  IconName,
  Text,
  TextVariant,
} from '@metamask/design-system-react-native';
import DeFiPositionsList from '../../UI/DeFiPositions/DeFiPositionsList';
import Engine from '../../../core/Engine';
import { DEFAULT_TOKEN_SORT_CONFIG } from '../../UI/Tokens/util/sortAssets';
import CapsuleGlass from '../../../component-library/components-temp/CapsuleGlass';

const DeFiFullView = () => {
  const navigation = useNavigation<AppNavigationProp>();
  const tw = useTailwind();
  const insets = useSafeAreaInsets();

  useFocusEffect(
    useCallback(
      () => () => {
        Engine.context.PreferencesController.setTokenSortConfig(
          DEFAULT_TOKEN_SORT_CONFIG,
        );
      },
      [],
    ),
  );

  const handleBackPress = useCallback(() => {
    navigation.goBack();
  }, [navigation]);

  return (
    <SafeAreaView
      style={tw.style('flex-1 bg-default pb-4', { paddingTop: insets.top })}
      edges={['left', 'right', 'bottom']}
    >
      <Box className="h-14 flex-row items-center px-2">
        <CapsuleGlass className="size-10 justify-center">
          <ButtonIcon
            size={ButtonIconSize.Md}
            iconName={IconName.ArrowLeft}
            onPress={handleBackPress}
            testID="back-button"
          />
        </CapsuleGlass>
        <Box
          className="absolute inset-0 items-center justify-center"
          pointerEvents="none"
        >
          <Text variant={TextVariant.HeadingSm}>
            {strings('homepage.sections.defi')}
          </Text>
        </Box>
      </Box>
      <Box className="flex-1 px-4">
        <DeFiPositionsList
          tabLabel={strings('homepage.sections.defi')}
          isFullView
        />
      </Box>
    </SafeAreaView>
  );
};

export default DeFiFullView;
