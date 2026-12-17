import Engine from '../../core/Engine';

import ReduxService from '../../core/redux';
import { TraceName, TraceOperation, trace, endTrace } from '../../util/trace';
import { selectSeedlessOnboardingLoginFlow } from '../../selectors/seedlessOnboardingController';
import { EncAccountDataType } from '@metamask/seedless-onboarding-controller';
import Logger from '../../util/Logger';
import { discoverAccounts } from '../../multichain-accounts/discovery';
import { captureException } from '@sentry/core';
import { Authentication } from '../../core';
import { mnemonicPhraseToBytes } from '@metamask/key-tree';
import { EthAccountType, type EntropySourceId } from '@metamask/keyring-api';
import { generateMnemonic } from '@metamask/scure-bip39';
import { wordlist } from '@metamask/scure-bip39/dist/wordlists/english';
import { uint8ArrayToMnemonic } from '../../util/mnemonic';
import { srpNotBackedUp } from '../user';

export interface ImportNewSecretRecoveryPhraseOptions {
  shouldSelectAccount: boolean;
  /**
   * When true, skips background account discovery / user-storage sync after import.
   * Used by existing-user QR sync so Phase C can apply extension layout first.
   */
  skipDiscovery?: boolean;
}

export interface ImportNewSecretRecoveryPhraseReturnType {
  address: string;
  discoveredAccountsCount: number;
  entropySource: EntropySourceId;
}

export async function importNewSecretRecoveryPhrase(
  seed: string,
  options: ImportNewSecretRecoveryPhraseOptions = {
    shouldSelectAccount: true,
    skipDiscovery: false,
  },
  callback?: (
    options: ImportNewSecretRecoveryPhraseReturnType & { error?: Error },
  ) => Promise<void>,
): Promise<ImportNewSecretRecoveryPhraseReturnType> {
  const { MultichainAccountService } = Engine.context;
  const { shouldSelectAccount, skipDiscovery = false } = options;

  // Convert mnemonic
  const seedLower = seed.toLowerCase();
  const mnemonic = mnemonicPhraseToBytes(seedLower);

  const wallet = await MultichainAccountService.createMultichainAccountWallet({
    type: 'import',
    mnemonic,
  });

  const entropySource = wallet.entropySource;

  const newAccount = wallet
    .getMultichainAccountGroup(0)
    ?.get({ type: EthAccountType.Eoa });

  if (!newAccount) {
    throw new Error('Failed to create new account');
  }

  const { SeedlessOnboardingController } = Engine.context;

  // TODO: to use loginCompleted
  if (selectSeedlessOnboardingLoginFlow(ReduxService.store.getState())) {
    // on Error, wallet should notify user that the newly added seed phrase is not synced properly
    // user can try manual sync again (phase 2)
    let addSeedPhraseSuccess = false;
    try {
      trace({
        name: TraceName.OnboardingAddSrp,
        op: TraceOperation.OnboardingSecurityOp,
      });
      // Run data type migration before adding new SRP to ensure data consistency.
      await Authentication.runSeedlessOnboardingMigrations();

      await SeedlessOnboardingController.addNewSecretData(
        mnemonic,
        EncAccountDataType.ImportedSrp,
        {
          keyringId: entropySource,
        },
      );
      addSeedPhraseSuccess = true;
    } catch (error) {
      await MultichainAccountService.removeMultichainAccountWallet(
        entropySource,
      );

      const errorMessage =
        error instanceof Error ? error.message : 'Unknown error';
      // Log the error but don't let it crash the import process
      Logger.error(new Error(`Failed to backup seed phrase: ${errorMessage}`));

      trace({
        name: TraceName.OnboardingAddSrpError,
        op: TraceOperation.OnboardingError,
        tags: { errorMessage },
      });
      endTrace({
        name: TraceName.OnboardingAddSrpError,
      });

      throw error;
    } finally {
      endTrace({
        name: TraceName.OnboardingAddSrp,
        data: { success: addSeedPhraseSuccess },
      });
    }
  }

  // This function will return 0 discovered account immediately, so we have to use
  // the `callback` instead to get this information.
  let discoveredAccountsCount: number = 0;
  if (!skipDiscovery) {
    (async () => {
      let capturedError;
      try {
        // We need to dispatch a full sync here since this is a new SRP
        await Engine.context.AccountTreeController.syncWithUserStorage();
        // Then we discover accounts
        discoveredAccountsCount = await discoverAccounts(entropySource);
      } catch (error) {
        capturedError = new Error(
          `Unable to sync, discover and create accounts: ${error}`,
        );
        discoveredAccountsCount = 0;

        captureException(capturedError);
      } finally {
        // We trigger the callback with the results, even in case of error (0 discovered accounts)
        await callback?.({
          address: newAccount.address,
          discoveredAccountsCount,
          entropySource,
          error: capturedError,
        });
      }
    })();
  }

  if (shouldSelectAccount) {
    Engine.setSelectedAddress(newAccount.address);
  }

  return {
    address: newAccount.address,
    discoveredAccountsCount,
    entropySource,
  };
}

export interface CreateNewSecretRecoveryPhraseReturnType {
  address: string;
  entropySource: EntropySourceId;
  /** The generated phrase as an ordered word list, to hand to the backup flow. */
  words: string[];
}

/**
 * Generates a brand-new HD Secret Recovery Phrase, adds it to the vault as an
 * additional keyring, and marks it as not-yet-backed-up (per-SRP tracking).
 *
 * Reuses the existing import pipeline ({@link importNewSecretRecoveryPhrase}),
 * which handles account-tree sync, discovery, seedless backup, and account
 * selection. The freshly generated phrase will not collide with the duplicate
 * SRP guard.
 *
 * @returns The new account address, the keyring id (entropy source), and the
 * generated phrase words for the manual backup flow.
 */
export async function createNewSecretRecoveryPhrase(): Promise<CreateNewSecretRecoveryPhraseReturnType> {
  // `generateMnemonic` returns the phrase encoded as wordlist indices; convert
  // it to a space-separated phrase string for the import pipeline.
  const mnemonicBytes = generateMnemonic(wordlist);
  const phrase = uint8ArrayToMnemonic(mnemonicBytes, wordlist);

  const { address, entropySource } = await importNewSecretRecoveryPhrase(
    phrase,
    { shouldSelectAccount: true, skipDiscovery: false },
  );

  // Track this generated SRP as not yet backed up until the user completes the
  // manual backup flow. Imported SRPs are intentionally never tracked here.
  ReduxService.store.dispatch(srpNotBackedUp(entropySource));

  return {
    address,
    entropySource,
    words: phrase.split(' '),
  };
}
