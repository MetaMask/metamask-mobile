import { useMemo } from 'react';
import { useSelector } from 'react-redux';
import { formatAddressToAssetId } from '@metamask/bridge-controller';
import { selectCurrentCurrency } from '../../../../../selectors/currencyRateController';
import { useOHLCVRealtime } from '../../../Charts/AdvancedChart/useOHLCVRealtime';
import type { BridgeToken } from '../../types';
import {
  normalizeEvmAssetId,
  normalizeTokenAddress,
} from '../../utils/tokenUtils';
import { useTokenFiatRate } from '../useTokenFiatRate';
import { LiveTokenFiatRateState, UseLiveTokenFiatRateOptions } from './types';

const DEFAULT_OPTIONS = {
  interval: '1m',
  timePeriod: '1d',
  enabled: true,
} as const satisfies Required<UseLiveTokenFiatRateOptions>;

/**
 * Token fiat rate taken from the real-time OHLCV stream, falling back to the
 * polled Redux rate from {@link useTokenFiatRate}, along with whether that
 * rate is still being looked up.
 *
 * The live value is the close of the in-progress candle, i.e. the most recent
 * traded price, refreshed every 5s. {@link useOHLCVRealtime} owns the socket:
 * it subscribes to the `ohlcv.v1` channel, polls the `/latest` REST
 * endpoint while the stream is stale or the chain is down, and ref-counts the
 * subscription so pricing the same asset twice costs one channel. The Redux
 * rate is only used when neither source can price the token, e.g. an asset the
 * OHLCV channel does not serve.
 *
 * `isLoading` is true only while there is no rate yet and the stream's first
 * lookup for the token has not answered. An undefined rate that is not loading
 * means no source can price the token.
 */
export const useLiveTokenFiatRateState = (
  token?: BridgeToken,
  {
    interval = DEFAULT_OPTIONS.interval,
    timePeriod = DEFAULT_OPTIONS.timePeriod,
    enabled = DEFAULT_OPTIONS.enabled,
  }: UseLiveTokenFiatRateOptions = {},
): LiveTokenFiatRateState => {
  const fallbackRate = useTokenFiatRate(token);
  const currentCurrency = useSelector(selectCurrentCurrency);
  const currency = (currentCurrency || 'usd').toLowerCase();

  const assetId = useMemo(() => {
    if (!token?.address || !token?.chainId) {
      return '';
    }

    try {
      const formatted = formatAddressToAssetId(
        normalizeTokenAddress(token.address, token.chainId),
        token.chainId,
      );
      // Lowercase ERC-20s: a checksummed channel is never unsubscribed (the
      // gateway acknowledges channels in lowercase).
      return formatted ? normalizeEvmAssetId(formatted) : '';
    } catch {
      // Throws for chains outside XChain Swaps/Bridge support, which have no
      // OHLCV channel anyway.
      return '';
    }
  }, [token?.address, token?.chainId]);

  const { latestBar, isLoading: isLiveRateLoading } = useOHLCVRealtime({
    assetId,
    interval,
    currency,
    timePeriod,
    enabled: enabled && Boolean(assetId),
  });

  const liveRate = enabled && assetId ? latestBar?.close : undefined;
  const rate = liveRate && liveRate > 0 ? liveRate : fallbackRate;

  return { rate, isLoading: !rate && isLiveRateLoading };
};

/**
 * Token fiat rate from {@link useLiveTokenFiatRateState}, without the loading
 * state.
 */
export const useLiveTokenFiatRate = (
  token?: BridgeToken,
  options?: UseLiveTokenFiatRateOptions,
) => useLiveTokenFiatRateState(token, options).rate;
