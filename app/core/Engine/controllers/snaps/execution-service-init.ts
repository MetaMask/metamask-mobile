import {
  ExecutionService,
  ExecutionServiceMessenger,
} from '@metamask/snaps-controllers';
import type { Duplex } from 'readable-stream';
import { MessengerClientInitFunction } from '../../types';
import { WebViewExecutionService } from '@metamask/snaps-controllers/react-native';
import { createWebView, removeWebView } from '../../../../lib/snaps';
import Logger from '../../../../util/Logger';
import { SnapBridge } from '../../../Snaps';
import { SnapId } from '@metamask/snaps-sdk';

/**
 * Initialize the Snaps execution service.
 *
 * @param request - The request object.
 * @param request.controllerMessenger - The messenger to use for the service.
 * @returns The initialized controller.
 */
export const executionServiceInit: MessengerClientInitFunction<
  ExecutionService,
  ExecutionServiceMessenger
> = ({ controllerMessenger }) => {
  /**
   * Set up the EIP-1193 provider for the given Snap.
   *
   * @param snapId - The ID of the Snap.
   * @param connectionStream - The stream to connect to the Snap.
   */
  const setupSnapProvider = (snapId: string, connectionStream: Duplex) => {
    Logger.log(
      '[ENGINE LOG] Engine+setupSnapProvider: Setup stream for Snap',
      snapId,
    );

    new SnapBridge({
      snapId: snapId as SnapId,
      connectionStream,
    });
  };

  return {
    controller: new WebViewExecutionService({
      messenger: controllerMessenger,
      setupSnapProvider,
      createWebView,
      removeWebView,
    }),
  };
};
