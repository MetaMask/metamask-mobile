import React from 'react';
import { View, Linking } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { AppNavigationProp } from '../../../../../../core/NavigationService/types';
import { useSelector } from 'react-redux';
import {
  BannerAlert,
  BannerAlertSeverity,
  Button,
  ButtonVariant,
  ButtonSize,
  FontWeight,
  Text,
  TextButton,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { MetaMetricsEvents } from '../../../../../../core/Analytics';
import { strings } from '../../../../../../../locales/i18n';
import { LEARN_MORE_URL } from '../../../../../../constants/urls';
import { SecurityPrivacyViewSelectorsIDs } from '../../SecurityPrivacyView.testIds';
import { createStyles } from './styles';
import Routes from '../../../../../../constants/navigation/Routes';
import { useAnalytics } from '../../../../../../components/hooks/useAnalytics/useAnalytics';
import { hasMultipleHDKeyrings } from '../../../../../../selectors/keyringController';
import {
  selectSeedlessOnboardingAuthConnection,
  selectSeedlessOnboardingLoginFlow,
} from '../../../../../../selectors/seedlessOnboardingController';
import { capitalize } from '../../../../../../util/general';

interface IProtectYourWalletProps {
  srpBackedup: boolean;
  unbackedUpCount?: number;
  unbackedUpKeyringId?: string;
  unbackedUpWalletName?: string;
  hintText: string;
  toggleHint: () => void;
}

const ProtectYourWallet = ({
  srpBackedup,
  unbackedUpCount = srpBackedup ? 0 : 1,
  unbackedUpKeyringId,
  unbackedUpWalletName,
  hintText,
  toggleHint,
}: IProtectYourWalletProps) => {
  const { trackEvent, createEventBuilder } = useAnalytics();
  const styles = createStyles();
  const navigation = useNavigation<AppNavigationProp>();
  const shouldShowSRPList = useSelector(hasMultipleHDKeyrings);
  const authConnection = useSelector(selectSeedlessOnboardingAuthConnection);

  const openSRPQuiz = () => {
    navigation.navigate(Routes.SETTINGS.REVEAL_PRIVATE_CREDENTIAL, {
      shouldUpdateNav: true,
    });
  };

  const openSRPList = () => {
    trackEvent(
      createEventBuilder(
        MetaMetricsEvents.SECRET_RECOVERY_PHRASE_PICKER_CLICKED,
      )
        .addProperties({
          button_type: 'picker',
        })
        .build(),
    );
    navigation.navigate(Routes.MODAL.ROOT_MODAL_FLOW, {
      screen: Routes.SHEET.SELECT_SRP,
    });
  };

  const goToBackup = (): void => {
    if (unbackedUpKeyringId) {
      navigation.navigate(Routes.SET_PASSWORD_FLOW.MANUAL_BACKUP_STEP_1, {
        isNewWallet: true,
        settingsBackup: true,
        keyringId: unbackedUpKeyringId,
      });
    } else {
      navigation.navigate(Routes.ACCOUNT_BACKUP.STEP_1_B);
    }

    trackEvent(
      createEventBuilder(MetaMetricsEvents.WALLET_SECURITY_STARTED)
        .addProperties({
          source: 'Settings',
        })
        .build(),
    );
  };

  const onRevealPressed = () => {
    if (shouldShowSRPList) {
      openSRPList();
      return;
    }
    openSRPQuiz();
  };

  let oauthFlow = false;
  oauthFlow = !!useSelector(selectSeedlessOnboardingLoginFlow);
  const onProtectYourWalletPressed = () => {
    navigation.navigate('WalletRecovery');
  };

  return (
    <View style={[styles.setting, styles.firstSetting]}>
      <Text variant={TextVariant.BodyMd} fontWeight={FontWeight.Medium}>
        {strings('app_settings.protect_title')}
      </Text>
      <Text
        variant={TextVariant.BodySm}
        fontWeight={FontWeight.Medium}
        color={TextColor.TextAlternative}
        style={styles.desc}
      >
        {strings('app_settings.protect_desc')}
        {!oauthFlow && !srpBackedup ? (
          <Text
            variant={TextVariant.BodySm}
            fontWeight={FontWeight.Medium}
            color={TextColor.PrimaryDefault}
            onPress={() => Linking.openURL(LEARN_MORE_URL)}
          >
            {' '}
            {strings('app_settings.learn_more')}
          </Text>
        ) : (
          '.'
        )}
      </Text>

      {!oauthFlow &&
        (srpBackedup ? (
          <BannerAlert
            severity={BannerAlertSeverity.Success}
            title={strings('app_settings.seedphrase_backed_up')}
            description={
              hintText ? (
                <TextButton variant={TextVariant.BodySm} onPress={toggleHint}>
                  {strings('app_settings.view_hint')}
                </TextButton>
              ) : null
            }
            className="mt-4"
          />
        ) : (
          <BannerAlert
            severity={BannerAlertSeverity.Danger}
            title={
              unbackedUpCount >= 2
                ? strings('app_settings.wallets_not_backed_up', {
                    count: unbackedUpCount,
                  })
                : unbackedUpWalletName
                  ? strings('app_settings.wallet_not_backed_up', {
                      walletName: unbackedUpWalletName,
                    })
                  : strings('app_settings.seedphrase_not_backed_up')
            }
            className="mt-4"
          />
        ))}

      {!oauthFlow && !srpBackedup && (
        <Button
          isFullWidth
          variant={ButtonVariant.Primary}
          size={ButtonSize.Lg}
          onPress={goToBackup}
          style={styles.accessory}
        >
          {strings('app_settings.back_up_now')}
        </Button>
      )}
      {!oauthFlow && (srpBackedup || shouldShowSRPList) && (
        <Button
          isFullWidth
          variant={ButtonVariant.Secondary}
          size={ButtonSize.Lg}
          onPress={onRevealPressed}
          style={styles.accessory}
          testID={SecurityPrivacyViewSelectorsIDs.REVEAL_SEED_BUTTON}
        >
          {strings('reveal_credential.seed_phrase_title')}
        </Button>
      )}
      {oauthFlow && authConnection && (
        <BannerAlert
          severity={BannerAlertSeverity.Success}
          title={strings('app_settings.banner_social_login_enabled', {
            authConnection: capitalize(authConnection),
          })}
          className="mt-4"
        />
      )}
      {oauthFlow && (
        <Button
          isFullWidth
          variant={ButtonVariant.Primary}
          size={ButtonSize.Lg}
          onPress={onProtectYourWalletPressed}
          style={styles.accessory}
          testID={SecurityPrivacyViewSelectorsIDs.PROTECT_YOUR_WALLET}
        >
          {strings('app_settings.manage_recovery_method')}
        </Button>
      )}
    </View>
  );
};

export default ProtectYourWallet;
