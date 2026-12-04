import { renderHook, act } from '@testing-library/react-hooks';
import { useDispatch, useSelector } from 'react-redux';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { toast, ToastSeverity } from '@metamask/design-system-react-native';
import { playNotification, NotificationMoment } from '../../../../util/haptics';
import { useCampaignOutcomeToast } from './useCampaignOutcomeToast';
import { SCREEN_TRANSITION_FALLBACK_MS } from '../../../hooks/useScreenTransitionComplete';
import { navigateToRewardsRoute } from '../utils';
import { dismissCampaignOutcomeToast } from '../../../../reducers/rewards';
import {
  selectCampaigns,
  selectDismissedCampaignOutcomeToasts,
} from '../../../../reducers/rewards/selectors';
import { selectRewardsSubscriptionId } from '../../../../selectors/rewards';
import {
  CampaignType,
  type BaseCampaignParticipantOutcomeDto,
} from '../../../../core/Engine/controllers/rewards-controller/types';

jest.mock('react', () => ({
  ...jest.requireActual('react'),
  useCallback: jest.fn((fn) => fn),
  useMemo: jest.fn((fn) => fn()),
}));

jest.mock('react-redux', () => ({
  useDispatch: jest.fn(),
  useSelector: jest.fn(),
}));

jest.mock('@react-navigation/native', () => ({
  useFocusEffect: jest.fn(),
  useNavigation: jest.fn(),
}));

jest.mock('../../../../util/haptics', () => ({
  playNotification: jest.fn(),
  NotificationMoment: {
    Success: 'Success',
    Warning: 'Warning',
    Error: 'Error',
  },
}));

jest.mock('../../../../../locales/i18n', () => ({
  strings: jest.fn((key: string, params?: Record<string, string>) => {
    if (params?.campaignName) return `${key}:${params.campaignName}`;
    return key;
  }),
}));

jest.mock('../../../../util/theme', () => {
  const actual = jest.requireActual('../../../../util/theme');
  return {
    ...actual,
    useAppThemeFromContext: () => actual.mockTheme,
  };
});

jest.mock('../../../../reducers/rewards', () => ({
  dismissCampaignOutcomeToast: jest.fn(),
}));

jest.mock('../../../../reducers/rewards/selectors', () => ({
  selectCampaigns: jest.fn(),
  selectDismissedCampaignOutcomeToasts: jest.fn(),
}));

jest.mock('../../../../selectors/rewards', () => ({
  selectRewardsSubscriptionId: jest.fn(),
}));

jest.mock('../components/Campaigns/CampaignTile.utils', () => ({
  getCampaignStatus: jest.fn(() => 'complete'),
}));

jest.mock('../utils', () => ({
  navigateToRewardsRoute: jest.fn(),
}));

const mockDispatch = jest.fn();
const mockNavigate = jest.fn();
const mockToast = jest.mocked(toast);
const mockIsFocused = jest.fn(() => true);
let settleTransitionOnSchedule = true;
const transitionListeners = new Set<
  (event: { data?: { closing?: boolean } }) => void
>();

const mockNavigation = {
  navigate: mockNavigate,
  isFocused: () => mockIsFocused(),
  addListener: (
    event: string,
    listener: (event: { data?: { closing?: boolean } }) => void,
  ) => {
    if (event === 'transitionEnd') {
      transitionListeners.add(listener);
      if (settleTransitionOnSchedule) {
        listener({ data: { closing: false } });
      }
    }
    return () => {
      transitionListeners.delete(listener);
    };
  },
};

function emitTransition(event: { data?: { closing?: boolean } }) {
  transitionListeners.forEach((listener) => listener(event));
}

const mockUseDispatch = useDispatch as jest.MockedFunction<typeof useDispatch>;
const mockUseSelector = useSelector as jest.MockedFunction<typeof useSelector>;
const mockUseFocusEffect = useFocusEffect as jest.MockedFunction<
  typeof useFocusEffect
>;
const mockUseNavigation = useNavigation as jest.MockedFunction<
  typeof useNavigation
>;
const mockDismissCampaignOutcomeToast =
  dismissCampaignOutcomeToast as jest.MockedFunction<
    typeof dismissCampaignOutcomeToast
  >;
const mockNavigateToRewardsRoute =
  navigateToRewardsRoute as jest.MockedFunction<typeof navigateToRewardsRoute>;

const SUBSCRIPTION_ID = 'sub-123';
const CAMPAIGN_ID = 'campaign-456';
const CAMPAIGN_NAME = 'Test Campaign';

const mockUseOutcome = jest.fn();

const makeCompletedCampaign = (id = CAMPAIGN_ID, endDate = '2025-01-01') => ({
  id,
  name: CAMPAIGN_NAME,
  type: CampaignType.ONDO_HOLDING,
  endDate,
  startDate: '2024-01-01',
});

const WINNER_NAV = {
  route: 'WinnerRoute',
  params: { campaignId: CAMPAIGN_ID },
};
const NON_WINNER_NAV = {
  route: 'NonWinnerRoute',
  params: { campaignId: CAMPAIGN_ID },
};

const mockConfig = {
  campaignType: CampaignType.ONDO_HOLDING,
  useOutcome: mockUseOutcome,
  getWinnerNavigation: jest.fn(() => WINNER_NAV),
  getNonWinnerNavigation: jest.fn(() => NON_WINNER_NAV),
};

function setupDefaults({
  campaigns = [makeCompletedCampaign()],
  dismissed = {},
  subscriptionId = SUBSCRIPTION_ID,
  outcome = null,
}: {
  campaigns?: ReturnType<typeof makeCompletedCampaign>[] | undefined;
  dismissed?: Record<string, boolean>;
  subscriptionId?: string | null;
  outcome?: BaseCampaignParticipantOutcomeDto | null;
} = {}) {
  mockUseSelector.mockImplementation((selector) => {
    if (selector === selectCampaigns) return campaigns ?? [];
    if (selector === selectDismissedCampaignOutcomeToasts) return dismissed;
    if (selector === selectRewardsSubscriptionId) return subscriptionId;
    return undefined;
  });
  mockUseOutcome.mockReturnValue({
    outcome,
    isLoading: false,
    hasError: false,
  });
}

describe('useCampaignOutcomeToast', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    settleTransitionOnSchedule = true;
    transitionListeners.clear();
    mockIsFocused.mockReturnValue(true);
    mockUseDispatch.mockReturnValue(mockDispatch);
    mockUseNavigation.mockReturnValue(mockNavigation as never);
    mockUseFocusEffect.mockImplementation((cb) => {
      cb();
    });
    mockDismissCampaignOutcomeToast.mockReturnValue({
      type: 'rewards/dismissCampaignOutcomeToast',
    } as never);
    mockConfig.getWinnerNavigation.mockReturnValue(WINNER_NAV);
    mockConfig.getNonWinnerNavigation.mockReturnValue(NON_WINNER_NAV);
  });

  describe('does not show toast when', () => {
    it('outcome is null', () => {
      setupDefaults({ outcome: null });
      renderHook(() => useCampaignOutcomeToast(mockConfig));
      expect(mockToast).not.toHaveBeenCalled();
    });

    it('no campaigns match the campaignType', () => {
      setupDefaults({ campaigns: [] });
      renderHook(() => useCampaignOutcomeToast(mockConfig));
      expect(mockToast).not.toHaveBeenCalled();
    });

    it('campaigns are missing from persisted state', () => {
      setupDefaults({ campaigns: undefined });
      expect(() =>
        renderHook(() => useCampaignOutcomeToast(mockConfig)),
      ).not.toThrow();
      expect(mockToast).not.toHaveBeenCalled();
    });

    it('subscriptionId is missing', () => {
      setupDefaults({
        subscriptionId: null,
        outcome: {
          subscriptionId: '',
          outcomeStatus: 'pending',
          winnerVerificationCode: 'CODE',
        },
      });
      renderHook(() => useCampaignOutcomeToast(mockConfig));
      expect(mockToast).not.toHaveBeenCalled();
    });

    it('winner toast was already dismissed', () => {
      const key = `${CAMPAIGN_ID}:${SUBSCRIPTION_ID}:winner`;
      setupDefaults({
        outcome: {
          subscriptionId: SUBSCRIPTION_ID,
          outcomeStatus: 'pending',
          winnerVerificationCode: 'CODE',
        },
        dismissed: { [key]: true },
      });
      renderHook(() => useCampaignOutcomeToast(mockConfig));
      expect(mockToast).not.toHaveBeenCalled();
    });

    it('non_winner toast was already dismissed', () => {
      const key = `${CAMPAIGN_ID}:${SUBSCRIPTION_ID}:non_winner`;
      setupDefaults({
        outcome: {
          subscriptionId: SUBSCRIPTION_ID,
          outcomeStatus: 'finalized',
          winnerVerificationCode: null,
        },
        dismissed: { [key]: true },
      });
      renderHook(() => useCampaignOutcomeToast(mockConfig));
      expect(mockToast).not.toHaveBeenCalled();
    });

    it('outcome is finalized with a verification code (neither variant)', () => {
      setupDefaults({
        outcome: {
          subscriptionId: SUBSCRIPTION_ID,
          outcomeStatus: 'finalized',
          winnerVerificationCode: 'CODE',
        },
      });
      renderHook(() => useCampaignOutcomeToast(mockConfig));
      expect(mockToast).not.toHaveBeenCalled();
    });
  });

  describe('winner toast', () => {
    const winnerOutcome: BaseCampaignParticipantOutcomeDto = {
      subscriptionId: SUBSCRIPTION_ID,
      outcomeStatus: 'pending',
      winnerVerificationCode: 'WINNER-XYZ',
    };

    it('shows a persistent toast with trophy startAccessory', () => {
      setupDefaults({ outcome: winnerOutcome });
      renderHook(() => useCampaignOutcomeToast(mockConfig));
      expect(mockToast).toHaveBeenCalledWith(
        expect.objectContaining({
          hasNoTimeout: true,
          startAccessory: expect.anything(),
        }),
      );
    });

    it('uses consolidated winner locale keys', () => {
      setupDefaults({ outcome: winnerOutcome });
      renderHook(() => useCampaignOutcomeToast(mockConfig));
      expect(mockToast).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'rewards.campaign_outcome_toast.winner.title',
          description: `rewards.campaign_outcome_toast.winner.description:${CAMPAIGN_NAME}`,
          actionButtonLabel: 'rewards.campaign_outcome_toast.winner.cta',
        }),
      );
    });

    it('passes an onClose handler', () => {
      setupDefaults({ outcome: winnerOutcome });
      renderHook(() => useCampaignOutcomeToast(mockConfig));
      expect(mockToast).toHaveBeenCalledWith(
        expect.objectContaining({
          onClose: expect.any(Function),
        }),
      );
    });

    it('fires success haptic via playNotification', () => {
      setupDefaults({ outcome: winnerOutcome });
      renderHook(() => useCampaignOutcomeToast(mockConfig));
      expect(playNotification).toHaveBeenCalledWith(NotificationMoment.Success);
    });
  });

  describe('non-winner toast', () => {
    const nonWinnerOutcome: BaseCampaignParticipantOutcomeDto = {
      subscriptionId: SUBSCRIPTION_ID,
      outcomeStatus: 'finalized',
      winnerVerificationCode: null,
    };

    it('shows a Success severity toast', () => {
      setupDefaults({ outcome: nonWinnerOutcome });
      renderHook(() => useCampaignOutcomeToast(mockConfig));
      expect(mockToast).toHaveBeenCalledWith(
        expect.objectContaining({
          severity: ToastSeverity.Success,
          hasNoTimeout: true,
        }),
      );
    });

    it('uses consolidated non_winner locale keys', () => {
      setupDefaults({ outcome: nonWinnerOutcome });
      renderHook(() => useCampaignOutcomeToast(mockConfig));
      expect(mockToast).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'rewards.campaign_outcome_toast.non_winner.title',
          description: `rewards.campaign_outcome_toast.non_winner.description:${CAMPAIGN_NAME}`,
          actionButtonLabel: 'rewards.campaign_outcome_toast.non_winner.cta',
        }),
      );
    });

    it('fires warning haptic via playNotification', () => {
      setupDefaults({ outcome: nonWinnerOutcome });
      renderHook(() => useCampaignOutcomeToast(mockConfig));
      expect(playNotification).toHaveBeenCalledWith(NotificationMoment.Warning);
    });
  });

  describe('handleDismiss', () => {
    it('dispatches dismissCampaignOutcomeToast with variant winner and closes toast', () => {
      setupDefaults({
        outcome: {
          subscriptionId: SUBSCRIPTION_ID,
          outcomeStatus: 'pending',
          winnerVerificationCode: 'CODE',
        },
      });
      renderHook(() => useCampaignOutcomeToast(mockConfig));

      const { onClose } = mockToast.mock.calls[0][0];
      onClose?.();

      expect(mockDismissCampaignOutcomeToast).toHaveBeenCalledWith({
        campaignId: CAMPAIGN_ID,
        subscriptionId: SUBSCRIPTION_ID,
        variant: 'winner',
      });
      expect(mockToast.dismiss).toHaveBeenCalled();
    });

    it('dispatches dismissCampaignOutcomeToast with variant non_winner', () => {
      setupDefaults({
        outcome: {
          subscriptionId: SUBSCRIPTION_ID,
          outcomeStatus: 'finalized',
          winnerVerificationCode: null,
        },
      });
      renderHook(() => useCampaignOutcomeToast(mockConfig));

      const { onClose } = mockToast.mock.calls[0][0];
      onClose?.();

      expect(mockDismissCampaignOutcomeToast).toHaveBeenCalledWith({
        campaignId: CAMPAIGN_ID,
        subscriptionId: SUBSCRIPTION_ID,
        variant: 'non_winner',
      });
    });
  });

  describe('handleCta', () => {
    it('navigates to winner route and dismisses for winner variant', () => {
      setupDefaults({
        outcome: {
          subscriptionId: SUBSCRIPTION_ID,
          outcomeStatus: 'pending',
          winnerVerificationCode: 'CODE',
        },
      });
      renderHook(() => useCampaignOutcomeToast(mockConfig));

      const { actionButtonOnPress } = mockToast.mock.calls[0][0];
      actionButtonOnPress?.({} as never);

      expect(mockNavigateToRewardsRoute).toHaveBeenCalledWith(
        expect.objectContaining({ navigate: mockNavigate }),
        WINNER_NAV.route,
        WINNER_NAV.params,
      );
      expect(mockDismissCampaignOutcomeToast).toHaveBeenCalledWith(
        expect.objectContaining({ variant: 'winner' }),
      );
    });

    it('navigates to non-winner route and dismisses for non_winner variant', () => {
      setupDefaults({
        outcome: {
          subscriptionId: SUBSCRIPTION_ID,
          outcomeStatus: 'finalized',
          winnerVerificationCode: null,
        },
      });
      renderHook(() => useCampaignOutcomeToast(mockConfig));

      const { actionButtonOnPress } = mockToast.mock.calls[0][0];
      actionButtonOnPress?.({} as never);

      expect(mockNavigateToRewardsRoute).toHaveBeenCalledWith(
        expect.objectContaining({ navigate: mockNavigate }),
        NON_WINNER_NAV.route,
        NON_WINNER_NAV.params,
      );
      expect(mockDismissCampaignOutcomeToast).toHaveBeenCalledWith(
        expect.objectContaining({ variant: 'non_winner' }),
      );
    });
  });

  describe('cleanup on blur', () => {
    it('calls closeToast in cleanup when screen blurs', () => {
      let cleanupFn: (() => void) | undefined;
      mockUseFocusEffect.mockImplementation((cb) => {
        const cleanup = cb();
        if (typeof cleanup === 'function') cleanupFn = cleanup;
      });

      setupDefaults({
        outcome: {
          subscriptionId: SUBSCRIPTION_ID,
          outcomeStatus: 'pending',
          winnerVerificationCode: 'CODE',
        },
      });
      renderHook(() => useCampaignOutcomeToast(mockConfig));

      expect(cleanupFn).toBeDefined();
      cleanupFn?.();
      expect(mockToast.dismiss).toHaveBeenCalled();
    });

    it('keeps the toast pending until the opening transition ends', () => {
      settleTransitionOnSchedule = false;
      setupDefaults({
        outcome: {
          subscriptionId: SUBSCRIPTION_ID,
          outcomeStatus: 'pending',
          winnerVerificationCode: 'CODE',
        },
      });

      renderHook(() => useCampaignOutcomeToast(mockConfig));
      expect(mockToast).not.toHaveBeenCalled();

      act(() => {
        emitTransition({ data: { closing: false } });
      });

      expect(mockToast).toHaveBeenCalledTimes(1);
    });

    it('shows the toast once when transition end fires twice on the same focus', () => {
      settleTransitionOnSchedule = false;
      setupDefaults({
        outcome: {
          subscriptionId: SUBSCRIPTION_ID,
          outcomeStatus: 'pending',
          winnerVerificationCode: 'CODE',
        },
      });

      renderHook(() => useCampaignOutcomeToast(mockConfig));

      act(() => {
        emitTransition({ data: { closing: false } });
        emitTransition({ data: { closing: false } });
      });

      expect(mockToast).toHaveBeenCalledTimes(1);
    });

    it('shows the toast after the fallback while the screen stays focused', () => {
      jest.useFakeTimers();
      settleTransitionOnSchedule = false;
      setupDefaults({
        outcome: {
          subscriptionId: SUBSCRIPTION_ID,
          outcomeStatus: 'pending',
          winnerVerificationCode: 'CODE',
        },
      });

      renderHook(() => useCampaignOutcomeToast(mockConfig));

      act(() => {
        jest.advanceTimersByTime(SCREEN_TRANSITION_FALLBACK_MS);
      });

      expect(mockToast).toHaveBeenCalledTimes(1);
      jest.useRealTimers();
    });

    it('does not show the toast when blur cancels the wait', () => {
      jest.useFakeTimers();
      settleTransitionOnSchedule = false;
      let cleanupFn: (() => void) | undefined;
      mockUseFocusEffect.mockImplementation((cb) => {
        const cleanup = cb();
        if (typeof cleanup === 'function') cleanupFn = cleanup;
      });
      setupDefaults({
        outcome: {
          subscriptionId: SUBSCRIPTION_ID,
          outcomeStatus: 'pending',
          winnerVerificationCode: 'CODE',
        },
      });

      renderHook(() => useCampaignOutcomeToast(mockConfig));
      cleanupFn?.();
      act(() => {
        emitTransition({ data: { closing: false } });
        jest.advanceTimersByTime(SCREEN_TRANSITION_FALLBACK_MS);
      });

      expect(mockToast).not.toHaveBeenCalled();
      jest.useRealTimers();
    });

    it('shows the toast again after a later focus settles', () => {
      settleTransitionOnSchedule = false;
      let focusEffect: (() => void | (() => void)) | undefined;
      let cleanup: (() => void) | undefined;
      mockUseFocusEffect.mockImplementation((cb) => {
        focusEffect = cb;
        const nextCleanup = cb();
        cleanup = typeof nextCleanup === 'function' ? nextCleanup : undefined;
      });
      setupDefaults({
        outcome: {
          subscriptionId: SUBSCRIPTION_ID,
          outcomeStatus: 'pending',
          winnerVerificationCode: 'CODE',
        },
      });

      renderHook(() => useCampaignOutcomeToast(mockConfig));
      act(() => {
        emitTransition({ data: { closing: false } });
      });
      expect(mockToast).toHaveBeenCalledTimes(1);

      cleanup?.();
      const nextCleanup = focusEffect?.();
      cleanup = typeof nextCleanup === 'function' ? nextCleanup : undefined;
      act(() => {
        emitTransition({ data: { closing: false } });
      });

      expect(mockToast).toHaveBeenCalledTimes(2);
    });

    it('does not return cleanup when variant is null', () => {
      let cleanupFn: (() => void) | undefined;
      mockUseFocusEffect.mockImplementation((cb) => {
        const result = cb();
        if (typeof result === 'function') cleanupFn = result;
      });

      setupDefaults({ outcome: null });
      renderHook(() => useCampaignOutcomeToast(mockConfig));

      expect(cleanupFn).toBeUndefined();
    });
  });
});
