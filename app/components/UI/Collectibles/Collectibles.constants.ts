import { brandColor } from '@metamask/design-tokens';

export const rarityColors = {
  common: brandColor.grey400,
  uncommon: brandColor.purple300,
  rare: brandColor.orange300,
  epic: brandColor.lime100,
};

export const trendingPackOpensThreshold = 20_000;

export const gaugeRatioThresholds = [1, 1.5] as const;

export const collectorCryptUrl = 'https://collectorcrypt.com/';
