import React, { useEffect } from 'react';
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
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { strings } from '../../../../locales/i18n';
import { useTheme } from '../../../util/theme';
import HeaderStandardGlass from '../../../component-library/components-temp/HeaderStandardGlass';

const LOADER_SIZE = 48;
const LOADER_BORDER_WIDTH = 4;

const styles = StyleSheet.create({
  content: {
    transform: [{ translateY: -32 }],
  },
});

interface DeviceAddedProps {
  onCancel: () => void;
}

const DeviceAddedLoader = () => {
  const tw = useTailwind();
  const { colors } = useTheme();
  const rotation = useSharedValue(0);

  useEffect(() => {
    rotation.value = withRepeat(
      withTiming(360, {
        duration: 1000,
        easing: Easing.linear,
      }),
      -1,
    );

    return () => {
      cancelAnimation(rotation);
    };
  }, [rotation]);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${rotation.value}deg` }],
  }));

  return (
    <Animated.View
      testID="device-added-loader"
      style={[
        tw.style('rounded-full', {
          width: LOADER_SIZE,
          height: LOADER_SIZE,
          borderWidth: LOADER_BORDER_WIDTH,
          borderColor: colors.border.muted,
          borderTopColor: colors.primary.default,
        }),
        animatedStyle,
      ]}
    />
  );
};

const DeviceAdded = ({ onCancel }: DeviceAddedProps): React.ReactElement => {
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
        <DeviceAddedLoader />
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
          {strings('app_settings.add_device.waiting_for_extension_description')}
        </Text>
      </Box>
    </SafeAreaView>
  );
};

export default DeviceAdded;
