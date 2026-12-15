import { IconName } from '@metamask/design-system-react-native';
import type {
  ReferralLocalizedText,
  ReferralRole,
} from '../../../../../../core/Engine/controllers/rewards-money-controller/types';
import { moneyEarnSections } from '../../../../../../reducers/rewardsMoney/selectors';

export type EarnActionRowKey = 'referrals' | 'trading' | 'social';

/** One way to earn: an icon, a title and a line of copy. */
export interface EarnActionRow<Key extends string = EarnActionRowKey> {
  key: Key;
  iconName: IconName;
  title: string;
  description: string;
}

/**
 * The rows Next steps and Ways to earn share. Referrals follow `REFERRER` and
 * trading follows the rebate roles, so a dual-role user gets both. Post trades
 * is not tied to a role: every user sees it while Social V1 is on.
 */
export function earnActionRows(
  roles: readonly ReferralRole[],
  localizedText: ReferralLocalizedText,
  socialEnabled: boolean,
): EarnActionRow[] {
  const rows: EarnActionRow[] = [];
  const sections = moneyEarnSections(roles);

  if (sections.referrals) {
    rows.push({
      key: 'referrals',
      iconName: IconName.UserCircleAdd,
      title: localizedText.referFriends,
      description: localizedText.earnEligibleFees,
    });
  }

  if (sections.tradingRebates) {
    rows.push({
      key: 'trading',
      iconName: IconName.SwapVertical,
      title: localizedText.tradeAndEarn,
      description: localizedText.invitedBenefitTitle,
    });
  }

  if (socialEnabled) {
    rows.push({
      key: 'social',
      iconName: IconName.People,
      title: localizedText.postTrades,
      description: localizedText.copyTradingInfoDescription,
    });
  }

  return rows;
}
