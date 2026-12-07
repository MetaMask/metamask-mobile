import React, { useCallback, useEffect } from 'react';
import { ScrollView } from 'react-native';
import Animated from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useSelector } from 'react-redux';
import {
  Box,
  BoxAlignItems,
  BoxJustifyContent,
  Button,
  ButtonSize,
  ButtonVariant,
  FontWeight,
  Text,
  TextColor,
  TextVariant,
  TitleStandard,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { strings } from '../../../../../../locales/i18n';
import useVerifiedSuccessCascade from '../../hooks/useVerifiedSuccessCascade';
import VerifiedCheckAnimation from '../../components/VerifiedCheckAnimation';
import { fireImpact, ImpactMoment } from '../../../../../util/haptics';
import MarketingMomentTitle from '../../../MarketingMomentTitle';
import HeaderStandardGlass from '../../../../../component-library/components-temp/HeaderStandardGlass';
import { selectGlassHeadersEnabled } from '../../../../../selectors/featureFlagController/glassHeaders';

export const KycIdentityVerifiedV2SelectorsIDs = {
  CONTAINER: 'kyc-identity-verified-container',
  ILLUSTRATION: 'kyc-identity-verified-illustration',
  BACK_BUTTON: 'kyc-identity-verified-back-button',
  FOOTER: 'kyc-identity-verified-footer',
  CONTINUE_BUTTON: 'kyc-identity-verified-continue-button',
} as const;

interface KycIdentityVerifiedV2Props {
  /** Leaves the verified screen. The caller chooses the destination. */
  onExit: () => void;
  /** Continues after approval. The caller chooses the next step. */
  onContinue: () => void;
  /**
   * Reports that the result was viewed. Nothing is reported without it, so
   * each product passes its own reporter (VBA passes `useTrackKycResultViewed`).
   * Pass a stable callback: it runs again whenever it changes.
   */
  onResultViewed?: () => void;
}

/**
 * KYC approved. Back and Continue are supplied by the caller. Uses Card's
 * You're verified pattern: Rive tick, then the copy and button cascade in.
 */
const KycIdentityVerifiedV2 = ({
  onExit,
  onContinue,
  onResultViewed,
}: KycIdentityVerifiedV2Props) => {
  const isGlassHeader = useSelector(selectGlassHeadersEnabled);
  useEffect(() => {
    onResultViewed?.();
  }, [onResultViewed]);
  const tw = useTailwind();
  const {
    mode,
    startEntrance,
    titleStyle,
    descriptionStyle,
    buttonStyle,
    isButtonInteractive,
  } = useVerifiedSuccessCascade();

  const handleBack = useCallback(() => {
    onExit();
  }, [onExit]);

  const handleContinue = useCallback(() => {
    fireImpact(ImpactMoment.PrimaryCTA);
    onContinue();
  }, [onContinue]);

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
          testID: KycIdentityVerifiedV2SelectorsIDs.BACK_BUTTON,
        }}
        includesTopInset
      />
      <ScrollView
        contentContainerStyle={tw.style('flex-grow justify-center px-4 pb-6')}
        testID={KycIdentityVerifiedV2SelectorsIDs.CONTAINER}
      >
        <TitleStandard
          title={
            <Animated.View style={[tw.style('w-full'), titleStyle]}>
              <MarketingMomentTitle twClassName="w-full text-center">
                {strings('kyc.identity_verified.title')}
              </MarketingMomentTitle>
            </Animated.View>
          }
          bottomLabel={
            <Animated.View style={[tw.style('w-full'), descriptionStyle]}>
              <Text
                variant={TextVariant.BodyMd}
                fontWeight={FontWeight.Medium}
                color={TextColor.TextAlternative}
                twClassName="text-center"
              >
                {strings('kyc.identity_verified.description')}
              </Text>
            </Animated.View>
          }
          titleWrapperProps={{ justifyContent: BoxJustifyContent.Center }}
          bottomLabelWrapperProps={{
            justifyContent: BoxJustifyContent.Center,
          }}
          topAccessory={
            <Box
              alignItems={BoxAlignItems.Center}
              twClassName="mb-5 w-full"
              testID={KycIdentityVerifiedV2SelectorsIDs.ILLUSTRATION}
            >
              <VerifiedCheckAnimation
                mode={mode}
                onEntranceStart={startEntrance}
              />
            </Box>
          }
        />
      </ScrollView>
      <Animated.View
        style={buttonStyle}
        pointerEvents={isButtonInteractive ? 'auto' : 'none'}
        testID={KycIdentityVerifiedV2SelectorsIDs.FOOTER}
      >
        <Box twClassName="px-4 pb-2 pt-4">
          <Button
            variant={ButtonVariant.Primary}
            size={ButtonSize.Lg}
            isFullWidth
            onPress={handleContinue}
            testID={KycIdentityVerifiedV2SelectorsIDs.CONTINUE_BUTTON}
          >
            {strings('kyc.identity_verified.button')}
          </Button>
        </Box>
      </Animated.View>
    </SafeAreaView>
  );
};

export default KycIdentityVerifiedV2;
