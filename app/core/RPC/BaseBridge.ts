// eslint-disable-next-line import-x/no-nodejs-modules
import { EventEmitter } from 'events';
import { Duplex } from 'readable-stream';
import Engine from '../Engine';
import { SubjectType } from '@metamask/permission-controller';
import {
  buildGetCapabilitiesHooks,
  sessionCapabilities,
} from '../RPCMethods/getSessionCapabilities';
import { JsonRpcEngine, JsonRpcMiddleware } from '@metamask/json-rpc-engine';
import {
  asLegacyMiddleware,
  type JsonRpcMiddleware as JsonRpcMiddlewareV2,
} from '@metamask/json-rpc-engine/v2';
import {
  createPreinstalledSnapsMiddleware,
  createWalletSnapPermissionMiddleware,
  SnapEndowments,
} from '@metamask/snaps-rpc-methods';
import { rpcErrors } from '@metamask/rpc-errors';
import {
  MultichainMiddlewareManager,
  MultichainSubscriptionManager,
} from '@metamask/multichain-api-middleware';
import {
  Caip25CaveatType,
  Caip25CaveatValue,
  Caip25EndowmentPermissionName,
  getSessionScopes,
} from '@metamask/chain-agnostic-permission';
import type { InternalAccount } from '@metamask/keyring-internal-api';
import type {
  CaipChainId,
  Json,
  JsonRpcParams,
  JsonRpcRequest,
} from '@metamask/utils';
import snapMethodMiddlewareBuilder from '../Snaps/SnapsMethodMiddleware';
import { isSnapPreinstalled } from '../SnapKeyring/utils/snaps';
import { createLoggerMiddleware } from '../../util/middlewares';
import createTracingMiddleware, {
  MESSAGE_TYPE,
} from '../createTracingMiddleware';
import type { RPCMethodsMiddleParameters } from '../RPCMethods/RPCMethodMiddleware';
import { createOriginThrottlingMiddleware } from '../RPCMethods/OriginThrottlingMiddleware';
import { createTrustSignalsMiddleware } from '../RPCMethods/TrustSignalsMiddleware';
import { createEip5792Middleware } from '../RPCMethods/createEip5792Middleware';
import { createSanitizationMiddleware } from '../SanitizationMiddleware';
import { getPermittedAccounts } from '../Permissions';
import PPOMUtil from '../../lib/ppom/ppom-util';
import { getAddTransactionSendCallExtraOptions } from '../../util/tempo/tempo-tx-utils';
import { ALLOWED_BRIDGE_CHAIN_IDS } from '@metamask/bridge-controller';
import {
  getCallsStatus,
  getCapabilities,
  processSendCalls,
  type EIP5792Messenger,
  type ProcessSendCallsRequest,
} from '@metamask/eip-5792-middleware';
import type { MessengerActions } from '@metamask/messenger';
import type { TransactionMeta } from '@metamask/transaction-controller';
import { SnapId } from '@metamask/snaps-sdk';

type GetRPCMethodMiddleware = ({
  hostname,
}: {
  hostname: RPCMethodsMiddleParameters['hostname'];
}) => JsonRpcMiddleware<JsonRpcParams, Json>;

type RpcOptions = NonNullable<
  Parameters<typeof Engine.wallet.connectProviderRpc>[0]['rpcOptions']
>;
type CreateEngines = NonNullable<RpcOptions['createEngines']>;
type RpcConnection = Parameters<CreateEngines>[0];
export enum TransportType {
  /** A dapp in the in-app browser, or a Snap. */
  Browser = 'browser',
  /** A dapp connected over WalletConnect. */
  WalletConnect = 'walletconnect',
  /** A dapp connected over the MetaMask SDK, v1. */
  SdkV1 = 'sdk-v1',
  /** A dapp connected over the MetaMask SDK, v2. */
  SdkV2 = 'sdk-v2',
}

type InjectedEngines = ReturnType<CreateEngines>;

interface BaseBridgeOptions {
  connectionStream: Duplex;
  transportType: TransportType;
  subjectType: SubjectType;
  origin: string;
  getRPCMethodMiddleware: GetRPCMethodMiddleware;
}

export class BaseBridge extends EventEmitter {
  transportType: TransportType;
  eip1193Engine: JsonRpcEngine;
  caipEngine: JsonRpcEngine;
  multichainSubscriptionManager: MultichainSubscriptionManager | null = null;
  multichainMiddlewareManager: MultichainMiddlewareManager | null = null;

  readonly #getRPCMethodMiddleware: GetRPCMethodMiddleware;

  constructor({
    origin,
    transportType,
    subjectType,
    connectionStream,
    getRPCMethodMiddleware,
  }: BaseBridgeOptions) {
    super();

    this.transportType = transportType;
    this.#getRPCMethodMiddleware = getRPCMethodMiddleware;

    if (this.isMultichainEnabled && subjectType === SubjectType.Website) {
      const { NetworkController } = Engine.context;
      this.multichainSubscriptionManager = new MultichainSubscriptionManager({
        getNetworkClientById:
          NetworkController.getNetworkClientById.bind(NetworkController),
        findNetworkClientIdByChainId:
          NetworkController.findNetworkClientIdByChainId.bind(
            NetworkController,
          ),
      });
      this.multichainMiddlewareManager = new MultichainMiddlewareManager();
    }

    const wallet = Engine.wallet;

    // TODO: This should not be a side-effect of the constructor
    const { eip1193Engine, caipEngine } = wallet.connectProviderRpc({
      origin,
      subjectType,
      stream: connectionStream,
      rpcOptions: {
        getCapabilities: sessionCapabilities.getCapabilities,
        createEngines: ({ api }) =>
          this.#createEngines({
            api,
            origin,
            subjectType,
          }),
      },
    });

    this.eip1193Engine = eip1193Engine;
    this.caipEngine = caipEngine;
  }

  /**
   * Multichain is enabled for all connections except WalletConnect and SDK v1.
   */
  get isMultichainEnabled() {
    return (
      this.transportType === TransportType.Browser ||
      this.transportType === TransportType.SdkV2
    );
  }

  #createEngines({ api, origin, subjectType }: RpcConnection): InjectedEngines {
    const { controllerMessenger, context } = Engine;
    const postPermissions = new JsonRpcEngine();
    const prePermissions = new JsonRpcEngine();

    prePermissions.push(createLoggerMiddleware({ origin }));

    if (api === 'caip') {
      prePermissions.push((req, _res, next, end) => {
        const hasPermission =
          subjectType !== SubjectType.Snap ||
          context.PermissionController.hasPermission(
            origin,
            SnapEndowments.MultichainProvider,
          );
        if (
          !hasPermission ||
          ![
            MESSAGE_TYPE.WALLET_CREATE_SESSION,
            MESSAGE_TYPE.WALLET_INVOKE_METHOD,
            MESSAGE_TYPE.WALLET_GET_SESSION,
            MESSAGE_TYPE.WALLET_REVOKE_SESSION,
          ].includes(req.method)
        ) {
          return end(
            rpcErrors.methodNotFound({ data: { method: req.method } }),
          );
        }
        return next();
      });
    }

    prePermissions.push(createTracingMiddleware());

    if (
      subjectType === SubjectType.Snap &&
      isSnapPreinstalled(origin as SnapId)
    ) {
      prePermissions.push(
        createPreinstalledSnapsMiddleware({
          getEvmScopes: () => {
            const chainIds = Object.keys(
              controllerMessenger.call('NetworkController:getState')
                .networkConfigurationsByChainId,
            );
            return chainIds.map(
              (chainId): CaipChainId =>
                `eip155:${BigInt(chainId).toString(10)}`,
            );
          },
          getPermissions: context.PermissionController.getPermissions.bind(
            context.PermissionController,
            origin,
          ),
          getAllEvmAccounts: () =>
            controllerMessenger
              .call('AccountsController:listAccounts')
              .map((account: InternalAccount) => account.address),
          grantPermissions: (approvedPermissions) =>
            controllerMessenger.call('PermissionController:grantPermissions', {
              approvedPermissions,
              subject: { origin },
            }),
        }),
      );
    }

    // The Snaps RPC methods are disabled in WalletConnect and SDK for now.
    if (this.transportType !== TransportType.Browser) {
      prePermissions.push((req, _res, next, end) => {
        if (req.method === 'wallet_snap') {
          return end(
            rpcErrors.methodNotFound({ data: { method: req.method } }),
          );
        }
        return next();
      });
    }

    prePermissions.push(
      asLegacyMiddleware(
        createWalletSnapPermissionMiddleware() as JsonRpcMiddlewareV2<JsonRpcRequest>,
      ),
    );

    // The Snaps RPC methods are disabled in WalletConnect and SDK for now.
    if (this.transportType === TransportType.Browser) {
      postPermissions.push(
        snapMethodMiddlewareBuilder(controllerMessenger, origin, subjectType),
      );
    }

    postPermissions.push(createOriginThrottlingMiddleware());
    postPermissions.push(
      createTrustSignalsMiddleware({
        phishingController: context.PhishingController,
        networkController: context.NetworkController,
        preferencesController: context.PreferencesController,
      }),
    );

    if (
      api === 'caip' &&
      this.multichainSubscriptionManager &&
      this.multichainMiddlewareManager
    ) {
      try {
        const caip25Caveat = context.PermissionController.getCaveat(
          origin,
          Caip25EndowmentPermissionName,
          Caip25CaveatType,
        )?.value as Caip25CaveatValue;

        // add new notification subscriptions for changed authorizations
        const sessionScopes = getSessionScopes(
          caip25Caveat,
          controllerMessenger as unknown as Parameters<
            typeof getSessionScopes
          >[1],
        );

        // if the eth_subscription notification is in the scope and eth_subscribe is in the methods
        // then get the subscriptionManager going for that scope
        Object.entries(sessionScopes).forEach(([scope, scopeObject]) => {
          if (
            scopeObject.notifications.includes('eth_subscription') &&
            scopeObject.methods.includes('eth_subscribe')
          ) {
            this.addMultichainApiEthSubscriptionMiddleware({
              scope: scope as CaipChainId,
              origin,
            });
          }
        });
      } catch {
        // noop
      }

      // Notifications from injected engines are not forwarded by the wallet,
      // so they are emitted on the wallet's CAIP engine instead.
      this.multichainSubscriptionManager.on(
        'notification',
        (targetOrigin, _, message) => {
          if (origin === targetOrigin) {
            this.caipEngine.emit('notification', message);
          }
        },
      );

      postPermissions.push(
        this.multichainMiddlewareManager.generateMultichainMiddlewareForOriginAndTabId(
          origin,
        ) as JsonRpcMiddleware<JsonRpcParams, Json>,
      );
    }

    const rpcMethodMiddleware = this.#getRPCMethodMiddleware({
      hostname: origin,
    });

    postPermissions.push(rpcMethodMiddleware);
    postPermissions.push(this.#createEip5792Middleware(origin));
    postPermissions.push(createSanitizationMiddleware());

    return { prePermissions, postPermissions };
  }

  /**
   * If it does not already exist, creates and inserts middleware to handle eth
   * subscriptions for a particular evm scope on a specific Multichain API
   * JSON-RPC pipeline by origin.
   *
   * @param options - The options object.
   * @param options.scope - The evm scope to handle eth subscriptions for.
   * @param options.origin - The origin to handle eth subscriptions for.
   */
  addMultichainApiEthSubscriptionMiddleware({
    scope,
    origin,
  }: {
    scope: CaipChainId;
    origin: string;
  }) {
    const subscriptionManager = this.multichainSubscriptionManager?.subscribe({
      scope,
      origin,
    });
    if (subscriptionManager) {
      this.multichainMiddlewareManager?.addMiddleware({
        scope,
        origin,
        middleware: subscriptionManager.middleware,
      });
    }
  }

  /**
   * If it does exist, removes all middleware that were handling eth
   * subscriptions for a particular evm scope for all Multichain API
   * JSON-RPC pipelines for an origin.
   *
   * @param options - The options object.
   * @param options.scope - The evm scope to handle eth subscriptions for.
   * @param options.origin - The origin to handle eth subscriptions for.
   */
  removeMultichainApiEthSubscriptionMiddleware({
    scope,
    origin,
  }: {
    scope: CaipChainId;
    origin: string;
  }) {
    this.multichainMiddlewareManager?.removeMiddlewareByScopeAndOrigin(
      scope,
      origin,
    );
    this.multichainSubscriptionManager?.unsubscribeByScopeAndOrigin(
      scope,
      origin,
    );
  }

  #createEip5792Middleware(origin: string) {
    const { context } = Engine;
    const controllerMessenger = Engine.controllerMessenger.buildChild<
      'EIP5792',
      MessengerActions<EIP5792Messenger>,
      never
    >({
      namespace: 'EIP5792',
      actions: [
        'AccountsController:getState',
        'AccountsController:getSelectedAccount',
        'NetworkController:getNetworkClientById',
        'NetworkController:getState',
        'PreferencesController:getState',
        'SentinelApiService:getNetworks',
        'TransactionController:getState',
        'TransactionController:isAtomicBatchSupported',
      ],
    });

    return createEip5792Middleware({
      processSendCalls: async (params, req) =>
        processSendCalls(
          {
            addTransaction: async (txParams, options) =>
              context.TransactionController.addTransaction(txParams, {
                ...options,
                ...(await getAddTransactionSendCallExtraOptions({
                  keyringController: context.KeyringController,
                  networkController: context.NetworkController,
                  networkClientId: options.networkClientId,
                  from: txParams.from,
                })),
              }),
            addTransactionBatch: async (request) =>
              context.TransactionController.addTransactionBatch({
                ...request,
                ...(await getAddTransactionSendCallExtraOptions({
                  keyringController: context.KeyringController,
                  networkController: context.NetworkController,
                  networkClientId: request.networkClientId,
                  from: request.from,
                })),
              }),
            getDismissSmartAccountSuggestionEnabled: () =>
              context.PreferencesController.state
                .dismissSmartAccountSuggestionEnabled,
            isAtomicBatchSupported:
              context.TransactionController.isAtomicBatchSupported.bind(
                context.TransactionController,
              ),
            validateSecurity: async (securityAlertId, request, chainId) =>
              PPOMUtil.validateRequest(
                // For remote transports (WalletConnect / SDK v1 / MetaMask
                // Connect) the request origin is self-reported by the dapp and
                // unverifiable, so it must never influence the security scan.
                this.transportType !== TransportType.Browser
                  ? { ...request, origin: undefined }
                  : request,
                {
                  transactionMeta: { chainId } as TransactionMeta,
                  securityAlertId,
                },
              ),
            isAuxiliaryFundsSupported: (chainId) =>
              (ALLOWED_BRIDGE_CHAIN_IDS as readonly string[]).includes(chainId),
            getPermittedAccountsForOrigin: async () =>
              getPermittedAccounts(origin),
          },
          controllerMessenger,
          params,
          req as ProcessSendCallsRequest,
        ),
      getCallsStatus: async (id) => getCallsStatus(controllerMessenger, id),
      getCapabilities: async (address, chainIds) =>
        getCapabilities(
          buildGetCapabilitiesHooks(),
          controllerMessenger,
          address,
          chainIds,
        ),
    });
  }
}
