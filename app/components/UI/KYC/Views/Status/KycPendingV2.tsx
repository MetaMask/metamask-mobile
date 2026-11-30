import React, { useCallback, useEffect } from 'react';
import { ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  Box,
  BoxAlignItems,
  Button,
  ButtonSize,
  ButtonVariant,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { strings } from '../../../../../../locales/i18n';
import KycIllustration, {
  KycIllustrationSource,
} from '../../components/Illustration';
import { fireImpact, ImpactMoment } from '../../../../../util/haptics';

export const KycPendingV2SelectorsIDs = {
  CONTAINER: 'kyc-pending-container',
  ILLUSTRATION: 'kyc-pending-illustration',
  COME_BACK_LATER_BUTTON: 'kyc-pending-come-back-later-button',
} as const;

interface KycPendingV2Props {
  onLeave: () => void;
  /**
   * Reports that the result was viewed. Nothing is reported without it, so
   * each product passes its own reporter (VBA passes `useTrackKycResultViewed`).
   * Pass a stable callback: it runs again whenever it changes.
   */
  onResultViewed?: () => void;
}

const KycPendingV2 = ({ onLeave, onResultViewed }: KycPendingV2Props) => {
  useEffect(() => {
    onResultViewed?.();
  }, [onResultViewed]);
  const tw = useTailwind();

  const handleComeBackLater = useCallback(() => {
    fireImpact(ImpactMoment.PrimaryCTA);
    onLeave();
  }, [onLeave]);

  return (
    <SafeAreaView
      edges={['top', 'right', 'bottom', 'left']}
      style={tw.style('flex-1 bg-default')}
    >
      <ScrollView
        contentContainerStyle={tw.style('flex-grow justify-center px-4 py-4')}
        testID={KycPendingV2SelectorsIDs.CONTAINER}
      >
        <Box alignItems={BoxAlignItems.Center}>
          <Box
            twClassName="mb-6"
            testID={KycPendingV2SelectorsIDs.ILLUSTRATION}
          >
            <KycIllustration
              source={KycIllustrationSource.scanner}
              twClassName="h-[104px] w-[149px]"
            />
          </Box>
          <Text variant={TextVariant.HeadingLg} twClassName="text-center">
            {strings('kyc.kyc_taking_longer.title')}
          </Text>
          <Text
            variant={TextVariant.BodyMd}
            color={TextColor.TextAlternative}
            twClassName="mt-1 text-center"
          >
            {strings('kyc.kyc_taking_longer.description_few_minutes')}
          </Text>
        </Box>
      </ScrollView>
      <Box twClassName="p-4">
        <Button
          variant={ButtonVariant.Primary}
          size={ButtonSize.Lg}
          isFullWidth
          onPress={handleComeBackLater}
          testID={KycPendingV2SelectorsIDs.COME_BACK_LATER_BUTTON}
        >
          {strings('kyc.kyc_taking_longer.done_button')}
        </Button>
      </Box>
    </SafeAreaView>
  );
};

export default KycPendingV2;
