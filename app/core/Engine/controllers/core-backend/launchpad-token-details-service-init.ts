import {
  LaunchpadTokenDetailsService,
  LaunchpadTokenDetailsServiceMessenger,
} from '@metamask/core-backend';
import { MessengerClientInitFunction } from '../../types';
import { trace } from '../../../../util/trace';
import Logger from '../../../../util/Logger';

/**
 * Initialize the launchpad token details service for real-time token detail
 * streaming on launchpad token detail pages.
 *
 * @param request - The request object.
 * @param request.controllerMessenger - The messenger to use for the service.
 * @returns The initialized service.
 */
export const launchpadTokenDetailsServiceInit: MessengerClientInitFunction<
  LaunchpadTokenDetailsService,
  LaunchpadTokenDetailsServiceMessenger
> = ({ controllerMessenger }) => {
  Logger.log('Initializing LaunchpadTokenDetailsService');

  const controller = new LaunchpadTokenDetailsService({
    messenger: controllerMessenger,
    // @ts-expect-error: Types of `TraceRequest` are not the same.
    traceFn: trace,
  });

  controller.init();

  Logger.log('LaunchpadTokenDetailsService initialized');

  return {
    controller,
  };
};
