import { renderHook } from '@testing-library/react-native';
import { toast, ToastSeverity } from '@metamask/design-system-react-native';
import Routes from '../../../../constants/navigation/Routes';
import { strings } from '../../../../../locales/i18n';
import {
  clearActivationToastDebt,
  getActivationToastOwed,
} from '../utils/activationToastDebt';
import { playNotification } from '../../../../util/haptics';
import { openProHubFromSubscriptionModal } from '../utils/openProHubFromSubscriptionModal';
import { useProSubscriptionPaymentToasts } from './useProSubscriptionPaymentToasts';

const mockNavigate = jest.fn();
const mockDispatch = jest.fn();
const mockGetCurrentRoute = jest.fn();

jest.mock('@metamask/design-system-react-native', () => ({
  ...jest.requireActual('@metamask/design-system-react-native'),
  toast: Object.assign(jest.fn(), { dismiss: jest.fn() }),
}));

jest.mock('../../../../core/NavigationService', () => ({
  __esModule: true,
  default: {
    getCurrentRoute: () => mockGetCurrentRoute(),
    navigation: {
      navigate: (...args: unknown[]) => mockNavigate(...args),
      dispatch: (...args: unknown[]) => mockDispatch(...args),
    },
  },
}));

jest.mock('../../../../util/haptics', () => ({
  playNotification: jest.fn().mockResolvedValue(undefined),
  NotificationMoment: {
    Success: 'success',
    Warning: 'warning',
    Error: 'error',
  },
}));

describe('useProSubscriptionPaymentToasts', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    clearActivationToastDebt();
  });

  it('records that the active membership toast is still owed', () => {
    const { result } = renderHook(() => useProSubscriptionPaymentToasts());

    result.current.showProcessingToast();

    expect(getActivationToastOwed()).toBe(true);
  });

  it('shows a persistent processing toast with a warning haptic', () => {
    const { result } = renderHook(() => useProSubscriptionPaymentToasts());

    result.current.showProcessingToast();

    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({
        title: strings('pro_subscription.payment.processing_title'),
        description: strings('pro_subscription.payment.processing_body'),
        hasNoTimeout: true,
        startAccessory: expect.anything(),
      }),
    );
    expect(playNotification).toHaveBeenCalledWith('warning');
  });

  it('offers a Pro Hub action when the user is on another screen', () => {
    mockGetCurrentRoute.mockReturnValue({ name: Routes.WALLET.HOME });
    const { result } = renderHook(() => useProSubscriptionPaymentToasts());

    result.current.showActiveToast();

    const options = jest.mocked(toast).mock.calls[0][0];
    expect(options).toEqual(
      expect.objectContaining({
        title: strings('pro_subscription.payment.active_title'),
        severity: ToastSeverity.Success,
        hasNoTimeout: true,
        actionButtonLabel: strings('pro_subscription.payment.view_membership'),
      }),
    );
    expect(playNotification).toHaveBeenCalledWith('success');

    options.actionButtonOnPress?.({} as never);

    expect(toast.dismiss).toHaveBeenCalledTimes(1);
    expect(mockNavigate).toHaveBeenCalledWith(Routes.PRO_HUB.ROOT);
    expect(mockDispatch).not.toHaveBeenCalled();
  });

  it('resets the stack when View membership is pressed from the checkout modal', () => {
    mockGetCurrentRoute.mockReturnValue({
      name: Routes.PRO_SUBSCRIPTION.ROOT,
    });
    const { result } = renderHook(() => useProSubscriptionPaymentToasts());

    result.current.showActiveToast();

    jest.mocked(toast).mock.calls[0][0].actionButtonOnPress?.({} as never);

    expect(toast.dismiss).toHaveBeenCalledTimes(1);
    expect(mockDispatch).toHaveBeenCalledWith(openProHubFromSubscriptionModal);
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('hides the Pro Hub action when the user is already on Pro Hub', () => {
    mockGetCurrentRoute.mockReturnValue({ name: Routes.PRO_HUB.ROOT });
    const { result } = renderHook(() => useProSubscriptionPaymentToasts());

    result.current.showActiveToast();

    const options = jest.mocked(toast).mock.calls[0][0];
    expect(options.actionButtonLabel).toBeUndefined();
    expect(options.actionButtonOnPress).toBeUndefined();
    expect(options.hasNoTimeout).toBe(false);
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('dismisses the payment toast', () => {
    const { result } = renderHook(() => useProSubscriptionPaymentToasts());

    result.current.dismissPaymentToast();

    expect(toast.dismiss).toHaveBeenCalledTimes(1);
  });
});
