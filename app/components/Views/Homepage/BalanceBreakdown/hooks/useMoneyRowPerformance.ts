import { useEffect, useRef } from 'react';
import { v4 as uuidv4 } from 'uuid';
import {
  endTrace,
  trace,
  TraceName,
  TraceOperation,
  type TraceValue,
} from '../../../../../util/trace';

type MoneyRowBalanceSource = 'live' | 'cached' | 'none';
type MoneyRowApySource = 'override' | 'premium' | 'live' | 'fallback' | 'none';

export interface UseMoneyRowPerformanceConfig {
  enabled: boolean;
  laidOut: boolean;
  balanceSettled: boolean;
  apySettled: boolean;
  contentState: 'empty' | 'filled' | 'error';
  balanceSource: MoneyRowBalanceSource;
  apySource: MoneyRowApySource;
}

interface RowTrace {
  id: string;
  ended: boolean;
}

const ROW_TRACES = [
  TraceName.HomepageMoneyRowTimeToContent,
  TraceName.HomepageMoneyRowBalanceTimeToContent,
  TraceName.HomepageMoneyRowApyTimeToContent,
] as const;

export function useMoneyRowPerformance(
  config: UseMoneyRowPerformanceConfig,
): void {
  const tracesRef = useRef<Map<TraceName, RowTrace>>(new Map());
  const configRef = useRef(config);
  configRef.current = config;

  useEffect(() => {
    if (!config.enabled) {
      return undefined;
    }

    const traces = tracesRef.current;
    for (const name of ROW_TRACES) {
      const id = uuidv4();
      trace({
        name,
        op: TraceOperation.HomepageMoneyRowPerformance,
        id,
      });
      traces.set(name, { id, ended: false });
    }

    return () => {
      for (const [name, rowTrace] of traces) {
        if (rowTrace.ended) {
          continue;
        }
        endTrace({
          name,
          id: rowTrace.id,
          data: { success: false, reason: 'unmounted' },
        });
      }
      traces.clear();
    };
  }, [config.enabled]);

  const {
    laidOut,
    balanceSettled,
    apySettled,
    contentState,
    balanceSource,
    apySource,
  } = config;

  useEffect(() => {
    if (!config.enabled) {
      return;
    }

    const traces = tracesRef.current;
    const end = (name: TraceName, data: Record<string, TraceValue>): void => {
      const rowTrace = traces.get(name);
      if (!rowTrace || rowTrace.ended) {
        return;
      }
      endTrace({ name, id: rowTrace.id, data });
      rowTrace.ended = true;
    };

    if (laidOut) {
      end(TraceName.HomepageMoneyRowTimeToContent, {
        success: true,
        content_state: contentState,
        balance_source: balanceSource,
        apy_source: apySource,
      });
    }
    if (balanceSettled) {
      end(TraceName.HomepageMoneyRowBalanceTimeToContent, {
        success: true,
        balance_source: balanceSource,
      });
    }
    if (apySettled) {
      end(TraceName.HomepageMoneyRowApyTimeToContent, {
        success: true,
        apy_source: apySource,
      });
    }
  }, [
    config.enabled,
    laidOut,
    balanceSettled,
    apySettled,
    contentState,
    balanceSource,
    apySource,
  ]);
}
