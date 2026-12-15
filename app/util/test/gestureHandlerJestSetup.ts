import type { RectButtonProps } from 'react-native-gesture-handler';

// Map RNGH 3's v3 buttons to a React Native touchable so Jest press events
// exercise the same callbacks as native gesture finalization.
jest.mock('react-native-gesture-handler', () => {
  const React = jest.requireActual<typeof import('react')>('react');
  const { TouchableNativeFeedback, View } =
    jest.requireActual<typeof import('react-native')>('react-native');
  const actualGestureHandler = jest.requireActual<
    typeof import('react-native-gesture-handler')
  >('react-native-gesture-handler');

  const GestureButton = ({
    enabled,
    onPress,
    onLongPress,
    delayLongPress,
    children,
    testID,
    accessible,
    accessibilityLabel,
    accessibilityRole,
    accessibilityState,
  }: RectButtonProps) =>
    React.createElement(
      TouchableNativeFeedback,
      {
        disabled: enabled === false,
        onPress: () => onPress?.(true),
        onLongPress,
        delayLongPress,
        testID,
        accessible,
        accessibilityLabel,
        accessibilityRole,
        accessibilityState,
      },
      children ?? React.createElement(View),
    );

  return {
    ...actualGestureHandler,
    RawButton: GestureButton,
    BaseButton: GestureButton,
    RectButton: GestureButton,
    BorderlessButton: GestureButton,
    PureNativeButton: GestureButton,
  };
});
