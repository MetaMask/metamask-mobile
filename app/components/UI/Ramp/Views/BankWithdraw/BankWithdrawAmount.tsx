import React, { useState } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import BigNumber from 'bignumber.js';
import { useSelector } from 'react-redux';
import {
  Box,
  BoxAlignItems,
  BoxJustifyContent,
  Button,
  ButtonBase,
  ButtonBaseSize,
  ButtonSize,
  ButtonVariant,
  FontFamily,
  FontWeight,
  IconName,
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
import { BankWithdrawAmountTestIds } from './BankWithdrawAmount.testIds';
import BankWithdrawToRow from './BankWithdrawToRow';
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

/** How the typed amount is drawn, and read by a screen reader. */
const getAmountDisplay = ({
  value,
  isMusdEntry,
  symbol,
}: {
  value: string;
  isMusdEntry: boolean;
  symbol: string;
}) => {
  const typedAmount = formatAmountWithLocaleSeparators(value, '.');
  if (isMusdEntry) {
    return {
      prefix: '',
      typedAmount,
      spokenAmount: `${typedAmount} ${MUSD}`,
      // The token name is drawn smaller than the digits.
      fontSize: getFontSizeForInputLength(typedAmount.length + 3),
    };
  }
  const spokenAmount = `${symbol}${typedAmount}`;
  return {
    prefix: symbol,
    typedAmount,
    spokenAmount,
    fontSize: getFontSizeForInputLength(spokenAmount.length),
  };
};

interface ConversionProps {
  value: string;
  isMusdEntry: boolean;
  musd: BigNumber | undefined;
  rate: string | undefined;
  currency: string;
}

/** The typed amount in the other currency, once its rate is known. */
const getConversion = ({
  value,
  isMusdEntry,
  musd,
  rate,
  currency,
}: ConversionProps): string | undefined => {
  if (!isMusdEntry) {
    return musd?.isFinite() ? `≈ ${formatMusd(musd)} ${MUSD}` : undefined;
  }
  const typed = new BigNumber(value);
  const fiat = typed.isZero() ? typed : typed.times(rate ?? Number.NaN);
  return fiat.isFinite() ? `≈ ${moneyFormatFiat(fiat, currency)}` : undefined;
};

/** Shows the amount in the other currency, and switches to typing in it. */
const CurrencySwitch = ({
  onPress,
  ...amount
}: ConversionProps & { onPress: () => void }) => {
  const conversion = getConversion(amount);
  if (!conversion) {
    return <Skeleton width={96} height={20} className="rounded" />;
  }
  return (
    <ButtonBase
      size={ButtonBaseSize.Md}
      onPress={onPress}
      hitSlop={12}
      accessibilityHint={text('switch_to', {
        currency: amount.isMusdEntry ? amount.currency : MUSD,
      })}
      endIconName={IconName.SwapVertical}
      textProps={{
        color: TextColor.TextAlternative,
        fontWeight: FontWeight.Regular,
      }}
      className="h-auto self-center rounded-none bg-transparent px-0"
      testID={BankWithdrawAmountTestIds.SWITCH_CURRENCY}
    >
      {conversion}
    </ButtonBase>
  );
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
  const { prefix, typedAmount, spokenAmount, fontSize } = getAmountDisplay({
    value,
    isMusdEntry,
    symbol: symbol ?? '',
  });
  const getAmountColor = () => {
    if (problem) {
      return TextColor.ErrorDefault;
    }
    return isEmpty ? TextColor.TextMuted : TextColor.TextDefault;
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
        <CurrencySwitch
          value={value}
          isMusdEntry={isMusdEntry}
          musd={musd}
          rate={rate}
          currency={currency}
          onPress={handleSwitchCurrency}
        />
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
          accessibilityLabel={spokenAmount}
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
      <BankWithdrawToRow
        account={selected?.account}
        onPress={handleSelectAccount}
        testID={BankWithdrawAmountTestIds.ACCOUNT_ROW}
      />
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
