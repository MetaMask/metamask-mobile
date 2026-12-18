import { createElement, type ReactNode } from 'react';
import { renderHook, waitFor } from '@testing-library/react-native';
import NetInfo from '@react-native-community/netinfo';
import type NetInfoMock from '../../../../__mocks__/@react-native-community/netinfo';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useSelector } from 'react-redux';
import { getVersion } from 'react-native-device-info';
import type { Json } from '@metamask/utils';
import type { Position } from '@metamask/perps-controller';
import type { RootState } from '../../../../reducers';
import { PERPS_SOCIAL_ENABLED_FLAG_KEY } from '../selectors/featureFlags';
import { traderPositionsOptions } from '#app/core/Social';
import {
  clearSocialTestSession,
  createPositionsResponse,
  jsonResponse,
  mockSocialOpenPosition,
  setupSocialTestSession,
} from '#app/core/Social/testUtils';
import { usePerpsCanPostPosition } from './usePerpsCanPostPosition';

const LINKED_ADDRESS = '0x0000000000000000000000000000000000000001';
const netInfoMock = NetInfo as unknown as typeof NetInfoMock;

const perpsPosition = { symbol: 'ETH', size: '2.5' } as Position;

const indexedEthLong = mockSocialOpenPosition();

const mockQueryClient = new QueryClient();
jest.mock('#app/core/ReactQueryService', () => ({
  __esModule: true,
  default: {
    get queryClient() {
      return mockQueryClient;
    },
  },
}));

jest.mock('#app/core/Engine', () => ({
  __esModule: true,
  default: {
    context: { ProfileController: { fetchAndUpdateProfile: jest.fn() } },
  },
}));

jest.mock('../../../../selectors/multichainAccounts/accounts', () => ({
  ...jest.requireActual('../../../../selectors/multichainAccounts/accounts'),
  selectSelectedInternalAccountByScope: () => (): { address: string } => ({
    address: '0x0000000000000000000000000000000000000001',
  }),
}));

jest.mock('react-redux', () => ({
  ...jest.requireActual('react-redux'),
  useSelector: jest.fn(),
}));

jest.mock('react-native-device-info', () => ({
  getVersion: jest.fn(),
  getTotalMemorySync: (): number => 0,
}));

const buildState = (): RootState =>
  ({
    engine: {
      backgroundState: {
        KeyringController: { isUnlocked: true },
        RemoteFeatureFlagController: {
          remoteFeatureFlags: {
            [PERPS_SOCIAL_ENABLED_FLAG_KEY]: {
              enabled: true,
              minimumVersion: '0.0.0',
            },
            aiSocialLeaderboardEnabled: {
              enabled: true,
              minimumVersion: '0.0.0',
            },
          } as Record<string, Json>,
          cacheTimestamp: 0,
        },
        AuthenticationController: { isSignedIn: true },
        ProfileController: {
          profile: {
            profileId: 'profile-1',
            username: 'trader',
            displayName: 'trader',
            bio: '',
            linkedAddresses: [`eip155:1:${LINKED_ADDRESS}`],
            avatarUrl: '',
            tradingPrivacy: 'public',
            connectedToX: false,
            createdAt: '',
            updatedAt: '',
          },
        },
      },
    },
  }) as unknown as RootState;

describe('usePerpsCanPostPosition with the Social HTTP client and React Query', () => {
  const mockFetch = jest.fn();
  const originalFetch = global.fetch;
  let openPositionReads = 0;
  let serverHasIndexedPosition = false;

  beforeEach(async () => {
    await setupSocialTestSession('profile-1');
    openPositionReads = 0;
    serverHasIndexedPosition = false;
    global.fetch = mockFetch;
    mockFetch.mockReset();
    mockFetch.mockImplementation(async (url: string) => {
      const isOpenRead = String(url).includes('/positions/open');
      const positions =
        isOpenRead && serverHasIndexedPosition ? [indexedEthLong] : [];
      if (isOpenRead) {
        openPositionReads += 1;
      }
      return jsonResponse(createPositionsResponse({ positions }));
    });
    netInfoMock.__resetMockNetInfo();
    netInfoMock.__setMockNetInfo({ type: 'wifi', isInternetReachable: true });
    jest.mocked(getVersion).mockReturnValue('8.17.0');
  });

  afterEach(() => {
    clearSocialTestSession();
    mockQueryClient.clear();
    global.fetch = originalFetch;
  });

  it('shows Post to feed once the index catches up, without leaving the screen', async () => {
    const queryClient = mockQueryClient;
    const state = buildState();
    jest.mocked(useSelector).mockImplementation((selector) => selector(state));

    const { result } = renderHook(
      () => usePerpsCanPostPosition(perpsPosition),
      {
        wrapper: ({ children }: { children: ReactNode }) =>
          createElement(QueryClientProvider, { client: queryClient }, children),
      },
    );

    // Wait for an actual cached pre-fill response, not just an empty render.
    await waitFor(() =>
      expect(
        queryClient.getQueryData(
          traderPositionsOptions('open', LINKED_ADDRESS).queryKey,
        ),
      ).toEqual(createPositionsResponse({ positions: [] })),
    );
    expect(result.current.canPost(perpsPosition)).toBe(false);
    const readsBeforeIndexing = openPositionReads;

    // The index catches up while the screen stays open.
    serverHasIndexedPosition = true;

    await waitFor(
      () => expect(result.current.canPost(perpsPosition)).toBe(true),
      { timeout: 6_000, interval: 100 },
    );
    expect(openPositionReads).toBeGreaterThan(readsBeforeIndexing);
  }, 10_000);
});
