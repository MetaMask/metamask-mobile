import React, { memo } from 'react';
import { StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import {
  Box,
  FontWeight,
  HeaderStandard,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../locales/i18n';
import ExtensionHandoffAnimation from './ExtensionHandoffAnimation';

const BACK_HIT_SLOP = { top: 12, bottom: 12, left: 12, right: 12 } as const;

const styles = StyleSheet.create({
  header: {
    zIndex: 2,
  },
});

interface DeviceAddedProps {
  onCancel: () => void;
}

/**
 * Waiting-for-extension handoff. Shown from QRTabSwitcher (primary) and
 * AddDeviceToWallet when the scanner route is closed. Back must cancel the
 * pairing session via `onCancel` on a single tap.
 */
const DeviceAdded = memo(
  ({ onCancel }: DeviceAddedProps): React.ReactElement => {
    const tw = useTailwind();

    return (
      <SafeAreaView
        edges={['bottom', 'left', 'right']}
        style={tw.style('flex-1 bg-default')}
      >
        <HeaderStandard
          includesTopInset
          style={styles.header}
          onBack={onCancel}
          backButtonProps={{
            accessibilityLabel: strings('navigation.back'),
            testID: 'device-added-back-button',
            hitSlop: BACK_HIT_SLOP,
            onPress: onCancel,
          }}
        />
        <Box className="flex-1 items-center justify-center gap-3 px-4">
          <ExtensionHandoffAnimation />
          <Text
            variant={TextVariant.HeadingLg}
            color={TextColor.TextDefault}
            fontWeight={FontWeight.Bold}
            className="text-center"
          >
            {strings('app_settings.add_device.waiting_for_extension')}
          </Text>
          <Text
            variant={TextVariant.BodyMd}
            color={TextColor.TextAlternative}
            className="text-center"
          >
            {strings(
              'app_settings.add_device.waiting_for_extension_description',
            )}
          </Text>
        </Box>
      </SafeAreaView>
    );
  },
);

DeviceAdded.displayName = 'DeviceAdded';

export default DeviceAdded;
