import { strings } from '../../../../../locales/i18n';
import { SocialEvent } from '../analytics/socialEvents';
import { getProfileGateSheetCopy } from './profileGateSheetCopy';

const { OnboardingTrigger } = SocialEvent;
const PREFIX = 'social_leaderboard.profile_gate_sheet';

describe('getProfileGateSheetCopy', () => {
  it('names the trader being followed', () => {
    expect(getProfileGateSheetCopy(OnboardingTrigger.FOLLOW, 'hyeon')).toEqual({
      title: strings(`${PREFIX}.follow_title`, { username: 'hyeon' }),
      description: strings(`${PREFIX}.follow_description`, {
        username: 'hyeon',
      }),
    });
  });

  it('names the author whose post is being reacted to', () => {
    expect(getProfileGateSheetCopy(OnboardingTrigger.REACT, 'hyeon')).toEqual({
      title: strings(`${PREFIX}.react_title`, { username: 'hyeon' }),
      description: strings(`${PREFIX}.react_description`),
    });
  });

  it('names the trader whose trade is being copied', () => {
    expect(
      getProfileGateSheetCopy(OnboardingTrigger.COPY_TRADE, 'hyeon'),
    ).toEqual({
      title: strings(`${PREFIX}.copy_trade_title`, { username: 'hyeon' }),
      description: strings(`${PREFIX}.copy_trade_description`),
    });
  });

  it('uses generic wording when the handle is unknown or blank', () => {
    expect(getProfileGateSheetCopy(OnboardingTrigger.FOLLOW)).toEqual({
      title: strings(`${PREFIX}.follow_title_generic`),
      description: strings(`${PREFIX}.follow_description_generic`),
    });

    expect(getProfileGateSheetCopy(OnboardingTrigger.REACT, '   ')).toEqual({
      title: strings(`${PREFIX}.react_title_generic`),
      description: strings(`${PREFIX}.react_description`),
    });

    expect(getProfileGateSheetCopy(OnboardingTrigger.COPY_TRADE, '@')).toEqual({
      title: strings(`${PREFIX}.copy_trade_title_generic`),
      description: strings(`${PREFIX}.copy_trade_description`),
    });
  });

  it('strips leading @ characters from the handle', () => {
    expect(getProfileGateSheetCopy(OnboardingTrigger.FOLLOW, '@hyeon')).toEqual(
      {
        title: strings(`${PREFIX}.follow_title`, { username: 'hyeon' }),
        description: strings(`${PREFIX}.follow_description`, {
          username: 'hyeon',
        }),
      },
    );
  });

  it('uses generic profile creation wording for non-action triggers', () => {
    expect(
      getProfileGateSheetCopy(OnboardingTrigger.MY_PROFILE_AVATAR),
    ).toEqual({
      title: strings(`${PREFIX}.generic_title`),
      description: strings(`${PREFIX}.generic_description`),
    });
  });
});
