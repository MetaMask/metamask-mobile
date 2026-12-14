import { ORIGIN_METAMASK } from '@metamask/controller-utils';
import { InternalAccount } from '@metamask/keyring-internal-api';
import { SolScope } from '@metamask/keyring-api';
import { HandlerType } from '@metamask/snaps-utils';
import {
  TransactionMeta,
  TransactionStatus,
} from '@metamask/transaction-controller';
import Engine from '../../../../../../core/Engine';
import { handleSnapRequest } from '../../../../../../core/Snaps/utils';
import Logger from '../../../../../../util/Logger';
import { addTransaction } from '../../../../../../util/transaction-controller';
import { TEST_NON_EVM_TRANSACTION_TYPE } from '../../../constants/confirmations';
import { startNonEvmTarget } from './non-evm-target';
import { buildSolanaTokenSelfTransfer } from './solana-token-transfer';

jest.mock('../../../../../../core/Engine', () => ({
  context: {
    AssetsController: { addCustomAsset: jest.fn() },
  },
  controllerMessenger: {
    subscribe: jest.fn(),
    unsubscribe: jest.fn(),
  },
}));

jest.mock('../../../../../../core/Snaps/utils', () => ({
  handleSnapRequest: jest.fn(),
}));

jest.mock('../../../../../../util/Logger', () => ({
  error: jest.fn(),
  log: jest.fn(),
}));

jest.mock('../../../../../../util/transaction-controller', () => ({
  addTransaction: jest.fn(),
}));

jest.mock('./solana-token-transfer', () => ({
  buildSolanaTokenSelfTransfer: jest.fn(),
}));

const BLOCKHASH_MOCK = 'blockhash';
const EVM_ADDRESS_MOCK = '0x1234567890abcdef1234567890abcdef12345678';
const NETWORK_CLIENT_ID_MOCK = 'arbitrum';
const SNAP_ID_MOCK = 'npm:@metamask/solana-wallet-snap';
const SOLANA_TRANSACTION_MOCK = 'solanaTransaction';
const SOLANA_USDC_ASSET_ID = `${SolScope.Mainnet}/token:EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v`;
const TRANSACTION_ID_MOCK = 'transaction-id';

const SOLANA_ACCOUNT_MOCK = {
  address: 'GThUX1Atko4tqhN2NaiTazWSeFWMuiUvfFnyJyUghFMJ',
  id: 'solana-account-id',
  metadata: { snap: { id: SNAP_ID_MOCK } },
} as unknown as InternalAccount;

type StatusHandler = (event: { transactionMeta: TransactionMeta }) => void;

describe('startNonEvmTarget', () => {
  const addCustomAssetMock = jest.mocked(
    Engine.context.AssetsController.addCustomAsset,
  );
  const addTransactionMock = jest.mocked(addTransaction);
  const buildSolanaTokenSelfTransferMock = jest.mocked(
    buildSolanaTokenSelfTransfer,
  );
  const handleSnapRequestMock = jest.mocked(handleSnapRequest);
  const subscribeMock = jest.mocked(Engine.controllerMessenger.subscribe);
  const unsubscribeMock = jest.mocked(Engine.controllerMessenger.unsubscribe);

  async function start() {
    return startNonEvmTarget({
      evmAddress: EVM_ADDRESS_MOCK,
      networkClientId: NETWORK_CLIENT_ID_MOCK,
      solanaAccount: SOLANA_ACCOUNT_MOCK,
    });
  }

  function getStatusHandler(): StatusHandler {
    return subscribeMock.mock.calls[0][1] as unknown as StatusHandler;
  }

  async function updateStatus(
    status: TransactionStatus,
    { id = TRANSACTION_ID_MOCK, amount = '0x1e8480' } = {},
  ) {
    getStatusHandler()({
      transactionMeta: {
        id,
        requiredAssets: [{ amount }],
        status,
      } as unknown as TransactionMeta,
    });

    await new Promise(process.nextTick);
  }

  beforeEach(() => {
    jest.resetAllMocks();

    addTransactionMock.mockResolvedValue({
      transactionMeta: { id: TRANSACTION_ID_MOCK },
    } as never);

    buildSolanaTokenSelfTransferMock.mockResolvedValue(SOLANA_TRANSACTION_MOCK);

    handleSnapRequestMock
      .mockResolvedValueOnce(BLOCKHASH_MOCK)
      .mockResolvedValueOnce({ signature: 'signature' });
  });

  it('adds Solana USDC as a custom asset of the Solana account', async () => {
    await start();

    expect(addCustomAssetMock).toHaveBeenCalledWith(
      SOLANA_ACCOUNT_MOCK.id,
      SOLANA_USDC_ASSET_ID,
      expect.objectContaining({ decimals: 6, symbol: 'USDC' }),
    );
  });

  it('adds a transaction requiring Solana USDC by asset ID', async () => {
    const result = await start();

    expect(result).toStrictEqual({ transactionId: TRANSACTION_ID_MOCK });
    expect(addTransactionMock).toHaveBeenCalledWith(
      {
        data: '0x',
        from: EVM_ADDRESS_MOCK,
        to: EVM_ADDRESS_MOCK,
        value: '0x0',
      },
      expect.objectContaining({
        networkClientId: NETWORK_CLIENT_ID_MOCK,
        origin: ORIGIN_METAMASK,
        requiredAssets: [
          expect.objectContaining({
            amount: '0x0',
            assetId: SOLANA_USDC_ASSET_ID,
          }),
        ],
        type: TEST_NON_EVM_TRANSACTION_TYPE,
      }),
    );
  });

  it('submits the Solana second leg once the transaction is confirmed', async () => {
    await start();
    await updateStatus(TransactionStatus.confirmed);

    expect(unsubscribeMock).toHaveBeenCalledWith(
      'TransactionController:transactionStatusUpdated',
      getStatusHandler(),
    );

    expect(buildSolanaTokenSelfTransferMock).toHaveBeenCalledWith({
      amount: 2000000,
      blockhash: BLOCKHASH_MOCK,
      decimals: 6,
      mint: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
      owner: SOLANA_ACCOUNT_MOCK.address,
    });

    expect(handleSnapRequestMock).toHaveBeenLastCalledWith(
      Engine.controllerMessenger,
      expect.objectContaining({
        handler: HandlerType.OnClientRequest,
        snapId: SNAP_ID_MOCK,
        request: expect.objectContaining({
          method: 'signAndSendTransaction',
          params: {
            accountId: SOLANA_ACCOUNT_MOCK.id,
            scope: SolScope.Mainnet,
            transaction: SOLANA_TRANSACTION_MOCK,
          },
        }),
      }),
    );
  });

  it('logs an error if the Solana second leg fails', async () => {
    const error = new Error('Snap error');
    buildSolanaTokenSelfTransferMock.mockRejectedValue(error);

    await start();
    await updateStatus(TransactionStatus.confirmed);

    expect(Logger.error).toHaveBeenCalledWith(error, expect.any(String));
  });

  it('ignores other transactions and non-final statuses', async () => {
    await start();
    await updateStatus(TransactionStatus.confirmed, { id: 'other-id' });
    await updateStatus(TransactionStatus.submitted);

    expect(unsubscribeMock).not.toHaveBeenCalled();
    expect(buildSolanaTokenSelfTransferMock).not.toHaveBeenCalled();
  });

  it('stops without a second leg if the transaction fails', async () => {
    await start();
    await updateStatus(TransactionStatus.failed);

    expect(unsubscribeMock).toHaveBeenCalled();
    expect(buildSolanaTokenSelfTransferMock).not.toHaveBeenCalled();
  });
});
