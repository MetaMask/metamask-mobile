import {
  MoneyAccountLifecycleController,
  type MoneyAccountLifecycleControllerMessenger,
} from '@metamask/money-account-lifecycle-controller';
import {
  createMoneyAccountPlusPayerMigrator,
  type MoneyAccountPlusPayerMigratorMessenger,
} from '@metamask/subscription-controller';
import type { MessengerClientInitFunction } from '../types';
import { isMoneyAccountEnabled } from '../../../lib/Money/feature-flags';

/**
 * Initialize the MoneyAccountLifecycleController.
 *
 * Gated on the Money Account flag, so it tracks the lifecycle and address
 * registrations for every Money Account user. It never upgrades or migrates
 * on its own: the client triggers both. Registers the binding migrators
 * before anything can call `startMigration`.
 *
 * @param request - The request object.
 * @param request.controllerMessenger - The messenger to use for the controller.
 * @param request.initMessenger - The messenger of the Money Account Plus payer
 * binding migrator.
 * @param request.persistedState - The persisted state to hydrate from.
 * @returns The initialized controller.
 */
export const moneyAccountLifecycleControllerInit: MessengerClientInitFunction<
  MoneyAccountLifecycleController,
  MoneyAccountLifecycleControllerMessenger,
  MoneyAccountPlusPayerMigratorMessenger
> = ({ controllerMessenger, initMessenger, persistedState }) => {
  const controller = new MoneyAccountLifecycleController({
    messenger: controllerMessenger,
    state: persistedState.MoneyAccountLifecycleController,
    hooks: {
      isEnabled: isMoneyAccountEnabled,
    },
  });

  controller.registerBindingMigrator(
    createMoneyAccountPlusPayerMigrator({ messenger: initMessenger }),
  );

  controller.init();

  return { controller };
};
