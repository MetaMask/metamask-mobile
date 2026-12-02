import { getEpicHuntGaugeStyle } from '#app/components/UI/Collectibles/utils/epicHuntGauge';

describe('getEpicHuntGaugeStyle', () => {
  it.each([
    [0, 0, '#b9f302'],
    [0.32, 0, '#b9f302'],
    [0.99, 0, '#b9f302'],
  ])('ratio %d → 0 flames, green', (ratio, flameCount, color) => {
    expect(getEpicHuntGaugeStyle(ratio)).toEqual({ flameCount, color });
  });

  it.each([
    [1.0, 1, '#f0b034'],
    [1.09, 1, '#f0b034'],
  ])('ratio %d → 1 flame, yellow', (ratio, flameCount, color) => {
    expect(getEpicHuntGaugeStyle(ratio)).toEqual({ flameCount, color });
  });

  it.each([
    [1.1, 2, '#fa7000'],
    [1.49, 2, '#fa7000'],
  ])('ratio %d → 2 flames, orange', (ratio, flameCount, color) => {
    expect(getEpicHuntGaugeStyle(ratio)).toEqual({ flameCount, color });
  });

  it.each([
    [1.5, 3, '#ff7584'],
    [2.0, 3, '#ff7584'],
  ])('ratio %d → 3 flames, red', (ratio, flameCount, color) => {
    expect(getEpicHuntGaugeStyle(ratio)).toEqual({ flameCount, color });
  });
});
