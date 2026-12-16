import { act, renderHook } from '@testing-library/react-native';
import { useSelector } from 'react-redux';
import {
  useLiveTokenFiatRate,
  useLiveTokenFiatRateState,
} from '../useLiveTokenFiatRate';
import type { BridgeToken } from '../../types';
import { createMockToken } from '../../testUtils/fixtures';
import {
  LimitOrderExecutionType,
  LimitOrderPriceComparisonDirection,
} from '../../constants/limitOrders';
import { getSwapsLimitOrderPriceMarketComparison } from '../../utils/limitOrders/getSwapsLimitOrderPriceMarketComparison';
import { useSwapsLimitOrderPriceAdjust } from './index';
import { playSelection } from '../../../../../util/haptics';

jest.mock('../../../../../util/haptics');

jest.mock('react-redux', () => ({
  useSelector: jest.fn(),
}));

jest.mock('../useLiveTokenFiatRate', () => ({
  useLiveTokenFiatRate: jest.fn(),
  useLiveTokenFiatRateState: jest.fn(),
}));

jest.mock('../../utils/limitOrders/getSwapsLimitOrderPriceMarketComparison');

const mockUseSelector = jest.mocked(useSelector);
// Rates are arranged through `mockUseLiveTokenFiatRate` and loading through
// `mockIsLiveTokenFiatRateLoading`; the state hook reads both.
const mockUseLiveTokenFiatRate = jest.mocked(useLiveTokenFiatRate);
const mockUseLiveTokenFiatRateState = jest.mocked(useLiveTokenFiatRateState);
const mockIsLiveTokenFiatRateLoading = jest.fn<
  boolean,
  [BridgeToken | undefined]
>();
const mockGetSwapsLimitOrderPriceMarketComparison = jest.mocked(
  getSwapsLimitOrderPriceMarketComparison,
);
const actualGetSwapsLimitOrderPriceMarketComparison = jest.requireActual<{
  getSwapsLimitOrderPriceMarketComparison: typeof getSwapsLimitOrderPriceMarketComparison;
}>(
  '../../utils/limitOrders/getSwapsLimitOrderPriceMarketComparison',
).getSwapsLimitOrderPriceMarketComparison;

const sourceToken = createMockToken({
  address: '0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee',
  symbol: 'ETH',
  decimals: 18,
});

// Neither token is a stablecoin, so this pair defaults to a buy priced in
// fiat. Pairs holding a stablecoin have their own describe block below.
const destToken = createMockToken({
  address: '0x514910771af9ca656af840dff83e8264ecf986ca',
  symbol: 'LINK',
  decimals: 18,
});

const usdc = createMockToken({
  address: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
  symbol: 'USDC',
  decimals: 6,
});

const usdt = createMockToken({
  address: '0xdac17f958d2ee523a2206206994597c13d831ec7',
  symbol: 'USDT',
  decimals: 6,
});

function mockFiatRates({
  sourceRate = 2000,
  destRate = 1,
}: {
  sourceRate?: number | undefined;
  destRate?: number | undefined;
} = {}) {
  mockUseLiveTokenFiatRate.mockImplementation((token) => {
    if (token?.symbol === 'ETH') {
      return sourceRate;
    }
    if (token?.symbol === 'LINK') {
      return destRate;
    }
    return undefined;
  });
}

function renderPriceAdjustHook(
  overrides: {
    destToken?: typeof destToken;
    sourceToken?: typeof sourceToken;
  } = {},
) {
  return renderHook((props) => useSwapsLimitOrderPriceAdjust(props), {
    initialProps: {
      destToken: overrides.destToken ?? destToken,
      sourceToken: overrides.sourceToken ?? sourceToken,
    },
  });
}

describe('useSwapsLimitOrderPriceAdjust', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUseSelector.mockReturnValue('usd');
    mockFiatRates();
    mockIsLiveTokenFiatRateLoading.mockReturnValue(false);
    mockUseLiveTokenFiatRateState.mockImplementation((token) => ({
      rate: mockUseLiveTokenFiatRate(token),
      isLoading: mockIsLiveTokenFiatRateLoading(token),
    }));
    mockGetSwapsLimitOrderPriceMarketComparison.mockImplementation(
      actualGetSwapsLimitOrderPriceMarketComparison,
    );
  });

  it('starts in buy mode with market price seeded from the quoted token fiat rate, with no source amount entered', () => {
    const { result } = renderPriceAdjustHook();

    expect(result.current.executionType).toBe(LimitOrderExecutionType.BUY);
    expect(result.current.isLimitFiatMode).toBe(true);
    expect(result.current.limitPrice).toBe('1');
    expect(result.current.quotedSymbol).toBe('LINK');
    expect(result.current.counterToken).toEqual(sourceToken);
  });

  it('reseeds market price after flipping quote unit when source and dest fiat rates match', () => {
    const uni = createMockToken({
      address: '0x1f9840a85d5af5bf1d1762f925bdaddc4201f984',
      symbol: 'UNI',
      decimals: 18,
    });
    mockUseLiveTokenFiatRate.mockImplementation(() => 1);

    const { result } = renderPriceAdjustHook({
      sourceToken: uni,
    });

    expect(result.current.limitPrice).toBe('1');

    act(() => {
      result.current.onQuoteUnitPress?.();
    });

    expect(result.current.executionType).toBe(LimitOrderExecutionType.SELL);
    expect(result.current.limitPrice).toBe('1');
    expect(result.current.quotedSymbol).toBe('UNI');
    expect(playSelection).toHaveBeenCalledTimes(1);
  });

  it('does not reseed market price after the user edits the limit price', () => {
    const { result, rerender } = renderPriceAdjustHook();

    act(() => {
      result.current.handleLimitPriceChange('2');
    });

    mockFiatRates({ destRate: 1.2 });

    rerender({
      destToken,
      sourceToken,
    });

    expect(result.current.limitPrice).toBe('2');
  });

  it('applies market preset on handleMarketPress', () => {
    const { result } = renderPriceAdjustHook();

    act(() => {
      result.current.handleMarketPress();
    });

    expect(result.current.limitPrice).toBe('1');
    expect(result.current.isCustomActive).toBe(false);
    expect(playSelection).not.toHaveBeenCalled();
  });

  it('plays selection feedback when returning to the market preset', () => {
    const { result } = renderPriceAdjustHook();

    act(() => {
      result.current.handlePercentPress(5);
    });
    jest.mocked(playSelection).mockClear();

    act(() => {
      result.current.handleMarketPress();
    });

    expect(playSelection).toHaveBeenCalledTimes(1);
  });

  it('keeps four significant digits of the market price for a sub-dollar dest token', () => {
    mockFiatRates({ destRate: 0.10298176120674981 });

    const { result } = renderPriceAdjustHook();

    expect(result.current.limitPrice).toBe('0.103');
  });

  it('omits market comparison when market is applied to a sub-dollar dest token', () => {
    mockFiatRates({ destRate: 0.10298176120674981 });

    const { result } = renderPriceAdjustHook();

    expect(result.current.marketComparison).toBeUndefined();
  });

  it('applies negative percent preset in buy mode', () => {
    const { result } = renderPriceAdjustHook();

    act(() => {
      result.current.handlePercentPress(5);
    });

    expect(result.current.limitPrice).toBe('0.95');
    expect(playSelection).toHaveBeenCalledTimes(1);
  });

  it('keeps an already-applied percent preset silent', () => {
    const { result } = renderPriceAdjustHook();

    act(() => {
      result.current.handlePercentPress(5);
    });
    act(() => {
      result.current.handlePercentPress(5);
    });

    expect(playSelection).toHaveBeenCalledTimes(1);
  });

  it('applies positive percent preset in sell mode', () => {
    const { result } = renderPriceAdjustHook();

    act(() => {
      result.current.onQuoteUnitPress?.();
    });

    act(() => {
      result.current.handlePercentPress(5);
    });

    expect(result.current.executionType).toBe(LimitOrderExecutionType.SELL);
    expect(result.current.limitPrice).toBe('2100');
    expect(result.current.quotedSymbol).toBe('ETH');
  });

  it('commits a valid custom percent into the limit price', () => {
    const { result } = renderPriceAdjustHook();

    act(() => {
      result.current.handleCustomPress();
      result.current.handleCustomValueChange('5');
    });

    act(() => {
      result.current.commitCustomPercent();
    });

    expect(result.current.limitPrice).toBe('0.95');
    expect(result.current.isCustomActive).toBe(true);
    expect(playSelection).toHaveBeenCalledTimes(1);
  });

  it('keeps the active custom preset silent', () => {
    const { result } = renderPriceAdjustHook();

    act(() => {
      result.current.handleCustomPress();
    });
    jest.mocked(playSelection).mockClear();

    act(() => {
      result.current.handleCustomPress();
    });

    expect(playSelection).not.toHaveBeenCalled();
  });

  it('does not cap a custom percent at 99% on commit in sell mode', () => {
    const { result } = renderPriceAdjustHook();

    act(() => {
      result.current.onQuoteUnitPress?.();
      result.current.handleCustomPress();
      result.current.handleCustomValueChange('250');
    });

    act(() => {
      result.current.commitCustomPercent();
    });

    expect(result.current.limitPrice).toBe('7000');
    expect(result.current.isCustomActive).toBe(true);
    expect(result.current.customValue).toBe('250');
  });

  it('commits a custom percent of 99% or more without clamping in buy mode when the price stays positive', () => {
    const { result } = renderPriceAdjustHook();

    act(() => {
      result.current.handleCustomPress();
      result.current.handleCustomValueChange('99.5');
    });

    act(() => {
      result.current.commitCustomPercent();
    });

    expect(result.current.isCustomActive).toBe(true);
    expect(result.current.customValue).toBe('99.5');
  });

  it('keeps the typed custom percent and the current limit price when a buy offset would make the price non-positive', () => {
    const { result } = renderPriceAdjustHook();
    const initialLimitPrice = result.current.limitPrice;

    act(() => {
      result.current.handleCustomPress();
      result.current.handleCustomValueChange('150');
    });

    act(() => {
      result.current.commitCustomPercent();
    });

    expect(result.current.limitPrice).toBe(initialLimitPrice);
    expect(result.current.customValue).toBe('150');
  });

  it('exits custom mode without changing the limit price when custom percent is empty', () => {
    const { result } = renderPriceAdjustHook();

    act(() => {
      result.current.handleLimitPriceChange('3');
      result.current.handleCustomPress();
      result.current.handleCustomValueChange('');
    });

    act(() => {
      result.current.commitCustomPercent();
    });

    expect(result.current.limitPrice).toBe('3');
    expect(result.current.isCustomActive).toBe(false);
    expect(result.current.customValue).toBe('');
  });

  it('commits a zero custom percent as the market price', () => {
    const { result } = renderPriceAdjustHook();

    act(() => {
      result.current.handleLimitPriceChange('3');
      result.current.handleCustomPress();
      result.current.handleCustomValueChange('0');
    });

    act(() => {
      result.current.commitCustomPercent();
    });

    expect(result.current.limitPrice).toBe('1');
    expect(result.current.isCustomActive).toBe(true);
    expect(result.current.customValue).toBe('0');
  });

  it('toggles fiat mode when both token fiat rates are available', () => {
    const { result } = renderPriceAdjustHook();

    act(() => {
      result.current.onAmountTypeTogglePress?.();
    });

    expect(result.current.isLimitFiatMode).toBe(false);
    expect(result.current.limitPrice).toBe('0.0005');
    expect(result.current.secondaryValue).toBe('$1.00');
    expect(playSelection).toHaveBeenCalledTimes(1);
  });

  it('converts the committed custom percent when toggling amount type in the same turn', () => {
    const { result } = renderPriceAdjustHook();

    act(() => {
      result.current.handleCustomPress();
      result.current.handleCustomValueChange('5');
    });

    act(() => {
      result.current.commitCustomPercent();
      result.current.onAmountTypeTogglePress?.();
    });

    expect(result.current.isLimitFiatMode).toBe(false);
    expect(result.current.limitPrice).toBe('0.000475');
    expect(result.current.secondaryValue).toBe('$0.95');
  });

  it('seeds the new pair market price when the selected assets change', () => {
    const dai = createMockToken({
      address: '0x6b175474e89094c44da98b954eedeac495271d0f',
      symbol: 'DAI',
      decimals: 18,
    });
    mockUseLiveTokenFiatRate.mockImplementation((token) => {
      if (token?.symbol === 'ETH') {
        return 2000;
      }
      if (token?.symbol === 'DAI') {
        return 1;
      }
      return undefined;
    });

    const { result, rerender } = renderPriceAdjustHook({
      destToken: dai,
    });

    expect(result.current.limitPrice).toBe('1');

    mockUseLiveTokenFiatRate.mockImplementation((token) => {
      if (token?.symbol === 'ETH') {
        return 2000;
      }
      if (token?.symbol === 'LINK') {
        return 1.5;
      }
      return undefined;
    });

    rerender({
      destToken,
      sourceToken,
    });

    expect(result.current.limitPrice).toBe('1.5');
  });

  it('keeps counter-token denomination after quoted fiat rate updates', () => {
    const { result, rerender } = renderPriceAdjustHook();

    act(() => {
      result.current.onAmountTypeTogglePress?.();
    });

    mockFiatRates({ destRate: 1.1 });

    rerender({
      destToken,
      sourceToken,
    });

    expect(result.current.isLimitFiatMode).toBe(false);
    expect(result.current.limitPrice).toBe('0.0005');
  });

  it('caps the converted price to 6 fractional significant digits when toggling amount type', () => {
    mockFiatRates({ sourceRate: 3, destRate: 1 });
    const { result } = renderPriceAdjustHook();

    expect(result.current.limitPrice).toBe('1');

    act(() => {
      result.current.onAmountTypeTogglePress?.();
    });

    expect(result.current.isLimitFiatMode).toBe(false);
    // Converting $1 into ETH at a $3 rate is a repeating decimal
    // (0.333333333333333333...); it's truncated to 6 fractional
    // significant digits rather than the full 18 ETH decimals.
    expect(result.current.limitPrice).toBe('0.333333');
  });

  it('omits amount type toggle when a token fiat rate is unavailable', () => {
    mockUseLiveTokenFiatRate.mockReturnValue(undefined);
    const { result } = renderPriceAdjustHook();

    expect(result.current.onAmountTypeTogglePress).toBeUndefined();
  });

  describe('market price seeding', () => {
    it('surfaces the market comparison even right after the market preset, when the raw comparison would show one', () => {
      // Once seeded, the limit price no longer follows the market, so the
      // comparison must not be suppressed just because the price sits at
      // market immediately after pressing "Market".
      mockGetSwapsLimitOrderPriceMarketComparison.mockReturnValue({
        label: 'real comparison',
        isNegative: true,
      });

      const { result } = renderPriceAdjustHook();

      act(() => {
        result.current.handleMarketPress();
      });

      expect(result.current.marketComparison).toEqual({
        label: 'real comparison',
        isNegative: true,
      });
    });

    it('surfaces the market comparison once tracking market stops', () => {
      mockGetSwapsLimitOrderPriceMarketComparison.mockReturnValue({
        label: 'real comparison',
        isNegative: true,
      });

      const { result } = renderPriceAdjustHook();

      act(() => {
        result.current.handleLimitPriceChange('2');
      });

      expect(result.current.marketComparison).toEqual({
        label: 'real comparison',
        isNegative: true,
      });
    });

    it('keeps the market comparison object stable across rerenders when the displayed comparison is unchanged', () => {
      const { result, rerender } = renderPriceAdjustHook();

      act(() => {
        result.current.handlePercentPress(5);
      });

      const firstComparison = result.current.marketComparison;
      expect(firstComparison).toEqual({
        label: '(-5.00% from market)',
        isNegative: true,
      });

      rerender({ destToken, sourceToken });

      expect(result.current.marketComparison).toBe(firstComparison);
    });

    it('seeds the limit price from the market rate on mount, but does not keep following it', () => {
      const { result, rerender } = renderPriceAdjustHook();

      expect(result.current.limitPrice).toBe('1');

      mockFiatRates({ destRate: 1.2 });
      rerender({ destToken, sourceToken });

      expect(result.current.limitPrice).toBe('1');
    });

    it('waits for the default price mode reset when the token pair arrives after mount', () => {
      mockUseLiveTokenFiatRate.mockImplementation((token) => {
        if (token?.symbol === 'ETH') return 2000;
        if (token?.symbol === 'USDC') return 1;
        return undefined;
      });
      const initialProps: {
        destToken: typeof usdc | undefined;
        sourceToken: typeof sourceToken | undefined;
      } = {
        destToken: undefined,
        sourceToken: undefined,
      };
      const { result, rerender } = renderHook(
        (props) => useSwapsLimitOrderPriceAdjust(props),
        { initialProps },
      );

      expect(result.current.limitPrice).toBeUndefined();

      rerender({ destToken: usdc, sourceToken });

      expect(result.current.executionType).toBe(LimitOrderExecutionType.SELL);
      expect(result.current.limitPrice).toBe('2000');
    });

    it('does not follow the market after a percent preset or after the market preset', () => {
      const { result, rerender } = renderPriceAdjustHook();

      act(() => {
        result.current.handlePercentPress(5);
      });

      expect(result.current.limitPrice).toBe('0.95');

      mockFiatRates({ destRate: 1.2 });
      rerender({ destToken, sourceToken });

      expect(result.current.limitPrice).toBe('0.95');

      act(() => {
        result.current.handleMarketPress();
      });

      expect(result.current.limitPrice).toBe('1.2');

      mockFiatRates({ destRate: 1.5 });
      rerender({ destToken, sourceToken });

      expect(result.current.limitPrice).toBe('1.2');
    });

    it('does not follow the market after a zero custom percent is committed', () => {
      const { result, rerender } = renderPriceAdjustHook();

      act(() => {
        result.current.handleCustomPress();
        result.current.handleCustomValueChange('0');
      });

      act(() => {
        result.current.commitCustomPercent();
      });

      expect(result.current.limitPrice).toBe('1');

      mockFiatRates({ destRate: 1.2 });
      rerender({ destToken, sourceToken });

      expect(result.current.limitPrice).toBe('1');
      expect(result.current.isCustomActive).toBe(true);
    });

    it('does not follow the market after a non-zero custom percent is committed', () => {
      const { result, rerender } = renderPriceAdjustHook();

      act(() => {
        result.current.handleCustomPress();
        result.current.handleCustomValueChange('5');
      });

      act(() => {
        result.current.commitCustomPercent();
      });

      expect(result.current.limitPrice).toBe('0.95');

      mockFiatRates({ destRate: 1.2 });
      rerender({ destToken, sourceToken });

      expect(result.current.limitPrice).toBe('0.95');
    });

    it('does not follow the market after the denomination is toggled', () => {
      const { result, rerender } = renderPriceAdjustHook();

      act(() => {
        result.current.onAmountTypeTogglePress?.();
      });

      expect(result.current.limitPrice).toBe('0.0005');

      mockFiatRates({ destRate: 1.2 });
      rerender({ destToken, sourceToken });

      expect(result.current.limitPrice).toBe('0.0005');
    });

    it('seeds the market price in counter-token denomination after the market preset, but does not keep following it', () => {
      const { result, rerender } = renderPriceAdjustHook();

      act(() => {
        result.current.onAmountTypeTogglePress?.();
      });

      act(() => {
        result.current.handleMarketPress();
      });

      expect(result.current.isLimitFiatMode).toBe(false);
      expect(result.current.limitPrice).toBe('0.0005');

      mockFiatRates({ destRate: 2 });
      rerender({ destToken, sourceToken });

      expect(result.current.limitPrice).toBe('0.0005');
    });
  });

  it('seeds the market price for a new pair sharing the same quoted fiat rate and counter decimals', () => {
    const uni = createMockToken({
      address: '0x1f9840a85d5af5bf1d1762f925bdaddc4201f984',
      symbol: 'UNI',
      decimals: 18,
    });
    mockUseLiveTokenFiatRate.mockImplementation((token) =>
      token?.symbol === 'ETH' ? 2000 : 1,
    );

    const { result, rerender } = renderPriceAdjustHook();

    expect(result.current.limitPrice).toBe('1');

    rerender({
      destToken: uni,
      sourceToken,
    });

    expect(result.current.limitPrice).toBe('1');
  });

  describe('stablecoin pairs', () => {
    beforeEach(() => {
      mockUseLiveTokenFiatRate.mockImplementation((token) =>
        token?.symbol === 'ETH' ? 2000 : 1,
      );
    });

    it('buys the destination token priced in the source stablecoin', () => {
      const { result } = renderPriceAdjustHook({
        sourceToken: usdc,
        destToken: sourceToken,
      });

      expect(result.current.executionType).toBe(LimitOrderExecutionType.BUY);
      expect(result.current.isLimitFiatMode).toBe(false);
      expect(result.current.quotedSymbol).toBe('ETH');
      expect(result.current.counterToken).toEqual(usdc);
      expect(result.current.limitPrice).toBe('2000');
    });

    it('sells the source token priced in the destination stablecoin', () => {
      const { result } = renderPriceAdjustHook({ destToken: usdc });

      expect(result.current.executionType).toBe(LimitOrderExecutionType.SELL);
      expect(result.current.isLimitFiatMode).toBe(false);
      expect(result.current.quotedSymbol).toBe('ETH');
      expect(result.current.counterToken).toEqual(usdc);
      expect(result.current.limitPrice).toBe('2000');
    });

    it('buys the destination stablecoin priced in the source stablecoin', () => {
      const { result } = renderPriceAdjustHook({
        sourceToken: usdc,
        destToken: usdt,
      });

      expect(result.current.executionType).toBe(LimitOrderExecutionType.BUY);
      expect(result.current.isLimitFiatMode).toBe(false);
      expect(result.current.quotedSymbol).toBe('USDT');
      expect(result.current.counterToken).toEqual(usdc);
      expect(result.current.limitPrice).toBe('1');
    });

    it('keeps pricing in the stablecoin after the tokens are flipped', () => {
      const { result, rerender } = renderPriceAdjustHook({ destToken: usdc });

      expect(result.current.executionType).toBe(LimitOrderExecutionType.SELL);

      rerender({ destToken: sourceToken, sourceToken: usdc });

      expect(result.current.executionType).toBe(LimitOrderExecutionType.BUY);
      expect(result.current.isLimitFiatMode).toBe(false);
      expect(result.current.counterToken).toEqual(usdc);
      expect(result.current.limitPrice).toBe('2000');
    });

    it('prices in fiat again once a flip leaves no stablecoin in the pair', () => {
      const { result, rerender } = renderPriceAdjustHook({
        sourceToken: usdc,
        destToken: sourceToken,
      });

      expect(result.current.isLimitFiatMode).toBe(false);

      rerender({ destToken, sourceToken });

      expect(result.current.executionType).toBe(LimitOrderExecutionType.BUY);
      expect(result.current.isLimitFiatMode).toBe(true);
      expect(result.current.limitPrice).toBe('1');
    });

    it('keeps pricing in the stablecoin when the quote unit is flipped onto the other stablecoin', () => {
      const { result } = renderPriceAdjustHook({
        sourceToken: usdc,
        destToken: usdt,
      });

      act(() => {
        result.current.onQuoteUnitPress?.();
      });

      expect(result.current.executionType).toBe(LimitOrderExecutionType.SELL);
      expect(result.current.isLimitFiatMode).toBe(false);
      expect(result.current.counterToken).toEqual(usdt);
    });

    it('prices in fiat when the quote unit is flipped onto a non-stablecoin', () => {
      const { result } = renderPriceAdjustHook({ destToken: usdc });

      act(() => {
        result.current.onQuoteUnitPress?.();
      });

      expect(result.current.executionType).toBe(LimitOrderExecutionType.BUY);
      expect(result.current.isLimitFiatMode).toBe(true);
      expect(result.current.counterToken).toEqual(sourceToken);
      expect(result.current.limitPrice).toBe('1');
    });
  });

  describe('cheap quoted tokens', () => {
    const musd = createMockToken({
      address: '0xaca92e438df0b2401ff60da7e4337b687a2435da',
      symbol: 'mUSD',
      decimals: 6,
    });
    const pepe = createMockToken({
      address: '0x6982508145454ce325ddbe47a25d4ec3d2311933',
      symbol: 'PEPE',
      decimals: 18,
    });

    beforeEach(() => {
      mockUseLiveTokenFiatRate.mockImplementation((token) => {
        if (token?.symbol === 'ETH') {
          return 4000;
        }
        if (token?.symbol === 'mUSD') {
          return 0.9998;
        }
        if (token?.symbol === 'PEPE') {
          return 0.0000039998;
        }
        return undefined;
      });
    });

    describe('priced in a 6-decimal stablecoin', () => {
      it('seeds the market price at 0% from market', () => {
        const { result } = renderPriceAdjustHook({
          sourceToken: musd,
          destToken: pepe,
        });

        expect(result.current.isLimitFiatMode).toBe(false);
        expect(result.current.counterToken).toEqual(musd);
        expect(result.current.limitPrice).toBe('0.0000040006');
        expect(result.current.marketComparison).toBeUndefined();
        expect(result.current.secondaryValue).toBe('$0.0₅4');
      });

      it.each([
        { percent: 5, limitPrice: '0.00000380057', label: '5.00' },
        { percent: 10, limitPrice: '0.00000360054', label: '10.00' },
      ])(
        'moves the limit price $percent% below market',
        ({ percent, limitPrice, label }) => {
          const { result } = renderPriceAdjustHook({
            sourceToken: musd,
            destToken: pepe,
          });

          act(() => {
            result.current.handlePercentPress(percent);
          });

          expect(result.current.limitPrice).toBe(limitPrice);
          expect(result.current.marketComparison).toEqual({
            label: `(-${label}% from market)`,
            isNegative: true,
          });
        },
      );

      it('returns to 0% from market on the market preset', () => {
        const { result } = renderPriceAdjustHook({
          sourceToken: musd,
          destToken: pepe,
        });

        act(() => {
          result.current.handlePercentPress(10);
        });
        act(() => {
          result.current.handleMarketPress();
        });

        expect(result.current.limitPrice).toBe('0.0000040006');
        expect(result.current.marketComparison).toBeUndefined();
      });

      it('lets the keypad take more decimals than the stablecoin has', () => {
        const { result } = renderPriceAdjustHook({
          sourceToken: musd,
          destToken: pepe,
        });

        expect(result.current.limitPriceDecimals).toBe(18);
      });
    });

    describe('priced in fiat', () => {
      it('seeds the market price at 0% from market', () => {
        const { result } = renderPriceAdjustHook({ destToken: pepe });

        expect(result.current.isLimitFiatMode).toBe(true);
        expect(result.current.limitPrice).toBe('0.000004');
        expect(result.current.marketComparison).toBeUndefined();
      });

      it.each([
        { percent: 5, limitPrice: '0.0000038', label: '5.00' },
        { percent: 10, limitPrice: '0.0000036', label: '10.00' },
      ])(
        'moves the limit price $percent% below market',
        ({ percent, limitPrice, label }) => {
          const { result } = renderPriceAdjustHook({ destToken: pepe });

          act(() => {
            result.current.handlePercentPress(percent);
          });

          expect(result.current.limitPrice).toBe(limitPrice);
          expect(result.current.marketComparison).toEqual({
            label: `(-${label}% from market)`,
            isNegative: true,
          });
        },
      );

      it('moves the limit price by a committed custom percent', () => {
        const { result } = renderPriceAdjustHook({ destToken: pepe });

        act(() => {
          result.current.handleCustomPress();
          result.current.handleCustomValueChange('7');
        });
        act(() => {
          result.current.commitCustomPercent();
        });

        expect(result.current.limitPrice).toBe('0.00000372');
        expect(result.current.marketComparison).toEqual({
          label: '(-7.00% from market)',
          isNegative: true,
        });
      });

      it('shows the counter token amount instead of rounding it to zero', () => {
        const { result } = renderPriceAdjustHook({ destToken: pepe });

        act(() => {
          result.current.handlePercentPress(5);
        });

        expect(result.current.secondaryValue).toBe('0.0₉95 ETH');
      });

      it('keeps the price when toggling to the counter token and back', () => {
        const { result } = renderPriceAdjustHook({ destToken: pepe });

        act(() => {
          result.current.handlePercentPress(5);
        });
        act(() => {
          result.current.onAmountTypeTogglePress?.();
        });

        expect(result.current.isLimitFiatMode).toBe(false);
        expect(result.current.limitPrice).toBe('0.00000000095');

        act(() => {
          result.current.onAmountTypeTogglePress?.();
        });

        expect(result.current.isLimitFiatMode).toBe(true);
        expect(result.current.limitPrice).toBe('0.0000038');
      });

      it('lets the keypad take as many decimals as the presets produce', () => {
        const { result } = renderPriceAdjustHook({ destToken: pepe });

        expect(result.current.limitPriceDecimals).toBe(9);
      });
    });
  });

  describe('limitPriceDecimals', () => {
    it('is two decimal places for a fiat price of at least 1', () => {
      const { result } = renderPriceAdjustHook();

      expect(result.current.limitPriceDecimals).toBe(2);
    });

    it('is 18 decimal places for a counter-token price', () => {
      const { result } = renderPriceAdjustHook();

      act(() => {
        result.current.onAmountTypeTogglePress?.();
      });

      expect(result.current.limitPriceDecimals).toBe(18);
    });
  });

  describe('isTriggerPriceNearMarket', () => {
    it('does not flag the seeded market price before the user edits it', () => {
      const { result } = renderPriceAdjustHook();

      expect(result.current.isTriggerPriceNearMarket).toBe(false);
    });

    it('flags the market price once the user picks the Market preset', () => {
      const { result } = renderPriceAdjustHook();

      act(() => {
        result.current.handleMarketPress();
      });

      expect(result.current.isTriggerPriceNearMarket).toBe(true);
    });

    it('stops flagging after a side flip re-seeds the price from market', () => {
      const { result } = renderPriceAdjustHook();

      act(() => {
        result.current.handleLimitPriceChange('0.995');
      });
      act(() => {
        result.current.onQuoteUnitPress?.();
      });

      expect(result.current.isTriggerPriceNearMarket).toBe(false);
    });

    it('flags a limit price within 1% of market as near market', () => {
      const { result } = renderPriceAdjustHook();

      act(() => {
        result.current.handleLimitPriceChange('0.995');
      });

      expect(result.current.isTriggerPriceNearMarket).toBe(true);
    });

    it('does not flag a limit price 5% below market', () => {
      const { result } = renderPriceAdjustHook();

      act(() => {
        result.current.handlePercentPress(5);
      });

      expect(result.current.limitPrice).toBe('0.95');
      expect(result.current.isTriggerPriceNearMarket).toBe(false);
    });

    it('does not flag anything when the quoted token has no fiat rate', () => {
      mockUseLiveTokenFiatRate.mockReturnValue(undefined);

      const { result } = renderPriceAdjustHook();

      expect(result.current.isTriggerPriceNearMarket).toBe(false);
    });
  });

  describe('priceComparisonDirection', () => {
    it('reads as at or below for a buy seeded at market', () => {
      const { result } = renderPriceAdjustHook();

      expect(result.current.executionType).toBe(LimitOrderExecutionType.BUY);
      expect(result.current.priceComparisonDirection).toBe(
        LimitOrderPriceComparisonDirection.AT_OR_BELOW,
      );
    });

    it('reads as at or above for a buy priced above market', () => {
      const { result } = renderPriceAdjustHook();

      act(() => {
        result.current.handleLimitPriceChange('1.2');
      });

      expect(result.current.priceComparisonDirection).toBe(
        LimitOrderPriceComparisonDirection.AT_OR_ABOVE,
      );
    });

    it('reads as at or below for a buy priced below market', () => {
      const { result } = renderPriceAdjustHook();

      act(() => {
        result.current.handlePercentPress(5);
      });

      expect(result.current.priceComparisonDirection).toBe(
        LimitOrderPriceComparisonDirection.AT_OR_BELOW,
      );
    });

    it('reads as at or above for a sell seeded at market', () => {
      const { result } = renderPriceAdjustHook();

      act(() => {
        result.current.onQuoteUnitPress?.();
      });

      expect(result.current.executionType).toBe(LimitOrderExecutionType.SELL);
      expect(result.current.priceComparisonDirection).toBe(
        LimitOrderPriceComparisonDirection.AT_OR_ABOVE,
      );
    });

    it('reads as at or below for a sell priced below market', () => {
      const { result } = renderPriceAdjustHook();

      act(() => {
        result.current.onQuoteUnitPress?.();
      });

      act(() => {
        result.current.handleLimitPriceChange('1900');
      });

      expect(result.current.priceComparisonDirection).toBe(
        LimitOrderPriceComparisonDirection.AT_OR_BELOW,
      );
    });

    it('compares the fiat equivalent when the price is denominated in the counter token', () => {
      mockUseLiveTokenFiatRate.mockImplementation((token) =>
        token?.symbol === 'ETH' ? 2000 : 1,
      );

      const { result } = renderPriceAdjustHook({ destToken: usdc });

      expect(result.current.isLimitFiatMode).toBe(false);
      expect(result.current.limitPrice).toBe('2000');

      act(() => {
        result.current.handleLimitPriceChange('1900');
      });

      expect(result.current.priceComparisonDirection).toBe(
        LimitOrderPriceComparisonDirection.AT_OR_BELOW,
      );
    });

    it('keeps the side default when the quoted token has no fiat rate', () => {
      mockUseLiveTokenFiatRate.mockReturnValue(undefined);

      const { result } = renderPriceAdjustHook();

      expect(result.current.priceComparisonDirection).toBe(
        LimitOrderPriceComparisonDirection.AT_OR_BELOW,
      );
    });

    it('keeps the buy default for a market price seeded from a rate that does not round evenly', () => {
      // A market-seeded price is rounded to two decimal places for display
      // (formatLimitOrderFiatInputPrice), so it lands a hair away from the raw
      // live rate whenever that rate isn't a round number. It should still
      // read as at-market rather than flipping to the opposite of the side's
      // default.
      mockFiatRates({ destRate: 4321.987654321 });

      const { result } = renderPriceAdjustHook();

      expect(result.current.executionType).toBe(LimitOrderExecutionType.BUY);
      expect(result.current.limitPrice).toBe('4321.99');
      expect(result.current.priceComparisonDirection).toBe(
        LimitOrderPriceComparisonDirection.AT_OR_BELOW,
      );
    });
  });

  it('resets price fields when the token pair changes', () => {
    const { result, rerender } = renderPriceAdjustHook();

    act(() => {
      result.current.handleLimitPriceChange('2');
    });

    rerender({
      destToken,
      sourceToken: {
        ...sourceToken,
        address: '0x0000000000000000000000000000000000000001',
      },
    });

    expect(result.current.limitPrice).toBe('1');
    expect(result.current.isCustomActive).toBe(false);
  });

  describe('isLimitPriceLoading', () => {
    const dai = createMockToken({
      address: '0x6b175474e89094c44da98b954eedeac495271d0f',
      symbol: 'DAI',
      decimals: 18,
    });

    function mockRates(rates: Record<string, number | undefined>) {
      mockUseLiveTokenFiatRate.mockImplementation((token) =>
        token?.symbol ? rates[token.symbol] : undefined,
      );
    }

    function mockLoadingSymbols(symbols: string[]) {
      mockIsLiveTokenFiatRateLoading.mockImplementation((token) =>
        Boolean(token?.symbol && symbols.includes(token.symbol)),
      );
    }

    it('is false once the market price is seeded', () => {
      const { result } = renderPriceAdjustHook();

      expect(result.current.limitPrice).toBe('1');
      expect(result.current.isLimitPriceLoading).toBe(false);
    });

    it('is true for a new pair while its quoted rate is fetched, then the price is seeded', () => {
      const { result, rerender } = renderPriceAdjustHook();
      expect(result.current.limitPrice).toBe('1');

      mockRates({ ETH: 2000, DAI: undefined });
      mockLoadingSymbols(['DAI']);
      rerender({ destToken: dai, sourceToken });

      expect(result.current.value).toBe('');
      expect(result.current.isLimitPriceLoading).toBe(true);

      mockRates({ ETH: 2000, DAI: 1.01 });
      mockLoadingSymbols([]);
      rerender({ destToken: dai, sourceToken });

      expect(result.current.limitPrice).toBe('1.01');
      expect(result.current.isLimitPriceLoading).toBe(false);
    });

    it('is false once the new pair turns out to have no quoted price', () => {
      const { result, rerender } = renderPriceAdjustHook();

      mockRates({ ETH: 2000, DAI: undefined });
      mockLoadingSymbols(['DAI']);
      rerender({ destToken: dai, sourceToken });
      expect(result.current.isLimitPriceLoading).toBe(true);

      mockLoadingSymbols([]);
      rerender({ destToken: dai, sourceToken });

      expect(result.current.value).toBe('');
      expect(result.current.isLimitPriceLoading).toBe(false);
    });

    it('is true for a counter-token price while the counter rate is fetched', () => {
      // A sell priced in USDC: ETH is quoted, USDC is the counter token.
      mockRates({ ETH: 2000, USDC: undefined });
      mockLoadingSymbols(['USDC']);

      const { result } = renderPriceAdjustHook({ destToken: usdc });

      expect(result.current.isLimitFiatMode).toBe(false);
      expect(result.current.executionType).toBe(LimitOrderExecutionType.SELL);
      expect(result.current.isLimitPriceLoading).toBe(true);
    });

    it('is false for a fiat price while only the counter rate is fetched', () => {
      mockRates({ ETH: undefined, LINK: 1 });
      mockLoadingSymbols(['ETH']);

      const { result } = renderPriceAdjustHook();

      expect(result.current.isLimitFiatMode).toBe(true);
      expect(result.current.limitPrice).toBe('1');
      expect(result.current.isLimitPriceLoading).toBe(false);
    });

    it('is false once the user sets the price while a rate is fetched', () => {
      mockRates({ ETH: 2000, LINK: undefined });
      mockLoadingSymbols(['LINK']);
      const { result } = renderPriceAdjustHook();
      expect(result.current.isLimitPriceLoading).toBe(true);

      act(() => {
        result.current.handleLimitPriceChange(undefined);
      });

      expect(result.current.isLimitPriceLoading).toBe(false);
    });
  });
});
