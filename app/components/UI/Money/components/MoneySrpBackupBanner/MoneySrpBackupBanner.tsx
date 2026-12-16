import React, { useCallback } from 'react';
import { useDispatch } from 'react-redux';
import { useNavigation } from '@react-navigation/native';
import {
  Box,
  ButtonIcon,
  ButtonIconSize,
  ButtonSize,
  ButtonVariant,
  FontWeight,
  IconName,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { strings } from '../../../../../../locales/i18n';
import { setMoneyAccountSrpBackupBannerDismissed } from '../../../../../actions/user';
import BoxGlass from '../../../../../component-library/components-temp/BoxGlass';
import ButtonGlass from '../../../../../component-library/components-temp/ButtonGlass';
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
  isGlass?: boolean;
}

interface MoneySrpBackupBannerContentProps {
  isGlass: boolean;
  onBackUpNowPress: () => void;
  onDismissPress: () => void;
}

const MoneySrpBackupBannerContent = ({
  isGlass,
  onBackUpNowPress,
  onDismissPress,
}: MoneySrpBackupBannerContentProps): React.ReactElement => {
  const tw = useTailwind();

  return (
    <BoxGlass
      isGlass={isGlass}
      radiusClassName="rounded-2xl"
      hasSheen
      style={tw.style('flex-row items-start gap-4 pb-4 pl-4 pr-2 pt-3')}
      testID={MoneySrpBackupBannerTestIds.CONTAINER}
    >
      <Box className="flex-1">
        <Text
          variant={TextVariant.BodyMd}
          fontWeight={FontWeight.Medium}
          testID={MoneySrpBackupBannerTestIds.TITLE}
        >
          {strings('money.srp_backup_banner.title')}
        </Text>
        <Box className="mt-0.5">
          <Text
            variant={TextVariant.BodySm}
            color={TextColor.TextAlternative}
            testID={MoneySrpBackupBannerTestIds.DESCRIPTION}
          >
            {strings('money.srp_backup_banner.description')}
          </Text>
        </Box>
        <Box className="mt-4 items-start">
          <ButtonGlass
            isGlass={isGlass}
            size={ButtonSize.Md}
            variant={ButtonVariant.Primary}
            onPress={onBackUpNowPress}
            testID={MoneySrpBackupBannerTestIds.CTA_BUTTON}
          >
            {strings('money.srp_backup_banner.cta')}
          </ButtonGlass>
        </Box>
      </Box>
      <ButtonIcon
        className="-mt-1"
        iconName={IconName.Close}
        size={ButtonIconSize.Md}
        accessibilityLabel={strings('navigation.close')}
        onPress={onDismissPress}
        testID={MoneySrpBackupBannerTestIds.DISMISS_BUTTON}
      />
    </BoxGlass>
  );
};

const MoneySrpBackupBanner = ({
  analyticsContext,
  isGlass = false,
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
    dispatch(setMoneyAccountSrpBackupBannerDismissed(true));
  }, [dispatch, trackButtonClicked]);

  return (
    <MoneySrpBackupBannerContent
      isGlass={isGlass}
      onBackUpNowPress={handleBackUpNowPress}
      onDismissPress={handleDismissPress}
    />
  );
};

export default MoneySrpBackupBanner;
