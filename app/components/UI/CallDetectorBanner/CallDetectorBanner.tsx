import React, { useEffect } from 'react';
import { AccessibilityInfo, StatusBar } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Box,
  FontWeight,
  Icon,
  IconColor,
  IconName,
  IconSize,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../locales/i18n';
import { useAppThemeFromContext } from '../../../util/theme';
import { AppThemeKey } from '../../../util/theme/models';
import { useIsOnPhoneCall } from './useIsOnPhoneCall';

export const CALL_DETECTOR_BANNER_TEST_ID = 'call-detector-banner';

export const CallDetectorBanner = () => {
  const isOnPhoneCall = useIsOnPhoneCall();
  const { top } = useSafeAreaInsets();
  const { themeAppearance } = useAppThemeFromContext();

  // The banner appears on its own, so screen readers need to be told about it.
  useEffect(() => {
    if (isOnPhoneCall) {
      AccessibilityInfo.announceForAccessibility(
        `${strings('call_detector_banner.title')}. ${strings(
          'call_detector_banner.description',
        )}`,
      );
    }
  }, [isOnPhoneCall]);

  if (!isOnPhoneCall) {
    return null;
  }

  return (
    <Box
      testID={CALL_DETECTOR_BANNER_TEST_ID}
      accessibilityRole="alert"
      className="flex-row items-center gap-3 bg-error-default px-4 pb-3"
      style={{ paddingTop: top + 8 }}
    >
      <StatusBar
        barStyle={
          themeAppearance === AppThemeKey.dark
            ? 'dark-content'
            : 'light-content'
        }
      />
      <Icon
        name={IconName.Call}
        size={IconSize.Lg}
        color={IconColor.ErrorInverse}
      />
      <Box className="flex-1">
        <Text
          variant={TextVariant.BodyMd}
          fontWeight={FontWeight.Bold}
          color={TextColor.ErrorInverse}
        >
          {strings('call_detector_banner.title')}
        </Text>
        <Text variant={TextVariant.BodySm} color={TextColor.ErrorInverse}>
          {strings('call_detector_banner.description')}
        </Text>
      </Box>
    </Box>
  );
};

export default CallDetectorBanner;
