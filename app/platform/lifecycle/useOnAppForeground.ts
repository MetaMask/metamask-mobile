import { useEffect, useEffectEvent } from 'react';
import { subscribeAppResume } from './lifecycle';

/**
 * Runs `handler` when the app becomes active after being in background,
 * even if it passes through inactive first.
 */
export function useOnAppForeground(handler: () => void): void {
  const onResume = useEffectEvent(handler);

  useEffect(() => {
    const unsubscribe = subscribeAppResume(onResume);
    return unsubscribe;
  }, []);
}
