import { buildMessengerClientInitRequestMock } from '../utils/test-utils';
import { ExtendedMessenger } from '../../ExtendedMessenger';
import { getSentinelApiServiceMessenger } from '../messengers/sentinel-api-service-messenger';
import type { MessengerClientInitRequest } from '../types';
import { sentinelApiServiceInit } from './sentinel-api-service-init';
import {
  SentinelApiService,
  type SentinelApiServiceMessenger,
} from '@metamask/sentinel-api-service';
import { MOCK_ANY_NAMESPACE, type MockAnyNamespace } from '@metamask/messenger';
import { setSentinelApiMessenger } from '../../../util/transactions/sentinel-api';

jest.mock('@metamask/sentinel-api-service');
jest.mock('../../../util/transactions/sentinel-api');
jest.mock('../../../util/version', () => ({
  getBaseSemVerVersion: () => '1.2.3',
}));

const mockTrace = jest.fn((_request, fn) => fn?.());
jest.mock('../../../util/trace', () => ({
  ...jest.requireActual('../../../util/trace'),
  trace: (...args: unknown[]) => mockTrace(...(args as [unknown, unknown])),
}));

const MOCK_BASE_VERSION = '1.2.3';

function getInitRequestMock(): jest.Mocked<
  MessengerClientInitRequest<SentinelApiServiceMessenger>
> {
  const baseMessenger = new ExtendedMessenger<MockAnyNamespace, never, never>({
    namespace: MOCK_ANY_NAMESPACE,
  });

  return {
    ...buildMessengerClientInitRequestMock(baseMessenger),
    controllerMessenger: getSentinelApiServiceMessenger(baseMessenger),
    initMessenger: undefined,
  };
}

describe('sentinelApiServiceInit', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('initializes the service', () => {
    const { controller } = sentinelApiServiceInit(getInitRequestMock());
    expect(controller).toBeInstanceOf(SentinelApiService);
  });

  it('passes fetch, messenger, clientId, clientVersion, and trace to the service', () => {
    sentinelApiServiceInit(getInitRequestMock());

    const ServiceMock = jest.mocked(SentinelApiService);
    expect(ServiceMock).toHaveBeenCalledWith(
      expect.objectContaining({
        messenger: expect.any(Object),
        fetch: expect.any(Function),
        clientId: 'mobile',
        clientVersion: MOCK_BASE_VERSION,
        trace: expect.any(Function),
      }),
    );
  });

  it('forwards service traces to the Sentry trace helper', async () => {
    sentinelApiServiceInit(getInitRequestMock());
    const { trace: traceCallback } =
      jest.mocked(SentinelApiService).mock.calls[0][0];

    await traceCallback?.(
      {
        name: 'Sentinel Simulate Transactions',
        id: 'sim-1',
        startTime: 1000,
        tags: { success: true },
      },
      () => undefined,
    );

    expect(mockTrace).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Sentinel Simulate Transactions',
        id: 'sim-1',
        startTime: 1000,
        op: 'sentinel.api',
      }),
      expect.any(Function),
    );
  });

  it('traces without a callback by using a no-op default', async () => {
    sentinelApiServiceInit(getInitRequestMock());
    const { trace: traceCallback } =
      jest.mocked(SentinelApiService).mock.calls[0][0];

    const result = await traceCallback?.({
      name: 'Sentinel Simulate Transactions',
    });

    expect(result).toBeUndefined();
    expect(mockTrace).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Sentinel Simulate Transactions' }),
      expect.any(Function),
    );
  });

  it('sets messenger for legacy Sentinel utils', () => {
    const request = getInitRequestMock();

    sentinelApiServiceInit(request);

    expect(setSentinelApiMessenger).toHaveBeenCalledWith(
      request.controllerMessenger,
    );
  });
});
