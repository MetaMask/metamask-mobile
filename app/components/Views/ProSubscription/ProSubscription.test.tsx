import React from 'react';
import { act, render, fireEvent } from '@testing-library/react-native';
import type { NavigationState } from '@react-navigation/native';
import {
  PRODUCT_TYPES,
  SUBSCRIPTION_STATUSES,
} from '@metamask/subscription-controller';
import ProSubscription from './ProSubscription';
import { ProSubscriptionTestIds } from './ProSubscription.testIds';
import { MoneyAccountPlusAccess } from '../../../hooks/useMoneyAccountPlusAccess';
import { selectMoneyAccountAccessBlockReason } from '../../UI/Money/selectors/visibility';
import Routes from '../../../constants/navigation/Routes';
import { strings } from '../../../../locales/i18n';

const mockUseSelector = jest.fn();

jest.mock('react-redux', () => ({
  useSelector: (selector: unknown) => mockUseSelector(selector),
}));

const mockGoBack = jest.fn();
const mockDispatch = jest.fn();
const mockSetParams = jest.fn();
const mockNavigate = jest.fn();
const mockNavigation = {
  goBack: mockGoBack,
  dispatch: mockDispatch,
  navigate: mockNavigate,
  setParams: mockSetParams,
};

const subscriptionModalState = {
  key: 'app',
  index: 1,
  routeNames: ['Home', Routes.PRO_SUBSCRIPTION.ROOT, Routes.PRO_HUB.ROOT],
  routes: [
    { key: 'home', name: 'Home' },
    { key: 'pro-sub', name: Routes.PRO_SUBSCRIPTION.ROOT },
  ],
  type: 'stack',
  stale: false,
} as NavigationState;

const expectProHubReplacesSubscriptionModal = () => {
  expect(mockDispatch).toHaveBeenCalledTimes(1);
  const update = mockDispatch.mock.calls[0][0] as (state: NavigationState) => {
    type: string;
    payload: NavigationState;
  };

  expect(update(subscriptionModalState)).toEqual(
    expect.objectContaining({
      type: 'RESET',
      payload: expect.objectContaining({
        index: 1,
        routes: [{ key: 'home', name: 'Home' }, { name: Routes.PRO_HUB.ROOT }],
      }),
    }),
  );
};
const mockRoute = { params: {} };

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => mockNavigation,
  useRoute: () => mockRoute,
}));

jest.mock('@metamask/design-system-twrnc-preset', () => ({
  useTailwind: () => ({
    style: jest.fn(() => ({})),
  }),
}));

const mockUseMoneyAccountPlusAccess = jest.fn();
let mockSubscriptionsSettled: boolean | undefined;
jest.mock('../../../hooks/useMoneyAccountPlusAccess', () => ({
  ...jest.requireActual('../../../hooks/useMoneyAccountPlusAccess'),
  useMoneyAccountPlusAccess: () => mockUseMoneyAccountPlusAccess(),
  useMoneyAccountPlusAccessState: () => {
    const access = mockUseMoneyAccountPlusAccess();
    return {
      access,
      isSubscriptionsSettled: mockSubscriptionsSettled ?? access !== 'unknown',
    };
  },
}));

const mockUseHasProMembership = jest.fn(() => false);
jest.mock('../../../hooks/useHasProMembership', () => ({
  useHasProMembership: () => mockUseHasProMembership(),
}));

const MEMBERSHIP_SUBSCRIPTIONS = [
  {
    products: [{ name: PRODUCT_TYPES.MONEY_ACCOUNT_PLUS }],
    status: SUBSCRIPTION_STATUSES.active,
  },
];
const mockGetSubscriptions = jest
  .fn()
  .mockResolvedValue(MEMBERSHIP_SUBSCRIPTIONS);
jest.mock('../../../core/Engine', () => ({
  context: {
    SubscriptionController: {
      getSubscriptions: () => mockGetSubscriptions(),
    },
  },
}));

/* eslint-disable @typescript-eslint/no-require-imports */
jest.mock('./screens/Benefits', () => {
  const { TouchableOpacity, Text } = require('react-native');
  return ({
    onSuccess,
    onProcessing,
    onCheckoutStart,
    onCheckoutError,
    onPlanChange,
    initialPlan,
  }: {
    onSuccess: (plan: { planId: string }) => void;
    onProcessing: () => void;
    onCheckoutStart: () => void;
    onCheckoutError: () => void;
    onPlanChange?: (planId: string) => void;
    initialPlan?: string;
  }) => (
    <>
      <TouchableOpacity
        testID="mock-benefits"
        onPress={() => onSuccess({ planId: initialPlan ?? 'annual' })}
      >
        <Text testID="mock-benefits-plan">{initialPlan ?? 'none'}</Text>
      </TouchableOpacity>
      <TouchableOpacity testID="mock-processing" onPress={onProcessing} />
      <TouchableOpacity
        testID="mock-checkout-start"
        onPress={onCheckoutStart}
      />
      <TouchableOpacity
        testID="mock-checkout-error"
        onPress={onCheckoutError}
      />
      <TouchableOpacity
        testID="mock-select-monthly"
        onPress={() => onPlanChange?.('monthly')}
      />
    </>
  );
});

jest.mock('./screens/Success', () => {
  const { Text, TouchableOpacity } = require('react-native');
  return ({
    onSuccess,
    isContinuing,
    continueError,
  }: {
    onSuccess: () => void;
    isContinuing?: boolean;
    continueError?: string;
  }) => (
    <>
      <TouchableOpacity
        testID="mock-success"
        onPress={onSuccess}
        accessibilityState={{
          busy: Boolean(isContinuing),
          disabled: Boolean(isContinuing),
        }}
      />
      {continueError ? (
        <Text testID="mock-success-error">{continueError}</Text>
      ) : null}
    </>
  );
});
/* eslint-enable @typescript-eslint/no-require-imports */

const mockShowProcessingToast = jest.fn();
jest.mock('./hooks/useProSubscriptionPaymentToasts', () => ({
  useProSubscriptionPaymentToasts: () => ({
    showProcessingToast: mockShowProcessingToast,
    showActiveToast: jest.fn(),
    dismissPaymentToast: jest.fn(),
  }),
}));

jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: ({ children }: { children: React.ReactNode }) => children,
}));

describe('ProSubscription', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockRoute.params = {};
    mockGetSubscriptions.mockResolvedValue(MEMBERSHIP_SUBSCRIPTIONS);
    mockSubscriptionsSettled = undefined;
    mockUseSelector.mockReturnValue(undefined);
    mockUseMoneyAccountPlusAccess.mockReturnValue(
      MoneyAccountPlusAccess.Eligible,
    );
    mockUseHasProMembership.mockReturnValue(false);
  });

  describe('access guard', () => {
    it('navigates back when Pro subscription is disabled', () => {
      mockUseMoneyAccountPlusAccess.mockReturnValue(
        MoneyAccountPlusAccess.Disabled,
      );

      render(<ProSubscription />);

      expect(mockGoBack).toHaveBeenCalledTimes(1);
    });

    it('does not navigate back for an eligible non-subscriber', () => {
      render(<ProSubscription />);

      expect(mockGoBack).not.toHaveBeenCalled();
    });

    it('navigates back when a resolved country is geo-blocked', () => {
      mockUseSelector.mockImplementation((selector: unknown) =>
        selector === selectMoneyAccountAccessBlockReason
          ? 'geo_blocked'
          : undefined,
      );

      render(<ProSubscription />);

      expect(mockGoBack).toHaveBeenCalledTimes(1);
    });

    it('stays on checkout while membership access is still unknown', () => {
      mockUseMoneyAccountPlusAccess.mockReturnValue(
        MoneyAccountPlusAccess.Unknown,
      );
      mockUseSelector.mockImplementation((selector: unknown) =>
        selector === selectMoneyAccountAccessBlockReason
          ? 'geo_blocked'
          : undefined,
      );

      render(<ProSubscription />);

      expect(mockGoBack).not.toHaveBeenCalled();
    });

    it('navigates back when Money Account is turned off', () => {
      mockUseSelector.mockImplementation((selector: unknown) =>
        selector === selectMoneyAccountAccessBlockReason
          ? 'feature_disabled'
          : undefined,
      );

      render(<ProSubscription />);

      expect(mockGoBack).toHaveBeenCalledTimes(1);
    });

    it('sends a member to the hub when Money Account is turned off', () => {
      mockUseHasProMembership.mockReturnValue(true);
      mockUseSelector.mockImplementation((selector: unknown) =>
        selector === selectMoneyAccountAccessBlockReason
          ? 'feature_disabled'
          : undefined,
      );

      render(<ProSubscription />);

      expect(mockGoBack).not.toHaveBeenCalled();
      expectProHubReplacesSubscriptionModal();
    });

    it('sends a geo-blocked member to the hub', () => {
      mockUseHasProMembership.mockReturnValue(true);
      mockUseSelector.mockImplementation((selector: unknown) =>
        selector === selectMoneyAccountAccessBlockReason
          ? 'geo_blocked'
          : undefined,
      );

      render(<ProSubscription />);

      expect(mockGoBack).not.toHaveBeenCalled();
      expectProHubReplacesSubscriptionModal();
    });

    it('sends an existing member straight to the hub', () => {
      mockUseHasProMembership.mockReturnValue(true);

      render(<ProSubscription />);

      expectProHubReplacesSubscriptionModal();
    });

    it('keeps Benefits visible when the user becomes a subscriber during checkout', () => {
      const { getByTestId, rerender } = render(<ProSubscription />);

      fireEvent.press(getByTestId('mock-checkout-start'));
      mockUseHasProMembership.mockReturnValue(true);
      rerender(<ProSubscription />);

      expect(mockDispatch).not.toHaveBeenCalled();
      expect(getByTestId('mock-benefits')).toBeOnTheScreen();
    });

    it('sends the user to the hub if they subscribe after a failed checkout', () => {
      const { getByTestId, rerender } = render(<ProSubscription />);

      fireEvent.press(getByTestId('mock-checkout-start'));
      fireEvent.press(getByTestId('mock-checkout-error'));
      mockUseHasProMembership.mockReturnValue(true);
      rerender(<ProSubscription />);

      expectProHubReplacesSubscriptionModal();
    });

    it('keeps Benefits open while an entitlement refetch has not settled', () => {
      mockUseMoneyAccountPlusAccess.mockReturnValue(
        MoneyAccountPlusAccess.Subscriber,
      );
      mockSubscriptionsSettled = false;

      const { getByTestId } = render(<ProSubscription />);

      expect(mockGoBack).not.toHaveBeenCalled();
      expect(mockDispatch).not.toHaveBeenCalled();
      expect(getByTestId('mock-benefits')).toBeOnTheScreen();
    });

    it('shows Benefits while Plus access is unresolved', () => {
      mockUseMoneyAccountPlusAccess.mockReturnValue(
        MoneyAccountPlusAccess.Unknown,
      );

      const { getByTestId } = render(<ProSubscription />);

      expect(mockDispatch).not.toHaveBeenCalled();
      expect(mockGoBack).not.toHaveBeenCalled();
      expect(getByTestId('mock-benefits')).toBeOnTheScreen();
    });

    it('sends the user to the hub once unresolved access becomes a membership', () => {
      mockUseMoneyAccountPlusAccess.mockReturnValue(
        MoneyAccountPlusAccess.Unknown,
      );

      const { rerender } = render(<ProSubscription />);

      mockUseHasProMembership.mockReturnValue(true);
      rerender(<ProSubscription />);

      expectProHubReplacesSubscriptionModal();
    });

    it('keeps Benefits open for a canceled membership', () => {
      mockUseMoneyAccountPlusAccess.mockReturnValue(
        MoneyAccountPlusAccess.Subscriber,
      );

      const { getByTestId } = render(<ProSubscription />);

      expect(mockDispatch).not.toHaveBeenCalled();
      expect(getByTestId('mock-benefits')).toBeOnTheScreen();
    });
  });

  describe('screen rendering', () => {
    it('renders Benefits screen by default', () => {
      const { getByTestId, queryByTestId } = render(<ProSubscription />);

      expect(getByTestId('mock-benefits')).toBeOnTheScreen();
      expect(queryByTestId('mock-success')).not.toBeOnTheScreen();
    });

    it('renders Success screen after onSuccess callback fires', () => {
      const { getByTestId, queryByTestId } = render(<ProSubscription />);

      fireEvent.press(getByTestId('mock-benefits'));

      expect(getByTestId('mock-success')).toBeOnTheScreen();
      expect(queryByTestId('mock-benefits')).not.toBeOnTheScreen();
    });

    it('shows the processing toast and opens Pro Hub when funding is still in progress', () => {
      const { getByTestId, queryByTestId } = render(<ProSubscription />);

      fireEvent.press(getByTestId('mock-processing'));

      expect(mockShowProcessingToast).toHaveBeenCalledTimes(1);
      expectProHubReplacesSubscriptionModal();
      expect(queryByTestId('mock-success')).toBeNull();
    });
  });

  describe('navigation callbacks', () => {
    it('renders the close button with the correct testID', () => {
      const { getByTestId } = render(<ProSubscription />);

      expect(
        getByTestId(ProSubscriptionTestIds.CLOSE_BUTTON),
      ).toBeOnTheScreen();
    });

    it('calls goBack when the close button is pressed', () => {
      const { getByTestId } = render(<ProSubscription />);

      fireEvent.press(getByTestId(ProSubscriptionTestIds.CLOSE_BUTTON));

      expect(mockGoBack).toHaveBeenCalledTimes(1);
    });

    it('refreshes subscriptions before replacing the screen with ProHub', async () => {
      const { getByTestId } = render(<ProSubscription />);

      fireEvent.press(getByTestId('mock-benefits'));
      await act(async () => {
        fireEvent.press(getByTestId('mock-success'));
      });

      expect(mockGetSubscriptions).toHaveBeenCalledTimes(1);
      expectProHubReplacesSubscriptionModal();
      expect(mockGoBack).not.toHaveBeenCalled();
    });

    it('keeps the success screen when the post-checkout refresh fails', async () => {
      mockGetSubscriptions.mockRejectedValue(new Error('request failed'));
      const { getByTestId } = render(<ProSubscription />);

      fireEvent.press(getByTestId('mock-benefits'));
      await act(async () => {
        fireEvent.press(getByTestId('mock-success'));
      });

      expect(getByTestId('mock-success')).toBeOnTheScreen();
      expect(getByTestId('mock-success')).toHaveProp('accessibilityState', {
        busy: false,
        disabled: false,
      });
      expect(getByTestId('mock-success-error')).toHaveTextContent(
        strings('pro_subscription.success.continue_error'),
      );
      expect(mockDispatch).not.toHaveBeenCalled();
    });

    it('retries the refresh after it fails and then opens Pro Hub', async () => {
      mockGetSubscriptions
        .mockRejectedValueOnce(new Error('request failed'))
        .mockResolvedValueOnce(MEMBERSHIP_SUBSCRIPTIONS);
      const { getByTestId, queryByTestId } = render(<ProSubscription />);

      fireEvent.press(getByTestId('mock-benefits'));
      await act(async () => {
        fireEvent.press(getByTestId('mock-success'));
      });

      expect(getByTestId('mock-success-error')).toBeOnTheScreen();

      await act(async () => {
        fireEvent.press(getByTestId('mock-success'));
      });

      expect(mockGetSubscriptions).toHaveBeenCalledTimes(2);
      expect(queryByTestId('mock-success-error')).toBeNull();
      expectProHubReplacesSubscriptionModal();
    });

    it('calls getSubscriptions once when Continue is pressed twice before the refresh settles', async () => {
      let resolveRefresh: (value: unknown[]) => void = () => undefined;
      mockGetSubscriptions.mockImplementation(
        () =>
          new Promise((resolve) => {
            resolveRefresh = resolve;
          }),
      );
      const { getByTestId } = render(<ProSubscription />);

      fireEvent.press(getByTestId('mock-benefits'));
      fireEvent.press(getByTestId('mock-success'));
      fireEvent.press(getByTestId('mock-success'));

      expect(mockGetSubscriptions).toHaveBeenCalledTimes(1);
      expect(getByTestId('mock-success')).toHaveProp('accessibilityState', {
        busy: true,
        disabled: true,
      });

      await act(async () => {
        resolveRefresh(MEMBERSHIP_SUBSCRIPTIONS);
      });

      expectProHubReplacesSubscriptionModal();
    });

    it('lets the user close checkout when the refresh returns no membership', async () => {
      mockGetSubscriptions.mockResolvedValue([]);
      const { getByTestId } = render(<ProSubscription />);

      fireEvent.press(getByTestId('mock-benefits'));
      await act(async () => {
        fireEvent.press(getByTestId('mock-success'));
      });

      expect(getByTestId('mock-success-error')).toHaveTextContent(
        strings('pro_subscription.success.continue_error'),
      );
      expect(mockDispatch).not.toHaveBeenCalled();
      fireEvent.press(getByTestId(ProSubscriptionTestIds.CLOSE_BUTTON));
      expect(mockGoBack).toHaveBeenCalledTimes(1);
    });

    it.each([
      ['resolves', async () => MEMBERSHIP_SUBSCRIPTIONS],
      [
        'rejects',
        async () => {
          throw new Error('request failed');
        },
      ],
    ])(
      'ignores an in-flight Continue that %s after the plan ends',
      async (_, settle) => {
        let settleRefresh: () => void = () => undefined;
        mockGetSubscriptions.mockImplementationOnce(
          async () =>
            new Promise((resolve) => {
              settleRefresh = () => resolve(settle());
            }),
        );
        const { getByTestId, queryByTestId, rerender } = render(
          <ProSubscription />,
        );
        fireEvent.press(getByTestId('mock-benefits'));
        mockUseHasProMembership.mockReturnValue(true);
        rerender(<ProSubscription />);
        fireEvent.press(getByTestId('mock-success'));

        mockUseHasProMembership.mockReturnValue(false);
        rerender(<ProSubscription />);
        await act(async () => {
          settleRefresh();
        });

        expect(mockDispatch).not.toHaveBeenCalled();
        expect(getByTestId('mock-benefits')).toBeOnTheScreen();
        fireEvent.press(getByTestId('mock-benefits'));
        expect(queryByTestId('mock-success-error')).toBeNull();
      },
    );

    it('does not open Pro Hub when the screen unmounts before the refresh settles', async () => {
      let resolveRefresh: (value: unknown[]) => void = () => undefined;
      mockGetSubscriptions.mockImplementation(
        () =>
          new Promise((resolve) => {
            resolveRefresh = resolve;
          }),
      );
      const { getByTestId, unmount } = render(<ProSubscription />);

      fireEvent.press(getByTestId('mock-benefits'));
      fireEvent.press(getByTestId('mock-success'));
      unmount();

      await act(async () => {
        resolveRefresh([]);
      });

      expect(mockGetSubscriptions).toHaveBeenCalledTimes(1);
      expect(mockDispatch).not.toHaveBeenCalled();
    });

    it.each([
      MoneyAccountPlusAccess.Eligible, // Successful subscriptions query
      MoneyAccountPlusAccess.Unknown, // Failed subscriptions query
    ])('returns to Benefits when the plan ends with %s access', (access) => {
      mockSubscriptionsSettled = true;
      mockUseMoneyAccountPlusAccess.mockReturnValue(access);
      const { getByTestId, queryByTestId, rerender } = render(
        <ProSubscription />,
      );
      fireEvent.press(getByTestId('mock-benefits'));
      mockUseHasProMembership.mockReturnValue(true);
      mockUseMoneyAccountPlusAccess.mockReturnValue(
        MoneyAccountPlusAccess.Subscriber,
      );
      rerender(<ProSubscription />);
      expect(getByTestId('mock-success')).toBeOnTheScreen();

      mockUseHasProMembership.mockReturnValue(false);
      mockUseMoneyAccountPlusAccess.mockReturnValue(access);
      rerender(<ProSubscription />);

      expect(queryByTestId('mock-success')).toBeNull();
      expect(getByTestId('mock-benefits')).toBeOnTheScreen();
      expect(
        getByTestId(ProSubscriptionTestIds.CLOSE_BUTTON),
      ).toBeOnTheScreen();
    });

    it('returns to Benefits if membership appears and ends before checkout resolves', () => {
      const { getByTestId, queryByTestId, rerender } = render(
        <ProSubscription />,
      );
      fireEvent.press(getByTestId('mock-checkout-start'));
      mockUseHasProMembership.mockReturnValue(true);
      rerender(<ProSubscription />);
      mockUseHasProMembership.mockReturnValue(false);
      rerender(<ProSubscription />);

      fireEvent.press(getByTestId('mock-benefits'));

      expect(getByTestId('mock-benefits')).toBeOnTheScreen();
      expect(queryByTestId('mock-success')).toBeNull();
      expect(mockDispatch).not.toHaveBeenCalled();
    });

    it('retains Success without a close button before membership state arrives', () => {
      const { getByTestId, queryByTestId } = render(<ProSubscription />);

      fireEvent.press(getByTestId('mock-benefits'));

      expect(getByTestId('mock-success')).toBeOnTheScreen();
      expect(queryByTestId(ProSubscriptionTestIds.CLOSE_BUTTON)).toBeNull();
    });

    it('keeps the success screen visible once the user becomes a subscriber', () => {
      const { getByTestId, rerender } = render(<ProSubscription />);

      fireEvent.press(getByTestId('mock-benefits'));
      mockUseHasProMembership.mockReturnValue(true);
      rerender(<ProSubscription />);

      expect(getByTestId('mock-success')).toBeOnTheScreen();
      expect(mockDispatch).not.toHaveBeenCalled();
    });
  });

  describe('route params', () => {
    it('passes initialPlan from route params to Benefits', () => {
      mockRoute.params = { initialPlan: 'monthly' };

      const { getByTestId } = render(<ProSubscription />);

      expect(getByTestId('mock-benefits-plan')).toHaveTextContent('monthly');
    });

    it('passes the default annual plan when route params are empty', () => {
      mockRoute.params = {};

      const { getByTestId } = render(<ProSubscription />);

      expect(getByTestId('mock-benefits-plan')).toHaveTextContent('annual');
    });

    it('writes the selected plan to route params', () => {
      const { getByTestId } = render(<ProSubscription />);

      fireEvent.press(getByTestId('mock-select-monthly'));

      expect(mockSetParams).toHaveBeenCalledWith({ initialPlan: 'monthly' });
    });
  });
});
