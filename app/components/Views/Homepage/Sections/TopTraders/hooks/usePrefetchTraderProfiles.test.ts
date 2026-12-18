import { useFocusEffect } from '@react-navigation/native';
import { act, renderHook } from '@testing-library/react-native';
import { useSelector } from 'react-redux';
import { useNetworkLatency } from '../../../../../../hooks/useNetworkLatency';
import { useNetworkTier } from '../../../../../../hooks/useNetworkTier';
import ReactQueryService from '../../../../../../core/ReactQueryService';
import { selectSocialLeaderboardEnabled } from '../../../../../../selectors/featureFlagController/socialLeaderboard';
import { selectIsUnlocked } from '../../../../../../selectors/keyringController';
import { getHardwareTier } from '../../../../../../util/deviceCapability';
import type {
  HardwareTier,
  LatencyBucket,
  NetworkTier,
} from '../../../../../../util/deviceCapability/types';
import { prefetchPaginatedTraderPositions } from '../../../../../../util/social/traderPositionsPagination';
import { prefetchTraderProfileData } from '../../../../../../util/social/traderProfileQueries';
import { usePrefetchTraderProfiles } from './usePrefetchTraderProfiles';

jest.mock('react-redux', () => ({
  useSelector: jest.fn(),
}));

jest.mock('@react-navigation/native', () => ({
  useFocusEffect: jest.fn(),
}));

jest.mock('../../../../../../hooks/useNetworkTier', () => ({
  useNetworkTier: jest.fn(() => null),
}));

jest.mock('../../../../../../hooks/useNetworkLatency', () => ({
  useNetworkLatency: jest.fn(() => 'UNKNOWN'),
}));

jest.mock('../../../../../../util/deviceCapability', () => ({
  getHardwareTier: jest.fn(() => null),
}));

jest.mock('../../../../../../core/ReactQueryService', () => ({
  __esModule: true,
  default: {
    queryClient: {},
  },
}));

jest.mock('../../../../../../util/social/traderProfileQueries', () => ({
  prefetchTraderProfileData: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('../../../../../../util/social/traderPositionsPagination', () => ({
  prefetchPaginatedTraderPositions: jest.fn().mockResolvedValue(undefined),
}));

const mockPrefetchPaginatedTraderPositions = jest.mocked(
  prefetchPaginatedTraderPositions,
);
const mockUseSelector = jest.mocked(useSelector);
const mockUseFocusEffect = jest.mocked(useFocusEffect);
const mockPrefetchTraderProfileData = jest.mocked(prefetchTraderProfileData);
const mockUseNetworkTier = jest.mocked(useNetworkTier);
const mockUseNetworkLatency = jest.mocked(useNetworkLatency);
const mockGetHardwareTier = jest.mocked(getHardwareTier);

interface IdleTask {
  id: number;
  task: () => void;
  timeout: number | undefined;
}

interface IdleHost {
  requestIdleCallback?: (
    callback: () => void,
    options?: { timeout?: number },
  ) => number;
  cancelIdleCallback?: (handle: number) => void;
}

const idleHost = globalThis as unknown as IdleHost;
const originalRequestIdleCallback = idleHost.requestIdleCallback;
const originalCancelIdleCallback = idleHost.cancelIdleCallback;

let networkTier: NetworkTier | null = null;
let latency: LatencyBucket = 'UNKNOWN';
let hardwareTier: HardwareTier | null = null;
let idleTasks: IdleTask[] = [];
let nextIdleId = 0;
let runIdleImmediately = true;
const cancelIdleCallbackMock = jest.fn();

let focusCleanup: (() => void) | undefined;
let lastFocusCallback: (() => (() => void) | void) | undefined;

const installIdleCallback = () => {
  idleHost.requestIdleCallback = (task, options) => {
    const id = nextIdleId + 1;
    nextIdleId = id;
    const entry = { id, task, timeout: options?.timeout };
    if (runIdleImmediately) {
      task();
    } else {
      idleTasks.push(entry);
    }
    return id;
  };
  idleHost.cancelIdleCallback = (id: number) => {
    cancelIdleCallbackMock(id);
    idleTasks = idleTasks.filter((entry) => entry.id !== id);
  };
};

describe('usePrefetchTraderProfiles', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers();
    lastFocusCallback = undefined;
    focusCleanup = undefined;
    networkTier = null;
    latency = 'UNKNOWN';
    hardwareTier = null;
    idleTasks = [];
    nextIdleId = 0;
    runIdleImmediately = true;
    installIdleCallback();

    mockUseSelector.mockImplementation((selector) => {
      if (selector === selectIsUnlocked) {
        return true;
      }
      return undefined;
    });
    mockUseNetworkTier.mockImplementation(() => networkTier);
    mockUseNetworkLatency.mockImplementation(() => latency);
    mockGetHardwareTier.mockReturnValue(hardwareTier);

    mockUseFocusEffect.mockImplementation((callback) => {
      if (lastFocusCallback === callback) {
        return;
      }

      focusCleanup?.();
      lastFocusCallback = callback;
      const cleanup = callback();
      focusCleanup = typeof cleanup === 'function' ? cleanup : undefined;
    });
  });

  afterEach(() => {
    focusCleanup?.();
    focusCleanup = undefined;
    jest.useRealTimers();
    idleHost.requestIdleCallback = originalRequestIdleCallback;
    idleHost.cancelIdleCallback = originalCancelIdleCallback;
  });

  const renderPrefetch = (
    ids: string[] = ['trader-1'],
    options: { enabled?: boolean; isSectionVisible?: boolean } = {},
  ) =>
    renderHook(() =>
      usePrefetchTraderProfiles(ids, {
        enabled: options.enabled ?? true,
        isSectionVisible: options.isSectionVisible ?? true,
      }),
    );

  it('prefetches visible traders on idle while focused', () => {
    renderPrefetch();

    expect(mockPrefetchTraderProfileData).toHaveBeenCalledWith(
      ReactQueryService.queryClient,
      'trader-1',
    );
    expect(mockPrefetchPaginatedTraderPositions).not.toHaveBeenCalled();
    const idleCallback = idleHost.requestIdleCallback;
    expect(idleCallback).toEqual(expect.any(Function));
  });

  it('asks for an idle callback with a timeout between 1 and 2 seconds', () => {
    const requestIdleCallbackMock = jest.fn<
      number,
      [callback: () => void, options?: { timeout?: number }]
    >();
    idleHost.requestIdleCallback = requestIdleCallbackMock;

    renderPrefetch();

    expect(requestIdleCallbackMock).toHaveBeenCalledWith(expect.any(Function), {
      timeout: expect.any(Number),
    });
    const timeout = requestIdleCallbackMock.mock.calls[0]?.[1]?.timeout;
    expect(timeout).toBeGreaterThanOrEqual(1_000);
    expect(timeout).toBeLessThanOrEqual(2_000);
  });

  it('prefetches on the next macrotask when requestIdleCallback is unavailable', () => {
    delete idleHost.requestIdleCallback;
    delete idleHost.cancelIdleCallback;

    renderPrefetch();

    expect(mockPrefetchTraderProfileData).not.toHaveBeenCalled();

    act(() => {
      jest.runOnlyPendingTimers();
    });

    expect(mockPrefetchTraderProfileData).toHaveBeenCalledWith(
      ReactQueryService.queryClient,
      'trader-1',
    );
  });

  it('warms the profile and paginated positions when SocialV1 is enabled', () => {
    mockUseSelector.mockImplementation((selector) =>
      selector === selectIsUnlocked ||
      selector === selectSocialLeaderboardEnabled
        ? true
        : undefined,
    );

    renderPrefetch();

    expect(mockPrefetchTraderProfileData).toHaveBeenCalledWith(
      ReactQueryService.queryClient,
      'trader-1',
      { includePositions: false },
    );
    expect(mockPrefetchPaginatedTraderPositions).toHaveBeenCalledWith(
      ReactQueryService.queryClient,
      'trader-1',
    );
  });

  it('prefetches on a 30s interval while focused', () => {
    renderPrefetch();
    mockPrefetchTraderProfileData.mockClear();

    act(() => {
      jest.advanceTimersByTime(30_000);
    });

    expect(mockPrefetchTraderProfileData).toHaveBeenCalledWith(
      ReactQueryService.queryClient,
      'trader-1',
    );
  });

  it('does not prefetch when the section is not visible', () => {
    renderPrefetch(['trader-1'], { isSectionVisible: false });

    expect(mockPrefetchTraderProfileData).not.toHaveBeenCalled();
  });

  it('does not prefetch when disabled', () => {
    renderPrefetch(['trader-1'], { enabled: false });

    expect(mockPrefetchTraderProfileData).not.toHaveBeenCalled();
  });

  it('does not prefetch when the wallet is locked', () => {
    mockUseSelector.mockImplementation((selector) => {
      if (selector === selectIsUnlocked) {
        return false;
      }
      return undefined;
    });

    renderPrefetch();

    expect(mockPrefetchTraderProfileData).not.toHaveBeenCalled();
  });

  it('prefetches only newly visible traders after a debounce', () => {
    const { rerender } = renderHook(
      ({ visibleIds }) =>
        usePrefetchTraderProfiles(visibleIds, {
          enabled: true,
          isSectionVisible: true,
        }),
      { initialProps: { visibleIds: ['trader-1'] } },
    );

    mockPrefetchTraderProfileData.mockClear();

    rerender({ visibleIds: ['trader-1', 'trader-2'] });

    act(() => {
      jest.advanceTimersByTime(299);
    });
    expect(mockPrefetchTraderProfileData).not.toHaveBeenCalled();

    act(() => {
      jest.advanceTimersByTime(1);
    });

    expect(mockPrefetchTraderProfileData).toHaveBeenCalledTimes(1);
    expect(mockPrefetchTraderProfileData).toHaveBeenCalledWith(
      ReactQueryService.queryClient,
      'trader-2',
    );
  });

  it('stops prefetching after blur cleanup', () => {
    renderPrefetch();
    mockPrefetchTraderProfileData.mockClear();

    act(() => {
      focusCleanup?.();
    });

    act(() => {
      jest.advanceTimersByTime(30_000);
    });

    expect(mockPrefetchTraderProfileData).not.toHaveBeenCalled();
  });

  it('cancels a pending debounced prefetch when shouldPrefetch becomes false', () => {
    const { rerender } = renderHook(
      ({ isSectionVisible }) =>
        usePrefetchTraderProfiles(['trader-1', 'trader-2'], {
          enabled: true,
          isSectionVisible,
        }),
      { initialProps: { isSectionVisible: true } },
    );

    mockPrefetchTraderProfileData.mockClear();

    rerender({ isSectionVisible: false });

    act(() => {
      jest.advanceTimersByTime(300);
    });

    expect(mockPrefetchTraderProfileData).not.toHaveBeenCalled();
  });

  it('cancels the idle callback and skips prefetch after blur', () => {
    runIdleImmediately = false;

    renderPrefetch();
    const pendingTask = idleTasks[0]?.task;

    act(() => {
      focusCleanup?.();
    });
    pendingTask?.();

    expect(cancelIdleCallbackMock).toHaveBeenCalled();
    expect(mockPrefetchTraderProfileData).not.toHaveBeenCalled();
  });

  it('skips an idle prefetch that starts after the section is hidden', () => {
    runIdleImmediately = false;
    const { rerender } = renderHook(
      ({ isSectionVisible }) =>
        usePrefetchTraderProfiles(['trader-1'], {
          enabled: true,
          isSectionVisible,
        }),
      { initialProps: { isSectionVisible: true } },
    );
    const pendingTask = idleTasks[0]?.task;

    rerender({ isSectionVisible: false });
    pendingTask?.();

    expect(mockPrefetchTraderProfileData).not.toHaveBeenCalled();
  });

  it('prefetches when hardware and network are unknown', () => {
    hardwareTier = null;
    networkTier = null;
    latency = 'UNKNOWN';
    mockGetHardwareTier.mockReturnValue(null);

    renderPrefetch();

    expect(mockPrefetchTraderProfileData).toHaveBeenCalledWith(
      ReactQueryService.queryClient,
      'trader-1',
    );
  });

  it('prefetches on a low-end device when the network is unknown', () => {
    hardwareTier = 'LOW';
    networkTier = null;
    latency = 'UNKNOWN';
    mockGetHardwareTier.mockReturnValue('LOW');

    renderPrefetch();

    expect(mockPrefetchTraderProfileData).toHaveBeenCalledWith(
      ReactQueryService.queryClient,
      'trader-1',
    );
  });

  it('prefetches when hardware is unknown on wifi', () => {
    hardwareTier = null;
    networkTier = 'WIFI';
    latency = 'OK';
    mockGetHardwareTier.mockReturnValue(null);

    renderPrefetch();

    expect(mockPrefetchTraderProfileData).toHaveBeenCalledWith(
      ReactQueryService.queryClient,
      'trader-1',
    );
  });

  it.each(['WIFI', 'FAST_CELLULAR'] as const)(
    'uses the first visible traders as a baseline on a low-end device with %s',
    (tier) => {
      networkTier = tier;
      latency = 'OK';
      mockGetHardwareTier.mockReturnValue('LOW');
      const { rerender } = renderHook(
        ({ visibleIds }) =>
          usePrefetchTraderProfiles(visibleIds, {
            enabled: true,
            isSectionVisible: true,
          }),
        { initialProps: { visibleIds: [] as string[] } },
      );

      rerender({ visibleIds: ['trader-1'] });
      act(() => {
        jest.advanceTimersByTime(300);
      });

      expect(mockPrefetchTraderProfileData).not.toHaveBeenCalled();
    },
  );

  it.each(['WIFI', 'FAST_CELLULAR'] as const)(
    'prefetches only a newly visible trader on a low-end device with %s',
    (tier) => {
      networkTier = tier;
      latency = 'OK';
      mockGetHardwareTier.mockReturnValue('LOW');
      const { rerender } = renderHook(
        ({ visibleIds }) =>
          usePrefetchTraderProfiles(visibleIds, {
            enabled: true,
            isSectionVisible: true,
          }),
        { initialProps: { visibleIds: ['trader-1'] } },
      );

      rerender({ visibleIds: ['trader-1', 'trader-2'] });
      act(() => {
        jest.advanceTimersByTime(300);
      });

      expect(mockPrefetchTraderProfileData).toHaveBeenCalledTimes(1);
      expect(mockPrefetchTraderProfileData).toHaveBeenLastCalledWith(
        ReactQueryService.queryClient,
        'trader-2',
      );
    },
  );

  it.each(['WIFI', 'FAST_CELLULAR'] as const)(
    'prefetches every visible trader on the interval for a low-end device with %s',
    (tier) => {
      networkTier = tier;
      latency = 'OK';
      mockGetHardwareTier.mockReturnValue('LOW');
      renderHook(() =>
        usePrefetchTraderProfiles(['trader-1', 'trader-2'], {
          enabled: true,
          isSectionVisible: true,
        }),
      );

      act(() => {
        jest.advanceTimersByTime(30_000);
      });

      expect(mockPrefetchTraderProfileData).toHaveBeenCalledTimes(2);
      expect(mockPrefetchTraderProfileData).toHaveBeenCalledWith(
        ReactQueryService.queryClient,
        'trader-1',
      );
      expect(mockPrefetchTraderProfileData).toHaveBeenCalledWith(
        ReactQueryService.queryClient,
        'trader-2',
      );
    },
  );

  it('does not prefetch when the network is offline', () => {
    networkTier = 'NONE';
    hardwareTier = 'HIGH';
    mockGetHardwareTier.mockReturnValue('HIGH');

    renderPrefetch();

    expect(mockPrefetchTraderProfileData).not.toHaveBeenCalled();
  });

  it.each(['LOW', 'HIGH', null] as const)(
    'skips optional prefetch on slow cellular with hardware tier %s',
    (tier) => {
      networkTier = 'SLOW_CELLULAR';
      latency = 'OK';
      mockGetHardwareTier.mockReturnValue(tier);

      renderPrefetch();
      act(() => {
        jest.advanceTimersByTime(30_000);
      });

      expect(mockPrefetchTraderProfileData).not.toHaveBeenCalled();
    },
  );

  it('waits for the visibility debounce on slow cellular with mid-tier hardware', () => {
    networkTier = 'SLOW_CELLULAR';
    latency = 'OK';
    mockGetHardwareTier.mockReturnValue('MID');

    renderPrefetch(['trader-1', 'trader-2']);
    act(() => {
      jest.advanceTimersByTime(299);
    });

    expect(mockPrefetchTraderProfileData).not.toHaveBeenCalled();
  });

  it('prefetches one profile after the debounce on slow cellular with mid-tier hardware', () => {
    networkTier = 'SLOW_CELLULAR';
    latency = 'OK';
    mockGetHardwareTier.mockReturnValue('MID');

    renderPrefetch(['trader-1', 'trader-2']);
    act(() => {
      jest.advanceTimersByTime(300);
    });

    expect(mockPrefetchTraderProfileData).toHaveBeenCalledTimes(1);
    expect(mockPrefetchTraderProfileData).toHaveBeenCalledWith(
      ReactQueryService.queryClient,
      'trader-1',
    );
  });

  it('prefetches the visible traders again when Home regains focus on slow cellular', () => {
    networkTier = 'SLOW_CELLULAR';
    latency = 'OK';
    mockGetHardwareTier.mockReturnValue('MID');

    renderPrefetch(['trader-1']);
    act(() => {
      jest.advanceTimersByTime(300);
    });
    mockPrefetchTraderProfileData.mockClear();

    act(() => {
      focusCleanup?.();
      lastFocusCallback?.();
    });
    act(() => {
      jest.advanceTimersByTime(300);
    });

    expect(mockPrefetchTraderProfileData).toHaveBeenCalledWith(
      ReactQueryService.queryClient,
      'trader-1',
    );
  });

  it('does not prefetch when measured latency is slow', () => {
    networkTier = 'WIFI';
    latency = 'SLOW';
    hardwareTier = 'HIGH';
    mockGetHardwareTier.mockReturnValue('HIGH');

    renderPrefetch();

    expect(mockPrefetchTraderProfileData).not.toHaveBeenCalled();
  });

  it('drops a scheduled prefetch when the network becomes offline before idle', () => {
    runIdleImmediately = false;
    networkTier = 'FAST_CELLULAR';
    const { rerender } = renderHook(
      ({ visibleIds }) =>
        usePrefetchTraderProfiles(visibleIds, {
          enabled: true,
          isSectionVisible: true,
        }),
      { initialProps: { visibleIds: ['trader-1'] } },
    );
    const pendingTask = idleTasks[0]?.task;

    networkTier = 'NONE';
    rerender({ visibleIds: ['trader-1'] });
    pendingTask?.();

    expect(mockPrefetchTraderProfileData).not.toHaveBeenCalled();
  });
});
