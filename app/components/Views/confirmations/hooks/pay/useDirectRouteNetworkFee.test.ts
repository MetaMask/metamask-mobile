import {
  GasFeeEstimateType,
  TransactionControllerState,
  TransactionStatus,
  TransactionType,
} from '@metamask/transaction-controller';
import {
  TransactionPayQuote,
  TransactionPayStrategy,
  TransactionPayTotals,
} from '@metamask/transaction-pay-controller';
import { Hex, Json } from '@metamask/utils';
import { waitFor } from '@testing-library/react-native';
import { merge } from 'lodash';
import Engine from '../../../../../core/Engine';
import Logger from '../../../../../util/Logger';
import { renderHookWithProvider } from '../../../../../util/test/renderWithProvider';
import { transactionApprovalControllerMock } from '../../__mocks__/controllers/approval-controller-mock';
import { otherControllersMock } from '../../__mocks__/controllers/other-controllers-mock';
import { simpleSendTransactionControllerMock } from '../../__mocks__/controllers/transaction-controller-mock';
import { useDirectRouteNetworkFee } from './useDirectRouteNetworkFee';
import { useIsPaidByMetaMask } from './useIsPaidByMetaMask';
import {
  useTransactionPayFiatPayment,
  useTransactionPayQuotes,
  useTransactionPayQuotesRaw,
  useTransactionPaySourceAmounts,
  useTransactionPayTotals,
} from './useTransactionPayData';

jest.mock('./useIsPaidByMetaMask');
jest.mock('./useTransactionPayData');
jest.mock('../../../../../core/Engine', () => ({
  __esModule: true,
  default: {
    context: {
      TransactionController: {
        estimateGasBatch: jest.fn(),
        estimateGasBuffered: jest.fn(),
        updateTransactionMetadata: jest.fn(),
      },
    },
  },
}));
jest.mock('../../../../../util/Logger', () => ({
  __esModule: true,
  default: { error: jest.fn() },
}));

const ZERO_FEES_TOTALS = {
  fees: {
    metaMask: { fiat: '0', usd: '0' },
    provider: { fiat: '0', usd: '0' },
    sourceNetwork: {
      estimate: { fiat: '0', human: '0', raw: '0', usd: '0' },
      max: { fiat: '0', human: '0', raw: '0', usd: '0' },
    },
    targetNetwork: { fiat: '0', usd: '0' },
  },
} as TransactionPayTotals;

interface SetupOptions {
  data?: Hex;
  gas?: string | undefined;
  gasFeeControllerEstimates?: Record<string, unknown>;
  gasFeeEstimates?: Record<string, unknown> | undefined;
  gasPrice?: string;
  id?: string;
  isGasFeeSponsored?: boolean;
  layer1GasFee?: string;
  maxFeePerGas?: string | undefined;
  maxPriorityFeePerGas?: string | undefined;
  nativeUsdRate?: number | undefined;
  nestedTransactions?: { data?: Hex; to?: Hex; value?: Hex }[];
  status?: TransactionStatus;
  txReceipt?: { effectiveGasPrice?: Hex; gasUsed?: Hex };
  type?: TransactionType;
  value?: Hex;
}

function setup(options: SetupOptions = {}) {
  const state = merge(
    {},
    simpleSendTransactionControllerMock,
    transactionApprovalControllerMock,
    otherControllersMock,
  );

  const tx = (
    state.engine.backgroundState
      .TransactionController as TransactionControllerState
  ).transactions[0];

  tx.type = options.type ?? TransactionType.perpsLighterDeposit;
  tx.status = options.status ?? TransactionStatus.unapproved;

  if (options.id) {
    tx.id = options.id;
    state.engine.backgroundState.ApprovalController.pendingApprovals = {
      [options.id]: { id: options.id },
    } as never;
  }

  if (options.data !== undefined) {
    tx.txParams.data = options.data;
  }

  if (options.value !== undefined) {
    tx.txParams.value = options.value;
  }

  if ('gas' in options) {
    tx.txParams.gas = options.gas;
    tx.gasLimitNoBuffer = options.gas;
  }

  if ('maxFeePerGas' in options) {
    tx.txParams.maxFeePerGas = options.maxFeePerGas;
  }

  if ('maxPriorityFeePerGas' in options) {
    tx.txParams.maxPriorityFeePerGas = options.maxPriorityFeePerGas;
  }

  if (options.gasPrice !== undefined) {
    tx.txParams.gasPrice = options.gasPrice;
  }

  if ('gasFeeEstimates' in options) {
    tx.gasFeeEstimates = options.gasFeeEstimates as never;
  }

  if (options.gasFeeControllerEstimates) {
    (
      state.engine.backgroundState.GasFeeController as unknown as {
        gasFeeEstimatesByChainId: Record<string, unknown>;
      }
    ).gasFeeEstimatesByChainId = {
      '0x1': {
        gasFeeEstimates: options.gasFeeControllerEstimates,
      },
    };
  }

  if (options.nestedTransactions) {
    tx.nestedTransactions = options.nestedTransactions;
  }

  if (options.isGasFeeSponsored !== undefined) {
    tx.isGasFeeSponsored = options.isGasFeeSponsored;
  }

  if (options.layer1GasFee !== undefined) {
    tx.layer1GasFee = options.layer1GasFee as Hex;
  }

  if (options.txReceipt !== undefined) {
    tx.txReceipt = options.txReceipt;
  }

  if ('nativeUsdRate' in options) {
    const assetsPrice = (
      state.engine.backgroundState as {
        AssetsController: {
          assetsPrice: Record<
            string,
            { price?: number; usdPrice?: number } | undefined
          >;
        };
      }
    ).AssetsController.assetsPrice;

    if (options.nativeUsdRate === undefined) {
      delete assetsPrice['eip155:1/slip44:60'];
    } else if (assetsPrice['eip155:1/slip44:60']) {
      assetsPrice['eip155:1/slip44:60'].price = options.nativeUsdRate;
      assetsPrice['eip155:1/slip44:60'].usdPrice = options.nativeUsdRate;
    }
  }

  return renderHookWithProvider(useDirectRouteNetworkFee, { state });
}

describe('useDirectRouteNetworkFee', () => {
  const useTransactionPayQuotesMock = jest.mocked(useTransactionPayQuotes);
  const useTransactionPayQuotesRawMock = jest.mocked(
    useTransactionPayQuotesRaw,
  );
  const useTransactionPayTotalsMock = jest.mocked(useTransactionPayTotals);
  const useTransactionPaySourceAmountsMock = jest.mocked(
    useTransactionPaySourceAmounts,
  );
  const useIsPaidByMetaMaskMock = jest.mocked(useIsPaidByMetaMask);
  const useTransactionPayFiatPaymentMock = jest.mocked(
    useTransactionPayFiatPayment,
  );
  const estimateGasBatchMock = jest.mocked(
    Engine.context.TransactionController.estimateGasBatch,
  );
  const estimateGasBufferedMock = jest.mocked(
    Engine.context.TransactionController.estimateGasBuffered,
  );
  const updateTransactionMetadataMock = jest.mocked(
    Engine.context.TransactionController.updateTransactionMetadata,
  );

  beforeEach(() => {
    jest.resetAllMocks();

    useTransactionPayQuotesMock.mockReturnValue([]);
    useTransactionPayQuotesRawMock.mockReturnValue([
      { strategy: TransactionPayStrategy.None },
    ] as unknown as TransactionPayQuote<Json>[]);
    useTransactionPayTotalsMock.mockReturnValue(ZERO_FEES_TOTALS);
    useTransactionPaySourceAmountsMock.mockReturnValue([]);
    useIsPaidByMetaMaskMock.mockReturnValue(false);
    useTransactionPayFiatPaymentMock.mockReturnValue(undefined);
  });

  it('returns no fallback when executable quotes exist', () => {
    useTransactionPayQuotesMock.mockReturnValue([
      {} as TransactionPayQuote<Json>,
    ]);

    const { result } = setup();

    expect(result.current).toMatchObject({
      fallbackNetworkFeeUsd: undefined,
      isEstimatingGas: false,
      isNetworkFeeUnknown: false,
    });
  });

  it('returns no fallback when controller targetNetwork fee is non-zero', () => {
    useTransactionPayTotalsMock.mockReturnValue({
      fees: {
        ...ZERO_FEES_TOTALS.fees,
        targetNetwork: { fiat: '0.50', usd: '0.50' },
      },
    } as TransactionPayTotals);

    const { result } = setup();

    expect(result.current).toMatchObject({
      fallbackNetworkFeeUsd: undefined,
      isEstimatingGas: false,
      isNetworkFeeUnknown: false,
    });
  });

  it('returns no fallback when transaction is gas fee sponsored without source amounts or fiat payment', () => {
    const { result } = setup({ isGasFeeSponsored: true });

    expect(result.current).toMatchObject({
      fallbackNetworkFeeUsd: undefined,
      isEstimatingGas: false,
      isNetworkFeeUnknown: false,
    });
  });

  it('returns no fallback when transaction is paid by MetaMask', () => {
    useIsPaidByMetaMaskMock.mockReturnValue(true);

    const { result } = setup();

    expect(result.current).toMatchObject({
      fallbackNetworkFeeUsd: undefined,
      isEstimatingGas: false,
      isNetworkFeeUnknown: false,
    });
  });

  it('returns no fallback when fiat payment is selected', () => {
    useTransactionPayFiatPaymentMock.mockReturnValue({
      selectedPaymentMethodId: 'apple-pay',
    });

    const { result } = setup();

    expect(result.current).toMatchObject({
      fallbackNetworkFeeUsd: undefined,
      isEstimatingGas: false,
      isNetworkFeeUnknown: false,
    });
  });

  it('computes fallback network fee USD from gas limit, maxFeePerGas, and native USD rate', () => {
    const { result } = setup({
      gas: '0x61a8', // 25,000
      maxFeePerGas: '0x2540be400', // 10 Gwei
      nativeUsdRate: 2000,
    });

    expect(result.current.fallbackNetworkFeeUsd?.toNumber()).toBeCloseTo(0.5);
    expect(result.current.isEstimatingGas).toBe(false);
    expect(result.current.isNetworkFeeUnknown).toBe(false);
  });

  it('uses GasFeeController EIP-1559 base fee plus priority fee capped by maxFeePerGas', () => {
    const { result } = setup({
      gas: '0x186a0', // 100,000
      gasFeeControllerEstimates: {
        estimatedBaseFee: '4', // 4 Gwei
        medium: {
          suggestedMaxFeePerGas: '10',
          suggestedMaxPriorityFeePerGas: '1',
        },
        type: GasFeeEstimateType.FeeMarket,
      },
      gasFeeEstimates: undefined,
      maxFeePerGas: undefined,
      maxPriorityFeePerGas: undefined,
      nativeUsdRate: 2000,
    });

    // 100,000 * (4 + 1) Gwei * $2000 = $1.00
    expect(result.current.fallbackNetworkFeeUsd?.toNumber()).toBeCloseTo(1);
  });

  it('includes layer1GasFee in fallback network fee USD', () => {
    const { result } = setup({
      gas: '0x61a8', // 25,000
      layer1GasFee: '0x38d7ea4c68000', // 0.001 ETH ($2 at $2000/ETH)
      maxFeePerGas: '0x2540be400', // 10 Gwei ($0.50)
      nativeUsdRate: 2000,
    });

    expect(result.current.fallbackNetworkFeeUsd?.toNumber()).toBeCloseTo(2.5);
  });

  it('uses txReceipt gasUsed and effectiveGasPrice when present', () => {
    const { result } = setup({
      gas: '0x61a8',
      nativeUsdRate: 2000,
      txReceipt: {
        effectiveGasPrice: '0x4a817c800', // 20 Gwei
        gasUsed: '0xc350', // 50,000
      },
    });

    // 50,000 * 20 Gwei * $2000 = $2.00
    expect(result.current.fallbackNetworkFeeUsd?.toNumber()).toBeCloseTo(2);
  });

  it('supports Legacy and GasPrice gas fee estimates', () => {
    const legacy = setup({
      gas: '0x186a0', // 100,000
      gasFeeControllerEstimates: {
        medium: '5', // 5 Gwei
        type: GasFeeEstimateType.Legacy,
      },
      gasFeeEstimates: undefined,
      maxFeePerGas: undefined,
      maxPriorityFeePerGas: undefined,
      nativeUsdRate: 2000,
    });

    expect(legacy.result.current.fallbackNetworkFeeUsd?.toNumber()).toBeCloseTo(
      1,
    );

    const gasPrice = setup({
      gas: '0x186a0', // 100,000
      gasFeeControllerEstimates: {
        gasPrice: '0x12a05f200', // 5 Gwei
        type: GasFeeEstimateType.GasPrice,
      },
      gasFeeEstimates: undefined,
      maxFeePerGas: undefined,
      maxPriorityFeePerGas: undefined,
      nativeUsdRate: 2000,
    });

    expect(
      gasPrice.result.current.fallbackNetworkFeeUsd?.toNumber(),
    ).toBeCloseTo(1);
  });

  it('marks network fee unknown when native USD rate is missing', () => {
    const { result } = setup({
      gas: '0x61a8',
      maxFeePerGas: '0x2540be400',
      nativeUsdRate: undefined,
    });

    expect(result.current).toMatchObject({
      fallbackNetworkFeeUsd: undefined,
      isEstimatingGas: false,
      isNetworkFeeUnknown: true,
    });
  });

  it('marks network fee unknown when gas limit is missing and there is no no-op quote', () => {
    useTransactionPayQuotesRawMock.mockReturnValue([]);

    const { result } = setup({
      gas: undefined,
      maxFeePerGas: '0x2540be400',
      nativeUsdRate: 2000,
    });

    expect(result.current).toMatchObject({
      fallbackNetworkFeeUsd: undefined,
      isEstimatingGas: false,
      isNetworkFeeUnknown: true,
    });
    expect(estimateGasBatchMock).not.toHaveBeenCalled();
    expect(estimateGasBufferedMock).not.toHaveBeenCalled();
  });

  it('estimates batch gas and updates metadata when gas is missing for nested transactions', async () => {
    const nestedTransactions = [{ data: '0x1234' as Hex, to: '0xabcd' as Hex }];
    estimateGasBatchMock.mockResolvedValue({
      totalGasLimit: 50000,
    } as never);

    const { result } = setup({
      gas: undefined,
      id: 'tx-batch-estimate',
      nestedTransactions,
    });

    expect(result.current.isEstimatingGas).toBe(true);

    await waitFor(() => {
      expect(updateTransactionMetadataMock).toHaveBeenCalledTimes(1);
    });

    expect(estimateGasBatchMock).toHaveBeenCalledWith({
      chainId: '0x1',
      from: '0xdc47789de4ceff0e8fe9d15d728af7f17550c164',
      transactions: nestedTransactions,
    });

    const meta = {
      id: 'tx-batch-estimate',
      nestedTransactions,
      txParams: { data: '0x', gas: undefined, value: '0x0' },
    } as never;
    updateTransactionMetadataMock.mock.calls[0][0].callback(meta);
    expect((meta as { txParams: { gas?: string } }).txParams.gas).toBe(
      '0xc350',
    );
  });

  it('estimates single-tx gas when gas is missing and there are no nested transactions', async () => {
    estimateGasBufferedMock.mockResolvedValue({
      gas: '0x61a8',
      simulationFails: undefined,
    });

    setup({
      gas: undefined,
      id: 'tx-single-estimate',
    });

    await waitFor(() => {
      expect(updateTransactionMetadataMock).toHaveBeenCalledTimes(1);
    });

    expect(estimateGasBufferedMock).toHaveBeenCalledTimes(1);

    const meta = {
      id: 'tx-single-estimate',
      nestedTransactions: undefined,
      txParams: { data: '0x', gas: undefined, value: '0x0' },
    } as never;
    updateTransactionMetadataMock.mock.calls[0][0].callback(meta);
    expect((meta as { txParams: { gas?: string } }).txParams.gas).toBe(
      '0x61a8',
    );
  });

  it('deduplicates concurrent in-flight estimations for the same key', async () => {
    let resolveEstimate!: (value: { gas: string }) => void;
    estimateGasBufferedMock.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveEstimate = resolve;
        }) as never,
    );

    setup({ gas: undefined, id: 'tx-dedup' });
    setup({ gas: undefined, id: 'tx-dedup' });

    expect(estimateGasBufferedMock).toHaveBeenCalledTimes(1);

    resolveEstimate({ gas: '0x61a8' });

    await waitFor(() => {
      expect(updateTransactionMetadataMock).toHaveBeenCalledTimes(1);
    });
  });

  it('skips writing gas if transaction data changed before estimation resolved', async () => {
    estimateGasBufferedMock.mockResolvedValue({
      gas: '0x61a8',
      simulationFails: undefined,
    });

    setup({
      data: '0x1111',
      gas: undefined,
      id: 'tx-stale-key',
    });

    await waitFor(() => {
      expect(updateTransactionMetadataMock).toHaveBeenCalledTimes(1);
    });

    const staleMeta = {
      id: 'tx-stale-key',
      nestedTransactions: undefined,
      txParams: { data: '0x2222', gas: undefined, value: '0x0' },
    } as never;
    updateTransactionMetadataMock.mock.calls[0][0].callback(staleMeta);
    expect(
      (staleMeta as { txParams: { gas?: string } }).txParams.gas,
    ).toBeUndefined();
  });

  it('marks network fee unknown when gas estimation fails simulation or rejects', async () => {
    estimateGasBufferedMock.mockResolvedValue({
      gas: '0x61a8',
      simulationFails: { reason: 'execution reverted' },
    } as never);

    const failedSim = setup({
      gas: undefined,
      id: 'tx-sim-fail',
    });

    await waitFor(() => {
      expect(failedSim.result.current.isEstimatingGas).toBe(false);
    });
    expect(failedSim.result.current.isNetworkFeeUnknown).toBe(true);

    const error = new Error('rpc down');
    estimateGasBufferedMock.mockRejectedValue(error);

    const rejected = setup({
      gas: undefined,
      id: 'tx-rpc-fail',
    });

    await waitFor(() => {
      expect(rejected.result.current.isEstimatingGas).toBe(false);
    });
    expect(rejected.result.current.isNetworkFeeUnknown).toBe(true);
    expect(Logger.error).toHaveBeenCalledWith(
      error,
      'Failed to estimate direct route gas',
    );
  });
});
