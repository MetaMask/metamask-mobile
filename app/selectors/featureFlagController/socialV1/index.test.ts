import { selectHasSocialV1Access, selectIsSocialV1Enabled } from './index';

describe('selectHasSocialV1Access', () => {
  it.each([
    [true, true],
    [false, false],
  ])(
    'follows the leaderboard kill switch: %s -> %s',
    (isSocialLeaderboardEnabled, expected) => {
      expect(
        selectHasSocialV1Access.resultFunc(isSocialLeaderboardEnabled),
      ).toBe(expected);
    },
  );
});

describe('selectIsSocialV1Enabled', () => {
  it.each([
    [true, true],
    [false, false],
  ])(
    'follows the leaderboard kill switch: %s -> %s',
    (isSocialLeaderboardEnabled, expected) => {
      expect(
        selectIsSocialV1Enabled.resultFunc(isSocialLeaderboardEnabled),
      ).toBe(expected);
    },
  );
});
