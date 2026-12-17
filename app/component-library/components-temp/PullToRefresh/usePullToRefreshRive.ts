import {
  type ComponentProps,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import {
  RiveView,
  useRive,
  useRiveFile,
  useViewModelInstance,
  type RiveError,
  type ViewModelBooleanProperty,
  type ViewModelNumberProperty,
} from '@rive-app/react-native';
import { type SharedValue, useSharedValue } from 'react-native-reanimated';
import {
  RIVE_ARTBOARD_NAME,
  RIVE_IS_PULLING_PATH,
  RIVE_IS_REFRESHING_PATH,
  RIVE_PULL_PROGRESS_PATH,
  clamp,
} from './pullToRefreshConstants';
import type { PullToRefreshRiveSource } from './PullToRefresh.types';

export interface UsePullToRefreshRiveOptions {
  enabled: boolean;
  pullDistance: SharedValue<number>;
  riveSource?: PullToRefreshRiveSource;
  onError?: (error: Error, context: string) => void;
}

type RiveHookResult = ReturnType<typeof useRive>;
type RiveFileHookResult = ReturnType<typeof useRiveFile>;
type RiveViewProps = ComponentProps<typeof RiveView>;

const isMissingRiveFileError = (error: Error | null | undefined): boolean =>
  error?.message === 'No Rive file input provided.';

export interface UsePullToRefreshRiveResult {
  canRenderRive: boolean;
  bindingReady: boolean;
  hasRiveError: boolean;
  instance: RiveViewProps['dataBind'] | null;
  riveFile: RiveFileHookResult['riveFile'];
  riveReadyShared: SharedValue<boolean>;
  riveViewRef: RiveHookResult['riveViewRef'];
  setHybridRef: RiveHookResult['setHybridRef'];
  handleRiveError: (riveError: RiveError) => void;
  writeRivePulling: (value: boolean) => void;
  writeRiveProgress: (value: number) => void;
  writeRiveRefreshing: (value: boolean) => void;
}

export const usePullToRefreshRive = ({
  enabled,
  pullDistance,
  riveSource,
  onError,
}: UsePullToRefreshRiveOptions): UsePullToRefreshRiveResult => {
  const pullDistanceShared = pullDistance;
  const [hasRiveError, setHasRiveError] = useState(false);
  const [bindingReady, setBindingReady] = useState(false);
  // The file and view-model instance load unconditionally so toggling `enabled`
  // (blur/focus, inactive pager tab) never has to await an async re-parse. Only
  // the RiveView below is gated, which is what actually runs the runtime and
  // autoplays; gating the input instead made focus restarts land ~1s late and
  // showed up as a visible jump as the indicator subtree appeared.
  const { riveFile, error: riveFileError } = useRiveFile(riveSource);
  const { instance, error: instanceError } = useViewModelInstance(riveFile, {
    artboardName: RIVE_ARTBOARD_NAME,
    async: true,
  });
  const { riveViewRef, setHybridRef } = useRive();

  const riveReadyShared = useSharedValue(false);
  const isPullingPropertyRef = useRef<ViewModelBooleanProperty | null>(null);
  const isRefreshingPropertyRef = useRef<ViewModelBooleanProperty | null>(null);
  const pullProgressPropertyRef = useRef<ViewModelNumberProperty | null>(null);
  const lastProgressRef = useRef<number | null>(null);

  const handleRiveError = useCallback(
    (riveError: RiveError) => {
      onError?.(
        new Error(riveError.message),
        `PullToRefresh: Rive error (${riveError.type})`,
      );
      pullDistanceShared.value = 0;
      riveReadyShared.value = false;
      setBindingReady(false);
      setHasRiveError(true);
    },
    [onError, pullDistanceShared, riveReadyShared],
  );

  useEffect(() => {
    // The file loads regardless of `enabled` so a later activation never waits
    // on a fresh parse. A genuine load failure is therefore reported even while
    // the indicator is inactive.
    if (riveFileError && !isMissingRiveFileError(riveFileError)) {
      onError?.(riveFileError, 'PullToRefresh: Rive file failed to load');
      pullDistanceShared.value = 0;
      riveReadyShared.value = false;
      setBindingReady(false);
      setHasRiveError(true);
    }

    // `useViewModelInstance` reports "No Rive file input provided" while the
    // asynchronous file load is still pending. That is not a runtime failure
    // and must not permanently force the native refresh-control fallback.
    if (riveFile && instanceError && !isMissingRiveFileError(instanceError)) {
      onError?.(instanceError, 'PullToRefresh: Rive View Model failed to load');
      pullDistanceShared.value = 0;
      riveReadyShared.value = false;
      setBindingReady(false);
      setHasRiveError(true);
    }
  }, [
    instanceError,
    onError,
    pullDistanceShared,
    riveFile,
    riveFileError,
    riveReadyShared,
    enabled,
  ]);

  useEffect(() => {
    if (!enabled) {
      pullDistanceShared.value = 0;
      riveReadyShared.value = false;
      setBindingReady(false);
      setHasRiveError(false);
    }
  }, [enabled, pullDistanceShared, riveReadyShared]);

  const canRenderRive =
    enabled &&
    !hasRiveError &&
    (!riveFileError || isMissingRiveFileError(riveFileError)) &&
    (!riveFile || !instanceError || isMissingRiveFileError(instanceError)) &&
    Boolean(riveFile && instance);

  useEffect(() => {
    lastProgressRef.current = null;
    isPullingPropertyRef.current = null;
    isRefreshingPropertyRef.current = null;
    pullProgressPropertyRef.current = null;
    riveReadyShared.value = false;
    setBindingReady(false);

    if (!enabled || !instance || !riveViewRef) {
      return undefined;
    }

    try {
      const isPullingProperty = instance.booleanProperty(RIVE_IS_PULLING_PATH);
      const isRefreshingProperty = instance.booleanProperty(
        RIVE_IS_REFRESHING_PATH,
      );
      const pullProgressProperty = instance.numberProperty(
        RIVE_PULL_PROGRESS_PATH,
      );

      if (
        !isPullingProperty ||
        !isRefreshingProperty ||
        !pullProgressProperty
      ) {
        throw new Error('Required PullToRefresh View Model property missing');
      }

      isPullingPropertyRef.current = isPullingProperty;
      isRefreshingPropertyRef.current = isRefreshingProperty;
      pullProgressPropertyRef.current = pullProgressProperty;
      riveReadyShared.value = true;
      setBindingReady(true);

      return (): void => {
        isPullingPropertyRef.current = null;
        isRefreshingPropertyRef.current = null;
        pullProgressPropertyRef.current = null;
        riveReadyShared.value = false;
        setBindingReady(false);
      };
    } catch (error) {
      handleRiveError({
        message:
          error instanceof Error
            ? error.message
            : 'PullToRefresh View Model binding failed',
        type: 0,
      });
      return undefined;
    }
  }, [enabled, handleRiveError, instance, riveReadyShared, riveViewRef]);

  const writeRivePulling = useCallback(
    (value: boolean) => {
      if (!riveViewRef) {
        return;
      }

      try {
        isPullingPropertyRef.current?.set(value);
      } catch (error) {
        handleRiveError({
          message:
            error instanceof Error
              ? error.message
              : 'PullToRefresh isPulling write failed',
          type: 0,
        });
      }
    },
    [handleRiveError, riveViewRef],
  );

  const writeRiveRefreshing = useCallback(
    (value: boolean) => {
      if (!riveViewRef) {
        return;
      }

      try {
        isRefreshingPropertyRef.current?.set(value);
      } catch (error) {
        handleRiveError({
          message:
            error instanceof Error
              ? error.message
              : 'PullToRefresh isRefreshing write failed',
          type: 0,
        });
      }
    },
    [handleRiveError, riveViewRef],
  );

  const writeRiveProgress = useCallback(
    (value: number) => {
      if (!riveViewRef || lastProgressRef.current === value) {
        return;
      }

      lastProgressRef.current = value;
      try {
        pullProgressPropertyRef.current?.set(clamp(value, 0, 100));
      } catch (error) {
        handleRiveError({
          message:
            error instanceof Error
              ? error.message
              : 'PullToRefresh pullProgress write failed',
          type: 0,
        });
      }
    },
    [handleRiveError, riveViewRef],
  );

  return {
    canRenderRive,
    bindingReady,
    hasRiveError,
    instance,
    riveFile,
    riveReadyShared,
    riveViewRef,
    setHybridRef,
    handleRiveError,
    writeRivePulling,
    writeRiveProgress,
    writeRiveRefreshing,
  };
};
