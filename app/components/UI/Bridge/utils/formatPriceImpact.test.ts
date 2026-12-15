import I18n from '../../../../../locales/i18n';
import { formatPriceImpact } from './formatPriceImpact';

jest.mock('../../../../../locales/i18n', () => ({
  locale: 'en-US',
  translations: { en: {}, de: {} },
}));

describe('formatPriceImpact', () => {
  afterEach(() => {
    (I18n as { locale: string }).locale = 'en-US';
  });

  it.each([
    { priceImpact: undefined, expected: '0%' },
    { priceImpact: null, expected: '0%' },
    { priceImpact: '', expected: '0%' },
    { priceImpact: '0', expected: '0%' },
    { priceImpact: 'abc', expected: '0%' },
  ])('returns "0%" for $priceImpact', ({ priceImpact, expected }) => {
    const result = formatPriceImpact(priceImpact);

    expect(result).toBe(expected);
  });

  it.each(['-0.015', -0.03])(
    'returns "0%" for the negative fraction %s',
    (priceImpact) => {
      const result = formatPriceImpact(priceImpact);

      expect(result).toBe('0%');
    },
  );

  it.each([
    { priceImpact: '0.025', expected: '2.5%' },
    { priceImpact: '0.0314', expected: '3.14%' },
    { priceImpact: 0.05, expected: '5%' },
    { priceImpact: '15.0', expected: '1,500%' },
    { priceImpact: '0.0001', expected: '0.01%' },
  ])(
    'formats the fraction $priceImpact as $expected',
    ({ priceImpact, expected }) => {
      const result = formatPriceImpact(priceImpact);

      expect(result).toBe(expected);
    },
  );

  it('shows a positive impact below 0.01% as "<0.01%"', () => {
    const result = formatPriceImpact('0.00004');

    expect(result).toBe('<0.01%');
  });

  it('formats in the app language', () => {
    (I18n as { locale: string }).locale = 'de-DE';

    const result = formatPriceImpact('0.025');

    expect(result).toBe('2,5 %');
  });
});
