import I18n from '../../../../../locales/i18n';
import { selectCurrentCurrency } from '../../../../selectors/currencyRateController';
import {
  formatCardAmount,
  formatNetworkFeeLabel,
  formatNetworkFeeUsd,
} from './cardTransactionAmount';

jest.mock('../../../../selectors/currencyRateController', () => ({
  selectCurrentCurrency: jest.fn(),
}));

const mockSelectCurrentCurrency = jest.mocked(selectCurrentCurrency);

jest.mock('../../../../../locales/i18n', () => ({
  __esModule: true,
  default: { locale: 'en-US', translations: { en: {}, de: {} } },
}));

const withLocale = <Result>(locale: string, run: () => Result): Result => {
  const originalLocale = I18n.locale;
  I18n.locale = locale;
  try {
    return run();
  } finally {
    I18n.locale = originalLocale;
  }
};

describe('formatCardAmount', () => {
  it('formats a USD amount with a narrow dollar symbol', () => {
    const result = formatCardAmount({ value: '11.95', currency: 'USD' });

    expect(result).toBe('$11.95');
  });

  it('formats a BRL amount with a reais symbol', () => {
    const result = formatCardAmount({ value: '61.35', currency: 'BRL' });

    expect(result).toBe('R$61.35');
  });

  it('prefixes a debit amount with a minus sign', () => {
    const result = formatCardAmount({ value: '11.95', currency: 'USD' }, true);

    expect(result).toBe('-$11.95');
  });

  it('prefixes a credit amount with a plus sign', () => {
    const result = formatCardAmount({ value: '5.00', currency: 'USD' }, false);

    expect(result).toBe('+$5.00');
  });

  it('falls back to value and currency code when Intl rejects the currency', () => {
    const result = formatCardAmount(
      { value: '10.00', currency: 'INVALID' },
      true,
    );

    expect(result).toBe('-10.00 INVALID');
  });

  it('omits a sign when isDebit is omitted', () => {
    const result = formatCardAmount({ value: '3.00', currency: 'USD' });

    expect(result).toBe('$3.00');
  });

  it('falls back to raw value and currency for non-numeric amounts', () => {
    const result = formatCardAmount({ value: 'n/a', currency: 'USD' }, true);

    expect(result).toBe('-n/a USD');
  });

  it('keeps the unsigned fallback when Intl rejects the currency and isDebit is omitted', () => {
    const result = formatCardAmount({ value: '10.00', currency: 'INVALID' });

    expect(result).toBe('10.00 INVALID');
  });

  it('shows the amount without a code when the API sends no currency', () => {
    const amount = { value: '12.5', currency: 'USD' };
    Reflect.deleteProperty(amount, 'currency');

    expect(formatCardAmount(amount, true)).toBe('-12.5');
  });

  it('keeps token amounts as sent and applies only its own sign', () => {
    expect(formatCardAmount({ value: '1234.5', currency: 'USDC' }, true)).toBe(
      '-1234.5 USDC',
    );
    expect(formatCardAmount({ value: '-5', currency: 'USDC' }, false)).toBe(
      '+5 USDC',
    );
  });

  it('keeps the decimals of a three-letter crypto code', () => {
    expect(formatCardAmount({ value: '0.000123', currency: 'ETH' }, true)).toBe(
      '-0.000123 ETH',
    );
  });

  it('formats a token amount the API sent as a number', () => {
    const amount = JSON.parse('{"value":12.5,"currency":"USDC"}');

    expect(formatCardAmount(amount, true)).toBe('-12.5 USDC');
  });
});

describe('formatNetworkFeeLabel', () => {
  it('returns undefined when feeAmount is undefined', () => {
    expect(formatNetworkFeeLabel(undefined)).toBeUndefined();
  });

  it('formats a numeric fee to two decimal places with the currency code', () => {
    const result = formatNetworkFeeLabel({ value: '0.02', currency: 'USDC' });

    expect(result).toBe('0.02 USDC');
  });

  it('rounds to two decimal places', () => {
    const result = formatNetworkFeeLabel({ value: '1.5', currency: 'USDC' });

    expect(result).toBe('1.50 USDC');
  });

  it('renders <0.01 when the fee is below the minimum displayable amount', () => {
    const result = formatNetworkFeeLabel({ value: '0.005', currency: 'USDC' });

    expect(result).toBe('<0.01 USDC');
  });

  it('renders <0.01 for a zero fee', () => {
    const result = formatNetworkFeeLabel({ value: '0', currency: 'USDC' });

    expect(result).toBe('<0.01 USDC');
  });

  it('falls back to the raw value string when the value is not numeric', () => {
    const result = formatNetworkFeeLabel({ value: 'n/a', currency: 'USDC' });

    expect(result).toBe('n/a USDC');
  });

  it('uses the assetSymbol override when provided', () => {
    const result = formatNetworkFeeLabel(
      { value: '0.02', currency: 'USD' },
      'mUSD',
    );

    expect(result).toBe('0.02 mUSD');
  });

  it('falls back to feeAmount.currency when assetSymbol is omitted', () => {
    const result = formatNetworkFeeLabel({ value: '0.02', currency: 'USDC' });

    expect(result).toBe('0.02 USDC');
  });
});

describe('formatNetworkFeeUsd', () => {
  it('returns undefined when feeAmount is undefined', () => {
    expect(formatNetworkFeeUsd(undefined)).toBeUndefined();
  });

  it('formats a USD fee with a dollar symbol', () => {
    expect(formatNetworkFeeUsd({ value: '0.02', currency: 'USDC' })).toBe(
      '$0.02',
    );
    expect(formatNetworkFeeUsd({ value: '1.5', currency: 'USDC' })).toBe(
      '$1.50',
    );
  });

  it('renders <$0.01 when the fee is below one cent', () => {
    expect(formatNetworkFeeUsd({ value: '0.005', currency: 'USDC' })).toBe(
      '<$0.01',
    );
    expect(formatNetworkFeeUsd({ value: '0', currency: 'USDC' })).toBe(
      '<$0.01',
    );
  });

  it('falls back to the raw value string when the value is not numeric', () => {
    expect(formatNetworkFeeUsd({ value: 'n/a', currency: 'USDC' })).toBe(
      'n/a USD',
    );
  });

  describe('when the user currency is not USD', () => {
    beforeEach(() => {
      mockSelectCurrentCurrency.mockReturnValue('cad');
    });

    afterEach(() => {
      mockSelectCurrentCurrency.mockReset();
    });

    it('names the dollar on the fee', () => {
      const result = formatNetworkFeeUsd({ value: '1.5', currency: 'USDC' });

      expect(result).toBe('US$1.50');
    });

    it('names the dollar on the one cent floor', () => {
      const result = formatNetworkFeeUsd({ value: '0.005', currency: 'USDC' });

      expect(result).toBe('<US$0.01');
    });
  });
});

describe('in another app language and currency', () => {
  it('formats EUR card amounts with the euro symbol', () => {
    expect(formatCardAmount({ value: '12.5', currency: 'EUR' }, true)).toBe(
      '-€12.50',
    );
    expect(
      withLocale('de', () =>
        formatCardAmount({ value: '1234.5', currency: 'EUR' }, true),
      ),
    ).toBe('-1.234,50\u00a0€');
  });

  it('formats USD card amounts in German', () => {
    expect(
      withLocale('de', () =>
        formatCardAmount({ value: '11.95', currency: 'usd' }, false),
      ),
    ).toBe('+11,95\u00a0$');
  });

  it('formats card network fees in German, keeping the tiny-fee floor', () => {
    withLocale('de', () => {
      expect(formatNetworkFeeLabel({ value: '0.123', currency: 'USDC' })).toBe(
        '0,12 USDC',
      );
      expect(formatNetworkFeeLabel({ value: '0.004', currency: 'USDC' })).toBe(
        '<0,01 USDC',
      );
    });
  });

  it('keeps the Money activity fee in US dollars to match its headline', () => {
    withLocale('de', () => {
      expect(formatNetworkFeeUsd({ value: '0.004', currency: 'USDC' })).toBe(
        '<$0.01',
      );
      expect(formatNetworkFeeUsd({ value: '1234.5', currency: 'USDC' })).toBe(
        '$1,234.50',
      );
    });
  });

  it('formats token amounts in German', () => {
    expect(
      withLocale('de', () =>
        formatCardAmount({ value: '1234.5', currency: 'USDC' }, true),
      ),
    ).toBe('-1234,5 USDC');
  });
});
