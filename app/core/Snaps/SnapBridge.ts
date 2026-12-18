import type { Duplex } from 'readable-stream';
import { SubjectType } from '@metamask/permission-controller';
import { SnapId } from '@metamask/snaps-sdk';

import Engine from '../Engine/Engine';
import getRpcMethodMiddleware from '../RPCMethods/RPCMethodMiddleware';
import { BaseBridge, TransportType } from '../RPC/BaseBridge';

/**
 * A bridge for connecting the client Ethereum provider to a Snap's execution environment.
 *
 * @param params - The parameters for the SnapBridge.
 * @param params.snapId - The ID of the Snap.
 * @param params.connectionStream - The stream to connect to the Snap.
 */
export default class SnapBridge extends BaseBridge {
  constructor({
    snapId,
    connectionStream,
  }: {
    snapId: SnapId;
    connectionStream: Duplex;
  }) {
    super({
      connectionStream,
      origin: snapId,
      subjectType: SubjectType.Snap,
      transportType: TransportType.Browser,
      // TODO:
      // Develop a simpler getRpcMethodMiddleware object for SnapBridge.
      // Consider developing an abstract class to derived custom implementations
      // for each use case.
      getRPCMethodMiddleware: ({ hostname }) =>
        getRpcMethodMiddleware({
          hostname,
          getProviderState: () => ({
            isUnlocked: Engine.context.KeyringController.isUnlocked(),
          }),
          navigation: null,
          title: { current: 'Snap' },
          icon: { current: undefined },
          tabId: false,
          isWalletConnect: false,
          isMMSDK: false,
          url: { current: '' },
          analytics: {},
        }),
    });
  }
}
