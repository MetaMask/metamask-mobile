import React, { useCallback, useRef } from 'react';
import { ScrollView } from 'react-native-gesture-handler';
import { useNavigation } from '@react-navigation/native';
import { useSelector } from 'react-redux';
import type { AppNavigationProp } from '../../../../../core/NavigationService/types';
import {
  BottomSheet,
  BottomSheetFooter,
  Box,
  ButtonSize,
  type BottomSheetRef,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../../locales/i18n';
import Routes from '../../../../../constants/navigation/Routes';
import { useParams } from '../../../../../util/navigation/navUtils';
import { MoneyApyInfoSheetTestIds } from './MoneyApyInfoSheet.testIds';
import { useMoneyAnalytics } from '../../hooks/useMoneyAnalytics';
import useMountEffect from '../../hooks/useMountEffect';
import useMoneyVaultApy from '../../hooks/useMoneyVaultApy';
import {
  BOTTOM_SHEET_NAMES,
  MONEY_BUTTON_INTENTS,
  MONEY_BUTTON_TYPES,
  SCREEN_NAMES,
} from '../../constants/moneyEvents';
import { selectIsMoneyEarningsHistoryEnabledFlag } from '../../selectors/featureFlags';
import { isPositiveNumberOrZero } from '../../utils/number';
import { MoneyVaultStatus } from '../../utils/moneyVaultState';

interface MoneyApyInfoSheetParams {
  apy?: number;
  /** Vault status that drives premium and migration copy. */
  vaultStatus?: MoneyVaultStatus;
}

const ApySection = ({ title, body }: { title: string; body: string }) => (
  <Box className="gap-1">
    <Text
      variant={TextVariant.HeadingSm}
      color={TextColor.TextDefault}
      accessibilityRole="header"
    >
      {title}
    </Text>
    <Text variant={TextVariant.BodySm} color={TextColor.TextAlternative}>
      {body}
    </Text>
  </Box>
);

const MoneyApyInfoSheet = () => {
  const sheetRef = useRef<BottomSheetRef>(null);
  const navigation = useNavigation<AppNavigationProp>();
  const isEarningsHistoryEnabled = useSelector(
    selectIsMoneyEarningsHistoryEnabledFlag,
  );
  const { apy, vaultStatus = MoneyVaultStatus.Base } =
    useParams<MoneyApyInfoSheetParams>();

  const { apyPercent: liveApyPercent } = useMoneyVaultApy({
    enabled: apy === undefined,
  });
  const resolvedApy = apy ?? liveApyPercent;
  const hasApy = isPositiveNumberOrZero(resolvedApy);

  const { trackBottomSheetViewed, trackButtonClicked } = useMoneyAnalytics({
    bottom_sheet_name: BOTTOM_SHEET_NAMES.MONEY_APY_INFO_SHEET,
  });

  useMountEffect(trackBottomSheetViewed);

  const handleGoBack = useCallback(() => {
    navigation.goBack();
  }, [navigation]);

  const handleLearnMorePress = useCallback(() => {
    trackButtonClicked({
      button_type: MONEY_BUTTON_TYPES.TEXT,
      button_intent: MONEY_BUTTON_INTENTS.LEARN_MORE,
      label_key: 'money.apy_tooltip.learn_more',
      redirect_target: SCREEN_NAMES.MONEY_EARNINGS,
    });
    sheetRef.current?.onCloseBottomSheet(() => {
      navigation.navigate(Routes.MONEY.EARNINGS, { activeTab: 'apy' });
    });
  }, [navigation, trackButtonClicked]);

  const isPremiumCopy = vaultStatus === MoneyVaultStatus.Premium;
  const showLearnMore =
    vaultStatus === MoneyVaultStatus.Base && isEarningsHistoryEnabled;
  const downgradingCopyKey =
    vaultStatus === MoneyVaultStatus.Downgrading
      ? 'money.apy_tooltip.migration_downgrading'
      : undefined;
  const migrationCopyKey =
    vaultStatus === MoneyVaultStatus.Upgrading
      ? 'money.apy_tooltip.migration_upgrading'
      : downgradingCopyKey;

  return (
    <BottomSheet
      ref={sheetRef}
      goBack={handleGoBack}
      testID={MoneyApyInfoSheetTestIds.CONTAINER}
      keyboardAvoidingViewEnabled={false}
    >
      <ScrollView
        showsVerticalScrollIndicator={false}
        testID={MoneyApyInfoSheetTestIds.SCROLL_VIEW}
      >
        <Box className="gap-5 p-4">
          <Box className="gap-1">
            {hasApy ? (
              <Text
                variant={TextVariant.HeadingLg}
                color={TextColor.SuccessDefault}
                accessibilityRole="header"
                testID={MoneyApyInfoSheetTestIds.APY_TITLE}
              >
                {strings('money.apy_label', { percentage: resolvedApy })}
              </Text>
            ) : null}
            <Text
              variant={TextVariant.HeadingSm}
              color={TextColor.TextDefault}
              accessibilityRole="header"
            >
              {strings('money.apy_tooltip.subtitle')}
            </Text>
            <Text
              variant={TextVariant.BodyMd}
              color={TextColor.TextAlternative}
            >
              {strings('money.apy_tooltip.lead')}
            </Text>
            {hasApy ? (
              <Text
                variant={TextVariant.BodyMd}
                color={TextColor.TextAlternative}
              >
                {strings(
                  isPremiumCopy
                    ? 'money.apy_tooltip.paragraph_1_premium'
                    : 'money.apy_tooltip.paragraph_1',
                  { percentage: resolvedApy },
                )}
              </Text>
            ) : null}
            {migrationCopyKey ? (
              <Text
                variant={TextVariant.BodyMd}
                color={TextColor.TextAlternative}
              >
                {strings(migrationCopyKey)}
              </Text>
            ) : null}
          </Box>
          <ApySection
            title={strings('money.apy_tooltip.how_it_works_title')}
            body={strings('money.apy_tooltip.how_it_works_body')}
          />
          <ApySection
            title={strings('money.apy_tooltip.why_it_changes_title')}
            body={strings('money.apy_tooltip.why_it_changes_body_v2')}
          />
          <ApySection
            title={strings('money.apy_tooltip.where_it_comes_from_title')}
            body={strings('money.apy_tooltip.where_it_comes_from_body_v2')}
          />
          <Box className="gap-1">
            <Text
              variant={TextVariant.BodySm}
              color={TextColor.TextAlternative}
            >
              {strings('money.apy_tooltip.paragraph_3')}
            </Text>
            <Text
              variant={TextVariant.BodySm}
              color={TextColor.TextAlternative}
            >
              {strings('money.apy_tooltip.paragraph_4')}
            </Text>
          </Box>
        </Box>
      </ScrollView>
      {showLearnMore ? (
        <BottomSheetFooter
          primaryButtonProps={{
            size: ButtonSize.Lg,
            children: strings('money.apy_tooltip.learn_more'),
            onPress: handleLearnMorePress,
            testID: MoneyApyInfoSheetTestIds.LEARN_MORE_BUTTON,
          }}
          className="px-4 pb-6 pt-4"
        />
      ) : null}
    </BottomSheet>
  );
};

export default MoneyApyInfoSheet;
