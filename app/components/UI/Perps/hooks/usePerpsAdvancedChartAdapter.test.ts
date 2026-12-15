import { renderHook } from '@testing-library/react-native';
import { CandlePeriod, TimeDuration } from '@metamask/perps-controller';
import { usePerpsStream } from '../providers/PerpsStreamManager';
import { usePerpsAdvancedChartAdapter } from './usePerpsAdvancedChartAdapter';

jest.mock('../providers/PerpsStreamManager', () => ({
  usePerpsStream: jest.fn(),
}));

jest.mock('../../../../core/SDKConnect/utils/DevLogger', () => ({
  __esModule: true,
  default: { log: jest.fn() },
}));

const mockUsePerpsStream = usePerpsStream as jest.MockedFunction<
  typeof usePerpsStream
>;

const setup = () => {
  const prewarmCandles = jest.fn().mockResolvedValue(undefined);
  const subscribe = jest.fn().mockReturnValue(jest.fn());
  mockUsePerpsStream.mockReturnValue({
    candles: { prewarmCandles, subscribe, fetchHistoricalCandles: jest.fn() },
  } as unknown as ReturnType<typeof usePerpsStream>);
  return { prewarmCandles, subscribe };
};

describe('usePerpsAdvancedChartAdapter prewarm', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('prewarms a year of candles so the chart needs no second request', () => {
    const { prewarmCandles } = setup();

    renderHook(() =>
      usePerpsAdvancedChartAdapter({
        symbol: 'BTC',
        interval: CandlePeriod.OneDay,
        visibleCandleCount: 30,
      }),
    );

    expect(prewarmCandles).toHaveBeenCalledWith(
      'BTC',
      CandlePeriod.OneDay,
      TimeDuration.YearToDate,
      false,
      undefined,
    );
  });

  it('prewarms only the selected interval and passes the provider', () => {
    const { prewarmCandles } = setup();

    renderHook(() =>
      usePerpsAdvancedChartAdapter({
        symbol: 'ETH',
        interval: CandlePeriod.OneHour,
        visibleCandleCount: 30,
        providerId: 'lighter',
      }),
    );

    expect(prewarmCandles).toHaveBeenCalledTimes(1);
    expect(prewarmCandles).toHaveBeenCalledWith(
      'ETH',
      CandlePeriod.OneHour,
      TimeDuration.YearToDate,
      false,
      'lighter',
    );
  });

  it('does not prewarm without a symbol', () => {
    const { prewarmCandles } = setup();

    renderHook(() =>
      usePerpsAdvancedChartAdapter({
        symbol: '',
        interval: CandlePeriod.OneDay,
        visibleCandleCount: 30,
      }),
    );

    expect(prewarmCandles).not.toHaveBeenCalled();
  });
});
