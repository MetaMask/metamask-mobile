import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, AppStateStatus } from 'react-native';
import { useCameraPermission } from 'react-native-vision-camera';

interface UseQrScannerCameraPermissionOptions {
  isActive: boolean;
  /**
   * When true, re-check camera permission on AppState foreground even if the
   * scanner briefly lost focus (e.g. Settings). Opt-in for add-device / QR Sync
   * only — other scanner callers keep the default isActive-gated behavior.
   */
  recheckPermissionOnForeground?: boolean;
}

export function useQrScannerCameraPermission({
  isActive,
  recheckPermissionOnForeground = false,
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
    if (!recheckPermissionOnForeground && !isActive) {
      return undefined;
    }

    const subscription = AppState.addEventListener(
      'change',
      (nextAppState: AppStateStatus) => {
        const hasReturnedToForeground =
          (appState.current === 'inactive' ||
            appState.current === 'background') &&
          nextAppState === 'active';

        appState.current = nextAppState;

        if (hasReturnedToForeground && !hasPermission) {
          refreshCameraPermission({
            force: recheckPermissionOnForeground,
          }).catch(() => undefined);
        }
      },
    );

    return () => {
      subscription.remove();
    };
  }, [
    hasPermission,
    isActive,
    recheckPermissionOnForeground,
    refreshCameraPermission,
  ]);

  return {
    hasPermission,
    permissionCheckCompleted,
    requestPermission: refreshCameraPermission,
  };
}
