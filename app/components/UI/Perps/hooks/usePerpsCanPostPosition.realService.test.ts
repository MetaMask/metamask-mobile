import { createElement, type ReactNode } from 'react';
import { renderHook, waitFor } from '@testing-library/react-native';
import NetInfo from '@react-native-community/netinfo';
import type NetInfoMock from '../../../../__mocks__/@react-native-community/netinfo';
import { QueryClientProvider } from '@tanstack/react-query';
import { useSelector } from 'react-redux';
import { getVersion } from 'react-native-device-info';
import type { SocialService } from '@metamask/social-controllers';
import type { Json } from '@metamask/type-utils';
import type { Position } from '@metamask/perps-controller';
import type { RootState } from '../../../../reducers';
import { PERPS_SOCIAL_ENABLED_FLAG_KEY } from '../selectors/featureFlags';
import {
  SOCIAL_V1_AB_KEY,
  SocialV1Variant,
} from '../../../Views/SocialLeaderboard/SocialV1View/abTestConfig';
import { buildOpenPositionsQueryKey } from '../../../../util/social/traderProfileQueries';
import { createSocialServiceTestStack } from '../../../../util/social/testUtils/createSocialServiceTestStack';
import { mockSocialOpenPosition } from '../../../../util/social/testUtils/mockSocialOpenPosition';
import { usePerpsCanPostPosition } from './usePerpsCanPostPosition';

/**
 * End to end for the Lite market page: the real hook, the real open-positions
 * query, and the real Core `SocialService` with its own cache. Only HTTP is
 * faked. The test lets the first (empty) answer be cached by the service and
 * shown on screen, then indexes the position on the server, as after a real
 * fill.
 */

const BASE_URL = 'https://social.test';
const LINKED_ADDRESS = '0x0000000000000000000000000000000000000001';
const netInfoMock = NetInfo as unknown as typeof NetInfoMock;

const perpsPosition = { symbol: 'ETH', size: '2.5' } as Position;

const indexedEthLong = mockSocialOpenPosition();

let mockSocialService: SocialService | undefined;

jest.mock('../../../../core/Engine', () => ({
  context: {
    AuthenticationController: { getSessionProfile: jest.fn() },
    ProfileController: { fetchAndUpdateProfile: jest.fn() },
    SocialService: {
      invalidateQueries: async (
        ...args: Parameters<SocialService['invalidateQueries']>
      ): Promise<void> => mockSocialService?.invalidateQueries(...args),
    },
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

const buildRealSocialStack = (): {
  queryClient: ReturnType<typeof createSocialServiceTestStack>['queryClient'];
} => {
  const { service, queryClient } = createSocialServiceTestStack({
    baseUrl: BASE_URL,
  });
  mockSocialService = service;
  return { queryClient };
};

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
            [SOCIAL_V1_AB_KEY]: SocialV1Variant.Treatment,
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

describe('usePerpsCanPostPosition against the real SocialService cache', () => {
  const mockFetch = jest.fn();
  const originalFetch = global.fetch;
  let openPositionReads = 0;
  let serverHasIndexedPosition = false;

  beforeEach(() => {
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
      return {
        ok: true,
        status: 200,
        json: async (): Promise<Json> => ({
          positions,
          pagination: { hasMore: false },
        }),
      };
    });
    netInfoMock.__resetMockNetInfo();
    netInfoMock.__setMockNetInfo({ type: 'wifi', isInternetReachable: true });
    jest.mocked(getVersion).mockReturnValue('8.17.0');
  });

  afterAll(() => {
    global.fetch = originalFetch;
  });

  it('shows Post to feed once the index catches up, without leaving the screen', async () => {
    const { queryClient } = buildRealSocialStack();
    const state = buildState();
    jest.mocked(useSelector).mockImplementation((selector) => selector(state));

    const { result } = renderHook(
      () => usePerpsCanPostPosition(perpsPosition),
      {
        wrapper: ({ children }: { children: ReactNode }) =>
          createElement(QueryClientProvider, { client: queryClient }, children),
      },
    );

    // Wait until the empty answer was served, cached by the service, and
    // delivered to the screen. Only then is "cannot post yet" meaningful.
    await waitFor(() =>
      expect(
        queryClient.getQueryData(buildOpenPositionsQueryKey(LINKED_ADDRESS)),
      ).toStrictEqual({ positions: [], pagination: { hasMore: false } }),
    );
    expect(result.current.canPost(perpsPosition)).toBe(false);
    const readsBeforeIndexing = openPositionReads;

    // The index catches up while the screen stays open.
    serverHasIndexedPosition = true;

    await waitFor(
      () => expect(result.current.canPost(perpsPosition)).toBe(true),
      { timeout: 20_000, interval: 250 },
    );
    expect(openPositionReads).toBeGreaterThan(readsBeforeIndexing);
  }, 40_000);
});
