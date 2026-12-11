import { useCallback, useEffect, useRef } from 'react';
import { type ParamListBase, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { AppNavigationProp } from '../../../../../core/NavigationService/types';
import { trimMainStackToHome } from './trimMainStackToHome';

/** Time to wait for a screen that did not close, before its slide returns. */
const RESTORE_ANIMATION_DELAY_MS = 1000;

/**
 * Leaves Pro Hub for a screen in the main stack, such as Swaps.
 *
 * Pro Hub closes with a slide that shows Home, and then the new screen slides
 * in over Home. That is two slides in a row. This hook closes Pro Hub without
 * a slide, so the new screen is the only one that moves.
 *
 * The screen gets `animation: 'none'` first. The native screen needs one frame
 * to receive it before the screen closes, so the navigation runs in the next
 * frame. Call this from a Pro Hub detail screen only.
 *
 * @returns A function that takes the action that opens the new screen.
 */
export const useLeaveProHub = () => {
  const navigation = useNavigation<AppNavigationProp>();
  const stackNavigation =
    useNavigation<NativeStackNavigationProp<ParamListBase>>();
  const frameRef = useRef<number | undefined>(undefined);
  const restoreTimeoutRef = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );

  useEffect(
    () => () => {
      if (frameRef.current !== undefined) {
        cancelAnimationFrame(frameRef.current);
      }
      if (restoreTimeoutRef.current !== undefined) {
        clearTimeout(restoreTimeoutRef.current);
      }
    },
    [],
  );

  return useCallback(
    (openScreen: () => void) => {
      stackNavigation.setOptions({ animation: 'none' });

      if (frameRef.current !== undefined) {
        cancelAnimationFrame(frameRef.current);
      }
      frameRef.current = requestAnimationFrame(() => {
        frameRef.current = undefined;
        trimMainStackToHome(navigation);
        openScreen();
      });

      // If the new screen did not open, this screen stays. Give its slide back.
      if (restoreTimeoutRef.current !== undefined) {
        clearTimeout(restoreTimeoutRef.current);
      }
      restoreTimeoutRef.current = setTimeout(() => {
        if (stackNavigation.isFocused()) {
          stackNavigation.setOptions({ animation: undefined });
        }
      }, RESTORE_ANIMATION_DELAY_MS);
    },
    [navigation, stackNavigation],
  );
};
