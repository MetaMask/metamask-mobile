import {
  getCrossMarginRatioTone,
  type CrossMarginRatioTone,
  type PerpsProviderType,
} from '@metamask/perps-controller';
import { isPerpsVenueId } from '../constants/venueIds';
import type { PerpsVenueBalance } from '../hooks/stream';
import { calculateCrossMarginAccountSummaryFromAccount } from './crossMarginSummary';

/**
 * P&L of an exchange with no funds. The ticket spells it `-`. Missing or
 * partial data uses the `PERPS_CONSTANTS` fallbacks instead.
 */
export const VENUE_UNFUNDED_PNL = '-';

/**
 * An exchange is funded when its own account reports a positive total. Only
 * funded exchanges show their cross margin metrics.
 */
export const isFundedPerpsVenue = (venue: PerpsVenueBalance): boolean =>
  venue.status === 'available' &&
  Number.parseFloat(venue.state.totalBalance) > 0;

/** Venues the sheet knows how to name, default exchange first. */
export const getOrderedPerpsVenues = (
  venues: PerpsVenueBalance[],
  defaultProvider: PerpsProviderType,
): PerpsVenueBalance[] =>
  venues
    .filter((venue): venue is PerpsVenueBalance =>
      isPerpsVenueId(venue.providerId),
    )
    .sort((a, b) => {
      if (a.providerId === defaultProvider) return -1;
      if (b.providerId === defaultProvider) return 1;
      return a.providerId.localeCompare(b.providerId);
    });

export interface PerpsBalanceBreakdown {
  orderedVenues: PerpsVenueBalance[];
  /** Two or more exchanges report: the sheet is the per-exchange breakdown. */
  showVenueBreakdown: boolean;
  /**
   * The header total sums only the exchanges that reported, so it is not the
   * full total. Before the stream connects there is no aggregate metadata, so
   * the venue statuses decide as well.
   */
  isPartialTotal: boolean;
  /** Nothing funded and every exchange has reported: offer the top-up. */
  showAddFundsFooter: boolean;
}

export const getPerpsBalanceBreakdown = ({
  venues,
  defaultProvider,
  isMultiProviderEnabled,
  aggregateStatus,
}: {
  venues: PerpsVenueBalance[];
  defaultProvider: PerpsProviderType;
  isMultiProviderEnabled: boolean;
  /** `aggregate.status` of the combined account, when the stream reports it. */
  aggregateStatus: 'complete' | 'partial' | undefined;
}): PerpsBalanceBreakdown => {
  const orderedVenues = getOrderedPerpsVenues(venues, defaultProvider);
  const showVenueBreakdown = isMultiProviderEnabled && orderedVenues.length > 1;
  const allAvailable = orderedVenues.every(
    (venue) => venue.status === 'available',
  );
  return {
    orderedVenues,
    showVenueBreakdown,
    isPartialTotal:
      showVenueBreakdown && (aggregateStatus === 'partial' || !allAvailable),
    showAddFundsFooter:
      showVenueBreakdown &&
      allAvailable &&
      !orderedVenues.some(isFundedPerpsVenue),
  };
};

export interface PerpsVenueCardFigures {
  /** `undefined` when the exchange reported no P&L; a real zero stays `0`. */
  unrealizedPnl: number | undefined;
  isFunded: boolean;
  accountRatio: number | undefined;
  maintenanceMargin: number | undefined;
  accountLeverage: number | undefined;
  crossMarginUsage: number | undefined;
  accountRatioTone: CrossMarginRatioTone | undefined;
}

/** Figures of an exchange that reported, from its own account state only. */
export const getPerpsVenueCardFigures = (
  venue: Extract<PerpsVenueBalance, { status: 'available' }>,
): PerpsVenueCardFigures => {
  const { state } = venue;
  const summary = calculateCrossMarginAccountSummaryFromAccount(state);
  const parsedPnl = Number.parseFloat(state.unrealizedPnl);
  return {
    unrealizedPnl: Number.isFinite(parsedPnl) ? parsedPnl : undefined,
    isFunded: isFundedPerpsVenue(venue),
    accountRatio: summary.accountRatio,
    maintenanceMargin: summary.maintenanceMargin,
    accountLeverage: summary.accountLeverage,
    crossMarginUsage: summary.crossMarginUsage,
    accountRatioTone: getCrossMarginRatioTone(summary.accountRatio),
  };
};
