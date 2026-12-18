import React, { useCallback, useEffect, useState } from 'react';
import { ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import {
  Box,
  Button,
  ButtonSize,
  ButtonVariant,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import type { AppNavigationProp } from '../../../../../core/NavigationService/types';
import { strings } from '../../../../../../locales/i18n';
import KycOnboardingError from '../../../KYC/components/OnboardingError';
import { useSelector } from 'react-redux';
import HeaderStandardGlass from '../../../../../component-library/components-temp/HeaderStandardGlass';
import { selectGlassHeadersEnabled } from '../../../../../selectors/featureFlagController/glassHeaders';
import { MetaMetricsEvents } from '../../../../../core/Analytics';
import { buildVbaBaseProperties, trackVbaEvent } from './vbaAnalytics';
import { fireImpact, ImpactMoment } from '../../../../../util/haptics';
import { getAndroidVbaButtonRipple } from './androidPressFeedback';

export type VbaOnboardingStubVariant = 'account_provisioning_error' | 'error';

export const VbaOnboardingStubSelectorsIDs = {
  CONTAINER: 'vba-onboarding-stub-container',
  BACK_BUTTON: 'vba-onboarding-stub-back-button',
  CONTINUE_BUTTON: 'vba-onboarding-stub-continue-button',
} as const;

interface VbaOnboardingStubProps {
  variant: VbaOnboardingStubVariant;
  onContinue: () => void | Promise<void>;
}

const VbaOnboardingStub = ({ variant, onContinue }: VbaOnboardingStubProps) => {
  const isGlassHeader = useSelector(selectGlassHeadersEnabled) === true;
  const navigation = useNavigation<AppNavigationProp>();

  useEffect(() => {
    trackVbaEvent(MetaMetricsEvents.MONEY_VBA_ERROR_VIEWED, () =>
      buildVbaBaseProperties({ screenName: `vba_${variant}` }),
    );
  }, [variant]);

  const tw = useTailwind();
  const [isContinuing, setIsContinuing] = useState(false);

  const handleBack = useCallback(() => navigation.goBack(), [navigation]);

  const handleContinue = useCallback(async () => {
    if (isContinuing) {
      return;
    }
    fireImpact(ImpactMoment.PrimaryCTA);
    setIsContinuing(true);
    try {
      await onContinue();
    } finally {
      setIsContinuing(false);
    }
  }, [isContinuing, onContinue]);

  if (variant === 'error') {
    return (
      <KycOnboardingError
        testID={`${VbaOnboardingStubSelectorsIDs.CONTAINER}-${variant}`}
        backButtonTestID={VbaOnboardingStubSelectorsIDs.BACK_BUTTON}
        title={strings('virtual_bank_account.error.title')}
        description={strings('virtual_bank_account.error.description')}
        primaryAction={{
          label: strings('virtual_bank_account.error.button'),
          onPress: onContinue,
          testID: VbaOnboardingStubSelectorsIDs.CONTINUE_BUTTON,
        }}
      />
    );
  }

  return (
    <SafeAreaView
      edges={['right', 'bottom', 'left']}
      style={tw.style('flex-1 bg-default')}
    >
      <HeaderStandardGlass
        isGlass={isGlassHeader}
        isFloating={false}
        onBack={handleBack}
        backButtonProps={{
          testID: VbaOnboardingStubSelectorsIDs.BACK_BUTTON,
        }}
        includesTopInset
      />
      <ScrollView
        contentContainerStyle={tw.style('flex-grow px-4 pb-4')}
        testID={`${VbaOnboardingStubSelectorsIDs.CONTAINER}-${variant}`}
      >
        <Text variant={TextVariant.HeadingLg} className="mt-2">
          {strings(`virtual_bank_account.${variant}.title`)}
        </Text>
        <Text
          variant={TextVariant.BodyMd}
          color={TextColor.TextAlternative}
          className="mt-2"
        >
          {strings(`virtual_bank_account.${variant}.description`)}
        </Text>
      </ScrollView>
      <Box className="p-4">
        <Button
          variant={ButtonVariant.Primary}
          size={ButtonSize.Lg}
          isFullWidth
          isLoading={isContinuing}
          // The loading state toggles whether Fabric flattens this row. If that
          // lands in the same commit that removes the screen, Android crashes
          // ("addViewAt: ... View already has a parent").
          contentWrapperProps={{ collapsable: false }}
          android_ripple={getAndroidVbaButtonRipple()}
          isDisabled={isContinuing}
          onPress={handleContinue}
          testID={VbaOnboardingStubSelectorsIDs.CONTINUE_BUTTON}
        >
          {strings(`virtual_bank_account.${variant}.button`)}
        </Button>
      </Box>
    </SafeAreaView>
  );
};

export default VbaOnboardingStub;
