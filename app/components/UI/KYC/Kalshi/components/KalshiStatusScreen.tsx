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
import { strings } from '../../../../../../locales/i18n';
import HeaderStandardGlass from '../../../../../component-library/components-temp/HeaderStandardGlass';
import { selectGlassHeadersEnabled } from '../../../../../selectors/featureFlagController/glassHeaders';
import { KalshiOnboardingTestIds } from '../KalshiOnboarding.testIds';
import type { KalshiStatusScreenContent } from '../kalshiRetryScreen';
import KalshiStatusHero from './KalshiStatusHero';

interface KalshiStatusScreenProps {
  content: KalshiStatusScreenContent;
  onPrimary: () => void;
  onSecondary?: () => void;
  onBack: () => void;
}

/**
 * Full-screen status view for Kalshi retry and rejected outcomes: hero artwork,
 * centered title and body, optional numbered checklist for multiple retry
 * reasons, primary CTA, and optional secondary CTA.
 */
const KalshiStatusScreen = ({
  content,
  onPrimary,
  onSecondary,
  onBack,
}: KalshiStatusScreenProps) => {
  const tw = useTailwind();
  const isGlassHeader = useSelector(selectGlassHeadersEnabled);
  const hasChecklist = Boolean(
    content.checklist && content.checklist.length > 0,
  );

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
          <Box
            className={
              hasChecklist ? 'px-4 pb-4 pt-6' : 'flex-1 justify-center px-4'
            }
          >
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
          {content.checklist ? (
            <Box>
              {content.checklist.map((item, index) => (
                <ListItem
                  key={item.code}
                  variant={ListItemVariant.TwoLines}
                  avatar={
                    <AvatarIcon
                      iconName={item.icon}
                      severity={AvatarIconSeverity.Neutral}
                    />
                  }
                  title={`${index + 1}. ${strings(item.titleKey)}`}
                  description={
                    item.descriptionKey
                      ? strings(item.descriptionKey)
                      : undefined
                  }
                  testID={`${KalshiOnboardingTestIds.CHECKLIST_ITEM}-${item.code}`}
                />
              ))}
            </Box>
          ) : null}
        </ScrollView>
        <Box className="gap-2 p-4">
          <Button
            variant={ButtonVariant.Primary}
            size={ButtonSize.Lg}
            isFullWidth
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
