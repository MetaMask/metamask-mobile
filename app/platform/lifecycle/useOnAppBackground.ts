import { useEffect, useEffectEvent } from 'react';
import { subscribeAppBackground } from './lifecycle';

/**
 * Runs `handler` when the app enters background from active or inactive.
 */
export function useOnAppBackground(handler: () => void): void {
  const onBackground = useEffectEvent(handler);

  useEffect(() => {
    const unsubscribe = subscribeAppBackground(onBackground);
    return unsubscribe;
  }, []);
}
