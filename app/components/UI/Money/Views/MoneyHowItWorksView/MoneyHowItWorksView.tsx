import React, { useCallback } from 'react';
import { ScrollView, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { AppNavigationProp } from '../../../../../core/NavigationService/types';
import {
  Box,
  BoxAlignItems,
  BoxFlexDirection,
  BoxJustifyContent,
  ButtonIconSize,
  ButtonIcon,
  FontWeight,
  IconName,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { useSelector } from 'react-redux';
import { strings } from '../../../../../../locales/i18n';
import { useTheme } from '../../../../../util/theme';
import useMoneyVaultApy from '../../hooks/useMoneyVaultApy';
import { MONEY_VAULT_POLL_INTERVAL_MS } from '../../constants/polling';
import { useIsScreenFocused } from '../../../../../hooks/useIsScreenFocused';
import { TabSelectionContext } from '../../../../../contexts/TabSelectionContext';
import { useNetworkTier } from '../../../../../hooks/useNetworkTier';
import { MONEY_VAULT_POLL_DEADLINE } from '../../utils/moneyPolling';
import { selectMoneyNoFeeDepositTokens } from '../../selectors/featureFlags';
import { formatNoFeeTokenBullets } from '../../utils/depositFaqTokens';
import AppConstants from '../../../../../core/AppConstants';
import { MoneyHowItWorksViewTestIds } from './MoneyHowItWorksView.testIds';
import { openInAppBrowser } from '../../utils/openInAppBrowser';
import useMountEffect from '../../hooks/useMountEffect';
import {
  COMPONENT_NAMES,
  MONEY_BUTTON_INTENTS,
  MONEY_BUTTON_TYPES,
  MONEY_URLS,
  SCREEN_NAMES,
} from '../../constants/moneyEvents';
import { useMoneyAnalytics } from '../../hooks/useMoneyAnalytics';
import { MoneyFaqList } from '../../components/MoneyFaqList/MoneyFaqList';

const localStyles = StyleSheet.create({
  safeArea: { flex: 1 },
  headerSpacer: { width: 40 },
});

const SectionDivider = () => <Box className="my-5 h-px bg-border-muted" />;

const MoneyHowItWorksView = () => {
  const navigation = useNavigation<AppNavigationProp>();
  const insets = useSafeAreaInsets();
  const { colors: themeColors } = useTheme();
  const isFocused = useIsScreenFocused();
  const isTabSelected = React.useContext(TabSelectionContext);
  const networkTier = useNetworkTier();
  const refetchInterval =
    !isFocused || isTabSelected === false || networkTier === 'NONE'
      ? false
      : isTabSelected
        ? MONEY_VAULT_POLL_DEADLINE
        : MONEY_VAULT_POLL_INTERVAL_MS;
  const { apyPercent } = useMoneyVaultApy({
    baseVaultRefetchInterval: refetchInterval,
    positionsRefetchInterval: refetchInterval,
  });

  const noFeeTokens = useSelector(selectMoneyNoFeeDepositTokens);
  const tokenBullets = formatNoFeeTokenBullets(noFeeTokens);

  const { trackScreenViewed, trackButtonClicked } = useMoneyAnalytics({
    screen_name: SCREEN_NAMES.MONEY_HOW_IT_WORKS,
  });

  useMountEffect(trackScreenViewed);

  const handleGoBack = useCallback(() => {
    navigation.goBack();
  }, [navigation]);

  const handleCardFeesPress = useCallback(() => {
    trackButtonClicked({
      button_type: MONEY_BUTTON_TYPES.TEXT,
      button_intent: MONEY_BUTTON_INTENTS.CARD_FEES,
      component_name: COMPONENT_NAMES.FAQ_ITEM,
      label_key: 'money.how_it_works_page.faq_a4_link',
      redirect_target: MONEY_URLS.CARD_FEES,
    });
    openInAppBrowser(navigation, AppConstants.CARD.CARD_FEES_URL);
  }, [navigation, trackButtonClicked]);

  return (
    <Box
      style={[
        localStyles.safeArea,
        {
          paddingTop: insets.top,
          backgroundColor: themeColors.background.default,
        },
      ]}
      className="flex-1"
      testID={MoneyHowItWorksViewTestIds.CONTAINER}
    >
      <Box
        flexDirection={BoxFlexDirection.Row}
        alignItems={BoxAlignItems.Center}
        justifyContent={BoxJustifyContent.Between}
        className="px-1 py-2"
      >
        <ButtonIcon
          iconName={IconName.ArrowLeft}
          size={ButtonIconSize.Md}
          onPress={handleGoBack}
          accessibilityLabel="Back"
          testID={MoneyHowItWorksViewTestIds.BACK_BUTTON}
        />
        <Text variant={TextVariant.HeadingSm} fontWeight={FontWeight.Bold}>
          {strings('money.how_it_works_page.header_title')}
        </Text>
        <Box style={localStyles.headerSpacer} />
      </Box>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
        testID={MoneyHowItWorksViewTestIds.SCROLL_VIEW}
      >
        <Box className="gap-3 px-4 pb-3 pt-6">
          <Text
            variant={TextVariant.HeadingMd}
            fontWeight={FontWeight.Bold}
            testID={MoneyHowItWorksViewTestIds.SECTION_TITLE}
          >
            {strings('money.how_it_works_page.section_title')}
          </Text>
          <Text
            variant={TextVariant.BodyMd}
            color={TextColor.TextAlternative}
            testID={MoneyHowItWorksViewTestIds.DESCRIPTION_1}
          >
            {strings('money.how_it_works_page.description_1_v2', {
              percentage: apyPercent ?? '-',
            })}
          </Text>
          <Text
            variant={TextVariant.BodyMd}
            color={TextColor.TextAlternative}
            testID={MoneyHowItWorksViewTestIds.DESCRIPTION_2}
          >
            {strings('money.how_it_works_page.description_2')}
          </Text>
          <Text
            variant={TextVariant.BodyMd}
            color={TextColor.TextAlternative}
            testID={MoneyHowItWorksViewTestIds.DESCRIPTION_3}
          >
            {strings('money.how_it_works_page.description_3')}
          </Text>
        </Box>

        <SectionDivider />

        <Box className="px-4 py-5">
          <Text
            variant={TextVariant.HeadingMd}
            fontWeight={FontWeight.Bold}
            testID={MoneyHowItWorksViewTestIds.FAQ_TITLE}
          >
            {strings('money.how_it_works_page.faq_title')}
          </Text>
        </Box>

        <MoneyFaqList
          apyPercent={apyPercent}
          tokenBullets={tokenBullets}
          linkActions={{ 'card-fees': handleCardFeesPress }}
          itemTestId={MoneyHowItWorksViewTestIds.FAQ_ITEM}
          linkTestId={MoneyHowItWorksViewTestIds.FAQ_LINK}
        />

        <SectionDivider />

        <Box className="gap-3 px-4 py-5">
          <Text
            variant={TextVariant.HeadingMd}
            fontWeight={FontWeight.Bold}
            testID={MoneyHowItWorksViewTestIds.DISCLOSURES_TITLE}
          >
            {strings('money.how_it_works_page.disclosures_title')}
          </Text>
          <Text
            variant={TextVariant.BodyMd}
            color={TextColor.TextAlternative}
            testID={MoneyHowItWorksViewTestIds.DISCLOSURES_BODY}
          >
            {strings('money.how_it_works_page.disclosures_body')}
          </Text>
        </Box>
      </ScrollView>
    </Box>
  );
};

export default MoneyHowItWorksView;
