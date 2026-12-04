/**
 * Completion signal for the feature-notifications sheet open animation.
 * Each presentation owns a generation. Completion and cancellation apply
 * only to that generation.
 * Listeners attached after that generation has opened still run.
 */
type SheetListener = () => void;

let generation = 0;
let openedGeneration = -1;
let presentedGeneration = 0;
const openedListeners = new Set<SheetListener>();
const endedListeners = new Set<SheetListener>();

export function beginFeatureNotificationsGateSheetOpen(): number {
  generation += 1;
  openedGeneration = -1;
  presentedGeneration = generation;
  return generation;
}

export function currentFeatureNotificationsGateSheetOpenGeneration(): number {
  return generation;
}

/** True while the current generation's sheet is opening or open. */
export function isFeatureNotificationsGateSheetPresented(): boolean {
  return presentedGeneration > 0 && presentedGeneration === generation;
}

export function notifyFeatureNotificationsGateSheetOpened(
  openGeneration: number,
): void {
  if (
    openGeneration <= 0 ||
    openGeneration !== generation ||
    presentedGeneration !== openGeneration
  ) {
    return;
  }
  if (openedGeneration === openGeneration) {
    return;
  }
  openedGeneration = openGeneration;
  [...openedListeners].forEach((listener) => {
    listener();
  });
}

/**
 * Retires this open after cancellation or dismissal. Later completions
 * apply only to a newer generation.
 */
export function endFeatureNotificationsGateSheetOpen(
  openGeneration: number,
): void {
  if (openGeneration <= 0 || openGeneration !== generation) {
    return;
  }
  generation += 1;
  openedGeneration = -1;
  presentedGeneration = 0;
  [...endedListeners].forEach((listener) => {
    listener();
  });
}

export function subscribeFeatureNotificationsGateSheetOpened(
  listener: SheetListener,
): () => void {
  openedListeners.add(listener);
  if (generation > 0 && openedGeneration === generation) {
    listener();
  }
  return () => {
    openedListeners.delete(listener);
  };
}

export function subscribeFeatureNotificationsGateSheetOpenEnded(
  listener: SheetListener,
): () => void {
  endedListeners.add(listener);
  return () => {
    endedListeners.delete(listener);
  };
}

export function resetFeatureNotificationsGateSheetSignal(): void {
  generation = 0;
  openedGeneration = -1;
  presentedGeneration = 0;
  openedListeners.clear();
  endedListeners.clear();
}
