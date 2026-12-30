import { generatePriceTicks } from '../../../../UI/Charts/PriceAxis';
import { formatSheetAxisMarketCap, formatSheetAxisPrice } from './axisLabels';
import I18n from '../../../../../../locales/i18n';

const labelsFor = (
  min: number,
  max: number,
  format: typeof formatSheetAxisPrice,
): string[] => {
  const ticks = generatePriceTicks(min, max);
  return ticks.values.map((value) => format(value, ticks));
};

describe('formatSheetAxisPrice', () => {
  it('labels a perp price range like the header', () => {
    const labels = labelsFor(66.2, 67.9, formatSheetAxisPrice);

    expect(labels).toEqual(['$66.5', '$67', '$67.5']);
  });

  it('labels a four-figure range without trailing zeros', () => {
    const labels = labelsFor(1655, 1712, formatSheetAxisPrice);

    expect(labels).toEqual([
      '$1,660',
      '$1,670',
      '$1,680',
      '$1,690',
      '$1,700',
      '$1,710',
    ]);
  });

  it('keeps tight sub-cent levels distinct', () => {
    const labels = labelsFor(0.00000345, 0.000003451, formatSheetAxisPrice);

    expect(new Set(labels).size).toBe(labels.length);
    expect(labels[0]).toBe('$0.0₅345');
  });
});

describe('formatSheetAxisMarketCap', () => {
  it('labels round market caps in millions', () => {
    const labels = labelsFor(1_120_000, 1_380_000, formatSheetAxisMarketCap);

    expect(labels).toEqual(['$1.15M', '$1.2M', '$1.25M', '$1.3M', '$1.35M']);
  });

  it('switches unit when the range crosses a bucket', () => {
    const labels = labelsFor(800_000, 1_200_000, formatSheetAxisMarketCap);

    expect(labels).toEqual(['$800K', '$900K', '$1M', '$1.1M', '$1.2M']);
  });

  it('labels billions', () => {
    const labels = labelsFor(1.31e9, 1.48e9, formatSheetAxisMarketCap);

    expect(labels).toEqual(['$1.35B', '$1.4B', '$1.45B']);
  });

  it('keeps ticks distinct on a nearly flat chart', () => {
    const labels = labelsFor(
      123_455_000,
      123_459_000,
      formatSheetAxisMarketCap,
    );

    expect(labels).toEqual([
      '$123.455M',
      '$123.456M',
      '$123.457M',
      '$123.458M',
      '$123.459M',
    ]);
  });

  it('falls back to the header format under one thousand', () => {
    const ticks = generatePriceTicks(500, 700);

    const label = formatSheetAxisMarketCap(600, ticks);

    expect(label).toBe('$600.00');
  });

  it('uses the app language', () => {
    const originalLocale = I18n.locale;
    I18n.locale = 'de';

    const labels = labelsFor(1_120_000, 1_380_000, formatSheetAxisMarketCap);

    I18n.locale = originalLocale;
    expect(labels).toEqual([
      '1,15\u00a0Mio.\u00a0$',
      '1,2\u00a0Mio.\u00a0$',
      '1,25\u00a0Mio.\u00a0$',
      '1,3\u00a0Mio.\u00a0$',
      '1,35\u00a0Mio.\u00a0$',
    ]);
  });

  it('keeps ticks distinct in languages that group by \u4e07 and \u5104', () => {
    const originalLocale = I18n.locale;
    I18n.locale = 'ja';

    const labels = labelsFor(121e6, 125e6, formatSheetAxisMarketCap);

    I18n.locale = originalLocale;
    expect(labels).toEqual([
      '$1.21\u5104',
      '$1.22\u5104',
      '$1.23\u5104',
      '$1.24\u5104',
      '$1.25\u5104',
    ]);
  });
});
