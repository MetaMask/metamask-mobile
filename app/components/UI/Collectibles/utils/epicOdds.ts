import { getFormatters } from '../../../hooks/useFormatters';

const floatTolerance = 1e-9;

export const getAveragePullsPerEpic = (epicOdds: number) =>
  Math.ceil(1 / epicOdds - floatTolerance);

export function formatEpicHuntGaugeDisplay(pullsOver: number) {
  const formatted = getFormatters().formatNumber(pullsOver);
  return pullsOver > 0 ? `+${formatted}` : formatted;
}
