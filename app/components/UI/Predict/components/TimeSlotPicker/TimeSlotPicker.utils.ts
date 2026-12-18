import { getFormatters } from '../../../../hooks/useFormatters';

export { findLiveMarket, findNearestMarket } from '../../utils/series';

/**
 * Formats an ISO date string as a time in the app language ("3:30 PM", "15:30").
 * Returns an empty string for invalid dates.
 */
export const formatTime = (dateString: string): string =>
  getFormatters().formatDateTime(dateString, {
    month: undefined,
    day: undefined,
    year: undefined,
    minute: '2-digit',
    hour12: undefined,
  });
