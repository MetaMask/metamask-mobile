import React, { useCallback, useEffect, useMemo } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  Box,
  Text,
  TextVariant,
  TextColor,
  Skeleton,
  Button,
  ButtonVariant,
  ButtonSize,
  ButtonIcon,
  ButtonIconSize,
  AvatarAccount,
  AvatarBaseSize,
  IconColor,
  IconName,
  KeyValueRow,
  KeyValueRowVariant,
  BannerAlert,
  BannerAlertSeverity,
  toast,
  ToastSeverity,
} from '@metamask/design-system-react-native';
import { AccessibilityInfo } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { AppNavigationProp } from '../../../../../core/NavigationService/types';
import { useSelector } from 'react-redux';
import { useCardHeaderHandlers } from '../../hooks/useCardHeaderHandlers';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import I18n, { strings } from '../../../../../../locales/i18n';
import { getAvatarAccountVariant } from '../../../../../component-library/components-temp/MultichainAccounts/avatarAccountVariant';
import useRedeemableWallet, {
  type RedeemableWalletMode,
  type RedeemableWalletState,
} from '../../hooks/useRedeemableWallet';
import { FLAT_BANNER_ALERT_STYLE } from '../../../shared/flatBannerAlertStyle';
import useRedeemDestination from '../../hooks/useRedeemDestination';
import { useMoneyAccountCardLinkage } from '../../hooks/useMoneyAccountCardLinkage';
import { selectCardHomeDataStatus } from '../../../../../selectors/cardController';
import { useRedeemWalletAnalytics } from './hooks/useRedeemWalletAnalytics';
import { getMemoizedInternalAccountByAddress } from '../../../../../selectors/accountsController';
import { selectAvatarAccountType } from '../../../../../selectors/settings';
import {
  selectCurrencyRates,
  selectCurrentCurrency,
} from '../../../../../selectors/currencyRateController';
import { getUsdToFiatConversionRate } from '../../../Money/utils/moneyActivityFiat';
import { getStablecoinFiatAmount } from '../../util/getStablecoinFiatAmount';
import { formatWithThreshold } from '../../../../../util/assets';
import { formatAddress } from '../../../../../util/address';
import type { RootState } from '../../../../../reducers';
import MoneyBalanceIcon from '../../../../../images/money-balance.svg';
import CardMessageBox from '../../components/CardMessageBox/CardMessageBox';
import Routes from '../../../../../constants/navigation/Routes';
import {
  formatAmount,
  formatCurrency,
  getRedeemWithdrawalAmounts,
} from './RedeemWallet.utils';
import { REDEEM_CONFIG } from './RedeemWallet.config';
import Engine from '../../../../../core/Engine';
import { CardRedeemWithdrawalInProgressError } from '../../../../../core/Engine/controllers/card-controller/provider-types';
import { capRedeemAmount } from '../../../../../core/Engine/controllers/card-controller/utils/redeemAmount';
import HeaderStandardGlass from '../../../../../component-library/components-temp/HeaderStandardGlass';
import { selectGlassHeadersEnabled } from '../../../../../selectors/featureFlagController/glassHeaders';

interface RedeemWalletProps {
  mode: RedeemableWalletMode;
}

interface RedeemWalletViewProps extends RedeemWalletProps {
  /** The balance and withdraw, from the provider's wallet or another source. */
  source: RedeemableWalletState;
}

/** The redeem screen for any source of balance and withdraw. */
export const RedeemWalletView: React.FC<RedeemWalletViewProps> = ({
  mode,
  source,
}) => {
  const config = REDEEM_CONFIG[mode];
  const { testIds } = config;
  const navigation = useNavigation<AppNavigationProp>();
  const tw = useTailwind();
  const headerHandlers = useCardHeaderHandlers('back');
  const isGlassHeader = useSelector(selectGlassHeadersEnabled) === true;

  const cardHomeDataStatus = useSelector(selectCardHomeDataStatus);
  const currencyRates = useSelector(selectCurrencyRates);
  const currentCurrency = useSelector(selectCurrentCurrency);
  const { startLinkFlow, canLink: canLinkMoneyAccount } =
    useMoneyAccountCardLinkage();

  const {
    wallet,
    isLoading,
    isFetchingWallet,
    error,
    fetchWallet,
    estimation,
    isEstimating,
    estimationError,
    fetchEstimation,
    withdraw,
    isWithdrawing,
    withdrawError,
    monitoringStatus,
    monitoringError,
    resetWithdraw,
    breakdown,
    notice,
    labels,
    destination: sourceDestination,
  } = source;

  const balance = capRedeemAmount(wallet?.balance ?? '0');
  const currency = formatCurrency(wallet?.currency ?? '');
  const isWithdrawable = wallet?.isWithdrawable ?? false;

  const feePrice = estimation?.price ?? '0';
  const { roundedFeeNum, expectedToReceiveNumber, hasInsufficientBalance } =
    getRedeemWithdrawalAmounts(balance, feePrice);

  const resolvedDestination = useRedeemDestination({
    currency: wallet?.currency,
    network: estimation?.network,
  });
  const destination = sourceDestination ?? resolvedDestination;

  const avatarAccountType = useSelector(selectAvatarAccountType);
  const receivingAddress = destination.receivingAddress;
  const receivingAccount = useSelector((state: RootState) =>
    receivingAddress
      ? getMemoizedInternalAccountByAddress(state, receivingAddress)
      : undefined,
  );

  const headlineBalance = useMemo(() => {
    if (config.showFiatBalance) {
      const usdToFiat = getUsdToFiatConversionRate(currencyRates);
      const balanceNum = parseFloat(balance);
      const fiatAmount = getStablecoinFiatAmount(balanceNum, usdToFiat);
      if (fiatAmount !== undefined) {
        return formatWithThreshold(fiatAmount, 0.01, I18n.locale, {
          style: 'currency',
          currency: currentCurrency?.toUpperCase() || 'USD',
        });
      }
    }
    return `${formatAmount(balance)} ${currency}`;
  }, [
    config.showFiatBalance,
    currencyRates,
    balance,
    currentCurrency,
    currency,
  ]);

  const destinationChip = useMemo(() => {
    if (destination.isMoneyAccountDestination) {
      return (
        <Box className="min-w-0 shrink flex-row items-center gap-2">
          <MoneyBalanceIcon width={24} height={24} name="money-balance" />
          <Text
            variant={TextVariant.BodyMd}
            color={TextColor.TextAlternative}
            numberOfLines={1}
            className="shrink"
          >
            {strings('card.card_spending_limit.money_account_label')}
          </Text>
        </Box>
      );
    }
    if (!receivingAddress) {
      return null;
    }
    return (
      <Box className="min-w-0 shrink flex-row items-center gap-2">
        <AvatarAccount
          address={receivingAddress}
          variant={getAvatarAccountVariant(avatarAccountType)}
          size={AvatarBaseSize.Sm}
        />
        <Text
          variant={TextVariant.BodyMd}
          color={TextColor.TextAlternative}
          numberOfLines={1}
          className="shrink"
        >
          {receivingAccount?.metadata?.name ||
            formatAddress(receivingAddress, 'short')}
        </Text>
      </Box>
    );
  }, [
    destination.isMoneyAccountDestination,
    receivingAddress,
    receivingAccount,
    avatarAccountType,
  ]);

  const isFundingStatusLoading =
    cardHomeDataStatus === 'idle' || cardHomeDataStatus === 'loading';
  const hasFundingStatusError = cardHomeDataStatus === 'error';
  const isFundingStatusLoaded = cardHomeDataStatus === 'success';
  const isFundingStatusUnavailable =
    isFundingStatusLoading || hasFundingStatusError;
  const showLoadingError = !!error || hasFundingStatusError;

  // Retry only the sources that failed: the wallet query and/or card home data.
  // Card home data is forced because the controller skips fresh-looking fetches.
  // The button stays disabled while a wallet refetch is in flight: after an
  // error the query is no longer "loading", only "fetching".
  const handleRetryLoad = useCallback(() => {
    if (error) {
      fetchWallet().catch(() => undefined);
    }
    if (hasFundingStatusError) {
      Engine.context.CardController.fetchCardHomeData({ force: true }).catch(
        () => undefined,
      );
    }
  }, [error, fetchWallet, hasFundingStatusError]);

  const useMoneyAccountFlow = destination.isMoneyAccountDestination;
  const needsSetup =
    isFundingStatusLoaded &&
    destination.isResolved &&
    !destination.hasApprovedDestination;
  const showSetupBanner =
    needsSetup && (!useMoneyAccountFlow || canLinkMoneyAccount);

  const { trackRedeemButton } = useRedeemWalletAnalytics({
    mode,
    isWalletLoading: isLoading,
    isFundingStatusLoading,
    hasLoadingError: showLoadingError,
    hasEstimation: !!estimation,
    hasEstimationError: !!estimationError,
    isDestinationResolved: destination.isResolved,
    isMoneyAccountDestination: destination.isMoneyAccountDestination,
    isWithdrawable,
    needsSetup,
    hasInsufficientBalance,
  });

  // Fetch when wallet data becomes available (including late loads while focused).
  useEffect(() => {
    if (wallet) {
      fetchEstimation().catch(() => undefined);
    }
  }, [wallet, fetchEstimation]);

  // Refresh estimation whenever the screen regains focus.
  useFocusEffect(
    useCallback(() => {
      if (wallet) {
        fetchEstimation().catch(() => undefined);
      }
    }, [wallet, fetchEstimation]),
  );

  useEffect(() => {
    const isFailed = monitoringStatus === 'failed' || !!monitoringError;
    const isSuccess = monitoringStatus === 'success';
    // A rejected submit for an already-in-flight redeem (this mode or the
    // other) is not a real failure — the controller owns the outcome.
    const submitFailed =
      !!withdrawError &&
      !(withdrawError instanceof CardRedeemWithdrawalInProgressError);

    // A withdrawal still in flight has no result yet, so wait. A known
    // failure is shown immediately: the claim lock can stay held so the
    // same voucher is not submitted again.
    const hasKnownFailure = isFailed || submitFailed;
    if (
      monitoringStatus === 'monitoring' ||
      (isWithdrawing && !hasKnownFailure)
    ) {
      return;
    }

    if (isSuccess) {
      const successMessage =
        labels?.success ?? strings(config.strings.withdrawalSuccess);
      AccessibilityInfo.announceForAccessibility(successMessage);
      toast({
        title: successMessage,
        description:
          !labels?.success && config.strings.withdrawalSuccessDescription
            ? strings(config.strings.withdrawalSuccessDescription)
            : undefined,
        severity: ToastSeverity.Success,
        hasNoTimeout: false,
        showCloseButton: false,
      });
      resetWithdraw();
      navigation.goBack();
      return;
    }

    if (isFailed || submitFailed) {
      toast({
        title: labels?.failure ?? strings(config.strings.withdrawalFailed),
        severity: ToastSeverity.Danger,
        hasNoTimeout: false,
        showCloseButton: false,
      });
      if (isFailed) {
        resetWithdraw();
      }
    }
  }, [
    monitoringStatus,
    monitoringError,
    withdrawError,
    isWithdrawing,
    navigation,
    config,
    labels,
    resetWithdraw,
  ]);

  const handleWithdraw = useCallback(async () => {
    if (
      needsSetup ||
      isFundingStatusUnavailable ||
      isWithdrawing ||
      monitoringStatus === 'monitoring' ||
      monitoringStatus === 'success'
    ) {
      return;
    }

    trackRedeemButton('withdraw');

    try {
      await fetchEstimation();
    } catch {
      // Estimation failure surfaces via estimationError / button state; still
      // allow withdraw — controller re-fetches estimation at submit time.
    }
    if (destination.isMoneyAccountDestination && destination.receivingAddress) {
      withdraw({
        amount: balance,
        moneyAccountAddress: destination.receivingAddress,
      });
    } else {
      withdraw(balance);
    }
  }, [
    balance,
    withdraw,
    fetchEstimation,
    trackRedeemButton,
    needsSetup,
    isFundingStatusUnavailable,
    isWithdrawing,
    monitoringStatus,
    destination.isMoneyAccountDestination,
    destination.receivingAddress,
  ]);

  const handleNavigateToSpendingLimit = useCallback(() => {
    navigation.navigate(Routes.CARD.SPENDING_LIMIT, {
      flow: 'enable',
      ...(destination.delegationToken
        ? { selectedToken: destination.delegationToken }
        : {}),
    });
  }, [navigation, destination.delegationToken]);

  const handleSetupPress = useCallback(() => {
    trackRedeemButton('setup');
    if (useMoneyAccountFlow) {
      startLinkFlow(config.moneyAccountOrigin);
      return;
    }
    handleNavigateToSpendingLimit();
  }, [
    trackRedeemButton,
    useMoneyAccountFlow,
    startLinkFlow,
    handleNavigateToSpendingLimit,
    config,
  ]);

  const handleOpenRefundInfo = useCallback(() => {
    trackRedeemButton('refund_info');
    navigation.navigate(Routes.CARD.MODALS.ID, {
      screen: Routes.CARD.MODALS.CREDIT_REFUND_TOOLTIP,
      params: { isMoneyAccount: destination.isMoneyAccountDestination },
    });
  }, [trackRedeemButton, navigation, destination.isMoneyAccountDestination]);

  // Keep the button locked through success until resetWithdraw/goBack run —
  // otherwise it briefly re-enables between monitor completion and navigation.
  const isProcessing =
    isWithdrawing ||
    monitoringStatus === 'monitoring' ||
    monitoringStatus === 'success';

  const buttonLabel = useMemo(() => {
    if (
      !isWithdrawable ||
      hasInsufficientBalance ||
      needsSetup ||
      isFundingStatusUnavailable ||
      !destination.isResolved
    ) {
      return (
        labels?.actionUnavailable ?? strings(config.strings.withdrawUnavailable)
      );
    }
    if (labels?.action) {
      return labels.action;
    }
    if (
      destination.isMoneyAccountDestination &&
      config.withdrawToMoneyAccount
    ) {
      return strings(config.withdrawToMoneyAccount);
    }
    return strings(config.strings.withdraw);
  }, [
    isWithdrawable,
    hasInsufficientBalance,
    needsSetup,
    isFundingStatusUnavailable,
    destination.isResolved,
    destination.isMoneyAccountDestination,
    config,
    labels,
  ]);

  const fundingWarningMessageType = useMoneyAccountFlow
    ? config.moneyAccountRequiredType
    : config.fundingRequiredType;

  const isButtonDisabled =
    isLoading ||
    !isWithdrawable ||
    isProcessing ||
    isEstimating ||
    hasInsufficientBalance ||
    isFundingStatusUnavailable ||
    !destination.isResolved ||
    needsSetup;

  return (
    <SafeAreaView
      style={tw.style('flex-1 bg-background-default')}
      edges={['bottom']}
      testID={testIds.CONTAINER}
    >
      <HeaderStandardGlass
        isGlass={isGlassHeader}
        isFloating={false}
        includesTopInset
        accessibilityRole="header"
        className="bg-background-default"
        {...headerHandlers}
      />
      <Box className="flex-1 px-4">
        {config.screenTitle ? (
          <Text variant={TextVariant.HeadingLg} className="py-2">
            {strings(config.screenTitle)}
          </Text>
        ) : null}
        {showSetupBanner ? (
          <Box className="pt-4" testID={testIds.FUNDING_WARNING}>
            <CardMessageBox
              messageType={fundingWarningMessageType}
              onConfirm={handleSetupPress}
            />
          </Box>
        ) : null}
        {notice ? (
          <Box className="pt-4" testID={testIds.NOTICE}>
            <BannerAlert
              severity={
                notice.severity === 'warning'
                  ? BannerAlertSeverity.Warning
                  : BannerAlertSeverity.Info
              }
              description={notice.description}
              style={FLAT_BANNER_ALERT_STYLE}
            />
          </Box>
        ) : null}

        <Box className="py-4" testID={testIds.BALANCE_TITLE}>
          {isLoading ? (
            <Skeleton height={32} width={160} style={tw.style('rounded-lg')} />
          ) : (
            <Text variant={TextVariant.HeadingLg}>{headlineBalance}</Text>
          )}
          <Box className="mt-1 flex-row items-center gap-1">
            <Text
              variant={TextVariant.BodySm}
              color={TextColor.TextAlternative}
            >
              {strings(config.strings.available)}
            </Text>
            {config.showRefundInfo ? (
              <ButtonIcon
                onPress={handleOpenRefundInfo}
                iconName={IconName.Info}
                size={ButtonIconSize.Sm}
                iconProps={{ color: IconColor.IconAlternative }}
                testID={testIds.REFUND_INFO_BUTTON}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              />
            ) : null}
          </Box>
        </Box>

        {showLoadingError ? (
          <Box
            className="items-center gap-3 rounded-xl bg-background-muted p-4"
            testID={testIds.LOADING_ERROR}
          >
            <Text
              variant={TextVariant.BodyMd}
              color={TextColor.TextAlternative}
            >
              {strings(config.strings.loadingError)}
            </Text>
            <Button
              variant={ButtonVariant.Secondary}
              size={ButtonSize.Md}
              onPress={handleRetryLoad}
              isDisabled={
                isLoading || isFetchingWallet || isFundingStatusLoading
              }
              testID={testIds.LOADING_ERROR_RETRY_BUTTON}
            >
              {strings(config.strings.retry)}
            </Button>
          </Box>
        ) : (
          <Box
            className="rounded-xl bg-background-muted p-4"
            testID={testIds.DETAILS_CARD}
          >
            <Box className="gap-3">
              {breakdown?.map((row) => (
                <KeyValueRow
                  key={row.key}
                  variant={KeyValueRowVariant.Summary}
                  className="h-auto px-0"
                  keyLabel={row.label}
                  value={
                    isLoading ? (
                      <Skeleton
                        height={20}
                        width={80}
                        style={tw.style('rounded-md')}
                      />
                    ) : (
                      row.value
                    )
                  }
                />
              ))}
              <KeyValueRow
                variant={KeyValueRowVariant.Summary}
                className="h-auto px-0"
                keyLabel={strings(config.strings.networkFee)}
                value={
                  isLoading || isEstimating ? (
                    <Skeleton
                      height={20}
                      width={80}
                      style={tw.style('rounded-md')}
                    />
                  ) : (
                    `${formatAmount(roundedFeeNum)} ${currency}`
                  )
                }
              />
              <KeyValueRow
                variant={KeyValueRowVariant.Summary}
                className="h-auto px-0"
                keyLabel={strings(config.strings.expectedToReceive)}
                value={
                  isLoading || isEstimating ? (
                    <Skeleton
                      height={20}
                      width={80}
                      style={tw.style('rounded-md')}
                    />
                  ) : (
                    `${formatAmount(expectedToReceiveNumber)} ${currency}`
                  )
                }
              />
              {(isLoading || isEstimating || destinationChip) && (
                <Box testID={testIds.TO_ROW}>
                  <KeyValueRow
                    variant={KeyValueRowVariant.Summary}
                    className="h-auto px-0"
                    keyLabel={strings(config.strings.to)}
                    value={
                      isLoading || isEstimating ? (
                        <Skeleton
                          height={20}
                          width={120}
                          style={tw.style('rounded-md')}
                        />
                      ) : (
                        destinationChip
                      )
                    }
                  />
                </Box>
              )}
            </Box>
          </Box>
        )}
      </Box>

      <Box className="px-4 pb-4">
        <Button
          variant={ButtonVariant.Primary}
          size={ButtonSize.Lg}
          onPress={handleWithdraw}
          isFullWidth
          isDisabled={isButtonDisabled}
          isLoading={isProcessing}
          testID={testIds.WITHDRAW_BUTTON}
        >
          {buttonLabel}
        </Button>
      </Box>
    </SafeAreaView>
  );
};

/** The provider's own wallet (Baanx credit refunds and mUSD back). */
const RedeemWallet: React.FC<RedeemWalletProps> = ({ mode }) => {
  const source = useRedeemableWallet(mode);
  return <RedeemWalletView mode={mode} source={source} />;
};

export default RedeemWallet;
