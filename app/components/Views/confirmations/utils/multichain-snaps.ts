import { HandlerType } from '@metamask/snaps-utils';
import { InternalAccount } from '@metamask/keyring-internal-api';
import { SnapId, CaipAssetType } from '@metamask/snaps-sdk';
import { KnownCaipNamespace, parseCaipAssetType } from '@metamask/utils';
import { sha256 } from '@noble/hashes/sha2';
import { base58 } from 'ethers/lib/utils';

import Engine from '../../../../core/Engine';
import { handleSnapRequest } from '../../../../core/Snaps/utils';
import { getRandomBytes } from '../../../../core/Encryptor/bytes';

const controllerMessenger = Engine.controllerMessenger;

/**
 * Byte layout of a Tron address: a `0x41` network prefix, the 20 address
 * bytes, and a 4 byte double-SHA256 checksum.
 */
const TRON_ADDRESS_PREFIX = 0x41;
const TRON_ADDRESS_BYTES_LENGTH = 20;
const TRON_ADDRESS_CHECKSUM_LENGTH = 4;
const TRON_PAYLOAD_LENGTH = 1 + TRON_ADDRESS_BYTES_LENGTH;
const TRON_ADDRESS_LENGTH = TRON_PAYLOAD_LENGTH + TRON_ADDRESS_CHECKSUM_LENGTH;

let tronFallbackToAddress: string | undefined;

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

/**
 * Builds a Tron address from 20 bytes of random entropy, encoded the same way
 * as a real account: `base58(0x41 || address || sha256(sha256(0x41 ||
 * address))[0..4])`. The result passes every format check the Snap performs,
 * but no key controls it, so it is expected to stay inactive.
 *
 * @returns A well-formed Tron address.
 */
function generateTronAddress(): string {
  const payload = new Uint8Array(TRON_PAYLOAD_LENGTH);
  payload[0] = TRON_ADDRESS_PREFIX;
  payload.set(getRandomBytes(TRON_ADDRESS_BYTES_LENGTH), 1);

  const address = new Uint8Array(TRON_ADDRESS_LENGTH);
  address.set(payload, 0);
  address.set(
    sha256(sha256(payload)).slice(0, TRON_ADDRESS_CHECKSUM_LENGTH),
    TRON_PAYLOAD_LENGTH,
  );

  return base58.encode(address);
}

/**
 * Returns the destination address used when a Tron `onAmountInput` call has
 * no recipient yet, i.e. on the amount step of a send.
 *
 * The Snap needs a destination to quote energy and bandwidth, and it cannot
 * use the sender's own address because Tron rejects self-transfers. Until the
 * Snap handles a missing destination on its own, this stands in for it: the
 * address is generated from random entropy so it is always well-formed and
 * never an account the user can send to.
 *
 * @returns A well-formed Tron address that is not expected to be activated.
 */
function getTronFallbackToAddress(): string {
  tronFallbackToAddress ??= generateTronAddress();
  return tronFallbackToAddress;
}

function isTronAssetId(assetId: CaipAssetType): boolean {
  try {
    return (
      parseCaipAssetType(assetId).chain.namespace === KnownCaipNamespace.Tron
    );
  } catch {
    return false;
  }
}

export async function sendMultichainTransactionForReview(
  fromAccount: InternalAccount,
  params: {
    fromAccountId: string;
    toAddress: string;
    assetId: CaipAssetType;
    amount: string;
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
      params:
        !params.toAddress && isTronAssetId(params.assetId)
          ? { ...params, toAddress: getTronFallbackToAddress() }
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
