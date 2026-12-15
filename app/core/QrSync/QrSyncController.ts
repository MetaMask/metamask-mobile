import {
  AccountTreeSnapshot,
  AccountWalletPayloadType,
  type AccountTreePayload,
  type AccountWalletPayloadId,
  type AccountGroupPayloadId,
} from '@metamask/account-tree-controller';
import { KeyringType } from '@metamask/keyring-api/v2';
import { decodeMnemonicWords, toEntropySourceId } from '@metamask/keyring-sdk';
import { mnemonicToSeed } from '@metamask/scure-bip39';
import { wordlist } from '@metamask/scure-bip39/dist/wordlists/english';
import { BaseController, type StateMetadata } from '@metamask/base-controller';
import {
  ErrorCode,
  ProtocolError,
  type IKeyManager,
} from '@metamask/mobile-wallet-protocol-core';
import { WalletClient } from '@metamask/mobile-wallet-protocol-wallet-client';

import {
  QR_SYNC_CONTROLLER_NAME,
  type QrSyncControllerMessenger,
  type QrSyncControllerState,
} from './controller-types';
import type {
  QrSyncConnectionStatus,
  QrSyncError,
  QrSyncErrorCode,
  QrSyncPhase,
  QrSyncServiceEvent,
  QrSyncTestSyncReadyPayload,
  QrSyncWireMessage,
} from './types';
import { createQrSyncWalletClient } from './services/create-qr-sync-wallet-client';
import {
  isQrSyncReadyForSecretImport,
  parseQrSyncConnectionRequest,
  validateQrSyncPayloadForOnboarding,
} from './services/qr-sync-validation';
import {
  QrSyncActionTypes,
  QrSyncMessageVersion,
  QrSyncPhases,
  QrSyncProvisioningStatuses,
  QrSyncSyncFlows,
  RELAY_URL,
} from './constants';
import { routeIncomingQrSyncMessage } from './services/qr-sync-message-router';
import { hasTestOverrides } from '../../util/test/utils';
import {
  addQrSyncPhaseBreadcrumb,
  QrSyncOperations,
  QrSyncSurfaces,
  QrSyncTelemetrySources,
  reportQrSyncFailure,
} from './qrSyncTelemetry';
import { HdKeyring } from '@metamask/eth-hd-keyring/v2';
import AccountTreeInitService from '../../multichain-accounts/AccountTreeInitService';

// TODO: Export this in @metamask/account-tree-controller and import it from there.
/**
 * Constructs an {@link AccountWalletPayloadId} from an entropy source ID.
 *
 * @param entropySourceId - Stable entropy source ID returned by {@link HdKeyring.toEntropySourceId()}.
 * @returns The portable wallet payload ID.
 */
function toWalletPayloadId(entropySourceId: string): AccountWalletPayloadId {
  return `wallet:${entropySourceId}`;
}

/**
 * MWP rejects with these when the session request or handshake/OTP wait times out.
 * Callers must still decide OTP vs QR copy from whether an OTP was shown.
 */
function isMwpRequestExpiredError(error: unknown): boolean {
  if (!(error instanceof ProtocolError)) {
    return false;
  }

  return (
    error.code === ErrorCode.REQUEST_EXPIRED ||
    error.code === ErrorCode.OTP_ENTRY_TIMEOUT
  );
}

/**
 * Computes the deterministic wallet payload ID for a BIP-39 mnemonic.
 *
 * This MUST match the ID that `AccountTreeController` assigns to the primary
 * wallet after vault creation. The controller derives the ID via
 * `HdKeyring.toEntropySourceId()`, which runs
 * HMAC-SHA256(seed, "metamask:fingerprint"), takes the first 16 bytes,
 * and formats the result as `wallet:entropy:mnemonic:<uuid>`.
 * Critically, `seed` is the 64-byte BIP-39 PBKDF2 seed — not the raw 16-byte
 * BIP-39 entropy — so we must use `mnemonicToSeed`, not `mnemonicToEntropy`.
 *
 * During `AccountTreeController:importState`, `findLocalWalletMnemonicFromPayloadId`
 * compares the payload's wallet ID against every local wallet by strict string
 * equality. A mismatch causes it to attempt a second SRP import — which throws
 * because the keyring already contains that mnemonic — and the whole onboarding
 * flow fails before MetaMetrics is ever shown.
 *
 * The real MetaMask extension always sends the correct entropy-derived ID.
 * E2E payloads must do the same — a synthetic/mock ID cannot be used here
 * because the ID must be stable and consistent with what `initializeAccountTree`
 * already stored in the account tree before `importState` runs.
 */
async function computeWalletPayloadId(
  mnemonic: string,
): Promise<AccountWalletPayloadId> {
  const seed = await mnemonicToSeed(mnemonic, wordlist);
  return toWalletPayloadId(await toEntropySourceId('mnemonic', seed));
}

const metadata: StateMetadata<QrSyncControllerState> = {
  phase: {
    persist: false,
    includeInDebugSnapshot: true,
    includeInStateLogs: true,
    usedInUi: true,
  },
  connectionStatus: {
    persist: false,
    includeInDebugSnapshot: true,
    includeInStateLogs: true,
    usedInUi: true,
  },
  syncFlow: {
    persist: false,
    includeInDebugSnapshot: true,
    includeInStateLogs: true,
    usedInUi: false,
  },
  otp: {
    persist: false,
    includeInDebugSnapshot: false,
    includeInStateLogs: false,
    usedInUi: true,
  },
  error: {
    persist: false,
    includeInDebugSnapshot: true,
    includeInStateLogs: true,
    usedInUi: true,
  },
  pendingSecretImports: {
    persist: false,
    includeInDebugSnapshot: false,
    includeInStateLogs: false,
    usedInUi: true,
  },
  provisioningMetadata: {
    persist: true,
    includeInDebugSnapshot: false,
    includeInStateLogs: false,
    usedInUi: false,
  },
  provisioningStatus: {
    persist: true,
    includeInDebugSnapshot: false,
    includeInStateLogs: false,
    usedInUi: false,
  },
};

export const defaultQrSyncControllerState: QrSyncControllerState = {
  phase: QrSyncPhases.IDLE,
  connectionStatus: 'disconnected',
  syncFlow: null,
  pendingSecretImports: null,
  provisioningMetadata: null,
  provisioningStatus: null,
  otp: null,
  error: null,
};

/**
 * Controller that owns serialized QR sync state and coordinates runtime helpers.
 *
 * Runtime-only objects such as `WalletClient` are intentionally kept out of
 * controller state. `pendingSecretImports` holds secret material and is excluded
 * from debug snapshots, state logs, and persistence.
 */
export class QrSyncController extends BaseController<
  typeof QR_SYNC_CONTROLLER_NAME,
  QrSyncControllerState,
  QrSyncControllerMessenger
> {
  private readonly keyManager: IKeyManager;

  private readonly relayUrl: string;

  private readonly getIsOnboardingCompleted: () => boolean;

  private client: WalletClient | null = null;

  /**
   * Active or initializing session id from the scanned SessionRequest.
   * Claimed at scan start (before the wallet client attaches) so in-flight
   * teardown can tell a newer scan apart without a separate generation counter.
   */
  private sessionId: string | null = null;

  constructor({
    messenger,
    state,
    keyManager,
    relayUrl = RELAY_URL,
    getIsOnboardingCompleted,
  }: {
    messenger: QrSyncControllerMessenger;
    state?: Partial<QrSyncControllerState>;
    keyManager: IKeyManager;
    relayUrl?: string;
    getIsOnboardingCompleted: () => boolean;
  }) {
    super({
      name: QR_SYNC_CONTROLLER_NAME,
      messenger,
      metadata,
      state: {
        ...defaultQrSyncControllerState,
        ...state,
      },
    });

    this.keyManager = keyManager;
    this.relayUrl = relayUrl;
    this.getIsOnboardingCompleted = getIsOnboardingCompleted;
  }

  /**
   * Primary mobile entrypoint for QR sync.
   *
   * Expects the scanned deeplink
   * `metamask://connect/mwp?p=<base64-encoded-session-request>` (optional
   * `&c=1` when compressed). The controller validates the payload, creates the
   * wallet-side MWP session, attaches it, and starts the connection handshake.
   */
  public async handleScannedQrPayload(scannedQrData: string): Promise<void> {
    const connectionRequest = parseQrSyncConnectionRequest(scannedQrData);

    // Destroy any existing session before starting a new one.
    await this.destroySession();
    this.clearControllerState();

    const { sessionRequest } = connectionRequest;
    // Claim the SessionRequest id before awaiting client creation so a delayed
    // teardown from the previous session cannot clear this scan's init.
    this.sessionId = sessionRequest.id;

    // Capture sync flow once from local onboarding status at session start.
    this.update((state) => {
      state.syncFlow = this.getIsOnboardingCompleted()
        ? QrSyncSyncFlows.EXISTING_USER
        : QrSyncSyncFlows.NEW_USER;
    });
    this.transitionTo(QrSyncPhases.INITIALIZING);

    try {
      const { sessionId, client } = await createQrSyncWalletClient({
        sessionId: sessionRequest.id,
        keyManager: this.keyManager,
        relayUrl: this.relayUrl,
      });

      this.attachClient(client, sessionId);
      this.setConnectionStatus('connecting');
      await client.connect({ sessionRequest });
      await this.sendSyncOffer();
    } catch (error) {
      // MWP emits `error` then rethrows the same REQUEST_EXPIRED from `connect()`.
      // Prefer that coded failure over CHANNEL_INIT_FAILED, but do not terminate
      // twice when the error event already recorded OTP/session expiry.
      if (isMwpRequestExpiredError(error)) {
        this.terminateForMwpRequestExpired();
        return;
      }
      if (this.state.phase === QrSyncPhases.FAILED) {
        return;
      }
      this.terminateWithError(this.toQrSyncError(error, 'CHANNEL_INIT_FAILED'));
    }
  }

  /**
   * Resets serialized controller state and tears down any active session.
   * Clears secret material such as `pendingSecretImports` from memory.
   */
  public resetState(): void {
    this.destroySession().catch(() => undefined);
    this.clearControllerState();
  }

  /**
   * Whether ephemeral secrets are waiting for vault import.
   * UI callers should use this instead of reading `pendingSecretImports`.
   */
  public hasPendingSecretImports(): boolean {
    return this.state.pendingSecretImports !== null;
  }

  /**
   * E2E-only: apply an SRP sync-ready payload without MWP pairing.
   *
   * Constructs a minimal `AccountTreePayload` from the test parameters and
   * stores it as `pendingSecretImports` so `useQrSyncImportNavigation` can continue
   * the new-user or existing-user import path.
   *
   * @throws If `HAS_TEST_OVERRIDES` is not enabled, or onboarding requires a
   * primary mnemonic and the payload omits it.
   */
  public async applyTestSyncReadyPayload(
    payload: QrSyncTestSyncReadyPayload,
  ): Promise<void> {
    if (!hasTestOverrides) {
      throw new Error(
        'QrSyncController.applyTestSyncReadyPayload is only available when HAS_TEST_OVERRIDES=true',
      );
    }

    const mnemonic = payload.mnemonic?.trim();
    if (!mnemonic) {
      throw new Error(
        'QrSyncController.applyTestSyncReadyPayload requires a non-empty mnemonic',
      );
    }

    const walletId = await computeWalletPayloadId(mnemonic);
    const pendingPayload: AccountTreePayload = {
      version: 1,
      wallets: [
        {
          id: walletId,
          type: AccountWalletPayloadType.Mnemonic,
          value: Array.from(decodeMnemonicWords(mnemonic)),
          metadata: { name: payload.walletName ?? 'Extension Wallet' },
          groups: [
            {
              id: `${walletId}/0` as AccountGroupPayloadId,
              groupIndex: 0,
              metadata: {
                name: payload.accountName ?? 'Account 1',
                pinned: false,
                hidden: false,
              },
            },
          ],
        },
      ],
    };

    if (!this.getIsOnboardingCompleted()) {
      const payloadValidation =
        validateQrSyncPayloadForOnboarding(pendingPayload);
      if (!payloadValidation.valid && payloadValidation.error) {
        throw new Error(payloadValidation.error.message);
      }
    }

    const snapshot = await AccountTreeSnapshot.deserialize(pendingPayload);
    this.update((state) => {
      state.syncFlow = this.getIsOnboardingCompleted()
        ? QrSyncSyncFlows.EXISTING_USER
        : QrSyncSyncFlows.NEW_USER;
      state.pendingSecretImports = snapshot.stripMetadata().serialize();
      state.provisioningMetadata = snapshot.stripSecrets().serialize();
      state.provisioningStatus = QrSyncProvisioningStatuses.AWAITING_PASSWORD;
      state.phase = QrSyncPhases.REVIEWING_IMPORT;
      state.otp = null;
      state.error = null;
      state.connectionStatus = 'disconnected';
    });
  }

  /**
   * Cancels an in-progress sync: clears local controller state immediately so
   * waiting UI can leave device-linked presentation on the first back tap,
   * then notifies the extension when a peer session is attached. When there
   * is no client (e.g. waiting UI after SYNC_COMPLETED tore the channel down),
   * still clears local state.
   */
  public cancelSession(): void {
    // Clear UI state before any async peer notify. Waiting screens select on
    // phase; delaying clear until after sendResponse made a single back tap
    // look like a no-op until the relay round-trip finished.
    this.clearControllerState();

    if (this.client === null) {
      return;
    }

    this.notifyPeerAndEndSession(QrSyncActionTypes.SYNC_CANCEL).catch(
      () => undefined,
    );
  }

  /**
   * Phase B: imports wallet secrets into the keyring.
   *
   * Called from two entry points:
   * - **New-user**: `Authentication.newWalletAndRestore` after vault creation.
   * - **Existing-user**: `finishExistingUserSyncWithoutMnemonic` in the
   * add-device flow, before `startExistingUserQrMetadataProvisioning` (Phase C).
   *
   * Calls `AccountTreeController:importState` with the metadata-stripped snapshot.
   * For new users the primary mnemonic is also filtered out (account tree not yet
   * initialized); for existing users it is included so `importState` can match it
   * by entropy source ID and skip it safely. Errors are non-fatal: secrets are
   * cleared and the status advances to `SECRETS_IMPORTED` regardless so Phase C
   * can still apply metadata.
   */
  public async importRemainingSecrets(): Promise<void> {
    if (!isQrSyncReadyForSecretImport(this.state)) {
      return;
    }
    const { pendingSecretImports } = this.state;

    let snapshot = await AccountTreeSnapshot.deserialize(pendingSecretImports);

    // For new users only: filter out the primary HD wallet by stable entropy
    // source ID before calling importState. The primary SRP was just imported
    // into the vault during onboarding, so importing it again would be a
    // no-op at best; and for new users the account tree is not yet
    // initialized, so filtering it out by ID avoids that dependency.
    // For existing users the account tree is already initialized, so
    // importState can safely match the primary by entropy source ID itself.
    const isNewUser = this.state.syncFlow !== QrSyncSyncFlows.EXISTING_USER;
    if (isNewUser) {
      const primaryWalletId = await this.messenger.call(
        'KeyringController:withKeyringV2',
        { type: KeyringType.Hd },
        async ({ keyring }) =>
          toWalletPayloadId(await (keyring as HdKeyring).toEntropySourceId()),
      );
      snapshot = snapshot.filterWallets(
        (wallet) => wallet.id !== primaryWalletId,
      );
    }

    // NOTE: We need to initialize the account tree before importing any state. Since
    // `:importState` needs to read the account-tree to check if wallets already
    // exist. Also, worth noting that initializing the account-tree multiple times
    // is safe and idempotent.
    await AccountTreeInitService.initializeAccountTree();

    await this.messenger.call('AccountTreeController:importState', snapshot);

    try {
      this.finalizeSecretImport();
    } catch (error) {
      reportQrSyncFailure(error, {
        surface: QrSyncSurfaces.IMPORT,
        operation: QrSyncOperations.IMPORT_REMAINING_SECRETS_FINALIZE,
        phase: this.state.phase,
        source: QrSyncTelemetrySources.CONTROLLER_IMPORT_REMAINING,
        ...(this.state.syncFlow ? { syncFlow: this.state.syncFlow } : {}),
      });
    }
  }

  /**
   * Marks onboarding provisioning as failed and clears ephemeral secrets.
   * Persisted metadata is retained for potential retry (Phase C).
   */
  public markProvisioningFailed(): void {
    this.update((state) => {
      state.provisioningStatus = QrSyncProvisioningStatuses.FAILED;
      state.pendingSecretImports = null;
    });
  }

  /**
   * Marks metadata provisioning complete and clears persisted metadata.
   */
  public completeProvisioning(): void {
    this.update(() => ({
      ...defaultQrSyncControllerState,
      provisioningStatus: QrSyncProvisioningStatuses.COMPLETED,
    }));
  }

  /**
   * Clears ephemeral secrets and marks Phase B complete. Persisted metadata is
   * left as-is for Phase C to apply.
   */
  private finalizeSecretImport(): void {
    if (!this.state.provisioningMetadata) {
      throw new Error('QR sync finalize requires provisioning metadata');
    }

    this.update((state) => {
      state.pendingSecretImports = null;
      state.provisioningStatus = QrSyncProvisioningStatuses.SECRETS_IMPORTED;
    });
  }

  private attachClient(client: WalletClient, sessionId: string): void {
    if (this.client !== null) {
      throw new Error(
        'QrSyncController.attachClient called while a client already exists',
      );
    }

    this.client = client;
    this.sessionId = sessionId;
    this.bindClientListeners();
  }

  private readonly handleClientDisplayOtp = (
    otp: string,
    deadline: number,
  ): void => {
    this.handleSessionServiceEvent({
      type: QrSyncActionTypes.OTP_DISPLAY_GRANT,
      data: { otp, deadline },
    });
  };

  private readonly handleClientConnected = (): void => {
    // Wallet-client `connected` fires after the extension verifies OTP (handshake_ack).
    this.setConnectionStatus('connected');
  };

  private readonly handleClientDisconnected = (): void => {
    if (
      this.client === null ||
      this.state.phase === QrSyncPhases.IDLE ||
      this.state.phase === QrSyncPhases.COMPLETED ||
      this.state.phase === QrSyncPhases.FAILED
    ) {
      return;
    }

    this.terminateWithError({
      code: 'CHANNEL_DISCONNECTED',
      message: 'QR sync connection was lost.',
    });
  };

  private readonly handleClientMessage = (message: unknown): void => {
    this.processClientMessage(message).catch((error) => {
      this.terminateWithError(this.toQrSyncError(error, 'SYNC_FAILED'));
    });
  };

  private async processClientMessage(message: unknown): Promise<void> {
    const routedMessage = routeIncomingQrSyncMessage(message);

    if (!routedMessage) {
      return;
    }

    if (routedMessage.event.type === QrSyncActionTypes.SYNC_READY) {
      const isOnboardingCompleted = this.getIsOnboardingCompleted();
      if (!isOnboardingCompleted) {
        // If onboarding is not completed, we need to validate that the payload
        // includes a primary mnemonic with a value for vault creation.
        const payloadValidation = validateQrSyncPayloadForOnboarding(
          routedMessage.pendingPayload,
        );

        if (!payloadValidation.valid && payloadValidation.error) {
          this.terminateWithError(payloadValidation.error);
          return;
        }
      }

      if (!this.client) {
        throw this.toQrSyncError(new Error('Wallet client not found'));
      }
    }

    // Deserialize before transitioning to the next phase. Since deserializing the
    // account tree snapshot can be an asynchronous operation, we do it here to
    // ensure that the snapshot is ready when needed in the subsequent phase.
    const isSyncReady =
      routedMessage.event.type === QrSyncActionTypes.SYNC_READY;
    let syncReadySnapshot: AccountTreeSnapshot | null = null;
    if (isSyncReady) {
      const { pendingPayload: wirePayload } = routedMessage;
      if (wirePayload) {
        syncReadySnapshot = await AccountTreeSnapshot.deserialize(wirePayload);
      }
    }

    this.handleSessionServiceEvent(routedMessage.event);

    if (isSyncReady) {
      if (syncReadySnapshot) {
        this.update((state) => {
          state.pendingSecretImports = syncReadySnapshot
            .stripMetadata()
            .serialize();
          state.provisioningMetadata = syncReadySnapshot
            .stripSecrets()
            .serialize();
          state.provisioningStatus =
            QrSyncProvisioningStatuses.AWAITING_PASSWORD;
        });
      }

      this.sendSyncCompleted().catch(() => undefined);
    }
  }

  private readonly handleClientError = (error: Error): void => {
    this.setConnectionStatus('errored');
    if (isMwpRequestExpiredError(error)) {
      this.terminateForMwpRequestExpired();
      return;
    }
    this.handleSessionServiceEvent({
      type: QrSyncActionTypes.SYNC_ERROR,
      data: this.toClientSyncError(error),
    });
  };

  private readonly handleSessionServiceEvent = (
    event: QrSyncServiceEvent,
  ): void => {
    switch (event.type) {
      case QrSyncActionTypes.OTP_DISPLAY_GRANT:
        this.transitionTo(QrSyncPhases.DISPLAYING_OTP, {
          patch: (state) => {
            state.otp = event.data;
            state.error = null;
          },
        });
        break;
      case QrSyncActionTypes.SYNC_READY:
        this.transitionTo(QrSyncPhases.REVIEWING_IMPORT, {
          patch: (state) => {
            state.error = null;
          },
        });
        break;
      case QrSyncActionTypes.SYNC_COMPLETED:
        this.transitionTo(QrSyncPhases.COMPLETED, {
          patch: (state) => {
            state.otp = null;
            state.error = null;
          },
        });
        this.destroySession().catch(() => undefined);
        break;
      case QrSyncActionTypes.SYNC_CANCEL:
        // Peer-originated cancel (e.g. extension back) — keep FAILED so mobile
        // can show Import canceled instead of dropping to the scanner.
        this.markSessionFailed({
          code: 'SYNC_REJECTED',
          message: 'Sync was canceled on the extension.',
        });
        this.destroySession().catch(() => undefined);
        break;
      case QrSyncActionTypes.SYNC_ERROR:
        this.terminateWithError(event.data);
        break;
      default:
      // no-op
    }
  };

  private async sendSyncOffer(): Promise<void> {
    await this.sendMessage({
      type: QrSyncActionTypes.SYNC_OFFER,
      version: QrSyncMessageVersion.V1,
      data: {
        sessionId: this.sessionId ?? undefined,
        isOnboardingCompleted: this.getIsOnboardingCompleted(),
      },
    });

    this.transitionTo(QrSyncPhases.AWAITING_SYNC_READY, {
      patch: (state) => {
        state.otp = null;
      },
    });
  }

  private async sendSyncCompleted(): Promise<void> {
    await this.sendMessage({
      type: QrSyncActionTypes.SYNC_COMPLETED,
      version: QrSyncMessageVersion.V1,
    });

    this.transitionTo(QrSyncPhases.COMPLETED, {
      patch: (state) => {
        state.otp = null;
        state.error = null;
      },
    });
    await this.destroySession();
  }

  private async sendMessage(message: QrSyncWireMessage): Promise<void> {
    if (!this.client) {
      return this.terminateWithError(
        this.toQrSyncError(
          new Error('No connected session found'),
          'CHANNEL_DISCONNECTED',
        ),
      );
    }

    await this.client.sendResponse(message);
  }

  private transitionTo(
    phase: QrSyncPhase,
    options?: {
      errorCode?: QrSyncErrorCode;
      patch?: (state: QrSyncControllerState) => void;
    },
  ): void {
    const phaseFrom = this.state.phase;
    if (phaseFrom !== phase) {
      addQrSyncPhaseBreadcrumb({
        phaseFrom,
        phaseTo: phase,
        errorCode: options?.errorCode,
      });
    }
    this.update((state) => {
      state.phase = phase;
      options?.patch?.(state);
    });
  }

  private terminateWithError(error: QrSyncError): void {
    this.notifyPeerAndEndSession(QrSyncActionTypes.SYNC_ERROR, error).catch(
      () => undefined,
    );
  }

  private markSessionFailed(error: QrSyncError): void {
    reportQrSyncFailure(new Error(error.message), {
      surface: QrSyncSurfaces.SESSION,
      operation: QrSyncOperations.TERMINATE_WITH_ERROR,
      errorCode: error.code,
      phase: this.state.phase,
      source: QrSyncTelemetrySources.CONTROLLER,
      ...(this.state.syncFlow ? { syncFlow: this.state.syncFlow } : {}),
    });
    this.transitionTo(QrSyncPhases.FAILED, {
      errorCode: error.code,
      patch: (state) => {
        state.error = error;
      },
    });
  }

  /**
   * Detach before any await so a rescan can attach a new client, and so this
   * teardown cannot disconnect a replacement session.
   */
  private detachEndingClient(endingClient: WalletClient): void {
    if (this.client !== endingClient) {
      return;
    }
    this.unbindClientListeners();
    this.client = null;
    this.sessionId = null;
  }

  private async sendPeerEndNotification(
    endingClient: WalletClient,
    wireType:
      | typeof QrSyncActionTypes.SYNC_CANCEL
      | typeof QrSyncActionTypes.SYNC_ERROR,
    error?: QrSyncError,
  ): Promise<void> {
    const message: QrSyncWireMessage =
      wireType === QrSyncActionTypes.SYNC_ERROR && error
        ? {
            type: QrSyncActionTypes.SYNC_ERROR,
            version: QrSyncMessageVersion.V1,
            data: error,
          }
        : {
            type: QrSyncActionTypes.SYNC_CANCEL,
            version: QrSyncMessageVersion.V1,
          };

    try {
      await endingClient.sendResponse(message);
    } catch {
      // Best-effort peer notification; still terminate locally.
    }
  }

  private async disconnectClientQuietly(
    endingClient: WalletClient,
  ): Promise<void> {
    try {
      await endingClient.disconnect();
    } catch {
      // Best-effort teardown.
    }
  }

  private async notifyPeerAndEndSession(
    wireType:
      | typeof QrSyncActionTypes.SYNC_CANCEL
      | typeof QrSyncActionTypes.SYNC_ERROR,
    error?: QrSyncError,
  ): Promise<void> {
    const endingClient = this.client;
    const endingSessionId = this.sessionId;
    const isErrorTermination =
      wireType === QrSyncActionTypes.SYNC_ERROR && Boolean(error);

    if (isErrorTermination && error) {
      this.markSessionFailed(error);
    }

    if (endingClient) {
      this.detachEndingClient(endingClient);
      await this.sendPeerEndNotification(endingClient, wireType, error);
      await this.disconnectClientQuietly(endingClient);
    }

    if (isErrorTermination) {
      return;
    }

    // Skip clearing if a newer SessionRequest id was claimed while peer
    // notification was in flight (including the pre-attach INITIALIZING window).
    if (this.sessionId === null || this.sessionId === endingSessionId) {
      this.clearControllerState();
    }
  }

  private async destroySession(): Promise<void> {
    if (!this.client) {
      return;
    }

    this.unbindClientListeners();

    const client = this.client;
    this.client = null;
    this.sessionId = null;

    try {
      await client.disconnect();
    } catch {
      // Best-effort teardown.
    }
  }

  private bindClientListeners(): void {
    if (!this.client) {
      return;
    }

    this.client.on('display_otp', this.handleClientDisplayOtp);
    this.client.on('connected', this.handleClientConnected);
    this.client.on('disconnected', this.handleClientDisconnected);
    this.client.on('message', this.handleClientMessage);
    this.client.on('error', this.handleClientError);
  }

  private unbindClientListeners(): void {
    if (!this.client) {
      return;
    }

    this.client.off('display_otp', this.handleClientDisplayOtp);
    this.client.off('connected', this.handleClientConnected);
    this.client.off('disconnected', this.handleClientDisconnected);
    this.client.off('message', this.handleClientMessage);
    this.client.off('error', this.handleClientError);
  }

  private setConnectionStatus(status: QrSyncConnectionStatus): void {
    this.update((state) => {
      state.connectionStatus = status;
    });
  }

  /**
   * Maps MWP REQUEST_EXPIRED / OTP_ENTRY_TIMEOUT to the right failure UI.
   * - OTP was shown → OTP_EXPIRED (verification-code copy)
   * - Still initializing (stale QR) → SESSION_EXPIRED (QR-expired copy)
   * Skips if that outcome was already recorded (error event + connect rethrow).
   */
  private terminateForMwpRequestExpired(): void {
    const alreadyShowedOtp =
      this.state.otp !== null ||
      this.state.phase === QrSyncPhases.DISPLAYING_OTP;

    if (alreadyShowedOtp) {
      if (this.state.error?.code === 'OTP_EXPIRED') {
        return;
      }
      this.terminateWithError({
        code: 'OTP_EXPIRED',
        message: 'QR sync verification code has expired.',
      });
      return;
    }

    if (this.state.error?.code === 'SESSION_EXPIRED') {
      return;
    }
    this.terminateWithError({
      code: 'SESSION_EXPIRED',
      message: 'QR sync session request has expired.',
    });
  }

  private clearControllerState(): void {
    this.update(() => ({
      ...defaultQrSyncControllerState,
    }));
  }

  private toClientSyncError(error: Error): QrSyncError {
    return {
      code: 'SYNC_FAILED',
      message: error.message,
    };
  }

  private toQrSyncError(
    error: unknown,
    code: QrSyncErrorCode = 'INVALID_PAYLOAD',
  ): QrSyncError {
    const message = error instanceof Error ? error.message : String(error);

    return {
      code,
      message,
    };
  }
}
