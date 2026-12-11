import { getAveragePullsPerEpic } from '#app/components/UI/Collectibles/utils/epicOdds';

describe('getAveragePullsPerEpic', () => {
  it.each([
    [0.01, 100],
    [0.0275, 37],
    [0.015, 67],
    [0.1, 10],
  ])('rounds 1 / %d up to %d', (epicOdds, average) => {
    expect(getAveragePullsPerEpic(epicOdds)).toBe(average);
  });
});
