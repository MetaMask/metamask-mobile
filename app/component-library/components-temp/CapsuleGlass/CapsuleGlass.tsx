import React from 'react';
import { View, type ColorValue } from 'react-native';
import { IconColor, TextColor } from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { BlurView } from 'expo-blur';
import { GlassView } from 'expo-glass-effect';

import { useLiquidGlass } from '../../hooks/useLiquidGlass';
import { useTheme } from '../../../util/theme';
import { colorWithOpacity } from '../../../util/colors/colorWithOpacity';
import { BLUR_INTENSITY } from '../../hooks/useBlurMaterial';

export interface CapsuleGlassProps {
  children?: React.ReactNode;
  /** Tailwind classes merged onto the capsule. */
  className?: string;
  nonGlassClassName?: string;
  /**
   * Applies an inverted neutral frosted Liquid Glass treatment
   * (`colors.icon.default` at `CAPSULE_GLASS_SELECTED_TINT_OPACITY`) when
   * active/selected, or a borderless inverted neutral fill on non-glass
   * fallbacks.
   */
  isSelected?: boolean;
  /** Optional tint color override; defaults to the inverted neutral tint when `isSelected` is true. */
  tintColor?: ColorValue;
  testID?: string;
}

const CAPSULE_CLASS = 'h-10 flex-row items-center overflow-hidden rounded-full';

/**
 * Translucent neutral tint opacity applied to `colors.icon.default` on native
 * Liquid Glass for selected pills — high enough for strong inverse text/icon
 * contrast over dark/colorful content while retaining frosted glass depth.
 */
export const CAPSULE_GLASS_SELECTED_TINT_OPACITY = 0.85;

/**
 * Stretches a medium `ButtonIcon` seated in a capsule over the capsule's
 * height, so its whole column responds.
 */
export const CAPSULE_ITEM_HIT_SLOP = { top: 4, bottom: 4 };

/**
 * Foreground text color token for content inside a `CapsuleGlass`.
 * Active/selected pills use `InfoInverse` (`#0d0d0f` dark / `#ffffff` light)
 * for high contrast on the inverted `colors.icon.default` surface.
 */
export const getCapsuleGlassTextColor = (isSelected: boolean): TextColor =>
  isSelected ? TextColor.InfoInverse : TextColor.TextDefault;

/**
 * Foreground icon color token for content inside a `CapsuleGlass`.
 * Active/selected pills use `IconInverse` (`#0d0d0f` dark / `#ffffff` light)
 * for high contrast on the inverted `colors.icon.default` surface.
 */
export const getCapsuleGlassIconColor = (isSelected: boolean): IconColor =>
  isSelected ? IconColor.IconInverse : IconColor.IconDefault;

/**
 * A header capsule or standalone pill drawn as Liquid Glass where the OS can
 * render it, as a blurred system material on older iOS, and as a plain
 * section-coloured capsule everywhere else. Children must not paint their own
 * background on the glass path, or they cover the material.
 */
const CapsuleGlass = ({
  children,
  className = '',
  nonGlassClassName = '',
  isSelected = false,
  tintColor,
  testID,
}: CapsuleGlassProps): React.JSX.Element => {
  const tw = useTailwind();
  const { colors, shadows } = useTheme();
  const { isGlassEnabled, glassColorScheme, isBlurEnabled, blurTint } =
    useLiquidGlass();

  const resolvedGlassTintColor =
    tintColor ??
    (isSelected
      ? colorWithOpacity(
          colors.icon.default,
          CAPSULE_GLASS_SELECTED_TINT_OPACITY,
        )
      : undefined);

  if (isGlassEnabled) {
    return (
      <View style={[tw.style('rounded-full'), shadows.size.md]}>
        <GlassView
          glassEffectStyle="regular"
          colorScheme={glassColorScheme}
          isInteractive
          {...(resolvedGlassTintColor !== undefined
            ? { tintColor: resolvedGlassTintColor }
            : undefined)}
          // The native glass only takes the capsule's corners when clipped.
          style={tw.style(CAPSULE_CLASS, className)}
          testID={testID}
        >
          {children}
        </GlassView>
      </View>
    );
  }

  const resolvedFallbackFillColor =
    tintColor ?? (isSelected ? colors.icon.default : undefined);

  if (resolvedFallbackFillColor !== undefined) {
    return (
      <View
        style={[
          tw.style(CAPSULE_CLASS, className, nonGlassClassName),
          { backgroundColor: resolvedFallbackFillColor },
        ]}
        testID={testID}
      >
        {children}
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
