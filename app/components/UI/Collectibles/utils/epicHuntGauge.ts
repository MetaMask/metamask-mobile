import { TextColor } from '@metamask/design-system-react-native';

export interface EpicHuntGaugeStyle {
  color: TextColor;
  iconColor: string;
}

export function getEpicHuntGaugeStyle(ratio: number): EpicHuntGaugeStyle {
  if (ratio < 1) {
    return { color: TextColor.SuccessDefault, iconColor: '#b9f302' };
  }
  if (ratio < 1.1) {
    return { color: TextColor.WarningDefault, iconColor: '#f0b034' };
  }
  if (ratio < 1.5) {
    return { color: TextColor.WarningDefault, iconColor: '#f0b034' };
  }
  return { color: TextColor.ErrorDefault, iconColor: '#ff7584' };
}
