import React, { memo, useCallback, useMemo } from 'react';
import { useNavigation } from '@react-navigation/native';
import type { AppNavigationProp } from '../../../../../../core/NavigationService/types';
import { useSelector } from 'react-redux';
import { PaymentType } from '@metamask/money-mvmt-sdk';
import Routes from '../../../../../../constants/navigation/Routes';
import { RootState } from '../../../../../../reducers';
import { selectPaymentOverrideByTransactionId } from '../../../../../../selectors/transactionPayController';
import { NonEvmTokenIcon, TokenIcon, TokenIconVariant } from '../../token-icon';
import { useTransactionPayToken } from '../../../hooks/pay/useTransactionPayToken';
import { useTransactionPayWithdraw } from '../../../hooks/pay/useTransactionPayWithdraw';
import { useTransactionPayRequiredTokens } from '../../../hooks/pay/useTransactionPayData';
import { isEvmRequiredToken } from '../../../utils/transaction-pay';
import { useTransactionPayAvailableTokens } from '../../../hooks/pay/useTransactionPayAvailableTokens';
import { useAccountNoFundsAlert } from '../../../hooks/alerts/useAccountNoFundsAlert';
import { useTransactionPaySelectedFiatPaymentMethod } from '../../../hooks/pay/useTransactionPaySelectedFiatPaymentMethod';
import { Image, TouchableOpacity } from 'react-native';
import MoneyIcon from '../../../../../../images/money.png';
import {
  Box,
  FontWeight,
  Icon,
  IconColor,
  IconName,
  IconSize,
  Skeleton,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { useStyles } from '../../../../../hooks/useStyles';
import styleSheet from './pay-with-row.styles';
import { BigNumber } from 'bignumber.js';
import { strings } from '../../../../../../../locales/i18n';
import { useTransactionMetadataRequest } from '../../../hooks/transactions/useTransactionMetadataRequest';
import { hasTransactionType } from '@metamask/transaction-controller';
import { CONVERT_DEPOSIT_TYPES } from '../../../constants/confirmations';
import { isHardwareAccount } from '../../../../../../util/address';
import PaymentMethodIcon from '../../../../../UI/Ramp/Aggregator/components/PaymentMethodIcon';
import useFiatFormatter from '../../../../../UI/SimulationDetails/FiatDisplay/useFiatFormatter';
import {
  ConfirmationRowComponentIDs,
  TransactionPayComponentIDs,
} from '../../../ConfirmationView.testIds';
import { useConfirmationMetricEvents } from '../../../hooks/metrics/useConfirmationMetricEvents';
import { type PaymentMethod } from '@metamask/ramps-controller';
import { useParams } from '../../../../../../util/navigation/navUtils';
import {
  ConfirmationParams,
  PayWithOption,
} from '../../confirm/confirm-component';
import { SetPayTokenRequest } from '../../../hooks/pay/useAutomaticTransactionPayToken';
import { useIsMoneyAccountFlagDefault } from '../../../hooks/pay/useIsMoneyAccountFlagDefault';
import { useConfirmationContext } from '../../../context/confirmation-context';
import { useTheme } from '../../../../../../util/theme';
import { usePayTokenAccountBalance } from '../../../hooks/pay/usePayTokenAccountBalance';
import { decodePaymentTokenAssetId } from '../../../../../../util/transactions/payment-token';
import {
  usePerpsTransferBalance,
  usePerpsTransferTarget,
} from '../../../hooks/pay/usePerpsTransferTarget';
import { getPerpsBalanceProvider } from '../../../utils/perps-balance-asset';
import type { PerpsProviderSelection } from '../../../utils/perps-lighter-transaction-type';
import { PerpsProviderAvatar } from '../perps-select-row';
import useMoneyAccountBalance from '../../../../../UI/Money/hooks/useMoneyAccountBalance';
import { isMoneyAccountFunding } from '../../../utils/transaction-pay';
import { parseCaipAssetType } from '@metamask/utils';

interface PayWithRouteParams {
  preferredPaymentToken?: SetPayTokenRequest;
}

function PayWithRowComponent({
  isResultReady,
}: { isResultReady?: boolean } = {}) {
  const transactionMeta = useTransactionMetadataRequest();
  const transactionId = transactionMeta?.id ?? '';
  const paymentOverride = useSelector((state: RootState) =>
    selectPaymentOverrideByTransactionId(state, transactionId),
  );
  const { payToken } = useTransactionPayToken();
  const selectedFiatPaymentMethod =
    useTransactionPaySelectedFiatPaymentMethod();
  const { payWithOption } = useParams<ConfirmationParams>({});
  const isDefaultMoneyAccount = useIsMoneyAccountFlagDefault();

  // Nav-param means money home pre-set the method; bottom-sheet selection doesn't set this.
  if (payWithOption === PayWithOption.MoneyAccount) {
    return null;
  }

  // Explicit selection via controller — always honor it. A Money Account
  // deposit funded from Solana keeps the override for its second leg but shows
  // the Solana source.
  if (
    isMoneyAccountFunding({
      paymentOverride,
      payToken,
      transactionMeta,
    })
  ) {
    return <PayWithRowMoneyAccount />;
  }

  const perpsBalanceProvider = getPerpsBalanceProvider(payToken?.assetId);
  if (perpsBalanceProvider) {
    return <PayWithRowPerpsAccount provider={perpsBalanceProvider} />;
  }

  // Flag default only before a token or fiat method is chosen. Clearing the
  // money-account override leaves the selected pay token in place, and that
  // token is what the row should show.
  if (
    isDefaultMoneyAccount &&
    !payToken &&
    !selectedFiatPaymentMethod &&
    !isResultReady
  ) {
    return <PayWithRowMoneyAccount />;
  }

  return <PayWithRowInteractive />;
}

export const PayWithRow = memo(PayWithRowComponent);

function PayWithRowLayout({
  label,
  disabled,
  showArrow,
  onPress,
  children,
}: {
  label: string;
  disabled?: boolean;
  showArrow?: boolean;
  onPress?: () => void;
  children: React.ReactNode;
}) {
  const { styles } = useStyles(styleSheet, {});

  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={disabled}
      testID={ConfirmationRowComponentIDs.PAY_WITH}
    >
      <Box
        className="flex-row items-center justify-between"
        style={styles.container}
      >
        <Text
          variant={TextVariant.BodyMd}
          color={disabled ? TextColor.TextMuted : TextColor.TextAlternative}
        >
          {label}
        </Text>
        <Box className="flex-row items-center gap-2">
          {children}
          {showArrow && (
            <Icon
              name={IconName.ArrowDown}
              size={IconSize.Sm}
              color={disabled ? IconColor.IconMuted : IconColor.IconAlternative}
            />
          )}
        </Box>
      </Box>
    </TouchableOpacity>
  );
}

function PayWithRowInteractive() {
  const navigation = useNavigation<AppNavigationProp>();
  const { payToken } = useTransactionPayToken();
  const { isWithdraw } = useTransactionPayWithdraw();
  const isPerpsTransfer = Boolean(usePerpsTransferTarget());
  const requiredTokens = useTransactionPayRequiredTokens();
  const accountNoFundsAlert = useAccountNoFundsAlert();
  const hasAccountNoFunds = accountNoFundsAlert.length > 0;
  const { hasTokens: hasAvailableTokens } = useTransactionPayAvailableTokens();
  const selectedFiatPaymentMethod =
    useTransactionPaySelectedFiatPaymentMethod();
  const formatFiat = useFiatFormatter({ currency: 'usd' });
  const { setConfirmationMetric } = useConfirmationMetricEvents();
  const { preferredPaymentToken } = useParams<PayWithRouteParams>({});

  const transactionMeta = useTransactionMetadataRequest();
  const {
    txParams: { from },
  } = transactionMeta ?? { txParams: {} };
  const isConvertDeposit = hasTransactionType(
    transactionMeta,
    CONVERT_DEPOSIT_TYPES,
  );

  const { balanceUsd: accountBalanceUsd } = usePayTokenAccountBalance();
  const { isHeadlessBuyInProgress } = useConfirmationContext();
  const canEdit = !isHardwareAccount(from ?? '');

  const isDisabled = !canEdit || isHeadlessBuyInProgress;

  const handleClick = useCallback(() => {
    if (isDisabled) return;
    setConfirmationMetric({
      properties: {
        mm_pay_token_list_opened: true,
      },
    });
    navigation.navigate(Routes.CONFIRMATION_PAY_WITH_BOTTOM_SHEET, {
      preferredPaymentToken,
    });
  }, [isDisabled, navigation, preferredPaymentToken, setConfirmationMetric]);

  let label = strings('confirm.label.pay_with');
  if (isPerpsTransfer) {
    label = strings('confirm.label.to');
  } else if (isWithdraw) {
    label = strings('confirm.label.receive_as');
  } else if (isConvertDeposit) {
    label = strings('confirm.label.convert');
  }

  // For withdrawals, default to the primary required token (where funds are going)
  // if no payment token has been explicitly selected.
  // Filter out skipIfBalance (optional if user already holds) and allowUnderMinimum
  // (fallback/optional) entries — neither represents the primary destination token.
  const defaultWithdrawToken = requiredTokens
    ?.filter(isEvmRequiredToken)
    .find((token) => !token.skipIfBalance && !token.allowUnderMinimum);
  const displayToken = useMemo(() => {
    if (hasAccountNoFunds) {
      return null;
    }
    const payTokenAsset = decodePaymentTokenAssetId(payToken);
    const payTokenDisplay =
      payToken && payTokenAsset
        ? { ...payTokenAsset, symbol: payToken.symbol }
        : undefined;
    if (isWithdraw) {
      return payTokenDisplay ?? defaultWithdrawToken ?? null;
    }
    return payTokenDisplay ?? null;
  }, [hasAccountNoFunds, isWithdraw, payToken, defaultWithdrawToken]);

  const balanceUsdFormatted = useMemo(
    () =>
      formatFiat(
        new BigNumber(accountBalanceUsd).decimalPlaces(2, BigNumber.ROUND_DOWN),
      ),
    [formatFiat, accountBalanceUsd],
  );

  if (selectedFiatPaymentMethod) {
    return (
      <PayWithFiatPaymentMethodRow
        paymentMethod={selectedFiatPaymentMethod}
        label={
          isWithdraw
            ? strings('confirm.label.receive_as')
            : strings('confirm.label.pay_with')
        }
        disabled={isDisabled}
        hasFrom={Boolean(from)}
        onPress={handleClick}
      />
    );
  }

  // A non-EVM source, such as Solana, has no Hex chain and address to look up.
  if (payToken && !decodePaymentTokenAssetId(payToken) && !hasAccountNoFunds) {
    return (
      <PayWithRowLayout
        label={label}
        disabled={isDisabled}
        showArrow={Boolean(from)}
        onPress={handleClick}
      >
        <NonEvmTokenIcon
          assetId={payToken.assetId}
          chainId={parseCaipAssetType(payToken.assetId).chainId}
          symbol={payToken.symbol}
          variant={TokenIconVariant.Row}
        />
        <Text
          variant={TextVariant.BodyMd}
          fontWeight={FontWeight.Medium}
          color={isDisabled ? TextColor.TextMuted : TextColor.TextDefault}
          testID={TransactionPayComponentIDs.PAY_WITH_SYMBOL}
        >
          {payToken.symbol}
          <Text
            color={TextColor.TextAlternative}
            testID={TransactionPayComponentIDs.PAY_WITH_BALANCE}
          >
            {` (${balanceUsdFormatted})`}
          </Text>
        </Text>
      </PayWithRowLayout>
    );
  }

  if (!displayToken) {
    // Show skeleton only while tokens exist to auto-select from.
    // Without available tokens the skeleton never resolves (e.g. perps
    // deposit with zero balance and no fiat payment method selected).
    if (!hasAccountNoFunds && hasAvailableTokens) {
      return <PayWithRowSkeleton />;
    }

    return (
      <PayWithRowEmpty
        label={label}
        disabled={isDisabled}
        hasFrom={Boolean(from)}
        onPress={handleClick}
      />
    );
  }

  return (
    <PayWithRowLayout
      label={label}
      disabled={isDisabled}
      showArrow={Boolean(from)}
      onPress={handleClick}
    >
      <TokenIcon
        address={displayToken.address}
        chainId={displayToken.chainId}
        symbol={displayToken.symbol}
        variant={TokenIconVariant.Row}
      />
      <Text
        variant={TextVariant.BodyMd}
        fontWeight={FontWeight.Medium}
        color={isDisabled ? TextColor.TextMuted : TextColor.TextDefault}
        testID={TransactionPayComponentIDs.PAY_WITH_SYMBOL}
      >
        {displayToken.symbol}
        {!isWithdraw && (
          <Text
            color={TextColor.TextAlternative}
            testID={TransactionPayComponentIDs.PAY_WITH_BALANCE}
          >
            {` (${balanceUsdFormatted})`}
          </Text>
        )}
      </Text>
    </PayWithRowLayout>
  );
}

function PayWithFiatPaymentMethodRow({
  paymentMethod,
  label,
  disabled,
  hasFrom,
  onPress,
}: {
  paymentMethod: PaymentMethod;
  label: string;
  disabled: boolean;
  hasFrom: boolean;
  onPress: () => void;
}) {
  const { colors } = useTheme();

  return (
    <PayWithRowLayout
      label={label}
      disabled={disabled}
      showArrow={hasFrom}
      onPress={onPress}
    >
      <PaymentMethodIcon
        paymentMethodType={paymentMethod.paymentType as PaymentType}
        size={20}
        color={disabled ? colors.icon.muted : colors.icon.default}
      />
      <Text
        variant={TextVariant.BodyMd}
        fontWeight={FontWeight.Medium}
        color={disabled ? TextColor.TextMuted : TextColor.TextDefault}
        testID={TransactionPayComponentIDs.PAY_WITH_SYMBOL}
      >
        {paymentMethod.name}
      </Text>
    </PayWithRowLayout>
  );
}

function PayWithRowEmpty({
  label,
  disabled,
  hasFrom,
  onPress,
}: {
  label: string;
  disabled: boolean;
  hasFrom: boolean;
  onPress: () => void;
}) {
  return (
    <PayWithRowLayout
      label={label}
      disabled={disabled}
      showArrow={hasFrom}
      onPress={onPress}
    >
      <Text
        variant={TextVariant.BodyMd}
        fontWeight={FontWeight.Medium}
        color={TextColor.TextAlternative}
        testID={TransactionPayComponentIDs.PAY_WITH_SYMBOL}
      >
        {strings('confirm.label.select_payment_method')}
      </Text>
    </PayWithRowLayout>
  );
}

function PayWithRowMoneyAccount() {
  const navigation = useNavigation<AppNavigationProp>();
  const { isWithdraw } = useTransactionPayWithdraw();
  const isPerpsTransfer = Boolean(usePerpsTransferTarget());
  const showBalance = !isWithdraw && !isPerpsTransfer;
  const { withdrawableFiatFormatted } = useMoneyAccountBalance({
    enabled: showBalance,
  });
  const { styles } = useStyles(styleSheet, {});
  const { setConfirmationMetric } = useConfirmationMetricEvents();
  const { preferredPaymentToken } = useParams<PayWithRouteParams>({});

  const handleClick = useCallback(() => {
    setConfirmationMetric({
      properties: { mm_pay_token_list_opened: true },
    });
    navigation.navigate(Routes.CONFIRMATION_PAY_WITH_BOTTOM_SHEET, {
      preferredPaymentToken,
    });
  }, [navigation, preferredPaymentToken, setConfirmationMetric]);

  let label = strings('confirm.label.pay_with');
  if (isPerpsTransfer) {
    label = strings('confirm.label.to');
  } else if (isWithdraw) {
    label = strings('confirm.label.receive_as');
  }

  return (
    <PayWithRowLayout label={label} showArrow onPress={handleClick}>
      <Image source={MoneyIcon} style={styles.moneyIcon} />
      <Text
        variant={TextVariant.BodyMd}
        fontWeight={FontWeight.Medium}
        color={TextColor.TextDefault}
        testID={TransactionPayComponentIDs.PAY_WITH_SYMBOL}
      >
        {strings('confirm.pay_with_bottom_sheet.money_account')}
        {showBalance && withdrawableFiatFormatted && (
          <Text
            color={TextColor.TextAlternative}
            testID={TransactionPayComponentIDs.PAY_WITH_BALANCE}
          >
            {` (${withdrawableFiatFormatted})`}
          </Text>
        )}
      </Text>
    </PayWithRowLayout>
  );
}

function PayWithRowPerpsAccount({
  provider,
}: {
  provider: PerpsProviderSelection;
}) {
  const navigation = useNavigation<AppNavigationProp>();
  const { setConfirmationMetric } = useConfirmationMetricEvents();
  const { preferredPaymentToken } = useParams<PayWithRouteParams>({});
  const balance = usePerpsTransferBalance(provider);
  const isPerpsTransfer = Boolean(usePerpsTransferTarget());

  const handleClick = useCallback(() => {
    setConfirmationMetric({
      properties: { mm_pay_token_list_opened: true },
    });
    navigation.navigate(Routes.CONFIRMATION_PAY_WITH_BOTTOM_SHEET, {
      preferredPaymentToken,
    });
  }, [navigation, preferredPaymentToken, setConfirmationMetric]);

  return (
    <PayWithRowLayout
      label={strings(
        isPerpsTransfer ? 'confirm.label.to' : 'confirm.label.pay_with',
      )}
      showArrow
      onPress={handleClick}
    >
      <PerpsProviderAvatar provider={provider} />
      <Text
        variant={TextVariant.BodyMd}
        fontWeight={FontWeight.Medium}
        color={TextColor.TextDefault}
        testID={TransactionPayComponentIDs.PAY_WITH_SYMBOL}
      >
        {strings(`confirm.perps_withdraw_from.${provider}`)}
        <Text
          color={TextColor.TextAlternative}
          testID={TransactionPayComponentIDs.PAY_WITH_BALANCE}
        >
          {` (${balance})`}
        </Text>
      </Text>
    </PayWithRowLayout>
  );
}

export function PayWithRowSkeleton() {
  const { styles } = useStyles(styleSheet, {});

  return (
    <Box
      testID="pay-with-row-skeleton"
      className="flex-row items-center justify-between"
      style={styles.container}
    >
      <Skeleton height={18} width={60} />
      <Box className="flex-row items-center gap-2">
        <Skeleton height={20} width={20} style={styles.skeletonCircle} />
        <Skeleton height={18} width={120} />
      </Box>
    </Box>
  );
}
