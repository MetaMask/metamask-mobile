import { SignTypedDataVersion } from '@metamask/keyring-controller';
import { query } from '@metamask/controller-utils';
import EthQuery from '@metamask/eth-query';
import { Hex, numberToHex } from '@metamask/utils';
import { ethers } from 'ethers';
import {
  getAddress,
  getCreate2Address,
  hexConcat,
  hexZeroPad,
  keccak256,
} from 'ethers/lib/utils';
import Engine from '../../../../../core/Engine';
import { isSmartContractAddress } from '../../../../../util/transactions';
import { POLYGON_MAINNET_CHAIN_ID } from './constants';
import {
  POLYMARKET_POSITIONS_PROTOCOL,
  type BasePolymarketPositionsProtocolDefinition,
  type PolymarketProtocolDefinition,
} from './protocol/definitions';
import type { SafeTransaction } from './safe/types';
import type { ApiKeyCreds } from './types';
import type { Signer } from '../types';
import { getL2Headers, getPolymarketEndpoints } from './utils';
import {
  fetchWithTimeout,
  PolymarketRequestTimeoutError,
  POLYMARKET_REQUEST_TIMEOUT_MS,
} from './fetchWithTimeout';

export const DEPOSIT_WALLET_FACTORY_ADDRESS =
  '0x00000000000Fb5C9ADea0298D729A0CB3823Cc07';
export const DEPOSIT_WALLET_IMPLEMENTATION_ADDRESS =
  '0x58CA52ebe0DadfdF531Cde7062e76746de4Db1eB';
const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000';
const DEPOSIT_WALLET_FACTORY_BEACON_SELECTOR = '0x49493a4d';

const DEPOSIT_WALLET_DOMAIN_NAME = 'DepositWallet';
const DEPOSIT_WALLET_DOMAIN_VERSION = '1';
// Polymarket's relayer rejects batches whose deadline is less than ~240s
// ahead of its own clock ("deadline too soon"). 600s matches Polymarket's
// SDKs and leaves room for device clocks that run behind.
const DEPOSIT_WALLET_BATCH_DEADLINE_SECONDS = 600;

const RELAYER_SUCCESS_STATES = new Set(['STATE_CONFIRMED']);
const RELAYER_FAILURE_STATES = new Set(['STATE_FAILED', 'STATE_INVALID']);
const CONTRACT_REVERT_ERROR_CODE = 3;
const CONTRACT_REVERT_ERROR_PATTERNS = [
  'execution reverted',
  'contract function reverted',
  'function selector was not recognized',
  'missing revert data',
  'call revert exception',
  'reverted',
];

/**
 * Byte constants from Solady LibClone.initCodeHashERC1967 used by the
 * Polymarket DepositWalletFactory.
 */
const ERC1967_CONST1 =
  '0xcc3735a920a3ca505d382bbc545af43d6000803e6038573d6000fd5b3d6000f3';
const ERC1967_CONST2 =
  '0x5155f3363d3d373d3d363d7f360894a13ba1a3210667c828492db98dca3e2076';
const ERC1967_PREFIX = 0x61003d3d8160233d3973n;
const ERC1967_BEACON_CONST1 =
  '0x60195155f3363d3d373d3d363d602036600436635c60da';
const ERC1967_BEACON_CONST2 =
  '0x1b60e01b36527fa3f0ad74e5423aebfd80d3ef4346578335a9a72aeaee59ff6c';
const ERC1967_BEACON_CONST3 =
  '0xb3582b35133d50545afa5036515af43d6000803e604d573d6000fd5b3d6000f3';
const ERC1967_BEACON_PREFIX = 0x6100523d8160233d3973n;

export interface DepositWalletCall {
  target: string;
  value: string;
  data: string;
}

/**
 * Calls per claim batch. Polymarket's relayer rejects a `/submit` whose
 * `depositWalletParams.calls` has more than 128 entries. Half of that is a
 * call cap, not a measured gas bound: at an estimated 150k-250k gas per redeem
 * it leaves headroom under Polygon's block gas limit, but a worst-case batch
 * through the relayer has not been measured.
 */
export const CLAIM_MAX_CALLS_PER_BATCH = 64;

/**
 * Router calls per claim batch. The relayer rejects a `/submit` with more than
 * 20 position deltas (`CLOB prepare failed: too many deltas: N > 20`). In the
 * observed errors N equals the number of Protocol V2 Router redeems in the
 * batch; CTF redeems and approvals did not count. The limit is inferred from
 * those errors and not yet confirmed by Polymarket.
 */
export const CLAIM_MAX_ROUTER_CALLS_PER_BATCH = 20;

/**
 * Splits planned claim calls into relayer batches, preserving order, so no
 * batch exceeds `CLAIM_MAX_CALLS_PER_BATCH` calls or
 * `CLAIM_MAX_ROUTER_CALLS_PER_BATCH` Router calls.
 *
 * @param calls - Planned deposit-wallet claim calls, approvals first.
 * @returns The calls grouped into batches to submit in order.
 */
export function batchDepositWalletClaimCalls(
  calls: DepositWalletCall[],
): DepositWalletCall[][] {
  const routerAddress =
    POLYMARKET_POSITIONS_PROTOCOL.contracts.router.toLowerCase();
  const batches: DepositWalletCall[][] = [];
  let batch: DepositWalletCall[] = [];
  let batchRouterCallCount = 0;

  for (const call of calls) {
    const isRouterCall = call.target.toLowerCase() === routerAddress;

    if (
      batch.length === CLAIM_MAX_CALLS_PER_BATCH ||
      (isRouterCall &&
        batchRouterCallCount === CLAIM_MAX_ROUTER_CALLS_PER_BATCH)
    ) {
      batches.push(batch);
      batch = [];
      batchRouterCallCount = 0;
    }

    batch.push(call);

    if (isRouterCall) {
      batchRouterCallCount += 1;
    }
  }

  if (batch.length > 0) {
    batches.push(batch);
  }

  return batches;
}

export interface DepositWalletRelayerResponse {
  transactionID?: string;
  transactionHash?: string;
  state?: string;
  nonce?: string;
  error?: string;
  id?: string;
  [key: string]: unknown;
}

interface DepositWalletDeploymentResponse {
  deployed?: boolean;
  error?: string;
  [key: string]: unknown;
}

export type RelayerProxyEnvelope =
  | { path: '/submit'; method: 'POST'; body: unknown }
  | { path: '/nonce'; method: 'GET'; query: Record<string, string> }
  | { path: '/transaction'; method: 'GET'; query: Record<string, string> }
  | { path: '/deployed'; method: 'GET'; query: Record<string, string> };

function toFixedSizeHex(value: bigint, sizeBytes: number): Hex {
  const hex = value.toString(16).padStart(sizeBytes * 2, '0');

  if (hex.length > sizeBytes * 2) {
    throw new Error('Value exceeds requested byte size');
  }

  return `0x${hex}` as Hex;
}

function initCodeHashERC1967({
  implementation,
  args,
}: {
  implementation: string;
  args: Hex;
}): Hex {
  const argsLength = BigInt((args.length - 2) / 2);
  const prefix = toFixedSizeHex(ERC1967_PREFIX + (argsLength << 56n), 10);

  return keccak256(
    hexConcat([
      prefix,
      getAddress(implementation),
      '0x6009',
      ERC1967_CONST2,
      ERC1967_CONST1,
      args,
    ]),
  ) as Hex;
}

function initCodeHashERC1967BeaconProxy({
  beacon,
  args,
}: {
  beacon: string;
  args: Hex;
}): Hex {
  const argsLength = BigInt((args.length - 2) / 2);
  const prefix = toFixedSizeHex(
    ERC1967_BEACON_PREFIX + (argsLength << 56n),
    10,
  );

  return keccak256(
    hexConcat([
      prefix,
      getAddress(beacon),
      ERC1967_BEACON_CONST1,
      ERC1967_BEACON_CONST2,
      ERC1967_BEACON_CONST3,
      args,
    ]),
  ) as Hex;
}

export function getDepositWalletId(ownerAddress: string): Hex {
  return hexZeroPad(getAddress(ownerAddress), 32) as Hex;
}

function getDepositWalletCreate2Inputs(ownerAddress: string): {
  factoryAddress: string;
  args: Hex;
  salt: Hex;
} {
  const factoryAddress = getAddress(DEPOSIT_WALLET_FACTORY_ADDRESS);
  const walletId = getDepositWalletId(ownerAddress);
  const args = ethers.utils.defaultAbiCoder.encode(
    ['address', 'bytes32'],
    [factoryAddress, walletId],
  ) as Hex;
  const salt = keccak256(args) as Hex;

  return { factoryAddress, args, salt };
}

export function deriveDepositWalletUupsAddress(ownerAddress: string): Hex {
  const implementationAddress = getAddress(
    DEPOSIT_WALLET_IMPLEMENTATION_ADDRESS,
  );
  const { factoryAddress, args, salt } =
    getDepositWalletCreate2Inputs(ownerAddress);
  const bytecodeHash = initCodeHashERC1967({
    implementation: implementationAddress,
    args,
  });

  return getAddress(
    getCreate2Address(factoryAddress, salt, bytecodeHash),
  ) as Hex;
}

export function deriveDepositWalletBeaconAddress({
  ownerAddress,
  beaconAddress,
}: {
  ownerAddress: string;
  beaconAddress: string;
}): Hex {
  const { factoryAddress, args, salt } =
    getDepositWalletCreate2Inputs(ownerAddress);
  const bytecodeHash = initCodeHashERC1967BeaconProxy({
    beacon: beaconAddress,
    args,
  });

  return getAddress(
    getCreate2Address(factoryAddress, salt, bytecodeHash),
  ) as Hex;
}

export function deriveDepositWalletAddress(ownerAddress: string): Hex {
  return deriveDepositWalletUupsAddress(ownerAddress);
}

function getErrorCode(error: unknown): unknown {
  return typeof error === 'object' && error !== null && 'code' in error
    ? (error as { code?: unknown }).code
    : undefined;
}

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function isContractRevertError(error: unknown): boolean {
  if (getErrorCode(error) === CONTRACT_REVERT_ERROR_CODE) {
    return true;
  }

  const message = getErrorMessage(error).toLowerCase();

  return CONTRACT_REVERT_ERROR_PATTERNS.some((pattern) =>
    message.includes(pattern),
  );
}

function decodeBeaconAddress(response: unknown): Hex | undefined {
  if (typeof response !== 'string') {
    throw new Error(
      `Polymarket deposit wallet factory BEACON returned non-string response: ${String(
        response,
      )}`,
    );
  }

  if (response === '0x') {
    return undefined;
  }

  try {
    const [beaconAddress] = ethers.utils.defaultAbiCoder.decode(
      ['address'],
      response,
    );
    const normalizedBeaconAddress = getAddress(String(beaconAddress)) as Hex;

    return normalizedBeaconAddress === ZERO_ADDRESS
      ? undefined
      : normalizedBeaconAddress;
  } catch (error) {
    throw new Error(
      `Polymarket deposit wallet factory BEACON returned malformed address data: ${response}. ${
        error instanceof Error ? error.message : 'Unknown decode error'
      }`,
    );
  }
}

function getPolygonEthQuery(): EthQuery {
  const { NetworkController } = Engine.context;
  const networkClientId = NetworkController.findNetworkClientIdByChainId(
    numberToHex(POLYGON_MAINNET_CHAIN_ID),
  );

  return new EthQuery(
    NetworkController.getNetworkClientById(networkClientId).provider,
  );
}

export async function readDepositWalletFactoryBeacon(): Promise<
  Hex | undefined
> {
  const ethQuery = getPolygonEthQuery();

  try {
    const response = await query(ethQuery, 'call', [
      {
        to: DEPOSIT_WALLET_FACTORY_ADDRESS,
        data: DEPOSIT_WALLET_FACTORY_BEACON_SELECTOR,
      },
    ]);

    return decodeBeaconAddress(response);
  } catch (error) {
    if (isContractRevertError(error)) {
      return undefined;
    }

    throw new Error(
      `Polymarket deposit wallet factory BEACON call failed: ${getErrorMessage(
        error,
      )}`,
    );
  }
}

export async function resolveDepositWalletAddress({
  ownerAddress,
  readFactoryBeacon = readDepositWalletFactoryBeacon,
  isWalletDeployed = async (walletAddress) =>
    isSmartContractAddress(
      walletAddress,
      numberToHex(POLYGON_MAINNET_CHAIN_ID),
    ),
}: {
  ownerAddress: string;
  readFactoryBeacon?: () => Promise<Hex | undefined>;
  isWalletDeployed?: (walletAddress: Hex) => Promise<boolean>;
}): Promise<Hex> {
  const uupsWalletAddress = deriveDepositWalletUupsAddress(ownerAddress);
  const beaconPromise = readFactoryBeacon();
  const deployedPromise = isWalletDeployed(uupsWalletAddress);
  // The UUPS address is derived locally, so this code check shares no data
  // with the beacon read. Settle it here so a missing beacon can return
  // without leaving a rejection unhandled.
  const deployedSettled = deployedPromise.then(
    (isDeployed): { ok: true; isDeployed: boolean } => ({
      ok: true,
      isDeployed,
    }),
    (error: unknown): { ok: false; error: unknown } => ({ ok: false, error }),
  );
  const beaconAddress = await beaconPromise;

  if (!beaconAddress) {
    return uupsWalletAddress;
  }

  const deployed = await deployedSettled;

  if (!deployed.ok) {
    throw deployed.error;
  }

  if (deployed.isDeployed) {
    return uupsWalletAddress;
  }

  return deriveDepositWalletBeaconAddress({ ownerAddress, beaconAddress });
}

export function toDepositWalletCalls(
  transactions: SafeTransaction[],
): DepositWalletCall[] {
  return transactions.map((transaction) => ({
    target: transaction.to,
    value: transaction.value,
    data: transaction.data,
  }));
}

async function postRelayerProxy<TResponse>(
  envelope: RelayerProxyEnvelope,
  { timeoutMs }: { timeoutMs?: number } = {},
): Promise<TResponse> {
  const { CLOB_RELAYER } = getPolymarketEndpoints();
  const response = await fetchWithTimeout(
    `${CLOB_RELAYER}/transaction`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(envelope),
    },
    { timeoutMs },
  );
  const responseText = await response.text();

  if (!response.ok) {
    throw new Error(
      `Polymarket relayer proxy request failed: ${response.status} ${responseText}`,
    );
  }

  if (!responseText) {
    throw new Error('Polymarket relayer proxy returned an empty response');
  }

  let data: unknown;
  try {
    data = JSON.parse(responseText);
  } catch (error) {
    throw new Error('Polymarket relayer proxy returned malformed JSON');
  }

  if (
    typeof data === 'object' &&
    data !== null &&
    'error' in data &&
    typeof (data as DepositWalletRelayerResponse).error === 'string'
  ) {
    throw new Error((data as DepositWalletRelayerResponse).error);
  }

  return data as TResponse;
}

export function getDepositWalletRelayerTransactionId(
  response: DepositWalletRelayerResponse,
): string | undefined {
  return response.transactionID ?? response.id;
}

export async function requestDepositWalletCreate({
  ownerAddress,
}: {
  ownerAddress: string;
}): Promise<DepositWalletRelayerResponse> {
  return postRelayerProxy<DepositWalletRelayerResponse>({
    path: '/submit',
    method: 'POST',
    body: {
      type: 'WALLET-CREATE',
      from: ownerAddress,
      to: DEPOSIT_WALLET_FACTORY_ADDRESS,
    },
  });
}

export async function getDepositWalletNonce({
  ownerAddress,
}: {
  ownerAddress: string;
}): Promise<string> {
  const response = await postRelayerProxy<DepositWalletRelayerResponse>({
    path: '/nonce',
    method: 'GET',
    query: {
      address: ownerAddress,
      type: 'WALLET',
    },
  });

  if (!response.nonce) {
    throw new Error('Polymarket relayer proxy nonce response missing nonce');
  }

  return response.nonce;
}

const DEPOSIT_WALLET_EIP712_TYPES = {
  EIP712Domain: [
    { name: 'name', type: 'string' },
    { name: 'version', type: 'string' },
    { name: 'chainId', type: 'uint256' },
    { name: 'verifyingContract', type: 'address' },
  ],
  Call: [
    { name: 'target', type: 'address' },
    { name: 'value', type: 'uint256' },
    { name: 'data', type: 'bytes' },
  ],
  Batch: [
    { name: 'wallet', type: 'address' },
    { name: 'nonce', type: 'uint256' },
    { name: 'deadline', type: 'uint256' },
    { name: 'calls', type: 'Call[]' },
  ],
};

async function readPolygonBlockTimestamp(): Promise<number | undefined> {
  try {
    const block = await query(getPolygonEthQuery(), 'getBlockByNumber', [
      'latest',
      false,
    ]);
    const timestamp = Number(block?.timestamp);

    return Number.isFinite(timestamp) && timestamp > 0 ? timestamp : undefined;
  } catch {
    return undefined;
  }
}

/**
 * The deadline is counted from the later of the device clock and the latest
 * Polygon block, so a device clock running behind can't push it under the
 * relayer's minimum.
 */
async function getDepositWalletBatchDeadline(): Promise<string> {
  const deviceTimestamp = Math.floor(Date.now() / 1000);
  const chainTimestamp = await readPolygonBlockTimestamp();

  return String(
    Math.max(deviceTimestamp, chainTimestamp ?? 0) +
      DEPOSIT_WALLET_BATCH_DEADLINE_SECONDS,
  );
}

export class DepositWalletBatchSubmissionDeadlineError extends Error {
  constructor() {
    super('Polymarket deposit wallet batch submission deadline reached');
  }
}

export async function executeDepositWalletBatch({
  signer,
  walletAddress,
  calls,
  submitByMs,
}: {
  signer: Signer;
  walletAddress: string;
  calls: DepositWalletCall[];
  submitByMs?: number;
}): Promise<DepositWalletRelayerResponse> {
  if (calls.length === 0) {
    throw new Error('Deposit wallet batch requires at least one call');
  }

  const [nonce, deadline] = await Promise.all([
    getDepositWalletNonce({ ownerAddress: signer.address }),
    getDepositWalletBatchDeadline(),
  ]);
  const normalizedWalletAddress = getAddress(walletAddress);

  const signature = await signer.signTypedMessage(
    {
      from: signer.address,
      data: {
        domain: {
          name: DEPOSIT_WALLET_DOMAIN_NAME,
          version: DEPOSIT_WALLET_DOMAIN_VERSION,
          chainId: POLYGON_MAINNET_CHAIN_ID,
          verifyingContract: normalizedWalletAddress,
        },
        types: DEPOSIT_WALLET_EIP712_TYPES,
        primaryType: 'Batch',
        message: {
          wallet: normalizedWalletAddress,
          nonce,
          deadline,
          calls,
        },
      },
    },
    SignTypedDataVersion.V4,
  );

  // Nonce lookup and signing can consume the time reserved for confirmation.
  if (submitByMs !== undefined && Date.now() > submitByMs) {
    throw new DepositWalletBatchSubmissionDeadlineError();
  }

  return postRelayerProxy<DepositWalletRelayerResponse>({
    path: '/submit',
    method: 'POST',
    body: {
      type: 'WALLET',
      from: signer.address,
      to: DEPOSIT_WALLET_FACTORY_ADDRESS,
      nonce,
      signature,
      depositWalletParams: {
        depositWallet: normalizedWalletAddress,
        deadline,
        calls,
      },
    },
  });
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getTransactionResponse(
  response: DepositWalletRelayerResponse | DepositWalletRelayerResponse[],
): DepositWalletRelayerResponse | undefined {
  return Array.isArray(response) ? response[0] : response;
}

export class DepositWalletTransactionWaitTimeoutError extends Error {
  constructor(transactionID: string) {
    super(
      `Timed out waiting for Polymarket deposit wallet relayer transaction ${transactionID}`,
    );
  }
}

export const DEPOSIT_WALLET_TRANSACTION_POLL_INTERVAL_MS = 1_000;

export async function waitForDepositWalletTransaction({
  transactionID,
  requireCompletion = false,
  maxPolls = 20,
  pollIntervalMs = DEPOSIT_WALLET_TRANSACTION_POLL_INTERVAL_MS,
  deadlineMs,
}: {
  transactionID: string;
  requireCompletion?: boolean;
  maxPolls?: number;
  pollIntervalMs?: number;
  deadlineMs?: number;
}): Promise<Hex> {
  const timeoutError = new DepositWalletTransactionWaitTimeoutError(
    transactionID,
  );
  const pollTransaction = async (): Promise<Hex> => {
    for (let poll = 0; poll < maxPolls; poll++) {
      const remainingMs =
        deadlineMs === undefined ? undefined : deadlineMs - Date.now();
      if (remainingMs !== undefined && remainingMs <= 0) {
        throw timeoutError;
      }
      const requestTimeoutMs =
        remainingMs === undefined
          ? undefined
          : Math.min(remainingMs, POLYMARKET_REQUEST_TIMEOUT_MS);

      let response:
        | DepositWalletRelayerResponse
        | DepositWalletRelayerResponse[];
      try {
        response = await postRelayerProxy<
          DepositWalletRelayerResponse | DepositWalletRelayerResponse[]
        >(
          {
            path: '/transaction',
            method: 'GET',
            query: { id: transactionID },
          },
          { timeoutMs: requestTimeoutMs },
        );
      } catch (error) {
        // Bound the read by the sweep deadline instead of racing a timer
        // against it: a confirmation that arrives during the last read is
        // still recorded rather than dropped.
        if (
          remainingMs !== undefined &&
          remainingMs <= POLYMARKET_REQUEST_TIMEOUT_MS &&
          error instanceof PolymarketRequestTimeoutError
        ) {
          throw timeoutError;
        }
        throw error;
      }

      const transaction = getTransactionResponse(response);
      const state = transaction?.state;
      const transactionHash = transaction?.transactionHash;

      if (state && RELAYER_FAILURE_STATES.has(state)) {
        throw new Error(
          `Polymarket deposit wallet relayer transaction ${transactionID} ${state}`,
        );
      }

      if (state && RELAYER_SUCCESS_STATES.has(state) && transactionHash) {
        return transactionHash as Hex;
      }

      if (!requireCompletion && transactionHash) {
        return transactionHash as Hex;
      }

      if (deadlineMs !== undefined && Date.now() >= deadlineMs) {
        throw timeoutError;
      }

      if (poll < maxPolls - 1) {
        await sleep(pollIntervalMs);
      }
    }
    throw timeoutError;
  };

  return pollTransaction();
}

export async function executeDepositWalletBatchAndWaitForCompletion({
  signer,
  walletAddress,
  calls,
}: {
  signer: Signer;
  walletAddress: string;
  calls: DepositWalletCall[];
}): Promise<Hex> {
  const response = await executeDepositWalletBatch({
    signer,
    walletAddress,
    calls,
  });
  const transactionID = getDepositWalletRelayerTransactionId(response);

  if (!transactionID) {
    throw new Error(
      'Polymarket deposit wallet batch response missing transactionID',
    );
  }

  return waitForDepositWalletTransaction({
    transactionID,
    requireCompletion: true,
  });
}

export async function waitForDepositWalletDeployed({
  walletAddress,
  maxPolls = 20,
  pollIntervalMs = 1000,
}: {
  walletAddress: string;
  maxPolls?: number;
  pollIntervalMs?: number;
}): Promise<void> {
  const normalizedWalletAddress = getAddress(walletAddress);

  for (let poll = 0; poll < maxPolls; poll++) {
    const response = await postRelayerProxy<DepositWalletDeploymentResponse>({
      path: '/deployed',
      method: 'GET',
      query: {
        address: normalizedWalletAddress,
        type: 'WALLET',
      },
    });

    if (response.deployed === true) {
      return;
    }

    if (poll < maxPolls - 1) {
      await sleep(pollIntervalMs);
    }
  }

  throw new Error(
    `Timed out waiting for Polymarket deposit wallet ${normalizedWalletAddress} to be recognized by relayer`,
  );
}

export async function syncDepositWalletCollateralBalanceAllowance({
  protocol,
  signerAddress,
  apiKey,
}: {
  protocol: PolymarketProtocolDefinition;
  signerAddress: string;
  apiKey: ApiKeyCreds;
}): Promise<void> {
  const requestPath = '/balance-allowance/update';
  const queryString = 'asset_type=COLLATERAL&signature_type=3';
  const headers = await getL2Headers({
    l2HeaderArgs: { method: 'GET', requestPath },
    address: signerAddress,
    apiKey,
  });
  const response = await fetchWithTimeout(
    `${protocol.transport.clobBaseUrl}${requestPath}?${queryString}`,
    {
      method: 'GET',
      headers,
    },
  );

  if (!response.ok) {
    const responseText = await response.text();
    throw new Error(
      `Failed to sync deposit wallet collateral balance allowance: ${response.status} ${responseText}`,
    );
  }
}

/**
 * The positions-protocol counterpart of the collateral sync: asks the CLOB
 * to refresh its view of a deposit wallet's balance and allowance for a
 * single position before it will accept a sell order for it. Same request
 * shape as the collateral sync — only the asset type and the position id
 * differ.
 */
export async function syncDepositWalletPositionBalanceAllowance({
  protocol,
  signerAddress,
  apiKey,
  tokenId,
}: {
  protocol: BasePolymarketPositionsProtocolDefinition;
  signerAddress: string;
  apiKey: ApiKeyCreds;
  tokenId: string;
}): Promise<void> {
  const requestPath = '/balance-allowance/update';
  const queryString = `asset_type=CONDITIONAL-V2&token_id=${encodeURIComponent(
    tokenId,
  )}&signature_type=3`;
  const headers = await getL2Headers({
    l2HeaderArgs: { method: 'GET', requestPath },
    address: signerAddress,
    apiKey,
  });
  const response = await fetchWithTimeout(
    `${protocol.transport.clobBaseUrl}${requestPath}?${queryString}`,
    {
      method: 'GET',
      headers,
    },
  );

  if (!response.ok) {
    const responseText = await response.text();
    throw new Error(
      `Failed to sync deposit wallet position balance allowance: ${response.status} ${responseText}`,
    );
  }
}
