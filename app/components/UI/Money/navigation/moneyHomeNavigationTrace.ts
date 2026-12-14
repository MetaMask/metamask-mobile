import { v4 as uuidv4 } from 'uuid';
import {
  endTrace,
  trace,
  TraceName,
  TraceOperation,
  type TraceValue,
} from '../../../../util/trace';

export type MoneyHomeEntrySource = 'tab' | 'in_app';

const NAVIGATION_TRACE_MAX_LIFETIME_MS = 15_000;
const SAME_NAVIGATION_WINDOW_MS = 1000;

interface PendingMoneyHomeNavigation {
  id: string;
  source: MoneyHomeEntrySource;
  startedAt: number;
}

let pending: PendingMoneyHomeNavigation | null = null;

export function startMoneyHomeNavigationTrace(
  source: MoneyHomeEntrySource,
): void {
  const now = Date.now();
  if (pending) {
    if (now - pending.startedAt < SAME_NAVIGATION_WINDOW_MS) {
      return;
    }
    endTrace({
      name: TraceName.MoneyHomeNavigationTimeToContent,
      id: pending.id,
      data: { success: false, reason: 'superseded' },
    });
  }

  const id = uuidv4();
  pending = { id, source, startedAt: now };
  trace({
    name: TraceName.MoneyHomeNavigationTimeToContent,
    op: TraceOperation.MoneyHomePerformance,
    id,
    maxLifetimeMs: NAVIGATION_TRACE_MAX_LIFETIME_MS,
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
