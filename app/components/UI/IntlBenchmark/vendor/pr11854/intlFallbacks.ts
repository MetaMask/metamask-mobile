import {
  NARROW_CURRENCY_SYMBOL_OVERRIDES,
  NARROW_CURRENCY_SYMBOLS,
} from './narrowCurrencySymbols';

/**
 * Some JavaScript engines, notably Hermes in React Native, ship an
 * `Intl.NumberFormat` that ignores or breaks options the formatters use:
 * `currencyDisplay: 'narrowSymbol'`, `notation: 'compact'`, `signDisplay`, and
 * half-away-from-zero rounding. Each option is checked once by looking at real
 * output, and only the broken ones are rebuilt here. Engines that get them
 * right, such as V8, always take the native path.
 */

export type NumberFormatValue = number | bigint | `${number}`;

export type GetNumberFormat = (
  locale: string,
  options: Intl.NumberFormatOptions,
) => Intl.NumberFormat;

type IntlSupport = {
  narrowSymbol: boolean;
  compactNumber: boolean;
  compactCurrency: boolean;
  signDisplay: boolean;
  halfExpandRounding: boolean;
};

type SignState = 'none' | 'minus' | 'plus';

type SymbolReplacement = {
  from: string;
  to: string;
};

type Affixes = {
  prefix: string;
  suffix: string;
};

type Split = Affixes & {
  core: string;
};

/** A decimal number as `digits × 10^-scale`, kept exact as a string. */
type Decimal = {
  digits: string;
  scale: number;
};

const COMPACT_SUFFIXES = ['', 'K', 'M', 'B', 'T'];

const DIGIT_OPTION_KEYS = [
  'minimumIntegerDigits',
  'minimumFractionDigits',
  'maximumFractionDigits',
  'minimumSignificantDigits',
  'maximumSignificantDigits',
  'useGrouping',
] as const;

// Currencies whose symbol is a symbol character in most locales, used to find
// the space a locale's pattern puts between a currency symbol and the number.
const PATTERN_REFERENCE_CURRENCIES = ['EUR', 'GBP', 'USD', 'JPY', 'INR'];

const NBSP = ' ';
// Only a value whose last non-zero digit is 5 can be an exact tie.
const TIE_CANDIDATE = /5\.?0*$|e/iu;
const REGION_SUBTAG = /^(?:[A-Za-z]{2}|\d{3})$/u;
const DIGIT = /\p{Nd}/u;
const LAST_DIGIT = /\p{Nd}(?=[^\p{Nd}]*$)/u;
const MINUS_SIGN = /[-−]/u;
const BIDI_MARKS = /[؜‎‏]/gu;
const LEADING_SPACE = /^[\s  ]*/u;
const TRAILING_SPACE = /[\s  ]*$/u;
const ONLY_SPACE = /^[\s  ]*$/u;
const NOT_SYMBOL_OR_SPACE = /[^\p{S}\p{Z}]/u;
const SYMBOL_CHARACTER = /\p{S}/u;

const LANGUAGE_ALIASES: Record<string, string> = { tl: 'fil', no: 'nb' };

const affixCache: Record<string, Affixes> = {};
const patternGapCache: Record<string, string> = {};
const resolvedFractionDigitsCache = new WeakMap<Intl.NumberFormat, number>();
const narrowReplacementCache: Record<string, SymbolReplacement | undefined> =
  {};
let intlSupport: IntlSupport | undefined;

/**
 * Run a support check, treating a thrown error as "not supported".
 *
 * @param check - Returns true when the runtime output is correct.
 * @returns Whether the check passed.
 */
function passes(check: () => boolean): boolean {
  try {
    return check();
  } catch {
    return false;
  }
}

/**
 * Check, once, which `Intl.NumberFormat` options this runtime gets right.
 *
 * @returns The support flags.
 */
function getIntlSupport(): IntlSupport {
  intlSupport ??= {
    narrowSymbol: passes(
      () =>
        new Intl.NumberFormat('en', {
          style: 'currency',
          currency: 'CAD',
          currencyDisplay: 'narrowSymbol',
        }).format(1) === '$1.00',
    ),
    compactNumber: passes(
      () =>
        new Intl.NumberFormat('en', { notation: 'compact' }).format(
          1_500_000,
        ) === '1.5M',
    ),
    compactCurrency: passes(
      () =>
        new Intl.NumberFormat('en', {
          style: 'currency',
          currency: 'USD',
          notation: 'compact',
        }).format(1_500_000) === '$1.5M',
    ),
    signDisplay: passes(
      () =>
        new Intl.NumberFormat('en', { signDisplay: 'exceptZero' }).format(5) ===
        '+5',
    ),
    halfExpandRounding: passes(
      () =>
        new Intl.NumberFormat('en', { maximumFractionDigits: 2 }).format(
          0.125,
        ) === '0.13',
    ),
  };
  return intlSupport;
}

/**
 * Parse the absolute value of a number, bigint, or numeric string into an
 * exact decimal without trailing zeros, using the shortest round-trip form for
 * numbers.
 *
 * @param value - The value to parse.
 * @returns The absolute value as a decimal.
 */
function toDecimal(value: NumberFormatValue | string): Decimal {
  let text = String(value).trim().replace(/^[-+]/u, '');
  let exponent = 0;
  const exponentIndex = text.search(/e/iu);
  if (exponentIndex !== -1) {
    exponent = Number(text.slice(exponentIndex + 1));
    text = text.slice(0, exponentIndex);
  }
  const [integer, fraction = ''] = text.split('.');
  const digits = `${integer}${fraction}`.replace(/^0+/u, '');
  const significant = digits.replace(/0+$/u, '');
  return {
    digits: significant || '0',
    scale: fraction.length - exponent - (digits.length - significant.length),
  };
}

/**
 * Write a decimal back out as a plain numeric string.
 *
 * @param decimal - The decimal.
 * @returns The value, for example `0.125` or `1500000`.
 */
function fromDecimal(decimal: Decimal): string {
  const { digits, scale } = decimal;
  if (scale <= 0) {
    return `${digits}${'0'.repeat(-scale)}`;
  }
  const padded = digits.padStart(scale + 1, '0');
  return `${padded.slice(0, -scale)}.${padded.slice(-scale)}`;
}

/**
 * Add one to a string of decimal digits.
 *
 * @param digits - The digits, for example `199`.
 * @returns The incremented digits, for example `200`.
 */
function incrementDigits(digits: string): string {
  const result = digits.split('');
  for (let index = result.length - 1; index >= 0; index--) {
    if (result[index] !== '9') {
      result[index] = String(Number(result[index]) + 1);
      return result.join('');
    }
    result[index] = '0';
  }
  return `1${result.join('')}`;
}

/**
 * Round a decimal to a number of fraction digits, half away from zero, which
 * is what `Intl.NumberFormat` does by default.
 *
 * @param decimal - The decimal to round.
 * @param fractionDigits - Digits to keep after the point. Negative values round
 * to tens, hundreds, and so on.
 * @returns The rounded decimal.
 */
function roundDecimal(decimal: Decimal, fractionDigits: number): Decimal {
  const { digits, scale } = decimal;
  if (scale <= fractionDigits) {
    return decimal;
  }
  const keep = digits.length - (scale - fractionDigits);
  const firstDropped = keep >= 0 ? digits.charAt(keep) : '0';
  let kept = keep > 0 ? digits.slice(0, keep) : '0';
  if (firstDropped >= '5') {
    kept = incrementDigits(kept);
  }
  return {
    digits: kept.replace(/^0+(?=\d)/u, ''),
    scale: fractionDigits,
  };
}

/**
 * Count the digits before the point, or the position of the first significant
 * digit for values below one (0 for 0.1, -1 for 0.01).
 *
 * @param decimal - The decimal.
 * @returns The magnitude.
 */
function getMagnitude(decimal: Decimal): number {
  const { digits, scale } = decimal;
  return digits === '0' ? 1 : digits.length - scale;
}

/**
 * Check whether a decimal is zero.
 *
 * @param decimal - The decimal.
 * @returns True for zero.
 */
function isZeroDecimal(decimal: Decimal): boolean {
  return /^0*$/u.test(decimal.digits);
}

/**
 * Check whether options set significant digits, which take priority over
 * fraction digits.
 *
 * @param options - The number format options.
 * @returns True when significant digits are set.
 */
function usesSignificantDigits(options: Intl.NumberFormatOptions): boolean {
  return (
    options.minimumSignificantDigits !== undefined ||
    options.maximumSignificantDigits !== undefined
  );
}

/**
 * Get the maximum fraction digits a formatter resolved to, read once per
 * formatter because `resolvedOptions()` builds a new object on every call.
 *
 * @param formatter - The formatter.
 * @returns The maximum fraction digits.
 */
function getResolvedFractionDigits(formatter: Intl.NumberFormat): number {
  let fractionDigits = resolvedFractionDigitsCache.get(formatter);
  if (fractionDigits === undefined) {
    // ECMA-402 defaults maximumFractionDigits to 3 for plain numbers.
    fractionDigits = formatter.resolvedOptions().maximumFractionDigits ?? 3;
    resolvedFractionDigitsCache.set(formatter, fractionDigits);
  }
  return fractionDigits;
}

/**
 * Work out how many fraction digits a formatter rounds a value to.
 *
 * @param decimal - The absolute value being formatted.
 * @param options - The options the formatter was created with.
 * @param formatter - The formatter.
 * @returns The fraction digits to round to.
 */
function getRoundingFractionDigits(
  decimal: Decimal,
  options: Intl.NumberFormatOptions,
  formatter: Intl.NumberFormat,
): number {
  if (usesSignificantDigits(options)) {
    // ECMA-402 defaults maximumSignificantDigits to 21.
    return (options.maximumSignificantDigits ?? 21) - getMagnitude(decimal);
  }
  // Percent multiplies the value by 100 before rounding.
  const percentShift = options.style === 'percent' ? 2 : 0;
  return getResolvedFractionDigits(formatter) + percentShift;
}

/**
 * Split formatted output around its digits, from the first digit to the last.
 *
 * @param text - Formatted output.
 * @returns The text before, the digits part, and the text after. Text without
 * digits ends up in the suffix.
 */
function splitAroundDigits(text: string): Split {
  const start = Math.max(0, text.search(DIGIT));
  const end = text.search(LAST_DIGIT) + 1;
  return {
    prefix: text.slice(0, start),
    core: text.slice(start, end),
    suffix: text.slice(Math.max(start, end)),
  };
}

/**
 * Pick out the options that control digits, for formatting a bare number.
 *
 * @param options - The number format options.
 * @returns Only the digit options.
 */
function pickDigitOptions(
  options: Intl.NumberFormatOptions,
): Intl.NumberFormatOptions {
  const digitOptions: Intl.NumberFormatOptions = {};
  for (const key of DIGIT_OPTION_KEYS) {
    if (options[key] !== undefined) {
      Object.assign(digitOptions, { [key]: options[key] });
    }
  }
  return digitOptions;
}

/**
 * Decide which sign the output shows, following `signDisplay`.
 *
 * @param signDisplay - The requested sign display.
 * @param isNegative - Whether the value is negative, including -0.
 * @param isZero - Whether the value rounds to zero.
 * @returns The sign to show.
 */
function getSignState(
  signDisplay: string,
  isNegative: boolean,
  isZero: boolean,
): SignState {
  switch (signDisplay) {
    case 'never':
      return 'none';
    case 'always':
      return isNegative ? 'minus' : 'plus';
    case 'exceptZero':
      if (isZero) {
        return 'none';
      }
      return isNegative ? 'minus' : 'plus';
    case 'negative':
      return isNegative && !isZero ? 'minus' : 'none';
    default:
      return isNegative ? 'minus' : 'none';
  }
}

/**
 * Look up the narrow symbol for a currency in a locale.
 *
 * @param locale - The locale, for example `pt-BR` or `ja`.
 * @param currency - The ISO 4217 currency code.
 * @returns The narrow symbol, or the code when the locale has none.
 */
export function getNarrowCurrencySymbol(
  locale: string,
  currency: string,
): string {
  const [rawLanguage, ...subtags] = locale.split(/[-_]/u);
  const lowerLanguage = rawLanguage.toLowerCase();
  const language = LANGUAGE_ALIASES[lowerLanguage] ?? lowerLanguage;
  // The region is the first 2-letter or 3-digit subtag, after any script
  // (`zh-Hant-TW`, `sr-Latn-RS`).
  const region = subtags
    .find((subtag) => REGION_SUBTAG.test(subtag))
    ?.toUpperCase();
  const code = currency.toUpperCase();
  return (
    (region
      ? NARROW_CURRENCY_SYMBOL_OVERRIDES[`${language}-${region}`]?.[code]
      : undefined) ??
    NARROW_CURRENCY_SYMBOL_OVERRIDES[language]?.[code] ??
    NARROW_CURRENCY_SYMBOLS[code] ??
    code
  );
}

/**
 * Check whether a currency symbol needs a space before the number, following
 * CLDR currency spacing: anything that isn't a symbol or space character.
 *
 * @param character - The symbol character next to the number, or an empty
 * string.
 * @returns True when a space goes between the symbol and the number.
 */
function needsSpaceNextToNumber(character: string): boolean {
  return NOT_SYMBOL_OR_SPACE.test(character);
}

/**
 * Remove direction marks and surrounding spaces from a currency affix.
 *
 * @param affix - The text before or after the number.
 * @returns The bare symbol text.
 */
function trimAffix(affix: string): string {
  return affix
    .replace(BIDI_MARKS, '')
    .replace(LEADING_SPACE, '')
    .replace(TRAILING_SPACE, '');
}

/**
 * Find the space a locale's own pattern puts between a currency symbol and
 * the number, as opposed to the space added because a symbol ends in a letter.
 *
 * @param getNumberFormat - Returns a cached formatter.
 * @param locale - The locale.
 * @param symbolFirst - Whether the symbol comes before the number.
 * @returns The pattern's space, or an empty string.
 */
function getPatternGap(
  getNumberFormat: GetNumberFormat,
  locale: string,
  symbolFirst: boolean,
): string {
  const key = `${locale}_${String(symbolFirst)}`;
  if (patternGapCache[key] !== undefined) {
    return patternGapCache[key];
  }
  let gap = '';
  for (const currency of PATTERN_REFERENCE_CURRENCIES) {
    const { prefix, suffix } = splitAroundDigits(
      getNumberFormat(locale, { style: 'currency', currency }).format(1),
    );
    const affix = symbolFirst ? prefix : suffix;
    const symbol = trimAffix(affix);
    const nextToNumber = symbolFirst ? symbol.slice(-1) : symbol.slice(0, 1);
    if (SYMBOL_CHARACTER.test(nextToNumber)) {
      gap = symbolFirst
        ? affix.slice(affix.replace(TRAILING_SPACE, '').length)
        : affix.slice(
            0,
            affix.length - affix.replace(LEADING_SPACE, '').length,
          );
      break;
    }
  }
  patternGapCache[key] = gap;
  return gap;
}

/**
 * Swap a currency symbol for its narrow form inside the text on one side of
 * the number, fixing the space between the symbol and the number.
 *
 * @param affix - The text before or after the number.
 * @param symbol - The symbol the runtime printed.
 * @param narrow - The narrow symbol.
 * @param patternGap - The space the locale's pattern puts next to a symbol.
 * @param symbolFirst - Whether the affix comes before the number.
 * @returns The affix with the narrow symbol.
 */
function replaceSymbol(
  affix: string,
  symbol: string,
  narrow: string,
  patternGap: string,
  symbolFirst: boolean,
): string {
  const index = symbolFirst ? affix.lastIndexOf(symbol) : affix.indexOf(symbol);
  if (index === -1) {
    return affix;
  }
  const before = affix.slice(0, index);
  const after = affix.slice(index + symbol.length);
  if (!ONLY_SPACE.test(symbolFirst ? after : before)) {
    return `${before}${narrow}${after}`;
  }
  const nextToNumber = symbolFirst ? narrow.slice(-1) : narrow.slice(0, 1);
  const space =
    patternGap || (needsSpaceNextToNumber(nextToNumber) ? NBSP : '');
  return symbolFirst
    ? `${before}${narrow}${space}`
    : `${space}${narrow}${after}`;
}

/**
 * Swap the currency symbol the runtime printed for the narrow symbol.
 *
 * @param getNumberFormat - Returns a cached formatter.
 * @param locale - The locale.
 * @param options - Currency options, with `currencyDisplay: 'symbol'`.
 * @param affixes - The text around the number.
 * @returns The text around the number with the narrow symbol.
 */
function toNarrowSymbolAffixes(
  getNumberFormat: GetNumberFormat,
  locale: string,
  options: Intl.NumberFormatOptions,
  affixes: Affixes,
): Affixes {
  const reference = splitAroundDigits(
    getNumberFormat(locale, options).format(1),
  );
  const prefixSymbol = trimAffix(reference.prefix);
  const symbolFirst = prefixSymbol !== '';
  const symbol = symbolFirst ? prefixSymbol : trimAffix(reference.suffix);
  const narrow = getNarrowCurrencySymbol(locale, String(options.currency));

  if (symbol === '' || symbol === narrow) {
    return affixes;
  }

  const patternGap = getPatternGap(getNumberFormat, locale, symbolFirst);
  return symbolFirst
    ? {
        prefix: replaceSymbol(affixes.prefix, symbol, narrow, patternGap, true),
        suffix: affixes.suffix,
      }
    : {
        prefix: affixes.prefix,
        suffix: replaceSymbol(
          affixes.suffix,
          symbol,
          narrow,
          patternGap,
          false,
        ),
      };
}

/**
 * Get the text the runtime puts around a number for these options and sign,
 * with the narrow symbol swapped in when needed. Cached per locale, options
 * and sign.
 *
 * @param getNumberFormat - Returns a cached formatter.
 * @param locale - The locale.
 * @param options - Options without `signDisplay` or `notation`.
 * @param signState - The sign to show.
 * @param fixNarrowSymbol - Whether to swap in the narrow symbol.
 * @param compact - Whether a compact suffix applies to the number.
 * @returns The text before and after the number.
 */
function getAffixes(
  getNumberFormat: GetNumberFormat,
  locale: string,
  options: Intl.NumberFormatOptions,
  signState: SignState,
  fixNarrowSymbol: boolean,
  compact: boolean,
): Affixes {
  const key = `${locale}_${JSON.stringify(options)}_${signState}_${String(fixNarrowSymbol)}_${String(compact)}`;
  if (affixCache[key]) {
    return affixCache[key];
  }

  // CLDR compact patterns have no negative form, so the sign goes in front
  // of the positive pattern (`-¥ 1,2K` in Dutch, not `¥ -1,2K`).
  const templateSign = compact ? 'none' : signState;
  // Accounting wraps negatives in parentheses, so a plus sign comes from the
  // standard negative pattern instead (`+$1.00`, not `($1.00)`).
  const templateOptions: Intl.NumberFormatOptions =
    templateSign === 'plus' && options.currencySign === 'accounting'
      ? { ...options, currencySign: 'standard' }
      : options;
  let template = getNumberFormat(locale, templateOptions).format(
    templateSign === 'none' ? 1 : -1,
  );
  if (templateSign === 'plus') {
    template = template.replace(MINUS_SIGN, '+');
  }
  const { prefix, suffix } = splitAroundDigits(template);
  let affixes: Affixes = { prefix, suffix };
  if (fixNarrowSymbol) {
    affixes = toNarrowSymbolAffixes(getNumberFormat, locale, options, affixes);
  }
  if (compact && signState !== 'none') {
    const minus = splitAroundDigits(
      getNumberFormat(locale, {}).format(-1),
    ).prefix;
    const sign = signState === 'plus' ? minus.replace(MINUS_SIGN, '+') : minus;
    affixes = { prefix: `${sign}${affixes.prefix}`, suffix: affixes.suffix };
  }

  affixCache[key] = affixes;
  return affixes;
}

/**
 * Format an absolute value in compact notation (1.5K, 2.3M) by hand, or with
 * the runtime's plain compact numbers when only compact currency is broken.
 *
 * @param getNumberFormat - Returns a cached formatter.
 * @param locale - The locale.
 * @param options - The caller's options.
 * @param decimal - The absolute value.
 * @param useNativeCompactNumber - Whether plain compact numbers work natively.
 * @param fixRounding - Whether to round by hand before formatting.
 * @returns The formatted number without sign or currency, whether it rounds
 * to zero, and whether a compact suffix applies.
 */
function formatCompactCore(
  getNumberFormat: GetNumberFormat,
  locale: string,
  options: Intl.NumberFormatOptions,
  decimal: Decimal,
  useNativeCompactNumber: boolean,
  fixRounding: boolean,
): { core: string; isZero: boolean; isScaled: boolean } {
  const digitOptions = pickDigitOptions(options);
  const hasDigitOptions = Object.keys(digitOptions).some(
    (key) =>
      key.endsWith('FractionDigits') || key.endsWith('SignificantDigits'),
  );
  const magnitude = getMagnitude(decimal);
  let exponentGroup = Math.max(
    0,
    Math.min(COMPACT_SUFFIXES.length - 1, Math.floor((magnitude - 1) / 3)),
  );

  for (;;) {
    const scaled: Decimal = {
      digits: decimal.digits,
      scale: decimal.scale + 3 * exponentGroup,
    };
    let coreOptions: Intl.NumberFormatOptions;
    let fractionDigits: number;
    if (hasDigitOptions) {
      coreOptions = digitOptions;
      fractionDigits = getRoundingFractionDigits(
        scaled,
        digitOptions,
        getNumberFormat(locale, digitOptions),
      );
    } else {
      // Compact's default rounding: two significant digits, but never fewer
      // than the integer digits (1.2K, 12K, 123K).
      const scaledMagnitude = getMagnitude(scaled);
      fractionDigits = scaledMagnitude >= 2 ? 0 : 2 - scaledMagnitude;
      coreOptions = {
        ...digitOptions,
        maximumFractionDigits: Math.max(0, fractionDigits),
      };
    }
    const rounded = roundDecimal(scaled, fractionDigits);
    const roundedValue = Number(fromDecimal(rounded));

    if (roundedValue >= 1000 && exponentGroup < COMPACT_SUFFIXES.length - 1) {
      exponentGroup += 1;
      continue;
    }

    const isZero = isZeroDecimal(rounded);
    const isScaled = exponentGroup > 0;
    if (useNativeCompactNumber) {
      return {
        core: getNumberFormat(locale, {
          ...digitOptions,
          notation: 'compact',
        }).format(Number(fromDecimal(decimal))),
        isZero,
        isScaled,
      };
    }
    const scaledValue = fixRounding
      ? roundedValue
      : Number(fromDecimal(scaled));
    return {
      core: `${getNumberFormat(locale, coreOptions).format(scaledValue)}${COMPACT_SUFFIXES[exponentGroup]}`,
      isZero,
      isScaled,
    };
  }
}

/**
 * Round a value by hand only when it is an exact tie at the rounding digit,
 * such as 0.125 to two decimals. Everything else rounds the same with
 * half-even and half-away-from-zero, so it goes to the runtime untouched.
 *
 * @param value - The value to format.
 * @param options - The formatter's options.
 * @param formatter - The formatter.
 * @returns The value to pass to the formatter.
 */
function roundExactTie(
  value: NumberFormatValue,
  options: Intl.NumberFormatOptions,
  formatter: Intl.NumberFormat,
): NumberFormatValue {
  const text = String(value);
  if (!TIE_CANDIDATE.test(text)) {
    return value;
  }
  const decimal = toDecimal(text);
  const fractionDigits = getRoundingFractionDigits(decimal, options, formatter);
  if (decimal.scale !== fractionDigits + 1 || !decimal.digits.endsWith('5')) {
    return value;
  }
  const rounded = Number(fromDecimal(roundDecimal(decimal, fractionDigits)));
  return text.startsWith('-') ? -rounded : rounded;
}

/**
 * Get the one string replacement that turns the runtime's currency symbol
 * into the narrow symbol, including the space next to the number. Cached per
 * locale and currency.
 *
 * @param getNumberFormat - Returns a cached formatter.
 * @param locale - The locale.
 * @param currency - The ISO 4217 currency code.
 * @returns The text to find and its replacement, or undefined when the
 * runtime's symbol is already the narrow one.
 */
function getNarrowSymbolReplacement(
  getNumberFormat: GetNumberFormat,
  locale: string,
  currency: string,
): SymbolReplacement | undefined {
  const key = `${locale}_${currency}`;
  if (key in narrowReplacementCache) {
    return narrowReplacementCache[key];
  }
  const { prefix, suffix } = splitAroundDigits(
    getNumberFormat(locale, {
      style: 'currency',
      currency,
      currencyDisplay: 'symbol',
    }).format(1),
  );
  const prefixSymbol = trimAffix(prefix);
  const symbolFirst = prefixSymbol !== '';
  const symbol = symbolFirst ? prefixSymbol : trimAffix(suffix);
  const narrow = getNarrowCurrencySymbol(locale, currency);

  let replacement: SymbolReplacement | undefined;
  if (symbol !== '' && symbol !== narrow) {
    const affix = symbolFirst ? prefix : suffix;
    const gap = symbolFirst
      ? affix.slice(affix.replace(TRAILING_SPACE, '').length)
      : affix.slice(0, affix.length - affix.replace(LEADING_SPACE, '').length);
    const nextToNumber = symbolFirst ? narrow.slice(-1) : narrow.slice(0, 1);
    const space =
      getPatternGap(getNumberFormat, locale, symbolFirst) ||
      (needsSpaceNextToNumber(nextToNumber) ? NBSP : '');
    replacement = symbolFirst
      ? { from: `${symbol}${gap}`, to: `${narrow}${space}` }
      : { from: `${gap}${symbol}`, to: `${space}${narrow}` };
  }
  narrowReplacementCache[key] = replacement;
  return replacement;
}

/**
 * Format a value with `Intl.NumberFormat`, rebuilding the options the runtime
 * gets wrong. On runtimes without gaps this is a plain `format` call.
 *
 * @param getNumberFormat - Returns a cached formatter for a locale and options.
 * @param locale - The locale.
 * @param options - The number format options.
 * @param value - The value to format.
 * @returns The formatted value.
 */
export function formatNumberWithFallbacks(
  getNumberFormat: GetNumberFormat,
  locale: string,
  options: Intl.NumberFormatOptions,
  value: NumberFormatValue,
): string {
  const support = getIntlSupport();
  const isCurrency = options.style === 'currency';
  const signDisplay: string = options.signDisplay ?? 'auto';
  const fixCompact =
    options.notation === 'compact' &&
    !(isCurrency ? support.compactCurrency : support.compactNumber);
  const fixNarrowSymbol =
    isCurrency &&
    options.currencyDisplay === 'narrowSymbol' &&
    !support.narrowSymbol;
  const fixSign = signDisplay !== 'auto' && !support.signDisplay;
  const fixRounding = !support.halfExpandRounding;

  if (!fixCompact && !fixNarrowSymbol && !fixSign && !fixRounding) {
    // @ts-expect-error Remove this comment once TypeScript is updated to 5.5+
    return getNumberFormat(locale, options).format(value);
  }

  const { notation } = options;

  if (!fixCompact && !fixSign) {
    // The runtime formats the number. Only exact ties are rounded by hand, and
    // the symbol is swapped with one cached replacement.
    const formatOptions: Intl.NumberFormatOptions = fixNarrowSymbol
      ? { ...options, currencyDisplay: 'symbol' }
      : options;
    const formatter = getNumberFormat(locale, formatOptions);
    const formatted = formatter.format(
      // @ts-expect-error Remove this comment once TypeScript is updated to 5.5+
      fixRounding && notation !== 'compact'
        ? roundExactTie(value, formatOptions, formatter)
        : value,
    );
    if (!fixNarrowSymbol) {
      return formatted;
    }
    const replacement = getNarrowSymbolReplacement(
      getNumberFormat,
      locale,
      String(options.currency),
    );
    return replacement
      ? formatted.replace(replacement.from, replacement.to)
      : formatted;
  }

  // Compact or sign is broken: rebuild the output around the bare number.
  const baseOptions: Intl.NumberFormatOptions = { ...options };
  delete baseOptions.signDisplay;
  delete baseOptions.notation;
  if (fixNarrowSymbol) {
    baseOptions.currencyDisplay = 'symbol';
  }
  const decimal = toDecimal(value);
  const isNegative =
    typeof value === 'bigint'
      ? value < 0n
      : Number(value) < 0 || Object.is(Number(value), -0);

  let core: string;
  let isZero: boolean;
  let isScaled = false;
  if (notation === 'compact') {
    // Native compact output is used as the number whenever it works, with the
    // sign and currency symbol rebuilt around it.
    ({ core, isZero, isScaled } = formatCompactCore(
      getNumberFormat,
      locale,
      baseOptions,
      decimal,
      !fixCompact || support.compactNumber,
      fixRounding,
    ));
  } else {
    const formatter = getNumberFormat(locale, baseOptions);
    const rounded = roundDecimal(
      decimal,
      getRoundingFractionDigits(decimal, baseOptions, formatter),
    );
    isZero = isZeroDecimal(rounded);
    const absoluteValue = fixRounding
      ? Number(fromDecimal(rounded))
      : Number(fromDecimal(decimal));
    core = splitAroundDigits(formatter.format(absoluteValue)).core;
  }

  const { prefix, suffix } = getAffixes(
    getNumberFormat,
    locale,
    baseOptions,
    getSignState(signDisplay, isNegative, isZero),
    fixNarrowSymbol,
    isScaled,
  );
  return `${prefix}${core}${suffix}`;
}
