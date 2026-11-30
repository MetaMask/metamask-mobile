import {
  TransactionMeta,
  TransactionStatus,
  TransactionType,
} from '@metamask/transaction-controller';
import { KeyringTypes } from '@metamask/keyring-controller';
import BigNumber from 'bignumber.js';
import { ethers } from 'ethers';
import { useEffect, useRef } from 'react';
import Routes from '../../../../constants/navigation/Routes';
import Engine from '../../../../core/Engine';
import EngineService from '../../../../core/EngineService';
import NavigationService from '../../../../core/NavigationService/NavigationService';
import Logger from '../../../../util/Logger';
import { fromTokenMinimalUnitString } from '../../../../util/number/bigint';
import { decodeErc20Transfer } from '../../../../util/transactions/erc20-transfer';
import { strings } from '../../../../../locales/i18n';
import { store } from '../../../../store';
import { getMemoizedInternalAccountByAddress } from '../../../../selectors/accountsController';
import { selectAccountToGroupMap } from '../../../../selectors/multichainAccounts/accountTreeController';
import { selectTransactionMetadataById } from '../../../../selectors/transactionController';
import { selectPrimaryMoneyAccount } from '../../../../selectors/moneyAccountController';
import {
  areAddressesEqual,
  renderShortAddress,
} from '../../../../util/address';
import {
  MUSD_DECIMALS,
  TOAST_TRACKING_CLEANUP_DELAY_MS,
} from '../../Earn/constants/musd';
import { moneyFormatUsd } from '../utils/moneyFormatFiat';
import { TELLER_ABI } from '../utils/moneyAccountTransactions';
import {
  isMembershipTopUpTx,
  isMoneyAccountTx,
  isMoneyDepositTx,
  isMusdRescueSendTx,
  isPerpsPredictMoneyActivity,
  isPerpsPredictMoneyDeposit,
  isPerpsPredictMoneyWithdraw,
  nestedTxWithType,
  perpsPredictServiceFamily,
  resolveMoneyDepositIntent,
} from '../utils/moneyTransactionGuards';
import { shouldShowMoneyFirstTimeDepositAnimation } from '../utils/firstTimeDeposit';
import {
  findDepositsAwaitingSignature,
  isHardwareDepositSigningComplete,
  isHardwareFundedDeposit,
} from '../utils/hardwareDepositSigning';
import { isTransactionStatusSignedOrLater } from '../../../Views/confirmations/utils/batch-signing';
import { subscribeMusdRescueSetupFailures } from '../utils/musdRescueInFlight';
import {
  getActiveMfaFlow,
  subscribeToActiveMfaFlow,
} from '../../../../util/identity/mfa/engine/activeFlow';
import type { MfaFlow } from '../../../../util/identity/mfa/engine/types';
import { isUserRejectedError } from '../../../../util/errorHandling/isUserRejectedError';
import { MONEY_MPC_SIGN_OPERATION } from '../../../../core/MpcMoneyKeyring/constants';
import { isFiatOrderDeclineError } from '../../../../util/errorHandling/isFiatOrderDeclineError';
import useMoneyToasts from './useMoneyToasts';
import {
  clearMoneyAccountDepositIntent,
  getMoneyAccountDepositIntent,
} from './useMoneyAccount';

const TELLER_INTERFACE = new ethers.utils.Interface(TELLER_ABI);

function resolveWithdrawDestination(
  recipient: string | undefined,
): string | undefined {
  if (!recipient) return undefined;
  const state = store.getState();
  const account = getMemoizedInternalAccountByAddress(state, recipient);
  if (!account) return renderShortAddress(recipient);
  const groupName =
    selectAccountToGroupMap(state)[account.id]?.metadata?.name?.trim();
  const accountName = account.metadata?.name?.trim();
  return (
    groupName ||
    accountName ||
    strings('money.toasts.withdraw_fallback_destination')
  );
}

function decodeTellerDepositAmount(
  data: string | undefined,
): bigint | undefined {
  if (!data) return undefined;
  try {
    const decoded = TELLER_INTERFACE.decodeFunctionData('deposit', data);
    return BigInt(decoded[1].toString());
  } catch (error) {
    Logger.error(
      error as Error,
      'useMoneyTransactionStatus: failed to decode teller calldata',
    );
    return undefined;
  }
}

export function formatMusdAmountForToast(amountWei: bigint): string {
  const musdDecimal = new BigNumber(
    fromTokenMinimalUnitString(amountWei.toString(), MUSD_DECIMALS),
  );
  return moneyFormatUsd(musdDecimal);
}

function formatMetamaskPayFiat(value: unknown): string | undefined {
  const fiat = Number(value);
  if (Number.isNaN(fiat) || fiat <= 0) return undefined;
  return moneyFormatUsd(new BigNumber(fiat));
}

function navigateToMoneyTransactionDetails(transactionId: string) {
  NavigationService.navigation.navigate(Routes.MONEY.TRANSACTION_DETAILS, {
    transactionId,
  });
}

const IN_PROGRESS_KEY = 'in-progress';
const FAILED_KEY = 'failed';
const CONFIRMED_KEY = 'confirmed';
export const IN_PROGRESS_DELAY_MS = 1500;

// Reads the freshest copy of a transaction. The deferred in-progress toast
// derives deposit intent from `metamaskPay`, which can be populated after the
// `approved` event that scheduled the toast without another status change
// re-delivering the meta — so the captured snapshot is unsafe for derivation.
function latestTransactionMeta(
  transactionId: string,
): TransactionMeta | undefined {
  return selectTransactionMetadataById(store.getState(), transactionId);
}

// A hardware payer signs funding legs on-device after `approved`; showing the
// toast then would cover the device confirmation sheet.
function isAwaitingHardwareSignature(
  transactionMeta: TransactionMeta,
): boolean {
  const state = store.getState();
  return (
    isHardwareFundedDeposit(state, transactionMeta) &&
    !isHardwareDepositSigningComplete(state, transactionMeta)
  );
}

// MPC signs only after 2-step verification, so the toast waits for it.
function isMpcMoneyAccountAddress(address: string | undefined): boolean {
  return Boolean(
    address &&
      Engine.context.KeyringController.state.keyrings.some(
        ({ type, accounts }) =>
          type === KeyringTypes.mpcMoney &&
          accounts.some((account) => areAddressesEqual(account, address)),
      ),
  );
}

function isFromMpcMoneyAccount(transactionMeta: TransactionMeta): boolean {
  return (
    isMpcMoneyAccountAddress(transactionMeta.txParams?.from) ||
    (isPerpsPredictMoneyDeposit(transactionMeta) &&
      isMpcMoneyAccountAddress(
        selectPrimaryMoneyAccount(store.getState())?.address,
      ))
  );
}

function isAwaitingMpcSignature(transactionMeta: TransactionMeta): boolean {
  return (
    transactionMeta.status === TransactionStatus.approved &&
    isFromMpcMoneyAccount(transactionMeta)
  );
}

// The Redux copy of TransactionController state trails these messenger events
// behind EngineService's update batcher. Activity rows would visibly lag the
// toasts under a busy JS thread, and the hardware signing check would judge a
// funding leg by its pre-event status. Flushing makes both read the event's
// state; the cost is limited to Money transactions and legs funding a deposit.
function flushTransactionState(transactionMeta: TransactionMeta) {
  if (
    !isMoneyAccountTx(transactionMeta) &&
    !isPerpsPredictMoneyActivity(transactionMeta) &&
    findDepositsAwaitingSignature(store.getState(), transactionMeta).length ===
      0
  ) {
    return;
  }
  EngineService.flushState();
}

export const useMoneyTransactionStatus = () => {
  const { showToast, closeToast, MoneyToastOptions } = useMoneyToasts();
  const shownToastsRef = useRef<Set<string>>(new Set());
  const pendingInProgressRef = useRef<
    Map<string, ReturnType<typeof setTimeout>>
  >(new Map());
  const pendingCleanupsRef = useRef<Set<ReturnType<typeof setTimeout>>>(
    new Set(),
  );

  useEffect(() => {
    const pendingInProgress = pendingInProgressRef.current;
    const pendingCleanups = pendingCleanupsRef.current;
    const awaitingMpcSignature = new Set<string>();

    const cancelPendingInProgress = (transactionId: string) => {
      awaitingMpcSignature.delete(transactionId);
      const timeoutId = pendingInProgress.get(transactionId);
      if (timeoutId !== undefined) {
        clearTimeout(timeoutId);
        pendingInProgress.delete(transactionId);
      }
    };

    const scheduleCleanup = (transactionId: string, finalKey: string) => {
      const timeoutId = setTimeout(() => {
        pendingCleanups.delete(timeoutId);
        shownToastsRef.current.delete(`${transactionId}-${IN_PROGRESS_KEY}`);
        shownToastsRef.current.delete(`${transactionId}-${finalKey}`);
      }, TOAST_TRACKING_CLEANUP_DELAY_MS);
      pendingCleanups.add(timeoutId);
    };

    const reserveToastKey = (transactionId: string, key: string) => {
      const toastKey = `${transactionId}-${key}`;
      if (shownToastsRef.current.has(toastKey)) return undefined;
      shownToastsRef.current.add(toastKey);
      return toastKey;
    };

    // Prefer the intent captured when the deposit was initiated; fall back to
    // deriving it from the transaction's own payment data when it's missing.
    const resolveDepositIntent = (transactionMeta: TransactionMeta) =>
      getMoneyAccountDepositIntent(transactionMeta.batchId) ??
      resolveMoneyDepositIntent(transactionMeta);

    const showInProgressFor = (
      transactionMeta: TransactionMeta,
      { isVerified = false } = {},
    ) => {
      const isSend = isPerpsPredictMoneyDeposit(transactionMeta);
      const isRescue = isMusdRescueSendTx(transactionMeta);
      if (!isMoneyAccountTx(transactionMeta) && !isSend && !isRescue) return;
      // The rescue pending toast is shown immediately by the review screen at
      // submission start; the monitor must not duplicate it on `approved`.
      if (isRescue) return;
      // Not reserved yet: a later `signed` event retries via
      // `showInProgressForSignedDeposits`.
      if (isAwaitingHardwareSignature(transactionMeta)) return;
      if (!isVerified && isAwaitingMpcSignature(transactionMeta)) {
        awaitingMpcSignature.add(transactionMeta.id);
        return;
      }
      if (!reserveToastKey(transactionMeta.id, IN_PROGRESS_KEY)) return;
      if (pendingInProgress.has(transactionMeta.id)) return;
      const onPress = () =>
        navigateToMoneyTransactionDetails(transactionMeta.id);
      const timeoutId = setTimeout(() => {
        pendingInProgress.delete(transactionMeta.id);
        if (isSend) {
          showToast(MoneyToastOptions.send.inProgress({ onPress }));
        } else if (isMoneyDepositTx(transactionMeta)) {
          const freshMeta =
            latestTransactionMeta(transactionMeta.id) ?? transactionMeta;
          const intent = resolveDepositIntent(freshMeta);
          showToast(MoneyToastOptions.deposit.inProgress({ intent, onPress }));
        } else {
          showToast(MoneyToastOptions.withdraw.inProgress());
        }
      }, IN_PROGRESS_DELAY_MS);
      pendingInProgress.set(transactionMeta.id, timeoutId);
    };

    // A funding leg (or the parent itself) reaching `signed` may complete a
    // hardware deposit's signing; re-run the in-progress toast for those.
    const showInProgressForSignedDeposits = (
      transactionMeta: TransactionMeta,
    ) => {
      if (!isTransactionStatusSignedOrLater(transactionMeta.status)) return;
      findDepositsAwaitingSignature(store.getState(), transactionMeta).forEach(
        (deposit) => showInProgressFor(deposit),
      );
    };

    const showFailedFor = (transactionMeta: TransactionMeta) => {
      const isSend = isPerpsPredictMoneyDeposit(transactionMeta);
      const isRescue = isMusdRescueSendTx(transactionMeta);
      const isMembershipTopUp = isMembershipTopUpTx(transactionMeta);
      if (
        !isMoneyAccountTx(transactionMeta) &&
        !isSend &&
        !isRescue &&
        !isMembershipTopUp
      )
        return;
      cancelPendingInProgress(transactionMeta.id);
      // Declining 2-step verification is not a failure.
      if (isUserRejectedError(transactionMeta.error, '')) return;
      if (!reserveToastKey(transactionMeta.id, FAILED_KEY)) return;
      const onPress = () =>
        navigateToMoneyTransactionDetails(transactionMeta.id);
      if (isRescue) {
        showToast(MoneyToastOptions.rescue.failed());
      } else if (isSend) {
        showToast(MoneyToastOptions.send.failed({ onPress }));
      } else if (isMoneyDepositTx(transactionMeta) || isMembershipTopUp) {
        // A Pro top-up has no Money activity row, so its toast has no link.
        const depositOnPress = isMembershipTopUp ? undefined : onPress;
        if (isFiatOrderDeclineError(transactionMeta.error?.message)) {
          showToast(
            MoneyToastOptions.deposit.declined({ onPress: depositOnPress }),
          );
        } else {
          // A Pro top-up adds mUSD to the Money Account, so it keeps the
          // add-funds copy even though its type is not a Money deposit.
          const intent = isMembershipTopUp
            ? 'addMusd'
            : resolveDepositIntent(transactionMeta);
          showToast(
            MoneyToastOptions.deposit.failed({
              intent,
              onPress: depositOnPress,
            }),
          );
        }
        clearMoneyAccountDepositIntent(transactionMeta.batchId);
      } else {
        showToast(MoneyToastOptions.withdraw.failed());
      }
      scheduleCleanup(transactionMeta.id, FAILED_KEY);
    };

    const showConfirmedFor = (transactionMeta: TransactionMeta) => {
      const isSend = isPerpsPredictMoneyDeposit(transactionMeta);
      const isReceive = isPerpsPredictMoneyWithdraw(transactionMeta);
      const isRescue = isMusdRescueSendTx(transactionMeta);
      if (
        !isMoneyAccountTx(transactionMeta) &&
        !isSend &&
        !isReceive &&
        !isRescue
      )
        return;
      // The in-progress toast has no timeout and is normally dismissed by the
      // final toast replacing it. It has actually been displayed only if its
      // key was reserved and its deferral timer already fired.
      const inProgressToastDisplayed =
        shownToastsRef.current.has(
          `${transactionMeta.id}-${IN_PROGRESS_KEY}`,
        ) && !pendingInProgress.has(transactionMeta.id);
      cancelPendingInProgress(transactionMeta.id);
      if (!reserveToastKey(transactionMeta.id, CONFIRMED_KEY)) return;
      const onPress = () =>
        navigateToMoneyTransactionDetails(transactionMeta.id);

      if (isRescue) {
        // `txParams.to` is the mUSD token contract, not the recipient — the
        // actual destination lives in the transfer calldata.
        const transfer = decodeErc20Transfer(
          nestedTxWithType(transactionMeta, TransactionType.tokenMethodTransfer)
            ?.data ?? transactionMeta.txParams?.data,
          TransactionType.tokenMethodTransfer,
        );
        const amountFiat = transfer
          ? formatMusdAmountForToast(BigInt(transfer.amount))
          : undefined;
        const destination =
          (transfer?.recipient &&
            resolveWithdrawDestination(transfer.recipient)) ??
          strings('money.toasts.withdraw_fallback_destination');
        showToast(
          MoneyToastOptions.rescue.success({ amountFiat, destination }),
        );
        scheduleCleanup(transactionMeta.id, CONFIRMED_KEY);
        return;
      }

      if (isSend) {
        const amountFiat = formatMetamaskPayFiat(
          transactionMeta.metamaskPay?.targetFiat,
        );
        const family = perpsPredictServiceFamily(transactionMeta);
        const destination = strings(
          family === 'predict'
            ? 'money.toasts.send_destination_predict'
            : 'money.toasts.send_destination_perps',
        );
        showToast(
          MoneyToastOptions.send.success({ amountFiat, destination, onPress }),
        );
        scheduleCleanup(transactionMeta.id, CONFIRMED_KEY);
        return;
      }

      if (isReceive) {
        const amountFiat = formatMetamaskPayFiat(
          transactionMeta.metamaskPay?.targetFiat,
        );
        showToast(
          MoneyToastOptions.deposit.success({
            amountFiat,
            intent: 'addMusd',
            onPress,
          }),
        );
        scheduleCleanup(transactionMeta.id, CONFIRMED_KEY);
        return;
      }

      if (isMoneyDepositTx(transactionMeta)) {
        const depositNested = nestedTxWithType(
          transactionMeta,
          TransactionType.moneyAccountDeposit,
        );
        const amountBaseUnit = decodeTellerDepositAmount(
          depositNested?.data ??
            (transactionMeta.txParams?.data as string | undefined),
        );
        const amountFiat =
          amountBaseUnit !== undefined
            ? formatMusdAmountForToast(amountBaseUnit)
            : undefined;
        // A first deposit is confirmed by the full-page animation takeover
        // instead of a toast, so the lingering in-progress toast must be
        // closed explicitly rather than replaced by the success toast.
        if (
          shouldShowMoneyFirstTimeDepositAnimation(
            store.getState(),
            transactionMeta,
          )
        ) {
          if (inProgressToastDisplayed) {
            closeToast();
          }
        } else {
          const intent = resolveDepositIntent(transactionMeta);
          showToast(
            MoneyToastOptions.deposit.success({ amountFiat, intent, onPress }),
          );
        }
        clearMoneyAccountDepositIntent(transactionMeta.batchId);
      } else {
        // The teller withdraw's amount param is denominated in vault shares,
        // which is below the dollar amount whenever the share rate exceeds 1.
        // The nested ERC-20 transfer carries the exact dollar amount the
        // recipient receives, so that's what the toast must show.
        const transfer = decodeErc20Transfer(
          nestedTxWithType(transactionMeta, TransactionType.tokenMethodTransfer)
            ?.data,
          TransactionType.tokenMethodTransfer,
        );
        const amountFiat = transfer
          ? formatMusdAmountForToast(BigInt(transfer.amount))
          : undefined;
        // Quoted withdrawals transfer to the money account, not the destination.
        const recipient =
          transfer?.recipient === transactionMeta.txParams?.from?.toLowerCase()
            ? undefined
            : transfer?.recipient;
        const destination =
          resolveWithdrawDestination(recipient) ??
          strings('money.toasts.withdraw_fallback_destination');
        showToast(
          MoneyToastOptions.withdraw.success({ amountFiat, destination }),
        );
      }
      scheduleCleanup(transactionMeta.id, CONFIRMED_KEY);
    };

    const handleTransactionStatusUpdated = ({
      transactionMeta,
    }: {
      transactionMeta: TransactionMeta;
    }) => {
      flushTransactionState(transactionMeta);
      switch (transactionMeta.status) {
        case TransactionStatus.approved:
          showInProgressFor(transactionMeta);
          break;
        case TransactionStatus.failed:
        case TransactionStatus.dropped:
        case TransactionStatus.cancelled:
          showFailedFor(transactionMeta);
          break;
        case TransactionStatus.rejected:
          cancelPendingInProgress(transactionMeta.id);
          if (isMoneyDepositTx(transactionMeta)) {
            clearMoneyAccountDepositIntent(transactionMeta.batchId);
          }
          break;
        default:
          showInProgressForSignedDeposits(transactionMeta);
          // Whitelisted signatures skip verification.
          if (
            transactionMeta.status === TransactionStatus.submitted &&
            awaitingMpcSignature.delete(transactionMeta.id)
          ) {
            showInProgressFor(transactionMeta);
          }
          break;
      }
    };

    const handleTransactionConfirmed = (transactionMeta: TransactionMeta) => {
      if (transactionMeta.status !== TransactionStatus.confirmed) return;
      flushTransactionState(transactionMeta);
      showConfirmedFor(transactionMeta);
    };

    // A rescue submission can fail before any transaction metadata exists
    // (setup failure after the review screen already navigated Home). No
    // transaction-status event fires for that, so the send hook notifies via
    // this channel and the pending toast is replaced with the failure toast.
    // The batch id is used as the toast-correlation key so a later unrelated
    // transaction can never clear or overwrite it.
    const unsubscribeSetupFailures = subscribeMusdRescueSetupFailures(
      (batchId) => {
        cancelPendingInProgress(batchId);
        if (!reserveToastKey(batchId, FAILED_KEY)) return;
        showToast(MoneyToastOptions.rescue.failed());
        scheduleCleanup(batchId, FAILED_KEY);
      },
    );

    // Relayed transactions skip `submitted`, so verification is the earliest signal.
    let watchedFlow: MfaFlow | undefined;
    const unsubscribeMfaFlows = subscribeToActiveMfaFlow(() => {
      const flow = getActiveMfaFlow();
      if (
        !flow ||
        flow === watchedFlow ||
        flow.reason.operation !== MONEY_MPC_SIGN_OPERATION
      )
        return;
      watchedFlow = flow;
      flow.result.then(
        () =>
          awaitingMpcSignature.forEach((transactionId) => {
            awaitingMpcSignature.delete(transactionId);
            const transactionMeta = latestTransactionMeta(transactionId);
            if (
              transactionMeta?.status === TransactionStatus.approved ||
              transactionMeta?.status === TransactionStatus.signed
            ) {
              showInProgressFor(transactionMeta, { isVerified: true });
            }
          }),
        () => undefined,
      );
    });

    Engine.controllerMessenger.subscribe(
      'TransactionController:transactionStatusUpdated',
      handleTransactionStatusUpdated,
    );
    Engine.controllerMessenger.subscribe(
      'TransactionController:transactionConfirmed',
      handleTransactionConfirmed,
    );

    return () => {
      unsubscribeSetupFailures();
      unsubscribeMfaFlows();
      Engine.controllerMessenger.unsubscribe(
        'TransactionController:transactionStatusUpdated',
        handleTransactionStatusUpdated,
      );
      Engine.controllerMessenger.unsubscribe(
        'TransactionController:transactionConfirmed',
        handleTransactionConfirmed,
      );
      pendingInProgress.forEach((timeoutId) => clearTimeout(timeoutId));
      pendingInProgress.clear();
      pendingCleanups.forEach((timeoutId) => clearTimeout(timeoutId));
      pendingCleanups.clear();
    };
  }, [
    MoneyToastOptions.deposit,
    MoneyToastOptions.withdraw,
    MoneyToastOptions.send,
    MoneyToastOptions.rescue,
    showToast,
    closeToast,
  ]);
};
