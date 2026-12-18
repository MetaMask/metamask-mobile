import React, { useEffect, useRef } from 'react';
import { MetaMetricsEvents } from '../../../../../../../core/Analytics';
import type { ActivityListItem } from '../../../../../../../util/activity-adapters';
import { usePredictAnalytics } from '../../../../analytics';
import { PredictFundsDetails } from '../../legacy/details/PredictFundsDetails';
import { PredictSettlementDetails } from '../../legacy/details/PredictSettlementDetails';
import { NextTradeDetails } from './NextTradeDetails';

/**
 * `Predict Activity Viewed` for a canonical Trade or Settlement, read from the
 * item itself. `hash` holds the canonical Activity id (see
 * `mapActivityEntry`), never a transaction hash. Deposits and Withdraws are
 * wallet transactions, not Predict Activity, so they send nothing.
 */
const getActivityDetailViewedProperties = (item: ActivityListItem) => {
  switch (item.type) {
    case 'predictionPlaced':
    case 'predictionCashedOut':
      return {
        surface: 'wallet_activity_detail',
        activity_type: 'trade',
        order_action: item.type === 'predictionPlaced' ? 'buy' : 'sell',
        activity_id: item.hash,
      };
    case 'predictionSettled':
      return {
        surface: 'wallet_activity_detail',
        activity_type: 'settlement',
        market_result: item.data.result,
        activity_id: item.hash,
      };
    default:
      return undefined;
  }
};

/**
 * The next branch's details template for `prediction*` kinds. Trades render
 * in the Polymarket layout, Settlements through the shared Settlement
 * template, which needs no lookup. Deposits and Withdraws are wallet
 * transactions, not Predict Activity, so they render as on every lane.
 */
export function NextActivityDetails({
  item,
}: Readonly<{ item: ActivityListItem }>) {
  const { trackEvent } = usePredictAnalytics();
  const viewedIdRef = useRef<string | undefined>(undefined);

  // Once per item shown, not on every re-render of the same item.
  useEffect(() => {
    const properties = getActivityDetailViewedProperties(item);
    if (!properties || viewedIdRef.current === properties.activity_id) {
      return;
    }
    viewedIdRef.current = properties.activity_id;
    trackEvent(MetaMetricsEvents.PREDICT_ACTIVITY_VIEWED, properties);
  }, [item, trackEvent]);

  switch (item.type) {
    case 'predictionPlaced':
    case 'predictionCashedOut':
      return <NextTradeDetails item={item} />;
    case 'predictionSettled':
      return <PredictSettlementDetails item={item} />;
    case 'predictionsAddFunds':
    case 'predictionsWithdrawFunds':
      return <PredictFundsDetails item={item} />;
    default:
      return null;
  }
}
