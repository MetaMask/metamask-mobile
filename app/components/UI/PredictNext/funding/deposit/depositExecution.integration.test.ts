import {
  TransactionController,
  TransactionStatus,
  TransactionType,
  type TransactionControllerMessenger,
} from '@metamask/transaction-controller';
import { Messenger, MOCK_ANY_NAMESPACE } from '@metamask/messenger';
import { BASE_DEPOSIT_NETWORK } from '../../config/depositEnvironment';
import { parsePredictDepositOperation } from '../../contracts/v1/funding';
import awaitingTransfer from '../../contracts/v1/fixtures/funding-contract/awaiting-transfer.json';
import { checkDepositBeforeSign } from './checkDepositBeforeSign';
import {
  depositTestVerification,
  signTestDeposit,
} from './depositSignature.testUtils';
import { DEFAULT_DEPOSIT_SENDER, makeDepositTransferTx } from './testUtils';
import { readDepositSigningRefusal } from './depositRefusal';

it('stops an expired signed transfer inside TransactionController before publishing', async () => {
  const rail = {
    chainId: BASE_DEPOSIT_NETWORK.chainId,
    tokenContract: BASE_DEPOSIT_NETWORK.usdc.address,
  };
  const deposit = signTestDeposit(
    parsePredictDepositOperation({
      ...awaitingTransfer,
      ...rail,
      next: { ...awaitingTransfer.next, ...rail },
    }),
  );
  const tx = makeDepositTransferTx(deposit);
  let now = Date.parse(deposit.createdAt);
  const root = new Messenger({ namespace: MOCK_ANY_NAMESPACE });
  const messenger = new Messenger({
    namespace: 'TransactionController',
    parent: root,
  }) as unknown as TransactionControllerMessenger;
  const client = {
    configuration: { chainId: tx.chainId },
    blockTracker: { on: jest.fn(), removeListener: jest.fn() },
    provider: { request: jest.fn(async () => '0x') },
  };
  const sign = jest.fn(
    async (unsigned: { sign: (key: Uint8Array) => unknown }) => {
      now = Date.parse(deposit.planExpiresAt ?? '') + 1000;
      return unsigned.sign(new Uint8Array(32).fill(1));
    },
  );
  const publish = jest.fn();
  const call = messenger.call.bind(messenger);
  jest.spyOn(messenger, 'call').mockImplementation(((
    action: string,
    ...args: unknown[]
  ): unknown => {
    switch (action) {
      case 'NetworkController:getNetworkClientRegistry':
        return { base: client };
      case 'NetworkController:getNetworkClientById':
        return client;
      case 'NetworkController:getEIP1559Compatibility':
        return false;
      case 'GasFeeController:fetchGasFeeEstimates':
        return Promise.resolve({
          gasEstimateType: 'none',
          gasFeeEstimates: {},
        });
      case 'RemoteFeatureFlagController:getState':
        return { remoteFeatureFlags: {} };
      case 'AccountsController:getState':
        return {
          internalAccounts: {
            accounts: {
              wallet: { type: 'eip155:eoa', address: DEFAULT_DEPOSIT_SENDER },
            },
          },
        };
      case 'KeyringController:signTransaction':
        return sign(args[0] as Parameters<typeof sign>[0]);
      default:
        return Reflect.apply(call, messenger, [action, ...args]);
    }
  }) as typeof messenger.call);
  const guard = {
    ...depositTestVerification,
    now: () => now,
    getDeposit: async () => deposit,
    isCurrentDeposit: () => true,
    getWalletAddresses: () => [DEFAULT_DEPOSIT_SENDER],
    getTransaction: (id: string) =>
      messenger
        .call('TransactionController:getState')
        .transactions.find((row) => row.id === id),
  };
  const controller = new TransactionController({
    messenger,
    disableSwaps: true,
    isSimulationEnabled: () => false,
    hooks: {
      beforeSign: async ({ transactionMeta }) => {
        await checkDepositBeforeSign(transactionMeta, guard);
        return {};
      },
      beforePublish: async (transactionMeta) => {
        await checkDepositBeforeSign(transactionMeta, {
          ...guard,
          phase: 'publish',
        });
        return true;
      },
      publish,
    },
  });
  try {
    const { result } = await controller.addTransaction(
      { ...tx.txParams, gas: '0x186a0', gasPrice: '0x1', nonce: '0x1' },
      {
        networkClientId: 'base',
        type: TransactionType.tokenMethodTransfer,
        requestId: tx.requestId,
        isInternal: true,
        requireApproval: false,
        skipInitialGasEstimate: true,
      },
    );

    await expect(result).rejects.toThrow('address_expired');

    expect(sign).toHaveBeenCalledTimes(1);
    expect(publish).not.toHaveBeenCalled();
    const [failed] = controller.state.transactions;
    expect(failed.status).toBe(TransactionStatus.failed);
    expect(readDepositSigningRefusal(failed.error)).toBe('address_expired');
  } finally {
    controller.destroy();
  }
});
