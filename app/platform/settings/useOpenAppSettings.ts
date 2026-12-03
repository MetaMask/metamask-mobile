import { useCallback } from 'react';
import { openAppSettings } from './openAppSettings';

/**
 * Returns a stable callback that requests opening this app's settings.
 * The callback resolves to `true` on launch success or `false` on failure.
 */
export function useOpenAppSettings(): () => Promise<boolean> {
  return useCallback(async () => {
    try {
      await openAppSettings();
      return true;
    } catch {
      return false;
    }
  }, []);
}
