import { renderHook, act } from '@testing-library/react-hooks';
import { toast, ToastSeverity } from '@metamask/design-system-react-native';
import Routes from '../../../../constants/navigation/Routes';
import Engine from '../../../../core/Engine';
import Logger from '../../../../util/Logger';
import { usePredictActionGuard } from './usePredictActionGuard';

const mockNavigate = jest.fn();
const mockNavigation = {
  navigate: mockNavigate,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
} as any;

const mockUsePredictEligibility = jest.fn();
jest.mock('./usePredictEligibility', () => ({
  usePredictEligibility: () => mockUsePredictEligibility(),
}));

jest.mock('../../../../core/Engine', () => ({
  context: {
    PredictController: {
      trackGeoBlockTriggered: jest.fn(),
    },
  },
}));

jest.mock('../../../../../locales/i18n', () => ({
  strings: (key: string) => key,
}));

jest.mock('../../../../util/Logger', () => ({
  __esModule: true,
  default: {
    error: jest.fn(),
  },
}));

const mockTrackGeoBlockTriggered = Engine.context.PredictController
  .trackGeoBlockTriggered as jest.Mock;
const mockLoggerError = jest.mocked(Logger.error);

const mockShowToast = jest.mocked(toast);
const mockCloseToast = jest.mocked(toast.dismiss);

const eligibleEligibility = {
  status: 'eligible' as const,
  isEligible: true,
  isIneligible: false,
  country: 'US',
  refreshEligibility: jest.fn(),
};

const ineligibleEligibility = {
  status: 'ineligible' as const,
  isEligible: false,
  isIneligible: true,
  country: 'DE',
  refreshEligibility: jest.fn(),
};

const edgeBlockedIneligibleEligibility = {
  status: 'ineligible' as const,
  isEligible: false,
  isIneligible: true,
  country: 'UNKNOWN',
  refreshEligibility: jest.fn(),
};

const unavailableEligibility = {
  status: 'unavailable' as const,
  isEligible: false,
  isIneligible: false,
  refreshEligibility: jest.fn(),
};

const checkingEligibility = {
  status: 'checking' as const,
  isEligible: false,
  isIneligible: false,
  refreshEligibility: jest.fn(),
};

const getRetryHandler = () => {
  const options = mockShowToast.mock.calls[0][0];
  return options.actionButtonOnPress as () => Promise<void>;
};

describe('usePredictActionGuard', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    eligibleEligibility.refreshEligibility = jest
      .fn()
      .mockResolvedValue({ status: 'eligible', country: 'US' });
    ineligibleEligibility.refreshEligibility = jest
      .fn()
      .mockResolvedValue({ status: 'ineligible', country: 'DE' });
    edgeBlockedIneligibleEligibility.refreshEligibility = jest
      .fn()
      .mockResolvedValue({ status: 'ineligible', country: 'UNKNOWN' });
    unavailableEligibility.refreshEligibility = jest
      .fn()
      .mockResolvedValue({ status: 'unavailable' });
    checkingEligibility.refreshEligibility = jest
      .fn()
      .mockResolvedValue({ status: 'checking' });
    mockUsePredictEligibility.mockReturnValue(eligibleEligibility);
  });

  describe('when user is eligible', () => {
    it('executes action without navigation', async () => {
      const { result } = renderHook(() =>
        usePredictActionGuard({ navigation: mockNavigation }),
      );
      const mockAction = jest.fn();

      await act(async () => {
        await result.current.executeGuardedAction(mockAction);
      });

      expect(mockAction).toHaveBeenCalledTimes(1);
      expect(mockNavigate).not.toHaveBeenCalled();
    });

    it('returns correct eligibility state', () => {
      const { result } = renderHook(() =>
        usePredictActionGuard({ navigation: mockNavigation }),
      );

      expect(result.current.isEligible).toBe(true);
    });

    it('executes async action and returns promise', async () => {
      const { result } = renderHook(() =>
        usePredictActionGuard({ navigation: mockNavigation }),
      );
      const mockAsyncAction = jest.fn().mockResolvedValue('success');

      await act(async () => {
        const promise = result.current.executeGuardedAction(mockAsyncAction);
        expect(promise).toBeInstanceOf(Promise);
        await promise;
      });

      expect(mockAsyncAction).toHaveBeenCalledTimes(1);
      expect(mockNavigate).not.toHaveBeenCalled();
    });
  });

  describe('when user is ineligible', () => {
    beforeEach(() => {
      mockUsePredictEligibility.mockReturnValue(ineligibleEligibility);
    });

    it('navigates to unavailable modal and does not execute action', async () => {
      const { result } = renderHook(() =>
        usePredictActionGuard({ navigation: mockNavigation }),
      );
      const mockAction = jest.fn();

      await act(async () => {
        await result.current.executeGuardedAction(mockAction);
      });

      expect(mockNavigate).toHaveBeenCalledWith(Routes.PREDICT.MODALS.ROOT, {
        screen: Routes.PREDICT.MODALS.UNAVAILABLE,
      });
      expect(mockAction).not.toHaveBeenCalled();
    });

    it('tracks geo-block analytics when an attempted action is provided', async () => {
      const { result } = renderHook(() =>
        usePredictActionGuard({ navigation: mockNavigation }),
      );

      await act(async () => {
        await result.current.executeGuardedAction(jest.fn(), {
          attemptedAction: 'buy',
        });
      });

      expect(mockTrackGeoBlockTriggered).toHaveBeenCalledWith({
        attemptedAction: 'buy',
      });
    });

    it('returns correct eligibility state', () => {
      const { result } = renderHook(() =>
        usePredictActionGuard({ navigation: mockNavigation }),
      );

      expect(result.current.isEligible).toBe(false);
    });

    it('re-checks eligibility and runs action when edge-block ineligible recovers', async () => {
      edgeBlockedIneligibleEligibility.refreshEligibility.mockResolvedValue({
        status: 'eligible',
        country: 'PT',
      });
      mockUsePredictEligibility.mockReturnValue(
        edgeBlockedIneligibleEligibility,
      );

      const { result } = renderHook(() =>
        usePredictActionGuard({ navigation: mockNavigation }),
      );
      const mockAction = jest.fn();

      await act(async () => {
        await result.current.executeGuardedAction(mockAction, {
          attemptedAction: 'buy',
        });
      });

      expect(
        edgeBlockedIneligibleEligibility.refreshEligibility,
      ).toHaveBeenCalledTimes(1);
      expect(mockAction).toHaveBeenCalledTimes(1);
      expect(mockNavigate).not.toHaveBeenCalled();
    });

    it('opens unavailable sheet when edge-block re-check stays ineligible', async () => {
      mockUsePredictEligibility.mockReturnValue(
        edgeBlockedIneligibleEligibility,
      );

      const { result } = renderHook(() =>
        usePredictActionGuard({ navigation: mockNavigation }),
      );
      const mockAction = jest.fn();

      await act(async () => {
        await result.current.executeGuardedAction(mockAction, {
          attemptedAction: 'buy',
        });
      });

      expect(
        edgeBlockedIneligibleEligibility.refreshEligibility,
      ).toHaveBeenCalledTimes(1);
      expect(mockAction).not.toHaveBeenCalled();
      expect(mockNavigate).toHaveBeenCalledWith(Routes.PREDICT.MODALS.ROOT, {
        screen: Routes.PREDICT.MODALS.UNAVAILABLE,
      });
      expect(mockTrackGeoBlockTriggered).toHaveBeenCalledWith({
        attemptedAction: 'buy',
      });
    });
  });

  describe('when eligibility is checking or unavailable', () => {
    it.each([
      ['checking', checkingEligibility],
      ['unavailable', unavailableEligibility],
    ])(
      'shows a connection toast and does not execute the action when %s',
      async (_status, eligibility) => {
        mockUsePredictEligibility.mockReturnValue(eligibility);

        const { result } = renderHook(() =>
          usePredictActionGuard({ navigation: mockNavigation }),
        );
        const mockAction = jest.fn();

        await act(async () => {
          await result.current.executeGuardedAction(mockAction, {
            attemptedAction: 'buy',
          });
        });

        expect(mockAction).not.toHaveBeenCalled();
        expect(mockNavigate).not.toHaveBeenCalled();
        expect(mockTrackGeoBlockTriggered).not.toHaveBeenCalled();
        expect(mockShowToast).toHaveBeenCalledWith(
          expect.objectContaining({
            severity: ToastSeverity.Danger,
            hasNoTimeout: true,
            showCloseButton: false,
            actionButtonLabel: 'predict.error.retry',
          }),
        );
      },
    );

    it('resumes the original action when retry returns eligible', async () => {
      unavailableEligibility.refreshEligibility.mockResolvedValue({
        status: 'eligible',
        country: 'US',
      });
      mockUsePredictEligibility.mockReturnValue(unavailableEligibility);

      const { result } = renderHook(() =>
        usePredictActionGuard({ navigation: mockNavigation }),
      );
      const mockAction = jest.fn();

      await act(async () => {
        await result.current.executeGuardedAction(mockAction, {
          attemptedAction: 'buy',
        });
      });

      await act(async () => {
        await getRetryHandler()();
      });

      expect(unavailableEligibility.refreshEligibility).toHaveBeenCalledTimes(
        1,
      );
      expect(mockAction).toHaveBeenCalledTimes(1);
      expect(mockNavigate).not.toHaveBeenCalled();
      expect(mockTrackGeoBlockTriggered).not.toHaveBeenCalled();
      // The persistent toast is dismissed before the action runs.
      expect(mockCloseToast).toHaveBeenCalledTimes(1);
      expect(mockCloseToast.mock.invocationCallOrder[0]).toBeLessThan(
        mockAction.mock.invocationCallOrder[0],
      );
      expect(mockShowToast).toHaveBeenCalledTimes(1);
    });

    it('opens the regional sheet when retry returns ineligible', async () => {
      unavailableEligibility.refreshEligibility.mockResolvedValue({
        status: 'ineligible',
        country: 'DE',
      });
      mockUsePredictEligibility.mockReturnValue(unavailableEligibility);

      const { result } = renderHook(() =>
        usePredictActionGuard({ navigation: mockNavigation }),
      );
      const mockAction = jest.fn();

      await act(async () => {
        await result.current.executeGuardedAction(mockAction, {
          attemptedAction: 'buy',
        });
      });

      await act(async () => {
        await getRetryHandler()();
      });

      expect(mockAction).not.toHaveBeenCalled();
      expect(mockNavigate).toHaveBeenCalledWith(Routes.PREDICT.MODALS.ROOT, {
        screen: Routes.PREDICT.MODALS.UNAVAILABLE,
      });
      expect(mockTrackGeoBlockTriggered).toHaveBeenCalledWith({
        attemptedAction: 'buy',
      });
      // The persistent toast is dismissed before the regional sheet opens.
      expect(mockCloseToast).toHaveBeenCalledTimes(1);
      expect(mockCloseToast.mock.invocationCallOrder[0]).toBeLessThan(
        mockNavigate.mock.invocationCallOrder[0],
      );
      expect(mockShowToast).toHaveBeenCalledTimes(1);
    });

    it('shows the connection toast again when retry stays unavailable', async () => {
      mockUsePredictEligibility.mockReturnValue(unavailableEligibility);

      const { result } = renderHook(() =>
        usePredictActionGuard({ navigation: mockNavigation }),
      );
      const mockAction = jest.fn();

      await act(async () => {
        await result.current.executeGuardedAction(mockAction);
      });

      expect(mockShowToast).toHaveBeenCalledTimes(1);

      await act(async () => {
        await getRetryHandler()();
      });

      expect(unavailableEligibility.refreshEligibility).toHaveBeenCalledTimes(
        1,
      );
      expect(mockAction).not.toHaveBeenCalled();
      expect(mockShowToast).toHaveBeenCalledTimes(2);
      expect(mockCloseToast).not.toHaveBeenCalled();
      expect(mockTrackGeoBlockTriggered).not.toHaveBeenCalled();
    });

    it('logs the error when the retry rejects', async () => {
      const retryError = new Error('network down');
      unavailableEligibility.refreshEligibility.mockRejectedValue(retryError);
      mockUsePredictEligibility.mockReturnValue(unavailableEligibility);

      const { result } = renderHook(() =>
        usePredictActionGuard({ navigation: mockNavigation }),
      );
      const mockAction = jest.fn();

      await act(async () => {
        await result.current.executeGuardedAction(mockAction, {
          attemptedAction: 'buy',
        });
      });

      await act(async () => {
        await getRetryHandler()();
      });

      expect(mockAction).not.toHaveBeenCalled();
      expect(mockLoggerError).toHaveBeenCalledWith(
        retryError,
        expect.objectContaining({
          context: expect.objectContaining({
            name: 'usePredictActionGuard',
            data: { method: 'retryGuardedAction', action: 'buy' },
          }),
        }),
      );
    });

    it('does not start a second retry while one is in flight', async () => {
      let resolveRefresh: ((value: { status: string }) => void) | undefined;
      unavailableEligibility.refreshEligibility.mockReturnValue(
        new Promise((resolve) => {
          resolveRefresh = resolve;
        }),
      );
      mockUsePredictEligibility.mockReturnValue(unavailableEligibility);

      const { result } = renderHook(() =>
        usePredictActionGuard({ navigation: mockNavigation }),
      );

      await act(async () => {
        await result.current.executeGuardedAction(jest.fn(), {
          attemptedAction: 'buy',
        });
      });

      const retry = getRetryHandler();

      const firstRetry = retry();
      const secondRetry = retry();

      await act(async () => {
        await Promise.all([firstRetry, secondRetry]);
      });

      expect(unavailableEligibility.refreshEligibility).toHaveBeenCalledTimes(
        1,
      );

      resolveRefresh?.({ status: 'unavailable' });
    });
  });

  describe('hook options', () => {
    it('works with navigation option', () => {
      const { result } = renderHook(() =>
        usePredictActionGuard({ navigation: mockNavigation }),
      );

      expect(result.current.executeGuardedAction).toBeDefined();
      expect(typeof result.current.executeGuardedAction).toBe('function');
    });
  });
});
