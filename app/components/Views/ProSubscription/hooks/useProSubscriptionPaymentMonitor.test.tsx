import { act, renderHook } from '@testing-library/react-native';
import { useSelector } from 'react-redux';
import { SUBSCRIPTION_STATUSES } from '@metamask/subscription-controller';
import { useQuery } from '@tanstack/react-query';
import { useNetworkTier } from '../../../../hooks/useNetworkTier';
import {
  selectCardActiveProviderId,
  selectIsCardAuthenticated,
  selectIsMoneyAccountDelegatedForCard,
} from '../../../../selectors/cardController';
import { selectCardOrangeEnabledByProvider } from '../../../../selectors/featureFlagController/card';
import { selectIsSignedIn } from '../../../../selectors/identity';
import { selectIsUnlocked } from '../../../../selectors/keyringController';
import { selectMoneyAccountPlusSubscription } from '../../../../selectors/subscriptionController';
import { requestCardOrangePremiumApproval } from '../../../UI/Card/util/requestCardOrangePremiumApproval';
import { getHardwareTier } from '../../../../util/deviceCapability';
import { SUBSCRIPTIONS_QUERY_KEY } from '../../../hooks/useSubscriptions';
import {
  clearActivationToastDebt,
  markActivationToastOwed,
} from '../utils/activationToastDebt';
import {
  PROVISIONAL_POLL_INTERVAL_MS,
  ProvisionalPaymentTransition,
} from '../utils/proSubscriptionPaymentStatus';
import { useProSubscriptionPaymentMonitor } from './useProSubscriptionPaymentMonitor';

jest.mock('react-redux', () => ({
  useSelector: jest.fn(),
}));

jest.mock('@tanstack/react-query', () => ({
  useQuery: jest.fn(),
}));

jest.mock('../../../../core/Engine', () => ({
  context: {
    SubscriptionController: {
      getSubscriptions: jest.fn(),
    },
  },
}));

jest.mock('../../../../hooks/useNetworkTier', () => ({
  useNetworkTier: jest.fn(() => 'WIFI'),
}));

jest.mock('../../../../util/deviceCapability', () => ({
  getHardwareTier: jest.fn(() => 'HIGH'),
}));

const mockShowActiveToast = jest.fn();
const mockDismissPaymentToast = jest.fn();

jest.mock('../../../UI/Card/util/requestCardOrangePremiumApproval', () => ({
  requestCardOrangePremiumApproval: jest.fn(),
}));

jest.mock('./useProSubscriptionPaymentToasts', () => ({
  useProSubscriptionPaymentToasts: () => ({
    showProcessingToast: jest.fn(),
    showActiveToast: mockShowActiveToast,
    dismissPaymentToast: mockDismissPaymentToast,
  }),
}));

const mockedUseSelector = jest.mocked(useSelector);
const mockedUseQuery = jest.mocked(useQuery);
const mockedUseNetworkTier = jest.mocked(useNetworkTier);
const mockedGetHardwareTier = jest.mocked(getHardwareTier);
const mockedRequestCardOrangePremiumApproval = jest.mocked(
  requestCardOrangePremiumApproval,
);

describe('useProSubscriptionPaymentMonitor', () => {
  let status: string | undefined;

  beforeEach(() => {
    jest.clearAllMocks();
    clearActivationToastDebt();
    status = undefined;
    mockedUseNetworkTier.mockReturnValue('WIFI');
    mockedGetHardwareTier.mockReturnValue('HIGH');
    mockedUseSelector.mockImplementation((selector) => {
      if (selector === selectMoneyAccountPlusSubscription) {
        return status === undefined ? undefined : { status };
      }
      if (selector === selectIsSignedIn) {
        return true;
      }
      if (selector === selectIsUnlocked) {
        return true;
      }
      return undefined;
    });
  });

  it('does not toast for the status already present on mount', () => {
    status = SUBSCRIPTION_STATUSES.active;

    const { result } = renderHook(() => useProSubscriptionPaymentMonitor());

    expect(mockShowActiveToast).not.toHaveBeenCalled();
    expect(result.current.paymentFailedSheetTransition).toBeNull();
  });

  it('shows the active toast when a provisional plan becomes active', () => {
    status = SUBSCRIPTION_STATUSES.provisional;
    const { rerender, result } = renderHook(() =>
      useProSubscriptionPaymentMonitor(),
    );

    status = SUBSCRIPTION_STATUSES.active;
    rerender(undefined);

    expect(mockShowActiveToast).toHaveBeenCalledTimes(1);
    expect(result.current.paymentFailedSheetTransition).toBeNull();
  });

  it('shows the active toast when a provisional plan starts trialing', () => {
    status = SUBSCRIPTION_STATUSES.provisional;
    const { rerender } = renderHook(() => useProSubscriptionPaymentMonitor());

    status = SUBSCRIPTION_STATUSES.trialing;
    rerender(undefined);

    expect(mockShowActiveToast).toHaveBeenCalledTimes(1);
  });

  it('opens the failed sheet when a provisional plan is canceled', () => {
    status = SUBSCRIPTION_STATUSES.provisional;
    const { rerender, result } = renderHook(() =>
      useProSubscriptionPaymentMonitor(),
    );

    status = SUBSCRIPTION_STATUSES.canceled;
    rerender(undefined);

    expect(result.current.paymentFailedSheetTransition).toBe(
      ProvisionalPaymentTransition.Ended,
    );
    expect(mockDismissPaymentToast).toHaveBeenCalledTimes(1);
    expect(mockShowActiveToast).not.toHaveBeenCalled();
  });

  it('opens the failed sheet when a provisional plan disappears', () => {
    status = SUBSCRIPTION_STATUSES.provisional;
    const { rerender, result } = renderHook(() =>
      useProSubscriptionPaymentMonitor(),
    );

    status = undefined;
    rerender(undefined);

    expect(result.current.paymentFailedSheetTransition).toBe(
      ProvisionalPaymentTransition.Ended,
    );
    expect(mockDismissPaymentToast).toHaveBeenCalledTimes(1);
  });

  it('opens the failed variant when an awaiting-funds checkout becomes past due', () => {
    status = SUBSCRIPTION_STATUSES.provisional;
    const { rerender, result } = renderHook(() =>
      useProSubscriptionPaymentMonitor(),
    );
    status = SUBSCRIPTION_STATUSES.awaitingFunds;
    rerender(undefined);

    status = SUBSCRIPTION_STATUSES.pastDue;
    rerender(undefined);

    expect(result.current.paymentFailedSheetTransition).toBe(
      ProvisionalPaymentTransition.Failed,
    );
  });

  describe('after a provisional plan becomes past due', () => {
    const renderPastDueCheckout = () => {
      status = SUBSCRIPTION_STATUSES.provisional;
      const monitor = renderHook(() => useProSubscriptionPaymentMonitor());
      status = SUBSCRIPTION_STATUSES.pastDue;
      monitor.rerender(undefined);
      return monitor;
    };

    it('opens the failed variant', () => {
      const { result } = renderPastDueCheckout();

      expect(result.current.paymentFailedSheetTransition).toBe(
        ProvisionalPaymentTransition.Failed,
      );
    });

    it('clears the failed sheet on close', () => {
      const { result } = renderPastDueCheckout();

      act(() => result.current.closePaymentFailedSheet());

      expect(result.current.paymentFailedSheetTransition).toBeNull();
    });

    it('changes an open failed sheet to ended when the plan is canceled', () => {
      const { result, rerender } = renderPastDueCheckout();

      status = SUBSCRIPTION_STATUSES.canceled;
      rerender(undefined);

      expect(result.current.paymentFailedSheetTransition).toBe(
        ProvisionalPaymentTransition.Ended,
      );
      expect(mockDismissPaymentToast).toHaveBeenCalledTimes(1);
    });

    it('keeps a dismissed failed sheet closed when the plan is canceled', () => {
      const { result, rerender } = renderPastDueCheckout();
      act(() => result.current.closePaymentFailedSheet());

      status = SUBSCRIPTION_STATUSES.canceled;
      rerender(undefined);

      expect(result.current.paymentFailedSheetTransition).toBeNull();
      expect(mockDismissPaymentToast).toHaveBeenCalledTimes(1);
    });
  });

  it('keeps watching when a provisional plan starts awaiting funds', () => {
    status = SUBSCRIPTION_STATUSES.provisional;
    const { rerender, result } = renderHook(() =>
      useProSubscriptionPaymentMonitor(),
    );

    status = SUBSCRIPTION_STATUSES.awaitingFunds;
    rerender(undefined);

    expect(mockShowActiveToast).not.toHaveBeenCalled();
    expect(result.current.paymentFailedSheetTransition).toBeNull();
    expect(mockedUseQuery).toHaveBeenLastCalledWith(
      expect.objectContaining({
        enabled: true,
        refetchInterval: PROVISIONAL_POLL_INTERVAL_MS,
      }),
    );

    status = SUBSCRIPTION_STATUSES.active;
    rerender(undefined);

    expect(mockShowActiveToast).toHaveBeenCalledTimes(1);
    expect(result.current.paymentFailedSheetTransition).toBeNull();
  });

  it('opens the failed sheet when a plan awaiting funds is canceled', () => {
    status = SUBSCRIPTION_STATUSES.provisional;
    const { rerender, result } = renderHook(() =>
      useProSubscriptionPaymentMonitor(),
    );

    status = SUBSCRIPTION_STATUSES.awaitingFunds;
    rerender(undefined);

    status = SUBSCRIPTION_STATUSES.canceled;
    rerender(undefined);

    expect(result.current.paymentFailedSheetTransition).toBe(
      ProvisionalPaymentTransition.Ended,
    );
    expect(mockDismissPaymentToast).toHaveBeenCalledTimes(1);
    expect(mockShowActiveToast).not.toHaveBeenCalled();
  });

  it('does not treat an existing awaiting-funds plan as this checkout', () => {
    status = SUBSCRIPTION_STATUSES.awaitingFunds;
    const { rerender, result } = renderHook(() =>
      useProSubscriptionPaymentMonitor(),
    );

    expect(mockedUseQuery).toHaveBeenLastCalledWith(
      expect.objectContaining({
        enabled: false,
      }),
    );

    status = SUBSCRIPTION_STATUSES.canceled;
    rerender(undefined);

    expect(result.current.paymentFailedSheetTransition).toBeNull();
    expect(mockShowActiveToast).not.toHaveBeenCalled();
    expect(mockDismissPaymentToast).not.toHaveBeenCalled();
  });

  it('polls and opens the failed sheet when a processing checkout goes from awaiting funds to canceled', () => {
    status = SUBSCRIPTION_STATUSES.awaitingFunds;
    markActivationToastOwed();
    const { rerender, result } = renderHook(() =>
      useProSubscriptionPaymentMonitor(),
    );

    expect(mockedUseQuery).toHaveBeenLastCalledWith(
      expect.objectContaining({
        enabled: true,
        refetchInterval: PROVISIONAL_POLL_INTERVAL_MS,
      }),
    );

    status = SUBSCRIPTION_STATUSES.canceled;
    rerender(undefined);

    expect(result.current.paymentFailedSheetTransition).toBe(
      ProvisionalPaymentTransition.Ended,
    );
    expect(mockDismissPaymentToast).toHaveBeenCalledTimes(1);
    expect(mockShowActiveToast).not.toHaveBeenCalled();
  });

  it('shows the active toast once when a processing checkout goes from awaiting funds to active', () => {
    status = SUBSCRIPTION_STATUSES.awaitingFunds;
    markActivationToastOwed();
    const { rerender, result } = renderHook(() =>
      useProSubscriptionPaymentMonitor(),
    );

    status = SUBSCRIPTION_STATUSES.active;
    rerender(undefined);
    rerender(undefined);

    expect(mockShowActiveToast).toHaveBeenCalledTimes(1);
    expect(result.current.paymentFailedSheetTransition).toBeNull();
  });

  it('shows the active toast once when processing was shown and the plan is already active', () => {
    status = SUBSCRIPTION_STATUSES.active;
    const { rerender } = renderHook(() => useProSubscriptionPaymentMonitor());

    act(() => {
      markActivationToastOwed();
    });
    rerender(undefined);

    expect(mockShowActiveToast).toHaveBeenCalledTimes(1);

    rerender(undefined);

    expect(mockShowActiveToast).toHaveBeenCalledTimes(1);
  });

  it('shows the active toast once when a processing checkout later activates', () => {
    status = SUBSCRIPTION_STATUSES.provisional;
    const { rerender } = renderHook(() => useProSubscriptionPaymentMonitor());

    act(() => {
      markActivationToastOwed();
    });
    status = SUBSCRIPTION_STATUSES.active;
    rerender(undefined);

    expect(mockShowActiveToast).toHaveBeenCalledTimes(1);
  });

  it('does not open the failed sheet for a canceled plan already stored when processing is owed', () => {
    status = SUBSCRIPTION_STATUSES.canceled;
    markActivationToastOwed();
    const { rerender, result } = renderHook(() =>
      useProSubscriptionPaymentMonitor(),
    );

    expect(result.current.paymentFailedSheetTransition).toBeNull();
    expect(mockDismissPaymentToast).not.toHaveBeenCalled();

    status = SUBSCRIPTION_STATUSES.active;
    rerender(undefined);

    expect(mockShowActiveToast).toHaveBeenCalledTimes(1);
    expect(result.current.paymentFailedSheetTransition).toBeNull();
  });

  it('does not show the active toast after a processing checkout fails', () => {
    status = SUBSCRIPTION_STATUSES.provisional;
    const { rerender, result } = renderHook(() =>
      useProSubscriptionPaymentMonitor(),
    );

    act(() => {
      markActivationToastOwed();
    });
    status = SUBSCRIPTION_STATUSES.canceled;
    rerender(undefined);

    expect(result.current.paymentFailedSheetTransition).toBe(
      ProvisionalPaymentTransition.Ended,
    );
    expect(mockShowActiveToast).not.toHaveBeenCalled();

    status = SUBSCRIPTION_STATUSES.active;
    rerender(undefined);

    expect(mockShowActiveToast).not.toHaveBeenCalled();
  });

  it('does not toast when an unrelated plan becomes active', () => {
    const { rerender, result } = renderHook(() =>
      useProSubscriptionPaymentMonitor(),
    );

    status = SUBSCRIPTION_STATUSES.active;
    rerender(undefined);

    expect(mockShowActiveToast).not.toHaveBeenCalled();
    expect(result.current.paymentFailedSheetTransition).toBeNull();
  });

  it('polls while the plan is provisional on a fast network', () => {
    status = SUBSCRIPTION_STATUSES.provisional;

    renderHook(() => useProSubscriptionPaymentMonitor());

    expect(mockedUseQuery).toHaveBeenCalledWith(
      expect.objectContaining({
        queryKey: SUBSCRIPTIONS_QUERY_KEY,
        enabled: true,
        refetchInterval: PROVISIONAL_POLL_INTERVAL_MS,
        refetchOnWindowFocus: false,
        refetchOnReconnect: false,
      }),
    );
  });

  it('skips the extra poll when the network is unusable', () => {
    status = SUBSCRIPTION_STATUSES.provisional;
    mockedUseNetworkTier.mockReturnValue('NONE');

    renderHook(() => useProSubscriptionPaymentMonitor());

    expect(mockedUseQuery).toHaveBeenCalledWith(
      expect.objectContaining({
        enabled: false,
        refetchInterval: false,
      }),
    );
  });

  it('skips the extra poll when the wallet is locked', () => {
    status = SUBSCRIPTION_STATUSES.provisional;
    mockedUseSelector.mockImplementation((selector) => {
      if (selector === selectMoneyAccountPlusSubscription) {
        return { status: SUBSCRIPTION_STATUSES.provisional };
      }
      if (selector === selectIsSignedIn) {
        return true;
      }
      if (selector === selectIsUnlocked) {
        return false;
      }
      return undefined;
    });

    renderHook(() => useProSubscriptionPaymentMonitor());

    expect(mockedUseQuery).toHaveBeenCalledWith(
      expect.objectContaining({
        enabled: false,
      }),
    );
  });

  it('does not poll once the plan has left provisional', () => {
    status = SUBSCRIPTION_STATUSES.active;

    renderHook(() => useProSubscriptionPaymentMonitor());

    expect(mockedUseQuery).toHaveBeenCalledWith(
      expect.objectContaining({
        enabled: false,
      }),
    );
  });

  describe('Orange premium approval', () => {
    const subscriptionId = 'sub-1';
    let signedIn = true;
    let unlocked = true;
    let providerOrangeOpen = true;
    let cardAuthenticated = true;
    let cardLinked = true;

    beforeEach(() => {
      signedIn = true;
      unlocked = true;
      providerOrangeOpen = true;
      cardAuthenticated = true;
      cardLinked = true;
      status = SUBSCRIPTION_STATUSES.active;
      mockedUseSelector.mockImplementation((selector) => {
        if (selector === selectMoneyAccountPlusSubscription) {
          return { id: subscriptionId, status };
        }
        if (selector === selectCardActiveProviderId) {
          return 'baanx';
        }
        if (selector === selectCardOrangeEnabledByProvider) {
          return { baanx: providerOrangeOpen };
        }
        if (selector === selectIsCardAuthenticated) {
          return cardAuthenticated;
        }
        if (selector === selectIsMoneyAccountDelegatedForCard) {
          return cardLinked;
        }
        if (selector === selectIsSignedIn) {
          return signedIn;
        }
        if (selector === selectIsUnlocked) {
          return unlocked;
        }
        return undefined;
      });
    });

    it('does not ask while the wallet is locked', () => {
      unlocked = false;

      renderHook(() => useProSubscriptionPaymentMonitor());

      expect(mockedRequestCardOrangePremiumApproval).not.toHaveBeenCalled();
    });

    it('does not ask while identity is signed out', () => {
      signedIn = false;

      renderHook(() => useProSubscriptionPaymentMonitor());

      expect(mockedRequestCardOrangePremiumApproval).not.toHaveBeenCalled();
    });

    it('does not ask for a provisional checkout', () => {
      status = SUBSCRIPTION_STATUSES.provisional;

      renderHook(() => useProSubscriptionPaymentMonitor());

      expect(mockedRequestCardOrangePremiumApproval).not.toHaveBeenCalled();
    });

    it('does not ask when the active provider is closed', () => {
      providerOrangeOpen = false;

      renderHook(() => useProSubscriptionPaymentMonitor());

      expect(mockedRequestCardOrangePremiumApproval).not.toHaveBeenCalled();
    });

    it('does not ask when the card is not linked to the Money Account', () => {
      cardLinked = false;

      renderHook(() => useProSubscriptionPaymentMonitor());

      expect(mockedRequestCardOrangePremiumApproval).not.toHaveBeenCalled();
    });

    it('asks once after the member logs in to the card', () => {
      cardAuthenticated = false;
      const { rerender } = renderHook(() => useProSubscriptionPaymentMonitor());
      expect(mockedRequestCardOrangePremiumApproval).not.toHaveBeenCalled();

      cardAuthenticated = true;
      rerender(undefined);

      expect(mockedRequestCardOrangePremiumApproval).toHaveBeenCalledTimes(1);
    });

    it('asks once after the wallet unlocks with the same active plan', () => {
      unlocked = false;
      const { rerender } = renderHook(() => useProSubscriptionPaymentMonitor());
      expect(mockedRequestCardOrangePremiumApproval).not.toHaveBeenCalled();

      unlocked = true;
      rerender(undefined);

      expect(mockedRequestCardOrangePremiumApproval).toHaveBeenCalledTimes(1);
      expect(mockedRequestCardOrangePremiumApproval).toHaveBeenCalledWith({
        subscriptionId,
        status: SUBSCRIPTION_STATUSES.active,
      });
    });

    it('asks once after sign-in with the same trialing plan', () => {
      status = SUBSCRIPTION_STATUSES.trialing;
      signedIn = false;
      const { rerender } = renderHook(() => useProSubscriptionPaymentMonitor());
      expect(mockedRequestCardOrangePremiumApproval).not.toHaveBeenCalled();

      signedIn = true;
      rerender(undefined);

      expect(mockedRequestCardOrangePremiumApproval).toHaveBeenCalledTimes(1);
      expect(mockedRequestCardOrangePremiumApproval).toHaveBeenCalledWith({
        subscriptionId,
        status: SUBSCRIPTION_STATUSES.trialing,
      });
    });
  });
});
