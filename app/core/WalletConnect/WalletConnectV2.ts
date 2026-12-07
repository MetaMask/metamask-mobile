import { AccountsController } from '@metamask/accounts-controller';
import { toChecksumHexAddress } from '@metamask/controller-utils';
import { KeyringController } from '@metamask/keyring-controller';
import { PermissionController } from '@metamask/permission-controller';
import {
  NavigationContainerRef,
  ParamListBase,
} from '@react-navigation/native';
import { IWalletKit, WalletKit, WalletKitTypes } from '@reown/walletkit';
import { Core } from '@walletconnect/core';
import { SessionTypes } from '@walletconnect/types';
import { getSdkError } from '@walletconnect/utils';

import { updateWC2Metadata } from '../../../app/actions/sdk';
import {
  WC2VerifyContext,
  WC2VerifyValidation,
} from '../../../app/actions/sdk/state';
import { selectEvmChainId } from '../../selectors/networkController';
import { store } from '../../store';
import StorageWrapper from '../../store/storage-wrapper';
import Logger from '../../util/Logger';
import AppConstants from '../AppConstants';
import Engine from '../Engine';
import {
  getDefaultCaip25CaveatValue,
  getPermittedAccounts,
  updatePermittedChains,
} from '../Permissions';
import { INTERNAL_ORIGINS } from '../../constants/transaction';
import DevLogger from '../SDKConnect/utils/DevLogger';
import getAllUrlParams from '../SDKConnect/utils/getAllUrlParams.util';
import { wait, waitForKeychainUnlocked } from '../SDKConnect/utils/wait.util';
import extractApprovedAccounts from './extractApprovedAccounts';
import {
  enrichCaveatValueForEip155,
  getHostname,
  getScopedPermissions,
  hideWCLoadingState,
  parseWalletConnectUri,
  showWCLoadingState,
  isValidUrl,
} from './wc-utils';

import {
  Caip25CaveatType,
  Caip25EndowmentPermissionName,
} from '@metamask/chain-agnostic-permission';
import WalletConnect2Session from './WalletConnect2Session';
import { CaipChainId, KnownCaipNamespace } from '@metamask/utils';
import {
  buildSessionPropertiesByAdapters,
  enrichCaveatValueByAdapters,
  doesProposalOrSessionIncludeNamespace,
  filterNamespaces,
  getScopedPermissionsByAdapters,
} from './multichain';
import NavigationService from '../NavigationService';
import { MetaMetricsEvents } from '../Analytics/MetaMetrics.events';
import {
  getErrorMessage,
  isUserRejectedError,
} from '../../util/errorHandling/isUserRejectedError';
import { TransportType } from '../../components/hooks/useAnalytics/useAnalytics.types';
import { getWalletConnectSessionId } from './wc-analytics';
import { trackRemoteConnectionEvent } from '../../util/analytics/remoteConnectionTracking';
const { PROJECT_ID } = AppConstants.WALLET_CONNECT;
export const isWC2Enabled =
  typeof PROJECT_ID === 'string' && PROJECT_ID?.length > 0;

export const ERROR_MESSAGES = {
  INVALID_CHAIN: 'Invalid chainId',
  MANUAL_DISCONNECT: 'Manual disconnect',
  USER_REJECT: 'User reject',
  AUTO_REMOVE: 'Automatic removal',
  INVALID_ID: 'Invalid Id',
  INVALID_ORIGIN: 'Invalid origin',
};

// Safety timeout for the proposal serialization lock.
const PROPOSAL_LOCK_TIMEOUT_MS = 60_000;

// How long a pairing topic stays in seenTopics. Long enough to block the
// OS duplicate-delivery burst (~1 s), short enough to allow manual retries.
const SEEN_TOPIC_TTL_MS = 5_000;

interface WalletConnectConnectionTelemetry {
  // Analytics property names are the catalog's snake_case keys.
  // eslint-disable-next-line @typescript-eslint/naming-convention
  remote_session_id: string;
  // eslint-disable-next-line @typescript-eslint/naming-convention
  transport_type: typeof TransportType.WALLETCONNECT;
  // eslint-disable-next-line @typescript-eslint/naming-convention
  dapp_name: string;
  // eslint-disable-next-line @typescript-eslint/naming-convention
  dapp_url: string;
}

// TODO: Replace 'any' with type
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type SessionProposalPermissionController = PermissionController<any, any>;

interface PreparedSessionProposal {
  channelId: string;
  url: string;
  name: string;
  icon: string;
  connectionTelemetry: WalletConnectConnectionTelemetry;
  permissionsController: SessionProposalPermissionController;
}

function clearSessionProposalMetadata(): void {
  store.dispatch(updateWC2Metadata({ url: '', name: '', icon: '', id: '' }));
}

/**
 * Read WalletConnect Verify API context for domain risk detection.
 * If unavailable (error, timeout), return undefined so the UI treats it as a
 * clean connection (no malicious warnings). Verify failures must not block
 * the connection.
 */
function extractSessionProposalVerifyContext(
  proposal: WalletKitTypes.SessionProposal,
): WC2VerifyContext | undefined {
  let verifyContext: WC2VerifyContext | undefined;
  try {
    const rawVerify = (
      proposal as WalletKitTypes.SessionProposal & {
        verifyContext?: {
          verified?: {
            isScam?: boolean;
            validation?: string;
            origin?: string;
          };
        };
      }
    ).verifyContext;
    if (rawVerify?.verified) {
      verifyContext = {
        isScam: rawVerify.verified.isScam === true,
        validation:
          (rawVerify.verified.validation as WC2VerifyValidation) ??
          WC2VerifyValidation.UNKNOWN,
        verifiedOrigin: rawVerify.verified.origin,
      };
      DevLogger.log(
        `WC2::session_proposal verifyContext`,
        JSON.stringify(verifyContext),
      );
    }
  } catch (verifyErr) {
    DevLogger.log(
      `WC2::session_proposal failed to extract verifyContext`,
      verifyErr,
    );
    // Verify failures must not block the connection
  }
  return verifyContext;
}

function buildSessionProposalCaveatValue(
  proposalParams: WalletKitTypes.SessionProposal['params'],
): ReturnType<typeof enrichCaveatValueForEip155> {
  // Create a modified CAIP-25 caveat value that includes the current chain
  const caveatValue = getDefaultCaip25CaveatValue();

  // Let every non-EVM adapter enrich the CAIP-25 caveat value before
  // we persist permissions.
  const adapterEnrichedCaveatValue = enrichCaveatValueByAdapters({
    proposal: proposalParams,
    caveatValue,
  });

  // Seed the requested eip155 chains too, so the approval UI pre-selects
  // EVM networks alongside any adapter namespaces (e.g. Tron) instead of
  // defaulting to the adapter namespace only.
  return enrichCaveatValueForEip155({
    proposal: proposalParams,
    caveatValue: adapterEnrichedCaveatValue,
  });
}

function trackPermissionRequestFailure(
  err: unknown,
  connectionTelemetry: WalletConnectConnectionTelemetry,
): void {
  DevLogger.log(`WC2::session_proposal requestPermissions error`, {
    err,
  });
  // The dominant path here is the user declining the approval sheet.
  // Split that out from genuine errors so connection success rate isn't
  // polluted by user intent.
  //
  // The fallback message must be non-empty: containsUserRejectedError()
  // bails out before it ever looks at the error code when handed an empty
  // message, which would misclassify a bare `{ code: 4001 }` rejection.
  if (isUserRejectedError(err, 'unknown')) {
    trackRemoteConnectionEvent(
      MetaMetricsEvents.REMOTE_CONNECTION_REQUEST_REJECTED,
      { ...connectionTelemetry },
    );
  } else {
    trackRemoteConnectionEvent(
      MetaMetricsEvents.REMOTE_CONNECTION_REQUEST_FAILED,
      {
        ...connectionTelemetry,
        failure_reason: 'request_permissions_failed',
        error_message_sample: getErrorMessage(err, 'unknown').slice(0, 200),
      },
    );
  }
}

function permitCurrentEip155Chain({
  channelId,
  hostname,
  walletChainIdDecimal,
}: {
  channelId: string;
  hostname: string;
  walletChainIdDecimal: number;
}): void {
  try {
    const hexChainId = `0x${walletChainIdDecimal.toString(
      16,
    )}` as `0x${string}`;
    DevLogger.log(
      `WC2::session_proposal ensuring chain ${hexChainId} is permitted for ${hostname}`,
    );

    updatePermittedChains(channelId, [`eip155:${walletChainIdDecimal}`]);
    DevLogger.log(`WC2::session_proposal chain permission added successfully`);
  } catch (err) {
    DevLogger.log(`WC2::session_proposal error adding chain permission`, err);
  }
}

export class WC2Manager {
  private static instance: WC2Manager;
  private static _initialized = false;
  private navigation?: NavigationContainerRef<ParamListBase>;
  private web3Wallet: IWalletKit;
  private sessions: { [topic: string]: WalletConnect2Session };
  private deeplinkSessions: {
    [pairingTopic: string]: { redirectUrl?: string; origin: string };
  } = {};

  // Serializes proposal handling so concurrent proposals don't fight
  // over shared state (wc2Metadata, navigation, approval queue).
  private proposalLock: Promise<void> = Promise.resolve();
  // Deduplicates connect() calls for the same pairing topic.
  // Entries auto-expire after SEEN_TOPIC_TTL_MS to allow manual retries.
  private seenTopics = new Set<string>();
  // Deduplicates session_proposal events (the relay can fire duplicates).
  private handledProposalIds = new Set<number>();

  private constructor(
    web3Wallet: IWalletKit,
    deeplinkSessions: {
      [topic: string]: { redirectUrl?: string; origin: string };
    },
    navigation: NavigationContainerRef<ParamListBase>,
    sessions: { [topic: string]: WalletConnect2Session } = {},
  ) {
    this.web3Wallet = web3Wallet;
    this.deeplinkSessions = deeplinkSessions;
    this.navigation = navigation;
    this.sessions = sessions;

    DevLogger.log(`WC2Manager::constructor()`, navigation);

    web3Wallet.on('session_proposal', this.onSessionProposal.bind(this));
    web3Wallet.on('session_request', this.onSessionRequest.bind(this));
    web3Wallet.on(
      'session_delete',
      async (event: WalletKitTypes.SessionDelete) => {
        const session =
          this.getSession(event.topic) || this.sessions[event.topic]?.session;
        if (session && deeplinkSessions[session?.pairingTopic]) {
          delete deeplinkSessions[session.pairingTopic];
          await StorageWrapper.setItem(
            AppConstants.WALLET_CONNECT.DEEPLINK_SESSIONS,
            JSON.stringify(this.deeplinkSessions),
          );
        }
        // Remove session from local list
        this.sessions[event.topic]?.removeListeners();
        delete this.sessions[event.topic];
      },
    );

    // Single source of truth for re-emitting WC session updates on account changes (EIP155 or adapters).
    // Update all sessions in parallel
    Engine.controllerMessenger.subscribe(
      'AccountTreeController:selectedAccountGroupChange',
      () => {
        for (const topic of Object.keys(this.sessions)) {
          const session = this.sessions[topic];
          void session
            .updateSession({ chainId: 0, accounts: [] })
            .catch((err) => {
              DevLogger.log(
                `WC2::selectedAccountGroupChange updateSession failed topic=${topic}`,
                err,
              );
            });
        }
      },
    );
  }

  // Milliseconds to wait between consecutive session restorations on startup.
  private static readonly SESSION_RESTORE_STAGGER_MS = 200;

  /**
   * Restores all active WalletConnect sessions one at a time.
   *
   * This method processes sessions serially with a small delay between
   * each one so that relay traffic is smoothed out over time.
   */
  private async restoreSessions(): Promise<void> {
    const activeSessions = this.getSessions();
    if (!activeSessions?.length) {
      return;
    }

    const accountsController = (
      Engine.context as {
        AccountsController: AccountsController;
      }
    ).AccountsController;

    const selectedInternalAccountChecksummedAddress = toChecksumHexAddress(
      accountsController.getSelectedAccount().address,
    );

    const permissionController = (
      Engine.context as {
        // TODO: Replace 'any' with type
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        PermissionController: PermissionController<any, any>;
      }
    ).PermissionController;

    for (const session of activeSessions) {
      if (INTERNAL_ORIGINS.includes(session.peer.metadata.url)) {
        console.warn(
          `WC2::init skipping session with invalid url: ${session.topic}`,
        );
        continue;
      }

      const sessionKey = session.topic;
      const pairingTopic = session.pairingTopic;
      try {
        const wcSession = new WalletConnect2Session({
          web3Wallet: this.web3Wallet,
          channelId: pairingTopic,
          navigation: this.navigation,
          deeplink:
            typeof this.deeplinkSessions[session.pairingTopic] !== 'undefined',
          session,
        });
        this.sessions[sessionKey] = wcSession;

        // Find approvedAccounts for current sessions
        DevLogger.log(
          `WC2::init getPermittedAccounts for ${sessionKey} origin=${sessionKey}`,
          JSON.stringify(permissionController.state, null, 2),
        );
        const accountPermission = permissionController.getPermission(
          pairingTopic,
          'eth_accounts',
        );

        DevLogger.log(
          `WC2::init accountPermission`,
          JSON.stringify(accountPermission, null, 2),
        );

        let approvedAccounts = getPermittedAccounts(pairingTopic) ?? [];

        DevLogger.log(
          `WC2::init approvedAccounts id ${accountPermission?.id}`,
          approvedAccounts,
        );

        if (approvedAccounts?.length === 0) {
          DevLogger.log(
            `WC2::init fallback to parsing accountPermission`,
            accountPermission,
          );
          // FIXME: Why getPermitted accounts doesn't work???
          approvedAccounts = extractApprovedAccounts(accountPermission);
          DevLogger.log(`WC2::init approvedAccounts`, approvedAccounts);
        }

        updatePermittedChains(pairingTopic, wcSession.getAllowedChainIds, true);

        const chainId = wcSession.getCurrentChainId();

        const nChainId = parseInt(chainId, 16);
        DevLogger.log(
          `WC2::init updateSession session=${pairingTopic} chainId=${chainId} nChainId=${nChainId} selectedAddress=${selectedInternalAccountChecksummedAddress}`,
          approvedAccounts,
        );
        await this.sessions[sessionKey].updateSession({
          chainId: nChainId,
          accounts: approvedAccounts,
        });
      } catch (err) {
        console.warn(`WC2::init can't update session ${sessionKey}`);
      }
      await wait(WC2Manager.SESSION_RESTORE_STAGGER_MS);
    }
  }

  protected static async initCore(projectId: string | undefined) {
    try {
      if (typeof projectId === 'string' && projectId.length > 0) {
        return new Core({
          projectId,
          logger: 'fatal',
        });
      }
      throw new Error('WC2::init Init Missing projectId');
    } catch (err) {
      console.warn(`WC2::init Init failed due to ${err}`);
      throw err;
    }
  }

  public static async init({
    sessions = {},
  }: {
    sessions?: { [topic: string]: WalletConnect2Session };
  }) {
    if (!isWC2Enabled) {
      console.warn(`WC2::init WC2 is not enabled --- SKIP INIT`);

      //If WC is not enabled, we don't need to initialize it
      return;
    }

    const navigation = NavigationService.navigation;

    if (!navigation) {
      console.warn(`WC2::init missing navigation --- SKIP INIT`);
      return;
    }

    if (this.instance || this._initialized) {
      DevLogger.log(`WC2::init already initialized`);
      // already initialized
      return this.instance;
    }
    // Keep at the beginning to prevent double instance from react strict double rendering
    this._initialized = true;

    await wait(1000); // add delay to let the keyringController to be initialized

    // Wait for keychain to be unlocked before initializing WalletConnect
    const keyringController = (
      Engine.context as { KeyringController: KeyringController }
    ).KeyringController;

    await waitForKeychainUnlocked({
      keyringController,
      context: 'WalletConnectV2::init',
    });
    const currentRouteName = navigation.getCurrentRoute()?.name;

    const chainId = parseInt(selectEvmChainId(store.getState()), 16);

    DevLogger.log(
      `WalletConnectV2::init() chainId=${chainId} currentRouteName=${currentRouteName}`,
    );

    const core = await WC2Manager.initCore(PROJECT_ID);

    let web3Wallet;
    // Extract chainId from controller
    const options: WalletKitTypes.Options = {
      core,
      metadata: AppConstants.WALLET_CONNECT.METADATA,
    };

    try {
      web3Wallet = await WalletKit.init(options);
    } catch (err) {
      DevLogger.log(`WC2::init() failed to init -- Try again`, err);
      // TODO Sometime needs to init twice --- not sure why...
      web3Wallet = await WalletKit.init(options);
    }

    let deeplinkSessions = {};
    try {
      const unparsedDeeplinkSessions = await StorageWrapper.getItem(
        AppConstants.WALLET_CONNECT.DEEPLINK_SESSIONS,
      );

      if (unparsedDeeplinkSessions) {
        deeplinkSessions = JSON.parse(unparsedDeeplinkSessions);
      }
    } catch (err) {
      console.warn(`WC2@init() Failed to parse storage values`);
    }

    try {
      // Add delay before returning instance
      await wait(1000);
      this.instance = new WC2Manager(
        web3Wallet,
        deeplinkSessions,
        navigation,
        sessions,
      );
      await this.instance.restoreSessions();
    } catch (error) {
      Logger.error(error as Error, `WC2@init() failed to create instance`);
    }

    return this.instance;
  }

  public static async getInstance(): Promise<WC2Manager> {
    let waitCount = 1;
    return new Promise((resolve) => {
      const interval = setInterval(() => {
        if (this.instance) {
          if (waitCount % 10 === 0) {
            DevLogger.log(
              `WalletConnectV2::getInstance() slow waitCount=${waitCount}`,
            );
          }
          clearInterval(interval);
          resolve(this.instance);
        }
        waitCount += 1;
      }, 100);
    });
  }

  public getSessions(): SessionTypes.Struct[] {
    return Object.values(this.web3Wallet.getActiveSessions() || {});
  }

  public getSession(topic: string): SessionTypes.Struct | undefined {
    return this.getSessions().find((session) => session.topic === topic);
  }

  public async removeSession(session: SessionTypes.Struct) {
    try {
      // Use disconnectSession directly
      await this.web3Wallet.disconnectSession({
        topic: session.topic,
        reason: getSdkError('USER_DISCONNECTED'),
      });

      // Remove session from local list
      this.sessions[session.topic]?.removeListeners();
      delete this.sessions[session.topic];

      // Remove associated permissions
      const permissionsController = (
        Engine.context as {
          // TODO: Replace 'any' with type
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          PermissionController: PermissionController<any, any>;
        }
      ).PermissionController;
      DevLogger.log(
        `WC2::removeSession revokeAllPermissions for ${session.pairingTopic}`,
        permissionsController.state,
      );
      permissionsController.revokeAllPermissions(session.pairingTopic);
    } catch (err) {
      DevLogger.log(`WC2::removeSession error while disconnecting`, err);
    }
  }

  public async removeAll() {
    this.deeplinkSessions = {};
    // Tear down WalletConnect2Session (Redux subscription, BackgroundBridge)
    // before clearing the map. Otherwise session_delete may run after this.sessions
    // is empty and skip removeListeners(), leaking listeners and relay churn.
    const wcSessions = Object.values(this.sessions);
    await Promise.allSettled(
      wcSessions.map((wcSession) => wcSession.removeListeners()),
    );
    this.sessions = {};

    const actives = this.web3Wallet.getActiveSessions() || {};
    const permissionsController = (
      Engine.context as {
        // TODO: Replace 'any' with type
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        PermissionController: PermissionController<any, any>;
      }
    ).PermissionController;

    Object.values(actives).forEach(async (session) => {
      try {
        permissionsController.revokeAllPermissions(session.pairingTopic);
      } catch (err) {
        DevLogger.log(
          `WC2::removeAll revokeAllPermissions failed for ${session.pairingTopic}`,
          err,
        );
      }

      this.web3Wallet
        .disconnectSession({
          topic: session.topic,
          reason: { code: 1, message: ERROR_MESSAGES.MANUAL_DISCONNECT },
        })
        .catch((err) => {
          console.warn(`Can't remove active session ${session.topic}`, err);
        });
    });

    await StorageWrapper.setItem(
      AppConstants.WALLET_CONNECT.DEEPLINK_SESSIONS,
      JSON.stringify(this.deeplinkSessions),
    );
  }

  public async removePendings() {
    const pending = this.web3Wallet.getPendingSessionProposals() || {};
    Object.values(pending).forEach(async (session) => {
      this.web3Wallet
        .rejectSession({
          id: session.id,
          reason: { code: 1, message: ERROR_MESSAGES.AUTO_REMOVE },
        })
        .catch((err) => {
          console.warn(`Can't remove pending session ${session.id}`, err);
        });
    });

    const requests = this.web3Wallet.getPendingSessionRequests() || [];
    requests.forEach(async (request) => {
      try {
        await this.web3Wallet.respondSessionRequest({
          topic: request.topic,
          response: {
            id: request.id,
            jsonrpc: '2.0',
            error: { code: 1, message: ERROR_MESSAGES.INVALID_ID },
          },
        });
      } catch (err) {
        console.warn(`Can't remove request ${request.id}`, err);
      }
    });
  }

  async onSessionProposal(proposal: WalletKitTypes.SessionProposal) {
    const handle = () =>
      Promise.race([
        this._handleSessionProposal(proposal),
        new Promise<void>((resolve) =>
          setTimeout(() => {
            console.warn(
              `WC2::session_proposal lock timeout for id=${proposal.id}`,
            );
            resolve();
          }, PROPOSAL_LOCK_TIMEOUT_MS),
        ),
      ]);

    // Chain onto the lock. The error handler ensures a failed proposal
    // doesn't prevent subsequent proposals from being processed.
    this.proposalLock = this.proposalLock.then(handle, handle);
    await this.proposalLock;
  }

  private async _handleSessionProposal(
    proposal: WalletKitTypes.SessionProposal,
  ): Promise<void> {
    if (this.handledProposalIds.has(proposal.id)) {
      return;
    }
    this.handledProposalIds.add(proposal.id);

    const prepared = this.prepareSessionProposal(proposal);

    trackRemoteConnectionEvent(
      MetaMetricsEvents.REMOTE_CONNECTION_REQUEST_RECEIVED,
      { ...prepared.connectionTelemetry },
    );

    const verifyContext = extractSessionProposalVerifyContext(proposal);

    if (
      await this.rejectDisallowedSessionProposal(
        proposal,
        prepared.url,
        prepared.connectionTelemetry,
      )
    ) {
      return;
    }

    // Extract the hostname to ensure we're consistent with permission checks
    const hostname = getHostname(prepared.url);
    // Keep the full url for logging and UI display
    const origin = prepared.url;

    DevLogger.log(
      `WC2::session_proposal metadata url=${origin} hostname=${hostname}`,
    );

    // Save connection info to redux store for the approval UI.
    store.dispatch(
      updateWC2Metadata({
        url: prepared.url,
        name: prepared.name,
        icon: prepared.icon,
        id: prepared.channelId,
        verifyContext,
      }),
    );

    const doesProposalIncludeEip155 = doesProposalOrSessionIncludeNamespace({
      proposalOrSession: proposal.params,
      namespace: KnownCaipNamespace.Eip155,
    });

    // Get the current chain ID to include in permissions
    const walletChainIdHex = selectEvmChainId(store.getState());
    const walletChainIdDecimal = parseInt(walletChainIdHex, 16);

    const permissionsGranted = await this.requestSessionProposalPermissions({
      proposal,
      prepared,
      hostname,
      doesProposalIncludeEip155,
      walletChainIdDecimal,
    });
    if (!permissionsGranted) {
      return;
    }

    await this.approveSessionProposal({
      proposal,
      prepared,
      hostname,
      doesProposalIncludeEip155,
      walletChainIdHex,
      walletChainIdDecimal,
    });
  }

  private prepareSessionProposal(
    proposal: WalletKitTypes.SessionProposal,
  ): PreparedSessionProposal {
    //  Open session proposal modal for confirmation / rejection
    const { id, params } = proposal;

    const pairingTopic = proposal.params.pairingTopic;
    const channelId = `${pairingTopic}`;
    DevLogger.log(
      `WC2::session_proposal id=${id} pairingTopic=${pairingTopic}`,
      params,
    );

    hideWCLoadingState({ navigation: this.navigation });

    const permissionsController = (
      Engine.context as {
        PermissionController: SessionProposalPermissionController;
      }
    ).PermissionController;

    const { proposer } = params;
    const { metadata } = proposer;
    const url = metadata.url ?? '';
    const name = metadata.description ?? '';
    const icons = metadata.icons;
    const icon = icons?.[0] ?? '';

    // Telemetry context for this connection attempt. `remote_session_id` is
    // derived from the pairing topic so it matches the id the session's
    // BackgroundBridge will later stamp onto transaction/signature events —
    // that pairing is what makes conversion-to-transaction measurable.
    // `dapp_name`/`dapp_url` are self-reported by the dapp (see the trust
    // caveats on WalletConnect2Session.selfReportedUrl) and are reporting
    // dimensions only.
    const connectionTelemetry = {
      remote_session_id: getWalletConnectSessionId(channelId),
      transport_type: TransportType.WALLETCONNECT,
      // Deliberately metadata.name, not the local `name` above — that one
      // holds metadata.description because it feeds the approval UI.
      dapp_name: metadata.name ?? '',
      dapp_url: url,
    };

    return {
      channelId,
      url,
      name,
      icon,
      connectionTelemetry,
      permissionsController,
    };
  }

  /**
   * Reject proposals whose dapp URL is invalid or is an internal origin.
   * Returns true when the proposal was rejected.
   */
  private async rejectDisallowedSessionProposal(
    proposal: WalletKitTypes.SessionProposal,
    url: string,
    connectionTelemetry: WalletConnectConnectionTelemetry,
  ): Promise<boolean> {
    // Validate new session proposal URL without normalizing - reject if invalid.
    if (!isValidUrl(url)) {
      console.warn(`WC2::session_proposal rejected - invalid dApp URL: ${url}`);
      trackRemoteConnectionEvent(
        MetaMetricsEvents.REMOTE_CONNECTION_REQUEST_FAILED,
        {
          ...connectionTelemetry,
          failure_reason: 'invalid_dapp_url',
        },
      );
      await this.web3Wallet.rejectSession({
        id: proposal.id,
        reason: getSdkError('USER_REJECTED_METHODS'),
      });
      return true;
    }

    // Prevent external connections from using internal origins
    // This is an external connection (WalletConnect), so block any internal origin
    if (INTERNAL_ORIGINS.includes(url)) {
      console.warn(`WC2::session_proposal rejected - invalid url: ${url}`);
      trackRemoteConnectionEvent(
        MetaMetricsEvents.REMOTE_CONNECTION_REQUEST_FAILED,
        {
          ...connectionTelemetry,
          failure_reason: 'internal_origin_blocked',
        },
      );
      await this.web3Wallet.rejectSession({
        id: proposal.id,
        reason: getSdkError('USER_REJECTED_METHODS'),
      });
      return true;
    }

    return false;
  }

  private async requestSessionProposalPermissions({
    proposal,
    prepared,
    hostname,
    doesProposalIncludeEip155,
    walletChainIdDecimal,
  }: {
    proposal: WalletKitTypes.SessionProposal;
    prepared: PreparedSessionProposal;
    hostname: string;
    doesProposalIncludeEip155: boolean;
    walletChainIdDecimal: number;
  }): Promise<boolean> {
    try {
      const enrichedCaveatValue = buildSessionProposalCaveatValue(
        proposal.params,
      );

      // Important: Use hostname as the origin for permission request to ensure consistency
      DevLogger.log(
        `WC2::session_proposal requestPermissions for hostname and channelId`,
        {
          hostname,
          caveatValue: enrichedCaveatValue,
          channelId: prepared.channelId,
        },
      );

      await prepared.permissionsController.requestPermissions(
        { origin: prepared.channelId },
        {
          [Caip25EndowmentPermissionName]: {
            caveats: [
              {
                type: Caip25CaveatType,
                value: enrichedCaveatValue,
              },
            ],
          },
        },
      );

      // Add a small delay to ensure permission is fully recorded
      await new Promise((resolve) => setTimeout(resolve, 500));

      // Explicitly add the current chain to permissions
      if (doesProposalIncludeEip155) {
        permitCurrentEip155Chain({
          channelId: prepared.channelId,
          hostname,
          walletChainIdDecimal,
        });
      }
    } catch (err) {
      trackPermissionRequestFailure(err, prepared.connectionTelemetry);
      await this.web3Wallet.rejectSession({
        id: proposal.id,
        reason: getSdkError('USER_REJECTED_METHODS'),
      });
      // Clear stale metadata so it doesn't bleed into the next proposal.
      clearSessionProposalMetadata();
      return false;
    }

    return true;
  }

  private async approveSessionProposal({
    proposal,
    prepared,
    hostname,
    doesProposalIncludeEip155,
    walletChainIdHex,
    walletChainIdDecimal,
  }: {
    proposal: WalletKitTypes.SessionProposal;
    prepared: PreparedSessionProposal;
    hostname: string;
    doesProposalIncludeEip155: boolean;
    walletChainIdHex: ReturnType<typeof selectEvmChainId>;
    walletChainIdDecimal: number;
  }): Promise<void> {
    let didEstablish = false;

    try {
      const approvedAccounts = getPermittedAccounts(prepared.channelId);

      DevLogger.log(`WC2::session_proposal getScopedPermissions`, {
        hostname,
        approvedAccounts,
        walletChainIdHex,
        walletChainIdDecimal,
      });

      // Use getScopedPermissions to get properly formatted namespaces
      const evmNamespaces = await getScopedPermissions({
        channelId: prepared.channelId,
      });
      const adaptersNamespaces = await getScopedPermissionsByAdapters({
        channelId: prepared.channelId,
      });
      const namespaces = {
        ...evmNamespaces,
        ...adaptersNamespaces,
      };

      const onlyRequiredOrOptionalNamespaces = filterNamespaces({
        proposalOrSession: proposal.params,
        namespaces,
      });

      DevLogger.log(
        `WC2::session_proposal namespaces`,
        onlyRequiredOrOptionalNamespaces,
      );

      const sessionProperties = buildSessionPropertiesByAdapters({
        proposal: proposal.params,
      });
      const hasSessionProperties =
        sessionProperties && Object.keys(sessionProperties).length > 0;

      const activeSession = await this.web3Wallet.approveSession({
        id: proposal.id,
        namespaces: onlyRequiredOrOptionalNamespaces,
        ...(hasSessionProperties ? { sessionProperties } : {}),
      });

      const deeplink = !!this.deeplinkSessions[activeSession.pairingTopic];
      const session = new WalletConnect2Session({
        session: activeSession,
        channelId: prepared.channelId,
        deeplink,
        web3Wallet: this.web3Wallet,
        navigation: this.navigation,
      });

      this.sessions[activeSession.topic] = session;

      // Terminal success for the funnel. Emitted as soon as the session is
      // approved and registered — the follow-up updateSession/chainChanged
      // calls below are notifications to an already-established connection,
      // so failing them shouldn't retroactively make this a failed connect.
      didEstablish = true;
      trackRemoteConnectionEvent(
        MetaMetricsEvents.REMOTE_CONNECTION_ESTABLISHED,
        {
          ...prepared.connectionTelemetry,
          is_deeplink: deeplink,
        },
      );

      await this.enforceSessionLimit();

      DevLogger.log(`WC2::session_proposal updateSession`, {
        chainId: walletChainIdDecimal,
        accounts: approvedAccounts,
      });

      // Immediately notify dapp of wallet's active chain
      await session.updateSession({
        chainId: walletChainIdDecimal,
        accounts: approvedAccounts,
      });

      // We decided not to support chain switching for non-EVM
      // We only keep the chainChanged emission logic for EVM though
      if (doesProposalIncludeEip155) {
        // Check if the chain is in the approved chains list before emitting event
        const caipChainId = `eip155:${walletChainIdDecimal}` as CaipChainId;
        const approvedChains = namespaces?.eip155?.chains || [];

        DevLogger.log(`WC2::session_proposal emitSessionEvent`, {
          topic: activeSession.topic,
          event: {
            name: 'chainChanged',
            data: walletChainIdHex,
          },
          chainId: caipChainId,
          approvedChains,
        });

        await this.web3Wallet.emitSessionEvent({
          topic: activeSession.topic,
          event: {
            name: 'chainChanged',
            data: walletChainIdHex,
          },
          chainId: caipChainId,
        });
      }

      if (deeplink) {
        session.redirect('onSessionProposal');
      }
    } catch (err) {
      console.error(`invalid wallet status`, err);
      // Only a failure if we never got as far as registering the session.
      // Post-approval notification errors are logged above but must not
      // double-count against an already-established connection.
      if (!didEstablish) {
        trackRemoteConnectionEvent(
          MetaMetricsEvents.REMOTE_CONNECTION_REQUEST_FAILED,
          {
            ...prepared.connectionTelemetry,
            failure_reason: 'approve_session_failed',
            error_message_sample: getErrorMessage(err, 'unknown').slice(0, 200),
          },
        );
      }
    } finally {
      clearSessionProposalMetadata();
    }
  }

  private async enforceSessionLimit() {
    const activeSessions = this.getSessions();
    const limit = AppConstants.WALLET_CONNECT.LIMIT_SESSIONS;

    if (activeSessions.length <= limit) {
      return;
    }

    const oldestSession = activeSessions.reduce((oldest, session) =>
      session.expiry < oldest.expiry ? session : oldest,
    );

    DevLogger.log(
      `WC2::enforceSessionLimit removing oldest session topic=${oldestSession.topic} (${activeSessions.length} sessions exceed limit of ${limit})`,
    );

    await this.removeSession(oldestSession);
  }

  private async onSessionRequest(requestEvent: WalletKitTypes.SessionRequest) {
    const keyringController = (
      Engine.context as { KeyringController: KeyringController }
    ).KeyringController;
    await waitForKeychainUnlocked({
      keyringController,
      context: 'WalletConnectV2::onSessionRequest',
    });

    try {
      const session = this.sessions[requestEvent.topic];

      if (!session) {
        console.warn(`WC2 invalid session topic ${requestEvent.topic}`);
        await this.web3Wallet.respondSessionRequest({
          topic: requestEvent.topic,
          response: {
            id: requestEvent.id,
            jsonrpc: '2.0',
            error: { code: 1, message: ERROR_MESSAGES.INVALID_ID },
          },
        });

        return;
      }

      await session.handleRequest(requestEvent);
    } catch (err) {
      console.error(
        `WC2::onSessionRequest() Error while handling request`,
        err,
      );
    }
  }

  public isWalletConnect(origin: string) {
    const sessions = this.getSessions();
    return sessions.some((session) => session.peer.metadata.url === origin);
  }

  public async connect({
    wcUri,
    redirectUrl,
    origin,
  }: {
    wcUri: string;
    redirectUrl?: string;
    origin: string; // deeplink or qrcode
  }) {
    try {
      Logger.log(
        `WC2Manager::connect ${wcUri} origin=${origin} redirectUrl=${redirectUrl} navigation=${
          this.navigation !== undefined
        }`,
      );
      const params = parseWalletConnectUri(wcUri);
      const isDeepLink = origin === AppConstants.DEEPLINKS.ORIGIN_DEEPLINK;

      const rawParams = getAllUrlParams(wcUri);
      // First check if the url continas sessionTopic, meaning it is only here from an existing connection (so we don't need to create pairing)
      if (rawParams.sessionTopic) {
        const { sessionTopic } = rawParams;
        const session = this.sessions[sessionTopic];
        if (session) {
          session.setDeeplink(true);

          if (!session.isHandlingRequest()) {
            showWCLoadingState({ navigation: this.navigation });
          }
          return;
        }

        // If the session is not found, we need to create a new session
        // but this should never happen?
        console.warn(
          `WC2Manager::connect session not found for sessionTopic=${sessionTopic}`,
        );
      }

      if (params.version === 1) {
        // WalletConnect V1 was shut down on June 28, 2023. V1 URIs are no longer supported.
        console.warn(
          `WalletConnect V1 is no longer supported. V1 was shut down on June 28, 2023. URI: ${wcUri}`,
        );
        return;
      }

      if (params.version === 2) {
        // check if already connected
        const activeSession = this.getSessions().find(
          (session) =>
            session.topic === params.topic ||
            session.pairingTopic === params.topic,
        );
        if (activeSession) {
          this.sessions[activeSession.topic]?.setDeeplink(isDeepLink);
          return;
        }

        // Deduplicate: the OS can deliver the same deeplink multiple times.
        if (this.seenTopics.has(params.topic)) {
          return;
        }
        this.seenTopics.add(params.topic);
        setTimeout(
          () => this.seenTopics.delete(params.topic),
          SEEN_TOPIC_TTL_MS,
        );

        // cleanup uri before pairing.
        const cleanUri = wcUri.startsWith('wc://')
          ? wcUri.replace('wc://', 'wc:')
          : wcUri;
        showWCLoadingState({ navigation: this.navigation });

        const paired = await this.web3Wallet.core.pairing.pair({
          uri: cleanUri,
        });
        if (isDeepLink) {
          DevLogger.log(
            `WC2::connect deeplink paired=${paired.topic} show loading modal`,
          );
          this.deeplinkSessions[paired.topic] = {
            redirectUrl,
            origin,
          };
          // keep list of deeplinked origin
          await StorageWrapper.setItem(
            AppConstants.WALLET_CONNECT.DEEPLINK_SESSIONS,
            JSON.stringify(this.deeplinkSessions),
          );
        }
        return;
      }

      console.warn(`Invalid wallet connect uri`, wcUri);
    } catch (err) {
      console.error(`Failed to connect uri=${wcUri}`, err);
    }
  }
}

export default WC2Manager;
