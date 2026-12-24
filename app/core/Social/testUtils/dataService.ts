import {
  Messenger,
  MOCK_ANY_NAMESPACE,
  type MockAnyNamespace,
  type MessengerActions,
  type MessengerEvents,
} from '@metamask/messenger';
import { getSocialDataServiceMessenger } from '#app/core/Engine/messengers/social-data-service-messenger';
import {
  SocialDataService,
  type SocialDataServiceMessenger,
} from '../SocialDataService';
import type { SocialScope } from '../session/viewer';

export const viewer = { generation: 1, profileId: 'viewer' };

interface TestService {
  root: Messenger<MockAnyNamespace>;
  service: SocialDataService;
  request: jest.Mock<Promise<Response>, Parameters<typeof fetch>>;
  getBearerToken: jest.Mock<Promise<string>, []>;
}

/** Real action delegation with synthetic auth and HTTP boundaries. */
export function buildTestService(): TestService {
  const root = new Messenger({
    namespace: MOCK_ANY_NAMESPACE,
  });
  const request = jest.fn<Promise<Response>, Parameters<typeof fetch>>();
  const getBearerToken = jest
    .fn<Promise<string>, []>()
    .mockResolvedValue('viewer-token');
  // The UI bridge dispatches dynamic keys; service wiring checks concrete actions.
  const serviceRoot: Messenger<
    MockAnyNamespace,
    MessengerActions<SocialDataServiceMessenger>,
    MessengerEvents<SocialDataServiceMessenger>
  > = root;
  serviceRoot.registerActionHandler(
    'AuthenticationController:getBearerToken',
    getBearerToken,
  );
  const service = new SocialDataService({
    messenger: getSocialDataServiceMessenger(serviceRoot),
    baseUrl: 'https://social.example.invalid///',
    fetch: request,
    getScope: (): SocialScope => ({ ...viewer, ready: true }),
  });
  return { root, service, request, getBearerToken };
}
