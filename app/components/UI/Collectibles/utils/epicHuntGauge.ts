export interface EpicHuntGaugeStyle {
  flameCount: 0 | 1 | 2 | 3;
  color: string;
}

export function getEpicHuntGaugeStyle(ratio: number): EpicHuntGaugeStyle {
  if (ratio < 1) {
    return { flameCount: 0, color: '#b9f302' };
  }
  if (ratio < 1.1) {
    return { flameCount: 1, color: '#f0b034' };
  }
  if (ratio < 1.5) {
    return { flameCount: 2, color: '#fa7000' };
  }
  return { flameCount: 3, color: '#ff7584' };
}
