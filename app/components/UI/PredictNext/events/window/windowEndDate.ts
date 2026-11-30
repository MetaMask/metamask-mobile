import I18n from '../../../../../../locales/i18n';
import { getIntlDateTimeFormatter } from '../../../../../util/intl';

/**
 * The close of a window for the Event header, in the device's time zone: the
 * month, the day and the end time ("November 26, 6:15 PM"), as the Polymarket
 * Up/Down page writes it. `undefined` when the time is not a valid date.
 */
export const formatWindowEnd = (endsAt: string): string | undefined => {
  const time = Date.parse(endsAt);
  if (Number.isNaN(time)) {
    return undefined;
  }
  return getIntlDateTimeFormatter(I18n.locale, {
    month: 'long',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(time));
};
