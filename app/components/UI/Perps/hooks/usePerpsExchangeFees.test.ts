import { renderHook, waitFor, act } from '@testing-library/react-native';
import { PROVIDER_CONFIG } from '../constants/perpsConfig';
import Logger from '../../../../util/Logger';
import { usePerpsExchangeFees } from './usePerpsExchangeFees';

interface ExchangeFeeRates {
  symbol: string;
  taker: { feeRate: number };
  maker: { feeRate: number };
}

interface FeeRatesSubscriber {
  providerId: string;
  symbol: string;
  callback: (rates: ExchangeFeeRates | null) => void;
  onError?: (error: Error) => void;
}

jest.mock('../providers/PerpsStreamManager', () => {
  const subscribers = new Map<string, FeeRatesSubscriber>();
  const subscribeToFeeRates = jest.fn((params: FeeRatesSubscriber) => {
    subscribers.set(params.providerId, params);
    return () => {
      subscribers.delete(params.providerId);
    };
  });
  // A stable channel and manager, as the provider exposes them in the app.
  const feeRates = { subscribeToFeeRates };
  const streamManager = { feeRates };
  return {
    getStreamManagerInstance: () => streamManager,
    usePerpsStream: () => streamManager,
    __feeRatesSubscribers: subscribers,
    __subscribeToFeeRates: subscribeToFeeRates,
  };
});

jest.mock('../../../../util/Logger', () => ({
  __esModule: true,
  default: { error: jest.fn() },
}));

// The fee-rates channel stub the hook subscribes through. Tests deliver
// rates, failures and context resets through the recorded subscribers.
const streamManagerMock: {
  __feeRatesSubscribers: Map<string, FeeRatesSubscriber>;
  __subscribeToFeeRates: jest.Mock;
} = jest.requireMock('../providers/PerpsStreamManager');
const feeRatesSubscribers = streamManagerMock.__feeRatesSubscribers;
const subscribeToFeeRates = streamManagerMock.__subscribeToFeeRates;

const deliverRates = (
  providerId: string,
  takerFeeRate: number,
  makerFeeRate: number,
): void => {
  feeRatesSubscribers.get(providerId)?.callback({
    symbol: 'BTC',
    taker: { feeRate: takerFeeRate },
    maker: { feeRate: makerFeeRate },
  });
};

const deliverError = (providerId: string, message: string): void => {
  feeRatesSubscribers.get(providerId)?.onError?.(new Error(message));
};

describe('usePerpsExchangeFees', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    feeRatesSubscribers.clear();
  });

  it('subscribes to the fee-rates stream once per default-exchange venue', () => {
    renderHook(() => usePerpsExchangeFees());

    expect(subscribeToFeeRates).toHaveBeenCalledTimes(2);
    expect(subscribeToFeeRates).toHaveBeenCalledWith(
      expect.objectContaining({
        symbol: 'BTC',
        providerId: PROVIDER_CONFIG.DefaultProvider,
      }),
    );
    expect(subscribeToFeeRates).toHaveBeenCalledWith(
      expect.objectContaining({
        symbol: 'BTC',
        providerId: PROVIDER_CONFIG.LighterProvider,
      }),
    );
  });

  it('loads maker and taker rates for each default-exchange venue', async () => {
    const { result } = renderHook(() => usePerpsExchangeFees());

    await act(async () => {
      deliverRates(PROVIDER_CONFIG.DefaultProvider, 0.00045, 0.00015);
      deliverRates(PROVIDER_CONFIG.LighterProvider, 0.0005, 0.0002);
    });

    expect(result.current[PROVIDER_CONFIG.DefaultProvider]).toEqual({
      maker: 0.00015,
      taker: 0.00045,
    });
    expect(result.current[PROVIDER_CONFIG.LighterProvider]).toEqual({
      maker: 0.0002,
      taker: 0.0005,
    });
  });

  it('marks a venue unavailable instead of quoting a zero when its first read fails', async () => {
    const { result } = renderHook(() => usePerpsExchangeFees());

    await act(async () => {
      deliverRates(PROVIDER_CONFIG.DefaultProvider, 0.00045, 0.00015);
      deliverError(PROVIDER_CONFIG.LighterProvider, 'quote unavailable');
    });

    expect(result.current[PROVIDER_CONFIG.DefaultProvider]).toEqual({
      maker: 0.00015,
      taker: 0.00045,
    });
    expect(result.current[PROVIDER_CONFIG.LighterProvider]).toEqual({
      unavailable: true,
    });
    expect(Logger.error).toHaveBeenCalledTimes(1);
    expect(Logger.error).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'quote unavailable' }),
      expect.objectContaining({
        context: expect.objectContaining({
          name: 'usePerpsExchangeFees.stream',
          data: { providerId: PROVIDER_CONFIG.LighterProvider },
        }),
      }),
    );
  });

  it('logs an unquoted failure once, not once per re-read attempt', async () => {
    renderHook(() => usePerpsExchangeFees());

    await act(async () => {
      deliverError(PROVIDER_CONFIG.LighterProvider, 'quote unavailable');
      deliverError(PROVIDER_CONFIG.LighterProvider, 'quote unavailable');
    });

    expect(Logger.error).toHaveBeenCalledTimes(1);
  });

  it('keeps a quoted fee current when a re-read fails', async () => {
    const { result } = renderHook(() => usePerpsExchangeFees());

    await act(async () => {
      deliverRates(PROVIDER_CONFIG.LighterProvider, 0.0005, 0.0002);
    });
    await act(async () => {
      deliverError(PROVIDER_CONFIG.LighterProvider, 're-read failed');
    });

    expect(result.current[PROVIDER_CONFIG.LighterProvider]).toEqual({
      maker: 0.0002,
      taker: 0.0005,
    });
    expect(result.current[PROVIDER_CONFIG.LighterProvider]).not.toEqual(
      expect.objectContaining({ unavailable: true }),
    );
  });

  it('clears a venue quote when the stream moves to another account', async () => {
    const { result } = renderHook(() => usePerpsExchangeFees());

    await act(async () => {
      deliverRates(PROVIDER_CONFIG.LighterProvider, 0.0005, 0.0002);
    });
    await act(async () => {
      // The context moved: the next delivery is the new account's rates.
      feeRatesSubscribers.get(PROVIDER_CONFIG.LighterProvider)?.callback(null);
    });

    expect(result.current[PROVIDER_CONFIG.LighterProvider]).toBeUndefined();
  });

  it('unsubscribes every venue on unmount', () => {
    const { unmount } = renderHook(() => usePerpsExchangeFees());

    expect(feeRatesSubscribers.size).toBe(2);
    unmount();

    expect(feeRatesSubscribers.size).toBe(0);
  });
});
