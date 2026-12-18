/**
 * REAL: Mobile ReactQueryService, Social session, query options and data service.
 * MOCKED: Engine auth/keyring I/O, fetch and Sentry. Both Engine import paths
 * use the same mock; the production Messenger, initializer and UI bridge run.
 *
 * const { queryClient, fetchMock, destroy } = await buildSocialIntegrationHarness();
 */
jest.mock('#app/core/Engine/Engine', () =>
  jest.requireMock('#app/core/Engine'),
);
jest.mock('@sentry/react-native', () => ({ addBreadcrumb: jest.fn() }));

import { createElement, type ReactElement, type ReactNode } from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { addBreadcrumb } from '@sentry/react-native';
import {
  MOCK_ANY_NAMESPACE,
  type MockAnyNamespace,
  type MessengerActions,
  type MessengerEvents,
} from '@metamask/messenger';
import Engine from '#app/core/Engine';
import { ExtendedMessenger } from '#app/core/ExtendedMessenger';
import { buildMessengerClientInitRequestMock } from '#app/core/Engine/utils/test-utils';
import { getSocialDataServiceMessenger } from '#app/core/Engine/messengers/social-data-service-messenger';
import { socialDataServiceInit } from '#app/core/Engine/controllers/social-data-service-init';
import ReactQueryService from '#app/core/ReactQueryService';
import {
  clearSocialTestSession,
  setupSocialTestSession,
} from '#app/core/Social/testUtils';
import type { SocialDataServiceMessenger } from '#app/core/Social/SocialDataService';

type TestMessenger = ExtendedMessenger<
  MockAnyNamespace,
  MessengerActions<SocialDataServiceMessenger>,
  MessengerEvents<SocialDataServiceMessenger>
>;

interface SocialIntegrationHarness {
  messenger: TestMessenger;
  queryClient: typeof ReactQueryService.queryClient;
  fetchMock: jest.SpiedFunction<typeof fetch>;
  auth: jest.MockedObjectDeep<typeof Engine.context.AuthenticationController>;
  breadcrumb: jest.MockedFunctionDeep<typeof addBreadcrumb>;
  wrapper: (props: { children: ReactNode }) => ReactElement;
  destroy: () => void;
}

export async function buildSocialIntegrationHarness(
  profileId?: string,
): Promise<SocialIntegrationHarness> {
  const { queryClient } = ReactQueryService;
  queryClient.clear();
  await setupSocialTestSession(profileId, { installService: false });
  const fetchMock = jest
    .spyOn(globalThis, 'fetch')
    .mockRejectedValue(new Error('Unconfigured Social HTTP request'));
  const breadcrumb = jest.mocked(addBreadcrumb).mockClear();
  const auth = jest.mocked(Engine.context.AuthenticationController);
  const messenger: TestMessenger = new ExtendedMessenger({
    namespace: MOCK_ANY_NAMESPACE,
  });
  messenger.registerActionHandler(
    'AuthenticationController:getBearerToken',
    async () => auth.getBearerToken(),
  );
  const { controller } = socialDataServiceInit({
    ...buildMessengerClientInitRequestMock(messenger),
    controllerMessenger: getSocialDataServiceMessenger(messenger),
  });
  Object.assign(Engine.context, { SocialDataService: controller });
  Object.assign(Engine, { controllerMessenger: messenger });
  const wrapper = ({ children }: { children: ReactNode }): ReactElement =>
    createElement(QueryClientProvider, { client: queryClient }, children);
  const destroy = (): void => {
    clearSocialTestSession();
    queryClient.clear();
    controller.destroy();
    fetchMock.mockRestore();
  };

  return {
    messenger,
    queryClient,
    fetchMock,
    auth,
    breadcrumb,
    wrapper,
    destroy,
  };
}
