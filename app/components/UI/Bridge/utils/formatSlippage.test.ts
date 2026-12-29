import I18n from '../../../../../locales/i18n';
import { formatSlippage } from './formatSlippage';

describe('formatSlippage', () => {
  const originalLocale = I18n.locale;

  afterEach(() => {
    I18n.locale = originalLocale;
  });

  it.each([
    { slippage: '2', expected: '2%' },
    { slippage: '0.5', expected: '0.5%' },
    { slippage: '0.125', expected: '0.125%' },
    { slippage: '0.005', expected: '0.005%' },
    { slippage: '0', expected: '0%' },
  ])('formats $slippage as $expected', ({ slippage, expected }) => {
    I18n.locale = 'en';

    const result = formatSlippage(slippage);

    expect(result).toBe(expected);
  });

  it('uses the app language for the decimal separator and percent sign', () => {
    I18n.locale = 'de';

    const result = formatSlippage('0.125');

    expect(result).toBe('0,125 %');
  });

  it('returns the raw value when the slippage is not a number', () => {
    I18n.locale = 'en';

    const result = formatSlippage('abc');

    expect(result).toBe('abc%');
  });
});
