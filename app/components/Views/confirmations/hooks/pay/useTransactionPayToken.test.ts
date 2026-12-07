import { ChainId } from '@metamask/controller-utils';
import { Hex } from '@metamask/utils';
import { renderHookWithProvider } from '../../../../../util/test/renderWithProvider';
import { useTransactionPayToken } from './useTransactionPayToken';
import { cloneDeep, merge } from 'lodash';
import { simpleSendTransactionControllerMock } from '../../__mocks__/controllers/transaction-controller-mock';
import { transactionApprovalControllerMock } from '../../__mocks__/controllers/approval-controller-mock';
import { RootState } from '../../../../../reducers';
import {
  otherControllersMock,
  tokenAddress1Mock,
} from '../../__mocks__/controllers/other-controllers-mock';
import { TransactionType } from '@metamask/transaction-controller';
import {
  TransactionPaymentToken,
  TransactionPayRequiredToken,
} from '@metamask/transaction-pay-controller';
import Engine from '../../../../../core/Engine';
import { flushPromises } from '../../../../../util/test/utils';
import { updateTransaction } from '../../../../../util/transaction-controller';
import { syncMoneyAccountWithdrawTransfer } from '../../../../UI/Money/utils/moneyAccountTransactions';
import { HYPERLIQUID_USDC_ASSET_ID } from '../../utils/perps-balance-asset';

jest.mock('../../../../UI/Money/utils/moneyAccountTransactions', () => ({
  syncMoneyAccountWithdrawTransfer: jest.fn(),
}));

jest.mock('../../../../../core/Engine', () => ({
  context: {
    TransactionPayController: {
      setTransactionConfig: jest.fn(),
      updatePaymentToken: jest.fn(),
    },
    GasFeeController: {
      fetchGasFeeEstimates: jest.fn(),
    },
    NetworkController: {
      findNetworkClientIdByChainId: jest.fn(),
    },
  },
}));

jest.mock('../../../../../util/transaction-controller', () => ({
  updateTransaction: jest.fn(),
}));

const STATE_MOCK = merge(
  simpleSendTransactionControllerMock,
  transactionApprovalControllerMock,
  otherControllersMock,
) as unknown as RootState;

const TRANSACTION_ID_MOCK =
  STATE_MOCK.engine.backgroundState.TransactionController.transactions[0].id;

const NETWORK_CLIENT_ID_MOCK = 'network-client-id-mock';

const PAYMENT_TOKEN_MOCK: TransactionPaymentToken = {
  assetId: `eip155:1/erc20:${tokenAddress1Mock}`,
  balanceHuman: '123.456',
  balanceFiat: '456.12',
  balanceUsd: '456.123',
  balanceRaw: '123456000000000000000',
  decimals: 4,
  symbol: 'TST',
};

const PAY_TOKEN_ASSET_MOCK = {
  address: tokenAddress1Mock as Hex,
  chainId: ChainId.mainnet as Hex,
};

const REQUIRED_TOKEN_MOCK = {
  address: tokenAddress1Mock,
  chainId: ChainId.mainnet,
  skipIfBalance: false,
} as unknown as TransactionPayRequiredToken;

function runHook({
  payToken,
  type,
  requiredTokens,
  isMaxAmount,
  isPostQuote,
}: {
  payToken?: TransactionPaymentToken;
  type?: TransactionType;
  requiredTokens?: TransactionPayRequiredToken[];
  isMaxAmount?: boolean;
  isPostQuote?: boolean;
} = {}) {
  const mockState = cloneDeep(STATE_MOCK);

  mockState.engine.backgroundState.TransactionPayController = {
    transactionData: {
      [TRANSACTION_ID_MOCK]: {
        isLoading: false,
        isMaxAmount,
        isPostQuote,
        paymentToken: payToken,
        tokens: requiredTokens ?? [],
      },
    },
  };

  if (type) {
    mockState.engine.backgroundState.TransactionController.transactions[0].type =
      type;
  }

  return renderHookWithProvider(useTransactionPayToken, {
    state: mockState,
  });
}

describe('useTransactionPayToken', () => {
  const setTransactionConfigMock = jest.mocked(
    Engine.context.TransactionPayController.setTransactionConfig,
  );

  const updatePaymentTokenMock = jest.mocked(
    Engine.context.TransactionPayController.updatePaymentToken,
  );

  const findNetworkClientIdByChainIdMock = jest.mocked(
    Engine.context.NetworkController.findNetworkClientIdByChainId,
  );

  const fetchGasFeeEstimatesMock = jest.mocked(
    Engine.context.GasFeeController.fetchGasFeeEstimates,
  );

  const syncMoneyAccountWithdrawTransferMock = jest.mocked(
    syncMoneyAccountWithdrawTransfer,
  );

  beforeEach(() => {
    jest.resetAllMocks();

    findNetworkClientIdByChainIdMock.mockReturnValue(NETWORK_CLIENT_ID_MOCK);
    fetchGasFeeEstimatesMock.mockResolvedValue({} as never);
  });

  it('returns undefined if no state', () => {
    const { result } = runHook();

    expect(result.current.payToken).toBeUndefined();
    expect(result.current.isNative).toBeFalsy();
  });

  it('returns token matching state', () => {
    const { result } = runHook({
      payToken: PAYMENT_TOKEN_MOCK,
    });

    expect(result.current.payToken).toStrictEqual(PAYMENT_TOKEN_MOCK);
    expect(result.current.isNative).toBe(false);
  });

  it('throws when setting a non-EVM token', () => {
    const { result } = runHook();

    expect(() =>
      result.current.setPayToken({
        assetId: 'bip122:000000000019d6689c085ae165831e93/slip44:0',
      }),
    ).toThrow(
      'Unsupported payment token: bip122:000000000019d6689c085ae165831e93/slip44:0',
    );
    expect(updatePaymentTokenMock).not.toHaveBeenCalled();
  });

  it.each([
    'lighter:mainnet/perps:usdc',
    'hyperliq:mainnet/perps:usdc',
  ] as const)(
    'sets the %s Perps balance without gas or transfer syncing',
    async (assetId) => {
      const { result } = runHook();

      result.current.setPayToken({ assetId });

      await flushPromises();

      expect(updatePaymentTokenMock).toHaveBeenCalledWith({
        transactionId: TRANSACTION_ID_MOCK,
        assetId,
      });
      expect(fetchGasFeeEstimatesMock).not.toHaveBeenCalled();
      expect(syncMoneyAccountWithdrawTransferMock).not.toHaveBeenCalled();
    },
  );

  it('fetches gas fee estimates on the chain of the new token', async () => {
    const { result } = runHook();

    result.current.setPayToken({ assetId: PAYMENT_TOKEN_MOCK.assetId });

    await flushPromises();

    expect(findNetworkClientIdByChainIdMock).toHaveBeenCalledWith(
      ChainId.mainnet,
    );
    expect(fetchGasFeeEstimatesMock).toHaveBeenCalledWith({
      networkClientId: NETWORK_CLIENT_ID_MOCK,
    });
  });

  it('sets token in state', async () => {
    const { result } = runHook();

    result.current.setPayToken({ assetId: PAYMENT_TOKEN_MOCK.assetId });

    await flushPromises();

    expect(updatePaymentTokenMock).toHaveBeenCalledWith({
      transactionId: TRANSACTION_ID_MOCK,
      assetId: PAYMENT_TOKEN_MOCK.assetId,
    });
  });

  it('syncs a money account withdrawal transfer with the new token', async () => {
    const { result } = runHook();

    result.current.setPayToken({ assetId: PAYMENT_TOKEN_MOCK.assetId });

    await flushPromises();

    expect(syncMoneyAccountWithdrawTransferMock).toHaveBeenCalledWith(
      expect.objectContaining({ id: TRANSACTION_ID_MOCK }),
      PAY_TOKEN_ASSET_MOCK,
    );
  });

  it('returns isNative true when pay token is native address', () => {
    const { result } = runHook({
      payToken: {
        ...PAYMENT_TOKEN_MOCK,
        assetId: 'eip155:1/slip44:60',
      },
    });

    expect(result.current.isNative).toBe(true);
  });

  describe('selectedGasFeeToken update for predictDeposit', () => {
    const updateTransactionMock = jest.mocked(updateTransaction);

    beforeEach(() => {
      updateTransactionMock.mockClear();
    });

    it('updates transaction with selectedGasFeeToken for predictDeposit when pay token matches required token', async () => {
      const { result } = runHook({
        payToken: PAYMENT_TOKEN_MOCK,
        type: TransactionType.predictDeposit,
        requiredTokens: [REQUIRED_TOKEN_MOCK],
      });

      result.current.setPayToken({ assetId: PAYMENT_TOKEN_MOCK.assetId });

      await flushPromises();

      expect(updateTransactionMock).toHaveBeenCalledWith(
        expect.objectContaining({
          selectedGasFeeToken: PAY_TOKEN_ASSET_MOCK.address,
          isGasFeeTokenIgnoredIfBalance: true,
        }),
        TRANSACTION_ID_MOCK,
      );
    });

    it('updates transaction with selectedGasFeeToken for predictDepositAndOrder when pay token matches required token', async () => {
      const { result } = runHook({
        payToken: PAYMENT_TOKEN_MOCK,
        type: TransactionType.predictDepositAndOrder,
        requiredTokens: [REQUIRED_TOKEN_MOCK],
      });

      result.current.setPayToken({ assetId: PAYMENT_TOKEN_MOCK.assetId });

      await flushPromises();

      expect(updateTransactionMock).toHaveBeenCalledWith(
        expect.objectContaining({
          selectedGasFeeToken: PAY_TOKEN_ASSET_MOCK.address,
          isGasFeeTokenIgnoredIfBalance: true,
        }),
        TRANSACTION_ID_MOCK,
      );
    });

    it('resets selectedGasFeeToken for predictDepositAndOrder when pay token does not match required token', async () => {
      const differentToken = {
        address: '0xDifferentTokenAddress1234567890123456789012',
        chainId: ChainId.mainnet,
        skipIfBalance: false,
      } as unknown as TransactionPayRequiredToken;

      const { result } = runHook({
        payToken: PAYMENT_TOKEN_MOCK,
        type: TransactionType.predictDepositAndOrder,
        requiredTokens: [differentToken],
      });

      result.current.setPayToken({ assetId: PAYMENT_TOKEN_MOCK.assetId });

      await flushPromises();

      expect(updateTransactionMock).toHaveBeenCalledWith(
        expect.objectContaining({
          selectedGasFeeToken: undefined,
          isGasFeeTokenIgnoredIfBalance: undefined,
        }),
        TRANSACTION_ID_MOCK,
      );
    });

    it('does not update transaction for non-predictDeposit transaction types', async () => {
      const { result } = runHook({
        payToken: PAYMENT_TOKEN_MOCK,
        type: TransactionType.simpleSend,
        requiredTokens: [REQUIRED_TOKEN_MOCK],
      });

      result.current.setPayToken({ assetId: PAYMENT_TOKEN_MOCK.assetId });

      await flushPromises();

      expect(updateTransactionMock).not.toHaveBeenCalled();
    });

    it('resets selectedGasFeeToken when pay token does not match required token', async () => {
      const differentToken = {
        address: '0xDifferentTokenAddress1234567890123456789012',
        chainId: ChainId.mainnet,
        skipIfBalance: false,
      } as unknown as TransactionPayRequiredToken;

      const { result } = runHook({
        payToken: PAYMENT_TOKEN_MOCK,
        type: TransactionType.predictDeposit,
        requiredTokens: [differentToken],
      });

      result.current.setPayToken({ assetId: PAYMENT_TOKEN_MOCK.assetId });

      await flushPromises();

      expect(updateTransactionMock).toHaveBeenCalledWith(
        expect.objectContaining({
          selectedGasFeeToken: undefined,
          isGasFeeTokenIgnoredIfBalance: undefined,
        }),
        TRANSACTION_ID_MOCK,
      );
    });

    it('resets selectedGasFeeToken when no required tokens exist', async () => {
      const { result } = runHook({
        payToken: PAYMENT_TOKEN_MOCK,
        type: TransactionType.predictDeposit,
        requiredTokens: [],
      });

      result.current.setPayToken({ assetId: PAYMENT_TOKEN_MOCK.assetId });

      await flushPromises();

      expect(updateTransactionMock).toHaveBeenCalledWith(
        expect.objectContaining({
          selectedGasFeeToken: undefined,
          isGasFeeTokenIgnoredIfBalance: undefined,
        }),
        TRANSACTION_ID_MOCK,
      );
    });

    it('clears isMaxAmount synchronously before updatePaymentToken when switching EVM token on predictDeposit', () => {
      const { result } = runHook({
        payToken: PAYMENT_TOKEN_MOCK,
        type: TransactionType.predictDeposit,
        isMaxAmount: true,
      });

      result.current.setPayToken({ assetId: 'eip155:1/slip44:60' });

      expect(setTransactionConfigMock).toHaveBeenCalledTimes(1);
      expect(setTransactionConfigMock).toHaveBeenCalledWith(
        TRANSACTION_ID_MOCK,
        expect.any(Function),
      );
      expect(setTransactionConfigMock.mock.invocationCallOrder[0]).toBeLessThan(
        updatePaymentTokenMock.mock.invocationCallOrder[0],
      );

      const config: Record<string, unknown> = { isMaxAmount: true };
      setTransactionConfigMock.mock.calls[0][1](config);
      expect(config.isMaxAmount).toBe(false);
    });

    it('clears isMaxAmount synchronously before updatePaymentToken when switching to Perps balance on predictDeposit', () => {
      const { result } = runHook({
        payToken: PAYMENT_TOKEN_MOCK,
        type: TransactionType.predictDeposit,
        isMaxAmount: true,
      });

      result.current.setPayToken({
        assetId: HYPERLIQUID_USDC_ASSET_ID,
      });

      expect(setTransactionConfigMock).toHaveBeenCalledTimes(1);
      expect(setTransactionConfigMock.mock.invocationCallOrder[0]).toBeLessThan(
        updatePaymentTokenMock.mock.invocationCallOrder[0],
      );

      const config: Record<string, unknown> = { isMaxAmount: true };
      setTransactionConfigMock.mock.calls[0][1](config);
      expect(config.isMaxAmount).toBe(false);
    });

    it.each([
      {
        label: 'predictWithdraw',
        options: {
          payToken: PAYMENT_TOKEN_MOCK,
          type: TransactionType.predictWithdraw,
          isMaxAmount: true,
          isPostQuote: true,
        },
        nextAssetId: 'eip155:1/slip44:60' as const,
      },
      {
        label: 'moneyAccountDeposit',
        options: {
          payToken: PAYMENT_TOKEN_MOCK,
          type: TransactionType.moneyAccountDeposit,
          isMaxAmount: true,
        },
        nextAssetId: 'eip155:1/slip44:60' as const,
      },
      {
        label: 'initial token selection (no prior payToken)',
        options: {
          payToken: undefined,
          type: TransactionType.predictDeposit,
          isMaxAmount: true,
        },
        nextAssetId: 'eip155:1/slip44:60' as const,
      },
      {
        label: 're-selecting the same asset',
        options: {
          payToken: PAYMENT_TOKEN_MOCK,
          type: TransactionType.predictDeposit,
          isMaxAmount: true,
        },
        nextAssetId: PAYMENT_TOKEN_MOCK.assetId,
      },
    ])('preserves isMaxAmount for $label', ({ options, nextAssetId }) => {
      const { result } = runHook(options);

      result.current.setPayToken({ assetId: nextAssetId });

      expect(setTransactionConfigMock).not.toHaveBeenCalled();
    });
  });
});
