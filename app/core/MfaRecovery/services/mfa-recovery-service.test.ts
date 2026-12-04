import {
  MfaRecoveryError,
  MutationRejectedError,
  type Identifier,
} from '@metamask/mfa-recovery-controller';
import { bytesToHex, sha256 } from '@metamask/utils';
import { createSiweIdentifier } from '../../Engine/controllers/mfa-recovery-controller/auth/identifier-auth-provider';
import { createSrpSiweSigner } from '../../Engine/controllers/mfa-recovery-controller/auth/srp-siwe-signer';
import { MfaRecoveryService } from './mfa-recovery-service';
import { mintLockedAal2Token } from '../lockedApproval';
import { lockedVerificationScope } from '../lockedVerificationScope';

jest.mock('../lockedApproval', () => ({
  mintLockedAal2Token: jest.fn(),
}));
// The real scope is used so the token is visible only while a read runs.
jest.mock('../lockedVerificationScope', () => {
  const { LockedVerificationScope } = jest.requireActual<
    typeof import('../lockedVerificationScope')
  >('../lockedVerificationScope');
  return { lockedVerificationScope: new LockedVerificationScope() };
});
import {
  identifierSessionStore,
  type CachedIdentifierSession,
} from '../identifierSessionCache';
import { IdentifierNotApprovedError } from '../../Engine/controllers/mfa-recovery-controller/errors';
import {
  createMfaRecoveryServiceTestMessenger,
  createTestKeyringController,
  TEST_PRIMARY_ENTROPY_SOURCE_ID,
} from './mfa-recovery-service-test-messenger';

const ADDRESS = '0xAbC';
const SIWE = createSiweIdentifier(ADDRESS);
const AUTH_SIWE = { type: 'siwe', value: '0xdef' } as Identifier;
const PASSKEY: Identifier = {
  type: 'passkey',
  namespace: 'auth.example',
  value: 'credential',
};
const PROVABLE_PASSKEY: Identifier = {
  ...PASSKEY,
  verifier: { rpId: 'auth.example', credentialId: 'credential' },
};
const AUTH_PASSKEY: Identifier = {
  ...PASSKEY,
  verifier: { rpId: 'auth.example' },
};
const SOCIAL: Identifier = {
  type: 'social',
  namespace: 'https://accounts.google.com',
  value: 'google-user',
};
const AUTH_SOCIAL: Identifier = { ...SOCIAL, value: 'auth-social' };
const AUTH_APPLE: Identifier = {
  type: 'social',
  namespace: 'https://appleid.apple.com',
  value: 'auth-apple',
};
const APPLE: Identifier = {
  type: 'social',
  namespace: 'https://appleid.apple.com',
  value: 'apple-user',
};
const RANDOM_BYTE = 7;
const RECOVERY_SECRET = new Uint8Array(32).fill(RANDOM_BYTE);
const REGISTERED_SECRET = new Uint8Array(32).fill(9);
const OPERATION = 'test.operation';

const mockToprfConfig = {
  aal2Audience: 'toprf-aal2-audience',
  authConnectionId: 'toprf-auth-connection',
  groupedAuthConnectionId: 'toprf-grouped-auth-connection',
};
const controllers: Record<string, unknown> = {};

jest.mock('../../Engine/controllers/mfa-recovery-controller/config', () => ({
  RECOVERY_SECRET_LENGTH: 32,
  getToprfRecoveryConfig: () => mockToprfConfig,
}));

const mockLoggerLog = jest.fn();
jest.mock('../../../util/Logger', () => ({
  __esModule: true,
  default: { log: (...args: unknown[]) => mockLoggerLog(...args) },
}));

function createController({
  identifiers = [] as Identifier[],
  authIdentifiers = [AUTH_PASSKEY, AUTH_SOCIAL] as Identifier[],
  phase = 'idle',
  epoch = 3,
  recoverySecretLength = 32,
  isTrusted = async () => true,
}: {
  identifiers?: Identifier[];
  authIdentifiers?: Identifier[];
  phase?: string;
  epoch?: number;
  recoverySecretLength?: number;
  isTrusted?: (identifier: Identifier) => Promise<boolean>;
} = {}) {
  const readSecrets: Uint8Array[] = [];
  let currentEpoch = epoch;
  const state = { identifiers, authIdentifiers };
  const controller = {
    state,
    readSecrets,
    acquireLock: jest.fn().mockResolvedValue(undefined),
    releaseLock: jest.fn().mockResolvedValue(undefined),
    getPhase: jest.fn().mockResolvedValue(phase),
    resume: jest.fn().mockResolvedValue(undefined),
    abort: jest.fn().mockResolvedValue(undefined),
    isTrusted: jest.fn(isTrusted),
    getIdentifiers: jest.fn(async () => ({
      identifiers: state.identifiers,
      epoch: currentEpoch,
      authIdentifiers: state.authIdentifiers,
    })),
    updateIdentifiers: jest.fn(async () => {
      currentEpoch += 1;
    }),
    register: jest.fn().mockResolvedValue(undefined),
    authenticateIdentifier: jest.fn().mockResolvedValue('identifier-session'),
    getRecoverySecret: jest.fn(async () => {
      const recoverySecret = new Uint8Array(recoverySecretLength).fill(9);
      readSecrets.push(recoverySecret);
      return { epoch: 1, recoverySecret };
    }),
  };
  return controller;
}

/** Starts not envelope-managed; `migrateToEnvelope` sets the envelope. */
function createSeedless() {
  const state: {
    envelope?: { v: 1; vaultAuthPubKey: string };
    authConnection?: string;
    userId?: string;
    vault?: string;
  } = { authConnection: 'google', userId: 'google-user', vault: 'vault' };
  return {
    state,
    authenticateForRecovery: jest.fn().mockResolvedValue(undefined),
    runMigrations: jest.fn().mockResolvedValue(false),
    migrateToEnvelope: jest.fn(async (_: { recoverySecret: Uint8Array }) => {
      state.envelope = { v: 1, vaultAuthPubKey: 'pk' };
    }),
  };
}

async function hashSecret(secret: Uint8Array): Promise<string> {
  return bytesToHex(await sha256(secret));
}

/** In-memory stand-in for the persisted hash of the secret this device made. */
function createHashStore(initial: Record<string, string> = {}) {
  const hashes = new Map(Object.entries(initial));
  return {
    hashes,
    save: jest.fn(async (address: string, hash: string) => {
      hashes.set(address, hash);
    }),
    get: jest.fn(async (address: string) => hashes.get(address)),
  };
}

function createService({
  controller = createController(),
  seedless = createSeedless(),
  siweAddress = ADDRESS,
  keyring = createTestKeyringController(),
  hashStore = createHashStore(),
}: {
  controller?: ReturnType<typeof createController>;
  seedless?: ReturnType<typeof createSeedless>;
  /** Stubs `getSiweAddress`; `null` derives it from `keyring`. */
  siweAddress?: string | null;
  keyring?: ReturnType<typeof createTestKeyringController>;
  hashStore?: ReturnType<typeof createHashStore>;
} = {}) {
  const requestMfaApproval = jest.fn(async () => ({ approval: 'aal2-token' }));
  Object.assign(controllers, {
    MfaRecoveryController: controller,
    SeedlessOnboardingController: seedless,
    KeyringController: keyring,
    AuthenticationController: { requestMfaApproval },
  });
  const service = new MfaRecoveryService({
    messenger: createMfaRecoveryServiceTestMessenger(() => controllers),
    recoverySecretHashStore: hashStore,
  });
  if (siweAddress !== null) {
    jest.spyOn(service, 'getSiweAddress').mockResolvedValue(siweAddress);
  }
  return {
    service,
    controller,
    seedless,
    requestMfaApproval,
    hashStore,
  };
}

/** Copies the secret at call time; setup zeroes it afterwards. */
function captureSecrets(
  controller: ReturnType<typeof createController>,
  seedless: ReturnType<typeof createSeedless>,
) {
  const captured: { registered?: Uint8Array; migrated?: Uint8Array } = {};
  controller.register.mockImplementation(async (secret: Uint8Array) => {
    captured.registered = new Uint8Array(secret);
  });
  const migrate = seedless.migrateToEnvelope.getMockImplementation();
  seedless.migrateToEnvelope.mockImplementation(async (params) => {
    captured.migrated = new Uint8Array(params.recoverySecret);
    await migrate?.(params);
  });
  return captured;
}

describe('MfaRecoveryService', () => {
  beforeEach(() => {
    jest
      .spyOn(globalThis.crypto, 'getRandomValues')
      .mockImplementation(<T extends ArrayBufferView | null>(array: T) => {
        (array as unknown as Uint8Array).fill(RANDOM_BYTE);
        return array;
      });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('reads the status through the messenger', () => {
    const seedless = createSeedless();
    const { service } = createService({ seedless });

    expect(service.getStatus()).toBe('NotEnabled');
    seedless.state.envelope = { v: 1, vaultAuthPubKey: 'pk' };
    expect(service.getStatus()).toBe('Enabled');
  });

  describe('getSiweAddress', () => {
    it("derives the address of the primary SRP's message-signing key", async () => {
      const seed = new Uint8Array(64).fill(5);
      const keyring = createTestKeyringController({ seed });
      const { service } = createService({ siweAddress: null, keyring });
      const expectedAddress = await createSrpSiweSigner({
        getSeed: async () => new Uint8Array(seed),
      }).getAddress();

      const address = await service.getSiweAddress();

      expect(address).toBe(expectedAddress);
      expect(keyring.withKeyringV2Unsafe).toHaveBeenCalledWith(
        { id: TEST_PRIMARY_ENTROPY_SOURCE_ID },
        expect.any(Function),
      );
    });

    it('throws primary_account_unavailable while the keyring is locked', async () => {
      const keyring = createTestKeyringController({ isUnlocked: false });
      const { service } = createService({ siweAddress: null, keyring });

      await expect(service.getSiweAddress()).rejects.toMatchObject({
        code: 'primary_account_unavailable',
      });
      expect(keyring.withKeyringV2Unsafe).not.toHaveBeenCalled();
    });
  });

  describe('findEnrolledPasskeyIdentifier', () => {
    it('returns the enrolled passkey with the credential ID', async () => {
      const { service } = createService({
        controller: createController({ identifiers: [SIWE, PASSKEY] }),
      });

      await expect(
        service.findEnrolledPasskeyIdentifier('credential'),
      ).resolves.toStrictEqual(PASSKEY);
    });

    it('returns undefined when Cubist has no passkey with the credential ID', async () => {
      const { service } = createService({
        controller: createController({ identifiers: [SIWE, PASSKEY] }),
      });

      await expect(
        service.findEnrolledPasskeyIdentifier('other-credential'),
      ).resolves.toBeUndefined();
    });
  });

  describe('getUnenrolledPasskeyIdentifiers', () => {
    const OTHER_AUTH_PASSKEY: Identifier = {
      ...AUTH_PASSKEY,
      value: 'other-credential',
    };

    it("returns Auth's passkeys that Cubist does not have", async () => {
      const { service } = createService({
        controller: createController({
          identifiers: [SIWE, PASSKEY],
          authIdentifiers: [AUTH_PASSKEY, OTHER_AUTH_PASSKEY, AUTH_SOCIAL],
        }),
      });

      await expect(
        service.getUnenrolledPasskeyIdentifiers(),
      ).resolves.toStrictEqual([OTHER_AUTH_PASSKEY]);
    });

    it('returns nothing when Cubist has every Auth passkey', async () => {
      const { service } = createService({
        controller: createController({
          identifiers: [SIWE, PASSKEY],
          authIdentifiers: [AUTH_PASSKEY],
        }),
      });

      await expect(
        service.getUnenrolledPasskeyIdentifiers(),
      ).resolves.toStrictEqual([]);
    });

    it('excludes untrusted passkeys returned by Auth', async () => {
      const UNTRUSTED_PASSKEY: Identifier = {
        ...AUTH_PASSKEY,
        value: 'rogue-credential',
      };
      const { service } = createService({
        controller: createController({
          identifiers: [SIWE, PASSKEY],
          authIdentifiers: [
            AUTH_PASSKEY,
            UNTRUSTED_PASSKEY,
            OTHER_AUTH_PASSKEY,
          ],
          isTrusted: async (identifier) =>
            identifier.value !== UNTRUSTED_PASSKEY.value,
        }),
      });

      await expect(
        service.getUnenrolledPasskeyIdentifiers(),
      ).resolves.toStrictEqual([OTHER_AUTH_PASSKEY]);
    });
  });

  describe('prepareRun', () => {
    it('resumes a pending operation before resolving the identifiers', async () => {
      const controller = createController({ phase: 'pending' });
      const { service } = createService({ controller });

      await service.prepareRun();

      expect(controller.resume).toHaveBeenCalledTimes(1);
    });

    it('resumes with the SIWE identifier so an interrupted register can read the secret back', async () => {
      const controller = createController({ phase: 'writing' });
      const { service } = createService({ controller });

      await service.prepareRun();

      expect(controller.resume).toHaveBeenCalledWith(SIWE);
    });

    it('does not resume when no operation is pending', async () => {
      const controller = createController({ phase: 'idle' });
      const { service } = createService({ controller });

      await service.prepareRun();

      expect(controller.resume).not.toHaveBeenCalled();
    });

    it('falls back to the SRP signing key identifier when Auth approves no SIWE identifier', async () => {
      const { service } = createService();

      const { siweIdentifier } = await service.prepareRun();

      expect(siweIdentifier).toStrictEqual(SIWE);
    });

    it("uses Auth's SIWE identifier when it approves one", async () => {
      const { service } = createService({
        controller: createController({ authIdentifiers: [AUTH_SIWE] }),
      });

      const { siweIdentifier } = await service.prepareRun();

      expect(siweIdentifier).toStrictEqual(AUTH_SIWE);
    });

    it('returns the trusted passkey with the verifier the platform sheet needs', async () => {
      const { service } = createService({
        controller: createController({
          authIdentifiers: [AUTH_PASSKEY, AUTH_SOCIAL],
        }),
      });

      const { passkeyIdentifier } = await service.prepareRun();

      expect(passkeyIdentifier).toStrictEqual(PROVABLE_PASSKEY);
    });

    it('skips untrusted passkeys', async () => {
      const untrusted: Identifier = { ...AUTH_PASSKEY, value: 'rogue' };
      const { service } = createService({
        controller: createController({
          authIdentifiers: [untrusted, AUTH_PASSKEY],
          isTrusted: async (identifier) => identifier.value !== 'rogue',
        }),
      });

      const { passkeyIdentifier } = await service.prepareRun();

      expect(passkeyIdentifier).toStrictEqual(PROVABLE_PASSKEY);
    });

    it('throws IdentifierNotApprovedError only when the passkey is read and none is approved', async () => {
      const { service } = createService({
        controller: createController({ authIdentifiers: [AUTH_SOCIAL] }),
      });

      const run = await service.prepareRun();

      expect(run.siweIdentifier).toStrictEqual(SIWE);
      expect(() => run.passkeyIdentifier).toThrow(IdentifierNotApprovedError);
    });

    it('does not resolve a passkey that Auth approved but is not trusted', async () => {
      const { service } = createService({
        controller: createController({
          authIdentifiers: [AUTH_PASSKEY],
          isTrusted: async () => false,
        }),
      });

      const run = await service.prepareRun();

      expect(() => run.passkeyIdentifier).toThrow(IdentifierNotApprovedError);
    });
  });

  describe('vault password methods', () => {
    it('forwards recovery and password calls to the seedless controller', async () => {
      const seedless = Object.assign(createSeedless(), {
        recoverWithRecoverySecret: jest.fn().mockResolvedValue(['secret']),
        resetPasswordWithVaultKeys: jest.fn().mockResolvedValue(undefined),
      });
      const { service } = createService({ seedless });

      await expect(
        service.recoverWithRecoverySecret(RECOVERY_SECRET, 'local-password'),
      ).resolves.toStrictEqual(['secret']);
      await service.resetGlobalPassword('new-password');

      expect(seedless.recoverWithRecoverySecret).toHaveBeenCalledWith({
        recoverySecret: RECOVERY_SECRET,
        password: 'local-password',
      });
      expect(seedless.resetPasswordWithVaultKeys).toHaveBeenCalledWith({
        newPassword: 'new-password',
      });
    });

    it('fetches the secrets with the cached key, passing no password', async () => {
      const seedless = Object.assign(createSeedless(), {
        fetchAllSecretData: jest.fn().mockResolvedValue(['secret']),
      });
      const { service } = createService({ seedless });

      await expect(service.fetchSecretsWithCachedKey()).resolves.toStrictEqual([
        'secret',
      ]);

      expect(seedless.fetchAllSecretData).toHaveBeenCalledWith();
    });
  });

  it('creates a random Recovery Secret', () => {
    const { service } = createService();

    expect(service.createRecoverySecret()).toStrictEqual(RECOVERY_SECRET);
  });

  describe('mintAal2Token', () => {
    it('mints the aal2 token for the configured TOPRF audience with the flow operation', async () => {
      const { service, requestMfaApproval } = createService();

      await expect(service.mintAal2Token(OPERATION)).resolves.toBe(
        'aal2-token',
      );

      expect(requestMfaApproval).toHaveBeenCalledWith({
        requestHash: `0x${'07'.repeat(32)}`,
        audiences: [mockToprfConfig.aal2Audience],
        requireVerification: true,
        includeIdentifiers: false,
        reason: { operation: OPERATION },
      });
    });
  });

  describe('getStatus', () => {
    it('is NotEnabled until the vault is envelope-managed', async () => {
      const { service } = createService({
        controller: createController({ epoch: 0 }),
      });

      expect(service.getStatus()).toBe('NotEnabled');
      await service.setup({ approvalOperation: OPERATION });
      expect(service.getStatus()).toBe('Enabled');
    });
  });

  describe('readRecoverySecret', () => {
    it('authenticates the identifier and reads the secret with its session', async () => {
      const { service, controller } = createService();

      const result = await service.readRecoverySecret(SIWE);

      expect(controller.authenticateIdentifier).toHaveBeenCalledWith(SIWE);
      expect(controller.getRecoverySecret).toHaveBeenCalledWith(
        'identifier-session',
      );
      expect(result).toStrictEqual({
        epoch: 1,
        recoverySecret: REGISTERED_SECRET,
      });
    });

    it("returns a copy and zeroes the controller's buffer", async () => {
      const { service, controller } = createService();

      const { recoverySecret } = await service.readRecoverySecret(SIWE);

      const [controllerSecret] = controller.readSecrets;
      expect(recoverySecret).not.toBe(controllerSecret);
      expect(controllerSecret).toStrictEqual(new Uint8Array(32));
    });

    it('throws recovery_secret_invalid for a secret of the wrong length and zeroes it', async () => {
      const controller = createController({ recoverySecretLength: 16 });
      const { service } = createService({ controller });

      await expect(service.readRecoverySecret(SIWE)).rejects.toMatchObject({
        code: 'recovery_secret_invalid',
      });
      expect(controller.readSecrets[0]).toStrictEqual(new Uint8Array(16));
    });

    it('zeroes the session ephemeralPrivateKey on success and on error', async () => {
      const { service, controller } = createService();
      const keyOnSuccess = new Uint8Array(32).fill(0xab);
      controller.authenticateIdentifier.mockResolvedValueOnce({
        ephemeralPrivateKey: keyOnSuccess,
      });

      await service.readRecoverySecret(SIWE);

      expect(keyOnSuccess).toStrictEqual(new Uint8Array(32));

      const keyOnError = new Uint8Array(32).fill(0xcd);
      controller.authenticateIdentifier.mockResolvedValueOnce({
        ephemeralPrivateKey: keyOnError,
      });
      controller.getRecoverySecret.mockRejectedValueOnce(
        new Error('escrow down'),
      );

      await expect(service.readRecoverySecret(SIWE)).rejects.toThrow(
        'escrow down',
      );
      expect(keyOnError).toStrictEqual(new Uint8Array(32));
    });
  });

  describe('readRecoverySecret with a cached social session', () => {
    const cacheSocialSession = (): CachedIdentifierSession => {
      const session = {
        token: {
          identifier: SOCIAL,
          notAfter: Math.floor(Date.now() / 1000) + 300,
        },
        requestId: 'request-id',
      };
      identifierSessionStore.set(session as unknown as CachedIdentifierSession);
      return session as unknown as CachedIdentifierSession;
    };

    beforeEach(() => {
      identifierSessionStore.clear();
    });

    afterEach(() => {
      identifierSessionStore.clear();
    });

    it('reads the secret with the cached session instead of logging in again', async () => {
      const { service, controller } = createService();
      const cachedSession = cacheSocialSession();

      const result = await service.readRecoverySecret(SOCIAL);

      expect(controller.authenticateIdentifier).not.toHaveBeenCalled();
      expect(controller.getRecoverySecret).toHaveBeenCalledWith(cachedSession);
      expect(result.epoch).toBe(1);
    });

    it('logs in again when no cached session proves the identifier', async () => {
      const { service, controller } = createService();

      await service.readRecoverySecret(SOCIAL);

      expect(controller.authenticateIdentifier).toHaveBeenCalledWith(SOCIAL);
      expect(controller.getRecoverySecret).toHaveBeenCalledWith(
        'identifier-session',
      );
    });

    it('does not use a cached social session for a SIWE identifier', async () => {
      const { service, controller } = createService();
      cacheSocialSession();

      await service.readRecoverySecret(SIWE);

      expect(controller.authenticateIdentifier).toHaveBeenCalledWith(SIWE);
    });

    it('does not use a cached social session for a different account with the same issuer', async () => {
      const { service, controller } = createService();
      const cachedSession = cacheSocialSession();
      const otherSocial = { ...SOCIAL, value: 'other-user' };

      await service.readRecoverySecret(otherSocial);

      expect(controller.authenticateIdentifier).toHaveBeenCalledWith(
        otherSocial,
      );
      expect(controller.getRecoverySecret).not.toHaveBeenCalledWith(
        cachedSession,
      );
      expect(controller.getRecoverySecret).toHaveBeenCalledWith(
        'identifier-session',
      );
    });

    it('drops a stale cached session and retries once with a fresh login', async () => {
      const { service, controller } = createService();
      cacheSocialSession();
      controller.getRecoverySecret.mockRejectedValueOnce(
        new MfaRecoveryError(
          'Invalid identifier session',
          'invalid_identifier_session',
        ),
      );

      const result = await service.readRecoverySecret(SOCIAL);

      expect(controller.authenticateIdentifier).toHaveBeenCalledTimes(1);
      expect(controller.authenticateIdentifier).toHaveBeenCalledWith(SOCIAL);
      expect(controller.getRecoverySecret).toHaveBeenLastCalledWith(
        'identifier-session',
      );
      expect(result.epoch).toBe(1);
      expect(identifierSessionStore.get(SOCIAL)).toBeUndefined();
    });

    it('propagates a network error from the cached read without logging in again', async () => {
      const { service, controller } = createService();
      cacheSocialSession();
      const networkError = new Error('network down');
      controller.getRecoverySecret.mockRejectedValueOnce(networkError);

      await expect(service.readRecoverySecret(SOCIAL)).rejects.toBe(
        networkError,
      );

      expect(controller.authenticateIdentifier).not.toHaveBeenCalled();
      expect(identifierSessionStore.get(SOCIAL)).toBeDefined();
    });

    it('propagates an approval error from the cached read without logging in again', async () => {
      const { service, controller } = createService();
      cacheSocialSession();
      const approvalError = new MfaRecoveryError(
        'Unable to authorize every escrow',
        'identifier_auth_failed',
      );
      controller.getRecoverySecret.mockRejectedValueOnce(approvalError);

      await expect(service.readRecoverySecret(SOCIAL)).rejects.toBe(
        approvalError,
      );

      expect(controller.authenticateIdentifier).not.toHaveBeenCalled();
      expect(identifierSessionStore.get(SOCIAL)).toBeDefined();
    });

    it('drops the cached session without logging in again when the escrow read fails', async () => {
      const { service, controller } = createService();
      cacheSocialSession();
      const readError = new MfaRecoveryError(
        'No escrow returned a recovery secret',
        'read_failed',
      );
      controller.getRecoverySecret.mockRejectedValueOnce(readError);

      await expect(service.readRecoverySecret(SOCIAL)).rejects.toBe(readError);

      expect(controller.authenticateIdentifier).not.toHaveBeenCalled();
      expect(identifierSessionStore.get(SOCIAL)).toBeUndefined();
    });

    it('rethrows the fresh login error and logs the original stale-session error', async () => {
      const { service, controller } = createService();
      cacheSocialSession();
      const staleError = new MfaRecoveryError(
        'Invalid identifier session',
        'invalid_identifier_session',
      );
      const loginError = new Error('login cancelled');
      controller.getRecoverySecret.mockRejectedValueOnce(staleError);
      controller.authenticateIdentifier.mockRejectedValueOnce(loginError);

      await expect(service.readRecoverySecret(SOCIAL)).rejects.toBe(loginError);

      expect(mockLoggerLog).toHaveBeenCalledWith(staleError, expect.anything());
      expect(identifierSessionStore.get(SOCIAL)).toBeUndefined();
    });
  });

  describe('openRecoverySession', () => {
    it('authenticates with the configured TOPRF connection and an aal2 token', async () => {
      const { service, seedless } = createService();

      await service.openRecoverySession(OPERATION);

      expect(seedless.authenticateForRecovery).toHaveBeenCalledWith({
        aal2Token: 'aal2-token',
        authConnectionId: mockToprfConfig.authConnectionId,
        groupedAuthConnectionId: mockToprfConfig.groupedAuthConnectionId,
      });
    });
  });

  describe('recoverLockedVault', () => {
    const LOCKED_PASSWORD = 'generated-password';
    const VERIFICATION_TOKEN = 'verification-token';

    const cacheSocialSession = (): CachedIdentifierSession => {
      const session = {
        token: {
          identifier: SOCIAL,
          notAfter: Math.floor(Date.now() / 1000) + 300,
        },
        requestId: 'request-id',
        ephemeralPrivateKey: new Uint8Array(32).fill(7),
      } as unknown as CachedIdentifierSession;
      identifierSessionStore.set(session);
      return session;
    };

    beforeEach(() => {
      identifierSessionStore.clear();
      jest.mocked(mintLockedAal2Token).mockReset();
      jest.mocked(mintLockedAal2Token).mockResolvedValue('minted-aal2');
    });

    afterEach(() => {
      identifierSessionStore.clear();
    });

    it('prefeches the escrow secret and recoverLockedVault reuses it without a second escrow read', async () => {
      const controller = createController({
        identifiers: [SOCIAL],
        authIdentifiers: [SOCIAL],
      });
      const restoredSecrets = [{ type: 'mnemonic', data: new Uint8Array([9]) }];
      const seedless = Object.assign(createSeedless(), {
        recoverWithRecoverySecret: jest.fn().mockResolvedValue(restoredSecrets),
      });
      const { service } = createService({ controller, seedless });
      cacheSocialSession();

      service.prefetchLockedVaultRecovery(VERIFICATION_TOKEN);

      await expect(
        service.recoverLockedVault({
          password: LOCKED_PASSWORD,
          verificationAccessToken: VERIFICATION_TOKEN,
        }),
      ).resolves.toBe(restoredSecrets);

      // Prefetch + take: a single escrow read, then aal2/auth/SSS on submit.
      expect(controller.getRecoverySecret).toHaveBeenCalledTimes(1);
      expect(mintLockedAal2Token).toHaveBeenCalledTimes(1);
      expect(seedless.authenticateForRecovery).toHaveBeenCalledTimes(1);
      expect(seedless.recoverWithRecoverySecret).toHaveBeenCalledTimes(1);
    });

    it('falls back to a live escrow read after cancelLockedVaultRecoveryPrefetch', async () => {
      const controller = createController({
        identifiers: [SOCIAL],
        authIdentifiers: [SOCIAL],
      });
      const seedless = Object.assign(createSeedless(), {
        recoverWithRecoverySecret: jest.fn().mockResolvedValue([]),
      });
      const { service } = createService({ controller, seedless });
      cacheSocialSession();

      service.prefetchLockedVaultRecovery(VERIFICATION_TOKEN);
      service.cancelLockedVaultRecoveryPrefetch();

      await expect(
        service.recoverLockedVault({
          password: LOCKED_PASSWORD,
          verificationAccessToken: VERIFICATION_TOKEN,
        }),
      ).resolves.toStrictEqual([]);

      // Prefetch may have started a read; cancel discards it; recover reads again.
      expect(controller.getRecoverySecret.mock.calls.length).toBeGreaterThan(0);
      expect(seedless.recoverWithRecoverySecret).toHaveBeenCalledTimes(1);
    });

    it('returns false without contacting the escrow or minting when there is no verification token', async () => {
      const controller = createController({
        identifiers: [SOCIAL],
        authIdentifiers: [SOCIAL],
      });
      const seedless = Object.assign(createSeedless(), {
        recoverWithRecoverySecret: jest.fn().mockResolvedValue([]),
      });
      const { service } = createService({ controller, seedless });
      cacheSocialSession();

      await expect(
        service.recoverLockedVault({
          password: LOCKED_PASSWORD,
          verificationAccessToken: null,
        }),
      ).resolves.toBeNull();

      expect(controller.getRecoverySecret).not.toHaveBeenCalled();
      expect(mintLockedAal2Token).not.toHaveBeenCalled();
      expect(seedless.recoverWithRecoverySecret).not.toHaveBeenCalled();
    });

    it('returns false without contacting the escrow when no cached session applies', async () => {
      const controller = createController({
        identifiers: [SOCIAL],
        authIdentifiers: [SOCIAL],
      });
      const seedless = Object.assign(createSeedless(), {
        recoverWithRecoverySecret: jest.fn().mockResolvedValue([]),
      });
      const { service } = createService({ controller, seedless });

      await expect(
        service.recoverLockedVault({
          password: LOCKED_PASSWORD,
          verificationAccessToken: VERIFICATION_TOKEN,
        }),
      ).resolves.toBeNull();

      expect(controller.getRecoverySecret).not.toHaveBeenCalled();
      expect(controller.authenticateIdentifier).not.toHaveBeenCalled();
      expect(mintLockedAal2Token).not.toHaveBeenCalled();
      expect(seedless.recoverWithRecoverySecret).not.toHaveBeenCalled();
    });

    it('reads the secret with the cached Google session when Apple is approved and listed first', async () => {
      const controller = createController({
        identifiers: [APPLE, SOCIAL],
        authIdentifiers: [APPLE, SOCIAL],
      });
      const seedless = Object.assign(createSeedless(), {
        recoverWithRecoverySecret: jest.fn().mockResolvedValue([]),
      });
      const { service } = createService({ controller, seedless });
      const session = cacheSocialSession();

      await service.recoverLockedVault({
        password: LOCKED_PASSWORD,
        verificationAccessToken: VERIFICATION_TOKEN,
      });

      expect(controller.getRecoverySecret).toHaveBeenCalledTimes(1);
      expect(controller.getRecoverySecret).toHaveBeenCalledWith(session);
    });

    it('uses the cached social session without listing identifiers (avoids all-escrow health check)', async () => {
      // Cubist may list a different social user first; locked recovery trusts the
      // MFA-bound session instead of getIdentifiers (which requires every escrow).
      const otherSocial = { ...SOCIAL, value: 'other-user' };
      const controller = createController({
        identifiers: [otherSocial],
        authIdentifiers: [otherSocial],
      });
      const seedless = Object.assign(createSeedless(), {
        recoverWithRecoverySecret: jest.fn().mockResolvedValue([]),
      });
      const { service } = createService({ controller, seedless });
      const session = cacheSocialSession();

      await service.recoverLockedVault({
        password: LOCKED_PASSWORD,
        verificationAccessToken: VERIFICATION_TOKEN,
      });

      expect(controller.getIdentifiers).not.toHaveBeenCalled();
      expect(controller.getRecoverySecret).toHaveBeenCalledWith(session);
      expect(seedless.recoverWithRecoverySecret).toHaveBeenCalledTimes(1);
    });

    it('reads the secret with the cached session, mints with the verification token, and recovers the vault', async () => {
      const controller = createController({
        identifiers: [SOCIAL],
        authIdentifiers: [SOCIAL],
      });
      const recoveredSecrets: Uint8Array[] = [];
      const restoredSecrets = [{ type: 'mnemonic', data: new Uint8Array([1]) }];
      const seedless = Object.assign(createSeedless(), {
        // Copy at call time: the service zeroes its secret once recovery settles.
        recoverWithRecoverySecret: jest.fn(
          async (params: { recoverySecret: Uint8Array; password: string }) => {
            recoveredSecrets.push(new Uint8Array(params.recoverySecret));
            return restoredSecrets;
          },
        ),
      });
      const { service, requestMfaApproval } = createService({
        controller,
        seedless,
      });
      const cachedSession = cacheSocialSession();

      await expect(
        service.recoverLockedVault({
          password: LOCKED_PASSWORD,
          verificationAccessToken: VERIFICATION_TOKEN,
        }),
      ).resolves.toBe(restoredSecrets);

      expect(controller.authenticateIdentifier).not.toHaveBeenCalled();
      expect(controller.getRecoverySecret).toHaveBeenCalledWith(cachedSession);
      expect(mintLockedAal2Token).toHaveBeenCalledWith({
        accessToken: VERIFICATION_TOKEN,
        requestHash: expect.stringMatching(/^0x[0-9a-f]+$/u),
        audience: mockToprfConfig.aal2Audience,
      });
      // The approval goes through the verification token, not the keyring-bound controller call.
      expect(requestMfaApproval).not.toHaveBeenCalled();
      expect(seedless.authenticateForRecovery).toHaveBeenCalledWith({
        aal2Token: 'minted-aal2',
        authConnectionId: mockToprfConfig.authConnectionId,
        groupedAuthConnectionId: mockToprfConfig.groupedAuthConnectionId,
      });
      expect(recoveredSecrets).toStrictEqual([REGISTERED_SECRET]);
      expect(seedless.recoverWithRecoverySecret).toHaveBeenCalledWith(
        expect.objectContaining({ password: LOCKED_PASSWORD }),
      );
    });

    it('answers the secret read with the verification token only while it runs', async () => {
      const controller = createController({
        identifiers: [SOCIAL],
        authIdentifiers: [SOCIAL],
      });
      const seedless = Object.assign(createSeedless(), {
        recoverWithRecoverySecret: jest.fn().mockResolvedValue([]),
      });
      const { service } = createService({ controller, seedless });
      cacheSocialSession();
      const getRecoverySecret =
        controller.getRecoverySecret as unknown as jest.Mock<
          Promise<unknown>,
          [unknown]
        >;
      const read = getRecoverySecret.getMockImplementation() as (
        session: unknown,
      ) => Promise<unknown>;
      let tokenDuringRead: string | null = null;
      getRecoverySecret.mockImplementationOnce(async (session: unknown) => {
        tokenDuringRead = lockedVerificationScope.current();
        return await read(session);
      });

      await service.recoverLockedVault({
        password: LOCKED_PASSWORD,
        verificationAccessToken: VERIFICATION_TOKEN,
      });

      expect(controller.getIdentifiers).not.toHaveBeenCalled();
      expect(tokenDuringRead).toBe(VERIFICATION_TOKEN);
      expect(lockedVerificationScope.current()).toBeNull();
    });

    it('clears the cached session after a successful recovery', async () => {
      const controller = createController({
        identifiers: [SOCIAL],
        authIdentifiers: [SOCIAL],
      });
      const seedless = Object.assign(createSeedless(), {
        recoverWithRecoverySecret: jest.fn().mockResolvedValue([]),
      });
      const { service } = createService({ controller, seedless });
      const session = cacheSocialSession();

      await service.recoverLockedVault({
        password: LOCKED_PASSWORD,
        verificationAccessToken: VERIFICATION_TOKEN,
      });

      expect(identifierSessionStore.get(SOCIAL)).toBeUndefined();
      expect(session.ephemeralPrivateKey).toStrictEqual(new Uint8Array(32));
    });

    it('keeps the cached session when the recovery fails after the read', async () => {
      const controller = createController({
        identifiers: [SOCIAL],
        authIdentifiers: [SOCIAL],
      });
      jest
        .mocked(mintLockedAal2Token)
        .mockRejectedValue(new Error('aal2_required'));
      const { service } = createService({ controller });
      const session = cacheSocialSession();

      await expect(
        service.recoverLockedVault({
          password: LOCKED_PASSWORD,
          verificationAccessToken: VERIFICATION_TOKEN,
        }),
      ).rejects.toThrow('aal2_required');

      expect(identifierSessionStore.get(SOCIAL)).toBe(session);
    });

    it('zeroes both the escrow secret and the copy when recovery fails, then rethrows', async () => {
      const controller = createController({
        identifiers: [SOCIAL],
        authIdentifiers: [SOCIAL],
      });
      const seedless = Object.assign(createSeedless(), {
        recoverWithRecoverySecret: jest
          .fn()
          .mockRejectedValue(new Error('recover failed')),
      });
      const { service } = createService({ controller, seedless });
      cacheSocialSession();

      await expect(
        service.recoverLockedVault({
          password: LOCKED_PASSWORD,
          verificationAccessToken: VERIFICATION_TOKEN,
        }),
      ).rejects.toThrow('recover failed');

      expect(controller.readSecrets[0]).toStrictEqual(new Uint8Array(32));
      const [recoverCall] = seedless.recoverWithRecoverySecret.mock.calls;
      expect(recoverCall[0].recoverySecret).toStrictEqual(new Uint8Array(32));
    });

    it('zeroes the escrow secret and rethrows when the approval mint is rejected', async () => {
      const controller = createController({
        identifiers: [SOCIAL],
        authIdentifiers: [SOCIAL],
      });
      jest
        .mocked(mintLockedAal2Token)
        .mockRejectedValue(new Error('aal2_required'));
      const seedless = Object.assign(createSeedless(), {
        recoverWithRecoverySecret: jest.fn().mockResolvedValue([]),
      });
      const { service } = createService({ controller, seedless });
      cacheSocialSession();

      await expect(
        service.recoverLockedVault({
          password: LOCKED_PASSWORD,
          verificationAccessToken: VERIFICATION_TOKEN,
        }),
      ).rejects.toThrow('aal2_required');

      expect(controller.readSecrets[0]).toStrictEqual(new Uint8Array(32));
      expect(seedless.authenticateForRecovery).not.toHaveBeenCalled();
      expect(seedless.recoverWithRecoverySecret).not.toHaveBeenCalled();
    });

    it('rejects a wrong-length escrow secret before minting or recovering', async () => {
      const controller = createController({
        identifiers: [SOCIAL],
        authIdentifiers: [SOCIAL],
        recoverySecretLength: 16,
      });
      const seedless = Object.assign(createSeedless(), {
        recoverWithRecoverySecret: jest.fn().mockResolvedValue([]),
      });
      const { service } = createService({ controller, seedless });
      cacheSocialSession();

      await expect(
        service.recoverLockedVault({
          password: LOCKED_PASSWORD,
          verificationAccessToken: VERIFICATION_TOKEN,
        }),
      ).rejects.toMatchObject({ code: 'recovery_secret_invalid' });

      expect(controller.readSecrets[0]).toStrictEqual(new Uint8Array(16));
      expect(mintLockedAal2Token).not.toHaveBeenCalled();
      expect(seedless.recoverWithRecoverySecret).not.toHaveBeenCalled();
    });

    it('does not log in again when the cached session read fails', async () => {
      const controller = createController({
        identifiers: [SOCIAL],
        authIdentifiers: [SOCIAL],
      });
      controller.getRecoverySecret.mockRejectedValueOnce(
        new Error('session rejected'),
      );
      const seedless = Object.assign(createSeedless(), {
        recoverWithRecoverySecret: jest.fn().mockResolvedValue([]),
      });
      const { service } = createService({ controller, seedless });
      cacheSocialSession();

      await expect(
        service.recoverLockedVault({
          password: LOCKED_PASSWORD,
          verificationAccessToken: VERIFICATION_TOKEN,
        }),
      ).rejects.toThrow('session rejected');

      expect(controller.authenticateIdentifier).not.toHaveBeenCalled();
      expect(mintLockedAal2Token).not.toHaveBeenCalled();
      expect(seedless.recoverWithRecoverySecret).not.toHaveBeenCalled();
    });

    it('returns null and drops the cached session when the controller rejects it as stale', async () => {
      const controller = createController({
        identifiers: [SOCIAL],
        authIdentifiers: [SOCIAL],
      });
      controller.getRecoverySecret.mockRejectedValueOnce(
        new MfaRecoveryError(
          'Invalid identifier session',
          'invalid_identifier_session',
        ),
      );
      const seedless = Object.assign(createSeedless(), {
        recoverWithRecoverySecret: jest.fn().mockResolvedValue([]),
      });
      const { service } = createService({ controller, seedless });
      cacheSocialSession();

      await expect(
        service.recoverLockedVault({
          password: LOCKED_PASSWORD,
          verificationAccessToken: VERIFICATION_TOKEN,
        }),
      ).resolves.toBeNull();

      expect(identifierSessionStore.get(SOCIAL)).toBeUndefined();
      expect(controller.authenticateIdentifier).not.toHaveBeenCalled();
      expect(mintLockedAal2Token).not.toHaveBeenCalled();
      expect(seedless.recoverWithRecoverySecret).not.toHaveBeenCalled();
    });

    it('drops the cached session and rethrows when the controller reports a read failure', async () => {
      const controller = createController({
        identifiers: [SOCIAL],
        authIdentifiers: [SOCIAL],
      });
      controller.getRecoverySecret.mockRejectedValueOnce(
        new MfaRecoveryError('Escrow read failed', 'read_failed'),
      );
      const { service } = createService({ controller });
      cacheSocialSession();

      await expect(
        service.recoverLockedVault({
          password: LOCKED_PASSWORD,
          verificationAccessToken: VERIFICATION_TOKEN,
        }),
      ).rejects.toThrow('Escrow read failed');

      expect(identifierSessionStore.get(SOCIAL)).toBeUndefined();
      expect(mintLockedAal2Token).not.toHaveBeenCalled();
    });

    it('returns null when there is no cached social session', async () => {
      const controller = createController({
        identifiers: [APPLE],
        authIdentifiers: [APPLE],
      });
      const seedless = Object.assign(createSeedless(), {
        recoverWithRecoverySecret: jest.fn().mockResolvedValue([]),
      });
      const { service } = createService({ controller, seedless });
      mockLoggerLog.mockClear();

      await expect(
        service.recoverLockedVault({
          password: LOCKED_PASSWORD,
          verificationAccessToken: VERIFICATION_TOKEN,
        }),
      ).resolves.toBeNull();

      expect(controller.getIdentifiers).not.toHaveBeenCalled();
      expect(controller.getRecoverySecret).not.toHaveBeenCalled();
      expect(mockLoggerLog).toHaveBeenCalledWith(
        'MfaRecovery locked recovery skipped: no usable social session',
        { hasCachedIdentifier: false },
      );
    });
  });

  describe('findRecoveryIdentifier', () => {
    it("returns the enrolled passkey as Auth's copy with its verifier for the passkey type", async () => {
      const controller = createController({
        identifiers: [SIWE, PASSKEY, SOCIAL],
        authIdentifiers: [PASSKEY, SOCIAL],
      });
      const { service } = createService({ controller });

      await expect(
        service.findRecoveryIdentifier({
          identifierType: 'passkey',
          canProveSocialIdentifier: true,
        }),
      ).resolves.toStrictEqual(PROVABLE_PASSKEY);
    });

    it('returns null for the passkey type when only social is approved', async () => {
      const controller = createController({
        identifiers: [SIWE, PASSKEY, SOCIAL],
        authIdentifiers: [SOCIAL],
      });
      const { service } = createService({ controller });

      await expect(
        service.findRecoveryIdentifier({
          identifierType: 'passkey',
          canProveSocialIdentifier: true,
        }),
      ).resolves.toBeNull();
    });

    it('returns the approved social identifier for the social type', async () => {
      const controller = createController({
        identifiers: [SIWE, PASSKEY, SOCIAL],
        authIdentifiers: [PASSKEY, SOCIAL],
      });
      const { service } = createService({ controller });

      await expect(
        service.findRecoveryIdentifier({
          identifierType: 'social',
          canProveSocialIdentifier: true,
        }),
      ).resolves.toBe(SOCIAL);
    });

    it('returns null for the social type when the social login cannot be proven', async () => {
      const controller = createController({
        identifiers: [SIWE, SOCIAL],
        authIdentifiers: [SOCIAL],
      });
      const { service } = createService({ controller });

      await expect(
        service.findRecoveryIdentifier({
          identifierType: 'social',
          canProveSocialIdentifier: false,
        }),
      ).resolves.toBeNull();
    });

    it('returns null for the social type when only a passkey is approved', async () => {
      const controller = createController({
        identifiers: [SIWE, PASSKEY, SOCIAL],
        authIdentifiers: [PASSKEY],
      });
      const { service } = createService({ controller });

      await expect(
        service.findRecoveryIdentifier({
          identifierType: 'social',
          canProveSocialIdentifier: true,
        }),
      ).resolves.toBeNull();
    });

    it('returns the preferred social identifier even when another approved social identifier comes first', async () => {
      const controller = createController({
        identifiers: [APPLE, SOCIAL],
        authIdentifiers: [APPLE, SOCIAL],
      });
      const { service } = createService({ controller });

      await expect(
        service.findRecoveryIdentifier({
          identifierType: 'social',
          canProveSocialIdentifier: true,
          preferred: SOCIAL,
        }),
      ).resolves.toBe(SOCIAL);
    });

    it('returns null for the social type when the preferred identifier is not approved', async () => {
      const controller = createController({
        identifiers: [APPLE, SOCIAL],
        authIdentifiers: [APPLE],
      });
      const { service } = createService({ controller });

      await expect(
        service.findRecoveryIdentifier({
          identifierType: 'social',
          canProveSocialIdentifier: true,
          preferred: SOCIAL,
        }),
      ).resolves.toBeNull();
    });

    it('returns null for each type when nothing enrolled is approved', async () => {
      const controller = createController({
        identifiers: [SIWE],
        authIdentifiers: [PASSKEY, SOCIAL],
      });
      const { service } = createService({ controller });

      await expect(
        service.findRecoveryIdentifier({
          identifierType: 'passkey',
          canProveSocialIdentifier: true,
        }),
      ).resolves.toBeNull();
      await expect(
        service.findRecoveryIdentifier({
          identifierType: 'social',
          canProveSocialIdentifier: true,
        }),
      ).resolves.toBeNull();
    });
  });

  describe('setup', () => {
    function createSetupService(
      options: Parameters<typeof createService>[0] = {},
    ) {
      return createService({
        controller: createController({ epoch: 0 }),
        ...options,
      });
    }

    it('returns already_enabled when the vault is sealed', async () => {
      const seedless = createSeedless();
      seedless.state.envelope = { v: 1, vaultAuthPubKey: 'pk' };
      const { service, controller } = createSetupService({
        seedless,
      });

      await expect(
        service.setup({ approvalOperation: OPERATION }),
      ).resolves.toBe('already_enabled');
      expect(controller.getIdentifiers).not.toHaveBeenCalled();
      expect(controller.register).not.toHaveBeenCalled();
    });

    it('returns already_enabled when the vault is sealed while waiting for the lock', async () => {
      const seedless = createSeedless();
      const { service, controller } = createSetupService({ seedless });
      controller.acquireLock.mockImplementationOnce(async () => {
        seedless.state.envelope = { v: 1, vaultAuthPubKey: 'pk' };
      });

      await expect(
        service.setup({ approvalOperation: OPERATION }),
      ).resolves.toBe('already_enabled');
      expect(controller.getIdentifiers).not.toHaveBeenCalled();
      expect(controller.register).not.toHaveBeenCalled();
      expect(seedless.migrateToEnvelope).not.toHaveBeenCalled();
      expect(controller.releaseLock).toHaveBeenCalledTimes(1);
    });

    it('rejects an overlapping setup call while the first is still in progress', async () => {
      const seedless = createSeedless();
      const hashStore = createHashStore();
      const { service, controller } = createSetupService({
        seedless,
        hashStore,
      });
      let notifyRegisterEntered!: () => void;
      const registerEntered = new Promise<void>((resolve) => {
        notifyRegisterEntered = resolve;
      });
      let releaseRegister!: () => void;
      const registerGate = new Promise<void>((resolve) => {
        releaseRegister = resolve;
      });
      controller.register.mockImplementationOnce(async () => {
        notifyRegisterEntered();
        await registerGate;
      });

      const first = service.setup({ approvalOperation: OPERATION });
      await registerEntered;

      await expect(
        service.setup({ approvalOperation: OPERATION }),
      ).rejects.toMatchObject({ code: 'setup_in_progress' });

      expect(controller.acquireLock).toHaveBeenCalledTimes(1);
      expect(controller.getIdentifiers).toHaveBeenCalledTimes(1);
      expect(hashStore.save).toHaveBeenCalledTimes(1);
      expect(controller.register).toHaveBeenCalledTimes(1);

      releaseRegister();
      await expect(first).resolves.toBe('enabled');

      expect(hashStore.save).toHaveBeenCalledTimes(1);
      expect(controller.register).toHaveBeenCalledTimes(1);
      expect(seedless.migrateToEnvelope).toHaveBeenCalledTimes(1);
      expect(controller.releaseLock).toHaveBeenCalledTimes(1);
    });

    it('preserves the saved secret hash across overlapping setup calls when the first fails before sealing', async () => {
      let nextRandomByte = 1;
      jest
        .spyOn(globalThis.crypto, 'getRandomValues')
        .mockImplementation(
          <BufferView extends ArrayBufferView | null>(array: BufferView) => {
            (array as unknown as Uint8Array).fill(nextRandomByte);
            nextRandomByte += 1;
            return array;
          },
        );

      const seedless = createSeedless();
      const hashStore = createHashStore();
      const controller = createController({ epoch: 0 });
      let escrowEpoch = 0;
      let escrowSecret = new Uint8Array(0);
      controller.getIdentifiers.mockImplementation(async () => ({
        identifiers: controller.state.identifiers,
        epoch: escrowEpoch,
        authIdentifiers: controller.state.authIdentifiers,
      }));
      controller.getRecoverySecret.mockImplementation(async () => ({
        epoch: escrowEpoch,
        recoverySecret: new Uint8Array(escrowSecret),
      }));

      let notifyRegisterEntered!: () => void;
      const registerEntered = new Promise<void>((resolve) => {
        notifyRegisterEntered = resolve;
      });
      let releaseRegister!: () => void;
      const registerGate = new Promise<void>((resolve) => {
        releaseRegister = resolve;
      });
      controller.register.mockImplementationOnce(
        async (secret: Uint8Array, identifiers: Identifier[]) => {
          escrowSecret = new Uint8Array(secret);
          escrowEpoch = 1;
          controller.state.identifiers = identifiers;
          notifyRegisterEntered();
          await registerGate;
        },
      );

      const interruptError = new Error('interrupted before sealing');
      let sealedSecret: Uint8Array | undefined;
      seedless.migrateToEnvelope
        .mockRejectedValueOnce(interruptError)
        .mockImplementationOnce(async ({ recoverySecret }) => {
          sealedSecret = new Uint8Array(recoverySecret);
          seedless.state.envelope = { v: 1, vaultAuthPubKey: 'pk' };
        });

      const { service } = createSetupService({
        controller,
        seedless,
        hashStore,
      });

      const first = service.setup({ approvalOperation: OPERATION });
      await registerEntered;
      releaseRegister();

      await expect(first).rejects.toBe(interruptError);
      await expect(
        service.setup({ approvalOperation: OPERATION }),
      ).resolves.toBe('enabled');
      expect(hashStore.save).toHaveBeenCalledTimes(1);
      expect(controller.register).toHaveBeenCalledTimes(1);
      expect(sealedSecret).toStrictEqual(escrowSecret);
    });

    it('throws primary_account_unavailable when the keyring is locked', async () => {
      const { service } = createSetupService({
        siweAddress: null,
        keyring: createTestKeyringController({ isUnlocked: false }),
      });

      await expect(
        service.setup({ approvalOperation: OPERATION }),
      ).rejects.toMatchObject({
        code: 'primary_account_unavailable',
      });
    });

    it('resumes a pending operation', async () => {
      const controller = createController({ epoch: 0, phase: 'writing' });
      const { service } = createSetupService({ controller });

      await service.setup({ approvalOperation: OPERATION });

      expect(controller.resume).toHaveBeenCalledTimes(1);
    });

    it('resumes with the SIWE identifier so an interrupted register can read the secret back', async () => {
      const controller = createController({ epoch: 0, phase: 'writing' });
      const { service } = createSetupService({ controller });

      await service.setup({ approvalOperation: OPERATION });

      expect(controller.resume).toHaveBeenCalledWith(SIWE);
    });

    it('continues when resume clears an unapplied pending operation with MutationRejectedError', async () => {
      const controller = createController({ epoch: 0, phase: 'authorizing' });
      controller.resume.mockRejectedValueOnce(
        new MutationRejectedError('unapplied pending operation'),
      );
      const { service } = createSetupService({ controller });

      await expect(
        service.setup({ approvalOperation: OPERATION }),
      ).resolves.toBe('enabled');
      expect(mockLoggerLog).toHaveBeenCalledWith(
        'MfaRecovery cleared unapplied pending operation',
        { message: 'unapplied pending operation' },
      );
    });

    it('registers SIWE, social, and trusted passkeys with a single getIdentifiers read', async () => {
      const { service, controller, seedless } = createSetupService();
      const captured = captureSecrets(controller, seedless);

      await expect(
        service.setup({ approvalOperation: OPERATION }),
      ).resolves.toBe('enabled');

      expect(controller.getIdentifiers).toHaveBeenCalledTimes(1);
      expect(controller.register).toHaveBeenCalledWith(expect.any(Uint8Array), [
        SIWE,
        AUTH_SOCIAL,
        AUTH_PASSKEY,
      ]);
      expect(captured.registered).toStrictEqual(RECOVERY_SECRET);
      expect(captured.migrated).toStrictEqual(RECOVERY_SECRET);
    });

    it('prefers the Auth SIWE identifier when present', async () => {
      const { service, controller } = createSetupService({
        controller: createController({
          epoch: 0,
          authIdentifiers: [AUTH_SIWE, AUTH_SOCIAL, AUTH_PASSKEY],
        }),
      });

      await service.setup({ approvalOperation: OPERATION });

      expect(controller.register).toHaveBeenCalledWith(expect.any(Uint8Array), [
        AUTH_SIWE,
        AUTH_SOCIAL,
        AUTH_PASSKEY,
      ]);
    });

    it('registers SIWE and social when Auth has no passkey and requirePasskey is false', async () => {
      const { service, controller } = createSetupService({
        controller: createController({
          epoch: 0,
          authIdentifiers: [AUTH_SOCIAL],
        }),
      });

      await expect(
        service.setup({ approvalOperation: OPERATION }),
      ).resolves.toBe('enabled');

      expect(controller.getIdentifiers).toHaveBeenCalledTimes(1);
      expect(controller.register).toHaveBeenCalledWith(expect.any(Uint8Array), [
        SIWE,
        AUTH_SOCIAL,
      ]);
    });

    it('throws IdentifierNotApprovedError when requirePasskey is true and no trusted passkey exists', async () => {
      const UNTRUSTED_PASSKEY: Identifier = {
        ...AUTH_PASSKEY,
        value: 'rogue-credential',
      };
      const controller = createController({
        epoch: 0,
        authIdentifiers: [UNTRUSTED_PASSKEY],
        isTrusted: async () => false,
      });
      const { service } = createSetupService({ controller });

      await expect(
        service.setup({ approvalOperation: OPERATION, requirePasskey: true }),
      ).rejects.toBeInstanceOf(IdentifierNotApprovedError);
      expect(controller.register).not.toHaveBeenCalled();
    });

    it('skips untrusted passkeys from Auth during registration', async () => {
      const UNTRUSTED_PASSKEY: Identifier = {
        ...AUTH_PASSKEY,
        value: 'rogue-credential',
      };
      const controller = createController({
        epoch: 0,
        authIdentifiers: [UNTRUSTED_PASSKEY, AUTH_PASSKEY, AUTH_SOCIAL],
        isTrusted: async (identifier) =>
          identifier.value !== UNTRUSTED_PASSKEY.value,
      });
      const { service } = createSetupService({ controller });

      await expect(
        service.setup({ approvalOperation: OPERATION, requirePasskey: true }),
      ).resolves.toBe('enabled');

      expect(controller.register).toHaveBeenCalledWith(expect.any(Uint8Array), [
        SIWE,
        AUTH_SOCIAL,
        AUTH_PASSKEY,
      ]);
    });

    it("registers only the social identifier for the seedless login's issuer", async () => {
      const { service, controller } = createSetupService({
        controller: createController({
          epoch: 0,
          authIdentifiers: [AUTH_APPLE, AUTH_SOCIAL],
        }),
      });

      await service.setup({ approvalOperation: OPERATION });

      expect(controller.register).toHaveBeenCalledWith(expect.any(Uint8Array), [
        SIWE,
        AUTH_SOCIAL,
      ]);
    });

    it('throws social_identifier_not_approved when Auth lists no social identifier', async () => {
      const controller = createController({
        epoch: 0,
        authIdentifiers: [AUTH_PASSKEY],
      });
      const { service, seedless } = createSetupService({ controller });

      await expect(
        service.setup({ approvalOperation: OPERATION }),
      ).rejects.toMatchObject({
        code: 'social_identifier_not_approved',
      });
      expect(controller.register).not.toHaveBeenCalled();
      expect(seedless.migrateToEnvelope).not.toHaveBeenCalled();
    });

    it('registers, authenticates, migrates data types, then seals the vault', async () => {
      const order: string[] = [];
      const { service, controller, seedless } = createSetupService();
      controller.register.mockImplementation(async () => {
        order.push('register');
      });
      seedless.authenticateForRecovery.mockImplementation(async () => {
        order.push('authenticate');
      });
      seedless.runMigrations.mockImplementation(async () => {
        order.push('runMigrations');
        return false;
      });
      seedless.migrateToEnvelope.mockImplementation(async () => {
        order.push('migrate');
      });

      await service.setup({ approvalOperation: OPERATION });

      expect(order).toStrictEqual([
        'register',
        'authenticate',
        'runMigrations',
        'migrate',
      ]);
      expect(seedless.authenticateForRecovery).toHaveBeenCalledWith({
        aal2Token: 'aal2-token',
        authConnectionId: mockToprfConfig.authConnectionId,
        groupedAuthConnectionId: mockToprfConfig.groupedAuthConnectionId,
      });
    });

    it('reads the existing secret with SIWE and does not register when the escrow already has one', async () => {
      const controller = createController({
        epoch: 2,
        identifiers: [SIWE, AUTH_SOCIAL, AUTH_PASSKEY],
      });
      const seedless = createSeedless();
      const captured = captureSecrets(controller, seedless);
      const hashStore = createHashStore({
        [ADDRESS]: await hashSecret(REGISTERED_SECRET),
      });
      const { service } = createService({ controller, seedless, hashStore });

      await expect(
        service.setup({ approvalOperation: OPERATION }),
      ).resolves.toBe('enabled');

      expect(controller.register).not.toHaveBeenCalled();
      expect(controller.updateIdentifiers).not.toHaveBeenCalled();
      expect(controller.authenticateIdentifier).toHaveBeenCalledWith(SIWE);
      expect(controller.authenticateIdentifier).not.toHaveBeenCalledWith(
        PROVABLE_PASSKEY,
      );
      expect(mockLoggerLog).toHaveBeenCalledWith(
        'MfaRecovery setup: reading existing secret',
        { epoch: 2 },
      );
      expect(captured.migrated).toStrictEqual(REGISTERED_SECRET);
      expect(controller.readSecrets[0]).toStrictEqual(new Uint8Array(32));
    });

    it('adds missing trusted passkeys to Cubist when retrying setup at epoch > 0', async () => {
      const controller = createController({
        epoch: 2,
        identifiers: [SIWE, SOCIAL],
        authIdentifiers: [AUTH_PASSKEY, AUTH_SOCIAL],
      });
      const seedless = createSeedless();
      const captured = captureSecrets(controller, seedless);
      const hashStore = createHashStore({
        [ADDRESS]: await hashSecret(REGISTERED_SECRET),
      });
      const { service } = createService({ controller, seedless, hashStore });

      await expect(
        service.setup({ approvalOperation: OPERATION }),
      ).resolves.toBe('enabled');

      expect(controller.register).not.toHaveBeenCalled();
      expect(controller.updateIdentifiers).toHaveBeenCalledWith(
        SIWE,
        [SIWE, SOCIAL, AUTH_PASSKEY],
        2,
      );
      expect(controller.authenticateIdentifier).toHaveBeenCalledWith(SIWE);
      expect(captured.migrated).toStrictEqual(REGISTERED_SECRET);
      expect(controller.readSecrets[0]).toStrictEqual(new Uint8Array(32));
    });

    describe('a secret this device did not register', () => {
      async function setupAgainstExistingRecord(
        hashStore: ReturnType<typeof createHashStore>,
      ) {
        const controller = createController({
          epoch: 2,
          identifiers: [SIWE, SOCIAL],
          authIdentifiers: [AUTH_PASSKEY, AUTH_SOCIAL],
        });
        const created = createService({ controller, hashStore });
        const outcome = await created.service
          .setup({ approvalOperation: OPERATION })
          .then(
            () => undefined,
            (error: unknown) => error,
          );
        return { ...created, outcome };
      }

      it('refuses to seal when the escrow secret does not match the saved hash', async () => {
        const hashStore = createHashStore({
          [ADDRESS]: await hashSecret(new Uint8Array(32).fill(1)),
        });

        const { outcome, controller, seedless, requestMfaApproval } =
          await setupAgainstExistingRecord(hashStore);

        expect(outcome).toMatchObject({
          code: 'recovery_registered_elsewhere',
        });
        expect(seedless.migrateToEnvelope).not.toHaveBeenCalled();
        expect(seedless.runMigrations).not.toHaveBeenCalled();
        expect(seedless.authenticateForRecovery).not.toHaveBeenCalled();
        expect(requestMfaApproval).not.toHaveBeenCalled();
        expect(controller.releaseLock).toHaveBeenCalledTimes(1);
      });

      it('does not write identifiers to a record whose secret it refused', async () => {
        const hashStore = createHashStore({
          [ADDRESS]: await hashSecret(new Uint8Array(32).fill(1)),
        });

        const { controller } = await setupAgainstExistingRecord(hashStore);

        expect(controller.updateIdentifiers).not.toHaveBeenCalled();
      });

      it('refuses to seal when this device saved no hash', async () => {
        const { outcome, seedless } =
          await setupAgainstExistingRecord(createHashStore());

        expect(outcome).toMatchObject({
          code: 'recovery_registered_elsewhere',
        });
        expect(seedless.migrateToEnvelope).not.toHaveBeenCalled();
      });

      it('compares against the hash saved for this wallet only', async () => {
        const hashStore = createHashStore({
          '0xother': await hashSecret(REGISTERED_SECRET),
        });

        const { outcome, seedless } =
          await setupAgainstExistingRecord(hashStore);

        expect(outcome).toMatchObject({
          code: 'recovery_registered_elsewhere',
        });
        expect(seedless.migrateToEnvelope).not.toHaveBeenCalled();
      });
    });

    it('saves the hash of the secret before registering it', async () => {
      const order: string[] = [];
      const hashStore = createHashStore();
      hashStore.save.mockImplementation(async (address, hash) => {
        order.push('save');
        hashStore.hashes.set(address, hash);
      });
      const { service, controller } = createSetupService({ hashStore });
      controller.register.mockImplementation(async () => {
        order.push('register');
      });

      await service.setup({ approvalOperation: OPERATION });

      expect(order).toStrictEqual(['save', 'register']);
      expect(hashStore.save).toHaveBeenCalledWith(
        ADDRESS,
        await hashSecret(RECOVERY_SECRET),
      );
    });

    it('does not register when the hash cannot be saved', async () => {
      const hashStore = createHashStore();
      const error = new Error('storage full');
      hashStore.save.mockRejectedValueOnce(error);
      const { service, controller, seedless } = createSetupService({
        hashStore,
      });

      await expect(
        service.setup({ approvalOperation: OPERATION }),
      ).rejects.toBe(error);
      expect(controller.register).not.toHaveBeenCalled();
      expect(seedless.migrateToEnvelope).not.toHaveBeenCalled();
    });

    it('zeroes the secret after sealing the vault', async () => {
      const { service, controller, seedless } = createSetupService();

      await service.setup({ approvalOperation: OPERATION });

      const [secret] = controller.register.mock.calls[0];
      expect(secret).toStrictEqual(new Uint8Array(32));
      expect(seedless.migrateToEnvelope.mock.calls[0][0].recoverySecret).toBe(
        secret,
      );
    });

    it('zeroes the secret and does not seal the vault when the escrow registration fails', async () => {
      const { service, controller, seedless } = createSetupService();
      const error = new Error('register failed');
      controller.register.mockRejectedValueOnce(error);

      await expect(
        service.setup({ approvalOperation: OPERATION }),
      ).rejects.toBe(error);
      expect(controller.register.mock.calls[0][0]).toStrictEqual(
        new Uint8Array(32),
      );
      expect(seedless.migrateToEnvelope).not.toHaveBeenCalled();
    });
  });

  describe('addIdentifiers', () => {
    it('adds the identifier, authorizing with SIWE', async () => {
      const controller = createController({ identifiers: [SIWE, SOCIAL] });
      const { service } = createService({ controller });

      const result = await service.addIdentifiers([AUTH_PASSKEY]);

      expect(controller.updateIdentifiers).toHaveBeenCalledWith(
        SIWE,
        [SIWE, SOCIAL, AUTH_PASSKEY],
        3,
      );
      expect(result).toStrictEqual([
        { identifierType: 'passkey', change: 'added', epoch: 4 },
      ]);
    });

    it('resumes a pending operation with the SIWE identifier first', async () => {
      const controller = createController({
        identifiers: [SIWE, SOCIAL],
        phase: 'writing',
      });
      const { service } = createService({ controller });

      await service.addIdentifiers([AUTH_PASSKEY]);

      expect(controller.resume).toHaveBeenCalledWith(SIWE);
    });

    it('adds another passkey when Cubist already has one', async () => {
      const controller = createController({ identifiers: [SIWE, PASSKEY] });
      const { service } = createService({ controller });
      const otherPasskey = { ...AUTH_PASSKEY, value: 'other-credential' };

      await service.addIdentifiers([otherPasskey]);

      expect(controller.updateIdentifiers).toHaveBeenCalledWith(
        SIWE,
        [SIWE, AUTH_PASSKEY, otherPasskey],
        3,
      );
    });

    it('rejects a passkey that is already enrolled', async () => {
      const controller = createController({ identifiers: [SIWE, PASSKEY] });
      const { service } = createService({ controller });

      await expect(
        service.addIdentifiers([AUTH_PASSKEY]),
      ).rejects.toMatchObject({
        code: 'identifier_already_enrolled',
      });
      expect(controller.updateIdentifiers).not.toHaveBeenCalled();
    });

    it('rejects a non-passkey identifier whose type is already enrolled', async () => {
      const controller = createController({ identifiers: [SIWE, SOCIAL] });
      const { service } = createService({ controller });

      await expect(
        service.addIdentifiers([{ ...SOCIAL, value: 'other-user' }]),
      ).rejects.toMatchObject({ code: 'identifier_already_enrolled' });
      expect(controller.updateIdentifiers).not.toHaveBeenCalled();
    });

    it('adds several identifiers under one lock and one update', async () => {
      const controller = createController({ identifiers: [SIWE, SOCIAL] });
      const { service } = createService({ controller });
      const otherPasskey = { ...AUTH_PASSKEY, value: 'other-credential' };

      const results = await service.addIdentifiers([
        AUTH_PASSKEY,
        otherPasskey,
      ]);

      expect(controller.acquireLock).toHaveBeenCalledTimes(1);
      expect(controller.updateIdentifiers).toHaveBeenCalledTimes(1);
      expect(controller.updateIdentifiers).toHaveBeenCalledWith(
        SIWE,
        [SIWE, SOCIAL, AUTH_PASSKEY, otherPasskey],
        3,
      );
      expect(results).toStrictEqual([
        { identifierType: 'passkey', change: 'added', epoch: 4 },
        { identifierType: 'passkey', change: 'added', epoch: 4 },
      ]);
    });

    it('rejects a batch that repeats a passkey without writing', async () => {
      const controller = createController({ identifiers: [SIWE, SOCIAL] });
      const { service } = createService({ controller });

      await expect(
        service.addIdentifiers([AUTH_PASSKEY, AUTH_PASSKEY]),
      ).rejects.toMatchObject({ code: 'identifier_already_enrolled' });
      expect(controller.updateIdentifiers).not.toHaveBeenCalled();
      expect(controller.releaseLock).toHaveBeenCalledTimes(1);
    });

    it('does nothing for an empty batch', async () => {
      const controller = createController({ identifiers: [SIWE, SOCIAL] });
      const { service } = createService({ controller });

      await expect(service.addIdentifiers([])).resolves.toStrictEqual([]);
      expect(controller.acquireLock).not.toHaveBeenCalled();
    });
  });

  describe('removeIdentifier', () => {
    it('removes the identifier and passes the enrolled set with Auth copies', async () => {
      const controller = createController({
        identifiers: [SIWE, PASSKEY, SOCIAL],
      });
      const { service } = createService({ controller });

      const result = await service.removeIdentifier(SOCIAL);

      expect(controller.updateIdentifiers).toHaveBeenCalledWith(
        SIWE,
        [SIWE, AUTH_PASSKEY],
        3,
      );
      expect(result).toStrictEqual({
        identifierType: 'social',
        change: 'removed',
        epoch: 4,
      });
    });

    it('authorizes with a remaining identifier when SIWE is removed', async () => {
      const controller = createController({
        identifiers: [SIWE, PASSKEY, SOCIAL],
      });
      const { service } = createService({ controller });

      await service.removeIdentifier(SIWE);

      expect(controller.updateIdentifiers).toHaveBeenCalledWith(
        AUTH_PASSKEY,
        [AUTH_PASSKEY, SOCIAL],
        3,
      );
    });

    it('rejects removing below two identifiers', async () => {
      const controller = createController({ identifiers: [SIWE, SOCIAL] });
      const { service } = createService({ controller });

      await expect(service.removeIdentifier(SOCIAL)).rejects.toMatchObject({
        code: 'too_few_identifiers',
      });
      expect(controller.updateIdentifiers).not.toHaveBeenCalled();
    });

    it('rejects an identifier that is not enrolled', async () => {
      const controller = createController({ identifiers: [SIWE, SOCIAL] });
      const { service } = createService({ controller });

      await expect(service.removeIdentifier(PASSKEY)).rejects.toMatchObject({
        code: 'identifier_not_enrolled',
      });
    });
  });

  describe('recovery lock lifecycle', () => {
    it('acquires the lock before reading and releases it after setup succeeds', async () => {
      const order: string[] = [];
      const controller = createController({ epoch: 0 });
      controller.acquireLock.mockImplementationOnce(async () => {
        order.push('acquireLock');
      });
      controller.getIdentifiers.mockImplementationOnce(async () => {
        order.push('getIdentifiers');
        return {
          identifiers: controller.state.identifiers,
          epoch: 0,
          authIdentifiers: controller.state.authIdentifiers,
        };
      });
      controller.register.mockImplementationOnce(async () => {
        order.push('register');
      });
      controller.releaseLock.mockImplementationOnce(async () => {
        order.push('releaseLock');
      });
      const { service } = createService({ controller });

      await expect(
        service.setup({ approvalOperation: OPERATION }),
      ).resolves.toBe('enabled');

      expect(order).toStrictEqual([
        'acquireLock',
        'getIdentifiers',
        'register',
        'releaseLock',
      ]);
    });

    it('releases the lock when setup fails and preserves the original error if releaseLock throws', async () => {
      const controller = createController({ epoch: 0 });
      const { service } = createService({ controller });
      const registerError = new Error('register failed');
      const releaseError = new Error('pending_mutation');
      controller.register.mockRejectedValueOnce(registerError);
      controller.releaseLock.mockRejectedValueOnce(releaseError);

      await expect(
        service.setup({ approvalOperation: OPERATION }),
      ).rejects.toBe(registerError);
      expect(controller.acquireLock).toHaveBeenCalledTimes(1);
      expect(controller.releaseLock).toHaveBeenCalledTimes(1);
    });

    it('does not release the lock if acquireLock fails', async () => {
      const controller = createController({ epoch: 0 });
      const { service } = createService({ controller });
      const lockError = new Error('recovery_lock_conflict');
      controller.acquireLock.mockRejectedValueOnce(lockError);

      await expect(
        service.setup({ approvalOperation: OPERATION }),
      ).rejects.toBe(lockError);
      expect(controller.getIdentifiers).not.toHaveBeenCalled();
      expect(controller.releaseLock).not.toHaveBeenCalled();
    });

    it('acquires and releases the lock around addIdentifiers and removeIdentifier', async () => {
      const controller = createController({
        identifiers: [SIWE, SOCIAL],
      });
      const { service } = createService({ controller });

      await service.addIdentifiers([AUTH_PASSKEY]);
      expect(controller.acquireLock).toHaveBeenCalledTimes(1);
      expect(controller.releaseLock).toHaveBeenCalledTimes(1);

      controller.state.identifiers = [SIWE, PASSKEY, SOCIAL];
      await service.removeIdentifier(SOCIAL);
      expect(controller.acquireLock).toHaveBeenCalledTimes(2);
      expect(controller.releaseLock).toHaveBeenCalledTimes(2);

      // Even when validation rejects, the lock is still released.
      controller.state.identifiers = [SIWE, SOCIAL];
      await expect(service.removeIdentifier(PASSKEY)).rejects.toMatchObject({
        code: 'identifier_not_enrolled',
      });
      expect(controller.acquireLock).toHaveBeenCalledTimes(3);
      expect(controller.releaseLock).toHaveBeenCalledTimes(3);
    });
  });
});
