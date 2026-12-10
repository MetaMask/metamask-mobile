import { ORIGIN_METAMASK } from '@metamask/controller-utils';
import { InternalAccount } from '@metamask/keyring-internal-api';
import { SnapId } from '@metamask/snaps-sdk';
import { HandlerType } from '@metamask/snaps-utils';
import { SolScope } from '@metamask/keyring-api';
import { CaipAssetType, Hex, Json } from '@metamask/utils';
import {
  TransactionMeta,
  TransactionStatus,
} from '@metamask/transaction-controller';
import { BigNumber } from 'bignumber.js';

import Engine from '../../../../../../core/Engine';
import { NON_EVM_TARGET_TRANSACTION_TYPE } from '../../../constants/confirmations';
import Logger from '../../../../../../util/Logger';
import { addTransaction } from '../../../../../../util/transaction-controller';
import { handleSnapRequest } from '../../../../../../core/Snaps/utils';
import { buildSolanaTokenSelfTransfer } from './solana-token-transfer';

const SOLANA_USDC_MINT = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
const SOLANA_USDC_DECIMALS = 6;

// Arbitrum USDC stands in for Solana USDC on the placeholder transaction chain.
const ARBITRUM_USDC_ADDRESS = '0xaf88d065e77c8cC2239327C5EDb3A432268e5831';

const SOLANA_USDC_ASSET_ID =
  `${SolScope.Mainnet}/token:${SOLANA_USDC_MINT}` as CaipAssetType;

const PAY_SERVER_FLAG = 'confirmations_pay_server';

const FINAL_STATUSES = [
  TransactionStatus.confirmed,
  TransactionStatus.dropped,
  TransactionStatus.failed,
  TransactionStatus.rejected,
];

/**
 * Create a placeholder transaction that MetaMask Pay funds by delivering
 * Solana USDC to the Solana account, then purchase once confirmed.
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
          address: ARBITRUM_USDC_ADDRESS,
          amount: '0x0',
          assetId: SOLANA_USDC_ASSET_ID,
          standard: 'erc20',
        },
      ],
      skipInitialGasEstimate: true,
      type: NON_EVM_TARGET_TRANSACTION_TYPE,
    },
  );

  purchaseOnConfirmation(transactionMeta.id, solanaAccount);

  return { transactionId: transactionMeta.id };
}

/**
 * Enable the MetaMask Pay server strategy using a local feature flag override,
 * optionally pointing at another intents API.
 *
 * The server strategy is always used for a non-EVM required asset, so no
 * routing or transaction type allowlist override is needed.
 *
 * @param serverBaseUrl - Optional intents API base URL, such as a local server.
 */
export function enableNonEvmTargetServerStrategy(serverBaseUrl?: string) {
  overrideFlag(PAY_SERVER_FLAG, (flags) => ({
    ...flags,
    ...(serverBaseUrl ? { baseUrl: serverBaseUrl } : {}),
    enabled: true,
  }));
}

function overrideFlag<Flag extends Record<string, unknown>>(
  name: string,
  update: (flag: Flag) => Flag,
) {
  const { RemoteFeatureFlagController } = Engine.context;
  const flag = (RemoteFeatureFlagController.state.remoteFeatureFlags[name] ??
    {}) as Flag;

  RemoteFeatureFlagController.setFlagOverride(name, update(flag) as Json);
}

function purchaseOnConfirmation(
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
      !FINAL_STATUSES.includes(transactionMeta.status)
    ) {
      return;
    }

    Engine.controllerMessenger.unsubscribe(
      'TransactionController:transactionStatusUpdated',
      handler,
    );

    const amount = transactionMeta.requiredAssets?.[0]?.amount;

    if (transactionMeta.status === TransactionStatus.confirmed && amount) {
      purchaseNonEvmTarget(solanaAccount, amount).catch((error) =>
        Logger.error(error as Error, 'Non-EVM target purchase failed'),
      );
    }
  };

  Engine.controllerMessenger.subscribe(
    'TransactionController:transactionStatusUpdated',
    handler,
  );
}

/**
 * Stand-in for a purchase with the funded asset: a transfer of the funded USDC,
 * signed and sent by the Solana snap without a second confirmation, since the
 * user already approved it in the deposit confirmation.
 *
 * @param solanaAccount - Solana account that received the USDC.
 * @param amount - Raw USDC amount the user entered, as hex.
 */
async function purchaseNonEvmTarget(
  solanaAccount: InternalAccount,
  amount: Hex,
) {
  const transaction = await buildSolanaTokenSelfTransfer({
    amount: new BigNumber(amount).toNumber(),
    decimals: SOLANA_USDC_DECIMALS,
    mint: SOLANA_USDC_MINT,
    owner: solanaAccount.address,
  });

  const result = await handleSnapRequest(Engine.controllerMessenger, {
    snapId: solanaAccount.metadata?.snap?.id as SnapId,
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

  Logger.log('Non-EVM target purchase submitted', result);
}
