import {
  SentinelApiService,
  type SentinelApiServiceMessenger,
  type SentinelApiServiceTraceCallback,
  type SentinelApiServiceTraceRequest,
} from '@metamask/sentinel-api-service';
import type { TraceContext } from '@metamask/controller-utils';
import type { MessengerClientInitFunction } from '../types';
import { setSentinelApiMessenger } from '../../../util/transactions/sentinel-api';
import { getBaseSemVerVersion } from '../../../util/version';
import { trace, TraceOperation, type TraceRequest } from '../../../util/trace';

/**
 * Adapter that bridges the service's trace interface to the mobile Sentry
 * trace utility. The service emits a backdated span (with `startTime`) after
 * each traced request; this forwards it through the shared `trace()` helper.
 * Parent trace context is not forwarded, so spans are recorded as root spans.
 */
const sentryTrace: SentinelApiServiceTraceCallback = async <T>(
  request: SentinelApiServiceTraceRequest,
  fn: (context?: TraceContext) => T = () => undefined as T,
): Promise<T> => {
  const taggedRequest: TraceRequest = {
    id: request.id,
    name: request.name as TraceRequest['name'],
    startTime: request.startTime,
    op: TraceOperation.SentinelApi,
    tags: request.tags,
    data: request.data,
  };
  return await Promise.resolve(trace(taggedRequest, fn));
};

/**
 * Initialize the SentinelApiService.
 *
 * @param request - The request object.
 * @param request.controllerMessenger - The messenger to use for the service.
 * @returns The initialized service.
 */
export const sentinelApiServiceInit: MessengerClientInitFunction<
  SentinelApiService,
  SentinelApiServiceMessenger
> = ({ controllerMessenger }) => {
  const controller = new SentinelApiService({
    messenger: controllerMessenger,
    fetch: fetch.bind(globalThis),
    clientId: 'mobile',
    // The Sentinel backend expects a clean `major.minor.patch` version, so
    // use the base SemVer version rather than a raw version that may carry a
    // prerelease or build suffix.
    clientVersion: getBaseSemVerVersion(),
    trace: sentryTrace,
  });

  // Legacy Sentinel utils query the service via its messenger.
  setSentinelApiMessenger(controllerMessenger);

  return { controller };
};
