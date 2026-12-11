import React from 'react';
import { ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useSelector } from 'react-redux';
import {
  Box,
  BoxJustifyContent,
  Button,
  ButtonSize,
  ButtonVariant,
  Text,
  TextColor,
  TextVariant,
  TitleStandard,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { strings } from '../../../../../../locales/i18n';
import HeaderStandardGlass from '../../../../../component-library/components-temp/HeaderStandardGlass';
import { selectGlassHeadersEnabled } from '../../../../../selectors/featureFlagController/glassHeaders';
import { KalshiOnboardingTestIds } from '../KalshiOnboarding.testIds';
import type { KalshiStatusScreenContent } from '../kalshiStatusScreenContent';
import KalshiStatusHero from './KalshiStatusHero';

interface KalshiStatusScreenProps {
  content: KalshiStatusScreenContent;
  onPrimary: () => void;
  onSecondary?: () => void;
  onBack: () => void;
  busy?: boolean;
}

/**
 * Full-screen status view for Kalshi retry, error, and rejected outcomes: hero
 * artwork, centered title and body, primary CTA, and optional secondary CTA.
 */
const KalshiStatusScreen = ({
  content,
  onPrimary,
  onSecondary,
  onBack,
  busy = false,
}: KalshiStatusScreenProps) => {
  const tw = useTailwind();
  const isGlassHeader = useSelector(selectGlassHeadersEnabled);

  return (
    <Box className="flex-1 bg-default">
      <SafeAreaView
        edges={['right', 'bottom', 'left']}
        style={tw.style('flex-1')}
      >
        <HeaderStandardGlass
          isGlass={isGlassHeader}
          isFloating={false}
          onBack={onBack}
          backButtonProps={{ testID: KalshiOnboardingTestIds.BACK }}
          includesTopInset
        />
        <ScrollView
          contentContainerStyle={tw.style('flex-grow pb-4')}
          testID={KalshiOnboardingTestIds.CONTAINER}
        >
          <Box className="flex-1 justify-center px-4">
            <TitleStandard
              topAccessory={
                <KalshiStatusHero
                  art={content.art}
                  testID={KalshiOnboardingTestIds.HERO}
                />
              }
              title={
                <Text
                  variant={TextVariant.HeadingLg}
                  className="w-full text-center"
                  accessibilityRole="header"
                >
                  {strings(content.titleKey)}
                </Text>
              }
              bottomLabel={
                <Text
                  variant={TextVariant.BodySm}
                  color={TextColor.TextAlternative}
                  className="text-center"
                >
                  {strings(content.bodyKey)}
                </Text>
              }
              titleWrapperProps={{ justifyContent: BoxJustifyContent.Center }}
              bottomLabelWrapperProps={{
                justifyContent: BoxJustifyContent.Center,
              }}
            />
          </Box>
        </ScrollView>
        <Box className="gap-2 p-4">
          <Button
            variant={ButtonVariant.Primary}
            size={ButtonSize.Lg}
            isFullWidth
            isLoading={busy}
            isDisabled={busy}
            onPress={onPrimary}
            testID={KalshiOnboardingTestIds.PRIMARY}
          >
            {strings(content.primaryLabelKey)}
          </Button>
          {content.secondaryLabelKey && onSecondary ? (
            <Button
              variant={ButtonVariant.Secondary}
              size={ButtonSize.Lg}
              isFullWidth
              isDisabled={busy}
              onPress={onSecondary}
              testID={KalshiOnboardingTestIds.SECONDARY}
            >
              {strings(content.secondaryLabelKey)}
            </Button>
          ) : null}
        </Box>
      </SafeAreaView>
    </Box>
  );
};

export default KalshiStatusScreen;
