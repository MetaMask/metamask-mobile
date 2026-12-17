/**
 * Engine runtime adapter for Predict deposit workflows. Kept out of
 * `funding/deposit/index.ts` and `funding/index.ts` so neither entry point adds
 * a direct edge back to `core/Engine`.
 */
import { toHex } from '@metamask/controller-utils';
import type { TransactionMeta } from '@metamask/transaction-controller';
import Engine from '../../../../../core/Engine';
import type { RootState } from '../../../../../reducers';
import { selectInternalAccounts } from '../../../../../selectors/accountsController';
import { ensureError } from '../../../../../util/errorUtils';
import Logger from '../../../../../util/Logger';
import type { PredictVenueId } from '../../types';
import type { DepositPlanVerificationDeps } from './checkDepositPlan';
import { createDepositPlanVerification } from './depositPlanVerification';
import type { DepositFunding } from './runDeposit';

/** Default poll interval while the venue prepares a new deposit address. */
export const DEFAULT_DEPOSIT_ADDRESS_POLL_INTERVAL_MS = 2_000;

/** Reads of a new deposit while the venue prepares its address (~10 seconds at the default interval). */
export const DEFAULT_DEPOSIT_ADDRESS_POLL_ATTEMPTS = 5;

export const DEFAULT_DEPOSIT_ADDRESS_POLL = {
  intervalMs: DEFAULT_DEPOSIT_ADDRESS_POLL_INTERVAL_MS,
  attempts: DEFAULT_DEPOSIT_ADDRESS_POLL_ATTEMPTS,
} as const;

export const logDepositError = (error: unknown, message: string): void => {
  Logger.error(ensureError(error, 'PredictNext.deposit'), message);
};

/** The wallet's network client for a chain, or undefined when it has none. */
export const findDepositNetworkClientId = (
  chainId: number,
): string | undefined => {
  try {
    return (
      Engine.context.NetworkController.findNetworkClientIdByChainId(
        toHex(chainId),
      ) || undefined
    );
  } catch {
    return undefined;
  }
};

export const readDepositTransactions = (): readonly TransactionMeta[] =>
  Engine.context.TransactionController.state.transactions ?? [];

export const readDepositWalletAddresses = (state: RootState): string[] =>
  selectInternalAccounts(state).map((account) => account.address);

const wait = async (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

/**
 * The deposit routes of `PredictFundingService`, bound to one Venue.
 * `prepareDeposit` carries the user's approval to sign the deposit request.
 */
export const createEngineDepositFunding = (
  venueId: PredictVenueId,
): DepositFunding => ({
  prepareDeposit: async (params) =>
    Engine.controllerMessenger.call(
      'PredictFundingService:prepareDeposit',
      venueId,
      params,
      { kind: 'user-approved' },
    ),
  getDeposit: async (operationId) =>
    Engine.controllerMessenger.call(
      'PredictFundingService:getDeposit',
      venueId,
      operationId,
    ),
  listOpenDeposits: async () =>
    Engine.controllerMessenger.call(
      'PredictFundingService:listOpenDeposits',
      venueId,
    ),
  reportDepositTransfer: async (operationId, params) =>
    Engine.controllerMessenger.call(
      'PredictFundingService:reportDepositTransfer',
      venueId,
      operationId,
      params,
    ),
  cancelDeposit: async (operationId) =>
    Engine.controllerMessenger.call(
      'PredictFundingService:cancelDeposit',
      venueId,
      operationId,
    ),
});

export interface CreateEngineDepositDepsOptions {
  /** Supplies current Redux state at verification time. */
  getState: () => RootState;
  /** Overrides the default poll interval while the venue prepares an address. */
  addressPollIntervalMs?: number;
}

export interface EngineDepositDeps extends DepositPlanVerificationDeps {
  funding: DepositFunding;
  wait: (ms: number) => Promise<void>;
  addressPoll: { intervalMs: number; attempts: number };
  logError: (error: unknown, message: string) => void;
  getTransactions: () => readonly TransactionMeta[];
}

/**
 * The shared Engine runtime dependencies for the deposit workflow, including
 * funding routes and Kalshi destination signature verification.
 */
export const createEngineDepositDeps = (
  venueId: PredictVenueId,
  {
    getState,
    addressPollIntervalMs = DEFAULT_DEPOSIT_ADDRESS_POLL_INTERVAL_MS,
  }: CreateEngineDepositDepsOptions,
): EngineDepositDeps => ({
  funding: createEngineDepositFunding(venueId),
  ...createDepositPlanVerification(getState, async () =>
    Engine.controllerMessenger.call(
      'AuthenticationController:getSessionProfile',
    ),
  ),
  now: Date.now,
  wait,
  addressPoll: {
    intervalMs: addressPollIntervalMs,
    attempts: DEFAULT_DEPOSIT_ADDRESS_POLL_ATTEMPTS,
  },
  logError: logDepositError,
  getTransactions: readDepositTransactions,
});
