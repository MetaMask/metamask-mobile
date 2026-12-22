import { getPerpsProPositionRowSelector } from '../../../app/components/UI/Perps/Perps.testIds';

const escapeRegExp = (value: string): string =>
  value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Test ID of a Pro position row, or of one of its children when `suffix` is
 * set. A row tagged with a venue (aggregated mode) carries the venue in its
 * ID. With `providerId` the ID is exact; without it, the pattern matches the
 * untagged row and a row tagged with any venue, so a lookup by symbol alone
 * still finds (or proves absent) a venue-tagged row.
 */
export const getPerpsProPositionRowMatcher = (
  symbol: string,
  providerId?: string,
  suffix?: string,
): string | RegExp => {
  const tail = suffix ? `-${suffix}` : '';
  if (providerId) {
    return `${getPerpsProPositionRowSelector(symbol, providerId)}${tail}`;
  }
  return new RegExp(
    `^${escapeRegExp(getPerpsProPositionRowSelector(symbol))}(-[a-z][a-z0-9_]*)?${escapeRegExp(tail)}$`,
  );
};
