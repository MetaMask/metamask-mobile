import { useContext, useEffect, useState } from 'react';
import { NavigationContext } from '@react-navigation/native';

/**
 * Returns whether the enclosing React Navigation screen is currently focused.
 *
 * Unlike `@react-navigation/native`'s `useIsFocused`, this hook is safe to call
 * outside a navigator (e.g. standalone modals or unit tests without a
 * `NavigationContainer`), where it defaults to `true`.
 *
 * @returns `true` when the screen is focused or no navigator context is present.
 */
export function useIsScreenFocused(): boolean {
  const navigation = useContext(NavigationContext);
  const [isFocused, setIsFocused] = useState<boolean>(() =>
    navigation ? navigation.isFocused() : true,
  );

  useEffect(() => {
    if (!navigation) {
      setIsFocused(true);
      return undefined;
    }

    setIsFocused(navigation.isFocused());

    const unsubscribeFocus = navigation.addListener('focus', () => {
      setIsFocused(true);
    });
    const unsubscribeBlur = navigation.addListener('blur', () => {
      setIsFocused(false);
    });

    return () => {
      unsubscribeFocus();
      unsubscribeBlur();
    };
  }, [navigation]);

  return isFocused;
}
