import React, {
  createContext,
  useContext,
  useLayoutEffect,
  useMemo,
  type ReactNode,
} from 'react';
import {
  usePerpsSyncedChartPrice,
  type UsePerpsSyncedChartPriceParams,
} from '../../hooks/usePerpsSyncedChartPrice';

type ChartPrice = Pick<
  ReturnType<typeof usePerpsSyncedChartPrice>,
  'syncedChartCurrentPrice' | 'setAdvancedChartCurrentPrice'
>;

type PerpsMarketChartPriceProviderProps = Omit<
  UsePerpsSyncedChartPriceParams,
  'fallbackPrice' | 'useLiveFallback'
> & {
  children: ReactNode;
  onHistoryLoadingChange?: (isLoading: boolean) => void;
};

const ChartPriceContext = createContext<ChartPrice | null>(null);
const PriceDeliveryContext = createContext({ hasPrice: false, revision: 0 });

/** Keeps live display prices local to the header and chart. */
export function PerpsMarketChartPriceProvider({
  children,
  onHistoryLoadingChange,
  ...options
}: PerpsMarketChartPriceProviderProps) {
  const {
    syncedChartCurrentPrice,
    setAdvancedChartCurrentPrice,
    isLoading,
    priceDeliveryRevision,
  } = usePerpsSyncedChartPrice({ ...options, useLiveFallback: true });
  const hasPrice = syncedChartCurrentPrice > 0;

  useLayoutEffect(() => {
    onHistoryLoadingChange?.(isLoading);
  }, [isLoading, onHistoryLoadingChange]);

  const chartPrice = useMemo(
    () => ({ syncedChartCurrentPrice, setAdvancedChartCurrentPrice }),
    [syncedChartCurrentPrice, setAdvancedChartCurrentPrice],
  );
  const priceDelivery = useMemo(
    () => ({ hasPrice, revision: priceDeliveryRevision }),
    [hasPrice, priceDeliveryRevision],
  );

  return (
    <ChartPriceContext.Provider value={chartPrice}>
      <PriceDeliveryContext.Provider value={priceDelivery}>
        {children}
      </PriceDeliveryContext.Provider>
    </ChartPriceContext.Provider>
  );
}

export function usePerpsMarketPriceDelivery() {
  return useContext(PriceDeliveryContext);
}

export function usePerpsMarketChartPrice() {
  return useContext(ChartPriceContext);
}
