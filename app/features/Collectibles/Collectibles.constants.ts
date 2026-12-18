import { brandColor, lightTheme } from '@metamask/design-tokens';
import { Theme } from '@metamask/design-system-twrnc-preset';
import type { PackCatalogueRequest } from './services/clients/CollectiblesApi.types';

export const rarityColors = {
  common: brandColor.grey400,
  uncommon: brandColor.purple300,
  rare: brandColor.orange300,
  epic: brandColor.lime100,
};

export const rarityRank = { epic: 0, rare: 1, uncommon: 2, common: 3 };

export const rarities = (
  Object.keys(rarityRank) as (keyof typeof rarityRank)[]
).sort((a, b) => rarityRank[a] - rarityRank[b]);

export const flameColors = {
  [Theme.Light]: {
    warm: lightTheme.colors.warning.default,
    hot: brandColor.orange500,
    blazing: lightTheme.colors.error.default,
  },
  [Theme.Dark]: {
    warm: brandColor.orange200,
    hot: brandColor.orange300,
    blazing: brandColor.orange500,
  },
};

export const trendingPackOpensThreshold = 20_000;

export const gaugeRatioThresholds = [1, 1.1, 1.5] as const;

export const homeCarouselPacksLimit = 10;

export const featuredPackTypesRequest = {
  sort: 'featured',
  window: '7d',
} satisfies PackCatalogueRequest;

export const hottestPackTypesRequest = {
  sort: 'openedCount',
  order: 'desc',
  window: '7d',
} satisfies PackCatalogueRequest;

export const epicHuntPackTypesRequest = {
  sort: 'epicRatio',
  order: 'desc',
  window: '7d',
} satisfies PackCatalogueRequest;

export const slabAspectRatio = 3 / 5;

export const collectorCryptUrl = 'https://collectorcrypt.com/';

export const receivedAmountMarker = '\u0000';

export const minuteMs = 60 * 1000;

export const hourMs = 60 * minuteMs;

export const buybackWindowMs = 72 * hourMs;
