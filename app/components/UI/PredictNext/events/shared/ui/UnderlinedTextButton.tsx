import React from 'react';
import { Pressable, type Insets } from 'react-native';
import {
  FontWeight,
  Text,
  TextVariant,
} from '@metamask/design-system-react-native';
import { useTheme } from '../../../../../../util/theme';
import DottedUnderline from '../../../../DottedUnderline';

export interface UnderlinedTextButtonProps {
  /** One line of text; also the button's accessibility label. */
  children: string;
  onPress: () => void;
  variant?: TextVariant;
  fontWeight?: FontWeight;
  hitSlop?: Insets;
  accessibilityHint?: string;
  testID?: string;
}

/**
 * One line of text with a dotted underline that is a button, such as a
 * Market title or an Outcome label that opens the Market's rules. Only the
 * text is pressable: it hugs its start and never grows past its container.
 */
export const UnderlinedTextButton = ({
  children,
  onPress,
  variant = TextVariant.BodyMd,
  fontWeight,
  hitSlop,
  accessibilityHint,
  testID,
}: UnderlinedTextButtonProps) => {
  const { colors } = useTheme();

  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={children}
      accessibilityHint={accessibilityHint}
      hitSlop={hitSlop}
      onPress={onPress}
      style={({ pressed }) => ({
        alignSelf: 'flex-start',
        maxWidth: '100%',
        opacity: pressed ? 0.7 : 1,
      })}
    >
      {/* The same dotted underline as Money's APY, so it renders on Android. */}
      <DottedUnderline color={colors.text.default}>
        <Text variant={variant} fontWeight={fontWeight} numberOfLines={1}>
          {children}
        </Text>
      </DottedUnderline>
    </Pressable>
  );
};
