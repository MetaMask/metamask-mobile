import { useMemo } from 'react';
import { useSelector } from 'react-redux';
import { selectPredictCryptoUpDownEnabled } from '../../selectors/predictConfig';
import type { PredictEvent } from '../../types';
import {
  getEventLiveWindow,
  type PredictEventLiveWindow,
} from './getEventLiveWindow';
import { isUpDownCardEvent } from './useLiveWindowEvents';

/**
 * The Up/Down window of an Event the Event Screen shows, or `undefined` for a
 * standard Event. Same rule as the Up/Down card: a Kalshi Event with a valid
 * window, and only while the Up/Down flag is on, so the flag turns the screen
 * back into the standard one too.
 */
export const useEventWindow = (
  event: PredictEvent | undefined,
): PredictEventLiveWindow | undefined => {
  const isEnabled = useSelector(selectPredictCryptoUpDownEnabled);

  return useMemo(
    () =>
      isEnabled && event !== undefined && isUpDownCardEvent(event)
        ? getEventLiveWindow(event)
        : undefined,
    [event, isEnabled],
  );
};
