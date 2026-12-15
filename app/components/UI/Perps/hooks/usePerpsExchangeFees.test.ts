import { renderHook, waitFor } from '@testing-library/react-native';
import Engine from '../../../../core/Engine';
import { PROVIDER_CONFIG } from '../constants/perpsConfig';
import Logger from '../../../../util/Logger';
import { usePerpsExchangeFees } from './usePerpsExchangeFees';
import { useSelector } from 'react-redux';

jest.mock('../../../../util/Logger', () => ({
  __esModule: true,
  default: { error: jest.fn() },
}));

jest.mock('../../../../core/Engine', () => ({
  context: {
    PerpsController: {
      calculateFees: jest.fn(),
    },
  },
}));

// Retry delays are policy, not a subject of these tests: collapse them so
// the bounded retry settles inside the default test timeout.
jest.mock('../utils/feeQuoteRetry', () => ({
  ...jest.requireActual('../utils/feeQuoteRetry'),
  FEE_QUOTE_RETRY_DELAY_MS: 0,
}));

jest.mock('react-redux', () => ({
  useSelector: jest.fn(),
}));

const calculateFees = Engine.context.PerpsController.calculateFees as jest.Mock;
const mockUseSelector = useSelector as jest.MockedFunction<typeof useSelector>;

/** The selected account the account selector reports; tests mutate it. */
let selectedAddress: string | undefined =
  '0x1234567890123456789012345678901234567890';

describe('usePerpsExchangeFees', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    selectedAddress = '0x1234567890123456789012345678901234567890';
    mockUseSelector.mockImplementation(() => ({ address: selectedAddress }));
  });

  it('loads maker and taker rates for each default-exchange venue', async () => {
    calculateFees.mockImplementation(
      async ({
        providerId,
        isMaker,
      }: {
        providerId: string;
        isMaker: boolean;
      }) => ({
        feeRate:
          providerId === PROVIDER_CONFIG.LighterProvider
            ? isMaker
              ? 0.0002
              : 0.0005
            : isMaker
              ? 0.00015
              : 0.00045,
      }),
    );

    const { result } = renderHook(() => usePerpsExchangeFees());

    await waitFor(() =>
      expect(result.current[PROVIDER_CONFIG.LighterProvider]).toEqual({
        maker: 0.0002,
        taker: 0.0005,
      }),
    );
    expect(result.current[PROVIDER_CONFIG.DefaultProvider]).toEqual({
      maker: 0.00015,
      taker: 0.00045,
    });
  });

  it('marks a venue unavailable instead of quoting a zero when its quote fails', async () => {
    calculateFees.mockImplementation(
      async ({ providerId }: { providerId: string }) => {
        if (providerId === PROVIDER_CONFIG.LighterProvider) {
          throw new Error('quote unavailable');
        }
        return { feeRate: 0.0004 };
      },
    );

    const { result } = renderHook(() => usePerpsExchangeFees());

    await waitFor(() =>
      expect(result.current[PROVIDER_CONFIG.DefaultProvider]).toEqual({
        maker: 0.0004,
        taker: 0.0004,
      }),
    );
    expect(result.current[PROVIDER_CONFIG.LighterProvider]).toEqual({
      unavailable: true,
    });
    expect(Logger.error).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'quote unavailable' }),
      expect.objectContaining({
        context: expect.objectContaining({
          name: 'usePerpsExchangeFees.loadFees',
          data: { providerId: PROVIDER_CONFIG.LighterProvider },
        }),
      }),
    );
  });

  it('retries a failing quote until the venue account becomes ready', async () => {
    let lightQuoteAttempts = 0;
    calculateFees.mockImplementation(
      async ({
        providerId,
        isMaker,
      }: {
        providerId: string;
        isMaker: boolean;
      }) => {
        if (providerId === PROVIDER_CONFIG.LighterProvider) {
          // One attempt quotes both sides; count the maker call of the pair.
          if (isMaker) {
            lightQuoteAttempts += 1;
          }
          if (lightQuoteAttempts <= 2) {
            throw new Error('Lighter fee quote unavailable');
          }
          return { feeRate: 0.0005 };
        }
        return { feeRate: 0.00045 };
      },
    );

    const { result } = renderHook(() => usePerpsExchangeFees());

    await waitFor(() =>
      expect(result.current[PROVIDER_CONFIG.LighterProvider]).toEqual({
        maker: 0.0005,
        taker: 0.0005,
      }),
    );
    expect(lightQuoteAttempts).toBe(3);
  });

  it('stops at the bounded attempt budget and reports unavailable', async () => {
    let lightQuoteAttempts = 0;
    calculateFees.mockImplementation(
      async ({
        providerId,
        isMaker,
      }: {
        providerId: string;
        isMaker: boolean;
      }) => {
        if (providerId === PROVIDER_CONFIG.LighterProvider) {
          // One attempt quotes both sides; count the maker call of the pair.
          if (isMaker) {
            lightQuoteAttempts += 1;
          }
          throw new Error('quote unavailable');
        }
        return { feeRate: 0.00045 };
      },
    );

    const { result } = renderHook(() => usePerpsExchangeFees());

    await waitFor(() =>
      expect(result.current[PROVIDER_CONFIG.LighterProvider]).toEqual({
        unavailable: true,
      }),
    );
    // Two calls per attempt (maker and taker), never retried past the bound.
    expect(lightQuoteAttempts).toBe(3);
  });

  it('re-quotes every venue when the selected account changes', async () => {
    calculateFees.mockResolvedValue({ feeRate: 0.00045 });

    const { result, rerender } = renderHook((props: void) =>
      usePerpsExchangeFees(),
    );

    await waitFor(() =>
      expect(result.current[PROVIDER_CONFIG.LighterProvider]).toEqual({
        maker: 0.00045,
        taker: 0.00045,
      }),
    );
    const callsAfterFirstLoad = calculateFees.mock.calls.length;

    selectedAddress = '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
    rerender(undefined);

    await waitFor(() =>
      expect(calculateFees.mock.calls.length).toBeGreaterThan(
        callsAfterFirstLoad,
      ),
    );
    await waitFor(() =>
      expect(result.current[PROVIDER_CONFIG.DefaultProvider]).toEqual({
        maker: 0.00045,
        taker: 0.00045,
      }),
    );
  });

  it('publishes each venue as its quote lands instead of waiting for the slowest', async () => {
    // Lighter's quote never settles within the test: its retry budget must
    // not hold the Hyperliquid quote hostage.
    calculateFees.mockImplementation(
      async ({ providerId }: { providerId: string }) =>
        providerId === PROVIDER_CONFIG.LighterProvider
          ? new Promise(() => undefined)
          : { feeRate: 0.00045 },
    );

    const { result } = renderHook(() => usePerpsExchangeFees());

    await waitFor(() =>
      expect(result.current[PROVIDER_CONFIG.DefaultProvider]).toEqual({
        maker: 0.00045,
        taker: 0.00045,
      }),
    );
    expect(result.current[PROVIDER_CONFIG.LighterProvider]).toBeUndefined();
  });

  it('clears the previous account quotes when the selected account changes', async () => {
    calculateFees.mockResolvedValue({ feeRate: 0.00045 });

    const { result, rerender } = renderHook((props: void) =>
      usePerpsExchangeFees(),
    );

    await waitFor(() =>
      expect(result.current[PROVIDER_CONFIG.LighterProvider]).toEqual({
        maker: 0.00045,
        taker: 0.00045,
      }),
    );

    // The new account's quotes are still in flight: the previous account's
    // rates must not keep rendering under the new wallet.
    calculateFees.mockImplementation(async () => new Promise(() => undefined));
    selectedAddress = '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';
    rerender(undefined);

    await waitFor(() => {
      expect(result.current[PROVIDER_CONFIG.LighterProvider]).toBeUndefined();
      expect(result.current[PROVIDER_CONFIG.DefaultProvider]).toBeUndefined();
    });
  });
});
