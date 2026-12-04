import { Alert, Linking, Switch, View } from 'react-native';
import {
  META_METRICS_DATA_MARKETING_SECTION,
  META_METRICS_SECTION,
} from '../../SecuritySettings.constants';
import {
  FontWeight,
  Text,
  TextColor,
  TextButton,
  TextVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../../../locales/i18n';
import { SecurityPrivacyViewSelectorsIDs } from '../../SecurityPrivacyView.testIds';
import { HOW_TO_MANAGE_METRAMETRICS_SETTINGS } from '../../../../../../constants/urls';
import React, { useEffect, useState } from 'react';
import createStyles from '../../SecuritySettings.styles';
import generateDeviceAnalyticsMetaData, {
  UserSettingsAnalyticsMetaData as generateUserSettingsAnalyticsMetaData,
} from '../../../../../../util/metrics';
import { MetaMetricsEvents } from '../../../../../../core/Analytics';
import { setDataCollectionForMarketing } from '../../../../../../actions/security';
import Routes from '../../../../../../constants/navigation/Routes';
import { analytics } from '../../../../../../util/analytics/analytics';
import { AnalyticsEventBuilder } from '../../../../../../util/analytics/AnalyticsEventBuilder';
import { useDispatch, useSelector } from 'react-redux';
import { useNavigation } from '@react-navigation/native';
import type { AppNavigationProp } from '../../../../../../core/NavigationService/types';
import { UserProfileProperty } from '../../../../../../util/metrics/UserSettingsAnalyticsMetaData/UserProfileAnalyticsMetaData.types';
import { RootState } from '../../../../../../reducers';
import { useAutoSignIn } from '../../../../../../util/identity/hooks/useAuthentication';
import { updateCachedConsent } from '../../../../../../util/trace';
import OAuthService from '../../../../../../core/OAuthService/OAuthService';
import Logger from '../../../../../../util/Logger';
import { selectSeedlessOnboardingLoginFlow } from '../../../../../../selectors/seedlessOnboardingController';
import { selectOnboardingAccountType } from '../../../../../../selectors/onboarding';
import { storePna25Acknowledged } from '../../../../../../actions/legalNotices';
import { selectIsPna25Acknowledged } from '../../../../../../selectors/legalNotices';
import { useStyles } from '../../../../../../component-library/hooks/useStyles';

interface MetaMetricsAndDataCollectionSectionProps {
  hideMarketingSection?: boolean;
  analyticsLocation?: 'settings' | 'onboarding_default_settings';
  /** Ref to the MetaMetrics sub-section, used as a scroll target. */
  metaMetricsRef?: React.Ref<View>;
  /** Ref to the marketing data collection sub-section, used as a scroll target. */
  dataCollectionRef?: React.Ref<View>;
  /** Fires when the MetaMetrics sub-section lays out, including after the screen transition. */
  onMetaMetricsLayout?: () => void;
  /** Fires when the marketing sub-section lays out, including after the screen transition. */
  onDataCollectionLayout?: () => void;
}

const MetaMetricsAndDataCollectionSection: React.FC<
  MetaMetricsAndDataCollectionSectionProps
> = ({
  hideMarketingSection = false,
  analyticsLocation = 'settings',
  metaMetricsRef,
  dataCollectionRef,
  onMetaMetricsLayout,
  onDataCollectionLayout,
}) => {
  const { styles, theme } = useStyles(createStyles, {});
  const { colors } = theme;
  const [analyticsEnabled, setAnalyticsEnabled] = useState(false);
  const dispatch = useDispatch();
  const isDataCollectionForMarketingEnabled = useSelector(
    // TODO: Replace "any" with type
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (state: any) => state.security.dataCollectionForMarketing,
  );
  const navigation = useNavigation<AppNavigationProp>();
  const { autoSignIn } = useAutoSignIn();

  const isBasicFunctionalityEnabled = useSelector(
    (state: RootState) => state?.settings?.basicFunctionalityEnabled,
  );

  const accountType = useSelector(selectOnboardingAccountType);

  const isSeedlessOnboardingLoginFlow = useSelector(
    selectSeedlessOnboardingLoginFlow,
  );

  const isPna25Acknowledged = useSelector(selectIsPna25Acknowledged);

  useEffect(() => {
    if (!isBasicFunctionalityEnabled) {
      analytics.optOut().catch(() => {
        // Error already logged in optOut
      });
      setAnalyticsEnabled(false);
      updateCachedConsent(false);
      dispatch(setDataCollectionForMarketing(false));
      return;
    }

    autoSignIn();
    setAnalyticsEnabled(analytics.isEnabled());
    updateCachedConsent(analytics.isEnabled());
  }, [setAnalyticsEnabled, autoSignIn, isBasicFunctionalityEnabled, dispatch]);

  const toggleMetricsOptIn = async (metricsEnabled: boolean) => {
    if (metricsEnabled) {
      const consolidatedTraits = {
        ...generateDeviceAnalyticsMetaData(),
        ...generateUserSettingsAnalyticsMetaData(),
      };
      await analytics.optIn();

      setAnalyticsEnabled(true);
      updateCachedConsent(true);

      analytics.identify(consolidatedTraits);
      analytics.trackEvent(
        AnalyticsEventBuilder.createEventBuilder(
          MetaMetricsEvents.METRICS_OPT_IN,
        )
          .addProperties({
            updated_after_onboarding: true,
            location: analyticsLocation,
            ...(accountType && { account_type: accountType }),
          })
          .build(),
      );
      analytics.trackEvent(
        AnalyticsEventBuilder.createEventBuilder(
          MetaMetricsEvents.ANALYTICS_PREFERENCE_SELECTED,
        )
          .addProperties({
            is_metrics_opted_in: true,
            updated_after_onboarding: true,
            location: analyticsLocation,
            ...(accountType && { account_type: accountType }),
          })
          .build(),
      );

      // If user has not acknowledged PNA25 and is enabling metrics
      // we count this as an acknowledgement of PNA25
      // and the PNA25 notice is not shown to them
      if (!isPna25Acknowledged) {
        dispatch(storePna25Acknowledged());
      }
    } else {
      // Track opt-out event before calling optOut() to ensure it gets sent
      analytics.trackEvent(
        AnalyticsEventBuilder.createEventBuilder(
          MetaMetricsEvents.METRICS_OPT_OUT,
        )
          .addProperties({
            updated_after_onboarding: true,
            location: analyticsLocation,
            ...(accountType && { account_type: accountType }),
          })
          .build(),
      );

      await analytics.optOut();
      setAnalyticsEnabled(false);
      updateCachedConsent(false);

      Alert.alert(
        strings('app_settings.metametrics_opt_out'),
        strings('app_settings.metametrics_restart_required'),
      );
    }
  };

  const addMarketingConsentToTraits = (marketingOptIn: boolean) => {
    analytics.identify({
      [UserProfileProperty.HAS_MARKETING_CONSENT]: marketingOptIn,
    });
    analytics.trackEvent(
      AnalyticsEventBuilder.createEventBuilder(
        MetaMetricsEvents.ANALYTICS_PREFERENCE_SELECTED,
      )
        .addProperties({
          [UserProfileProperty.HAS_MARKETING_CONSENT]: marketingOptIn,
          updated_after_onboarding: true,
          location: 'settings',
        })
        .build(),
    );
  };

  const toggleDataCollectionForMarketing = (value: boolean) => {
    if (!value) {
      navigation.navigate(Routes.MODAL.ROOT_MODAL_FLOW, {
        screen: Routes.SHEET.DATA_COLLECTION,
      });
    }

    if (analyticsEnabled) {
      addMarketingConsentToTraits(value);
    }

    dispatch(setDataCollectionForMarketing(value));

    // Social-login wallets also store marketing consent server-side so the
    // auth service can create the HubSpot contact for email marketing and
    // learn of opt-outs. A failed sync keeps the local decision; only reads
    // that would overwrite the local choice are gone.
    if (isSeedlessOnboardingLoginFlow) {
      OAuthService.updateMarketingOptInStatus(value).catch((error) => {
        Logger.error(error as Error);
      });
    }
  };

  const renderMetaMetricsSection = () => (
    <View
      ref={metaMetricsRef}
      style={styles.halfSetting}
      testID={META_METRICS_SECTION}
      onLayout={onMetaMetricsLayout}
    >
      <View style={styles.titleContainer}>
        <Text
          variant={TextVariant.BodyMd}
          fontWeight={FontWeight.Medium}
          style={styles.title}
        >
          {strings('app_settings.metametrics_title')}
        </Text>
        <View style={styles.switchElement}>
          <Switch
            disabled={!isBasicFunctionalityEnabled}
            value={analyticsEnabled}
            onValueChange={toggleMetricsOptIn}
            trackColor={{
              true: colors.primary.default,
              false: colors.border.muted,
            }}
            thumbColor={theme.brandColors.white}
            style={styles.switch}
            ios_backgroundColor={colors.border.muted}
            testID={SecurityPrivacyViewSelectorsIDs.METAMETRICS_SWITCH}
          />
        </View>
      </View>
      <Text
        variant={TextVariant.BodySm}
        fontWeight={FontWeight.Medium}
        color={TextColor.TextAlternative}
        style={styles.desc}
      >
        {strings('app_settings.metametrics_description')}{' '}
        <TextButton
          variant={TextVariant.BodySm}
          onPress={() => Linking.openURL(HOW_TO_MANAGE_METRAMETRICS_SETTINGS)}
        >
          {strings('app_settings.learn_more')}
        </TextButton>
      </Text>
    </View>
  );

  const renderDataCollectionSection = () => (
    <View
      ref={dataCollectionRef}
      style={styles.halfSetting}
      testID={META_METRICS_DATA_MARKETING_SECTION}
      onLayout={onDataCollectionLayout}
    >
      <View style={styles.titleContainer}>
        <Text
          variant={TextVariant.BodyMd}
          fontWeight={FontWeight.Medium}
          style={styles.title}
        >
          {strings('app_settings.data_collection_title')}
        </Text>
        <View style={styles.switchElement}>
          <Switch
            disabled={!isBasicFunctionalityEnabled}
            value={isDataCollectionForMarketingEnabled}
            onValueChange={toggleDataCollectionForMarketing}
            trackColor={{
              true: colors.primary.default,
              false: colors.border.muted,
            }}
            thumbColor={theme.brandColors.white}
            style={styles.switch}
            ios_backgroundColor={colors.border.muted}
            testID={SecurityPrivacyViewSelectorsIDs.DATA_COLLECTION_SWITCH}
          />
        </View>
      </View>
      <Text
        variant={TextVariant.BodySm}
        fontWeight={FontWeight.Medium}
        color={TextColor.TextAlternative}
        style={styles.desc}
      >
        {strings('app_settings.data_collection_description')}
      </Text>
    </View>
  );

  return (
    <>
      {renderMetaMetricsSection()}
      {!hideMarketingSection && renderDataCollectionSection()}
    </>
  );
};

export default React.memo(MetaMetricsAndDataCollectionSection);
