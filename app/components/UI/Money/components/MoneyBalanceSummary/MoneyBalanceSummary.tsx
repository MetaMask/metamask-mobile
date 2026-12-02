import React from 'react';
import { Pressable, TouchableOpacity } from 'react-native';
import BigNumber from 'bignumber.js';
import { Skeleton } from '../../../../../component-library/components-temp/Skeleton';
import { AnimatedBalanceText } from '../../../../../component-library/components-temp/AnimatedNumericText';
import {
  Box,
  BoxAlignItems,
  BoxFlexDirection,
  FontFamily,
  FontWeight,
  IconSize,
  SensitiveText,
  SensitiveTextLength,
  Tag,
  Text,
  TextColor,
  TextVariant,
  TitleHub,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../../locales/i18n';
import DottedUnderline from '../../../DottedUnderline';
import TextShimmer from '../TextShimmer';
import PendingSpinner from '../PendingSpinner/PendingSpinner';
import { MoneyBalanceSummaryTestIds } from './MoneyBalanceSummary.testIds';
import { MoneyVaultStatus } from '../../utils/moneyVaultState';
import { moneyFormatUsd } from '../../utils/moneyFormatFiat';
import { isPositiveNumberOrZero } from '../../utils/number';
import { MoneyBalanceDisplayState } from '../../types';
import { useTheme } from '../../../../../util/theme';
import usePrevious from '../../../../hooks/usePrevious';
import { useTailwind } from '@metamask/design-system-twrnc-preset';

const BALANCE_PLACEHOLDER = moneyFormatUsd(new BigNumber(0));

interface MoneyBalanceSummaryProps {
  displayState: MoneyBalanceDisplayState;
  /**
   * APY expressed as a percentage (e.g. 3 for 3%). Hidden in non-balance states.
   */
  apy: number | undefined;
  /**
   * Handler for the APY info icon. Opens the APY tooltip sheet.
   */
  onApyInfoPress?: () => void;
  /**
   * Whether the balance should be hidden behind bullet characters.
   */
  privacyMode?: boolean;
  /**
   * Money home only. Card home keeps the static balance.
   */
  animateBalance?: boolean;
  /**
   * Handler for tapping the balance. Toggles privacy mode. When omitted, the
   * balance is not pressable.
   */
  onBalancePress?: () => void;
  /**
   * Set by the pushed Money screen, which moves the title out of the header
   * and into a `TitleHub` here so it can collapse on scroll. The Money tab
   * leaves this unset and keeps its title in the header.
   */
  showTitle?: boolean;
  /**
   * When true, shows a Premium tag next to the APY (funds in premium vault).
   */
  isPremium?: boolean;
  /**
   * In-flight vault migration pill. Shown on balance and unavailable states
   * even when the vault rate has not resolved. Only Money home should pass this.
   */
  pendingVaultTransition?:
    | typeof MoneyVaultStatus.Upgrading
    | typeof MoneyVaultStatus.Downgrading;
}

const MoneyBalanceSummary = ({
  displayState,
  apy,
  onApyInfoPress,
  privacyMode = false,
  animateBalance = false,
  onBalancePress,
  showTitle = false,
  isPremium = false,
  pendingVaultTransition,
}: MoneyBalanceSummaryProps) => {
  const { colors } = useTheme();
  const tw = useTailwind();
  const previousPrivacyMode = usePrevious(privacyMode);
  const previousDisplayKind = usePrevious(displayState.kind);
  const skipBalanceAnimation =
    (Boolean(previousPrivacyMode) && !privacyMode) ||
    previousDisplayKind === 'unavailable';

  // APY + mUSD label stays visible alongside the balance and in the
  // unavailable states (dash / last known figure).
  const showApy =
    displayState.kind === 'balance' ||
    displayState.kind === 'unavailable' ||
    displayState.kind === 'loading';
  const hasApy = showApy && isPositiveNumberOrZero(apy);

  const pendingPill =
    showApy && pendingVaultTransition ? (
      <Box
        flexDirection={BoxFlexDirection.Row}
        alignItems={BoxAlignItems.Center}
        className="gap-1"
        testID={MoneyBalanceSummaryTestIds.UPGRADE_PILL}
      >
        <PendingSpinner size={IconSize.Xs} />
        <Text
          variant={TextVariant.BodySm}
          color={TextColor.TextAlternative}
          numberOfLines={1}
        >
          {strings(
            pendingVaultTransition === MoneyVaultStatus.Upgrading
              ? 'money.apy_upgrading_pill'
              : 'money.apy_downgrading_pill',
          )}
        </Text>
      </Box>
    ) : null;

  const apyLabel =
    hasApy || pendingPill ? (
      <Box className="gap-1">
        {hasApy ? (
          <Box
            flexDirection={BoxFlexDirection.Row}
            alignItems={BoxAlignItems.Center}
            className="gap-2"
            testID={MoneyBalanceSummaryTestIds.APY}
          >
            <Pressable
              onPress={onApyInfoPress}
              style={({ pressed }) => pressed && tw.style('opacity-50')}
              testID={MoneyBalanceSummaryTestIds.APY_PRESSABLE}
            >
              <DottedUnderline color={colors.success.default}>
                <TextShimmer>
                  <Text
                    variant={TextVariant.BodyMd}
                    fontWeight={FontWeight.Medium}
                    color={TextColor.SuccessDefault}
                    numberOfLines={1}
                  >
                    {strings('money.apy_label', { percentage: apy })}
                  </Text>
                </TextShimmer>
              </DottedUnderline>
            </Pressable>
            <Text
              variant={TextVariant.BodyMd}
              fontWeight={FontWeight.Medium}
              color={TextColor.TextAlternative}
            >
              {strings('money.apy_currency_suffix')}
            </Text>
            {isPremium ? (
              <Tag testID={MoneyBalanceSummaryTestIds.PREMIUM_TAG}>
                {strings('money.apy_premium_tag')}
              </Tag>
            ) : null}
          </Box>
        ) : null}
        {pendingPill}
      </Box>
    ) : undefined;

  const wrapPressable = (
    content: React.ReactNode,
    accessibilityLabel?: string,
  ) =>
    onBalancePress ? (
      <TouchableOpacity
        onPress={onBalancePress}
        accessibilityLabel={accessibilityLabel}
        accessibilityRole="button"
        accessibilityHint={strings(
          privacyMode ? 'money.balance_show_hint' : 'money.balance_hide_hint',
        )}
        testID={MoneyBalanceSummaryTestIds.BALANCE_PRESSABLE}
      >
        {content}
      </TouchableOpacity>
    ) : (
      content
    );

  const renderHiddenBalance = (value: string, testID: string) => (
    <SensitiveText
      variant={TextVariant.AmountDisplayLg}
      fontFamily={FontFamily.Hero}
      isHidden
      length={SensitiveTextLength.Long}
      testID={testID}
    >
      {value}
    </SensitiveText>
  );

  const renderBalanceSlot = () => {
    switch (displayState.kind) {
      case 'balance':
        if (animateBalance) {
          return privacyMode
            ? wrapPressable(
                renderHiddenBalance(
                  displayState.value,
                  MoneyBalanceSummaryTestIds.BALANCE,
                ),
              )
            : wrapPressable(
                <AnimatedBalanceText
                  accessible={!onBalancePress}
                  animated={!skipBalanceAnimation}
                  isLoading={false}
                  loadingValue={BALANCE_PLACEHOLDER}
                  testID={MoneyBalanceSummaryTestIds.BALANCE}
                  value={displayState.value}
                />,
                displayState.value,
              );
        }
        return wrapPressable(
          <SensitiveText
            variant={TextVariant.AmountDisplayLg}
            fontFamily={FontFamily.Hero}
            isHidden={privacyMode}
            length={SensitiveTextLength.Long}
            testID={MoneyBalanceSummaryTestIds.BALANCE}
          >
            {displayState.value}
          </SensitiveText>,
        );
      case 'loading':
        if (animateBalance) {
          return privacyMode
            ? renderHiddenBalance(
                BALANCE_PLACEHOLDER,
                MoneyBalanceSummaryTestIds.BALANCE_LOADING,
              )
            : wrapPressable(
                <AnimatedBalanceText
                  accessible={!onBalancePress}
                  animated={!skipBalanceAnimation}
                  isLoading
                  loadingValue={BALANCE_PLACEHOLDER}
                  testID={MoneyBalanceSummaryTestIds.BALANCE_LOADING}
                  value={BALANCE_PLACEHOLDER}
                />,
                BALANCE_PLACEHOLDER,
              );
        }
        return (
          <Skeleton
            height={56}
            width={160}
            twClassName="rounded-lg"
            testID={MoneyBalanceSummaryTestIds.BALANCE_LOADING}
          />
        );
      case 'noAccount':
        return (
          <Text
            variant={TextVariant.BodyMd}
            color={TextColor.TextAlternative}
            testID={MoneyBalanceSummaryTestIds.BALANCE_NO_ACCOUNT}
          >
            {strings('money.balance_no_account')}
          </Text>
        );
      case 'unavailable':
        // A previously cached balance renders as a muted "last known" figure;
        // with no cache the slot shows a dash. Both pair with the BannerAlert.
        return wrapPressable(
          <SensitiveText
            variant={TextVariant.AmountDisplayLg}
            fontFamily={FontFamily.Hero}
            color={TextColor.TextAlternative}
            isHidden={privacyMode}
            length={SensitiveTextLength.Long}
            testID={MoneyBalanceSummaryTestIds.BALANCE_UNAVAILABLE}
          >
            {displayState.lastKnownValue ??
              strings('money.balance_unavailable_value')}
          </SensitiveText>,
        );
      default:
        return null;
    }
  };

  if (showTitle) {
    return (
      <TitleHub
        testID={MoneyBalanceSummaryTestIds.CONTAINER}
        // TitleHub hardcodes gap-1. gap-0 is listed after it so the amount's
        // 24px margin is the only space under the title.
        twClassName="px-4 pb-3 gap-0"
        title={strings('money.title')}
        titleProps={{ testID: MoneyBalanceSummaryTestIds.TITLE }}
        amount={renderBalanceSlot()}
        amountWrapperProps={{
          twClassName: 'mt-6',
          testID: MoneyBalanceSummaryTestIds.AMOUNT,
        }}
        bottomLabel={apyLabel}
        bottomLabelWrapperProps={{ twClassName: 'mt-1' }}
      />
    );
  }

  // The tab title lives in HeaderRoot, which centers a 32px line in a 56px
  // bar and leaves 12px under "Money". 4px here makes that gap 16px.
  return (
    <Box
      className="gap-1 px-4 pt-1"
      testID={MoneyBalanceSummaryTestIds.CONTAINER}
    >
      {renderBalanceSlot()}
      {apyLabel}
    </Box>
  );
};

export default MoneyBalanceSummary;
