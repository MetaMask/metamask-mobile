import { renderHook } from '@testing-library/react-native';
import {
  usePredictPortfolio,
  type PredictPortfolioModel,
} from '../../../../Predict/hooks/usePredictPortfolio';
import {
  PolymarketEdgeBlockedError,
  markPolymarketEdgeBlocked,
  resetPolymarketEdgeBlockedForTesting,
} from '../../../../Predict/providers/polymarket/edgeBlock';
import { usePredictPortfolioValue } from './usePredictPortfolioValue';

jest.mock('../../../../Predict/hooks/usePredictPortfolio');

let mockEligibilityStatus: string | undefined = 'eligible';

jest.mock('react-redux', () => ({
  ...jest.requireActual('react-redux'),
  useSelector: (selector: (state: unknown) => unknown) =>
    selector({
      engine: {
        backgroundState: {
          PredictController: {
            eligibility: mockEligibilityStatus
              ? { status: mockEligibilityStatus }
              : undefined,
          },
        },
      },
    }),
}));

const mockUsePredictPortfolio = jest.mocked(usePredictPortfolio);

const givenPortfolio = (overrides: Partial<PredictPortfolioModel>): void => {
  mockUsePredictPortfolio.mockReturnValue({
    portfolioValue: 0,
    isLoading: false,
    balanceError: null,
    error: null,
    ...overrides,
  } as PredictPortfolioModel);
};

describe('legacy usePredictPortfolioValue', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    resetPolymarketEdgeBlockedForTesting();
    mockEligibilityStatus = 'eligible';
  });

  afterEach(() => {
    resetPolymarketEdgeBlockedForTesting();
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

  it('keeps positions errors as error when not edge blocked', () => {
    givenPortfolio({
      portfolioValue: 60,
      balanceError: null,
      error: new Error('Failed to get positions'),
    });

    const { result } = renderHook(() =>
      usePredictPortfolioValue({ enabled: true }),
    );

    expect(result.current).toEqual({ status: 'error' });
  });

  it('keeps the balance when positions fail while Polymarket is edge blocked', () => {
    markPolymarketEdgeBlocked();
    givenPortfolio({
      portfolioValue: 60,
      balanceError: null,
      error: new Error(
        'Polymarket request blocked in this region (status 451)',
      ),
    });

    const { result } = renderHook(() =>
      usePredictPortfolioValue({ enabled: true }),
    );

    expect(result.current).toEqual({ status: 'ready', valueUsd: 60 });
  });

  it('returns unavailable for a zero balance when positions fail under an edge block', () => {
    markPolymarketEdgeBlocked();
    givenPortfolio({
      portfolioValue: 0,
      balanceError: null,
      error: new Error(
        'Polymarket request blocked in this region (status 451)',
      ),
    });

    const { result } = renderHook(() =>
      usePredictPortfolioValue({ enabled: true }),
    );

    expect(result.current).toEqual({ status: 'unavailable' });
  });

  it('remains an error when the balance itself fails outside an edge block', () => {
    mockEligibilityStatus = 'ineligible';
    givenPortfolio({
      portfolioValue: 0,
      balanceError: new Error('balance failed'),
    });

    const { result } = renderHook(() =>
      usePredictPortfolioValue({ enabled: true }),
    );

    expect(result.current).toEqual({ status: 'error' });
  });

  it('returns unavailable when the balance read fails while edge blocked', () => {
    markPolymarketEdgeBlocked();
    givenPortfolio({
      portfolioValue: 0,
      balanceError: new Error('balance failed'),
    });

    const { result } = renderHook(() =>
      usePredictPortfolioValue({ enabled: true }),
    );

    expect(result.current).toEqual({ status: 'unavailable' });
  });

  it('continues ignoring a cached edge-block positions error after the latch expires', () => {
    givenPortfolio({
      portfolioValue: 60,
      balanceError: null,
      error: new PolymarketEdgeBlockedError(451),
    });

    const { result } = renderHook(() =>
      usePredictPortfolioValue({ enabled: true }),
    );

    expect(result.current).toEqual({ status: 'ready', valueUsd: 60 });
  });

  it('returns unavailable for a zero balance with cached edge-block errors after the latch expires', () => {
    givenPortfolio({
      portfolioValue: 0,
      balanceError: new PolymarketEdgeBlockedError(451),
      error: new PolymarketEdgeBlockedError(451),
    });

    const { result } = renderHook(() =>
      usePredictPortfolioValue({ enabled: true }),
    );

    expect(result.current).toEqual({ status: 'unavailable' });
  });

  it('returns unavailable for a zero balance when the user is ineligible', () => {
    mockEligibilityStatus = 'ineligible';
    givenPortfolio({ portfolioValue: 0 });

    const { result } = renderHook(() =>
      usePredictPortfolioValue({ enabled: true }),
    );

    expect(result.current).toEqual({ status: 'unavailable' });
  });

  it('still surfaces a positive balance when the user is ineligible', () => {
    mockEligibilityStatus = 'ineligible';
    givenPortfolio({ portfolioValue: 25 });

    const { result } = renderHook(() =>
      usePredictPortfolioValue({ enabled: true }),
    );

    expect(result.current).toEqual({ status: 'ready', valueUsd: 25 });
  });

  it.each([
    ['loading', { isLoading: true }, { status: 'loading' }],
    [
      'a balance error',
      { balanceError: new Error('failed') },
      { status: 'error' },
    ],
    [
      'a balance error while loading',
      { balanceError: new Error('failed'), isLoading: true },
      { status: 'error' },
    ],
    [
      'a positions error',
      { error: new Error('positions failed') },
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
