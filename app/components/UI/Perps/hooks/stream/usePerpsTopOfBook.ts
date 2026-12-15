import { useEffect, useState } from 'react';
import { usePerpsStream } from '../../providers/PerpsStreamManager';
import type { PerpsProviderType } from '@metamask/perps-controller';

/**
 * Top of book data (best bid/ask only)
 */
export interface TopOfBookData {
  bestBid?: string;
  bestAsk?: string;
  spread?: string;
}

export interface UsePerpsTopOfBookOptions {
  /** Symbol to subscribe to top of book data */
  symbol: string;
  /**
   * Venue the top of book must come from (TAT-4407). Without one the stream
   * follows the active/default venue.
   */
  providerId?: PerpsProviderType;
  /**
   * Deliver at most one update per interval (trailing). Screens that only
   * classify maker/taker or warn on far prices do not need every tick.
   */
  throttleMs?: number;
}

/**
 * Hook for top of book subscriptions (best bid/ask prices only)
 *
 * **Important**: Only use this hook when you need top of book data for fee calculations
 * (maker/taker determination). Most views should use `usePerpsLivePrices` instead.
 *
 * Top of book data is used to determine if a limit order will be maker or taker:
 * - Limit buy BELOW bestAsk = maker (provides liquidity, 0.015% fee)
 * - Limit buy AT/ABOVE bestAsk = taker (removes liquidity, 0.045% fee)
 *
 * Currently needed by:
 * - PerpsOrderView (for fee calculations when placing orders)
 * - PerpsClosePositionView (for fee calculations when closing positions)
 *
 * @param options - Configuration options for the hook
 * @returns Top of book data for the specified symbol with real-time updates
 *
 * @example
 * ```typescript
 * // In OrderView - need both prices and top of book
 * const prices = usePerpsLivePrices({ symbols: ['BTC'] });
 * const topOfBook = usePerpsTopOfBook({ symbol: 'BTC' });
 *
 * const currentPrice = prices['BTC'];
 *
 * // Use top of book for maker/taker determination
 * const isMaker = topOfBook?.bestAsk && limitPrice < Number(topOfBook.bestAsk);
 * ```
 */
export function usePerpsTopOfBook(
  options: UsePerpsTopOfBookOptions,
): TopOfBookData | undefined {
  const { symbol, providerId, throttleMs } = options;
  const stream = usePerpsStream();
  const [topOfBook, setTopOfBook] = useState<TopOfBookData | undefined>(
    undefined,
  );

  useEffect(() => {
    // Drop the previous market's quote so fees never price off another
    // symbol or venue while the new subscription warms up.
    setTopOfBook(undefined);
    if (!symbol) return;

    const unsubscribe = stream.topOfBook.subscribeToSymbol({
      symbol,
      providerId,
      callback: (newTopOfBook) => {
        setTopOfBook((previous) =>
          previous?.bestBid === newTopOfBook?.bestBid &&
          previous?.bestAsk === newTopOfBook?.bestAsk &&
          previous?.spread === newTopOfBook?.spread &&
          previous !== undefined &&
          newTopOfBook !== undefined
            ? previous
            : newTopOfBook,
        );
      },
      throttleMs,
    });

    return () => {
      unsubscribe();
    };
  }, [stream, symbol, providerId, throttleMs]);

  return topOfBook;
}
