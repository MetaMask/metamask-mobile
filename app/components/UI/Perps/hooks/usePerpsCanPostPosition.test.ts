import { createElement, type ReactNode } from 'react';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import NetInfo from '@react-native-community/netinfo';
import type NetInfoMock from '../../../../__mocks__/@react-native-community/netinfo';
import {
  focusManager,
  QueryClient,
  QueryClientProvider,
} from '@tanstack/react-query';
import { useSelector } from 'react-redux';
import { getVersion } from 'react-native-device-info';
import { getDefaultProfileControllerState } from '@metamask/profile-controller';
import type { Json } from '@metamask/utils';
import {
  PERPS_EVENT_PROPERTY,
  PERPS_EVENT_VALUE,
  type Position,
} from '@metamask/perps-controller';
import type { Position as SocialPosition } from '#app/core/Social';
import {
  clearSocialTestSession,
  mockSocialOpenPosition,
  setupSocialTestSession,
} from '#app/core/Social/testUtils';
import { MetaMetricsEvents } from '../../../../core/Analytics';
import Engine from '#app/core/Engine';
import type { RootState } from '../../../../reducers';
import { PERPS_SOCIAL_ENABLED_FLAG_KEY } from '../selectors/featureFlags';
import {
  PERPS_SHARE_POSITION_INTERACTION_TYPE,
  PERPS_SHARE_POSITION_SOURCE,
} from '../Views/PerpsSharePositionView/PerpsSharePositionView.constants';
import {
  DEFAULT_UNINDEXED_POSITION_REFRESH,
  LOW_END_SLOW_CELLULAR_UNINDEXED_POSITION_REFRESH,
  SLOW_CELLULAR_UNINDEXED_POSITION_REFRESH,
  findIndexedPerpsSocialPosition,
  getPerpsShareDirection,
  getUnindexedPositionRefresh,
  postPerpsPositionToFeed,
  usePerpsCanPostPosition,
} from './usePerpsCanPostPosition';

const netInfoMock = NetInfo as unknown as typeof NetInfoMock;

const LINKED_ADDRESS = '0x0000000000000000000000000000000000000001';
const OTHER_ADDRESS = '0x0000000000000000000000000000000000000002';

const perpsPosition = { symbol: 'ETH', size: '2.5' } as Position;

const indexedEthLong = mockSocialOpenPosition();

const mockRefetchOpen = jest.fn().mockResolvedValue(undefined);
const mockQueryClient = new QueryClient();

const mockTraderPositionsState: {
  openPositions: SocialPosition[];
  isLoadingOpen: boolean;
  address: string;
} = {
  openPositions: [],
  isLoadingOpen: false,
  address: '',
};

jest.mock('#app/core/Engine', () => ({
  __esModule: true,
  default: {
    context: { ProfileController: { fetchAndUpdateProfile: jest.fn() } },
  },
}));

jest.mock('#app/core/ReactQueryService', () => ({
  __esModule: true,
  default: {
    get queryClient() {
      return mockQueryClient;
    },
  },
}));

jest.mock('../../../../selectors/multichainAccounts/accounts', () => ({
  ...jest.requireActual('../../../../selectors/multichainAccounts/accounts'),
  selectSelectedInternalAccountByScope: () => () => ({
    address: LINKED_ADDRESS,
  }),
}));

jest.mock('react-redux', () => ({
  ...jest.requireActual('react-redux'),
  useSelector: jest.fn(),
}));

jest.mock('react-native-device-info', () => ({
  getVersion: jest.fn(),
  getTotalMemorySync: () => 0,
}));

jest.mock(
  '../../../Views/SocialLeaderboard/TraderProfileView/hooks/useTraderPositions',
  () => ({
    useTraderPositions: (address: string) => {
      mockTraderPositionsState.address = address;
      return {
        openPositions: mockTraderPositionsState.openPositions,
        closedPositions: [],
        isLoadingOpen: mockTraderPositionsState.isLoadingOpen,
        isLoadingClosed: false,
        error: null,
        openError: null,
        closedError: null,
        refetch: jest.fn(),
        refetchOpen: mockRefetchOpen,
      };
    },
  }),
);

const mockUseSelector = useSelector as jest.MockedFunction<typeof useSelector>;

const renderCanPost = ({
  perpsSocialEnabled = true,
  hasSocialProfile = true,
  isSignedIn = true,
  watchPosition,
  linkedAddress = LINKED_ADDRESS,
}: {
  perpsSocialEnabled?: boolean;
  hasSocialProfile?: boolean;
  isSignedIn?: boolean;
  watchPosition?: Position | null;
  linkedAddress?: string;
} = {}) => {
  const state = {
    engine: {
      backgroundState: {
        RemoteFeatureFlagController: {
          remoteFeatureFlags: {
            [PERPS_SOCIAL_ENABLED_FLAG_KEY]: {
              enabled: true,
              minimumVersion: '0.0.0',
            },
            aiSocialLeaderboardEnabled: {
              enabled: perpsSocialEnabled,
              minimumVersion: '0.0.0',
            },
          } as Record<string, Json>,
          cacheTimestamp: 0,
        },
        AuthenticationController: { isSignedIn },
        ProfileController: hasSocialProfile
          ? {
              profile: {
                profileId: 'profile-1',
                username: 'trader',
                displayName: 'trader',
                bio: '',
                linkedAddresses: [`eip155:1:${linkedAddress}`],
                avatarUrl: '',
                tradingPrivacy: 'public',
                connectedToX: false,
                createdAt: '',
                updatedAt: '',
              },
            }
          : getDefaultProfileControllerState(),
      },
    },
  } as unknown as RootState;
  mockUseSelector.mockImplementation((selector) => selector(state));

  return renderHook(() => usePerpsCanPostPosition(watchPosition), {
    wrapper: ({ children }: { children: ReactNode }) =>
      createElement(QueryClientProvider, { client: mockQueryClient }, children),
  });
};

describe('findIndexedPerpsSocialPosition', () => {
  it('returns the open Hyperliquid position with the same symbol and direction', () => {
    expect(
      findIndexedPerpsSocialPosition({
        position: perpsPosition,
        accountAddress: LINKED_ADDRESS,
        linkedAddress: LINKED_ADDRESS,
        openPositions: [indexedEthLong],
      }),
    ).toBe(indexedEthLong);
  });

  it.each([
    ['the symbol differs', { ...indexedEthLong, tokenSymbol: 'BTC' }],
    ['the direction differs', { ...indexedEthLong, perpPositionType: 'short' }],
    ['the chain differs', { ...indexedEthLong, chain: 'lighter' }],
  ])('returns nothing when %s', (_, candidate) => {
    expect(
      findIndexedPerpsSocialPosition({
        position: perpsPosition,
        accountAddress: LINKED_ADDRESS,
        linkedAddress: LINKED_ADDRESS,
        openPositions: [candidate as SocialPosition],
      }),
    ).toBeUndefined();
  });

  it('returns nothing when the position is not on the linked wallet', () => {
    expect(
      findIndexedPerpsSocialPosition({
        position: perpsPosition,
        accountAddress: OTHER_ADDRESS,
        linkedAddress: LINKED_ADDRESS,
        openPositions: [indexedEthLong],
      }),
    ).toBeUndefined();
  });

  it('returns nothing when the position is not a Hyperliquid position', () => {
    expect(
      findIndexedPerpsSocialPosition({
        position: { ...perpsPosition, providerId: 'lighter' },
        accountAddress: LINKED_ADDRESS,
        linkedAddress: LINKED_ADDRESS,
        openPositions: [indexedEthLong],
      }),
    ).toBeUndefined();
  });
});

describe('getPerpsShareDirection', () => {
  it('treats a positive size as long and a negative size as short', () => {
    expect(getPerpsShareDirection(perpsPosition)).toBe('long');
    expect(getPerpsShareDirection({ ...perpsPosition, size: '-1' })).toBe(
      'short',
    );
  });
});

describe('postPerpsPositionToFeed', () => {
  it('tracks the Post to MetaMask interaction and opens the composer', () => {
    const track = jest.fn();
    const openComposer = jest.fn();

    postPerpsPositionToFeed({
      socialPosition: indexedEthLong,
      symbol: 'ETH',
      direction: 'long',
      track,
      openComposer,
    });

    expect(track).toHaveBeenCalledWith(MetaMetricsEvents.PERPS_UI_INTERACTION, {
      [PERPS_EVENT_PROPERTY.INTERACTION_TYPE]:
        PERPS_SHARE_POSITION_INTERACTION_TYPE.POST_TO_METAMASK,
      [PERPS_EVENT_PROPERTY.ASSET]: 'ETH',
      [PERPS_EVENT_PROPERTY.DIRECTION]: PERPS_EVENT_VALUE.DIRECTION.LONG,
    });
    expect(openComposer).toHaveBeenCalledWith({
      position: indexedEthLong,
      entryPoint: 'perps',
    });
  });

  it('sends the button source as the event source and the composer post trigger', () => {
    const track = jest.fn();
    const openComposer = jest.fn();

    postPerpsPositionToFeed({
      socialPosition: indexedEthLong,
      symbol: 'ETH',
      direction: 'long',
      track,
      openComposer,
      source: PERPS_SHARE_POSITION_SOURCE.PRO_POSITIONS_PANEL,
    });

    expect(track).toHaveBeenCalledWith(
      MetaMetricsEvents.PERPS_UI_INTERACTION,
      expect.objectContaining({
        [PERPS_EVENT_PROPERTY.SOURCE]: 'pro_positions_panel',
      }),
    );
    expect(openComposer).toHaveBeenCalledWith({
      position: indexedEthLong,
      entryPoint: 'perps',
      postTrigger: 'pro_positions_panel',
    });
  });

  it('omits the source and post trigger when the caller does not pass one', () => {
    const track = jest.fn();
    const openComposer = jest.fn();

    postPerpsPositionToFeed({
      socialPosition: indexedEthLong,
      symbol: 'ETH',
      direction: 'long',
      track,
      openComposer,
    });

    const [, properties] = track.mock.calls[0];
    expect(properties).not.toHaveProperty(PERPS_EVENT_PROPERTY.SOURCE);
    expect(openComposer.mock.calls[0][0]).not.toHaveProperty('postTrigger');
  });
});

describe('usePerpsCanPostPosition', () => {
  beforeEach(async () => {
    jest.clearAllMocks();
    await setupSocialTestSession('profile-1');
    netInfoMock.__resetMockNetInfo();
    jest.mocked(getVersion).mockReturnValue('8.17.0');
    mockTraderPositionsState.openPositions = [indexedEthLong];
    mockTraderPositionsState.isLoadingOpen = false;
    mockTraderPositionsState.address = '';
  });

  afterEach(clearSocialTestSession);

  it('can post when the flags, profile, linked wallet, and indexed position all match', () => {
    const { result } = renderCanPost();

    expect(result.current.canPost(perpsPosition)).toBe(true);
    expect(result.current.findSocialPosition(perpsPosition)).toBe(
      indexedEthLong,
    );
    expect(mockTraderPositionsState.address).toBe(LINKED_ADDRESS);
  });

  it.each([
    ['Perps social is off', { perpsSocialEnabled: false }],
    ['the user is signed out', { isSignedIn: false, hasSocialProfile: false }],
    ['the user has no profile', { hasSocialProfile: false }],
  ])('cannot post when %s', (_, gates) => {
    const { result } = renderCanPost(gates);

    expect(result.current.canPost(perpsPosition)).toBe(false);
  });

  it.each([
    ['unavailable', ''],
    ['different', 'other-viewer'],
  ])(
    'retries on remount when the session identity is %s',
    async (_, profileId) => {
      jest
        .mocked(Engine.context.AuthenticationController.getSessionProfile)
        .mockResolvedValueOnce({
          identifierId: 'identifier',
          metaMetricsId: 'metrics',
          profileId,
          canonicalProfileId: profileId,
        });
      const controller = Engine.context.ProfileController;

      const first = renderCanPost({ hasSocialProfile: false });
      await waitFor(() => expect(mockQueryClient.isFetching()).toBe(0));
      first.unmount();
      renderCanPost({ hasSocialProfile: false });

      await waitFor(() =>
        expect(controller.fetchAndUpdateProfile).toHaveBeenCalledWith(
          'profile-1',
        ),
      );
      expect(controller.fetchAndUpdateProfile).toHaveBeenCalledTimes(1);
    },
  );

  it('cannot post when the indexed positions do not match', () => {
    mockTraderPositionsState.openPositions = [];
    const { result } = renderCanPost();

    expect(result.current.canPost(perpsPosition)).toBe(false);
  });

  it('cannot post until the loaded index contains a match', () => {
    mockTraderPositionsState.isLoadingOpen = true;
    mockTraderPositionsState.openPositions = [];
    const { result, rerender } = renderCanPost();

    expect(result.current.canPost(perpsPosition)).toBe(false);

    mockTraderPositionsState.isLoadingOpen = false;
    mockTraderPositionsState.openPositions = [indexedEthLong];
    rerender({});

    expect(result.current.canPost(perpsPosition)).toBe(true);
  });

  describe('reloading while a watched position is not indexed', () => {
    beforeEach(() => {
      jest.useFakeTimers();
      netInfoMock.__setMockNetInfo({ type: 'wifi', isInternetReachable: true });
      mockTraderPositionsState.openPositions = [];
    });

    afterEach(() => {
      focusManager.setFocused(undefined);
      jest.useRealTimers();
    });

    const advanceAndFlush = async (ms = 0): Promise<void> => {
      await act(async () => {
        jest.advanceTimersByTime(ms);
      });
    };

    it('reloads immediately when the watched position is not indexed', async () => {
      renderCanPost({ watchPosition: perpsPosition });
      await advanceAndFlush();

      expect(mockRefetchOpen).toHaveBeenCalledTimes(1);
    });

    it('pauses indexing when the session is no longer ready', async () => {
      clearSocialTestSession();

      renderCanPost({ watchPosition: perpsPosition });
      await advanceAndFlush();

      expect(mockRefetchOpen).not.toHaveBeenCalled();
    });

    it('pauses in the background without spending the remaining attempts', async () => {
      const { intervalMs, maxAttempts } = DEFAULT_UNINDEXED_POSITION_REFRESH;
      renderCanPost({ watchPosition: perpsPosition });
      act(() => focusManager.setFocused(false));
      await advanceAndFlush(intervalMs * maxAttempts);
      expect(mockRefetchOpen).toHaveBeenCalledTimes(1);

      act(() => focusManager.setFocused(true));
      await advanceAndFlush(intervalMs * maxAttempts);

      expect(mockRefetchOpen).toHaveBeenCalledTimes(maxAttempts);
    });

    it('keeps the next indexing pull on schedule across rapid focus changes', async () => {
      const { intervalMs } = DEFAULT_UNINDEXED_POSITION_REFRESH;
      renderCanPost({ watchPosition: perpsPosition });

      await advanceAndFlush(intervalMs / 2);
      act(() => {
        focusManager.setFocused(false);
        focusManager.setFocused(true);
        focusManager.setFocused(false);
        focusManager.setFocused(true);
      });
      await advanceAndFlush(intervalMs / 2 - 1);

      expect(mockRefetchOpen).toHaveBeenCalledTimes(1);
      await advanceAndFlush(1);
      expect(mockRefetchOpen).toHaveBeenCalledTimes(2);
    });

    it('keeps polling when a reload fails', async () => {
      mockRefetchOpen.mockRejectedValueOnce(new Error('offline'));
      renderCanPost({ watchPosition: perpsPosition });
      await advanceAndFlush(DEFAULT_UNINDEXED_POSITION_REFRESH.intervalMs);

      expect(mockRefetchOpen).toHaveBeenCalledTimes(2);
    });

    it('stops reloading once the position shows up in the index', async () => {
      const { rerender } = renderCanPost({ watchPosition: perpsPosition });
      await advanceAndFlush();
      expect(mockRefetchOpen).toHaveBeenCalledTimes(1);

      mockTraderPositionsState.openPositions = [indexedEthLong];
      rerender({});
      await advanceAndFlush(DEFAULT_UNINDEXED_POSITION_REFRESH.intervalMs * 3);

      expect(mockRefetchOpen).toHaveBeenCalledTimes(1);
    });

    it('reloads again after each interval', async () => {
      renderCanPost({ watchPosition: perpsPosition });

      await advanceAndFlush(DEFAULT_UNINDEXED_POSITION_REFRESH.intervalMs);

      expect(mockRefetchOpen).toHaveBeenCalledTimes(2);
    });

    it('stops reloading after the maximum attempts', async () => {
      const { intervalMs, maxAttempts } = DEFAULT_UNINDEXED_POSITION_REFRESH;
      renderCanPost({ watchPosition: perpsPosition });

      await advanceAndFlush(intervalMs * (maxAttempts + 5));

      expect(mockRefetchOpen).toHaveBeenCalledTimes(maxAttempts);
    });

    it('stops reloading when the hook unmounts', async () => {
      const { unmount } = renderCanPost({ watchPosition: perpsPosition });
      await advanceAndFlush();
      expect(mockRefetchOpen).toHaveBeenCalledTimes(1);

      unmount();
      await advanceAndFlush(DEFAULT_UNINDEXED_POSITION_REFRESH.intervalMs * 3);

      expect(mockRefetchOpen).toHaveBeenCalledTimes(1);
    });

    it('does not reload when no position is watched', async () => {
      renderCanPost();
      await advanceAndFlush();

      expect(mockRefetchOpen).not.toHaveBeenCalled();
    });

    it('does not reload while offline', async () => {
      netInfoMock.__setMockNetInfo({
        type: 'none',
        isInternetReachable: false,
      });

      renderCanPost({ watchPosition: perpsPosition });
      await advanceAndFlush(DEFAULT_UNINDEXED_POSITION_REFRESH.intervalMs * 3);

      expect(mockRefetchOpen).not.toHaveBeenCalled();
    });

    it('does not reload when the watched position is already indexed', async () => {
      mockTraderPositionsState.openPositions = [indexedEthLong];

      renderCanPost({ watchPosition: perpsPosition });
      await advanceAndFlush(DEFAULT_UNINDEXED_POSITION_REFRESH.intervalMs * 3);

      expect(mockRefetchOpen).not.toHaveBeenCalled();
    });

    it('does not reload when the watched position is not a Hyperliquid position', async () => {
      renderCanPost({
        watchPosition: { ...perpsPosition, providerId: 'lighter' },
      });
      await advanceAndFlush();

      expect(mockRefetchOpen).not.toHaveBeenCalled();
    });

    it('does not reload when the selected account is not the linked wallet', async () => {
      renderCanPost({
        watchPosition: perpsPosition,
        linkedAddress: OTHER_ADDRESS,
      });
      await advanceAndFlush();

      expect(mockRefetchOpen).not.toHaveBeenCalled();
    });
  });
});

describe('getUnindexedPositionRefresh', () => {
  it.each([
    ['offline', null, 'NONE', undefined],
    [
      'slow cellular',
      null,
      'SLOW_CELLULAR',
      SLOW_CELLULAR_UNINDEXED_POSITION_REFRESH,
    ],
    [
      'low-end device on slow cellular',
      'LOW',
      'SLOW_CELLULAR',
      LOW_END_SLOW_CELLULAR_UNINDEXED_POSITION_REFRESH,
    ],
    ['unknown network', null, null, DEFAULT_UNINDEXED_POSITION_REFRESH],
    [
      'unknown hardware on wifi',
      null,
      'WIFI',
      DEFAULT_UNINDEXED_POSITION_REFRESH,
    ],
  ] as const)(
    'returns the %s refresh budget',
    (_label, hardwareTier, networkTier, expected) => {
      expect(
        getUnindexedPositionRefresh({ hardwareTier, networkTier }),
      ).toEqual(expected);
    },
  );
});
