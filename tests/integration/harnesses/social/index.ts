/**
 * REAL: Mobile ReactQueryService, Social session, query options and data service.
 * MOCKED: Engine auth/keyring I/O, fetch and Sentry. Both Engine import paths
 * use the same mock; no Social query or client method is stubbed.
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
import Engine from '#app/core/Engine';
import ReactQueryService from '#app/core/ReactQueryService';
import {
  clearSocialTestSession,
  setupSocialTestSession,
} from '#app/core/Social/testUtils';
import { socialApiClient } from '#app/core/Social/client/instance';

interface SocialIntegrationHarness {
  api: typeof socialApiClient;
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
  await setupSocialTestSession(profileId);
  const fetchMock = jest
    .spyOn(globalThis, 'fetch')
    .mockRejectedValue(new Error('Unconfigured Social HTTP request'));
  const breadcrumb = jest.mocked(addBreadcrumb).mockClear();
  const auth = jest.mocked(Engine.context.AuthenticationController);
  const wrapper = ({ children }: { children: ReactNode }): ReactElement =>
    createElement(QueryClientProvider, { client: queryClient }, children);
  const destroy = (): void => {
    clearSocialTestSession();
    queryClient.clear();
    fetchMock.mockRestore();
  };

  return {
    api: socialApiClient,
    queryClient,
    fetchMock,
    auth,
    breadcrumb,
    wrapper,
    destroy,
  };
}
