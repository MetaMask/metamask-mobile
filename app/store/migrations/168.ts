import { captureException } from '@sentry/react-native';
import { getErrorMessage } from '@metamask/error-utils';
import { hasProperty, isObject } from '@metamask/type-utils';
import { ensureValidState } from './util';

/**
 * Migration 168: seed the per-SRP backup status map on the `user` state.
 *
 * Introduces `user.srpBackupState`, a map keyed by keyring id that tracks
 * whether a generated (non-imported) Secret Recovery Phrase has been backed up.
 * Existing users start with an empty map; the global `seedphraseBackedUp` flag
 * continues to cover the primary SRP.
 */
export const migrationVersion = 168;

const migration = (state: unknown): unknown => {
  if (!ensureValidState(state, migrationVersion)) {
    return state;
  }

  try {
    if (!hasProperty(state, 'user') || !isObject(state.user)) {
      // Nothing to migrate when the user slice is absent; the reducer's
      // initial state already provides `srpBackupState`.
      return state;
    }

    if (isObject(state.user.srpBackupState)) {
      // Already present (e.g. re-run); leave as-is.
      return state;
    }

    return {
      ...state,
      user: {
        ...state.user,
        srpBackupState: {},
      },
    };
  } catch (error) {
    captureException(
      new Error(
        `Migration ${migrationVersion}: Failed to seed user.srpBackupState: ${getErrorMessage(
          error,
        )}`,
      ),
    );
  }

  return state;
};

export default migration;
