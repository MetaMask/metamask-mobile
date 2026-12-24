import { renderHook } from '@testing-library/react-native';
import { useWalletHomeOnboardingVisibleSteps } from './useWalletHomeOnboardingVisibleSteps';

const mockSelectPushNotificationOsPromptRequested = jest.fn();
const mockSelectIsMetamaskNotificationsEnabled = jest.fn();

jest.mock('react-redux', () => ({
  useSelector: (selector: unknown) => (selector as () => boolean)(),
}));

jest.mock('../../../selectors/onboarding', () => ({
  selectPushNotificationOsPromptRequested: () =>
    mockSelectPushNotificationOsPromptRequested(),
}));

jest.mock('../../../selectors/notifications', () => ({
  selectIsMetamaskNotificationsEnabled: () =>
    mockSelectIsMetamaskNotificationsEnabled(),
}));

describe('useWalletHomeOnboardingVisibleSteps', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockSelectPushNotificationOsPromptRequested.mockReturnValue(false);
    mockSelectIsMetamaskNotificationsEnabled.mockReturnValue(false);
  });

  it('includes the notifications step when OS prompt has not happened and notifications are disabled', () => {
    const { result } = renderHook(() => useWalletHomeOnboardingVisibleSteps());

    expect(result.current.includeNotificationsStep).toBe(true);
    expect(result.current.steps.map((step) => step.kind)).toEqual([
      'fund',
      'trade',
      'notifications',
    ]);
  });

  it('drops the notifications step once the OS push request has happened', () => {
    mockSelectPushNotificationOsPromptRequested.mockReturnValue(true);

    const { result } = renderHook(() => useWalletHomeOnboardingVisibleSteps());

    expect(result.current.includeNotificationsStep).toBe(false);
    expect(result.current.steps.map((step) => step.kind)).toEqual([
      'fund',
      'trade',
    ]);
  });

  it('drops the notifications step once MetaMask notifications are enabled even without an OS prompt (Android < 13)', () => {
    mockSelectIsMetamaskNotificationsEnabled.mockReturnValue(true);

    const { result } = renderHook(() => useWalletHomeOnboardingVisibleSteps());

    expect(result.current.includeNotificationsStep).toBe(false);
    expect(result.current.steps.map((step) => step.kind)).toEqual([
      'fund',
      'trade',
    ]);
  });

  it('keeps a stable steps reference across re-renders', () => {
    const { result, rerender } = renderHook(() =>
      useWalletHomeOnboardingVisibleSteps(),
    );
    const firstSteps = result.current.steps;

    rerender({});

    expect(result.current.steps).toBe(firstSteps);
  });

  it('recomputes the steps when either flag flips mid-flow', () => {
    const { result, rerender } = renderHook(() =>
      useWalletHomeOnboardingVisibleSteps(),
    );
    expect(result.current.steps).toHaveLength(3);

    mockSelectIsMetamaskNotificationsEnabled.mockReturnValue(true);
    rerender({});

    expect(result.current.steps).toHaveLength(2);
  });
});
