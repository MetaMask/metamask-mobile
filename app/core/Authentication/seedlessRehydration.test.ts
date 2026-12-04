import {
  EncAccountDataType,
  SecretType,
  type SecretMetadata,
  InvalidPrimarySecretDataTypeError,
} from '@metamask/seedless-onboarding-controller';
import { SEED_PHRASE_HINTS } from '../../constants/storage';
import { setExistingUser } from '../../actions/user';
import { analytics } from '../../util/analytics/analytics';
import Logger from '../../util/Logger';
import { TraceName } from '../../util/trace';
import Engine from '../Engine';
import NavigationService from '../NavigationService';
import ReduxService from '../redux';
import StorageWrapper from '../../store/storage-wrapper';
import AUTHENTICATION_TYPE from '../../constants/userProperties';
import { reportIncident1745Shape1IfNeeded } from './incident1745';
import { syncKeyringEncryptionKey } from './seedlessPasswordSync';
import {
  completeRehydration,
  handleRehydrationError,
  rehydrateSeedPhrase,
  restoreWalletFromSeedlessSecrets,
  type CompleteRehydrationDependencies,
  type RehydrateSeedPhraseDependencies,
  type RestoreWalletFromSeedlessSecretsDependencies,
} from './seedlessRehydration';

jest.mock('../Engine', () => ({
  __esModule: true,
  default: {
    context: {
      SeedlessOnboardingController: {
        restoreVaultWithPassword: jest.fn(),
      },
    },
  },
}));

jest.mock('../redux', () => ({
  __esModule: true,
  default: {
    store: {
      getState: jest.fn(),
      dispatch: jest.fn(),
    },
  },
}));

jest.mock('../../store/storage-wrapper', () => ({
  __esModule: true,
  default: {
    getItem: jest.fn().mockResolvedValue(null),
    removeItem: jest.fn(),
  },
}));

jest.mock('../../util/Logger', () => ({
  __esModule: true,
  default: {
    log: jest.fn(),
    error: jest.fn(),
  },
}));

jest.mock('../../util/mnemonic', () => ({
  uint8ArrayToMnemonic: jest.fn(() => 'test mnemonic phrase'),
}));

jest.mock('../../util/trace', () => ({
  TraceName: {
    OnboardingFetchSrps: 'OnboardingFetchSrps',
    OnboardingFetchSrpsError: 'OnboardingFetchSrpsError',
  },
  TraceOperation: {
    OnboardingSecurityOp: 'onboarding.security',
    OnboardingError: 'onboarding.error',
  },
  trace: jest.fn(),
  endTrace: jest.fn(),
}));

jest.mock('./seedlessPasswordSync', () => ({
  syncKeyringEncryptionKey: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('./incident1745', () => ({
  reportIncident1745Shape1IfNeeded: jest.fn(),
}));

const mockNavigateToPostUnlockHome = jest.fn().mockResolvedValue(undefined);
jest.mock('../DeeplinkManager/utils/startupDeeplinkNavigation', () => ({
  navigateToPostUnlockHome: (...args: unknown[]) =>
    mockNavigateToPostUnlockHome(...args),
}));

jest.mock('../NavigationService', () => ({
  __esModule: true,
  default: {
    navigation: {
      reset: jest.fn(),
    },
  },
}));

jest.mock('../../util/analytics/analytics', () => ({
  analytics: {
    isEnabled: jest.fn(() => true),
  },
}));

jest.mock('../../util/metrics/TrackError/trackErrorAsAnalytics', () =>
  jest.fn(),
);

jest.mock('../../util/analytics/accountAccessTracking', () => ({
  trackForcedReset: jest.fn(),
}));

jest.mock('../Performance/DeeplinkPerformance', () => ({
  cancelDeeplinkNavigatedTrace: jest.fn(),
}));

const mockCancelHomepageReadyTrace = jest.fn();
jest.mock('../Performance/HomepageReady', () => ({
  cancelHomepageReadyTrace: (...args: unknown[]) =>
    mockCancelHomepageReadyTrace(...args),
}));

jest.mock('../Performance/unlockTraces', () => ({
  clearUnlockAppStartType: jest.fn(),
  getUnlockAppStartType: jest.fn(() => undefined),
  resumeUnlockDeeplinkNavigatedAfterOptIn: jest.fn(),
}));

const mockSyncKeyringEncryptionKey = jest.mocked(syncKeyringEncryptionKey);
const mockReportIncident1745Shape1IfNeeded = jest.mocked(
  reportIncident1745Shape1IfNeeded,
);

const mockDispatch = jest.fn();

const createRestoreDeps = (): RestoreWalletFromSeedlessSecretsDependencies => ({
  newWalletVaultAndRestore: jest.fn().mockResolvedValue(undefined),
  importAccountFromPrivateKey: jest.fn().mockResolvedValue(true),
  importSeedlessMnemonicToVault: jest.fn().mockResolvedValue('entropy-id'),
  dispatchOauthReset: jest.fn(),
});

const createRehydrateDeps = (): RehydrateSeedPhraseDependencies => ({
  ...createRestoreDeps(),
  lockApp: jest.fn().mockResolvedValue(undefined),
});

describe('restoreWalletFromSeedlessSecrets', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (ReduxService.store.dispatch as jest.Mock) = mockDispatch;
  });

  it('throws when secrets are empty', async () => {
    const deps = createRestoreDeps();

    await expect(
      restoreWalletFromSeedlessSecrets('password', [], deps),
    ).rejects.toThrow('No account data found');
  });

  it('throws when the primary secret has no data', async () => {
    const deps = createRestoreDeps();
    const secrets = [
      { type: SecretType.Mnemonic, data: undefined },
    ] as unknown as SecretMetadata[];

    await expect(
      restoreWalletFromSeedlessSecrets('password', secrets, deps),
    ).rejects.toThrow('No seed phrase found');
  });

  it('restores the primary SRP and clears oauth state', async () => {
    const deps = createRestoreDeps();
    const secrets = [
      {
        type: SecretType.Mnemonic,
        data: new Uint8Array([1, 2, 3]),
      },
    ] as unknown as SecretMetadata[];

    await restoreWalletFromSeedlessSecrets('password', secrets, deps);

    expect(deps.newWalletVaultAndRestore).toHaveBeenCalledWith(
      'password',
      'test mnemonic phrase',
      false,
    );
    expect(mockSyncKeyringEncryptionKey).toHaveBeenCalled();
    expect(deps.dispatchOauthReset).toHaveBeenCalled();
    expect(mockDispatch).toHaveBeenCalledWith(setExistingUser(true));
    expect(StorageWrapper.removeItem).toHaveBeenCalledWith(SEED_PHRASE_HINTS);
  });

  it('imports additional mnemonics and private keys', async () => {
    const deps = createRestoreDeps();
    const secrets = [
      {
        type: SecretType.Mnemonic,
        data: new Uint8Array([1]),
      },
      {
        type: SecretType.Mnemonic,
        data: new Uint8Array([2]),
      },
      {
        type: SecretType.PrivateKey,
        data: new Uint8Array([3]),
      },
    ] as unknown as SecretMetadata[];

    await restoreWalletFromSeedlessSecrets('password', secrets, deps);

    expect(deps.importSeedlessMnemonicToVault).toHaveBeenCalledWith(
      'test mnemonic phrase',
    );
    expect(deps.importAccountFromPrivateKey).toHaveBeenCalledWith(
      expect.any(String),
      {
        shouldCreateSocialBackup: false,
        shouldSelectAccount: false,
      },
    );
  });

  it('logs unknown secret types without failing login', async () => {
    const deps = createRestoreDeps();
    const secrets = [
      {
        type: SecretType.Mnemonic,
        data: new Uint8Array([1]),
      },
      {
        type: 'unknown' as SecretType,
        data: new Uint8Array([2]),
      },
    ] as unknown as SecretMetadata[];

    await restoreWalletFromSeedlessSecrets('password', secrets, deps);

    expect(Logger.error).toHaveBeenCalledWith(
      expect.objectContaining({
        message: 'SeedlessOnboardingController : Unknown secret type',
      }),
      'unknown',
    );
    expect(deps.dispatchOauthReset).toHaveBeenCalled();
  });
});

describe('rehydrateSeedPhrase', () => {
  const mockRestoreVaultWithPassword = Engine.context
    .SeedlessOnboardingController.restoreVaultWithPassword as jest.Mock;

  beforeEach(() => {
    jest.clearAllMocks();
    (ReduxService.store.dispatch as jest.Mock) = mockDispatch;
  });

  it('fetches secrets and restores the wallet', async () => {
    const deps = createRehydrateDeps();
    const secrets = [
      {
        type: SecretType.Mnemonic,
        data: new Uint8Array([1, 2, 3]),
      },
    ] as unknown as SecretMetadata[];
    mockRestoreVaultWithPassword.mockResolvedValueOnce(secrets);

    await rehydrateSeedPhrase('password', deps);

    expect(mockRestoreVaultWithPassword).toHaveBeenCalledWith({
      password: 'password',
    });
    expect(deps.newWalletVaultAndRestore).toHaveBeenCalledWith(
      'password',
      'test mnemonic phrase',
      false,
    );
  });

  it('reports Incident 1745 Shape 1 and locks the app on fetch failure', async () => {
    const deps = createRehydrateDeps();
    const error = new InvalidPrimarySecretDataTypeError([
      EncAccountDataType.ImportedPrivateKey,
    ]);
    mockRestoreVaultWithPassword.mockRejectedValueOnce(error);

    await expect(rehydrateSeedPhrase('password', deps)).rejects.toThrow(
      InvalidPrimarySecretDataTypeError,
    );

    expect(mockReportIncident1745Shape1IfNeeded).toHaveBeenCalledWith(
      error,
      'rehydrateSeedPhrase',
    );
    expect(deps.lockApp).toHaveBeenCalledWith({
      reset: false,
      navigateToLogin: false,
    });
  });

  it('forwards parentContext to the OnboardingFetchSrps trace', async () => {
    const deps = createRehydrateDeps();
    const parentContext = { name: 'parent' } as never;
    mockRestoreVaultWithPassword.mockResolvedValueOnce([
      {
        type: SecretType.Mnemonic,
        data: new Uint8Array([1]),
      },
    ]);
    const { trace } = jest.requireMock<{ trace: jest.Mock }>(
      '../../util/trace',
    );

    await rehydrateSeedPhrase('password', deps, parentContext);

    expect(trace).toHaveBeenCalledWith(
      expect.objectContaining({
        name: TraceName.OnboardingFetchSrps,
        parentContext,
      }),
    );
  });
});

const createCompleteDeps = (): CompleteRehydrationDependencies => ({
  loginVaultCreation: jest.fn().mockResolvedValue(undefined),
  updateAuthPreference: jest.fn().mockResolvedValue(undefined),
  dispatchLogin: jest.fn().mockResolvedValue(undefined),
  dispatchPasswordSet: jest.fn(),
  postLoginAsyncOperations: jest.fn().mockResolvedValue(undefined),
  lockApp: jest.fn().mockResolvedValue(undefined),
});

describe('completeRehydration', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (ReduxService.store.dispatch as jest.Mock) = mockDispatch;
    jest.mocked(analytics.isEnabled).mockReturnValue(true);
    jest.mocked(StorageWrapper.getItem).mockResolvedValue('true');
  });

  it('unlocks the vault, updates auth preference, and navigates home', async () => {
    const deps = createCompleteDeps();

    await completeRehydration(
      {
        password: 'password',
        authPreference: {
          currentAuthType: AUTHENTICATION_TYPE.PASSWORD,
        },
      },
      deps,
    );

    expect(deps.loginVaultCreation).toHaveBeenCalledWith('password');
    expect(deps.updateAuthPreference).toHaveBeenCalledWith({
      password: 'password',
      authType: AUTHENTICATION_TYPE.PASSWORD,
      fallbackToPassword: true,
    });
    expect(deps.dispatchLogin).toHaveBeenCalled();
    expect(deps.dispatchPasswordSet).toHaveBeenCalled();
    expect(deps.postLoginAsyncOperations).toHaveBeenCalled();
    expect(mockNavigateToPostUnlockHome).toHaveBeenCalled();
    expect(mockCancelHomepageReadyTrace).not.toHaveBeenCalled();
  });

  it('cancels Homepage Ready when navigating to metrics opt-in', async () => {
    const deps = createCompleteDeps();
    jest.mocked(analytics.isEnabled).mockReturnValue(false);
    jest.mocked(StorageWrapper.getItem).mockResolvedValue(null);

    await completeRehydration(
      {
        password: 'password',
        authPreference: {
          currentAuthType: AUTHENTICATION_TYPE.PASSWORD,
        },
      },
      deps,
    );

    expect(mockCancelHomepageReadyTrace).toHaveBeenCalledWith({
      reason: 'metrics_opt_in',
    });
    expect(NavigationService.navigation?.reset).toHaveBeenCalled();
    expect(mockNavigateToPostUnlockHome).not.toHaveBeenCalled();
  });

  it('passes fallbackToPassword false to the auth preference update when requested', async () => {
    const deps = createCompleteDeps();

    await completeRehydration(
      {
        password: 'password',
        authPreference: {
          currentAuthType: AUTHENTICATION_TYPE.PASSWORD,
        },
        fallbackToPassword: false,
      },
      deps,
    );

    expect(deps.updateAuthPreference).toHaveBeenCalledWith({
      password: 'password',
      authType: AUTHENTICATION_TYPE.PASSWORD,
      fallbackToPassword: false,
    });
  });
});

describe('handleRehydrationError', () => {
  it('locks the app and rethrows a wrapped error', async () => {
    const deps = createCompleteDeps();

    await expect(
      handleRehydrationError(new Error('restore failed'), deps),
    ).rejects.toThrow('restore failed');

    expect(deps.lockApp).toHaveBeenCalledWith({
      reset: false,
      navigateToLogin: false,
    });
  });
});
