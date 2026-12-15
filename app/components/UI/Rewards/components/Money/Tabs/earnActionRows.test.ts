import { IconName } from '@metamask/design-system-react-native';
import { REFERRAL_LOCALIZED_TEXT } from '../../../../../../../tests/component-view/presets/rewardsMoney';
import { earnActionRows } from './earnActionRows';

const keys = (rows: ReturnType<typeof earnActionRows>): string[] =>
  rows.map((row) => row.key);

describe('earnActionRows', () => {
  it('gives a referrer Refer friends then Post trades', () => {
    const rows = earnActionRows(['REFERRER'], REFERRAL_LOCALIZED_TEXT, true);

    expect(keys(rows)).toEqual(['referrals', 'social']);
    expect(rows[0]).toEqual({
      key: 'referrals',
      iconName: IconName.UserCircleAdd,
      title: REFERRAL_LOCALIZED_TEXT.referFriends,
      description: REFERRAL_LOCALIZED_TEXT.earnEligibleFees,
    });
    expect(rows[1]).toEqual({
      key: 'social',
      iconName: IconName.People,
      title: REFERRAL_LOCALIZED_TEXT.postTrades,
      description: REFERRAL_LOCALIZED_TEXT.copyTradingInfoDescription,
    });
  });

  it('gives a referee with trading rebates Trade and earn then Post trades', () => {
    const rows = earnActionRows(['REFEREE'], REFERRAL_LOCALIZED_TEXT, true);

    expect(keys(rows)).toEqual(['trading', 'social']);
    expect(rows[0]).toEqual({
      key: 'trading',
      iconName: IconName.SwapVertical,
      title: REFERRAL_LOCALIZED_TEXT.tradeAndEarn,
      description: REFERRAL_LOCALIZED_TEXT.invitedBenefitTitle,
    });
  });

  it('gives a dual-role user Refer friends, Trade and earn, then Post trades', () => {
    const rows = earnActionRows(
      ['REFERRER', 'REFEREE'],
      REFERRAL_LOCALIZED_TEXT,
      true,
    );

    expect(keys(rows)).toEqual(['referrals', 'trading', 'social']);
  });

  it('leaves out Trade and earn for a copy-trading-only user', () => {
    expect(
      keys(earnActionRows(['COPY_TRADING'], REFERRAL_LOCALIZED_TEXT, true)),
    ).toEqual(['social']);
  });

  it('gives a plain user only Post trades', () => {
    expect(keys(earnActionRows([], REFERRAL_LOCALIZED_TEXT, true))).toEqual([
      'social',
    ]);
  });

  it.each([
    ['a referrer', ['REFERRER']],
    ['a referee', ['REFEREE']],
    ['a plain user', []],
  ] as const)(
    'drops Post trades for %s while Social V1 is off',
    (_label, roles) => {
      const rows = earnActionRows(roles, REFERRAL_LOCALIZED_TEXT, false);

      expect(keys(rows)).not.toContain('social');
    },
  );

  it('returns no rows for a plain user while Social V1 is off', () => {
    expect(earnActionRows([], REFERRAL_LOCALIZED_TEXT, false)).toEqual([]);
  });
});
