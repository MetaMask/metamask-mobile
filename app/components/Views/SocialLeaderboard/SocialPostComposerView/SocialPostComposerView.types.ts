import type { Position, TradeInFlight } from '@metamask/social-controllers';
import type { SocialV1PerpDirection } from '../../../UI/SocialFeed/types';
import type {
  SocialComposerEntry,
  SocialEventSource,
  SocialPostTrigger,
} from '../analytics/socialEvents';

/**
 * Card shown while a just-submitted swap is still being indexed.
 */
export interface SocialPostTradePreview {
  tokenSymbol: string;
  tokenAddress: string;
  chain: string;
  tokenImageUrl?: string | null;
  side: 'buy' | 'sell';
  costLabel?: string;
  entryPriceLabel?: string;
}

/**
 * Card shown while a just-accepted Hyperliquid order is still being indexed.
 * `tokenAddress` is the market id (`BTC`, `xyz:TSLA`), not a contract.
 */
export interface SocialPostPerpsPreview {
  product: 'perps';
  tokenSymbol: string;
  tradeSymbol: string;
  tokenAddress: string;
  direction: SocialV1PerpDirection;
  leverageLabel?: string;
  costLabel?: string;
  entryPriceLabel?: string;
  /** `close` when the order fully closed the position. Absent means an open. */
  action?: 'open' | 'close';
  /** Average fill price of the closing order. Close only. */
  exitPriceLabel?: string;
  /** Realized P&L percent of the closed position. Close only. */
  pnlLabel?: string;
  /** Realized P&L in USD of the closed position. Close only. */
  pnlValueLabel?: string;
  isPnlPositive?: boolean;
}

export type SocialPostComposerPreview =
  | SocialPostTradePreview
  | SocialPostPerpsPreview;

/** Where a pre-attached position was shared from. Kept for later analytics. */
export type SocialPostComposerEntryPoint = 'token_details' | 'perps';

interface SocialPostComposerTradeParams {
  tradeInFlight: TradeInFlight;
  preview: SocialPostComposerPreview;
  /** Surface that started the trade. Omitted when it is unknown. */
  analyticsSource?: SocialEventSource;
  /** Button that opened the composer. Sent as `post_trigger`. */
  postTrigger?: SocialPostTrigger;
  spotComposerEntry?: Extract<
    SocialComposerEntry,
    'post_trade_spot' | 'post_trade_swap'
  >;
  shareId?: string;
  position?: never;
  entryPoint?: never;
  openFeedAfterPost?: never;
  composerEntry?: never;
}

/** A blank composer opened from a post button. */
interface SocialPostComposerBlankParams {
  composerEntry: Extract<
    SocialComposerEntry,
    'social_feed' | 'my_profile' | 'token_details'
  >;
  analyticsSource?: SocialEventSource;
  /** Button that opened the composer. Sent as `post_trigger`. */
  postTrigger?: SocialPostTrigger;
  spotComposerEntry?: never;
  shareId?: never;
  tradeInFlight?: never;
  preview?: never;
  position?: never;
  entryPoint?: never;
  openFeedAfterPost?: never;
}

interface SocialPostComposerPositionParams {
  /** Fast path: position passed by the host screen. No fetch fires. */
  position: Position;
  entryPoint: SocialPostComposerEntryPoint;
  /** Button that opened the composer. Sent as `post_trigger`. */
  postTrigger?: SocialPostTrigger;
  /**
   * On success, replace the composer with Social V1 instead of landing on the
   * viewer's Posts tab. Used by the Perps share screen.
   */
  openFeedAfterPost?: boolean;
  spotComposerEntry?: never;
  shareId?: never;
  tradeInFlight?: never;
  preview?: never;
  composerEntry?: never;
}

/**
 * Route params for the composer.
 * A swap share passes `tradeInFlight`. Token details passes the open
 * `position` so the card is attached immediately. A post button passes only
 * `composerEntry`.
 *
 * The `never` members keep plain property access (`params?.preview`) compiling
 * on either branch, matching `TraderPositionViewParams`.
 */
export type SocialPostComposerViewParams =
  | SocialPostComposerTradeParams
  | SocialPostComposerPositionParams
  | SocialPostComposerBlankParams;

export type SocialPostComposerBlankEntry =
  SocialPostComposerBlankParams['composerEntry'];
