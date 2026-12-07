import React, { useCallback, useMemo, useState } from 'react';
import { Pressable, ScrollView } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useSelector } from 'react-redux';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Box,
  BoxAlignItems,
  BoxFlexDirection,
  FontWeight,
  Icon,
  IconName,
  IconSize,
  SectionHeader,
  Text,
  TextColor,
  TextVariant,
  type TextProps,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import {
  PERPS_EVENT_PROPERTY,
  PERPS_EVENT_VALUE,
} from '@metamask/perps-controller';
import { strings } from '../../../../../../locales/i18n';
import HeaderStandardGlass from '../../../../../component-library/components-temp/HeaderStandardGlass';
import Routes from '../../../../../constants/navigation/Routes';
import { MetaMetricsEvents } from '../../../../../core/Analytics';
import type { AppNavigationProp } from '../../../../../core/NavigationService/types';
import { selectPerpsBrandRefreshEnabled } from '../../../../../selectors/featureFlagController/perpsBrandRefresh';
import { useAnalytics } from '../../../../hooks/useAnalytics/useAnalytics';
import { useSupportConsent } from '../../../../hooks/useSupportConsent';
import PerpsDefaultExchangeSheet from '../../components/PerpsDefaultExchangeSheet';
import PerpsMoreSection, {
  type PerpsMoreItem,
} from '../../components/PerpsMoreSection';
import PerpsProviderLogos from '../../components/PerpsProviderLogos';
import {
  PERPS_SETTINGS_LOCATION,
  PERPS_SETTINGS_SCREEN_TYPE,
} from '../../constants/perpsSettingsAnalytics';
import { getDefaultExchangeName } from '../../utils/defaultExchangeStats';
import { displayedDefaultExchange } from '../../utils/displayedDefaultExchange';
import {
  FEEDBACK_CONFIG,
  LEARN_MORE_CONFIG,
  SUPPORT_CONFIG,
} from '../../constants/perpsConfig';
import { usePerpsEventTracking } from '../../hooks/usePerpsEventTracking';
import { useSetPerpsDefaultExchange } from '../../hooks/useSetPerpsDefaultExchange';
import { PerpsSettingsViewSelectorsIDs } from '../../Perps.testIds';
import {
  selectPerpsFeedbackEnabledFlag,
  selectPerpsLighterProviderEnabledFlag,
} from '../../selectors/featureFlags';
import {
  selectPerpsDefaultProvider,
  selectPerpsHasExplicitDefaultProviderSelection,
} from '../../selectors/perpsController';

const SETTINGS_SECTION_TITLE_PROPS: Omit<Partial<TextProps>, 'children'> = {
  variant: TextVariant.BodySm,
  fontWeight: FontWeight.Medium,
  color: TextColor.TextAlternative,
};

const PerpsSettingsView = (): React.JSX.Element => {
  const tw = useTailwind();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<AppNavigationProp>();
  const analytics = useAnalytics();
  const { openSupportWithConsent } = useSupportConsent();
  const isBrandRefresh = useSelector(selectPerpsBrandRefreshEnabled);
  const isLighterEnabled = useSelector(selectPerpsLighterProviderEnabledFlag);
  const isFeedbackEnabled = useSelector(selectPerpsFeedbackEnabledFlag);
  const defaultProvider = useSelector(selectPerpsDefaultProvider);
  const hasExplicitSelection = useSelector(
    selectPerpsHasExplicitDefaultProviderSelection,
  );
  const setDefaultExchange = useSetPerpsDefaultExchange();
  const [isSheetOpen, setIsSheetOpen] = useState(false);

  usePerpsEventTracking({
    eventName: MetaMetricsEvents.PERPS_SCREEN_VIEWED,
    properties: {
      [PERPS_EVENT_PROPERTY.SCREEN_TYPE]: PERPS_SETTINGS_SCREEN_TYPE,
    },
  });

  const displayedProvider = displayedDefaultExchange(
    defaultProvider,
    hasExplicitSelection,
  );

  const navigateToContactSupport = useCallback(() => {
    openSupportWithConsent(
      (url) =>
        navigation.navigate(Routes.WEBVIEW.MAIN, {
          screen: Routes.WEBVIEW.SIMPLE,
          params: {
            url,
            title: strings(SUPPORT_CONFIG.TitleKey),
          },
        }),
      SUPPORT_CONFIG.Url,
      () => {
        analytics.trackEvent(
          analytics
            .createEventBuilder(MetaMetricsEvents.NAVIGATION_TAPS_GET_HELP)
            .build(),
        );
      },
    );
    analytics.trackEvent(
      analytics
        .createEventBuilder(MetaMetricsEvents.PERPS_UI_INTERACTION)
        .addProperties({
          [PERPS_EVENT_PROPERTY.INTERACTION_TYPE]:
            PERPS_EVENT_VALUE.INTERACTION_TYPE.CONTACT_SUPPORT,
          [PERPS_EVENT_PROPERTY.LOCATION]: PERPS_SETTINGS_LOCATION,
        })
        .build(),
    );
  }, [analytics, navigation, openSupportWithConsent]);

  const handleGiveFeedback = useCallback(() => {
    analytics.trackEvent(
      analytics
        .createEventBuilder(MetaMetricsEvents.PERPS_UI_INTERACTION)
        .addProperties({
          [PERPS_EVENT_PROPERTY.INTERACTION_TYPE]:
            PERPS_EVENT_VALUE.INTERACTION_TYPE.BUTTON_CLICKED,
          [PERPS_EVENT_PROPERTY.BUTTON_CLICKED]:
            PERPS_EVENT_VALUE.BUTTON_CLICKED.GIVE_FEEDBACK,
          [PERPS_EVENT_PROPERTY.BUTTON_LOCATION]: PERPS_SETTINGS_LOCATION,
        })
        .build(),
    );
    navigation.navigate(Routes.WEBVIEW.MAIN, {
      screen: Routes.WEBVIEW.SIMPLE,
      params: {
        url: FEEDBACK_CONFIG.Url,
        title: strings(FEEDBACK_CONFIG.TitleKey),
      },
    });
  }, [analytics, navigation]);

  const openTutorial = useCallback(() => {
    navigation.navigate(Routes.PERPS.TUTORIAL, {
      source: PERPS_SETTINGS_LOCATION,
    });
  }, [navigation]);

  const moreItems: PerpsMoreItem[] = useMemo(() => {
    const items: PerpsMoreItem[] = [
      {
        label: strings(SUPPORT_CONFIG.TitleKey),
        startIconName: IconName.Sms,
        onPress: () => navigateToContactSupport(),
        testID: PerpsSettingsViewSelectorsIDs.SUPPORT_BUTTON,
      },
    ];
    if (isFeedbackEnabled) {
      items.push({
        label: strings(FEEDBACK_CONFIG.TitleKey),
        startIconName: IconName.Mail,
        onPress: handleGiveFeedback,
        testID: PerpsSettingsViewSelectorsIDs.FEEDBACK_BUTTON,
      });
    }
    items.push({
      label: strings(LEARN_MORE_CONFIG.TitleKey),
      startIconName: IconName.Book,
      onPress: openTutorial,
      testID: PerpsSettingsViewSelectorsIDs.LEARN_MORE_BUTTON,
    });
    return items;
  }, [
    handleGiveFeedback,
    isFeedbackEnabled,
    navigateToContactSupport,
    openTutorial,
  ]);

  return (
    <Box
      twClassName="flex-1 bg-default"
      style={tw.style({ paddingTop: insets.top })}
      testID={PerpsSettingsViewSelectorsIDs.CONTAINER}
    >
      <HeaderStandardGlass
        isGlass={isBrandRefresh}
        isFloating={false}
        title={strings('perps.settings.title')}
        onBack={navigation.goBack}
        backButtonProps={{
          testID: PerpsSettingsViewSelectorsIDs.BACK,
        }}
      />
      <ScrollView>
        {isLighterEnabled ? (
          <>
            <SectionHeader
              title={strings('perps.settings.preferences')}
              titleProps={SETTINGS_SECTION_TITLE_PROPS}
            />
            <Box twClassName="px-4">
              <Pressable
                onPress={() => setIsSheetOpen(true)}
                accessibilityRole="button"
                testID={PerpsSettingsViewSelectorsIDs.DEFAULT_EXCHANGE}
                style={({ pressed }) =>
                  tw.style(
                    'rounded-2xl p-4',
                    pressed ? 'bg-muted-pressed' : 'bg-muted',
                  )
                }
              >
                <Box
                  flexDirection={BoxFlexDirection.Row}
                  alignItems={BoxAlignItems.Center}
                  gap={4}
                  twClassName="min-h-10"
                >
                  <Box twClassName="shrink-0">
                    <Text
                      variant={TextVariant.BodySm}
                      color={TextColor.TextAlternative}
                      numberOfLines={1}
                    >
                      {strings('perps.settings.default_exchange')}
                    </Text>
                  </Box>
                  <Box
                    flexDirection={BoxFlexDirection.Row}
                    alignItems={BoxAlignItems.Center}
                    gap={1}
                    twClassName="min-w-0 flex-1 justify-end"
                  >
                    <PerpsProviderLogos
                      providerIds={[displayedProvider]}
                      size={16}
                    />
                    <Text
                      variant={TextVariant.BodyMd}
                      fontWeight={FontWeight.Medium}
                      color={TextColor.TextDefault}
                      numberOfLines={1}
                      ellipsizeMode="tail"
                      twClassName="shrink"
                    >
                      {getDefaultExchangeName(displayedProvider)}
                    </Text>
                    <Icon
                      name={IconName.ArrowDown}
                      size={IconSize.Sm}
                      testID={
                        PerpsSettingsViewSelectorsIDs.DEFAULT_EXCHANGE_CHEVRON
                      }
                    />
                  </Box>
                </Box>
              </Pressable>
            </Box>
          </>
        ) : null}
        <PerpsMoreSection
          items={moreItems}
          titleProps={SETTINGS_SECTION_TITLE_PROPS}
        />
      </ScrollView>
      {isSheetOpen ? (
        <PerpsDefaultExchangeSheet
          selectedProviderId={displayedProvider}
          onClose={() => setIsSheetOpen(false)}
          onSave={setDefaultExchange}
          saveOnSelect
        />
      ) : null}
    </Box>
  );
};

export default PerpsSettingsView;
