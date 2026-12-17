import I18n from '../../../../../../locales/i18n';
import { getIntlDateTimeFormatter } from '../../../../../util/intl';

export { findLiveMarket, findNearestMarket } from '../../utils/series';

/**
 * Formats an ISO date string as a time in the app language ("3:30 PM", "15:30").
 * Returns an empty string for invalid dates.
 */
export const formatTime = (dateString: string): string => {
  const date = new Date(dateString);
  if (isNaN(date.getTime())) return '';
  return getIntlDateTimeFormatter(I18n.locale, {
    hour: 'numeric',
    minute: '2-digit',
  }).format(date);
};
