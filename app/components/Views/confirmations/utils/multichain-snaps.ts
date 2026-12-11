import { HandlerType } from '@metamask/snaps-utils';
import { InternalAccount } from '@metamask/keyring-internal-api';
import { SnapId, CaipAssetType } from '@metamask/snaps-sdk';
import { KnownCaipNamespace } from '@metamask/utils';

import Engine from '../../../../core/Engine';
import { handleSnapRequest } from '../../../../core/Snaps/utils';

const controllerMessenger = Engine.controllerMessenger;

/**
 * Destination sent to the Tron Snap when a transfer has no recipient yet.
 *
 * Generated from 20 bytes of random entropy, in the same layout as a real Tron
 * account (`base58(0x41 || address || sha256(sha256(0x41 || address))[0..4])`).
 * No key is known for it, and it had no account and no transactions when it
 * was checked on mainnet, so it stays inactive. It is only a quote vehicle:
 * the Snap needs a destination to estimate energy and bandwidth, and it cannot
 * use the sender for that because Tron rejects self-transfers.
 *
 * TODO: drop this once the Snap can quote without a destination. If this
 * address is ever activated, first-time-recipient fees are under-quoted.
 */
export const TRON_FALLBACK_TO_ADDRESS = 'TRyXGPbtYou2SjEki7Bk9NYF8BFRrFv7mu';

function isTronAssetId(assetId?: CaipAssetType): boolean {
  return assetId?.startsWith(`${KnownCaipNamespace.Tron}:`) ?? false;
}

/**
 * Result returned by a wallet Snap's `onAmountInput` client request.
 */
export interface SnapAmountValidationResult {
  valid: boolean;
  errors?: { code: string }[];
}

/**
 * Result returned by a wallet Snap's `getMaxSendableAmount` client request.
 */
export interface SnapMaxSendableAmountResult {
  amount: string;
}

export async function sendMultichainTransactionForReview(
  fromAccount: InternalAccount,
  params: {
    fromAccountId: string;
    toAddress: string;
    assetId: CaipAssetType;
    amount: string;
    memo?: string;
  },
) {
  return await handleSnapRequest(controllerMessenger, {
    snapId: fromAccount.metadata?.snap?.id as SnapId,
    origin: 'metamask',
    handler: HandlerType.OnClientRequest,
    request: {
      method: 'confirmSend',
      params,
    },
  });
}

export async function validateAmountMultichain(
  fromAccount: InternalAccount,
  params: {
    value: string;
    accountId: string;
    assetId: CaipAssetType;
    toAddress?: string;
  },
) {
  return await handleSnapRequest(controllerMessenger, {
    snapId: fromAccount.metadata?.snap?.id as SnapId,
    origin: 'metamask',
    handler: HandlerType.OnClientRequest,
    request: {
      method: 'onAmountInput',
      params: isTronAssetId(params.assetId)
        ? { ...params, toAddress: params.toAddress ?? TRON_FALLBACK_TO_ADDRESS }
        : params,
    },
  });
}

export async function getMaxSendableAmountMultichain(
  fromAccount: InternalAccount,
  params: {
    accountId: string;
    assetId: CaipAssetType;
    toAddress?: string;
  },
): Promise<SnapMaxSendableAmountResult | undefined> {
  return (await handleSnapRequest(controllerMessenger, {
    snapId: fromAccount.metadata?.snap?.id as SnapId,
    origin: 'metamask',
    handler: HandlerType.OnClientRequest,
    request: {
      method: 'getMaxSendableAmount',
      params,
    },
  })) as SnapMaxSendableAmountResult | undefined;
}
