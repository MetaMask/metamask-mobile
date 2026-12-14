import { Alert, Linking, Switch, View } from 'react-native';
import { selectMarketingConsent } from '../../../../../../selectors/analyticsController';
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
import React, { useEffect, useRef, useState } from 'react';
import createStyles from '../../SecuritySettings.styles';
import generateDeviceAnalyticsMetaData, {
  UserSettingsAnalyticsMetaData as generateUserSettingsAnalyticsMetaData,
} from '../../../../../../util/metrics';
import { MetaMetricsEvents } from '../../../../../../core/Analytics';
import { ensureError } from '../../../../../../util/errorUtils';
import Logger from '../../../../../../util/Logger';
import { analytics } from '../../../../../../util/analytics/analytics';
import { AnalyticsEventBuilder } from '../../../../../../util/analytics/AnalyticsEventBuilder';
import { useDispatch, useSelector } from 'react-redux';
import { UserProfileProperty } from '../../../../../../util/metrics/UserSettingsAnalyticsMetaData/UserProfileAnalyticsMetaData.types';
import { RootState } from '../../../../../../reducers';
import { useAutoSignIn } from '../../../../../../util/identity/hooks/useAuthentication';
import { updateCachedConsent } from '../../../../../../util/trace';
import OAuthService from '../../../../../../core/OAuthService/OAuthService';
import { selectSeedlessOnboardingLoginFlow } from '../../../../../../selectors/seedlessOnboardingController';
import { selectOnboardingAccountType } from '../../../../../../selectors/onboarding';
import { storePna25Acknowledged } from '../../../../../../actions/legalNotices';
import { selectIsPna25Acknowledged } from '../../../../../../selectors/legalNotices';
import { useStyles } from '../../../../../../component-library/hooks/useStyles';
import Engine from '../../../../../../core/Engine';
import { selectIsSignedIn } from '../../../../../../selectors/identity';
import MarketingConsentSheet from '../../../../../UI/MarketingConsentSheet/MarketingConsentSheet';

export const MARKETING_CONSENT_OPT_OUT_SHEET_TEST_ID =
  'marketing-consent-opt-out-sheet';

interface MetaMetricsAndDataCollectionSectionProps {
  hideMarketingSection?: boolean;
  analyticsLocation?: 'settings' | 'onboarding_default_settings';
  /** Ref to the MetaMetrics sub-section, used as a scroll target. */
  metaMetricsRef?: React.Ref<View>;
  /** Ref to the marketing data collection sub-section, used as a scroll target. */
  dataCollectionRef?: React.Ref<View>;
  /** Rendered between the MetaMetrics and the marketing sub-sections. */
  children?: React.ReactNode;
}

const MetaMetricsAndDataCollectionSection: React.FC<
  MetaMetricsAndDataCollectionSectionProps
> = ({
  hideMarketingSection = false,
  analyticsLocation = 'settings',
  metaMetricsRef,
  dataCollectionRef,
  children,
}) => {
  const { styles, theme } = useStyles(createStyles, {});
  const { colors } = theme;
  const [analyticsEnabled, setAnalyticsEnabled] = useState(false);
  const [isOptOutSheetVisible, setIsOptOutSheetVisible] = useState(false);
  const [isUpdatingMarketingConsent, setIsUpdatingMarketingConsent] =
    useState(false);
  const isUpdatingMarketingConsentRef = useRef(false);
  const isSignedIn = useSelector(selectIsSignedIn);
  const dispatch = useDispatch();
  const isDataCollectionForMarketingEnabled = useSelector(
    selectMarketingConsent,
  );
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
      // Marketing consent is synced across devices, so a device-local Basic
      // Functionality switch only disables the toggle and never revokes it.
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

  // The "Updates and rewards" channels live in AUS, so only a signed-in user
  // can have them on.
  const hasMarketingNotificationsOn = async () => {
    if (!isSignedIn) {
      return false;
    }
    try {
      const preferences = await Engine.controllerMessenger.call(
        'AuthenticatedUserStorageService:getNotificationPreferences',
      );
      return (
        preferences?.marketing?.pushNotificationsEnabled === true ||
        preferences?.marketing?.inAppNotificationsEnabled === true
      );
    } catch {
      // Unknown: the opt-out turns the channels off in AUS anyway.
      return false;
    }
  };

  // Confirming saves the opt-out to AUS, which also turns the "Updates and
  // rewards" channels off. A failed save keeps the sheet open.
  const confirmMarketingOptOut = async () => {
    await Engine.controllerMessenger.call(
      'MarketingConsentSyncService:setMarketingConsent',
      false,
    );
    if (analyticsEnabled) {
      addMarketingConsentToTraits(false);
    }
    if (isSeedlessOnboardingLoginFlow) {
      OAuthService.updateMarketingOptInStatus(false).catch((error) => {
        Logger.error(ensureError(error));
      });
    }
  };

  const toggleDataCollectionForMarketing = async (value: boolean) => {
    if (isUpdatingMarketingConsentRef.current) {
      return;
    }
    isUpdatingMarketingConsentRef.current = true;
    setIsUpdatingMarketingConsent(true);

    try {
      if (!value) {
        const channelsOn = await hasMarketingNotificationsOn();
        if (channelsOn) {
          setIsOptOutSheetVisible(true);
          return;
        }
      }

      try {
        await Engine.controllerMessenger.call(
          'MarketingConsentSyncService:setMarketingConsent',
          value,
        );
      } catch (error) {
        Logger.error(ensureError(error), 'Failed to save marketing consent');
        return;
      }

      if (analyticsEnabled) {
        addMarketingConsentToTraits(value);
      }

      // Social-login wallets also store marketing consent server-side so the
      // auth service can create the HubSpot contact for email marketing and
      // learn of opt-outs. A failed sync keeps the local decision; only reads
      // that would overwrite the local choice are gone.
      if (isSeedlessOnboardingLoginFlow) {
        OAuthService.updateMarketingOptInStatus(value).catch((error) => {
          Logger.error(ensureError(error));
        });
      }
    } finally {
      isUpdatingMarketingConsentRef.current = false;
      setIsUpdatingMarketingConsent(false);
    }
  };

  const renderMetaMetricsSection = () => (
    <View
      ref={metaMetricsRef}
      style={styles.halfSetting}
      testID={META_METRICS_SECTION}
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
            disabled={
              !isBasicFunctionalityEnabled || isUpdatingMarketingConsent
            }
            value={isDataCollectionForMarketingEnabled === true}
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
      {children}
      {!hideMarketingSection && (
        <>
          <Text variant={TextVariant.HeadingMd} style={styles.subHeading}>
            {strings('app_settings.marketing_subheading')}
          </Text>
          {renderDataCollectionSection()}
        </>
      )}
      {isOptOutSheetVisible ? (
        <MarketingConsentSheet
          title={strings('marketing_consent_sheet.opt_out_title')}
          description={
            <Text
              variant={TextVariant.BodyMd}
              color={TextColor.TextAlternative}
            >
              {strings('marketing_consent_sheet.opt_out_description')}
            </Text>
          }
          confirmLabel={strings('marketing_consent_sheet.opt_out_confirm')}
          onConfirm={confirmMarketingOptOut}
          onDismiss={() => setIsOptOutSheetVisible(false)}
          testID={MARKETING_CONSENT_OPT_OUT_SHEET_TEST_ID}
        />
      ) : null}
    </>
  );
};

export default React.memo(MetaMetricsAndDataCollectionSection);
