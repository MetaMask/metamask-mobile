import React from 'react';
import { Pressable, type Insets } from 'react-native';
import {
  FontWeight,
  Text,
  TextVariant,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { useTheme } from '../../../../../../util/theme';
import DottedUnderline from '../../../../DottedUnderline';

interface UnderlinedTextButtonProps {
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
 * Market title or an Outcome label that opens the Market's rules. The
 * underline hugs the text; the button is at least 44pt wide, so a short
 * word such as "Tie" still has a full-width tap target, and stays within
 * the available width.
 */
export const UnderlinedTextButton = ({
  children,
  onPress,
  variant = TextVariant.BodyMd,
  fontWeight,
  hitSlop,
  accessibilityHint,
  testID,
}: UnderlinedTextButtonProps): React.JSX.Element => {
  const tw = useTailwind();
  const { colors } = useTheme();

  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={children}
      accessibilityHint={accessibilityHint}
      hitSlop={hitSlop}
      onPress={onPress}
      style={({ pressed }) =>
        tw.style(
          'self-start items-start min-w-[44px] max-w-full',
          pressed ? 'opacity-70' : 'opacity-100',
        )
      }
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
