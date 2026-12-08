import { buildMessengerClientInitRequestMock } from '../utils/test-utils';
import { ExtendedMessenger } from '../../ExtendedMessenger';
import { getPerpNotificationsServiceMessenger } from '../messengers/perp-notifications-service-messenger';
import { perpNotificationsServiceInit } from './perp-notifications-service-init';
import {
  PerpNotificationsService,
  type PerpNotificationsServiceMessenger,
} from '@metamask/notification-services-controller/notification-services';
import { MessengerClientInitRequest } from '../types';
import { MOCK_ANY_NAMESPACE, MockAnyNamespace } from '@metamask/messenger';

jest.mock(
  '@metamask/notification-services-controller/notification-services',
  () => ({
    PerpNotificationsService: jest.fn(),
  }),
);

function getInitRequestMock(): jest.Mocked<
  MessengerClientInitRequest<PerpNotificationsServiceMessenger>
> {
  const baseMessenger = new ExtendedMessenger<MockAnyNamespace, never>({
    namespace: MOCK_ANY_NAMESPACE,
  });

  return {
    ...buildMessengerClientInitRequestMock(baseMessenger),
    controllerMessenger: getPerpNotificationsServiceMessenger(baseMessenger),
  };
}

describe('perpNotificationsServiceInit', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('instantiates the PerpNotificationsService', () => {
    const { controller } = perpNotificationsServiceInit(getInitRequestMock());

    expect(controller).toBeInstanceOf(PerpNotificationsService);
  });

  it('passes the messenger and a fetch function to the service', () => {
    const request = getInitRequestMock();

    perpNotificationsServiceInit(request);

    expect(PerpNotificationsService).toHaveBeenCalledWith({
      messenger: request.controllerMessenger,
      fetch: expect.any(Function),
    });
  });
});
