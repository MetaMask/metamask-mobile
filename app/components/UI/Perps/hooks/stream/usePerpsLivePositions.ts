import { useEffect, useMemo, useState, useRef } from 'react';
import { useSelector } from 'react-redux';
import { usePerpsStream } from '../../providers/PerpsStreamManager';
import { DevLogger } from '../../../../../core/SDKConnect/utils/DevLogger';
import {
  recomputePositionAtPrice,
  type PerpsProviderType,
  type Position,
  type PriceUpdate,
} from '@metamask/perps-controller';
import { hasPreloadedData, getPreloadedData } from './hasCachedPerpsData';
import { selectPerpsSelectedAccountAddress } from '../../selectors/selectedAccountAddress';
import { buildVenueSymbolKey } from '../../providers/venueKeys';

// Stable empty array reference to prevent re-renders
const EMPTY_POSITIONS: Position[] = [];

export interface UsePerpsLivePositionsOptions {
  /** Whether to subscribe to position updates (default: true) */
  enabled?: boolean;
  /** Throttle delay in milliseconds (default: 0 - no throttling for instant updates) */
  throttleMs?: number;
  /** Whether to revalue positions at live prices and expose them as `prices` (default: false) */
  useLivePnl?: boolean;
}

export interface UsePerpsLivePositionsReturn {
  /** Current positions; with `useLivePnl`, PnL, RoE and value follow the live price */
  positions: Position[];
  /** Whether we're waiting for the first real WebSocket data (not cached) */
  isInitialLoading: boolean;
  /** Deliveries accepted by this selected-account subscription. */
  deliveryRevision?: number;
  /**
   * Latest price updates keyed by `buildVenueSymbolKey(symbol, providerId)`
   * (only populated with `useLivePnl`).
   */
  prices?: Record<string, PriceUpdate>;
}

interface VenueSymbols {
  providerId?: PerpsProviderType;
  symbols: string[];
}

/**
 * Hook for real-time position updates via WebSocket subscription.
 * With `useLivePnl`, each position is revalued at its own venue's live mark
 * (Core `recomputePositionAtPrice`), so `unrealizedPnl`, `returnOnEquity` and
 * `positionValue` follow the price between controller pushes. Prices are
 * keyed by venue and symbol, so two venues holding the same symbol never
 * share a mark.
 *
 * @param options - Configuration options for the hook
 * @param options.throttleMs - Throttle delay in milliseconds (default: 0)
 * @param options.useLivePnl - Whether to subscribe to price updates for live PnL calculations (default: false)
 * @returns Object containing positions array with optional live PnL and loading state
 */
export function usePerpsLivePositions(
  options: UsePerpsLivePositionsOptions = {},
): UsePerpsLivePositionsReturn {
  const { enabled = true, throttleMs = 0, useLivePnl = false } = options; // No live PnL by default to avoid unnecessary re-renders
  const stream = usePerpsStream();
  const selectedAddress = useSelector(selectPerpsSelectedAccountAddress);
  const initialChannelPositions = stream.positions.getSnapshot();
  const [isInitialLoading, setIsInitialLoading] = useState(() => {
    if (
      initialChannelPositions !== null &&
      initialChannelPositions !== undefined
    ) {
      return false;
    }
    const hasCached = hasPreloadedData('cachedPositions');
    return !hasCached;
  });
  const hasReceivedFirstUpdate = useRef(false);
  const [deliveryRevision, setDeliveryRevision] = useState(0);
  const acceptedDeliveryRef = useRef(false);

  // Store raw positions and price data in state
  const [rawPositions, setRawPositions] = useState<Position[]>(() => {
    const cached =
      initialChannelPositions ??
      getPreloadedData<Position[]>('cachedPositions') ??
      EMPTY_POSITIONS;
    return cached;
  });
  const [rawPositionsAddress, setRawPositionsAddress] =
    useState(selectedAddress);
  const [priceData, setPriceData] = useState<Record<string, PriceUpdate>>({});

  // Positions for another account never show.
  const accountPositions =
    rawPositionsAddress !== selectedAddress || rawPositions.length === 0
      ? EMPTY_POSITIONS
      : rawPositions;

  const positions = useMemo(() => {
    if (!useLivePnl || Object.keys(priceData).length === 0) {
      return accountPositions;
    }
    return accountPositions.map((position) => {
      const price =
        priceData[buildVenueSymbolKey(position.symbol, position.providerId)];
      // Venues value positions at the mark. Use the mid only until the first
      // mark arrives.
      const livePrice = price?.markPrice ?? price?.price;
      return livePrice
        ? recomputePositionAtPrice(position, livePrice)
        : position;
    });
  }, [accountPositions, priceData, useLivePnl]);

  // Subscribe to position updates
  useEffect(() => {
    if (!enabled) {
      return undefined;
    }
    const unsubscribe = stream.positions.subscribe({
      callback: (newPositions) => {
        acceptedDeliveryRef.current = false;
        if (newPositions === null) {
          // Cleared on account switch — show skeleton until first update for new account
          hasReceivedFirstUpdate.current = false;
          setIsInitialLoading(true);
          setRawPositions(EMPTY_POSITIONS);
          setRawPositionsAddress(selectedAddress);
          return;
        }

        if (!hasReceivedFirstUpdate.current) {
          DevLogger.log(
            'usePerpsLivePositions: Received first WebSocket update',
            { positionsCount: newPositions?.length ?? 0 },
          );
          hasReceivedFirstUpdate.current = true;
          setIsInitialLoading(false);
        }

        setRawPositions(newPositions);
        setRawPositionsAddress(selectedAddress);
        acceptedDeliveryRef.current = true;
      },
      onDelivery: (source) => {
        if (source === 'fresh' && acceptedDeliveryRef.current) {
          setDeliveryRevision((revision) => revision + 1);
        }
        acceptedDeliveryRef.current = false;
      },
      throttleMs,
    });

    return () => {
      unsubscribe();
    };
  }, [enabled, selectedAddress, stream, throttleMs]);

  // Group the position symbols by venue so each price subscription is pinned
  // to the venue that holds the position. Sorted + keyed so the subscription
  // effect only re-runs when the venue/symbol set changes, not on every
  // positions tick (which creates a new array).
  const venueSymbols = useMemo<VenueSymbols[]>(() => {
    const byVenue = new Map<PerpsProviderType | undefined, Set<string>>();
    rawPositions.forEach(({ providerId, symbol }) => {
      const symbols = byVenue.get(providerId) ?? new Set<string>();
      symbols.add(symbol);
      byVenue.set(providerId, symbols);
    });
    return Array.from(byVenue, ([providerId, symbols]) => ({
      providerId,
      symbols: Array.from(symbols).sort((a, b) => a.localeCompare(b)),
    })).sort((a, b) => (a.providerId ?? '').localeCompare(b.providerId ?? ''));
  }, [rawPositions]);
  const venueSymbolsKey = useMemo(
    () =>
      venueSymbols
        .map(
          ({ providerId, symbols }) =>
            `${providerId ?? ''}:${symbols.join(',')}`,
        )
        .join('|'),
    [venueSymbols],
  );

  // Subscribe to price updates for real-time PnL recalculation (only if useLivePnl is true)
  useEffect(() => {
    if (!useLivePnl) {
      // A paused listener can miss cache clears. Don't reuse its prices once
      // the next subscription begins.
      setPriceData((previous) =>
        Object.keys(previous).length === 0 ? previous : {},
      );
      return undefined;
    }
    if (venueSymbols.length === 0) {
      return undefined;
    }

    const unsubscribes = venueSymbols.map(({ providerId, symbols }) => {
      const venueKeys = symbols.map((symbol) =>
        buildVenueSymbolKey(symbol, providerId),
      );
      return stream.prices.subscribeToSymbols({
        symbols,
        providerId,
        callback: (newPriceData) => {
          if (!newPriceData) {
            return;
          }
          // An empty payload signals a cache clear emitted by PriceStreamChannel
          // on reconnect, provider change, or account switch. Drop this venue's
          // prices so stale marks are not used for PnL until fresh ticks arrive.
          if (Object.keys(newPriceData).length === 0) {
            setPriceData((prev) => {
              if (!venueKeys.some((key) => key in prev)) return prev;
              const next = { ...prev };
              venueKeys.forEach((key) => delete next[key]);
              return next;
            });
            return;
          }
          // Merge incoming price batches into existing state instead of replacing.
          // Live WebSocket ticks deliver only the symbols that changed, so replacing
          // would wipe other positions' prices when a partial batch arrives.
          setPriceData((prev) => {
            const next = { ...prev };
            Object.entries(newPriceData).forEach(([symbol, update]) => {
              next[buildVenueSymbolKey(symbol, providerId)] = update;
            });
            return next;
          });
        },
        throttleMs,
      });
    });

    return () => {
      unsubscribes.forEach((unsubscribe) => unsubscribe());
    };
    // venueSymbolsKey captures content changes via memoization, so venueSymbols
    // is intentionally omitted to avoid re-subscribing when the array reference
    // changes but its contents are the same.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stream, venueSymbolsKey, throttleMs, useLivePnl]);

  return {
    positions,
    isInitialLoading:
      rawPositionsAddress !== selectedAddress || isInitialLoading,
    deliveryRevision,
    prices: priceData,
  };
}
