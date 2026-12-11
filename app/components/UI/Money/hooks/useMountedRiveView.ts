import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
   * Key identifying the mounted RiveView (for example the artboard name, or a
   * replay counter used as its React `key`). When it changes, the previous
   * node stays unready until the new view reports its ref.
   */
  viewKey?: string;
}

interface UseMountedRiveViewResult {
  hybridRef: { f: (node: RiveViewRef | null) => void };
  riveViewRef: RiveViewRef | null;
}

interface ReportedView {
  viewKey: string | undefined;
  node: RiveViewRef;
}

/**
 * `useRive` keeps `riveViewRef` pointing at a view that has unmounted and been
 * disposed until the next view resolves, and across an artboard switch. It
 * also lets a late `awaitViewReady()` from an earlier node overwrite the
 * current one, since `RiveView` never reports `null` on unmount. So each
 * reported node is awaited here too, and only the latest report can become
 * ready. The ref counts as ready only while the view is mounted, its
 * `viewKey` matches the key that reported the node, and that node has
 * resolved `awaitViewReady()` (here, or through `useRive`).
 */
export function useMountedRiveView({
  isMounted = true,
  viewKey,
}: UseMountedRiveViewOptions = {}): UseMountedRiveViewResult {
  const { riveViewRef, setHybridRef } = useRive();
  const [mountedView, setMountedView] = useState<ReportedView | null>(null);
  const [readyView, setReadyView] = useState<ReportedView | null>(null);
  const latestReportRef = useRef<ReportedView | null>(null);
  const setRiveHybridRef = setHybridRef.f;

  const handleHybridRef = useCallback(
    (node: RiveViewRef | null): void => {
      const report = node ? { viewKey, node } : null;
      latestReportRef.current = report;
      setMountedView(report);
      setRiveHybridRef?.(node);
      if (!report) {
        return;
      }
      report.node
        .awaitViewReady()
        .then((ready) => {
          if (ready && latestReportRef.current === report) {
            setReadyView(report);
          }
        })
        .catch(() => undefined);
    },
    [setRiveHybridRef, viewKey],
  );

  // Stable ref object: a fresh one every render would look like a new ref to
  // the native view.
  const hybridRef = useMemo(() => ({ f: handleHybridRef }), [handleHybridRef]);

  useEffect(() => {
    if (!isMounted) {
      latestReportRef.current = null;
      setMountedView(null);
      setReadyView(null);
    }
  }, [isMounted]);

  const node = mountedView?.viewKey === viewKey ? mountedView?.node : null;
  const isReady =
    isMounted &&
    Boolean(node) &&
    ((readyView?.node === node && readyView?.viewKey === viewKey) ||
      riveViewRef === node);

  return {
    hybridRef,
    riveViewRef: isReady ? (node ?? null) : null,
  };
}
