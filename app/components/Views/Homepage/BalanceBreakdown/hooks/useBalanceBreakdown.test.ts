import { renderHook } from '@testing-library/react-hooks';
import { useBalanceBreakdown } from './useBalanceBreakdown';
import { useTokensSlice } from './slices/useTokensSlice';
import { useMoneySlice } from './slices/useMoneySlice';
import { usePerpsSlice } from './slices/usePerpsSlice';
import { usePredictSlice } from './slices/usePredictSlice';
import { useCollectiblesSlice } from './slices/useCollectiblesSlice';
import { useDefiSlice } from './slices/useDefiSlice';

const mockUseTokensSlice = jest.mocked(useTokensSlice);
const mockUseMoneySlice = jest.mocked(useMoneySlice);
const mockUsePerpsSlice = jest.mocked(usePerpsSlice);
const mockUsePredictSlice = jest.mocked(usePredictSlice);
const mockUseDefiSlice = jest.mocked(useDefiSlice);
jest.mock('./slices/useCollectiblesSlice', () => ({
  useCollectiblesSlice: jest.fn(),
}));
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
jest.mock('./useFiatNormalizer', () => ({
  useFiatNormalizer: () => ({
    toUserCurrency: (v: number) => v,
    userCurrency: 'USD',
  }),
}));

function makeSlice(
  key: 'tokens' | 'money' | 'perps' | 'predict' | 'defi' | 'collectibles',
  valueFiat: number,
  status: import('../types').SliceStatus = 'ready',
) {
  return {
    key,
    isVisible: true,
    valueFiat,
    percentOfTotal: 0,
    status,
  };
}

describe('useBalanceBreakdown', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest
      .mocked(useCollectiblesSlice)
      .mockReturnValue(makeSlice('collectibles', 0, 'ineligible'));
    mockUseTokensSlice.mockReturnValue(
      makeSlice('tokens', 50000) as ReturnType<typeof useTokensSlice>,
    );
    mockUseMoneySlice.mockReturnValue(
      makeSlice('money', 0) as ReturnType<typeof useMoneySlice>,
    );
    mockUsePerpsSlice.mockReturnValue(
      makeSlice('perps', 30000) as ReturnType<typeof usePerpsSlice>,
    );
    mockUsePredictSlice.mockReturnValue(
      makeSlice('predict', 20000) as ReturnType<typeof usePredictSlice>,
    );
    mockUseDefiSlice.mockReturnValue(
      makeSlice('defi', 10000) as ReturnType<typeof useDefiSlice>,
    );
  });

  it('includes insured collection value in the total and allocation', () => {
    jest
      .mocked(useCollectiblesSlice)
      .mockReturnValue(makeSlice('collectibles', 500));
    const { result } = renderHook(() => useBalanceBreakdown());
    expect(result.current.hero.totalFiat).toBe(110500);
    expect(result.current.slices.collectibles.percentOfTotal).toBeCloseTo(
      500 / 110500,
    );
  });

  it('computes totalFiat as sum of all eligible slice values', () => {
    const { result } = renderHook(() => useBalanceBreakdown());
    // 50000 + 30000 + 20000 + 10000 = 110000
    expect(result.current.hero.totalFiat).toBe(110000);
    expect(result.current.hero.isPartiallyLoaded).toBe(false);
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
    mockUseTokensSlice.mockReturnValue(
      makeSlice('tokens', 100) as ReturnType<typeof useTokensSlice>,
    );
    mockUsePerpsSlice.mockReturnValue(
      makeSlice('perps', 0) as ReturnType<typeof usePerpsSlice>,
    );
    mockUsePredictSlice.mockReturnValue(
      makeSlice('predict', 0) as ReturnType<typeof usePredictSlice>,
    );
    mockUseDefiSlice.mockReturnValue(
      makeSlice('defi', -25) as ReturnType<typeof useDefiSlice>,
    );

    const { result } = renderHook(() => useBalanceBreakdown());

    expect(result.current.hero.totalFiat).toBe(75);
    expect(result.current.slices.tokens.percentOfTotal).toBe(1);
    expect(result.current.slices.defi.percentOfTotal).toBe(0);
  });

  it('excludes ineligible slices from total', () => {
    mockUsePerpsSlice.mockReturnValue(
      makeSlice('perps', 30000, 'ineligible') as ReturnType<
        typeof usePerpsSlice
      >,
    );
    const { result } = renderHook(() => useBalanceBreakdown());
    // 50000 + 20000 + 10000 = 80000
    expect(result.current.hero.totalFiat).toBe(80000);
  });

  it('aggregates only ready values', () => {
    mockUsePerpsSlice.mockReturnValue(
      makeSlice('perps', 30000, 'loading') as ReturnType<typeof usePerpsSlice>,
    );
    const { result } = renderHook(() => useBalanceBreakdown());
    expect(result.current.hero.totalFiat).toBe(80000);
    expect(result.current.slices.perps.percentOfTotal).toBe(0);
  });

  it('keeps the hero ready when another eligible slice is still loading', () => {
    mockUsePerpsSlice.mockReturnValue(
      makeSlice('perps', 30000, 'loading') as ReturnType<typeof usePerpsSlice>,
    );
    const { result } = renderHook(() => useBalanceBreakdown());
    expect(result.current.hero.status).toBe('ready');
    expect(result.current.hero.isPartiallyLoaded).toBe(true);
  });

  it('marks a ready hero as incomplete without loading when a slice errors', () => {
    mockUsePerpsSlice.mockReturnValue(
      makeSlice('perps', 0, 'error') as ReturnType<typeof usePerpsSlice>,
    );

    const { result } = renderHook(() => useBalanceBreakdown());

    expect(result.current.hero.status).toBe('ready');
    expect(result.current.hero.isPartiallyLoaded).toBe(false);
    expect(result.current.hero.hasErroredSlice).toBe(true);
    expect(result.current.hero.totalFiat).toBe(80000);
  });

  it('keeps a zero-value hero loading while an eligible slice is unresolved', () => {
    mockUseTokensSlice.mockReturnValue(
      makeSlice('tokens', 0) as ReturnType<typeof useTokensSlice>,
    );
    mockUseMoneySlice.mockReturnValue(
      makeSlice('money', 0, 'ineligible') as ReturnType<typeof useMoneySlice>,
    );
    mockUsePerpsSlice.mockReturnValue(
      makeSlice('perps', 0, 'loading') as ReturnType<typeof usePerpsSlice>,
    );
    mockUsePredictSlice.mockReturnValue(
      makeSlice('predict', 0, 'ineligible') as ReturnType<
        typeof usePredictSlice
      >,
    );
    mockUseDefiSlice.mockReturnValue(
      makeSlice('defi', 0, 'ineligible') as ReturnType<typeof useDefiSlice>,
    );

    const { result } = renderHook(() => useBalanceBreakdown());

    expect(result.current.hero.totalFiat).toBe(0);
    expect(result.current.hero.status).toBe('loading');
  });

  it('hero status is loading when all eligible slices are loading', () => {
    mockUseTokensSlice.mockReturnValue(
      makeSlice('tokens', 0, 'loading') as ReturnType<typeof useTokensSlice>,
    );
    mockUseMoneySlice.mockReturnValue(
      makeSlice('money', 0, 'loading') as ReturnType<typeof useMoneySlice>,
    );
    mockUsePerpsSlice.mockReturnValue(
      makeSlice('perps', 0, 'loading') as ReturnType<typeof usePerpsSlice>,
    );
    mockUsePredictSlice.mockReturnValue(
      makeSlice('predict', 0, 'loading') as ReturnType<typeof usePredictSlice>,
    );
    mockUseDefiSlice.mockReturnValue(
      makeSlice('defi', 0, 'loading') as ReturnType<typeof useDefiSlice>,
    );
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
    } as ReturnType<typeof useTokensSlice>);
    mockUsePerpsSlice.mockReturnValue(
      makeSlice('perps', 30_000) as ReturnType<typeof usePerpsSlice>,
    );
    mockUsePerpsSlice.mockReturnValue({
      ...makeSlice('perps', 30_000),
      value1dAgoFiat: 29_500,
    } as ReturnType<typeof usePerpsSlice>);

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
    } as ReturnType<typeof useTokensSlice>);
    mockUsePerpsSlice.mockReturnValue(
      makeSlice('perps', 30_000) as ReturnType<typeof usePerpsSlice>,
    );
    mockUsePerpsSlice.mockReturnValue({
      ...makeSlice('perps', 30_000),
      value1dAgoFiat: 0,
    } as ReturnType<typeof usePerpsSlice>);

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
    } as ReturnType<typeof useTokensSlice>);
    mockUsePerpsSlice.mockReturnValue(
      makeSlice('perps', 30_000) as ReturnType<typeof usePerpsSlice>,
    );
    mockUsePerpsSlice.mockReturnValue({
      ...makeSlice('perps', 30_000),
      value1dAgoFiat: 0,
    } as ReturnType<typeof usePerpsSlice>);

    const { result } = renderHook(() => useBalanceBreakdown());
    expect(result.current.hero.delta?.amount).toBe(100);
  });
});
