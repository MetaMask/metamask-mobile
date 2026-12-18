import type { ThemeColors } from '@metamask/design-tokens';
import React from 'react';
import { StyleSheet, ScrollView, View, ScrollViewProps } from 'react-native';
import {
  SafeAreaView,
  useSafeAreaInsets,
  type Edge,
} from 'react-native-safe-area-context';
import { useTheme } from '../../util/theme';

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    wrapper: {
      backgroundColor: colors.background.default,
      flex: 1,
    },
  });

interface ScreenViewProps extends ScrollViewProps {
  children: React.ReactNode;
  /**
   * Safe-area edges applied by the internal SafeAreaView wrapper.
   * Defaults to `['bottom', 'left', 'right']` for backwards compatibility.
   * The bottom edge is not applied to the wrapper: it is added to the
   * ScrollView's `contentContainerStyle` instead, so content scrolls behind
   * the home indicator with no empty band below it.
   * Pass `[]` when an ancestor SafeAreaView already handles the insets to
   * avoid double padding.
   */
  safeAreaEdges?: readonly Edge[];
}

const ScreenView: React.FC<ScreenViewProps> = ({
  safeAreaEdges = ['bottom', 'left', 'right'],
  contentContainerStyle,
  ...props
}) => {
  const { colors } = useTheme();
  const styles = createStyles(colors);
  const { bottom: bottomInset } = useSafeAreaInsets();

  const wrapperEdges = safeAreaEdges.filter((edge) => edge !== 'bottom');
  const flattenedCallerStyle = StyleSheet.flatten(contentContainerStyle);
  const callerPaddingBottom =
    typeof flattenedCallerStyle?.paddingBottom === 'number'
      ? flattenedCallerStyle.paddingBottom
      : 0;
  const contentStyle = safeAreaEdges.includes('bottom')
    ? [
        contentContainerStyle,
        { paddingBottom: callerPaddingBottom + bottomInset },
      ]
    : contentContainerStyle;

  if (wrapperEdges.length === 0) {
    return (
      <View style={styles.wrapper}>
        <ScrollView {...props} contentContainerStyle={contentStyle} />
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.wrapper} edges={wrapperEdges}>
      <ScrollView {...props} contentContainerStyle={contentStyle} />
    </SafeAreaView>
  );
};

export default ScreenView;
