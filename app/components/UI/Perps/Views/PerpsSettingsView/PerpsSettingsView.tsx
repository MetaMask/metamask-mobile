import React, { useEffect, useState } from 'react';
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
import { PERPS_EVENT_PROPERTY } from '@metamask/perps-controller';
import { strings } from '../../../../../../locales/i18n';
import HeaderStandardGlass from '../../../../../component-library/components-temp/HeaderStandardGlass';
import { MetaMetricsEvents } from '../../../../../core/Analytics';
import { selectPerpsBrandRefreshEnabled } from '../../../../../selectors/featureFlagController/perpsBrandRefresh';
import PerpsDefaultExchangeSheet from '../../components/PerpsDefaultExchangeSheet';
import PerpsMoreSection from '../../components/PerpsMoreSection';
import PerpsProviderLogos from '../../components/PerpsProviderLogos';
import { PERPS_SETTINGS_SCREEN_TYPE } from '../../constants/perpsSettingsAnalytics';
import { getDefaultExchangeName } from '../../utils/defaultExchangeStats';
import { displayedDefaultExchange } from '../../utils/displayedDefaultExchange';
import { usePerpsEventTracking } from '../../hooks/usePerpsEventTracking';
import { usePerpsMoreItems } from '../../hooks/usePerpsMoreItems';
import { usePerpsProvider } from '../../hooks/usePerpsProvider';
import { useSetPerpsDefaultExchange } from '../../hooks/useSetPerpsDefaultExchange';
import { PerpsSettingsViewSelectorsIDs } from '../../Perps.testIds';
import {
  selectPerpsDefaultProvider,
  selectPerpsHasExplicitDefaultProviderSelection,
} from '../../selectors/perpsController';

const SETTINGS_SECTION_TITLE_PROPS: Omit<Partial<TextProps>, 'children'> = {
  variant: TextVariant.BodySm,
  fontWeight: FontWeight.Medium,
  color: TextColor.TextAlternative,
};

const PerpsSettingsView = (): React.JSX.Element | null => {
  const tw = useTailwind();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation();
  const isBrandRefresh = useSelector(selectPerpsBrandRefreshEnabled);
  const { isMultiProviderEnabled } = usePerpsProvider();
  const moreItems = usePerpsMoreItems({
    buttonLocation: PERPS_SETTINGS_SCREEN_TYPE,
    testIDs: {
      support: PerpsSettingsViewSelectorsIDs.SUPPORT_BUTTON,
      feedback: PerpsSettingsViewSelectorsIDs.FEEDBACK_BUTTON,
      learnMore: PerpsSettingsViewSelectorsIDs.LEARN_MORE_BUTTON,
    },
  });
  const defaultProvider = useSelector(selectPerpsDefaultProvider);
  const hasExplicitSelection = useSelector(
    selectPerpsHasExplicitDefaultProviderSelection,
  );
  const setDefaultExchange = useSetPerpsDefaultExchange();
  const [isSheetOpen, setIsSheetOpen] = useState(false);

  usePerpsEventTracking({
    eventName: MetaMetricsEvents.PERPS_SCREEN_VIEWED,
    conditions: [isMultiProviderEnabled],
    properties: {
      [PERPS_EVENT_PROPERTY.SCREEN_TYPE]: PERPS_SETTINGS_SCREEN_TYPE,
    },
  });

  const displayedProvider = displayedDefaultExchange(
    defaultProvider,
    hasExplicitSelection,
  );

  // Settings only exists while the Lighter multi-provider flag is on.
  useEffect(() => {
    if (!isMultiProviderEnabled) {
      navigation.goBack();
    }
  }, [isMultiProviderEnabled, navigation]);

  if (!isMultiProviderEnabled) {
    return null;
  }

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
