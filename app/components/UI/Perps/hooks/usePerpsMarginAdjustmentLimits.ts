import { useEffect, useState } from 'react';
import type {
  MarginAdjustmentLimits,
  PerpsProviderType,
} from '@metamask/perps-controller';
import { usePerpsStream } from '../providers/PerpsStreamManager';

interface UsePerpsMarginAdjustmentLimitsParams {
  symbol: string;
  providerId?: PerpsProviderType;
  /** Selected account and network; another one drops the last limits. */
  contextKey: string;
  /**
   * Size, entry, leverage and collateral of the position; not its PnL. Only
   * reopens a stream that reported an error.
   */
  positionKey: string;
  enabled: boolean;
}

/**
 * The margin the venue lets an isolated position take in and release, from the
 * `marginLimits` stream channel. Core delivers each change, so the client
 * neither polls nor re-reads on price frames. A provider without the stream
 * reports `unavailable`/`provider`. A stream error drops the last limits, so
 * Max and validation read as unknown until a delivery arrives.
 *
 * @param params - Position, account context and stream inputs.
 * @returns The last limits for this position, or undefined while unknown.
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
  const { marginLimits } = usePerpsStream();
  const targetKey = `${contextKey}|${providerId ?? ''}|${symbol}`;
  const [result, setResult] = useState<{
    targetKey: string;
    limits?: MarginAdjustmentLimits;
  }>();

  useEffect(() => {
    marginLimits.reopenFailed();
  }, [marginLimits, positionKey]);

  useEffect(() => {
    if (!enabled || !symbol) {
      return undefined;
    }
    return marginLimits.subscribeToSymbol({
      symbol,
      providerId,
      callback: (limits) => setResult({ targetKey, limits }),
    });
  }, [marginLimits, enabled, symbol, providerId, targetKey]);

  return enabled && result?.targetKey === targetKey ? result.limits : undefined;
};
