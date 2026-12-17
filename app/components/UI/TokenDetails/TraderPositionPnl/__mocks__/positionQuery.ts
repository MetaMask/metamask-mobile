import { createElement, type ReactElement, type ReactNode } from 'react';
import { useIsFocused } from '@react-navigation/native';
import { createUIQueryClient } from '@metamask/react-data-query';
import { QueryClientProvider } from '@tanstack/react-query';
import { cleanup } from '@testing-library/react-native';
import {
  clearSocialTestSession,
  setupSocialTestSession,
} from '#app/core/Social/testUtils';

const mockClient = createUIQueryClient([], {
  call: jest.fn(),
  subscribe: jest.fn(),
  unsubscribe: jest.fn(),
});

jest.mock('@react-navigation/native', () => ({
  useIsFocused: jest.fn(),
}));

jest.mock('#app/core/ReactQueryService', () => ({
  __esModule: true,
  default: { queryClient: mockClient },
}));

jest.mock('#app/core/Engine', () => ({
  __esModule: true,
  default: { context: {} },
}));

export const queryClient = mockClient;

export const wrapper = ({ children }: { children: ReactNode }): ReactElement =>
  createElement(QueryClientProvider, { client: queryClient }, children);

export const request = jest.fn<Promise<Response>, Parameters<typeof fetch>>();
const originalFetch = globalThis.fetch;

beforeEach(async () => {
  jest.useFakeTimers();
  jest.mocked(useIsFocused).mockReturnValue(true);
  await setupSocialTestSession();
  globalThis.fetch = request.mockReset();
});

afterEach(() => {
  cleanup();
  clearSocialTestSession();
  queryClient.clear();
  globalThis.fetch = originalFetch;
  jest.useRealTimers();
});
