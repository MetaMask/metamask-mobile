import { useEffect, useRef, useState } from 'react';
import type {
  MarginAdjustmentLimits,
  PerpsProviderType,
} from '@metamask/perps-controller';
import Engine from '../../../../core/Engine';
import DevLogger from '../../../../core/SDKConnect/utils/DevLogger';

interface UsePerpsMarginAdjustmentLimitsParams {
  symbol: string;
  providerId?: PerpsProviderType;
  /** Selected account and network; another one drops the last limits. */
  contextKey: string;
  /**
   * Size, entry, leverage and collateral of the position; not its PnL. Only
   * reopens a stream that failed to open.
   */
  positionKey: string;
  enabled: boolean;
}

/**
 * The margin the venue lets an isolated position take in and release, from
 * Core's `subscribeToMarginAdjustmentLimits`. Core derives the limits from the
 * venue's live account and position streams and delivers each change, so the
 * client neither polls nor re-reads on price frames. A provider without the
 * stream reports `unavailable`/`provider`. A stream error drops the last
 * limits, so Max and validation read as unknown until a delivery arrives. A
 * stream that could not open is reopened when the position changes.
 *
 * Subscribes to `PerpsController` directly, not through `PerpsStreamManager`,
 * like `usePerpsLiveAvailableToTrade`: the limits are per position and only the
 * adjust-margin screen or sheet (one at a time) reads them, so a ref-counted
 * cache would have one reader. Core builds them from the venue's shared account
 * and position streams, so each subscription adds listeners, not sockets.
 *
 * @param params - Position, account context and stream inputs.
 * @returns The last limits for this position, or undefined before the first.
 */
export const usePerpsMarginAdjustmentLimits = ({
  symbol,
  providerId,
  contextKey,
  positionKey,
  enabled,
}: UsePerpsMarginAdjustmentLimitsParams):
  | MarginAdjustmentLimits
  | undefined => {
  const targetKey = `${contextKey}|${providerId ?? ''}|${symbol}`;
  const [result, setResult] = useState<{
    targetKey: string;
    limits: MarginAdjustmentLimits;
  }>();
  // A stream that failed to open is reopened once the position changes; a
  // healthy stream is never reopened for a position update.
  const [failed, setFailed] = useState<{
    targetKey: string;
    positionKey: string;
  }>();
  const [openCount, setOpenCount] = useState(0);
  const positionKeyRef = useRef(positionKey);
  positionKeyRef.current = positionKey;

  useEffect(() => {
    if (failed?.targetKey === targetKey && failed.positionKey !== positionKey) {
      setFailed(undefined);
      setOpenCount((count) => count + 1);
    }
  }, [failed, targetKey, positionKey]);

  useEffect(() => {
    if (!enabled || !symbol) {
      return undefined;
    }
    let isCurrent = true;
    const unsubscribe =
      Engine.context.PerpsController.subscribeToMarginAdjustmentLimits({
        symbol,
        ...(providerId ? { providerId } : {}),
        callback: (limits) => {
          if (isCurrent) {
            setResult({ targetKey, limits });
          }
        },
        onError: (error) => {
          DevLogger.log('Margin adjustment limits stream failed:', error);
          if (isCurrent) {
            setResult((previous) =>
              previous?.targetKey === targetKey ? undefined : previous,
            );
            setFailed({ targetKey, positionKey: positionKeyRef.current });
          }
        },
      });
    return () => {
      isCurrent = false;
      unsubscribe();
    };
  }, [enabled, symbol, providerId, targetKey, openCount]);

  return enabled && result?.targetKey === targetKey ? result.limits : undefined;
};
