import { useEffect } from 'react';
import { renderHook, act } from '@testing-library/react-hooks';
import { useNetworkLatency } from '../../../../hooks/useNetworkLatency';
import { useNetworkTier } from '../../../../hooks/useNetworkTier';
import {
  SWEEPSTAKES_RETRY_IDLE_TIMEOUT_MS,
  isOptionalRewardsRetryAllowed,
  useMoneyAccountSweepstakesOptIn,
  useResumePendingMasSeriesOptIn,
} from './useMoneyAccountSweepstakesOptIn';
import { useMoneyAccountSweepstakesSeries } from './useMoneyAccountSweepstakesSeries';
import { useMoneyAccountSweepstakesBinding } from './useMoneyAccountSweepstakesBinding';
import {
  CampaignType,
  type CampaignDto,
} from '../../../../core/Engine/controllers/rewards-controller/types';

const mockCall = jest.fn();
const mockDispatch = jest.fn();
const mockEnsureBound = jest.fn(
  async (): Promise<'bound' | 'conflict' | 'unavailable'> => 'bound',
);
const mockIsFocused = jest.fn(() => true);
const mockUseFocusEffect = function useTestFocusEffect(
  effect: () => void | (() => void),
): void {
  const isFocused = mockIsFocused();
  useEffect(() => (isFocused ? effect() : undefined), [effect, isFocused]);
};

jest.mock('@react-navigation/native', () => ({
  useFocusEffect: (effect: () => void | (() => void)) =>
    mockUseFocusEffect(effect),
  useNavigation: () => ({
    isFocused: () => mockIsFocused(),
  }),
}));

jest.mock('../../../../hooks/useNetworkTier', () => ({
  useNetworkTier: jest.fn(() => null),
}));

jest.mock('../../../../hooks/useNetworkLatency', () => ({
  useNetworkLatency: jest.fn(() => 'UNKNOWN'),
}));

const mockUseNetworkTier = jest.mocked(useNetworkTier);
const mockUseNetworkLatency = jest.mocked(useNetworkLatency);

interface IdleCallbackHost {
  requestIdleCallback?: (
    callback: () => void,
    options?: { timeout?: number },
  ) => number;
  cancelIdleCallback?: (handle: number) => void;
}

const idleHost = globalThis as IdleCallbackHost;
const originalRequestIdleCallback = idleHost.requestIdleCallback;
const originalCancelIdleCallback = idleHost.cancelIdleCallback;

function installImmediateIdleCallback() {
  idleHost.requestIdleCallback = (callback) => {
    callback();
    return 1;
  };
  idleHost.cancelIdleCallback = jest.fn();
}

jest.mock('./useMoneyAccountSweepstakesSeries', () => ({
  useMoneyAccountSweepstakesSeries: jest.fn(),
}));

jest.mock('./useMoneyAccountSweepstakesBinding', () => ({
  useMoneyAccountSweepstakesBinding: jest.fn(),
}));

jest.mock('../../../../core/Engine', () => ({
  __esModule: true,
  default: {
    controllerMessenger: {
      call: (...args: unknown[]) => mockCall(...args),
    },
  },
}));

jest.mock('react-redux', () => ({
  useDispatch: () => mockDispatch,
  useSelector: (selector: (state: unknown) => unknown) => selector({}),
}));

let mockSubscriptionId: string | null = 'sub-1';

jest.mock('../../../../selectors/rewards', () => ({
  selectRewardsSubscriptionId: () => mockSubscriptionId,
}));

let mockProfileUsername: string | undefined;

jest.mock('../../../../selectors/profileController', () => ({
  selectProfileControllerProfile: () =>
    mockProfileUsername
      ? { profileId: 'profile-1', username: mockProfileUsername }
      : undefined,
}));

let mockStatuses: Record<
  string,
  { optedIn: boolean; participantCount: number }
> = {};

let mockPending = {
  needsRetry: false,
  subscriptionId: null as string | null,
};

jest.mock('../../../../reducers/rewards/selectors', () => ({
  selectCampaignParticipantStatuses: () => mockStatuses,
  selectPendingMasSeriesOptIn: () => mockPending,
}));

jest.mock('../../../../reducers/rewards', () => ({
  setCampaignParticipantStatus: (payload: unknown) => ({
    type: 'setCampaignParticipantStatus',
    payload,
  }),
  setPendingMasSeriesOptIn: (payload: unknown) => ({
    type: 'setPendingMasSeriesOptIn',
    payload,
  }),
  clearPendingMasSeriesOptIn: () => ({
    type: 'clearPendingMasSeriesOptIn',
  }),
}));

const mockUseSeries = jest.mocked(useMoneyAccountSweepstakesSeries);
const mockUseBinding = jest.mocked(useMoneyAccountSweepstakesBinding);

const FIXED_NOW = new Date('2025-08-15T12:00:00.000Z');

const completeWeek: CampaignDto = {
  id: 'week-complete',
  type: CampaignType.MONEY_ACCOUNT_SWEEPSTAKES,
  name: 'Money Account Sweepstakes',
  startDate: '2025-08-01T00:00:00.000Z',
  endDate: '2025-08-08T00:00:00.000Z',
  termsAndConditions: null,
  excludedRegions: [],
  details: null,
  featured: true,
  showUpcomingDate: false,
};
const activeWeek: CampaignDto = {
  ...completeWeek,
  id: 'week-active',
  startDate: '2025-08-08T00:00:00.000Z',
  endDate: '2025-08-22T00:00:00.000Z',
};
const upcomingWeek: CampaignDto = {
  ...completeWeek,
  id: 'week-upcoming',
  startDate: '2025-08-22T00:00:00.000Z',
  endDate: '2025-08-29T00:00:00.000Z',
};

function setupSeries(campaigns = [upcomingWeek, activeWeek, completeWeek]) {
  mockUseSeries.mockReturnValue({
    campaigns,
    first: campaigns[0] ?? null,
    last: campaigns[campaigns.length - 1] ?? null,
    activeCampaign: activeWeek,
    displayCampaign: activeWeek,
    seriesStatus: 'active',
  });
}

describe('useMoneyAccountSweepstakesOptIn', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(FIXED_NOW);
    jest.clearAllMocks();
    mockStatuses = {};
    mockPending = { needsRetry: false, subscriptionId: null };
    mockSubscriptionId = 'sub-1';
    mockProfileUsername = undefined;
    setupSeries();
    mockEnsureBound.mockResolvedValue('bound');
    mockUseBinding.mockReturnValue({
      ensureBound: mockEnsureBound,
      bindingConflict: false,
    });
    mockCall.mockResolvedValue({
      'week-active': { optedIn: true, participantCount: 1 },
      'week-upcoming': { optedIn: true, participantCount: 1 },
    });
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  async function runEnsureOptedIn(
    ensureOptedIn: () => Promise<{
      success: boolean;
      reason?: string;
      refusal?: { status: number; code?: string };
    }>,
  ) {
    let optInResult:
      | {
          success: boolean;
          reason?: string;
          refusal?: { status: number; code?: string };
        }
      | undefined;
    await act(async () => {
      optInResult = await ensureOptedIn();
      jest.runAllTimers();
    });
    return optInResult;
  }

  it('binds first, then batches active then upcoming weeks into one optInToCampaigns call', async () => {
    const { result } = renderHook(() => useMoneyAccountSweepstakesOptIn());

    const optInResult = await runEnsureOptedIn(result.current.ensureOptedIn);

    expect(optInResult).toEqual({ success: true });
    expect(mockEnsureBound).toHaveBeenCalledTimes(1);
    expect(mockCall).toHaveBeenCalledTimes(1);
    expect(mockCall).toHaveBeenCalledWith(
      'RewardsController:optInToCampaigns',
      ['week-active', 'week-upcoming'],
      'sub-1',
    );
    expect(mockDispatch).toHaveBeenCalledWith({
      type: 'clearPendingMasSeriesOptIn',
    });
  });

  it('forwards the profile username on the batch opt-in when the profile has one', async () => {
    mockProfileUsername = 'ada';
    const { result } = renderHook(() => useMoneyAccountSweepstakesOptIn());

    await runEnsureOptedIn(result.current.ensureOptedIn);

    expect(mockCall).toHaveBeenCalledWith(
      'RewardsController:optInToCampaigns',
      ['week-active', 'week-upcoming'],
      'sub-1',
      'ada',
    );
  });

  it('blocks opt-in and does not call optInToCampaigns on binding conflict', async () => {
    mockEnsureBound.mockResolvedValue('conflict');

    const { result } = renderHook(() => useMoneyAccountSweepstakesOptIn());

    const optInResult = await runEnsureOptedIn(result.current.ensureOptedIn);

    expect(optInResult).toEqual({
      success: false,
      reason: 'binding-conflict',
    });
    expect(mockCall).not.toHaveBeenCalled();
  });

  it('proceeds with opt-in when binding is unavailable', async () => {
    mockEnsureBound.mockResolvedValue('unavailable');

    const { result } = renderHook(() => useMoneyAccountSweepstakesOptIn());

    const optInResult = await runEnsureOptedIn(result.current.ensureOptedIn);

    expect(optInResult).toEqual({ success: true });
    expect(mockCall).toHaveBeenCalledTimes(1);
  });

  it('skips campaigns the user has already opted into', async () => {
    mockStatuses['sub-1:week-active'] = {
      optedIn: true,
      participantCount: 1,
    };
    mockCall.mockResolvedValue({
      'week-upcoming': { optedIn: true, participantCount: 1 },
    });

    const { result } = renderHook(() => useMoneyAccountSweepstakesOptIn());

    await runEnsureOptedIn(result.current.ensureOptedIn);

    expect(mockCall).toHaveBeenCalledWith(
      'RewardsController:optInToCampaigns',
      ['week-upcoming'],
      'sub-1',
    );
  });

  it('returns success and clears pending when every eligible week is already joined', async () => {
    mockStatuses['sub-1:week-active'] = {
      optedIn: true,
      participantCount: 1,
    };
    mockStatuses['sub-1:week-upcoming'] = {
      optedIn: true,
      participantCount: 1,
    };

    const { result } = renderHook(() => useMoneyAccountSweepstakesOptIn());

    const optInResult = await runEnsureOptedIn(result.current.ensureOptedIn);

    expect(optInResult).toEqual({ success: true });
    expect(mockEnsureBound).toHaveBeenCalledTimes(1);
    expect(mockCall).not.toHaveBeenCalled();
    expect(mockDispatch).toHaveBeenCalledWith({
      type: 'clearPendingMasSeriesOptIn',
    });
  });

  it('returns success and sets pending when active succeeds but upcoming fails', async () => {
    mockCall.mockResolvedValue({
      'week-active': { optedIn: true, participantCount: 1 },
      'week-upcoming': { optedIn: false, participantCount: 0 },
    });

    const { result } = renderHook(() => useMoneyAccountSweepstakesOptIn());

    const optInResult = await runEnsureOptedIn(result.current.ensureOptedIn);

    expect(optInResult).toEqual({ success: true });
    expect(mockDispatch).toHaveBeenCalledWith({
      type: 'setPendingMasSeriesOptIn',
      payload: { needsRetry: true, subscriptionId: 'sub-1' },
    });
  });

  it('returns success false and sets pending when active fails after the batch', async () => {
    mockCall.mockResolvedValue({
      'week-active': { optedIn: false, participantCount: 0 },
      'week-upcoming': { optedIn: true, participantCount: 1 },
    });

    const { result } = renderHook(() => useMoneyAccountSweepstakesOptIn());

    const optInResult = await runEnsureOptedIn(result.current.ensureOptedIn);

    expect(optInResult).toEqual({ success: false });
    expect(mockDispatch).toHaveBeenCalledWith({
      type: 'setPendingMasSeriesOptIn',
      payload: { needsRetry: true, subscriptionId: 'sub-1' },
    });
  });

  it('returns the refusal when the API refused the active campaign', async () => {
    mockCall.mockResolvedValue({
      'week-active': {
        optedIn: false,
        participantCount: 0,
        refusal: { status: 400, code: 'SOCIAL_PROFILE_ALREADY_JOINED' },
      },
      'week-upcoming': {
        optedIn: false,
        participantCount: 0,
        refusal: { status: 400, code: 'SOCIAL_PROFILE_ALREADY_JOINED' },
      },
    });

    const { result } = renderHook(() => useMoneyAccountSweepstakesOptIn());

    const optInResult = await runEnsureOptedIn(result.current.ensureOptedIn);

    expect(optInResult).toEqual({
      success: false,
      reason: 'refused',
      refusal: { status: 400, code: 'SOCIAL_PROFILE_ALREADY_JOINED' },
    });
    expect(mockDispatch).toHaveBeenCalledWith({
      type: 'setPendingMasSeriesOptIn',
      payload: { needsRetry: true, subscriptionId: 'sub-1' },
    });
  });

  it('keeps the refusal out of the stored participant status', async () => {
    mockCall.mockResolvedValue({
      'week-active': {
        optedIn: false,
        participantCount: 0,
        refusal: { status: 400, code: 'SOCIAL_PROFILE_ALREADY_JOINED' },
      },
      'week-upcoming': { optedIn: true, participantCount: 1 },
    });

    const { result } = renderHook(() => useMoneyAccountSweepstakesOptIn());

    await runEnsureOptedIn(result.current.ensureOptedIn);

    expect(mockDispatch).toHaveBeenCalledWith({
      type: 'setCampaignParticipantStatus',
      payload: {
        subscriptionId: 'sub-1',
        campaignId: 'week-active',
        status: { optedIn: false, participantCount: 0 },
      },
    });
  });

  it('does not report a refusal that only concerns an upcoming week', async () => {
    mockCall.mockResolvedValue({
      'week-active': { optedIn: true, participantCount: 1 },
      'week-upcoming': {
        optedIn: false,
        participantCount: 0,
        refusal: { status: 400, code: 'SOCIAL_PROFILE_ALREADY_JOINED' },
      },
    });

    const { result } = renderHook(() => useMoneyAccountSweepstakesOptIn());

    const optInResult = await runEnsureOptedIn(result.current.ensureOptedIn);

    expect(optInResult).toEqual({ success: true });
  });

  it('returns success false when the batch call throws and active is not yet opted in', async () => {
    mockCall.mockRejectedValueOnce(new Error('network'));

    const { result } = renderHook(() => useMoneyAccountSweepstakesOptIn());

    const optInResult = await runEnsureOptedIn(result.current.ensureOptedIn);

    expect(optInResult).toEqual({ success: false });
    expect(mockDispatch).toHaveBeenCalledWith({
      type: 'setPendingMasSeriesOptIn',
      payload: { needsRetry: true, subscriptionId: 'sub-1' },
    });
  });
});

describe('isOptionalRewardsRetryAllowed', () => {
  it('skips offline and slow-cellular transports', () => {
    expect(isOptionalRewardsRetryAllowed('NONE', 'UNKNOWN')).toBe(false);
    expect(isOptionalRewardsRetryAllowed('SLOW_CELLULAR', 'OK')).toBe(false);
  });

  it('skips slow measured latency on a fast transport', () => {
    expect(isOptionalRewardsRetryAllowed('WIFI', 'SLOW')).toBe(false);
    expect(isOptionalRewardsRetryAllowed('FAST_CELLULAR', 'SLOW')).toBe(false);
  });

  it('keeps the retry for an unknown transport and unknown latency', () => {
    expect(isOptionalRewardsRetryAllowed(null, 'UNKNOWN')).toBe(true);
    expect(isOptionalRewardsRetryAllowed('WIFI', 'UNKNOWN')).toBe(true);
    expect(isOptionalRewardsRetryAllowed(null, 'OK')).toBe(true);
  });
});

describe('useResumePendingMasSeriesOptIn', () => {
  beforeEach(() => {
    jest.useRealTimers();
    jest.clearAllMocks();
    mockStatuses = {};
    mockPending = { needsRetry: false, subscriptionId: null };
    mockSubscriptionId = 'sub-1';
    mockIsFocused.mockReturnValue(true);
    mockUseNetworkTier.mockReturnValue(null);
    mockUseNetworkLatency.mockReturnValue('UNKNOWN');
    installImmediateIdleCallback();
    setupSeries();
    mockEnsureBound.mockResolvedValue('bound');
    mockUseBinding.mockReturnValue({
      ensureBound: mockEnsureBound,
      bindingConflict: false,
    });
    mockCall.mockResolvedValue({
      'week-active': { optedIn: true, participantCount: 1 },
      'week-upcoming': { optedIn: true, participantCount: 1 },
    });
  });

  afterEach(() => {
    idleHost.requestIdleCallback = originalRequestIdleCallback;
    idleHost.cancelIdleCallback = originalCancelIdleCallback;
    jest.useRealTimers();
  });

  it('does not resume when needsRetry is false', () => {
    renderHook(() => useResumePendingMasSeriesOptIn());
    expect(mockEnsureBound).not.toHaveBeenCalled();
    expect(mockCall).not.toHaveBeenCalled();
  });

  it('resumes when needsRetry matches the current subscription', async () => {
    mockPending = { needsRetry: true, subscriptionId: 'sub-1' };

    await act(async () => {
      renderHook(() => useResumePendingMasSeriesOptIn());
    });

    // Resume invokes ensureOptedIn (binding asserted first).
    expect(mockEnsureBound).toHaveBeenCalledTimes(1);
  });

  it('does not resume when subscriptionId does not match', () => {
    mockPending = { needsRetry: true, subscriptionId: 'other-sub' };

    renderHook(() => useResumePendingMasSeriesOptIn());

    expect(mockEnsureBound).not.toHaveBeenCalled();
    expect(mockCall).not.toHaveBeenCalled();
  });

  it('does not resume when there is no subscription', () => {
    mockPending = { needsRetry: true, subscriptionId: 'sub-1' };
    mockSubscriptionId = null;

    renderHook(() => useResumePendingMasSeriesOptIn());

    expect(mockEnsureBound).not.toHaveBeenCalled();
    expect(mockCall).not.toHaveBeenCalled();
  });

  it('resumes when the idle callback runs', async () => {
    const idleCallback = jest.fn();
    idleHost.requestIdleCallback = (callback, options) => {
      idleCallback.mockImplementation(callback);
      expect(options).toEqual({ timeout: SWEEPSTAKES_RETRY_IDLE_TIMEOUT_MS });
      return 4;
    };
    mockPending = { needsRetry: true, subscriptionId: 'sub-1' };

    renderHook(() => useResumePendingMasSeriesOptIn());
    expect(mockEnsureBound).not.toHaveBeenCalled();

    await act(async () => {
      idleCallback();
    });

    expect(mockEnsureBound).toHaveBeenCalledTimes(1);
  });

  it('resumes when the bounded timeout elapses before the idle callback', () => {
    jest.useFakeTimers();
    idleHost.requestIdleCallback = () => 4;
    idleHost.cancelIdleCallback = jest.fn();
    mockPending = { needsRetry: true, subscriptionId: 'sub-1' };

    renderHook(() => useResumePendingMasSeriesOptIn());

    act(() => {
      jest.advanceTimersByTime(SWEEPSTAKES_RETRY_IDLE_TIMEOUT_MS - 1);
    });
    expect(mockEnsureBound).not.toHaveBeenCalled();

    act(() => {
      jest.advanceTimersByTime(1);
    });

    expect(mockEnsureBound).toHaveBeenCalledTimes(1);
  });

  it('does not resume after blur cancels the idle callback', () => {
    jest.useFakeTimers();
    const mockCancelIdleCallback = jest.fn();
    idleHost.requestIdleCallback = () => 9;
    idleHost.cancelIdleCallback = mockCancelIdleCallback;
    mockPending = { needsRetry: true, subscriptionId: 'sub-1' };

    const { rerender } = renderHook(() => useResumePendingMasSeriesOptIn());
    mockIsFocused.mockReturnValue(false);
    rerender();
    act(() => {
      jest.advanceTimersByTime(SWEEPSTAKES_RETRY_IDLE_TIMEOUT_MS);
    });

    expect(mockCancelIdleCallback).toHaveBeenCalledWith(9);
    expect(mockEnsureBound).not.toHaveBeenCalled();
  });

  it('does not resume when focus is gone before the idle callback', async () => {
    const idleCallback = jest.fn();
    idleHost.requestIdleCallback = (callback) => {
      idleCallback.mockImplementation(callback);
      return 3;
    };
    mockPending = { needsRetry: true, subscriptionId: 'sub-1' };

    renderHook(() => useResumePendingMasSeriesOptIn());
    mockIsFocused.mockReturnValue(false);

    await act(async () => {
      idleCallback();
    });

    expect(mockEnsureBound).not.toHaveBeenCalled();
  });

  it('does not resume when the pending flag clears before the idle callback', async () => {
    const idleCallback = jest.fn();
    idleHost.requestIdleCallback = (callback) => {
      idleCallback.mockImplementation(callback);
      return 3;
    };
    mockPending = { needsRetry: true, subscriptionId: 'sub-1' };

    const { rerender } = renderHook(() => useResumePendingMasSeriesOptIn());
    mockPending = { needsRetry: false, subscriptionId: null };
    rerender();

    await act(async () => {
      idleCallback();
    });

    expect(mockEnsureBound).not.toHaveBeenCalled();
  });

  it('retries a failure once per focus despite Redux and connection changes', async () => {
    jest.useFakeTimers();
    jest.setSystemTime(FIXED_NOW);
    idleHost.requestIdleCallback = () => 4;
    mockPending = { needsRetry: true, subscriptionId: 'sub-1' };
    mockCall.mockRejectedValue(new Error('Retry remains pending'));
    const { rerender } = renderHook(() => useResumePendingMasSeriesOptIn());
    const runIdleFallback = async () => {
      await act(async () => {
        jest.advanceTimersByTime(SWEEPSTAKES_RETRY_IDLE_TIMEOUT_MS);
      });
    };

    await runIdleFallback();
    expect(mockCall).toHaveBeenCalledTimes(1);

    // Failed or partial opt-in can dispatch an equivalent pending state.
    mockPending = { ...mockPending };
    rerender();
    await runIdleFallback();
    expect(mockCall).toHaveBeenCalledTimes(1);

    mockUseNetworkTier.mockReturnValue('WIFI');
    mockUseNetworkLatency.mockReturnValue('OK');
    rerender();
    await runIdleFallback();
    expect(mockCall).toHaveBeenCalledTimes(1);

    mockUseNetworkTier.mockReturnValue('NONE');
    rerender();
    mockUseNetworkTier.mockReturnValue('WIFI');
    rerender();
    await runIdleFallback();
    expect(mockCall).toHaveBeenCalledTimes(1);

    mockPending = { ...mockPending, needsRetry: false };
    rerender();
    mockPending = { ...mockPending, needsRetry: true };
    rerender();
    await runIdleFallback();
    expect(mockCall).toHaveBeenCalledTimes(1);

    mockIsFocused.mockReturnValue(false);
    rerender();
    mockIsFocused.mockReturnValue(true);
    rerender();
    await runIdleFallback();

    expect(mockCall).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['NONE', 'UNKNOWN'],
    ['SLOW_CELLULAR', 'OK'],
    ['WIFI', 'SLOW'],
  ] as const)(
    'cancels the queued retry on %s with %s latency and retries after recovery',
    async (networkTier, latency) => {
      const mockRequestIdleCallback = jest.fn((_callback: () => void) => 3);
      idleHost.requestIdleCallback = mockRequestIdleCallback;
      mockPending = { needsRetry: true, subscriptionId: 'sub-1' };
      const { rerender } = renderHook(() => useResumePendingMasSeriesOptIn());

      mockUseNetworkTier.mockReturnValue(networkTier);
      mockUseNetworkLatency.mockReturnValue(latency);
      rerender();
      await act(async () => {
        mockRequestIdleCallback.mock.calls[0][0]();
      });

      expect(mockRequestIdleCallback).toHaveBeenCalledTimes(1);
      expect(idleHost.cancelIdleCallback).toHaveBeenCalledTimes(1);
      expect(mockEnsureBound).not.toHaveBeenCalled();

      mockUseNetworkTier.mockReturnValue('WIFI');
      mockUseNetworkLatency.mockReturnValue('OK');
      rerender();
      expect(mockRequestIdleCallback).toHaveBeenCalledTimes(2);
      await act(async () => {
        mockRequestIdleCallback.mock.calls[0][0]();
      });
      expect(mockEnsureBound).not.toHaveBeenCalled();

      await act(async () => {
        mockRequestIdleCallback.mock.calls[1][0]();
      });
      expect(mockEnsureBound).toHaveBeenCalledTimes(1);
    },
  );

  it('resumes when a visit that starts offline regains connectivity', async () => {
    mockUseNetworkTier.mockReturnValue('NONE');
    mockPending = { needsRetry: true, subscriptionId: 'sub-1' };

    const { rerender } = renderHook(() => useResumePendingMasSeriesOptIn());

    expect(mockEnsureBound).not.toHaveBeenCalled();

    await act(async () => {
      mockUseNetworkTier.mockReturnValue('WIFI');
      rerender();
    });

    expect(mockEnsureBound).toHaveBeenCalledTimes(1);
  });

  it('does not resume on slow cellular', () => {
    mockUseNetworkTier.mockReturnValue('SLOW_CELLULAR');
    mockPending = { needsRetry: true, subscriptionId: 'sub-1' };

    renderHook(() => useResumePendingMasSeriesOptIn());

    expect(mockEnsureBound).not.toHaveBeenCalled();
  });

  it('does not resume when measured latency is slow', () => {
    mockUseNetworkTier.mockReturnValue('WIFI');
    mockUseNetworkLatency.mockReturnValue('SLOW');
    mockPending = { needsRetry: true, subscriptionId: 'sub-1' };

    renderHook(() => useResumePendingMasSeriesOptIn());

    expect(mockEnsureBound).not.toHaveBeenCalled();
  });

  it('resumes when the transport and latency are still unknown', async () => {
    mockUseNetworkTier.mockReturnValue(null);
    mockUseNetworkLatency.mockReturnValue('UNKNOWN');
    mockPending = { needsRetry: true, subscriptionId: 'sub-1' };

    await act(async () => {
      renderHook(() => useResumePendingMasSeriesOptIn());
    });

    expect(mockEnsureBound).toHaveBeenCalledTimes(1);
  });
});
