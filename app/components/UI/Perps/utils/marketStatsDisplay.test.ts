import { TextColor } from '@metamask/design-system-react-native';
import { PERPS_CONSTANTS } from '@metamask/perps-controller';
import I18n from '../../../../../locales/i18n';
import { formatPerpsFiat, PRICE_RANGES_UNIVERSAL } from './formatUtils';
import { formatStatPrice, getFundingRateDisplay } from './marketStatsDisplay';

const PLACEHOLDER = PERPS_CONSTANTS.FallbackPercentageDisplay;

describe('getFundingRateDisplay', () => {
  const originalLocale = I18n.locale;

  afterEach(() => {
    I18n.locale = originalLocale;
  });

  describe('live funding', () => {
    it.each([
      [0.0001, '0.0100%', TextColor.SuccessDefault],
      [-0.0002, '-0.0200%', TextColor.ErrorDefault],
      [0, '0.0000%', TextColor.TextDefault],
    ])('formats %s as %s', (live, text, color) => {
      expect(getFundingRateDisplay(live, undefined)).toStrictEqual({
        text,
        color,
      });
    });

    it('overrides the stats rate', () => {
      expect(getFundingRateDisplay(0.0001, '-0.5000%')).toStrictEqual({
        text: '0.0100%',
        color: TextColor.SuccessDefault,
      });
    });
  });

  describe('stats rate', () => {
    it.each([
      ['0.0100%', TextColor.SuccessDefault],
      ['-0.0100%', TextColor.ErrorDefault],
      ['<0.0001%', TextColor.SuccessDefault],
      ['-<0.0001%', TextColor.ErrorDefault],
      ['0.0000%', TextColor.TextDefault],
    ])('shows %s as is', (rate, color) => {
      expect(getFundingRateDisplay(undefined, rate)).toStrictEqual({
        text: rate,
        color,
      });
    });

    it.each([[undefined], [''], [PLACEHOLDER]])(
      'shows the placeholder, neutral, for %p',
      (rate) => {
        expect(getFundingRateDisplay(undefined, rate)).toStrictEqual({
          text: PLACEHOLDER,
          color: TextColor.TextDefault,
        });
      },
    );

    it('treats a localized zero as neutral', () => {
      I18n.locale = 'de';

      expect(getFundingRateDisplay(undefined, '0,0000%')).toStrictEqual({
        text: '0,0000%',
        color: TextColor.TextDefault,
      });
    });

    it('shows the placeholder, not the localized zero, with no rate', () => {
      I18n.locale = 'de';

      expect(getFundingRateDisplay(undefined, '').text).toBe(PLACEHOLDER);
    });
  });
});

describe('formatStatPrice', () => {
  it.each([[undefined], [''], ['0'], ['-5'], ['abc'], ['Infinity']])(
    'returns a dash for %p',
    (raw) => {
      expect(formatStatPrice(raw)).toBe('-');
    },
  );

  it('formats a valid price', () => {
    expect(formatStatPrice('47490')).toBe(
      formatPerpsFiat(47490, { ranges: PRICE_RANGES_UNIVERSAL }),
    );
  });
});
