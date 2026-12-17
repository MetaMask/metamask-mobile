import { useCallback, useEffect, useState } from 'react';
import StorageWrapper from '../../../../store/storage-wrapper';

export interface UsePerpsStoredDismissalResult {
  isDismissed: boolean;
  dismiss: () => void;
}

export function usePerpsStoredDismissal(
  storageKey: string | undefined,
  reshowAfterMs?: number,
): UsePerpsStoredDismissalResult {
  const [dismissedKeys, setDismissedKeys] = useState<Record<string, boolean>>(
    {},
  );

  useEffect(() => {
    if (!storageKey || dismissedKeys[storageKey] !== undefined) return;
    let cancelled = false;
    const read = async () => {
      let isDismissed = false;
      try {
        const dismissedAt = Number(await StorageWrapper.getItem(storageKey));
        isDismissed =
          Number.isFinite(dismissedAt) &&
          dismissedAt > 0 &&
          (reshowAfterMs === undefined ||
            Date.now() - dismissedAt < reshowAfterMs);
      } catch {
        isDismissed = false;
      }
      if (!cancelled) {
        setDismissedKeys((current) =>
          current[storageKey] === undefined
            ? { ...current, [storageKey]: isDismissed }
            : current,
        );
      }
    };
    void read();
    return () => {
      cancelled = true;
    };
  }, [storageKey, reshowAfterMs, dismissedKeys]);

  const dismiss = useCallback(() => {
    if (!storageKey) return;
    setDismissedKeys((current) => ({ ...current, [storageKey]: true }));
    StorageWrapper.setItem(storageKey, String(Date.now())).catch(
      () => undefined,
    );
  }, [storageKey]);

  return {
    isDismissed: storageKey ? (dismissedKeys[storageKey] ?? true) : true,
    dismiss,
  };
}
