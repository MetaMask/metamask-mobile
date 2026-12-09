/**
 * Region × language × user currency matrix for the combined behaviour of
 * #40276 (device region in the formatting locale) and core #12012
 * (`userCurrency`). Expected values come from plain `Intl` for the locale each
 * combination should resolve to, never from the code under test.
 *
 * Set MATRIX_OUT=/path/file.json to also write every row for the report.
 */
jest.mock('../../../locales/i18n', () => ({
  __esModule: true,
  default: {
    locale: 'en',
    translations: {
      de: {},
      en: {},
      es: {},
      fr: {},
      hi: {},
      ja: {},
      pt: {},
      zh: {},
    },
  },
}));

// eslint-disable-next-line import-x/no-nodejs-modules -- writes the report when MATRIX_OUT is set
import { writeFileSync } from 'fs';
import React from 'react';
import { AppState } from 'react-native';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import { renderHook } from '@testing-library/react-hooks';
import { getLocales } from 'expo-localization';
import I18n from '../../../locales/i18n';
import { getFormattingLocale } from '../../util/locale';
import { getFormatters, useFormatters } from './useFormatters';

const LANGUAGES = ['en', 'de', 'es', 'fr', 'ja', 'pt', 'zh', 'hi'];
const REGIONS = [
  'US',
  'CA',
  'GB',
  'DE',
  'CH',
  'AU',
  'MX',
  'BR',
  'IN',
  'JP',
  'TW',
  null,
];
const USER_CURRENCIES = [
  'usd',
  'cad',
  'eur',
  'gbp',
  'aud',
  'mxn',
  'brl',
  'jpy',
  'inr',
  'ars',
  'eth',
];

const AMOUNT = 1234.5;
const DATE = Date.UTC(2024, 2, 15, 12);
// formatDateTime's own defaults, pinned to UTC so the run is stable.
const DATE_OPTIONS: Intl.DateTimeFormatOptions = {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  hour: 'numeric',
  minute: 'numeric',
  hour12: true,
  timeZone: 'UTC',
};

const onAppStateChange = jest
  .mocked(AppState.addEventListener)
  .mock.calls.find(([type]) => type === 'change')?.[1];

const setDevice = (language: string, region: string | null): void => {
  jest.mocked(I18n).locale = language;
  jest.mocked(getLocales).mockReturnValue([
    {
      languageTag: region ? `${language}-${region}` : language,
      languageCode: language,
      languageScriptCode: null,
      regionCode: region,
      languageRegionCode: region,
      textDirection: 'ltr',
      digitGroupingSeparator: ',',
      decimalSeparator: '.',
      measurementSystem: 'metric',
      currencyCode: null,
      currencySymbol: null,
      languageCurrencyCode: null,
      languageCurrencySymbol: null,
      temperatureUnit: 'celsius',
    },
  ]);
  onAppStateChange?.('active');
};

// The locale #40276 documents: app language + device region, keeping
// Simplified Chinese script where the region defaults to Traditional.
const expectedLocale = (language: string, region: string | null): string => {
  if (!region) {
    return language;
  }
  if (language === 'zh' && ['TW', 'HK', 'MO'].includes(region)) {
    return `zh-Hans-${region}`;
  }
  return `${language}-${region}`;
};

const narrow = (locale: string, currency: string, value = AMOUNT): string =>
  new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
    currencyDisplay: 'narrowSymbol',
  }).format(value);

// The sign or code with digits, separators, spaces and signs removed.
const signOf = (formatted: string): string =>
  formatted.replace(
    /[\p{Nd}\p{Z}\s.,'\u2019\u066c\u066b\u061c\u200e\u200f+\-\u2212()<]/gu,
    '',
  );

const NAMED_USD = new Set(['US$', '$US', 'USD']);
const NAMED_USD_IN_TEXT = /US\$|\$[\s\u00a0\u202f]?US|USD/u;

const decimalSeparator = (
  locale: string,
  options: Intl.NumberFormatOptions,
): string | undefined =>
  new Intl.NumberFormat(locale, options)
    .formatToParts(1.5)
    .find((part) => part.type === 'decimal')?.value;

interface Row {
  language: string;
  region: string | null;
  userCurrency: string;
  locale: string;
  own: string;
  usd: string;
  usdCompact: string;
  usdTiny: string;
  eur: string;
  number: string;
  date: string;
  usdStyle: 'symbol' | 'code' | 'other';
  mixedSeparators: boolean;
}

const rows: Row[] = [];

const combos = LANGUAGES.flatMap((language) =>
  REGIONS.flatMap((region) =>
    USER_CURRENCIES.map((userCurrency) => ({ language, region, userCurrency })),
  ),
);

describe('formatting matrix: language × device region × user currency', () => {
  afterAll(() => {
    if (process.env.MATRIX_OUT) {
      writeFileSync(process.env.MATRIX_OUT, JSON.stringify(rows, null, 2));
    }
  });

  it.each(combos)(
    '$language / $region / $userCurrency',
    ({ language, region, userCurrency }) => {
      setDevice(language, region);
      const locale = getFormattingLocale();
      const want = expectedLocale(language, region);
      const f = getFormatters(locale, userCurrency);
      const code = userCurrency.toUpperCase();

      const row: Row = {
        language,
        region,
        userCurrency,
        locale,
        own: f.formatCurrency(AMOUNT, userCurrency),
        usd: f.formatCurrency(AMOUNT, 'USD'),
        usdCompact: f.formatCurrencyCompact(1_500_000, 'USD'),
        usdTiny: f.formatCurrencyWithMinThreshold(0.001, 'USD'),
        eur: f.formatCurrency(AMOUNT, 'EUR'),
        number: f.formatNumber(1234567.5),
        date: f.formatDateTime(DATE, { timeZone: 'UTC' }),
        usdStyle: 'other',
        mixedSeparators:
          decimalSeparator(want, {}) !==
          decimalSeparator(want, { style: 'currency', currency: 'USD' }),
      };
      const usdSign = signOf(row.usd);
      row.usdStyle =
        usdSign === 'USD'
          ? 'code'
          : NAMED_USD.has(usdSign)
            ? 'symbol'
            : 'other';
      rows.push(row);

      // #40276: language + device region, number and date layout follow it.
      expect(locale).toBe(want);
      expect(row.number).toBe(new Intl.NumberFormat(want).format(1234567.5));
      expect(row.date).toBe(
        new Intl.DateTimeFormat(want, DATE_OPTIONS).format(DATE),
      );

      // Rule: the user's own currency uses the narrow symbol.
      expect(row.own).toBe(narrow(want, code));

      if (code === 'USD') {
        // A USD user's fixed-USD amounts are their own currency: plain `$`.
        expect(row.usd).toBe(narrow(want, 'USD'));
      } else {
        // Rule: a fixed currency that differs from the user's is named.
        expect(NAMED_USD).toContain(usdSign);
        expect(row.usdCompact).toMatch(NAMED_USD_IN_TEXT);
        expect(row.usdTiny).toMatch(NAMED_USD_IN_TEXT);
      }

      if (code !== 'EUR') {
        // `€` is shared by nothing else, so it is never changed.
        expect(row.eur).toBe(narrow(want, 'EUR'));
      }
    },
  );
});

describe('useFormatters reads the currency picked in Settings', () => {
  it('names USD for a CAD user and keeps their own currency narrow', () => {
    setDevice('en', 'US');
    const store = configureStore({
      reducer: () => ({
        engine: {
          backgroundState: { AssetsController: { selectedCurrency: 'cad' } },
        },
      }),
    });
    const wrapper = ({
      children,
    }: {
      children: React.ReactNode;
    }): React.ReactElement => <Provider store={store}>{children}</Provider>;

    const { result } = renderHook(() => useFormatters(), { wrapper });

    expect(result.current.formatCurrency(100, 'USD')).toBe('US$100.00');
    expect(result.current.formatCurrency(100, 'cad')).toBe('$100.00');
  });
});
