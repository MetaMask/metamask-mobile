import React from 'react';
import { Pressable } from 'react-native';
import {
  Box,
  BoxAlignItems,
  BoxFlexDirection,
  ButtonAnimated,
  ButtonIconSize,
  FontWeight,
  Icon,
  IconName,
  IconSize,
  Text,
  TextVariant,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { strings } from '../../../../../locales/i18n';
import ButtonIconGlass from '../../../../component-library/components-temp/ButtonIconGlass';
import CapsuleGlass from '../../../../component-library/components-temp/CapsuleGlass';
import VipIcon from '../../../../images/rewards/vip.svg';
import { REWARDS_VIEW_SELECTORS } from '../Views/RewardsView.constants';
import { REWARDS_MONEY_DASHBOARD_TEST_IDS } from '../Views/RewardsMoneyDashboard.testIds';

/** Header icons sit on glass; the default press fill covers that material. */
const HEADER_ICON_CLASS = 'bg-transparent';

/**
 * Header share control. Same composition as the other labeled glass capsules:
 * the capsule is the only fixed height and centres a row that hugs its icon
 * and label. A full-height button inside it leaves the label's line box low.
 */
const ShareCodeHeaderButton: React.FC<{
  isGlass: boolean;
  label: string;
  onPress: () => void;
}> = ({ isGlass, label, onPress }) => {
  const tw = useTailwind();
  const button = (
    <ButtonAnimated
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      testID={REWARDS_MONEY_DASHBOARD_TEST_IDS.SHARE_BUTTON}
      style={tw.style(
        'flex-row items-center justify-center gap-1 pl-3 pr-4',
        isGlass ? undefined : 'h-10 rounded-full bg-muted',
      )}
    >
      <Icon
        name={IconName.Share}
        size={IconSize.Sm}
        accessibilityElementsHidden
        importantForAccessibility="no"
      />
      <Text
        variant={TextVariant.BodyMd}
        fontWeight={FontWeight.Medium}
        numberOfLines={1}
      >
        {label}
      </Text>
    </ButtonAnimated>
  );

  if (!isGlass) {
    return button;
  }

  return <CapsuleGlass className="shrink-0">{button}</CapsuleGlass>;
};

export interface RewardsHeaderActionsProps {
  isGlass: boolean;
  showVipReferee: boolean;
  onVipRefereePress: () => void;
  showVip: boolean;
  onVipPress: () => void;
  showShare: boolean;
  shareLabel: string;
  onSharePress: () => void;
  showSettings: boolean;
  onSettingsPress: () => void;
}

/**
 * The Rewards dashboard header actions. Without a VIP icon the labelled Share
 * pill sits beside Settings. With one, the VIP icon, Share and Settings become
 * one icon-only row, as the homepage top bar does, so the labelled pill never
 * has to share a narrow header with two VIP icons.
 */
const RewardsHeaderActions: React.FC<RewardsHeaderActionsProps> = ({
  isGlass,
  showVipReferee,
  onVipRefereePress,
  showVip,
  onVipPress,
  showShare,
  shareLabel,
  onSharePress,
  showSettings,
  onSettingsPress,
}) => {
  const tw = useTailwind();
  const hasVip = showVipReferee || showVip;

  if (!hasVip) {
    if (!showShare && !showSettings) {
      return null;
    }
    return (
      <Box
        flexDirection={BoxFlexDirection.Row}
        alignItems={BoxAlignItems.Center}
        className="shrink-0 gap-2"
      >
        {showShare ? (
          <ShareCodeHeaderButton
            isGlass={isGlass}
            label={shareLabel}
            onPress={onSharePress}
          />
        ) : null}
        {showSettings ? (
          <ButtonIconGlass
            isCapsule={isGlass}
            iconName={IconName.Setting}
            onPress={onSettingsPress}
            size={ButtonIconSize.Md}
            accessibilityLabel={strings('rewards.settings.title')}
            testID={REWARDS_MONEY_DASHBOARD_TEST_IDS.SETTINGS_BUTTON}
          />
        ) : null}
      </Box>
    );
  }

  const vipIconButtonStyle = tw.style('h-10 w-10 items-center justify-center');

  const row = (
    <Box
      flexDirection={BoxFlexDirection.Row}
      alignItems={BoxAlignItems.Center}
      className="gap-2"
    >
      {showVipReferee ? (
        <Pressable
          accessibilityRole="button"
          onPress={onVipRefereePress}
          style={vipIconButtonStyle}
          testID={REWARDS_VIEW_SELECTORS.VIP_REFEREE_BUTTON}
        >
          <VipIcon width={24} height={24} name="VipIcon" />
        </Pressable>
      ) : null}
      {showVip ? (
        <Pressable
          accessibilityRole="button"
          onPress={onVipPress}
          style={vipIconButtonStyle}
          testID={REWARDS_VIEW_SELECTORS.VIP_BUTTON}
        >
          <VipIcon width={24} height={24} name="VipIcon" />
        </Pressable>
      ) : null}
      {showShare ? (
        <ButtonIconGlass
          iconName={IconName.Share}
          onPress={onSharePress}
          size={ButtonIconSize.Md}
          accessibilityLabel={shareLabel}
          testID={REWARDS_MONEY_DASHBOARD_TEST_IDS.SHARE_BUTTON}
          className={HEADER_ICON_CLASS}
        />
      ) : null}
      {showSettings ? (
        <ButtonIconGlass
          iconName={IconName.Setting}
          onPress={onSettingsPress}
          size={ButtonIconSize.Md}
          accessibilityLabel={strings('rewards.settings.title')}
          testID={REWARDS_MONEY_DASHBOARD_TEST_IDS.SETTINGS_BUTTON}
          className={HEADER_ICON_CLASS}
        />
      ) : null}
    </Box>
  );

  if (!isGlass) {
    return row;
  }

  return <CapsuleGlass className="shrink-0 px-2">{row}</CapsuleGlass>;
};

export default RewardsHeaderActions;
