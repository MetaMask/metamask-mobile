import '../../../../tests/component-view/mocks';
/**
 * Component View tests for ActivityList.
 *
 * Mirrors (partial): tests/smoke/wallet/incoming-transactions.spec.ts
 * — local TransactionController outgoing rows; accounts API for incoming/outgoing API paths.
 */
import { fireEvent, waitFor, within } from '@testing-library/react-native';
import Routes from '../../../constants/navigation/Routes';
import { describeForPlatforms } from '../../../../tests/component-view/platform';
import {
  buildActivityCvPerpsOverviewEngineSeed,
  buildConfirmedLocalSendTransaction,
  buildPendingLocalSendTransaction,
  initialStateActivityWithLocalTransactions,
  initialStateActivityWithAccountsApi,
  initialStateActivityWithPerpsDetails,
  ACTIVITY_CV_ACCOUNT,
} from '../../../../tests/component-view/presets/activity';
import {
  ActivityTypeFilter,
  // eslint-disable-next-line import-x/no-restricted-paths -- TODO(ADR-0020): route-isolation backlog
} from '../ActivityScreen/types';
import Engine from '../../../core/Engine';
import { strings } from '../../../../locales/i18n';
import {
  setupAccountsTransactionsApiMock,
  clearAccountsTransactionsApiMocks,
} from '../../../../tests/component-view/api-mocking/accounts-transactions';
import {
  renderActivityListView,
  renderActivityListViewWithRoutes,
} from '../../../../tests/component-view/renderers/activity';
import { getRouteProbeTestId } from '../../../../tests/component-view/render';
import {
  ActivityListSelectorsIDs,
  activityListRowItemTestId,
  activityListRowPendingSpinnerTestId,
  activityListRowSubtitleTestId,
  activityListRowTitleTestId,
} from './ActivityList.testIds';

const ACTIVITY_CV_RECIPIENT = '0x80181d3ba89220cdb80234fc7aa19d5cc56229cc';

// Activity rows hydrate through a chain of adapter and template reads that
// starts once the transactions land, so waiting for the loading indicator to
// clear or a specific row to appear regularly outlasts the 5s default on a
// loaded CV shard.
const ACTIVITY_LOAD_TIMEOUT_MS = 10000;

describeForPlatforms('ActivityList', () => {
  beforeEach(() => {
    // Configured EVM networks start the accounts history query. Local rows stay
    // unmounted while that query is loading, so answer it before render.
    setupAccountsTransactionsApiMock([]);
  });

  afterEach(() => {
    clearAccountsTransactionsApiMocks();
  });

  it('shows pending and confirmed local rows then opens transaction details from a confirmed row', async () => {
    const pendingRowIndex = 1;
    const confirmedRowIndex = 3;
    const pendingTransaction = buildPendingLocalSendTransaction();
    const state = initialStateActivityWithLocalTransactions([
      buildConfirmedLocalSendTransaction(),
      pendingTransaction,
    ]).build();

    const { findByTestId, queryByTestId } = renderActivityListViewWithRoutes({
      state,
      extraRoutes: [{ name: Routes.ACTIVITY_DETAILS }],
    });

    await waitFor(
      () => {
        expect(
          queryByTestId(ActivityListSelectorsIDs.LOADING_INDICATOR),
        ).toBeNull();
      },
      { timeout: ACTIVITY_LOAD_TIMEOUT_MS },
    );

    const pendingRow = await findByTestId(
      activityListRowItemTestId(pendingRowIndex),
    );
    const pendingScope = within(pendingRow);

    expect(pendingScope.getByText('Sending ETH')).toBeOnTheScreen();
    expect(
      pendingScope.getByTestId(
        activityListRowPendingSpinnerTestId(pendingTransaction.hash as string),
        { includeHiddenElements: true },
      ),
    ).toBeOnTheScreen();
    expect(
      pendingScope.getByTestId(
        activityListRowSubtitleTestId(pendingTransaction.hash as string),
      ),
    ).toHaveTextContent('To: 0x80181...229cC');

    const confirmedRow = await findByTestId(
      activityListRowItemTestId(confirmedRowIndex),
    );
    const confirmedScope = within(confirmedRow);

    expect(confirmedScope.getByText('Sent ETH')).toBeOnTheScreen();
    expect(confirmedScope.getByText('-1 ETH')).toBeOnTheScreen();

    fireEvent.press(confirmedRow);

    expect(
      await findByTestId(getRouteProbeTestId(Routes.ACTIVITY_DETAILS)),
    ).toBeOnTheScreen();
  });
});

describeForPlatforms('ActivityList — accounts API transactions', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  afterEach(() => {
    clearAccountsTransactionsApiMocks();
  });

  it('displays incoming native transfer from another account via accounts API', async () => {
    const incomingHash = '0xactivitycvincomingapi';
    setupAccountsTransactionsApiMock([
      {
        hash: incomingHash,
        timestamp: new Date().toISOString(),
        chainId: 1,
        from: ACTIVITY_CV_RECIPIENT,
        to: ACTIVITY_CV_ACCOUNT,
        value: '1230000000000000000',
        valueTransfers: [],
        isError: false,
        transactionCategory: 'STANDARD',
      },
    ]);

    const state = initialStateActivityWithAccountsApi().build();
    const { findByTestId } = renderActivityListView({ state });

    const incomingTitle = await waitFor(
      () => findByTestId(activityListRowTitleTestId(incomingHash)),
      { timeout: ACTIVITY_LOAD_TIMEOUT_MS },
    );

    expect(incomingTitle).toHaveTextContent('Received ETH');
    expect(
      await findByTestId(activityListRowSubtitleTestId(incomingHash)),
    ).toHaveTextContent('From: 0x80181...229cC');
  });

  it('displays outgoing native transfer via accounts API', async () => {
    const outgoingHash = '0xactivitycvoutgoingapi';
    setupAccountsTransactionsApiMock([
      {
        hash: outgoingHash,
        timestamp: new Date().toISOString(),
        chainId: 1,
        from: ACTIVITY_CV_ACCOUNT,
        to: ACTIVITY_CV_RECIPIENT,
        value: '1230000000000000000',
        valueTransfers: [],
        isError: false,
        transactionCategory: 'STANDARD',
      },
    ]);

    const state = initialStateActivityWithAccountsApi().build();
    const { findByTestId } = renderActivityListView({ state });

    const outgoingTitle = await waitFor(
      () => findByTestId(activityListRowTitleTestId(outgoingHash)),
      { timeout: ACTIVITY_LOAD_TIMEOUT_MS },
    );

    expect(outgoingTitle).toHaveTextContent('Sent ETH');
    expect(
      await findByTestId(activityListRowSubtitleTestId(outgoingHash)),
    ).toHaveTextContent('To: 0x80181...229cC');
  });
});

describeForPlatforms('ActivityList — perps and EVM dedup', () => {
  afterEach(() => {
    clearAccountsTransactionsApiMocks();
  });

  it('shows one row under the All filter when an Accounts API tx shares the ledger deposit hash', async () => {
    const hash = `0x${'b'.repeat(64)}`;
    const seed = buildActivityCvPerpsOverviewEngineSeed();
    const deposit = {
      ...seed.userHistory[0],
      txHash: hash,
      providerId: 'hyperliquid',
    };
    const perpsController = Engine.context.PerpsController as unknown as {
      getActiveProvider: jest.Mock;
      getActiveProviderOrNull: jest.Mock;
      getOrderFills: jest.Mock;
      getOrders: jest.Mock;
      getFunding: jest.Mock;
    };
    const provider = {
      ping: jest.fn().mockResolvedValue(true),
      getUserHistory: jest.fn().mockResolvedValue([deposit]),
      getFunding: jest.fn().mockResolvedValue(seed.funding),
      getOrderFills: jest.fn().mockResolvedValue(seed.fills),
    };
    perpsController.getActiveProvider.mockReturnValue(provider);
    perpsController.getActiveProviderOrNull.mockReturnValue(provider);
    perpsController.getOrderFills.mockResolvedValue(seed.fills);
    perpsController.getOrders.mockResolvedValue(seed.orders);
    perpsController.getFunding.mockResolvedValue(seed.funding);

    setupAccountsTransactionsApiMock([
      {
        hash,
        timestamp: new Date().toISOString(),
        chainId: 42161,
        from: ACTIVITY_CV_ACCOUNT,
        to: ACTIVITY_CV_ACCOUNT,
        value: '0',
        valueTransfers: [],
        isError: false,
        transactionCategory: 'STANDARD',
      },
    ]);

    try {
      const { findByTestId, queryByTestId } = renderActivityListView({
        state: initialStateActivityWithPerpsDetails().build(),
        typeFilter: ActivityTypeFilter.All,
      });

      expect(
        await findByTestId(activityListRowTitleTestId(hash)),
      ).toHaveTextContent(
        strings('transactions.activity_perps_account_funded'),
      );
      expect(
        queryByTestId(
          activityListRowTitleTestId(`deposit-hyperliquid-${deposit.id}`),
        ),
      ).toBeNull();
    } finally {
      perpsController.getActiveProviderOrNull.mockReturnValue(null);
      perpsController.getOrderFills.mockResolvedValue([]);
      perpsController.getOrders.mockResolvedValue([]);
      perpsController.getFunding.mockResolvedValue([]);
    }
  });
});
