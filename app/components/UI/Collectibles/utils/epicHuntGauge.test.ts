import { TextColor } from '@metamask/design-system-react-native';
import { getEpicHuntGaugeStyle } from '#app/components/UI/Collectibles/utils/epicHuntGauge';

describe('getEpicHuntGaugeStyle', () => {
  it.each([
    [0, TextColor.SuccessDefault, '#b9f302'],
    [0.32, TextColor.SuccessDefault, '#b9f302'],
    [0.99, TextColor.SuccessDefault, '#b9f302'],
  ])('ratio %d → green', (ratio, color, iconColor) => {
    expect(getEpicHuntGaugeStyle(ratio)).toEqual({ color, iconColor });
  });

  it.each([
    [1.0, TextColor.WarningDefault, '#f0b034'],
    [1.09, TextColor.WarningDefault, '#f0b034'],
    [1.1, TextColor.WarningDefault, '#f0b034'],
    [1.49, TextColor.WarningDefault, '#f0b034'],
  ])('ratio %d → warning', (ratio, color, iconColor) => {
    expect(getEpicHuntGaugeStyle(ratio)).toEqual({ color, iconColor });
  });

  it.each([
    [1.5, TextColor.ErrorDefault, '#ff7584'],
    [2.0, TextColor.ErrorDefault, '#ff7584'],
  ])('ratio %d → error', (ratio, color, iconColor) => {
    expect(getEpicHuntGaugeStyle(ratio)).toEqual({ color, iconColor });
  });
});
