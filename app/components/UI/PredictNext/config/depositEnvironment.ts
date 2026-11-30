import { isValidHexAddress, type Hex } from '@metamask/utils';
import type { PredictHex, PredictVenueEnvironment } from '../types';

/**
 * The chain and token a Venue catalog's environment expects every Funding Plan
 * to name. A plan that names anything else is refused before any wallet call.
 */
export interface PredictDepositNetwork {
  /** EIP-155 chain ID, decimal, as Funding Plans carry it. */
  chainId: number;
  /** The chain's name in copy, such as "Not enough USDC on Base". */
  networkName: string;
  /** USDC on that chain: the only token a Funding Plan may name. */
  usdc: {
    address: PredictHex;
    symbol: 'USDC';
    decimals: 6;
  };
}

/** Production: Base mainnet and Circle's native USDC on it. */
export const BASE_DEPOSIT_NETWORK: PredictDepositNetwork = {
  chainId: 8453,
  networkName: 'Base',
  usdc: {
    address: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913',
    symbol: 'USDC',
    decimals: 6,
  },
};

/** Sandbox: Base Sepolia with Circle's test USDC, where Kalshi demo settles a
 * reported hash without a real transfer. */
export const BASE_SEPOLIA_DEPOSIT_NETWORK: PredictDepositNetwork = {
  chainId: 84532,
  networkName: 'Base Sepolia',
  usdc: {
    address: '0x036CbD53842c5426634e7929541eC2318f3dCF7e',
    symbol: 'USDC',
    decimals: 6,
  },
};

/**
 * How the deposit transfer is sent. `wallet` adds a real transaction and the
 * user confirms it. `simulated` only logs the transfer it would send and
 * answers a random hash; it never touches the wallet.
 */
export type PredictDepositTransferMode = 'wallet' | 'simulated';

export interface PredictDepositEnvironment {
  network: PredictDepositNetwork;
  transferMode: PredictDepositTransferMode;
}

const SANDBOX_DEPOSIT_ENVIRONMENT: PredictDepositEnvironment = {
  network: BASE_SEPOLIA_DEPOSIT_NETWORK,
  transferMode: 'simulated',
};

const PRODUCTION_DEPOSIT_ENVIRONMENT: PredictDepositEnvironment = {
  network: BASE_DEPOSIT_NETWORK,
  transferMode: 'wallet',
};

const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000';

/** Inputs read to decide whether the dev-only Base mainnet POC address override is active. */
export interface PredictDepositTestAddressReading {
  /** `__DEV__` build flag. */
  isDevelopment: boolean;
  /** `process.env.METAMASK_ENVIRONMENT` value. */
  metamaskEnvironment: string | undefined;
  /** Raw `process.env.MM_PREDICT_DEPOSIT_TEST_ADDRESS` value. */
  rawAddress: string | undefined;
}

/**
 * Resolves the dev-only Base mainnet POC deposit destination override.
 * Active only in `__DEV__`, non-production `METAMASK_ENVIRONMENT` builds when
 * `MM_PREDICT_DEPOSIT_TEST_ADDRESS` is a valid non-zero, non-USDC-contract EVM
 * address. Returns `undefined` everywhere else so production and default dev
 * behavior stay unchanged.
 */
export const resolvePredictDepositTestAddress = ({
  isDevelopment,
  metamaskEnvironment,
  rawAddress,
}: PredictDepositTestAddressReading): PredictHex | undefined => {
  if (!isDevelopment || metamaskEnvironment === 'production') {
    return undefined;
  }
  const trimmed = rawAddress?.trim();
  if (
    !trimmed ||
    !trimmed.startsWith('0x') ||
    !isValidHexAddress(trimmed as Hex)
  ) {
    return undefined;
  }
  const lower = trimmed.toLowerCase();
  if (
    lower === ZERO_ADDRESS ||
    lower === BASE_DEPOSIT_NETWORK.usdc.address.toLowerCase()
  ) {
    return undefined;
  }
  return trimmed as PredictHex;
};

/**
 * Read at call time so a Metro session picks up `.js.env` after a restart and
 * tests can toggle env vars without resetting the module cache.
 */
export const getPredictDepositTestAddress = (): PredictHex | undefined =>
  resolvePredictDepositTestAddress({
    isDevelopment: __DEV__,
    metamaskEnvironment: process.env.METAMASK_ENVIRONMENT,
    rawAddress: process.env.MM_PREDICT_DEPOSIT_TEST_ADDRESS,
  });

/**
 * Resolves a Venue's deposit network and transfer mode directly from
 * `catalog.environment` in every build (`production`, `beta`, `rc`, `dev`,
 * `uat`). `'sandbox'` expects Base Sepolia plans and simulates the transfer;
 * `'production'` expects Base mainnet plans and sends a real wallet transfer.
 * Returns `undefined` when `catalog.environment` is absent so legacy catalogs
 * never guess wallet mode.
 *
 * When a dev-only `testAddressOverride` is supplied, resolves to Base mainnet
 * in `'wallet'` mode so MetaMask Pay exact-output deposits can be tested on
 * mainnet without pointing at production Kalshi.
 */
export function resolvePredictDepositEnvironment(
  venueEnvironment: PredictVenueEnvironment,
  testAddressOverride?: PredictHex,
): PredictDepositEnvironment;
export function resolvePredictDepositEnvironment(
  venueEnvironment: PredictVenueEnvironment | undefined,
  testAddressOverride: PredictHex,
): PredictDepositEnvironment;
export function resolvePredictDepositEnvironment(
  venueEnvironment: PredictVenueEnvironment | undefined,
  testAddressOverride?: PredictHex,
): PredictDepositEnvironment | undefined;
export function resolvePredictDepositEnvironment(
  venueEnvironment: PredictVenueEnvironment | undefined,
  testAddressOverride?: PredictHex,
): PredictDepositEnvironment | undefined {
  if (testAddressOverride) {
    return PRODUCTION_DEPOSIT_ENVIRONMENT;
  }
  if (venueEnvironment === 'sandbox') {
    return SANDBOX_DEPOSIT_ENVIRONMENT;
  }
  if (venueEnvironment === 'production') {
    return PRODUCTION_DEPOSIT_ENVIRONMENT;
  }
  return undefined;
}
