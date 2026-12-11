import React, { type ReactNode, useEffect } from 'react';
import { AccessibilityInfo, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  Box,
  BoxAlignItems,
  BoxJustifyContent,
  Button,
  ButtonIcon,
  ButtonIconSize,
  ButtonSize,
  ButtonVariant,
  IconName,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { strings } from '../../../../../../locales/i18n';
import VbaFoxLoader from '../../../Ramp/Views/VirtualBankAccount/VbaFoxLoader';
import { KalshiOnboardingTestIds } from '../KalshiOnboarding.testIds';
import CapsuleGlass from '../../../../../component-library/components-temp/CapsuleGlass';

export interface KalshiStepButton {
  label: string;
  onPress: () => void;
  isDisabled?: boolean;
}

interface KalshiStepLayoutProps {
  /** Leaves the flow from the header. */
  onBack: () => void;
  /** Small text above the title, such as the terms step indicator. */
  caption?: string;
  title?: string;
  body?: string;
  error?: string;
  /** Shows the loader instead of the page and its buttons. */
  loading?: boolean;
  /** An action is running: the primary button spins and every button waits. */
  busy?: boolean;
  primary?: KalshiStepButton;
  tertiary?: KalshiStepButton;
  secondary?: KalshiStepButton;
  children?: ReactNode;
}

/**
 * The frame every Kalshi onboarding page uses: a back button, the copy, the
 * page's own content and error, and up to three buttons.
 */
const KalshiStepLayout = ({
  onBack,
  caption,
  title,
  body,
  error,
  loading = false,
  busy = false,
  primary,
  tertiary,
  secondary,
  children,
}: KalshiStepLayoutProps) => {
  const tw = useTailwind();

  // The error text is rendered in place, so screen readers are told when it
  // appears or changes.
  useEffect(() => {
    if (error) {
      AccessibilityInfo.announceForAccessibility(error);
    }
  }, [error]);

  return (
    <SafeAreaView
      style={tw.style('flex-1 bg-default')}
      testID={KalshiOnboardingTestIds.CONTAINER}
    >
      <Box paddingHorizontal={4} className="flex-row py-2">
        <CapsuleGlass className="size-10 justify-center">
          <ButtonIcon
            iconName={IconName.ArrowLeft}
            size={ButtonIconSize.Md}
            onPress={onBack}
            accessibilityLabel={strings('kyc.kalshi_onboarding.back')}
            testID={KalshiOnboardingTestIds.BACK}
          />
        </CapsuleGlass>
      </Box>
      <ScrollView
        style={tw.style('flex-1')}
        contentContainerStyle={tw.style(
          'px-4 pb-4',
          loading && 'flex-grow justify-center',
        )}
      >
        {loading ? (
          <Box
            alignItems={BoxAlignItems.Center}
            justifyContent={BoxJustifyContent.Center}
          >
            <VbaFoxLoader testID={KalshiOnboardingTestIds.LOADER} />
          </Box>
        ) : (
          <>
            {caption ? (
              <Text
                variant={TextVariant.BodySm}
                color={TextColor.TextAlternative}
                className="mt-2"
              >
                {caption}
              </Text>
            ) : null}
            {title ? (
              <Text
                variant={TextVariant.HeadingLg}
                className="mt-2"
                accessibilityRole="header"
              >
                {title}
              </Text>
            ) : null}
            {body ? (
              <Text
                variant={TextVariant.BodyMd}
                color={TextColor.TextAlternative}
                className="mt-2"
              >
                {body}
              </Text>
            ) : null}
            {children}
          </>
        )}

        {error ? (
          <Text
            variant={TextVariant.BodySm}
            color={TextColor.ErrorDefault}
            className="mt-4"
            accessibilityRole="alert"
            testID={KalshiOnboardingTestIds.ERROR}
          >
            {error}
          </Text>
        ) : null}
      </ScrollView>
      {loading ? null : (
        <Box className="gap-2 p-4">
          {primary ? (
            <Button
              variant={ButtonVariant.Primary}
              size={ButtonSize.Lg}
              isFullWidth
              isLoading={busy}
              isDisabled={busy || primary.isDisabled}
              onPress={primary.onPress}
              testID={KalshiOnboardingTestIds.PRIMARY}
            >
              {primary.label}
            </Button>
          ) : null}
          {tertiary ? (
            <Button
              variant={ButtonVariant.Tertiary}
              size={ButtonSize.Lg}
              isFullWidth
              isDisabled={busy || tertiary.isDisabled}
              onPress={tertiary.onPress}
              testID={KalshiOnboardingTestIds.TERTIARY}
            >
              {tertiary.label}
            </Button>
          ) : null}
          {secondary ? (
            <Button
              variant={ButtonVariant.Secondary}
              size={ButtonSize.Lg}
              isFullWidth
              isDisabled={busy || secondary.isDisabled}
              onPress={secondary.onPress}
              testID={KalshiOnboardingTestIds.SECONDARY}
            >
              {secondary.label}
            </Button>
          ) : null}
        </Box>
      )}
    </SafeAreaView>
  );
};

export default KalshiStepLayout;
