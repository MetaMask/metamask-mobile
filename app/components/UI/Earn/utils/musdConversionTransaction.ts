import { ORIGIN_METAMASK } from '@metamask/controller-utils';
import { providerErrors } from '@metamask/rpc-errors';
import {
  TransactionMeta,
  TransactionType,
} from '@metamask/transaction-controller';
import { toEvmCaipChainId } from '@metamask/multichain-network-controller';
import type { CaipAssetType } from '@metamask/utils';
import { isStrictHexString, type Hex } from '@metamask/byte-utils';

import Engine from '../../../../core/Engine';
import EngineService from '../../../../core/EngineService';
import { generateTransferData } from '../../../../util/transactions';
import { getTokenTransferData } from '../../../Views/confirmations/utils/transaction-pay';
import { parseStandardTokenTransactionData } from '../../../Views/confirmations/utils/transaction';
import { MUSD_TOKEN, MUSD_TOKEN_ADDRESS_BY_CHAIN } from '../constants/musd';
import { safeToChecksumAddress } from '../../../../util/address';
import { toAssetId } from '../../Bridge/hooks/useAssetMetadata/utils';
interface PayTokenSelection {
  /** CAIP-19 asset ID of the payment token, as keyed in `AssetsController`. */
  assetId: CaipAssetType;
  /** Hex chain ID of the payment token, where the conversion is recreated. */
  chainId: Hex;
}

interface CreateMusdConversionTransactionParams {
  /**
   * Chain ID of the selected payment token.
   *
   * For mUSD conversions we MUST keep swaps same-chain (no bridging), so this
   * chain is also used as the mUSD output chain.
   */
  chainId: Hex;
  fromAddress: Hex;
  recipientAddress: Hex;
  /**
   * ERC-20 transfer amount in hex.
   *
   * Note: Can be either prefixed (`0x...`) or unprefixed (`...`).
   * `generateTransferData` normalizes via `addHexPrefix`.
   */
  amountHex: string;
  /**
   * Optional optimization to avoid re-looking up the network client.
   */
  networkClientId?: string;
}

/**
 * Returns the mUSD token address for a given chain ID.
 * Throws if mUSD is not deployed on this chain.
 */
function getMusdTokenAddress(chainId: Hex): Hex {
  const musdTokenAddress = MUSD_TOKEN_ADDRESS_BY_CHAIN[chainId];
  if (!musdTokenAddress) {
    throw new Error(`mUSD token address not found for chain ID: ${chainId}`);
  }

  return musdTokenAddress;
}

function getHexFromEthersBigNumberLike(value: unknown): string | undefined {
  if (!value || typeof value !== 'object') {
    return undefined;
  }

  const maybeHex = (value as { _hex?: unknown })._hex;
  if (typeof maybeHex === 'string') {
    return maybeHex;
  }

  const toHexString = (value as { toHexString?: unknown }).toHexString;
  if (typeof toHexString === 'function') {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return (toHexString as any).call(value) as string;
  }

  return undefined;
}

function extractMusdConversionTransferDetails(
  transactionMeta: TransactionMeta,
): { recipientAddress: Hex; amountHex: string } {
  const tokenTransferData = getTokenTransferData(transactionMeta);

  const parsedTokenTransferData = parseStandardTokenTransactionData(
    tokenTransferData?.data,
  );

  const fromAddress = transactionMeta?.txParams?.from as Hex | undefined;

  const recipientAddress =
    (parsedTokenTransferData?.args?._to?.toString() as Hex | undefined) ??
    fromAddress;

  const amountHex =
    getHexFromEthersBigNumberLike(parsedTokenTransferData?.args?._value) ??
    '0x0';

  if (!recipientAddress) {
    throw new Error('[mUSD Conversion] Missing transaction txParams.from');
  }

  return { recipientAddress, amountHex };
}

function buildMusdConversionTx(params: {
  chainId: Hex;
  fromAddress: Hex;
  recipientAddress: Hex;
  amountHex: string;
  networkClientId: string;
}): {
  txParams: { to: Hex; from: Hex; data: Hex; value: '0x0' };
  addTxOptions: {
    /**
     * Calculate gas estimate asynchronously to reduce first paint time.
     */
    skipInitialGasEstimate: true;
    networkClientId: string;
    origin: typeof ORIGIN_METAMASK;
    type: TransactionType.musdConversion;
    isInternal: true;
  };
} {
  const { chainId, fromAddress, recipientAddress, amountHex, networkClientId } =
    params;

  // Throws if mUSD is not deployed on this chain.
  const musdTokenAddress = getMusdTokenAddress(chainId);

  const transferData = generateTransferData('transfer', {
    toAddress: recipientAddress,
    amount: amountHex,
  }) as Hex;

  return {
    txParams: {
      to: musdTokenAddress,
      from: fromAddress,
      data: transferData,
      value: '0x0',
    },
    addTxOptions: {
      skipInitialGasEstimate: true,
      networkClientId,
      origin: ORIGIN_METAMASK,
      type: TransactionType.musdConversion,
      isInternal: true,
    },
  };
}

/**
 * Ensures the mUSD token is registered in unified assets state for the given
 * chain and account.
 *
 * The Pay controller discovers required tokens by looking up `txParams.to` in
 * AssetsController. If mUSD is not registered (e.g. first-time users), the
 * Pay controller cannot identify it as a required token, which breaks the
 * fee-handling flow.
 *
 * This must be called BEFORE `createMusdConversionTransaction` so the token
 * is present when the Pay controller processes the new transaction.
 */
export async function ensureMusdTokenRegistered({
  chainId,
  accountId,
}: {
  chainId: Hex;
  accountId?: string;
}): Promise<void> {
  const musdTokenAddress = MUSD_TOKEN_ADDRESS_BY_CHAIN[chainId];
  if (!musdTokenAddress || !accountId) {
    return;
  }

  // toAssetId embeds the address verbatim, but customAssets stores the
  // normalized (checksummed) id, so checksum first or the lookup misses.
  // Guard on hex so a non-hex address can't make toChecksumAddress throw.
  const checksummedAddress = isStrictHexString(musdTokenAddress)
    ? (safeToChecksumAddress(musdTokenAddress) ?? musdTokenAddress)
    : musdTokenAddress;
  const caipChainId = toEvmCaipChainId(chainId);
  const caipAssetType = toAssetId(checksummedAddress, caipChainId);

  if (!caipAssetType) {
    return;
  }

  // Scope the check to this account's custom assets. Read controller state
  // directly (not the Redux-derived allTokens selector) so we don't get a
  // cross-account false positive or a stale read within the Redux batch window.
  const { AssetsController } = Engine.context;
  const accountCustomAssets =
    AssetsController.state.customAssets[accountId] ?? [];
  const hasMusdToken = accountCustomAssets.includes(caipAssetType);

  if (!hasMusdToken) {
    await AssetsController.addCustomAsset(accountId, caipAssetType, {
      address: checksummedAddress,
      decimals: MUSD_TOKEN.decimals,
      name: MUSD_TOKEN.name,
      symbol: MUSD_TOKEN.symbol,
      chainId,
    });
  }
}

/* ============================================================
 * Controller integration (side-effects live here)
 * ============================================================
 */

export async function createMusdConversionTransaction({
  chainId,
  fromAddress,
  recipientAddress,
  amountHex,
  networkClientId,
}: CreateMusdConversionTransactionParams): Promise<{
  transactionId: string;
  networkClientId: string;
}> {
  const { NetworkController, TransactionController } = Engine.context;

  const resolvedNetworkClientId =
    networkClientId ?? NetworkController.findNetworkClientIdByChainId(chainId);

  if (!resolvedNetworkClientId) {
    throw new Error(`Network client not found for chain ID: ${chainId}`);
  }

  const { txParams, addTxOptions } = buildMusdConversionTx({
    chainId,
    fromAddress,
    recipientAddress,
    amountHex,
    networkClientId: resolvedNetworkClientId,
  });

  const { transactionMeta } = await TransactionController.addTransaction(
    txParams,
    addTxOptions,
  );

  return {
    transactionId: transactionMeta.id,
    networkClientId: resolvedNetworkClientId,
  };
}

/* ============================================================
 * Orchestrator (side-effects + ordering)
 * ============================================================
 */

/**
 * Replaces an mUSD conversion transaction when the user selects a payment token
 * on a different chain. This ensures same-chain conversions (no bridging).
 *
 * @param transactionMeta - The current transaction to replace
 * @param newPayToken - The selected payment token (on a different chain)
 * @returns The new transaction ID, or undefined if replacement failed
 */
export async function replaceMusdConversionTransactionForPayToken(
  transactionMeta: TransactionMeta,
  newPayToken: PayTokenSelection,
): Promise<string | undefined> {
  if (!transactionMeta?.id || !transactionMeta?.txParams?.from) {
    throw new Error(
      '[mUSD Conversion] Missing transaction metadata for replacement',
    );
  }

  const { recipientAddress, amountHex } =
    extractMusdConversionTransferDetails(transactionMeta);

  try {
    const { transactionId: newTransactionId, networkClientId } =
      await createMusdConversionTransaction({
        chainId: newPayToken.chainId,
        fromAddress: transactionMeta.txParams.from as Hex,
        recipientAddress,
        amountHex,
      });

    const { GasFeeController, TransactionPayController, ApprovalController } =
      Engine.context;

    GasFeeController.fetchGasFeeEstimates({ networkClientId }).catch(
      () => undefined,
    );

    TransactionPayController.updatePaymentToken({
      transactionId: newTransactionId,
      assetId: newPayToken.assetId,
    });

    EngineService.flushState();

    // This is an automatic rejection (not user-initiated)
    try {
      ApprovalController.rejectRequest(
        transactionMeta.id,
        providerErrors.userRejectedRequest({
          message:
            'Automatically rejected previous transaction due to same-chain enforcement for mUSD conversions',
          data: {
            cause: 'musdConversionSameChainEnforcement',
            previousTransactionId: transactionMeta.id,
            previousPayTokenChainId: transactionMeta.txParams.chainId,
            newTransactionId,
            newPayTokenChainId: newPayToken.chainId,
          },
        }),
      );
    } catch (rejectError) {
      // This can throw if the approval doesn't exist or has already been resolved.
      console.warn(
        '[mUSD Conversion] Failed to reject previous transaction approval during replacement',
        rejectError,
      );
    }

    return newTransactionId;
  } catch (error) {
    console.error(
      '[mUSD Conversion] Failed to replace transaction on chain change',
      error,
    );
    return undefined;
  }
}
