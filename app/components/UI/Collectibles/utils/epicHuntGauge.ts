export const enum EpicHuntGaugeTier {
  BelowAverage = 'BelowAverage',
  AtAverage = 'AtAverage',
  AboveAverage = 'AboveAverage',
  WellOverdue = 'WellOverdue',
}

export interface EpicHuntGaugeStyle {
  flameCount: 0 | 1 | 2 | 3;
  tier: EpicHuntGaugeTier;
}

export function getEpicHuntGaugeStyle(ratio: number): EpicHuntGaugeStyle {
  if (ratio < 1) {
    return { flameCount: 0, tier: EpicHuntGaugeTier.BelowAverage };
  }
  if (ratio < 1.1) {
    return { flameCount: 1, tier: EpicHuntGaugeTier.AtAverage };
  }
  if (ratio < 1.5) {
    return { flameCount: 2, tier: EpicHuntGaugeTier.AboveAverage };
  }
  return { flameCount: 3, tier: EpicHuntGaugeTier.WellOverdue };
}
