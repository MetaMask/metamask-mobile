import React from 'react';
import { Image, StyleSheet } from 'react-native';
import VipIcon from '../../../../images/rewards/vip.svg';
import orangeBadge from '../../../../images/orange-badge.png';
import { strings } from '../../../../../locales/i18n';
import { useVipTier } from '../../Rewards/hooks/useVipTier';
import { RewardsDiscountBadge } from '../../Rewards/components/RewardsDiscountBadge';

const ORANGE_BADGE_WIDTH = 63;
const ORANGE_BADGE_HEIGHT = 14;

export const MembershipVipBadgeSelectorsIDs = {
  MEMBER_BADGE: 'rewards-member-badge',
  VIP_BADGE: 'rewards-vip-badge',
} as const;

const styles = StyleSheet.create({
  orangeBadge: {
    height: ORANGE_BADGE_HEIGHT,
    width: ORANGE_BADGE_WIDTH,
  },
});

interface MembershipVipBadgeProps {
  /**
   * True when this fee was priced from a Plus entitlement.
   * Membership wins over a VIP tier, so a subscription-priced fee stays the
   * Orange badge even when the account also has a VIP tier.
   * Omitted means only the VIP badge can appear.
   */
  hasProEntitlement?: boolean;
}

export const MembershipMemberBadge: React.FC<{ testID?: string }> = ({
  testID = MembershipVipBadgeSelectorsIDs.MEMBER_BADGE,
}) => (
  <Image
    accessible
    accessibilityRole="image"
    accessibilityLabel="Orange"
    resizeMode="contain"
    source={orangeBadge}
    style={styles.orangeBadge}
    testID={testID}
  />
);

const MembershipVipBadge: React.FC<MembershipVipBadgeProps> = ({
  hasProEntitlement = false,
}) => {
  const vipTier = useVipTier();

  if (hasProEntitlement) {
    return <MembershipMemberBadge />;
  }

  if (vipTier) {
    return (
      <RewardsDiscountBadge
        testID={MembershipVipBadgeSelectorsIDs.VIP_BADGE}
        startIcon={<VipIcon name="VipIcon" width={14} height={14} />}
        label={strings('rewards.vip.badge_label', {
          tier: vipTier.toString(),
        })}
      />
    );
  }

  return null;
};

export default MembershipVipBadge;
