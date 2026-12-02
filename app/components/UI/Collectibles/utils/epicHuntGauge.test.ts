import { TextColor } from '@metamask/design-system-react-native';
import { getEpicHuntGaugeStyle } from '#app/components/UI/Collectibles/utils/epicHuntGauge';

describe('getEpicHuntGaugeStyle', () => {
  it.each([
    [0, 0, TextColor.SuccessDefault],
    [0.32, 0, TextColor.SuccessDefault],
    [0.99, 0, TextColor.SuccessDefault],
  ])('ratio %d → 0 flames, green', (ratio, flameCount, color) => {
    expect(getEpicHuntGaugeStyle(ratio)).toEqual({ flameCount, color });
  });

  it.each([
    [1.0, 1, TextColor.WarningDefault],
    [1.09, 1, TextColor.WarningDefault],
  ])('ratio %d → 1 flame, warning', (ratio, flameCount, color) => {
    expect(getEpicHuntGaugeStyle(ratio)).toEqual({ flameCount, color });
  });

  it.each([
    [1.1, 2, TextColor.WarningDefault],
    [1.49, 2, TextColor.WarningDefault],
  ])('ratio %d → 2 flames, warning', (ratio, flameCount, color) => {
    expect(getEpicHuntGaugeStyle(ratio)).toEqual({ flameCount, color });
  });

  it.each([
    [1.5, 3, TextColor.ErrorDefault],
    [2.0, 3, TextColor.ErrorDefault],
  ])('ratio %d → 3 flames, error', (ratio, flameCount, color) => {
    expect(getEpicHuntGaugeStyle(ratio)).toEqual({ flameCount, color });
  });
});
