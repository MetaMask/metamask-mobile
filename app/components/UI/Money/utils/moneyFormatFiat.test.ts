import { BigNumber } from 'bignumber.js';
import { formatWithThreshold } from '../../../../util/assets';
import { getLocaleLanguageCode } from '../../../hooks/useFormatters';
import { AssetType } from '../../../Views/confirmations/types/token';
import { MONEY_DEFAULT_FIAT_CURRENCY } from '../constants/fiat';
import {
  formatSignedUsd,
  floorFiatForDisplay,
  floorToCents,
  formatSignedUsdWithThreshold,
  moneyFormatFiat,
  moneyFormatUsd,
  moneyFormatUsdBalance,
  moneySafeTokenFiatCurrency,
} from './moneyFormatFiat';

jest.mock('../../../../util/assets', () => ({
  formatWithThreshold: jest.fn(),
}));

jest.mock('../../../hooks/useFormatters', () => ({
  getLocaleLanguageCode: jest.fn(),
}));

describe('moneyFormatFiat', () => {
  const mockFormatWithThreshold = jest.mocked(formatWithThreshold);
  const mockGetLocaleLanguageCode = jest.mocked(getLocaleLanguageCode);

  beforeEach(() => {
    jest.clearAllMocks();
    mockGetLocaleLanguageCode.mockReturnValue('en');
    mockFormatWithThreshold.mockReturnValue('formatted');
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('delegates to formatWithThreshold with locale from getLocaleLanguageCode', () => {
    mockGetLocaleLanguageCode.mockReturnValue('fr');

    moneyFormatFiat(new BigNumber(42), 'usd');

    expect(mockFormatWithThreshold).toHaveBeenCalledWith(42, 0.01, 'fr', {
      style: 'currency',
      currency: 'usd',
    });
  });

  it('passes the numeric value from BigNumber.toNumber()', () => {
    moneyFormatFiat(new BigNumber('99.99'), 'eur');

    expect(mockFormatWithThreshold).toHaveBeenCalledWith(99.99, 0.01, 'en', {
      style: 'currency',
      currency: 'eur',
    });
  });

  it('uses the provided ISO currency code in format options', () => {
    moneyFormatFiat(new BigNumber(5), 'gbp');

    expect(mockFormatWithThreshold).toHaveBeenCalledWith(5, 0.01, 'en', {
      style: 'currency',
      currency: 'gbp',
    });
  });

  it('returns the string produced by formatWithThreshold', () => {
    mockFormatWithThreshold.mockReturnValue('£10.00');

    const result = moneyFormatFiat(new BigNumber(10), 'gbp');

    expect(result).toBe('£10.00');
  });

  describe('dust collapse — sub-cent values pass 0 to formatWithThreshold', () => {
    it('collapses 0.000001 to 0', () => {
      moneyFormatFiat(new BigNumber(0.000001), 'usd');

      expect(mockFormatWithThreshold).toHaveBeenCalledWith(0, 0.01, 'en', {
        style: 'currency',
        currency: 'usd',
      });
    });

    it('collapses 0.004 to 0', () => {
      moneyFormatFiat(new BigNumber(0.004), 'usd');

      expect(mockFormatWithThreshold).toHaveBeenCalledWith(0, 0.01, 'en', {
        style: 'currency',
        currency: 'usd',
      });
    });

    it('collapses 0.005 to 0', () => {
      moneyFormatFiat(new BigNumber(0.005), 'usd');

      expect(mockFormatWithThreshold).toHaveBeenCalledWith(0, 0.01, 'en', {
        style: 'currency',
        currency: 'usd',
      });
    });

    it('collapses 0.0099 to 0', () => {
      moneyFormatFiat(new BigNumber(0.0099), 'usd');

      expect(mockFormatWithThreshold).toHaveBeenCalledWith(0, 0.01, 'en', {
        style: 'currency',
        currency: 'usd',
      });
    });

    it('collapses negative sub-cent -0.001 to 0', () => {
      moneyFormatFiat(new BigNumber(-0.001), 'usd');

      expect(mockFormatWithThreshold).toHaveBeenCalledWith(0, 0.01, 'en', {
        style: 'currency',
        currency: 'usd',
      });
    });

    it('does not collapse exactly 0.01', () => {
      moneyFormatFiat(new BigNumber(0.01), 'usd');

      expect(mockFormatWithThreshold).toHaveBeenCalledWith(0.01, 0.01, 'en', {
        style: 'currency',
        currency: 'usd',
      });
    });

    it('does not collapse values above one cent', () => {
      moneyFormatFiat(new BigNumber(0.05), 'usd');

      expect(mockFormatWithThreshold).toHaveBeenCalledWith(0.05, 0.01, 'en', {
        style: 'currency',
        currency: 'usd',
      });
    });
  });

  describe('moneyFormatUsd', () => {
    it('always formats as USD with en-US locale, ignoring the user locale', () => {
      mockGetLocaleLanguageCode.mockReturnValue('de');

      moneyFormatUsd(new BigNumber(1234.56));

      expect(mockFormatWithThreshold).toHaveBeenCalledWith(
        1234.56,
        0.01,
        'en-US',
        {
          style: 'currency',
          currency: 'USD',
        },
      );
    });

    it('collapses sub-cent dust to 0', () => {
      moneyFormatUsd(new BigNumber(-0.004));

      expect(mockFormatWithThreshold).toHaveBeenCalledWith(0, 0.01, 'en-US', {
        style: 'currency',
        currency: 'USD',
      });
    });

    it('returns the string produced by formatWithThreshold', () => {
      mockFormatWithThreshold.mockReturnValue('$1,234.56');

      expect(moneyFormatUsd(new BigNumber(1234.56))).toBe('$1,234.56');
    });
  });

  describe('formatSignedUsd', () => {
    it('preserves sub-cent values by default', () => {
      const result = formatSignedUsd(0.001);

      expect(result).toBe('+$0.001');
    });

    it('collapses sub-cent values when precision is disabled', () => {
      mockFormatWithThreshold.mockReturnValue('$0.00');

      const result = formatSignedUsd(0.001, { preserveSubCent: false });

      expect(result).toBe('+$0.00');
    });

    it('formats negative sub-cent values without a negative sign when precision is disabled', () => {
      mockFormatWithThreshold.mockReturnValue('$0.00');

      const result = formatSignedUsd(-0.001, { preserveSubCent: false });

      expect(result).toBe('$0.00');
    });

    it('formats positive sub-cent values as a signed less-than-cent amount', () => {
      const result = formatSignedUsdWithThreshold(0.001);

      expect(result).toBe('+<$0.01');
    });
  });

  describe('moneySafeTokenFiatCurrency', () => {
    const makeToken = (
      fiat?: Partial<NonNullable<AssetType['fiat']>>,
    ): Pick<AssetType, 'fiat'> => ({ fiat: fiat as AssetType['fiat'] });

    it('returns the token fiat currency when present', () => {
      const token = makeToken({ balance: 100, currency: 'eur' });

      const result = moneySafeTokenFiatCurrency(token);

      expect(result).toBe('eur');
    });

    it('falls back to the Money default when token.fiat is undefined', () => {
      const token = makeToken(undefined);

      const result = moneySafeTokenFiatCurrency(token);

      expect(result).toBe(MONEY_DEFAULT_FIAT_CURRENCY);
    });

    it('falls back to the Money default when token.fiat.currency is undefined', () => {
      const token = makeToken({ balance: 100 });

      const result = moneySafeTokenFiatCurrency(token);

      expect(result).toBe(MONEY_DEFAULT_FIAT_CURRENCY);
    });

    it('falls back to the Money default when token is undefined', () => {
      const result = moneySafeTokenFiatCurrency(undefined);

      expect(result).toBe(MONEY_DEFAULT_FIAT_CURRENCY);
    });

    it('falls back to the Money default when token is null', () => {
      const result = moneySafeTokenFiatCurrency(null);

      expect(result).toBe(MONEY_DEFAULT_FIAT_CURRENCY);
    });
  });

  describe('moneyFormatUsdBalance', () => {
    it('floors sub-cent fractions so 4.989989 formats as 4.98 instead of rounding up to 4.99', () => {
      moneyFormatUsdBalance(new BigNumber('4.989989'));

      expect(mockFormatWithThreshold).toHaveBeenCalledWith(
        4.98,
        0.01,
        'en-US',
        {
          style: 'currency',
          currency: 'USD',
        },
      );
    });

    it('keeps exact cent amounts unchanged', () => {
      moneyFormatUsdBalance(new BigNumber('4.99'));

      expect(mockFormatWithThreshold).toHaveBeenCalledWith(
        4.99,
        0.01,
        'en-US',
        {
          style: 'currency',
          currency: 'USD',
        },
      );
    });

    it('collapses sub-cent balances to 0', () => {
      moneyFormatUsdBalance(new BigNumber('0.009999'));

      expect(mockFormatWithThreshold).toHaveBeenCalledWith(0, 0.01, 'en-US', {
        style: 'currency',
        currency: 'USD',
      });
    });
  });

  describe('floorFiatForDisplay', () => {
    it('floors a converted number to cents', () => {
      expect(floorFiatForDisplay(4.989989, 'USD').toNumber()).toBe(4.98);
    });

    it('strips binary float noise before flooring (0.7 + 0.1 gives 0.80)', () => {
      expect(floorFiatForDisplay(0.7 + 0.1, 'USD').toNumber()).toBe(0.8);
    });

    it('floors to whole units for JPY', () => {
      expect(floorFiatForDisplay(749.99, 'JPY').toNumber()).toBe(749);
    });
  });

  describe('floorToCents', () => {
    it.each([
      ['4.989989', 'USD', 4.98],
      ['-4.989989', 'USD', -4.99],
      ['4.5', 'USD', 4.5],
      ['4.99', 'USD', 4.99],
      ['749.99', 'JPY', 749],
      ['749.99', 'KRW', 749],
    ])('floors %s (%s) to %s', (input, currency, expected) => {
      expect(floorToCents(new BigNumber(input), currency).toNumber()).toBe(
        expected,
      );
    });
  });
});
