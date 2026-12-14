import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, AppStateStatus } from 'react-native';
import { useCameraPermission } from 'react-native-vision-camera';

interface UseQrScannerCameraPermissionOptions {
  isActive: boolean;
}

export function useQrScannerCameraPermission({
  isActive,
}: UseQrScannerCameraPermissionOptions) {
  const { hasPermission, requestPermission } = useCameraPermission();
  const [permissionCheckCompleted, setPermissionCheckCompleted] =
    useState(false);
  const appState = useRef<AppStateStatus>(AppState.currentState);

  const refreshCameraPermission = useCallback(
    async ({ force = false }: { force?: boolean } = {}) => {
      if (hasPermission) {
        return;
      }

      // Initial / focus-driven requests require an active scanner. AppState
      // resume after Settings uses force so a brief blur while backgrounded
      // cannot skip the re-check.
      if (!force && !isActive) {
        return;
      }

      try {
        await requestPermission();
      } catch {
        // Permission denied or request failed; completion is still set in finally.
      } finally {
        setPermissionCheckCompleted(true);
      }
    },
    [hasPermission, isActive, requestPermission],
  );

  useEffect(() => {
    if (hasPermission) {
      setPermissionCheckCompleted(true);
      return;
    }

    if (!permissionCheckCompleted) {
      refreshCameraPermission().catch(() => undefined);
    }
  }, [hasPermission, permissionCheckCompleted, refreshCameraPermission]);

  useEffect(() => {
    const subscription = AppState.addEventListener(
      'change',
      (nextAppState: AppStateStatus) => {
        const hasReturnedToForeground =
          (appState.current === 'inactive' ||
            appState.current === 'background') &&
          nextAppState === 'active';

        appState.current = nextAppState;

        // Re-check on resume even if the scanner briefly lost focus while the
        // user was in Settings.
        if (hasReturnedToForeground && !hasPermission) {
          refreshCameraPermission({ force: true }).catch(() => undefined);
        }
      },
    );

    return () => {
      subscription.remove();
    };
  }, [hasPermission, refreshCameraPermission]);

  return {
    hasPermission,
    permissionCheckCompleted,
    requestPermission: refreshCameraPermission,
  };
}
