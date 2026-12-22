/**
 * Traders followed during this leaderboard session. The Popular traders
 * carousel drops them immediately. Profiles to follow and Following
 * suggestions do not. A failed follow removes the id; an unfollow does not.
 * The set is cleared when the leaderboard payload reloads or the wallet
 * session changes.
 */
const listeners = new Set<() => void>();

let dismissedIds = new Set<string>();

const emit = (): void => {
  listeners.forEach((listener) => listener());
};

const remember = (id: string, target: Set<string>): void => {
  target.add(id);
  if (id.startsWith('0x') || id.startsWith('0X')) {
    target.add(id.toLowerCase());
  }
};

/** Ids dismissed from the Popular traders carousel for this session. */
export const getPopularTraderDismissals = (): ReadonlySet<string> =>
  dismissedIds;

/** Subscribes to dismiss-set changes. Returns an unsubscribe function. */
export const subscribePopularTraderDismissals = (
  listener: () => void,
): (() => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

/**
 * Drops a trader from the Popular traders carousel after a follow starts.
 * No-ops when the id is already dismissed.
 */
export const dismissPopularTrader = (addressOrId: string): void => {
  if (dismissedIds.has(addressOrId)) {
    return;
  }
  const next = new Set(dismissedIds);
  remember(addressOrId, next);
  dismissedIds = next;
  emit();
};

/** Puts a trader back after the follow request fails. */
export const restorePopularTrader = (addressOrId: string): void => {
  if (
    !dismissedIds.has(addressOrId) &&
    !dismissedIds.has(addressOrId.toLowerCase())
  ) {
    return;
  }
  const next = new Set(dismissedIds);
  next.delete(addressOrId);
  next.delete(addressOrId.toLowerCase());
  dismissedIds = next;
  emit();
};

/** Clears session dismissals after a leaderboard refetch or account switch. */
export const clearPopularTraderDismissals = (): void => {
  if (dismissedIds.size === 0) {
    return;
  }
  dismissedIds = new Set();
  emit();
};
