import { CHAIN_IDS } from '@metamask/transaction-controller';
import { renderHookWithProvider } from '../../../../../util/test/renderWithProvider';
import { BridgeToken } from '../../types';
import { MAX_ASSET_PRICE_AGE_MS } from '../../utils/exchange-rates';
import {
  asRootState,
  bridgeTestState,
  ethToken1Address,
} from '../../_mocks_/initialState';
import { useTokenFiatRate } from './index';
import { useDisplayCurrencyValue } from '../useDisplayCurrencyValue';

const FIXTURE_LAST_UPDATED = 1700000000000;
const STALE_NOW = FIXTURE_LAST_UPDATED + MAX_ASSET_PRICE_AGE_MS + 1;

const makeToken = (overrides?: Partial<BridgeToken>): BridgeToken => ({
  address: ethToken1Address,
  symbol: 'TOKEN1',
  decimals: 18,
  chainId: CHAIN_IDS.MAINNET,
  ...overrides,
});

const state = asRootState(bridgeTestState);

describe('useTokenFiatRate freshness', () => {
  beforeEach(() => {
    jest.useFakeTimers({ now: FIXTURE_LAST_UPDATED });
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('returns undefined when the stored price is stale and no currencyExchangeRate exists', () => {
    jest.setSystemTime(STALE_NOW);

    const { result } = renderHookWithProvider(
      () => useTokenFiatRate(makeToken()),
      { state },
    );

    expect(result.current).toBeUndefined();
  });

  it('returns currencyExchangeRate when the stored price is stale', () => {
    jest.setSystemTime(STALE_NOW);

    const { result } = renderHookWithProvider(
      () => useTokenFiatRate(makeToken({ currencyExchangeRate: 0.315 })),
      { state },
    );

    expect(result.current).toBe(0.315);
  });

  it('uses a fresh stored price when no currencyExchangeRate exists', () => {
    const { result } = renderHookWithProvider(
      () => useTokenFiatRate(makeToken()),
      { state },
    );

    expect(result.current).toBe(20000);
  });

  it('prefers currencyExchangeRate over a fresh stored price', () => {
    const { result } = renderHookWithProvider(
      () => useTokenFiatRate(makeToken({ currencyExchangeRate: 0.315 })),
      { state },
    );

    expect(result.current).toBe(0.315);
  });
});

describe('useDisplayCurrencyValue freshness', () => {
  beforeEach(() => {
    jest.useFakeTimers({ now: FIXTURE_LAST_UPDATED });
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('displays zero when the stored price is stale and no currencyExchangeRate exists', () => {
    jest.setSystemTime(STALE_NOW);

    const { result } = renderHookWithProvider(
      () => useDisplayCurrencyValue('100', makeToken()),
      { state },
    );

    expect(result.current).toBe('$0.00');
  });

  it('uses currencyExchangeRate when the stored price is stale', () => {
    jest.setSystemTime(STALE_NOW);

    const { result } = renderHookWithProvider(
      () =>
        useDisplayCurrencyValue('100', makeToken({ currencyExchangeRate: 2 })),
      { state },
    );

    expect(result.current).toBe('$200.00');
  });
});
