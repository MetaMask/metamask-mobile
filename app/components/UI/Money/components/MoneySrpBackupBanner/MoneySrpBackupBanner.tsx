import React, { useCallback } from 'react';
import { useDispatch } from 'react-redux';
import {
  BannerBase,
  Box,
  BoxBackgroundColor,
  Icon,
  IconColor,
  IconName,
  IconSize,
  TextColor,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../../locales/i18n';
import { setMoneyAccountSrpBackupBannerDismissed } from '../../../../../actions/user';
import {
  COMPONENT_NAMES,
  MONEY_BUTTON_INTENTS,
  MONEY_BUTTON_TYPES,
  SCREEN_NAMES,
} from '../../constants/moneyEvents';
import { useMoneyAnalytics } from '../../hooks/useMoneyAnalytics';
import useMountEffect from '../../hooks/useMountEffect';
import { MoneySrpBackupBannerTestIds } from './MoneySrpBackupBanner.testIds';

interface MoneySrpBackupBannerProps {
  analyticsContext: {
    screenName: SCREEN_NAMES;
  };
}

const MoneySrpBackupBanner = ({
  analyticsContext,
}: MoneySrpBackupBannerProps): React.ReactElement => {
  const dispatch = useDispatch();

  const { trackButtonClicked, trackComponentViewed } = useMoneyAnalytics({
    screen_name: analyticsContext.screenName,
    component_name: COMPONENT_NAMES.MONEY_BACK_UP_SRP_BANNER,
  });

  useMountEffect(trackComponentViewed);

  const handleBackUpNowPress = useCallback(() => {
    trackButtonClicked({
      button_type: MONEY_BUTTON_TYPES.TEXT,
      button_intent: MONEY_BUTTON_INTENTS.BACK_UP_MONEY_ACCOUNT_SRP,
      label_key: 'money.srp_backup_banner.cta',
      // TODO: Reminder to add redirect_target and redirect_target_name when implementing the redirect logic
    });
  }, [trackButtonClicked]);

  const handleDismissPress = useCallback(() => {
    trackButtonClicked({
      button_type: MONEY_BUTTON_TYPES.ICON,
      button_intent: MONEY_BUTTON_INTENTS.DISMISS,
    });
    dispatch(setMoneyAccountSrpBackupBannerDismissed());
  }, [dispatch, trackButtonClicked]);

  return (
    <BannerBase
      testID={MoneySrpBackupBannerTestIds.CONTAINER}
      backgroundColor={BoxBackgroundColor.BackgroundMuted}
      className="rounded-2xl"
      startAccessory={
        <Box className="size-9 shrink-0 items-center justify-center rounded-full bg-muted">
          <Icon
            name={IconName.Lock}
            size={IconSize.Md}
            color={IconColor.IconDefault}
          />
        </Box>
      }
      title={strings('money.srp_backup_banner.title')}
      titleProps={{
        testID: MoneySrpBackupBannerTestIds.TITLE,
      }}
      description={strings('money.srp_backup_banner.description')}
      descriptionProps={{
        color: TextColor.TextAlternative,
        testID: MoneySrpBackupBannerTestIds.DESCRIPTION,
      }}
      actionButtonLabel={strings('money.srp_backup_banner.cta')}
      actionButtonOnPress={handleBackUpNowPress}
      actionButtonProps={{
        testID: MoneySrpBackupBannerTestIds.CTA_BUTTON,
        className: 'mt-2',
      }}
      onClose={handleDismissPress}
      closeButtonProps={{
        accessibilityLabel: strings('navigation.close'),
        testID: MoneySrpBackupBannerTestIds.DISMISS_BUTTON,
      }}
    />
  );
};

export default MoneySrpBackupBanner;
