/**
 * Component view tests for PredictPositionsView.
 *
 * Run with: yarn jest -c jest.config.view.js PredictPositionsView.view.test --runInBand --silent --coverage=false
 */
import '../../../../../../tests/component-view/mocks';
import Engine from '../../../../../../app/core/Engine';
import {
  renderPredictPositionsView,
  renderPredictPositionsViewWithRoutes,
} from '../../../../../../tests/component-view/renderers/predictPositions';
import { getRouteProbeTestId } from '../../../../../../tests/component-view/render';
import { act, fireEvent, waitFor } from '@testing-library/react-native';
import { AccessibilityInfo, SectionList } from 'react-native';
import { strings } from '../../../../../../locales/i18n';
import Routes from '../../../../../constants/navigation/Routes';
import {
  getPredictPositionsHistoryListSelector,
  PredictPositionSelectorsIDs,
  PredictPositionsEmptySelectorsIDs,
  PredictPositionsViewSelectorsIDs,
} from '../../Predict.testIds';
import {
  PredictActivity,
  type PredictActivityPage,
  PredictPosition,
  PredictPositionStatus,
} from '../../types';
import { PredictEventValues } from '../../constants/eventNames';
import { PREDICT_TRANSACTIONS_VIEW_TEST_IDS } from '../PredictTransactionsView/PredictTransactionsView.testIds';

const HISTORY_WITH_PORTFOLIO = {
  initialParams: { initialTab: 'history' },
  overrides: {
    engine: {
      backgroundState: {
        RemoteFeatureFlagController: {
          remoteFeatureFlags: {
            predictPortfolio: { enabled: true, minimumVersion: '0.0.1' },
          },
        },
      },
    },
  },
};

const createPosition = (
  id: string,
  overrides: Partial<PredictPosition> = {},
): PredictPosition => ({
  amount: 10,
  avgPrice: 1,
  cashPnl: 0,
  claimable: false,
  currentValue: 20,
  endDate: '2026-01-01T00:00:00Z',
  icon: 'https://example.com/icon.png',
  id,
  initialValue: 20,
  marketId: `market-${id}`,
  outcome: 'Yes',
  outcomeId: `outcome-${id}`,
  outcomeIndex: 0,
  outcomeTokenId: `token-${id}`,
  percentPnl: 0,
  price: 1,
  providerId: 'polymarket',
  size: 10,
  status: PredictPositionStatus.OPEN,
  title: `Market ${id}`,
  ...overrides,
});

const OPEN_GAIN_POSITION = createPosition('france', {
  currentValue: 24,
  initialValue: 20,
  percentPnl: 20,
  title: 'Will France win the 2026 FIFA World Cup?',
});

const OPEN_LOSS_POSITION = createPosition('europe', {
  currentValue: 9,
  initialValue: 10,
  percentPnl: -10,
  title: 'Will Europe win the 2026 FIFA World Cup?',
});

const CLAIMABLE_POSITION = createPosition('claimable', {
  claimable: true,
  currentValue: 4.5,
  initialValue: 3,
  percentPnl: 50,
  status: PredictPositionStatus.WON,
  title: 'Will Finland win Eurovision?',
});

const CLOSED_LOST_POSITION = createPosition('lost', {
  currentValue: 0,
  initialValue: 1,
  percentPnl: -100,
  status: PredictPositionStatus.LOST,
  title: 'Bitcoin Up or Down on May 1?',
});

const ACTIVITY: PredictActivity = {
  id: 'activity-1',
  providerId: 'polymarket',
  title: 'Prediction lost',
  outcome: 'USA',
  icon: 'https://example.com/activity.png',
  entry: {
    type: 'buy',
    amount: 40,
    price: 0.4,
    timestamp: Math.floor(Date.now() / 1000),
    marketId: 'history-market',
    outcomeId: 'history-outcome',
    outcomeTokenId: 1,
  },
};

const mockPredictData = ({
  activity = [],
  balance = 0,
  positions = [],
}: {
  activity?: PredictActivity[];
  balance?: number;
  positions?: PredictPosition[];
}) => {
  (Engine.context.PredictController.getActivity as jest.Mock).mockResolvedValue(
    {
      activities: activity,
      nextCursor: undefined,
    },
  );
  (Engine.context.PredictController.getBalance as jest.Mock).mockResolvedValue(
    balance,
  );
  (
    Engine.context.PredictController.getPositions as jest.Mock
  ).mockResolvedValue(positions);
};

describe('PredictPositionsView component view', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockPredictData({});
  });

  it('shows active positions with rewards after portfolio data loads', async () => {
    mockPredictData({
      balance: 250,
      positions: [OPEN_GAIN_POSITION, CLAIMABLE_POSITION, CLOSED_LOST_POSITION],
    });
    const { findByText, findByTestId, queryByText } =
      renderPredictPositionsView();

    expect(await findByText(OPEN_GAIN_POSITION.title)).toBeOnTheScreen();

    expect(await findByText('$250.00')).toBeOnTheScreen();
    expect(await findByText('+$4.00 (+20%)')).toBeOnTheScreen();
    expect(await findByText('Claim $4.50')).toBeOnTheScreen();
    expect(
      await findByTestId(PredictPositionSelectorsIDs.CURRENT_POSITION_CARD),
    ).toBeOnTheScreen();
    expect(queryByText(CLAIMABLE_POSITION.title)).not.toBeOnTheScreen();
    expect(queryByText(CLOSED_LOST_POSITION.title)).not.toBeOnTheScreen();
  });

  it('shows active positions without rewards when there are no claimable winnings', async () => {
    mockPredictData({
      balance: 100,
      positions: [OPEN_LOSS_POSITION],
    });
    const { findByText, queryByTestId } = renderPredictPositionsView();

    expect(await findByText(OPEN_LOSS_POSITION.title)).toBeOnTheScreen();

    expect(await findByText('$100.00')).toBeOnTheScreen();
    expect(await findByText('-$1.00 (-10%)')).toBeOnTheScreen();
    expect(
      queryByTestId(PredictPositionsViewSelectorsIDs.CLAIM_CTA),
    ).not.toBeOnTheScreen();
  });

  it('navigates from the active empty state back to browse markets', async () => {
    mockPredictData({});
    const { findByTestId } = renderPredictPositionsViewWithRoutes({
      extraRoutes: [{ name: Routes.PREDICT.MARKET_LIST }],
    });

    expect(
      await findByTestId(PredictPositionsEmptySelectorsIDs.CONTAINER),
    ).toBeOnTheScreen();

    fireEvent.press(
      await findByTestId(PredictPositionsEmptySelectorsIDs.BROWSE_MARKETS_CTA),
    );

    expect(
      await findByTestId(getRouteProbeTestId(Routes.PREDICT.MARKET_LIST)),
    ).toBeOnTheScreen();
  });

  it('switches to history and renders activity through the history wrapper', async () => {
    const trackPositionsTabViewedSpy = jest.spyOn(
      Engine.context.PredictController,
      'trackPositionsTabViewed',
    );
    mockPredictData({
      activity: [ACTIVITY],
      positions: [OPEN_GAIN_POSITION],
    });
    const { findByText, findByTestId } = renderPredictPositionsView();

    expect(await findByText(OPEN_GAIN_POSITION.title)).toBeOnTheScreen();

    fireEvent.press(
      await findByTestId(PredictPositionsViewSelectorsIDs.HISTORY_TAB),
    );

    expect(await findByText('Predicted')).toBeOnTheScreen();
    expect(await findByText(ACTIVITY.title as string)).toBeOnTheScreen();
    await waitFor(() => {
      expect(trackPositionsTabViewedSpy).toHaveBeenCalledWith({
        entryPoint: PredictEventValues.ENTRY_POINT.HOMEPAGE_POSITIONS,
        openPositionsCount: 1,
        claimablePositionsCount: 0,
        hasClaimableWinnings: false,
        predictScreen:
          PredictEventValues.PREDICT_SCREEN.PREDICT_POSITIONS_SCREEN,
        predictFeedTab: PredictEventValues.PREDICT_FEED_TAB.HISTORY,
      });
    });
  });

  it('announces a refresh failure when the claim-pending positions cannot be refreshed', async () => {
    jest
      .mocked(AccessibilityInfo.isScreenReaderEnabled)
      .mockResolvedValueOnce(true);
    mockPredictData({ activity: [ACTIVITY], positions: [CLAIMABLE_POSITION] });
    const view = renderPredictPositionsView(HISTORY_WITH_PORTFOLIO);
    await view.findByTestId(
      getPredictPositionsHistoryListSelector.claimPendingRow(
        CLAIMABLE_POSITION.id,
      ),
    );
    const getRefreshControl = () =>
      view.UNSAFE_getByType(SectionList).props.refreshControl;
    await waitFor(() => expect(getRefreshControl()?.props.enabled).toBe(true));
    jest
      .mocked(Engine.context.PredictController.getPositions)
      .mockRejectedValueOnce(new Error('Positions request timed out'));

    await act(async () => {
      getRefreshControl().props.onRefresh();
    });

    await waitFor(() => {
      expect(
        AccessibilityInfo.announceForAccessibility,
      ).toHaveBeenLastCalledWith(strings('predict.error.description_short'));
    });
  });

  it('completes a History refresh when the last claim-pending row disappears first', async () => {
    jest
      .mocked(AccessibilityInfo.isScreenReaderEnabled)
      .mockResolvedValueOnce(true);
    mockPredictData({ positions: [CLAIMABLE_POSITION] });
    const view = renderPredictPositionsView(HISTORY_WITH_PORTFOLIO);
    const rowId = getPredictPositionsHistoryListSelector.claimPendingRow(
      CLAIMABLE_POSITION.id,
    );
    await view.findByTestId(rowId);
    const getRefreshControl = () =>
      view.UNSAFE_getByType(SectionList).props.refreshControl;
    await waitFor(() => {
      expect(
        view.queryByTestId(
          PREDICT_TRANSACTIONS_VIEW_TEST_IDS.FOOTER_ACTIVITY_INDICATOR,
        ),
      ).not.toBeOnTheScreen();
      expect(getRefreshControl()?.props.enabled).toBe(true);
    });
    // The app's ES2022 library target does not include Promise.withResolvers.
    let finishActivity!: (page: PredictActivityPage) => void;
    const activity = new Promise<PredictActivityPage>((resolve) => {
      finishActivity = resolve;
    });
    jest
      .mocked(Engine.context.PredictController.getActivity)
      .mockReturnValueOnce(activity);
    jest
      .mocked(Engine.context.PredictController.getPositions)
      .mockResolvedValueOnce([]);

    await act(async () => {
      getRefreshControl().props.onRefresh();
    });
    await waitFor(() => {
      expect(view.queryByTestId(rowId)).not.toBeOnTheScreen();
      expect(getRefreshControl().props.refreshing).toBe(true);
    });

    await act(async () => {
      finishActivity({ activities: [], nextCursor: undefined });
    });

    expect(getRefreshControl().props.refreshing).toBe(false);
    expect(AccessibilityInfo.announceForAccessibility).toHaveBeenLastCalledWith(
      strings('common.updated'),
    );
  });

  it('uses the shared empty state for empty history and navigates to browse markets', async () => {
    mockPredictData({});
    const { findByTestId } = renderPredictPositionsViewWithRoutes({
      initialParams: { initialTab: 'history' },
      extraRoutes: [{ name: Routes.PREDICT.MARKET_LIST }],
    });

    expect(
      await findByTestId(PredictPositionsEmptySelectorsIDs.CONTAINER),
    ).toBeOnTheScreen();

    fireEvent.press(
      await findByTestId(PredictPositionsEmptySelectorsIDs.BROWSE_MARKETS_CTA),
    );

    expect(
      await findByTestId(getRouteProbeTestId(Routes.PREDICT.MARKET_LIST)),
    ).toBeOnTheScreen();
  });

  it('navigates to the Predict market list when the user presses back from the root positions screen', async () => {
    mockPredictData({});
    const { findByTestId } = renderPredictPositionsViewWithRoutes({
      extraRoutes: [{ name: Routes.PREDICT.MARKET_LIST }],
    });

    await findByTestId(PredictPositionsViewSelectorsIDs.CONTAINER);

    fireEvent.press(
      await findByTestId(PredictPositionsViewSelectorsIDs.BACK_BUTTON),
    );

    expect(
      await findByTestId(getRouteProbeTestId(Routes.PREDICT.MARKET_LIST)),
    ).toBeOnTheScreen();
  });
});
