import { useMemo } from 'react';
import type { PredictEvent } from '../../types';
import {
  getEventLiveWindow,
  type PredictEventLiveWindow,
} from './getEventLiveWindow';

/**
 * The Up/Down window of an Event the Event Screen shows, or `undefined` for a
 * standard Event. Same rule as the Up/Down card: a Kalshi Event with a valid
 * window.
 */
export const useEventWindow = (
  event: PredictEvent | undefined,
): PredictEventLiveWindow | undefined =>
  useMemo(
    () => (event !== undefined ? getEventLiveWindow(event) : undefined),
    [event],
  );
