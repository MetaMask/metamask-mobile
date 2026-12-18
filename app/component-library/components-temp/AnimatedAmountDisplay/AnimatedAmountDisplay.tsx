import React, { memo, useMemo } from 'react';
import {
  Animated as RNAnimated,
  Platform,
  Pressable,
  StyleSheet,
  View,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import {
  FontFamily,
  FontWeight,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { useReducedMotion as useNativeReducedMotion } from 'react-native-reanimated';

import AnimatedNumericText from '../AnimatedNumericText/AnimatedNumericText';
import { useTheme } from '../../../util/theme';
import { useBlinkingCursor } from './useBlinkingCursor';

const useReducedMotion = useNativeReducedMotion ?? (() => false);

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    flexDirection: 'row',
  },
  cursor: {
    width: 1,
  },
});

/** Configuration for the cosmetic cursor rendered beside an amount. */
export interface AnimatedAmountCursorProps {
  animated?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/**
 * Props for a formatted amount row with optional affixes, cursor, loading
 * content, press handling, and numeric glyph animation.
 */
export interface AnimatedAmountDisplayProps {
  /** Whether the amount row itself should be an accessibility element. */
  amountAccessible?: boolean;
  /** Whether the non-pressable display container should be accessible. */
  accessible?: boolean;
  accessibilityLabel?: string;
  /** Layout styles applied only to the animated numeric row. */
  amountContainerStyle?: StyleProp<ViewStyle>;
  amountTestID?: string;
  animated?: boolean;
  color?: TextColor;
  containerStyle?: StyleProp<ViewStyle>;
  cursor?: boolean | AnimatedAmountCursorProps;
  /** Use native text autosizing for legacy high-precision displays. */
  fitToWidth?: boolean;
  fontFamily?: FontFamily;
  fontWeight?: FontWeight;
  loading?: boolean;
  loadingContent?: React.ReactNode;
  minimumFontScale?: number;
  onPress?: () => void;
  prefix?: React.ReactNode;
  /** Typography styles applied to the amount and string affixes. */
  style?: StyleProp<TextStyle>;
  suffix?: React.ReactNode;
  suffixColor?: TextColor;
  suffixStyle?: StyleProp<TextStyle>;
  testID?: string;
  variant?: TextVariant;
  value: string;
}

const AnimatedAmountDisplay = ({
  amountAccessible = false,
  accessible: accessibleProp,
  accessibilityLabel,
  animated = true,
  amountContainerStyle,
  amountTestID,
  color = TextColor.TextDefault,
  containerStyle,
  cursor = false,
  fitToWidth = false,
  fontFamily,
  fontWeight,
  loading = false,
  loadingContent,
  minimumFontScale = 0.4,
  onPress,
  prefix,
  style,
  suffix,
  suffixColor,
  suffixStyle,
  testID,
  variant = TextVariant.DisplayLg,
  value,
}: AnimatedAmountDisplayProps) => {
  const { colors } = useTheme();
  // Some existing Jest suites provide partial Reanimated mocks.
  const reduceMotion = useReducedMotion();
  const displayAccessibilityLabel =
    accessibilityLabel ??
    `${typeof prefix === 'string' ? prefix : ''}${value}${
      typeof suffix === 'string' ? suffix : ''
    }`;
  const contentAccessible = accessibleProp ?? !onPress;
  const cursorConfig = typeof cursor === 'object' ? cursor : undefined;
  const showCursor = Boolean(cursor);
  const cursorAnimated =
    showCursor && cursorConfig?.animated !== false && !reduceMotion;
  const cursorOpacity = useBlinkingCursor(cursorAnimated);
  const fontSize = StyleSheet.flatten(style)?.fontSize;

  const defaultCursorStyle = useMemo<ViewStyle>(() => {
    if (typeof fontSize === 'number') {
      return {
        ...styles.cursor,
        backgroundColor: colors.text.muted,
        height: Math.round(fontSize * 0.95),
        transform: [
          {
            translateY: Math.round(
              fontSize * (Platform.OS === 'android' ? 0.02 : -0.04),
            ),
          },
        ],
      };
    }

    return {
      ...styles.cursor,
      backgroundColor: colors.text.muted,
      height: 40,
    };
  }, [colors.text.muted, fontSize]);
  const cursorOpacityStyle = useMemo(
    () => ({ opacity: cursorAnimated ? cursorOpacity : 1 }),
    [cursorAnimated, cursorOpacity],
  );
  const renderAffix = (
    affix: React.ReactNode,
    affixStyle?: StyleProp<TextStyle>,
    affixColor?: TextColor,
  ) => {
    if (typeof affix === 'string') {
      return (
        <Text
          color={affixColor ?? color}
          fontFamily={fontFamily}
          fontWeight={fontWeight}
          style={[style, affixStyle]}
          variant={variant}
        >
          {affix}
        </Text>
      );
    }

    return affix;
  };

  const amount = fitToWidth ? (
    <Text
      accessible={false}
      adjustsFontSizeToFit
      color={color}
      fontFamily={fontFamily}
      fontWeight={fontWeight}
      minimumFontScale={minimumFontScale}
      numberOfLines={1}
      style={style}
      testID={amountTestID}
      variant={variant}
    >
      {value}
    </Text>
  ) : (
    <AnimatedNumericText
      accessible={amountAccessible}
      animated={animated}
      color={color}
      containerStyle={amountContainerStyle}
      fontFamily={fontFamily}
      fontWeight={fontWeight}
      style={style}
      testID={amountTestID}
      value={value}
      variant={variant}
    />
  );

  const content = (
    <View
      accessible={!onPress && contentAccessible}
      accessibilityLabel={
        !onPress && contentAccessible ? displayAccessibilityLabel : undefined
      }
      accessibilityRole={!onPress && contentAccessible ? 'text' : undefined}
      style={[styles.container, containerStyle]}
      testID={onPress ? undefined : testID}
    >
      {loading ? (
        loadingContent
      ) : (
        <>
          {renderAffix(prefix)}
          {amount}
          {showCursor ? (
            <RNAnimated.View
              style={[
                defaultCursorStyle,
                cursorConfig?.style,
                cursorOpacityStyle,
              ]}
              testID={cursorConfig?.testID}
            />
          ) : null}
          {renderAffix(suffix, suffixStyle, suffixColor)}
        </>
      )}
    </View>
  );

  if (!onPress) {
    return content;
  }

  return (
    <Pressable
      accessibilityLabel={displayAccessibilityLabel}
      accessibilityRole="button"
      onPress={onPress}
      style={containerStyle}
      testID={testID}
    >
      {content}
    </Pressable>
  );
};

AnimatedAmountDisplay.displayName = 'AnimatedAmountDisplay';

export default memo(AnimatedAmountDisplay);
