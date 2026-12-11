import React, { useCallback, useLayoutEffect } from 'react';
import { View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { AppNavigationProp } from '../../core/NavigationService/types';
import { IconName } from '../../component-library/components/Icons/Icon';
import ButtonIcon from '../../component-library/components/Buttons/ButtonIcon';
import { ButtonIconSizes } from '../../component-library/components/Buttons/ButtonIcon/ButtonIcon.types';
import { Text, TextVariant } from '@metamask/design-system-react-native';
import CapsuleGlass from '../../component-library/components-temp/CapsuleGlass';

const styles = {
  backButtonContainer: {
    marginLeft: 6,
  },
};

export const useOnboardingHeader = (title: string) => {
  const navigation = useNavigation<AppNavigationProp>();

  const renderBackButton = useCallback(
    () => (
      <View style={styles.backButtonContainer}>
        <CapsuleGlass className="size-10 justify-center">
          <ButtonIcon
            size={ButtonIconSizes.Md}
            iconName={IconName.ArrowLeft}
            accessibilityRole="button"
            accessibilityLabel="back"
            onPress={() => navigation.goBack()}
            hitSlop={4}
          />
        </CapsuleGlass>
      </View>
    ),
    [navigation],
  );

  const renderTitle = useCallback(
    () => <Text variant={TextVariant.HeadingMd}>{title}</Text>,
    [title],
  );

  useLayoutEffect(() => {
    navigation.setOptions({
      headerLeft: renderBackButton,
      headerTitle: renderTitle,
    });
  }, [navigation, renderBackButton, renderTitle]);
};
