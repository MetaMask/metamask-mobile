import type { Endpoint, SocialRequest } from './request';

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

export interface OgImageEndpoints {
  createSocialOgImage: Endpoint<string, [SocialOgImageRequest]>;
}

export const ogImageEndpoints = (request: SocialRequest): OgImageEndpoints => ({
  async createSocialOgImage(body, options) {
    const result = await request<SocialOgImageResponse>(
      'createSocialOgImage',
      '/api/v1/og-images',
      { ...options, method: 'POST', body },
    );
    const imageUrl = result?.imageUrl;
    try {
      if (
        typeof imageUrl === 'string' &&
        new URL(imageUrl).protocol === 'https:'
      ) {
        return imageUrl;
      }
    } catch {
      // A URL parser exception can include the private input.
    }
    throw new TypeError('Expected an HTTPS Social share image URL');
  },
});
