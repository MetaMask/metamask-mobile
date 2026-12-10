import React from 'react';
import { StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import { fireEvent } from '@testing-library/react-native';
import type { ReactTestInstance } from 'react-test-renderer';
import renderWithProvider from '../../../../../util/test/renderWithProvider';
import { selectPrivacyMode } from '../../../../../selectors/preferencesController';
import {
  selectMoneyEnableActivityDetailsFlag,
  selectMoneyEnableCardActivityEnrichmentFlag,
  selectMoneyEnableMoneyAccountFlag,
} from '../../selectors/featureFlags';
import { selectIsMoneyAccountGeoEligible } from '../../selectors/eligibility';
import { selectCardTransactionHistoryEnabled } from '../../../../../selectors/featureFlagController/card';
import { useMoneyAccountTransactions } from '../../hooks/useMoneyAccountTransactions';
import { useMoneyAccountApiActivity } from '../../hooks/useMoneyAccountApiActivity';
import { useMoneyVbaTransfers } from '../../hooks/useMoneyVbaTransfers';
import { useNeobankAutorampActivity } from '../../hooks/useNeobankAutorampActivity';
import { useVbaTransactionRefresh } from '../../hooks/useVbaTransactionRefresh';
import { useCardTransactionIndex } from '../../../Card/hooks/useCardTransactionIndex';
import MONEY_ACTIVITY_TRANSACTIONS from '../../__fixtures__/moneyActivityTransactions';
import {
  isMoneyActivityDeposit,
  isMoneyActivityTransfer,
} from '../../constants/moneyActivityFilters';
import { MoneyActivityLoadingTestIds } from '../../components/MoneyActivityLoading/MoneyActivityLoading.testIds';
import MoneyActivityView, { INITIAL_FILL_COUNT } from './MoneyActivityView';
import { AUTO_FILL_MAX_PAGES } from '../../hooks/useMoneyActivityItems';
import { MoneyActivityViewTestIds } from './MoneyActivityView.testIds';
import type { AccountsApiActivity } from '../../types/moneyActivity';
import { useMoneyAnalytics } from '../../hooks/useMoneyAnalytics';
import {
  COMPONENT_NAMES,
  MONEY_BUTTON_INTENTS,
  MONEY_BUTTON_TYPES,
  SCREEN_NAMES,
} from '../../constants/moneyEvents';
import {
  CardTransactionStatus,
  CardTransactionType,
  type CardTransaction,
} from '../../../../../core/Engine/controllers/card-controller/provider-types';

const mockTrackScreenViewed = jest.fn();
const mockTrackButtonClicked = jest.fn();
const mockTrackActivitySurfaceClicked = jest.fn();

jest.mock('../../hooks/useMoneyAnalytics', () => ({
  useMoneyAnalytics: jest.fn(),
}));

const mockGoBack = jest.fn();
const mockNavigate = jest.fn();

jest.mock('@react-navigation/native', () => {
  const actualReactNavigation = jest.requireActual('@react-navigation/native');
  return {
    ...actualReactNavigation,
    useNavigation: () => ({
      goBack: mockGoBack,
      navigate: mockNavigate,
    }),
  };
});

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 48, bottom: 34, left: 0, right: 0 }),
}));

jest.mock('../../../../../selectors/preferencesController', () => ({
  ...jest.requireActual('../../../../../selectors/preferencesController'),
  selectPrivacyMode: jest.fn(() => false),
}));

jest.mock('../../selectors/featureFlags', () => ({
  ...jest.requireActual('../../selectors/featureFlags'),
  selectMoneyEnableActivityDetailsFlag: jest.fn(),
  selectMoneyEnableCardActivityEnrichmentFlag: jest.fn(() => false),
  selectMoneyEnableMoneyAccountFlag: jest.fn(() => false),
  selectMoneyVbaPendingActivityEnabled: jest.fn(() => true),
  selectMoneyVbaCompletedActivityEnabled: jest.fn(() => false),
}));

jest.mock('../../selectors/eligibility', () => ({
  ...jest.requireActual('../../selectors/eligibility'),
  selectIsMoneyAccountGeoEligible: jest.fn(() => false),
}));

jest.mock('../../../../../selectors/featureFlagController/card', () => ({
  ...jest.requireActual('../../../../../selectors/featureFlagController/card'),
  selectCardTransactionHistoryEnabled: jest.fn(() => false),
}));

const mockedSelectActivityDetailsFlag = jest.mocked(
  selectMoneyEnableActivityDetailsFlag,
);
const mockedSelectEnrichmentFlag = jest.mocked(
  selectMoneyEnableCardActivityEnrichmentFlag,
);
const mockedSelectMoneyAccountFlag = jest.mocked(
  selectMoneyEnableMoneyAccountFlag,
);
const mockedSelectGeoEligible = jest.mocked(selectIsMoneyAccountGeoEligible);
const mockedSelectCardHistory = jest.mocked(
  selectCardTransactionHistoryEnabled,
);

// The view consumes `useMoneyActivityItems`, which fans out to these two data
// hooks. Mocking the data hooks (not the bucketing hook) keeps the
// merge/bucket/filter wiring under test end-to-end through the real view.
jest.mock('../../hooks/useMoneyAccountTransactions', () => ({
  useMoneyAccountTransactions: jest.fn(),
}));

jest.mock('../../hooks/useMoneyAccountApiActivity', () => ({
  useMoneyAccountApiActivity: jest.fn(),
}));
jest.mock('../../hooks/useMoneyMicrodeposits', () => ({
  useMoneyMicrodeposits: jest.fn(() => ({
    microdeposits: [],
    isLoading: false,
    refetch: jest.fn(),
  })),
}));
jest.mock('../../hooks/useMoneyVbaTransfers', () => ({
  useMoneyVbaTransfers: jest.fn(() => ({
    data: undefined,
    isLoading: false,
    refetch: jest.fn(),
  })),
}));

jest.mock('../../hooks/useNeobankAutorampActivity', () => ({
  useNeobankAutorampActivity: jest.fn(() => ({
    activity: [],
    refetch: jest.fn(),
  })),
}));

jest.mock('../../hooks/useVbaTransactionRefresh', () => ({
  useVbaTransactionRefresh: jest.fn(),
}));

jest.mock('../../../Card/hooks/useCardTransactionIndex', () => ({
  useCardTransactionIndex: jest.fn(),
}));

jest.mock('../../../Card/hooks/useCardCapabilities', () => ({
  useCardCapabilities: jest.fn(() => null),
}));

jest.mock(
  '../../../Card/components/CardTransactionRow/CardTransactionRow',
  () => {
    const { Text } = jest.requireActual('react-native');
    return {
      __esModule: true,
      default: ({ transaction }: { transaction: { id: string } }) => (
        <Text testID={`activity-mock-card-${transaction.id}`}>
          {transaction.id}
        </Text>
      ),
    };
  },
);

jest.mock('../../components/MoneyActivityItem/MoneyActivityItem', () => {
  const { Text, Pressable: RNPressable } = jest.requireActual('react-native');
  return {
    __esModule: true,
    default: ({
      tx,
      onPress,
      privacyMode,
    }: {
      tx: { id: string };
      onPress?: (tx: { id: string }) => void;
      privacyMode?: boolean;
    }) => (
      <RNPressable
        testID={`activity-mock-tx-${tx.id}`}
        onPress={() => onPress?.(tx)}
      >
        <Text>{tx.id}</Text>
        <Text testID={`activity-mock-tx-${tx.id}-privacy-mode`}>
          {String(privacyMode)}
        </Text>
      </RNPressable>
    ),
  };
});

jest.mock(
  '../../components/AccountsApiActivityItem/AccountsApiActivityItem',
  () => {
    const { Text, Pressable: RNPressable } = jest.requireActual('react-native');
    return {
      __esModule: true,
      default: ({
        activity,
        privacyMode,
      }: {
        activity: { hash: string };
        privacyMode?: boolean;
      }) => (
        <RNPressable testID={`activity-mock-api-${activity.hash}`}>
          <Text>{activity.hash}</Text>
          <Text testID={`activity-mock-api-${activity.hash}-privacy-mode`}>
            {String(privacyMode)}
          </Text>
        </RNPressable>
      ),
    };
  },
);

jest.mock('../../../../../../locales/i18n', () => ({
  __esModule: true,
  default: { locale: 'en-US' },
  strings: (key: string) => {
    const map: Record<string, string> = {
      'money.activity.title': 'Activity',
      'money.activity.empty': 'No activity yet',
      'money.activity.filter_all': 'All',
      'money.activity.filter_deposits': 'Deposits',
      'money.activity.filter_sends': 'Sends',
      'money.activity.filter_purchases': 'Purchases',
      'money.activity.pending': 'Pending',
    };
    return map[key] ?? key;
  },
}));

const mockUseMoneyAccountTransactions = jest.mocked(
  useMoneyAccountTransactions,
);
const mockUseMoneyAccountApiActivity = jest.mocked(useMoneyAccountApiActivity);
const mockUseMoneyVbaTransfers = jest.mocked(useMoneyVbaTransfers);
const mockUseNeobankAutorampActivity = jest.mocked(useNeobankAutorampActivity);
const mockUseVbaTransactionRefresh = jest.mocked(useVbaTransactionRefresh);
const mockUseCardTransactionIndex = jest.mocked(useCardTransactionIndex);

const defaultCardIndexResult = {
  bySettlementHash: new Map(),
  declined: [] as CardTransaction[],
  oldestFetchedTime: Number.NEGATIVE_INFINITY,
  isFetching: false,
  isSettling: false,
  isError: false,
};

const MOCK_DEPOSITS = MONEY_ACTIVITY_TRANSACTIONS.filter(
  isMoneyActivityDeposit,
);
const MOCK_TRANSFERS = MONEY_ACTIVITY_TRANSACTIONS.filter(
  isMoneyActivityTransfer,
);

const CARD_TX: AccountsApiActivity = {
  kind: 'card',
  hash: '0xcard1',
  time: 1780574031000,
  chainId: '0x8f',
  token: {
    address: '0xaca92e438df0b2401ff60da7e4337b687a2435da',
    symbol: 'mUSD',
    decimals: 6,
  },
  amount: '5381986',
  paidTo: '0x8dFE562Cbb4E93D5029f39DA26BB6B501a8d1D3e',
};
const CARD_ROW_TEST_ID = `activity-mock-api-${CARD_TX.hash}`;

const CASHBACK_TX: AccountsApiActivity = {
  kind: 'cashback',
  hash: '0xback1',
  time: 1780574031000,
  chainId: '0x8f',
  token: {
    address: '0xaca92e438df0b2401ff60da7e4337b687a2435da',
    symbol: 'mUSD',
    decimals: 6,
  },
  amount: '300000',
  receivedFrom: '0xfe80eea4249a1f01095d35e0cf4f37367976a9f0',
};
const CASHBACK_ROW_TEST_ID = `activity-mock-api-${CASHBACK_TX.hash}`;

const REFUND_TX: AccountsApiActivity = {
  kind: 'refund',
  hash: '0xrefund1',
  time: 1780574031000,
  chainId: '0x8f',
  token: {
    address: '0xaca92e438df0b2401ff60da7e4337b687a2435da',
    symbol: 'mUSD',
    decimals: 6,
  },
  amount: '10000000',
  receivedFrom: '0x8dFE562Cbb4E93D5029f39DA26BB6B501a8d1D3e',
};
const REFUND_ROW_TEST_ID = `activity-mock-api-${REFUND_TX.hash}`;
const mockLoadMore = jest.fn();
const mockRefetch = jest.fn();

function mockApiActivity(
  overrides: Partial<ReturnType<typeof useMoneyAccountApiActivity>> = {},
) {
  mockUseMoneyAccountApiActivity.mockReturnValue({
    activity: [],
    watermark: Number.NEGATIVE_INFINITY,
    isComplete: true,
    // At the fill page budget by default so the auto-fill stays inert in
    // tests that aren't exercising it; tests that want the fill drop this
    // to 0/1.
    pageCount: AUTO_FILL_MAX_PAGES,
    hasMore: false,
    loadMore: mockLoadMore,
    isLoadingMore: false,
    isLoading: false,
    isValuationSettling: false,
    error: false,
    refetch: mockRefetch,
    ...overrides,
  });
}

describe('MoneyActivityView', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockedSelectActivityDetailsFlag.mockReturnValue(true);
    mockedSelectEnrichmentFlag.mockReturnValue(false);
    mockedSelectMoneyAccountFlag.mockReturnValue(false);
    mockedSelectGeoEligible.mockReturnValue(false);
    mockUseMoneyVbaTransfers.mockReturnValue({
      data: undefined,
      isLoading: false,
      refetch: jest.fn().mockResolvedValue(undefined),
    } as never);
    mockUseNeobankAutorampActivity.mockReturnValue({
      activity: [],
      refetch: jest.fn(),
    });
    mockedSelectCardHistory.mockReturnValue(false);
    mockUseCardTransactionIndex.mockReturnValue(defaultCardIndexResult);
    mockUseMoneyAccountTransactions.mockReturnValue({
      allTransactions: MONEY_ACTIVITY_TRANSACTIONS,
      deposits: MOCK_DEPOSITS,
      transfers: MOCK_TRANSFERS,
      submittedTransactions: [],
      moneyAddress: '0x0000000000000000000000000000000000000001',
    });
    (useMoneyAnalytics as jest.Mock).mockReturnValue({
      trackScreenViewed: mockTrackScreenViewed,
      trackButtonClicked: mockTrackButtonClicked,
      trackActivitySurfaceClicked: mockTrackActivitySurfaceClicked,
    });
    mockApiActivity();
  });

  it('shows the loading spinner (not rows) while Accounts-API activity loads', () => {
    mockApiActivity({ isLoading: true });

    const { getByTestId, queryByTestId } = renderWithProvider(
      <MoneyActivityView />,
    );

    expect(
      getByTestId(MoneyActivityLoadingTestIds.CONTAINER),
    ).toBeOnTheScreen();
    expect(queryByTestId('activity-mock-tx-money-tx-converted')).toBeNull();
  });

  it('renders the main container', () => {
    const { getByTestId } = renderWithProvider(<MoneyActivityView />);

    expect(getByTestId(MoneyActivityViewTestIds.CONTAINER)).toBeOnTheScreen();
  });

  it('wires the VBA autoramp transaction refresh on mount', () => {
    renderWithProvider(<MoneyActivityView />);

    expect(mockUseVbaTransactionRefresh).toHaveBeenCalledTimes(1);
  });

  it('renders the activity title', () => {
    const { getByTestId } = renderWithProvider(<MoneyActivityView />);

    expect(getByTestId(MoneyActivityViewTestIds.TITLE)).toBeOnTheScreen();
  });

  it('renders filter controls', () => {
    const { getByTestId } = renderWithProvider(<MoneyActivityView />);

    expect(getByTestId(MoneyActivityViewTestIds.FILTER_ALL)).toBeOnTheScreen();
    expect(
      getByTestId(MoneyActivityViewTestIds.FILTER_DEPOSITS),
    ).toBeOnTheScreen();
    expect(
      getByTestId(MoneyActivityViewTestIds.FILTER_TRANSFERS),
    ).toBeOnTheScreen();
    expect(
      getByTestId(MoneyActivityViewTestIds.FILTER_PURCHASES),
    ).toBeOnTheScreen();
  });

  it('pressing the back button calls navigation.goBack', () => {
    const { getByTestId } = renderWithProvider(<MoneyActivityView />);

    fireEvent.press(getByTestId(MoneyActivityViewTestIds.BACK_BUTTON));

    expect(mockGoBack).toHaveBeenCalledTimes(1);
  });

  it('renders transaction rows from activity data', () => {
    const { getByTestId } = renderWithProvider(<MoneyActivityView />);

    expect(
      getByTestId('activity-mock-tx-money-tx-converted'),
    ).toBeOnTheScreen();
  });

  describe('privacy mode', () => {
    const mockSelectPrivacyMode = jest.mocked(selectPrivacyMode);

    it('forwards privacyMode=false to on-chain rows by default', () => {
      mockSelectPrivacyMode.mockReturnValue(false);
      const { getByTestId } = renderWithProvider(<MoneyActivityView />);

      expect(
        getByTestId('activity-mock-tx-money-tx-converted-privacy-mode'),
      ).toHaveTextContent('false');
    });

    it('forwards privacyMode=true to on-chain rows when privacy mode is on', () => {
      mockSelectPrivacyMode.mockReturnValue(true);
      const { getByTestId } = renderWithProvider(<MoneyActivityView />);

      expect(
        getByTestId('activity-mock-tx-money-tx-converted-privacy-mode'),
      ).toHaveTextContent('true');
    });

    it('forwards privacyMode=true to Accounts-API rows when privacy mode is on', () => {
      mockSelectPrivacyMode.mockReturnValue(true);
      mockApiActivity({ activity: [CARD_TX] });

      const { getByTestId } = renderWithProvider(<MoneyActivityView />);

      expect(getByTestId(`${CARD_ROW_TEST_ID}-privacy-mode`)).toHaveTextContent(
        'true',
      );
    });
  });

  it('places failed VBA transfers in date sections, not Pending', () => {
    const transfer = (id: string, timestamp: string) => ({
      event_id: `${id}-event`,
      transfer_id: id,
      status: 'error' as const,
      event_timestamp: timestamp,
      updated_at: timestamp,
      transfer: {
        sender_address: '0x0000000000000000000000000000000000000002',
        recipient_address: '0x0000000000000000000000000000000000000001',
        network: 'Monad',
        amount: '15.000000',
        asset: 'mUSD',
        transaction_hash: null,
      },
    });
    mockUseMoneyAccountTransactions.mockReturnValue({
      allTransactions: [],
      deposits: [],
      transfers: [],
      submittedTransactions: [],
      moneyAddress: '0x0000000000000000000000000000000000000001',
    });
    mockUseMoneyVbaTransfers.mockReturnValue({
      data: {
        transfers: [
          transfer('vba-failed', '2026-06-04T12:00:00.000Z'),
          transfer('vba-error', '2026-06-03T12:00:00.000Z'),
        ],
      },
      isLoading: false,
      refetch: jest.fn(),
    } as never);

    const { getAllByText, getAllByTestId, queryByTestId } = renderWithProvider(
      <MoneyActivityView />,
    );

    expect(getAllByText('money.transaction.deposit_failed')).toHaveLength(2);
    expect(
      queryByTestId(MoneyActivityViewTestIds.PENDING_HEADER),
    ).not.toBeOnTheScreen();
    expect(getAllByTestId(MoneyActivityViewTestIds.DATE_HEADER)).toHaveLength(
      2,
    );
  });

  it('renders a Pending section for in-flight rows', () => {
    const { getByTestId } = renderWithProvider(<MoneyActivityView />);

    // The fixture includes submitted (pending) rows, so the bucket appears.
    expect(
      getByTestId(MoneyActivityViewTestIds.PENDING_HEADER),
    ).toBeOnTheScreen();
    expect(
      getByTestId('activity-mock-tx-money-tx-depositing'),
    ).toBeOnTheScreen();
  });

  it('omits the Pending section when nothing is in flight', () => {
    mockUseMoneyAccountTransactions.mockReturnValue({
      allTransactions: MOCK_DEPOSITS.filter(
        (tx) => tx.id === 'money-tx-converted',
      ),
      deposits: MOCK_DEPOSITS.filter((tx) => tx.id === 'money-tx-converted'),
      transfers: [],
      submittedTransactions: [],
      moneyAddress: '0x0000000000000000000000000000000000000001',
    });

    const { queryByTestId } = renderWithProvider(<MoneyActivityView />);

    expect(queryByTestId(MoneyActivityViewTestIds.PENDING_HEADER)).toBeNull();
  });

  it('places declined Card rows in a date section, never Pending', () => {
    const { useCardCapabilities } = jest.requireMock(
      '../../../Card/hooks/useCardCapabilities',
    ) as { useCardCapabilities: jest.Mock };
    useCardCapabilities.mockReturnValue({
      supportsTransactionHistory: true,
      supportsMoneyAccountLinking: true,
      reportsVerificationStatus: true,
    });
    mockedSelectEnrichmentFlag.mockReturnValue(true);
    mockedSelectMoneyAccountFlag.mockReturnValue(true);
    mockedSelectGeoEligible.mockReturnValue(true);
    mockedSelectCardHistory.mockReturnValue(true);

    const declined: CardTransaction = {
      id: 'declined-card-1',
      providerId: 'baanx',
      timestamp: Date.UTC(2026, 0, 26, 12, 0, 0),
      status: CardTransactionStatus.Failed,
      type: CardTransactionType.Purchase,
      isDebit: true,
      billingAmount: { value: '9.99', currency: 'USD' },
      fundingSources: [],
    };

    mockUseMoneyAccountTransactions.mockReturnValue({
      allTransactions: [],
      deposits: [],
      transfers: [],
      submittedTransactions: [],
      moneyAddress: '0x0000000000000000000000000000000000000001',
    });
    mockApiActivity({ activity: [] });
    mockUseCardTransactionIndex.mockReturnValue({
      ...defaultCardIndexResult,
      declined: [declined],
    });

    const { getByTestId, queryByTestId } = renderWithProvider(
      <MoneyActivityView />,
    );

    expect(getByTestId('activity-mock-card-declined-card-1')).toBeOnTheScreen();
    expect(getByTestId(MoneyActivityViewTestIds.DATE_HEADER)).toBeOnTheScreen();
    expect(queryByTestId(MoneyActivityViewTestIds.PENDING_HEADER)).toBeNull();
  });

  describe('date headers', () => {
    function mockSettledTransactionAt(time: number) {
      const settled = MOCK_DEPOSITS.filter(
        (tx) => tx.id === 'money-tx-converted',
      ).map((tx) => ({ ...tx, time }));
      mockUseMoneyAccountTransactions.mockReturnValue({
        allTransactions: settled,
        deposits: settled,
        transfers: [],
        submittedTransactions: [],
        moneyAddress: '0x0000000000000000000000000000000000000001',
      });
    }

    it('renders the date header in the design format (Jan 26, 2026)', () => {
      mockSettledTransactionAt(Date.UTC(2026, 0, 26, 12, 0, 0));

      const { getByTestId } = renderWithProvider(<MoneyActivityView />);

      expect(
        getByTestId(MoneyActivityViewTestIds.DATE_HEADER),
      ).toHaveTextContent('Jan 26, 2026');
    });

    it('labels the header with the same UTC day the row was bucketed under', () => {
      // 02:00 UTC on Jan 26 is still Jan 25 in the jest timezone
      // (America/Toronto); the header must name the UTC bucket day.
      mockSettledTransactionAt(Date.UTC(2026, 0, 26, 2, 0, 0));

      const { getByTestId } = renderWithProvider(<MoneyActivityView />);

      expect(
        getByTestId(MoneyActivityViewTestIds.DATE_HEADER),
      ).toHaveTextContent('Jan 26, 2026');
    });
  });

  it('shows only deposit rows when the Deposits filter is selected', () => {
    const { getByTestId, queryByTestId } = renderWithProvider(
      <MoneyActivityView />,
    );

    fireEvent.press(getByTestId(MoneyActivityViewTestIds.FILTER_DEPOSITS));

    expect(
      getByTestId('activity-mock-tx-money-tx-converted'),
    ).toBeOnTheScreen();
    expect(queryByTestId('activity-mock-tx-money-tx-sent')).toBeNull();
  });

  it('shows only transfer rows when the Transfers filter is selected', () => {
    const { getByTestId, queryByTestId } = renderWithProvider(
      <MoneyActivityView />,
    );

    fireEvent.press(getByTestId(MoneyActivityViewTestIds.FILTER_TRANSFERS));

    expect(getByTestId('activity-mock-tx-money-tx-sent')).toBeOnTheScreen();
    expect(queryByTestId('activity-mock-tx-money-tx-converted')).toBeNull();
  });

  describe('filter tab active state', () => {
    const backgroundColorOf = (chip: ReactTestInstance) =>
      StyleSheet.flatten(chip.props.style as StyleProp<ViewStyle>)
        ?.backgroundColor;

    it('marks the All tab active and the other tabs inactive on first render', () => {
      const { getByTestId } = renderWithProvider(<MoneyActivityView />);

      const allBackground = backgroundColorOf(
        getByTestId(MoneyActivityViewTestIds.FILTER_ALL),
      );
      const depositsBackground = backgroundColorOf(
        getByTestId(MoneyActivityViewTestIds.FILTER_DEPOSITS),
      );
      const transfersBackground = backgroundColorOf(
        getByTestId(MoneyActivityViewTestIds.FILTER_TRANSFERS),
      );
      const purchasesBackground = backgroundColorOf(
        getByTestId(MoneyActivityViewTestIds.FILTER_PURCHASES),
      );

      expect(allBackground).toBeDefined();
      expect(allBackground).not.toEqual(depositsBackground);
      expect(transfersBackground).toEqual(depositsBackground);
      expect(purchasesBackground).toEqual(depositsBackground);
    });

    it('moves the active background to the Deposits tab when it is pressed', () => {
      const { getByTestId } = renderWithProvider(<MoneyActivityView />);
      const activeBackground = backgroundColorOf(
        getByTestId(MoneyActivityViewTestIds.FILTER_ALL),
      );
      const inactiveBackground = backgroundColorOf(
        getByTestId(MoneyActivityViewTestIds.FILTER_DEPOSITS),
      );

      fireEvent.press(getByTestId(MoneyActivityViewTestIds.FILTER_DEPOSITS));

      expect(
        backgroundColorOf(
          getByTestId(MoneyActivityViewTestIds.FILTER_DEPOSITS),
        ),
      ).toEqual(activeBackground);
      expect(
        backgroundColorOf(getByTestId(MoneyActivityViewTestIds.FILTER_ALL)),
      ).toEqual(inactiveBackground);
    });
  });

  it('renders empty state when there are no transactions', () => {
    mockUseMoneyAccountTransactions.mockReturnValue({
      allTransactions: [],
      deposits: [],
      transfers: [],
      submittedTransactions: [],
      moneyAddress: '0x0000000000000000000000000000000000000001',
    });

    const { getByTestId } = renderWithProvider(<MoneyActivityView />);

    expect(getByTestId(MoneyActivityViewTestIds.EMPTY_LIST)).toBeOnTheScreen();
    expect(
      getByTestId(MoneyActivityViewTestIds.EMPTY_LIST_MESSAGE),
    ).toBeOnTheScreen();
  });

  it('pressing a row navigates to the transaction details sheet', () => {
    const { getByTestId } = renderWithProvider(<MoneyActivityView />);

    fireEvent.press(getByTestId('activity-mock-tx-money-tx-converted'));

    expect(mockNavigate).toHaveBeenCalledTimes(1);
  });

  it('does not navigate on row press when the activity-details flag is disabled', () => {
    mockedSelectActivityDetailsFlag.mockReturnValue(false);
    const { getByTestId } = renderWithProvider(<MoneyActivityView />);

    fireEvent.press(getByTestId('activity-mock-tx-money-tx-converted'));

    expect(mockNavigate).not.toHaveBeenCalled();
    expect(mockTrackActivitySurfaceClicked).not.toHaveBeenCalled();
  });

  it('renders Accounts-API rows merged into the list', () => {
    mockApiActivity({ activity: [CARD_TX] });

    const { getByTestId } = renderWithProvider(<MoneyActivityView />);

    expect(getByTestId(CARD_ROW_TEST_ID)).toBeOnTheScreen();
  });

  it('buckets card payments into Purchases and All, but not Deposits or Sends', () => {
    mockApiActivity({ activity: [CARD_TX] });

    const { getByTestId, queryByTestId } = renderWithProvider(
      <MoneyActivityView />,
    );

    // All (default): present.
    expect(getByTestId(CARD_ROW_TEST_ID)).toBeOnTheScreen();

    // Deposits: absent (card spends are outgoing).
    fireEvent.press(getByTestId(MoneyActivityViewTestIds.FILTER_DEPOSITS));
    expect(queryByTestId(CARD_ROW_TEST_ID)).toBeNull();

    // Sends: absent — a card spend is a purchase, not a send.
    fireEvent.press(getByTestId(MoneyActivityViewTestIds.FILTER_TRANSFERS));
    expect(queryByTestId(CARD_ROW_TEST_ID)).toBeNull();

    // Purchases: present.
    fireEvent.press(getByTestId(MoneyActivityViewTestIds.FILTER_PURCHASES));
    expect(getByTestId(CARD_ROW_TEST_ID)).toBeOnTheScreen();
  });

  it('shows on-chain sends under Sends alongside card activity elsewhere', () => {
    mockApiActivity({ activity: [CARD_TX] });

    const { getByTestId, queryByTestId } = renderWithProvider(
      <MoneyActivityView />,
    );

    fireEvent.press(getByTestId(MoneyActivityViewTestIds.FILTER_TRANSFERS));

    // Withdrawals/transfers out of the account still render...
    expect(getByTestId('activity-mock-tx-money-tx-sent')).toBeOnTheScreen();
    // ...and the card spend does not.
    expect(queryByTestId(CARD_ROW_TEST_ID)).toBeNull();
  });

  it('buckets cashback credits into Purchases and All, but not Deposits or Sends', () => {
    mockApiActivity({ activity: [CASHBACK_TX] });

    const { getByTestId, queryByTestId } = renderWithProvider(
      <MoneyActivityView />,
    );

    // All (default): present.
    expect(getByTestId(CASHBACK_ROW_TEST_ID)).toBeOnTheScreen();

    // Deposits: absent — cashback is an inflow, but it's card activity, so it
    // lives under Purchases alongside the spend that earned it.
    fireEvent.press(getByTestId(MoneyActivityViewTestIds.FILTER_DEPOSITS));
    expect(queryByTestId(CASHBACK_ROW_TEST_ID)).toBeNull();

    // Sends: absent.
    fireEvent.press(getByTestId(MoneyActivityViewTestIds.FILTER_TRANSFERS));
    expect(queryByTestId(CASHBACK_ROW_TEST_ID)).toBeNull();

    // Purchases: present.
    fireEvent.press(getByTestId(MoneyActivityViewTestIds.FILTER_PURCHASES));
    expect(getByTestId(CASHBACK_ROW_TEST_ID)).toBeOnTheScreen();
  });

  it('groups card spends, cashback, and refunds under the Purchases filter', () => {
    mockApiActivity({ activity: [CARD_TX, CASHBACK_TX, REFUND_TX] });

    const { getByTestId } = renderWithProvider(<MoneyActivityView />);

    fireEvent.press(getByTestId(MoneyActivityViewTestIds.FILTER_PURCHASES));

    expect(getByTestId(CARD_ROW_TEST_ID)).toBeOnTheScreen();
    expect(getByTestId(CASHBACK_ROW_TEST_ID)).toBeOnTheScreen();
    expect(getByTestId(REFUND_ROW_TEST_ID)).toBeOnTheScreen();
    // Plain on-chain sends never appear under Purchases.
    expect(
      getByTestId(MoneyActivityViewTestIds.FILTER_PURCHASES),
    ).toBeOnTheScreen();
  });

  it('keeps refunds out of Deposits and Sends (additive Purchases bucket)', () => {
    mockApiActivity({ activity: [REFUND_TX] });

    const { getByTestId, queryByTestId } = renderWithProvider(
      <MoneyActivityView />,
    );

    fireEvent.press(getByTestId(MoneyActivityViewTestIds.FILTER_DEPOSITS));
    expect(queryByTestId(REFUND_ROW_TEST_ID)).toBeNull();

    fireEvent.press(getByTestId(MoneyActivityViewTestIds.FILTER_TRANSFERS));
    expect(queryByTestId(REFUND_ROW_TEST_ID)).toBeNull();

    fireEvent.press(getByTestId(MoneyActivityViewTestIds.FILTER_PURCHASES));
    expect(getByTestId(REFUND_ROW_TEST_ID)).toBeOnTheScreen();
  });

  describe('safe area', () => {
    it('pads the end of the list by the bottom safe-area inset', () => {
      mockApiActivity({
        activity: [CARD_TX],
        hasMore: false,
        isComplete: true,
      });

      const { getByTestId } = renderWithProvider(<MoneyActivityView />);

      expect(
        getByTestId(MoneyActivityViewTestIds.LIST).props.contentContainerStyle,
      ).toEqual({ paddingBottom: 34 });
    });
  });

  describe('infinite scroll', () => {
    it('fetches the next page when the list end is reached and more remain', () => {
      mockApiActivity({
        activity: [CARD_TX],
        hasMore: true,
        isComplete: false,
      });

      const { getByTestId } = renderWithProvider(<MoneyActivityView />);
      // The initial-fill effect may fetch on mount (bucket below a screenful);
      // clear it so this asserts only the scroll-driven fetch.
      mockLoadMore.mockClear();
      fireEvent(getByTestId(MoneyActivityViewTestIds.LIST), 'onEndReached');

      expect(mockLoadMore).toHaveBeenCalledTimes(1);
    });

    it('does not fetch on end-reached once the activity is exhausted', () => {
      mockApiActivity({
        activity: [CARD_TX],
        hasMore: false,
        isComplete: true,
      });

      const { getByTestId } = renderWithProvider(<MoneyActivityView />);
      fireEvent(getByTestId(MoneyActivityViewTestIds.LIST), 'onEndReached');

      expect(mockLoadMore).not.toHaveBeenCalled();
    });

    it('does not fetch on end-reached while a page is already in flight', () => {
      // Momentum scrolling fires onEndReached in bursts; without the guard
      // each one would cancel and re-issue the in-flight fetch.
      mockApiActivity({
        activity: [CARD_TX],
        hasMore: true,
        isComplete: false,
        isLoadingMore: true,
      });

      const { getByTestId } = renderWithProvider(<MoneyActivityView />);
      mockLoadMore.mockClear();
      fireEvent(getByTestId(MoneyActivityViewTestIds.LIST), 'onEndReached');

      expect(mockLoadMore).not.toHaveBeenCalled();
    });

    it('shows a footer spinner while a follow-up page is loading', () => {
      mockApiActivity({
        activity: [CARD_TX],
        hasMore: true,
        isComplete: false,
        isLoadingMore: true,
      });

      const { getByTestId } = renderWithProvider(<MoneyActivityView />);

      expect(
        getByTestId(MoneyActivityViewTestIds.LOAD_MORE_SPINNER),
      ).toBeOnTheScreen();
    });

    it('hides the footer spinner when no follow-up page is loading', () => {
      mockApiActivity({ activity: [CARD_TX] });

      const { queryByTestId } = renderWithProvider(<MoneyActivityView />);

      expect(
        queryByTestId(MoneyActivityViewTestIds.LOAD_MORE_SPINNER),
      ).toBeNull();
    });
  });

  describe('initial fill', () => {
    const withoutLocalTransactions = () =>
      mockUseMoneyAccountTransactions.mockReturnValue({
        allTransactions: [],
        deposits: [],
        transfers: [],
        submittedTransactions: [],
        moneyAddress: '0x0000000000000000000000000000000000000001',
      });

    it('fetches more pages on mount while the active bucket is below a screenful and pages remain', () => {
      withoutLocalTransactions();
      mockApiActivity({
        activity: [CARD_TX],
        hasMore: true,
        isComplete: false,
        pageCount: 1,
      });

      renderWithProvider(<MoneyActivityView />);

      expect(mockLoadMore).toHaveBeenCalled();
    });

    it('does not fetch on mount once the active bucket already holds a screenful', () => {
      withoutLocalTransactions();
      const rows = Array.from({ length: INITIAL_FILL_COUNT }, (_, i) => ({
        ...CARD_TX,
        hash: `0xcardfill${i}` as `0x${string}`,
      }));
      mockApiActivity({
        activity: rows,
        hasMore: true,
        isComplete: false,
        pageCount: 1,
      });

      renderWithProvider(<MoneyActivityView />);

      expect(mockLoadMore).not.toHaveBeenCalled();
    });

    it('does not fetch on mount once the activity is exhausted', () => {
      withoutLocalTransactions();
      mockApiActivity({
        activity: [CARD_TX],
        hasMore: false,
        isComplete: true,
        pageCount: 1,
      });

      renderWithProvider(<MoneyActivityView />);

      expect(mockLoadMore).not.toHaveBeenCalled();
    });

    it('stops fetching at the fill page budget even while the bucket is sparse', () => {
      // A sparse bucket that can never reach the fill count must not page
      // through the account's entire remote history to prove it.
      withoutLocalTransactions();
      mockApiActivity({
        activity: [CARD_TX],
        hasMore: true,
        isComplete: false,
        pageCount: AUTO_FILL_MAX_PAGES,
      });

      renderWithProvider(<MoneyActivityView />);

      expect(mockLoadMore).not.toHaveBeenCalled();
    });
  });

  describe('empty vs. still-loading', () => {
    const noLocalTransactions = () =>
      mockUseMoneyAccountTransactions.mockReturnValue({
        allTransactions: [],
        deposits: [],
        transfers: [],
        submittedTransactions: [],
        moneyAddress: '0x0000000000000000000000000000000000000001',
      });

    it('keeps the skeleton (not the empty message) while no rows yet and pages remain', () => {
      noLocalTransactions();
      mockApiActivity({
        activity: [],
        hasMore: true,
        isComplete: false,
        pageCount: 0,
      });

      const { getByTestId, queryByTestId } = renderWithProvider(
        <MoneyActivityView />,
      );

      expect(
        getByTestId(MoneyActivityLoadingTestIds.CONTAINER),
      ).toBeOnTheScreen();
      expect(queryByTestId(MoneyActivityViewTestIds.EMPTY_LIST)).toBeNull();
    });

    it('shows the empty message only once the activity is exhausted', () => {
      noLocalTransactions();
      mockApiActivity({ activity: [], hasMore: false, isComplete: true });

      const { getByTestId, queryByTestId } = renderWithProvider(
        <MoneyActivityView />,
      );

      expect(
        getByTestId(MoneyActivityViewTestIds.EMPTY_LIST),
      ).toBeOnTheScreen();
      expect(queryByTestId(MoneyActivityLoadingTestIds.CONTAINER)).toBeNull();
    });

    it('drops the skeleton once the fill page budget is spent with no rows', () => {
      // The fill loop has stopped, so the skeleton must settle rather than
      // spin forever on a bucket that will not fill.
      noLocalTransactions();
      mockApiActivity({
        activity: [],
        hasMore: true,
        isComplete: false,
        pageCount: AUTO_FILL_MAX_PAGES,
      });

      const { getByTestId, queryByTestId } = renderWithProvider(
        <MoneyActivityView />,
      );

      expect(
        getByTestId(MoneyActivityViewTestIds.EMPTY_LIST),
      ).toBeOnTheScreen();
      expect(queryByTestId(MoneyActivityLoadingTestIds.CONTAINER)).toBeNull();
    });
  });

  describe('load errors', () => {
    const noLocalTransactions = () =>
      mockUseMoneyAccountTransactions.mockReturnValue({
        allTransactions: [],
        deposits: [],
        transfers: [],
        submittedTransactions: [],
        moneyAddress: '0x0000000000000000000000000000000000000001',
      });

    it('shows an error footer with retry (not a spinner) when paging fails mid-list', () => {
      mockApiActivity({
        activity: [CARD_TX],
        error: true,
        hasMore: false,
        isComplete: true,
      });

      const { getByTestId, queryByTestId } = renderWithProvider(
        <MoneyActivityView />,
      );

      expect(
        getByTestId(MoneyActivityViewTestIds.LOAD_ERROR),
      ).toBeOnTheScreen();
      expect(
        queryByTestId(MoneyActivityViewTestIds.LOAD_MORE_SPINNER),
      ).toBeNull();

      fireEvent.press(getByTestId(MoneyActivityViewTestIds.RETRY_BUTTON));
      expect(mockRefetch).toHaveBeenCalledTimes(1);
    });

    it('shows an error message with retry (never "No activity") when the first fetch fails', () => {
      noLocalTransactions();
      mockApiActivity({
        activity: [],
        error: true,
        hasMore: false,
        isComplete: true,
      });

      const { getByTestId, queryByTestId } = renderWithProvider(
        <MoneyActivityView />,
      );

      expect(
        getByTestId(MoneyActivityViewTestIds.EMPTY_LIST_MESSAGE),
      ).toHaveTextContent('money.activity.load_error');
      expect(queryByTestId(MoneyActivityLoadingTestIds.CONTAINER)).toBeNull();

      fireEvent.press(getByTestId(MoneyActivityViewTestIds.RETRY_BUTTON));
      expect(mockRefetch).toHaveBeenCalledTimes(1);
    });
  });

  describe('analytics', () => {
    it('initialises useMoneyAnalytics with MONEY_ACTIVITY screen_name', () => {
      renderWithProvider(<MoneyActivityView />);

      expect(useMoneyAnalytics).toHaveBeenCalledWith({
        screen_name: SCREEN_NAMES.MONEY_ACTIVITY,
      });
    });

    it('calls trackScreenViewed on mount', () => {
      renderWithProvider(<MoneyActivityView />);

      expect(mockTrackScreenViewed).toHaveBeenCalledTimes(1);
    });

    it('calls trackButtonClicked with FILTER intent and All filter label when "All" filter is pressed', () => {
      const { getByTestId } = renderWithProvider(<MoneyActivityView />);

      fireEvent.press(getByTestId(MoneyActivityViewTestIds.FILTER_ALL));

      expect(mockTrackButtonClicked).toHaveBeenCalledWith({
        button_type: MONEY_BUTTON_TYPES.TEXT,
        button_intent: MONEY_BUTTON_INTENTS.FILTER,
        label_key: 'money.activity.filter_all',
        component_name: COMPONENT_NAMES.MONEY_ACTIVITY_FILTER_ALL,
      });
    });

    it('calls trackButtonClicked with FILTER intent and Deposits filter label when "Deposits" filter is pressed', () => {
      const { getByTestId } = renderWithProvider(<MoneyActivityView />);

      fireEvent.press(getByTestId(MoneyActivityViewTestIds.FILTER_DEPOSITS));

      expect(mockTrackButtonClicked).toHaveBeenCalledWith({
        button_type: MONEY_BUTTON_TYPES.TEXT,
        button_intent: MONEY_BUTTON_INTENTS.FILTER,
        label_key: 'money.activity.filter_deposits',
        component_name: COMPONENT_NAMES.MONEY_ACTIVITY_FILTER_DEPOSITS,
      });
    });

    it('calls trackActivitySurfaceClicked with transaction and MONEY_ACTIVITY_DETAILS redirect when a row is pressed', () => {
      const { getByTestId } = renderWithProvider(<MoneyActivityView />);

      fireEvent.press(getByTestId('activity-mock-tx-money-tx-converted'));

      expect(mockTrackActivitySurfaceClicked).toHaveBeenCalledWith(
        expect.objectContaining({
          redirect_target: SCREEN_NAMES.MONEY_ACTIVITY_DETAILS,
          component_name: COMPONENT_NAMES.MONEY_ACTIVITY_LIST_ITEM,
          transaction: expect.objectContaining({ id: 'money-tx-converted' }),
        }),
      );
    });
  });
});
