import { useCallback, useEffect, useRef } from 'react';
import { v4 as uuidv4 } from 'uuid';
import {
  endTrace,
  trace,
  TraceName,
  TraceOperation,
} from '../../../../util/trace';
import type { BankAccountEntryVisibility } from '../utils/getBankAccountEntryVisibility';

export const MONEY_ADD_MONEY_SHEET_READY_TIMEOUT_MS = 1000;

type OptionsReadyOutcome = 'settled' | 'timeout' | 'unmounted';

export interface UseMoneyAddMoneySheetPerformanceConfig {
  isLoadingVba: boolean;
  optionCount: number;
  bankAccountVisibility: BankAccountEntryVisibility;
  regionHasFiatProvider: boolean;
  fiatDepositEnabled: boolean;
}

export function useMoneyAddMoneySheetPerformance(
  config: UseMoneyAddMoneySheetPerformanceConfig,
): void {
  const traceIdRef = useRef(uuidv4());
  const endedRef = useRef(false);
  const waitedForVbaRef = useRef(config.isLoadingVba);
  const configRef = useRef(config);
  configRef.current = config;

  const finish = useCallback((outcome: OptionsReadyOutcome): void => {
    if (endedRef.current) {
      return;
    }
    endedRef.current = true;
    const current = configRef.current;
    endTrace({
      name: TraceName.MoneyAddMoneySheetOptionsReady,
      id: traceIdRef.current,
      data: {
        success: outcome !== 'unmounted',
        outcome,
        option_count: current.optionCount,
        bank_account_visibility: current.bankAccountVisibility,
        region_has_fiat_provider: current.regionHasFiatProvider,
        fiat_deposit_enabled: current.fiatDepositEnabled,
        waited_for_vba: waitedForVbaRef.current,
        ...(outcome === 'unmounted' ? { reason: 'unmounted' } : {}),
      },
    });
  }, []);

  useEffect(() => {
    trace({
      name: TraceName.MoneyAddMoneySheetOptionsReady,
      op: TraceOperation.MoneyHomePerformance,
      id: traceIdRef.current,
    });

    const timer = setTimeout(() => {
      if (configRef.current.isLoadingVba) {
        finish('timeout');
      }
    }, MONEY_ADD_MONEY_SHEET_READY_TIMEOUT_MS);

    return () => {
      clearTimeout(timer);
      finish('unmounted');
    };
  }, [finish]);

  useEffect(() => {
    if (!config.isLoadingVba) {
      finish('settled');
    }
  }, [config.isLoadingVba, finish]);
}
