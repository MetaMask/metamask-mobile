import { buildMessengerClientInitRequestMock } from '../utils/test-utils';
import { ExtendedMessenger } from '../../ExtendedMessenger';
import { getLighterNotificationApiServiceMessenger } from '../messengers/lighter-notification-api-service-messenger';
import { lighterNotificationApiServiceInit } from './lighter-notification-api-service-init';
import {
  LighterNotificationApiService,
  type LighterNotificationApiServiceMessenger,
} from '@metamask/perps-controller';
import { MessengerClientInitRequest } from '../types';
import { MOCK_ANY_NAMESPACE, MockAnyNamespace } from '@metamask/messenger';

jest.mock('@metamask/perps-controller', () => ({
  LighterNotificationApiService: jest.fn(),
}));

function getInitRequestMock(): jest.Mocked<
  MessengerClientInitRequest<LighterNotificationApiServiceMessenger>
> {
  const baseMessenger = new ExtendedMessenger<MockAnyNamespace, never>({
    namespace: MOCK_ANY_NAMESPACE,
  });

  return {
    ...buildMessengerClientInitRequestMock(baseMessenger),
    controllerMessenger:
      getLighterNotificationApiServiceMessenger(baseMessenger),
  };
}

describe('lighterNotificationApiServiceInit', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('instantiates the LighterNotificationApiService', () => {
    const { controller } =
      lighterNotificationApiServiceInit(getInitRequestMock());

    expect(controller).toBeInstanceOf(LighterNotificationApiService);
  });

  it('passes the messenger and a fetch function to the service', () => {
    const request = getInitRequestMock();

    lighterNotificationApiServiceInit(request);

    expect(LighterNotificationApiService).toHaveBeenCalledWith({
      messenger: request.controllerMessenger,
      fetch: expect.any(Function),
    });
  });
});
