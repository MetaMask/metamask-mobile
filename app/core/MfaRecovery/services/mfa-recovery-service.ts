import type {
  KeyringControllerGetStateAction,
  KeyringControllerWithKeyringV2UnsafeAction,
} from '@metamask/keyring-controller';
import type { Messenger } from '@metamask/messenger';
import {
  MfaRecoveryError,
  MutationRejectedError,
  type Identifier,
  type MfaRecoveryControllerAcquireLockAction,
  type MfaRecoveryControllerActions,
  type MfaRecoveryControllerAuthenticateIdentifierAction,
  type MfaRecoveryControllerGetIdentifiersAction,
  type MfaRecoveryControllerGetPhaseAction,
  type MfaRecoveryControllerGetRecoverySecretAction,
  type MfaRecoveryControllerRegisterAction,
  type MfaRecoveryControllerReleaseLockAction,
  type MfaRecoveryControllerResumeAction,
  type MfaRecoveryControllerUpdateIdentifiersAction,
  type RecoveryIdentifiers,
} from '@metamask/mfa-recovery-controller';
import type { AuthenticationController } from '@metamask/profile-sync-controller';
import type {
  SecretMetadata,
  SeedlessOnboardingControllerAuthenticateForRecoveryAction,
  SeedlessOnboardingControllerFetchAllSecretDataAction,
  SeedlessOnboardingControllerGetStateAction,
  SeedlessOnboardingControllerMigrateToEnvelopeAction,
  SeedlessOnboardingControllerRecoverWithRecoverySecretAction,
  SeedlessOnboardingControllerResetPasswordWithVaultKeysAction,
  SeedlessOnboardingControllerRunMigrationsAction,
} from '@metamask/seedless-onboarding-controller';
import { bytesToHex } from '@metamask/utils';
import Logger from '../../../util/Logger';
import { createSiweIdentifier } from '../../Engine/controllers/mfa-recovery-controller/auth/identifier-auth-provider';
import { mintLockedAal2Token } from '../lockedApproval';
import { lockedVerificationScope } from '../lockedVerificationScope';
import { identifierSessionStore } from '../identifierSessionCache';
import {
  createSrpSiweSignerFromMessenger,
  type SiweSigner,
} from '../../Engine/controllers/mfa-recovery-controller/auth/srp-siwe-signer';
import {
  getToprfRecoveryConfig,
  RECOVERY_SECRET_LENGTH,
} from '../../Engine/controllers/mfa-recovery-controller/config';
import {
  IdentifierNotApprovedError,
  MfaRecoveryControllerError,
} from '../../Engine/controllers/mfa-recovery-controller/errors';
import {
  findProvablePasskey,
  getMfaRecoveryStatus,
  getRegistrationIdentifiers,
  isSameIdentifier,
  resolveSiweIdentifier,
  type CubistIdentifierChangeResult,
  type MfaRecoverySetupResult,
  type MfaRecoveryStatus,
} from './recovery-setup';
import {
  findMissingIdentifiers,
  pickAuthorizingIdentifier,
  withAuthCopies,
  withIdentifierRemoved,
  withIdentifiersAdded,
} from './identifier-set';

import {
  hashRecoverySecret,
  storageRecoverySecretHashStore,
  type RecoverySecretHashStore,
} from './recovery-secret-hash-store';

const SERVICE_NAME = 'MfaRecoveryService';

const APPROVAL_REQUEST_HASH_LENGTH = 32;

type MfaRecoveryControllerIsTrustedAction = Extract<
  MfaRecoveryControllerActions,
  { type: 'MfaRecoveryController:isTrusted' }
>;

type AllowedActions =
  | AuthenticationController.AuthenticationControllerRequestMfaApprovalAction
  | KeyringControllerGetStateAction
  | KeyringControllerWithKeyringV2UnsafeAction
  | MfaRecoveryControllerAcquireLockAction
  | MfaRecoveryControllerAuthenticateIdentifierAction
  | MfaRecoveryControllerGetIdentifiersAction
  | MfaRecoveryControllerGetPhaseAction
  | MfaRecoveryControllerGetRecoverySecretAction
  | MfaRecoveryControllerIsTrustedAction
  | MfaRecoveryControllerRegisterAction
  | MfaRecoveryControllerReleaseLockAction
  | MfaRecoveryControllerResumeAction
  | MfaRecoveryControllerUpdateIdentifiersAction
  | SeedlessOnboardingControllerAuthenticateForRecoveryAction
  | SeedlessOnboardingControllerFetchAllSecretDataAction
  | SeedlessOnboardingControllerGetStateAction
  | SeedlessOnboardingControllerMigrateToEnvelopeAction
  | SeedlessOnboardingControllerRecoverWithRecoverySecretAction
  | SeedlessOnboardingControllerResetPasswordWithVaultKeysAction
  | SeedlessOnboardingControllerRunMigrationsAction;

type IdentifierChange = (current: Identifier[]) => Identifier[];

/** The controller actions the recovery flows call. */
export type MfaRecoveryServiceMessenger = Messenger<
  typeof SERVICE_NAME,
  AllowedActions,
  never
>;

export interface MfaRecoveryServiceOptions {
  /** Reaches the MFA recovery, seedless, keyring, and Auth controllers. */
  messenger: MfaRecoveryServiceMessenger;
  /**
   * Where the hash of the registered Recovery Secret is kept. Defaults to
   * device storage.
   */
  recoverySecretHashStore?: RecoverySecretHashStore;
}

export interface MfaRecoverySetupOptions {
  /** The MFA reason the recovery approvals are requested for. */
  approvalOperation: string;
  /** Reject with {@link IdentifierNotApprovedError} if Auth approved no trusted passkey. */
  requirePasskey?: boolean;
}

export type RecoveryIdentifierType = 'passkey' | 'social';

export interface FindRecoveryIdentifierOptions {
  /** Which enrolled identifier to read the Recovery Secret with. */
  identifierType: RecoveryIdentifierType;
  /** Whether the social provider can issue a nonce-bound ID token. */
  canProveSocialIdentifier: boolean;
  /**
   * When set, a social lookup returns only this identifier (if approved),
   * instead of the first approved social identifier.
   */
  preferred?: Identifier;
}

/** The identifiers a developer recovery run reads with. */
export interface MfaRecoveryRunIdentifiers {
  siweIdentifier: Identifier;
  /**
   * The trusted passkey Auth approved, with the verifier the platform sheet
   * needs. Resolved lazily so a SIWE run does not fail when none is approved.
   *
   * @throws {IdentifierNotApprovedError} When Auth approved no provable passkey.
   */
  readonly passkeyIdentifier: Identifier;
}

/**
 * Runs MFA recovery flows against the escrow and the TOPRF nodes. Methods that
 * need the user verified (`prepareRun`, `setup`, `addIdentifiers`,
 * `removeIdentifier`, `openRecoverySession`, `mintAal2Token`) require the
 * caller to have verified the user first.
 */
interface LockedVaultEscrowPrefetch {
  verificationAccessToken: string;
  generation: number;
  promise: Promise<'ready' | 'skipped' | 'failed'>;
  recoverySecret: Uint8Array | null;
}

export class MfaRecoveryService {
  readonly #messenger: MfaRecoveryServiceMessenger;

  readonly #siweSigner: SiweSigner;

  readonly #recoverySecretHashStore: RecoverySecretHashStore;

  #localLock: Promise<void> = Promise.resolve();
  #setupInFlight = false;

  /**
   * Escrow Recovery Secret fetched while the user is on Create Password.
   * aal2 mint + authenticate stay on submit so the recovery session is fresh.
   */
  #lockedVaultPrefetch: LockedVaultEscrowPrefetch | null = null;

  #lockedVaultPrefetchGeneration = 0;

  /**
   * Serializes locked escrow reads. Prefetch cancel + submit must not overlap
   * {@link lockedVerificationScope} ("already in progress").
   */
  #lockedVaultEscrowReadChain: Promise<void> = Promise.resolve();

  constructor(options: MfaRecoveryServiceOptions) {
    this.#messenger = options.messenger;
    this.#recoverySecretHashStore =
      options.recoverySecretHashStore ?? storageRecoverySecretHashStore;
    this.#siweSigner = createSrpSiweSignerFromMessenger(this.#messenger);
  }

  /**
   * The address of the primary SRP's message-signing key, which SIWE
   * identifiers use.
   */
  async getSiweAddress(): Promise<string> {
    return await this.#siweSigner.getAddress();
  }

  /** Recovery is set up once the vault is envelope-managed. */
  getStatus(): MfaRecoveryStatus {
    return getMfaRecoveryStatus(this.#seedlessState());
  }

  /** The passkey Cubist has enrolled for the WebAuthn `credentialId`, if any. */
  async findEnrolledPasskeyIdentifier(
    credentialId: string,
  ): Promise<Identifier | undefined> {
    const { identifiers } = await this.#messenger.call(
      'MfaRecoveryController:getIdentifiers',
    );
    return identifiers.find(
      (identifier) =>
        identifier.type === 'passkey' && identifier.value === credentialId,
    );
  }

  /** The trusted passkeys Auth approved that Cubist does not have enrolled yet. */
  async getUnenrolledPasskeyIdentifiers(): Promise<Identifier[]> {
    const { identifiers, authIdentifiers } = await this.#messenger.call(
      'MfaRecoveryController:getIdentifiers',
    );
    const unenrolled = authIdentifiers.filter(
      (candidate) =>
        candidate.type === 'passkey' &&
        !identifiers.some((enrolled) => isSameIdentifier(enrolled, candidate)),
    );
    return await this.#filterTrusted(unenrolled);
  }

  /**
   * Resumes any pending escrow operation and resolves the identifiers a
   * developer recovery run reads the Recovery Secret with. The caller must
   * verify the user first.
   */
  async prepareRun(): Promise<MfaRecoveryRunIdentifiers> {
    const address = await this.getSiweAddress();
    await this.#resumePendingOperation(createSiweIdentifier(address));
    const { authIdentifiers } = await this.#messenger.call(
      'MfaRecoveryController:getIdentifiers',
    );
    const trustedAuth = await this.#filterTrusted(authIdentifiers);
    return {
      siweIdentifier: resolveSiweIdentifier(trustedAuth, address),
      get passkeyIdentifier(): Identifier {
        const passkey = findProvablePasskey(trustedAuth);
        if (passkey === undefined) {
          throw new IdentifierNotApprovedError('passkey');
        }
        return passkey;
      },
    };
  }

  /**
   * Decrypts the seed phrases with the Recovery Secret and creates the local
   * vault under `password`, the password that unlocks the wallet on this device.
   */
  async recoverWithRecoverySecret(
    recoverySecret: Uint8Array,
    password: string,
  ): Promise<SecretMetadata[]> {
    return await this.#messenger.call(
      'SeedlessOnboardingController:recoverWithRecoverySecret',
      { recoverySecret, password },
    );
  }

  /** Makes `newPassword` the global password, using the recovered vault keys. */
  async resetGlobalPassword(newPassword: string): Promise<void> {
    await this.#messenger.call(
      'SeedlessOnboardingController:resetPasswordWithVaultKeys',
      { newPassword },
    );
  }

  /**
   * Fetches the SRPs and private keys with the keys of the unlocked vault, such
   * as the one `recoverWithRecoverySecret` creates. The caller owns the result.
   */
  async fetchSecretsWithCachedKey(): Promise<SecretMetadata[]> {
    return await this.#messenger.call(
      'SeedlessOnboardingController:fetchAllSecretData',
    );
  }

  /** Returns a fresh random Recovery Secret. */
  createRecoverySecret(): Uint8Array {
    return randomBytes(RECOVERY_SECRET_LENGTH);
  }

  /**
   * Mints an approval for the TOPRF nodes. The caller must verify the user
   * first, since the approval requires a verification session.
   *
   * @param approvalOperation - The MFA reason the approval is requested for.
   */
  async mintAal2Token(approvalOperation: string): Promise<string> {
    const { approval } = await this.#messenger.call(
      'AuthenticationController:requestMfaApproval',
      {
        requestHash: bytesToHex(randomBytes(APPROVAL_REQUEST_HASH_LENGTH)),
        audiences: [getToprfRecoveryConfig().aal2Audience],
        requireVerification: true,
        includeIdentifiers: false,
        reason: { operation: approvalOperation },
      },
    );
    return approval;
  }

  /**
   * Authenticates the identifier and reads the Recovery Secret from the
   * escrow. The caller owns the returned secret and must zero it.
   */
  async readRecoverySecret(
    identifier: Identifier,
  ): Promise<{ epoch: number; recoverySecret: Uint8Array }> {
    const { epoch, recoverySecret } =
      await this.#getRecoverySecretForIdentifier(identifier);
    return { epoch, recoverySecret: copyRecoverySecret(recoverySecret) };
  }

  /**
   * Reads the Recovery Secret with the cached social-login session when it
   * proves `identifier`. Only a session the controller reports as stale
   * (`invalid_identifier_session`) is dropped and the read is retried once with
   * a fresh identifier login. Every other read error propagates unchanged, so
   * it is not masked by a login prompt.
   */
  async #getRecoverySecretForIdentifier(
    identifier: Identifier,
  ): Promise<{ epoch: number; recoverySecret: Uint8Array }> {
    const cachedSession = identifierSessionStore.get(identifier);
    if (cachedSession) {
      try {
        return await this.#messenger.call(
          'MfaRecoveryController:getRecoverySecret',
          cachedSession,
        );
      } catch (error) {
        if (isReadFailedError(error)) {
          identifierSessionStore.clear();
        }
        if (!isStaleSessionError(error)) {
          throw error;
        }
        Logger.log(error, {
          message:
            'MFA recovery: cached identifier session was rejected, logging in again',
        });
        identifierSessionStore.clear();
        return await this.#readWithFreshIdentifierLogin(identifier, error);
      }
    }
    return await this.#readWithFreshIdentifierLogin(identifier);
  }

  /**
   * Logs in with `identifier` and reads the Recovery Secret with the new
   * session. When a stale cached session triggered this, its error is logged if
   * the fresh attempt fails, so the original cause is not lost.
   *
   * @param identifier - The identifier to log in with.
   * @param staleSessionError - The stale-session error that led to this login.
   * @returns The epoch and the Recovery Secret read with the fresh session.
   */
  async #readWithFreshIdentifierLogin(
    identifier: Identifier,
    staleSessionError?: unknown,
  ): Promise<{ epoch: number; recoverySecret: Uint8Array }> {
    try {
      const identifierSession = await this.#messenger.call(
        'MfaRecoveryController:authenticateIdentifier',
        identifier,
      );
      try {
        return await this.#messenger.call(
          'MfaRecoveryController:getRecoverySecret',
          identifierSession,
        );
      } finally {
        identifierSession.ephemeralPrivateKey?.fill(0);
      }
    } catch (error) {
      if (staleSessionError !== undefined) {
        Logger.log(staleSessionError, {
          message:
            'MFA recovery: fresh login after rejected cached session also failed',
        });
      }
      throw error;
    }
  }

  /**
   * Authenticates with the TOPRF nodes at aal2 for vault recovery. The caller
   * must verify the user first.
   *
   * @param approvalOperation - The MFA reason the approval is requested for.
   */
  async openRecoverySession(approvalOperation: string): Promise<void> {
    await this.#authenticateForRecovery(
      await this.mintAal2Token(approvalOperation),
    );
  }

  /** Opens the TOPRF recovery session with an aal2 token already minted. */
  async #authenticateForRecovery(aal2Token: string): Promise<void> {
    const { authConnectionId, groupedAuthConnectionId } =
      getToprfRecoveryConfig();
    await this.#messenger.call(
      'SeedlessOnboardingController:authenticateForRecovery',
      { aal2Token, authConnectionId, groupedAuthConnectionId },
    );
  }

  /**
   * Starts reading the escrow Recovery Secret while the user types on Create
   * Password. Does not mint aal2 or open a recovery session — those stay on
   * submit so they stay fresh. Idempotent for the same verification token.
   *
   * @param verificationAccessToken - Locked MFA verification token.
   */
  prefetchLockedVaultRecovery(verificationAccessToken: string): void {
    if (!verificationAccessToken) {
      return;
    }
    if (
      this.#lockedVaultPrefetch?.verificationAccessToken ===
      verificationAccessToken
    ) {
      return;
    }
    this.cancelLockedVaultRecoveryPrefetch();
    const generation = this.#lockedVaultPrefetchGeneration;
    const prefetch: LockedVaultEscrowPrefetch = {
      verificationAccessToken,
      generation,
      recoverySecret: null,
      promise: Promise.resolve('failed'),
    };
    prefetch.promise = this.#runLockedVaultEscrowPrefetch(prefetch);
    this.#lockedVaultPrefetch = prefetch;
  }

  /**
   * Drops any in-flight escrow prefetch and zeroes a held Recovery Secret.
   * Call on Create Password abandon / session clear.
   */
  cancelLockedVaultRecoveryPrefetch(): void {
    this.#lockedVaultPrefetchGeneration += 1;
    const current = this.#lockedVaultPrefetch;
    this.#lockedVaultPrefetch = null;
    if (current?.recoverySecret) {
      current.recoverySecret.fill(0);
      current.recoverySecret = null;
    }
  }

  /**
   * Recovers the vault on a locked social wallet. Reads the Recovery Secret with
   * the cached social-login session (no second login), mints an aal2 approval
   * with the verification token from the locked social MFA flow, and recovers
   * the vault under `password`.
   *
   * Uses {@link prefetchLockedVaultRecovery} when ready so escrow RTT is hidden
   * behind Create Password. Otherwise reads escrow, then mints aal2, authenticates,
   * and runs SSS recover.
   *
   * Returns `null` without contacting the escrow when there is no verification
   * token or no cached session proves Auth's social identifier, so the caller
   * can fall back. A cached session the controller rejects as stale also returns
   * `null` and is not retried with a fresh login; the session is cleared on any
   * read failure. On successful recovery the session is cleared too. Other
   * errors propagate and keep the session so a retry can reuse it.
   *
   * @param options - Recovery options.
   * @param options.password - Password the recovered local vault is created under.
   * @param options.verificationAccessToken - Verification token from the locked
   * social MFA flow, used as the bearer of the approval request.
   * @returns The recovered secrets, primary SRP first, or `null` when recovery
   * cannot start. The caller rebuilds the wallet from them.
   */
  async recoverLockedVault({
    password,
    verificationAccessToken,
  }: {
    password: string;
    verificationAccessToken: string | null;
  }): Promise<SecretMetadata[] | null> {
    if (!verificationAccessToken) {
      Logger.log('MfaRecovery locked recovery skipped: no verification token');
      return null;
    }

    const recoverStartedAt = Date.now();
    let recoverySecret: Uint8Array | null = null;

    try {
      const prefetched = await this.#takePrefetchedRecoverySecret(
        verificationAccessToken,
      );
      if (prefetched === null) {
        return null;
      }

      // Mint aal2 only after escrow succeeds (or prefetch already held a secret).
      // Starting mint in parallel with a failing/skipped escrow would waste an
      // approval and break the "no mint when recovery cannot start" contract.
      if (prefetched) {
        recoverySecret = prefetched;
        Logger.log('MfaRecovery locked recovery: using escrow prefetch', {
          waitMs: Date.now() - recoverStartedAt,
        });
      } else {
        const escrowStartedAt = Date.now();
        const escrowSecret = await this.#readEscrowRecoverySecretForLockedVault(
          verificationAccessToken,
        );
        Logger.log('MfaRecovery locked recovery: escrow read', {
          ms: Date.now() - escrowStartedAt,
          found: Boolean(escrowSecret),
        });
        if (!escrowSecret) {
          return null;
        }
        recoverySecret = copyRecoverySecret(escrowSecret);
      }

      const aal2Token = await mintLockedAal2Token({
        accessToken: verificationAccessToken,
        requestHash: bytesToHex(randomBytes(APPROVAL_REQUEST_HASH_LENGTH)),
        audience: getToprfRecoveryConfig().aal2Audience,
      });

      await this.#authenticateForRecovery(aal2Token);
      const sssStartedAt = Date.now();
      const secrets = await this.recoverWithRecoverySecret(
        recoverySecret,
        password,
      );
      Logger.log('MfaRecovery locked recovery: SSS recover done', {
        sssMs: Date.now() - sssStartedAt,
        totalMs: Date.now() - recoverStartedAt,
      });
      // The vault is recovered, so the key-bound session is no longer needed.
      identifierSessionStore.clear();
      return secrets;
    } finally {
      recoverySecret?.fill(0);
    }
  }

  async #runLockedVaultEscrowPrefetch(
    prefetch: LockedVaultEscrowPrefetch,
  ): Promise<'ready' | 'skipped' | 'failed'> {
    const startedAt = Date.now();
    try {
      const escrowSecret = await this.#readEscrowRecoverySecretForLockedVault(
        prefetch.verificationAccessToken,
      );
      if (prefetch.generation !== this.#lockedVaultPrefetchGeneration) {
        escrowSecret?.fill(0);
        return 'failed';
      }
      if (!escrowSecret) {
        Logger.log('MfaRecovery locked recovery prefetch: escrow skipped', {
          ms: Date.now() - startedAt,
        });
        return 'skipped';
      }
      prefetch.recoverySecret = copyRecoverySecret(escrowSecret);
      Logger.log('MfaRecovery locked recovery prefetch: escrow ready', {
        ms: Date.now() - startedAt,
      });
      return 'ready';
    } catch (error) {
      if (prefetch.generation !== this.#lockedVaultPrefetchGeneration) {
        return 'failed';
      }
      Logger.log('MfaRecovery locked recovery prefetch: escrow failed', {
        ms: Date.now() - startedAt,
        error: error instanceof Error ? error.message : String(error),
      });
      // Leave prefetch slot cleared so recover falls back to a live escrow read.
      if (this.#lockedVaultPrefetch === prefetch) {
        this.#lockedVaultPrefetch = null;
      }
      return 'failed';
    }
  }

  /**
   * Awaits escrow prefetch for `verificationAccessToken`.
   *
   * @returns Owned Recovery Secret (caller must zero), `null` when escrow
   * skipped, or `undefined` when there is no usable prefetch (caller must read
   * escrow itself).
   */
  async #takePrefetchedRecoverySecret(
    verificationAccessToken: string,
  ): Promise<Uint8Array | null | undefined> {
    const prefetch = this.#lockedVaultPrefetch;
    if (
      !prefetch ||
      prefetch.verificationAccessToken !== verificationAccessToken
    ) {
      return undefined;
    }
    const outcome = await prefetch.promise;
    if (prefetch.generation !== this.#lockedVaultPrefetchGeneration) {
      return undefined;
    }
    if (outcome === 'skipped') {
      this.#lockedVaultPrefetch = null;
      return null;
    }
    if (outcome !== 'ready' || !prefetch.recoverySecret) {
      this.cancelLockedVaultRecoveryPrefetch();
      return undefined;
    }
    const secret = prefetch.recoverySecret;
    prefetch.recoverySecret = null;
    this.#lockedVaultPrefetch = null;
    return secret;
  }

  /**
   * Reads the escrow Recovery Secret for locked-wallet recovery using the
   * verification token as the approval bearer.
   *
   * @param verificationAccessToken - Locked MFA verification token.
   * @returns Escrow buffer (caller must copy/zero), or `null` when recovery
   * cannot start.
   */
  async #readEscrowRecoverySecretForLockedVault(
    verificationAccessToken: string,
  ): Promise<Uint8Array | null> {
    // Queue behind any in-flight prefetch/recover escrow read so we never nest
    // lockedVerificationScope.run calls.
    const read = this.#lockedVaultEscrowReadChain.then(async () =>
      lockedVerificationScope.run(verificationAccessToken, async () => {
        // Locked forgot/biometric recovery always has a social session from MFA
        // verify. Use it directly — do NOT call getIdentifiers, which requires
        // every escrow healthy (`escrow_unavailable` / assertEscrowsAvailable)
        // even though getRecoverySecret only needs a readable quorum.
        const cachedIdentifier = identifierSessionStore.socialIdentifier();
        const session = cachedIdentifier
          ? identifierSessionStore.get(cachedIdentifier)
          : undefined;
        if (!session) {
          Logger.log(
            'MfaRecovery locked recovery skipped: no usable social session',
            { hasCachedIdentifier: cachedIdentifier != null },
          );
          return null;
        }
        try {
          const { recoverySecret } = await this.#messenger.call(
            'MfaRecoveryController:getRecoverySecret',
            session,
          );
          return recoverySecret;
        } catch (error) {
          if (isReadFailedError(error) || isStaleSessionError(error)) {
            identifierSessionStore.clear();
          }
          if (isStaleSessionError(error)) {
            Logger.log(
              'MfaRecovery locked recovery skipped: cached session rejected',
            );
            return null;
          }
          throw error;
        }
      }),
    );
    this.#lockedVaultEscrowReadChain = read.then(
      () => undefined,
      () => undefined,
    );
    return await read;
  }

  /**
   * Picks the enrolled identifier of `identifierType` to read the Recovery
   * Secret with. A passkey must be one Auth approved and provable; a social
   * identifier must be approved and the provider must be able to prove it.
   * Runs while the wallet is locked, so it does not verify the user.
   *
   * @returns The identifier, or `null` when none of that type qualifies.
   */
  async findRecoveryIdentifier({
    identifierType,
    canProveSocialIdentifier,
    preferred,
  }: FindRecoveryIdentifierOptions): Promise<Identifier | null> {
    const { identifiers, authIdentifiers } = await this.#messenger.call(
      'MfaRecoveryController:getIdentifiers',
    );
    // Auth's copy carries the verifier (RP ID, credential ID) the proof needs.
    const approved = identifiers.flatMap((enrolled) => {
      const authIdentifier = authIdentifiers.find((candidate) =>
        isSameIdentifier(candidate, enrolled),
      );
      return authIdentifier ? [authIdentifier] : [];
    });

    if (identifierType === 'passkey') {
      return findProvablePasskey(approved) ?? null;
    }
    if (!canProveSocialIdentifier) {
      return null;
    }
    if (preferred) {
      return (
        approved.find(
          (identifier) =>
            identifier.type === 'social' &&
            isSameIdentifier(identifier, preferred),
        ) ?? null
      );
    }
    return approved.find((identifier) => identifier.type === 'social') ?? null;
  }

  /**
   * Prepares the unlocked social wallet for passwordless recovery: registers
   * one Recovery Secret for SIWE, Auth's social identifier, and any trusted
   * passkeys Auth approved, then seals the vault with it. An existing Cubist
   * registration is read with SIWE, never overwritten. The current password
   * still unlocks the wallet. Does nothing when the vault is already sealed.
   * The caller must verify the user first.
   *
   * @throws {MfaRecoveryControllerError} `setup_in_progress` when another
   * setup call on this device is still running.
   */
  async setup({
    approvalOperation,
    requirePasskey = false,
  }: MfaRecoverySetupOptions): Promise<MfaRecoverySetupResult> {
    if (this.#setupInFlight) {
      throw new MfaRecoveryControllerError(
        'MFA recovery setup is already in progress',
        'setup_in_progress',
      );
    }
    if (this.#seedlessState().envelope) {
      return 'already_enabled';
    }

    this.#setupInFlight = true;
    try {
      return await this.#runSetup(approvalOperation, requirePasskey);
    } finally {
      this.#setupInFlight = false;
    }
  }

  async #runSetup(
    approvalOperation: MfaRecoverySetupOptions['approvalOperation'],
    requirePasskey: boolean,
  ): Promise<MfaRecoverySetupResult> {
    const address = await this.getSiweAddress();

    return await this.#withRecoveryLock<MfaRecoverySetupResult>(async () => {
      if (this.#seedlessState().envelope) {
        return 'already_enabled';
      }

      await this.#resumePendingOperation(createSiweIdentifier(address));

      const loaded = await this.#messenger.call(
        'MfaRecoveryController:getIdentifiers',
      );
      const { epoch, authIdentifiers } = loaded;
      const trustedAuth = await this.#filterTrusted(authIdentifiers);

      if (
        requirePasskey &&
        !trustedAuth.some((identifier) => identifier.type === 'passkey')
      ) {
        throw new IdentifierNotApprovedError('passkey');
      }

      const siweIdentifier = resolveSiweIdentifier(trustedAuth, address);
      const passkeys = trustedAuth.filter(
        (identifier) => identifier.type === 'passkey',
      );
      const registrationIdentifiers = getRegistrationIdentifiers(
        trustedAuth,
        siweIdentifier,
        passkeys,
        this.#seedlessState(),
      );

      let recoverySecret = new Uint8Array(0);
      try {
        if (epoch > 0) {
          // A previous attempt already stored the secret. Registering again asks
          // for version 1, which Cubist rejects. Reconcile any newly trusted
          // identifiers (such as a passkey enrolled since that attempt) before
          // sealing the vault.
          Logger.log('MfaRecovery setup: reading existing secret', { epoch });
          ({ recoverySecret } = await this.readRecoverySecret(siweIdentifier));
          // Only this device's own secret may seal the vault, and identifiers
          // are not added to a record whose secret is refused.
          await this.#assertRegisteredByThisDevice(address, recoverySecret);
          const missing = findMissingIdentifiers(
            loaded.identifiers,
            registrationIdentifiers,
          );
          if (missing.length > 0) {
            await this.#writeIdentifiers(loaded, (current) => [
              ...current,
              ...missing,
            ]);
          }
        } else {
          recoverySecret = this.createRecoverySecret();
          // Saved first: a register that lands but is interrupted must still be
          // recognized as ours on the next attempt.
          await this.#recoverySecretHashStore.save(
            address,
            await hashRecoverySecret(recoverySecret),
          );
          await this.#messenger.call(
            'MfaRecoveryController:register',
            recoverySecret,
            registrationIdentifiers,
          );
        }

        await this.openRecoverySession(approvalOperation);
        // migrateToEnvelope rejects vaults whose data types are not migrated yet.
        // runMigrations is a no-op once they are.
        await this.#messenger.call(
          'SeedlessOnboardingController:runMigrations',
        );
        await this.#messenger.call(
          'SeedlessOnboardingController:migrateToEnvelope',
          { recoverySecret },
        );
        return 'enabled';
      } finally {
        recoverySecret.fill(0);
      }
    });
  }

  /**
   * Adds identifiers to Cubist in one update and returns one result per
   * addition. Cubist may hold several passkeys but one identifier of each
   * other type. The caller must verify the user first.
   */
  async addIdentifiers(
    additions: readonly Identifier[],
  ): Promise<CubistIdentifierChangeResult[]> {
    if (additions.length === 0) {
      return [];
    }
    const epoch = await this.#changeIdentifiers((current) =>
      withIdentifiersAdded(current, additions),
    );
    return additions.map(
      (identifier): CubistIdentifierChangeResult => ({
        identifierType: identifier.type,
        change: 'added',
        epoch,
      }),
    );
  }

  /**
   * Removes one enrolled identifier, keeping at least two in Cubist. The
   * caller must verify the user first.
   */
  async removeIdentifier(
    target: Identifier,
  ): Promise<CubistIdentifierChangeResult> {
    const epoch = await this.#changeIdentifiers((current) =>
      withIdentifierRemoved(current, target),
    );
    return { identifierType: target.type, change: 'removed', epoch };
  }

  /**
   * Refuses a secret that is not the one this device registered. A record in
   * Cubist this device did not write could have come from a compromised Auth
   * API, and sealing the vault with it would hand that party the key.
   *
   * @throws {MfaRecoveryControllerError} `recovery_registered_elsewhere` when
   * the secret does not match the hash saved before registering, or none was
   * saved.
   */
  async #assertRegisteredByThisDevice(
    address: string,
    recoverySecret: Uint8Array,
  ): Promise<void> {
    const savedHash = await this.#recoverySecretHashStore.get(address);
    if (
      savedHash === undefined ||
      savedHash !== (await hashRecoverySecret(recoverySecret))
    ) {
      throw new MfaRecoveryControllerError(
        'The Recovery Secret in the escrow was not registered by this device',
        'recovery_registered_elsewhere',
      );
    }
  }

  async #filterTrusted(
    identifiers: readonly Identifier[],
  ): Promise<Identifier[]> {
    const checks = await Promise.all(
      identifiers.map(async (identifier) => ({
        identifier,
        trusted: await this.#messenger.call(
          'MfaRecoveryController:isTrusted',
          identifier,
        ),
      })),
    );
    return checks
      .filter(({ trusted }) => trusted)
      .map(({ identifier }) => identifier);
  }

  /**
   * Finishes a pending escrow operation.
   *
   * @param readIdentifier - Enrolled identifier the controller reads a pending
   * `register`'s Recovery Secret back with after a restart. Without it, resume
   * throws `identifier_required` once more than one escrow is configured.
   */
  async #resumePendingOperation(readIdentifier?: Identifier): Promise<void> {
    if (
      (await this.#messenger.call('MfaRecoveryController:getPhase')) !== 'idle'
    ) {
      try {
        await this.#messenger.call(
          'MfaRecoveryController:resume',
          readIdentifier,
        );
      } catch (error) {
        if (error instanceof MutationRejectedError) {
          Logger.log('MfaRecovery cleared unapplied pending operation', {
            message: error.message,
          });
          return;
        }
        throw error;
      }
    }
  }

  async #withRecoveryLock<Result>(
    operation: () => Promise<Result>,
  ): Promise<Result> {
    return await this.#withLocalLock(async () => {
      await this.#messenger.call('MfaRecoveryController:acquireLock');
      try {
        return await operation();
      } finally {
        try {
          await this.#messenger.call('MfaRecoveryController:releaseLock');
        } catch (error) {
          Logger.log('MfaRecovery releaseLock skipped', {
            message: error instanceof Error ? error.message : String(error),
          });
        }
      }
    });
  }

  /**
   * Serializes lock-scoped flows on this device. `MfaRecoveryController:acquireLock`
   * renews the same persisted lease for a second call on the same device, so
   * without local serialization overlapping calls would interleave.
   */
  async #withLocalLock<Result>(
    operation: () => Promise<Result>,
  ): Promise<Result> {
    const run = this.#localLock.then(operation, operation);
    this.#localLock = run.then(
      () => undefined,
      () => undefined,
    );
    return await run;
  }

  /** Applies `change` to the enrolled set under the recovery lock and returns the new epoch. */
  async #changeIdentifiers(change: IdentifierChange): Promise<number> {
    const address = await this.getSiweAddress();
    return await this.#withRecoveryLock(async () => {
      await this.#resumePendingOperation(createSiweIdentifier(address));
      await this.#writeIdentifiers(
        await this.#messenger.call('MfaRecoveryController:getIdentifiers'),
        change,
      );
      const { epoch } = await this.#messenger.call(
        'MfaRecoveryController:getIdentifiers',
      );
      return epoch;
    });
  }

  /** Writes `change` applied to `loaded`; the caller holds the recovery lock. */
  async #writeIdentifiers(
    { identifiers, authIdentifiers, epoch }: RecoveryIdentifiers,
    change: IdentifierChange,
  ): Promise<void> {
    const current = withAuthCopies(identifiers, authIdentifiers);
    const next = change(current);
    await this.#messenger.call(
      'MfaRecoveryController:updateIdentifiers',
      pickAuthorizingIdentifier(current, next),
      next,
      epoch,
    );
  }

  #seedlessState() {
    return this.#messenger.call('SeedlessOnboardingController:getState');
  }
}

/**
 * Copies an escrow-returned Recovery Secret and zeroes the original buffer.
 *
 * @param escrowSecret - Secret as returned by `MfaRecoveryController:getRecoverySecret`.
 * @returns A copy the caller owns and must zero when done.
 */
function copyRecoverySecret(escrowSecret: Uint8Array): Uint8Array {
  try {
    if (escrowSecret.length !== RECOVERY_SECRET_LENGTH) {
      throw new MfaRecoveryControllerError(
        'The escrow returned a Recovery Secret of the wrong length',
        'recovery_secret_invalid',
      );
    }
    return new Uint8Array(escrowSecret);
  } finally {
    escrowSecret.fill(0);
  }
}

function randomBytes(length: number): Uint8Array {
  return globalThis.crypto.getRandomValues(new Uint8Array(length));
}

/**
 * Returns true when the controller rejected the cached identifier session
 * itself (its request hash does not match), so a fresh login can fix it.
 *
 * @param error - The error from `MfaRecoveryController:getRecoverySecret`.
 * @returns Whether the error means the cached session is stale.
 */
function isStaleSessionError(error: unknown): boolean {
  return (
    error instanceof MfaRecoveryError &&
    error.code === 'invalid_identifier_session'
  );
}

/**
 * Returns true when the escrow read failed without a session-specific cause.
 * The session may have been rejected, so it is dropped, but no login is retried.
 *
 * @param error - The error from `MfaRecoveryController:getRecoverySecret`.
 * @returns Whether the error is a failed escrow read.
 */
function isReadFailedError(error: unknown): boolean {
  return error instanceof MfaRecoveryError && error.code === 'read_failed';
}
