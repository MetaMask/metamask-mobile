import { useCallback, useMemo, useRef } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { completeMoneyHomeNavigationTrace } from '../navigation/moneyHomeNavigationTrace';

/**
 * Completes the entry-anchored Money Home span on the first layout, and on
 * later focuses of an already laid-out screen.
 */
export function useMoneyHomeNavigationTrace(isFunded: boolean): {
  onLayout: () => void;
} {
  const hasLaidOutRef = useRef(false);
  const isFundedRef = useRef(isFunded);
  isFundedRef.current = isFunded;

  const finish = useCallback((alreadyMounted: boolean): void => {
    completeMoneyHomeNavigationTrace({
      already_mounted: alreadyMounted,
      content_state: isFundedRef.current ? 'filled' : 'empty',
    });
  }, []);

  useFocusEffect(
    useCallback(() => {
      if (hasLaidOutRef.current) {
        finish(true);
      }
    }, [finish]),
  );

  return useMemo(
    () => ({
      onLayout: () => {
        if (hasLaidOutRef.current) {
          return;
        }
        hasLaidOutRef.current = true;
        finish(false);
      },
    }),
    [finish],
  );
}
