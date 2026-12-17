import React from 'react';
import {
  View,
  type LayoutChangeEvent,
  type StyleProp,
  type ViewProps,
  type ViewStyle,
} from 'react-native';
import { BlurView } from 'expo-blur';
import { useTailwind } from '@metamask/design-system-twrnc-preset';

import type { UseBlurMaterialResult } from '../../../hooks/useBlurMaterial';
import { useTheme } from '../../../../util/theme';
import { TAB_BAR_FLOATING_BLUR_INTENSITY } from './TabBarFloating.constants';

export interface TabBarFloatingSurfaceProps
  extends Pick<UseBlurMaterialResult, 'isBlurAvailable' | 'colorScheme'> {
  children?: React.ReactNode;
  className?: string;
  style?: StyleProp<ViewStyle>;
  pointerEvents?: ViewProps['pointerEvents'];
  testID?: string;
  onLayout?: (event: LayoutChangeEvent) => void;
}

/**
 * A surface of the floating tab bar, drawn as a system chrome material where
 * the platform supports it and as an opaque fill everywhere else.
 *
 * Children must not paint their own background on the blur path, or they cover
 * the material.
 */
const TabBarFloatingSurface = ({
  children,
  className = '',
  style,
  isBlurAvailable,
  colorScheme,
  pointerEvents,
  testID,
  onLayout,
}: TabBarFloatingSurfaceProps) => {
  const tw = useTailwind();
  const { shadows } = useTheme();
  const sharedProps = { pointerEvents, testID, onLayout };
  const resolvedClassNameStyle = tw.style(className);
  const outerFlexStyle: ViewStyle | undefined =
    typeof resolvedClassNameStyle.flex === 'number'
      ? { flex: resolvedClassNameStyle.flex }
      : undefined;

  if (isBlurAvailable) {
    return (
      <View
        style={[
          tw.style('rounded-full'),
          shadows.size.md,
          outerFlexStyle,
          style,
        ]}
        {...sharedProps}
      >
        <BlurView
          // The chrome family is what UIKit puts behind its own bars, so it reads
          // as bar material rather than as a panel dropped on top of one.
          tint={
            colorScheme === 'dark'
              ? 'systemChromeMaterialDark'
              : 'systemChromeMaterialLight'
          }
          intensity={TAB_BAR_FLOATING_BLUR_INTENSITY}
          // The blur is a native layer, so it only takes the capsule's corners
          // when the view clips to them.
          style={[
            tw.style(
              'size-full overflow-hidden rounded-full border border-muted',
            ),
            resolvedClassNameStyle,
          ]}
        >
          {children}
        </BlurView>
      </View>
    );
  }

  return (
    <View
      style={[
        tw.style(`${className} rounded-full border border-muted bg-section`),
        shadows.size.md,
        style,
      ]}
      {...sharedProps}
    >
      {children}
    </View>
  );
};

export default TabBarFloatingSurface;
