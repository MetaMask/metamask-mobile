import type { Position } from '@metamask/social-controllers';
import type { CaipChainId } from '@metamask/utils';
import type { ReactNode } from 'react';
import type {
  QuickBuyOriginalEntryPoint,
  QuickBuySheetSource,
} from './analytics';
import { chainNameToId } from '../SocialFeed/utils/chainMapping';
import { TokenDetailsSource } from '../TokenDetails/constants/constants';
import type { CopyTradeOrigin } from '../../../util/social/copyTradeIntent';

/** Host-agnostic trade target — maps from social `Position` via adapter. */
export interface QuickBuyTarget {
  tokenAddress: string;
  tokenSymbol: string;
  tokenName: string;
  chain: CaipChainId;
  source?: TokenDetailsSource;
}

export type QuickBuyTradeMode = 'buy' | 'sell';

/** Which amount is shown as the large primary value in the amount section. */
export type QuickBuyAmountDisplayMode = 'fiat' | 'crypto';

export type QuickBuyScreen =
  | 'amount'
  | 'quoteDetails'
  | 'selectQuote'
  | 'payWith'
  | 'selectNetwork'
  | 'priceImpactConfirm';

/** Feature flags for optional flow pieces (enabled per consumer). */
export interface QuickBuyFeatures {
  tradeModes: QuickBuyTradeMode[];
  quoteDetails: boolean;
  selectQuote: boolean;
  payWithSheet: boolean;
  highPriceImpactModal: boolean;
  fiatCryptoToggle: boolean;
  /** Fixed fiat / percentage quick-amount pills below the slider. */
  quickAmountPills?: boolean;
}

/** Stable-token destination candidates for the Sell "Receive with" picker. */
export interface QuickBuyAnalyticsContext {
  traderAddress?: string;
  marketCap?: number;
  source: QuickBuySheetSource;
  /**
   * How the user reached the trade screen before opening Quick Buy. Only set
   * when Quick Buy is hosted on `TraderPositionView`.
   */
  originalEntryPoint?: QuickBuyOriginalEntryPoint;
  traderTradeType?: 'buy' | 'sell';
  /**
   * True when this sheet was opened from a Copy trade action. Independent of
   * `copyTradeOrigin`, which is absent when the post has no comment id.
   */
  isCopyTrade?: boolean;
  /**
   * Latest price of the buy token in the user's display currency, supplied by
   * the host (e.g. the trader position chart feed). Used as the pre-quote
   * exchange-rate source for tokens the user does not hold — for which the
   * cached market-data lookup resolves nothing — so the rate pill renders
   * immediately on open. Display-only; never fed into quote fetching.
   */
  tokenPriceFiat?: number;
}

/** Props for `QuickBuy.Root` — the sheet that hosts the whole flow. */
export interface QuickBuyRootProps {
  isVisible: boolean;
  target: QuickBuyTarget | null;
  onClose: () => void;
  features?: QuickBuyFeatures;
  initialTradeMode?: QuickBuyTradeMode;
  analyticsContext: QuickBuyAnalyticsContext;
  /**
   * When true, a confirmed swap opens the Social post-trade share sheet instead
   * of Quick Buy's pending/complete/failed toasts.
   */
  postTradeShare?: boolean;
  /**
   * Screen that opened this Quick Buy. A failed post-trade share reopens only
   * that screen.
   */
  postTradeShareOwner?: string;
  /** Original copy side when a retry opens on a different side. */
  copyTradeMode?: QuickBuyTradeMode;
  /** Social post being copied; a submitted swap records a copy-trade intent. */
  copyTradeOrigin?: CopyTradeOrigin;
  children?: ReactNode;
}

/**
 * Maps a social leaderboard position into a portable QuickBuy target.
 *
 * Returns `null` when the position's chain name isn't mapped to a CAIP id —
 * `QuickBuy.Root` treats a `null` target as inert.
 */
export function positionToQuickBuyTarget(
  position: Position,
): QuickBuyTarget | null {
  const chain = chainNameToId(position.chain);
  if (!chain) return null;
  return {
    tokenAddress: position.tokenAddress,
    tokenSymbol: position.tokenSymbol,
    tokenName: position.tokenName,
    chain,
  };
}
