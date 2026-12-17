import React, { useCallback, type ReactNode } from 'react';
import { ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import {
  Box,
  Button,
  ButtonSize,
  ButtonVariant,
  IconName,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../../locales/i18n';
import type { AppNavigationProp } from '../../../../../core/NavigationService/types';
import HeaderBaseGlass from '../../../../../component-library/components-temp/HeaderBaseGlass';
import { useProHubDeviceProfile } from '../../hooks/useProHubDeviceProfile';
import { ProHubDetailTestIds } from './ProHubDetail.testIds';

export interface ProHubDetailCta {
  label: string;
  onPress: () => void;
  /** Optional caption shown centered above the button. */
  hint?: string;
}

interface ProHubDetailLayoutProps {
  /** Header title. */
  title: string;
  /** Test ID of the screen. The back button and the CTA derive from it. */
  testID: string;
  /** Bottom button. Leave empty for a screen with no action. */
  cta?: ProHubDetailCta;
  /** Padding of the scrolling body. */
  contentClassName?: string;
  children?: ReactNode;
}

/**
 * Shared frame for the Pro Hub detail screens: a header with a back button
 * and a title, a scrolling body, and an optional full-width bottom button.
 */
const ProHubDetailLayout = ({
  title,
  testID,
  cta,
  contentClassName = 'px-4 pt-6 pb-6',
  children,
}: ProHubDetailLayoutProps) => {
  const navigation = useNavigation<AppNavigationProp>();
  const tw = useTailwind();
  const { isGlassHeader } = useProHubDeviceProfile();

  const handleBack = useCallback(() => {
    navigation.goBack();
  }, [navigation]);

  return (
    <SafeAreaView
      style={tw.style('flex-1 bg-background-default')}
      edges={['top', 'bottom']}
      testID={testID}
    >
      <HeaderBaseGlass
        isGlass={isGlassHeader}
        isFloating={false}
        className="px-4"
        startButtonIconProps={{
          iconName: IconName.ArrowLeft,
          onPress: handleBack,
          accessibilityLabel: strings('navigation.back'),
          testID: ProHubDetailTestIds.BACK_BUTTON(testID),
        }}
      >
        {title}
      </HeaderBaseGlass>

      <ScrollView
        style={tw.style('flex-1')}
        contentContainerStyle={tw.style(contentClassName)}
        showsVerticalScrollIndicator={false}
      >
        {children}
      </ScrollView>

      {cta ? (
        <Box className="gap-y-3 p-4">
          {cta.hint ? (
            <Text
              variant={TextVariant.BodySm}
              color={TextColor.TextAlternative}
              className="text-center"
              testID={ProHubDetailTestIds.CTA_HINT(testID)}
            >
              {cta.hint}
            </Text>
          ) : null}
          <Button
            variant={ButtonVariant.Primary}
            size={ButtonSize.Lg}
            onPress={cta.onPress}
            isFullWidth
            testID={ProHubDetailTestIds.CTA_BUTTON(testID)}
          >
            {cta.label}
          </Button>
        </Box>
      ) : null}
    </SafeAreaView>
  );
};

export default ProHubDetailLayout;
