import { useCallback } from 'react';
import { v4 as uuidv4 } from 'uuid';
import { BigNumber } from 'bignumber.js';
import { useSelector } from 'react-redux';
import { useNavigation } from '@react-navigation/native';
import type { AppNavigationProp } from '../../../../core/NavigationService/types';
import { ORIGIN_METAMASK } from '@metamask/controller-utils';
import { providerErrors } from '@metamask/rpc-errors';
import { Hex } from '@metamask/utils';
import { TransactionType } from '@metamask/transaction-controller';
import { addTransactionBatch } from '../../../../util/transaction-controller';
import { selectMoneyAccountVaultConfig } from '../../../../selectors/featureFlagController/moneyAccount';
import { selectPrimaryMoneyAccount } from '../../../../selectors/moneyAccountController';
import { selectSelectedAccountGroupEvmInternalAccount } from '../../../../selectors/multichainAccounts/accountTreeController';
import { createMoneyAccountBatchId } from '../utils/createMoneyAccountBatchId';
import {
  buildMoneyAccountDepositBatch,
  buildMoneyAccountWithdrawBatch,
  getMoneyAccountDepositAssetAddress,
} from '../utils/moneyAccountTransactions';
import { getProviderByChainId } from '../../../../util/notifications/methods/common';
import Logger from '../../../../util/Logger';
import { showDevErrorAlert } from '../utils/devErrorAlert';
import { isMonadMainnetChainId } from '../../../../util/networks';
import Engine from '../../../../core/Engine';
import NavigationService from '../../../../core/NavigationService/NavigationService';
import Routes from '../../../../constants/navigation/Routes';
import {
  ConfirmationLoader,
  type ConfirmationLaunchSource,
} from '../../../Views/confirmations/components/confirm/confirm-component';
import { useConfirmNavigation } from '../../../Views/confirmations/hooks/useConfirmNavigation';
import { useMoneyAccountDepositPrefillEnabled } from '../../../Views/confirmations/hooks/transactions/useMoneyAccountDepositPrefillEnabled';
import { ensureError } from '../../../../util/errorUtils';
import {
  endTrace,
  trace,
  TraceName,
  TraceOperation,
} from '../../../../util/trace';
import { isUserRejectedError } from '../../../../util/errorHandling/isUserRejectedError';
import { isFiatOrderDeclineError } from '../../../../util/errorHandling/isFiatOrderDeclineError';
import useMoneyToasts from './useMoneyToasts';
import { useMoneyAccountAvailability } from './useMoneyAccountAvailability';
import {
  clearMoneyAccountDepositIntent,
  setMoneyAccountDepositIntent,
  type MoneyAccountDepositIntent,
} from '../utils/moneyAccountDepositIntent';

export type { MoneyAccountDepositIntent };
export {
  clearMoneyAccountDepositIntent,
  getMoneyAccountDepositIntent,
  isFullBalanceDepositIntent,
} from '../utils/moneyAccountDepositIntent';

const LOG_TAG = '[Money Account]';

export const DEPOSIT_CONFIRMATION_LOAD_TIMEOUT_MS = 15000;

export interface InitiateDepositOptions {
  /** Initial editable deposit amount in USD, automatically quoted for token deposits. */
  amount?: string;
  preferredPaymentToken?: {
    address: Hex;
    chainId: Hex;
  };
  intent?: MoneyAccountDepositIntent;
  autoSelectFiatPayment?: boolean;
  replaceConfirmation?: boolean;
  forceBottomSheet?: boolean;
  bottomSheetHeightPercentage?: number;
  /**
   * Where the deposit was started from. Carried to the confirmation so it can
   * land somewhere other than the Money tab — see `navigateOnConfirm`.
   */
  launchedFrom?: ConfirmationLaunchSource;
  transactionType?: TransactionType;
  /**
   * Optional batch id so a caller can subscribe to transaction events before
   * `addTransactionBatch` runs and avoid missing the confirmed/rejected race.
   */
  batchId?: Hex;
  onDepositSetupFailure?: (error: Error) => void;
}

function resolveNetworkClientId(chainId: Hex): string {
  const networkClientId =
    Engine.context.NetworkController.findNetworkClientIdByChainId(chainId);
  if (!networkClientId) {
    throw new Error(`${LOG_TAG} Network client not found for chain ${chainId}`);
  }
  return networkClientId;
}

function waitForNextFrame(): Promise<void> {
  return new Promise((resolve) => {
    requestAnimationFrame(() => resolve());
  });
}

function hasBatchTransaction(batchId: Hex): boolean {
  return Engine.context.TransactionController.state.transactions.some(
    (transaction) => transaction.batchId === batchId,
  );
}

// Setup ends when the confirmation is ready to render, not when the user
// confirms or rejects the batch.
function endSetupTraceWhenApprovalAppears({
  batchId,
  traceId,
  name,
  onEnded,
}: {
  batchId: Hex;
  traceId: string;
  name: TraceName;
  onEnded: () => void;
}): () => void {
  let isSubscribed = true;
  const endIfApprovalRequested = (): void => {
    if (!isSubscribed) {
      return;
    }
    const transaction =
      Engine.context.TransactionController.state.transactions.find(
        (candidate) => candidate.batchId === batchId,
      );
    if (
      !transaction ||
      !Engine.context.ApprovalController.hasRequest({ id: transaction.id })
    ) {
      return;
    }
    isSubscribed = false;
    Engine.controllerMessenger.unsubscribe(
      'ApprovalController:stateChange',
      endIfApprovalRequested,
    );
    endTrace({ name, id: traceId, data: { success: true, outcome: 'ready' } });
    onEnded();
  };

  Engine.controllerMessenger.subscribe(
    'ApprovalController:stateChange',
    endIfApprovalRequested,
  );
  endIfApprovalRequested();
  return () => {
    if (!isSubscribed) {
      return;
    }
    isSubscribed = false;
    Engine.controllerMessenger.unsubscribe(
      'ApprovalController:stateChange',
      endIfApprovalRequested,
    );
  };
}

// Once the deposit has been abandoned the batch can still reach approval, which
// would leave an unapproved transaction with no confirmation on screen.
function rejectBatchApprovalWhenRequested(batchId: Hex): () => void {
  let isSubscribed = true;
  const rejectIfRequested = (): void => {
    const transaction =
      Engine.context.TransactionController.state.transactions.find(
        (candidate) => candidate.batchId === batchId,
      );
    if (
      !transaction ||
      !Engine.context.ApprovalController.hasRequest({ id: transaction.id })
    ) {
      return;
    }
    isSubscribed = false;
    Engine.controllerMessenger.unsubscribe(
      'ApprovalController:stateChange',
      rejectIfRequested,
    );
    Engine.rejectPendingApproval(
      transaction.id,
      providerErrors.userRejectedRequest(),
      { ignoreMissing: true, logErrors: false },
    );
  };

  Engine.controllerMessenger.subscribe(
    'ApprovalController:stateChange',
    rejectIfRequested,
  );
  return () => {
    if (!isSubscribed) {
      return;
    }
    isSubscribed = false;
    Engine.controllerMessenger.unsubscribe(
      'ApprovalController:stateChange',
      rejectIfRequested,
    );
  };
}

function isMoneyConfirmationActive(forceBottomSheet = false): boolean {
  return (
    NavigationService.navigation.getCurrentRoute()?.name ===
    (forceBottomSheet
      ? Routes.CONFIRMATION_REQUEST_MODAL
      : Routes.FULL_SCREEN_CONFIRMATIONS.CONFIRMATIONS)
  );
}

export function useMoneyAccountDeposit() {
  const vaultConfig = useSelector(selectMoneyAccountVaultConfig);
  const primaryMoneyAccount = useSelector(selectPrimaryMoneyAccount);
  const { assertMoneyAccountAccessible } = useMoneyAccountAvailability();
  const isDepositPrefillEnabled = useMoneyAccountDepositPrefillEnabled();
  const { navigateToConfirmation } = useConfirmNavigation();
  const navigation = useNavigation<AppNavigationProp>();
  const { showToast, MoneyToastOptions } = useMoneyToasts();

  const initiateDeposit = useCallback(
    async (options?: InitiateDepositOptions) => {
      assertMoneyAccountAccessible();

      const preferredPaymentToken = options?.preferredPaymentToken;
      const getDepositSetup = () => {
        if (!vaultConfig) {
          throw new Error(`${LOG_TAG} Missing vault config`);
        }
        if (!primaryMoneyAccount?.address) {
          throw new Error(`${LOG_TAG} Missing money account address`);
        }
        const moneyAccountAddress = primaryMoneyAccount.address;

        const {
          chainId,
          boringVault,
          tellerAddress,
          accountantAddress,
          lensAddress,
        } = vaultConfig;

        const chainIdHex = chainId as Hex;
        const provider = getProviderByChainId(chainIdHex);
        if (!provider) {
          throw new Error(
            `${LOG_TAG} No provider available for chain ${chainId}`,
          );
        }

        return {
          chainIdHex,
          boringVault,
          tellerAddress,
          accountantAddress,
          lensAddress,
          provider,
          moneyAccountAddress,
          networkClientId: resolveNetworkClientId(chainIdHex),
          isGasFeeSponsored: isMonadMainnetChainId(chainIdHex),
        };
      };

      let depositSetup: ReturnType<typeof getDepositSetup>;
      try {
        depositSetup = getDepositSetup();
      } catch (error) {
        options?.onDepositSetupFailure?.(
          ensureError(error, `${LOG_TAG} Deposit setup failed`),
        );
        throw error;
      }

      const batchId = options?.batchId ?? createMoneyAccountBatchId();
      // Only record an explicit funding intent (card / addMusd). Generic deposits
      // (e.g. the home "Add" button) are left unset so the toast derives the
      // intent from the transaction's actual payment method instead of a guess.
      if (options?.intent) {
        setMoneyAccountDepositIntent(batchId, options.intent);
      }

      const explicitAmount = new BigNumber(options?.amount ?? '0');
      const shouldQuoteExplicitAmount =
        explicitAmount.isFinite() &&
        explicitAmount.gt(0) &&
        options?.intent !== 'card' &&
        !options?.autoSelectFiatPayment;

      const confirmationParams = {
        amount: options?.amount,
        loader: (
          options?.amount !== undefined
            ? shouldQuoteExplicitAmount
            : isDepositPrefillEnabled(options?.intent)
        )
          ? ConfirmationLoader.PrefillCustomAmount
          : ConfirmationLoader.AdvancedCustomAmount,
        preferredPaymentToken,
        ...(options?.intent ? { depositIntent: options.intent } : {}),
        autoSelectFiatPayment: options?.autoSelectFiatPayment,
        launchedFrom: options?.launchedFrom,
        forceBottomSheet: options?.forceBottomSheet,
        bottomSheetHeightPercentage: options?.bottomSheetHeightPercentage,
      };

      const setupTraceId = uuidv4();
      trace({
        name: TraceName.MoneyDepositConfirmationSetup,
        op: TraceOperation.MoneyConfirmationSetup,
        id: setupTraceId,
      });

      // Navigate early for better UX; recover on failure below.
      navigateToConfirmation({
        ...confirmationParams,
        stack: Routes.MONEY.CONFIRMATIONS_ROOT,
        replace: options?.replaceConfirmation,
      });

      const rollBackConfirmation = (errorObj: Error): void => {
        if (isMoneyConfirmationActive(options?.forceBottomSheet)) {
          if (options?.forceBottomSheet) {
            // The container ref routes Back to the focused confirmation,
            // not the nested navigator that initiated the deposit.
            NavigationService.navigation.goBack();
          } else {
            navigation.goBack();
          }
        }
        if (!isFiatOrderDeclineError(errorObj.message)) {
          showToast(
            MoneyToastOptions.deposit.failed({ intent: options?.intent }),
          );
          showDevErrorAlert(`${LOG_TAG} Deposit setup failed`, errorObj);
        }
        Logger.error(errorObj, `${LOG_TAG} Deposit setup failed`);
      };

      // `addTransactionBatch` only settles once the user confirms or rejects,
      // and the loading confirmation cannot be dismissed, so a batch that
      // never reaches the transaction list would strand the user there.
      let abandonError: Error | undefined;

      const setUpDeposit = async (): Promise<void> => {
        // Allows confirmation skeleton to render immediately before setup work for immediate navigation.
        await waitForNextFrame();

        const { approveTx, depositTx } = await buildMoneyAccountDepositBatch({
          amount: BigInt(0),
          chainId: depositSetup.chainIdHex,
          boringVault: depositSetup.boringVault,
          tellerAddress: depositSetup.tellerAddress,
          accountantAddress: depositSetup.accountantAddress,
          lensAddress: depositSetup.lensAddress,
          provider: depositSetup.provider,
          initialiseWithoutData: true,
        });

        if (abandonError) {
          throw abandonError;
        }

        // We only set the transaction from the money account perspective.
        // MM Pay selects the user's account and moves funds to the money account,
        // so `from` must be the money account and `networkClientId` its chain.
        await addTransactionBatch({
          batchId,
          disableHook: true,
          disableSequential: true,
          disableUpgrade: true,
          from: depositSetup.moneyAccountAddress as Hex,
          isGasFeeSponsored: depositSetup.isGasFeeSponsored,
          isInternal: true,
          networkClientId: depositSetup.networkClientId,
          origin: ORIGIN_METAMASK,
          requiredAssets: [
            {
              address: getMoneyAccountDepositAssetAddress(
                depositSetup.chainIdHex,
              ),
              amount: '0x0' as Hex,
              standard: 'erc20',
            },
          ],
          skipInitialGasEstimate: true,
          transactions: [
            approveTx,
            { ...depositTx, type: options?.transactionType ?? depositTx.type },
          ],
        });
      };
      const setup = setUpDeposit();

      let setupTraceEnded = false;
      const stopWatchingSetup = endSetupTraceWhenApprovalAppears({
        batchId,
        traceId: setupTraceId,
        name: TraceName.MoneyDepositConfirmationSetup,
        onEnded: () => {
          setupTraceEnded = true;
        },
      });

      let rejectOnTimeout: (error: Error) => void = () => undefined;
      const timedOut = new Promise<never>((_resolve, reject) => {
        rejectOnTimeout = reject;
      });
      const confirmationLoadWatchdog = setTimeout(() => {
        if (hasBatchTransaction(batchId)) {
          return;
        }
        abandonError = new Error(
          `${LOG_TAG} Deposit confirmation did not load within ${DEPOSIT_CONFIRMATION_LOAD_TIMEOUT_MS}ms`,
        );
        clearMoneyAccountDepositIntent(batchId);
        rollBackConfirmation(abandonError);
        const stopRejectingBatch = rejectBatchApprovalWhenRequested(batchId);
        setup.catch(() => undefined).finally(stopRejectingBatch);
        rejectOnTimeout(abandonError);
      }, DEPOSIT_CONFIRMATION_LOAD_TIMEOUT_MS);

      try {
        await Promise.race([setup, timedOut]);
      } catch (error) {
        if (error === abandonError) {
          if (!setupTraceEnded) {
            endTrace({
              name: TraceName.MoneyDepositConfirmationSetup,
              id: setupTraceId,
              data: { success: false, outcome: 'timeout' },
            });
            setupTraceEnded = true;
          }
          throw error;
        }
        const errorObj = ensureError(error, `${LOG_TAG} Deposit setup failed`);
        const isRejected = isUserRejectedError(error, errorObj.message);
        if (!setupTraceEnded) {
          endTrace({
            name: TraceName.MoneyDepositConfirmationSetup,
            id: setupTraceId,
            data: isRejected
              ? { success: false, outcome: 'cancelled' }
              : {
                  success: false,
                  outcome: 'error',
                  error_name: errorObj.name,
                },
          });
          setupTraceEnded = true;
        }
        clearMoneyAccountDepositIntent(batchId);
        if (!isRejected) {
          rollBackConfirmation(errorObj);
        }
        // Rethrow so the caller can log the failed initiation.
        throw error;
      } finally {
        stopWatchingSetup();
        clearTimeout(confirmationLoadWatchdog);
      }
    },
    [
      MoneyToastOptions.deposit,
      assertMoneyAccountAccessible,
      isDepositPrefillEnabled,
      navigateToConfirmation,
      navigation,
      primaryMoneyAccount,
      showToast,
      vaultConfig,
    ],
  );

  return { initiateDeposit };
}

export function useMoneyAccountWithdrawal() {
  const vaultConfig = useSelector(selectMoneyAccountVaultConfig);
  const primaryMoneyAccount = useSelector(selectPrimaryMoneyAccount);
  const { assertMoneyAccountAccessible } = useMoneyAccountAvailability();
  const selectedEvmAccount = useSelector(
    selectSelectedAccountGroupEvmInternalAccount,
  );
  const { navigateToConfirmation } = useConfirmNavigation();
  const navigation = useNavigation<AppNavigationProp>();
  const { showToast, MoneyToastOptions } = useMoneyToasts();

  const initiateWithdrawal = useCallback(async () => {
    assertMoneyAccountAccessible();
    let setupTraceId: string | undefined;
    let stopWatchingSetup: (() => void) | undefined;
    let setupTraceEnded = false;

    try {
      if (!vaultConfig) {
        throw new Error(`${LOG_TAG} Missing vault config`);
      }
      if (!primaryMoneyAccount?.address) {
        throw new Error(`${LOG_TAG} Missing money account address`);
      }

      const recipient = selectedEvmAccount?.address;
      if (!recipient) {
        throw new Error(`${LOG_TAG} Missing recipient EVM address`);
      }

      const { chainId, tellerAddress, accountantAddress } = vaultConfig;

      const chainIdHex = chainId as Hex;
      const provider = getProviderByChainId(chainIdHex);
      if (!provider) {
        throw new Error(
          `${LOG_TAG} No provider available for chain ${chainId}`,
        );
      }

      const networkClientId = resolveNetworkClientId(chainIdHex);
      const isGasFeeSponsored = isMonadMainnetChainId(chainIdHex);

      setupTraceId = uuidv4();
      const batchId = createMoneyAccountBatchId();
      trace({
        name: TraceName.MoneyWithdrawConfirmationSetup,
        op: TraceOperation.MoneyConfirmationSetup,
        id: setupTraceId,
      });
      stopWatchingSetup = endSetupTraceWhenApprovalAppears({
        batchId,
        traceId: setupTraceId,
        name: TraceName.MoneyWithdrawConfirmationSetup,
        onEnded: () => {
          setupTraceEnded = true;
        },
      });

      navigateToConfirmation({
        loader: ConfirmationLoader.AdvancedCustomAmount,
        stack: Routes.MONEY.CONFIRMATIONS_ROOT,
      });

      // Allows confirmation skeleton to render immediately before setup work for immediate navigation.
      await waitForNextFrame();

      // Placeholder amount — MM Pay re-encodes both calls via
      // `updateMoneyAccountWithdrawTokenAmount` once the user picks an amount.
      const { withdrawTx, transferTx } = await buildMoneyAccountWithdrawBatch({
        amount: BigInt(0),
        chainId: chainIdHex,
        tellerAddress: tellerAddress as Hex,
        accountantAddress: accountantAddress as Hex,
        moneyAccountAddress: primaryMoneyAccount.address as Hex,
        recipient: recipient as Hex,
        provider,
      });

      await addTransactionBatch({
        batchId,
        disableHook: true,
        disableSequential: true,
        disableUpgrade: true,
        from: primaryMoneyAccount.address as Hex,
        isGasFeeSponsored,
        isInternal: true,
        networkClientId,
        origin: ORIGIN_METAMASK,
        skipInitialGasEstimate: true,
        transactions: [withdrawTx, transferTx],
      });
    } catch (error) {
      const errorObj = ensureError(
        error,
        `${LOG_TAG} Withdrawal transaction failed`,
      );
      const isRejected = isUserRejectedError(error, errorObj.message);
      if (setupTraceId !== undefined && !setupTraceEnded) {
        endTrace({
          name: TraceName.MoneyWithdrawConfirmationSetup,
          id: setupTraceId,
          data: isRejected
            ? { success: false, outcome: 'cancelled' }
            : {
                success: false,
                outcome: 'error',
                error_name: errorObj.name,
              },
        });
        setupTraceEnded = true;
      }
      if (!isRejected) {
        if (isMoneyConfirmationActive()) {
          navigation.goBack();
        }
        showToast(MoneyToastOptions.withdraw.failed());
        Logger.error(errorObj, `${LOG_TAG} Withdrawal transaction failed`);
        showDevErrorAlert(`${LOG_TAG} Withdrawal transaction failed`, errorObj);
      }
      // Rethrow so the caller can log the failure.
      throw error;
    } finally {
      stopWatchingSetup?.();
    }
  }, [
    MoneyToastOptions.withdraw,
    assertMoneyAccountAccessible,
    navigateToConfirmation,
    navigation,
    primaryMoneyAccount,
    selectedEvmAccount,
    showToast,
    vaultConfig,
  ]);

  return { initiateWithdrawal };
}
