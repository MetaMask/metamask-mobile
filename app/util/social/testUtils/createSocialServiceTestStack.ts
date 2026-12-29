import { createUIQueryClient } from '@metamask/react-data-query';
import {
  Messenger,
  MOCK_ANY_NAMESPACE,
  type MessengerActions,
  type MessengerEvents,
  type MockAnyNamespace,
} from '@metamask/messenger';
import {
  SocialService,
  type SocialServiceMessenger,
} from '@metamask/social-controllers';
import type { Json } from '@metamask/type-utils';

type RootMessenger = Messenger<
  MockAnyNamespace,
  MessengerActions<SocialServiceMessenger>,
  MessengerEvents<SocialServiceMessenger>
>;

/**
 * Builds the real Core `SocialService` stack the way the app wires it: a root
 * messenger with the auth handler, the service on a delegated messenger, and
 * the `createUIQueryClient` adapter dispatching onto that messenger. Tests use
 * it to pin the contract with Core that hook-level mocks cannot see.
 *
 * Keep this the single copy, so a Core messenger or adapter change is fixed in
 * one place.
 *
 * @param options - Stack options.
 * @param options.baseUrl - Base URL the service sends its HTTP requests to.
 * @returns The root messenger, the service and the UI query client.
 */
export const createSocialServiceTestStack = ({
  baseUrl,
}: {
  baseUrl: string;
}): {
  root: RootMessenger;
  service: SocialService;
  queryClient: ReturnType<typeof createUIQueryClient>;
} => {
  const root: RootMessenger = new Messenger({ namespace: MOCK_ANY_NAMESPACE });
  root.registerActionHandler(
    'AuthenticationController:getBearerToken',
    async () => 'token',
  );
  const serviceMessenger: SocialServiceMessenger = new Messenger({
    namespace: 'SocialService',
    parent: root,
  });
  root.delegate({
    messenger: serviceMessenger,
    actions: ['AuthenticationController:getBearerToken'],
  });
  const service = new SocialService({
    messenger: serviceMessenger,
    baseUrl,
  });

  const queryClient = createUIQueryClient(
    ['SocialService'],
    {
      call: async (method: string, ...params: Json[]): Promise<Json> =>
        // @ts-expect-error The adapter erases the action/params pairing.
        (await root.call(method, ...params)) as Json,
      subscribe: (): undefined => undefined,
      unsubscribe: (): undefined => undefined,
    },
    { defaultOptions: { queries: { retry: false } } },
  );

  return { root, service, queryClient };
};

/**
 * Minimal `fetch` response the Core `SocialService` accepts.
 *
 * @param body - JSON body to return.
 * @returns A fetch-like response with status 200.
 */
export const jsonResponse = (
  body: Json,
): { ok: boolean; status: number; json: () => Promise<Json> } => ({
  ok: true,
  status: 200,
  json: async (): Promise<Json> => body,
});
