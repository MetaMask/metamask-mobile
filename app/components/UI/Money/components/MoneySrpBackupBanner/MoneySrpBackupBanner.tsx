import React, { useCallback } from 'react';
import { useDispatch } from 'react-redux';
import { useNavigation } from '@react-navigation/native';
import {
  BannerBase,
  BoxBackgroundColor,
  TextColor,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../../locales/i18n';
import { setMoneyAccountSrpBackupBannerDismissed } from '../../../../../actions/user';
import Routes from '../../../../../constants/navigation/Routes';
import type { AppNavigationProp } from '../../../../../core/NavigationService/types';
import {
  COMPONENT_NAMES,
  MONEY_BUTTON_INTENTS,
  MONEY_BUTTON_TYPES,
  SCREEN_NAMES,
} from '../../constants/moneyEvents';
import { useMoneyAnalytics } from '../../hooks/useMoneyAnalytics';
import useMountEffect from '../../hooks/useMountEffect';
import { MoneySrpBackupBannerTestIds } from './MoneySrpBackupBanner.testIds';

const PRIMARY_HD_ENTROPY_INDEX = 0;

interface MoneySrpBackupBannerProps {
  analyticsContext: {
    screenName: SCREEN_NAMES;
  };
}

const MoneySrpBackupBanner = ({
  analyticsContext,
}: MoneySrpBackupBannerProps): React.ReactElement => {
  const dispatch = useDispatch();
  const navigation = useNavigation<AppNavigationProp>();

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
      redirect_target: SCREEN_NAMES.SAVE_SECRET_RECOVERY_PHRASE,
    });

    navigation.navigate(Routes.SET_PASSWORD_FLOW.ROOT, {
      screen: Routes.SET_PASSWORD_FLOW.MANUAL_BACKUP_STEP_1,
      params: {
        settingsBackup: true,
        backupFlowContext: {
          analytics: {
            referrer: COMPONENT_NAMES.MONEY_BACK_UP_SRP_BANNER,
            hdEntropyIndex: PRIMARY_HD_ENTROPY_INDEX,
          },
          completionRoute: {
            name: Routes.HOME_TABS,
            params: {
              screen: Routes.MONEY.ROOT,
              params: {
                screen: Routes.MONEY.HOME,
              },
            },
          },
        },
      },
    });
  }, [navigation, trackButtonClicked]);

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
