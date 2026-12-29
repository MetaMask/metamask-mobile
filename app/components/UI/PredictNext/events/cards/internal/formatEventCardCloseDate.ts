import I18n, { strings } from '../../../../../../../locales/i18n';
import { getIntlDateTimeFormatter } from '../../../../../../util/intl';
import type { PredictEvent } from '../../../types';

const CLOSE_DATE_OPTIONS: Intl.DateTimeFormatOptions = {
  month: 'short',
  year: 'numeric',
};

/**
 * The card's line under the title: when the Event closes, as in
 * "Closes Jul 2028". The volume is not part of it; the card's bottom row shows
 * that. Undefined when the Event has no close date that parses.
 */
export const formatEventCardCloseDate = ({
  closesAt,
}: Pick<PredictEvent, 'closesAt'>): string | undefined => {
  if (!closesAt) {
    return undefined;
  }

  const date = new Date(closesAt);
  if (Number.isNaN(date.getTime())) {
    return undefined;
  }

  return strings('predict_next.event.card_closes', {
    date: getIntlDateTimeFormatter(I18n.locale, CLOSE_DATE_OPTIONS).format(
      date,
    ),
  });
};
