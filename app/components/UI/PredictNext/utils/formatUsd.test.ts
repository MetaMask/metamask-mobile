import I18n from '../../../../../locales/i18n';
import { formatFeeUsd, formatUsd } from './formatUsd';

describe('formatUsd', () => {
  const originalLocale = I18n.locale;

  afterEach(() => {
    I18n.locale = originalLocale;
  });

  it('prefixes a positive amount with a dollar sign', () => {
    expect(formatUsd('20.86')).toBe('$20.86');
  });

  it('keeps the sign before the dollar for negative amounts', () => {
    expect(formatUsd('-1.20')).toBe('-$1.20');
  });

  it('formats zero', () => {
    expect(formatUsd('0.00')).toBe('$0.00');
  });

  it('groups thousands and pads to cents', () => {
    expect(formatUsd('1250.4')).toBe('$1,250.40');
  });

  it('rounds venue precision half up to cents', () => {
    expect(formatUsd('493.5950')).toBe('$493.60');
  });

  it('does not show a minus sign for an amount that rounds to zero', () => {
    expect(formatUsd('-0.001')).toBe('$0.00');
  });

  it('uses the requested decimals', () => {
    expect(formatUsd('0.6', 4)).toBe('$0.6000');
  });

  it('follows the app language', () => {
    I18n.locale = 'de';

    expect(formatUsd('-1250.4')).toBe('-1.250,40\u00a0$');
  });

  it.each(['', 'abc'])('returns a dash for %j', (value) => {
    expect(formatUsd(value)).toBe('—');
  });
});

describe('formatFeeUsd', () => {
  const originalLocale = I18n.locale;

  afterEach(() => {
    I18n.locale = originalLocale;
  });

  it.each(['0.004', '0.005', '0.0099'])(
    'shows a fee under a cent as less than a cent: %s',
    (value) => {
      expect(formatFeeUsd(value)).toBe('<$0.01');
    },
  );

  it.each([
    ['0', '$0.00'],
    ['0.01', '$0.01'],
    ['1.234', '$1.23'],
  ])('formats %s like formatUsd', (value, expected) => {
    expect(formatFeeUsd(value)).toBe(expected);
  });

  it('follows the app language', () => {
    I18n.locale = 'de';

    expect(formatFeeUsd('0.004')).toBe('<0,01\u00a0$');
  });
});
