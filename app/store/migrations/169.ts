import { captureException } from '@sentry/react-native';
import { hasProperty, isObject } from '@metamask/utils';
import { ensureValidState } from './util';

/**
 * Migration 169: rename `MoneyAccountLifecycleController.moneyAccounts` to `moneyAccountLifecycles` (`@metamask/money-account-lifecycle-controller@3.0.0`).
 */
export const migrationVersion = 169;

export default function migrate(state: unknown): unknown {
  if (!ensureValidState(state, migrationVersion)) {
    return state;
  }

  const controllerState =
    state.engine.backgroundState.MoneyAccountLifecycleController;

  if (controllerState === undefined) {
    return state;
  }

  if (!isObject(controllerState)) {
    captureException(
      new Error(
        `Migration ${migrationVersion}: Invalid MoneyAccountLifecycleController state: '${typeof controllerState}'`,
      ),
    );
    return state;
  }

  if (!hasProperty(controllerState, 'moneyAccounts')) {
    return state;
  }

  const { moneyAccounts, ...rest } = controllerState;

  let moneyAccountLifecycles: Record<string, unknown> = {};
  if (isObject(rest.moneyAccountLifecycles)) {
    moneyAccountLifecycles = rest.moneyAccountLifecycles;
  } else if (isObject(moneyAccounts)) {
    moneyAccountLifecycles = moneyAccounts;
  }

  state.engine.backgroundState.MoneyAccountLifecycleController = {
    ...rest,
    moneyAccountLifecycles,
  };

  return state;
}
