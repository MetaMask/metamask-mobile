import I18n from '../../../../../../../locales/i18n';
import { getIntlDateTimeFormatter } from '../../../../../../util/intl';

/**
 * The close of a window for the Event header, in the device's time zone: the
 * month, the day and the end time, as the Polymarket Up/Down page writes it.
 * The joiner between the day and the time is the device's own ("November 26,
 * 6:15 PM", or "November 26 at 6:15 PM" with newer ICU). A close in another
 * year than the current one (a link to an old window) also names the year.
 * `undefined` when the time is not a valid date.
 */
export const formatWindowEnd = (endsAt: string): string | undefined => {
  const time = Date.parse(endsAt);
  if (Number.isNaN(time)) {
    return undefined;
  }
  const isThisYear =
    new Date(time).getFullYear() === new Date(Date.now()).getFullYear();
  return getIntlDateTimeFormatter(I18n.locale, {
    ...(isThisYear ? {} : { year: 'numeric' }),
    month: 'long',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(time));
};
