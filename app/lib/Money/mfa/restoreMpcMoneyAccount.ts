import Engine from '../../../core/Engine';
import Logger from '../../../util/Logger';
import { areAddressesEqual } from '../../../util/address';
import { markMpcBackupRekeyed } from './rekeyMpcBackup';

/** Restores the MPC Money account from its key-share backup after 2-step verification. */
export const restoreMpcMoneyAccount = async (
  expectedAddress: string,
): Promise<void> => {
  const { MoneyAccountController, MoneyAccountLifecycleController } =
    Engine.context;
  const account = await MoneyAccountController.createMoneyAccount({
    type: 'mpc',
  });
  if (!areAddressesEqual(account.address, expectedAddress)) {
    throw new Error(
      `Restored MPC Money account ${account.address} does not match ${expectedAddress}`,
    );
  }
  markMpcBackupRekeyed().catch((error: Error) =>
    Logger.error(error, 'Money MPC backup key state not saved'),
  );
  // Default it now so Money switches without waiting on CHOMP; MALC agrees once it refreshes.
  MoneyAccountController.setDefaultMoneyAccount(account.id);
  MoneyAccountLifecycleController.refresh().catch((error: Error) =>
    Logger.error(error, 'Money account lifecycle refresh failed after restore'),
  );
};
