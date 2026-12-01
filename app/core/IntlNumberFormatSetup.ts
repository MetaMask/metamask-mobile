// Replaces Hermes' Intl.NumberFormat with the FormatJS polyfill. Hermes ignores
// narrowSymbol and trailingZeroDisplay and breaks compact currency. Must run
// before any code creates or caches a number formatter.
//
// Number.prototype.toLocaleString is left alone on purpose: LavaMoat lockdown
// tames it to toString (SES localeTaming) and freezes Number.prototype.
import { NumberFormat } from '@formatjs/intl-numberformat';

// Lazy require() keeps unused locale data out of startup.
/* eslint-disable @typescript-eslint/no-require-imports, import-x/no-commonjs */

// Metro can't bundle dynamic require paths, so each app language maps to a
// static require. Data for a language is only evaluated when it's first used.
const LOCALE_DATA_LOADERS: Record<string, () => void> = {
  de: () => {
    require('@formatjs/intl-numberformat/locale-data/de.js');
  },
  el: () => {
    require('@formatjs/intl-numberformat/locale-data/el.js');
  },
  en: () => {
    require('@formatjs/intl-numberformat/locale-data/en.js');
  },
  es: () => {
    require('@formatjs/intl-numberformat/locale-data/es.js');
  },
  fil: () => {
    require('@formatjs/intl-numberformat/locale-data/fil.js');
  },
  fr: () => {
    require('@formatjs/intl-numberformat/locale-data/fr.js');
  },
  hi: () => {
    require('@formatjs/intl-numberformat/locale-data/hi.js');
  },
  id: () => {
    require('@formatjs/intl-numberformat/locale-data/id.js');
  },
  ja: () => {
    require('@formatjs/intl-numberformat/locale-data/ja.js');
  },
  ko: () => {
    require('@formatjs/intl-numberformat/locale-data/ko.js');
  },
  pt: () => {
    require('@formatjs/intl-numberformat/locale-data/pt.js');
  },
  ru: () => {
    require('@formatjs/intl-numberformat/locale-data/ru.js');
  },
  tr: () => {
    require('@formatjs/intl-numberformat/locale-data/tr.js');
  },
  vi: () => {
    require('@formatjs/intl-numberformat/locale-data/vi.js');
  },
  zh: () => {
    require('@formatjs/intl-numberformat/locale-data/zh.js');
  },
};

// CLDR files Tagalog under its standard code, Filipino.
const LANGUAGE_ALIASES: Record<string, string> = { tl: 'fil' };

// The repo's TS lib is ES2022, which predates trailingZeroDisplay.
type NumberFormatOptions = Intl.NumberFormatOptions & {
  trailingZeroDisplay?: 'auto' | 'stripIfInteger';
};

let isPolyfilled = false;

/**
 * Loads number-format data for a locale's language. Call it before the app
 * switches to that locale. Unsupported languages fall back to English.
 *
 * @param locale - A locale such as `de`, `pt-BR` or `en_US`.
 */
export function loadIntlNumberFormatLocale(locale: string): void {
  if (!isPolyfilled) {
    return;
  }
  const language = locale.split(/[-_]/)[0].toLowerCase();
  LOCALE_DATA_LOADERS[LANGUAGE_ALIASES[language] ?? language]?.();
}

// The package's own shouldPolyfill() also flags V8 for newer proposals we
// don't use, so check only the gaps Hermes has.
export function hasNativeNumberFormatGaps(): boolean {
  try {
    const currency = (options: NumberFormatOptions, value: number): string =>
      new Intl.NumberFormat('en', { style: 'currency', ...options }).format(
        value,
      );
    return (
      currency({ currency: 'CAD', currencyDisplay: 'narrowSymbol' }, 1) !==
        '$1.00' ||
      currency(
        { currency: 'USD', trailingZeroDisplay: 'stripIfInteger' },
        28,
      ) !== '$28' ||
      currency({ currency: 'USD', notation: 'compact' }, 1_500_000) !==
        '$1.5M' ||
      currency({ currency: 'USD', signDisplay: 'always' }, 5) !== '+$5.00' ||
      typeof Intl.NumberFormat.prototype.formatToParts !== 'function'
    );
  } catch {
    return true;
  }
}

export function installIntlNumberFormatPolyfill(): void {
  if (isPolyfilled || !hasNativeNumberFormatGaps()) {
    return;
  }
  // Lockdown leaves Intl unfrozen, so this works after hardenIntrinsics().
  Object.defineProperty(Intl, 'NumberFormat', {
    value: NumberFormat,
    configurable: true,
    writable: true,
    enumerable: false,
  });
  isPolyfilled = true;
  loadIntlNumberFormatLocale('en');
}

installIntlNumberFormatPolyfill();
