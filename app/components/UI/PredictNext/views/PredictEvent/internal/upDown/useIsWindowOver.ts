import { useEffect, useState } from 'react';
import { useAppActive } from '../../../../events/window';

/** `setTimeout` holds at most a signed 32-bit delay. */
const MAX_TIMEOUT_MS = 2_147_483_647;

const isOver = (endMs: number) => Number.isFinite(endMs) && Date.now() >= endMs;

/**
 * Whether the window's close time has passed. It changes once, at the close,
 * from one timer: the page does not re-render every second for it (only the
 * countdown reads the shared one-second clock). Re-checks on app resume so a
 * suspended timer never leaves a closed window live. An invalid time never
 * ends.
 */
export const useIsWindowOver = (endsAt: string): boolean => {
  const isAppActive = useAppActive();
  const endMs = Date.parse(endsAt);
  const [over, setOver] = useState(() => ({ endsAt, value: isOver(endMs) }));
  const value = over.endsAt === endsAt ? over.value : isOver(endMs);
  if (over.endsAt !== endsAt) {
    setOver({ endsAt, value });
  }

  useEffect(() => {
    if (!Number.isFinite(endMs) || !isAppActive) {
      return undefined;
    }
    const delayMs = endMs - Date.now();
    if (delayMs <= 0) {
      setOver((current) =>
        current.endsAt === endsAt && current.value
          ? current
          : { endsAt, value: true },
      );
      return undefined;
    }
    if (delayMs > MAX_TIMEOUT_MS) {
      return undefined;
    }
    const timer = setTimeout(() => {
      setOver({ endsAt, value: true });
    }, delayMs);
    return () => clearTimeout(timer);
  }, [endMs, endsAt, isAppActive]);

  return value;
};
