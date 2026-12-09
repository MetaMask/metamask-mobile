import { renderHook, act, waitFor } from '@testing-library/react-native';
import { toast, ToastSeverity } from '@metamask/design-system-react-native';
import { CardActions } from '../util/metrics';
import { useImmersveKycOutcome } from './useImmersveKycOutcome';

const mockLogout = jest.fn();
const mockRemoveQueries = jest.fn();
const mockDispatch = jest.fn();
const mockTrackEvent = jest.fn();
const mockToast = jest.mocked(toast);

jest.mock('@metamask/design-system-react-native', () => {
  const actual = jest.requireActual('@metamask/design-system-react-native');
  return {
    ...actual,
    toast: Object.assign(jest.fn(), { dismiss: jest.fn() }),
  };
});

jest.mock('@tanstack/react-query', () => ({
  useQueryClient: () => ({ removeQueries: mockRemoveQueries }),
}));

jest.mock('react-redux', () => ({
  useDispatch: () => mockDispatch,
  useSelector: () => 'immersve',
}));

jest.mock('../../../../core/Engine', () => ({
  context: {
    CardController: {
      logout: () => mockLogout(),
    },
  },
}));

jest.mock('../../../../core/redux/slices/card', () => ({
  resetOnboardingState: () => ({ type: 'card/resetOnboardingState' }),
  setPendingMoneyAccountCardLink: (payload: unknown) => ({
    type: 'card/setPendingMoneyAccountCardLink',
    payload,
  }),
}));

jest.mock('../../../../../locales/i18n', () => ({
  strings: (key: string) => key,
}));

jest.mock('../../../../util/Logger', () => ({
  error: jest.fn(),
}));

jest.mock('../../../hooks/useAnalytics/useAnalytics', () => ({
  useAnalytics: () => ({
    trackEvent: mockTrackEvent,
    createEventBuilder: () => ({
      addProperties: (properties: Record<string, unknown>) => ({
        build: () => properties,
      }),
    }),
  }),
}));

const rejected = {
  type: 'rejected' as const,
  reasons: ['INELIGIBLE'],
};

const renderOutcome = () => renderHook(() => useImmersveKycOutcome());

describe('useImmersveKycOutcome', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockLogout.mockResolvedValue(undefined);
  });

  it('tracks without signing out when the caller owns the sign-out', async () => {
    const { result } = renderOutcome();

    await act(async () => {
      await result.current.notifyKycRejected(
        { type: 'rejected', reasons: ['PROFILE_LIMIT_REACHED'] },
        { source: 'processing', toast: false, signOut: false },
      );
    });

    expect(mockTrackEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        action: CardActions.KYC_REJECTED,
        can_retry: false,
        reason_codes: 'PROFILE_LIMIT_REACHED',
        source: 'processing',
        provider: 'immersve',
      }),
    );
    expect(mockToast).not.toHaveBeenCalled();
    expect(mockLogout).not.toHaveBeenCalled();

    await act(async () => {
      await result.current.signOutOfRejectedKyc();
    });

    expect(mockLogout).toHaveBeenCalledTimes(1);
  });

  it('signs out and toasts a final rejection', async () => {
    const { result } = renderOutcome();

    await act(async () => {
      await result.current.notifyKycRejected(rejected, { source: 'reconcile' });
    });

    expect(mockToast).toHaveBeenCalledWith(
      expect.objectContaining({
        severity: ToastSeverity.Danger,
        title: 'card.card_onboarding.kyc_failed.ineligible_title',
        description: 'card.card_onboarding.kyc_failed.ineligible_description',
      }),
    );
    expect(mockLogout).toHaveBeenCalledTimes(1);
    expect(mockRemoveQueries).toHaveBeenCalledWith({ queryKey: ['card'] });
    expect(mockDispatch).toHaveBeenCalledWith({
      type: 'card/resetOnboardingState',
    });
    expect(mockDispatch).toHaveBeenCalledWith({
      type: 'card/setPendingMoneyAccountCardLink',
      payload: null,
    });
  });

  it('signs out without a toast when the failed screen is already showing the reason', async () => {
    const { result } = renderOutcome();

    await act(async () => {
      await result.current.notifyKycRejected(rejected, {
        source: 'kyc_failed',
        toast: false,
      });
    });

    expect(mockToast).not.toHaveBeenCalled();
    expect(mockLogout).toHaveBeenCalledTimes(1);
  });

  it('toasts a permanent rejection only once while logout is still running', async () => {
    let finishLogout: () => void = () => undefined;
    mockLogout.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          finishLogout = resolve;
        }),
    );
    const { result } = renderOutcome();

    let first: Promise<void> = Promise.resolve();
    let second: Promise<void> = Promise.resolve();
    act(() => {
      first = result.current.notifyKycRejected(rejected, {
        source: 'processing',
      });
      second = result.current.notifyKycRejected(rejected, {
        source: 'reconcile',
      });
    });

    expect(mockToast).toHaveBeenCalledTimes(1);
    expect(mockLogout).toHaveBeenCalledTimes(1);

    await act(async () => {
      finishLogout();
      await Promise.all([first, second]);
    });
  });

  it('toasts that identity review is still in progress', () => {
    const { result } = renderOutcome();

    act(() => {
      result.current.notifyKycInReview();
    });

    expect(mockToast).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'money.metamask_card.setup.reviewing_title',
        description: 'money.metamask_card.setup.reviewing_description',
        startAccessory: expect.anything(),
      }),
    );
    expect(mockLogout).not.toHaveBeenCalled();
  });

  it('still clears the session when logout fails', async () => {
    mockLogout.mockRejectedValue(new Error('offline'));
    const { result } = renderOutcome();

    await act(async () => {
      await result.current.notifyKycRejected(rejected, { source: 'reconcile' });
    });

    await waitFor(() => {
      expect(mockDispatch).toHaveBeenCalledWith({
        type: 'card/resetOnboardingState',
      });
    });
  });
});
