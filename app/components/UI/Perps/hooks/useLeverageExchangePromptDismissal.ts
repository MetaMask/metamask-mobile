import { useCallback, useEffect, useState } from 'react';
import StorageWrapper from '../../../../store/storage-wrapper';
import { perpsLeverageExchangePromptDismissedKey } from '../../../../constants/storage';

export interface UseLeverageExchangePromptDismissalResult {
  isDismissed: boolean;
  dismiss: () => void;
}

export function useLeverageExchangePromptDismissal(
  marketKey: string | undefined,
): UseLeverageExchangePromptDismissalResult {
  const storageKey = marketKey
    ? perpsLeverageExchangePromptDismissedKey(marketKey)
    : undefined;
  const [dismissedKeys, setDismissedKeys] = useState<Record<string, boolean>>(
    {},
  );

  useEffect(() => {
    if (!storageKey || dismissedKeys[storageKey] !== undefined) return;
    let cancelled = false;
    const read = async () => {
      let isDismissed = false;
      try {
        isDismissed = Boolean(await StorageWrapper.getItem(storageKey));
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
  }, [storageKey, dismissedKeys]);

  const dismiss = useCallback(() => {
    if (!storageKey) return;
    setDismissedKeys((current) => ({ ...current, [storageKey]: true }));
    StorageWrapper.setItem(storageKey, 'true').catch(() => undefined);
  }, [storageKey]);

  return {
    isDismissed: storageKey ? (dismissedKeys[storageKey] ?? true) : true,
    dismiss,
  };
}
