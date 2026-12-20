import { captureException } from '@sentry/react-native';
import { getErrorMessage } from '@metamask/error-utils';
import { hasProperty, isObject } from '@metamask/type-utils';
import { ensureValidState } from './util';

/**
 * Migration 167: reset ProfileMetricsController proof backfill state.
 *
 * Resets `proofBackfillEnqueued`, `reportedAccounts`, and `syncQueue` so all
 * opted-in wallets re-enqueue their accounts on the next unlock and re-submit
 * Proof of Ownership to the authentication API.
 */
export const migrationVersion = 167;

const migration = (state: unknown): unknown => {
  if (!ensureValidState(state, migrationVersion)) {
    return state;
  }

  try {
    const { backgroundState } = state.engine;
    if (
      !hasProperty(backgroundState, 'ProfileMetricsController') ||
      !isObject(backgroundState.ProfileMetricsController)
    ) {
      return state;
    }

    const profileMetricsState = backgroundState.ProfileMetricsController;
    const isAlreadyReset =
      profileMetricsState.proofBackfillEnqueued === false &&
      Array.isArray(profileMetricsState.reportedAccounts) &&
      profileMetricsState.reportedAccounts.length === 0 &&
      isObject(profileMetricsState.syncQueue) &&
      Object.keys(profileMetricsState.syncQueue).length === 0;

    if (isAlreadyReset) {
      return state;
    }

    return {
      ...state,
      engine: {
        ...state.engine,
        backgroundState: {
          ...backgroundState,
          ProfileMetricsController: {
            ...profileMetricsState,
            proofBackfillEnqueued: false,
            reportedAccounts: [],
            syncQueue: {},
          },
        },
      },
    };
  } catch (error) {
    captureException(
      new Error(
        `Migration ${migrationVersion}: Failed to reset ProfileMetricsController proof backfill state: ${getErrorMessage(
          error,
        )}`,
      ),
    );
  }

  return state;
};

export default migration;
