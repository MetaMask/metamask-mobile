export type SocialOgImageTheme = 'mono' | 'blue' | 'purple' | 'orange';

interface SocialOgCard {
  handle: string;
  avatarUrl?: string;
  promoCode?: string;
  theme?: SocialOgImageTheme;
}

export interface SocialOgTradeCard extends SocialOgCard {
  market: string;
  marketIconUrl?: string;
  side: 'Long' | 'Short';
  leverage?: number;
  status: 'open' | 'closed';
  /** Epoch milliseconds. */
  closedAt?: number;
  pnlUsd: number;
  pnlPct: number;
  entryPrice: number;
  exitPrice?: number;
  markPrice?: number;
  /** 2–200 prices, oldest first. */
  series: number[];
  entryIndex?: number;
  exitIndex?: number;
  showDollar: boolean;
}

export interface SocialOgProfileCard extends SocialOgCard {
  address?: string;
  subtitle?: string;
  pnl30dUsd?: number | null;
  winRatePct: number;
  tradeCount: number;
  bestTradeUsd: number;
  followers: number;
}

export type SocialOgImageRequest =
  | {
      kind: 'trade';
      trade: SocialOgTradeCard;
      traderId?: string;
      positionId?: string;
      colorVariant?: 1 | 2;
    }
  | {
      kind: 'profile';
      profile: SocialOgProfileCard;
      traderId?: string;
      colorVariant?: 1 | 2;
    }
  | { kind: 'generic'; theme?: SocialOgImageTheme; colorVariant?: 1 | 2 | 3 };

export interface SocialOgImageResponse {
  id: string;
  imageUrl: string;
  width: number;
  height: number;
}
