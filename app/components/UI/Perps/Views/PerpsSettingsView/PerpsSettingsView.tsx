import React, { useEffect } from 'react';
import { useNavigation } from '@react-navigation/native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Box } from '@metamask/design-system-react-native';
import HeaderStandardGlass from '../../../../../component-library/components-temp/HeaderStandardGlass';
import { PERPS_EVENT_PROPERTY } from '@metamask/perps-controller';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { strings } from '../../../../../../locales/i18n';
import { MetaMetricsEvents } from '../../../../../core/Analytics';
import PerpsMoreSection from '../../components/PerpsMoreSection';
import { usePerpsEventTracking } from '../../hooks/usePerpsEventTracking';
import { usePerpsMoreItems } from '../../hooks/usePerpsMoreItems';
import { usePerpsProvider } from '../../hooks/usePerpsProvider';

/** Analytics screen type for the perps settings screen. */
export const PERPS_SETTINGS_SCREEN_TYPE = 'perps_settings';

export const PERPS_SETTINGS_TEST_IDS = {
  SCREEN: 'perps-settings-screen',
  BACK: 'perps-settings-back',
  SUPPORT: 'perps-settings-support',
  FEEDBACK: 'perps-settings-feedback',
  LEARN_MORE: 'perps-settings-learn-more',
} as const;

/**
 * Perps settings shell: a back header and the shared More links.
 * The Preferences section (default exchange) inserts above More.
 * When the Lighter multi-provider flag is off the screen renders nothing
 * and goes back immediately.
 */
const PerpsSettingsView = (): React.JSX.Element | null => {
  const navigation = useNavigation();
  const tw = useTailwind();
  const { isMultiProviderEnabled } = usePerpsProvider();
  const moreItems = usePerpsMoreItems({
    buttonLocation: PERPS_SETTINGS_SCREEN_TYPE,
    testIDs: {
      support: PERPS_SETTINGS_TEST_IDS.SUPPORT,
      feedback: PERPS_SETTINGS_TEST_IDS.FEEDBACK,
      learnMore: PERPS_SETTINGS_TEST_IDS.LEARN_MORE,
    },
  });

  usePerpsEventTracking({
    eventName: MetaMetricsEvents.PERPS_SCREEN_VIEWED,
    conditions: [isMultiProviderEnabled],
    properties: {
      [PERPS_EVENT_PROPERTY.SCREEN_TYPE]: PERPS_SETTINGS_SCREEN_TYPE,
    },
  });

  useEffect(() => {
    if (!isMultiProviderEnabled) {
      navigation.goBack();
    }
  }, [isMultiProviderEnabled, navigation]);

  if (!isMultiProviderEnabled) {
    return null;
  }

  return (
    <SafeAreaView
      style={tw.style('flex-1 bg-default')}
      testID={PERPS_SETTINGS_TEST_IDS.SCREEN}
    >
      <Box className="flex-1 bg-default">
        <HeaderStandardGlass
          isFloating={false}
          title={strings('perps.settings.title')}
          onBack={() => navigation.goBack()}
          backButtonProps={{
            testID: PERPS_SETTINGS_TEST_IDS.BACK,
            accessibilityLabel: strings('navigation.back'),
          }}
        />
        {/* Preferences (default exchange) go here, above More. */}
        <PerpsMoreSection items={moreItems} />
      </Box>
    </SafeAreaView>
  );
};

export default PerpsSettingsView;
