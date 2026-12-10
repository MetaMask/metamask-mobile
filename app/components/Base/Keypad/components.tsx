import React from 'react';
import { Platform, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import {
  Box,
  BoxFlexDirection,
  Icon,
  IconName,
  IconSize,
  Text,
  TextVariant,
  BoxJustifyContent,
} from '@metamask/design-system-react-native';
import { RectButton } from 'react-native-gesture-handler';
import { useTheme } from '../../../util/theme';
import { Colors } from '../../../util/theme/models';

// TODO: @MetaMask/design-system-engineers
// Use the concrete Box component props here instead of BoxProps.
// In MetaMask Mobile, extending BoxProps in forwarding wrappers can fail TS checks
// because consumer code may resolve older @types/react-native callback types while
// MMDS Box resolves React Native bundled types. Deriving props from the component
// keeps wrapper props aligned with the actual JSX contract until the library-level
// typing story is unified.
// https://github.com/MetaMask/metamask-design-system/issues/1115
type BoxComponentProps = React.ComponentProps<typeof Box>;

const createStyles = (colors: Colors) =>
  StyleSheet.create({
    keypadButton: {
      backgroundColor: colors.background.muted,
      borderRadius: 12,
      paddingHorizontal: 16,
      height: 48,
      justifyContent: 'center',
      alignItems: 'center',
    },
    keypadDeleteButton: {
      borderRadius: 12,
      paddingHorizontal: 16,
      height: 48,
      justifyContent: 'center',
      alignItems: 'center',
    },
    keypadButtonContent: {
      alignSelf: 'stretch',
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
    },
  });

interface KeypadContainerProps extends BoxComponentProps {
  children?: React.ReactNode;
}

const KeypadContainer: React.FC<KeypadContainerProps> = (props) => (
  <Box gap={3} {...props} />
);

interface KeypadRowProps extends BoxComponentProps {
  children?: React.ReactNode;
}

const KeypadRow: React.FC<KeypadRowProps> = (props) => (
  <Box
    flexDirection={BoxFlexDirection.Row}
    justifyContent={BoxJustifyContent.Between}
    gap={3}
    {...props}
  />
);

interface KeypadButtonProps {
  style?: StyleProp<ViewStyle>;
  children?: React.ReactNode;
  onPress?: () => void;
  isDisabled?: boolean;
  boxWrapperProps?: BoxComponentProps;
  testID?: string;
}

const KeypadButton: React.FC<KeypadButtonProps> = ({
  style,
  children,
  isDisabled,
  boxWrapperProps,
  onPress,
  testID,
}) => {
  const { colors } = useTheme();
  const styles = createStyles(colors);
  const isIOS = Platform.OS === 'ios';
  const label = (
    <Text
      className="text-center font-medium"
      variant={TextVariant.DisplayMd}
      accessibilityRole="none"
    >
      {children}
    </Text>
  );

  return (
    // Required wrapper to ensure the KeypadButton takes up space available in KeypadRow
    <Box className="flex-1" {...boxWrapperProps}>
      <RectButton
        style={[styles.keypadButton, style]}
        enabled={!isDisabled}
        exclusive={false}
        shouldActivateOnStart
        disallowInterruption
        testID={isIOS ? undefined : testID}
        accessibilityRole={isIOS ? undefined : 'button'}
        accessible={!isIOS}
        onPress={() => onPress?.()}
      >
        {/* The native gesture button does not expose its testID on iOS. */}
        {isIOS ? (
          <View
            style={styles.keypadButtonContent}
            testID={testID}
            accessible
            accessibilityRole="button"
            accessibilityState={{ disabled: isDisabled }}
            onAccessibilityTap={isDisabled ? undefined : onPress}
          >
            {label}
          </View>
        ) : (
          label
        )}
      </RectButton>
    </Box>
  );
};

interface KeypadDeleteButtonProps {
  style?: StyleProp<ViewStyle>;
  onPress?: () => void;
  onLongPress?: () => void;
  delayLongPress?: number;
  testID?: string;
  boxWrapperProps?: BoxComponentProps;
}

const KeypadDeleteButton: React.FC<KeypadDeleteButtonProps> = ({
  style,
  boxWrapperProps,
  onPress,
  testID,
  ...props
}) => {
  const { colors } = useTheme();
  const styles = createStyles(colors);
  const isIOS = Platform.OS === 'ios';
  const icon = <Icon name={IconName.Backspace} size={IconSize.Xl} />;

  return (
    // Required wrapper to ensure the KeypadButton takes up space available in KeypadRow
    <Box className="flex-1" {...boxWrapperProps}>
      <RectButton
        style={[styles.keypadDeleteButton, style]}
        exclusive={false}
        shouldActivateOnStart
        disallowInterruption
        testID={isIOS ? undefined : testID}
        accessibilityRole={isIOS ? undefined : 'button'}
        accessible={!isIOS}
        onPress={() => onPress?.()}
        {...props}
      >
        {isIOS ? (
          <View
            style={styles.keypadButtonContent}
            testID={testID}
            accessible
            accessibilityRole="button"
            onAccessibilityTap={onPress}
          >
            {icon}
          </View>
        ) : (
          icon
        )}
      </RectButton>
    </Box>
  );
};

type KeypadType = React.FC<KeypadContainerProps> & {
  Row: React.FC<KeypadRowProps>;
  Button: React.FC<KeypadButtonProps>;
  DeleteButton: React.FC<KeypadDeleteButtonProps>;
};

const Keypad = KeypadContainer as KeypadType;
Keypad.Row = KeypadRow;
Keypad.Button = KeypadButton;
Keypad.DeleteButton = KeypadDeleteButton;

export default Keypad;
export type {
  KeypadContainerProps,
  KeypadButtonProps,
  KeypadDeleteButtonProps,
};
