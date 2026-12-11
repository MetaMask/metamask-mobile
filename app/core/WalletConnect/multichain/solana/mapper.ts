import { providerErrors, rpcErrors } from '@metamask/rpc-errors';
import {
  isObject,
  parseCaipAccountId,
  type CaipAccountId,
  type CaipChainId,
} from '@metamask/utils';
import { isAddress as isSolanaAddress } from '@solana/addresses';
import { base58 } from 'ethers/lib/utils';
import type { RpcRequest } from '../types';
import type {
  SolanaCommitment,
  SolanaSignAndSendTransactionOptions,
  SolanaSignTransactionOptions,
  SolanaSnapSpec,
  SolanaWalletConnectSpec,
} from './types';

export interface DecodedSolanaTransactionSigner {
  address: string;
  signature: Uint8Array;
  hasSignature: boolean;
}

const SOLANA_SIGNATURE_LENGTH = 64;
const SOLANA_PUBKEY_LENGTH = 32;
const SOLANA_MESSAGE_HEADER_LENGTH = 3;
const SOLANA_COMMITMENTS = new Set<SolanaCommitment>([
  'processed',
  'confirmed',
  'finalized',
]);
const CANONICAL_BASE64_REGEX =
  /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/u;

function readCompactU16(
  bytes: Uint8Array,
  offset: number,
): { value: number; nextOffset: number } {
  if (offset >= bytes.length) {
    throw new Error(
      'Unexpected end of Solana transaction while reading length',
    );
  }
  const b0 = bytes[offset];
  if ((b0 & 0x80) === 0) {
    return { value: b0, nextOffset: offset + 1 };
  }

  if (offset + 1 >= bytes.length) {
    throw new Error('Truncated Solana compact-u16 length');
  }
  const b1 = bytes[offset + 1];
  if ((b1 & 0x80) === 0) {
    if (b1 === 0) {
      throw new Error('Non-canonical Solana compact-u16 length');
    }
    return {
      value: ((b1 & 0x7f) << 7) | (b0 & 0x7f),
      nextOffset: offset + 2,
    };
  }

  if (offset + 2 >= bytes.length) {
    throw new Error('Truncated Solana compact-u16 length');
  }
  const b2 = bytes[offset + 2];
  if ((b2 & 0xfc) !== 0 || b2 === 0) {
    throw new Error('Invalid Solana compact-u16 length');
  }
  return {
    value: (b2 << 14) | ((b1 & 0x7f) << 7) | (b0 & 0x7f),
    nextOffset: offset + 3,
  };
}

/**
 * Decode required signer public keys and their signature slots from a base64
 * serialized Solana transaction (legacy and v0 versioned formats).
 */
export function decodeSolanaTransactionSigners(
  transactionBase64: string,
): DecodedSolanaTransactionSigner[] {
  if (
    typeof transactionBase64 !== 'string' ||
    transactionBase64.length === 0 ||
    !CANONICAL_BASE64_REGEX.test(transactionBase64)
  ) {
    throw new Error('Invalid base64 Solana transaction');
  }

  const bytes = Uint8Array.from(Buffer.from(transactionBase64, 'base64'));
  const { value: numSignatures, nextOffset: sigStart } = readCompactU16(
    bytes,
    0,
  );

  if (numSignatures < 1) {
    throw new Error('Solana transaction must require at least one signature');
  }

  const msgOffset = sigStart + numSignatures * SOLANA_SIGNATURE_LENGTH;
  if (msgOffset >= bytes.length) {
    throw new Error('Truncated Solana transaction payload');
  }

  const firstMsgByte = bytes[msgOffset];
  let headerOffset: number;
  if ((firstMsgByte & 0x80) !== 0) {
    const version = firstMsgByte & 0x7f;
    if (version !== 0) {
      throw new Error(`Unsupported Solana transaction version: ${version}`);
    }
    headerOffset = msgOffset + 1;
  } else {
    headerOffset = msgOffset;
  }

  if (headerOffset + SOLANA_MESSAGE_HEADER_LENGTH >= bytes.length) {
    throw new Error('Truncated Solana transaction message header');
  }

  const numRequiredSignatures = bytes[headerOffset];
  const numReadonlySignedAccounts = bytes[headerOffset + 1];

  if (
    numRequiredSignatures < 1 ||
    numRequiredSignatures !== numSignatures ||
    numReadonlySignedAccounts > numRequiredSignatures
  ) {
    throw new Error('Invalid Solana transaction signature header counts');
  }

  const { value: numStaticAccounts, nextOffset: accountsOffset } =
    readCompactU16(bytes, headerOffset + SOLANA_MESSAGE_HEADER_LENGTH);

  if (numStaticAccounts < numRequiredSignatures) {
    throw new Error(
      'Solana transaction has fewer static accounts than required signatures',
    );
  }

  const accountsEnd = accountsOffset + numStaticAccounts * SOLANA_PUBKEY_LENGTH;
  if (accountsEnd > bytes.length) {
    throw new Error('Truncated Solana transaction account keys');
  }

  const signers: DecodedSolanaTransactionSigner[] = [];
  for (let i = 0; i < numRequiredSignatures; i += 1) {
    const keyStart = accountsOffset + i * SOLANA_PUBKEY_LENGTH;
    const keyEnd = keyStart + SOLANA_PUBKEY_LENGTH;
    const sigOffset = sigStart + i * SOLANA_SIGNATURE_LENGTH;
    const signature = bytes.subarray(
      sigOffset,
      sigOffset + SOLANA_SIGNATURE_LENGTH,
    );
    const hasSignature = signature.some((byte) => byte !== 0);

    signers.push({
      address: base58.encode(bytes.subarray(keyStart, keyEnd)),
      signature,
      hasSignature,
    });
  }

  return signers;
}

function getConnectedAddressesForScope({
  connectedAddresses,
  scope,
}: {
  connectedAddresses: CaipAccountId[];
  scope: CaipChainId;
}): string[] {
  const addresses: string[] = [];
  for (const accountId of connectedAddresses) {
    try {
      const { chainId, address } = parseCaipAccountId(accountId);
      if (chainId === scope && address.length > 0) {
        addresses.push(address);
      }
    } catch {
      // Ignore malformed CAIP-10 account identifiers.
    }
  }
  return addresses;
}

/**
 * Resolve and authorize the signing Solana address for a transaction request.
 *
 * Requires at least one decoded required signer from the serialized
 * transaction to be connected for `scope` (never falls back to
 * `connectedAddresses[0]`). When `params.pubkey` is supplied, validates it is
 * both connected for `scope` and a required signer of the transaction.
 */
export function resolveSolanaTransactionSigner(args: {
  params: { transaction: string; pubkey?: unknown };
  connectedAddresses: CaipAccountId[];
  scope: CaipChainId;
}): string {
  return resolveSolanaTransactionSignerContext(args).signerAddress;
}

function resolveSolanaTransactionSignerContext({
  params,
  connectedAddresses,
  scope,
}: {
  params: { transaction: string; pubkey?: unknown };
  connectedAddresses: CaipAccountId[];
  scope: CaipChainId;
}): {
  signerAddress: string;
  signers: DecodedSolanaTransactionSigner[];
  connectedSet: Set<string>;
} {
  const connectedForScope = getConnectedAddressesForScope({
    connectedAddresses,
    scope,
  });
  if (connectedForScope.length === 0) {
    throw providerErrors.unauthorized({
      message: 'No connected Solana accounts for the requested scope',
    });
  }
  const connectedSet = new Set(connectedForScope);

  let signers: DecodedSolanaTransactionSigner[];
  try {
    signers = decodeSolanaTransactionSigners(params.transaction);
  } catch (error) {
    throw rpcErrors.invalidParams({
      message:
        error instanceof Error ? error.message : 'Invalid Solana transaction',
    });
  }

  if ('pubkey' in params && params.pubkey !== undefined) {
    if (typeof params.pubkey !== 'string' || !isSolanaAddress(params.pubkey)) {
      throw rpcErrors.invalidParams({
        message: 'Invalid Solana signer pubkey parameter',
      });
    }
    if (!connectedSet.has(params.pubkey)) {
      throw providerErrors.unauthorized({
        message:
          'Requested Solana signer pubkey is not connected for this scope',
      });
    }
    if (!signers.some((signer) => signer.address === params.pubkey)) {
      throw rpcErrors.invalidParams({
        message:
          'Requested Solana signer pubkey is not a required signer of the transaction',
      });
    }
    return { signerAddress: params.pubkey, signers, connectedSet };
  }

  const matchingSigners = signers.filter((signer) =>
    connectedSet.has(signer.address),
  );
  if (matchingSigners.length === 0) {
    throw providerErrors.unauthorized({
      message:
        'Solana transaction does not require a signature from any connected account',
    });
  }

  const matchingByAddress = new Map(
    matchingSigners.map((signer) => [signer.address, signer]),
  );

  // Prefer connected priority order, selecting an unsigned connected signer first.
  const unsignedPreferred = connectedForScope.find((address) => {
    const entry = matchingByAddress.get(address);
    return entry !== undefined && !entry.hasSignature;
  });
  if (unsignedPreferred) {
    return { signerAddress: unsignedPreferred, signers, connectedSet };
  }

  const firstConnectedSigner = connectedForScope.find((address) =>
    matchingByAddress.has(address),
  );
  if (firstConnectedSigner) {
    return { signerAddress: firstConnectedSigner, signers, connectedSet };
  }

  /* istanbul ignore next -- unreachable given matchingSigners.length > 0 */
  return { signerAddress: matchingSigners[0].address, signers, connectedSet };
}

/**
 * The Solana Snap signs with a single account per request and requires all
 * transaction signatures to be present before broadcasting, so a sign-and-send
 * cannot complete when any other required signer (connected or not) is still
 * unsigned.
 */
function assertNoOtherUnsignedRequiredSigner({
  signerAddress,
  signers,
  connectedSet,
}: {
  signerAddress: string;
  signers: DecodedSolanaTransactionSigner[];
  connectedSet: Set<string>;
}): void {
  const otherUnsignedSigners = signers.filter(
    (signer) => signer.address !== signerAddress && !signer.hasSignature,
  );
  if (otherUnsignedSigners.length === 0) {
    return;
  }

  if (otherUnsignedSigners.some((signer) => connectedSet.has(signer.address))) {
    throw rpcErrors.invalidParams({
      message:
        'Solana transaction requires signatures from more than one of your connected accounts and cannot be signed and sent in one request',
    });
  }

  throw rpcErrors.invalidParams({
    message:
      'Solana transaction is missing required signatures from accounts not connected for this scope and cannot be signed and sent in one request',
  });
}

function isSolanaCommitment(value: unknown): value is SolanaCommitment {
  return (
    typeof value === 'string' &&
    SOLANA_COMMITMENTS.has(value as SolanaCommitment)
  );
}

function pickSignTransactionOptions(
  rawOptions: unknown,
): SolanaSignTransactionOptions | undefined {
  if (!isObject(rawOptions)) {
    return undefined;
  }
  const picked: SolanaSignTransactionOptions = {};
  if (isSolanaCommitment(rawOptions.preflightCommitment)) {
    picked.preflightCommitment = rawOptions.preflightCommitment;
  }
  if (
    typeof rawOptions.minContextSlot === 'number' &&
    Number.isInteger(rawOptions.minContextSlot) &&
    rawOptions.minContextSlot >= 0
  ) {
    picked.minContextSlot = rawOptions.minContextSlot;
  }
  return Object.keys(picked).length > 0 ? picked : undefined;
}

function pickSignAndSendTransactionOptions(
  rawOptions: unknown,
): SolanaSignAndSendTransactionOptions | undefined {
  if (!isObject(rawOptions)) {
    return undefined;
  }
  const picked: SolanaSignAndSendTransactionOptions = {
    ...(pickSignTransactionOptions(rawOptions) ?? {}),
  };
  if (isSolanaCommitment(rawOptions.commitment)) {
    picked.commitment = rawOptions.commitment;
  }
  if (typeof rawOptions.skipPreflight === 'boolean') {
    picked.skipPreflight = rawOptions.skipPreflight;
  }
  if (
    typeof rawOptions.maxRetries === 'number' &&
    Number.isInteger(rawOptions.maxRetries) &&
    rawOptions.maxRetries >= 0
  ) {
    picked.maxRetries = rawOptions.maxRetries;
  }
  return Object.keys(picked).length > 0 ? picked : undefined;
}

/**
 * Convert WalletConnect `solana_signMessage` params (base58 message + pubkey)
 * into the Solana Snap `signMessage` request (base64 message + account).
 */
export function mapSignMessageRequest({
  connectedAddresses,
  scope,
  params,
}: {
  connectedAddresses: CaipAccountId[];
  scope: CaipChainId;
  params: SolanaWalletConnectSpec['solana_signMessage']['params'];
}): {
  request: RpcRequest<SolanaSnapSpec, 'signMessage'>;
  signerAddress: string;
} {
  if (!isObject(params)) {
    throw rpcErrors.invalidParams({
      message: 'Invalid solana_signMessage parameters',
    });
  }

  const { pubkey, message } = params;
  if (typeof pubkey !== 'string' || !isSolanaAddress(pubkey)) {
    throw rpcErrors.invalidParams({
      message: 'Invalid Solana pubkey for solana_signMessage',
    });
  }

  const connectedForScope = getConnectedAddressesForScope({
    connectedAddresses,
    scope,
  });
  if (!connectedForScope.includes(pubkey)) {
    throw providerErrors.unauthorized({
      message: 'Requested Solana pubkey is not connected for this scope',
    });
  }

  if (typeof message !== 'string' || message.length === 0) {
    throw rpcErrors.invalidParams({
      message: 'Invalid Solana message for solana_signMessage',
    });
  }

  let decodedBytes: Uint8Array;
  try {
    decodedBytes = base58.decode(message);
  } catch {
    throw rpcErrors.invalidParams({
      message: 'Solana signMessage message must be valid base58',
    });
  }

  if (decodedBytes.length === 0) {
    throw rpcErrors.invalidParams({
      message: 'Solana signMessage message cannot be empty',
    });
  }

  return {
    signerAddress: pubkey,
    request: {
      method: 'signMessage',
      params: {
        account: { address: pubkey },
        message: Buffer.from(decodedBytes).toString('base64'),
      },
    },
  };
}

/**
 * Forward the Solana Snap `signMessage` signature in the WalletConnect shape.
 */
export function mapSignMessageResponse(
  result: SolanaSnapSpec['signMessage']['response'],
): SolanaWalletConnectSpec['solana_signMessage']['response'] {
  if (
    !isObject(result) ||
    typeof result.signature !== 'string' ||
    result.signature.length === 0
  ) {
    throw new Error('Invalid signMessage response from Solana Snap');
  }
  return {
    signature: result.signature,
  };
}

/**
 * Convert WalletConnect `solana_signTransaction` params into the Solana Snap
 * `signTransaction` request after validating required transaction signers
 * against connected accounts for `scope`.
 */
export function mapSignTransactionRequest({
  connectedAddresses,
  scope,
  params,
}: {
  connectedAddresses: CaipAccountId[];
  scope: CaipChainId;
  params: SolanaWalletConnectSpec['solana_signTransaction']['params'];
}): {
  request: RpcRequest<SolanaSnapSpec, 'signTransaction'>;
  signerAddress: string;
} {
  if (!isObject(params) || typeof params.transaction !== 'string') {
    throw rpcErrors.invalidParams({
      message: 'Invalid solana_signTransaction parameters',
    });
  }

  const signerAddress = resolveSolanaTransactionSigner({
    params,
    connectedAddresses,
    scope,
  });
  const options = pickSignTransactionOptions(params.options);

  return {
    signerAddress,
    request: {
      method: 'signTransaction',
      params: {
        account: { address: signerAddress },
        transaction: params.transaction,
        scope,
        ...(options ? { options } : {}),
      },
    },
  };
}

/**
 * Convert the Solana Snap `{ signedTransaction }` response into the shape
 * expected by `@walletconnect/solana-adapter`: `{ signature, transaction }`,
 * extracting the base58 signature for the authorizing signer specifically.
 */
export function mapSignTransactionResponse({
  result,
  signerAddress,
}: {
  result: SolanaSnapSpec['signTransaction']['response'];
  signerAddress: string;
}): SolanaWalletConnectSpec['solana_signTransaction']['response'] {
  if (
    !isObject(result) ||
    typeof result.signedTransaction !== 'string' ||
    result.signedTransaction.length === 0
  ) {
    throw new Error('Invalid signTransaction response from Solana Snap');
  }

  const signers = decodeSolanaTransactionSigners(result.signedTransaction);
  const signerEntry = signers.find(
    (signer) => signer.address === signerAddress,
  );
  if (!signerEntry || !signerEntry.hasSignature) {
    throw new Error(
      'Signed Solana transaction does not contain a signature from the requested signer',
    );
  }

  return {
    signature: base58.encode(signerEntry.signature),
    transaction: result.signedTransaction,
  };
}

/**
 * Convert WalletConnect `solana_signAndSendTransaction` params into the Solana
 * Snap `signAndSendTransaction` request after validating required transaction
 * signers against connected accounts for `scope`, rejecting transactions that
 * still need signatures from any other required signer (connected or not).
 */
export function mapSignAndSendTransactionRequest({
  connectedAddresses,
  scope,
  params,
}: {
  connectedAddresses: CaipAccountId[];
  scope: CaipChainId;
  params: SolanaWalletConnectSpec['solana_signAndSendTransaction']['params'];
}): {
  request: RpcRequest<SolanaSnapSpec, 'signAndSendTransaction'>;
  signerAddress: string;
} {
  if (!isObject(params) || typeof params.transaction !== 'string') {
    throw rpcErrors.invalidParams({
      message: 'Invalid solana_signAndSendTransaction parameters',
    });
  }

  const signerContext = resolveSolanaTransactionSignerContext({
    params,
    connectedAddresses,
    scope,
  });
  assertNoOtherUnsignedRequiredSigner(signerContext);
  const { signerAddress } = signerContext;
  const options = pickSignAndSendTransactionOptions(
    params.options ?? params.sendOptions,
  );

  return {
    signerAddress,
    request: {
      method: 'signAndSendTransaction',
      params: {
        account: { address: signerAddress },
        transaction: params.transaction,
        scope,
        ...(options ? { options } : {}),
      },
    },
  };
}

/**
 * Forward the Solana Snap `signAndSendTransaction` signature in the
 * WalletConnect shape.
 */
export function mapSignAndSendTransactionResponse(
  result: SolanaSnapSpec['signAndSendTransaction']['response'],
): SolanaWalletConnectSpec['solana_signAndSendTransaction']['response'] {
  if (
    !isObject(result) ||
    typeof result.signature !== 'string' ||
    result.signature.length === 0
  ) {
    throw new Error('Invalid signAndSendTransaction response from Solana Snap');
  }
  return {
    signature: result.signature,
  };
}
