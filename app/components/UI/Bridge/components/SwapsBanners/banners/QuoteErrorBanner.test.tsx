import React from 'react';
import { fireEvent } from '@testing-library/react-native';
import { QuoteStreamCompleteReason } from '@metamask/bridge-controller';
import { strings } from '../../../../../../../locales/i18n';
import { useBridgeQuoteDataContext } from '../../../hooks/useBridgeQuoteData/BridgeQuoteDataContext';
import { useBridgeSession } from '../../../hooks/useBridgeSession';
import { __resetStockMarketHoursClockForTest } from '../../../hooks/useStockMarketHours';
import { useMoneyHomeNavigation } from '../../../../Money/hooks/useMoneyHomeNavigation';
import { SwapsBannersSelectorsIDs } from '../SwapsBanners.testIds';
import { QuoteErrorBanner } from './QuoteErrorBanner';
import {
  createBannerState,
  createStockRwaToken,
  PINNED_STOCK_MARKET_NOW,
  renderBanner,
} from './testUtils';

jest.mock('../../../hooks/useBridgeQuoteData/BridgeQuoteDataContext', () => ({
  useBridgeQuoteDataContext: jest.fn(),
}));

jest.mock('../../../hooks/useBridgeSession', () => ({
  useBridgeSession: jest.fn(),
}));

jest.mock('../../../../Money/hooks/useMoneyHomeNavigation', () => ({
  useMoneyHomeNavigation: jest.fn(),
}));

const navigateToMoneyHome = jest.fn();

type QuoteContextValue = ReturnType<typeof useBridgeQuoteDataContext>;

const setQuoteData = (overrides: Partial<QuoteContextValue> = {}) => {
  jest.mocked(useBridgeQuoteDataContext).mockReturnValue({
    activeQuote: undefined,
    quoteFetchError: null,
    ...overrides,
  } as unknown as QuoteContextValue);
};

describe('QuoteErrorBanner', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(PINNED_STOCK_MARKET_NOW);
    __resetStockMarketHoursClockForTest();
    jest.clearAllMocks();
    setQuoteData();
    jest.mocked(useBridgeSession).mockReturnValue({
      quoteParams: {},
    } as ReturnType<typeof useBridgeSession>);
    jest.mocked(useMoneyHomeNavigation).mockReturnValue({
      navigateToMoneyHome,
    });
  });

  afterEach(() => {
    __resetStockMarketHoursClockForTest();
    jest.useRealTimers();
  });

  it('explains why the quote stream completed without a quote', () => {
    const { getByText } = renderBanner(<QuoteErrorBanner />, {
      state: createBannerState({
        quoteStreamComplete: {
          quoteCount: 0,
          hasQuotes: false,
          reason: QuoteStreamCompleteReason.AMOUNT_TOO_HIGH,
        },
      }),
    });

    expect(
      getByText(strings('bridge.quote_stream_complete_amount_too_high')),
    ).toBeOnTheScreen();
  });

  it('falls back to the retry message when the quote fetch fails', () => {
    setQuoteData({ quoteFetchError: 'Network error' });

    const { getByText } = renderBanner(<QuoteErrorBanner />);

    expect(
      getByText(strings('bridge.quote_stream_complete_retry')),
    ).toBeOnTheScreen();
  });

  it('renders nothing while quotes are being fetched without error', () => {
    const { queryByTestId } = renderBanner(<QuoteErrorBanner />);

    expect(queryByTestId(SwapsBannersSelectorsIDs.QUOTE_ERROR)).toBeNull();
  });

  it('shows the Money account message and opens Money through entry checks', () => {
    jest.mocked(useBridgeSession).mockReturnValue({
      quoteParams: {
        destToken: {
          address: '0xmusd',
          symbol: 'MUSD',
          decimals: 6,
          chainId: '0x1',
          isMoneyToken: true,
        },
      },
    } as unknown as ReturnType<typeof useBridgeSession>);

    const { getByText } = renderBanner(<QuoteErrorBanner />, {
      state: createBannerState({
        quoteStreamComplete: {
          quoteCount: 0,
          hasQuotes: false,
          reason: QuoteStreamCompleteReason.MONEY_ACCOUNT_OPERATION,
        },
      }),
    });

    expect(
      getByText(
        strings('bridge.quote_stream_complete_money_account_operation', {
          symbol: 'MUSD',
          networkName: 'Ethereum',
        }),
      ),
    ).toBeOnTheScreen();
    const cta = getByText(
      strings('bridge.quote_stream_complete_money_account_operation_cta'),
    );

    expect(cta).toBeOnTheScreen();

    fireEvent.press(cta);

    expect(navigateToMoneyHome).toHaveBeenCalledTimes(1);
    expect(navigateToMoneyHome).toHaveBeenCalledWith();
  });

  it('hides the market-unavailable error when the dest stock market is fully closed', () => {
    const nowMs = Date.now();
    const { queryByTestId } = renderBanner(<QuoteErrorBanner />, {
      state: createBannerState({
        destToken: createStockRwaToken({
          nowMs,
          inRegularHours: false,
          inOffHours: false,
        }),
        quoteStreamComplete: {
          quoteCount: 0,
          hasQuotes: false,
          reason: QuoteStreamCompleteReason.RWA_MARKET_UNAVAILABLE,
        },
        rwaEnabled: true,
      }),
    });

    expect(queryByTestId(SwapsBannersSelectorsIDs.QUOTE_ERROR)).toBeNull();
  });
});
