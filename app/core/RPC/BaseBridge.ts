import { EventEmitter } from 'events';
import { Duplex } from 'readable-stream';
import Engine from '../Engine';
import { SubjectType } from '@metamask/permission-controller';
import { sessionCapabilities } from '../RPCMethods/getSessionCapabilities';
import { JsonRpcEngine, JsonRpcMiddleware } from '@metamask/json-rpc-engine';
import { asLegacyMiddleware } from '@metamask/json-rpc-engine/v2';
import {
  createPreinstalledSnapsMiddleware,
  createWalletSnapPermissionMiddleware,
  SnapEndowments,
} from '@metamask/snaps-rpc-methods';
import { rpcErrors } from '@metamask/rpc-errors';
import type { InternalAccount } from '@metamask/keyring-internal-api';
import type { CaipChainId, Json, JsonRpcParams } from '@metamask/utils';
import snapMethodMiddlewareBuilder from '../Snaps/SnapsMethodMiddleware';
import { isSnapPreinstalled } from '../SnapKeyring/utils/snaps';
import { createLoggerMiddleware } from '../../util/middlewares';
import createTracingMiddleware, {
  MESSAGE_TYPE,
} from '../createTracingMiddleware';
import type { RPCMethodsMiddleParameters } from '../RPCMethods/RPCMethodMiddleware';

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

type BaseBridgeOptions = {
  connectionStream: Duplex;
  transportType: TransportType;
  subjectType: SubjectType;
  origin: string;
  getRPCMethodMiddleware: GetRPCMethodMiddleware;
};

export class BaseBridge extends EventEmitter {
  transportType: TransportType;
  eip1193Engine: JsonRpcEngine;
  caipEngine: JsonRpcEngine;

  #getRPCMethodMiddleware: GetRPCMethodMiddleware;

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

    if (subjectType === SubjectType.Snap && isSnapPreinstalled(origin)) {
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

    prePermissions.push(
      asLegacyMiddleware(createWalletSnapPermissionMiddleware()),
    );

    if (subjectType === SubjectType.Snap) {
      prePermissions.push(
        snapMethodMiddlewareBuilder(controllerMessenger, origin, subjectType),
      );
    }

    const rpcMethodMiddleware = this.#getRPCMethodMiddleware({
      hostname: origin,
    });

    postPermissions.push(rpcMethodMiddleware);

    return { prePermissions, postPermissions };
  }
}
