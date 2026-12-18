import { renderHook, waitFor } from '@testing-library/react-native';
import { CancelledError } from '@tanstack/react-query';
import { toast, ToastSeverity } from '@metamask/design-system-react-native';
import { SocialApiError } from '#app/core/Social/testUtils';
import { useFollowWithNotificationSetup } from './useFollowWithNotificationSetup';
import { useOpenTradingSignalsSetup } from './useOpenTradingSignalsSetup';

const mockEnsureSocialTermsAccepted = jest.fn<
  boolean,
  [unknown, (() => void)?]
>(() => true);
const mockEnsureSocialProfileOnboarding = jest.fn(() => true);
const mockTermsGateOptions = jest.fn();
const mockProfileGateOptions = jest.fn();
jest.mock('@metamask/design-system-react-native', () => ({
  ...jest.requireActual('@metamask/design-system-react-native'),
  toast: jest.fn(),
}));
jest.mock('../terms/useSocialTermsGate', () => ({
  useSocialTermsGate: (
    options: unknown,
  ): { ensureSocialTermsAccepted: typeof mockEnsureSocialTermsAccepted } => {
    mockTermsGateOptions(options);
    return { ensureSocialTermsAccepted: mockEnsureSocialTermsAccepted };
  },
}));
jest.mock('./useRequireSocialProfileOnboarding', () => ({
  useRequireSocialProfileOnboarding: (
    options: unknown,
  ): {
    ensureSocialProfileOnboarding: typeof mockEnsureSocialProfileOnboarding;
  } => {
    mockProfileGateOptions(options);
    return { ensureSocialProfileOnboarding: mockEnsureSocialProfileOnboarding };
  },
}));
jest.mock('react-redux', () => ({
  ...jest.requireActual('react-redux'),
  useSelector: () => undefined,
}));
jest.mock('./useOpenTradingSignalsSetup');

const mockUseOpenTradingSignalsSetup =
  useOpenTradingSignalsSetup as jest.MockedFunction<
    typeof useOpenTradingSignalsSetup
  >;

/** @param intercepts - What `openSetupIfNeeded` returns (true = setup opened). */
const setGate = (intercepts: boolean) => {
  const openSetupIfNeeded = jest.fn(() => intercepts);
  mockUseOpenTradingSignalsSetup.mockReturnValue({ openSetupIfNeeded });
  return openSetupIfNeeded;
};

describe('useFollowWithNotificationSetup', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockEnsureSocialTermsAccepted.mockReturnValue(true);
    mockEnsureSocialProfileOnboarding.mockReturnValue(true);
  });

  it('passes runNavigation to both gates', () => {
    setGate(false);
    const runNavigation = jest.fn();

    renderHook(() =>
      useFollowWithNotificationSetup({
        requireSocialTerms: true,
        requireSocialProfile: true,
        runNavigation,
      }),
    );

    expect(mockTermsGateOptions).toHaveBeenLastCalledWith({ runNavigation });
    expect(mockProfileGateOptions).toHaveBeenLastCalledWith({ runNavigation });
  });

  it('skips the follow and setup when the Social terms are not accepted', async () => {
    mockEnsureSocialTermsAccepted.mockReturnValue(false);
    const openSetupIfNeeded = setGate(true);
    const performFollow = jest.fn();

    const { result } = renderHook(() =>
      useFollowWithNotificationSetup({ requireSocialTerms: true }),
    );
    await result.current.followWithSetup(false, performFollow);

    expect(performFollow).not.toHaveBeenCalled();
    expect(openSetupIfNeeded).not.toHaveBeenCalled();
  });

  it('follows once the Social terms are accepted', async () => {
    mockEnsureSocialTermsAccepted.mockReturnValueOnce(false);
    const openSetupIfNeeded = setGate(true);
    const performFollow = jest.fn();
    const { result } = renderHook(() =>
      useFollowWithNotificationSetup({ requireSocialTerms: true }),
    );
    await result.current.followWithSetup(false, performFollow);

    mockEnsureSocialTermsAccepted.mock.calls[0][1]?.();

    await waitFor(() => expect(openSetupIfNeeded).toHaveBeenCalledTimes(1));
    expect(performFollow).toHaveBeenCalledTimes(1);
  });

  it('skips the follow and setup when there is no linked social wallet', async () => {
    mockEnsureSocialProfileOnboarding.mockReturnValue(false);
    const openSetupIfNeeded = setGate(true);
    const performFollow = jest.fn();

    const { result } = renderHook(() =>
      useFollowWithNotificationSetup({ requireSocialProfile: true }),
    );
    await result.current.followWithSetup(false, performFollow);

    expect(performFollow).not.toHaveBeenCalled();
    expect(openSetupIfNeeded).not.toHaveBeenCalled();
  });

  it('follows once the profile is created after onboarding intercepted the tap', async () => {
    mockEnsureSocialProfileOnboarding.mockReturnValueOnce(false);
    const openSetupIfNeeded = setGate(true);
    const performFollow = jest.fn();
    const { result } = renderHook(() =>
      useFollowWithNotificationSetup({ requireSocialProfile: true }),
    );
    await result.current.followWithSetup(false, performFollow);
    expect(performFollow).not.toHaveBeenCalled();

    const resume = (
      mockEnsureSocialProfileOnboarding.mock.calls as unknown as [
        unknown,
        () => void,
      ][]
    )[0][1];
    resume();

    await waitFor(() => expect(openSetupIfNeeded).toHaveBeenCalledTimes(1));
    expect(performFollow).toHaveBeenCalledTimes(1);
  });

  it('replays an intercepted unfollow once without opening notification setup', async () => {
    mockEnsureSocialProfileOnboarding.mockReturnValueOnce(false);
    const openSetupIfNeeded = setGate(true);
    const performFollow = jest.fn();
    const { result } = renderHook(() =>
      useFollowWithNotificationSetup({ requireSocialProfile: true }),
    );
    await result.current.followWithSetup(true, performFollow);

    const resume = (
      mockEnsureSocialProfileOnboarding.mock.calls as unknown as [
        unknown,
        () => void,
      ][]
    )[0][1];
    resume();

    await waitFor(() => expect(performFollow).toHaveBeenCalledTimes(1));
    expect(openSetupIfNeeded).not.toHaveBeenCalled();
  });

  it('skips an unfollow when there is no linked social wallet', async () => {
    mockEnsureSocialProfileOnboarding.mockReturnValue(false);
    const openSetupIfNeeded = setGate(true);
    const performFollow = jest.fn();

    const { result } = renderHook(() =>
      useFollowWithNotificationSetup({ requireSocialProfile: true }),
    );
    await result.current.followWithSetup(true, performFollow);

    expect(performFollow).not.toHaveBeenCalled();
    expect(openSetupIfNeeded).not.toHaveBeenCalled();
  });

  it('follows without a linked wallet when the profile gate is off', async () => {
    mockEnsureSocialProfileOnboarding.mockReturnValue(false);
    const openSetupIfNeeded = setGate(false);
    const performFollow = jest.fn();

    const { result } = renderHook(() => useFollowWithNotificationSetup());
    await result.current.followWithSetup(false, performFollow);

    expect(performFollow).toHaveBeenCalledTimes(1);
    expect(openSetupIfNeeded).toHaveBeenCalledWith();
  });

  it('follows directly when setup is not needed', async () => {
    const openSetupIfNeeded = setGate(false);
    const performFollow = jest.fn();

    const { result } = renderHook(() => useFollowWithNotificationSetup());
    await result.current.followWithSetup(false, performFollow);

    expect(performFollow).toHaveBeenCalledTimes(1);
    expect(openSetupIfNeeded).toHaveBeenCalledWith();
  });

  it('follows before opening notification setup', async () => {
    const openSetupIfNeeded = setGate(true);
    const calls: string[] = [];
    const performFollow = jest.fn(async () => {
      calls.push('follow');
    });
    openSetupIfNeeded.mockImplementation(() => {
      calls.push('setup');
      return true;
    });

    const { result } = renderHook(() => useFollowWithNotificationSetup());
    await result.current.followWithSetup(false, performFollow);

    expect(calls).toEqual(['follow', 'setup']);
    expect(openSetupIfNeeded).toHaveBeenCalledWith();
  });

  it.each([new SocialApiError('transport', true, 0), { kind: 'cancellation' }])(
    'propagates %p without opening notification setup',
    async (failure) => {
      const openSetupIfNeeded = setGate(true);
      const performFollow = jest.fn().mockRejectedValue(failure);
      const { result } = renderHook(() => useFollowWithNotificationSetup());

      await expect(
        result.current.followWithSetup(false, performFollow),
      ).rejects.toBe(failure);

      expect(toast).toHaveBeenCalledWith(
        expect.objectContaining({ severity: ToastSeverity.Danger }),
      );
      expect(openSetupIfNeeded).not.toHaveBeenCalled();
    },
  );

  it.each([new CancelledError(), new SocialApiError('cancellation', true, 0)])(
    'ignores %s without opening notification setup',
    async (error) => {
      const openSetupIfNeeded = setGate(true);
      const performFollow = jest.fn().mockRejectedValue(error);
      const { result } = renderHook(() => useFollowWithNotificationSetup());

      await result.current.followWithSetup(false, performFollow);

      expect(toast).not.toHaveBeenCalled();
      expect(openSetupIfNeeded).not.toHaveBeenCalled();
    },
  );

  it('never gates an unfollow, even when setup would be needed', async () => {
    const openSetupIfNeeded = setGate(true);
    const performFollow = jest.fn();

    const { result } = renderHook(() => useFollowWithNotificationSetup());
    await result.current.followWithSetup(true, performFollow);

    expect(openSetupIfNeeded).not.toHaveBeenCalled();
    expect(performFollow).toHaveBeenCalledTimes(1);
  });

  it('awaits an async follow', async () => {
    setGate(false);
    let settled = false;
    const performFollow = jest.fn(async () => {
      await Promise.resolve();
      settled = true;
    });

    const { result } = renderHook(() => useFollowWithNotificationSetup());
    await result.current.followWithSetup(false, performFollow);

    expect(settled).toBe(true);
  });
});
