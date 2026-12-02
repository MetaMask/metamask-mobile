import I18n from '../../../../../locales/i18n';
import { formatUsd } from './formatUsd';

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
});
