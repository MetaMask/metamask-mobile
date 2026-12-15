import { InternalAccount } from '@metamask/keyring-internal-api';
import { TransactionConfig } from '@metamask/transaction-pay-controller';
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
    TransactionPayController: { setTransactionConfig: jest.fn() },
  },
  controllerMessenger: { subscribe: jest.fn(), unsubscribe: jest.fn() },
}));
jest.mock('../../../../../../core/Snaps/utils');
jest.mock('../../../../../../util/Logger');
jest.mock('../../../../../../util/transaction-controller');
jest.mock('./solana-token-transfer');

const EVM_ADDRESS_MOCK = '0x1234567890abcdef1234567890abcdef12345678';
const SOLANA_USDC_ASSET_ID =
  'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp/token:EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
const TRANSACTION_ID_MOCK = 'transaction-id';

const SOLANA_ACCOUNT_MOCK = {
  address: 'GThUX1Atko4tqhN2NaiTazWSeFWMuiUvfFnyJyUghFMJ',
  id: 'solana-account-id',
  metadata: { snap: { id: 'npm:@metamask/solana-wallet-snap' } },
} as unknown as InternalAccount;

describe('startNonEvmTarget', () => {
  const buildTransferMock = jest.mocked(buildSolanaTokenSelfTransfer);
  const handleSnapRequestMock = jest.mocked(handleSnapRequest);
  const { subscribe: subscribeMock, unsubscribe: unsubscribeMock } =
    jest.mocked(Engine.controllerMessenger);

  async function start() {
    return startNonEvmTarget({
      evmAddress: EVM_ADDRESS_MOCK,
      networkClientId: 'arbitrum',
      solanaAccount: SOLANA_ACCOUNT_MOCK,
    });
  }

  async function updateStatus(
    status: TransactionStatus,
    id = 'transaction-id',
  ) {
    const handler = subscribeMock.mock.calls[0][1] as unknown as (event: {
      transactionMeta: TransactionMeta;
    }) => void;

    handler({
      transactionMeta: {
        id,
        requiredAssets: [{ amount: '0x1e8480' }],
        status,
      } as unknown as TransactionMeta,
    });

    await new Promise(process.nextTick);
  }

  beforeEach(() => {
    jest.resetAllMocks();

    jest.mocked(addTransaction).mockResolvedValue({
      transactionMeta: { id: TRANSACTION_ID_MOCK },
    } as never);

    buildTransferMock.mockResolvedValue('solanaTransaction');
    handleSnapRequestMock.mockResolvedValueOnce('blockhash');
  });

  it('adds Solana USDC as a custom asset and a transaction requiring it', async () => {
    expect(await start()).toStrictEqual({ transactionId: TRANSACTION_ID_MOCK });

    expect(Engine.context.AssetsController.addCustomAsset).toHaveBeenCalledWith(
      SOLANA_ACCOUNT_MOCK.id,
      SOLANA_USDC_ASSET_ID,
      expect.objectContaining({ decimals: 6, symbol: 'USDC' }),
    );

    expect(addTransaction).toHaveBeenCalledWith(
      expect.objectContaining({ from: EVM_ADDRESS_MOCK, to: EVM_ADDRESS_MOCK }),
      expect.objectContaining({
        requiredAssets: [
          expect.objectContaining({
            amount: '0x0',
            assetId: SOLANA_USDC_ASSET_ID,
          }),
        ],
        type: TEST_NON_EVM_TRANSACTION_TYPE,
      }),
    );

    const config = {} as TransactionConfig;
    jest
      .mocked(Engine.context.TransactionPayController.setTransactionConfig)
      .mock.calls[0][1](config);
    expect(config.isTrueExactOutput).toBe(true);
  });

  it('submits the Solana second leg once the transaction is confirmed', async () => {
    await start();
    await updateStatus(TransactionStatus.confirmed);

    expect(unsubscribeMock).toHaveBeenCalled();
    expect(buildTransferMock).toHaveBeenCalledWith(
      expect.objectContaining({
        amount: 2000000,
        blockhash: 'blockhash',
        owner: SOLANA_ACCOUNT_MOCK.address,
      }),
    );
    expect(handleSnapRequestMock).toHaveBeenLastCalledWith(
      Engine.controllerMessenger,
      expect.objectContaining({
        request: expect.objectContaining({
          method: 'signAndSendTransaction',
          params: expect.objectContaining({ transaction: 'solanaTransaction' }),
        }),
      }),
    );
  });

  it('logs an error if the Solana second leg fails', async () => {
    const error = new Error('Snap error');
    buildTransferMock.mockRejectedValue(error);

    await start();
    await updateStatus(TransactionStatus.confirmed);

    expect(Logger.error).toHaveBeenCalledWith(error, expect.any(String));
  });

  it('only stops on a final status of the transaction', async () => {
    await start();
    await updateStatus(TransactionStatus.confirmed, 'other-id');
    await updateStatus(TransactionStatus.submitted);

    expect(unsubscribeMock).not.toHaveBeenCalled();

    await updateStatus(TransactionStatus.failed);

    expect(unsubscribeMock).toHaveBeenCalled();
    expect(buildTransferMock).not.toHaveBeenCalled();
  });
});
