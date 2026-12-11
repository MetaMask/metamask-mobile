import React, { useCallback, useState } from 'react';
import { ScrollView } from 'react-native';
import {
  BottomSheet,
  BottomSheetHeader,
  Box,
  Button,
  ButtonSize,
  ButtonVariant,
  Text,
  TextColor,
  TextVariant,
  toast,
} from '@metamask/design-system-react-native';
import { useNavigation } from '@react-navigation/native';
import type { AppNavigationProp } from '../../../../core/NavigationService/types';
import { SafeAreaView } from 'react-native-safe-area-context';

import { strings } from '../../../../../locales/i18n';
import { useTheme } from '../../../../util/theme';
import { useParams } from '../../../../util/navigation/navUtils';
import { useStyles } from '../../../../component-library/hooks';
import styleSheet from './DeveloperOptions.styles';
import { DeveloperOptionsSelectorsIDs } from './DeveloperOptions.testIds';
import SentryTest from './SentryTest';
import HapticsDeveloperOptionsSection from './HapticsDeveloperOptionsSection';
import ToastDeveloperOptionsSection from './ToastDeveloperOptionsSection';
import ToastOverlayChecksSection from './ToastOverlayChecksSection';
import IdentityDeveloperOptionsSection from './IdentityDeveloperOptionsSection';
import ProfileMetricsDeveloperOptionsSection from './ProfileMetricsDeveloperOptionsSection';
import SubscriptionDeveloperOptionsSection from './SubscriptionDeveloperOptionsSection';
import { PerpsDeveloperOptionsSection } from '../../../UI/Perps/components/PerpsDeveloperOptionsSection/PerpsDeveloperOptionsSection';
import { useSelector } from 'react-redux';
import { selectPerpsEnabledFlag } from '../../../UI/Perps';
// eslint-disable-next-line import-x/no-restricted-paths -- TODO(ADR-0020): route-isolation backlog
import { ConfirmationsDeveloperOptions } from '../../confirmations/components/developer/confirmations-developer-options';
import { selectIsMusdConversionFlowEnabledFlag } from '../../../UI/Earn/selectors/featureFlags';
import { MusdDeveloperOptionsSection } from '../../../UI/Earn/components/MusdDeveloperOptionsSection';
import { CardDeveloperOptionsSection } from '../../../UI/Card/components/CardDeveloperOptionsSection';
import { selectMoneyEnableMoneyAccountFlag } from '../../../UI/Money/selectors/featureFlags';
import { MoneyUiDeveloperOptionsSection } from '../../../UI/Money/components/MoneyUiDeveloperOptionsSection';
import { MpcMoneyDeveloperOptionsSection } from '../../../UI/Money/components/MpcMoneyDeveloperOptionsSection';
import {
  isMpcMoneyKeyringBuildEnabled,
  isWatchOnlyAccountsBuildEnabled,
} from '../../../../constants/featureFlags';
import NotificationsDeveloperOptionsSection from '../../../UI/Notification/DeveloperOptionsSection/NotificationsDeveloperOptionsSection';
// eslint-disable-next-line import-x/no-restricted-paths -- TODO(ADR-0020): route-isolation backlog
import SocialLeaderboardDeveloperOptionsSection from '../../SocialLeaderboard/components/SocialLeaderboardDeveloperOptionsSection/SocialLeaderboardDeveloperOptionsSection';
import { selectSocialLeaderboardEnabled } from '../../../../selectors/featureFlagController/socialLeaderboard';
import NewWalletDeveloperOptionsSection from './NewWalletDeveloperOptionsSection';
import WatchOnlyDeveloperOptionsSection from './WatchOnlyDeveloperOptionsSection';
import HeaderStandardGlass from '../../../../component-library/components-temp/HeaderStandardGlass';
import { selectGlassHeadersEnabled } from '../../../../selectors/featureFlagController/glassHeaders';

/**
 * Only enabled when bundled with `INCLUDE_SAMPLE_FEATURE=true` (a local
 * opt-in; no build in builds.yml sets it); otherwise this is
 * dead-code-eliminated.
 */
const SampleFeatureDevSettingsEntryPoint: React.FC =
  process.env.INCLUDE_SAMPLE_FEATURE === 'true'
    ? // eslint-disable-next-line @typescript-eslint/no-require-imports, global-require -- intentional dead-code-eliminated lazy load; keeps the sample feature out of prod bundles
      require('../../../../features/SampleFeature/components/views/SampleFeatureDevSettingsEntryPoint/SampleFeatureDevSettingsEntryPoint')
        .default
    : () => null;

const DeveloperOptions = () => {
  const isGlassHeader = useSelector(selectGlassHeadersEnabled) === true;
  const navigation = useNavigation<AppNavigationProp>();
  const params = useParams<{ isFullScreenModal: boolean }>();
  const isFullScreenModal = params?.isFullScreenModal;

  const theme = useTheme();
  const { styles } = useStyles(styleSheet, { theme });

  const isPerpsEnabled = useSelector(selectPerpsEnabledFlag);
  const isMusdConversionEnabled = useSelector(
    selectIsMusdConversionFlowEnabledFlag,
  );
  const isMoneyAccountEnabled = useSelector(selectMoneyEnableMoneyAccountFlag);
  const isSocialLeaderboardEnabled = useSelector(
    selectSocialLeaderboardEnabled,
  );
  const [isToastOverlaySheetOpen, setIsToastOverlaySheetOpen] = useState(false);

  const handleBack = useCallback(() => {
    navigation.goBack();
  }, [navigation]);

  const handleClose = useCallback(() => {
    navigation.goBack();
  }, [navigation]);

  return (
    <SafeAreaView
      edges={{ bottom: 'additive' }}
      style={styles.wrapper}
      testID={DeveloperOptionsSelectorsIDs.CONTAINER}
    >
      <HeaderStandardGlass
        isGlass={isGlassHeader}
        isFloating={false}
        title={strings('app_settings.developer_options.title')}
        onBack={isFullScreenModal ? undefined : handleBack}
        onClose={isFullScreenModal ? handleClose : undefined}
        includesTopInset
        testID={DeveloperOptionsSelectorsIDs.HEADER}
        {...(isFullScreenModal
          ? {
              closeButtonProps: {
                testID: DeveloperOptionsSelectorsIDs.CLOSE_BUTTON,
              },
            }
          : {
              backButtonProps: {
                testID: DeveloperOptionsSelectorsIDs.BACK_BUTTON,
              },
            })}
      />
      <ScrollView contentContainerStyle={styles.contentContainer}>
        <ToastDeveloperOptionsSection />
        <ToastOverlayChecksSection
          onOpenDesignSystemBottomSheet={() => setIsToastOverlaySheetOpen(true)}
        />
        <SentryTest />
        <SampleFeatureDevSettingsEntryPoint />
        {isPerpsEnabled && <PerpsDeveloperOptionsSection />}
        <ConfirmationsDeveloperOptions />
        {isMusdConversionEnabled && <MusdDeveloperOptionsSection />}
        {isMoneyAccountEnabled && <MoneyUiDeveloperOptionsSection />}
        {isMpcMoneyKeyringBuildEnabled() && <MpcMoneyDeveloperOptionsSection />}
        <CardDeveloperOptionsSection />
        <IdentityDeveloperOptionsSection />
        <ProfileMetricsDeveloperOptionsSection />
        <SubscriptionDeveloperOptionsSection />
        <NotificationsDeveloperOptionsSection />
        {isSocialLeaderboardEnabled && (
          <SocialLeaderboardDeveloperOptionsSection />
        )}
        {isWatchOnlyAccountsBuildEnabled() && (
          <WatchOnlyDeveloperOptionsSection />
        )}
        <HapticsDeveloperOptionsSection />
        <NewWalletDeveloperOptionsSection />
      </ScrollView>
      {isToastOverlaySheetOpen && (
        <BottomSheet
          goBack={() => setIsToastOverlaySheetOpen(false)}
          onClose={() => setIsToastOverlaySheetOpen(false)}
        >
          <BottomSheetHeader onClose={() => setIsToastOverlaySheetOpen(false)}>
            Design System BottomSheet
          </BottomSheetHeader>
          <Box className="gap-4 p-4">
            <Text
              color={TextColor.TextAlternative}
              variant={TextVariant.BodyMd}
            >
              The persistent toast should remain visible above this sheet.
            </Text>
          </Box>
        </BottomSheet>
      )}
    </SafeAreaView>
  );
};

export default DeveloperOptions;
