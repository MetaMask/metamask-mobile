import { useCallback, useEffect, useState } from 'react';
import StorageWrapper from '../../../../store/storage-wrapper';
import { perpsOtherExchangePositionBannerDismissedKey } from '../../../../constants/storage';
import { OTHER_EXCHANGE_POSITION_BANNER_RESHOW_MS } from '../constants/perpsConfig';

export interface UseOtherExchangePositionBannerDismissalParams {
  providerId: string | undefined;
  marketKey: string | undefined;
}

export interface UseOtherExchangePositionBannerDismissalResult {
  isDismissed: boolean;
  dismiss: () => void;
}

export function useOtherExchangePositionBannerDismissal({
  providerId,
  marketKey,
}: UseOtherExchangePositionBannerDismissalParams): UseOtherExchangePositionBannerDismissalResult {
  const storageKey =
    providerId && marketKey
      ? perpsOtherExchangePositionBannerDismissedKey(providerId, marketKey)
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
        const value = await StorageWrapper.getItem(storageKey);
        const dismissedAt = Number(value);
        isDismissed =
          Number.isFinite(dismissedAt) &&
          dismissedAt > 0 &&
          Date.now() - dismissedAt < OTHER_EXCHANGE_POSITION_BANNER_RESHOW_MS;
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
    StorageWrapper.setItem(storageKey, String(Date.now())).catch(
      () => undefined,
    );
  }, [storageKey]);

  return {
    isDismissed: storageKey ? (dismissedKeys[storageKey] ?? true) : true,
    dismiss,
  };
}
