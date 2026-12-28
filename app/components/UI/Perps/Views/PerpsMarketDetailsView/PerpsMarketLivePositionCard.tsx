import React, { type ComponentProps } from 'react';
import type { PerpsProviderType } from '@metamask/perps-controller';
import PerpsPositionCard from '../../components/PerpsPositionCard';
import { usePerpsMarketPrice } from '../../hooks/usePerpsMarketPrice';

type Props = Omit<
  ComponentProps<typeof PerpsPositionCard>,
  'currentPrice' | 'onAutoClosePress' | 'onSharePress'
> & {
  providerId?: PerpsProviderType;
  onAutoClosePress: (price: number) => void;
  onSharePress: (price: number) => void;
};

/** Uses venue mark price for position actions independently of the chart close. */
export default function PerpsMarketLivePositionCard({
  providerId,
  onAutoClosePress,
  onSharePress,
  ...props
}: Props) {
  const price = usePerpsMarketPrice({
    symbol: props.position.symbol,
    providerId,
  });
  return (
    <PerpsPositionCard
      {...props}
      currentPrice={price}
      onAutoClosePress={() => onAutoClosePress(price)}
      onSharePress={() => onSharePress(price)}
    />
  );
}
