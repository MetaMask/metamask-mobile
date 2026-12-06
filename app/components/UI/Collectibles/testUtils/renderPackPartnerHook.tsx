import React from 'react';
import { Provider } from 'react-redux';
import {
  act,
  renderHook,
  type RenderHookResult,
} from '@testing-library/react-native';
import {
  notifyManager,
  QueryClient,
  QueryClientProvider,
} from '@tanstack/react-query';
import {
  __resetMockNetInfo,
  __setMockNetInfo,
} from '../../../../__mocks__/@react-native-community/netinfo';
import type { RootState } from '../../../../reducers';
import { backgroundState } from '../../../../util/test/initial-root-state';
import configureStore from '../../../../util/test/configureStore';
import type { DeepPartial } from '../../../../util/test/renderWithProvider';
import { MAINNET_ASSET } from './settlement';
import { MOCK_ACCOUNT } from './packPartnerFixtures';

/** Creates an empty operation journal and, optionally, a balance for the active account. */
export const createTestState = ({
  usdcAmount,
  isUnlocked = true,
}: {
  usdcAmount?: string;
  isUnlocked?: boolean;
} = {}): DeepPartial<RootState> => ({
  engine: {
    backgroundState: {
      ...backgroundState,
      KeyringController: { ...backgroundState.KeyringController, isUnlocked },
      CollectiblesController: {
        packPartner: { operations: {}, sales: {} },
      },
      AssetsController: {
        ...backgroundState.AssetsController,
        assetsBalance:
          usdcAmount === undefined
            ? {}
            : {
                [MOCK_ACCOUNT.id]: {
                  [MAINNET_ASSET]: { amount: usdcAmount },
                },
              },
      },
    },
  },
});

export type DataHookResult<Result> = RenderHookResult<Result, unknown> & {
  store: ReturnType<typeof configureStore>;
  queryClient: QueryClient;
};

const queryClients = new Set<QueryClient>();
beforeAll(() =>
  notifyManager.setNotifyFunction((notify) => {
    act(notify);
  }),
);
afterAll(() => {
  notifyManager.setNotifyFunction((notify) => notify());
  __resetMockNetInfo();
});
beforeEach(() => __setMockNetInfo({ type: 'wifi', isInternetReachable: true }));
afterEach(() => {
  queryClients.forEach((client) => client.clear());
  queryClients.clear();
});

/** Renders a data hook with a test store and an isolated or explicitly supplied query client. */
export const renderHookWithQueryClient = <Result,>(
  hook: () => Result,
  {
    state = createTestState(),
    queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false, gcTime: Infinity },
        mutations: { gcTime: Infinity },
      },
    }),
  }: { state?: DeepPartial<RootState>; queryClient?: QueryClient } = {},
): DataHookResult<Result> => {
  queryClients.add(queryClient);
  const store = configureStore(state);
  const wrapper = ({
    children,
  }: {
    children: React.ReactNode;
  }): React.JSX.Element => (
    <Provider store={store}>
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    </Provider>
  );
  return { ...renderHook(hook, { wrapper }), store, queryClient };
};
