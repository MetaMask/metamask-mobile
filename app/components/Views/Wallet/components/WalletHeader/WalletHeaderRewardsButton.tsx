import React from 'react';
import {
  BadgeStatus,
  BadgeStatusStatus,
  BadgeWrapper,
  BadgeWrapperPosition,
  BadgeWrapperPositionAnchorShape,
  ButtonIcon,
  ButtonIconSize,
  IconColor as MMDSIconColor,
  IconName as MMDSIconName,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../../locales/i18n';
import { useRewardsEarningsStatus } from '../../../../UI/Rewards/hooks/useRewardsEarningsStatus';
import { WalletViewSelectorsIDs } from '../../WalletView.testIds';

interface TouchAreaSlop {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

export interface WalletHeaderRewardsButtonProps {
  onPress?: () => void;
  touchAreaSlop: TouchAreaSlop;
  /** Additional Tailwind classes for the icon button. */
  className?: string;
}

/**
 * The gift icon that opens Rewards. It carries a green dot whenever the
 * Earnings tab in Rewards carries its own.
 */
const WalletHeaderRewardsButton = ({
  onPress,
  touchAreaSlop,
  className,
}: WalletHeaderRewardsButtonProps) => {
  const { showClaimIndicator } = useRewardsEarningsStatus();

  return (
    <BadgeWrapper
      // BadgeWrapper defaults to `self-start`, which top-aligns it in a row.
      className="self-center"
      position={BadgeWrapperPosition.TopRight}
      positionAnchorShape={BadgeWrapperPositionAnchorShape.Circular}
      badge={
        showClaimIndicator ? (
          <BadgeStatus
            status={BadgeStatusStatus.Active}
            // The Md button is 32px around a 24px glyph, so the badge's
            // default corner sits 4px above the glyph's top edge. This drops
            // it to match the Social tab's dot on its glyph.
            className="translate-y-1"
            pointerEvents="none"
            testID={WalletViewSelectorsIDs.WALLET_REWARDS_BUTTON_BADGE}
          />
        ) : null
      }
    >
      <ButtonIcon
        iconProps={{ color: MMDSIconColor.IconDefault }}
        onPress={onPress}
        iconName={MMDSIconName.Gift}
        size={ButtonIconSize.Md}
        testID={WalletViewSelectorsIDs.WALLET_REWARDS_BUTTON}
        accessibilityRole="button"
        accessibilityLabel={strings(
          showClaimIndicator
            ? 'wallet.rewards_claimable_accessibility_label'
            : 'wallet.rewards_accessibility_label',
        )}
        hitSlop={touchAreaSlop}
        className={className}
      />
    </BadgeWrapper>
  );
};

export default WalletHeaderRewardsButton;
