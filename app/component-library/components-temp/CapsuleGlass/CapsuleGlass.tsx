import React from 'react';
import { View } from 'react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { BlurView } from 'expo-blur';
import { GlassView } from 'expo-glass-effect';

import { useLiquidGlass } from '../../hooks/useLiquidGlass';
import { useTheme } from '../../../util/theme';
import { BLUR_INTENSITY } from '../../hooks/useBlurMaterial';

export interface CapsuleGlassProps {
  children?: React.ReactNode;
  /** Tailwind classes merged onto the capsule. */
  className?: string;
  /**
   * Tailwind classes merged onto the capsule.
   *
   * @deprecated Use `className` instead. Both are merged and `className` wins
   * on conflicts.
   */
  twClassName?: string;
  nonGlassClassName?: string;
  testID?: string;
}

const CAPSULE_CLASS = 'h-10 flex-row items-center overflow-hidden rounded-full';

/**
 * Stretches a medium `ButtonIcon` seated in a capsule over the capsule's
 * height, so its whole column responds.
 */
export const CAPSULE_ITEM_HIT_SLOP = { top: 4, bottom: 4 };

/**
 * A header capsule drawn as Liquid Glass where the OS can render it, as a
 * blurred system material on older iOS, and as a plain section-coloured
 * capsule everywhere else. Children must not paint their own background on
 * the glass path, or they cover the material.
 */
const CapsuleGlass = ({
  children,
  className = '',
  twClassName = '',
  nonGlassClassName = '',
  testID,
}: CapsuleGlassProps) => {
  const tw = useTailwind();
  const { shadows } = useTheme();
  const { isGlassEnabled, glassColorScheme, isBlurEnabled, blurTint } =
    useLiquidGlass();

  if (isGlassEnabled) {
    return (
      <View style={[tw.style('rounded-full'), shadows.size.md]}>
        <GlassView
          glassEffectStyle="regular"
          colorScheme={glassColorScheme}
          isInteractive
          // The native glass only takes the capsule's corners when clipped.
          style={tw.style(CAPSULE_CLASS, twClassName, className)}
          testID={testID}
        >
          {children}
        </GlassView>
      </View>
    );
  }

  if (isBlurEnabled) {
    return (
      <BlurView
        tint={blurTint}
        intensity={BLUR_INTENSITY}
        style={tw.style(
          CAPSULE_CLASS,
          'border border-muted',
          twClassName,
          className,
          nonGlassClassName,
        )}
        testID={testID}
      >
        {children}
      </BlurView>
    );
  }

  return (
    <View
      style={tw.style(
        CAPSULE_CLASS,
        'border border-muted bg-section',
        twClassName,
        className,
        nonGlassClassName,
      )}
      testID={testID}
    >
      {children}
    </View>
  );
};

export default CapsuleGlass;
