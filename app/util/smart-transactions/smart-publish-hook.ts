import {
  TransactionParams,
  TransactionController,
  TransactionMeta,
  type PublishBatchHookTransaction,
} from '@metamask/transaction-controller';
import {
  getErrorData,
  SignedTransactionWithMetadata,
  SmartTransactionsController,
  SmartTransactionsControllerSmartTransactionEvent,
  SmartTransactionsNetworkConfig,
  SmartTransactionStatuses,
  type Fee,
  type Fees,
  type SmartTransaction,
} from '@metamask/smart-transactions-controller';
import Logger from '../Logger';
import { decimalToHex } from '../conversions';
import { RAMPS_SEND } from '../../components/UI/Ramp/Aggregator/constants';
import { Messenger } from '@metamask/messenger';
import { Hex } from '@metamask/byte-utils';
import { getTransactionById, isLegacyTransaction } from '../transactions';
import {
  getClientForTransactionMetadata,
  getClientVersionForTransactionMetadata,
  sanitizeOrigin,
} from '../../constants/smartTransactions';

type AllowedActions = never;

type AllowedEvents = SmartTransactionsControllerSmartTransactionEvent;

type GetAccountHardwareType = (address?: string) => string | undefined;

type SmartTransactionSentinelMeta = NonNullable<
  SignedTransactionWithMetadata['metadata']
>;

export interface SubmitSmartTransactionRequest {
  transactionMeta: TransactionMeta;
  signedTransactionInHex?: Hex;
  smartTransactionsController: SmartTransactionsController;
  transactionController: TransactionController;
  controllerMessenger: Messenger<
    'SmartPublishHook',
    AllowedActions,
    AllowedEvents
  >;
  shouldUseSmartTransaction: boolean;
  featureFlags: SmartTransactionsNetworkConfig;
  transactions?: PublishBatchHookTransaction[];
  getAccountHardwareType?: GetAccountHardwareType;
}

const DEFAULT_BATCH_STATUS_POLLING_INTERVAL = 1000;
const LOG_PREFIX = 'STX publishHook';
export const STX_NO_HASH_ERROR =
  'Smart Transaction does not have a transaction hash, there was a problem';

class SmartTransactionHook {
  #chainId: Hex;
  #featureFlags: SmartTransactionsNetworkConfig;
  #shouldUseSmartTransaction: boolean;
  #smartTransactionsController: SmartTransactionsController;
  #transactionController: TransactionController;
  #transactionMeta: TransactionMeta;
  #signedTransactionInHex?: Hex;
  #txParams: TransactionParams;
  #controllerMessenger: SubmitSmartTransactionRequest['controllerMessenger'];

  #mobileReturnTxHashAsap: boolean;
  #transactions?: PublishBatchHookTransaction[];
  readonly #getAccountHardwareType?: GetAccountHardwareType;

  constructor(request: SubmitSmartTransactionRequest) {
    const {
      transactionMeta,
      signedTransactionInHex,
      smartTransactionsController,
      controllerMessenger,
      transactionController,
      shouldUseSmartTransaction,
      featureFlags,
      transactions,
      getAccountHardwareType,
    } = request;
    this.#transactionMeta = transactionMeta;
    this.#signedTransactionInHex = signedTransactionInHex;
    this.#smartTransactionsController = smartTransactionsController;
    this.#transactionController = transactionController;
    this.#shouldUseSmartTransaction = shouldUseSmartTransaction;
    this.#featureFlags = featureFlags;
    this.#chainId = transactionMeta.chainId;
    this.#txParams = transactionMeta.txParams;
    this.#controllerMessenger = controllerMessenger;
    this.#mobileReturnTxHashAsap =
      this.#featureFlags?.mobileReturnTxHashAsap ?? false;
    this.#transactions = transactions;
    this.#getAccountHardwareType = getAccountHardwareType;
  }

  #getSentinelMetadata(
    transactionMeta: TransactionMeta,
  ): SmartTransactionSentinelMeta {
    const metadata: SmartTransactionSentinelMeta = {
      txType: transactionMeta.type,
      client: getClientForTransactionMetadata(),
      clientVersion: getClientVersionForTransactionMetadata(),
      origin: sanitizeOrigin(transactionMeta.origin),
    };
    const accountHardwareType = this.#lookupAccountHardwareType(
      transactionMeta.txParams?.from,
    );
    if (accountHardwareType) {
      metadata.accountHardwareType = accountHardwareType;
    }
    return metadata;
  }

  #lookupAccountHardwareType(from?: string): string | undefined {
    if (!from || !this.#getAccountHardwareType) {
      return undefined;
    }

    try {
      return this.#getAccountHardwareType(from);
    } catch (error) {
      Logger.error(
        error instanceof Error ? error : new Error(String(error)),
        `${LOG_PREFIX} failed to read signer hardware type`,
      );
      return undefined;
    }
  }

  async submit(): Promise<{ transactionHash?: string; getFeesError?: string }> {
    // Will cause TransactionController to publish to the RPC provider as normal.
    Logger.log(
      LOG_PREFIX,
      'shouldUseSmartTransaction',
      this.#shouldUseSmartTransaction,
    );
    const useRegularTransactionSubmit = { transactionHash: undefined };
    if (
      !this.#shouldUseSmartTransaction ||
      this.#transactionMeta.origin === RAMPS_SEND ||
      isLegacyTransaction(this.#transactionMeta)
    ) {
      return useRegularTransactionSubmit;
    }

    Logger.log(
      LOG_PREFIX,
      'Started submit hook',
      this.#transactionMeta.id,
      'transactionMeta.type',
      this.#transactionMeta.type,
    );

    let getFeesResponse: Fees | undefined;
    try {
      getFeesResponse = await this.#getFees();
    } catch (error) {
      // In the event that STX health check passes, but for some reason /getFees fails, we fallback to a regular transaction
      return {
        ...useRegularTransactionSubmit,
        getFeesError: getErrorData(error),
      };
    }

    try {
      const batchStatusPollingInterval =
        this.#featureFlags?.batchStatusPollingInterval ??
        DEFAULT_BATCH_STATUS_POLLING_INTERVAL;
      if (batchStatusPollingInterval) {
        // if the interval if undefined, the controller will set 5 seconds by default.
        // Better to make sure it's set to something lower.
        this.#smartTransactionsController.setStatusRefreshInterval(
          batchStatusPollingInterval,
        );
      }

      const submitTransactionResponse = await this.#signAndSubmitTransactions({
        getFeesResponse,
      });
      const uuid = submitTransactionResponse?.uuid;
      if (!uuid) {
        throw new Error('No smart transaction UUID');
      }

      const transactionHash = await this.#getTransactionHash(
        submitTransactionResponse,
        uuid,
      );

      return { transactionHash };
      // TODO: Replace "any" with type
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } catch (error: any) {
      Logger.error(
        error,
        `${LOG_PREFIX} Error in smart transaction publish hook`,
      );
      throw error;
    }
  }

  #validateSubmitBatch = () => {
    if (!this.#shouldUseSmartTransaction) {
      throw new Error(
        `${LOG_PREFIX}: Smart Transaction is required for batch submissions`,
      );
    }
    if (!this.#transactions || this.#transactions.length === 0) {
      throw new Error(
        `${LOG_PREFIX}: A list of transactions are required for batch submissions`,
      );
    }
  };

  async submitBatch() {
    this.#validateSubmitBatch();
    Logger.log(
      LOG_PREFIX,
      'Started submit batch hook',
      'Transaction IDs:',
      (this.#transactions?.map((tx) => tx.id) ?? []).join(', '),
    );

    try {
      const batchStatusPollingInterval =
        this.#featureFlags?.batchStatusPollingInterval ??
        DEFAULT_BATCH_STATUS_POLLING_INTERVAL;
      if (batchStatusPollingInterval) {
        // if the interval if undefined, the controller will set 5 seconds by default.
        // Better to make sure it's set to something lower.
        this.#smartTransactionsController.setStatusRefreshInterval(
          batchStatusPollingInterval,
        );
      }

      const submitTransactionResponse = await this.#signAndSubmitTransactions();
      const uuid = submitTransactionResponse?.uuid;
      if (!uuid) {
        throw new Error('No smart transaction UUID');
      }

      const transactionHash = await this.#getTransactionHash(
        submitTransactionResponse,
        uuid,
      );
      if (transactionHash === null) {
        throw new Error(
          'Transaction does not have a transaction hash in the publish batch hook, there was a problem',
        );
      }

      let submitBatchResponse;
      if (submitTransactionResponse?.txHashes) {
        submitBatchResponse = {
          results: submitTransactionResponse.txHashes.map((txHash: string) => ({
            transactionHash: txHash as Hex,
          })),
        };
      } else {
        submitBatchResponse = {
          results: [],
        };
      }

      return submitBatchResponse;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } catch (error: any) {
      Logger.error(
        error,
        `${LOG_PREFIX} Error in smart transaction publish batch hook`,
      );
      throw error;
    }
  }

  #getFees = async () =>
    await this.#smartTransactionsController.getFees(
      { ...this.#txParams, chainId: this.#chainId },
      undefined,
      { networkClientId: this.#transactionMeta.networkClientId },
    );

  #getTransactionHash = async (
    // TODO: Replace "any" with type
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    submitTransactionResponse: any,
    uuid: string,
  ) => {
    let transactionHash: string | undefined | null;

    if (this.#mobileReturnTxHashAsap && submitTransactionResponse?.txHash) {
      transactionHash = submitTransactionResponse.txHash;
    } else {
      transactionHash = await this.#waitForTransactionHash({
        uuid,
      });
    }
    if (transactionHash === null) {
      throw new Error(STX_NO_HASH_ERROR);
    }

    return transactionHash;
  };

  #applyFeeToTransaction = (fee: Fee): TransactionParams => ({
    ...this.#txParams,
    maxFeePerGas: `0x${decimalToHex(fee.maxFeePerGas)}`,
    maxPriorityFeePerGas: `0x${decimalToHex(fee.maxPriorityFeePerGas)}`,
    gas: this.#txParams.gas?.toString(),
    value: this.#txParams.value,
  });

  #createSignedTransactions = async (fees: Fee[]): Promise<Hex[]> => {
    const unsignedTransactions = fees.map((fee) =>
      this.#applyFeeToTransaction(fee),
    );
    const transactionsWithChainId = unsignedTransactions.map((tx) => ({
      ...tx,
      chainId: tx.chainId || this.#chainId,
    }));
    return (await this.#transactionController.approveTransactionsWithSameNonce(
      transactionsWithChainId,
      { hasNonce: true },
    )) as Hex[];
  };

  #signAndSubmitTransactions = async ({
    getFeesResponse,
  }: {
    getFeesResponse?: Fees;
  } = {}) => {
    let signedTransactionsWithMetadata: SignedTransactionWithMetadata[] = [];
    let signedTransactions: Hex[] = [];
    if (
      this.#transactions &&
      Array.isArray(this.#transactions) &&
      this.#transactions.length > 0
    ) {
      // Batch transaction mode - extract signed transactions from this.#transactions[].signedTx
      signedTransactionsWithMetadata = this.#transactions
        .filter((tx) => tx?.signedTx)
        .map((tx) => {
          const transactionMeta = getTransactionById(
            tx.id ?? '',
            this.#transactionController,
          );
          const signedTx: SignedTransactionWithMetadata = { tx: tx.signedTx };
          if (transactionMeta) {
            signedTx.metadata = this.#getSentinelMetadata(transactionMeta);
          }
          return signedTx;
        });
    } else if (this.#signedTransactionInHex) {
      // Single transaction mode with pre-signed transaction
      signedTransactionsWithMetadata = [
        {
          tx: this.#signedTransactionInHex,
          metadata: this.#getSentinelMetadata(this.#transactionMeta),
        },
      ];
    } else if (getFeesResponse) {
      const signed = await this.#createSignedTransactions(
        getFeesResponse.tradeTxFees?.fees ?? [],
      );
      const metadata = this.#getSentinelMetadata(this.#transactionMeta);
      signedTransactionsWithMetadata = signed.map((signedTx) => ({
        tx: signedTx,
        metadata,
      }));
    }
    signedTransactions = signedTransactionsWithMetadata.map((tx) => tx.tx);
    return await this.#smartTransactionsController.submitSignedTransactions({
      signedTransactions,
      signedTransactionsWithMetadata,
      txParams: this.#txParams,
      transactionMeta: this.#transactionMeta,
      networkClientId: this.#transactionMeta.networkClientId,
    });
  };

  #waitForTransactionHash = ({
    uuid,
  }: {
    uuid: string;
  }): Promise<string | null> =>
    new Promise((resolve) => {
      this.#controllerMessenger.subscribe(
        'SmartTransactionsController:smartTransaction',
        async (smartTransaction: SmartTransaction) => {
          if (uuid === smartTransaction.uuid) {
            const { status, statusMetadata } = smartTransaction;
            Logger.log(LOG_PREFIX, 'Smart Transaction: ', smartTransaction);
            if (!status || status === SmartTransactionStatuses.PENDING) {
              return;
            }
            if (statusMetadata?.minedHash) {
              Logger.log(
                LOG_PREFIX,
                'Smart Transaction - Received tx hash: ',
                statusMetadata?.minedHash,
              );
              resolve(statusMetadata.minedHash);
            } else {
              // cancelled status will have statusMetadata?.minedHash === ''
              resolve(null);
            }
          }
        },
      );
    });
}

export const submitSmartTransactionHook = (
  request: SubmitSmartTransactionRequest,
) => {
  const smartTransactionHook = new SmartTransactionHook(request);
  return smartTransactionHook.submit();
};

export const submitBatchSmartTransactionHook = (
  request: SubmitSmartTransactionRequest,
) => {
  const smartTransactionHook = new SmartTransactionHook(request);
  return smartTransactionHook.submitBatch();
};
