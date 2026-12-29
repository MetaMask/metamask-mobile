import { useEffect, useRef } from 'react';
import {
  NavigationProp,
  ParamListBase,
  useNavigation,
} from '@react-navigation/native';
import { BackHandler } from 'react-native';
import {
  bindHardwareBackAfterEnter,
  type EnterTransitionNavigation,
} from '../../../util/navigation/bindHardwareBackAfterEnter';

interface AndroidBackHandlerProps {
  /**
   * react-navigation object used to switch between screens
   */
  navigation?: NavigationProp<ParamListBase>;
  /**
   * Custom callback to call on back press event
   */
  customBackPress: () => void;
}

function supportsEnterTransition(
  navigation: NavigationProp<ParamListBase> | undefined,
): navigation is NavigationProp<ParamListBase> & EnterTransitionNavigation {
  return (
    !!navigation &&
    typeof navigation.addListener === 'function' &&
    typeof navigation.isFocused === 'function'
  );
}

/**
 * Handles the Android hardware back button while this screen owns it.
 * The listener is added after the enter transition and removed on exit.
 */
const AndroidBackHandler = ({
  navigation: navigationProp,
  customBackPress,
}: AndroidBackHandlerProps) => {
  const screenNavigation = useNavigation<NavigationProp<ParamListBase>>();
  const navigation = navigationProp ?? screenNavigation;
  const customBackPressRef = useRef(customBackPress);
  customBackPressRef.current = customBackPress;

  useEffect(() => {
    let pressed = false;
    let resetPressedTimer: ReturnType<typeof setTimeout> | undefined;
    const enterNavigation = supportsEnterTransition(navigation)
      ? navigation
      : undefined;

    const handleBackPress = () => {
      if (!pressed) {
        pressed = true;
        if (customBackPressRef.current) {
          customBackPressRef.current();
        } else if (navigation && typeof navigation.goBack === 'function') {
          navigation.goBack();
        }
        resetPressedTimer = setTimeout(() => {
          pressed = false;
        }, 300);
      }
      return true;
    };

    const release = bindHardwareBackAfterEnter(enterNavigation, () =>
      BackHandler.addEventListener('hardwareBackPress', handleBackPress),
    );

    return () => {
      if (resetPressedTimer) {
        clearTimeout(resetPressedTimer);
      }
      release();
    };
  }, [navigation]);

  return null;
};

export default AndroidBackHandler;
