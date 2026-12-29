import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigation } from '@react-navigation/native';
import type { BottomSheetRef } from '@metamask/design-system-react-native';
import type { AppNavigationProp } from '../../../../../core/NavigationService/types';

/**
 * Route-mode lifecycle of the modify sheet.
 *
 * The sheet can be the first screen of the Perps modal stack (opened from
 * outside Perps). Going back from there pops the whole stack, and removing it
 * from beneath the confirmation an action opens drops that confirmation's
 * transaction. So it stays beneath the next screen: hidden once covered, and
 * leaving when that screen closes and it is shown again.
 *
 * - `idle`: waiting for an action.
 * - `preparing`: an action is preparing its next screen.
 * - `preparingDismissed`: dismissed while preparing; leaves if it fails.
 * - `covered`: the next screen is on top.
 * - `left`: went back. Final.
 */
export type ModifyRouteStatus =
  | 'idle'
  | 'preparing'
  | 'preparingDismissed'
  | 'covered'
  | 'left';

export type ModifyRouteEvent =
  | { type: 'actionStarted' }
  | { type: 'dismissed' }
  | { type: 'orderSettled'; opened: boolean }
  | { type: 'blurred' }
  | { type: 'focused' };

export function getNextModifyRouteStatus(
  status: ModifyRouteStatus,
  event: ModifyRouteEvent,
): ModifyRouteStatus {
  switch (event.type) {
    case 'actionStarted':
      return status === 'idle' ? 'preparing' : status;
    case 'dismissed':
      // Hiding the covered sheet also reports a close; leaving waits for focus.
      if (status === 'idle') return 'left';
      if (status === 'preparing') return 'preparingDismissed';
      return status;
    case 'orderSettled':
      // On success the next screen's blur takes over.
      if (event.opened) return status;
      if (status === 'preparing') return 'idle';
      if (status === 'preparingDismissed') return 'left';
      return status;
    case 'blurred':
      return status === 'preparing' || status === 'preparingDismissed'
        ? 'covered'
        : status;
    case 'focused':
      return status === 'covered' ? 'left' : status;
    default:
      return status;
  }
}

interface UsePerpsModifyRouteLifecycleParams {
  /** False when the sheet is embedded in another screen. */
  enabled: boolean;
  sheetRef: React.RefObject<BottomSheetRef | null>;
}

interface UsePerpsModifyRouteLifecycleResult {
  status: ModifyRouteStatus;
  isPreparing: boolean;
  /** Returns false while an earlier action is still in flight. */
  startAction: () => boolean;
  dismiss: () => void;
  /** Whether the action's order screen opened. */
  settleOrder: (opened: boolean) => void;
}

export function usePerpsModifyRouteLifecycle({
  enabled,
  sheetRef,
}: UsePerpsModifyRouteLifecycleParams): UsePerpsModifyRouteLifecycleResult {
  const navigation = useNavigation<AppNavigationProp>();
  // Navigation listeners and sheet callbacks need the latest status synchronously.
  const statusRef = useRef<ModifyRouteStatus>('idle');
  const [status, setStatus] = useState<ModifyRouteStatus>('idle');

  const dispatch = useCallback(
    (event: ModifyRouteEvent) => {
      const previous = statusRef.current;
      const next = getNextModifyRouteStatus(previous, event);
      if (next === previous) return;
      statusRef.current = next;
      setStatus(next);
      // A sheet dismissed while preparing has already hidden itself.
      if (next === 'covered' && previous === 'preparing') {
        sheetRef.current?.onCloseBottomSheet();
      }
      if (next === 'left') {
        navigation.goBack();
      }
    },
    [navigation, sheetRef],
  );

  useEffect(() => {
    if (!enabled) return undefined;
    const unsubscribeBlur = navigation.addListener('blur', () =>
      dispatch({ type: 'blurred' }),
    );
    const unsubscribeFocus = navigation.addListener('focus', () =>
      dispatch({ type: 'focused' }),
    );
    return (): void => {
      unsubscribeBlur();
      unsubscribeFocus();
    };
  }, [enabled, navigation, dispatch]);

  const startAction = useCallback((): boolean => {
    if (!enabled) return true;
    if (statusRef.current !== 'idle') return false;
    dispatch({ type: 'actionStarted' });
    return true;
  }, [enabled, dispatch]);

  const dismiss = useCallback(
    () => dispatch({ type: 'dismissed' }),
    [dispatch],
  );

  const settleOrder = useCallback(
    (opened: boolean) => dispatch({ type: 'orderSettled', opened }),
    [dispatch],
  );

  return {
    status,
    isPreparing: status === 'preparing',
    startAction,
    dismiss,
    settleOrder,
  };
}
