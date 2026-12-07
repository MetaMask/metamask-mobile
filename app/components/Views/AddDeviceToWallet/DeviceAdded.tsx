import React, { memo } from 'react';
import { StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import {
  Box,
  FontWeight,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../locales/i18n';
import HeaderStandardGlass from '../../../component-library/components-temp/HeaderStandardGlass';
import ExtensionHandoffAnimation from './ExtensionHandoffAnimation';

const styles = StyleSheet.create({
  content: {
    transform: [{ translateY: -32 }],
  },
});

interface DeviceAddedProps {
  onCancel: () => void;
}

const DeviceAdded = memo(
  ({ onCancel }: DeviceAddedProps): React.ReactElement => {
    const tw = useTailwind();

    return (
      <SafeAreaView
        edges={['bottom', 'left', 'right']}
        style={tw.style('flex-1 bg-default')}
      >
        <HeaderStandardGlass
          isFloating={false}
          // Waiting screen remounts across SYNC_READY / Phase B updates; the iOS 26
          // native bar's setOptions path nests updates and can hit max depth here.
          isNativeHeaderEnabled={false}
          includesTopInset
          onBack={onCancel}
          backButtonProps={{
            accessibilityLabel: strings('navigation.back'),
            onPress: onCancel,
          }}
        />
        <Box
          className="flex-1 items-center justify-center gap-3 px-4"
          style={styles.content}
        >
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
            className="px-4 text-center"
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
