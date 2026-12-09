import Engine from '../../../core/Engine';
import { hasActiveMpcKey } from '../../../core/MpcMoneyKeyring/mpc-active-key';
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

export class MpcMoneyAccountNoActiveKeyError extends Error {
  constructor() {
    super(
      'The MPC service has no active key to restore the Money account from',
    );
    this.name = 'MpcMoneyAccountNoActiveKeyError';
  }
}

/** Restores the MPC Money account from its key-share backup after 2-step verification. */
export const restoreMpcMoneyAccount = async (
  expectedAddress: string,
): Promise<void> => {
  const {
    AuthenticationController,
    MoneyAccountController,
    MoneyAccountLifecycleController,
  } = Engine.context;
  const existingAccount = MoneyAccountController.getMoneyAccount({
    type: 'mpc',
  });
  // Without an active key, setup would create and activate a new one at another address.
  if (
    !existingAccount &&
    !(await hasActiveMpcKey(await AuthenticationController.getBearerToken()))
  ) {
    throw new MpcMoneyAccountNoActiveKeyError();
  }
  const account =
    existingAccount ??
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
