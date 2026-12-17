import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { Provider } from 'react-redux';
import {
  CANCEL_TYPES,
  PAYMENT_TYPES,
  PRODUCT_TYPES,
  RECURRING_INTERVALS,
  SUBSCRIPTION_STATUSES,
  type Subscription,
} from '@metamask/subscription-controller';
import Routes from '../../../../../constants/navigation/Routes';
import type { RootState } from '../../../../../reducers';
import configureStore from '../../../../../util/test/configureStore';
import { strings } from '../../../../../../locales/i18n';
import WithdrawFromContract from './WithdrawFromContract';
import { WithdrawFromContractTestIds } from './WithdrawFromContract.testIds';

const mockGoBack = jest.fn();
const mockNavigate = jest.fn();

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({
    goBack: mockGoBack,
    navigate: mockNavigate,
  }),
}));

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

jest.mock('../../hooks/useProHubDeviceProfile', () => ({
  useProHubDeviceProfile: () => ({ isGlassHeader: false }),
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

const createStoreState = (): RootState =>
  ({
    engine: {
      backgroundState: {
        SubscriptionController: {
          subscriptions: [subscription],
          trialedProducts: [],
        },
      },
    },
  }) as unknown as RootState;

const renderScreen = () =>
  render(
    <Provider store={configureStore(createStoreState())}>
      <WithdrawFromContract />
    </Provider>,
  );

describe('WithdrawFromContract', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('completes the happy path from statement to confirmation and returns to Pro Hub', () => {
    const { getByTestId, getByText, queryByTestId } = renderScreen();

    // Step 1: Statement
    expect(
      getByTestId(WithdrawFromContractTestIds.STATEMENT_STEP),
    ).toBeOnTheScreen();
    fireEvent.changeText(
      getByTestId(WithdrawFromContractTestIds.NAME_INPUT),
      'Jane Doe',
    );
    fireEvent.changeText(
      getByTestId(WithdrawFromContractTestIds.ADDRESS_INPUT),
      'Hauptstraße 12, 10115 Berlin, Germany',
    );
    fireEvent.press(
      getByTestId(WithdrawFromContractTestIds.STATEMENT_CONTINUE_BUTTON),
    );

    // Step 2: Reason survey
    expect(
      getByTestId(WithdrawFromContractTestIds.REASON_STEP),
    ).toBeOnTheScreen();
    fireEvent.press(
      getByTestId(
        `${WithdrawFromContractTestIds.REASON_OPTION_PREFIX}changed_mind`,
      ),
    );
    fireEvent.press(
      getByTestId(WithdrawFromContractTestIds.REASON_CONTINUE_BUTTON),
    );

    // Step 3: Confirm bottom sheet
    expect(
      getByTestId(WithdrawFromContractTestIds.CONFIRM_SHEET),
    ).toBeOnTheScreen();
    expect(
      getByText(
        strings('pro_hub.withdraw_from_contract.confirm_sheet_refund_title', {
          amount: '$49.99',
        }),
      ),
    ).toBeOnTheScreen();
    fireEvent.press(
      getByTestId(WithdrawFromContractTestIds.CONFIRM_WITHDRAWAL_BUTTON),
    );

    // Step 4: Confirmation screen
    expect(
      queryByTestId(WithdrawFromContractTestIds.CONFIRM_SHEET),
    ).not.toBeOnTheScreen();
    expect(
      getByTestId(WithdrawFromContractTestIds.CONFIRMATION_STEP),
    ).toBeOnTheScreen();
    fireEvent.press(getByTestId(WithdrawFromContractTestIds.CLOSE_BUTTON));

    expect(mockNavigate).toHaveBeenCalledWith(Routes.PRO_HUB.ROOT);
  });

  it('closes the confirmation sheet when Keep Orange is pressed', () => {
    const { getByTestId, queryByTestId } = renderScreen();

    fireEvent.press(
      getByTestId(WithdrawFromContractTestIds.STATEMENT_CONTINUE_BUTTON),
    );
    fireEvent.press(
      getByTestId(WithdrawFromContractTestIds.REASON_SKIP_BUTTON),
    );

    expect(
      getByTestId(WithdrawFromContractTestIds.CONFIRM_SHEET),
    ).toBeOnTheScreen();

    fireEvent.press(
      getByTestId(WithdrawFromContractTestIds.KEEP_ORANGE_BUTTON),
    );

    expect(
      queryByTestId(WithdrawFromContractTestIds.CONFIRM_SHEET),
    ).not.toBeOnTheScreen();
    expect(
      getByTestId(WithdrawFromContractTestIds.REASON_STEP),
    ).toBeOnTheScreen();
  });

  it('steps back from reason to statement and exits on back from statement', () => {
    const { getByTestId } = renderScreen();

    fireEvent.press(
      getByTestId(WithdrawFromContractTestIds.STATEMENT_CONTINUE_BUTTON),
    );
    expect(
      getByTestId(WithdrawFromContractTestIds.REASON_STEP),
    ).toBeOnTheScreen();

    fireEvent.press(getByTestId(WithdrawFromContractTestIds.BACK_BUTTON));
    expect(
      getByTestId(WithdrawFromContractTestIds.STATEMENT_STEP),
    ).toBeOnTheScreen();

    fireEvent.press(getByTestId(WithdrawFromContractTestIds.BACK_BUTTON));
    expect(mockGoBack).toHaveBeenCalledTimes(1);
  });
});
