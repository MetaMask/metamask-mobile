import React from 'react';
import { ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useSelector } from 'react-redux';
import {
  AvatarIcon,
  AvatarIconSeverity,
  Box,
  BoxJustifyContent,
  Button,
  ButtonSize,
  ButtonVariant,
  ListItem,
  ListItemVariant,
  Text,
  TextColor,
  TextVariant,
  TitleStandard,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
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
 * artwork, centered title and body, optional rows naming what to redo, primary
 * CTA, and optional secondary CTA.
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
                  {content.title}
                </Text>
              }
              bottomLabel={
                <Text
                  variant={TextVariant.BodySm}
                  color={TextColor.TextAlternative}
                  className="text-center"
                >
                  {content.body}
                </Text>
              }
              titleWrapperProps={{ justifyContent: BoxJustifyContent.Center }}
              bottomLabelWrapperProps={{
                justifyContent: BoxJustifyContent.Center,
              }}
            />
            {content.items?.length ? (
              <Box className="mt-6" testID={KalshiOnboardingTestIds.LIST}>
                {content.items.map((item) => (
                  <ListItem
                    key={item.id}
                    variant={ListItemVariant.MultiLine}
                    avatar={
                      <AvatarIcon
                        iconName={item.icon}
                        severity={AvatarIconSeverity.Neutral}
                      />
                    }
                    title={item.title}
                    description={item.description}
                    testID={`${KalshiOnboardingTestIds.LIST_ITEM}-${item.id}`}
                  />
                ))}
              </Box>
            ) : null}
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
            {content.primaryLabel}
          </Button>
          {content.secondaryLabel && onSecondary ? (
            <Button
              variant={ButtonVariant.Secondary}
              size={ButtonSize.Lg}
              isFullWidth
              isDisabled={busy}
              onPress={onSecondary}
              testID={KalshiOnboardingTestIds.SECONDARY}
            >
              {content.secondaryLabel}
            </Button>
          ) : null}
        </Box>
      </SafeAreaView>
    </Box>
  );
};

export default KalshiStatusScreen;
