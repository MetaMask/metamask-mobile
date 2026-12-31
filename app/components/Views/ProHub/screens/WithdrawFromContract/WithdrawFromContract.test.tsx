import React from 'react';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { Provider } from 'react-redux';
import {
  CANCEL_TYPES,
  PAYMENT_TYPES,
  PRODUCT_TYPES,
  RECURRING_INTERVALS,
  REFUND_STATUSES,
  SUBSCRIPTION_STATUSES,
  type Subscription,
  type SubscriptionRefund,
} from '@metamask/subscription-controller';
import ClipboardManager from '../../../../../core/ClipboardManager';
import type { RootState } from '../../../../../reducers';
import configureStore from '../../../../../util/test/configureStore';
import { strings } from '../../../../../../locales/i18n';
import { formatRefundReference } from './WithdrawFromContract.utils';
import WithdrawFromContract from './WithdrawFromContract';
import { WithdrawFromContractTestIds } from './WithdrawFromContract.testIds';

const mockGoBack = jest.fn();
const mockDispatch = jest.fn();
const mockSetOptions = jest.fn();
const mockWithdraw = jest.fn();
const mockTrackWithdrawEvent = jest.fn();
const mockOpenSupport = jest.fn();
const mockUseRefundEligibility = jest.fn();
const mockUseSubscriptionRefund = jest.fn();

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({
    goBack: mockGoBack,
    dispatch: mockDispatch,
    setOptions: mockSetOptions,
    addListener: () => jest.fn(),
  }),
}));

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

jest.mock('../../hooks/useProHubDeviceProfile', () => ({
  useProHubDeviceProfile: () => ({ isGlassHeader: false }),
}));

jest.mock('../../hooks/useRefundEligibility', () => ({
  useRefundEligibility: () => mockUseRefundEligibility(),
}));

jest.mock('../../hooks/useSubscriptionRefund', () => ({
  useSubscriptionRefund: () => mockUseSubscriptionRefund(),
}));
jest.mock('../../hooks/useWithdrawMembership', () => ({
  ...jest.requireActual('../../hooks/useWithdrawMembership'),
  useWithdrawMembership: () => ({
    withdraw: mockWithdraw,
    isSubmitting: false,
  }),
}));

jest.mock('../../hooks/useWithdrawAnalytics', () => ({
  ...jest.requireActual('../../hooks/useWithdrawAnalytics'),
  useWithdrawAnalytics: () => ({ trackWithdrawEvent: mockTrackWithdrawEvent }),
}));

jest.mock('../../../../UI/SocialFeed/hooks/useOpenSocialSupport', () => ({
  useOpenSocialSupport: () => mockOpenSupport,
}));

jest.mock('../../../../../core/ClipboardManager', () => ({
  __esModule: true,
  default: { setString: jest.fn().mockResolvedValue(undefined) },
}));

const subscription: Subscription = {
  id: 'money-account-plus-subscription',
  products: [
    {
      name: PRODUCT_TYPES.MONEY_ACCOUNT_PLUS,
      currency: 'usd',
      unitAmount: 4999,
      unitDecimals: 2,
    },
  ],
  createdAt: '2027-11-12T12:00:00.000Z',
  currentPeriodStart: '2027-11-12T00:00:00.000Z',
  currentPeriodEnd: '2028-11-12T00:00:00.000Z',
  status: SUBSCRIPTION_STATUSES.active,
  interval: RECURRING_INTERVALS.year,
  paymentMethod: {
    type: PAYMENT_TYPES.byCard,
    card: {
      brand: 'visa',
      displayBrand: 'visa',
      last4: '4242',
    },
  },
  cancelType: CANCEL_TYPES.ALLOWED_AT_PERIOD_END,
  isEligibleForSupport: true,
};

const eligibleResponse = {
  eligible: true,
  reason: null,
  unitAmount: 4999,
  unitDecimals: 2,
  currency: 'usd',
  breakdown: { paidUnitAmount: 4999, deliveryFeeUnitAmount: 0 },
  windowEndsAt: '2027-11-26T00:00:00.000Z',
};

const refund: SubscriptionRefund = {
  id: '3f1c2d4e-5a6b-4c7d-8e9f-0123456789ab',
  status: REFUND_STATUSES.PENDING,
  unitAmount: 4999,
  unitDecimals: 2,
  currency: 'usd',
  requestedAt: '2027-11-18T10:00:00.000Z',
  statusUpdatedAt: '2027-11-18T10:00:00.000Z',
  deadline: '2027-12-02T10:00:00.000Z',
  confirmationFileUrl: null,
};

const createStoreState = (withRefund = false): RootState =>
  ({
    engine: {
      backgroundState: {
        SubscriptionController: {
          subscriptions: withRefund ? [] : [subscription],
          lastSubscription: withRefund
            ? {
                ...subscription,
                status: SUBSCRIPTION_STATUSES.canceled,
                canceledAt: '2027-11-18T10:00:00.000Z',
                refundRequestedAt: refund.requestedAt,
              }
            : undefined,
          trialedProducts: [],
        },
      },
    },
  }) as unknown as RootState;

const renderScreen = (withRefund = false) => {
  mockUseSubscriptionRefund.mockReturnValue({
    data: withRefund ? refund : undefined,
  });
  return render(
    <Provider store={configureStore(createStoreState(withRefund))}>
      <WithdrawFromContract />
    </Provider>,
  );
};

describe('WithdrawFromContract', () => {
  const ids = WithdrawFromContractTestIds;

  beforeEach(() => {
    jest.clearAllMocks();
    mockUseRefundEligibility.mockReturnValue({
      data: eligibleResponse,
      isFetched: true,
      isError: false,
    });
    mockWithdraw.mockResolvedValue({ result: 'success' });
  });

  const goToConfirmSheet = (utils: ReturnType<typeof renderScreen>) => {
    fireEvent.press(utils.getByTestId(ids.STATEMENT_CONTINUE_BUTTON));
    fireEvent.press(
      utils.getByTestId(`${ids.REASON_OPTION_PREFIX}changed_mind`),
    );
    fireEvent.press(utils.getByTestId(ids.REASON_CONTINUE_BUTTON));
  };

  it('withdraws with the previewed amount and the reason, never with the statement', async () => {
    const utils = renderScreen();
    fireEvent.changeText(utils.getByTestId(ids.NAME_INPUT), 'Jane Doe');
    fireEvent.changeText(utils.getByTestId(ids.ADDRESS_INPUT), 'Berlin');
    goToConfirmSheet(utils);

    expect(
      utils.getByText(
        strings('pro_hub.withdraw_from_contract.confirm_sheet_refund_title', {
          amount: '$49.99',
        }),
      ),
    ).toBeOnTheScreen();

    await act(async () => {
      fireEvent.press(utils.getByTestId(ids.CONFIRM_WITHDRAWAL_BUTTON));
    });

    expect(mockWithdraw).toHaveBeenCalledWith({
      subscriptionId: subscription.id,
      expectedRefundAmount: 4999,
      cancellationReason: 'changed_mind',
    });
    expect(utils.getByTestId(ids.CONFIRMATION_STEP)).toBeOnTheScreen();
    expect(utils.queryByTestId(ids.CONFIRM_SHEET)).not.toBeOnTheScreen();
    expect(mockTrackWithdrawEvent).toHaveBeenCalledWith('succeeded', {
      amount_unit: 4999,
    });
  });

  it('sends no reason when the user skips the survey', async () => {
    const utils = renderScreen();
    fireEvent.press(utils.getByTestId(ids.STATEMENT_CONTINUE_BUTTON));
    fireEvent.press(utils.getByTestId(ids.REASON_SKIP_BUTTON));

    await act(async () => {
      fireEvent.press(utils.getByTestId(ids.CONFIRM_WITHDRAWAL_BUTTON));
    });

    expect(mockWithdraw).toHaveBeenCalledWith({
      subscriptionId: subscription.id,
      expectedRefundAmount: 4999,
    });
    expect(mockTrackWithdrawEvent).toHaveBeenCalledWith('reason_selected', {
      reason: 'skipped',
    });
  });

  it('keeps the sheet open and shows the new amount when the amount changed', async () => {
    mockWithdraw.mockResolvedValue({
      result: 'amount_changed',
      errorCode: 'E706',
    });
    const utils = renderScreen();
    goToConfirmSheet(utils);

    await act(async () => {
      fireEvent.press(utils.getByTestId(ids.CONFIRM_WITHDRAWAL_BUTTON));
    });

    expect(utils.getByTestId(ids.CONFIRM_SHEET)).toBeOnTheScreen();
    expect(utils.getByTestId(ids.ERROR_MESSAGE)).toHaveTextContent(
      strings('pro_hub.withdraw_from_contract.amount_changed', {
        amount: '$49.99',
      }),
    );
  });

  it('shows the generic error when the withdrawal fails', async () => {
    mockWithdraw.mockResolvedValue({ result: 'failed' });
    const utils = renderScreen();
    goToConfirmSheet(utils);

    await act(async () => {
      fireEvent.press(utils.getByTestId(ids.CONFIRM_WITHDRAWAL_BUTTON));
    });

    expect(utils.getByTestId(ids.ERROR_MESSAGE)).toHaveTextContent(
      strings('pro_hub.withdraw_from_contract.withdraw_failed'),
    );
  });

  it('shows the not eligible message when the API refuses the withdrawal', async () => {
    mockWithdraw.mockResolvedValue({
      result: 'not_eligible',
      errorCode: 'E703',
    });
    const utils = renderScreen();
    goToConfirmSheet(utils);

    await act(async () => {
      fireEvent.press(utils.getByTestId(ids.CONFIRM_WITHDRAWAL_BUTTON));
    });

    expect(utils.getByTestId(ids.UNAVAILABLE)).toHaveTextContent(
      new RegExp(strings('pro_hub.withdraw_from_contract.not_eligible')),
    );
    expect(utils.queryByTestId(ids.CONFIRM_SHEET)).not.toBeOnTheScreen();
  });

  it('shows the unavailable state when the user is not eligible', () => {
    mockUseRefundEligibility.mockReturnValue({
      data: { ...eligibleResponse, eligible: false },
      isFetched: true,
      isError: false,
    });
    const { getByTestId, queryByTestId } = renderScreen();

    expect(getByTestId(ids.UNAVAILABLE)).toBeOnTheScreen();
    expect(queryByTestId(ids.STATEMENT_STEP)).not.toBeOnTheScreen();
  });

  it('shows the unavailable state when the eligibility request failed', () => {
    mockUseRefundEligibility.mockReturnValue({
      data: undefined,
      isFetched: true,
      isError: true,
    });
    const { getByTestId } = renderScreen();

    expect(getByTestId(ids.UNAVAILABLE)).toBeOnTheScreen();
  });

  it('leaves the whole flow when Keep Orange is pressed', () => {
    const utils = renderScreen();
    fireEvent.press(utils.getByTestId(ids.STATEMENT_CONTINUE_BUTTON));
    fireEvent.press(utils.getByTestId(ids.REASON_SKIP_BUTTON));

    fireEvent.press(utils.getByTestId(ids.KEEP_ORANGE_BUTTON));

    expect(mockGoBack).toHaveBeenCalledTimes(1);
    expect(mockWithdraw).not.toHaveBeenCalled();
  });

  it('steps back from reason to statement and exits on back from statement', () => {
    const { getByTestId } = renderScreen();

    fireEvent.press(getByTestId(ids.STATEMENT_CONTINUE_BUTTON));
    expect(getByTestId(ids.REASON_STEP)).toBeOnTheScreen();

    fireEvent.press(getByTestId(ids.BACK_BUTTON));
    expect(getByTestId(ids.STATEMENT_STEP)).toBeOnTheScreen();

    fireEvent.press(getByTestId(ids.BACK_BUTTON));
    expect(mockGoBack).toHaveBeenCalledTimes(1);
  });

  it('shows the subscribed on date from createdAt', () => {
    const { getByTestId } = renderScreen();

    expect(getByTestId(ids.SUBSCRIBED_ON_ROW)).toHaveTextContent(
      /Nov 12, 2027/u,
    );
  });

  describe('receipt', () => {
    const openReceipt = async (utils: ReturnType<typeof renderScreen>) => {
      goToConfirmSheet(utils);
      await act(async () => {
        fireEvent.press(utils.getByTestId(ids.CONFIRM_WITHDRAWAL_BUTTON));
      });
    };

    it('shows the fetched refund with the masked reference and the deadline', async () => {
      const utils = renderScreen(true);
      await openReceipt(utils);

      expect(utils.getByTestId(ids.REFERENCE_VALUE)).toHaveTextContent(
        new RegExp(formatRefundReference(refund.id).replace(/\*/gu, '\\*')),
      );
      expect(utils.getByTestId(ids.CONFIRMATION_STEP)).toHaveTextContent(
        /by Dec 2, 2027/u,
      );
      expect(utils.getByTestId(ids.CONFIRMATION_STEP)).toHaveTextContent(
        /\$49\.99/u,
      );
    });

    it('copies the full refund ID', async () => {
      const utils = renderScreen(true);
      await openReceipt(utils);

      await act(async () => {
        fireEvent.press(utils.getByTestId(ids.COPY_REFERENCE_BUTTON));
      });

      await waitFor(() =>
        expect(ClipboardManager.setString).toHaveBeenCalledWith(refund.id),
      );
    });

    it('does not offer a download button', async () => {
      const utils = renderScreen(true);
      await openReceipt(utils);

      expect(utils.queryByText('Download confirmation')).toBeNull();
      expect(utils.getByTestId(ids.CLOSE_BUTTON)).toBeOnTheScreen();
    });

    it('resets the stack to Pro Hub on close', async () => {
      const utils = renderScreen(true);
      await openReceipt(utils);

      fireEvent.press(utils.getByTestId(ids.CLOSE_BUTTON));

      expect(mockDispatch).toHaveBeenCalledTimes(1);
    });

    it('opens support from the receipt', async () => {
      const utils = renderScreen(true);
      await openReceipt(utils);

      fireEvent.press(utils.getByTestId(ids.CONTACT_SUPPORT_LINK));

      expect(mockOpenSupport).toHaveBeenCalledTimes(1);
    });
  });
});
