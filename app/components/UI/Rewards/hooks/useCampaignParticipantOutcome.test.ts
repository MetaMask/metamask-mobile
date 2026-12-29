import { renderHook, waitFor, act } from '@testing-library/react-native';
import { useSelector } from 'react-redux';
import Engine from '../../../../core/Engine';
import { selectRewardsSubscriptionId } from '../../../../selectors/rewards';
import { selectCampaignParticipantOptedIn } from '../../../../reducers/rewards/selectors';
import { SCREEN_TRANSITION_FALLBACK_MS } from '../../../hooks/useScreenTransitionComplete';
import { useCampaignParticipantOutcome } from './useCampaignParticipantOutcome';
import type { BaseCampaignParticipantOutcomeDto } from '../../../../core/Engine/controllers/rewards-controller/types';

jest.mock('react-redux', () => ({
  useSelector: jest.fn(),
}));

jest.mock('../../../../core/Engine', () => ({
  controllerMessenger: { call: jest.fn() },
}));

jest.mock('../../../../selectors/rewards', () => ({
  selectRewardsSubscriptionId: jest.fn(),
}));

jest.mock('../../../../reducers/rewards/selectors', () => ({
  selectCampaignParticipantOptedIn: jest.fn(),
}));

const mockIsFocused = jest.fn(() => true);
let mockSettleTransitionOnSchedule = true;
const mockTransitionListeners = new Set<
  (event: { data?: { closing?: boolean } }) => void
>();

jest.mock('@react-navigation/native', () => {
  const React = jest.requireActual('react');
  return {
    useNavigation: () => ({
      isFocused: () => mockIsFocused(),
      addListener: (
        event: string,
        listener: (event: { data?: { closing?: boolean } }) => void,
      ) => {
        if (event === 'transitionEnd') {
          mockTransitionListeners.add(listener);
          if (mockSettleTransitionOnSchedule) {
            listener({ data: { closing: false } });
          }
        }
        return () => {
          mockTransitionListeners.delete(listener);
        };
      },
    }),
    useFocusEffect: (effect: () => void | (() => void)) => {
      React.useEffect(() => {
        const cleanup = effect();
        return typeof cleanup === 'function' ? cleanup : undefined;
      }, [effect]);
    },
  };
});

const mockCall = Engine.controllerMessenger.call as jest.MockedFunction<
  typeof Engine.controllerMessenger.call
>;
const mockUseSelector = useSelector as jest.MockedFunction<typeof useSelector>;
const mockSelectCampaignParticipantOptedIn =
  selectCampaignParticipantOptedIn as jest.MockedFunction<
    typeof selectCampaignParticipantOptedIn
  >;

const CAMPAIGN_ID = 'campaign-123';
const SUBSCRIPTION_ID = 'sub-456';
const MESSENGER_ACTION = 'RewardsController:getOndoCampaignParticipantOutcome';
const CONFIG = { messengerAction: MESSENGER_ACTION };

const MOCK_OUTCOME: BaseCampaignParticipantOutcomeDto = {
  subscriptionId: SUBSCRIPTION_ID,
  outcomeStatus: 'pending',
  winnerVerificationCode: 'WINNER-XYZ',
};

function setupSelectors({
  subscriptionId = SUBSCRIPTION_ID,
  isOptedIn = true,
}: {
  subscriptionId?: string | null;
  isOptedIn?: boolean;
} = {}) {
  const participantOptedInSelector = jest.fn().mockReturnValue(isOptedIn);
  mockSelectCampaignParticipantOptedIn.mockReturnValue(
    participantOptedInSelector,
  );
  mockUseSelector.mockImplementation((selector) => {
    if (selector === selectRewardsSubscriptionId) return subscriptionId;
    if (selector === participantOptedInSelector) return isOptedIn;
    return undefined;
  });
}

describe('useCampaignParticipantOutcome', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockSettleTransitionOnSchedule = true;
    mockTransitionListeners.clear();
    mockIsFocused.mockReturnValue(true);
  });

  it('fetches and returns outcome when subscriptionId, campaignId, and isOptedIn are truthy', async () => {
    setupSelectors();
    mockCall.mockResolvedValue(MOCK_OUTCOME);

    const { result } = renderHook(() =>
      useCampaignParticipantOutcome(CAMPAIGN_ID, CONFIG),
    );

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
      expect(result.current.outcome).toEqual(MOCK_OUTCOME);
    });

    expect(mockCall).toHaveBeenCalledWith(
      MESSENGER_ACTION,
      CAMPAIGN_ID,
      SUBSCRIPTION_ID,
    );
    expect(result.current.hasError).toBe(false);
  });

  it('returns null outcome when campaignId is undefined', async () => {
    setupSelectors();
    const { result } = renderHook(() =>
      useCampaignParticipantOutcome(undefined, CONFIG),
    );
    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });
    expect(result.current.outcome).toBeNull();
    expect(result.current.hasError).toBe(false);
    expect(mockCall).not.toHaveBeenCalled();
  });

  it('returns null outcome when subscriptionId is missing', async () => {
    setupSelectors({ subscriptionId: null });
    const { result } = renderHook(() =>
      useCampaignParticipantOutcome(CAMPAIGN_ID, CONFIG),
    );
    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });
    expect(result.current.outcome).toBeNull();
    expect(result.current.hasError).toBe(false);
    expect(mockCall).not.toHaveBeenCalled();
  });

  it('returns null outcome when user is not opted in', async () => {
    setupSelectors({ isOptedIn: false });
    const { result } = renderHook(() =>
      useCampaignParticipantOutcome(CAMPAIGN_ID, CONFIG),
    );
    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });
    expect(result.current.outcome).toBeNull();
    expect(result.current.hasError).toBe(false);
    expect(mockCall).not.toHaveBeenCalled();
  });

  it('sets hasError and clears outcome when the fetch throws', async () => {
    setupSelectors();
    mockCall.mockRejectedValue(new Error('fetch failed'));

    const { result } = renderHook(() =>
      useCampaignParticipantOutcome(CAMPAIGN_ID, CONFIG),
    );

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
      expect(result.current.hasError).toBe(true);
    });

    expect(result.current.outcome).toBeNull();
  });

  it('resets state when campaignId changes to undefined', async () => {
    setupSelectors();
    mockCall.mockResolvedValue(MOCK_OUTCOME);

    const { result, rerender } = renderHook(
      ({ id }: { id: string | undefined }) =>
        useCampaignParticipantOutcome(id, CONFIG),
      { initialProps: { id: CAMPAIGN_ID } as { id: string | undefined } },
    );

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
      expect(result.current.outcome).toEqual(MOCK_OUTCOME);
    });

    rerender({ id: undefined });

    await waitFor(() => {
      expect(result.current.outcome).toBeNull();
      expect(result.current.isLoading).toBe(false);
      expect(result.current.hasError).toBe(false);
    });
  });

  it('fetches after the opening transition ends', async () => {
    mockSettleTransitionOnSchedule = false;
    setupSelectors();
    mockCall.mockResolvedValue(MOCK_OUTCOME);

    const { result } = renderHook(() =>
      useCampaignParticipantOutcome(CAMPAIGN_ID, CONFIG),
    );

    expect(mockCall).not.toHaveBeenCalled();

    act(() => {
      mockTransitionListeners.forEach((listener) => {
        listener({ data: { closing: false } });
      });
    });

    await waitFor(() => {
      expect(result.current.outcome).toEqual(MOCK_OUTCOME);
    });
  });

  it('fetches after the fallback while the screen stays focused', async () => {
    jest.useFakeTimers();
    mockSettleTransitionOnSchedule = false;
    setupSelectors();
    mockCall.mockResolvedValue(MOCK_OUTCOME);

    const { result } = renderHook(() =>
      useCampaignParticipantOutcome(CAMPAIGN_ID, CONFIG),
    );

    await act(async () => {
      jest.advanceTimersByTime(SCREEN_TRANSITION_FALLBACK_MS);
    });

    expect(result.current.outcome).toEqual(MOCK_OUTCOME);
    jest.useRealTimers();
  });

  it('does not fetch when the screen blurs before the transition ends', () => {
    jest.useFakeTimers();
    mockSettleTransitionOnSchedule = false;
    setupSelectors();
    mockCall.mockResolvedValue(MOCK_OUTCOME);

    const { unmount } = renderHook(() =>
      useCampaignParticipantOutcome(CAMPAIGN_ID, CONFIG),
    );

    unmount();
    act(() => {
      mockTransitionListeners.forEach((listener) => {
        listener({ data: { closing: false } });
      });
      jest.advanceTimersByTime(SCREEN_TRANSITION_FALLBACK_MS);
    });

    expect(mockCall).not.toHaveBeenCalled();
    jest.useRealTimers();
  });

  it('drops an in-flight outcome when the screen blurs before it resolves', async () => {
    setupSelectors();
    let resolveFirst: (value: BaseCampaignParticipantOutcomeDto) => void = () =>
      undefined;
    mockCall.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveFirst = resolve;
        }),
    );

    const { unmount } = renderHook(() =>
      useCampaignParticipantOutcome(CAMPAIGN_ID, CONFIG),
    );

    await waitFor(() => {
      expect(mockCall).toHaveBeenCalledTimes(1);
    });

    unmount();

    await act(async () => {
      resolveFirst({
        ...MOCK_OUTCOME,
        winnerVerificationCode: 'LATE',
      });
    });

    expect(mockCall).toHaveBeenCalledTimes(1);
  });

  it('ignores a resolved fetch from the previous campaign id', async () => {
    setupSelectors();
    let resolveFirst:
      | ((value: BaseCampaignParticipantOutcomeDto) => void)
      | undefined;
    mockCall.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveFirst = resolve;
        }),
    );

    const { result, rerender } = renderHook(
      ({ id }: { id: string }) => useCampaignParticipantOutcome(id, CONFIG),
      { initialProps: { id: CAMPAIGN_ID } },
    );

    await waitFor(() => {
      expect(mockCall).toHaveBeenCalledTimes(1);
    });

    const lateOutcome = {
      ...MOCK_OUTCOME,
      winnerVerificationCode: 'LATE',
    };
    const nextOutcome = {
      ...MOCK_OUTCOME,
      winnerVerificationCode: 'NEXT',
    };
    mockCall.mockResolvedValue(nextOutcome);
    rerender({ id: 'campaign-next' });

    await act(async () => {
      resolveFirst?.(lateOutcome);
    });

    await waitFor(() => {
      expect(result.current.outcome).toEqual(nextOutcome);
    });
    expect(result.current.outcome).not.toEqual(lateOutcome);
  });
});
