import { v4 as uuidv4 } from 'uuid';
import {
  endTrace,
  trace,
  TraceName,
  TraceOperation,
  type TraceValue,
} from '../../../../util/trace';

export type MoneyHomeEntrySource = 'tab' | 'in_app';

interface PendingMoneyHomeNavigation {
  id: string;
  source: MoneyHomeEntrySource;
}

let pending: PendingMoneyHomeNavigation | null = null;

export function startMoneyHomeNavigationTrace(
  source: MoneyHomeEntrySource,
): void {
  if (pending) {
    return;
  }

  const id = uuidv4();
  pending = { id, source };
  trace({
    name: TraceName.MoneyHomeNavigationTimeToContent,
    op: TraceOperation.MoneyHomePerformance,
    id,
    maxLifetimeMs: 15_000,
  });
}

export function completeMoneyHomeNavigationTrace(
  data: Record<string, TraceValue>,
): void {
  if (!pending) {
    return;
  }

  endTrace({
    name: TraceName.MoneyHomeNavigationTimeToContent,
    id: pending.id,
    data: { ...data, entry_source: pending.source },
  });
  pending = null;
}
