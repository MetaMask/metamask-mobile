import { hasProperty, isObject } from '@metamask/utils';
import { ensureValidState } from './util';

/**
 * Migration 169: remove runtime-only fields from persisted `KeyringController` state.
 *
 * Before controller state moved to per-controller files, the redux-persist
 * root stored `engine.backgroundState` unfiltered, so wallets last opened
 * while unlocked saved `isUnlocked: true` and the account list. Migrations
 * write `engine.backgroundState` back to disk as-is, and the
 * `KeyringController` constructor merges persisted state over its defaults,
 * so those wallets started reporting themselves as unlocked before the user
 * entered a password. Only `vault` is persisted by the controller.
 */
export const migrationVersion = 169;

const RUNTIME_ONLY_KEYS = [
  'isUnlocked',
  'keyrings',
  'encryptionKey',
  'encryptionSalt',
] as const;

const migration = (state: unknown): unknown => {
  if (!ensureValidState(state, migrationVersion)) {
    return state;
  }

  const keyringControllerState = state.engine.backgroundState.KeyringController;

  if (
    !isObject(keyringControllerState) ||
    !RUNTIME_ONLY_KEYS.some((key) => hasProperty(keyringControllerState, key))
  ) {
    return state;
  }

  const persistedKeyringControllerState = { ...keyringControllerState };
  RUNTIME_ONLY_KEYS.forEach((key) => {
    delete persistedKeyringControllerState[key];
  });

  return {
    ...state,
    engine: {
      ...state.engine,
      backgroundState: {
        ...state.engine.backgroundState,
        KeyringController: persistedKeyringControllerState,
      },
    },
  };
};

export default migration;
