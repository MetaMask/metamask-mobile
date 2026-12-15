import type { Duplex } from 'readable-stream';
import { JsonRpcMiddleware } from '@metamask/json-rpc-engine';
import { Json } from '@metamask/type-utils';
import { JsonRpcParams } from '@metamask/utils';
import { SubjectType } from '@metamask/permission-controller';
import { SnapId } from '@metamask/snaps-sdk';

import Engine from '../Engine/Engine';
import { RPCMethodsMiddleParameters } from '../RPCMethods/RPCMethodMiddleware';
import { BaseBridge, TransportType } from '../RPC/BaseBridge';

/**
 * Type definition for the GetRPCMethodMiddleware function.
 */
type GetRPCMethodMiddleware = ({
  hostname,
  getProviderState,
}: {
  hostname: RPCMethodsMiddleParameters['hostname'];
  getProviderState: RPCMethodsMiddleParameters['getProviderState'];
}) => JsonRpcMiddleware<JsonRpcParams, Json>;

/**
 * A bridge for connecting the client Ethereum provider to a Snap's execution environment.
 *
 * @param params - The parameters for the SnapBridge.
 * @param params.snapId - The ID of the Snap.
 * @param params.connectionStream - The stream to connect to the Snap.
 * @param params.getRPCMethodMiddleware - A function to get the RPC method middleware.
 */
export default class SnapBridge extends BaseBridge {
  constructor({
    snapId,
    connectionStream,
    getRPCMethodMiddleware,
  }: {
    snapId: SnapId;
    connectionStream: Duplex;
    getRPCMethodMiddleware: GetRPCMethodMiddleware;
  }) {
    super({
      connectionStream,
      origin: snapId,
      subjectType: SubjectType.Snap,
      transportType: TransportType.Browser,
      getRPCMethodMiddleware: ({ hostname }) =>
        getRPCMethodMiddleware({
          hostname,
          getProviderState: SnapBridge.#getProviderState,
        }),
    });
  }

  /**
   * Gets the provider state.
   * Static, since it is needed while the base constructor is still running.
   *
   * @returns An object containing the provider state.
   */
  static #getProviderState() {
    return {
      isUnlocked: Engine.context.KeyringController.isUnlocked(),
    };
  }
}
