import { CandleStreamChannel } from './CandleStreamChannel';
import {
  CandlePeriod,
  PERFORMANCE_CONFIG,
  PERPS_CONSTANTS,
  TimeDuration,
  type CandleData,
} from '@metamask/perps-controller';
import Engine from '../../../../../core/Engine';

const mockGetIsInitialized = jest.fn().mockReturnValue(true);

jest.mock('../../../../../core/Engine');
jest.mock('../../../../../core/SDKConnect/utils/DevLogger');
jest.mock('../../../../../util/Logger');

const mockEngine = Engine as jest.Mocked<typeof Engine>;

describe('CandleStreamChannel', () => {
  let channel: CandleStreamChannel;
  let mockSubscribeToCandles: jest.Mock;
  let mockIsCurrentlyReinitializing: jest.Mock;
  let mockFetchHistoricalCandles: jest.Mock;

  const mockCandleData: CandleData = {
    symbol: 'BTC',
    interval: CandlePeriod.OneHour,
    candles: [
      {
        time: 1700000000000,
        open: '50000',
        high: '51000',
        low: '49000',
        close: '50500',
        volume: '100',
      },
    ],
  };

  beforeEach(() => {
    channel = new CandleStreamChannel(mockGetIsInitialized);
    jest.clearAllMocks();
    jest.useFakeTimers();
    jest.setSystemTime(new Date(1700000060000));
    mockGetIsInitialized.mockReturnValue(true);

    // Setup Engine.context.PerpsController mock
    mockSubscribeToCandles = jest.fn();
    mockIsCurrentlyReinitializing = jest.fn().mockReturnValue(false);
    mockFetchHistoricalCandles = jest.fn();
    mockEngine.context.PerpsController = {
      subscribeToCandles: mockSubscribeToCandles,
      isCurrentlyReinitializing: mockIsCurrentlyReinitializing,
      fetchHistoricalCandles: mockFetchHistoricalCandles,
    } as unknown as typeof mockEngine.context.PerpsController;
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  // Flush the debounce delay used by connect() → deferConnect() (#28141)
  const flushConnectDebounce = () => jest.advanceTimersByTime(500);
  // Flush the deferred WS teardown delay.
  const flushTeardownDelay = () =>
    jest.advanceTimersByTime(PERFORMANCE_CONFIG.CandleTeardownDelayMs);

  describe('Cache Management', () => {
    it('should generate correct cache key', () => {
      const callback = jest.fn();
      mockSubscribeToCandles.mockReturnValue(jest.fn());

      channel.subscribe({
        symbol: 'BTC',
        interval: CandlePeriod.OneHour,
        duration: TimeDuration.OneDay,
        callback,
      });
      flushConnectDebounce();

      expect(mockSubscribeToCandles).toHaveBeenCalledWith(
        expect.objectContaining({
          symbol: 'BTC',
          interval: CandlePeriod.OneHour,
        }),
      );
    });

    it('treats a candle inside the freshness window as the live chart price', () => {
      expect(channel.isChartCacheFresh(mockCandleData)).toBe(true);
      expect(
        channel.isChartCacheFresh(
          mockCandleData,
          mockCandleData.candles[0].time + 3 * 60 * 60 * 1000,
        ),
      ).toBe(false);
    });

    it('should return cached data immediately if available', () => {
      const callback1 = jest.fn();
      const callback2 = jest.fn();

      let capturedCallback: ((data: CandleData) => void) | undefined;
      mockSubscribeToCandles.mockImplementation(({ callback }) => {
        capturedCallback = callback;
        return jest.fn();
      });

      channel.subscribe({
        symbol: 'BTC',
        interval: CandlePeriod.OneHour,
        duration: TimeDuration.OneDay,
        callback: callback1,
      });
      flushConnectDebounce();

      capturedCallback?.(mockCandleData);

      channel.subscribe({
        symbol: 'BTC',
        interval: CandlePeriod.OneHour,
        duration: TimeDuration.OneDay,
        callback: callback2,
      });

      expect(callback1).toHaveBeenCalledWith(mockCandleData);
      expect(callback2).toHaveBeenCalledWith(mockCandleData);
    });

    it('should maintain separate cache for different symbol+interval combinations', () => {
      const btcCallback = jest.fn();
      const ethCallback = jest.fn();

      const mockBtcData: CandleData = { ...mockCandleData, symbol: 'BTC' };
      const mockEthData: CandleData = { ...mockCandleData, symbol: 'ETH' };

      let btcCapturedCallback: ((data: CandleData) => void) | undefined;
      let ethCapturedCallback: ((data: CandleData) => void) | undefined;

      mockSubscribeToCandles.mockImplementation(({ symbol, callback }) => {
        if (symbol === 'BTC') {
          btcCapturedCallback = callback;
        } else if (symbol === 'ETH') {
          ethCapturedCallback = callback;
        }
        return jest.fn();
      });

      channel.subscribe({
        symbol: 'BTC',
        interval: CandlePeriod.OneHour,
        duration: TimeDuration.OneDay,
        callback: btcCallback,
      });
      channel.subscribe({
        symbol: 'ETH',
        interval: CandlePeriod.OneHour,
        duration: TimeDuration.OneDay,
        callback: ethCallback,
      });
      flushConnectDebounce();

      btcCapturedCallback?.(mockBtcData);
      ethCapturedCallback?.(mockEthData);

      expect(btcCallback).toHaveBeenCalledWith(mockBtcData);
      expect(btcCallback).not.toHaveBeenCalledWith(mockEthData);
      expect(ethCallback).toHaveBeenCalledWith(mockEthData);
      expect(ethCallback).not.toHaveBeenCalledWith(mockBtcData);
    });

    it('should clear all cache on clearCache()', () => {
      const callback = jest.fn();

      let capturedCallback: ((data: CandleData) => void) | undefined;
      mockSubscribeToCandles.mockImplementation(({ callback: cb }) => {
        capturedCallback = cb;
        return jest.fn();
      });

      channel.subscribe({
        symbol: 'BTC',
        interval: CandlePeriod.OneHour,
        duration: TimeDuration.OneDay,
        callback,
      });
      flushConnectDebounce();

      capturedCallback?.(mockCandleData);
      channel.clearCache();

      expect(callback).toHaveBeenCalledWith(
        expect.objectContaining({
          symbol: '',
          interval: CandlePeriod.OneHour,
          candles: [],
        }),
      );
    });

    it('rejects an old live callback after clear and accepts the new generation', () => {
      const controllerCallbacks: ((data: CandleData) => void)[] = [];
      const subscriber = jest.fn();
      mockSubscribeToCandles.mockImplementation(({ callback }) => {
        controllerCallbacks.push(callback);
        return jest.fn();
      });
      channel.subscribe({
        symbol: 'BTC',
        interval: CandlePeriod.OneHour,
        duration: TimeDuration.OneDay,
        callback: subscriber,
      });
      flushConnectDebounce();
      channel.clearCache();
      subscriber.mockClear();

      controllerCallbacks[0]?.(mockCandleData);

      expect(channel.getCachedData('BTC', CandlePeriod.OneHour)).toBeNull();
      expect(subscriber).not.toHaveBeenCalled();

      channel.subscribe({
        symbol: 'BTC',
        interval: CandlePeriod.OneHour,
        duration: TimeDuration.OneDay,
        callback: jest.fn(),
      });
      flushConnectDebounce();
      controllerCallbacks[1]?.(mockCandleData);

      expect(channel.getCachedData('BTC', CandlePeriod.OneHour)).toEqual(
        mockCandleData,
      );
      expect(subscriber).toHaveBeenCalledWith(mockCandleData);
    });

    it('should return null when no cached data available', () => {
      const result = channel.getCachedData('BTC', CandlePeriod.OneHour);
      expect(result).toBeNull();
    });

    it('should return cached data via getCachedData', () => {
      let capturedCallback: ((data: CandleData) => void) | undefined;
      mockSubscribeToCandles.mockImplementation(({ callback }) => {
        capturedCallback = callback;
        return jest.fn();
      });

      channel.subscribe({
        symbol: 'BTC',
        interval: CandlePeriod.OneHour,
        duration: TimeDuration.OneDay,
        callback: jest.fn(),
      });
      flushConnectDebounce();

      capturedCallback?.(mockCandleData);

      const result = channel.getCachedData('BTC', CandlePeriod.OneHour);
      expect(result).toEqual(mockCandleData);
    });
  });

  describe('Subscription Management', () => {
    it('should return unsubscribe function', () => {
      mockSubscribeToCandles.mockReturnValue(jest.fn());

      const unsubscribe = channel.subscribe({
        symbol: 'BTC',
        interval: CandlePeriod.OneHour,
        duration: TimeDuration.OneDay,
        callback: jest.fn(),
      });

      expect(typeof unsubscribe).toBe('function');
    });

    it('should share WebSocket connection for same symbol+interval', () => {
      mockSubscribeToCandles.mockReturnValue(jest.fn());

      channel.subscribe({
        symbol: 'BTC',
        interval: CandlePeriod.OneHour,
        duration: TimeDuration.OneDay,
        callback: jest.fn(),
      });
      channel.subscribe({
        symbol: 'BTC',
        interval: CandlePeriod.OneHour,
        duration: TimeDuration.OneDay,
        callback: jest.fn(),
      });
      flushConnectDebounce();

      expect(mockSubscribeToCandles).toHaveBeenCalledTimes(1);
    });

    it('should create separate WebSocket connections for different symbol+interval', () => {
      mockSubscribeToCandles.mockReturnValue(jest.fn());

      channel.subscribe({
        symbol: 'BTC',
        interval: CandlePeriod.OneHour,
        duration: TimeDuration.OneDay,
        callback: jest.fn(),
      });
      channel.subscribe({
        symbol: 'BTC',
        interval: CandlePeriod.FiveMinutes,
        duration: TimeDuration.OneDay,
        callback: jest.fn(),
      });
      channel.subscribe({
        symbol: 'ETH',
        interval: CandlePeriod.OneHour,
        duration: TimeDuration.OneDay,
        callback: jest.fn(),
      });
      flushConnectDebounce();

      expect(mockSubscribeToCandles).toHaveBeenCalledTimes(3);
    });

    it('should filter subscribers by cacheKey', () => {
      const btcCallback = jest.fn();
      const ethCallback = jest.fn();

      let btcCapturedCallback: ((data: CandleData) => void) | undefined;
      mockSubscribeToCandles.mockImplementation(({ symbol, callback }) => {
        if (symbol === 'BTC') {
          btcCapturedCallback = callback;
        }
        return jest.fn();
      });

      channel.subscribe({
        symbol: 'BTC',
        interval: CandlePeriod.OneHour,
        duration: TimeDuration.OneDay,
        callback: btcCallback,
      });
      channel.subscribe({
        symbol: 'ETH',
        interval: CandlePeriod.OneHour,
        duration: TimeDuration.OneDay,
        callback: ethCallback,
      });
      flushConnectDebounce();

      btcCapturedCallback?.(mockCandleData);

      expect(btcCallback).toHaveBeenCalledWith(mockCandleData);
      expect(ethCallback).not.toHaveBeenCalled();
    });

    it('should disconnect WebSocket when last subscriber unsubscribes', () => {
      const mockUnsubscribe = jest.fn();
      mockSubscribeToCandles.mockReturnValue(mockUnsubscribe);

      const unsubscribe1 = channel.subscribe({
        symbol: 'BTC',
        interval: CandlePeriod.OneHour,
        duration: TimeDuration.OneDay,
        callback: jest.fn(),
      });
      const unsubscribe2 = channel.subscribe({
        symbol: 'BTC',
        interval: CandlePeriod.OneHour,
        duration: TimeDuration.OneDay,
        callback: jest.fn(),
      });
      flushConnectDebounce();

      unsubscribe1();
      expect(mockUnsubscribe).not.toHaveBeenCalled();

      unsubscribe2();
      // Teardown is deferred to coalesce rapid market switches — flush the
      // delay before asserting the WS actually closed.
      flushTeardownDelay();
      expect(mockUnsubscribe).toHaveBeenCalled();
    });

    it('should not disconnect WebSocket when subscribers remain for different cacheKey', () => {
      const mockBtcUnsubscribe = jest.fn();
      const mockEthUnsubscribe = jest.fn();

      mockSubscribeToCandles.mockImplementation(({ symbol }) =>
        symbol === 'BTC' ? mockBtcUnsubscribe : mockEthUnsubscribe,
      );

      const btcUnsubscribe = channel.subscribe({
        symbol: 'BTC',
        interval: CandlePeriod.OneHour,
        duration: TimeDuration.OneDay,
        callback: jest.fn(),
      });
      channel.subscribe({
        symbol: 'ETH',
        interval: CandlePeriod.OneHour,
        duration: TimeDuration.OneDay,
        callback: jest.fn(),
      });
      flushConnectDebounce();

      btcUnsubscribe();
      flushTeardownDelay();

      expect(mockBtcUnsubscribe).toHaveBeenCalled();
      expect(mockEthUnsubscribe).not.toHaveBeenCalled();
    });
  });

  describe('WebSocket Integration', () => {
    it('should call Engine.context.PerpsController.subscribeToCandles', () => {
      mockSubscribeToCandles.mockReturnValue(jest.fn());

      channel.subscribe({
        symbol: 'BTC',
        interval: CandlePeriod.OneHour,
        duration: TimeDuration.OneDay,
        callback: jest.fn(),
      });
      flushConnectDebounce();

      expect(
        Engine.context.PerpsController.subscribeToCandles,
      ).toHaveBeenCalled();
    });

    it('should defer connection if controller is reinitializing', () => {
      mockIsCurrentlyReinitializing.mockReturnValue(true);
      mockSubscribeToCandles.mockReturnValue(jest.fn());

      channel.subscribe({
        symbol: 'BTC',
        interval: CandlePeriod.OneHour,
        duration: TimeDuration.OneDay,
        callback: jest.fn(),
      });

      expect(mockSubscribeToCandles).not.toHaveBeenCalled();

      mockIsCurrentlyReinitializing.mockReturnValue(false);
      jest.advanceTimersByTime(5000);

      expect(mockSubscribeToCandles).toHaveBeenCalled();
    });

    it('should retry deferred connection until the controller initializes', () => {
      mockGetIsInitialized.mockReturnValue(false);
      mockSubscribeToCandles.mockReturnValue(jest.fn());

      channel.subscribe({
        symbol: 'BTC',
        interval: CandlePeriod.OneHour,
        duration: TimeDuration.OneDay,
        callback: jest.fn(),
      });

      jest.advanceTimersByTime(PERFORMANCE_CONFIG.NavigationParamsDelayMs);
      expect(mockSubscribeToCandles).not.toHaveBeenCalled();

      mockGetIsInitialized.mockReturnValue(true);
      jest.advanceTimersByTime(PERPS_CONSTANTS.ConnectRetryDelayMs);

      expect(mockSubscribeToCandles).toHaveBeenCalledWith(
        expect.objectContaining({
          symbol: 'BTC',
          interval: CandlePeriod.OneHour,
          duration: TimeDuration.OneWeek,
        }),
      );
    });

    it('uses a lighter initial candle fetch when reconnecting with cached data', () => {
      let capturedCallback: ((data: CandleData) => void) | undefined;
      const mockUnsubscribe = jest.fn();
      mockSubscribeToCandles.mockImplementation(({ callback }) => {
        capturedCallback = callback;
        return mockUnsubscribe;
      });

      const unsubscribe = channel.subscribe({
        symbol: 'BTC',
        interval: CandlePeriod.OneHour,
        duration: TimeDuration.OneDay,
        callback: jest.fn(),
      });
      flushConnectDebounce();
      capturedCallback?.(mockCandleData);

      unsubscribe();
      // Let the deferred teardown fire so the next subscribe reopens the WS
      // rather than reusing the pending one (this test exercises the
      // reconnect-with-cached-data path).
      flushTeardownDelay();

      channel.subscribe({
        symbol: 'BTC',
        interval: CandlePeriod.OneHour,
        duration: TimeDuration.OneDay,
        callback: jest.fn(),
      });
      flushConnectDebounce();

      expect(mockSubscribeToCandles).toHaveBeenLastCalledWith(
        expect.objectContaining({
          symbol: 'BTC',
          interval: CandlePeriod.OneHour,
          duration: TimeDuration.OneDay,
        }),
      );
    });

    it('should disconnect WebSocket via stored cleanup function', () => {
      const mockUnsubscribe = jest.fn();
      mockSubscribeToCandles.mockReturnValue(mockUnsubscribe);

      const unsubscribe = channel.subscribe({
        symbol: 'BTC',
        interval: CandlePeriod.OneHour,
        duration: TimeDuration.OneDay,
        callback: jest.fn(),
      });
      flushConnectDebounce();

      unsubscribe();
      flushTeardownDelay();

      expect(mockUnsubscribe).toHaveBeenCalled();
    });
  });

  describe('Throttling', () => {
    it('should send first update immediately', () => {
      const callback = jest.fn();

      let capturedCallback: ((data: CandleData) => void) | undefined;
      mockSubscribeToCandles.mockImplementation(({ callback: cb }) => {
        capturedCallback = cb;
        return jest.fn();
      });

      channel.subscribe({
        symbol: 'BTC',
        interval: CandlePeriod.OneHour,
        duration: TimeDuration.OneDay,
        callback,
        throttleMs: 1000,
      });
      flushConnectDebounce();

      capturedCallback?.(mockCandleData);

      expect(callback).toHaveBeenCalledWith(mockCandleData);
      expect(callback).toHaveBeenCalledTimes(1);
    });

    it('should throttle subsequent updates', () => {
      const callback = jest.fn();

      let capturedCallback: ((data: CandleData) => void) | undefined;
      mockSubscribeToCandles.mockImplementation(({ callback: cb }) => {
        capturedCallback = cb;
        return jest.fn();
      });

      channel.subscribe({
        symbol: 'BTC',
        interval: CandlePeriod.OneHour,
        duration: TimeDuration.OneDay,
        callback,
        throttleMs: 1000,
      });
      flushConnectDebounce();

      capturedCallback?.(mockCandleData);
      expect(callback).toHaveBeenCalledTimes(1);

      const updatedData = {
        ...mockCandleData,
        candles: [
          ...mockCandleData.candles,
          {
            time: 1700003600000,
            open: '50500',
            high: '52000',
            low: '50000',
            close: '51500',
            volume: '120',
          },
        ],
      };
      capturedCallback?.(updatedData);

      expect(callback).toHaveBeenCalledTimes(1);

      jest.advanceTimersByTime(1000);

      expect(callback).toHaveBeenCalledTimes(2);
      expect(callback).toHaveBeenLastCalledWith(updatedData);
    });

    it('should use latest update when throttling', () => {
      const callback = jest.fn();

      let capturedCallback: ((data: CandleData) => void) | undefined;
      mockSubscribeToCandles.mockImplementation(({ callback: cb }) => {
        capturedCallback = cb;
        return jest.fn();
      });

      channel.subscribe({
        symbol: 'BTC',
        interval: CandlePeriod.OneHour,
        duration: TimeDuration.OneDay,
        callback,
        throttleMs: 1000,
      });
      flushConnectDebounce();

      capturedCallback?.(mockCandleData);

      const update1 = {
        ...mockCandleData,
        candles: [{ ...mockCandleData.candles[0], close: '50600' }],
      };
      const update2 = {
        ...mockCandleData,
        candles: [{ ...mockCandleData.candles[0], close: '50700' }],
      };
      const update3 = {
        ...mockCandleData,
        candles: [{ ...mockCandleData.candles[0], close: '50800' }],
      };

      capturedCallback?.(update1);
      capturedCallback?.(update2);
      capturedCallback?.(update3);

      jest.advanceTimersByTime(1000);

      expect(callback).toHaveBeenCalledTimes(2);
      expect(callback).toHaveBeenLastCalledWith(update3);
    });

    it('should not throttle when throttleMs not provided', () => {
      const callback = jest.fn();

      let capturedCallback: ((data: CandleData) => void) | undefined;
      mockSubscribeToCandles.mockImplementation(({ callback: cb }) => {
        capturedCallback = cb;
        return jest.fn();
      });

      channel.subscribe({
        symbol: 'BTC',
        interval: CandlePeriod.OneHour,
        duration: TimeDuration.OneDay,
        callback,
      });
      flushConnectDebounce();

      capturedCallback?.(mockCandleData);
      expect(callback).toHaveBeenCalledTimes(1);

      capturedCallback?.(mockCandleData);
      expect(callback).toHaveBeenCalledTimes(2);

      capturedCallback?.(mockCandleData);
      expect(callback).toHaveBeenCalledTimes(3);
    });

    it('should clear throttle timer on unsubscribe', () => {
      const callback = jest.fn();

      let capturedCallback: ((data: CandleData) => void) | undefined;
      mockSubscribeToCandles.mockImplementation(({ callback: cb }) => {
        capturedCallback = cb;
        return jest.fn();
      });

      const unsubscribe = channel.subscribe({
        symbol: 'BTC',
        interval: CandlePeriod.OneHour,
        duration: TimeDuration.OneDay,
        callback,
        throttleMs: 1000,
      });
      flushConnectDebounce();

      capturedCallback?.(mockCandleData);
      capturedCallback?.(mockCandleData);

      unsubscribe();

      jest.advanceTimersByTime(1000);

      expect(callback).toHaveBeenCalledTimes(1);
    });
  });

  describe('Delivery Sources', () => {
    const subscribeAndCaptureLiveCallbacks = () => {
      const liveCallbacks = new Map<string, (data: CandleData) => void>();
      mockSubscribeToCandles.mockImplementation(
        ({ symbol, interval, callback }) => {
          liveCallbacks.set(`${symbol}-${interval}`, callback);
          return jest.fn();
        },
      );
      return liveCallbacks;
    };

    it('uses the source of the payload that survives throttling', async () => {
      const liveCallbacks = subscribeAndCaptureLiveCallbacks();
      const callback = jest.fn();
      const onDelivery = jest.fn();
      channel.subscribe({
        symbol: 'BTC',
        interval: CandlePeriod.OneHour,
        duration: TimeDuration.OneDay,
        callback,
        onDelivery,
        throttleMs: 1000,
      });
      flushConnectDebounce();

      liveCallbacks.get('BTC-1h')?.(mockCandleData);
      liveCallbacks.get('BTC-1h')?.(mockCandleData);
      mockFetchHistoricalCandles.mockResolvedValue({
        ...mockCandleData,
        candles: [{ ...mockCandleData.candles[0], time: 1699996400000 }],
      });
      await channel.fetchHistoricalCandles(
        'BTC',
        CandlePeriod.OneHour,
        TimeDuration.OneDay,
      );

      jest.advanceTimersByTime(1000);

      expect(onDelivery).toHaveBeenLastCalledWith('historical');
    });
  });

  describe('Pause and Resume', () => {
    it('should not notify subscribers when paused', () => {
      const callback = jest.fn();

      let capturedCallback: ((data: CandleData) => void) | undefined;
      mockSubscribeToCandles.mockImplementation(({ callback: cb }) => {
        capturedCallback = cb;
        return jest.fn();
      });

      channel.subscribe({
        symbol: 'BTC',
        interval: CandlePeriod.OneHour,
        duration: TimeDuration.OneDay,
        callback,
      });
      flushConnectDebounce();

      channel.pause();
      capturedCallback?.(mockCandleData);

      expect(callback).not.toHaveBeenCalled();
    });

    it('should resume notifying subscribers after resume', () => {
      const callback = jest.fn();

      let capturedCallback: ((data: CandleData) => void) | undefined;
      mockSubscribeToCandles.mockImplementation(({ callback: cb }) => {
        capturedCallback = cb;
        return jest.fn();
      });

      channel.subscribe({
        symbol: 'BTC',
        interval: CandlePeriod.OneHour,
        duration: TimeDuration.OneDay,
        callback,
      });
      flushConnectDebounce();

      channel.pause();
      capturedCallback?.(mockCandleData);
      expect(callback).not.toHaveBeenCalled();

      channel.resume();
      capturedCallback?.(mockCandleData);

      expect(callback).toHaveBeenCalled();
    });
  });

  describe('Disconnect All', () => {
    it('should disconnect all WebSocket subscriptions', () => {
      const mockBtcUnsubscribe = jest.fn();
      const mockEthUnsubscribe = jest.fn();

      mockSubscribeToCandles.mockImplementation(({ symbol }) =>
        symbol === 'BTC' ? mockBtcUnsubscribe : mockEthUnsubscribe,
      );

      channel.subscribe({
        symbol: 'BTC',
        interval: CandlePeriod.OneHour,
        duration: TimeDuration.OneDay,
        callback: jest.fn(),
      });
      channel.subscribe({
        symbol: 'ETH',
        interval: CandlePeriod.OneHour,
        duration: TimeDuration.OneDay,
        callback: jest.fn(),
      });
      flushConnectDebounce();

      channel.disconnectAll();

      expect(mockBtcUnsubscribe).toHaveBeenCalled();
      expect(mockEthUnsubscribe).toHaveBeenCalled();
    });

    it('should clear all throttle timers on disconnectAll', () => {
      const callback = jest.fn();

      let capturedCallback: ((data: CandleData) => void) | undefined;
      mockSubscribeToCandles.mockImplementation(({ callback: cb }) => {
        capturedCallback = cb;
        return jest.fn();
      });

      channel.subscribe({
        symbol: 'BTC',
        interval: CandlePeriod.OneHour,
        duration: TimeDuration.OneDay,
        callback,
        throttleMs: 1000,
      });
      flushConnectDebounce();

      capturedCallback?.(mockCandleData);
      capturedCallback?.(mockCandleData);

      channel.disconnectAll();

      jest.advanceTimersByTime(1000);

      expect(callback).toHaveBeenCalledTimes(1);
    });

    it('cancels deferred connect timers on disconnectAll', () => {
      mockGetIsInitialized.mockReturnValue(false);
      mockSubscribeToCandles.mockReturnValue(jest.fn());

      channel.subscribe({
        symbol: 'BTC',
        interval: CandlePeriod.OneHour,
        duration: TimeDuration.OneDay,
        callback: jest.fn(),
      });
      channel.disconnectAll();
      mockGetIsInitialized.mockReturnValue(true);
      jest.advanceTimersByTime(
        PERFORMANCE_CONFIG.NavigationParamsDelayMs +
          PERPS_CONSTANTS.ConnectRetryDelayMs,
      );

      expect(mockSubscribeToCandles).not.toHaveBeenCalled();
    });

    it('clears deferred connect and teardown timers on disconnectAll', () => {
      mockGetIsInitialized.mockReturnValue(false);
      mockSubscribeToCandles.mockReturnValue(jest.fn());
      channel.subscribe({
        symbol: 'BTC',
        interval: CandlePeriod.OneHour,
        duration: TimeDuration.OneDay,
        callback: jest.fn(),
      });
      const unsubscribe = channel.subscribe({
        symbol: 'ETH',
        interval: CandlePeriod.OneHour,
        duration: TimeDuration.OneDay,
        callback: jest.fn(),
      });
      mockGetIsInitialized.mockReturnValue(true);
      jest.advanceTimersByTime(PERFORMANCE_CONFIG.NavigationParamsDelayMs);
      unsubscribe();

      channel.disconnectAll();
      jest.advanceTimersByTime(
        PERFORMANCE_CONFIG.CandleTeardownDelayMs +
          PERPS_CONSTANTS.ConnectRetryDelayMs,
      );

      expect(mockSubscribeToCandles).toHaveBeenCalledTimes(2);
    });
  });

  describe('Clear Cache', () => {
    it('should disconnect all WebSocket subscriptions on clearCache', () => {
      const mockUnsubscribe = jest.fn();
      mockSubscribeToCandles.mockReturnValue(mockUnsubscribe);

      channel.subscribe({
        symbol: 'BTC',
        interval: CandlePeriod.OneHour,
        duration: TimeDuration.OneDay,
        callback: jest.fn(),
      });
      flushConnectDebounce();

      channel.clearCache();

      expect(mockUnsubscribe).toHaveBeenCalled();
    });

    it('should clear all throttle timers on clearCache', () => {
      const callback = jest.fn();

      let capturedCallback: ((data: CandleData) => void) | undefined;
      mockSubscribeToCandles.mockImplementation(({ callback: cb }) => {
        capturedCallback = cb;
        return jest.fn();
      });

      channel.subscribe({
        symbol: 'BTC',
        interval: CandlePeriod.OneHour,
        duration: TimeDuration.OneDay,
        callback,
        throttleMs: 1000,
      });
      flushConnectDebounce();

      capturedCallback?.(mockCandleData);
      capturedCallback?.(mockCandleData);

      channel.clearCache();

      jest.advanceTimersByTime(1000);

      expect(callback).toHaveBeenCalledWith(
        expect.objectContaining({
          candles: [],
        }),
      );
    });

    it('cancels deferred connect timers on clearCache', () => {
      mockGetIsInitialized.mockReturnValue(false);
      mockSubscribeToCandles.mockReturnValue(jest.fn());

      channel.subscribe({
        symbol: 'BTC',
        interval: CandlePeriod.OneHour,
        duration: TimeDuration.OneDay,
        callback: jest.fn(),
      });

      channel.clearCache();
      jest.advanceTimersByTime(
        PERFORMANCE_CONFIG.NavigationParamsDelayMs +
          PERPS_CONSTANTS.ConnectRetryDelayMs,
      );

      expect(mockSubscribeToCandles).not.toHaveBeenCalled();
    });

    it('cancels pending teardown timers on clearCache', () => {
      const mockUnsubscribe = jest.fn();
      mockSubscribeToCandles.mockReturnValue(mockUnsubscribe);

      const unsubscribe = channel.subscribe({
        symbol: 'BTC',
        interval: CandlePeriod.OneHour,
        duration: TimeDuration.OneDay,
        callback: jest.fn(),
      });
      flushConnectDebounce();
      unsubscribe();

      channel.clearCache();
      jest.advanceTimersByTime(PERFORMANCE_CONFIG.CandleTeardownDelayMs);

      expect(mockUnsubscribe).toHaveBeenCalledTimes(1);
    });
  });

  describe('Fetch Historical Candles', () => {
    it('returns early when no cached data exists', async () => {
      await channel.fetchHistoricalCandles(
        'BTC',
        CandlePeriod.OneHour,
        TimeDuration.OneDay,
      );

      expect(mockFetchHistoricalCandles).not.toHaveBeenCalled();
    });

    it('returns early when cached data has no candles', async () => {
      let capturedCallback: ((data: CandleData) => void) | undefined;
      mockSubscribeToCandles.mockImplementation(({ callback }) => {
        capturedCallback = callback;
        return jest.fn();
      });

      channel.subscribe({
        symbol: 'BTC',
        interval: CandlePeriod.OneHour,
        duration: TimeDuration.OneDay,
        callback: jest.fn(),
      });
      flushConnectDebounce();

      const emptyData: CandleData = {
        symbol: 'BTC',
        interval: CandlePeriod.OneHour,
        candles: [],
      };
      capturedCallback?.(emptyData);

      await channel.fetchHistoricalCandles(
        'BTC',
        CandlePeriod.OneHour,
        TimeDuration.OneDay,
      );

      expect(mockFetchHistoricalCandles).not.toHaveBeenCalled();
    });

    it('fetches and merges historical candles successfully', async () => {
      let capturedCallback: ((data: CandleData) => void) | undefined;
      const subscriber = jest.fn();
      mockSubscribeToCandles.mockImplementation(({ callback }) => {
        capturedCallback = callback;
        return jest.fn();
      });

      channel.subscribe({
        symbol: 'BTC',
        interval: CandlePeriod.OneHour,
        duration: TimeDuration.OneDay,
        callback: subscriber,
      });
      flushConnectDebounce();

      capturedCallback?.(mockCandleData);

      const olderCandles: CandleData = {
        symbol: 'BTC',
        interval: CandlePeriod.OneHour,
        candles: [
          {
            time: 1699996400000,
            open: '49000',
            high: '50000',
            low: '48500',
            close: '49500',
            volume: '80',
          },
        ],
      };

      mockFetchHistoricalCandles.mockResolvedValue(olderCandles);

      await channel.fetchHistoricalCandles(
        'BTC',
        CandlePeriod.OneHour,
        TimeDuration.OneDay,
      );

      expect(mockFetchHistoricalCandles).toHaveBeenCalledWith({
        symbol: 'BTC',
        interval: CandlePeriod.OneHour,
        limit: 50,
        endTime: expect.any(Number),
      });

      expect(subscriber).toHaveBeenCalledWith(
        expect.objectContaining({
          symbol: 'BTC',
          candles: expect.arrayContaining([
            expect.objectContaining({ time: 1699996400000 }),
            expect.objectContaining({ time: 1700000000000 }),
          ]),
        }),
      );
    });

    it('discards historical candles resolved after context clear', async () => {
      let capturedCallback: ((data: CandleData) => void) | undefined;
      let resolveHistory: (data: CandleData) => void = () => undefined;
      const subscriber = jest.fn();
      mockSubscribeToCandles.mockImplementation(({ callback }) => {
        capturedCallback = callback;
        return jest.fn();
      });
      mockFetchHistoricalCandles.mockReturnValue(
        new Promise<CandleData>((resolve) => {
          resolveHistory = resolve;
        }),
      );
      channel.subscribe({
        symbol: 'BTC',
        interval: CandlePeriod.OneHour,
        duration: TimeDuration.OneDay,
        callback: subscriber,
      });
      flushConnectDebounce();
      capturedCallback?.(mockCandleData);
      const historyRequest = channel.fetchHistoricalCandles(
        'BTC',
        CandlePeriod.OneHour,
        TimeDuration.OneDay,
      );
      channel.clearCache();
      subscriber.mockClear();

      resolveHistory({
        ...mockCandleData,
        candles: [{ ...mockCandleData.candles[0], time: 1699996400000 }],
      });
      await historyRequest;

      expect(channel.getCachedData('BTC', CandlePeriod.OneHour)).toBeNull();
      expect(subscriber).not.toHaveBeenCalled();
    });

    it('filters out duplicate candles when merging', async () => {
      let capturedCallback: ((data: CandleData) => void) | undefined;
      const subscriber = jest.fn();
      mockSubscribeToCandles.mockImplementation(({ callback }) => {
        capturedCallback = callback;
        return jest.fn();
      });

      channel.subscribe({
        symbol: 'BTC',
        interval: CandlePeriod.OneHour,
        duration: TimeDuration.OneDay,
        callback: subscriber,
      });
      flushConnectDebounce();

      capturedCallback?.(mockCandleData);

      const duplicateCandles: CandleData = {
        symbol: 'BTC',
        interval: CandlePeriod.OneHour,
        candles: [mockCandleData.candles[0]],
      };

      mockFetchHistoricalCandles.mockResolvedValue(duplicateCandles);

      await channel.fetchHistoricalCandles(
        'BTC',
        CandlePeriod.OneHour,
        TimeDuration.OneDay,
      );

      const lastCall = subscriber.mock.calls[subscriber.mock.calls.length - 1];
      expect(lastCall[0].candles).toHaveLength(1);
    });

    it('handles fetch error gracefully', async () => {
      let capturedCallback: ((data: CandleData) => void) | undefined;
      mockSubscribeToCandles.mockImplementation(({ callback }) => {
        capturedCallback = callback;
        return jest.fn();
      });

      channel.subscribe({
        symbol: 'BTC',
        interval: CandlePeriod.OneHour,
        duration: TimeDuration.OneDay,
        callback: jest.fn(),
      });
      flushConnectDebounce();

      capturedCallback?.(mockCandleData);

      const fetchError = new Error('Network error');
      mockFetchHistoricalCandles.mockRejectedValue(fetchError);

      await expect(
        channel.fetchHistoricalCandles(
          'BTC',
          CandlePeriod.OneHour,
          TimeDuration.OneDay,
        ),
      ).rejects.toThrow('Network error');
    });

    it('skips Sentry logging for abort errors', async () => {
      const Logger = jest.requireMock('../../../../../util/Logger').default;
      let capturedCallback: ((data: CandleData) => void) | undefined;
      mockSubscribeToCandles.mockImplementation(({ callback }) => {
        capturedCallback = callback;
        return jest.fn();
      });

      channel.subscribe({
        symbol: 'BTC',
        interval: CandlePeriod.OneHour,
        duration: TimeDuration.OneDay,
        callback: jest.fn(),
      });
      flushConnectDebounce();

      capturedCallback?.(mockCandleData);

      const abortError = new Error('The operation was aborted');
      abortError.name = 'AbortError';
      mockFetchHistoricalCandles.mockRejectedValue(abortError);

      await expect(
        channel.fetchHistoricalCandles(
          'BTC',
          CandlePeriod.OneHour,
          TimeDuration.OneDay,
        ),
      ).rejects.toThrow();

      expect(Logger.error).not.toHaveBeenCalled();
    });

    it('returns early when no additional candles available', async () => {
      let capturedCallback: ((data: CandleData) => void) | undefined;
      const subscriber = jest.fn();
      mockSubscribeToCandles.mockImplementation(({ callback }) => {
        capturedCallback = callback;
        return jest.fn();
      });

      channel.subscribe({
        symbol: 'BTC',
        interval: CandlePeriod.OneHour,
        duration: TimeDuration.OneDay,
        callback: subscriber,
      });
      flushConnectDebounce();

      capturedCallback?.(mockCandleData);
      subscriber.mockClear();

      mockFetchHistoricalCandles.mockResolvedValue(null);

      await channel.fetchHistoricalCandles(
        'BTC',
        CandlePeriod.OneHour,
        TimeDuration.OneDay,
      );

      expect(subscriber).not.toHaveBeenCalled();
    });
  });

  describe('Prewarm Candles', () => {
    const isCacheFresh = (
      CandleStreamChannel as unknown as {
        isCacheFresh: (data: CandleData, nowMs?: number) => boolean;
      }
    ).isCacheFresh;

    it('returns false for cache freshness when candles are empty', () => {
      const data: CandleData = {
        symbol: 'BTC',
        interval: CandlePeriod.OneMinute,
        candles: [],
      };

      const result = isCacheFresh(data, 1700000000000);

      expect(result).toBe(false);
    });

    it('returns false for cache freshness when interval is unsupported', () => {
      const data: CandleData = {
        symbol: 'BTC',
        interval: 'unsupported' as CandlePeriod,
        candles: [
          {
            time: 1700000000000,
            open: '50000',
            high: '51000',
            low: '49000',
            close: '50500',
            volume: '100',
          },
        ],
      };

      const result = isCacheFresh(data, 1700000000000);

      expect(result).toBe(false);
    });

    it('fetches latest candles into cache so subscribe can emit them immediately', async () => {
      const warmedData: CandleData = {
        symbol: 'BTC',
        interval: CandlePeriod.OneWeek,
        candles: [
          {
            time: 1700000000000,
            open: '50000',
            high: '51000',
            low: '49000',
            close: '50500',
            volume: '100',
          },
        ],
      };
      mockFetchHistoricalCandles.mockResolvedValue(warmedData);
      mockSubscribeToCandles.mockReturnValue(jest.fn());

      await channel.prewarmCandles(
        'BTC',
        CandlePeriod.OneWeek,
        TimeDuration.OneWeek,
      );

      const callback = jest.fn();
      channel.subscribe({
        symbol: 'BTC',
        interval: CandlePeriod.OneWeek,
        duration: TimeDuration.OneWeek,
        callback,
      });

      expect(mockFetchHistoricalCandles).toHaveBeenCalledWith({
        symbol: 'BTC',
        interval: CandlePeriod.OneWeek,
        limit: 50,
        endTime: expect.any(Number),
      });
      expect(callback).toHaveBeenCalledWith(warmedData);
    });

    it('skips prewarm fetch when cached candles are fresh', async () => {
      const warmedData: CandleData = {
        symbol: 'BTC',
        interval: CandlePeriod.OneHour,
        candles: [
          {
            time: 1700000000000,
            open: '50000',
            high: '51000',
            low: '49000',
            close: '50500',
            volume: '100',
          },
        ],
      };
      mockFetchHistoricalCandles.mockResolvedValue(warmedData);

      await channel.prewarmCandles(
        'BTC',
        CandlePeriod.OneHour,
        TimeDuration.OneWeek,
      );
      mockFetchHistoricalCandles.mockClear();

      await channel.prewarmCandles(
        'BTC',
        CandlePeriod.OneHour,
        TimeDuration.OneWeek,
      );

      expect(mockFetchHistoricalCandles).not.toHaveBeenCalled();
    });

    it('refreshes cached candles when prewarm is forced', async () => {
      mockFetchHistoricalCandles.mockResolvedValue(mockCandleData);
      await channel.prewarmCandles(
        'BTC',
        CandlePeriod.OneHour,
        TimeDuration.OneWeek,
      );
      mockFetchHistoricalCandles.mockClear();

      await channel.prewarmCandles(
        'BTC',
        CandlePeriod.OneHour,
        TimeDuration.OneWeek,
        true,
      );

      expect(mockFetchHistoricalCandles).toHaveBeenCalledTimes(1);
    });

    it('skips prewarm fetch when live subscription cache is fresh', async () => {
      let capturedCallback: ((data: CandleData) => void) | undefined;
      mockSubscribeToCandles.mockImplementation(({ callback }) => {
        capturedCallback = callback;
        return jest.fn();
      });

      channel.subscribe({
        symbol: 'BTC',
        interval: CandlePeriod.OneMinute,
        duration: TimeDuration.OneWeek,
        callback: jest.fn(),
      });
      flushConnectDebounce();
      capturedCallback?.({
        symbol: 'BTC',
        interval: CandlePeriod.OneMinute,
        candles: [
          {
            time: 1700000060000,
            open: '50000',
            high: '51000',
            low: '49000',
            close: '50500',
            volume: '100',
          },
        ],
      });
      mockFetchHistoricalCandles.mockClear();

      await channel.prewarmCandles(
        'BTC',
        CandlePeriod.OneMinute,
        TimeDuration.OneWeek,
      );

      expect(mockFetchHistoricalCandles).not.toHaveBeenCalled();
    });

    it('suppresses duplicate in-flight prewarm requests for the same cache key', async () => {
      const warmedData: CandleData = {
        symbol: 'BTC',
        interval: CandlePeriod.OneHour,
        candles: [
          {
            time: 1700000000000,
            open: '50000',
            high: '51000',
            low: '49000',
            close: '50500',
            volume: '100',
          },
        ],
      };
      let resolveFetch: (value: CandleData) => void = () => undefined;
      mockFetchHistoricalCandles.mockReturnValue(
        new Promise((resolve) => {
          resolveFetch = resolve;
        }),
      );

      const firstPrewarm = channel.prewarmCandles(
        'BTC',
        CandlePeriod.OneHour,
        TimeDuration.OneWeek,
      );
      const secondPrewarm = channel.prewarmCandles(
        'BTC',
        CandlePeriod.OneHour,
        TimeDuration.OneWeek,
      );

      expect(mockFetchHistoricalCandles).toHaveBeenCalledTimes(1);

      resolveFetch(warmedData);
      await Promise.all([firstPrewarm, secondPrewarm]);
    });

    it('coalesces concurrent forced prewarm requests', async () => {
      let resolveFetch: (value: CandleData) => void = () => undefined;
      mockFetchHistoricalCandles.mockReturnValue(
        new Promise((resolve) => {
          resolveFetch = resolve;
        }),
      );

      const firstRefresh = channel.prewarmCandles(
        'BTC',
        CandlePeriod.OneHour,
        TimeDuration.OneWeek,
        true,
      );
      const secondRefresh = channel.prewarmCandles(
        'BTC',
        CandlePeriod.OneHour,
        TimeDuration.OneWeek,
        true,
      );

      expect(mockFetchHistoricalCandles).toHaveBeenCalledTimes(1);
      resolveFetch(mockCandleData);
      await Promise.all([firstRefresh, secondRefresh]);
      expect(mockFetchHistoricalCandles).toHaveBeenCalledTimes(1);
    });

    it('runs one forced refresh after an in-flight normal prewarm', async () => {
      let resolveFetch: (value: CandleData) => void = () => undefined;
      mockFetchHistoricalCandles
        .mockReturnValueOnce(
          new Promise((resolve) => {
            resolveFetch = resolve;
          }),
        )
        .mockResolvedValueOnce(mockCandleData);

      const normalPrewarm = channel.prewarmCandles(
        'BTC',
        CandlePeriod.OneHour,
        TimeDuration.OneWeek,
      );
      const forcedRefresh = channel.prewarmCandles(
        'BTC',
        CandlePeriod.OneHour,
        TimeDuration.OneWeek,
        true,
      );

      expect(mockFetchHistoricalCandles).toHaveBeenCalledTimes(1);
      resolveFetch(mockCandleData);
      await Promise.all([normalPrewarm, forcedRefresh]);
      expect(mockFetchHistoricalCandles).toHaveBeenCalledTimes(2);
    });

    it('does not cache or notify subscribers when prewarm returns empty candles', async () => {
      const subscriber = jest.fn();
      mockSubscribeToCandles.mockReturnValue(jest.fn());
      mockFetchHistoricalCandles.mockResolvedValue({
        symbol: 'BTC',
        interval: CandlePeriod.OneHour,
        candles: [],
      });

      channel.subscribe({
        symbol: 'BTC',
        interval: CandlePeriod.OneHour,
        duration: TimeDuration.OneWeek,
        callback: subscriber,
      });
      subscriber.mockClear();

      await channel.prewarmCandles(
        'BTC',
        CandlePeriod.OneHour,
        TimeDuration.OneWeek,
      );

      expect(subscriber).not.toHaveBeenCalled();
      expect(channel.getCachedData('BTC', CandlePeriod.OneHour)).toBeNull();
    });

    it('swallows non-abort prewarm fetch failures', async () => {
      mockFetchHistoricalCandles.mockRejectedValue(new Error('history down'));

      await expect(
        channel.prewarmCandles(
          'BTC',
          CandlePeriod.OneHour,
          TimeDuration.OneWeek,
        ),
      ).resolves.toBeUndefined();

      expect(mockFetchHistoricalCandles).toHaveBeenCalledTimes(1);
    });

    it('refreshes and merges stale cached candles during prewarm', async () => {
      let capturedCallback: ((data: CandleData) => void) | undefined;
      const subscriber = jest.fn();
      mockSubscribeToCandles.mockImplementation(({ callback }) => {
        capturedCallback = callback;
        return jest.fn();
      });

      channel.subscribe({
        symbol: 'BTC',
        interval: CandlePeriod.OneMinute,
        duration: TimeDuration.OneWeek,
        callback: subscriber,
      });
      flushConnectDebounce();

      capturedCallback?.({
        symbol: 'BTC',
        interval: CandlePeriod.OneMinute,
        candles: [
          {
            time: 1700000000000,
            open: '50000',
            high: '51000',
            low: '49000',
            close: '50500',
            volume: '100',
          },
        ],
      });

      jest.setSystemTime(new Date(1700000300000));
      mockFetchHistoricalCandles.mockResolvedValue({
        symbol: 'BTC',
        interval: CandlePeriod.OneMinute,
        candles: [
          {
            time: 1700000240000,
            open: '50600',
            high: '51200',
            low: '50500',
            close: '51100',
            volume: '90',
          },
        ],
      });
      subscriber.mockClear();

      await channel.prewarmCandles(
        'BTC',
        CandlePeriod.OneMinute,
        TimeDuration.OneWeek,
      );

      expect(mockFetchHistoricalCandles).toHaveBeenCalledWith({
        symbol: 'BTC',
        interval: CandlePeriod.OneMinute,
        limit: 500,
        endTime: 1700000300000,
      });
      expect(subscriber).toHaveBeenCalledWith(
        expect.objectContaining({
          candles: [
            expect.objectContaining({ time: 1700000000000 }),
            expect.objectContaining({ time: 1700000240000 }),
          ],
        }),
      );
    });

    it('starts a new prewarm after context clear and ignores stale data', async () => {
      let resolveStaleFetch: (value: CandleData) => void = () => undefined;
      let resolveCurrentFetch: (value: CandleData) => void = () => undefined;
      const currentContextData = {
        ...mockCandleData,
        candles: [{ ...mockCandleData.candles[0], close: '60000' }],
      };
      mockFetchHistoricalCandles
        .mockReturnValueOnce(
          new Promise((resolve) => {
            resolveStaleFetch = resolve;
          }),
        )
        .mockReturnValueOnce(
          new Promise((resolve) => {
            resolveCurrentFetch = resolve;
          }),
        );

      const stalePrewarm = channel.prewarmCandles(
        'BTC',
        CandlePeriod.FiveMinutes,
        TimeDuration.OneWeek,
      );
      const duplicateStalePrewarm = channel.prewarmCandles(
        'BTC',
        CandlePeriod.FiveMinutes,
        TimeDuration.OneWeek,
      );

      expect(mockFetchHistoricalCandles).toHaveBeenCalledTimes(1);

      channel.clearCache();
      const currentPrewarm = channel.prewarmCandles(
        'BTC',
        CandlePeriod.FiveMinutes,
        TimeDuration.OneWeek,
      );
      expect(mockFetchHistoricalCandles).toHaveBeenCalledTimes(2);

      resolveStaleFetch({
        symbol: 'BTC',
        interval: CandlePeriod.FiveMinutes,
        candles: [mockCandleData.candles[0]],
      });
      await Promise.all([stalePrewarm, duplicateStalePrewarm]);
      const duplicateCurrentPrewarm = channel.prewarmCandles(
        'BTC',
        CandlePeriod.FiveMinutes,
        TimeDuration.OneWeek,
      );
      expect(mockFetchHistoricalCandles).toHaveBeenCalledTimes(2);

      resolveCurrentFetch(currentContextData);
      await Promise.all([currentPrewarm, duplicateCurrentPrewarm]);

      expect(channel.getCachedData('BTC', CandlePeriod.FiveMinutes)).toEqual(
        currentContextData,
      );
    });

    it('logs stale cache refresh failures triggered by subscribe', async () => {
      const { DevLogger } = jest.requireMock(
        '../../../../../core/SDKConnect/utils/DevLogger',
      );
      let capturedCallback: ((data: CandleData) => void) | undefined;
      mockSubscribeToCandles.mockImplementation(({ callback }) => {
        capturedCallback = callback;
        return jest.fn();
      });

      channel.subscribe({
        symbol: 'BTC',
        interval: CandlePeriod.OneMinute,
        duration: TimeDuration.OneWeek,
        callback: jest.fn(),
      });
      flushConnectDebounce();
      capturedCallback?.({
        symbol: 'BTC',
        interval: CandlePeriod.OneMinute,
        candles: [
          {
            time: 1700000000000,
            open: '50000',
            high: '51000',
            low: '49000',
            close: '50500',
            volume: '100',
          },
        ],
      });
      jest.setSystemTime(new Date(1700000300000));
      const abortError = new Error('The operation was aborted');
      abortError.name = 'AbortError';
      mockFetchHistoricalCandles.mockRejectedValue(abortError);

      channel.subscribe({
        symbol: 'BTC',
        interval: CandlePeriod.OneMinute,
        duration: TimeDuration.OneWeek,
        callback: jest.fn(),
      });
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();

      expect(DevLogger.log).toHaveBeenCalledWith(
        'CandleStreamChannel: Failed to refresh stale cache',
        expect.objectContaining({
          symbol: 'BTC',
          interval: CandlePeriod.OneMinute,
          error: 'The operation was aborted',
        }),
      );
    });

    it('refreshes a stale routed cache from its venue', async () => {
      let capturedCallback: ((data: CandleData) => void) | undefined;
      mockSubscribeToCandles.mockImplementation(({ callback }) => {
        capturedCallback = callback;
        return jest.fn();
      });
      const options = {
        symbol: 'BTC',
        interval: CandlePeriod.OneMinute,
        duration: TimeDuration.OneWeek,
        providerId: 'lighter' as const,
      };
      channel.subscribe({ ...options, callback: jest.fn() });
      flushConnectDebounce();
      capturedCallback?.({
        symbol: 'BTC',
        interval: CandlePeriod.OneMinute,
        candles: [
          {
            time: 1700000000000,
            open: '50000',
            high: '51000',
            low: '49000',
            close: '50500',
            volume: '100',
          },
        ],
      });
      jest.setSystemTime(new Date(1700000300000));
      mockFetchHistoricalCandles.mockResolvedValue({
        symbol: 'BTC',
        interval: CandlePeriod.OneMinute,
        candles: [],
      });

      channel.subscribe({ ...options, callback: jest.fn() });

      expect(mockFetchHistoricalCandles).toHaveBeenCalledWith(
        expect.objectContaining({ symbol: 'BTC', providerId: 'lighter' }),
      );
    });

    it('logs non-error stale cache refresh rejections triggered by subscribe', async () => {
      const { DevLogger } = jest.requireMock(
        '../../../../../core/SDKConnect/utils/DevLogger',
      );
      let capturedCallback: ((data: CandleData) => void) | undefined;
      mockSubscribeToCandles.mockImplementation(({ callback }) => {
        capturedCallback = callback;
        return jest.fn();
      });

      channel.subscribe({
        symbol: 'BTC',
        interval: CandlePeriod.OneMinute,
        duration: TimeDuration.OneWeek,
        callback: jest.fn(),
      });
      flushConnectDebounce();
      capturedCallback?.({
        symbol: 'BTC',
        interval: CandlePeriod.OneMinute,
        candles: [
          {
            time: 1700000000000,
            open: '50000',
            high: '51000',
            low: '49000',
            close: '50500',
            volume: '100',
          },
        ],
      });
      jest.setSystemTime(new Date(1700000300000));
      jest.spyOn(channel, 'prewarmCandles').mockRejectedValue('history down');

      channel.subscribe({
        symbol: 'BTC',
        interval: CandlePeriod.OneMinute,
        duration: TimeDuration.OneWeek,
        callback: jest.fn(),
      });
      await Promise.resolve();

      expect(DevLogger.log).toHaveBeenCalledWith(
        'CandleStreamChannel: Failed to refresh stale cache',
        expect.objectContaining({
          symbol: 'BTC',
          interval: CandlePeriod.OneMinute,
          error: 'history down',
        }),
      );
    });

    it('swallows non-error prewarm fetch failures', async () => {
      mockFetchHistoricalCandles.mockRejectedValue('history down');

      await expect(
        channel.prewarmCandles(
          'BTC',
          CandlePeriod.OneHour,
          TimeDuration.OneWeek,
        ),
      ).resolves.toBeUndefined();

      expect(mockFetchHistoricalCandles).toHaveBeenCalledTimes(1);
    });

    it('rethrows abort errors during prewarm', async () => {
      const abortError = new Error('The operation was aborted');
      abortError.name = 'AbortError';
      mockFetchHistoricalCandles.mockRejectedValue(abortError);

      await expect(
        channel.prewarmCandles(
          'BTC',
          CandlePeriod.OneHour,
          TimeDuration.OneWeek,
        ),
      ).rejects.toThrow('The operation was aborted');
    });

    it('does not emit stale cached candles immediately on subscribe', () => {
      let capturedCallback: ((data: CandleData) => void) | undefined;
      mockSubscribeToCandles.mockImplementation(({ callback }) => {
        capturedCallback = callback;
        return jest.fn();
      });

      const firstSubscriber = jest.fn();
      channel.subscribe({
        symbol: 'BTC',
        interval: CandlePeriod.OneMinute,
        duration: TimeDuration.OneWeek,
        callback: firstSubscriber,
      });
      flushConnectDebounce();

      capturedCallback?.({
        symbol: 'BTC',
        interval: CandlePeriod.OneMinute,
        candles: [
          {
            time: 1700000000000,
            open: '50000',
            high: '51000',
            low: '49000',
            close: '50500',
            volume: '100',
          },
        ],
      });

      jest.setSystemTime(new Date(1700000300000));
      const secondSubscriber = jest.fn();
      channel.subscribe({
        symbol: 'BTC',
        interval: CandlePeriod.OneMinute,
        duration: TimeDuration.OneWeek,
        callback: secondSubscriber,
      });

      expect(secondSubscriber).not.toHaveBeenCalled();
      expect(mockFetchHistoricalCandles).toHaveBeenCalledWith({
        symbol: 'BTC',
        interval: CandlePeriod.OneMinute,
        limit: 500,
        endTime: 1700000300000,
      });
    });

    it('emits refreshed merged candles after subscribing with stale cache', async () => {
      let capturedCallback: ((data: CandleData) => void) | undefined;
      mockSubscribeToCandles.mockImplementation(({ callback }) => {
        capturedCallback = callback;
        return jest.fn();
      });

      channel.subscribe({
        symbol: 'BTC',
        interval: CandlePeriod.OneMinute,
        duration: TimeDuration.OneWeek,
        callback: jest.fn(),
      });
      flushConnectDebounce();
      capturedCallback?.({
        symbol: 'BTC',
        interval: CandlePeriod.OneMinute,
        candles: [
          {
            time: 1700000000000,
            open: '50000',
            high: '51000',
            low: '49000',
            close: '50500',
            volume: '100',
          },
        ],
      });

      jest.setSystemTime(new Date(1700000300000));
      const refreshedSubscriber = jest.fn();
      mockFetchHistoricalCandles.mockResolvedValue({
        symbol: 'BTC',
        interval: CandlePeriod.OneMinute,
        candles: [
          {
            time: 1700000240000,
            open: '50600',
            high: '51200',
            low: '50500',
            close: '51100',
            volume: '90',
          },
        ],
      });
      channel.subscribe({
        symbol: 'BTC',
        interval: CandlePeriod.OneMinute,
        duration: TimeDuration.OneWeek,
        callback: refreshedSubscriber,
      });

      expect(refreshedSubscriber).not.toHaveBeenCalled();
      await Promise.resolve();
      await Promise.resolve();

      expect(refreshedSubscriber).toHaveBeenCalledWith(
        expect.objectContaining({
          candles: [
            expect.objectContaining({ time: 1700000000000 }),
            expect.objectContaining({ time: 1700000240000 }),
          ],
        }),
      );
    });
  });

  describe('Initial Fetch Duration', () => {
    it('uses OneWeek duration on cold cache for lighter initial fetch', () => {
      mockSubscribeToCandles.mockReturnValue(jest.fn());

      channel.subscribe({
        symbol: 'BTC',
        interval: CandlePeriod.OneHour,
        duration: TimeDuration.OneDay,
        callback: jest.fn(),
      });
      flushConnectDebounce();

      expect(mockSubscribeToCandles).toHaveBeenCalledWith(
        expect.objectContaining({
          duration: TimeDuration.OneWeek,
        }),
      );
    });

    it('uses OneDay duration on cache hit for minimal fetch', () => {
      let capturedCallback: ((data: CandleData) => void) | undefined;
      mockSubscribeToCandles.mockImplementation(({ callback }) => {
        capturedCallback = callback;
        return jest.fn();
      });

      // First subscribe — populates cache
      channel.subscribe({
        symbol: 'BTC',
        interval: CandlePeriod.OneHour,
        duration: TimeDuration.OneDay,
        callback: jest.fn(),
      });
      flushConnectDebounce();
      capturedCallback?.(mockCandleData);

      // Disconnect then re-subscribe (simulates market revisit)
      channel.disconnect('BTC-1h');
      mockSubscribeToCandles.mockClear();

      channel.subscribe({
        symbol: 'BTC',
        interval: CandlePeriod.OneHour,
        duration: TimeDuration.OneDay,
        callback: jest.fn(),
      });
      flushConnectDebounce();

      expect(mockSubscribeToCandles).toHaveBeenCalledWith(
        expect.objectContaining({
          duration: TimeDuration.OneDay,
        }),
      );
    });

    it('shares WebSocket connection when subscribers use different durations for same symbol+interval', () => {
      mockSubscribeToCandles.mockReturnValue(jest.fn());

      channel.subscribe({
        symbol: 'BTC',
        interval: CandlePeriod.OneHour,
        duration: TimeDuration.OneDay,
        callback: jest.fn(),
      });
      channel.subscribe({
        symbol: 'BTC',
        interval: CandlePeriod.OneHour,
        duration: TimeDuration.YearToDate,
        callback: jest.fn(),
      });
      flushConnectDebounce();

      expect(mockSubscribeToCandles).toHaveBeenCalledTimes(1);
    });

    it('second subscriber receives cached data immediately', () => {
      let capturedCallback: ((data: CandleData) => void) | undefined;
      const firstCallback = jest.fn();
      const secondCallback = jest.fn();

      mockSubscribeToCandles.mockImplementation(({ callback }) => {
        capturedCallback = callback;
        return jest.fn();
      });

      channel.subscribe({
        symbol: 'BTC',
        interval: CandlePeriod.OneHour,
        duration: TimeDuration.YearToDate,
        callback: firstCallback,
      });
      flushConnectDebounce();

      capturedCallback?.(mockCandleData);

      channel.subscribe({
        symbol: 'BTC',
        interval: CandlePeriod.OneHour,
        duration: TimeDuration.OneDay,
        callback: secondCallback,
      });

      expect(secondCallback).toHaveBeenCalledWith(mockCandleData);
    });
  });

  describe('disconnect without cacheKey', () => {
    it('calls disconnectAll when disconnect is called without cacheKey', () => {
      const mockBtcUnsubscribe = jest.fn();
      const mockEthUnsubscribe = jest.fn();

      mockSubscribeToCandles
        .mockReturnValueOnce(mockBtcUnsubscribe)
        .mockReturnValueOnce(mockEthUnsubscribe);

      channel.subscribe({
        symbol: 'BTC',
        interval: CandlePeriod.OneHour,
        duration: TimeDuration.OneDay,
        callback: jest.fn(),
      });
      channel.subscribe({
        symbol: 'ETH',
        interval: CandlePeriod.OneHour,
        duration: TimeDuration.OneDay,
        callback: jest.fn(),
      });
      flushConnectDebounce();

      channel.disconnect();

      expect(mockBtcUnsubscribe).toHaveBeenCalled();
      expect(mockEthUnsubscribe).toHaveBeenCalled();
    });

    it('calls disconnectAll when disconnect is called with undefined cacheKey', () => {
      const mockBtcUnsubscribe = jest.fn();

      mockSubscribeToCandles.mockReturnValueOnce(mockBtcUnsubscribe);

      channel.subscribe({
        symbol: 'BTC',
        interval: CandlePeriod.OneHour,
        duration: TimeDuration.OneDay,
        callback: jest.fn(),
      });
      flushConnectDebounce();

      channel.disconnect(undefined);

      expect(mockBtcUnsubscribe).toHaveBeenCalled();
    });
  });

  describe('subscription errors', () => {
    interface ControllerCandleParams {
      callback: (data: CandleData) => void;
      onError: (error: Error) => void;
    }

    it('keeps the controller reader through an asynchronous error until teardown', () => {
      let controllerParams: ControllerCandleParams | undefined;
      const mockUnsubscribe = jest.fn();
      mockSubscribeToCandles.mockImplementation(
        (params: ControllerCandleParams) => {
          controllerParams = params;
          return mockUnsubscribe;
        },
      );
      const callback = jest.fn();
      const onError = jest.fn();
      const error = new Error('Network request failed');
      const unsubscribe = channel.subscribe({
        symbol: 'BTC',
        interval: CandlePeriod.OneHour,
        duration: TimeDuration.OneDay,
        callback,
        onError,
      });
      flushConnectDebounce();

      controllerParams?.onError(error);
      controllerParams?.callback(mockCandleData);
      unsubscribe();
      flushTeardownDelay();

      expect(onError).toHaveBeenCalledWith(error);
      expect(callback).toHaveBeenCalledWith(mockCandleData);
      expect(mockUnsubscribe).toHaveBeenCalledTimes(1);
    });

    it('reports one error until candles arrive again', () => {
      let controllerParams: ControllerCandleParams | undefined;
      mockSubscribeToCandles.mockImplementation(
        (params: ControllerCandleParams) => {
          controllerParams = params;
          return jest.fn();
        },
      );
      const onError = jest.fn();
      channel.subscribe({
        symbol: 'BTC',
        interval: CandlePeriod.OneHour,
        duration: TimeDuration.OneDay,
        callback: jest.fn(),
        onError,
      });
      flushConnectDebounce();

      controllerParams?.onError(new Error('first attempt'));
      controllerParams?.onError(new Error('retry attempt'));
      controllerParams?.callback(mockCandleData);
      controllerParams?.onError(new Error('after a delivery'));

      expect(onError.mock.calls).toEqual([
        [new Error('first attempt')],
        [new Error('after a delivery')],
      ]);
    });

    it('opens a new controller subscription when a new subscriber joins a failed key', () => {
      const controllerParams: ControllerCandleParams[] = [];
      const unsubscribes = [jest.fn(), jest.fn()];
      mockSubscribeToCandles.mockImplementation(
        (params: ControllerCandleParams) => {
          controllerParams.push(params);
          return unsubscribes[controllerParams.length - 1];
        },
      );
      const options = {
        symbol: 'BTC',
        interval: CandlePeriod.OneHour,
        duration: TimeDuration.OneDay,
      };
      const statsCallback = jest.fn();
      const chartCallback = jest.fn();
      channel.subscribe({ ...options, callback: statsCallback });
      flushConnectDebounce();
      controllerParams[0].onError(new Error('retries spent'));

      channel.subscribe({ ...options, callback: chartCallback });
      flushConnectDebounce();
      controllerParams[0].callback(mockCandleData);
      controllerParams[1].callback(mockCandleData);

      expect(mockSubscribeToCandles).toHaveBeenCalledTimes(2);
      expect(unsubscribes[0]).toHaveBeenCalledTimes(1);
      expect(unsubscribes[0].mock.invocationCallOrder[0]).toBeGreaterThan(
        mockSubscribeToCandles.mock.invocationCallOrder[1],
      );
      expect(unsubscribes[1]).not.toHaveBeenCalled();
      expect(statsCallback).toHaveBeenCalledTimes(1);
      expect(chartCallback).toHaveBeenCalledTimes(1);
    });

    it('opens the new controller subscription with the failed reader duration', () => {
      const controllerParams: (ControllerCandleParams & {
        duration: TimeDuration;
      })[] = [];
      mockSubscribeToCandles.mockImplementation(
        (params: ControllerCandleParams & { duration: TimeDuration }) => {
          controllerParams.push(params);
          return jest.fn();
        },
      );
      const options = {
        symbol: 'BTC',
        interval: CandlePeriod.OneHour,
        duration: TimeDuration.OneDay,
        callback: jest.fn(),
      };
      channel.subscribe(options);
      flushConnectDebounce();
      controllerParams[0].callback(mockCandleData);
      controllerParams[0].onError(new Error('socket subscribe rejected'));

      channel.subscribe(options);
      flushConnectDebounce();

      expect(controllerParams.map((params) => params.duration)).toEqual([
        TimeDuration.OneWeek,
        TimeDuration.OneWeek,
      ]);
    });

    it('keeps the failed controller reader when a new subscriber joins while the controller is not ready', () => {
      let controllerParams: ControllerCandleParams | undefined;
      const mockUnsubscribe = jest.fn();
      mockSubscribeToCandles.mockImplementation(
        (params: ControllerCandleParams) => {
          controllerParams = params;
          return mockUnsubscribe;
        },
      );
      const options = {
        symbol: 'BTC',
        interval: CandlePeriod.OneHour,
        duration: TimeDuration.OneDay,
      };
      const firstCallback = jest.fn();
      channel.subscribe({ ...options, callback: firstCallback });
      flushConnectDebounce();
      controllerParams?.onError(new Error('retries spent'));
      mockIsCurrentlyReinitializing.mockReturnValue(true);

      channel.subscribe({ ...options, callback: jest.fn() });
      jest.advanceTimersByTime(PERPS_CONSTANTS.ReconnectionCleanupDelayMs);
      controllerParams?.callback(mockCandleData);

      expect(mockSubscribeToCandles).toHaveBeenCalledTimes(1);
      expect(mockUnsubscribe).not.toHaveBeenCalled();
      expect(firstCallback).toHaveBeenCalledWith(mockCandleData);
    });

    it('shares the controller subscription with a new subscriber once candles arrive after an error', () => {
      let controllerParams: ControllerCandleParams | undefined;
      mockSubscribeToCandles.mockImplementation(
        (params: ControllerCandleParams) => {
          controllerParams = params;
          return jest.fn();
        },
      );
      const options = {
        symbol: 'BTC',
        interval: CandlePeriod.OneHour,
        duration: TimeDuration.OneDay,
        callback: jest.fn(),
      };
      channel.subscribe(options);
      flushConnectDebounce();
      controllerParams?.onError(new Error('one retry failed'));
      controllerParams?.callback(mockCandleData);

      channel.subscribe(options);
      flushConnectDebounce();

      expect(mockSubscribeToCandles).toHaveBeenCalledTimes(1);
    });

    it('keeps the controller subscription when the error is reported while subscribing', () => {
      let controllerParams: ControllerCandleParams | undefined;
      const mockUnsubscribe = jest.fn();
      mockSubscribeToCandles.mockImplementation(
        (params: ControllerCandleParams) => {
          controllerParams = params;
          params.onError(new Error('CLIENT_NOT_INITIALIZED'));
          return mockUnsubscribe;
        },
      );
      const callback = jest.fn();
      const unsubscribe = channel.subscribe({
        symbol: 'BTC',
        interval: CandlePeriod.OneHour,
        duration: TimeDuration.OneDay,
        callback,
      });
      flushConnectDebounce();

      controllerParams?.callback(mockCandleData);
      unsubscribe();
      flushTeardownDelay();

      expect(callback).toHaveBeenCalledWith(mockCandleData);
      expect(mockSubscribeToCandles).toHaveBeenCalledTimes(1);
      expect(mockUnsubscribe).toHaveBeenCalledTimes(1);
    });
  });

  describe('reconnect', () => {
    it('reconnects an untagged HIP-3 dex named lighter separately from a Lighter listing', () => {
      mockSubscribeToCandles.mockReturnValue(jest.fn());
      const options = {
        interval: CandlePeriod.OneHour,
        duration: TimeDuration.OneDay,
        callback: jest.fn(),
      };
      channel.subscribe({ ...options, symbol: 'lighter:FOO-USD' });
      channel.subscribe({
        ...options,
        symbol: 'FOO-USD',
        providerId: 'lighter',
      });
      flushConnectDebounce();
      mockSubscribeToCandles.mockClear();
      channel.reconnect();
      flushConnectDebounce();
      expect(mockSubscribeToCandles).toHaveBeenCalledTimes(2);
      expect(mockSubscribeToCandles).toHaveBeenCalledWith(
        expect.objectContaining({
          symbol: 'lighter:FOO-USD',
          interval: CandlePeriod.OneHour,
        }),
      );
      expect(mockSubscribeToCandles).toHaveBeenCalledWith(
        expect.objectContaining({
          symbol: 'FOO-USD',
          providerId: 'lighter',
          interval: CandlePeriod.OneHour,
        }),
      );
    });
    it('should correctly parse cache keys with coin symbols containing hyphens', () => {
      const mockEthUsdUnsubscribe = jest.fn();
      const mockBtcUnsubscribe = jest.fn();

      mockSubscribeToCandles
        .mockReturnValueOnce(mockEthUsdUnsubscribe)
        .mockReturnValueOnce(mockBtcUnsubscribe);

      channel.subscribe({
        symbol: 'ETH-USD',
        interval: CandlePeriod.OneHour,
        duration: TimeDuration.OneDay,
        callback: jest.fn(),
      });
      channel.subscribe({
        symbol: 'BTC',
        interval: CandlePeriod.OneDay,
        duration: TimeDuration.OneWeek,
        callback: jest.fn(),
      });
      flushConnectDebounce();

      mockSubscribeToCandles.mockClear();

      channel.reconnect();
      flushConnectDebounce();

      expect(mockSubscribeToCandles).toHaveBeenCalledTimes(2);
      expect(mockSubscribeToCandles).toHaveBeenCalledWith(
        expect.objectContaining({
          symbol: 'ETH-USD',
          interval: CandlePeriod.OneHour,
        }),
      );
      expect(mockSubscribeToCandles).toHaveBeenCalledWith(
        expect.objectContaining({
          symbol: 'BTC',
          interval: CandlePeriod.OneDay,
        }),
      );
    });

    it('should handle multiple coins with hyphens correctly', () => {
      const mockUnsubscribe1 = jest.fn();
      const mockUnsubscribe2 = jest.fn();
      const mockUnsubscribe3 = jest.fn();

      mockSubscribeToCandles
        .mockReturnValueOnce(mockUnsubscribe1)
        .mockReturnValueOnce(mockUnsubscribe2)
        .mockReturnValueOnce(mockUnsubscribe3);

      channel.subscribe({
        symbol: 'ETH-USD',
        interval: CandlePeriod.OneHour,
        duration: TimeDuration.OneDay,
        callback: jest.fn(),
      });
      channel.subscribe({
        symbol: 'BTC-USD',
        interval: CandlePeriod.TwoHours,
        duration: TimeDuration.OneDay,
        callback: jest.fn(),
      });
      channel.subscribe({
        symbol: 'SOL-USD',
        interval: CandlePeriod.FourHours,
        duration: TimeDuration.OneWeek,
        callback: jest.fn(),
      });
      flushConnectDebounce();

      mockSubscribeToCandles.mockClear();

      channel.reconnect();
      flushConnectDebounce();

      expect(mockSubscribeToCandles).toHaveBeenCalledTimes(3);
      expect(mockSubscribeToCandles).toHaveBeenCalledWith(
        expect.objectContaining({
          symbol: 'ETH-USD',
          interval: CandlePeriod.OneHour,
        }),
      );
      expect(mockSubscribeToCandles).toHaveBeenCalledWith(
        expect.objectContaining({
          symbol: 'BTC-USD',
          interval: CandlePeriod.TwoHours,
        }),
      );
      expect(mockSubscribeToCandles).toHaveBeenCalledWith(
        expect.objectContaining({
          symbol: 'SOL-USD',
          interval: CandlePeriod.FourHours,
        }),
      );
    });
  });

  describe('mergeCandleData', () => {
    // mergeCandleData is a private static helper invoked from the controller
    // subscribe callback. We access it directly to exercise the merge
    // invariants in isolation — this is the most regression-prone bit of the
    // cache-merge fix for the "candles before the visible range disappear"
    // bug when switching intervals (OneWeek → OneDay revisit).
    const mergeCandleData = (
      CandleStreamChannel as unknown as {
        mergeCandleData: (
          existing: CandleData | undefined,
          incoming: CandleData,
        ) => CandleData;
      }
    ).mergeCandleData;

    // Hardcoded to mirror the documented invariant in CandleStreamChannel.
    // If the constant changes, this test should be updated alongside it.
    const MAX_CACHED_CANDLES = 1000;

    const makeCandle = (
      time: number,
      overrides: Partial<CandleData['candles'][number]> = {},
    ): CandleData['candles'][number] => ({
      time,
      open: '50000',
      high: '51000',
      low: '49000',
      close: '50500',
      volume: '100',
      ...overrides,
    });

    const makeCandleData = (
      overrides: Partial<CandleData> = {},
    ): CandleData => ({
      symbol: 'BTC',
      interval: CandlePeriod.OneHour,
      candles: [],
      ...overrides,
    });

    it('returns incoming unchanged when existing is undefined', () => {
      const incoming = makeCandleData({
        candles: [makeCandle(1700000000000)],
      });

      const result = mergeCandleData(undefined, incoming);

      expect(result).toBe(incoming);
    });

    it('returns incoming unchanged when existing has no candles', () => {
      const existing = makeCandleData({ candles: [] });
      const incoming = makeCandleData({
        candles: [makeCandle(1700000000000)],
      });

      const result = mergeCandleData(existing, incoming);

      expect(result).toBe(incoming);
    });

    it('prefers incoming candle on overlapping timestamp', () => {
      const overlappingTime = 1700000000000;
      const existing = makeCandleData({
        candles: [makeCandle(overlappingTime, { close: '50500' })],
      });
      const incoming = makeCandleData({
        candles: [makeCandle(overlappingTime, { close: '99999' })],
      });

      const result = mergeCandleData(existing, incoming);

      expect(result.candles).toHaveLength(1);
      expect(result.candles[0].close).toBe('99999');
    });

    it('preserves older cached candles outside the incoming range', () => {
      // Simulates the OneWeek → OneDay revisit bug: cached week-long history
      // must survive a lighter day-long refetch instead of being replaced.
      const existing = makeCandleData({
        candles: [
          makeCandle(1699000000000),
          makeCandle(1699500000000),
          makeCandle(1700000000000),
        ],
      });
      const incoming = makeCandleData({
        candles: [makeCandle(1700000000000), makeCandle(1700100000000)],
      });

      const result = mergeCandleData(existing, incoming);

      expect(result.candles.map((candle) => candle.time)).toEqual([
        1699000000000, 1699500000000, 1700000000000, 1700100000000,
      ]);
    });

    it('returns merged candles sorted ascending by time', () => {
      const existing = makeCandleData({
        candles: [makeCandle(1700000000000), makeCandle(1699000000000)],
      });
      const incoming = makeCandleData({
        candles: [makeCandle(1700200000000), makeCandle(1700100000000)],
      });

      const result = mergeCandleData(existing, incoming);

      const times = result.candles.map((candle) => candle.time);
      const sortedTimes = [...times].sort((a, b) => a - b);
      expect(times).toEqual(sortedTimes);
    });

    it('caps merged result at MAX_CACHED_CANDLES keeping the newest window', () => {
      // 600 existing + 600 incoming with no overlap → 1200 unique candles.
      const existingCandles = Array.from({ length: 600 }, (_, index) =>
        makeCandle(1_000_000 + index),
      );
      const incomingCandles = Array.from({ length: 600 }, (_, index) =>
        makeCandle(2_000_000 + index),
      );
      const existing = makeCandleData({ candles: existingCandles });
      const incoming = makeCandleData({ candles: incomingCandles });

      const result = mergeCandleData(existing, incoming);

      expect(result.candles).toHaveLength(MAX_CACHED_CANDLES);
      // Newest window is preserved: slice(-1000) over the ascending merged
      // list drops the oldest 200 existing candles and keeps everything else.
      expect(result.candles[0].time).toBe(1_000_000 + 200);
      expect(result.candles[result.candles.length - 1].time).toBe(
        2_000_000 + 599,
      );
    });

    it('returns incoming when existing.symbol differs from incoming.symbol', () => {
      const existing = makeCandleData({
        symbol: 'ETH',
        candles: [makeCandle(1699000000000)],
      });
      const incoming = makeCandleData({
        symbol: 'BTC',
        candles: [makeCandle(1700000000000)],
      });

      const result = mergeCandleData(existing, incoming);

      expect(result).toBe(incoming);
    });

    it('returns incoming when existing.interval differs from incoming.interval', () => {
      const existing = makeCandleData({
        interval: CandlePeriod.FiveMinutes,
        candles: [makeCandle(1699000000000)],
      });
      const incoming = makeCandleData({
        interval: CandlePeriod.OneHour,
        candles: [makeCandle(1700000000000)],
      });

      const result = mergeCandleData(existing, incoming);

      expect(result).toBe(incoming);
    });

    it('preserves incoming symbol and interval on the merged result', () => {
      const existing = makeCandleData({
        symbol: 'BTC',
        interval: CandlePeriod.OneHour,
        candles: [makeCandle(1699000000000)],
      });
      const incoming = makeCandleData({
        symbol: 'BTC',
        interval: CandlePeriod.OneHour,
        candles: [makeCandle(1700000000000)],
      });

      const result = mergeCandleData(existing, incoming);

      expect(result.symbol).toBe('BTC');
      expect(result.interval).toBe(CandlePeriod.OneHour);
    });
  });
});
