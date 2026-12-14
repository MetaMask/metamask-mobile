import {
  formatUsd,
  formatTradeUnitPrice,
  formatSignedUsd,
  formatSignedAbbreviatedUsd,
  formatAbbreviatedUsd,
  formatSignedFullUsdNoDecimals,
  formatUnsignedFullUsdNoDecimals,
  formatTokenAmount,
  formatPercent,
  formatTradeDate,
  formatTradeTime,
  formatTradeDayLabel,
  formatFeedTimestamp,
  formatFeedPostAge,
  formatAbbreviatedCount,
  formatFollowerCountLabel,
  formatHoldDuration,
  formatCount,
  EM_DASH,
} from './formatters';
import I18n from '../../../../../locales/i18n';

describe('formatAbbreviatedCount', () => {
  it('returns an em dash for nullish or non-finite values', () => {
    expect(formatAbbreviatedCount(null)).toBe(EM_DASH);
    expect(formatAbbreviatedCount(undefined)).toBe(EM_DASH);
    expect(formatAbbreviatedCount(Number.NaN)).toBe(EM_DASH);
  });

  it('keeps values under one thousand as grouped digits', () => {
    expect(formatAbbreviatedCount(999)).toBe('999');
  });

  it('abbreviates thousands with one decimal and a K suffix', () => {
    expect(formatAbbreviatedCount(65700)).toBe('65.7K');
  });
});

describe('formatFollowerCountLabel', () => {
  it('uses the singular follower string for a count of one', () => {
    expect(formatFollowerCountLabel(1)).toBe('1 follower');
  });

  it('uses the abbreviated plural follower string for large counts', () => {
    expect(formatFollowerCountLabel(65700)).toBe('65.7K followers');
  });
});

describe('formatUsd', () => {
  it('formats positive USD values with two decimal places', () => {
    expect(formatUsd(1234.5)).toBe('$1,234.50');
  });

  it('formats negative USD values with a leading minus', () => {
    expect(formatUsd(-150.5)).toBe('-$150.50');
  });

  it('formats zero as $0.00', () => {
    expect(formatUsd(0)).toBe('$0.00');
  });

  it('returns an em dash for null', () => {
    expect(formatUsd(null)).toBe('\u2014');
  });

  it('returns an em dash for undefined', () => {
    expect(formatUsd(undefined)).toBe('\u2014');
  });

  // Two decimals would round this to `$0.00` and lose the trade entirely.
  it('writes a dust amount with subscript zeros', () => {
    expect(formatUsd(0.00000005)).toBe('$0.0₇5');
    expect(formatUsd(-0.00000005)).toBe('-$0.0₇5');
  });
});

describe('formatTradeUnitPrice', () => {
  it('formats sub-cent per-unit prices with perps precision', () => {
    expect(formatTradeUnitPrice(0.002759)).toBe('$0.002759');
  });

  it('formats dollar-scale prices with tiered precision', () => {
    expect(formatTradeUnitPrice(63_850)).toBe('$63,850');
    expect(formatTradeUnitPrice(0.15)).toBe('$0.15');
  });

  it('returns an em dash for nullish values', () => {
    expect(formatTradeUnitPrice(null)).toBe('\u2014');
    expect(formatTradeUnitPrice(undefined)).toBe('\u2014');
  });

  it('collapses a run of leading zeros into subscript notation', () => {
    expect(formatTradeUnitPrice(0.00000005)).toBe('$0.0₇5');
    expect(formatTradeUnitPrice(0.00000614)).toBe('$0.0₅614');
  });
});

describe('formatSignedUsd', () => {
  it('prefixes positive values with +', () => {
    expect(formatSignedUsd(1234.5)).toBe('+$1,234.50');
  });

  it('prefixes negative values with -', () => {
    expect(formatSignedUsd(-150.5)).toBe('-$150.50');
  });

  it('renders zero without a sign', () => {
    expect(formatSignedUsd(0)).toBe('$0.00');
  });

  it('formats small fractional amounts with two decimal places', () => {
    expect(formatSignedUsd(0.12)).toBe('+$0.12');
  });

  it('writes a dust amount with subscript zeros, keeping its sign', () => {
    expect(formatSignedUsd(0.00000005)).toBe('+$0.0₇5');
    expect(formatSignedUsd(-0.00000005)).toBe('-$0.0₇5');
  });

  it('returns an em dash for null and undefined', () => {
    expect(formatSignedUsd(null)).toBe('\u2014');
    expect(formatSignedUsd(undefined)).toBe('\u2014');
  });
});

describe('formatSignedAbbreviatedUsd', () => {
  it.each([
    [123, '+$123.00'],
    [999, '+$999.00'],
    [1_000, '+$1K'],
    [5_123, '+$5.1K'],
    [5_000, '+$5K'],
    [20_610, '+$20.6K'],
    [117_166, '+$117.2K'],
    [999_999, '+$1M'],
    [1_170_000, '+$1.2M'],
    [3_200_000_000, '+$3.2B'],
    [1.5e12, '+$1.5T'],
  ])('formats %d as %s', (input, expected) => {
    expect(formatSignedAbbreviatedUsd(input)).toBe(expected);
  });

  it('prefixes negative values with -', () => {
    expect(formatSignedAbbreviatedUsd(-5_000)).toBe('-$5K');
    expect(formatSignedAbbreviatedUsd(-1_170_000)).toBe('-$1.2M');
    expect(formatSignedAbbreviatedUsd(-500.24)).toBe('-$500.24');
  });

  it('renders zero without a sign', () => {
    expect(formatSignedAbbreviatedUsd(0)).toBe('$0.00');
  });

  it('shows two decimal places for sub-$1K values', () => {
    expect(formatSignedAbbreviatedUsd(500.236)).toBe('+$500.24');
    expect(formatSignedAbbreviatedUsd(0.5)).toBe('+$0.50');
  });

  // Abbreviating a dust P&L rounds it to `$0.00`. The subscript keeps the magnitude.
  it('writes a dust amount with subscript zeros instead of abbreviating it away', () => {
    expect(formatSignedAbbreviatedUsd(0.00000005)).toBe('+$0.0₇5');
    expect(formatSignedAbbreviatedUsd(-0.00000614)).toBe('-$0.0₅614');
    expect(formatAbbreviatedUsd(0.00000005)).toBe('$0.0₇5');
  });

  it('returns an em dash for null and undefined', () => {
    expect(formatSignedAbbreviatedUsd(null)).toBe('\u2014');
    expect(formatSignedAbbreviatedUsd(undefined)).toBe('\u2014');
  });
});

describe('formatSignedFullUsdNoDecimals', () => {
  it('formats the full number with commas and no decimals, signed', () => {
    expect(formatSignedFullUsdNoDecimals(82610666)).toBe('+$82,610,666');
  });

  it('rounds away fractional digits', () => {
    expect(formatSignedFullUsdNoDecimals(782360.66)).toBe('+$782,361');
  });

  it('prefixes negative values with -', () => {
    expect(formatSignedFullUsdNoDecimals(-1234)).toBe('-$1,234');
  });

  it('renders zero without a sign', () => {
    expect(formatSignedFullUsdNoDecimals(0)).toBe('$0');
  });

  it('renders values that round to zero dollars without a sign', () => {
    expect(formatSignedFullUsdNoDecimals(-0.4)).toBe('$0');
    expect(formatSignedFullUsdNoDecimals(0.4)).toBe('$0');
  });

  it('returns an em dash for null and undefined', () => {
    expect(formatSignedFullUsdNoDecimals(null)).toBe('\u2014');
    expect(formatSignedFullUsdNoDecimals(undefined)).toBe('\u2014');
  });
});

describe('formatUnsignedFullUsdNoDecimals', () => {
  it('formats the full number with commas and no sign prefix', () => {
    expect(formatUnsignedFullUsdNoDecimals(7100)).toBe('$7,100');
  });

  it('omits the sign for negative values', () => {
    expect(formatUnsignedFullUsdNoDecimals(-1234)).toBe('$1,234');
  });
});

describe('formatTokenAmount', () => {
  it('abbreviates billions (e.g. 1.5B)', () => {
    expect(formatTokenAmount(1500000000)).toBe('1.5B');
  });

  it('abbreviates millions (e.g. 216.65M)', () => {
    expect(formatTokenAmount(216649924.26742363)).toBe('216.65M');
  });

  it('abbreviates thousands (e.g. 63.21K)', () => {
    expect(formatTokenAmount(63213.6435416642)).toBe('63.21K');
  });

  it('abbreviates trillions (e.g. 1.5T)', () => {
    expect(formatTokenAmount(1500000000000)).toBe('1.5T');
  });

  it('caps decimals at 5 for small values below 1,000', () => {
    expect(formatTokenAmount(1.5)).toBe('1.5');
  });

  it('caps decimals at 5 and strips trailing zeros for values below 1,000', () => {
    expect(formatTokenAmount(1.23456789)).toBe('1.23457');
  });

  it('correctly displays values just above the dust threshold', () => {
    expect(formatTokenAmount(0.00003)).toBe('0.00003');
  });

  it('keeps the sign on a negative dust amount', () => {
    expect(formatTokenAmount(-0.0000001)).toBe('-<0.00001');
  });

  it('returns dust threshold string for very small positive values', () => {
    expect(formatTokenAmount(0.0000001)).toBe('<0.00001');
  });

  it('returns 0 for zero input', () => {
    expect(formatTokenAmount(0)).toBe('0');
  });

  it('returns 0 for NaN input', () => {
    expect(formatTokenAmount(NaN)).toBe('0');
  });

  it('returns 0 for Infinity input', () => {
    expect(formatTokenAmount(Infinity)).toBe('0');
  });

  it('handles negative values below 1,000', () => {
    expect(formatTokenAmount(-500)).toBe('-500');
  });

  it('abbreviates large negative values', () => {
    expect(formatTokenAmount(-1500000000)).toBe('-1.5B');
  });
});

describe('formatPercent', () => {
  it('formats positive percent with plus sign and two decimals', () => {
    expect(formatPercent(182)).toBe('+182.00%');
  });

  it('formats negative percent', () => {
    expect(formatPercent(-25)).toBe('-25.00%');
  });

  it('formats zero percent with plus sign', () => {
    expect(formatPercent(0)).toBe('+0.00%');
  });

  it('returns an em dash for null', () => {
    expect(formatPercent(null)).toBe('\u2014');
  });

  it('returns an em dash for undefined', () => {
    expect(formatPercent(undefined)).toBe('\u2014');
  });

  it('omits the sign when showSign is false', () => {
    expect(formatPercent(182, { showSign: false })).toBe('182.00%');
    expect(formatPercent(-25, { showSign: false })).toBe('25.00%');
  });

  it('uses custom decimal places', () => {
    expect(formatPercent(1.234, { decimals: 0 })).toBe('+1%');
    expect(formatPercent(1.234, { decimals: 1 })).toBe('+1.2%');
  });

  it('uses a custom fallback for null', () => {
    expect(formatPercent(null, { fallback: '-' })).toBe('-');
  });

  it('shows a tiny loss that rounds away as zero, not -0', () => {
    expect(formatPercent(-0.04, { decimals: 1 })).toBe('+0.0%');
    expect(formatPercent(-0.4, { decimals: 0 })).toBe('+0%');
  });
});

describe('in another app language', () => {
  const originalLocale = I18n.locale;

  beforeEach(() => {
    I18n.locale = 'de';
  });

  afterEach(() => {
    I18n.locale = originalLocale;
  });

  it('formats USD amounts with German separators', () => {
    expect(formatUsd(1234.5)).toBe('1.234,50\u00a0$');
    expect(formatSignedUsd(-1234.5)).toBe('-1.234,50\u00a0$');
    expect(formatSignedFullUsdNoDecimals(82610666)).toBe('+82.610.666\u00a0$');
  });

  it('formats compact amounts and counts with German suffixes', () => {
    expect(formatAbbreviatedUsd(1_234_567)).toBe('1,2\u00a0Mio.\u00a0$');
    expect(formatSignedAbbreviatedUsd(1_234_567)).toBe('+1,2\u00a0Mio.\u00a0$');
    expect(formatAbbreviatedCount(1_200_000)).toBe('1,2\u00a0Mio.');
    expect(formatCount(48707)).toBe('48.707');
    expect(formatTokenAmount(216649924.26742363)).toBe('216,65\u00a0Mio.');
    expect(formatTokenAmount(1.23456789)).toBe('1,23457');
  });

  it('formats percents with the German percent pattern', () => {
    expect(formatPercent(5.25)).toBe('+5,25\u00a0%');
    expect(formatPercent(-0.52)).toBe('-0,52\u00a0%');
    expect(formatPercent(62, { showSign: false, decimals: 0 })).toBe(
      '62\u00a0%',
    );
  });

  it('uses the same plain $ for compact and full amounts', () => {
    I18n.locale = 'pt';

    expect(formatSignedAbbreviatedUsd(1234)).toBe('+$\u00a01,2\u00a0mil');
    expect(formatSignedAbbreviatedUsd(137.28)).toBe('+$\u00a0137,28');
    expect(formatSignedUsd(137.28)).toBe('+$\u00a0137,28');
  });
});

describe('formatTradeDate', () => {
  it('formats a millisecond timestamp as "MMM D at h:mm am/pm"', () => {
    const result = formatTradeDate(1744732800000);
    expect(result).toMatch(
      /^[A-Z][a-z]{2,3} \d{1,2} at \d{1,2}:\d{2} (am|pm)$/,
    );
  });

  it('converts a seconds timestamp to milliseconds before formatting', () => {
    const seconds = 1744732800;
    const ms = 1744732800000;
    expect(formatTradeDate(seconds)).toBe(formatTradeDate(ms));
  });

  it('renders am/pm in lowercase', () => {
    const result = formatTradeDate(1744732800000);
    expect(result).not.toMatch(/AM|PM/);
    expect(result).toMatch(/am|pm/);
  });

  it('uses a short (3-letter) month abbreviation, not the full name', () => {
    const result = formatTradeDate(1744732800000);
    expect(result).not.toMatch(
      /January|February|March|April|May|June|July|August|September|October|November|December/,
    );
  });

  it('omits the year', () => {
    const result = formatTradeDate(1744732800000);
    expect(result).not.toMatch(/20\d{2}/);
  });
});

describe('formatTradeTime', () => {
  it('formats a millisecond timestamp as "h:mm am/pm"', () => {
    const result = formatTradeTime(1744732800000);
    expect(result).toMatch(/^\d{1,2}:\d{2} (am|pm)$/);
  });

  it('converts a seconds timestamp to milliseconds before formatting', () => {
    const seconds = 1744732800;
    const ms = 1744732800000;
    expect(formatTradeTime(seconds)).toBe(formatTradeTime(ms));
  });

  it('renders am/pm in lowercase', () => {
    const result = formatTradeTime(1744732800000);
    expect(result).not.toMatch(/AM|PM/);
    expect(result).toMatch(/am|pm/);
  });

  it('omits the month and day', () => {
    const result = formatTradeTime(1744732800000);
    expect(result).not.toMatch(
      /January|February|March|April|May|June|July|August|September|October|November|December/,
    );
    expect(result).not.toMatch(
      /Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec/,
    );
    expect(result).not.toMatch(/ at /);
  });

  it('matches the clock portion of formatTradeDate', () => {
    const timestamp = 1744732800000;
    const datePart = formatTradeDate(timestamp);
    const timePart = formatTradeTime(timestamp);
    expect(datePart.endsWith(timePart)).toBe(true);
  });
});

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

describe('formatFeedTimestamp', () => {
  const now = new Date('2026-07-09T12:00:00Z').getTime();

  it('renders "Just now" within the last minute', () => {
    expect(formatFeedTimestamp(now - 21 * SECOND, now)).toBe('Just now');
  });

  // The whole sub-minute range collapses to one label, so pin the exact
  // handover to minutes: anything under 60s reads "Just now", 60s reads "1m".
  it('switches from "Just now" to minutes at the one-minute boundary', () => {
    expect(formatFeedTimestamp(now - 59 * SECOND, now)).toBe('Just now');
    expect(formatFeedTimestamp(now - MINUTE, now)).toBe('1m');
  });

  it('formats minutes within the last hour', () => {
    expect(formatFeedTimestamp(now - 4 * MINUTE, now)).toBe('4m');
  });

  it('formats hours within the last day', () => {
    expect(formatFeedTimestamp(now - 3 * HOUR, now)).toBe('3h');
  });

  it('renders "Just now" for timestamps slightly in the future', () => {
    expect(formatFeedTimestamp(now + 5 * SECOND, now)).toBe('Just now');
  });

  it('formats an absolute clock time for timestamps older than 24h', () => {
    const result = formatFeedTimestamp(now - DAY - HOUR, now);
    expect(result).toMatch(/^\d{1,2}:\d{2} (am|pm)$/);
  });
});

describe('formatHoldDuration', () => {
  it('formats a sub-hour hold in minutes', () => {
    expect(formatHoldDuration(45 * MINUTE)).toBe('45m');
  });

  it('rounds a sub-minute hold up to one minute', () => {
    expect(formatHoldDuration(20 * SECOND)).toBe('1m');
  });

  it('formats a sub-day hold in whole hours', () => {
    expect(formatHoldDuration(8 * HOUR)).toBe('8h');
  });

  // `1d` alone reads the same for 24 hours and for 47, so multi-day holds
  // carry their remaining hours.
  it('carries the remaining hours on a multi-day hold', () => {
    expect(formatHoldDuration(DAY + 20 * HOUR)).toBe('1d 20h');
  });

  it('drops the hours on a whole number of days', () => {
    expect(formatHoldDuration(6 * DAY)).toBe('6d');
  });

  it('returns an em dash for a non-positive duration', () => {
    expect(formatHoldDuration(0)).toBe('—');
    expect(formatHoldDuration(-HOUR)).toBe('—');
  });
});

describe('formatFeedPostAge', () => {
  const now = new Date('2026-07-09T12:00:00Z').getTime();

  it('renders "Just now" within the last minute', () => {
    expect(formatFeedPostAge(now - 21 * SECOND, now)).toBe('Just now');
  });

  it('switches from "Just now" to minutes at the one-minute boundary', () => {
    expect(formatFeedPostAge(now - 59 * SECOND, now)).toBe('Just now');
    expect(formatFeedPostAge(now - MINUTE, now)).toBe('1m ago');
  });

  it('counts minutes within the last hour', () => {
    expect(formatFeedPostAge(now - 40 * MINUTE, now)).toBe('40m ago');
  });

  it('switches to hours at the one-hour boundary', () => {
    expect(formatFeedPostAge(now - 59 * MINUTE, now)).toBe('59m ago');
    expect(formatFeedPostAge(now - HOUR, now)).toBe('1h ago');
  });

  it('counts hours within the last day', () => {
    expect(formatFeedPostAge(now - 3 * HOUR, now)).toBe('3h ago');
  });

  it('switches to days at the one-day boundary and stays in days under 60', () => {
    expect(formatFeedPostAge(now - 23 * HOUR, now)).toBe('23h ago');
    expect(formatFeedPostAge(now - DAY, now)).toBe('1d ago');
    expect(formatFeedPostAge(now - 11 * DAY, now)).toBe('11d ago');
    expect(formatFeedPostAge(now - 33 * DAY, now)).toBe('33d ago');
    expect(formatFeedPostAge(now - 59 * DAY, now)).toBe('59d ago');
  });

  it('switches to weeks at 60 days and stays in weeks under 90', () => {
    expect(formatFeedPostAge(now - 60 * DAY, now)).toBe('8w ago');
    expect(formatFeedPostAge(now - 89 * DAY, now)).toBe('12w ago');
  });

  it('switches to 30-day months at 90 days and stays in months under 365', () => {
    expect(formatFeedPostAge(now - 90 * DAY, now)).toBe('3mo ago');
    expect(formatFeedPostAge(now - 364 * DAY, now)).toBe('12mo ago');
  });

  it('switches to 365-day years at 365 days', () => {
    expect(formatFeedPostAge(now - 365 * DAY, now)).toBe('1y ago');
    expect(formatFeedPostAge(now - 730 * DAY, now)).toBe('2y ago');
  });

  it('absorbs clock skew as "Just now"', () => {
    expect(formatFeedPostAge(now + 5 * SECOND, now)).toBe('Just now');
  });

  it('accepts second-precision timestamps', () => {
    expect(formatFeedPostAge(Math.floor((now - 40 * MINUTE) / 1000), now)).toBe(
      '40m ago',
    );
  });
});

describe('formatTradeDayLabel', () => {
  it('formats a full date label with localized month', () => {
    const label = formatTradeDayLabel(
      new Date('2026-07-01T15:00:00Z').getTime(),
    );
    expect(label).toMatch(/2026/u);
    expect(label).toMatch(/July|Jun|Jul/u);
  });
});
