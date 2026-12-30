import { renderHook } from '@testing-library/react-hooks';
import { useBalanceBreakdown } from './useBalanceBreakdown';
import { useTokensSlice } from './slices/useTokensSlice';
import { useMoneySlice } from './slices/useMoneySlice';
import { usePerpsSlice } from './slices/usePerpsSlice';
import { usePredictSlice } from './slices/usePredictSlice';
import { useDefiSlice } from './slices/useDefiSlice';
import { useCollectiblesSlice } from './slices/useCollectiblesSlice';
import type { BalanceSlice, SliceKey, SliceStatus } from '../types';

const mockUseTokensSlice = jest.mocked(useTokensSlice);
const mockUseMoneySlice = jest.mocked(useMoneySlice);
const mockUsePerpsSlice = jest.mocked(usePerpsSlice);
const mockUsePredictSlice = jest.mocked(usePredictSlice);
const mockUseDefiSlice = jest.mocked(useDefiSlice);
const mockUseCollectiblesSlice = jest.mocked(useCollectiblesSlice);
// Mock all slice hooks to control their output
jest.mock('./slices/useTokensSlice', () => ({
  useTokensSlice: jest.fn(),
}));
jest.mock('./slices/useMoneySlice', () => ({
  useMoneySlice: jest.fn(),
}));
jest.mock('./slices/usePerpsSlice', () => ({
  usePerpsSlice: jest.fn(),
}));
jest.mock('./slices/usePredictSlice', () => ({
  usePredictSlice: jest.fn(),
}));
jest.mock('./slices/useDefiSlice', () => ({
  useDefiSlice: jest.fn(),
}));
jest.mock('./slices/useCollectiblesSlice', () => ({
  useCollectiblesSlice: jest.fn(),
}));
jest.mock('./useFiatNormalizer', () => ({
  useFiatNormalizer: () => ({
    toUserCurrency: (v: number) => v,
    userCurrency: 'USD',
  }),
}));

function makeSlice(
  key: SliceKey,
  valueFiat: number,
  status: SliceStatus = 'ready',
): BalanceSlice {
  return {
    key,
    isVisible: true,
    valueFiat,
    status,
  };
}

describe('useBalanceBreakdown', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUseTokensSlice.mockReturnValue(makeSlice('tokens', 50000));
    mockUseMoneySlice.mockReturnValue(makeSlice('money', 0));
    mockUsePerpsSlice.mockReturnValue(makeSlice('perps', 30000));
    mockUsePredictSlice.mockReturnValue(makeSlice('predict', 20000));
    mockUseDefiSlice.mockReturnValue(makeSlice('defi', 10000));
    mockUseCollectiblesSlice.mockReturnValue(makeSlice('collectibles', 0));
  });

  it('computes totalFiat as sum of all eligible slice values', () => {
    const { result } = renderHook(() => useBalanceBreakdown());
    // 50000 + 30000 + 20000 + 10000 = 110000
    expect(result.current.hero.totalFiat).toBe(110000);
    expect(result.current.hero.isPartiallyLoaded).toBe(false);
  });

  it('sums the floored row values for the displayed hero total', () => {
    mockUseMoneySlice.mockReturnValue(makeSlice('money', 4.989));
    mockUseTokensSlice.mockReturnValue(makeSlice('tokens', 1.004));
    mockUsePerpsSlice.mockReturnValue(makeSlice('perps', 0));
    mockUsePredictSlice.mockReturnValue(makeSlice('predict', 0));
    mockUseDefiSlice.mockReturnValue(makeSlice('defi', 0));

    const { result } = renderHook(() => useBalanceBreakdown());

    // Raw total 5.993 would floor to 5.99. Rows show 4.98 + 1.00 = 5.98.
    expect(result.current.hero.totalFiat).toBeCloseTo(5.993);
    expect(result.current.hero.displayTotalFiat).toBe(5.98);
  });

  it('does not lose a cent to binary float noise in the displayed total', () => {
    mockUseTokensSlice.mockReturnValue(makeSlice('tokens', 0.7));
    mockUseMoneySlice.mockReturnValue(makeSlice('money', 0.1));
    mockUsePerpsSlice.mockReturnValue(makeSlice('perps', 0));
    mockUsePredictSlice.mockReturnValue(makeSlice('predict', 0));
    mockUseDefiSlice.mockReturnValue(makeSlice('defi', 0));

    const { result } = renderHook(() => useBalanceBreakdown());

    expect(result.current.hero.displayTotalFiat).toBe(0.8);
  });

  it('includes a reported subtotal without marking it as complete or still loading', () => {
    mockUsePerpsSlice.mockReturnValue(makeSlice('perps', 1500, 'partial'));
    const { result } = renderHook(() => useBalanceBreakdown());
    expect(result.current.hero).toMatchObject({
      totalFiat: 81500,
      status: 'partial',
      isPartiallyLoaded: false,
    });
  });

  it('computes percentOfTotal for each slice', () => {
    const { result } = renderHook(() => useBalanceBreakdown());
    const tokens = result.current.slices.tokens;
    // 50000 / 110000 ≈ 0.4545
    expect(tokens.percentOfTotal).toBeCloseTo(50000 / 110000);
  });

  it('excludes debt from the allocation denominator', () => {
    mockUseTokensSlice.mockReturnValue(makeSlice('tokens', 100));
    mockUsePerpsSlice.mockReturnValue(makeSlice('perps', 0));
    mockUsePredictSlice.mockReturnValue(makeSlice('predict', 0));
    mockUseDefiSlice.mockReturnValue(makeSlice('defi', -25));

    const { result } = renderHook(() => useBalanceBreakdown());

    expect(result.current.hero.totalFiat).toBe(75);
    expect(result.current.slices.tokens.percentOfTotal).toBe(1);
    expect(result.current.slices.defi.percentOfTotal).toBe(0);
  });

  it('excludes ineligible slices from total', () => {
    mockUsePerpsSlice.mockReturnValue(makeSlice('perps', 30000, 'ineligible'));
    const { result } = renderHook(() => useBalanceBreakdown());
    // 50000 + 20000 + 10000 = 80000
    expect(result.current.hero.totalFiat).toBe(80000);
  });

  it('aggregates only ready values', () => {
    mockUsePerpsSlice.mockReturnValue(makeSlice('perps', 30000, 'loading'));
    const { result } = renderHook(() => useBalanceBreakdown());
    expect(result.current.hero.totalFiat).toBe(80000);
    expect(result.current.slices.perps.percentOfTotal).toBe(0);
  });

  it('keeps the hero ready when another eligible slice is still loading', () => {
    mockUsePerpsSlice.mockReturnValue(makeSlice('perps', 30000, 'loading'));
    const { result } = renderHook(() => useBalanceBreakdown());
    expect(result.current.hero.status).toBe('ready');
    expect(result.current.hero.isPartiallyLoaded).toBe(true);
  });

  it('marks a ready hero as incomplete without loading when a slice errors', () => {
    mockUsePerpsSlice.mockReturnValue(makeSlice('perps', 0, 'error'));

    const { result } = renderHook(() => useBalanceBreakdown());

    expect(result.current.hero.status).toBe('ready');
    expect(result.current.hero.isPartiallyLoaded).toBe(false);
    expect(result.current.hero.hasErroredSlice).toBe(true);
    expect(result.current.hero.totalFiat).toBe(80000);
  });

  it.each([0, 50])(
    'keeps the $%i wallet total usable and flags only genuine Predictions failures',
    (amount) => {
      mockUseTokensSlice.mockReturnValue(makeSlice('tokens', amount));
      mockUsePerpsSlice.mockReturnValue(makeSlice('perps', 0));
      mockUseDefiSlice.mockReturnValue(makeSlice('defi', 0));
      mockUsePredictSlice.mockReturnValue(
        makeSlice('predict', 0, 'ineligible'),
      );
      const { result, rerender } = renderHook(() => useBalanceBreakdown());
      expect(result.current.hero).toMatchObject({
        status: 'ready',
        totalFiat: amount,
        hasErroredSlice: false,
      });

      mockUsePredictSlice.mockReturnValue(makeSlice('predict', 0, 'error'));
      rerender();
      expect(result.current.hero).toMatchObject({
        status: 'ready',
        totalFiat: amount,
        hasErroredSlice: true,
      });
    },
  );

  it('keeps a zero-value hero loading while an eligible slice is unresolved', () => {
    mockUseTokensSlice.mockReturnValue(makeSlice('tokens', 0));
    mockUseMoneySlice.mockReturnValue(makeSlice('money', 0, 'ineligible'));
    mockUsePerpsSlice.mockReturnValue(makeSlice('perps', 0, 'loading'));
    mockUsePredictSlice.mockReturnValue(makeSlice('predict', 0, 'ineligible'));
    mockUseDefiSlice.mockReturnValue(makeSlice('defi', 0, 'ineligible'));

    const { result } = renderHook(() => useBalanceBreakdown());

    expect(result.current.hero.totalFiat).toBe(0);
    expect(result.current.hero.status).toBe('loading');
  });

  it('hero status is loading when all eligible slices are loading', () => {
    mockUseTokensSlice.mockReturnValue(makeSlice('tokens', 0, 'loading'));
    mockUseMoneySlice.mockReturnValue(makeSlice('money', 0, 'loading'));
    mockUsePerpsSlice.mockReturnValue(makeSlice('perps', 0, 'loading'));
    mockUsePredictSlice.mockReturnValue(makeSlice('predict', 0, 'loading'));
    mockUseDefiSlice.mockReturnValue(makeSlice('defi', 0, 'loading'));
    const { result } = renderHook(() => useBalanceBreakdown());
    expect(result.current.hero.status).toBe('loading');
  });

  it('returns correct userCurrency from normalizer', () => {
    const { result } = renderHook(() => useBalanceBreakdown());
    expect(result.current.hero.userCurrency).toBe('USD');
  });

  it('hero 24h delta combines token change with perps account value change', () => {
    mockUseTokensSlice.mockReturnValue({
      ...makeSlice('tokens', 50_000),
      delta: { amount: 100, percent: 0.002 },
    });
    mockUsePerpsSlice.mockReturnValue(makeSlice('perps', 30_000));
    mockUsePerpsSlice.mockReturnValue({
      ...makeSlice('perps', 30_000),
      value1dAgoFiat: 29_500,
    });

    const { result } = renderHook(() => useBalanceBreakdown());
    // totalFiat = 110000; token +100 + perps +500 = +600
    expect(result.current.hero.delta?.amount).toBeCloseTo(600);
    expect(result.current.hero.delta?.percent).toBeCloseTo(
      600 / (110_000 - 600),
    );
  });

  it('does not mix perps session PnL into the 24h delta when the baseline is missing', () => {
    mockUseTokensSlice.mockReturnValue({
      ...makeSlice('tokens', 50_000),
      delta: { amount: 100, percent: 0.002 },
    });
    mockUsePerpsSlice.mockReturnValue(makeSlice('perps', 30_000));
    mockUsePerpsSlice.mockReturnValue({
      ...makeSlice('perps', 30_000),
      value1dAgoFiat: 0,
    });

    const { result } = renderHook(() => useBalanceBreakdown());
    expect(result.current.hero.delta?.amount).toBe(100);
    expect(result.current.hero.delta?.percent).toBeCloseTo(
      100 / (110_000 - 100),
    );
  });

  it('does not add perps when session PnL is zero and 24h baseline is missing', () => {
    mockUseTokensSlice.mockReturnValue({
      ...makeSlice('tokens', 50_000),
      delta: { amount: 100, percent: 0.002 },
    });
    mockUsePerpsSlice.mockReturnValue(makeSlice('perps', 30_000));
    mockUsePerpsSlice.mockReturnValue({
      ...makeSlice('perps', 30_000),
      value1dAgoFiat: 0,
    });

    const { result } = renderHook(() => useBalanceBreakdown());
    expect(result.current.hero.delta?.amount).toBe(100);
  });
});
