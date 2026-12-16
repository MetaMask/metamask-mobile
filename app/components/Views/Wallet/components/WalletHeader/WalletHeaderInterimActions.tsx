import React from 'react';
import {
  BadgeStatus,
  BadgeStatusStatus,
  BadgeWrapper,
  BadgeWrapperPosition,
  BadgeWrapperPositionAnchorShape,
  Box,
  BoxAlignItems,
  BoxFlexDirection,
  ButtonIcon,
  ButtonIconSize,
  IconColor as MMDSIconColor,
  IconName as MMDSIconName,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../../locales/i18n';
import { useAccountsMenuAttention } from '../../../../hooks/useAccountsMenuAttention';
import { WalletViewSelectorsIDs } from '../../WalletView.testIds';
import WalletHeaderRewardsButton from './WalletHeaderRewardsButton';

interface TouchAreaSlop {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

export interface WalletHeaderMenuButtonProps {
  handleHamburgerPress: () => void;
  touchAreaSlop: TouchAreaSlop;
}

/** Header icons sit on glass; the default press fill covers that material. */
const HEADER_ICON_BUTTON_CLASS = 'bg-transparent';

export const WalletHeaderMenuButton = ({
  handleHamburgerPress,
  touchAreaSlop,
}: WalletHeaderMenuButtonProps) => {
  const hasAccountsMenuAttention = useAccountsMenuAttention();

  return (
    <BadgeWrapper
      // BadgeWrapper defaults to `self-start`, which top-aligns it in a row.
      className="self-center"
      position={BadgeWrapperPosition.TopRight}
      positionAnchorShape={BadgeWrapperPositionAnchorShape.Circular}
      badge={
        hasAccountsMenuAttention ? (
          <BadgeStatus
            status={BadgeStatusStatus.Attention}
            className="-translate-x-1 translate-y-1 border-transparent"
            testID={WalletViewSelectorsIDs.WALLET_HAMBURGER_MENU_BADGE}
          />
        ) : null
      }
    >
      <ButtonIcon
        iconProps={{ color: MMDSIconColor.IconDefault }}
        onPress={handleHamburgerPress}
        iconName={MMDSIconName.Menu}
        size={ButtonIconSize.Md}
        testID={WalletViewSelectorsIDs.WALLET_HAMBURGER_MENU_BUTTON}
        accessibilityRole="button"
        accessibilityLabel={strings('wallet.menu_accessibility_label')}
        hitSlop={touchAreaSlop}
        className={HEADER_ICON_BUTTON_CLASS}
      />
    </BadgeWrapper>
  );
};

export interface WalletHeaderInterimActionsProps
  extends WalletHeaderMenuButtonProps {
  isMoneyAccountVisible: boolean;
  handleActivityPress: () => void;
  handleSearchPress: () => void;
  handleRewardsPress?: () => void;
  isSocialLayout?: boolean;
  /** Additional Tailwind classes for the row. */
  className?: string;
}

/** Search, Activity/Rewards and Menu, in one tight row. */
const WalletHeaderInterimActions = ({
  isMoneyAccountVisible,
  handleActivityPress,
  handleSearchPress,
  handleRewardsPress,
  handleHamburgerPress,
  touchAreaSlop,
  isSocialLayout = false,
  className = '',
}: WalletHeaderInterimActionsProps) => {
  let secondaryAction: React.ReactNode = null;

  if (isSocialLayout) {
    secondaryAction = (
      <WalletHeaderRewardsButton
        onPress={handleRewardsPress}
        touchAreaSlop={touchAreaSlop}
        className={HEADER_ICON_BUTTON_CLASS}
      />
    );
  } else if (isMoneyAccountVisible) {
    secondaryAction = (
      <ButtonIcon
        iconProps={{ color: MMDSIconColor.IconDefault }}
        onPress={handleActivityPress}
        iconName={MMDSIconName.Clock}
        size={ButtonIconSize.Md}
        testID={WalletViewSelectorsIDs.WALLET_ACTIVITY_BUTTON}
        accessibilityRole="button"
        accessibilityLabel={strings('activity_view.title')}
        hitSlop={touchAreaSlop}
        className={HEADER_ICON_BUTTON_CLASS}
      />
    );
  }

  return (
    <Box
      flexDirection={BoxFlexDirection.Row}
      alignItems={BoxAlignItems.Center}
      className={`gap-2 ${className}`}
    >
      <ButtonIcon
        iconProps={{ color: MMDSIconColor.IconDefault }}
        onPress={() => handleSearchPress()}
        iconName={MMDSIconName.Search}
        size={ButtonIconSize.Md}
        testID={WalletViewSelectorsIDs.WALLET_SEARCH_BUTTON}
        accessibilityRole="button"
        accessibilityLabel={strings('wallet.search_accessibility_label')}
        hitSlop={touchAreaSlop}
        className={HEADER_ICON_BUTTON_CLASS}
      />
      {secondaryAction}
      <WalletHeaderMenuButton
        handleHamburgerPress={handleHamburgerPress}
        touchAreaSlop={touchAreaSlop}
      />
    </Box>
  );
};

export default WalletHeaderInterimActions;
