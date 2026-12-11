import type { PredictPortfolioTab } from '../../../navigation/types';
import type { PredictOrderRecoveryItem } from '../../../services/PredictOrderService';
import type {
  PredictActivityPage,
  PredictPortfolioSummary,
  PredictPositionsPage,
} from '../../../types';
import { dedupeLatestPositions } from '../../../utils/positions';

/** `portfolio_tab` keeps the legacy names: the Activity tab is `history`. */
export type PortfolioAnalyticsTab = 'positions' | 'history';

export const toPortfolioAnalyticsTab = (
  tab: PredictPortfolioTab,
): PortfolioAnalyticsTab => (tab === 'activity' ? 'history' : 'positions');

/** A tap in Portfolio. Views are separate events; this is only intent. */
export type PortfolioInteraction =
  | {
      interaction_type: 'position_clicked' | 'activity_item_clicked';
      event_id: string;
      /** The row's index in the loaded list, starting at 0. */
      item_position: number;
    }
  | {
      interaction_type:
        | 'activity_more_loaded'
        | 'recovery_refresh_clicked'
        | 'browse_markets_clicked';
    };

const toUsd = (amount: string | undefined): number | undefined => {
  if (amount === undefined) {
    return undefined;
  }
  const value = Number(amount);
  return Number.isFinite(value) ? value : undefined;
};

export interface PositionViewedInput {
  tab: PredictPortfolioTab;
  summary?: PredictPortfolioSummary;
  positionsPages?: readonly PredictPositionsPage[];
  /** What the pending panel shows; it is hidden when this is empty. */
  recovery: readonly PredictOrderRecoveryItem[];
}

/**
 * `Predict Position Viewed` for one Portfolio opening or tab change. Summary
 * values come from the backend summary as shown; they are left out while it
 * is missing rather than sent as zero.
 */
export const buildPositionViewedProperties = ({
  tab,
  summary,
  positionsPages,
  recovery,
}: PositionViewedInput) => ({
  portfolio_tab: toPortfolioAnalyticsTab(tab),
  portfolio_value_usd: toUsd(summary?.totalValue),
  positions_value_usd: toUsd(summary?.positionsValue),
  unrealized_pnl_usd: toUsd(summary?.unrealizedPnl),
  is_summary_complete: summary?.complete,
  positions_loaded_count:
    tab === 'positions' && positionsPages
      ? dedupeLatestPositions(positionsPages).length
      : undefined,
  recovery_items_count: recovery.length,
  has_manual_review_items: recovery.some(
    (item) => item.status === 'needs_manual_review',
  ),
});

/**
 * `Predict Activity Viewed` for the Portfolio Activity list.
 * `has_settlements_error` is true whenever Settlements could not be loaded:
 * the read failed, or a page came back with Trades only.
 */
export const buildActivityListViewedProperties = (
  activityPages: readonly PredictActivityPage[] | undefined,
  isReadFailed: boolean,
) => ({
  surface: 'portfolio_list' as const,
  has_settlements_error:
    isReadFailed ||
    Boolean(activityPages?.some((page) => page.settlementsDegradedReason)),
});
