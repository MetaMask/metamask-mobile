import { useCallback, useEffect, useRef, useState } from 'react';
import type { OHLCVBar as WSOHLCVBar } from '@metamask/core-backend';
import Engine from '../../../../core/Engine';
import { usePriceApiHost } from '../../TokenDetails/context/PriceApiHostContext';

export interface UseOHLCVRealtimeOptions {
  /** CAIP-19 asset identifier */
  assetId: string;
  /** Candle interval for WS subscription (e.g. "1m", "5m", "1h", "1d") */
  interval: string;
  /** Fiat currency code (e.g. "usd") */
  currency: string;
  /** Time period for /latest REST fallback (e.g. "1h", "1d", "1w") — lowercase */
  timePeriod: string;
  /** When false, skips subscription (e.g. legacy chart fallback) */
  enabled: boolean;
  /** Price API origin for the `/latest` fallback. Omitted means prod. */
  baseUrl?: string;
}

export interface UseOHLCVRealtimeResult {
  /** Latest bar from WebSocket stream or HTTP fallback (timestamp in seconds) */
  latestBar: WSOHLCVBar | null;
  /**
   * True while the current asset has no bar yet and its first `/latest` poll
   * has not answered. A `null` bar with `isLoading` false means no price is
   * available for the asset.
   */
  isLoading: boolean;
}

const DEBOUNCE_MS = 500;

/** How often the stream's health is checked. */
export const STALENESS_CHECK_INTERVAL_MS = 1_000;

/**
 * With no WS frame for this long, the stream is stale. The gateway sends a
 * frame every 5s, so the margin keeps a slightly late frame from counting as
 * an outage.
 */
export const STALENESS_THRESHOLD_MS = 6_500;

/** How often `/latest` is polled while the stream is not delivering. */
export const LATEST_POLL_INTERVAL_MS = 5_000;

const OHLCV_PATH = '/v3/ohlcv';

/**
 * Fetch the current (latest) candle from the dedicated /latest REST endpoint.
 * The API returns a single bar object with `timestamp` in milliseconds.
 */
async function fetchLatestBar(
  assetId: string,
  timePeriod: string,
  interval: string,
  currency: string,
  baseUrl: string,
  signal?: AbortSignal,
): Promise<WSOHLCVBar | null> {
  const url = new URL(`${baseUrl}${OHLCV_PATH}/${assetId}/latest`);
  url.searchParams.set('timePeriod', timePeriod);
  url.searchParams.set('interval', interval);
  url.searchParams.set('vsCurrency', currency);

  const response = await fetch(url.toString(), { signal });
  if (!response.ok) return null;

  const bar = (await response.json()) as {
    timestamp: number;
    open: number;
    high: number;
    low: number;
    close: number;
    volume: number;
  } | null;

  if (!bar) return null;

  // Validate that we have valid numeric data
  if (
    typeof bar.timestamp !== 'number' ||
    typeof bar.close !== 'number' ||
    Number.isNaN(bar.timestamp) ||
    Number.isNaN(bar.close)
  ) {
    return null;
  }

  return {
    timestamp: bar.timestamp / 1000,
    open: bar.open,
    high: bar.high,
    low: bar.low,
    close: bar.close,
    volume: bar.volume,
  };
}

/**
 * Extract the chain portion from a CAIP-19 asset ID.
 * e.g. "eip155:8453/erc20:0x..." → "eip155:8453"
 */
function extractChainId(assetId: string): string {
  const slashIdx = assetId.indexOf('/');
  return slashIdx > 0 ? assetId.slice(0, slashIdx) : assetId;
}

/** Field-by-field equality check to avoid re-rendering on identical bars. */
function areBarsEqual(a: WSOHLCVBar | null, b: WSOHLCVBar | null): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return (
    a.timestamp === b.timestamp &&
    a.open === b.open &&
    a.high === b.high &&
    a.low === b.low &&
    a.close === b.close &&
    a.volume === b.volume
  );
}

/**
 * Subscribes to real-time OHLCV candle updates via OHLCVService (WebSocket).
 * Uses a 500ms debounce before subscribing to avoid thrashing during rapid
 * interval or asset navigation changes.
 *
 * `/latest` (REST) only fills in while the stream is not delivering. Right
 * after subscribing it is fetched at once, then every 5s until the first WS
 * frame arrives (that can take several seconds), so a price shows almost
 * immediately. While WS frames keep arriving it is never called. With no WS
 * frame for `STALENESS_THRESHOLD_MS`, or while the chain is down or the
 * subscribe failed, it is polled every 5s until frames return.
 *
 * Only WS frames count as a healthy stream; a `/latest` answer does not.
 */
export function useOHLCVRealtime({
  assetId,
  interval,
  currency,
  timePeriod,
  enabled,
  baseUrl,
}: UseOHLCVRealtimeOptions): UseOHLCVRealtimeResult {
  // Outside a `PriceApiHostProvider` this is prod, which keeps Bridge's live
  // rate and the legacy chart on the host they already use. The WebSocket
  // itself is unaffected either way — its gateway comes from the build.
  const contextBaseUrl = usePriceApiHost();
  const latestBaseUrl = baseUrl ?? contextBaseUrl;

  const [latest, setLatest] = useState<{
    channel: string;
    bar: WSOHLCVBar;
  } | null>(null);
  // Channel whose first price lookup has answered, with or without a bar.
  const [settledChannel, setSettledChannel] = useState<string | null>(null);
  // Mirrors of the state above. Comparing against them lets an unchanged bar
  // or a repeated settle skip `setState` entirely, so the owner doesn't
  // re-render on every identical frame.
  const latestRef = useRef<{ channel: string; bar: WSOHLCVBar } | null>(null);
  const settledChannelRef = useRef<string | null>(null);

  const updateLatestBar = useCallback((channel: string, bar: WSOHLCVBar) => {
    const previous = latestRef.current;
    if (previous?.channel === channel && areBarsEqual(previous.bar, bar)) {
      return;
    }
    latestRef.current = { channel, bar };
    setLatest(latestRef.current);
  }, []);

  const markSettled = useCallback((channel: string | null) => {
    if (settledChannelRef.current === channel) {
      return;
    }
    settledChannelRef.current = channel;
    setSettledChannel(channel);
  }, []);

  const subscribedRef = useRef(false);
  const cancelledRef = useRef(false);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const channelRef = useRef<string>('');

  // Stream health and `/latest` polling
  /** Time of the last WS frame on this channel; 0 until the first one. */
  const lastWsFrameAtRef = useRef<number>(0);
  /** Time the last `/latest` poll started; 0 before any. */
  const lastPollAtRef = useRef<number>(0);
  /** Polling starts once the subscribe attempt has finished. */
  const pollingArmedRef = useRef(false);
  const stalenessTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const chainDownRef = useRef(false);
  const pollingAbortRef = useRef<AbortController | null>(null);

  const buildChannel = useCallback(
    () => `ohlcv.v1.${assetId}.${interval}.${currency}`,
    [assetId, interval, currency],
  );

  useEffect(() => {
    if (!enabled || !assetId || !interval || !currency) {
      return;
    }

    const channel = buildChannel();
    channelRef.current = channel;
    cancelledRef.current = false;
    if (latestRef.current !== null) {
      latestRef.current = null;
      setLatest(null);
    }
    markSettled(null);
    lastWsFrameAtRef.current = 0;
    lastPollAtRef.current = 0;
    pollingArmedRef.current = false;
    chainDownRef.current = false;

    const isStreamHealthy = (now: number) =>
      !chainDownRef.current &&
      lastWsFrameAtRef.current > 0 &&
      now - lastWsFrameAtRef.current < STALENESS_THRESHOLD_MS;

    const pollLatest = async () => {
      pollingAbortRef.current?.abort();
      const controller = new AbortController();
      pollingAbortRef.current = controller;
      const startedAt = Date.now();
      lastPollAtRef.current = startedAt;

      try {
        const bar = await fetchLatestBar(
          assetId,
          timePeriod,
          interval,
          currency,
          latestBaseUrl,
          controller.signal,
        );
        // A WS frame that landed meanwhile is newer than this answer.
        if (bar && lastWsFrameAtRef.current <= startedAt) {
          updateLatestBar(channel, bar);
        }
      } catch {
        // no-op
      }
      // An aborted poll was superseded by a newer one, which settles instead.
      if (!controller.signal.aborted) {
        markSettled(channel);
      }
    };

    // Error and chain-down paths poll at once, unless a poll just ran.
    const pollUnlessRecent = () => {
      pollingArmedRef.current = true;
      if (
        lastPollAtRef.current === 0 ||
        Date.now() - lastPollAtRef.current >= LATEST_POLL_INTERVAL_MS
      ) {
        pollLatest();
      }
    };

    const handleBarUpdated = (payload: {
      channel: string;
      bar: WSOHLCVBar;
    }) => {
      if (payload.channel === channelRef.current) {
        lastWsFrameAtRef.current = Date.now();
        chainDownRef.current = false;
        updateLatestBar(payload.channel, payload.bar);
        markSettled(payload.channel);
      }
    };

    const handleSubscriptionError = (payload: {
      channel: string;
      error: string;
      operation: string;
    }) => {
      if (
        payload.operation === 'subscribe' &&
        payload.channel === channelRef.current
      ) {
        pollUnlessRecent();
      }
    };

    const chainId = extractChainId(assetId);
    const handleChainStatusChanged = (payload: {
      chainIds: string[];
      status: 'up' | 'down';
      timestamp?: number;
    }) => {
      if (payload.chainIds.includes(chainId)) {
        chainDownRef.current = payload.status === 'down';
        if (payload.status === 'down') {
          pollUnlessRecent();
        }
      }
    };

    // Subscribe to messenger events before triggering the WS subscription
    (Engine.controllerMessenger.subscribe as (...args: unknown[]) => void)(
      'OHLCVService:barUpdated',
      handleBarUpdated,
    );
    (Engine.controllerMessenger.subscribe as (...args: unknown[]) => void)(
      'OHLCVService:subscriptionError',
      handleSubscriptionError,
    );
    (Engine.controllerMessenger.subscribe as (...args: unknown[]) => void)(
      'OHLCVService:chainStatusChanged',
      handleChainStatusChanged,
    );

    // While the stream is not delivering, poll `/latest` every 5s.
    stalenessTimerRef.current = setInterval(() => {
      const now = Date.now();
      if (!pollingArmedRef.current || isStreamHealthy(now)) {
        return;
      }
      if (now - lastPollAtRef.current >= LATEST_POLL_INTERVAL_MS) {
        pollLatest();
      }
    }, STALENESS_CHECK_INTERVAL_MS);

    // Debounce the actual WS subscribe call
    debounceTimerRef.current = setTimeout(async () => {
      try {
        await Engine.controllerMessenger.call('OHLCVService:subscribe', {
          assetId,
          interval,
          currency,
        });

        if (cancelledRef.current) {
          await Engine.controllerMessenger.call('OHLCVService:unsubscribe', {
            assetId,
            interval,
            currency,
          });
          return;
        }

        subscribedRef.current = true;
      } catch {
        // A failed subscribe leaves `/latest` as the only source; the
        // interval keeps polling it.
      }
      if (cancelledRef.current) {
        return;
      }
      pollingArmedRef.current = true;
      // Price the asset at once unless a WS frame already did.
      if (lastWsFrameAtRef.current === 0) {
        pollLatest();
      }
    }, DEBOUNCE_MS);

    return () => {
      cancelledRef.current = true;
      pollingArmedRef.current = false;

      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }

      if (stalenessTimerRef.current) {
        clearInterval(stalenessTimerRef.current);
        stalenessTimerRef.current = null;
      }

      pollingAbortRef.current?.abort();

      (Engine.controllerMessenger.unsubscribe as (...args: unknown[]) => void)(
        'OHLCVService:barUpdated',
        handleBarUpdated,
      );
      (Engine.controllerMessenger.unsubscribe as (...args: unknown[]) => void)(
        'OHLCVService:subscriptionError',
        handleSubscriptionError,
      );
      (Engine.controllerMessenger.unsubscribe as (...args: unknown[]) => void)(
        'OHLCVService:chainStatusChanged',
        handleChainStatusChanged,
      );

      Engine.controllerMessenger
        .call('OHLCVService:unsubscribe', { assetId, interval, currency })
        .catch(() => {
          // Non-fatal: grace period in core will handle cleanup.
        });
      subscribedRef.current = false;
    };
  }, [
    assetId,
    interval,
    currency,
    timePeriod,
    enabled,
    latestBaseUrl,
    buildChannel,
    updateLatestBar,
    markSettled,
  ]);

  // The effect only clears the previous asset's bar after the render in which
  // the asset changes, so that render must not report it as the new asset's.
  const currentChannel = buildChannel();
  const latestBar = latest?.channel === currentChannel ? latest.bar : null;
  const isLoading =
    Boolean(enabled && assetId && interval && currency) &&
    latestBar === null &&
    settledChannel !== currentChannel;

  return { latestBar, isLoading };
}
