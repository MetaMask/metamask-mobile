import { TextColor } from '@metamask/design-system-react-native';

export interface EpicHuntGaugeStyle {
  flameCount: 0 | 1 | 2 | 3;
  color: TextColor;
}

export function getEpicHuntGaugeStyle(ratio: number): EpicHuntGaugeStyle {
  if (ratio < 1) {
    return { flameCount: 0, color: TextColor.SuccessDefault };
  }
  if (ratio < 1.1) {
    return { flameCount: 1, color: TextColor.WarningDefault };
  }
  if (ratio < 1.5) {
    return { flameCount: 2, color: TextColor.WarningDefault };
  }
  return { flameCount: 3, color: TextColor.ErrorDefault };
}
