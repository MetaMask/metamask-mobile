import React, { useState } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import BigNumber from 'bignumber.js';
import { useSelector } from 'react-redux';
import {
  Box,
  BoxAlignItems,
  BoxFlexDirection,
  BoxJustifyContent,
  Button,
  ButtonIcon,
  ButtonIconSize,
  ButtonSize,
  ButtonVariant,
  FontFamily,
  FontWeight,
  Icon,
  IconColor,
  IconName,
  IconSize,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import {
  AnimatedAmountDisplay,
  getFontSizeForInputLength,
} from '../../../../../component-library/components-temp/AnimatedAmountDisplay';
import HeaderStandardGlass from '../../../../../component-library/components-temp/HeaderStandardGlass';
import { useAnnounce } from '../../../../../hooks/useAnnounce';
import { selectGlassHeadersEnabled } from '../../../../../selectors/featureFlagController/glassHeaders';
import { useParams } from '../../../../../util/navigation/navUtils';
import I18n, { strings } from '../../../../../../locales/i18n';
import { getIntlNumberFormatter } from '../../../../../util/intl';
import useCurrency from '../../../../Base/Keypad/useCurrency';
import InfoRow, {
  InfoRowSkeleton,
  InfoRowVariant,
} from '../../../../Views/confirmations/components/UI/info-row/info-row';
import { TooltipModal } from '../../../../Views/confirmations/components/UI/Tooltip';
import { formatAmountWithLocaleSeparators } from '../../../Bridge/utils/formatAmountWithLocaleSeparators';
import { moneyFormatFiat } from '../../../Money/utils/moneyFormatFiat';
import { BankWithdrawReviewTestIds } from './BankWithdrawReview.testIds';
import BankWithdrawToRow from './BankWithdrawToRow';
import {
  BANK_WITHDRAW_ACCOUNT_SELECTOR,
  BankWithdrawRoutes,
  type BankWithdrawParamList,
  type BankWithdrawSelectionParams,
} from './routes';
import { useSelectedWithdrawAccount } from './useSelectedWithdrawAccount';
import { useWithdrawEstimate } from './useWithdrawQuote';
import { ENTRY_DECIMALS, formatMusd } from './withdrawAmount';

const MUSD = 'mUSD';
const RATE_DECIMALS = 4;
const LOADING_ROWS = ['arrival', 'rate', 'fee', 'network', 'receive'];

const text = (key: string, params?: Record<string, string>) =>
  strings(`bank_withdraw.review.${key}`, params);

const formatRate = (rate: string, currency: string) =>
  getIntlNumberFormatter(I18n.locale, {
    style: 'currency',
    currency,
    minimumFractionDigits: ENTRY_DECIMALS,
    maximumFractionDigits: RATE_DECIMALS,
  }).format(Number(rate));

interface ReviewRowProps {
  label: string;
  /** Between the label and the value. */
  labelAccessory?: React.ReactNode;
  children: string;
  testID: string;
}

const ReviewRow = ({
  label,
  labelAccessory,
  children,
  testID,
}: ReviewRowProps) => (
  <InfoRow
    label={label}
    labelChildren={labelAccessory}
    rowVariant={InfoRowVariant.Small}
    testID={testID}
  >
    <Text variant={TextVariant.BodyMd}>{children}</Text>
  </InfoRow>
);

/** What a withdrawal costs and what arrives, before the user submits it. */
const BankWithdrawReview = () => {
  const tw = useTailwind();
  const isGlassHeader = useSelector(selectGlassHeadersEnabled);
  const navigation =
    useNavigation<NativeStackNavigationProp<BankWithdrawParamList>>();
  const { accountId, musdAmount } = useParams<BankWithdrawSelectionParams>();
  const selected = useSelectedWithdrawAccount(accountId);
  const currency = selected?.account.currency ?? 'USD';
  const { symbol } = useCurrency(currency);
  const { estimate, isTooLow, isStale, hasFailed, retry } = useWithdrawEstimate(
    {
      currency,
      isThirdParty: selected?.recipient === 'someone_else',
      musdAmount,
    },
  );
  const [isFeeInfoOpen, setIsFeeInfoOpen] = useState(false);

  const musd = new BigNumber(musdAmount);
  const fiat = estimate && musd.times(estimate.rate).dp(ENTRY_DECIMALS);
  const fiatDecimals = fiat?.isInteger() ? 0 : ENTRY_DECIMALS;
  // The mUSD is exact, so it stands in until there is a rate.
  const amount = fiat
    ? formatAmountWithLocaleSeparators(fiat.toFixed(fiatDecimals), '.')
    : `${formatMusd(musd)} ${MUSD}`;
  const prefix = fiat ? (symbol ?? '') : '';
  const fontSize = getFontSizeForInputLength(prefix.length + amount.length);

  const handleSelectAccount = () => {
    navigation.navigate(BANK_WITHDRAW_ACCOUNT_SELECTOR, {
      recipient: selected?.recipient ?? 'own',
      currency,
      accountId,
    });
  };

  const handleSubmit = () =>
    navigation.navigate(BankWithdrawRoutes.SUBMITTED, {
      accountId,
      musdAmount,
    });

  const renderRows = () => {
    if (estimate) {
      return (
        <>
          <ReviewRow
            label={text('arrival')}
            testID={BankWithdrawReviewTestIds.ARRIVAL}
          >
            {text(`arrival_time.${currency}`)}
          </ReviewRow>
          <ReviewRow
            label={text('rate')}
            testID={BankWithdrawReviewTestIds.RATE}
          >
            {text('rate_value', {
              amount: formatRate(estimate.rate, currency),
            })}
          </ReviewRow>
          <ReviewRow
            label={text('processing_fee')}
            labelAccessory={
              <ButtonIcon
                iconName={IconName.Info}
                iconProps={{
                  color: IconColor.IconAlternative,
                  size: IconSize.Sm,
                }}
                size={ButtonIconSize.Sm}
                onPress={() => setIsFeeInfoOpen(true)}
                accessibilityRole="button"
                accessibilityLabel={text('processing_fee_title')}
                testID={BankWithdrawReviewTestIds.PROCESSING_FEE_INFO}
              />
            }
            testID={BankWithdrawReviewTestIds.PROCESSING_FEE}
          >
            {moneyFormatFiat(
              new BigNumber(estimate.fee).times(estimate.rate),
              currency,
            )}
          </ReviewRow>
          <InfoRow
            label={text('network_fee')}
            rowVariant={InfoRowVariant.Small}
            testID={BankWithdrawReviewTestIds.NETWORK_FEE}
          >
            <Box
              flexDirection={BoxFlexDirection.Row}
              alignItems={BoxAlignItems.Center}
              gap={1}
            >
              <Icon
                name={IconName.Check}
                size={IconSize.Sm}
                color={IconColor.SuccessDefault}
              />
              <Text
                variant={TextVariant.BodyMd}
                color={TextColor.SuccessDefault}
              >
                {strings('transactions.paid_by_metamask')}
              </Text>
            </Box>
          </InfoRow>
          <ReviewRow
            label={text('receive')}
            testID={BankWithdrawReviewTestIds.RECEIVE}
          >
            {moneyFormatFiat(new BigNumber(estimate.received), currency)}
          </ReviewRow>
        </>
      );
    }
    if (isTooLow || hasFailed) {
      return null;
    }
    return (
      <Box testID={BankWithdrawReviewTestIds.LOADING}>
        {LOADING_ROWS.map((row) => (
          <InfoRowSkeleton key={row} />
        ))}
      </Box>
    );
  };

  const getMessage = () => {
    if (isTooLow) {
      return strings('bank_withdraw.amount.too_low');
    }
    if (hasFailed) {
      return strings('bank_withdraw.amount.load_failed');
    }
    return isStale ? text('stale') : undefined;
  };
  const message = getMessage();
  useAnnounce(Boolean(message), message ?? '');

  return (
    <SafeAreaView
      edges={['right', 'bottom', 'left']}
      style={tw.style('flex-1 bg-default')}
    >
      <HeaderStandardGlass
        isGlass={isGlassHeader}
        isFloating={false}
        title={text('title')}
        onBack={navigation.goBack}
        backButtonProps={{
          testID: BankWithdrawReviewTestIds.BACK_BUTTON,
          accessibilityLabel: strings('navigation.back'),
        }}
        includesTopInset
      />
      <Box
        className="flex-1 px-4"
        alignItems={BoxAlignItems.Center}
        justifyContent={BoxJustifyContent.Center}
        gap={3}
      >
        <AnimatedAmountDisplay
          animated={false}
          onPress={navigation.goBack}
          accessibilityLabel={`${text('edit_amount')}, ${prefix}${amount}`}
          fontFamily={FontFamily.Hero}
          fontWeight={FontWeight.Regular}
          prefix={prefix}
          value={amount}
          style={tw.style(
            `text-[${fontSize}px] leading-[${Math.round(fontSize * 1.15)}px] tracking-tight`,
          )}
          variant={TextVariant.BodyMd}
          testID={BankWithdrawReviewTestIds.AMOUNT}
        />
        {fiat ? (
          <Text variant={TextVariant.BodyMd} color={TextColor.TextAlternative}>
            {`≈ ${formatMusd(musd)} ${MUSD}`}
          </Text>
        ) : null}
      </Box>
      <BankWithdrawToRow
        account={selected?.account}
        onPress={handleSelectAccount}
        testID={BankWithdrawReviewTestIds.ACCOUNT_ROW}
      />
      {/* The rows already have 8px of their own. */}
      <Box className="px-2">{renderRows()}</Box>
      <Box className="px-4 pb-4" gap={3}>
        {message ? (
          <Text
            variant={TextVariant.BodyMd}
            color={isStale ? TextColor.WarningDefault : TextColor.ErrorDefault}
            accessibilityRole="alert"
            className="text-center"
          >
            {message}
          </Text>
        ) : null}
        {hasFailed ? (
          <Button
            variant={ButtonVariant.Secondary}
            size={ButtonSize.Lg}
            isFullWidth
            onPress={retry}
            testID={BankWithdrawReviewTestIds.RETRY_BUTTON}
          >
            {strings('bank_withdraw.amount.retry')}
          </Button>
        ) : (
          <Button
            variant={ButtonVariant.Primary}
            size={ButtonSize.Lg}
            isFullWidth
            isDisabled={!estimate || !selected?.isReady}
            onPress={handleSubmit}
            testID={BankWithdrawReviewTestIds.SUBMIT_BUTTON}
          >
            {text('submit')}
          </Button>
        )}
      </Box>
      <TooltipModal
        open={isFeeInfoOpen}
        setOpen={setIsFeeInfoOpen}
        title={text('processing_fee_title')}
        content={text('processing_fee_info')}
      />
    </SafeAreaView>
  );
};

export default BankWithdrawReview;
