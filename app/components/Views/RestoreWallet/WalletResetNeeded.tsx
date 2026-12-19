import React, { useCallback, useEffect, useMemo } from 'react';
import { View, ScrollView } from 'react-native';
import { strings } from '../../../../locales/i18n';
import { createStyles } from './styles';
import Text, {
  TextVariant,
} from '../../../component-library/components/Texts/Text';
import { Button, ButtonVariant } from '@metamask/design-system-react-native';
import { createNavigationDetails } from '../../../util/navigation/navUtils';
import Routes from '../../../constants/navigation/Routes';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAppThemeFromContext } from '../../../util/theme';
import Icon, {
  IconName,
  IconSize,
} from '../../../component-library/components/Icons/Icon';
import { useNavigation, StackActions } from '@react-navigation/native';
import type { AppNavigationProp } from '../../../core/NavigationService/types';
import { createRestoreWalletNavDetails } from './RestoreWallet';
import { MetaMetricsEvents } from '../../../core/Analytics';
import generateDeviceAnalyticsMetaData from '../../../util/metrics';
import { useAnalytics } from '../../../components/hooks/useAnalytics/useAnalytics';

export const createWalletResetNeededNavDetails = createNavigationDetails(
  Routes.VAULT_RECOVERY.WALLET_RESET_NEEDED,
);

const WalletResetNeeded = () => {
  const { colors } = useAppThemeFromContext();
  const { trackEvent, createEventBuilder } = useAnalytics();
  const styles = createStyles(colors);

  const navigation = useNavigation<AppNavigationProp>();

  const deviceMetaData = useMemo(() => generateDeviceAnalyticsMetaData(), []);

  useEffect(() => {
    trackEvent(
      createEventBuilder(
        MetaMetricsEvents.VAULT_CORRUPTION_WALLET_RESET_NEEDED_SCREEN_VIEWED,
      )
        .addProperties({ ...deviceMetaData })
        .build(),
    );
  }, [trackEvent, deviceMetaData, createEventBuilder]);

  const handleCreateNewWallet = useCallback(() => {
    trackEvent(
      createEventBuilder(
        MetaMetricsEvents.VAULT_CORRUPTION_WALLET_RESET_NEEDED_CREATE_NEW_WALLET_BUTTON_PRESSED,
      )
        .addProperties({ ...deviceMetaData })
        .build(),
    );
    navigation.navigate(Routes.MODAL.ROOT_MODAL_FLOW, {
      screen: Routes.MODAL.DELETE_WALLET,
    });
  }, [deviceMetaData, navigation, trackEvent, createEventBuilder]);

  const handleTryAgain = useCallback(() => {
    trackEvent(
      createEventBuilder(
        MetaMetricsEvents.VAULT_CORRUPTION_WALLET_RESET_NEEDED_TRY_AGAIN_BUTTON_PRESSED,
      )
        .addProperties({ ...deviceMetaData })
        .build(),
    );
    navigation.dispatch(
      StackActions.replace(
        ...createRestoreWalletNavDetails({
          previousScreen: Routes.VAULT_RECOVERY.WALLET_RESET_NEEDED,
        }),
      ),
    );
  }, [deviceMetaData, navigation, trackEvent, createEventBuilder]);

  return (
    <SafeAreaView style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.images}>
          <Icon
            name={IconName.Danger}
            size={IconSize.XXL}
            color={colors.error.default}
          />
        </View>
        <Text variant={TextVariant.HeadingLG} style={styles.title}>
          {strings('new_wallet_needed.new_wallet_needed_title')}
        </Text>
        <Text variant={TextVariant.BodyMD} style={styles.description}>
          {strings('new_wallet_needed.new_wallet_needed_description_part_one')}
        </Text>
        <Text variant={TextVariant.BodyMD} style={styles.description}>
          {strings('new_wallet_needed.new_wallet_needed_description_part_two')}
        </Text>
        <Text variant={TextVariant.BodyMD} style={styles.description}>
          {strings(
            'new_wallet_needed.new_wallet_needed_description_part_three',
          )}
        </Text>
      </ScrollView>
      <View style={styles.actionButtonWrapper}>
        <Button
          variant={ButtonVariant.Primary}
          isFullWidth
          className="my-2"
          onPress={handleTryAgain}
        >
          {strings(
            'new_wallet_needed.new_wallet_needed_create_try_again_action',
          )}
        </Button>
        <Button
          variant={ButtonVariant.Secondary}
          isFullWidth
          className="my-2"
          onPress={handleCreateNewWallet}
        >
          {strings(
            'new_wallet_needed.new_wallet_needed_create_new_wallet_action',
          )}
        </Button>
      </View>
    </SafeAreaView>
  );
};

export default React.memo(WalletResetNeeded);
