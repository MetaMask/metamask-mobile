import { renderHook } from '@testing-library/react-native';
import {
  usePredictPortfolio,
  type PredictPortfolioModel,
} from '../../../../Predict/hooks/usePredictPortfolio';
import { PolymarketEdgeBlockedError } from '../../../../Predict/providers/polymarket/edgeBlock';
import { usePredictPortfolioValue } from './usePredictPortfolioValue';

jest.mock('../../../../Predict/hooks/usePredictPortfolio');

const mockUsePredictPortfolio = jest.mocked(usePredictPortfolio);

const givenPortfolio = (overrides: Partial<PredictPortfolioModel>) =>
  mockUsePredictPortfolio.mockReturnValue({
    portfolioValue: 0,
    isLoading: false,
    error: null,
    openPositionsError: null,
    claimablePositionsError: null,
    ...overrides,
  } as PredictPortfolioModel);

describe('legacy usePredictPortfolioValue', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it.each([true, false])(
    'reads usePredictPortfolio without live prices (enabled: %s)',
    (enabled) => {
      givenPortfolio({});

      renderHook(() => usePredictPortfolioValue({ enabled }));

      expect(mockUsePredictPortfolio).toHaveBeenCalledWith({
        enabled,
        livePriceUpdates: false,
      });
    },
  );

  it('returns the legacy portfolio value unchanged', () => {
    givenPortfolio({ portfolioValue: 1234.5678 });

    const { result } = renderHook(() =>
      usePredictPortfolioValue({ enabled: true }),
    );

    expect(result.current).toEqual({ status: 'ready', valueUsd: 1234.5678 });
  });

  it('keeps the balance and reports partial when open positions fail', () => {
    givenPortfolio({
      portfolioValue: 60,
      openPositionsError: new Error('Failed to get positions'),
    });

    const { result } = renderHook(() =>
      usePredictPortfolioValue({ enabled: true }),
    );

    expect(result.current).toEqual({ status: 'partial', valueUsd: 60 });
  });

  it('reports partial when only the claimable positions read fails', () => {
    givenPortfolio({
      portfolioValue: 60,
      claimablePositionsError: new Error('Failed to get positions'),
    });

    const { result } = renderHook(() =>
      usePredictPortfolioValue({ enabled: true }),
    );

    expect(result.current).toEqual({ status: 'partial', valueUsd: 60 });
  });

  it('reports ready when the edge block stops the positions reads', () => {
    givenPortfolio({
      portfolioValue: 60,
      openPositionsError: new PolymarketEdgeBlockedError(451),
      claimablePositionsError: new PolymarketEdgeBlockedError(451),
    });

    const { result } = renderHook(() =>
      usePredictPortfolioValue({ enabled: true }),
    );

    expect(result.current).toEqual({ status: 'ready', valueUsd: 60 });
  });

  it('reports partial when an edge-blocked read sits beside a non-block failure', () => {
    givenPortfolio({
      portfolioValue: 60,
      openPositionsError: new PolymarketEdgeBlockedError(451),
      claimablePositionsError: new Error('Failed to get positions'),
    });

    const { result } = renderHook(() =>
      usePredictPortfolioValue({ enabled: true }),
    );

    expect(result.current).toEqual({ status: 'partial', valueUsd: 60 });
  });

  it('remains an error when the balance itself fails, even if positions load', () => {
    givenPortfolio({ portfolioValue: 0, error: new Error('balance failed') });

    const { result } = renderHook(() =>
      usePredictPortfolioValue({ enabled: true }),
    );

    expect(result.current).toEqual({ status: 'error' });
  });

  it.each([
    ['loading', { isLoading: true }, { status: 'loading' }],
    ['an error', { error: new Error('failed') }, { status: 'error' }],
    [
      'an error while loading',
      { error: new Error('failed'), isLoading: true },
      { status: 'error' },
    ],
  ])('drops the value for %s', (_case, overrides, expected) => {
    givenPortfolio({ portfolioValue: 60, ...overrides });

    const { result } = renderHook(() =>
      usePredictPortfolioValue({ enabled: true }),
    );

    expect(result.current).toEqual(expected);
  });
});
