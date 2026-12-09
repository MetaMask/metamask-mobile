import { buildMessengerClientInitRequestMock } from '../utils/test-utils';
import { ExtendedMessenger } from '../../ExtendedMessenger';
import { getSentinelApiServiceMessenger } from '../messengers/sentinel-api-service-messenger';
import type { MessengerClientInitRequest } from '../types';
import { sentinelApiServiceInit } from './sentinel-api-service-init';
import {
  SentinelApiService,
  SentinelEnvironment,
  type SentinelApiServiceMessenger,
} from '@metamask/sentinel-api-service';
import { MOCK_ANY_NAMESPACE, type MockAnyNamespace } from '@metamask/messenger';
import { setSentinelApiMessenger } from '../../../util/transactions/sentinel-api';

jest.mock('@metamask/sentinel-api-service');
jest.mock('../../../util/transactions/sentinel-api');
jest.mock('../../../util/version', () => ({
  getBaseSemVerVersion: () => '1.2.3',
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

  it('passes fetch, messenger, clientId, and clientVersion to the service', () => {
    sentinelApiServiceInit(getInitRequestMock());

    const ServiceMock = jest.mocked(SentinelApiService);
    expect(ServiceMock).toHaveBeenCalledWith(
      expect.objectContaining({
        messenger: expect.any(Object),
        fetch: expect.any(Function),
        clientId: 'mobile',
        clientVersion: MOCK_BASE_VERSION,
      }),
    );
  });

  describe('environment', () => {
    const originalEnv = process.env.MM_API_ENV;

    afterEach(() => {
      if (originalEnv === undefined) {
        delete process.env.MM_API_ENV;
      } else {
        process.env.MM_API_ENV = originalEnv;
      }
    });

    it.each([
      [undefined, SentinelEnvironment.Prod],
      ['dev', SentinelEnvironment.Dev],
      ['uat', SentinelEnvironment.Prod],
    ])('maps MM_API_ENV=%s to %s', (apiEnv, expected) => {
      if (apiEnv === undefined) {
        delete process.env.MM_API_ENV;
      } else {
        process.env.MM_API_ENV = apiEnv;
      }

      sentinelApiServiceInit(getInitRequestMock());

      expect(jest.mocked(SentinelApiService)).toHaveBeenCalledWith(
        expect.objectContaining({ environment: expected }),
      );
    });
  });

  it('sets messenger for legacy Sentinel utils', () => {
    const request = getInitRequestMock();

    sentinelApiServiceInit(request);

    expect(setSentinelApiMessenger).toHaveBeenCalledWith(
      request.controllerMessenger,
    );
  });
});
