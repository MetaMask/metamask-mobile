import { renderHook } from '@testing-library/react-native';
import BigNumber from 'bignumber.js';
import { moneyFormatFiat } from '../../Money/utils/moneyFormatFiat';
import useMoneyAccountBalance from '../../Money/hooks/useMoneyAccountBalance';
import {
  selectCurrencyRates,
  selectCurrentCurrency,
} from '../../../../selectors/currencyRateController';
import { useBridgeMoneyAccountBalance } from './useBridgeMoneyAccountBalance';

jest.mock('react-redux', () => ({
  useSelector: (selector: (state?: unknown) => unknown) => selector(undefined),
}));

jest.mock('../../../../selectors/currencyRateController', () => ({
  selectCurrentCurrency: jest.fn(),
  selectCurrencyRates: jest.fn(),
}));

jest.mock('../../Money/hooks/useMoneyAccountBalance', () => ({
  __esModule: true,
  default: jest.fn(),
}));

const mockSelectCurrentCurrency = jest.mocked(selectCurrentCurrency);
const mockSelectCurrencyRates = jest.mocked(selectCurrencyRates);
const mockUseMoneyAccountBalance = jest.mocked(useMoneyAccountBalance);

describe('useBridgeMoneyAccountBalance', () => {
  beforeEach(() => {
    mockUseMoneyAccountBalance.mockReturnValue({
      tokenTotal: new BigNumber(10),
      withdrawableMusd: new BigNumber(4),
    } as ReturnType<typeof useMoneyAccountBalance>);
    mockSelectCurrencyRates.mockReturnValue({});
  });

  it('keeps the mUSD amount when the selected currency is USD', () => {
    mockSelectCurrentCurrency.mockReturnValue('usd');

    const { result } = renderHook(() => useBridgeMoneyAccountBalance());

    expect(result.current.currency).toBe('usd');
    expect(result.current.totalFiat?.toString()).toBe('10');
    expect(result.current.withdrawableFiat?.toString()).toBe('4');
    expect(result.current.totalFiatFormatted).toBe(
      moneyFormatFiat(new BigNumber(10), 'usd'),
    );
  });

  it('converts the mUSD amount into the selected currency', () => {
    const usdToFiatRate = 2000 / 2160;
    const totalFiat = new BigNumber(10).multipliedBy(usdToFiatRate);
    mockSelectCurrentCurrency.mockReturnValue('eur');
    mockSelectCurrencyRates.mockReturnValue({
      ETH: {
        conversionRate: 2000,
        usdConversionRate: 2160,
        conversionDate: Date.now(),
      },
    });

    const { result } = renderHook(() => useBridgeMoneyAccountBalance());

    expect(result.current.totalFiat?.toString()).toBe(totalFiat.toString());
    expect(result.current.withdrawableFiat?.toString()).toBe(
      new BigNumber(4).multipliedBy(usdToFiatRate).toString(),
    );
    // 10 * (2000 / 2160) = 9.259259... floors to 9.25; 4 * (2000 / 2160) = 3.7037... floors to 3.70.
    expect(result.current.totalFiatFormatted).toBe(
      moneyFormatFiat(new BigNumber('9.25'), 'eur'),
    );
    expect(result.current.withdrawableFiatFormatted).toBe(
      moneyFormatFiat(new BigNumber('3.70'), 'eur'),
    );
    expect(result.current.tokenTotal?.toString()).toBe('10');
  });

  it('floors converted balances to whole units for zero-decimal currencies like JPY', () => {
    mockUseMoneyAccountBalance.mockReturnValue({
      tokenTotal: new BigNumber('7.4999'),
      withdrawableMusd: new BigNumber('3.9999'),
    } as ReturnType<typeof useMoneyAccountBalance>);
    mockSelectCurrentCurrency.mockReturnValue('jpy');
    mockSelectCurrencyRates.mockReturnValue({
      ETH: {
        conversionRate: 100000,
        usdConversionRate: 1000,
        conversionDate: Date.now(),
      },
    });

    const { result } = renderHook(() => useBridgeMoneyAccountBalance());

    // 7.4999 * 100 = 749.99 floors to 749; 3.9999 * 100 = 399.99 floors to 399.
    expect(result.current.totalFiatFormatted).toBe(
      moneyFormatFiat(new BigNumber('749'), 'jpy'),
    );
    expect(result.current.withdrawableFiatFormatted).toBe(
      moneyFormatFiat(new BigNumber('399'), 'jpy'),
    );
  });

  it('omits the fiat amount when the selected currency has no rate', () => {
    mockSelectCurrentCurrency.mockReturnValue('eur');

    const { result } = renderHook(() => useBridgeMoneyAccountBalance());

    expect(result.current.totalFiat).toBeUndefined();
    expect(result.current.withdrawableFiatFormatted).toBeUndefined();
    expect(result.current.withdrawableMusd?.toString()).toBe('4');
  });
});
