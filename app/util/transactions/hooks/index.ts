import { toHex } from '@metamask/controller-utils';
import { NetworkClientId } from '@metamask/network-controller';
import type { SmartTransactionsController } from '@metamask/smart-transactions-controller';
import {
  type PublishBatchHookRequest,
  type PublishBatchHookResult,
  type PublishBatchHookTransaction,
  type TransactionController,
  type TransactionControllerOptions,
  type TransactionMeta,
  TransactionType,
  hasTransactionType,
} from '@metamask/transaction-controller';
import {
  TransactionPayControllerMessenger,
  TransactionPayPublishHook,
} from '@metamask/transaction-pay-controller';
import { Hex } from '@metamask/utils';

import type { RootState } from '../../../reducers';
import {
  getSmartTransactionsFeatureFlagsForChain,
  selectShouldUseSmartTransaction,
} from '../../../selectors/smartTransactionsController';
import {
  hasMatchingNoOpQuote,
  isNoOpQuote,
  isPayingWithRequiredToken,
  isPayTokenSubmitReady,
  requiresExecutableQuote,
} from '../../../selectors/transactionPayController';
import {
  selectMetaMaskPayFlags,
  selectPayQuoteConfig,
} from '../../../selectors/featureFlagController/confirmations';
import { store } from '../../../store';
import type { TransactionControllerInitMessenger } from '../../../core/Engine/wallet-init/messengers/transaction-controller-messenger';
import { updateConfirmationMetric } from '../../../core/redux/slices/confirmationMetrics';
import {
  submitBatchSmartTransactionHook,
  submitSmartTransactionHook,
  type SubmitSmartTransactionRequest,
} from '../../smart-transactions/smart-publish-hook';
import { getTransactionById } from '..';
import { accountSupports7702 } from '../account-supports-7702';
import { isSendBundleSupported } from '../sentinel-api';
import { Delegation7702PublishHook } from './delegation-7702-publish';
import {
  PAY_TOKEN_REQUIRED_TRANSACTION_TYPES,
  QUOTE_REQUIRED_TRANSACTION_TYPES,
} from '../../../components/Views/confirmations/constants/confirmations';
import { getPostQuoteTransactionType } from '../../../components/Views/confirmations/utils/transaction';
import { isBridgeDepositTx } from '../../bridge/money-operations';

const STX_GET_FEES_ERROR_METRIC_NAME = 'stx_get_fees_error';

const PAY_MISSING_QUOTE_ERROR = 'MetaMask Pay: Missing quote';

const isPayMissingQuoteError = (error: unknown) =>
  error instanceof Error && error.message === PAY_MISSING_QUOTE_ERROR;

const TRANSACTION_SUBMISSION_METHOD_METRIC_NAME =
  'transaction_submission_method';

const TRANSACTION_SUBMISSION_METHOD = {
  SENTINEL_RELAY: 'sentinel_relay',
  SENTINEL_STX: 'sentinel_stx',
} as const;

export interface TransactionControllerHookRequest {
  getState: () => RootState;
  getTransactionController: () => TransactionController;
  initMessenger: TransactionControllerInitMessenger;
}

export function getTransactionControllerHooks(
  request: TransactionControllerHookRequest,
): TransactionControllerOptions['hooks'] {
  return {
    beforePublish: beforePublishHook(request),
    beforeSign: beforeSignHook(request),
    // @ts-expect-error - TransactionController actually sends a signedTx as a second argument, but its type doesn't reflect that.
    publish: publishHook(request),
    publishBatch: publishBatchHook(request),
  };
}

async function getNextNonce(
  transactionController: TransactionController,
  address: string,
  networkClientId: NetworkClientId,
): Promise<Hex> {
  const nonceLock = await transactionController.getNonceLock(
    address,
    networkClientId,
  );
  nonceLock.releaseLock();
  return toHex(nonceLock.nextNonce);
}

function beforePublishHook({
  initMessenger,
}: TransactionControllerHookRequest) {
  return async (transactionMeta: TransactionMeta) =>
    initMessenger.call('PredictController:beforePublish', {
      transactionMeta,
    });
}

function beforeSignHook({ initMessenger }: TransactionControllerHookRequest) {
  return async (hookRequest: { transactionMeta: TransactionMeta }) =>
    initMessenger.call('PredictController:beforeSign', hookRequest);
}

function publishHook({
  getState,
  getTransactionController,
  initMessenger,
}: TransactionControllerHookRequest) {
  return async (
    transactionMeta: TransactionMeta,
    signedTransactionInHex: Hex,
  ): Promise<{ transactionHash?: string }> => {
    const { transactionHash: predictTransactionHash } =
      await initMessenger.call('PredictController:publish', {
        transactionMeta,
      });

    if (predictTransactionHash) {
      return { transactionHash: predictTransactionHash };
    }

    const state = getState();

    const { shouldUseSmartTransaction, featureFlags } =
      getSmartTransactionCommonParams(state, transactionMeta.chainId);
    const sendBundleSupport = await isSendBundleSupported(
      transactionMeta.chainId,
    );

    const { stxDisabled } = selectMetaMaskPayFlags(state);

    let payResult: { transactionHash?: string } | undefined;
    try {
      payResult = await new TransactionPayPublishHook({
        isSmartTransaction: () => shouldUseSmartTransaction && !stxDisabled,
        messenger: initMessenger as TransactionPayControllerMessenger,
      }).getHook()(transactionMeta, signedTransactionInHex);
    } catch (error) {
      // Pay 34 fail-closes on paymentOverride + no-op. Bridge deposits are
      // that path (BSC sets MoneyAccount override, Pay emits a no-op). Match
      // Pay 33.5: skip execute and let the signed 7702 batch publish.
      if (
        !isBridgeDepositTx(transactionMeta) ||
        !isPayMissingQuoteError(error)
      ) {
        throw error;
      }
    }

    if (payResult?.transactionHash) {
      return payResult;
    }

    validateRequiredQuote(transactionMeta, initMessenger, state);

    const { isExternalSign } = transactionMeta;
    const isRevokeDelegation =
      transactionMeta.type === TransactionType.revokeDelegation;

    const keyringSupports7702 = await accountSupports7702(
      transactionMeta.txParams?.from,
      getKeyringController(initMessenger),
    );

    const isSwapGasIncluded7702 = Boolean(transactionMeta.isGasFeeIncluded);

    if (
      keyringSupports7702 &&
      !isRevokeDelegation &&
      (isSwapGasIncluded7702 ||
        !shouldUseSmartTransaction ||
        !sendBundleSupport ||
        isExternalSign)
    ) {
      const transactionController = getTransactionController();
      const hook = new Delegation7702PublishHook({
        getNextNonce: async (
          address: string,
          networkClientId: NetworkClientId,
        ) => getNextNonce(transactionController, address, networkClientId),
        isAtomicBatchSupported:
          transactionController.isAtomicBatchSupported.bind(
            transactionController,
          ),
        messenger: initMessenger,
      }).getHook();

      const result = await hook(transactionMeta, signedTransactionInHex);

      if (result?.transactionHash) {
        try {
          store.dispatch(
            updateConfirmationMetric({
              id: transactionMeta.id,
              params: {
                properties: {
                  [TRANSACTION_SUBMISSION_METHOD_METRIC_NAME]:
                    TRANSACTION_SUBMISSION_METHOD.SENTINEL_RELAY,
                },
              },
            }),
          );
        } catch (e) {
          console.error('Failed to record sentinel_relay metrics fragment', e);
        }
        return result;
      }
    }

    if (
      shouldUseSmartTransaction &&
      (sendBundleSupport || transactionMeta.selectedGasFeeToken === undefined)
    ) {
      const result = await submitSmartTransactionHook({
        controllerMessenger: initMessenger,
        featureFlags,
        shouldUseSmartTransaction,
        signedTransactionInHex,
        smartTransactionsController:
          getSmartTransactionsController(initMessenger),
        transactionController: getTransactionController(),
        transactionMeta,
      });

      if (result?.getFeesError) {
        try {
          store.dispatch(
            updateConfirmationMetric({
              id: transactionMeta.id,
              params: {
                properties: {
                  [STX_GET_FEES_ERROR_METRIC_NAME]: result.getFeesError,
                },
              },
            }),
          );
        } catch (e) {
          console.error(
            'Failed to record stx_get_fees_error metrics fragment',
            e,
          );
        }
      }

      if (result?.transactionHash) {
        try {
          store.dispatch(
            updateConfirmationMetric({
              id: transactionMeta.id,
              params: {
                properties: {
                  [TRANSACTION_SUBMISSION_METHOD_METRIC_NAME]:
                    TRANSACTION_SUBMISSION_METHOD.SENTINEL_STX,
                },
              },
            }),
          );
        } catch (e) {
          console.error('Failed to record sentinel_stx metrics fragment', e);
        }
        return result;
      }
    }

    return { transactionHash: undefined };
  };
}

function validateRequiredQuote(
  transactionMeta: TransactionMeta,
  messenger: TransactionControllerInitMessenger,
  state: RootState,
) {
  const isQuoteRequiredType = hasTransactionType(
    transactionMeta,
    QUOTE_REQUIRED_TRANSACTION_TYPES,
  );

  const isPayTokenRequiredType = hasTransactionType(
    transactionMeta,
    PAY_TOKEN_REQUIRED_TRANSACTION_TYPES,
  );

  const isBridgeDepositTransaction = isBridgeDepositTx(transactionMeta);

  const postQuoteType = getPostQuoteTransactionType(transactionMeta);

  const isPostQuoteWithdraw =
    Boolean(postQuoteType) &&
    selectPayQuoteConfig(state, postQuoteType).enabled === true;

  if (!isQuoteRequiredType && !isPostQuoteWithdraw && !isPayTokenRequiredType) {
    return;
  }

  const { transactionData } = messenger.call(
    'TransactionPayController:getState',
  );

  const data = transactionData?.[transactionMeta.id];
  const quotes = data?.quotes ?? [];

  // No-op quotes mark a direct route but cannot be executed, so they are not
  // sufficient on their own. Ignoring them keeps this guard consistent with
  // the confirmation alerts, which read quotes through the same filter, and
  // lets the direct-route checks below decide instead.
  const executableQuotes = quotes.filter((quote) => !isNoOpQuote(quote));

  if (executableQuotes.length) {
    return;
  }

  // BSC sets paymentOverride, which blocks isPayTokenSubmitReady. A matching
  // no-op still means no conversion, same as Pay 33.5.
  if (isBridgeDepositTransaction && hasMatchingNoOpQuote(data)) {
    return;
  }

  if (isPayTokenRequiredType || isBridgeDepositTransaction) {
    if (isPayTokenSubmitReady(data)) {
      return;
    }

    throw new Error('MetaMask Pay: Cannot submit without quote');
  }

  // Allow empty executable quotes on a post-quote direct route only when pay
  // config is set, no conversion, override, or fiat selection is active, and
  // paymentToken is unset or matches the required token with a matching no-op
  // quote.
  const isDirectPaymentToken =
    !data?.paymentToken ||
    (isPayingWithRequiredToken(data) && hasMatchingNoOpQuote(data));

  const isValidatedDirectRoute =
    !isQuoteRequiredType &&
    Boolean(data?.isPostQuote) &&
    !requiresExecutableQuote(data) &&
    isDirectPaymentToken;

  if (isValidatedDirectRoute) {
    return;
  }

  throw new Error('MetaMask Pay: Cannot submit without quote');
}

function getSmartTransactionCommonParams(state: RootState, chainId: Hex) {
  const shouldUseSmartTransaction = selectShouldUseSmartTransaction(
    state,
    chainId,
  );
  const featureFlags = getSmartTransactionsFeatureFlagsForChain(state, chainId);

  return {
    featureFlags,
    shouldUseSmartTransaction,
  };
}

function publishBatchHook({
  getState,
  getTransactionController,
  initMessenger,
}: TransactionControllerHookRequest) {
  return async (
    request: PublishBatchHookRequest,
  ): Promise<PublishBatchHookResult> => {
    const transactionController = getTransactionController();
    const transactions = request.transactions;

    const lastTransaction = transactions[transactions.length - 1];
    const transactionMeta = getTransactionById(
      lastTransaction.id ?? '',
      transactionController,
    );
    const state = getState();

    if (!transactionMeta) {
      throw new Error(
        `publishBatchSmartTransactionHook: Could not find transaction with id ${lastTransaction.id}`,
      );
    }

    const { shouldUseSmartTransaction, featureFlags } =
      getSmartTransactionCommonParams(state, transactionMeta.chainId);

    if (!shouldUseSmartTransaction) {
      return undefined;
    }

    const result = await submitBatchSmartTransactionHook({
      controllerMessenger: initMessenger,
      featureFlags,
      shouldUseSmartTransaction,
      smartTransactionsController:
        getSmartTransactionsController(initMessenger),
      transactionController,
      transactionMeta,
      transactions,
    });

    if (result) {
      for (const tx of transactions) {
        if (tx.id) {
          try {
            store.dispatch(
              updateConfirmationMetric({
                id: tx.id,
                params: {
                  properties: {
                    [TRANSACTION_SUBMISSION_METHOD_METRIC_NAME]:
                      TRANSACTION_SUBMISSION_METHOD.SENTINEL_STX,
                  },
                },
              }),
            );
          } catch (e) {
            console.error(
              'Failed to record sentinel_stx metrics fragment for batch tx',
              e,
            );
          }
        }
      }
    }

    return result;
  };
}

function getKeyringController(messenger: TransactionControllerInitMessenger) {
  return {
    getKeyringForAccount: async (address: string) =>
      messenger.call('KeyringController:getKeyringForAccount', address),
  };
}

function getSmartTransactionsController(
  messenger: TransactionControllerInitMessenger,
): SmartTransactionsController {
  return {
    getFees: async (
      ...args: Parameters<SmartTransactionsController['getFees']>
    ) => messenger.call('SmartTransactionsController:getFees', ...args),
    setStatusRefreshInterval: async (
      ...args: Parameters<
        SmartTransactionsController['setStatusRefreshInterval']
      >
    ) =>
      messenger.call(
        'SmartTransactionsController:setStatusRefreshInterval',
        ...args,
      ),
    submitSignedTransactions: async (
      ...args: Parameters<
        SmartTransactionsController['submitSignedTransactions']
      >
    ) =>
      messenger.call(
        'SmartTransactionsController:submitSignedTransactions',
        ...args,
      ),
  } as unknown as SmartTransactionsController;
}
