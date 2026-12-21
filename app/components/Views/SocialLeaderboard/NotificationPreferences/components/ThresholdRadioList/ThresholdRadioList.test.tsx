import I18n from '../../../../../../../locales/i18n';
import { formatThreshold } from './ThresholdRadioList';

describe('formatThreshold', () => {
  const originalLocale = I18n.locale;

  afterEach(() => {
    I18n.locale = originalLocale;
  });

  it('formats a whole amount in the given currency', () => {
    expect(formatThreshold(1000, 'usd')).toBe('$1,000');
    expect(formatThreshold(500, 'EUR')).toBe('€500');
  });

  it('defaults to USD', () => {
    expect(formatThreshold(10, undefined)).toBe('$10');
  });

  it('follows the app language rather than the device language', () => {
    I18n.locale = 'de';

    expect(formatThreshold(1000, 'EUR')).toBe('1.000 €');
  });
});
