import React, { useState } from 'react';
import { Pressable } from 'react-native';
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
import { Skeleton } from '../../../../../component-library/components-temp/Skeleton';
import { selectGlassHeadersEnabled } from '../../../../../selectors/featureFlagController/glassHeaders';
import { selectRampsControllerState } from '../../../../../selectors/rampsController';
import { useAnnounce } from '../../../../../hooks/useAnnounce';
import { getHardwareTier } from '../../../../../util/deviceCapability';
import { useParams } from '../../../../../util/navigation/navUtils';
import { strings } from '../../../../../../locales/i18n';
import Keypad, { type KeypadChangeData } from '../../../../Base/Keypad';
import useCurrency from '../../../../Base/Keypad/useCurrency';
import { formatAmountWithLocaleSeparators } from '../../../Bridge/utils/formatAmountWithLocaleSeparators';
import useMoneyAccountBalance from '../../../Money/hooks/useMoneyAccountBalance';
import { moneyFormatFiat } from '../../../Money/utils/moneyFormatFiat';
import { describeAccount } from './BankWithdrawAccountRow';
import { BankWithdrawAmountTestIds } from './BankWithdrawAmount.testIds';
import {
  BANK_WITHDRAW_ACCOUNT_SELECTOR,
  type BankWithdrawAccountParams,
  type BankWithdrawParamList,
  BankWithdrawRoutes,
} from './routes';
import { getBankWithdrawAccounts } from './savedWithdrawAccounts';
import { useWithdrawQuote } from './useWithdrawQuote';
import {
  type AmountEntry,
  convertEntry,
  ENTRY_DECIMALS,
  formatMusd,
  getAmountProblem,
  toMusdAmount,
} from './withdrawAmount';

const MUSD = 'mUSD';
/** Keeps a typed amount readable and within what MoonPay accepts. */
const MAX_TYPED_LENGTH = 12;

const text = (key: string, params?: Record<string, string>) =>
  strings(`bank_withdraw.amount.${key}`, params);

/** The saved account a withdrawal goes to, and whether it can be paid now. */
const useSelectedAccount = (accountId: string) => {
  const rampsState = useSelector(selectRampsControllerState);
  const account = rampsState?.withdrawalAccounts?.find(
    ({ id }) => id === accountId,
  );
  if (!account) {
    return undefined;
  }
  const recipient = account.isThirdParty ? 'someone_else' : 'own';
  const isReady = getBankWithdrawAccounts({
    accounts: [account],
    autoramps: rampsState?.withdrawalAutoramps ?? [],
    currency: account.currency,
    recipient,
  }).some(({ status }) => status === 'ready');
  return { account, recipient, isReady } as const;
};

/** How much to withdraw, and to which saved account. */
const BankWithdrawAmount = () => {
  const tw = useTailwind();
  const isGlassHeader = useSelector(selectGlassHeadersEnabled);
  const navigation =
    useNavigation<NativeStackNavigationProp<BankWithdrawParamList>>();
  const { accountId } = useParams<BankWithdrawAccountParams>();
  const selected = useSelectedAccount(accountId);
  const currency = selected?.account.currency ?? 'USD';
  const { symbol } = useCurrency(currency);

  const [value, setValue] = useState('0');
  const [entry, setEntry] = useState<AmountEntry>('fiat');
  const isMusdEntry = entry === 'musd';
  const isEmpty = new BigNumber(value).isZero();

  const {
    withdrawableMusd: balance,
    isBalanceFetchError,
    refetchBalance,
  } = useMoneyAccountBalance();

  const [quotedMusd, setQuotedMusd] = useState<BigNumber>();
  const { rate, check, hasFailed, retry } = useWithdrawQuote({
    currency,
    isThirdParty: selected?.recipient === 'someone_else',
    musd: quotedMusd,
  });

  const musd = toMusdAmount({ value, entry, rate });
  const problem =
    musd && balance ? getAmountProblem({ musd, balance, check }) : undefined;
  // An amount over the balance never needs MoonPay's answer.
  const musdToQuote =
    musd && balance && !isEmpty && problem !== 'over_balance'
      ? musd
      : undefined;
  if (musdToQuote?.toFixed() !== quotedMusd?.toFixed()) {
    setQuotedMusd(musdToQuote);
  }

  const hasLoadFailed =
    !problem && (hasFailed || (isBalanceFetchError && !balance));
  const canQuote = Boolean(
    selected?.isReady && balance && !isEmpty && !problem && !hasLoadFailed,
  );
  const canContinue = canQuote && check === 'ok';

  const errorKey = problem ?? (hasLoadFailed ? 'load_failed' : undefined);
  const errorMessage = errorKey ? text(errorKey) : '';
  useAnnounce(Boolean(errorMessage), errorMessage);

  const converted = convertEntry({ value, entry, rate });

  const handleKeypadChange = ({ value: typed }: KeypadChangeData) => {
    if (typed.length <= MAX_TYPED_LENGTH) {
      setValue(typed);
    }
  };

  const handleSwitchCurrency = () => {
    if (converted !== undefined) {
      setValue(converted);
      setEntry(isMusdEntry ? 'fiat' : 'musd');
    }
  };

  const handleRetry = () => {
    retry();
    if (isBalanceFetchError) {
      refetchBalance().catch(() => undefined);
    }
  };

  const handleSelectAccount = () => {
    navigation.navigate(BANK_WITHDRAW_ACCOUNT_SELECTOR, {
      recipient: selected?.recipient ?? 'own',
      currency,
      accountId,
    });
  };

  const handleContinue = () => {
    if (canContinue && musd) {
      navigation.navigate(BankWithdrawRoutes.REVIEW, {
        accountId,
        musdAmount: musd.toFixed(),
      });
    }
  };

  const isAnimated = getHardwareTier() !== 'LOW';
  const typedAmount = formatAmountWithLocaleSeparators(value, '.');
  const prefix = isMusdEntry ? '' : (symbol ?? '');
  const fontSize = getFontSizeForInputLength(
    prefix.length + typedAmount.length + (isMusdEntry ? 3 : 0),
  );
  const getAmountColor = () => {
    if (problem) {
      return TextColor.ErrorDefault;
    }
    return isEmpty ? TextColor.TextMuted : TextColor.TextDefault;
  };

  const renderConversion = () => {
    const amount = isMusdEntry
      ? new BigNumber(value).times(isEmpty ? 0 : (rate ?? NaN))
      : musd;
    if (!amount?.isFinite()) {
      return <Skeleton width={96} height={20} className="rounded" />;
    }
    const conversion = isMusdEntry
      ? `≈ ${moneyFormatFiat(amount, currency)}`
      : `≈ ${formatMusd(amount)} ${MUSD}`;
    return (
      <Pressable
        onPress={handleSwitchCurrency}
        hitSlop={12}
        accessibilityRole="button"
        accessibilityLabel={conversion}
        accessibilityHint={text('switch_to', {
          currency: isMusdEntry ? currency : MUSD,
        })}
        style={tw.style('flex-row items-center gap-1')}
        testID={BankWithdrawAmountTestIds.SWITCH_CURRENCY}
      >
        <Text variant={TextVariant.BodyMd} color={TextColor.TextAlternative}>
          {conversion}
        </Text>
        <Icon name={IconName.SwapVertical} size={IconSize.Sm} />
      </Pressable>
    );
  };

  const renderDetails = () => {
    if (errorMessage) {
      return (
        <Text
          variant={TextVariant.BodyMd}
          color={TextColor.ErrorDefault}
          accessibilityRole="alert"
          className="text-center"
        >
          {errorMessage}
        </Text>
      );
    }
    return (
      <>
        {renderConversion()}
        {balance ? (
          <Text variant={TextVariant.BodyMd} color={TextColor.TextAlternative}>
            {text('available', { amount: formatMusd(balance) })}
          </Text>
        ) : (
          <Skeleton width={144} height={20} className="rounded" />
        )}
      </>
    );
  };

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
          testID: BankWithdrawAmountTestIds.BACK_BUTTON,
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
          animated={isAnimated}
          cursor={{ animated: isAnimated }}
          accessibilityLabel={`${prefix}${typedAmount}${isMusdEntry ? ` ${MUSD}` : ''}`}
          color={getAmountColor()}
          fontFamily={FontFamily.Hero}
          fontWeight={FontWeight.Regular}
          prefix={prefix}
          value={typedAmount}
          suffix={
            isMusdEntry ? (
              <Text
                variant={TextVariant.BodyLg}
                color={TextColor.TextAlternative}
                className="ml-2 self-end pb-3"
              >
                {MUSD}
              </Text>
            ) : undefined
          }
          style={tw.style(
            `text-[${fontSize}px] leading-[${Math.round(fontSize * 1.15)}px] tracking-tight`,
          )}
          variant={TextVariant.BodyMd}
          testID={BankWithdrawAmountTestIds.AMOUNT}
        />
        {/* As tall as its two lines, so an error does not move the amount. */}
        <Box className="min-h-[60px]" alignItems={BoxAlignItems.Center} gap={3}>
          {renderDetails()}
        </Box>
      </Box>
      <Pressable
        onPress={handleSelectAccount}
        accessibilityRole="button"
        accessibilityLabel={`${text('to')}, ${
          selected
            ? describeAccount(selected.account).spoken
            : text('choose_account')
        }`}
        style={tw.style('px-4 py-4')}
        testID={BankWithdrawAmountTestIds.ACCOUNT_ROW}
      >
        <Box
          flexDirection={BoxFlexDirection.Row}
          alignItems={BoxAlignItems.Center}
          justifyContent={BoxJustifyContent.Between}
          gap={4}
        >
          <Text variant={TextVariant.BodyMd} color={TextColor.TextAlternative}>
            {text('to')}
          </Text>
          <Box
            flexDirection={BoxFlexDirection.Row}
            alignItems={BoxAlignItems.Center}
            gap={2}
            className="shrink"
          >
            <Text
              variant={TextVariant.BodyMd}
              fontWeight={FontWeight.Medium}
              numberOfLines={1}
              className="shrink"
            >
              {selected
                ? describeAccount(selected.account).summary
                : text('choose_account')}
            </Text>
            <Icon
              name={IconName.ArrowDown}
              size={IconSize.Sm}
              color={IconColor.IconAlternative}
            />
          </Box>
        </Box>
      </Pressable>
      <Box className="px-4 pb-4" gap={3}>
        {hasLoadFailed ? (
          <Button
            variant={ButtonVariant.Secondary}
            size={ButtonSize.Lg}
            isFullWidth
            onPress={handleRetry}
            testID={BankWithdrawAmountTestIds.RETRY_BUTTON}
          >
            {text('retry')}
          </Button>
        ) : (
          <Button
            variant={ButtonVariant.Primary}
            size={ButtonSize.Lg}
            isFullWidth
            isDisabled={!canContinue}
            isLoading={canQuote && !check}
            onPress={handleContinue}
            testID={BankWithdrawAmountTestIds.CONTINUE_BUTTON}
          >
            {text('continue')}
          </Button>
        )}
        <Keypad
          value={value}
          onChange={handleKeypadChange}
          currency={isMusdEntry ? MUSD : currency}
          decimals={ENTRY_DECIMALS}
        />
      </Box>
    </SafeAreaView>
  );
};

export default BankWithdrawAmount;
