import { wordlist } from '@metamask/scure-bip39/dist/wordlists/english';
import {
  SecretType,
  type SecretMetadata,
  SeedlessOnboardingControllerErrorMessage,
} from '@metamask/seedless-onboarding-controller';
import { bytesToHex } from '@metamask/utils';
import type { Span } from '@sentry/core';
import { setExistingUser } from '../../actions/user';
import AUTHENTICATION_TYPE from '../../constants/userProperties';
import Routes from '../../constants/navigation/Routes';
import {
  OPTIN_META_METRICS_UI_SEEN,
  SEED_PHRASE_HINTS,
} from '../../constants/storage';
import { trackForcedReset } from '../../util/analytics/accountAccessTracking';
import { analytics } from '../../util/analytics/analytics';
import Logger from '../../util/Logger';
import { containsErrorMessage } from '../../util/errorHandling';
import { ensureError } from '../../util/errorUtils';
import trackErrorAsAnalytics from '../../util/metrics/TrackError/trackErrorAsAnalytics';
import { uint8ArrayToMnemonic } from '../../util/mnemonic';
import { TraceName, TraceOperation, trace, endTrace } from '../../util/trace';
import { navigateToPostUnlockHome } from '../DeeplinkManager/utils/startupDeeplinkNavigation';
import Engine from '../Engine';
import NavigationService from '../NavigationService';
import { cancelDeeplinkNavigatedTrace } from '../Performance/DeeplinkPerformance';
import { cancelHomepageReadyTrace } from '../Performance/HomepageReady';
import {
  clearUnlockAppStartType,
  getUnlockAppStartType,
  resumeUnlockDeeplinkNavigatedAfterOptIn,
} from '../Performance/unlockTraces';
import ReduxService from '../redux';
import StorageWrapper from '../../store/storage-wrapper';
import { reportIncident1745Shape1IfNeeded } from './incident1745';
import { syncKeyringEncryptionKey } from './seedlessPasswordSync';
import { classifyUnlockError } from './utils';

export interface RestoreWalletFromSeedlessSecretsDependencies {
  newWalletVaultAndRestore: (
    password: string,
    parsedSeed: string,
    clearEngine: boolean,
  ) => Promise<unknown>;
  importAccountFromPrivateKey: (
    privateKey: string,
    options: {
      shouldCreateSocialBackup: boolean;
      shouldSelectAccount: boolean;
    },
  ) => Promise<boolean>;
  importSeedlessMnemonicToVault: (seed: string) => Promise<string>;
  dispatchOauthReset: () => void;
}

export interface RehydrateSeedPhraseDependencies
  extends RestoreWalletFromSeedlessSecretsDependencies {
  lockApp: (options: {
    reset: boolean;
    navigateToLogin: boolean;
  }) => Promise<void>;
}

/** Auth preference fields needed after social rehydration completes. */
export interface CompleteRehydrationAuthPreference {
  currentAuthType: AUTHENTICATION_TYPE;
}

export interface CompleteRehydrationDependencies {
  loginVaultCreation: (password: string) => Promise<void>;
  updateAuthPreference: (options: {
    password: string;
    authType: AUTHENTICATION_TYPE;
    fallbackToPassword: boolean;
  }) => Promise<void>;
  dispatchLogin: () => Promise<void>;
  dispatchPasswordSet: () => void;
  postLoginAsyncOperations: () => Promise<void>;
  lockApp: (options: {
    reset: boolean;
    navigateToLogin: boolean;
  }) => Promise<void>;
}

/**
 * Rebuilds the local wallet from seedless secret data: the first SRP becomes
 * the primary keyring and the rest are imported. Password rehydration fetches
 * the secrets first; recovery passes the ones `recoverWithRecoverySecret`
 * returned.
 *
 * @param password - Password of the new local vault.
 * @param secrets - Secret data, primary SRP first.
 * @param deps - Side-effect dependencies for vault restore and import.
 */
export const restoreWalletFromSeedlessSecrets = async (
  password: string,
  secrets: SecretMetadata[],
  deps: RestoreWalletFromSeedlessSecretsDependencies,
): Promise<void> => {
  if (secrets.length === 0) {
    throw new Error('No account data found');
  }
  const [firstSeedPhrase, ...restOfSeedPhrases] = secrets;
  if (!firstSeedPhrase?.data) {
    throw new Error('No seed phrase found');
  }

  const seedPhrase = uint8ArrayToMnemonic(firstSeedPhrase.data, wordlist);

  await deps.newWalletVaultAndRestore(password, seedPhrase, false);
  // add in more srps
  if (restOfSeedPhrases.length > 0) {
    for (const item of restOfSeedPhrases) {
      try {
        // add new private key
        if (item.type === SecretType.PrivateKey) {
          await deps.importAccountFromPrivateKey(bytesToHex(item.data), {
            shouldCreateSocialBackup: false,
            shouldSelectAccount: false,
          });
        } else if (item.type === SecretType.Mnemonic) {
          const mnemonic = uint8ArrayToMnemonic(item.data, wordlist);
          await deps.importSeedlessMnemonicToVault(mnemonic);
        } else {
          Logger.error(
            new Error('SeedlessOnboardingController : Unknown secret type'),
            item.type,
          );
        }
      } catch (error) {
        // catch error to prevent unable to login
        Logger.error(
          error as Error,
          'Error in rehydrateSeedPhrase- SeedlessOnboardingController',
        );
      }
    }
  }
  await syncKeyringEncryptionKey();

  deps.dispatchOauthReset();
  ReduxService.store.dispatch(setExistingUser(true));

  await StorageWrapper.removeItem(SEED_PHRASE_HINTS);
};

/**
 * Fetches seedless secrets with the password and rebuilds the local wallet.
 *
 * @param password - Password used to restore the seedless vault.
 * @param deps - Side-effect dependencies for restore and lock.
 * @param parentContext - Optional onboarding span so OnboardingFetchSrps nests
 * under the journey instead of emitting as a disconnected root transaction.
 */
export const rehydrateSeedPhrase = async (
  password: string,
  deps: RehydrateSeedPhraseDependencies,
  parentContext?: Span,
): Promise<void> => {
  try {
    const { SeedlessOnboardingController } = Engine.context;
    let allSRPs: Awaited<
      ReturnType<typeof SeedlessOnboardingController.restoreVaultWithPassword>
    > | null = null;
    let fetchSrpsSuccess = false;
    try {
      trace({
        name: TraceName.OnboardingFetchSrps,
        op: TraceOperation.OnboardingSecurityOp,
        parentContext,
      });
      allSRPs = await SeedlessOnboardingController.restoreVaultWithPassword({
        password,
      });
      fetchSrpsSuccess = true;
    } catch (error) {
      const err = ensureError(error, 'Fetch SRPs failed');

      // Controller validates primary SRP (legacy type + EncAccountDataType) and
      // throws before returning secrets — report Shape 1 here, not post-fetch.
      reportIncident1745Shape1IfNeeded(error, 'rehydrateSeedPhrase');

      // trace only if error is not an incorrect password error
      if (
        !containsErrorMessage(
          err,
          SeedlessOnboardingControllerErrorMessage.IncorrectPassword,
        )
      ) {
        trace({
          name: TraceName.OnboardingFetchSrpsError,
          op: TraceOperation.OnboardingError,
          tags: { errorMessage: err.message },
        });
        endTrace({
          name: TraceName.OnboardingFetchSrpsError,
        });
      }

      throw err;
    } finally {
      endTrace({
        name: TraceName.OnboardingFetchSrps,
        data: { success: fetchSrpsSuccess },
      });
    }

    await restoreWalletFromSeedlessSecrets(password, allSRPs ?? [], deps);
  } catch (error) {
    // Fire-and-forget lock; rehydrate failure must still throw immediately.
    // Match Authentication.rehydrateSeedPhrase: do not await lockApp here.
    deps
      .lockApp({ reset: false, navigateToLogin: false })
      .catch(() => undefined);
    Logger.log(error);
    throw ensureError(error, 'Rehydrate seed phrase failed');
  }
};

/**
 * Shared post-restore steps for social rehydration: keyring unlock, auth
 * preference, login dispatch, and navigation home / opt-in.
 *
 * @param options - Post-restore options.
 * @param options.password - Password of the restored local vault.
 * @param options.authPreference - Auth preference to store after rehydration.
 * @param options.onBeforeNavigate - When set, awaited before home / opt-in navigation.
 * @param options.fallbackToPassword - When false, a failed biometric keychain write throws
 * instead of silently storing the password under the password auth type. Defaults to true.
 * @param deps - Side-effect dependencies from Authentication.
 */
export const completeRehydration = async (
  {
    password,
    authPreference,
    onBeforeNavigate,
    fallbackToPassword = true,
  }: {
    password: string;
    authPreference?: CompleteRehydrationAuthPreference;
    onBeforeNavigate?: () => Promise<void>;
    fallbackToPassword?: boolean;
  },
  deps: CompleteRehydrationDependencies,
): Promise<void> => {
  await deps.loginVaultCreation(password);

  if (authPreference) {
    await deps.updateAuthPreference({
      password,
      authType: authPreference.currentAuthType,
      fallbackToPassword,
    });
  }

  await deps.dispatchLogin();
  deps.dispatchPasswordSet();
  deps.postLoginAsyncOperations().catch(() => undefined);

  ReduxService.store.dispatch(setExistingUser(true));

  if (onBeforeNavigate) {
    await onBeforeNavigate();
  }

  const isMetricsEnabled = analytics.isEnabled();
  const isOptinMetaMetricsUISeen = await StorageWrapper.getItem(
    OPTIN_META_METRICS_UI_SEEN,
  );
  if (!isOptinMetaMetricsUISeen && !isMetricsEnabled) {
    const deeplinkAppStartType = getUnlockAppStartType();
    cancelDeeplinkNavigatedTrace({ reason: 'metrics_opt_in' });
    // Match unlockWallet: rehydration starts Homepage Ready via startUnlockTraces.
    cancelHomepageReadyTrace({ reason: 'metrics_opt_in' });
    clearUnlockAppStartType();

    NavigationService.navigation?.reset({
      routes: [
        {
          name: Routes.ONBOARDING.ROOT_NAV,
          params: {
            screen: Routes.ONBOARDING.NAV,
            params: {
              screen: Routes.ONBOARDING.OPTIN_METRICS,
              params: {
                onContinue: async () => {
                  resumeUnlockDeeplinkNavigatedAfterOptIn({
                    appStartType: deeplinkAppStartType,
                  });
                  await navigateToPostUnlockHome();
                },
              },
            },
          },
        },
      ],
    });
  } else {
    await navigateToPostUnlockHome();
  }
};

/**
 * Shared rehydration failure cleanup: lockApp and analytics. Always rethrows.
 *
 * @param error - Error thrown during rehydration.
 * @param deps - Side-effect dependencies from Authentication.
 */
export const handleRehydrationError = async (
  error: unknown,
  deps: Pick<CompleteRehydrationDependencies, 'lockApp'>,
): Promise<never> => {
  try {
    await deps.lockApp({
      reset: false,
      navigateToLogin: false,
    });
  } catch (lockError) {
    Logger.error(
      lockError as Error,
      'Failed to lock app during rehydration error condition.',
    );
  }

  if (error instanceof Error) {
    await trackErrorAsAnalytics('Unlock Wallet Error', error.message);
    trackForcedReset(classifyUnlockError(error), false);
  }
  throw ensureError(error, 'Unlock wallet failed');
};
