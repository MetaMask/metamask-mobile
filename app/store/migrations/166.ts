import { captureException } from '@sentry/react-native';
import { getErrorMessage } from '@metamask/error-utils';
import { hasProperty, isObject } from '@metamask/type-utils';
import { ensureValidState } from './util';

/**
 * Migration 166: reset `user.vbaSplashSeen` once.
 *
 * Earlier pre-release builds set the flag as soon as the VBA splash appeared,
 * before the user accepted vendor terms. The flag is now set only after
 * vendor terms are accepted, so it is cleared once to show the splash again.
 */
export const migrationVersion = 166;

const migration = (state: unknown): unknown => {
  if (!ensureValidState(state, migrationVersion)) {
    return state;
  }

  try {
    if (!hasProperty(state, 'user') || !isObject(state.user)) {
      return state;
    }

    if (
      !hasProperty(state.user, 'vbaSplashSeen') ||
      state.user.vbaSplashSeen === false
    ) {
      return state;
    }

    return {
      ...state,
      user: {
        ...state.user,
        vbaSplashSeen: false,
      },
    };
  } catch (error) {
    captureException(
      new Error(
        `Migration ${migrationVersion}: Failed to reset vbaSplashSeen: ${getErrorMessage(
          error,
        )}`,
      ),
    );
  }

  return state;
};

export default migration;
