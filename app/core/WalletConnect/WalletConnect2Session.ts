import { WalletDevice } from '@metamask/transaction-controller';
import { validateTransactionParams } from '@metamask/eth-json-rpc-middleware';
import {
  NavigationContainerRef,
  ParamListBase,
} from '@react-navigation/native';
import { IWalletKit, WalletKitTypes } from '@reown/walletkit';
import { SessionTypes } from '@walletconnect/types';
import { ImageSourcePropType, Linking, Platform } from 'react-native';
import { isEqual } from 'lodash';
import type { OriginMetadata } from '@metamask/snaps-sdk';

import {
  CaipAccountId,
  CaipChainId,
  KnownCaipNamespace,
  parseCaipChainId,
} from '@metamask/utils';
import { Hex } from '@metamask/byte-utils';
import Routes from '../../../app/constants/navigation/Routes';
import ppomUtil from '../../../app/lib/ppom/ppom-util';
import { updateConfirmationMetric } from '../redux/slices/confirmationMetrics';
import {
  RemoteTransport,
  getRequestSourceForTransport,
  stampOriginProvenance,
  removeOriginProvenance,
} from '../OriginProvenance';
import {
  selectEvmChainId,
  selectEvmNetworkConfigurationsByChainId,
} from '../../selectors/networkController';
import { store } from '../../store';
import Device from '../../util/device';
import Logger from '../../util/Logger';
import { addTransaction } from '../../util/transaction-controller';
import BackgroundBridge from '../BackgroundBridge/BackgroundBridge';
import { Minimizer } from '../NativeModules';
import { getPermittedCaipChainIds } from '../Permissions';
import { INTERNAL_ORIGINS } from '../../constants/transaction';
import getRpcMethodMiddleware, {
  checkActiveAccountAndChainId,
  getRpcMethodMiddlewareHooks,
} from '../RPCMethods/RPCMethodMiddleware';
import DevLogger from '../SDKConnect/utils/DevLogger';
import { TransportType } from '../../components/hooks/useAnalytics/useAnalytics.types';
import { getWalletConnectSessionId } from './wc-analytics';
import { ERROR_MESSAGES } from './WalletConnectV2';
import {
  getScopedPermissions,
  hideWCLoadingState,
  isSwitchingChainRequest,
  getUnverifiedRequestOrigin,
  hasPermissionsToSwitchChainRequest,
  getNetworkClientIdForCaipChainId,
  getChainIdForCaipChainId,
  getHostname,
  normalizeDappUrl,
  isEIP155RedirectMethodForChain,
  isEIP155Scope,
} from './wc-utils';
import {
  handleRequestByAdapter as handleMultichainRequestByAdapter,
  normalizeCaipChainIdInboundByAdapter,
  getScopedPermissionsByAdapters,
  doesProposalOrSessionIncludeNamespace,
  filterNamespaces,
  isRedirectMethodByAdapterChain,
} from './multichain';

import { selectPerOriginChainId } from '../../selectors/selectedNetworkController';
import {
  errorCodes,
  providerErrors,
  rpcErrors,
  serializeError,
} from '@metamask/rpc-errors';
import { switchToNetwork } from '../RPCMethods/lib/ethereum-chain-utils';
import { updateWC2Metadata } from '../../actions/sdk';
import AppConstants from '../AppConstants';
import Engine from '../Engine';

const ERROR_CODES = {
  USER_REJECT_CODE: 5000,
};

interface BackgroundBridgeFactory {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  create: (options: any) => BackgroundBridge;
}

class WalletConnect2Session {
  private channelId: string;
  private backgroundBridge: BackgroundBridge;
  private navigation?: NavigationContainerRef<ParamListBase>;
  private web3Wallet: IWalletKit;
  private deeplink: boolean;
  // timeoutRef is used on android to prevent automatic redirect on switchChain and wait for wallet_addEthereumChain.
  // If addEthereumChain is not received after 3 seconds, it will redirect.
  private timeoutRef: NodeJS.Timeout | null = null;
  private requestsToRedirect: { [request: string]: boolean } = {};
  private topicByRequestId: { [requestId: string]: string } = {};

  private _isHandlingRequest = false;

  /**
   * Analytics context shared by every RPC request raised on this connection.
   * Assigned in the constructor because it is derived from `channelId`.
   */
  private analyticsProperties: { [key: string]: string | boolean };

  public session: SessionTypes.Struct;

  constructor({
    web3Wallet,
    session,
    navigation,
    channelId,
    deeplink,
    backgroundBridgeFactory = {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      create: (options: any) => new BackgroundBridge(options),
    },
  }: {
    web3Wallet: IWalletKit;
    channelId: string;
    session: SessionTypes.Struct;
    deeplink: boolean;
    navigation?: NavigationContainerRef<ParamListBase>;
    backgroundBridgeFactory?: BackgroundBridgeFactory;
  }) {
    this.channelId = channelId;
    this.analyticsProperties = {
      isRemoteConn: false,
      transport: TransportType.WALLETCONNECT,
      remote_session_id: getWalletConnectSessionId(channelId),
    };
    this.web3Wallet = web3Wallet;
    this.deeplink = deeplink;
    this.session = session;
    this.navigation = navigation;

    DevLogger.log(
      `WalletConnect2Session::constructor channelId=${channelId} deeplink=${deeplink}`,
      navigation,
    );

    const rawUrl = session.peer.metadata.url;
    const name = session.peer.metadata.name;
    const icons = session.peer.metadata.icons;

    // Normalize URL to handle legacy sessions that may have URLs without protocol.
    const url = normalizeDappUrl(rawUrl);
    if (!url) {
      throw new Error(`Invalid dApp URL in session metadata: ${rawUrl}`);
    }

    DevLogger.log(
      `WalletConnect2Session::constructor topic=${session.topic} pairingTopic=${session.pairingTopic} url=${url} name=${name} icons=${icons}`,
    );

    // Stamp the connection's provenance at the entry point: the channelId is
    // the unspoofable connection identity; the session peer metadata is
    // self-reported by the dapp and display-only.
    stampOriginProvenance({
      connectionId: channelId,
      transport: RemoteTransport.WalletConnect,
      selfReported: { url, name, icon: icons?.[0] },
    });

    this.backgroundBridge = backgroundBridgeFactory.create({
      webview: null,
      url,
      isWalletConnect: true,
      channelId,
      wcRequestActions: {
        approveRequest: this.approveRequest.bind(this),
        rejectRequest: this.rejectRequest.bind(this),
        updateSession: this.updateSession.bind(this),
        emitEvent: this.emitEvent.bind(this),
      },
      getRpcMethodMiddleware: ({
        getProviderState,
      }: {
        hostname: string;
        // TODO: Replace 'any' with type
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        getProviderState: any;
      }) =>
        getRpcMethodMiddleware({
          hostname: this.selfReportedHostname,
          getProviderState,
          channelId,
          // Carries `remote_session_id` onto signature and other RPC events that
          // pass through this middleware. eth_sendTransaction does not use
          // this path; handleSendTransaction writes the same id onto the
          // confirmation metric.
          //
          // `isRemoteConn` stays false on purpose: it is the flag the RPC
          // middleware's getSource() uses to pick between the SDK v1 and
          // MetaMask Connect request sources. WalletConnect must keep falling
          // through to `request_source: 'WalletConnect'`.
          analytics: this.analyticsProperties,
          isMMSDK: false,
          navigation: this.navigation,
          // Website info — self-reported by dapp via WC session metadata, shown in
          // confirmation/approval UI to indicate the claimed source of the request.
          // Not equivalent to a verified origin/hostname.
          url: { current: url },
          title: { current: name },
          icon: { current: icons?.[0] as ImageSourcePropType },
          tabId: '',
          isWalletConnect: true,
        }),
      isMMSDK: false,
      isMainFrame: true,
      getApprovedHosts: undefined,
      isRemoteConn: false,
      sendMessage: undefined,
    });

    this.checkPendingRequests();
  }

  /**
   * The dapp URL from the WalletConnect session metadata.
   *
   * WARNING: This value is **self-reported** by the dapp in the WC session
   * proposal and is NOT independently verified. It MUST NOT be used as a
   * trusted origin identifier. It is shown in the confirmation/approval UI to
   * indicate the claimed source of the request, and used as a fallback when
   * `verifyContext` is unavailable. It should therefore not be treated as
   * equivalent to the verified origin/hostname of the request.
   */
  private get selfReportedUrl() {
    return this.session.peer.metadata.url;
  }

  /**
   * Hostname derived from the self-reported dapp URL.
   * See {@link selfReportedUrl} for trust caveats.
   */
  private get selfReportedHostname() {
    return getHostname(this.selfReportedUrl);
  }

  public getCurrentChainId() {
    const perOriginChainId = selectPerOriginChainId(
      store.getState(),
      this.channelId,
    );
    return perOriginChainId;
  }

  /** Check for pending unresolved requests */
  private checkPendingRequests = async () => {
    const pendingSessionRequests = this.web3Wallet.getPendingSessionRequests();
    if (pendingSessionRequests) {
      for (const request of pendingSessionRequests) {
        DevLogger.log(
          `WC2::constructor pendingSessionRequests requestId=${request.id}`,
        );
        try {
          if (request.topic === this.session.topic) {
            await this.handleRequest(request);
          } else {
            console.warn(
              `WC2::constructor invalid request topic=${request.topic}`,
            );
          }
        } catch (error) {
          Logger.error(
            error as Error,
            'WC2::constructor error while handling request',
          );
        }
      }
    }
  };

  setDeeplink = (deeplink: boolean) => {
    this.deeplink = deeplink;
  };

  redirect = (context?: string) => {
    DevLogger.log(
      `WC2::redirect context=${context} isDeeplink=${
        this.deeplink
      } navigation=${this.navigation !== undefined}`,
    );
    if (!this.deeplink) return;

    const navigation = this.navigation;

    const showReturnNotification = () => {
      navigation?.navigate(Routes.MODAL.ROOT_MODAL_FLOW, {
        screen: Routes.SDK.RETURN_TO_DAPP_NOTIFICATION,
      });
    };

    setTimeout(() => {
      const redirect = this.session.peer.metadata.redirect;

      if (Device.isIos() && parseInt(Platform.Version as string) >= 17) {
        const peerLink = redirect?.native || redirect?.universal;
        if (peerLink) {
          Linking.openURL(peerLink).catch((error) => {
            DevLogger.log(
              `WC2::redirect error while opening ${peerLink} with error ${error}`,
            );
            showReturnNotification();
          });
          return;
        }
      } else if (redirect) {
        Minimizer.goBack();
        return;
      }

      showReturnNotification();
    }, 100);
  };

  needsRedirect = (id: string) => {
    if (this.requestsToRedirect[id]) {
      delete this.requestsToRedirect[id];
      this.redirect(`needsRedirect_${id}`);
    }
  };

  isHandlingRequest = () => this._isHandlingRequest;

  emitEvent = async (
    eventName: string,
    data: unknown,
    chainId: CaipChainId,
  ) => {
    await this.web3Wallet.emitSessionEvent({
      topic: this.session.topic,
      event: { name: eventName, data },
      chainId,
    });
  };

  public get getAllowedChainIds(): CaipChainId[] {
    return Object.values(this.session.namespaces).flatMap(
      (ns) =>
        ns?.chains?.map((chain) =>
          normalizeCaipChainIdInboundByAdapter(chain as CaipChainId),
        ) ?? [],
    );
  }

  approveRequest = async ({ id, result }: { id: string; result: unknown }) => {
    const topic = this.topicByRequestId[id];

    try {
      await this.web3Wallet.respondSessionRequest({
        topic,
        response: {
          id: parseInt(id),
          jsonrpc: '2.0',
          result,
        },
      });
    } catch (err) {
      console.warn(
        `WC2::approveRequest error while approving request id=${id} topic=${topic}`,
        err,
      );
    } finally {
      // Must be cleared even when responding fails, otherwise the session stays
      // wedged in "handling" state and never shows the loading sheet again.
      this._isHandlingRequest = false;
    }

    const requests = this.web3Wallet.getPendingSessionRequests() || [];
    const hasPendingSignRequest =
      requests[0]?.params?.request?.method === 'personal_sign';

    if (!hasPendingSignRequest) {
      this.needsRedirect(id);
    }
  };

  rejectRequest = async ({ id, error }: { id: string; error: unknown }) => {
    const topic = this.topicByRequestId[id];

    let errorMsg = '';
    if (error instanceof Error) {
      errorMsg = error.message;
    } else if (typeof error === 'string') {
      errorMsg = error;
    } else {
      errorMsg = JSON.stringify(error);
    }

    const errorResponse = {
      code: ERROR_CODES.USER_REJECT_CODE,
      message: errorMsg,
    };

    try {
      await this.web3Wallet.respondSessionRequest({
        topic,
        response: {
          id: parseInt(id),
          jsonrpc: '2.0',
          error: errorResponse,
        },
      });
    } catch (err) {
      console.warn(
        `WC2::rejectRequest error while rejecting request id=${id} topic=${topic}`,
        err,
      );
    } finally {
      // See the equivalent note in approveRequest.
      this._isHandlingRequest = false;
    }

    this.needsRedirect(id);
  };

  updateSession = async ({
    chainId,
    accounts,
  }: {
    chainId: number;
    accounts?: string[];
  }) => {
    try {
      if (!accounts) {
        DevLogger.log(
          `Invalid accounts --- skip ${typeof chainId} chainId=${chainId} accounts=${accounts})`,
        );
        return;
      }

      DevLogger.log(
        `WC2::updateSession selfReportedUrl=${this.selfReportedUrl} selfReportedHostname=${this.selfReportedHostname} - chainId=${chainId} - accounts=${accounts}`,
      );

      if (chainId === 0) {
        DevLogger.log(
          `WC2::updateSession invalid chainId --- skip ${typeof chainId} chainId=${chainId})`,
        );
        chainId = parseInt(selectEvmChainId(store.getState()), 16);
        DevLogger.log(
          `WC2::updateSession overwrite invalid chain Id with selectedChainId=${chainId}`,
        );
      }

      // Use getScopedPermissions to get properly formatted namespaces
      const evmNamespaces = await getScopedPermissions({
        channelId: this.channelId,
      });
      const adaptersNamespaces = await getScopedPermissionsByAdapters({
        channelId: this.channelId,
      });
      const namespaces = {
        ...evmNamespaces,
        ...adaptersNamespaces,
      };

      const onlyApprovedNamespaces = filterNamespaces({
        proposalOrSession: this.session,
        namespaces,
      });

      if (!isEqual(this.session.namespaces, onlyApprovedNamespaces)) {
        await this.web3Wallet.updateSession({
          topic: this.session.topic,
          namespaces: onlyApprovedNamespaces,
        });

        // Keep local session in sync with WalletConnect's canonical active session,
        this.session.namespaces = onlyApprovedNamespaces;
      }

      // We decided not to support chain switching for non-EVM
      // We only keep the chainChanged emission logic for EVM though
      const doesSessionIncludeEip155 = doesProposalOrSessionIncludeNamespace({
        proposalOrSession: this.session,
        namespace: KnownCaipNamespace.Eip155,
      });
      if (doesSessionIncludeEip155) {
        // Check if the chain is in the approved chains list before emitting event
        const caipChainId = `eip155:${chainId}` as CaipChainId;
        const walletChainIdHex = `0x${chainId.toString(16)}`;
        const approvedChains = namespaces?.eip155?.chains || [];

        DevLogger.log(`WC2::session_proposal emitSessionEvent`, {
          topic: this.session.topic,
          event: {
            name: 'chainChanged',
            data: walletChainIdHex,
          },
          chainId: caipChainId,
          approvedChains,
        });

        await this.emitEvent('chainChanged', walletChainIdHex, caipChainId);
      }
    } catch (err) {
      console.warn(
        `WC2::updateSession can't update session topic=${this.session.topic}`,
        err,
      );
    }
  };

  private doesChainExist(caip2ChainId: CaipChainId) {
    try {
      const chainId = getChainIdForCaipChainId(caip2ChainId);
      const networkConfigurations = selectEvmNetworkConfigurationsByChainId(
        store.getState(),
      );
      return networkConfigurations[chainId] !== undefined;
    } catch (err) {
      return false;
    }
  }

  switchToChain = async (
    caip2ChainId: CaipChainId,
    originFromRequest?: string,
    allowSwitchingToNewChain = false,
  ) => {
    if (!this.doesChainExist(caip2ChainId)) {
      throw rpcErrors.invalidParams({
        message: `Invalid parameters: chainId does not exist.`,
      });
    }

    const channelId = this.channelId;
    // NOTE: originFromRequest and this.selfReportedUrl are both unverified dapp-provided values.
    // They are shown in the confirmation/approval UI to indicate the claimed source of the
    // request. They should NOT be treated as equivalent to a verified origin/hostname.
    const unverifiedOrigin = originFromRequest ?? this.selfReportedUrl;

    const { allowed, existingNetwork, hexChainIdString } =
      await hasPermissionsToSwitchChainRequest(caip2ChainId, channelId);

    if (!allowed && !allowSwitchingToNewChain) {
      throw rpcErrors.invalidParams({
        message: `Invalid parameters: active chainId is different than the one provided.`,
      });
    }

    const activeCaip2ChainId = `${KnownCaipNamespace.Eip155}:${parseInt(
      this.getCurrentChainId(),
      16,
    )}`;
    if (caip2ChainId !== activeCaip2ChainId) {
      DevLogger.log(
        `WC::checkWCPermissions switching to network:`,
        existingNetwork,
      );
      const [networkClientId, networkConfiguration] = existingNetwork;

      const hooks = getRpcMethodMiddlewareHooks({
        origin: this.channelId,
        url: { current: unverifiedOrigin },
        title: { current: this.session.peer.metadata.name },
        icon: {
          current: this.session.peer.metadata.icons?.[0] as ImageSourcePropType,
        },
        analytics: this.analyticsProperties,
        channelId: this.channelId,
        getSource: () => AppConstants.REQUEST_SOURCES.WC,
      });

      const originalRequestPermittedChainsPermissionIncrementalForOrigin =
        hooks.requestPermittedChainsPermissionIncrementalForOrigin;
      hooks.requestPermittedChainsPermissionIncrementalForOrigin = (
        ...args
      ) => {
        // Clear any pending approvals before prompting the user to permit a new chain.
        // Unsure why this is needed, but it was previously found here before this code was refactored.
        // https://github.com/MetaMask/metamask-mobile/blob/081e412f6680e03ad509194acd620c67a273a92b/app/core/WalletConnect/wc-utils.ts#L242
        Engine.context.ApprovalController.clearRequests(
          providerErrors.userRejectedRequest(),
        );
        return originalRequestPermittedChainsPermissionIncrementalForOrigin(
          ...args,
        );
      };

      const rpcUrl =
        networkConfiguration.rpcEndpoints[
          networkConfiguration.defaultRpcEndpointIndex
        ].url;

      // Switching to the network is allowed so try switching into it
      await switchToNetwork({
        networkClientId,
        nativeCurrency: networkConfiguration.nativeCurrency,
        chainId: hexChainIdString,
        rpcUrl,
        analytics: this.analyticsProperties,
        origin: this.channelId,
        hooks: getRpcMethodMiddlewareHooks({
          origin: this.channelId,
          url: { current: unverifiedOrigin },
          title: { current: this.session.peer.metadata.name },
          icon: {
            current: this.session.peer.metadata
              .icons?.[0] as ImageSourcePropType,
          },
          analytics: this.analyticsProperties,
          channelId: this.channelId,
          getSource: () => AppConstants.REQUEST_SOURCES.WC,
        }),
      });
    }
  };

  /**
   * Entry point for every incoming session request.
   *
   * Wraps {@link handleRequestInternal} so that a throw can never leave the
   * request unanswered. Both callers (`WC2Manager.onSessionRequest` and
   * `checkPendingRequests`) only log what escapes, so an uncaught throw used to
   * mean: the dapp waited on a promise that never settled, `_isHandlingRequest`
   * stayed `true` — which makes `connect()` skip the loading sheet for every
   * later deeplink on this session — and WalletKit kept the request in its
   * pending store, replaying it on a subsequent app launch.
   *
   * See https://github.com/MetaMask/metamask-mobile/issues/25150
   */
  handleRequest = async (requestEvent: WalletKitTypes.SessionRequest) => {
    try {
      return await this.handleRequestInternal(requestEvent);
    } catch (error) {
      await this.failRequest(requestEvent, error);
    }
  };

  /**
   * Answer a request that could not be handled, so the dapp stops waiting and
   * WalletKit drops it from its pending store.
   */
  private async failRequest(
    requestEvent: WalletKitTypes.SessionRequest,
    error: unknown,
  ) {
    Logger.error(
      error as Error,
      `WC2::handleRequest unhandled failure requestId=${requestEvent.id} topic=${requestEvent.topic}`,
    );

    this._isHandlingRequest = false;

    // Only the code and message go back to the dapp. serializeError keeps the
    // thrown value under `data.cause` — stack included — whenever it isn't
    // already a JSON-RPC error, and wallet internals are not the dapp's
    // business.
    const { code, message } = serializeError(error, {
      shouldIncludeStack: false,
    });

    try {
      await this.web3Wallet.respondSessionRequest({
        topic: requestEvent.topic,
        response: {
          id: requestEvent.id,
          jsonrpc: '2.0',
          error: { code, message },
        },
      });
    } catch (respondError) {
      Logger.error(
        respondError as Error,
        `WC2::handleRequest could not respond requestId=${requestEvent.id}`,
      );
    }

    // Send the user back to the dapp instead of stranding them in the wallet,
    // matching what rejectRequest does.
    this.needsRedirect(requestEvent.id + '');
  }

  /**
   * Send the error response a branch of {@link handleRequestInternal} already
   * chose. A relay failure is logged here instead of rethrown: letting it reach
   * the catch in {@link handleRequest} would make `failRequest` answer the
   * same request a second time, with the relay error instead of this one.
   */
  private async respondWithError(
    requestId: number,
    error: { code: number; message: string },
  ) {
    try {
      await this.web3Wallet.respondSessionRequest({
        topic: this.session.topic,
        response: {
          id: requestId,
          jsonrpc: '2.0',
          error,
        },
      });
    } catch (respondError) {
      Logger.error(
        respondError as Error,
        `WC2::handleRequest could not respond requestId=${requestId}`,
      );
    }
  }

  private handleRequestInternal = async (
    requestEvent: WalletKitTypes.SessionRequest,
  ) => {
    DevLogger.log(
      'WC2::handleRequest requestEvent',
      JSON.stringify(requestEvent, null, 2),
    );
    this.topicByRequestId[requestEvent.id] = requestEvent.topic;

    if (this.timeoutRef) {
      // Always clear the timeout ref on new message, it is only used for wallet_switchEthereumChain auto reject on android
      clearTimeout(this.timeoutRef);
    }

    // Set this to true before handling the request
    // So we know whether to show the loading state
    this._isHandlingRequest = true;

    hideWCLoadingState({ navigation: this.navigation });

    // NOTE: unverifiedOrigin may come from WC verifyContext (partially trusted)
    // or fall back to self-reported session metadata URL (untrusted).
    const unverifiedOrigin = getUnverifiedRequestOrigin(
      requestEvent,
      this.selfReportedUrl,
    );

    // Prevent external transactions from using internal origins.
    // This is an external connection (WalletConnect), so block any internal origin.
    // NOTE: unverifiedOrigin is self-reported by the dapp.
    if (INTERNAL_ORIGINS.includes(unverifiedOrigin)) {
      this._isHandlingRequest = false;
      return this.respondWithError(requestEvent.id, {
        code: errorCodes.provider.unauthorized,
        message: ERROR_MESSAGES.INVALID_ORIGIN,
      });
    }

    let normalizedRequestChainId: CaipChainId;
    try {
      normalizedRequestChainId = normalizeCaipChainIdInboundByAdapter(
        requestEvent.params.chainId as CaipChainId,
      );
    } catch {
      this._isHandlingRequest = false;
      return this.respondWithError(requestEvent.id, {
        code: 4902,
        message: ERROR_MESSAGES.INVALID_CHAIN,
      });
    }
    const method = requestEvent.params.request.method;
    const permittedChains = await getPermittedCaipChainIds(this.channelId);

    // Mark redirect before any routing so all namespaces benefit from it.
    const isEvmRedirect = isEIP155RedirectMethodForChain({
      scope: normalizedRequestChainId,
      method,
    });
    const isAdapterRedirect = isRedirectMethodByAdapterChain({
      scope: normalizedRequestChainId,
      method,
    });

    // Set only if true, the `needsRedirect` method only deletes entries that are truthy
    if (isEvmRedirect || isAdapterRedirect) {
      this.requestsToRedirect[requestEvent.id] = true;
    }

    // If the request is for a non-EVM chain.
    if (!isEIP155Scope(normalizedRequestChainId)) {
      const isPermittedChains = permittedChains.includes(
        normalizedRequestChainId,
      );
      if (!isPermittedChains) {
        this._isHandlingRequest = false;
        return this.respondWithError(
          requestEvent.id,
          providerErrors.unauthorized({
            message: `Requested chain is not permitted for this WalletConnect session. Reconnect and approve ${normalizedRequestChainId} to continue.`,
          }),
        );
      }

      return this.handleAdapterRequest({
        // The channel id is the unspoofable per-session identifier and is
        // what Snaps must receive as the request origin, never the dapp's
        // self-reported metadata URL.
        origin: this.channelId,
        originMetadata: {
          transport: 'WalletConnect',
          selfReportedOrigin: this.selfReportedUrl,
        },
        requestEvent,
        scope: normalizedRequestChainId,
      });
    }

    const isSwitchingChain = isSwitchingChainRequest(requestEvent);

    let caip2ChainId: CaipChainId;
    let hexChainId: Hex;
    try {
      hexChainId = isSwitchingChain
        ? requestEvent.params.request.params[0].chainId
        : getChainIdForCaipChainId(normalizedRequestChainId);
      caip2ChainId = `eip155:${parseInt(hexChainId, 16)}` as CaipChainId;
    } catch (err) {
      this._isHandlingRequest = false;
      return this.respondWithError(requestEvent.id, {
        code: 4902,
        message: ERROR_MESSAGES.INVALID_CHAIN,
      });
    }

    const methodParams = requestEvent.params.request.params;

    const currentMetadata = store.getState().sdk.wc2Metadata ?? {
      id: this.channelId,
      url: unverifiedOrigin,
      name: this.session.peer.metadata.name,
      icon: this.session.peer.metadata.icons?.[0] as string,
    };

    store.dispatch(
      updateWC2Metadata({
        ...currentMetadata,
        lastVerifiedUrl: unverifiedOrigin,
      }),
    );

    DevLogger.log(
      `WalletConnect2Session::handleRequest caip2ChainId=${caip2ChainId} method=${method} unverifiedOrigin=${unverifiedOrigin}`,
    );

    const isAllowedChainId = permittedChains.includes(caip2ChainId);

    if (method === 'wallet_switchEthereumChain') {
      try {
        await this.switchToChain(caip2ChainId, unverifiedOrigin, true);
        // respond to the request as successful
        DevLogger.log(`WC::handleRequest approving switch chain request`);
        return this.approveRequest({ id: requestEvent.id + '', result: true });
      } catch (error) {
        this._isHandlingRequest = false;
        return this.respondWithError(requestEvent.id, {
          code: 4902,
          message: ERROR_MESSAGES.INVALID_CHAIN,
        });
      }
    }

    // if the chainId for the request is different from the active chainId, we need to switch to it
    // (as long as it's permitted already)
    const currentChainId = this.getCurrentChainId();
    DevLogger.log(
      `WC::handleRequest currentChainId=${currentChainId} chainId=${hexChainId} isAllowedChainId=${isAllowedChainId}`,
    );
    if (currentChainId !== hexChainId && isAllowedChainId) {
      DevLogger.log(`WC::handleRequest switching to chainId=${caip2ChainId}`);
      await this.switchToChain(caip2ChainId, this.channelId);
      await new Promise((resolve) => setTimeout(resolve, 100));
      // Chain change notification is handled by BackgroundBridge → WalletConnectPort
    }

    if (!isAllowedChainId) {
      DevLogger.log(`WC::checkWCPermissions chainId is not permitted`);
      throw rpcErrors.invalidParams({
        message: `Invalid parameters: active chainId is different than the one provided.`,
      });
    }

    if (method === 'eth_sendTransaction') {
      await this.handleSendTransaction(
        caip2ChainId,
        requestEvent,
        methodParams,
        unverifiedOrigin,
      );
      return;
    }

    if (method === 'eth_signTypedData') {
      this.backgroundBridge.onMessage({
        name: 'walletconnect-provider',
        data: {
          id: requestEvent.id,
          topic: requestEvent.topic,
          method: 'eth_signTypedData_v3',
          params: methodParams,
        },
        origin: unverifiedOrigin,
      });
      return;
    }

    this.backgroundBridge.onMessage({
      name: 'walletconnect-provider',
      data: {
        id: requestEvent.id,
        topic: requestEvent.topic,
        method,
        params: methodParams,
      },
      origin: unverifiedOrigin,
    });
  };

  /**
   * Handle a WalletConnect session request through the adapter registered for
   * the request namespace.
   */
  private handleAdapterRequest = async ({
    origin,
    originMetadata,
    requestEvent,
    scope,
  }: {
    origin: string;
    originMetadata: OriginMetadata;
    requestEvent: WalletKitTypes.SessionRequest;
    scope: CaipChainId;
  }) => {
    const { method, params } = requestEvent.params.request;
    const { namespace } = parseCaipChainId(scope);
    const connectedAddresses = (this.session.namespaces?.[namespace]
      ?.accounts ?? []) as CaipAccountId[];

    try {
      const result = await handleMultichainRequestByAdapter({
        origin,
        originMetadata,
        connectedAddresses,
        scope,
        requestId: requestEvent.id,
        method,
        params,
      });
      await this.approveRequest({
        id: requestEvent.id + '',
        result,
      });
    } catch (error) {
      await this.rejectRequest({ id: requestEvent.id + '', error });
    } finally {
      this._isHandlingRequest = false;
    }
  };

  removeListeners = async () => {
    removeOriginProvenance(this.channelId);
    this.backgroundBridge.onDisconnect();
  };

  private async handleSendTransaction(
    caip2ChainId: CaipChainId,
    requestEvent: WalletKitTypes.SessionRequest,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    methodParams: any,
    /** WARNING: This origin is self-reported by the dapp and unverified. */
    unverifiedOrigin: string,
  ) {
    try {
      validateTransactionParams(methodParams[0]);

      // The account check below is skipped for a falsy address, so an empty
      // `from` must not reach it.
      if (
        typeof methodParams[0].from !== 'string' ||
        methodParams[0].from.length === 0
      ) {
        throw rpcErrors.invalidParams({
          message: 'Invalid parameters: must provide an Ethereum address.',
        });
      }

      const networkClientId = getNetworkClientIdForCaipChainId(caip2ChainId);

      // Validate the request account against the accounts permitted for this
      // session on the requested scope.
      await checkActiveAccountAndChainId({
        hostname: this.selfReportedHostname,
        address: methodParams[0].from,
        channelId: this.channelId,
        chainId: Number.parseInt(parseCaipChainId(caip2ChainId).reference, 10),
        isWalletConnect: true,
        networkClientId,
        scope: caip2ChainId,
      });

      const trx = await addTransaction(methodParams[0], {
        deviceConfirmedOn: WalletDevice.MM_MOBILE,
        networkClientId,
        origin: unverifiedOrigin,
        securityAlertResponse: undefined,
      });

      // Record the transport keyed by transaction id so the confirmation UI
      // (useIsExternalAppRequest) can render the "External app" treatment:
      // `unverifiedOrigin` is a self-reported domain the UI must not present
      // as verified, and TransactionMeta cannot carry client-only fields.
      store.dispatch(
        updateConfirmationMetric({
          id: trx.transactionMeta.id,
          params: {
            properties: {
              request_source: getRequestSourceForTransport(
                RemoteTransport.WalletConnect,
              ),
              // Same derivation as the connection funnel. This metric is what
              // lands on the transaction event; the bridge analytics object
              // above is never consulted for eth_sendTransaction.
              remote_session_id: getWalletConnectSessionId(this.channelId),
            },
          },
        }),
      );

      const reqObject = {
        id: requestEvent.id,
        jsonrpc: '2.0',
        method: 'eth_sendTransaction',
        // No `origin`: it would be the dapp's self-reported URL, which is
        // unverifiable over WalletConnect and must never influence the
        // security scan (Blockaid treats the URL as a core heuristic that
        // can flip a verdict between malicious and benign).
        params: [
          {
            from: methodParams[0].from,
            to: methodParams[0].to,
            value: methodParams[0]?.value,
            data: methodParams[0]?.data,
          },
        ],
      };

      ppomUtil.validateRequest(reqObject, {
        transactionMeta: trx.transactionMeta,
      });
      const hash = await trx.result;

      await this.approveRequest({ id: requestEvent.id + '', result: hash });
    } catch (error) {
      await this.rejectRequest({ id: requestEvent.id + '', error });
    }
  }
}

export default WalletConnect2Session;
