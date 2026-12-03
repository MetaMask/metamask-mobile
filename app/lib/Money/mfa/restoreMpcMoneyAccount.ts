import Engine from '../../../core/Engine';
import Logger from '../../../util/Logger';
import { areAddressesEqual } from '../../../util/address';

export class MpcMoneyAccountMismatchError extends Error {
  constructor(actualAddress: string, expectedAddress: string) {
    super(
      `Restored MPC Money account ${actualAddress} does not match ${expectedAddress}`,
    );
    this.name = 'MpcMoneyAccountMismatchError';
  }
}

/** Restores the MPC Money account from its key-share backup after 2-step verification. */
export const restoreMpcMoneyAccount = async (
  expectedAddress: string,
): Promise<void> => {
  const { MoneyAccountController, MoneyAccountLifecycleController } =
    Engine.context;
  const account =
    MoneyAccountController.getMoneyAccount({ type: 'mpc' }) ??
    (await MoneyAccountController.createMoneyAccount({ type: 'mpc' }));
  if (!areAddressesEqual(account.address, expectedAddress)) {
    throw new MpcMoneyAccountMismatchError(account.address, expectedAddress);
  }
  // Default it now so Money switches without waiting on CHOMP; MALC agrees once it refreshes.
  MoneyAccountController.setDefaultMoneyAccount(account.id);
  MoneyAccountLifecycleController.refresh().catch((error: Error) =>
    Logger.error(error, 'Money account lifecycle refresh failed after restore'),
  );
};
