import { ORIGIN_METAMASK } from '@metamask/controller-utils';
import { InternalAccount } from '@metamask/keyring-internal-api';
import { SnapId } from '@metamask/snaps-sdk';
import { HandlerType } from '@metamask/snaps-utils';
import { SolScope } from '@metamask/keyring-api';
import { CaipAssetType } from '@metamask/utils';
import { Hex } from '@metamask/byte-utils';
import {
  TransactionMeta,
  TransactionStatus,
} from '@metamask/transaction-controller';
import { BigNumber } from 'bignumber.js';

import Engine from '../../../../../../core/Engine';
import { TEST_NON_EVM_TRANSACTION_TYPE } from '../../../constants/confirmations';
import Logger from '../../../../../../util/Logger';
import { addTransaction } from '../../../../../../util/transaction-controller';
import { handleSnapRequest } from '../../../../../../core/Snaps/utils';
import { buildSolanaTokenSelfTransfer } from './solana-token-transfer';

const SOLANA_USDC_MINT = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
const SOLANA_USDC_DECIMALS = 6;

// Arbitrum USDC, as a required asset needs an EVM address on the chain of the
// transaction even when it declares a non-EVM asset ID.
const DUMMY_EVM_TOKEN_ADDRESS = '0xaf88d065e77c8cC2239327C5EDb3A432268e5831';

const SOLANA_USDC_ASSET_ID =
  `${SolScope.Mainnet}/token:${SOLANA_USDC_MINT}` as CaipAssetType;

const FINAL_STATUSES = new Set([
  TransactionStatus.confirmed,
  TransactionStatus.dropped,
  TransactionStatus.failed,
  TransactionStatus.rejected,
]);

/**
 * Create a placeholder transaction that MetaMask Pay funds by delivering
 * Solana USDC to the Solana account, then submit a Solana second leg once
 * confirmed.
 *
 * The required amount starts at zero and is set by the amount the user enters
 * in the confirmation.
 *
 * @returns The placeholder transaction ID.
 */
export async function startNonEvmTarget({
  evmAddress,
  networkClientId,
  solanaAccount,
}: {
  evmAddress: Hex;
  networkClientId: string;
  solanaAccount: InternalAccount;
}): Promise<{ transactionId: string }> {
  // MetaMask Pay reads the required token's metadata and price from
  // AssetsController, which may not track Solana USDC if it was never held.
  await Engine.context.AssetsController.addCustomAsset(
    solanaAccount.id,
    SOLANA_USDC_ASSET_ID,
    {
      address: SOLANA_USDC_MINT,
      chainId: SolScope.Mainnet,
      decimals: SOLANA_USDC_DECIMALS,
      name: 'USD Coin',
      symbol: 'USDC',
    },
  );

  const { transactionMeta } = await addTransaction(
    { data: '0x', from: evmAddress, to: evmAddress, value: '0x0' },
    {
      networkClientId,
      origin: ORIGIN_METAMASK,
      requiredAssets: [
        {
          // Only a stand-in, as MetaMask Pay targets the asset ID.
          address: DUMMY_EVM_TOKEN_ADDRESS,
          amount: '0x0',
          assetId: SOLANA_USDC_ASSET_ID,
          standard: 'erc20',
        },
      ],
      skipInitialGasEstimate: true,
      type: TEST_NON_EVM_TRANSACTION_TYPE,
    },
  );

  // Deliver exactly the entered amount, as Solana USDC has no EVM price.
  Engine.context.TransactionPayController.setTransactionConfig(
    transactionMeta.id,
    (config) => {
      config.isTrueExactOutput = true;
    },
  );

  submitSolanaSecondLegOnConfirmation(transactionMeta.id, solanaAccount);

  return { transactionId: transactionMeta.id };
}

function submitSolanaSecondLegOnConfirmation(
  transactionId: string,
  solanaAccount: InternalAccount,
) {
  const handler = ({
    transactionMeta,
  }: {
    transactionMeta: TransactionMeta;
  }) => {
    if (
      transactionMeta.id !== transactionId ||
      !FINAL_STATUSES.has(transactionMeta.status)
    ) {
      return;
    }

    Engine.controllerMessenger.unsubscribe(
      'TransactionController:transactionStatusUpdated',
      handler,
    );

    const amount = transactionMeta.requiredAssets?.[0]?.amount;

    if (transactionMeta.status === TransactionStatus.confirmed && amount) {
      submitSolanaSecondLeg(solanaAccount, amount).catch((error) =>
        Logger.error(error as Error, 'Solana second leg failed'),
      );
    }
  };

  Engine.controllerMessenger.subscribe(
    'TransactionController:transactionStatusUpdated',
    handler,
  );
}

/**
 * Example second leg spending the funded asset: a self-transfer of the funded
 * USDC, signed and sent by the Solana snap without another confirmation, since
 * the user already approved it in the deposit confirmation.
 *
 * @param solanaAccount - Solana account that received the USDC.
 * @param amount - Raw USDC amount the user entered, as hex.
 */
async function submitSolanaSecondLeg(
  solanaAccount: InternalAccount,
  amount: Hex,
) {
  const snapId = solanaAccount.metadata?.snap?.id as SnapId;

  const transaction = await buildSolanaTokenSelfTransfer({
    amount: new BigNumber(amount).toNumber(),
    blockhash: await getLatestBlockhash(snapId),
    decimals: SOLANA_USDC_DECIMALS,
    mint: SOLANA_USDC_MINT,
    owner: solanaAccount.address,
  });

  const result = await handleSnapRequest(Engine.controllerMessenger, {
    snapId,
    origin: ORIGIN_METAMASK,
    handler: HandlerType.OnClientRequest,
    request: {
      id: Date.now(),
      jsonrpc: '2.0',
      method: 'signAndSendTransaction',
      params: {
        accountId: solanaAccount.id,
        scope: SolScope.Mainnet,
        transaction,
      },
    },
  });

  Logger.log('Solana second leg submitted', result);
}

async function getLatestBlockhash(snapId: SnapId): Promise<string> {
  return (await handleSnapRequest(Engine.controllerMessenger, {
    snapId,
    origin: ORIGIN_METAMASK,
    handler: HandlerType.OnProtocolRequest,
    request: {
      method: '',
      params: {
        request: {
          id: Date.now(),
          jsonrpc: '2.0',
          method: 'getLatestBlockhash',
        },
        scope: SolScope.Mainnet,
      },
    },
  })) as string;
}
