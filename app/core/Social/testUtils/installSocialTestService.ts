import {
  Messenger,
  MOCK_ANY_NAMESPACE,
  type MessengerActions,
  type MessengerEvents,
  type MockAnyNamespace,
} from '@metamask/messenger';
import AppConstants from '#app/core/AppConstants';
import Engine from '#app/core/Engine';
import { getSocialDataServiceMessenger } from '#app/core/Engine/messengers/social-data-service-messenger';
import {
  SocialDataService,
  type SocialDataServiceMessenger,
} from '../SocialDataService';
import { getSocialScope } from '../session/lifecycle';

/** Route just the Social namespace through a real service on the mocked Engine. */
export function installSocialTestService(): () => void {
  const root = new Messenger<
    MockAnyNamespace,
    MessengerActions<SocialDataServiceMessenger>,
    MessengerEvents<SocialDataServiceMessenger>
  >({ namespace: MOCK_ANY_NAMESPACE });
  root.registerActionHandler(
    'AuthenticationController:getBearerToken',
    async () => Engine.context.AuthenticationController.getBearerToken(),
  );
  const service = new SocialDataService({
    messenger: getSocialDataServiceMessenger(root),
    baseUrl: AppConstants.SOCIAL_API_URL,
    getScope: getSocialScope,
    // Feature suites install their HTTP stubs after starting the session.
    fetch: async (input, init): Promise<Response> =>
      globalThis.fetch(input, init),
  });
  const { controllerMessenger } = Engine;
  type Dispatch = (action: string, ...args: unknown[]) => unknown;
  const social = root.call.bind(root) as Dispatch;
  const other = controllerMessenger.call?.bind(controllerMessenger) as Dispatch;
  Object.assign(Engine.context, { SocialDataService: service });
  Object.assign(Engine, {
    controllerMessenger: {
      ...controllerMessenger,
      call: jest.fn((action: string, ...args: unknown[]) =>
        action.startsWith('SocialDataService:')
          ? social(action, ...args)
          : other?.(action, ...args),
      ),
    },
  });
  return () => service.destroy();
}
