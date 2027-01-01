import React, {
  ReactNode,
  memo,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import { View } from 'react-native';
import { strings } from '../../../../../../../locales/i18n';
import {
  TransactionType,
  hasTransactionType,
} from '@metamask/transaction-controller';
import { BUY_FALLBACK_PAY_TYPES } from '../../../constants/confirmations';
import { AlertMessage } from '../../alerts/alert-message';
import { PayTokenAmount, PayTokenAmountSkeleton } from '../../pay-token-amount';
import { BalanceProjection } from '../../../../../UI/Money/components/BalanceProjection';
import { MembershipInfo } from '../../../external/subscriptions/components/membership-info';
import { useConfirmationFirstFrame } from '../../../context/confirmation-first-frame-context';
import { PayWithRow, PayWithRowSkeleton } from '../../rows/pay-with-row';
import {
  DepositKeyboard,
  DepositKeyboardSkeleton,
} from '../../deposit-keyboard';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { Box } from '../../../../../UI/Box/Box';
import { useTransactionCustomAmount } from '../../../hooks/transactions/useTransactionCustomAmount';
import { DepositPrefillStatus } from '../../../hooks/transactions/useDepositPrefillAmount';
import { useTransactionCustomAmountAlerts } from '../../../hooks/transactions/useTransactionCustomAmountAlerts';
import {
  CustomAmountStage,
  useCustomAmountStage,
} from '../../../hooks/custom-amount/useCustomAmountStage';
import useMMPayNavigation from '../../../hooks/ui/useMMPayNavigation';
import useClearConfirmationOnBackSwipe from '../../../hooks/ui/useClearConfirmationOnBackSwipe';
import {
  SetPayTokenRequest,
  useAutomaticTransactionPayToken,
} from '../../../hooks/pay/useAutomaticTransactionPayToken';
import { useIsFiatPaymentAvailable } from '../../../hooks/pay/useIsFiatPaymentAvailable';
import { useTransactionPayPostQuote } from '../../../hooks/pay/useTransactionPayPostQuote';
import {
  CustomAmount,
  CustomAmountSkeleton,
} from '../../transactions/custom-amount';
import { useTransactionPayFiatPayment } from '../../../hooks/pay/useTransactionPayData';
import { usePayWithMoneyAccountSection } from '../../../hooks/pay/sections/usePayWithMoneyAccountSection';
import { useTransactionPayMetrics } from '../../../hooks/pay/useTransactionPayMetrics';
import { useTransactionPayAvailableTokens } from '../../../hooks/pay/useTransactionPayAvailableTokens';
import { useTransactionPayAccountLoading } from '../../../hooks/pay/useTransactionPayAccountLoading';
import { isTransactionPayWithdraw } from '../../../utils/transaction';
import { useParams } from '../../../../../../util/navigation/navUtils';
import { ConfirmationParams } from '../../confirm/confirm-component';
import { useTransactionMetadataRequest } from '../../../hooks/transactions/useTransactionMetadataRequest';
import { useAccountNoFundsAlert } from '../../../hooks/alerts/useAccountNoFundsAlert';
import EngineService from '../../../../../../core/EngineService';
import Engine from '../../../../../../core/Engine';
import { getAmountUpdateErrorToastOptions } from '../../../../../../util/confirmation/transactions';
import { prefixError } from '../../../../../../util/transactions/error-prefix';
import { useTransactionPayToken } from '../../../hooks/pay/useTransactionPayToken';
import { useMoneyNoFeeTokens } from '../../../hooks/pay/useMoneyNoFeeTokens';
import PayAccountSelector from '../../PayAccountSelector';
import { AccountSelectorSkeleton } from '../../AccountSelector';
import { PerpsAccountPickerRow } from '../../rows/perps-account-picker-row';
import { DepositToRow } from '../../rows/deposit-to-row';
import { MoneyDepositToRow } from '../../rows/money-deposit-to-row';
import {
  PerpsReceiveToRow,
  type PerpsReceiveDestination,
} from '../../rows/perps-receive-to-row';
import {
  PerpsWithdrawFromRow,
  type PerpsWithdrawSource,
} from '../../rows/perps-withdraw-from-row';
import { PredictAccountPickerRow } from '../../rows/predict-account-picker-row';
import { useTransactionAccountOverride } from '../../../hooks/transactions/useTransactionAccountOverride';
import { useSyncPerpsLighterTransactionType } from '../../../hooks/transactions/useSyncPerpsLighterTransactionType';
import {
  getPerpsWithdrawType,
  perpsProviderSelectionForType,
} from '../../../utils/perps-lighter-transaction-type';
import { isPerpsVenueId } from '../../../../../UI/Perps/constants/venueIds';
import { CustomAmountInfoTestIds } from './custom-amount-info.testIds';
import {
  MM_PAY_AMOUNT_INPUT_TYPE_MANUAL_SNAPPED_MAX,
  useSnapAmountToMax,
} from '../../../hooks/custom-amount/useSnapAmountToMax';
import { useConfirmationContext } from '../../../context/confirmation-context';
import { useFiatFunnelMetricsAdapter } from '../../../../../UI/Ramp/hooks/useFiatFunnelMetricsAdapter';
import {
  getMoneyAccountDepositIntent,
  isFullBalanceDepositIntent,
} from '../../../../../UI/Money/hooks/useMoneyAccount';
import { Skeleton } from '../../../../../../component-library/components-temp/Skeleton';
import {
  CustomAmountBuy,
  getBuyMessage,
} from '../../custom-amount/custom-amount-buy';
import { CustomAmountTotals } from '../../custom-amount/custom-amount-totals';
import { CustomAmountConfirmButton } from '../../custom-amount/custom-amount-confirm-button';
import {
  Button,
  ButtonSize,
  ButtonVariant,
  Text,
  TextVariant,
  TextColor,
  toast,
} from '@metamask/design-system-react-native';

const AMOUNT_UPDATE_ERROR_PREFIX = 'MetaMask Pay: Amount Update: ';

export interface CustomAmountInfoProps {
  autoSelectFiatPayment?: boolean;
  /**
   * Runs when the user presses confirm, before the confirmation submits.
   * Resolve `false` to stop the submit. See `CustomAmountConfirmButton`.
   */
  beforeConfirm?: () => Promise<boolean>;
  children?: ReactNode;
  /**
   * Writes the amount on Continue in place of the MetaMask Pay amount update,
   * and is the only writer: amount prefetch and the first deposit clamp stay
   * off. Resolve `true` when the amount was written, `false` when a later
   * commit replaced this one. `Loading` holds while it runs, since it can do
   * work even for an unchanged amount. See `useTransactionCustomAmount`.
   */
  commitAmount?: (amountHuman: string) => Promise<boolean>;
  currency?: string;
  /**
   * Turns deposit prefill off, so only the user's tap commits the amount.
   */
  disableDepositPrefill?: boolean;
  disablePay?: boolean;
  /**
   * Prefix for the amount update error toast. `null` shows the error as it
   * is, for a flow whose errors are already the copy to show.
   */
  amountUpdateErrorPrefix?: string | null;
  /**
   * When the transaction asks for exact output, the amount entered is the
   * token amount at par. See `useTransactionCustomAmount`.
   */
  exactOutputAtPar?: boolean;
  hasMax?: boolean;
  hideAccountSelector?: boolean;
  preferredToken?: SetPayTokenRequest;
  footerText?: string;
  /**
   * When true, hides the default PayTokenAmount below the fiat amount.
   */
  hidePayTokenAmount?: boolean;
  /**
   * Callback fired when user presses Done after entering an amount.
   */
  onAmountSubmit?: () => void;
  /**
   * When true, clearing an edited amount back to `'0'` resets the transaction
   * back to a `'0'` draft via `updateTransactionPayAmount('0')`.
   */
  resetOnZero?: boolean;
  /**
   * When true, the confirm/continue button is disabled regardless of alert state.
   */
  disableConfirm?: boolean;
  /**
   * When true, the account selector is shown.
   */
  supportAccountSelection?: boolean;
}

export const CustomAmountInfo: React.FC<CustomAmountInfoProps> = memo(
  ({
    autoSelectFiatPayment,
    amountUpdateErrorPrefix = AMOUNT_UPDATE_ERROR_PREFIX,
    beforeConfirm,
    children,
    commitAmount,
    currency,
    disableConfirm,
    disableDepositPrefill = false,
    exactOutputAtPar = false,
    disablePay,
    hasMax,
    hideAccountSelector,
    onAmountSubmit,
    hidePayTokenAmount,
    preferredToken,
    resetOnZero,
    footerText,
    supportAccountSelection,
  }) => {
    const { headlessBuyError, setPendingFiatAmount } = useConfirmationContext();
    const transactionMeta = useTransactionMetadataRequest();
    const isMoneyAccountDeposit = hasTransactionType(transactionMeta, [
      TransactionType.moneyAccountDeposit,
    ]);
    const isFullBalanceMoneyDeposit =
      isMoneyAccountDeposit &&
      isFullBalanceDepositIntent(
        getMoneyAccountDepositIntent(transactionMeta?.batchId),
      );

    useClearConfirmationOnBackSwipe();

    // Undefined when the confirmation renders everything immediately.
    const firstFrame = useConfirmationFirstFrame();
    const isDeferredInitReady = !firstFrame || firstFrame.isFirstFrameComplete;

    // TRAM-3623 headless ramps funnel. The adapter owns screen-viewed tracking
    // and derives ramp_surface from the tx type, so non-money flows stay inert.
    const { trackAmountCommitted, trackContinue } =
      useFiatFunnelMetricsAdapter();

    const { isNative: isNativePayToken, payToken } = useTransactionPayToken();
    const { isMoneyNoFeeToken: isMoneyDepositNoFee } = useMoneyNoFeeTokens();
    const tw = useTailwind();
    const isMembershipSubscription = hasTransactionType(transactionMeta, [
      TransactionType.membershipSubscription,
    ]);

    const {
      amountFiat,
      amountFiatDebounced,
      amountHuman,
      depositPrefillStatus,
      hasInput,
      hasPrefetchedQuote,
      hasUserEditedAmountRef,
      isInputChanged,
      isPrefillPending,
      updatePendingAmount,
      updatePendingAmountPercentage,
      updateTokenAmount,
      isClampCommitPending,
      isClampCommitFailed,
    } = useTransactionCustomAmount({
      autoSelectFiatPayment,
      commitAmount,
      currency,
      disableDepositPrefill,
      exactOutputAtPar,
      resetOnZero,
    });

    const { hasTokens: hasAvailableTokens } =
      useTransactionPayAvailableTokens();
    const fiatPayment = useTransactionPayFiatPayment();
    const selectedFiatPaymentMethodId = fiatPayment?.selectedPaymentMethodId;
    const isDepositPrefillEnabled =
      depositPrefillStatus !== DepositPrefillStatus.Disabled;
    const isDepositPrefilled =
      depositPrefillStatus === DepositPrefillStatus.Prefilled;
    const isDepositPrefillLoading =
      depositPrefillStatus === DepositPrefillStatus.Loading;
    const skipDepositPrefill =
      depositPrefillStatus === DepositPrefillStatus.Skipped;

    const accountNoFundsAlert = useAccountNoFundsAlert();
    const hasAccountNoFunds = accountNoFundsAlert.length > 0;

    const {
      isAmountUpdating,
      stage: amountStage,
      runCommit,
      setStage,
    } = useCustomAmountStage({
      amountHuman,
      disablePay,
      hasAccountNoFunds,
      hasPrefetchedQuote,
      holdLoadingDuringCommit: commitAmount !== undefined,
      isFullBalanceMoneyDeposit,
      isDepositPrefillEnabled,
      isDepositPrefillLoading,
      skipDepositPrefill,
    });
    // A fixed membership payment never opens amount entry, including on errors
    // or when the selected funding source cannot cover the payment.
    const stage =
      isMembershipSubscription && amountStage === CustomAmountStage.AmountInput
        ? CustomAmountStage.NoQuote
        : amountStage;

    const confirmationParams = useParams<ConfirmationParams>();
    const perpsProviderFromType = perpsProviderSelectionForType(
      getPerpsWithdrawType(transactionMeta) ?? transactionMeta?.type,
    );
    const requestedPerpsProvider = confirmationParams?.perpsProvider;
    const initialPerpsProvider = isPerpsVenueId(requestedPerpsProvider)
      ? requestedPerpsProvider
      : perpsProviderFromType;
    const [perpsReceiveDestination, setPerpsReceiveDestination] =
      useState<PerpsReceiveDestination>(initialPerpsProvider);
    const [perpsWithdrawSource, setPerpsWithdrawSource] =
      useState<PerpsWithdrawSource>(initialPerpsProvider);
    useSyncPerpsLighterTransactionType({
      destination: perpsReceiveDestination,
      source: perpsWithdrawSource,
    });

    // React batches rapid presses before the state update rerenders, so keep a
    // synchronous guard separate from the render state.
    const isAmountUpdateInProgressRef = useRef(false);
    useMMPayNavigation(stage, setStage, isMembershipSubscription);
    const isFiatAvailable = useIsFiatPaymentAvailable();
    const moneyAccountSection = usePayWithMoneyAccountSection();
    const hasPaymentOption =
      hasAvailableTokens || isFiatAvailable || moneyAccountSection !== null;
    const fiatEverSelectedRef = useRef(false);
    if (selectedFiatPaymentMethodId) {
      fiatEverSelectedRef.current = true;
    }

    const shouldHideAccountSelector =
      hideAccountSelector && !fiatEverSelectedRef.current;
    const transactionId = transactionMeta?.id;
    const accountOverride = useTransactionAccountOverride();
    const isWithdraw = isTransactionPayWithdraw(transactionMeta);
    const isPayAccountLoading = useTransactionPayAccountLoading();

    const isMaxAvailable =
      (hasMax || isMoneyDepositNoFee) &&
      (isWithdraw || !isNativePayToken) &&
      !selectedFiatPaymentMethodId &&
      !shouldHideAccountSelector;

    const { isSnapToMax, resolveAmountFiat } = useSnapAmountToMax({
      isMaxAvailable,
    });

    const pendingFiatAmount = resolveAmountFiat(amountFiatDebounced);

    // Publish the amount being typed so confirmation-level alerts (and the
    // alert metrics that read them) can react to an over-cap amount the user
    // never commits — Done is disabled while the cap blocks the keypad.
    useEffect(() => {
      setPendingFiatAmount(pendingFiatAmount);
    }, [pendingFiatAmount, setPendingFiatAmount]);

    useEffect(
      () => () => {
        setPendingFiatAmount(undefined);
      },
      [setPendingFiatAmount],
    );

    const { alertContent, alertMessage: alertMessageBase } =
      useTransactionCustomAmountAlerts({
        isInputChanged,
        isKeyboardVisible: stage === CustomAmountStage.AmountInput,
        pendingFiatAmount,
        isClampCommitPending,
        isClampCommitFailed,
      });

    const hasAutoSubmittedPrefill = useRef(false);

    // A skipped prefill opens the keypad, but the skip can be transient while
    // the pay token and its balance resolve. Track the release so a prefill
    // that lands afterwards still auto-submits instead of being mistaken for
    // the user editing. Consumed on auto-submit so a keypad the user reopens
    // later is never dismissed from under them.
    const wasPrefillSkippedRef = useRef(skipDepositPrefill);
    const isPrefillSkipReleasedRef = useRef(false);

    // Tapping the amount is an explicit request to edit, which the user can
    // make as soon as the prefilled value renders — long before quotes arrive.
    // A prefill landing or re-running afterwards must not auto-submit that
    // keypad closed, which left the amount unresponsive until quotes settled.
    const hasUserOpenedKeypadRef = useRef(false);

    // Only a commit the user made freezes the amount while the request
    // prepares. An amount committed on their behalf by a prefill stays
    // tappable, so editing it never waits on quotes.
    const hasUserCommittedAmountRef = useRef(false);

    useEffect(() => {
      if (wasPrefillSkippedRef.current && !skipDepositPrefill) {
        isPrefillSkipReleasedRef.current = true;
      }
      wasPrefillSkippedRef.current = skipDepositPrefill;
    }, [skipDepositPrefill]);

    const handleDone = useCallback(async () => {
      // Back can reopen amount input during Continue, but it does not cancel
      // the update. Wait for it to settle before accepting another Continue.
      if (isAmountUpdateInProgressRef.current) {
        return;
      }

      isAmountUpdateInProgressRef.current = true;
      // Enter the loading stage: keyboard hidden, totals skeletons shown.
      setStage(CustomAmountStage.Loading);

      try {
        await runCommit(amountHuman, updateTokenAmount);

        if (selectedFiatPaymentMethodId && transactionId) {
          Engine.context.TransactionPayController.updateFiatPayment({
            transactionId,
            callback: (fp) => {
              fp.amountFiat = amountFiat;
            },
          });
        }

        // Amount committed (pre-quote) funnel event; only fires once the amount
        // has been successfully applied above (no-op for non-money flows).
        trackAmountCommitted();

        // Stay in Loading; the stage hook leaves Loading once quotes settle.
      } catch (error) {
        const isConfirmationDismissed =
          !Engine.context.TransactionController.state.transactions.some(
            (tx) => tx.id === transactionId,
          );
        if (isConfirmationDismissed) {
          return;
        }
        const shownError =
          amountUpdateErrorPrefix === null
            ? error
            : prefixError(error, amountUpdateErrorPrefix);
        toast(
          getAmountUpdateErrorToastOptions(shownError, () => toast.dismiss()),
        );
        // Reopen the keyboard so the user can retry; do not advance the flow.
        setStage(CustomAmountStage.AmountInput);
        return;
      } finally {
        isAmountUpdateInProgressRef.current = false;
      }
      EngineService.flushState();
      hasAutoSubmittedPrefill.current = true;
      // Notify the caller the amount was committed (e.g. to start quote-timing
      // instrumentation). Leaving Loading is owned solely by the stage hook's
      // exit effect, which waits for the quote fetch to settle, so we do not
      // clear the override here.
      onAmountSubmit?.();
    }, [
      amountFiat,
      amountHuman,
      amountUpdateErrorPrefix,
      onAmountSubmit,
      runCommit,
      selectedFiatPaymentMethodId,
      setStage,
      trackAmountCommitted,
      transactionId,
      updateTokenAmount,
    ]);

    const wasPrefillPending = useRef(isPrefillPending);
    useEffect(() => {
      if (
        wasPrefillPending.current &&
        !isPrefillPending &&
        !hasUserOpenedKeypadRef.current
      ) {
        void handleDone();
      }
      wasPrefillPending.current = isPrefillPending;
    }, [isPrefillPending, handleDone]);

    useEffect(() => {
      // Reset when prefill drops (e.g. pay token changed) so handleDone
      // re-fires once the new prefill amount is ready.
      if (!isDepositPrefilled) {
        hasAutoSubmittedPrefill.current = false;
        return;
      }

      // Never auto-submit while the user is actively editing on the keyboard.
      // The tokenKey in useDepositPrefillAmount can toggle hasPrefilled
      // (true → false → true) during background state changes, which resets
      // the guard above and would otherwise dismiss the keyboard mid-edit.
      // A keypad opened only because the prefill was skipped is not editing;
      // one the user opened by tapping the amount is.
      if (
        stage === CustomAmountStage.AmountInput &&
        (hasUserEditedAmountRef.current ||
          hasUserOpenedKeypadRef.current ||
          !isPrefillSkipReleasedRef.current)
      ) {
        return;
      }

      if (!hasAutoSubmittedPrefill.current && amountFiat !== '0') {
        hasAutoSubmittedPrefill.current = true;
        isPrefillSkipReleasedRef.current = false;
        void handleDone();
      }
    }, [
      isDepositPrefilled,
      amountFiat,
      handleDone,
      hasUserEditedAmountRef,
      stage,
    ]);

    const isMaxAutoSubmitPending = useRef(false);

    const handlePercentagePress = useCallback(
      (percentage: number, inputType?: string) => {
        const didApplyAmount = updatePendingAmountPercentage(
          percentage,
          inputType,
        );
        // Max must not submit the page when there is no balance to deposit /
        // withdraw — the amount stays $0, so leave the keyboard open instead of
        // stranding the user on a loading screen.
        if (percentage === 100 && didApplyAmount) {
          hasUserCommittedAmountRef.current = true;
          isMaxAutoSubmitPending.current = true;
          // Max defers the commit to the effect below once the amount lands;
          // show the loading skeleton through that gap rather than the derived
          // stage, matching the direct-commit path.
          setStage(CustomAmountStage.Loading);
        }
      },
      [updatePendingAmountPercentage, setStage],
    );

    const handleDonePress = useCallback(() => {
      hasUserCommittedAmountRef.current = true;

      if (isSnapToMax(amountFiat)) {
        handlePercentagePress(100, MM_PAY_AMOUNT_INPUT_TYPE_MANUAL_SNAPPED_MAX);
        return;
      }

      void handleDone();
    }, [amountFiat, handleDone, handlePercentagePress, isSnapToMax]);

    useEffect(() => {
      // Include `stage` so Max still commits when amountFiat is unchanged
      // (e.g. user already typed the max). Waiting only on amountFiat leaves
      // isMaxAutoSubmitPending armed and the Loading stage stranded.
      if (
        isMaxAutoSubmitPending.current &&
        stage === CustomAmountStage.Loading &&
        amountFiat !== '0'
      ) {
        isMaxAutoSubmitPending.current = false;
        void handleDone();
      }
    }, [amountFiat, handleDone, stage]);

    const handleAmountPress = useCallback(() => {
      hasUserOpenedKeypadRef.current = true;
      setStage(CustomAmountStage.AmountInput);
    }, [setStage]);

    const isAccountSelectionNeeded =
      supportAccountSelection && !accountOverride;

    const hideBuyForNoFunds =
      Boolean(accountOverride) &&
      (hasAccountNoFunds || stage === CustomAmountStage.Loading);

    const showBuyForSkippedPrefill =
      skipDepositPrefill &&
      hasTransactionType(transactionMeta, BUY_FALLBACK_PAY_TYPES);

    const showBuyButton =
      (!hasPaymentOption || hasAccountNoFunds) &&
      !hideBuyForNoFunds &&
      !isPayAccountLoading &&
      (!isDepositPrefillEnabled || showBuyForSkippedPrefill);

    const alertMessage =
      alertMessageBase ??
      headlessBuyError ??
      (showBuyButton ? getBuyMessage(transactionMeta) : undefined);

    const hasAlert =
      stage !== CustomAmountStage.Loading && Boolean(alertMessage);

    const hasBlockingAlert = hasAlert && !headlessBuyError;

    // Keep payment details fixed while the amount update prepares the request.
    // Once quote loading takes over, reopening a picker is safe and keeps the
    // loading screen responsive.
    const shouldBlockReviewRows = isAmountUpdating;

    return (
      <Box style={tw`flex-1 flex-col justify-between`}>
        <Box style={tw`flex-1 items-center justify-center gap-3.5`}>
          <View style={tw`items-center self-stretch`}>
            <CustomAmount
              amountFiat={amountFiat}
              currency={currency}
              hasAlert={hasAlert}
              isLoading={
                !hasAccountNoFunds &&
                stage !== CustomAmountStage.AmountInput &&
                (isPrefillPending || isDepositPrefillLoading)
              }
              // Editable amounts remain an escape hatch from stalled quotes.
              onPress={isMembershipSubscription ? undefined : handleAmountPress}
              disabled={!hasPaymentOption}
              showCursor={
                !isMembershipSubscription &&
                stage === CustomAmountStage.AmountInput
              }
            />
            {/* Reserves space in normal flow so alerts never overlap bottomBlock.
                min-h-6 keeps the amount steady for one-line captions; taller alerts grow in-flow. */}
            <View style={tw`mt-3.5 min-h-6 items-center self-stretch`}>
              {hasAlert ? (
                <AlertMessage
                  content={alertContent}
                  alertMessage={alertMessage}
                />
              ) : (
                <>
                  {!hidePayTokenAmount &&
                    disablePay !== true &&
                    !isMembershipSubscription &&
                    (isMoneyAccountDeposit ? (
                      <BalanceProjection
                        amountFiat={amountFiat}
                        projectedYears={1}
                      />
                    ) : (
                      <PayTokenAmount
                        amountHuman={amountHuman}
                        disabled={!hasPaymentOption || isAccountSelectionNeeded}
                      />
                    ))}
                  {!hidePayTokenAmount && children}
                </>
              )}
            </View>
          </View>
        </Box>
        <Box
          gap={16}
          testID={CustomAmountInfoTestIds.BOTTOM_BLOCK}
          style={tw`pb-4`}
        >
          {isMembershipSubscription &&
            !hasAlert &&
            !hidePayTokenAmount &&
            disablePay !== true && (
              // The caption under the amount only reserves one line. This
              // banner is taller, so it stays in the bottom block.
              <MembershipInfo amountFiat={amountFiat} />
            )}
          {stage === CustomAmountStage.AmountInput &&
            !isFullBalanceMoneyDeposit && (
              <>
                {supportAccountSelection &&
                  !selectedFiatPaymentMethodId &&
                  !shouldHideAccountSelector && (
                    <PayAccountSelector
                      style={tw`-mb-1 border-b border-muted`}
                    />
                  )}
                <PerpsAccountPickerRow />
                <PredictAccountPickerRow />
                <PerpsWithdrawFromRow
                  source={perpsWithdrawSource}
                  onSourceChange={setPerpsWithdrawSource}
                />
                {disablePay !== true &&
                  (isPayAccountLoading ? (
                    <PayWithRowSkeleton />
                  ) : (
                    (hasPaymentOption || hasAccountNoFunds) && (
                      <>
                        <PayWithRow />
                        <DepositToRow />
                      </>
                    )
                  ))}
                <MoneyDepositToRow />
                <PerpsReceiveToRow
                  destination={perpsReceiveDestination}
                  onDestinationChange={setPerpsReceiveDestination}
                />
              </>
            )}
          {stage !== CustomAmountStage.AmountInput && (
            <View
              pointerEvents={shouldBlockReviewRows ? 'none' : 'auto'}
              testID={CustomAmountInfoTestIds.REVIEW_ROWS}
            >
              {supportAccountSelection &&
                !selectedFiatPaymentMethodId &&
                !shouldHideAccountSelector && <PayAccountSelector />}
              <PerpsAccountPickerRow />
              <PredictAccountPickerRow />
              <PerpsWithdrawFromRow
                source={perpsWithdrawSource}
                onSourceChange={setPerpsWithdrawSource}
              />
              {disablePay !== true &&
                (isPayAccountLoading ? (
                  <PayWithRowSkeleton />
                ) : (
                  hasPaymentOption && (
                    <>
                      <PayWithRow isResultReady />
                      <DepositToRow isResultReady />
                    </>
                  )
                ))}
              <MoneyDepositToRow />
              <PerpsReceiveToRow
                destination={perpsReceiveDestination}
                onDestinationChange={setPerpsReceiveDestination}
              />
              {!hasAccountNoFunds && <CustomAmountTotals stage={stage} />}
            </View>
          )}
          {footerText && (
            <Text
              variant={TextVariant.BodySm}
              color={TextColor.TextAlternative}
              style={tw`self-center`}
            >
              {footerText}
            </Text>
          )}
          {!isMembershipSubscription &&
            stage === CustomAmountStage.AmountInput &&
            (hasPaymentOption || hasAccountNoFunds || isPayAccountLoading) && (
              <DepositKeyboard
                hidePercentageButtons={
                  Boolean(selectedFiatPaymentMethodId) ||
                  shouldHideAccountSelector
                }
                isDoneDisabled={hasBlockingAlert}
                value={amountFiat}
                onChange={updatePendingAmount}
                onDonePress={handleDonePress}
                onPercentagePress={handlePercentagePress}
                hasInput={hasInput}
                hasMax={
                  (hasMax || isMoneyDepositNoFee) &&
                  (isWithdraw || !isNativePayToken)
                }
              />
            )}
          {showBuyButton && <CustomAmountBuy />}
          {isMembershipSubscription &&
          amountStage === CustomAmountStage.AmountInput ? (
            <Button
              variant={ButtonVariant.Primary}
              size={ButtonSize.Lg}
              isFullWidth
              isDisabled={
                disableConfirm ||
                isAccountSelectionNeeded ||
                isPrefillPending ||
                hasBlockingAlert ||
                !hasPaymentOption ||
                !hasInput
              }
              onPress={handleDone}
              testID="membership-top-up-prepare-button"
            >
              {strings('confirm.edit_amount_done')}
            </Button>
          ) : (
            stage !== CustomAmountStage.AmountInput && (
              <CustomAmountConfirmButton
                beforeConfirm={beforeConfirm}
                isDisabled={
                  disableConfirm ||
                  isAccountSelectionNeeded ||
                  isPrefillPending ||
                  hasAlert
                }
                onContinue={trackContinue}
                stage={stage}
              />
            )
          )}
        </Box>
        {isDeferredInitReady && (
          <CustomAmountInfoDeferredInit
            autoSelectFiatPayment={autoSelectFiatPayment}
            disablePay={disablePay}
            preferredToken={preferredToken}
          />
        )}
      </Box>
    );
  },
);

/**
 * Initialization the screen doesn't need to render or accept input: automatic
 * pay token selection, metrics and API key pre-warming. Kept in a child so a
 * confirmation that opts into first-frame deferral can mount it after the
 * screen has been presented, while the amount, keyboard and selectors are
 * live from the first frame.
 */
function CustomAmountInfoDeferredInit({
  autoSelectFiatPayment,
  disablePay,
  preferredToken,
}: Pick<
  CustomAmountInfoProps,
  'autoSelectFiatPayment' | 'disablePay' | 'preferredToken'
>) {
  useAutomaticTransactionPayToken({
    autoSelectFiatPayment,
    disable: disablePay,
    preferredToken,
  });
  useTransactionPayMetrics();
  useTransactionPayPostQuote(); // Set isPostQuote=true for post-quote transactions

  return null;
}

export function CustomAmountInfoSkeleton() {
  const tw = useTailwind();

  return (
    <Box style={tw`flex-1 flex-col justify-between`}>
      <Box style={tw`flex-1 items-center justify-center gap-3.5`}>
        <View style={tw`items-center self-stretch`}>
          <CustomAmountSkeleton />
          <View
            style={tw`mt-3.5 min-h-6 items-center self-stretch`}
            testID="custom-amount-caption"
          >
            <PayTokenAmountSkeleton />
          </View>
        </View>
      </Box>
      <Box style={tw`pb-4`}>
        <PayWithRowSkeleton />
        <DepositKeyboardSkeleton />
      </Box>
    </Box>
  );
}

export function PrefillCustomAmountInfoSkeleton() {
  const tw = useTailwind();

  return (
    <View
      style={tw`flex-1 flex-col justify-between`}
      testID="prefill-custom-amount-info-skeleton"
    >
      <View style={tw`flex-1 items-center justify-center gap-3.5`}>
        <View style={tw`items-center self-stretch`}>
          <CustomAmountSkeleton />
          <View
            style={tw`mt-3.5 min-h-6 items-center self-stretch`}
            testID="custom-amount-caption"
          >
            <Skeleton height={20} width={200} />
          </View>
        </View>
      </View>
      <View style={tw`pb-4`}>
        <View style={tw`flex-row items-center justify-between px-2 py-3`}>
          <Skeleton height={18} width={100} />
          <View style={tw`flex-row items-center gap-2`}>
            <Skeleton height={28} width={28} className="rounded-full" />
            <Skeleton height={18} width={100} />
          </View>
        </View>
        <View style={tw`flex-row items-center justify-between px-2 pb-2.5`}>
          <Skeleton height={18} width={100} />
          <View style={tw`flex-row items-center gap-2`}>
            <Skeleton height={24} width={24} className="rounded-full" />
            <Skeleton height={18} width={100} />
          </View>
        </View>
        <View style={tw`flex-row items-center justify-between px-2 pb-2.5`}>
          <Skeleton height={16} width={100} />
          <Skeleton height={16} width={100} />
        </View>
        <View style={tw`flex-row items-center justify-between px-2 pb-2.5`}>
          <Skeleton height={16} width={100} />
          <Skeleton height={16} width={100} />
        </View>
        <View style={tw`flex-row items-center justify-between px-2 pb-2.5`}>
          <Skeleton height={16} width={100} />
          <Skeleton height={16} width={100} />
        </View>
        <Skeleton height={48} style={tw`mt-4 rounded-full`} />
      </View>
    </View>
  );
}

export function AdvancedCustomAmountInfoSkeleton() {
  const tw = useTailwind();
  const params = useParams<ConfirmationParams>();
  // Fiat flows never render the account selector or pay-with rows while the
  // keyboard is up, so their skeletons would cause a layout shift on load.
  const hideAccountRows = Boolean(params?.autoSelectFiatPayment);

  return (
    <View
      style={tw`flex-1 flex-col justify-between`}
      testID="advanced-custom-amount-info-skeleton"
    >
      <View style={tw`flex-1 items-center justify-center gap-3.5`}>
        <View style={tw`items-center self-stretch`}>
          <CustomAmountSkeleton />
          <View
            style={tw`mt-3.5 min-h-6 items-center self-stretch`}
            testID="custom-amount-caption"
          >
            <PayTokenAmountSkeleton />
          </View>
        </View>
      </View>
      <View style={tw`pb-4`}>
        {!hideAccountRows && (
          <>
            <AccountSelectorSkeleton />
            <PayWithRowSkeleton />
          </>
        )}

        <DepositKeyboardSkeleton />
      </View>
    </View>
  );
}
