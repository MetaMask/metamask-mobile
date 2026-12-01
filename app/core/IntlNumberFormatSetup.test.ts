type SetupModule = typeof import('./IntlNumberFormatSetup');

const NativeNumberFormat = Intl.NumberFormat;
const nativeToLocaleString = Number.prototype.toLocaleString;

const loadSetupModule = (): SetupModule => {
  let setupModule: SetupModule | undefined;
  jest.isolateModules(() => {
    setupModule = jest.requireActual<SetupModule>('./IntlNumberFormatSetup');
  });
  if (!setupModule) {
    throw new Error('IntlNumberFormatSetup did not load');
  }
  return setupModule;
};

// Mimics Hermes ignoring narrowSymbol. A plain class, not a jest spy, because
// the global test setup restores spies after each test.
class HermesLikeNumberFormat extends NativeNumberFormat {
  constructor(locales?: string | string[], options?: Intl.NumberFormatOptions) {
    super(locales, { ...options, currencyDisplay: 'symbol' });
  }
}

const setIntlNumberFormat = (value: Intl.NumberFormatConstructor): void => {
  Object.defineProperty(Intl, 'NumberFormat', {
    value,
    configurable: true,
    writable: true,
  });
};

const loadSetupModuleWithHermesGap = (): SetupModule => {
  setIntlNumberFormat(HermesLikeNumberFormat);
  return loadSetupModule();
};

const formatCurrency = (
  locale: string,
  currency: string,
  value: number,
  options: Intl.NumberFormatOptions = {},
): string =>
  new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
    ...options,
  }).format(value);

describe('IntlNumberFormatSetup', () => {
  describe('when the runtime has no gaps', () => {
    it('keeps the native Intl.NumberFormat', () => {
      const { hasNativeNumberFormatGaps, loadIntlNumberFormatLocale } =
        loadSetupModule();

      loadIntlNumberFormatLocale('de');

      expect(hasNativeNumberFormatGaps()).toBe(false);
      expect(Intl.NumberFormat).toBe(NativeNumberFormat);
    });
  });

  describe('when the runtime has a gap', () => {
    let setupModule: SetupModule;

    beforeAll(() => {
      setupModule = loadSetupModuleWithHermesGap();
    });

    afterAll(() => {
      setIntlNumberFormat(NativeNumberFormat);
    });

    it('replaces Intl.NumberFormat only', () => {
      expect(Intl.NumberFormat).not.toBe(NativeNumberFormat);
      expect(Intl.NumberFormat).not.toBe(HermesLikeNumberFormat);
      expect(Number.prototype.toLocaleString).toBe(nativeToLocaleString);
    });

    it('formats the options Hermes ignores', () => {
      expect(
        formatCurrency('en', 'CAD', 1234.5, {
          currencyDisplay: 'narrowSymbol',
        }),
      ).toBe('$1,234.50');
      expect(
        formatCurrency('en', 'USD', 1_500_000, { notation: 'compact' }),
      ).toBe('$1.5M');
      expect(formatCurrency('en', 'USD', 5, { signDisplay: 'always' })).toBe(
        '+$5.00',
      );
    });

    it('falls back to English until a language is loaded', () => {
      expect(new Intl.NumberFormat('ko').resolvedOptions().locale).toMatch(
        /^en(-|$)/,
      );
    });

    it('loads the language of a full locale', () => {
      setupModule.loadIntlNumberFormatLocale('de-DE');

      expect(formatCurrency('de', 'EUR', 1234.5)).toBe('1.234,50\u00a0€');
    });

    it('loads Filipino data for Tagalog', () => {
      setupModule.loadIntlNumberFormatLocale('tl');

      expect(new Intl.NumberFormat('fil').resolvedOptions().locale).toBe('fil');
    });

    it('ignores languages without data', () => {
      expect(() => setupModule.loadIntlNumberFormatLocale('xx')).not.toThrow();
      expect(new Intl.NumberFormat('xx').resolvedOptions().locale).toMatch(
        /^en(-|$)/,
      );
    });
  });
});
