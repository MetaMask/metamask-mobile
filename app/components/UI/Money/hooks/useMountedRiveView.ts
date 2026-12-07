import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRive, type RiveViewRef } from '@rive-app/react-native';

/**
 * Bounds how long a Rive view may stay pending while the file, view model, or
 * native view loads before falling back to static art.
 */
export const RIVE_LOAD_TIMEOUT_MS = 1500;

interface UseMountedRiveViewOptions {
  /** Whether a RiveView is currently mounted. Defaults to true. */
  isMounted?: boolean;
  /**
   * Key identifying the mounted RiveView (for example the artboard name). When
   * it changes, the previous node stays unready until the new view reports its
   * ref.
   */
  viewKey?: string;
}

interface UseMountedRiveViewResult {
  hybridRef: { f: (node: RiveViewRef | null) => void };
  riveViewRef: RiveViewRef | null;
}

/**
 * `useRive` keeps `riveViewRef` pointing at a view that has unmounted and been
 * disposed until the next view resolves, and across an artboard switch. The
 * ref counts as ready only while the view is mounted, its `viewKey` matches
 * the key that reported the node, and `riveViewRef` equals that node.
 */
export function useMountedRiveView({
  isMounted = true,
  viewKey,
}: UseMountedRiveViewOptions = {}): UseMountedRiveViewResult {
  const { riveViewRef, setHybridRef } = useRive();
  const [mountedView, setMountedView] = useState<{
    viewKey: string | undefined;
    node: RiveViewRef | null;
  } | null>(null);
  const setRiveHybridRef = setHybridRef.f;

  const handleHybridRef = useCallback(
    (node: RiveViewRef | null): void => {
      setMountedView(node ? { viewKey, node } : null);
      setRiveHybridRef?.(node);
    },
    [setRiveHybridRef, viewKey],
  );

  // Stable ref object: a fresh one every render would look like a new ref to
  // the native view.
  const hybridRef = useMemo(() => ({ f: handleHybridRef }), [handleHybridRef]);

  useEffect(() => {
    if (!isMounted) {
      setMountedView(null);
    }
  }, [isMounted]);

  const isReady =
    isMounted &&
    Boolean(riveViewRef) &&
    mountedView?.viewKey === viewKey &&
    mountedView?.node === riveViewRef;

  return {
    hybridRef,
    riveViewRef: isReady ? (riveViewRef ?? null) : null,
  };
}
