import React from 'react';
import { act, screen, waitFor } from '@testing-library/react-native';

import HeadlessHost, {
  HEADLESS_HOST_CONTAINER_TEST_ID,
  WALLET_ADDRESS_TIMEOUT_MS,
  createHeadlessHostNavDetails,
  type HeadlessHostParams,
} from './HeadlessHost';
import {
  __resetSessionRegistryForTests,
  closeSession,
  createSession,
  getSession,
} from '../../headless/sessionRegistry';
import type { Quote } from '../../types';
import renderWithProvider, {
  renderScreen,
} from '../../../../../util/test/renderWithProvider';
import Routes from '../../../../../constants/navigation/Routes';

// =============================================================================
// Mocks
// =============================================================================
// HeadlessHost is heavily orchestrated; mock every hook it consumes so the
// suite focuses on the orchestration logic itself (which paths fire, with
// what context, and how status / error guards interact). Integration with
// the real `useContinueWithQuote`, `useRampsPaymentMethods`, etc. is covered
// in their own test suites.

const mockGoBack = jest.fn();
const mockNavigate = jest.fn();
const mockAddListener = jest.fn();
const mockHeadlessEntrySetOptions = jest.fn();
const mockContinueWithQuote = jest.fn();
const mockUseContinueWithQuoteOptions = jest.fn();
let mockIsFocused = true;
let mockRouteParamsOverride: HeadlessHostParams | null = null;

interface BeforeRemoveEvent {
  data: { action: { type: string } };
}
let registeredBeforeRemoveListener: ((e?: BeforeRemoveEvent) => void) | null =
  null;
const DEFAULT_GO_BACK_EVENT: BeforeRemoveEvent = {
  data: { action: { type: 'GO_BACK' } },
};

jest.mock('@react-navigation/native', () => {
  const actual = jest.requireActual('@react-navigation/native');
  return {
    ...actual,
    useNavigation: () => ({
      goBack: mockGoBack,
      navigate: mockNavigate,
      addListener: mockAddListener,
      getParent: () => ({
        getParent: () => ({
          setOptions: mockHeadlessEntrySetOptions,
        }),
      }),
    }),
    useIsFocused: () => mockIsFocused,
    useRoute: () =>
      mockRouteParamsOverride
        ? { params: mockRouteParamsOverride }
        : actual.useRoute(),
  };
});

// Focus-dismissal is unit-tested in its own suite. Here we only assert the
// Host wires the `disabled` flag correctly from its params, so mock the hook
// and capture its arguments.
const mockUseHeadlessSessionFocusDismissal = jest.fn();
jest.mock('../../headless/useHeadlessSessionFocusDismissal', () => ({
  useHeadlessSessionFocusDismissal: (...args: unknown[]) =>
    mockUseHeadlessSessionFocusDismissal(...args),
}));

// Keep the real `setHeadlessEntryCardTouchThrough` (asserted via the
// navigation setOptions mock) but spy on `dismissHeadlessFlow` so the
// terminal-error teardown can be asserted in isolation. `dismissHeadlessFlow`
// pops the transparent HEADLESS_ENTRY modal; its absence on the error path
// was the bug that froze the app over the confirmation screen.
const mockDismissHeadlessFlow = jest.fn();
jest.mock('../../headless/headlessEntryNavigation', () => {
  const actual = jest.requireActual('../../headless/headlessEntryNavigation');
  return {
    ...actual,
    dismissHeadlessFlow: (...args: unknown[]) =>
      mockDismissHeadlessFlow(...args),
  };
});

jest.mock('../../hooks/useContinueWithQuote', () => ({
  __esModule: true,
  default: (options?: unknown) => {
    mockUseContinueWithQuoteOptions(options);
    return { continueWithQuote: mockContinueWithQuote };
  },
}));

const mockUseRampAccountAddress = jest.fn();
jest.mock('../../hooks/useRampAccountAddress', () => ({
  __esModule: true,
  default: (chainId: unknown) => mockUseRampAccountAddress(chainId),
}));

const mockUseRampsUserRegion = jest.fn();
jest.mock('../../hooks/useRampsUserRegion', () => ({
  useRampsUserRegion: () => mockUseRampsUserRegion(),
}));

const mockUseRampsPaymentMethods = jest.fn();
jest.mock('../../hooks/useRampsPaymentMethods', () => ({
  useRampsPaymentMethods: () => mockUseRampsPaymentMethods(),
}));

const mockTrackEvent = jest.fn();
jest.mock('../../hooks/useAnalytics', () => ({
  __esModule: true,
  default: () => mockTrackEvent,
}));

// Logger is fire-and-forget; silence it here so failed-path assertions stay
// readable.
const mockLoggerError = jest.fn();
jest.mock('../../../../../util/Logger', () => ({
  __esModule: true,
  default: {
    error: (...args: unknown[]) => mockLoggerError(...args),
    log: jest.fn(),
  },
}));

// =============================================================================
// Fixtures
// =============================================================================

const SAMPLE_ASSET_ID = 'eip155:59144/erc20:0xabc';
const SAMPLE_AMOUNT = 25;

function buildAggregatorQuote(overrides: Partial<Quote> = {}): Quote {
  return {
    provider: '/providers/moonpay',
    quote: {
      amountIn: SAMPLE_AMOUNT,
      amountOut: 0.01,
      paymentMethod: '/payments/debit-credit-card',
      cryptoTranslation: { symbol: 'mUSD' },
    },
    providerInfo: {
      id: '/providers/moonpay',
      name: 'MoonPay',
      type: 'aggregator',
    },
    ...overrides,
  } as unknown as Quote;
}

function buildNativeQuote(overrides: Partial<Quote> = {}): Quote {
  return {
    provider: '/providers/transak-native',
    quote: {
      amountIn: SAMPLE_AMOUNT,
      amountOut: 0.011,
      paymentMethod: '/payments/debit-credit-card',
      cryptoTranslation: { symbol: 'mUSD' },
    },
    providerInfo: {
      id: '/providers/transak-native',
      name: 'Transak',
      type: 'native',
    },
    ...overrides,
  } as unknown as Quote;
}

function buildCallbacks() {
  return {
    onOrderCreated: jest.fn(),
    onError: jest.fn(),
    onClose: jest.fn(),
  };
}

function seedSession(
  quote: Quote,
  paramsOverrides: Record<string, unknown> = {},
) {
  return createSession(
    {
      quote,
      assetId: SAMPLE_ASSET_ID,
      amount: SAMPLE_AMOUNT,
      ...paramsOverrides,
    } as never,
    buildCallbacks(),
  );
}

function renderHost(initialParams: Partial<HeadlessHostParams> = {}) {
  return renderScreen(
    HeadlessHost,
    { name: Routes.RAMP.HEADLESS_HOST },
    { state: {} },
    initialParams as Record<string, unknown>,
  );
}

// =============================================================================
// Suite
// =============================================================================

describe('HeadlessHost', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    __resetSessionRegistryForTests();
    registeredBeforeRemoveListener = null;
    mockIsFocused = true;
    mockRouteParamsOverride = null;
    mockAddListener.mockImplementation(
      (eventName: string, listener: (e?: BeforeRemoveEvent) => void) => {
        if (eventName === 'beforeRemove') {
          registeredBeforeRemoveListener = listener;
        }
        return jest.fn();
      },
    );
    mockUseRampAccountAddress.mockReturnValue('0xWALLET');
    mockUseRampsUserRegion.mockReturnValue({
      userRegion: { country: { currency: 'EUR' }, regionCode: 'fr' },
    });
    mockUseRampsPaymentMethods.mockReturnValue({
      paymentMethods: [
        { id: '/payments/debit-credit-card', name: 'Debit / Credit Card' },
        { id: '/payments/bank-transfer', name: 'Bank transfer' },
      ],
    });
    mockContinueWithQuote.mockResolvedValue(undefined);
  });

  describe('Static surface', () => {
    it('exposes a navigation helper that targets HEADLESS_HOST', () => {
      const [name, params] = createHeadlessHostNavDetails({
        headlessSessionId: 'headless-buy-abc',
      });
      expect(name).toBe(Routes.RAMP.HEADLESS_HOST);
      expect(params).toEqual({ headlessSessionId: 'headless-buy-abc' });
    });

    it('renders only a transparent container — no header, spinner, or buttons after Phase 9.5', () => {
      const session = seedSession(buildAggregatorQuote());
      renderHost({ headlessSessionId: session.id });
      expect(
        screen.getByTestId(HEADLESS_HOST_CONTAINER_TEST_ID),
      ).toBeOnTheScreen();
      expect(screen.getByTestId(HEADLESS_HOST_CONTAINER_TEST_ID)).toHaveProp(
        'pointerEvents',
        'none',
      );
      expect(screen.queryByText(/Cancel/i)).not.toBeOnTheScreen();
      expect(screen.queryByText(/Preparing/i)).not.toBeOnTheScreen();
      expect(screen.queryByText(/no longer active/i)).not.toBeOnTheScreen();
      expect(mockHeadlessEntrySetOptions).toHaveBeenCalledWith({
        cardStyle: {
          backgroundColor: 'transparent',
          pointerEvents: 'none',
        },
      });
    });

    it('renders the transparent container even with no session — no UI affordances surface to the user', () => {
      renderHost({ headlessSessionId: 'headless-buy-not-real' });
      expect(
        screen.getByTestId(HEADLESS_HOST_CONTAINER_TEST_ID),
      ).toBeOnTheScreen();
      expect(mockContinueWithQuote).not.toHaveBeenCalled();
    });

    it('restores the headless entry card to interactive when the Host is not focused', () => {
      mockIsFocused = false;
      const session = seedSession(buildAggregatorQuote());

      renderHost({ headlessSessionId: session.id });

      expect(mockHeadlessEntrySetOptions).toHaveBeenCalledWith({
        cardStyle: {
          backgroundColor: 'transparent',
          pointerEvents: 'auto',
        },
      });
    });
  });

  describe('useTransakRouting wiring', () => {
    it('pins the inner useContinueWithQuote to HEADLESS_HOST as the routing base', () => {
      const session = seedSession(buildNativeQuote());
      renderHost({ headlessSessionId: session.id });
      expect(mockUseContinueWithQuoteOptions).toHaveBeenCalledWith({
        transakRouting: {
          baseRoute: Routes.RAMP.HEADLESS_HOST,
          baseRouteParams: { headlessSessionId: session.id },
        },
      });
    });
  });

  describe('Continue-on-focus orchestration', () => {
    it('calls continueWithQuote once with a context derived from the session quote (aggregator)', async () => {
      const quote = buildAggregatorQuote();
      const session = seedSession(quote);
      renderHost({ headlessSessionId: session.id });
      await waitFor(() =>
        expect(mockContinueWithQuote).toHaveBeenCalledTimes(1),
      );
      const [calledQuote, ctx] = mockContinueWithQuote.mock.calls[0];
      expect(calledQuote).toBe(quote);
      expect(ctx).toEqual({
        amount: SAMPLE_AMOUNT,
        assetId: SAMPLE_ASSET_ID,
        chainId: 'eip155:59144',
        walletAddress: '0xWALLET',
        currency: 'EUR',
        cryptoSymbol: 'mUSD',
        paymentMethodId: '/payments/debit-credit-card',
        providerName: 'MoonPay',
        headlessSessionId: session.id,
      });
    });

    it('calls continueWithQuote once for a native quote and flips the session status to `continued`', async () => {
      const quote = buildNativeQuote();
      const session = seedSession(quote);
      renderHost({ headlessSessionId: session.id });
      await waitFor(() =>
        expect(mockContinueWithQuote).toHaveBeenCalledTimes(1),
      );
      // Status flip is what guards the auth-loop re-focus path: when
      // OtpCode resets back to [HEADLESS_HOST, KycWebview], focus on the
      // host briefly fires but session.status === 'continued' makes the
      // effect a no-op. Asserting the flip lets us trust that contract
      // without forcing a real re-focus inside this unit suite.
      expect(getSession(session.id)?.status).toBe('continued');
    });

    it('honors an explicit paymentMethodId override from the session params instead of resolving from the quote', async () => {
      const quote = buildNativeQuote();
      const session = seedSession(quote, {
        paymentMethodId: '/payments/bank-transfer',
        currency: 'USD',
      });
      renderHost({ headlessSessionId: session.id });
      await waitFor(() =>
        expect(mockContinueWithQuote).toHaveBeenCalledTimes(1),
      );
      const [, ctx] = mockContinueWithQuote.mock.calls[0];
      expect(ctx.paymentMethodId).toBe('/payments/bank-transfer');
      expect(ctx.currency).toBe('USD');
    });

    it('falls back to the quote payment method when it is absent from the loaded catalog and no override is given', async () => {
      // Catalog only has debit-credit-card and bank-transfer; the quote was
      // priced with sepa-bank-transfer. The membership check misses, so the
      // resolver must forward the quote's own payment method rather than
      // sending an empty one (which Transak rejects with HTTP 400).
      const quote = buildNativeQuote({
        quote: {
          amountIn: SAMPLE_AMOUNT,
          amountOut: 0.011,
          paymentMethod: '/payments/sepa-bank-transfer',
          cryptoTranslation: { symbol: 'mUSD' },
        },
      } as unknown as Partial<Quote>);
      const session = seedSession(quote);
      renderHost({ headlessSessionId: session.id });
      await waitFor(() =>
        expect(mockContinueWithQuote).toHaveBeenCalledTimes(1),
      );
      const [, ctx] = mockContinueWithQuote.mock.calls[0];
      expect(ctx.paymentMethodId).toBe('/payments/sepa-bank-transfer');
    });

    it('falls back to userRegion currency when the session does not pin one', async () => {
      const quote = buildAggregatorQuote();
      const session = seedSession(quote);
      renderHost({ headlessSessionId: session.id });
      await waitFor(() =>
        expect(mockContinueWithQuote).toHaveBeenCalledTimes(1),
      );
      const [, ctx] = mockContinueWithQuote.mock.calls[0];
      expect(ctx.currency).toBe('EUR');
    });

    it('skips orchestration when the session has already been cancelled', async () => {
      const quote = buildAggregatorQuote();
      const session = seedSession(quote);
      closeSession(session.id, { reason: 'consumer_cancelled' });
      renderHost({ headlessSessionId: session.id });
      expect(mockContinueWithQuote).not.toHaveBeenCalled();
    });
  });

  describe('Error handling', () => {
    it('forwards a malformed assetId as onError(UNKNOWN, ...) and closes the session', () => {
      // Real hook: falsy chain id → null wallet. The invalid-assetId branch
      // must run before the wallet deferral or the effect would return early
      // forever (regression guard for guard ordering).
      mockUseRampAccountAddress.mockReturnValue(null);
      const quote = buildAggregatorQuote();
      const session = seedSession(quote, { assetId: 'not-a-caip-19' });
      const callbacks = session.callbacks;
      renderHost({ headlessSessionId: session.id });
      expect(callbacks.onError).toHaveBeenCalledWith({
        code: 'UNKNOWN',
        message: expect.stringContaining('not-a-caip-19'),
      });
      expect(callbacks.onClose).not.toHaveBeenCalled();
      expect(getSession(session.id)).toBeUndefined();
      expect(mockContinueWithQuote).not.toHaveBeenCalled();
    });

    it('surfaces a continueWithQuote rejection as onError(UNKNOWN, ...)', async () => {
      mockContinueWithQuote.mockRejectedValueOnce(new Error('quote expired'));
      const quote = buildAggregatorQuote();
      const session = seedSession(quote);
      const callbacks = session.callbacks;
      renderHost({ headlessSessionId: session.id });
      await waitFor(() => {
        expect(callbacks.onError).toHaveBeenCalledWith({
          code: 'UNKNOWN',
          message: 'quote expired',
        });
      });
      expect(callbacks.onClose).not.toHaveBeenCalled();
      expect(getSession(session.id)).toBeUndefined();
    });

    describe('when no wallet address resolves', () => {
      beforeEach(() => {
        jest.useFakeTimers();
        mockUseRampAccountAddress.mockReturnValue(null);
      });

      afterEach(() => {
        jest.useRealTimers();
      });

      it('fails the session with onError(UNKNOWN, ...) after the grace period', () => {
        const quote = buildNativeQuote();
        const session = seedSession(quote);
        const callbacks = session.callbacks;
        renderHost({ headlessSessionId: session.id });

        act(() => {
          jest.advanceTimersByTime(WALLET_ADDRESS_TIMEOUT_MS - 1);
        });
        expect(callbacks.onError).not.toHaveBeenCalled();

        act(() => {
          jest.advanceTimersByTime(1);
        });

        expect(callbacks.onError).toHaveBeenCalledWith({
          code: 'UNKNOWN',
          message: expect.stringContaining('no wallet address'),
        });
        expect(mockDismissHeadlessFlow).toHaveBeenCalledTimes(1);
        expect(getSession(session.id)).toBeUndefined();
        expect(mockContinueWithQuote).not.toHaveBeenCalled();
      });

      it('does not fail the session after the host unmounts', () => {
        const setTimeoutSpy = jest.spyOn(global, 'setTimeout');
        const clearTimeoutSpy = jest.spyOn(global, 'clearTimeout');
        try {
          const quote = buildNativeQuote();
          const session = seedSession(quote);
          const callbacks = session.callbacks;
          const { unmount } = renderHost({ headlessSessionId: session.id });

          const walletTimerCallIndex = setTimeoutSpy.mock.calls.findIndex(
            ([, delay]) => delay === WALLET_ADDRESS_TIMEOUT_MS,
          );
          expect(walletTimerCallIndex).toBeGreaterThanOrEqual(0);
          const walletTimerId =
            setTimeoutSpy.mock.results[walletTimerCallIndex]?.value;

          act(() => {
            jest.advanceTimersByTime(WALLET_ADDRESS_TIMEOUT_MS - 1);
          });
          expect(clearTimeoutSpy).not.toHaveBeenCalledWith(walletTimerId);
          unmount();
          expect(clearTimeoutSpy).toHaveBeenCalledWith(walletTimerId);
          act(() => {
            jest.advanceTimersByTime(WALLET_ADDRESS_TIMEOUT_MS);
          });

          expect(callbacks.onError).not.toHaveBeenCalled();
        } finally {
          setTimeoutSpy.mockRestore();
          clearTimeoutSpy.mockRestore();
        }
      });

      it('cancels the timeout and continues when walletAddress resolves before the grace period', async () => {
        const setTimeoutSpy = jest.spyOn(global, 'setTimeout');
        const clearTimeoutSpy = jest.spyOn(global, 'clearTimeout');
        try {
          let setWalletAddress: ((address: string | null) => void) | undefined;
          mockUseRampAccountAddress.mockImplementation(() => {
            const [address, setState] = React.useState<string | null>(null);
            setWalletAddress = setState;
            return address;
          });
          const quote = buildNativeQuote();
          const session = seedSession(quote);
          const callbacks = session.callbacks;
          renderHost({ headlessSessionId: session.id });

          const walletTimerCallIndex = setTimeoutSpy.mock.calls.findIndex(
            ([, delay]) => delay === WALLET_ADDRESS_TIMEOUT_MS,
          );
          expect(walletTimerCallIndex).toBeGreaterThanOrEqual(0);
          const walletTimerId =
            setTimeoutSpy.mock.results[walletTimerCallIndex]?.value;

          act(() => {
            jest.advanceTimersByTime(WALLET_ADDRESS_TIMEOUT_MS - 1);
          });
          expect(mockContinueWithQuote).not.toHaveBeenCalled();
          expect(callbacks.onError).not.toHaveBeenCalled();

          expect(clearTimeoutSpy).not.toHaveBeenCalledWith(walletTimerId);
          await act(async () => {
            setWalletAddress?.('0xWALLET');
          });

          expect(clearTimeoutSpy).toHaveBeenCalledWith(walletTimerId);
          expect(mockContinueWithQuote).toHaveBeenCalledTimes(1);
          expect(mockContinueWithQuote).toHaveBeenCalledWith(
            quote,
            expect.objectContaining({ walletAddress: '0xWALLET' }),
          );

          act(() => {
            jest.advanceTimersByTime(WALLET_ADDRESS_TIMEOUT_MS);
          });

          expect(callbacks.onError).not.toHaveBeenCalled();
        } finally {
          setTimeoutSpy.mockRestore();
          clearTimeoutSpy.mockRestore();
        }
      });
    });

    it('surfaces limit failures as onError(LIMIT_EXCEEDED, ...)', async () => {
      const limitError = new Error('Daily limit exceeded');
      limitError.name = 'LimitExceededError';
      mockContinueWithQuote.mockRejectedValueOnce(limitError);
      const quote = buildNativeQuote();
      const session = seedSession(quote);
      const callbacks = session.callbacks;
      renderHost({ headlessSessionId: session.id });
      await waitFor(() => {
        expect(callbacks.onError).toHaveBeenCalledWith({
          code: 'LIMIT_EXCEEDED',
          message: 'Daily limit exceeded',
        });
      });
      expect(callbacks.onClose).not.toHaveBeenCalled();
      expect(getSession(session.id)).toBeUndefined();
    });

    it('does not surface a continueWithQuote rejection that arrives after unmount', async () => {
      let rejectDeferred: ((error: Error) => void) | undefined;
      mockContinueWithQuote.mockImplementation(
        () =>
          new Promise((_resolve, reject) => {
            rejectDeferred = reject;
          }),
      );
      const quote = buildAggregatorQuote();
      const session = seedSession(quote);
      const callbacks = session.callbacks;
      const { unmount } = renderHost({ headlessSessionId: session.id });
      await waitFor(() =>
        expect(mockContinueWithQuote).toHaveBeenCalledTimes(1),
      );
      unmount();
      expect(callbacks.onClose).toHaveBeenCalledTimes(1);
      expect(callbacks.onClose).toHaveBeenCalledWith({
        reason: 'user_dismissed',
      });
      expect(getSession(session.id)).toBeUndefined();
      await act(async () => {
        rejectDeferred?.(new Error('late failure'));
      });
      expect(callbacks.onError).not.toHaveBeenCalled();
      expect(callbacks.onClose).toHaveBeenCalledTimes(1);
      expect(mockLoggerError).not.toHaveBeenCalled();
    });

    it('surfaces a continueWithQuote rejection that arrives after a dependency changed mid-flight', async () => {
      let rejectDeferred: ((error: Error) => void) | undefined;
      mockContinueWithQuote.mockImplementation(
        async () =>
          new Promise((_resolve, reject) => {
            rejectDeferred = reject;
          }),
      );
      let setPaymentMethods:
        | ((paymentMethods: { id: string; name: string }[]) => void)
        | undefined;
      mockUseRampsPaymentMethods.mockImplementation(() => {
        const [paymentMethods, setState] = React.useState<
          { id: string; name: string }[] | undefined
        >(undefined);
        setPaymentMethods = setState;
        return { paymentMethods };
      });
      const quote = buildNativeQuote();
      const session = seedSession(quote);
      const callbacks = session.callbacks;
      renderHost({ headlessSessionId: session.id });
      await waitFor(() =>
        expect(mockContinueWithQuote).toHaveBeenCalledTimes(1),
      );

      await act(async () => {
        setPaymentMethods?.([
          { id: '/payments/debit-credit-card', name: 'Debit / Credit Card' },
        ]);
      });
      await act(async () => {
        rejectDeferred?.(new Error('widget url failed'));
      });

      expect(mockContinueWithQuote).toHaveBeenCalledTimes(1);
      expect(callbacks.onError).toHaveBeenCalledWith({
        code: 'UNKNOWN',
        message: 'widget url failed',
      });
      expect(mockDismissHeadlessFlow).toHaveBeenCalledTimes(1);
      expect(getSession(session.id)).toBeUndefined();
    });

    it('forwards a nativeFlowError param as onError(AUTH_FAILED, ...) and closes the session', () => {
      const quote = buildNativeQuote();
      const session = seedSession(quote, { rampSurface: 'money_account' });
      const callbacks = session.callbacks;
      renderHost({
        headlessSessionId: session.id,
        nativeFlowError: 'OTP rejected',
      });
      expect(callbacks.onError).toHaveBeenCalledWith({
        code: 'AUTH_FAILED',
        message: 'OTP rejected',
      });
      expect(mockTrackEvent).toHaveBeenCalledTimes(1);
      expect(mockTrackEvent).toHaveBeenCalledWith(
        'RAMPS_ORDER_FAILED',
        expect.objectContaining({
          ramp_type: 'HEADLESS',
          ramp_surface: 'money_account',
          error_message: 'OTP rejected',
          region: 'fr',
        }),
      );
      expect(callbacks.onClose).not.toHaveBeenCalled();
      expect(getSession(session.id)).toBeUndefined();
      expect(mockContinueWithQuote).not.toHaveBeenCalled();
    });

    it('forwards nativeFlowErrorCode and nativeFlowErrorDetails when provided (e.g. LIMIT_EXCEEDED after OTP)', () => {
      const quote = buildNativeQuote();
      const session = seedSession(quote, { rampSurface: 'money_account' });
      const callbacks = session.callbacks;
      renderHost({
        headlessSessionId: session.id,
        nativeFlowError: 'Daily limit exceeded',
        nativeFlowErrorCode: 'LIMIT_EXCEEDED',
        nativeFlowErrorDetails: {
          period: 'daily',
          remaining: 50,
          currency: 'USD',
        },
      });
      expect(callbacks.onError).toHaveBeenCalledWith({
        code: 'LIMIT_EXCEEDED',
        message: 'Daily limit exceeded',
        details: {
          period: 'daily',
          remaining: 50,
          currency: 'USD',
        },
      });
      expect(mockDismissHeadlessFlow).toHaveBeenCalledTimes(1);
      expect(mockTrackEvent).not.toHaveBeenCalledWith(
        'RAMPS_ORDER_FAILED',
        expect.anything(),
      );
      expect(callbacks.onClose).not.toHaveBeenCalled();
      expect(getSession(session.id)).toBeUndefined();
    });

    it('emits HEADLESS RAMPS_ORDER_FAILED once when continueWithQuote rejects with a non-limit error', async () => {
      mockContinueWithQuote.mockRejectedValueOnce(
        new Error('limits check 500'),
      );
      const quote = buildNativeQuote();
      const session = seedSession(quote, { rampSurface: 'money_account' });

      renderHost({ headlessSessionId: session.id });

      await waitFor(() => {
        expect(session.callbacks.onError).toHaveBeenCalledWith({
          code: 'UNKNOWN',
          message: 'limits check 500',
        });
      });
      expect(mockTrackEvent).toHaveBeenCalledTimes(1);
      expect(mockTrackEvent).toHaveBeenCalledWith(
        'RAMPS_ORDER_FAILED',
        expect.objectContaining({
          ramp_type: 'HEADLESS',
          ramp_surface: 'money_account',
          amount_source: SAMPLE_AMOUNT,
          payment_method_id: '/payments/debit-credit-card',
          region: 'fr',
          chain_id: 'eip155:59144',
          currency_destination: SAMPLE_ASSET_ID,
          currency_destination_symbol: 'mUSD',
          currency_source: 'EUR',
          error_message: 'limits check 500',
        }),
      );
    });

    it('does not emit RAMPS_ORDER_FAILED for LIMIT_EXCEEDED or user_dismissed', async () => {
      const limitError = new Error('Daily limit exceeded');
      limitError.name = 'LimitExceededError';
      mockContinueWithQuote.mockRejectedValueOnce(limitError);
      const limitSession = seedSession(buildNativeQuote());

      renderHost({ headlessSessionId: limitSession.id });

      await waitFor(() => {
        expect(limitSession.callbacks.onError).toHaveBeenCalledWith({
          code: 'LIMIT_EXCEEDED',
          message: 'Daily limit exceeded',
        });
      });
      expect(mockTrackEvent).not.toHaveBeenCalledWith(
        'RAMPS_ORDER_FAILED',
        expect.anything(),
      );

      mockContinueWithQuote.mockImplementation(
        async () => new Promise(() => undefined),
      );
      const dismissedSession = seedSession(buildAggregatorQuote());
      const { unmount } = renderHost({
        headlessSessionId: dismissedSession.id,
      });
      unmount();

      expect(dismissedSession.callbacks.onClose).toHaveBeenCalledWith({
        reason: 'user_dismissed',
      });
      expect(mockTrackEvent).not.toHaveBeenCalledWith(
        'RAMPS_ORDER_FAILED',
        expect.anything(),
      );
    });

    it('does not crash when the consumer onError callback throws', async () => {
      mockContinueWithQuote.mockRejectedValueOnce(new Error('boom'));
      const quote = buildAggregatorQuote();
      const session = createSession(
        {
          quote,
          assetId: SAMPLE_ASSET_ID,
          amount: SAMPLE_AMOUNT,
        } as never,
        {
          onOrderCreated: jest.fn(),
          onError: jest.fn(() => {
            throw new Error('consumer is bad');
          }),
          onClose: jest.fn(),
        },
      );
      renderHost({ headlessSessionId: session.id });
      await waitFor(() => expect(getSession(session.id)).toBeUndefined());
    });
  });

  describe('Dismissal (Phase 8 + 9.5)', () => {
    it('registers a beforeRemove listener that synchronously closes the session with user_dismissed', () => {
      const quote = buildAggregatorQuote();
      const session = seedSession(quote);
      const callbacks = session.callbacks;
      renderHost({ headlessSessionId: session.id });
      expect(mockAddListener).toHaveBeenCalledWith(
        'beforeRemove',
        expect.any(Function),
      );
      expect(typeof registeredBeforeRemoveListener).toBe('function');

      registeredBeforeRemoveListener?.(DEFAULT_GO_BACK_EVENT);

      expect(callbacks.onClose).toHaveBeenCalledTimes(1);
      expect(callbacks.onClose).toHaveBeenCalledWith({
        reason: 'user_dismissed',
      });
      expect(getSession(session.id)).toBeUndefined();
    });

    it('does NOT close the session when beforeRemove fires for a RESET action (stack rebuild guard)', () => {
      const quote = buildAggregatorQuote();
      const session = seedSession(quote);
      const callbacks = session.callbacks;
      renderHost({ headlessSessionId: session.id });
      expect(typeof registeredBeforeRemoveListener).toBe('function');

      registeredBeforeRemoveListener?.({
        data: { action: { type: 'RESET' } },
      });

      expect(callbacks.onClose).not.toHaveBeenCalled();
      expect(getSession(session.id)).toBeDefined();
    });

    it('fires onClose({ reason: "user_dismissed" }) once when the host unmounts mid-flow without a terminal status', async () => {
      mockContinueWithQuote.mockImplementation(
        () => new Promise(() => undefined),
      );
      const quote = buildAggregatorQuote();
      const session = seedSession(quote);
      const callbacks = session.callbacks;
      const { unmount } = renderHost({ headlessSessionId: session.id });
      await waitFor(() =>
        expect(mockContinueWithQuote).toHaveBeenCalledTimes(1),
      );

      unmount();

      expect(callbacks.onClose).toHaveBeenCalledTimes(1);
      expect(callbacks.onClose).toHaveBeenCalledWith({
        reason: 'user_dismissed',
      });
      expect(getSession(session.id)).toBeUndefined();
    });

    it('does not fire a second onClose when the session was already closed by Phase 6 success before unmount', async () => {
      mockContinueWithQuote.mockImplementation(
        () => new Promise(() => undefined),
      );
      const quote = buildAggregatorQuote();
      const session = seedSession(quote);
      const callbacks = session.callbacks;
      const { unmount } = renderHost({ headlessSessionId: session.id });
      await waitFor(() =>
        expect(mockContinueWithQuote).toHaveBeenCalledTimes(1),
      );

      closeSession(session.id, { reason: 'completed' });
      expect(callbacks.onClose).toHaveBeenCalledTimes(1);
      expect(callbacks.onClose).toHaveBeenCalledWith({ reason: 'completed' });

      registeredBeforeRemoveListener?.(DEFAULT_GO_BACK_EVENT);
      unmount();

      expect(callbacks.onClose).toHaveBeenCalledTimes(1);
    });

    it('fires onError only (no onClose) when a Phase 7 nativeFlowError terminates the session, even across unmount', () => {
      const quote = buildNativeQuote();
      const session = seedSession(quote);
      const callbacks = session.callbacks;
      const { unmount } = renderHost({
        headlessSessionId: session.id,
        nativeFlowError: 'OTP rejected',
      });

      expect(callbacks.onError).toHaveBeenCalledWith({
        code: 'AUTH_FAILED',
        message: 'OTP rejected',
      });
      expect(callbacks.onClose).not.toHaveBeenCalled();

      registeredBeforeRemoveListener?.(DEFAULT_GO_BACK_EVENT);
      unmount();

      expect(callbacks.onClose).not.toHaveBeenCalled();
    });

    it('no-ops on unmount when the host mounted against an already-terminated session', () => {
      const quote = buildAggregatorQuote();
      const session = seedSession(quote);
      const callbacks = session.callbacks;
      closeSession(session.id, { reason: 'consumer_cancelled' });
      expect(callbacks.onClose).toHaveBeenCalledTimes(1);
      expect(callbacks.onClose).toHaveBeenCalledWith({
        reason: 'consumer_cancelled',
      });

      const { unmount } = renderHost({ headlessSessionId: session.id });
      registeredBeforeRemoveListener?.(DEFAULT_GO_BACK_EVENT);
      unmount();

      expect(callbacks.onClose).toHaveBeenCalledTimes(1);
    });
  });

  // The bug: a headless flow that terminates with an ERROR called
  // `failSession` (registry bookkeeping only, no navigation) but never
  // dismissed the transparent HEADLESS_ENTRY modal. The modal stayed mounted
  // over the confirmation screen and intercepted every touch, so the app
  // looked frozen until relaunch. Each terminal-error path must now pop the
  // modal via `dismissHeadlessFlow` in addition to failing the session, and
  // must do so exactly once even when paths race.
  describe('Terminal-error modal teardown (stuck-screen fix)', () => {
    it('dismisses the headless flow when continueWithQuote rejects, in addition to failing the session', async () => {
      mockContinueWithQuote.mockRejectedValueOnce(new Error('quote expired'));
      const quote = buildAggregatorQuote();
      const session = seedSession(quote);
      const callbacks = session.callbacks;

      renderHost({ headlessSessionId: session.id });

      await waitFor(() => {
        expect(callbacks.onError).toHaveBeenCalledWith({
          code: 'UNKNOWN',
          message: 'quote expired',
        });
      });
      // The session teardown (failSession) AND the modal dismissal both fire.
      expect(mockDismissHeadlessFlow).toHaveBeenCalledTimes(1);
      expect(getSession(session.id)).toBeUndefined();
    });

    it('dismisses the headless flow when the assetId is invalid, in addition to failing the session', () => {
      mockUseRampAccountAddress.mockReturnValue(null);
      const quote = buildAggregatorQuote();
      const session = seedSession(quote, { assetId: 'not-a-caip-19' });
      const callbacks = session.callbacks;

      renderHost({ headlessSessionId: session.id });

      expect(callbacks.onError).toHaveBeenCalledWith({
        code: 'UNKNOWN',
        message: expect.stringContaining('not-a-caip-19'),
      });
      expect(mockDismissHeadlessFlow).toHaveBeenCalledTimes(1);
    });

    it('dismisses the headless flow when a nativeFlowError terminates the session', () => {
      const quote = buildNativeQuote();
      const session = seedSession(quote);

      renderHost({
        headlessSessionId: session.id,
        nativeFlowError: 'OTP rejected',
      });

      expect(mockDismissHeadlessFlow).toHaveBeenCalledTimes(1);
      expect(getSession(session.id)).toBeUndefined();
    });

    it('does NOT dismiss the headless flow on a normal in-progress render (no terminal error)', async () => {
      mockContinueWithQuote.mockImplementation(
        () => new Promise(() => undefined),
      );
      const quote = buildAggregatorQuote();
      const session = seedSession(quote);

      renderHost({ headlessSessionId: session.id });

      await waitFor(() =>
        expect(mockContinueWithQuote).toHaveBeenCalledTimes(1),
      );
      expect(mockDismissHeadlessFlow).not.toHaveBeenCalled();
      expect(getSession(session.id)).toBeDefined();
    });

    it('dismisses at most once even if the terminal-error guard is re-entered after teardown', async () => {
      // First terminal error (continueWithQuote rejection) tears down and
      // dismisses. The ref guard + failSession returning undefined for an
      // already-removed session must prevent a second dismissal if any error
      // path fires again (e.g. a re-render re-runs the effect body).
      mockContinueWithQuote.mockRejectedValue(new Error('quote expired'));
      const quote = buildAggregatorQuote();
      const session = seedSession(quote);

      renderHost({ headlessSessionId: session.id });

      await waitFor(() =>
        expect(mockDismissHeadlessFlow).toHaveBeenCalledTimes(1),
      );
      // Let any additional pending microtasks settle.
      await act(async () => {
        await Promise.resolve();
      });
      expect(mockDismissHeadlessFlow).toHaveBeenCalledTimes(1);
    });

    it('defensively dismisses HEADLESS_ENTRY once when mounted with a missing or expired session', async () => {
      renderHost({ headlessSessionId: 'unknown-session-id' });

      expect(mockDismissHeadlessFlow).toHaveBeenCalledTimes(1);
      expect(mockContinueWithQuote).not.toHaveBeenCalled();

      await act(async () => {
        await Promise.resolve();
      });
      expect(mockDismissHeadlessFlow).toHaveBeenCalledTimes(1);
    });

    it('does not double-dismiss when failHeadlessSession removes the session and the host re-renders', async () => {
      const quote = buildNativeQuote();
      const session = seedSession(quote);

      renderHost({
        headlessSessionId: session.id,
        nativeFlowError: 'OTP rejected',
      });

      await waitFor(() =>
        expect(mockDismissHeadlessFlow).toHaveBeenCalledTimes(1),
      );
      expect(getSession(session.id)).toBeUndefined();

      await act(async () => {
        await Promise.resolve();
      });
      expect(mockDismissHeadlessFlow).toHaveBeenCalledTimes(1);
    });

    it('allows a second session on the same mounted host to fail and dismiss after the first failed', async () => {
      const firstSession = seedSession(buildAggregatorQuote());
      const secondSession = seedSession(buildAggregatorQuote());
      mockRouteParamsOverride = { headlessSessionId: firstSession.id };

      mockContinueWithQuote.mockRejectedValueOnce(new Error('first failed'));
      const { rerender } = renderWithProvider(<HeadlessHost />, {
        state: {},
      });

      await waitFor(() => {
        expect(firstSession.callbacks.onError).toHaveBeenCalledWith({
          code: 'UNKNOWN',
          message: 'first failed',
        });
      });
      expect(mockDismissHeadlessFlow).toHaveBeenCalledTimes(1);
      expect(getSession(firstSession.id)).toBeUndefined();

      mockRouteParamsOverride = { headlessSessionId: secondSession.id };
      mockContinueWithQuote.mockRejectedValueOnce(new Error('second failed'));
      rerender(<HeadlessHost />);

      await waitFor(() => {
        expect(secondSession.callbacks.onError).toHaveBeenCalledWith({
          code: 'UNKNOWN',
          message: 'second failed',
        });
      });
      expect(mockDismissHeadlessFlow).toHaveBeenCalledTimes(2);
      expect(getSession(secondSession.id)).toBeUndefined();
    });
  });

  describe('Focus-dismissal suppression wiring', () => {
    it('disables the focus-dismissal hook when nativeFlowError param is set', () => {
      const quote = buildNativeQuote();
      const session = seedSession(quote);
      renderHost({
        headlessSessionId: session.id,
        nativeFlowError: 'OTP rejected',
      });
      expect(mockUseHeadlessSessionFocusDismissal).toHaveBeenCalledWith(
        session.id,
        mockIsFocused,
        { disabled: true },
      );
    });

    it('leaves the focus-dismissal hook enabled when nativeFlowError is not set', () => {
      const quote = buildNativeQuote();
      const session = seedSession(quote);
      renderHost({ headlessSessionId: session.id });
      expect(mockUseHeadlessSessionFocusDismissal).toHaveBeenCalledWith(
        session.id,
        mockIsFocused,
        { disabled: false },
      );
    });
  });
});
