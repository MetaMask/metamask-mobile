import { cloneDeep } from 'lodash';
import { ApprovalType } from '@metamask/controller-utils';
import {
  GasFeeEstimateLevel,
  GasFeeEstimateType,
  TransactionEnvelopeType,
  TransactionStatus,
  TransactionType,
  UserFeeLevel,
  type TransactionBatchMeta,
  type TransactionMeta,
} from '@metamask/transaction-controller';
import { stakingDepositConfirmationState } from '../../../app/util/test/confirm-data-helpers';

export const CONFIRMATION_GAS_FIXTURE = {
  TX_ID: '699ca2f0-e459-11ef-b6f6-d182277cf5e1',
  BATCH_ID: 'amsterdam-batch-id-0001',
  MAINNET_CHAIN_ID: '0x1' as const,
  MAINNET_CLIENT_ID: 'mainnet',
  MAINNET_NATIVE_ASSET_ID: 'eip155:1/slip44:60',
  SENDER_ACCOUNT_ID: 'amsterdam-test-account-1',
  SENDER_ADDRESS: '0xdc47789de4ceff0e8fe9d15d728af7f17550c164',
  RECIPIENT_ADDRESS: '0x4fef9d741011476750a243ac70b9789a63dd47df',
  BALANCE_PLENTY_ETH: '2',
  SEND_VALUE_SMALL_HEX: '0x38d7ea4c68000' as const, // 0.001 ETH
  MAX_FEE_25_GWEI_HEX: '0x5d21dba00' as const,
  PRIORITY_FEE_1_GWEI_HEX: '0x3b9aca00' as const,
  GAS_PRICE_20_GWEI_HEX: '0x4a817c800' as const,
};

// Deterministic EIP-1559 fee parameters on Mainnet with ETH = $2,000:
// estimatedBaseFee (20 Gwei) + medium priorityFee (1 Gwei) = 21 Gwei effective
const DETERMINISTIC_FEE_MARKET_ESTIMATES = {
  type: GasFeeEstimateType.FeeMarket,
  [GasFeeEstimateLevel.Low]: {
    maxFeePerGas: '0x59682f000', // 24 Gwei
    maxPriorityFeePerGas: '0x1dcd6500', // 0.5 Gwei
  },
  [GasFeeEstimateLevel.Medium]: {
    maxFeePerGas: CONFIRMATION_GAS_FIXTURE.MAX_FEE_25_GWEI_HEX, // 25 Gwei
    maxPriorityFeePerGas: CONFIRMATION_GAS_FIXTURE.PRIORITY_FEE_1_GWEI_HEX, // 1 Gwei
  },
  [GasFeeEstimateLevel.High]: {
    maxFeePerGas: '0x6fc23ac00', // 30 Gwei
    maxPriorityFeePerGas: '0x77359400', // 2 Gwei
  },
};

const DETERMINISTIC_GAS_FEE_CONTROLLER_STATE = {
  gasFeeEstimatesByChainId: {
    [CONFIRMATION_GAS_FIXTURE.MAINNET_CHAIN_ID]: {
      gasEstimateType: GasFeeEstimateType.FeeMarket,
      gasFeeEstimates: {
        estimatedBaseFee: '20',
        low: {
          minWaitTimeEstimate: 15000,
          maxWaitTimeEstimate: 30000,
          suggestedMaxFeePerGas: '24',
          suggestedMaxPriorityFeePerGas: '0.5',
        },
        medium: {
          minWaitTimeEstimate: 15000,
          maxWaitTimeEstimate: 30000,
          suggestedMaxFeePerGas: '25',
          suggestedMaxPriorityFeePerGas: '1',
        },
        high: {
          minWaitTimeEstimate: 15000,
          maxWaitTimeEstimate: 30000,
          suggestedMaxFeePerGas: '30',
          suggestedMaxPriorityFeePerGas: '2',
        },
      },
    },
  },
};

export interface ConfirmationGasStateOptions {
  type?: TransactionType;
  gas: `0x${string}`;
  gasLimitNoBuffer?: `0x${string}`;
  envelopeType?: TransactionEnvelopeType;
  balanceEth?: string;
  valueHex?: `0x${string}`;
  extraTxParams?: Record<string, unknown>;
  extraTxMeta?: Record<string, unknown>;
}

/**
 * Builds a deterministic Mainnet confirmation state with ETH = $2,000,
 * base fee = 20 Gwei, medium priority fee = 1 Gwei (21 Gwei effective).
 */
export function initialStateConfirmationGas({
  type = TransactionType.simpleSend,
  gas,
  gasLimitNoBuffer,
  envelopeType = TransactionEnvelopeType.feeMarket,
  balanceEth = CONFIRMATION_GAS_FIXTURE.BALANCE_PLENTY_ETH,
  valueHex = CONFIRMATION_GAS_FIXTURE.SEND_VALUE_SMALL_HEX,
  extraTxParams = {},
  extraTxMeta = {},
}: ConfirmationGasStateOptions): Record<string, unknown> {
  const state = cloneDeep(stakingDepositConfirmationState) as Record<
    string,
    unknown
  >;
  const bg = (state.engine as { backgroundState: Record<string, unknown> })
    .backgroundState;

  const isLegacy = envelopeType === TransactionEnvelopeType.legacy;
  const txParams = isLegacy
    ? {
        from: CONFIRMATION_GAS_FIXTURE.SENDER_ADDRESS,
        to: CONFIRMATION_GAS_FIXTURE.RECIPIENT_ADDRESS,
        value: valueHex,
        gas,
        gasPrice: CONFIRMATION_GAS_FIXTURE.GAS_PRICE_20_GWEI_HEX,
        type: TransactionEnvelopeType.legacy,
        ...extraTxParams,
      }
    : {
        from: CONFIRMATION_GAS_FIXTURE.SENDER_ADDRESS,
        to: CONFIRMATION_GAS_FIXTURE.RECIPIENT_ADDRESS,
        value: valueHex,
        gas,
        maxFeePerGas: CONFIRMATION_GAS_FIXTURE.MAX_FEE_25_GWEI_HEX,
        maxPriorityFeePerGas: CONFIRMATION_GAS_FIXTURE.PRIORITY_FEE_1_GWEI_HEX,
        type: envelopeType,
        ...extraTxParams,
      };

  const txMeta = {
    id: CONFIRMATION_GAS_FIXTURE.TX_ID,
    chainId: CONFIRMATION_GAS_FIXTURE.MAINNET_CHAIN_ID,
    networkClientId: CONFIRMATION_GAS_FIXTURE.MAINNET_CLIENT_ID,
    origin: 'metamask',
    status: TransactionStatus.unapproved,
    type,
    userFeeLevel: UserFeeLevel.MEDIUM,
    gasLimitNoBuffer: gasLimitNoBuffer ?? gas,
    gasFeeEstimates: isLegacy
      ? {
          type: GasFeeEstimateType.GasPrice,
          gasPrice: CONFIRMATION_GAS_FIXTURE.GAS_PRICE_20_GWEI_HEX,
        }
      : DETERMINISTIC_FEE_MARKET_ESTIMATES,
    gasFeeTokens: [],
    simulationData: {
      nativeBalanceChange: {
        previousBalance: '0x1bc16d674ec80000',
        newBalance: '0x1bc16d674ec80000',
        difference: valueHex,
        isDecrease: true,
      },
      tokenBalanceChanges: [],
    },
    txParams,
    ...extraTxMeta,
  } as unknown as TransactionMeta;

  bg.CurrencyRateController = {
    currentCurrency: 'usd',
    currencyRates: {
      ETH: { conversionRate: 2000, usdConversionRate: 2000 },
    },
  };
  const existingAssetsController = bg.AssetsController as Record<
    string,
    unknown
  >;
  bg.AssetsController = {
    ...existingAssetsController,
    selectedCurrency: 'usd',
    assetsInfo: {
      ...(existingAssetsController?.assetsInfo as Record<string, unknown>),
      [CONFIRMATION_GAS_FIXTURE.MAINNET_NATIVE_ASSET_ID]: {
        type: 'native',
        symbol: 'ETH',
        name: 'Ethereum',
        decimals: 18,
      },
    },
    assetsPrice: {
      ...(existingAssetsController?.assetsPrice as Record<string, unknown>),
      [CONFIRMATION_GAS_FIXTURE.MAINNET_NATIVE_ASSET_ID]: {
        assetPriceType: 'fungible',
        price: 2000,
        usdPrice: 2000,
        lastUpdated: 1732887955694,
      },
    },
    assetsBalance: {
      ...(existingAssetsController?.assetsBalance as Record<string, unknown>),
      [CONFIRMATION_GAS_FIXTURE.SENDER_ACCOUNT_ID]: {
        [CONFIRMATION_GAS_FIXTURE.MAINNET_NATIVE_ASSET_ID]: {
          amount: balanceEth,
        },
      },
    },
  };
  const existingAccountsController = bg.AccountsController as {
    internalAccounts?: {
      accounts?: Record<string, unknown>;
      selectedAccount?: string;
    };
  };
  bg.AccountsController = {
    ...existingAccountsController,
    internalAccounts: {
      ...existingAccountsController?.internalAccounts,
      selectedAccount: CONFIRMATION_GAS_FIXTURE.SENDER_ACCOUNT_ID,
      accounts: {
        ...existingAccountsController?.internalAccounts?.accounts,
        [CONFIRMATION_GAS_FIXTURE.SENDER_ACCOUNT_ID]: {
          id: CONFIRMATION_GAS_FIXTURE.SENDER_ACCOUNT_ID,
          address: CONFIRMATION_GAS_FIXTURE.SENDER_ADDRESS,
          type: 'eip155:eoa',
          options: {},
          methods: [],
          scopes: ['eip155:0'],
          metadata: {
            name: 'Account 1',
            keyring: { type: 'HD Key Tree' },
            importTime: 0,
          },
        },
      },
    },
  };
  bg.GasFeeController = cloneDeep(DETERMINISTIC_GAS_FEE_CONTROLLER_STATE);
  bg.PreferencesController = {
    ...(bg.PreferencesController as Record<string, unknown>),
    useTransactionSimulations: false,
  };
  bg.TransactionController = {
    ...(bg.TransactionController as Record<string, unknown>),
    transactions: [txMeta],
    transactionBatches: [],
  };
  bg.ApprovalController = {
    pendingApprovals: {
      [CONFIRMATION_GAS_FIXTURE.TX_ID]: {
        id: CONFIRMATION_GAS_FIXTURE.TX_ID,
        origin: 'metamask',
        type: ApprovalType.Transaction,
        requestData: {
          txId: CONFIRMATION_GAS_FIXTURE.TX_ID,
          from: CONFIRMATION_GAS_FIXTURE.SENDER_ADDRESS,
          origin: 'metamask',
        },
        requestState: null,
        expectsResult: true,
      },
    },
    pendingApprovalCount: 1,
    approvalFlows: [],
  };

  return state;
}

/**
 * Builds a deterministic Mainnet EIP-5792 TransactionBatch confirmation state.
 */
export function initialStateTransactionBatchGas(
  gas: `0x${string}`,
): Record<string, unknown> {
  const state = initialStateConfirmationGas({
    gas,
    type: TransactionType.batch,
  });
  const bg = (state.engine as { backgroundState: Record<string, unknown> })
    .backgroundState;

  const batchMeta = {
    id: CONFIRMATION_GAS_FIXTURE.BATCH_ID,
    chainId: CONFIRMATION_GAS_FIXTURE.MAINNET_CHAIN_ID,
    networkClientId: CONFIRMATION_GAS_FIXTURE.MAINNET_CLIENT_ID,
    origin: 'metamask.github.io',
    gas,
    gasFeeEstimates: DETERMINISTIC_FEE_MARKET_ESTIMATES,
    transactions: [],
  } as unknown as TransactionBatchMeta;

  bg.TransactionController = {
    ...(bg.TransactionController as Record<string, unknown>),
    transactions: [],
    transactionBatches: [batchMeta],
  };
  bg.ApprovalController = {
    pendingApprovals: {
      [CONFIRMATION_GAS_FIXTURE.BATCH_ID]: {
        id: CONFIRMATION_GAS_FIXTURE.BATCH_ID,
        origin: 'metamask.github.io',
        type: ApprovalType.TransactionBatch,
        requestData: {
          id: CONFIRMATION_GAS_FIXTURE.BATCH_ID,
        },
        requestState: null,
        expectsResult: true,
      },
    },
    pendingApprovalCount: 1,
    approvalFlows: [],
  };

  return state;
}
