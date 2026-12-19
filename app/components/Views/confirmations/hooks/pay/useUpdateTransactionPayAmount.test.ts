import React from 'react';
import { Provider } from 'react-redux';
import { act, renderHook } from '@testing-library/react-native';
import {
  InitializationState,
  PERPS_ERROR_CODES,
  type ExchangeAccountStatusState,
} from '@metamask/perps-controller';
import { LIGHTER_USDC_ASSET_ID } from '@metamask/perps-controller/constants/lighterConfig';
import {
  generateEIP7702BatchTransaction,
  type TransactionMeta,
  TransactionType,
  updateEIP7702BatchData,
} from '@metamask/transaction-controller';
import { TransactionPayRequiredToken } from '@metamask/transaction-pay-controller';
import { Hex } from '@metamask/utils';
import { merge } from 'lodash';

import { strings } from '../../../../../../locales/i18n';
import Engine from '../../../../../core/Engine';
import configureStore from '../../../../../util/test/configureStore';
import {
  otherControllersMock,
  tokenAddress2Mock,
} from '../../__mocks__/controllers/other-controllers-mock';
import { transactionApprovalControllerMock } from '../../__mocks__/controllers/approval-controller-mock';
import {
  simpleSendTransactionControllerMock,
  transactionIdMock,
} from '../../__mocks__/controllers/transaction-controller-mock';
import {
  ConfirmationContextProvider,
  useConfirmationContext,
} from '../../context/confirmation-context';
import { getTransactionPayAmountCalls } from '../../external/types/transaction-pay-amount';
import { HYPERLIQUID_USDC_ASSET_ID } from '../../utils/perps-balance-asset';
import { memoizedGetTokenStandardAndDetails } from '../../utils/token';
import { useTransactionAccountOverride } from '../transactions/useTransactionAccountOverride';
import { useUpdateTokenAmount } from '../transactions/useUpdateTokenAmount';
import { useTransactionPayRequiredTokens } from './useTransactionPayData';
import { useTransactionPayToken } from './useTransactionPayToken';
import { useUpdateTransactionPayAmount } from './useUpdateTransactionPayAmount';

jest.mock('@metamask/transaction-controller', () => ({
  CHAIN_IDS: {
    MAINNET: '0x1',
  },
  TransactionStatus: {
    confirmed: 'confirmed',
    dropped: 'dropped',
    failed: 'failed',
  },
  TransactionType: {
    moneyAccountWithdraw: 'moneyAccountWithdraw',
    perpsDeposit: 'perpsDeposit',
    perpsLighterDeposit: 'perpsLighterDeposit',
    perpsLighterDepositAndOrder: 'perpsLighterDepositAndOrder',
    perpsLighterWithdraw: 'perpsLighterWithdraw',
    tokenMethodTransfer: 'tokenMethodTransfer',
  },
  generateEIP7702BatchTransaction: jest.fn(),
  hasTransactionType: (
    meta: { type?: string; nestedTransactions?: { type?: string }[] },
    types: string[],
  ) =>
    types.includes(meta?.type as string) ||
    Boolean(
      meta?.nestedTransactions?.some((nested) =>
        types.includes(nested.type as string),
      ),
    ),
  updateEIP7702BatchData: jest.fn(),
}));
jest.mock('../../../../../core/Engine', () => ({
  context: {
    TransactionController: {
      updateTransactionMetadata: jest.fn(),
    },
  },
  controllerMessenger: {
    call: jest.fn(),
  },
}));
jest.mock('../../external/types/transaction-pay-amount');
jest.mock('../../utils/token', () => ({
  ...jest.requireActual('../../utils/token'),
  memoizedGetTokenStandardAndDetails: jest.fn(),
}));
jest.mock('../transactions/useTransactionAccountOverride');
jest.mock('../transactions/useUpdateTokenAmount');
jest.mock('./useTransactionPayData');
jest.mock('./useTransactionPayToken');

function mockPayTokenAssetId(assetId: string | undefined) {
  jest.mocked(useTransactionPayToken).mockReturnValue({
    payToken: assetId ? { assetId } : undefined,
    setPayToken: jest.fn(),
  } as unknown as ReturnType<typeof useTransactionPayToken>);
}

const AMOUNT_MOCK = '1.23';
const USER_ADDRESS_MOCK = '0x1111111111111111111111111111111111111111' as Hex;
const TOKEN_ADDRESS_MOCK = '0xToken' as Hex;
const USDC_ADDRESS_MOCK = '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48' as Hex;
const BRIDGE_ADDRESS_MOCK = '0x3B4D794a66304F130a4Db8F2551B00702De546D2' as Hex;
const BATCH_DATA_MOCK = '0xbatch' as Hex;
const OVERRIDE_ADDRESS_MOCK =
  '0x1111111111111111111111111111111111111111' as Hex;

const CALLS_MOCK = [
  { nestedTransactionIndex: 0, transactionData: '0xaaaa' as Hex },
  { nestedTransactionIndex: 1, transactionData: '0xbbbb' as Hex },
];

const requiredAssetMock = {
  address: TOKEN_ADDRESS_MOCK,
  amount: '0x0' as Hex,
  standard: 'erc20' as const,
};

function runHook({
  exchangeAccountStatuses = {
    lighter: {
      accountAddress: USER_ADDRESS_MOCK,
      registered: false,
      status: 'ready',
      updatedAt: 1,
    },
  },
  initializationState = InitializationState.Initialized,
  transactionMeta,
}: {
  exchangeAccountStatuses?: { lighter?: ExchangeAccountStatusState };
  initializationState?: InitializationState;
  transactionMeta?: Partial<TransactionMeta>;
} = {}) {
  const state = merge(
    {},
    simpleSendTransactionControllerMock,
    transactionApprovalControllerMock,
    otherControllersMock,
    {
      engine: {
        backgroundState: {
          PerpsController: {
            exchangeAccountStatuses,
            initializationState,
          },
          ...(transactionMeta
            ? { TransactionController: { transactions: [transactionMeta] } }
            : {}),
        },
      },
    },
  );
  const store = configureStore(state);
  jest
    .requireMock<{
      _updateMockState: (value: typeof state) => void;
    }>('../../../../../store')
    ._updateMockState(state);

  return {
    ...renderHook(
      () => ({
        ...useUpdateTransactionPayAmount(),
        context: useConfirmationContext(),
      }),
      {
        wrapper: ({ children }: { children: React.ReactNode }) =>
          React.createElement(
            Provider,
            { store } as React.ComponentProps<typeof Provider>,
            React.createElement(ConfirmationContextProvider, null, children),
          ),
      },
    ),
    store,
  };
}

/** Runs the metadata callback captured from `updateTransactionMetadata`. */
function applyMetadataCallback(meta: Partial<TransactionMeta>) {
  const [request] = jest.mocked(
    Engine.context.TransactionController.updateTransactionMetadata,
  ).mock.calls[0];

  request.callback(meta as TransactionMeta);
  return meta;
}

describe('useUpdateTransactionPayAmount', () => {
  const updateTransactionMetadataMock = jest.mocked(
    Engine.context.TransactionController.updateTransactionMetadata,
  );
  const controllerCallMock = jest.mocked(Engine.controllerMessenger.call);
  const generateEIP7702BatchTransactionMock = jest.mocked(
    generateEIP7702BatchTransaction,
  );
  const updateEIP7702BatchDataMock = jest.mocked(updateEIP7702BatchData);
  const getTransactionPayAmountCallsMock = jest.mocked(
    getTransactionPayAmountCalls,
  );
  const updateTokenAmountMock = jest.fn();
  const useUpdateTokenAmountMock = jest.mocked(useUpdateTokenAmount);
  const useTransactionAccountOverrideMock = jest.mocked(
    useTransactionAccountOverride,
  );
  const useTransactionPayRequiredTokensMock = jest.mocked(
    useTransactionPayRequiredTokens,
  );
  const memoizedGetTokenStandardAndDetailsMock = jest.mocked(
    memoizedGetTokenStandardAndDetails,
  );

  beforeEach(() => {
    jest.resetAllMocks();

    getTransactionPayAmountCallsMock.mockResolvedValue(CALLS_MOCK);
    memoizedGetTokenStandardAndDetailsMock.mockResolvedValue({});
    generateEIP7702BatchTransactionMock.mockReturnValue({
      data: BATCH_DATA_MOCK,
      to: USER_ADDRESS_MOCK,
    });
    updateEIP7702BatchDataMock.mockReturnValue({
      nestedTransactions: [],
      transactionData: BATCH_DATA_MOCK,
    });
    updateTokenAmountMock.mockResolvedValue(undefined);
    useUpdateTokenAmountMock.mockReturnValue({
      updateTokenAmount: updateTokenAmountMock,
    });
    useTransactionAccountOverrideMock.mockReturnValue(undefined);
    useTransactionPayRequiredTokensMock.mockReturnValue([
      { decimals: 6 } as TransactionPayRequiredToken,
    ]);
    mockPayTokenAssetId(undefined);
  });

  describe('updateTransactionPayAmount', () => {
    it('falls back to the token amount update when there are no external calls', async () => {
      getTransactionPayAmountCallsMock.mockResolvedValue(undefined);

      const { result } = runHook();
      await act(async () => {
        await result.current.updateTransactionPayAmount(AMOUNT_MOCK);
      });

      expect(updateTokenAmountMock).toHaveBeenCalledWith(AMOUNT_MOCK);
      expect(updateTransactionMetadataMock).not.toHaveBeenCalled();
    });

    describe('for a Lighter deposit', () => {
      const draftMeta = {
        id: transactionIdMock,
        txParams: { from: USER_ADDRESS_MOCK, to: USER_ADDRESS_MOCK },
        type: TransactionType.perpsLighterDeposit,
      } satisfies Partial<TransactionMeta>;

      const accountCreationMeta = {
        id: transactionIdMock,
        nestedTransactions: [
          { data: '0x095ea7b3', to: USDC_ADDRESS_MOCK, value: '0x0' },
          { data: '0x8a857083', to: BRIDGE_ADDRESS_MOCK, value: '0x0' },
        ],
        requiredAssets: [
          {
            address: USDC_ADDRESS_MOCK,
            amount: '0x989680',
            standard: 'erc20',
          },
        ],
        txParams: {
          data: BATCH_DATA_MOCK,
          from: USER_ADDRESS_MOCK,
          to: USER_ADDRESS_MOCK,
        },
        type: TransactionType.perpsLighterDeposit,
      } satisfies Partial<TransactionMeta>;

      const existingAccountMeta = {
        id: transactionIdMock,
        requiredAssets: [
          {
            address: USDC_ADDRESS_MOCK,
            amount: '0x989680',
            assetId: LIGHTER_USDC_ASSET_ID,
            standard: 'erc20',
          },
        ],
        txParams: { from: USER_ADDRESS_MOCK, to: USER_ADDRESS_MOCK },
        type: TransactionType.perpsLighterDeposit,
      } satisfies Partial<TransactionMeta>;

      it('rebuilds a draft into an account-creation deposit when a valid amount is entered', async () => {
        controllerCallMock.mockReturnValue({
          calls: [
            { data: '0x095ea7b3', to: USDC_ADDRESS_MOCK, value: '0x0' },
            { data: '0x8a857083', to: BRIDGE_ADDRESS_MOCK, value: '0x0' },
          ],
          chainId: 'eip155:1',
          kind: 'accountCreation',
          requiredAsset: {
            address: USDC_ADDRESS_MOCK,
            amount: '0x4c4b40',
            standard: 'erc20',
          },
        });

        const { result } = runHook({ transactionMeta: draftMeta });

        let didCommit: boolean | undefined;
        await act(async () => {
          didCommit = await result.current.updateTransactionPayAmount('5');
        });

        expect(didCommit).toBe(true);
        expect(controllerCallMock).toHaveBeenCalledWith(
          'PerpsController:getDepositDescriptor',
          {
            accountAddress: USER_ADDRESS_MOCK,
            accountExists: false,
            amountUsdc: '5',
            providerId: 'lighter',
          },
        );

        const meta = applyMetadataCallback({
          txParams: { from: USER_ADDRESS_MOCK },
        });
        expect(meta.isInternal).toBe(true);
        expect(meta.nestedTransactions).toHaveLength(2);
        expect(meta.txParams?.data).toBe(BATCH_DATA_MOCK);
        expect(meta.requiredAssets).toStrictEqual([
          {
            address: USDC_ADDRESS_MOCK,
            amount: '0x4c4b40',
            standard: 'erc20',
          },
        ]);
      });

      it('rebuilds a draft into an existing-account deposit when registered', async () => {
        controllerCallMock.mockReturnValue({
          calls: [],
          chainId: 'eip155:1',
          kind: 'existingAccount',
          requiredAsset: {
            address: USDC_ADDRESS_MOCK,
            amount: '0x4c4b40',
            assetId: LIGHTER_USDC_ASSET_ID,
            standard: 'erc20',
          },
        });

        const { result } = runHook({
          exchangeAccountStatuses: {
            lighter: {
              accountAddress: USER_ADDRESS_MOCK,
              registered: true,
              status: 'ready',
              updatedAt: 1,
            },
          },
          transactionMeta: draftMeta,
        });

        await act(async () => {
          await result.current.updateTransactionPayAmount('5');
        });

        expect(controllerCallMock).toHaveBeenCalledWith(
          'PerpsController:getDepositDescriptor',
          {
            accountAddress: USER_ADDRESS_MOCK,
            accountExists: true,
            amountUsdc: '5',
            providerId: 'lighter',
          },
        );

        const meta = applyMetadataCallback({
          txParams: { from: USER_ADDRESS_MOCK },
        });
        expect(meta.nestedTransactions).toBeUndefined();
        expect(meta.txParams?.data).toBeUndefined();
        expect(meta.requiredAssets).toStrictEqual([
          {
            address: USDC_ADDRESS_MOCK,
            amount: '0x4c4b40',
            assetId: LIGHTER_USDC_ASSET_ID,
            standard: 'erc20',
          },
        ]);
      });

      it('records lighterDepositError and rejects without modifying metadata when draft build rejects below-minimum input', async () => {
        controllerCallMock.mockImplementation(() => {
          throw new Error(PERPS_ERROR_CODES.DEPOSIT_AMOUNT_INVALID);
        });

        const { result } = runHook({ transactionMeta: draftMeta });

        await act(async () => {
          await expect(
            result.current.updateTransactionPayAmount('0.5'),
          ).rejects.toThrow(
            strings('perps.errors.depositValidation.amountInvalid'),
          );
        });

        expect(result.current.context.lighterDepositError).toStrictEqual({
          errorCode: PERPS_ERROR_CODES.DEPOSIT_AMOUNT_INVALID,
          transactionId: transactionIdMock,
        });
        expect(updateTransactionMetadataMock).not.toHaveBeenCalled();
      });

      it('updates a built account-creation deposit via updateDepositAmount', async () => {
        controllerCallMock.mockReturnValue({
          amount: '0xb71b00',
          matched: true,
          updates: CALLS_MOCK,
        });

        const { result } = runHook({ transactionMeta: accountCreationMeta });

        await act(async () => {
          await result.current.updateTransactionPayAmount('12');
        });

        expect(controllerCallMock).toHaveBeenCalledWith(
          'PerpsController:updateDepositAmount',
          {
            accountAddress: USER_ADDRESS_MOCK,
            amountUsdc: '12',
            descriptorKind: 'accountCreation',
            nestedCalls: [
              { data: '0x095ea7b3', to: USDC_ADDRESS_MOCK, value: '0x0' },
              { data: '0x8a857083', to: BRIDGE_ADDRESS_MOCK, value: '0x0' },
            ],
            providerId: 'lighter',
          },
        );

        const meta = applyMetadataCallback({
          requiredAssets: accountCreationMeta.requiredAssets,
          txParams: { from: USER_ADDRESS_MOCK },
        });
        expect(meta.txParams?.data).toBe(BATCH_DATA_MOCK);
        expect(meta.requiredAssets?.[0].amount).toBe('0xb71b00');
      });

      it('blocks confirmation on updateDepositAmount errorCode without falling back to old calldata', async () => {
        controllerCallMock.mockReturnValue({
          errorCode: PERPS_ERROR_CODES.DEPOSIT_AMOUNT_INVALID,
          matched: true,
        });

        const { result } = runHook({ transactionMeta: accountCreationMeta });

        await act(async () => {
          await expect(
            result.current.updateTransactionPayAmount('0.5'),
          ).rejects.toThrow(
            strings('perps.errors.depositValidation.amountInvalid'),
          );
        });

        expect(result.current.context.lighterDepositError).toStrictEqual({
          errorCode: PERPS_ERROR_CODES.DEPOSIT_AMOUNT_INVALID,
          transactionId: transactionIdMock,
        });
        expect(updateTransactionMetadataMock).not.toHaveBeenCalled();
      });

      it('blocks an edit when a deposit confirmation is missing calldata', async () => {
        const { result } = runHook({
          transactionMeta: {
            ...accountCreationMeta,
            nestedTransactions: [{ to: USDC_ADDRESS_MOCK, value: '0x0' }],
          },
        });

        await act(async () => {
          await expect(
            result.current.updateTransactionPayAmount('12'),
          ).rejects.toThrow(
            strings('perps.errors.depositValidation.invalidConfirmation'),
          );
        });

        expect(result.current.context.lighterDepositError).toStrictEqual({
          errorCode: PERPS_ERROR_CODES.DEPOSIT_INVALID_CALLDATA,
          transactionId: transactionIdMock,
        });
        expect(controllerCallMock).not.toHaveBeenCalled();
        expect(updateTransactionMetadataMock).not.toHaveBeenCalled();
      });

      it('updates an existing-account deposit via updateDepositAmount without nested calls', async () => {
        controllerCallMock.mockReturnValue({
          amount: '0xb71b00',
          matched: true,
          updates: [],
        });

        const { result } = runHook({ transactionMeta: existingAccountMeta });

        await act(async () => {
          await result.current.updateTransactionPayAmount('12');
        });

        expect(controllerCallMock).toHaveBeenCalledWith(
          'PerpsController:updateDepositAmount',
          {
            accountAddress: USER_ADDRESS_MOCK,
            amountUsdc: '12',
            descriptorKind: 'existingAccount',
            nestedCalls: [],
            providerId: 'lighter',
          },
        );

        const meta = applyMetadataCallback({
          requiredAssets: existingAccountMeta.requiredAssets,
          txParams: { from: USER_ADDRESS_MOCK },
        });
        expect(meta.requiredAssets?.[0].amount).toBe('0xb71b00');
      });

      it('resets a built deposit back to a draft descriptor with no calls when cleared to 0', async () => {
        controllerCallMock.mockReturnValue({
          calls: [],
          chainId: 'eip155:1',
          kind: 'draft',
        });

        const { result } = runHook({ transactionMeta: accountCreationMeta });

        await act(async () => {
          await result.current.updateTransactionPayAmount('0');
        });

        expect(controllerCallMock).toHaveBeenCalledWith(
          'PerpsController:getDepositDescriptor',
          {
            accountAddress: USER_ADDRESS_MOCK,
            accountExists: false,
            amountUsdc: '0',
            providerId: 'lighter',
          },
        );

        const meta = applyMetadataCallback({
          nestedTransactions: accountCreationMeta.nestedTransactions,
          requiredAssets: accountCreationMeta.requiredAssets,
          txParams: { data: BATCH_DATA_MOCK, from: USER_ADDRESS_MOCK },
        });
        expect(meta.nestedTransactions).toBeUndefined();
        expect(meta.requiredAssets).toBeUndefined();
        expect(meta.txParams?.data).toBeUndefined();
        expect(result.current.context.lighterDepositError).toBeUndefined();
      });
    });

    describe('for a Lighter withdraw', () => {
      const lighterWithdrawMeta = {
        requiredAssets: [requiredAssetMock],
        type: TransactionType.perpsLighterWithdraw,
      } satisfies Partial<TransactionMeta>;

      it('subtracts the Lighter withdraw fee and commits getWithdrawRequiredAsset', async () => {
        controllerCallMock.mockReturnValue({
          chainId: 'eip155:42161',
          requiredAsset: {
            address: TOKEN_ADDRESS_MOCK,
            amount: '0x2206f0',
            assetId: LIGHTER_USDC_ASSET_ID,
            standard: 'erc20',
          },
        });

        const { result } = runHook({ transactionMeta: lighterWithdrawMeta });
        await act(async () => {
          await result.current.updateTransactionPayAmount('3.23');
        });

        expect(controllerCallMock).toHaveBeenCalledWith(
          'PerpsController:getWithdrawRequiredAsset',
          {
            amountUsdc: '2.23',
            providerId: 'lighter',
            tokenAddress: TOKEN_ADDRESS_MOCK,
          },
        );

        const meta = applyMetadataCallback({
          requiredAssets: [requiredAssetMock],
          txParams: { from: '0xabc' },
        });

        expect(meta.requiredAssets).toStrictEqual([
          {
            address: TOKEN_ADDRESS_MOCK,
            amount: '0x2206f0',
            assetId: LIGHTER_USDC_ASSET_ID,
            standard: 'erc20',
          },
        ]);
      });

      it.each(['0', '0.5', '1', ''])(
        'does not go below zero for an amount of "%s"',
        async (amount) => {
          controllerCallMock.mockReturnValue({
            chainId: 'eip155:42161',
            requiredAsset: {
              address: TOKEN_ADDRESS_MOCK,
              amount: '0x0',
              assetId: LIGHTER_USDC_ASSET_ID,
              standard: 'erc20',
            },
          });

          const { result } = runHook({ transactionMeta: lighterWithdrawMeta });
          await act(async () => {
            await result.current.updateTransactionPayAmount(amount);
          });

          expect(controllerCallMock).toHaveBeenCalledWith(
            'PerpsController:getWithdrawRequiredAsset',
            {
              amountUsdc: '0',
              providerId: 'lighter',
              tokenAddress: TOKEN_ADDRESS_MOCK,
            },
          );
        },
      );
    });

    describe('for a Perps deposit', () => {
      const perpsDepositMeta = {
        type: 'perpsDeposit',
      } as unknown as Partial<TransactionMeta>;

      it('subtracts the Lighter fee when paid from the Lighter balance', async () => {
        getTransactionPayAmountCallsMock.mockResolvedValue(undefined);
        mockPayTokenAssetId(LIGHTER_USDC_ASSET_ID);

        const { result } = runHook({ transactionMeta: perpsDepositMeta });
        await act(async () => {
          await result.current.updateTransactionPayAmount('10.5');
        });

        expect(updateTokenAmountMock).toHaveBeenCalledWith('9.5');
      });

      it.each([HYPERLIQUID_USDC_ASSET_ID, 'eip155:1/erc20:0xabc', undefined])(
        'does not subtract a fee when paid from %s',
        async (assetId) => {
          getTransactionPayAmountCallsMock.mockResolvedValue(undefined);
          mockPayTokenAssetId(assetId);

          const { result } = runHook({ transactionMeta: perpsDepositMeta });
          await act(async () => {
            await result.current.updateTransactionPayAmount('10.5');
          });

          expect(updateTokenAmountMock).toHaveBeenCalledWith('10.5');
        },
      );
    });

    it('does not subtract a fee for other transaction types', async () => {
      getTransactionPayAmountCallsMock.mockResolvedValue(undefined);

      const { result } = runHook({
        transactionMeta: {
          type: 'perpsWithdraw',
        } as unknown as Partial<TransactionMeta>,
      });
      await act(async () => {
        await result.current.updateTransactionPayAmount('10.5');
      });

      expect(updateTokenAmountMock).toHaveBeenCalledWith('10.5');
    });

    it('passes the account override to the external module', async () => {
      useTransactionAccountOverrideMock.mockReturnValue(OVERRIDE_ADDRESS_MOCK);

      const { result } = runHook({
        transactionMeta: { requiredAssets: [requiredAssetMock] },
      });
      await act(async () => {
        await result.current.updateTransactionPayAmount(AMOUNT_MOCK);
      });

      expect(getTransactionPayAmountCallsMock).toHaveBeenCalledWith(
        expect.objectContaining({ id: transactionIdMock }),
        AMOUNT_MOCK,
        OVERRIDE_ADDRESS_MOCK,
      );
    });

    it.each([true, false])(
      'preserves call roles when changing to a split batch: %s',
      async (split) => {
        const withdraw = {
          to: OVERRIDE_ADDRESS_MOCK,
          type: TransactionType.moneyAccountWithdraw,
          data: '0xaaaa' as Hex,
        };
        const transfer = {
          to: OVERRIDE_ADDRESS_MOCK,
          type: TransactionType.tokenMethodTransfer,
          data: '0xbbbb' as Hex,
        };
        const single = [withdraw, transfer];
        const mixed = [
          withdraw,
          { ...withdraw, data: '0xcccc' as Hex },
          transfer,
        ];
        const next = split ? mixed : single;
        getTransactionPayAmountCallsMock.mockResolvedValue(
          next.map(({ to, type, data }, index) => ({
            to,
            type,
            transactionData: data,
            nestedTransactionIndex: index,
          })),
        );
        const { result } = runHook();
        await act(async () => {
          await result.current.updateTransactionPayAmount(AMOUNT_MOCK);
        });

        const meta = applyMetadataCallback({
          txParams: { from: OVERRIDE_ADDRESS_MOCK },
          nestedTransactions: split ? single : mixed,
        });
        expect(meta.nestedTransactions).toMatchObject(next);
      },
    );

    it('commits calldata and required assets in a single state update', async () => {
      const { result } = runHook({
        transactionMeta: { requiredAssets: [requiredAssetMock] },
      });
      await act(async () => {
        await result.current.updateTransactionPayAmount(AMOUNT_MOCK);
      });

      expect(updateTransactionMetadataMock).toHaveBeenCalledTimes(1);
      expect(updateTransactionMetadataMock).toHaveBeenCalledWith(
        expect.objectContaining({
          transactionId: transactionIdMock,
          skipResimulate: true,
        }),
      );

      const meta = applyMetadataCallback({
        txParams: { from: '0xabc' },
        requiredAssets: [requiredAssetMock],
      });

      expect(meta.txParams?.data).toBe(BATCH_DATA_MOCK);
      expect(meta.requiredAssets).toStrictEqual([
        { ...requiredAssetMock, amount: '0x12c4b0' },
      ]);
    });

    it('uses the call data directly when there is a single call', async () => {
      getTransactionPayAmountCallsMock.mockResolvedValue([
        { nestedTransactionIndex: 0, transactionData: '0xsingle' },
      ]);

      const { result } = runHook({
        transactionMeta: { requiredAssets: [requiredAssetMock] },
      });
      await act(async () => {
        await result.current.updateTransactionPayAmount(AMOUNT_MOCK);
      });

      const meta = applyMetadataCallback({
        txParams: { from: '0xabc' },
        nestedTransactions: [{ to: '0xdef', data: '0xold' }],
      });

      expect(updateEIP7702BatchDataMock).not.toHaveBeenCalled();
      expect(meta.txParams?.data).toBe('0xsingle');
      expect(meta.nestedTransactions).toStrictEqual([
        { to: '0xdef', data: '0xsingle' },
      ]);
    });

    it('rounds the required asset amount down', async () => {
      const { result } = runHook({
        transactionMeta: { requiredAssets: [requiredAssetMock] },
      });
      await act(async () => {
        await result.current.updateTransactionPayAmount('1.0000005');
      });

      const meta = applyMetadataCallback({
        txParams: { from: '0xabc' },
        requiredAssets: [requiredAssetMock],
      });

      expect(meta.requiredAssets?.[0].amount).toBe('0xf4240');
    });

    it('resolves decimals from AssetsController metadata when required tokens are empty', async () => {
      useTransactionPayRequiredTokensMock.mockReturnValue([]);
      const asset = { ...requiredAssetMock, address: tokenAddress2Mock as Hex };

      const { result } = runHook({
        transactionMeta: { requiredAssets: [asset] },
      });
      await act(async () => {
        await result.current.updateTransactionPayAmount(AMOUNT_MOCK);
      });

      const meta = applyMetadataCallback({
        txParams: { from: '0xabc' },
        requiredAssets: [asset],
      });

      expect(memoizedGetTokenStandardAndDetailsMock).not.toHaveBeenCalled();
      expect(meta.requiredAssets).toStrictEqual([
        { ...asset, amount: '0x12c4b0' },
      ]);
    });

    it('fetches decimals from contract details when token metadata is absent from AssetsController and updates requiredAssets on retype', async () => {
      useTransactionPayRequiredTokensMock.mockReturnValue([]);
      memoizedGetTokenStandardAndDetailsMock.mockResolvedValue({
        decimals: '6',
      } as never);
      const prefilledAsset = {
        ...requiredAssetMock,
        amount: '0x989680' as const,
      };

      const { result } = runHook({
        transactionMeta: { requiredAssets: [prefilledAsset] },
      });
      await act(async () => {
        await result.current.updateTransactionPayAmount(AMOUNT_MOCK);
      });

      const meta = applyMetadataCallback({
        txParams: { from: '0xabc' },
        requiredAssets: [prefilledAsset],
      });

      expect(memoizedGetTokenStandardAndDetailsMock).toHaveBeenCalledWith({
        networkClientId: 'adb18d66-c112-449b-9f0c-c3664f6414bf',
        tokenAddress: TOKEN_ADDRESS_MOCK,
      });
      expect(meta.requiredAssets).toStrictEqual([
        { ...prefilledAsset, amount: '0x12c4b0' },
      ]);
    });

    it('discards an update superseded while fetching decimals', async () => {
      useTransactionPayRequiredTokensMock.mockReturnValue([]);
      memoizedGetTokenStandardAndDetailsMock.mockImplementation(async () => {
        await new Promise((resolve) => setTimeout(resolve, 10));
        return { decimals: '6' } as never;
      });

      const { result } = runHook({
        transactionMeta: { requiredAssets: [requiredAssetMock] },
      });

      let staleResult;
      await act(async () => {
        const stale = result.current.updateTransactionPayAmount(AMOUNT_MOCK);
        await result.current.updateTransactionPayAmount('9.99');
        staleResult = await stale;
      });

      expect(staleResult).toBe(false);
      expect(updateTransactionMetadataMock).toHaveBeenCalledTimes(1);
    });

    it('leaves required assets untouched when decimals are unknown', async () => {
      useTransactionPayRequiredTokensMock.mockReturnValue([]);

      const { result } = runHook({
        transactionMeta: { requiredAssets: [requiredAssetMock] },
      });
      await act(async () => {
        await result.current.updateTransactionPayAmount(AMOUNT_MOCK);
      });

      const meta = applyMetadataCallback({
        txParams: { from: '0xabc' },
        requiredAssets: [requiredAssetMock],
      });

      expect(meta.requiredAssets).toStrictEqual([requiredAssetMock]);
    });

    it('clears metadata derived from the previous amount', async () => {
      const { result } = runHook({
        transactionMeta: { requiredAssets: [requiredAssetMock] },
      });
      await act(async () => {
        await result.current.updateTransactionPayAmount(AMOUNT_MOCK);
      });

      const meta = applyMetadataCallback({
        txParams: { from: '0xabc', gas: '0x1' },
        gasLimitNoBuffer: '0x2',
        gasUsed: '0x3',
        securityAlertResponse: { result_type: 'Benign', reason: '' },
        simulationData: { tokenBalanceChanges: [] },
        simulationFails: { debug: {}, reason: 'test' },
      } as Partial<TransactionMeta>);

      expect(meta.txParams?.gas).toBeUndefined();
      expect(meta.gasLimitNoBuffer).toBeUndefined();
      expect(meta.gasUsed).toBeUndefined();
      expect(meta.securityAlertResponse).toBeUndefined();
      expect(meta.simulationData).toBeUndefined();
      expect(meta.simulationFails).toBeUndefined();
    });

    it('clears stale revert data but keeps a receipt-backed revert', async () => {
      const { result } = runHook({
        transactionMeta: { requiredAssets: [requiredAssetMock] },
      });
      await act(async () => {
        await result.current.updateTransactionPayAmount(AMOUNT_MOCK);
      });

      const meta = applyMetadataCallback({
        txParams: { from: '0xabc' },
        revert: { gas: '0x1', simulation: {}, receipt: { status: '0x0' } },
      } as Partial<TransactionMeta>);

      expect(meta.revert).toStrictEqual({ receipt: { status: '0x0' } });
    });

    it('does not commit when there are no calls and the required asset is unchanged', async () => {
      getTransactionPayAmountCallsMock.mockResolvedValue([]);

      const { result } = runHook({
        transactionMeta: {
          requiredAssets: [{ ...requiredAssetMock, amount: '0x12c4b0' }],
        },
      });

      let didCommit;
      await act(async () => {
        didCommit =
          await result.current.updateTransactionPayAmount(AMOUNT_MOCK);
      });

      expect(didCommit).toBe(false);
      expect(updateTransactionMetadataMock).not.toHaveBeenCalled();
    });

    it('discards an update superseded by a newer amount', async () => {
      getTransactionPayAmountCallsMock.mockImplementation(
        async (_meta, amountHuman) => {
          if (amountHuman === AMOUNT_MOCK) {
            await new Promise((resolve) => setTimeout(resolve, 10));
          }
          return CALLS_MOCK;
        },
      );

      const { result } = runHook({
        transactionMeta: { requiredAssets: [requiredAssetMock] },
      });

      let staleResult;
      await act(async () => {
        const stale = result.current.updateTransactionPayAmount(AMOUNT_MOCK);
        await result.current.updateTransactionPayAmount('9.99');
        staleResult = await stale;
      });

      expect(staleResult).toBe(false);
      expect(updateTransactionMetadataMock).toHaveBeenCalledTimes(1);
    });

    it('propagates errors from the external module', async () => {
      getTransactionPayAmountCallsMock.mockRejectedValue(
        new Error('Money Account Deposit: rpc failure'),
      );

      const { result } = runHook();

      await expect(
        result.current.updateTransactionPayAmount(AMOUNT_MOCK),
      ).rejects.toThrow('Money Account Deposit: rpc failure');
      expect(updateTransactionMetadataMock).not.toHaveBeenCalled();
    });
  });
});
