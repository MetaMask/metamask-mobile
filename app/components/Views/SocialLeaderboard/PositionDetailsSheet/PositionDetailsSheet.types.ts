import type { Position } from '@metamask/social-controllers';
import type { SocialV1FeedAuthor } from '../../../UI/SocialFeed/types';
import type { SocialEventSource } from '../analytics';
import type { QuickBuySheetSource } from '../../../UI/QuickBuy/analytics';

export interface PositionDetailsSheetParams {
  /** Used to fetch the position when the snapshot may be stale or missing. */
  positionId: string;
  /** Snapshot from the tapped card. Renders immediately. */
  position?: Position;
  author: SocialV1FeedAuthor;
  /** Authoritative open/closed flag from the caller, when it has one. */
  isClosed?: boolean;
  /**
   * True when the caller's feed was streaming revisions for the snapshot.
   * Anything else makes the sheet fetch the position on open.
   */
  isSnapshotLive?: boolean;
  /**
   * Quick Buy `source` and Perps order source for a sheet opened from a feed
   * tab. Profile and follow events keep their existing source.
   */
  orderSource?: 'social_trending' | 'social_following' | 'social_live_trades';
  /**
   * Quick Buy `source` for a sheet opened outside the feed tabs (e.g. the
   * token details chart markers). Takes precedence over `orderSource` for
   * Quick Buy only; profile and Perps navigation are unchanged.
   */
  quickBuySource?: QuickBuySheetSource;
  /** Surface that opened the sheet: a feed tab, a profile, or token details. */
  analyticsSource?: SocialEventSource;
  /** Shows the share button and attributes shares to this source. */
  shareSource?: SocialEventSource;
  /**
   * Shows a back button in the header, for a sheet stacked on another sheet
   * (e.g. the chart's social markers sheet). Back dismisses this sheet, which
   * pops its route and reveals the sheet underneath.
   */
  showBackButton?: boolean;
}
