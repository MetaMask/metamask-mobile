const floatTolerance = 1e-9;

export const getAveragePullsPerEpic = (epicOdds: number) =>
  Math.ceil(1 / epicOdds - floatTolerance);
