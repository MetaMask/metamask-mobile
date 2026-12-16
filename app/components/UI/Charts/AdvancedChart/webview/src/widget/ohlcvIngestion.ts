// SET_OHLCV_DATA and REALTIME_UPDATE inbound handlers.
//
// Ported from chartLogic.js: handleSetOHLCVData (~line 507) and
// handleRealtimeUpdate (~line 658).
//
// Phase 2 simplifications vs legacy:
// - No `__mmLayoutSettlePending` / `beginDeferredLayoutSettleAfterOhlcvReload`
//   plumbing — CHART_LAYOUT_SETTLED is emitted on chart ready and on each
//   data load directly.
// - No chrome-related branches (`refreshLineChartOverlays`, line-end-dot,
//   custom dashed price line) — those features are deleted in Phase 4.
// - No trade-marker / indicator-state clear paths — Phase 5 / Phase 3 own
//   those overlays and they hook into their own message types, not into
//   SET_OHLCV_DATA's reset path.

import { postToRN, reportErrorToRN } from '../core/bridge';
import { notifyDataLifecycle } from '../core/dataLifecycle';
import { detectResolution } from '../core/resolution';
import { getApproxBarDurationSec } from '../core/timeUtils';
import {
  appendOrReplaceLastBar,
  bumpHotReloadSeq,
  bumpOhlcvGeneration,
  clearOhlcvPagination,
  doesLegendOwnLayoutSettle,
  getActiveStudies,
  getCurrentResolution,
  getHotReloadSeq,
  getOhlcvData,
  getOhlcvGeneration,
  getSlbMode,
  getVisibleFromMs,
  getWidget,
  isChartReady,
  setCurrentResolution,
  setLegendOwnsLayoutSettle,
  setOhlcvData,
  setOhlcvPagination,
  setRnBackedPagination,
  setSlbCenteringPending,
  setSlbMode,
  setVisibleFromMs,
  setVisibleToMs,
} from '../core/state';
import type { TVActiveChart, TVChartingLibraryWidget } from '../core/types';
import {
  isLegendOverlayEnabled,
  requestLegendRealtimeRefresh,
} from '../features/indicators/legend';
import { forwardRealtimeTick } from './datafeed';
import { buildLayoutSettledPayload } from './layoutSettledPayload';
import { resolveAllPendingOlderBarsNoData } from '../pagination/rnBacked';
import { slbCenterViewport } from '../overlays/socialLeaderboard';
import type {
  RealtimeUpdateMessage,
  SetOHLCVDataPayload,
} from '../messages/contract';

type FirstDataCallback = () => void;

let firstDataCallback: FirstDataCallback | null = null;
let firstDataDelivered = false;

/**
 * When active indicators exist, defers the CHART_LAYOUT_SETTLED signal to the
 * legend module so it fires after the first successful legend render — not on
 * the premature 2-rAF timer in emitLayoutSettled.
 */
function claimLegendSettleOwnership(): void {
  // M5: only the legend overlay ever releases the claim (notifyLegendRendered),
  // so never claim when the overlay is disabled.
  if (isLegendOverlayEnabled() && getActiveStudies().size > 0) {
    setLegendOwnsLayoutSettle(true);
  }
}

/**
 * Registers the callback invoked the first time SET_OHLCV_DATA arrives.
 * Bootstrap wires this to widget creation (loads the TV library if needed,
 * then calls createChartWidget).
 */
export function onFirstOhlcvData(cb: FirstDataCallback): void {
  firstDataCallback = cb;
}

export function handleSetOHLCVData(payload: SetOHLCVDataPayload): void {
  if (!payload?.data || payload.data.length === 0) {
    return;
  }

  resolveAllPendingOlderBarsNoData();

  setOhlcvData(payload.data);
  bumpOhlcvGeneration();

  if (payload.rnBackedPagination) {
    setRnBackedPagination(payload.rnBackedPagination);
  }

  const slb = !!payload.slbMode;
  setSlbMode(slb);
  if (slb) {
    setSlbCenteringPending(true);
  }

  if (payload.pagination) {
    setOhlcvPagination({
      nextCursor: payload.pagination.nextCursor ?? null,
      hasMore: !!payload.pagination.hasMore,
      assetId: payload.pagination.assetId ?? null,
      vsCurrency: payload.pagination.vsCurrency ?? null,
    });
  } else {
    clearOhlcvPagination();
  }

  setVisibleFromMs(payload.visibleFromMs ?? null);
  setVisibleToMs(payload.visibleToMs ?? null);

  const newResolution = detectResolution(payload.data);
  const previousResolution = getCurrentResolution();
  setCurrentResolution(newResolution);

  const widget = getWidget();
  if (widget && isChartReady()) {
    try {
      const chart = widget.activeChart();
      if (previousResolution === newResolution) {
        // Same resolution — TV won't re-fetch via getBars, so we must
        // resetData to force it to pick up the new bars from the datafeed.
        resetDatafeedCacheBeforeHotReload(widget);
        chart.resetData();
        resetMainPriceScaleAutoScale(chart);
        notifyDataLifecycle('ohlcvReset');
        applyVisibleRange(chart);
        emitLayoutSettled();
      } else {
        // Different resolution — let setResolution handle the transition
        // naturally. TV calls getBars internally, the datafeed returns the
        // new bars (already stored via setOhlcvData above), and TV renders
        // them smoothly without a blank frame. No resetData needed. Reset the
        // cache first so a quick switch back re-reads the series just posted
        // instead of TradingView's cached copy.
        claimLegendSettleOwnership();
        resetDatafeedCacheBeforeHotReload(widget);
        const seq = bumpHotReloadSeq();
        chart.setResolution(newResolution, () => {
          if (getHotReloadSeq() !== seq) {
            return;
          }
          resetMainPriceScaleAutoScale(chart);
          applyVisibleRange(chart, { dataAlreadyLoaded: true });
          emitLayoutSettled();
        });
      }
    } catch (error) {
      reportErrorToRN(error);
    }
    return;
  }

  if (!widget && firstDataCallback && !firstDataDelivered) {
    firstDataDelivered = true;
    try {
      firstDataCallback();
    } catch (error) {
      firstDataDelivered = false;
      reportErrorToRN(error);
    }
  }
}

export function handleRealtimeUpdate(
  payload: RealtimeUpdateMessage['payload'],
): void {
  if (!payload?.bar) return;

  const bar = payload.bar;
  appendOrReplaceLastBar(bar);

  forwardRealtimeTick({
    time: bar.time,
    open: bar.open,
    high: bar.high,
    low: bar.low,
    close: bar.close,
    volume: bar.volume,
  });
  // M2: study values change with every tick — refresh the legend (throttled,
  // skipped while the user is scrubbing).
  requestLegendRealtimeRefresh();
  notifyDataLifecycle('realtimeBar');
}

function applyVisibleRange(
  chart: TVActiveChart,
  options?: { dataAlreadyLoaded?: boolean },
): void {
  // Strategy C (SLB): center the viewport on the trade window using both
  // visibleFromMs and visibleToMs. Handled by the socialLeaderboard overlay
  // which subscribes to onDataLoaded and frames the exact trade window.
  if (getSlbMode()) {
    slbCenterViewport(chart, { immediate: options?.dataAlreadyLoaded });
    return;
  }

  const fromMs = getVisibleFromMs();
  if (fromMs == null) {
    try {
      chart.getTimeScale().setRightOffset(2);
    } catch (error) {
      reportErrorToRN(error);
    }
    return;
  }

  // Strategy A / B: anchor the visible range from `visibleFromMs` to the
  // last bar + 2-bar padding. This one-sided framing works because Token
  // Details and Perps always want the right edge near the latest candle.
  const capturedGeneration = getOhlcvGeneration();
  const frameVisibleRange = (): void => {
    if (capturedGeneration !== getOhlcvGeneration()) {
      return;
    }
    const data = getOhlcvData();
    const lastBar = data.at(-1);
    const toSec = lastBar
      ? Math.ceil(lastBar.time / 1000)
      : Math.ceil(Date.now() / 1000);
    const barPadSec = getApproxBarDurationSec(data) * 2;
    try {
      chart.setVisibleRange(
        { from: Math.floor(fromMs / 1000), to: toSec + barPadSec },
        { percentRightMargin: 0 },
      );
    } catch (error) {
      reportErrorToRN(error);
    }
  };
  // setResolution's callback runs after the new resolution's bars loaded, so a
  // fresh onDataLoaded subscription there may never fire.
  if (options?.dataAlreadyLoaded) {
    frameVisibleRange();
    return;
  }
  const subscription = chart.onDataLoaded();
  const onLoaded = (): void => {
    subscription.unsubscribe(null, onLoaded);
    frameVisibleRange();
  };
  subscription.subscribe(null, onLoaded);
}

function emitLayoutSettled(): void {
  if (doesLegendOwnLayoutSettle()) {
    return;
  }
  const send = (): void => {
    if (getWidget() && isChartReady()) {
      postToRN('CHART_LAYOUT_SETTLED', buildLayoutSettledPayload());
    }
  };
  try {
    requestAnimationFrame(() => {
      requestAnimationFrame(send);
    });
  } catch {
    setTimeout(send, 48);
  }
}

function resetMainPriceScaleAutoScale(chart: TVActiveChart): void {
  try {
    if (typeof chart.getPanes !== 'function') return;
    const panes = chart.getPanes?.();
    const mainPane = panes?.[0];
    if (!mainPane || typeof mainPane.getMainSourcePriceScale !== 'function') {
      return;
    }
    const priceScale = mainPane.getMainSourcePriceScale();
    if (typeof priceScale?.setAutoScale === 'function') {
      priceScale.setAutoScale(true);
    }
  } catch {
    // Best-effort; failures are non-critical
  }
}

function resetDatafeedCacheBeforeHotReload(
  widget: TVChartingLibraryWidget,
): void {
  try {
    if (typeof widget.resetCache === 'function') {
      widget.resetCache();
    }
  } catch {
    // Best-effort; failures are non-critical
  }
}

/** Test-only: clear the first-data trigger and the delivery flag. */
export function __resetOhlcvIngestionForTests(): void {
  firstDataCallback = null;
  firstDataDelivered = false;
}
