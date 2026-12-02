import {
  EpicHuntGaugeTier,
  getEpicHuntGaugeStyle,
} from '#app/components/UI/Collectibles/utils/epicHuntGauge';

describe('getEpicHuntGaugeStyle', () => {
  it.each([
    [0, 0, EpicHuntGaugeTier.BelowAverage],
    [0.32, 0, EpicHuntGaugeTier.BelowAverage],
    [0.99, 0, EpicHuntGaugeTier.BelowAverage],
  ])('ratio %d → 0 flames, BelowAverage', (ratio, flameCount, tier) => {
    expect(getEpicHuntGaugeStyle(ratio)).toEqual({ flameCount, tier });
  });

  it.each([
    [1.0, 1, EpicHuntGaugeTier.AtAverage],
    [1.09, 1, EpicHuntGaugeTier.AtAverage],
  ])('ratio %d → 1 flame, AtAverage', (ratio, flameCount, tier) => {
    expect(getEpicHuntGaugeStyle(ratio)).toEqual({ flameCount, tier });
  });

  it.each([
    [1.1, 2, EpicHuntGaugeTier.AboveAverage],
    [1.49, 2, EpicHuntGaugeTier.AboveAverage],
  ])('ratio %d → 2 flames, AboveAverage', (ratio, flameCount, tier) => {
    expect(getEpicHuntGaugeStyle(ratio)).toEqual({ flameCount, tier });
  });

  it.each([
    [1.5, 3, EpicHuntGaugeTier.WellOverdue],
    [2.0, 3, EpicHuntGaugeTier.WellOverdue],
  ])('ratio %d → 3 flames, WellOverdue', (ratio, flameCount, tier) => {
    expect(getEpicHuntGaugeStyle(ratio)).toEqual({ flameCount, tier });
  });
});
