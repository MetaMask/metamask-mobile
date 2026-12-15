import {
  selectHasSocialV1Access,
  selectIsSocialV1Enabled,
  selectIsSocialV1Treatment,
} from './index';
import { SOCIAL_V1_AB_KEY, SocialV1Variant } from '../../../constants/socialV1';

describe('selectIsSocialV1Treatment', () => {
  it('is true when the A/B test is treatment', () => {
    expect(
      selectIsSocialV1Treatment.resultFunc(
        { [SOCIAL_V1_AB_KEY]: SocialV1Variant.Treatment },
        {},
      ),
    ).toBe(true);
  });

  it('is false when the A/B test is control', () => {
    expect(
      selectIsSocialV1Treatment.resultFunc(
        { [SOCIAL_V1_AB_KEY]: SocialV1Variant.Control },
        {},
      ),
    ).toBe(false);
  });

  it('is false when the flag is undefined or an invalid shape', () => {
    expect(selectIsSocialV1Treatment.resultFunc({}, {})).toBe(false);
    expect(
      selectIsSocialV1Treatment.resultFunc({ [SOCIAL_V1_AB_KEY]: 42 }, {}),
    ).toBe(false);
  });
});

describe('selectHasSocialV1Access', () => {
  it('is the treatment bucket alone', () => {
    expect(selectHasSocialV1Access).toBe(selectIsSocialV1Treatment);
  });
});

describe('selectIsSocialV1Enabled', () => {
  it.each([
    [true, true, true],
    [true, false, false],
    [false, true, false],
    [false, false, false],
  ])(
    'with leaderboard %s and treatment %s, returns %s',
    (isSocialLeaderboardEnabled, isTreatment, expected) => {
      expect(
        selectIsSocialV1Enabled.resultFunc(
          isSocialLeaderboardEnabled,
          isTreatment,
        ),
      ).toBe(expected);
    },
  );
});
