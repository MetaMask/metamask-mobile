import React from 'react';
import {
  PERPS_MARKET_DETAIL_SECTION,
  usePerpsMarketDetailSession,
} from '../../hooks/usePerpsMarketDetailSession';
import { usePerpsMarketDetailLiveMeasurement } from '../../hooks/usePerpsMarketDetailLiveMeasurement';
import { usePerpsLiveAccount } from '../../hooks/stream';
import { usePerpsMarketPriceDelivery } from './PerpsMarketChartPrice';

type DetailSessionOptions = Parameters<typeof usePerpsMarketDetailSession>[0];

interface Props extends Omit<DetailSessionOptions, 'deliveryRevisions'> {
  deliveryRevisions: Omit<DetailSessionOptions['deliveryRevisions'], 'price'>;
  totalBalance?: string;
}

interface ProProps extends Omit<Props, 'deliveryRevisions' | 'totalBalance'> {
  deliveryRevisions: Omit<Props['deliveryRevisions'], 'account'>;
  isMarketContextReady: boolean;
  isUserContextReady: boolean;
}

/** Keeps delivery counters and trace updates out of the screen render path. */
export const PerpsMarketDetailMeasurement = ({
  totalBalance,
  ...options
}: Props) => {
  const { hasPrice, revision } = usePerpsMarketPriceDelivery();
  const priceState = hasPrice ? 'content' : 'loading';
  const sections = {
    ...options.sections,
    [PERPS_MARKET_DETAIL_SECTION.PRICE]: priceState,
  } as const;
  const detailSession = usePerpsMarketDetailSession({
    ...options,
    sections,
    deliveryRevisions: { ...options.deliveryRevisions, price: revision },
  });
  usePerpsMarketDetailLiveMeasurement({
    detailMode: options.mode,
    detailSession,
    marketSectionState: sections.market ?? 'loading',
    priceSectionState: sections.price,
    statsSectionState: sections.stats ?? 'loading',
    accountSectionState: sections.account ?? 'loading',
    totalBalance,
  });
  return null;
};

export const PerpsProMarketDetailMeasurement = ({
  isMarketContextReady,
  isUserContextReady,
  ...options
}: ProProps) => {
  const {
    account,
    isInitialLoading,
    deliveryRevision = 0,
  } = usePerpsLiveAccount();
  const hasReadyContext = isMarketContextReady && isUserContextReady;
  let accountState: 'loading' | 'content' | 'empty' = 'loading';
  if (hasReadyContext && !isInitialLoading) {
    accountState = account ? 'content' : 'empty';
  }
  return (
    <PerpsMarketDetailMeasurement
      {...options}
      sections={{ ...options.sections, account: accountState }}
      deliveryRevisions={{
        ...options.deliveryRevisions,
        account: deliveryRevision,
      }}
      totalBalance={account?.totalBalance}
    />
  );
};
