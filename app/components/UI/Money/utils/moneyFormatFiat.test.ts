import { BigNumber } from 'bignumber.js';
import { formatWithThreshold } from '../../../../util/assets';
import { selectCurrentCurrency } from '../../../../selectors/currencyRateController';
import { getLocaleLanguageCode } from '../../../hooks/useFormatters';
import { AssetType } from '../../../Views/confirmations/types/token';
import { MONEY_DEFAULT_FIAT_CURRENCY } from '../constants/fiat';
import {
  formatSignedUsd,
  formatSignedUsdWithThreshold,
  moneyFormatFiat,
  moneyFormatUsd,
  moneySafeTokenFiatCurrency,
} from './moneyFormatFiat';

jest.mock('../../../../util/assets', () => ({
  formatWithThreshold: jest.fn(),
}));

jest.mock('../../../hooks/useFormatters', () => ({
  ...jest.requireActual<typeof import('../../../hooks/useFormatters')>(
    '../../../hooks/useFormatters',
  ),
  getLocaleLanguageCode: jest.fn(),
}));

jest.mock('../../../../selectors/currencyRateController', () => ({
  selectCurrentCurrency: jest.fn(),
}));

describe('moneyFormatFiat', () => {
  const mockFormatWithThreshold = jest.mocked(formatWithThreshold);
  const mockGetLocaleLanguageCode = jest.mocked(getLocaleLanguageCode);
  const mockSelectCurrentCurrency = jest.mocked(selectCurrentCurrency);

  beforeEach(() => {
    jest.clearAllMocks();
    mockGetLocaleLanguageCode.mockReturnValue('en');
    mockFormatWithThreshold.mockReturnValue('formatted');
    mockSelectCurrentCurrency.mockReturnValue('usd');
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
    it('formats dollars with en-US number layout, ignoring the user locale', () => {
      mockGetLocaleLanguageCode.mockReturnValue('de');

      const result = moneyFormatUsd(new BigNumber(1234.56));

      expect(result).toBe('$1,234.56');
    });

    it('collapses sub-cent dust to 0', () => {
      const result = moneyFormatUsd(new BigNumber(-0.004));

      expect(result).toBe('$0.00');
    });

    it('keeps the minus sign on a negative amount', () => {
      const result = moneyFormatUsd(new BigNumber(-5));

      expect(result).toBe('-$5.00');
    });

    it('returns an empty string when the value is not a number', () => {
      const result = moneyFormatUsd(new BigNumber(NaN));

      expect(result).toBe('');
    });

    it.each(['cad', 'aud', 'eur', 'ETH'])(
      'names the dollar when the user currency is %s',
      (userCurrency) => {
        mockSelectCurrentCurrency.mockReturnValue(userCurrency);

        const result = moneyFormatUsd(new BigNumber(1234.56));

        expect(result).toBe('US$1,234.56');
      },
    );
  });

  describe('formatSignedUsd', () => {
    it('preserves sub-cent values by default', () => {
      const result = formatSignedUsd(0.001);

      expect(result).toBe('+$0.001');
    });

    it('shows zero with no sign when a sub-cent value collapses and precision is disabled', () => {
      const result = formatSignedUsd(0.001, { preserveSubCent: false });

      expect(result).toBe('$0.00');
    });

    it('formats negative sub-cent values without a negative sign when precision is disabled', () => {
      const result = formatSignedUsd(-0.001, { preserveSubCent: false });

      expect(result).toBe('$0.00');
    });

    it.each([
      { amount: 0.001, expected: '+<$0.01' },
      { amount: -0.001, expected: '-<$0.01' },
      { amount: 12.5, expected: '+$12.50' },
      { amount: -12.5, expected: '-$12.50' },
      { amount: 0, expected: '$0.00' },
    ])(
      'formats $amount as $expected with the less-than-cent floor',
      ({ amount, expected }) => {
        const result = formatSignedUsdWithThreshold(amount);

        expect(result).toBe(expected);
      },
    );

    it.each([
      { amount: 12.5, expected: '+$12.50' },
      { amount: -12.5, expected: '-$12.50' },
      { amount: -0.004, expected: '-$0.004' },
      { amount: 0, expected: '$0.00' },
    ])('formats $amount as $expected', ({ amount, expected }) => {
      const result = formatSignedUsd(amount);

      expect(result).toBe(expected);
    });

    it.each([
      { amount: 12.5, expected: '+US$12.50' },
      { amount: 0.001, expected: '+US$0.001' },
      { amount: -12.5, expected: '-US$12.50' },
    ])(
      'names the dollar for a CAD user: $amount is $expected',
      ({ amount, expected }) => {
        mockSelectCurrentCurrency.mockReturnValue('cad');

        const result = formatSignedUsd(amount);

        expect(result).toBe(expected);
      },
    );

    it('names the dollar in the less-than-cent amount for a CAD user', () => {
      mockSelectCurrentCurrency.mockReturnValue('cad');

      const result = formatSignedUsdWithThreshold(0.001);

      expect(result).toBe('+<US$0.01');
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
});
