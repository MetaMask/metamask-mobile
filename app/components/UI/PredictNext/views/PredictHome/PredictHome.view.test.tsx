import '../../../../../../tests/component-view/mocks';
import {
  renderPredictNext,
  mockPayDepositLaunch,
  waitForDepositSheetClosed,
} from '../../../../../../tests/component-view/renderers/predictNext';
import {
  createComponentViewQueryClient,
  getRouteProbeTestId,
} from '../../../../../../tests/component-view/render';
import {
  restoreFetchPath,
  stubFetchPath,
} from '../../../../../../tests/component-view/api-mocking/fetchStub';
import { act, fireEvent, waitFor, within } from '@testing-library/react-native';
import { AccessibilityInfo } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import type NetInfoMock from '../../../../../__mocks__/@react-native-community/netinfo';
import { lightTheme } from '@metamask/design-tokens';
import Clipboard from '@react-native-clipboard/clipboard';
import { focusManager, onlineManager } from '@tanstack/react-query';
import Engine from '../../../../../core/Engine';
import { BASE_DEPOSIT_NETWORK } from '../../config/depositEnvironment';
import Routes from '../../../../../constants/navigation/Routes';
import { KalshiOnboardingClient } from '../../adapters/remote/KalshiOnboardingClient';
import { KALSHI_VENUE_ID } from '../../adapters/remote/KalshiRemoteAdapter';
import { formatGameStartShort } from '../../events/game';
import { PredictVenueSelectorTestIds } from '../../venueSelection';
import { PredictHomeTestIds } from './PredictHome.testIds';
import { FLOATING_HEADER_FADE_TEST_ID } from '../../../../../component-library/components-temp/HeaderGlass/HeaderGlass';
import { PredictEventScreenTestIds } from '../PredictEvent/PredictEventScreen.testIds';
import { EventMarketListTestIds } from '../PredictEvent/internal/EventMarketList.testIds';
import { EventMarketLayoutSectionTestIds } from '../PredictEvent/internal/EventMarketLayoutSection.testIds';
import { PredictOrderFlowTestIds } from '../PredictOrderFlow/internal/PredictOrderFlow.testIds';
import { PredictWithdrawFlowTestIds } from '../PredictWithdrawFlow/internal/PredictWithdrawFlow.testIds';
import { PredictFeedScreenTestIds } from '../PredictFeedScreen/PredictFeedScreen.testIds';
import { PredictPortfolioScreenTestIds } from '../PredictPortfolio/PredictPortfolioScreen.testIds';
import { PredictDepositScreenTestIds } from '../PredictDeposit/PredictDepositScreen.testIds';
import { PredictSearchScreenTestIds } from '../PredictSearch/PredictSearchScreen.testIds';
import awaitingTransferDeposit from '../../contracts/v1/fixtures/funding-contract/awaiting-transfer.json';
import cancelledDeposit from '../../contracts/v1/fixtures/funding-contract/cancelled.json';
import creditedDeposit from '../../contracts/v1/fixtures/funding-contract/credited.json';
import needsReviewDeposit from '../../contracts/v1/fixtures/funding-contract/needs-review.json';
import transferReportedDeposit from '../../contracts/v1/fixtures/funding-contract/transfer-reported.json';
import {
  DEFAULT_DEPOSIT_TX_HASH,
  makeDepositTransferTx,
  makeFailedDeposit,
} from '../../funding/deposit/testUtils';
import {
  DEPOSIT_TEST_SUBJECT,
  depositTestFeatureFlags,
  signTestDeposit,
} from '../../funding/deposit/depositSignature.testUtils';
import { parsePredictDepositOperation } from '../../contracts/v1/funding';
import { encodeUsdcTransfer } from '../../funding/deposit/usdcTransfer';
import {
  clearAllSessionDepositTransfers,
  recordSessionDepositTransfer,
} from '../../funding';
import { strings } from '../../../../../../locales/i18n';
import { PredictError, PredictErrorCode } from '../../errors';
import { POLYMARKET_STATIC_VENUE_CATALOG } from '../../config/venueCatalogs';
import { KALSHI_STATIC_VENUE_CATALOG } from '../../contracts/v1/fixtures/kalshiVenueCatalog';
import type {
  PredictAmount,
  PredictDecimal,
  PredictEntityId,
  PredictEvent,
  PredictFeedId,
  PredictHex,
  PredictTimestamp,
  PredictVenueId,
} from '../../types';
// eslint-disable-next-line import-x/no-namespace -- spy on named Home shell and card exports
import * as PredictEventCardModule from '../../events/cards/PredictEventCard';
// eslint-disable-next-line import-x/no-namespace -- spy on named game card projection export
import * as GameCardProjectionModule from '../../events/cards/internal/createGameCardProjection';
// eslint-disable-next-line import-x/no-namespace -- spy on named BalanceSummary export
import * as BalanceSummaryModule from './internal/BalanceSummary';
// eslint-disable-next-line import-x/no-namespace -- spy on named PortfolioActions export
import * as PortfolioActionsModule from './internal/PortfolioActions';
import {
  NCAA_FEED_SCREEN_ID,
  NFL_FEED_SCREEN_ID,
  POLITICS_FEED_SCREEN_ID,
} from '../../navigation/feedScreens';
import {
  composePredictNextFundingService,
  composePredictNextPortfolioTrading,
  configurePredictNextCatalog,
  configurePredictNextFeeds,
  expectPredictNextGameCard,
  expectPredictNextSmallGameCard,
  feedScreenTabLabels,
  makePredictNextEvent,
  makePredictNextGameEvent,
  makePredictNextPosition,
  makePredictNextSummary,
  makePredictNextTrade,
  messengerCall,
  mockPredictNextMessenger,
  ncaaEvents,
  nflEvents,
  politicsEvents,
  PREDICT_NEXT_FEED_IDS,
  publishPredictNextDepositStatus,
  publishPredictNextGameLiveUpdate,
  publishPredictNextQuoteUpdate,
  resetPredictNextCatalog,
  routePredictPortfolioServicesTo,
  waitForPredictFeedQueries,
} from '../../../../../../tests/component-view/fixtures/predictNext';

const {
  nflGames: NFL_GAMES_FEED_ID,
  ncaaGames: NCAA_GAMES_FEED_ID,
  politicsTrump: POLITICS_TRUMP_FEED_ID,
} = PREDICT_NEXT_FEED_IDS;

const netInfoMock = NetInfo as unknown as typeof NetInfoMock;

/** The zero-delay flush that yields the event loop between reads, so the real
 * timer behind an awaited event can fire within one of them and React's act
 * queue drains at each yield; a stalled worker slows the yield and delays the
 * deadline's check, never firing the timer early. */
const flushEventLoop = async (): Promise<void> => {
  await new Promise<void>((resolve) => {
    setTimeout(resolve, 0);
  });
};

/** React reads this global to decide whether updates must run inside `act`;
 * with it on, a timer's update is queued for the act scope instead of
 * rendering. RTL's own waitFor and findBy suspend it for the duration of the
 * wait (wrapAsync), so the helpers below do the same around their flush
 * loops. */
const reactActEnvironment = globalThis as unknown as Record<
  string,
  boolean | undefined
>;

const getReactActEnvironment = (): boolean =>
  reactActEnvironment.IS_REACT_ACT_ENVIRONMENT === true;

const setReactActEnvironment = (enabled: boolean): void => {
  reactActEnvironment.IS_REACT_ACT_ENVIRONMENT = enabled;
};

/**
 * Waits until `count()` passes the value captured at arming. The act
 * environment is suspended for the wait (as RTL's own waitFor does), so the
 * real timer behind the event can render and dispatch normally, and the event
 * loop is flushed between reads so that timer can fire. `timeoutMs` is a hang
 * alarm, not a budget: the flush loop, not the clock, drives the wait.
 */
const waitForPredictEvent = async (
  count: () => number,
  event: string,
  timeoutMs = 15000,
): Promise<void> => {
  const baseline = count();
  const previousActEnvironment = getReactActEnvironment();
  setReactActEnvironment(false);
  try {
    const deadline = Date.now() + timeoutMs;
    while (count() <= baseline && Date.now() < deadline) {
      await flushEventLoop();
    }
  } finally {
    setReactActEnvironment(previousActEnvironment);
  }
  if (count() <= baseline) {
    throw new Error(
      `Timed out after ${timeoutMs}ms waiting for a ${event}. Check that the action before this wait triggers it and that no await lands between it and this wait.`,
    );
  }
  // The event fired outside act, so one act-wrapped flush commits the state
  // change and its passive effects before the reads that follow.
  await act(async () => {
    await flushEventLoop();
  });
};

/**
 * Waits until the query matching `queryKey` (prefix match, as
 * `QueryCache#findAll` does) has settled in `queryClient` — `status` is no
 * longer `pending` and `fetchStatus` is `idle`. The act environment is
 * suspended for the wait (as RTL's own waitFor does), so updates that start
 * or settle the query render normally, and the event loop is flushed between
 * reads. A settled query means its data reached the mounted observers; the
 * final act flush commits the render that data drives before the test asserts
 * synchronously, instead of racing a `findBy*` wall-clock budget against a
 * cold or loaded Jest worker. `timeoutMs` is a hang alarm, not a budget.
 */
const waitForPredictQuerySettled = async (
  queryClient: ReturnType<typeof createComponentViewQueryClient>,
  queryKey: readonly unknown[],
  timeoutMs = 15000,
): Promise<void> => {
  const queryCache = queryClient.getQueryCache();
  const hasSettled = (): boolean =>
    queryCache
      .findAll({ queryKey })
      .some(
        ({ state }) =>
          state.status !== 'pending' && state.fetchStatus === 'idle',
      );

  const previousActEnvironment = getReactActEnvironment();
  setReactActEnvironment(false);
  try {
    const deadline = Date.now() + timeoutMs;
    while (!hasSettled() && Date.now() < deadline) {
      await flushEventLoop();
    }
  } finally {
    setReactActEnvironment(previousActEnvironment);
  }
  if (!hasSettled()) {
    throw new Error(
      `Timed out after ${timeoutMs}ms waiting for the query ${queryKey.join(':')} to settle. Check that the action before this wait triggers it and that no await lands between it and this wait.`,
    );
  }
  // One act-wrapped flush commits the render the settled data drives before
  // the synchronous reads that follow.
  await act(async () => {
    await flushEventLoop();
  });
};

/** The pagination dots are hidden from screen readers. */
const HIDDEN = { includeHiddenElements: true };

const STARTS_AT = '2026-11-15T18:00:00Z';
const scheduledGame = (
  id: string,
  away: string,
  home: string,
  competition: string,
  askPrices?: { away: string; home: string },
) =>
  makePredictNextGameEvent(id, away, home, competition, {
    status: 'scheduled',
    startsAt: STARTS_AT,
    askPrices,
  });
/**
 * Scheduled NFL Games after the two live fixture Games. The NFL read keeps
 * six, so `nfl-7` never shows.
 */
const MORE_NFL_EVENTS = [
  scheduledGame('nfl-3', 'Bills', 'Rams', 'NFL'),
  scheduledGame('nfl-4', 'Chiefs', 'Broncos', 'NFL', {
    away: '0.55',
    home: '0.45',
  }),
  scheduledGame('nfl-5', 'Bears', 'Lions', 'NFL'),
  scheduledGame('nfl-6', 'Jets', 'Giants', 'NFL'),
  scheduledGame('nfl-7', 'Eagles', 'Cowboys', 'NFL'),
];
const MORE_NCAA_EVENTS = [scheduledGame('ncaa-3', 'Clemson', 'Duke', 'NCAAF')];
/** Enough Games for both rows: Trending takes five, Sports the next three. */
const configureFullHomeFeeds = () =>
  configurePredictNextFeeds({
    nfl: [...nflEvents, ...MORE_NFL_EVENTS],
    ncaa: [...ncaaEvents, ...MORE_NCAA_EVENTS],
  });
const TRENDING_EVENT_IDS = ['nfl-1', 'nfl-2', 'ncaa-1', 'ncaa-2', 'nfl-3'];
const SPORTS_EVENT_IDS = ['nfl-4', 'nfl-5', 'nfl-6'];

/** The Event ids of the cards in a row, in display order. */
const rowEventIds = (row: Parameters<typeof within>[0]) =>
  within(row)
    .getAllByTestId(/^predict-next-event-kalshi-/)
    .map((card) =>
      String(card.props.testID).replace('predict-next-event-kalshi-', ''),
    );
const eventIdsOf = (events: readonly PredictEvent[]) =>
  events.map((event) => event.id);
/** The test ids of the portfolio actions, in display order. */
const portfolioActionOrder = (view: {
  getByTestId: (id: string) => Parameters<typeof within>[0];
}) =>
  within(view.getByTestId(PredictHomeTestIds.ACTIONS))
    .getAllByRole('button')
    .map((action) => String(action.props.testID));
/** The messenger calls to one action, in call order. */
const callsTo = (action: string) =>
  messengerCall.mock.calls.filter(([name]) => name === action);
/** Every Feed read, or only the reads of one Feed. */
const feedCalls = (feedId?: PredictFeedId) =>
  callsTo('PredictMarketDataService:getFeed').filter(
    ([, , id]) => feedId === undefined || id === feedId,
  );
/** Every Event id the live-data service was asked to watch, in call order. */
const watchedEventIds = () =>
  callsTo('PredictLiveDataService:watchEvents').flatMap(
    ([, , ids]: [string, string, PredictEntityId[]]) => ids,
  );

const renderTradingHome = (): ReturnType<typeof renderPredictNext> => {
  jest
    .spyOn(KalshiOnboardingClient.prototype, 'getStatus')
    .mockResolvedValue({ state: 'active' });
  return renderPredictNext(false, {
    kalshiAccount: {
      step: 'decision',
      status: 'approved',
      canReadStatus: true,
      onboardingStatus: 'active',
    },
  });
};

describe('PredictHome', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    configurePredictNextFeeds();
  });

  afterEach(() => {
    clearAllSessionDepositTransfers();
    Engine.context.TransactionController.state.transactions = [];
    jest.restoreAllMocks();
    onlineManager.setOnline(true);
  });

  it('loads the portfolio value, with no PnL line without open Positions, without blocking Feeds', async () => {
    const view = renderPredictNext();

    expect(
      await view.findByTestId(PredictHomeTestIds.BALANCE_AMOUNT),
    ).toHaveTextContent('$168.13');
    expect(
      view.getByLabelText(
        strings('predict_next.portfolio.value_accessibility', {
          value: '$168.13',
        }),
      ),
    ).toBe(view.getByTestId(PredictHomeTestIds.BALANCE_AMOUNT));
    expect(
      view.queryByTestId(PredictHomeTestIds.BALANCE_PNL),
    ).not.toBeOnTheScreen();
    expect(
      view.queryByText(strings('predict_next.available_balance')),
    ).not.toBeOnTheScreen();
    expect(
      await view.findByTestId(PredictHomeTestIds.event('kalshi', 'nfl-1')),
    ).toBeOnTheScreen();
  });

  it('renders the scroll-linked compact header title', async () => {
    const view = renderPredictNext();

    await view.findByTestId(PredictHomeTestIds.BALANCE_AMOUNT);

    fireEvent(view.getByTestId(PredictHomeTestIds.TITLE_SECTION), 'layout', {
      nativeEvent: { layout: { height: 68 } },
    });

    expect(view.getByTestId(PredictHomeTestIds.HEADER_TITLE)).toBeOnTheScreen();
    expect(
      view.getByTestId(PredictHomeTestIds.TITLE_SECTION),
    ).toBeOnTheScreen();
    expect(view.getAllByText('Predictions').length).toBeGreaterThan(1);
  });

  it('hides the vertical scroll indicator on the Home scroll', async () => {
    const view = renderPredictNext();

    await view.findByTestId(PredictHomeTestIds.BALANCE_AMOUNT);

    expect(
      view.getByTestId(PredictHomeTestIds.SCROLL).props
        .showsVerticalScrollIndicator,
    ).toBe(false);
  });

  describe('glass header', () => {
    const BRAND_REFRESH = {
      predictBrandRefresh: { enabled: true, minimumVersion: '0.0.0' },
    };
    const BOTH_VENUES = {
      predictConfig: {
        enabled: true,
        venues: {
          polymarket: { enabled: true },
          kalshi: { enabled: true },
        },
        venueSelection: { enabled: true },
      },
    };
    const headerActions = (view: ReturnType<typeof renderPredictNext>) =>
      within(view.getByTestId(PredictHomeTestIds.HEADER_ACTIONS));

    beforeEach(() => {
      netInfoMock.__setMockNetInfo({ type: 'wifi', isInternetReachable: true });
    });

    afterEach(() => {
      netInfoMock.__resetMockNetInfo();
    });

    it.each([
      { enabled: true, offline: false, variant: 'glass' },
      { enabled: false, offline: false, variant: 'standard' },
      { enabled: true, offline: true, variant: 'standard' },
    ])(
      'keeps portfolio tiles $variant with brand refresh enabled=$enabled and offline=$offline',
      async ({ enabled, offline, variant }) => {
        if (offline) {
          netInfoMock.__resetMockNetInfo();
        }
        const actions = jest.spyOn(PortfolioActionsModule, 'PortfolioActions');
        const view = renderPredictNext(false, {
          remoteFeatureFlags: {
            predictBrandRefresh: { enabled, minimumVersion: '0.0.0' },
          },
        });
        await view.findByTestId(PredictHomeTestIds.POSITIONS);

        expect(actions.mock.calls.at(-1)?.[0].variant).toBe(variant);
      },
    );

    it('floats the header over the content when the Predict brand refresh is on', async () => {
      const view = renderPredictNext(false, {
        remoteFeatureFlags: BRAND_REFRESH,
      });
      await view.findByTestId(PredictHomeTestIds.BALANCE_AMOUNT);

      expect(view.getByTestId(FLOATING_HEADER_FADE_TEST_ID)).toBeOnTheScreen();
      expect(
        view.getByTestId(PredictHomeTestIds.SCROLL).props.contentContainerStyle
          .paddingTop,
      ).toBeGreaterThan(0);

      // Search is gated on the Venue catalog read; press it once it renders.
      fireEvent.press(await view.findByTestId(PredictHomeTestIds.SEARCH));

      expect(
        await view.findByTestId(PredictSearchScreenTestIds.VIEW),
      ).toBeOnTheScreen();
    });

    it('groups the venue selector and Search in one capsule, in that order', async () => {
      const view = renderPredictNext(false, {
        remoteFeatureFlags: { ...BRAND_REFRESH, ...BOTH_VENUES },
      });
      await view.findByTestId(PredictHomeTestIds.BALANCE_AMOUNT);
      // Search is gated on the Venue catalog read.
      await view.findByTestId(PredictHomeTestIds.SEARCH);

      expect(
        headerActions(view)
          .getAllByRole('button')
          .map((button) => button.props.testID),
      ).toEqual([
        PredictVenueSelectorTestIds.BUTTON,
        PredictHomeTestIds.SEARCH,
      ]);
      for (const button of headerActions(view).getAllByRole('button')) {
        expect(button).toHaveProp('hitSlop', { top: 4, bottom: 4 });
      }
      expect(
        headerActions(view).getByLabelText(
          strings('predict_next.venue_selector.button_label'),
        ),
      ).toBeOnTheScreen();
      expect(
        headerActions(view).getByLabelText(
          strings('predict_next.search.placeholder'),
        ),
      ).toBeOnTheScreen();
    });

    it('keeps each grouped icon its own tap target', async () => {
      const view = renderPredictNext(false, {
        remoteFeatureFlags: { ...BRAND_REFRESH, ...BOTH_VENUES },
      });
      await view.findByTestId(PredictHomeTestIds.BALANCE_AMOUNT);

      fireEvent.press(
        headerActions(view).getByTestId(PredictVenueSelectorTestIds.BUTTON),
      );

      expect(
        await view.findByTestId(PredictVenueSelectorTestIds.SHEET),
      ).toBeOnTheScreen();
      expect(
        view.queryByTestId(PredictSearchScreenTestIds.VIEW),
      ).not.toBeOnTheScreen();

      fireEvent.press(
        view.getByTestId(PredictVenueSelectorTestIds.CLOSE_BUTTON),
      );
      await waitFor(() =>
        expect(
          view.queryByTestId(PredictVenueSelectorTestIds.SHEET),
        ).not.toBeOnTheScreen(),
      );
      // Search is gated on the Venue catalog read; await it before pressing.
      fireEvent.press(
        await headerActions(view).findByTestId(PredictHomeTestIds.SEARCH),
      );

      expect(
        await view.findByTestId(PredictSearchScreenTestIds.VIEW),
      ).toBeOnTheScreen();
    });

    it('keeps the capsule around the venue selector alone when the Venue has no search', async () => {
      configurePredictNextCatalog({
        ...KALSHI_STATIC_VENUE_CATALOG,
        searchSupported: false,
      });
      const view = renderPredictNext(false, {
        remoteFeatureFlags: { ...BRAND_REFRESH, ...BOTH_VENUES },
      });
      await view.findByTestId(PredictHomeTestIds.BALANCE_AMOUNT);

      expect(
        headerActions(view)
          .getAllByRole('button')
          .map((button) => button.props.testID),
      ).toEqual([PredictVenueSelectorTestIds.BUTTON]);
      await waitFor(() => {
        const capsule = view.getByTestId(PredictHomeTestIds.HEADER_ACTIONS);
        expect(capsule).toHaveStyle({ width: 40, height: 40 });
        expect(
          within(capsule).getByTestId(PredictVenueSelectorTestIds.BUTTON),
        ).toHaveProp('hitSlop', 4);
      });
      expect(
        view.queryByTestId(PredictHomeTestIds.SEARCH),
      ).not.toBeOnTheScreen();
    });

    it('renders no capsule when it has no icon to hold', async () => {
      configurePredictNextCatalog({
        ...KALSHI_STATIC_VENUE_CATALOG,
        searchSupported: false,
      });
      const view = renderPredictNext(false, {
        remoteFeatureFlags: BRAND_REFRESH,
      });
      await view.findByTestId(PredictHomeTestIds.BALANCE_AMOUNT);

      expect(
        view.queryByTestId(PredictHomeTestIds.HEADER_ACTIONS),
      ).not.toBeOnTheScreen();
    });

    it('keeps the plain header while the device is offline', async () => {
      netInfoMock.__resetMockNetInfo();
      const view = renderPredictNext(false, {
        remoteFeatureFlags: { ...BRAND_REFRESH, ...BOTH_VENUES },
      });
      await view.findByTestId(PredictHomeTestIds.BALANCE_AMOUNT);

      expect(view.queryByTestId(FLOATING_HEADER_FADE_TEST_ID)).toBeNull();
      expect(
        view.queryByTestId(PredictHomeTestIds.HEADER_ACTIONS),
      ).not.toBeOnTheScreen();
      expect(
        view.getByTestId(PredictVenueSelectorTestIds.BUTTON),
      ).toBeOnTheScreen();
    });

    it('keeps the glass header while the network is unknown', async () => {
      netInfoMock.__setMockNetInfo({
        type: 'unknown',
        isInternetReachable: null,
      });
      const view = renderPredictNext(false, {
        remoteFeatureFlags: BRAND_REFRESH,
      });
      await view.findByTestId(PredictHomeTestIds.BALANCE_AMOUNT);
      await view.findByTestId(PredictHomeTestIds.SEARCH);

      expect(view.getByTestId(FLOATING_HEADER_FADE_TEST_ID)).toBeOnTheScreen();
      await waitFor(() => {
        const capsule = view.getByTestId(PredictHomeTestIds.HEADER_ACTIONS);
        expect(capsule).toHaveStyle({ width: 40, height: 40 });
        expect(
          within(capsule).getByTestId(PredictHomeTestIds.SEARCH),
        ).toHaveProp('hitSlop', 4);
      });
    });

    it('groups both actions in glass without the Predict brand refresh', async () => {
      const view = renderPredictNext(false, {
        remoteFeatureFlags: BOTH_VENUES,
      });
      await view.findByTestId(PredictHomeTestIds.SEARCH);

      expect(view.getByTestId(FLOATING_HEADER_FADE_TEST_ID)).toBeOnTheScreen();
      expect(
        headerActions(view).getByTestId(PredictVenueSelectorTestIds.BUTTON),
      ).toBeOnTheScreen();
      expect(
        headerActions(view).getByTestId(PredictHomeTestIds.SEARCH),
      ).toBeOnTheScreen();
    });
  });

  it('keeps the compact header title and feed mounted after scrolling past the title section', async () => {
    const view = renderPredictNext();
    await view.findByTestId(PredictHomeTestIds.BALANCE_AMOUNT);
    // Trending shows its cards once every Home read has settled.
    await view.findByTestId(PredictHomeTestIds.event('kalshi', 'nfl-1'));

    fireEvent.scroll(view.getByTestId(PredictHomeTestIds.SCROLL), {
      nativeEvent: { contentOffset: { y: 1000 } },
    });

    expect(view.getByTestId(PredictHomeTestIds.HEADER_TITLE)).toBeOnTheScreen();
    expect(
      view.getByTestId(PredictHomeTestIds.event('kalshi', 'nfl-1')),
    ).toBeOnTheScreen();
  });

  it('opens the Portfolio screen from the Positions action', async () => {
    const view = renderPredictNext();
    await view.findByTestId(PredictHomeTestIds.BALANCE_AMOUNT);

    fireEvent.press(view.getByTestId(PredictHomeTestIds.POSITIONS));

    expect(
      await view.findByTestId(PredictPortfolioScreenTestIds.CONTAINER),
    ).toBeOnTheScreen();

    fireEvent.press(view.getByTestId(PredictPortfolioScreenTestIds.BACK));

    expect(await view.findByTestId(PredictHomeTestIds.HOME)).toBeOnTheScreen();
  });

  it('offers Add funds and Withdraw where the Venue lists them', async () => {
    const view = renderPredictNext();
    await view.findByTestId(PredictHomeTestIds.BALANCE_AMOUNT);
    // Add funds and Withdraw are gated on the Venue catalog read; await both
    // before the order assert.
    expect(
      await view.findByTestId(PredictHomeTestIds.ADD_FUNDS),
    ).toBeOnTheScreen();
    expect(
      await view.findByTestId(PredictHomeTestIds.WITHDRAW),
    ).toBeOnTheScreen();

    expect(view.getByTestId(PredictHomeTestIds.POSITIONS)).toBeOnTheScreen();
    expect(portfolioActionOrder(view)).toEqual([
      PredictHomeTestIds.POSITIONS,
      PredictHomeTestIds.ADD_FUNDS,
      PredictHomeTestIds.WITHDRAW,
    ]);
  });

  it('hides Withdraw where the Venue does not list it', async () => {
    configurePredictNextCatalog({
      ...KALSHI_STATIC_VENUE_CATALOG,
      actions: ['buy', 'sell'],
    });
    const view = renderPredictNext();
    await view.findByTestId(PredictHomeTestIds.BALANCE_AMOUNT);

    expect(view.getByTestId(PredictHomeTestIds.POSITIONS)).toBeOnTheScreen();
    expect(
      view.queryByTestId(PredictHomeTestIds.WITHDRAW),
    ).not.toBeOnTheScreen();
    expect(
      view.queryByTestId(PredictHomeTestIds.ADD_FUNDS),
    ).not.toBeOnTheScreen();
  });

  it('hides Add funds when the Kalshi catalog omits deposit', async () => {
    configurePredictNextCatalog({
      ...KALSHI_STATIC_VENUE_CATALOG,
      actions: ['buy', 'sell', 'withdraw'],
    });
    const view = renderPredictNext();
    await view.findByTestId(PredictHomeTestIds.BALANCE_AMOUNT);
    // Withdraw is gated on the Venue catalog read; await it before the
    // action-order asserts.
    expect(
      await view.findByTestId(PredictHomeTestIds.WITHDRAW),
    ).toBeOnTheScreen();

    expect(
      view.queryByTestId(PredictHomeTestIds.ADD_FUNDS),
    ).not.toBeOnTheScreen();
    expect(portfolioActionOrder(view)).toEqual([
      PredictHomeTestIds.POSITIONS,
      PredictHomeTestIds.WITHDRAW,
    ]);
  });

  it('keeps browsing, search, and trading available while hiding Add funds for a legacy catalog omitting environment', async () => {
    const { environment: _omitted, ...legacyCatalog } =
      KALSHI_STATIC_VENUE_CATALOG;
    configurePredictNextCatalog(legacyCatalog);
    const view = renderPredictNext();

    await view.findByTestId(PredictHomeTestIds.BALANCE_AMOUNT);
    expect(
      await view.findByTestId(
        PredictHomeTestIds.event('kalshi', nflEvents[0].id),
      ),
    ).toBeOnTheScreen();
    expect(view.getByTestId(PredictHomeTestIds.POSITIONS)).toBeOnTheScreen();
    // Search is gated on the Venue catalog read; await it before the
    // presence and absence asserts.
    expect(
      await view.findByTestId(PredictHomeTestIds.SEARCH),
    ).toBeOnTheScreen();
    expect(
      view.queryByTestId(PredictHomeTestIds.ADD_FUNDS),
    ).not.toBeOnTheScreen();
    expect(view.getByTestId(PredictHomeTestIds.WITHDRAW)).toBeOnTheScreen();
  });

  it('opens the Withdraw screen from the Withdraw action', async () => {
    const view = renderPredictNext();
    await view.findByTestId(PredictHomeTestIds.BALANCE_AMOUNT);

    fireEvent.press(await view.findByTestId(PredictHomeTestIds.WITHDRAW));

    expect(
      await view.findByTestId(PredictWithdrawFlowTestIds.SCREEN),
    ).toBeOnTheScreen();
  });

  it('opens the deposit screen from Add funds when the wallet has no network for the deposit chain', async () => {
    configurePredictNextCatalog({
      ...KALSHI_STATIC_VENUE_CATALOG,
      environment: 'production',
      actions: ['buy', 'sell', 'deposit'],
    });
    const view = renderPredictNext();
    await view.findByTestId(PredictHomeTestIds.BALANCE_AMOUNT);
    // Add funds is gated on the Venue catalog read.
    expect(
      await view.findByTestId(PredictHomeTestIds.ADD_FUNDS),
    ).toBeOnTheScreen();
    expect(portfolioActionOrder(view)).toEqual([
      PredictHomeTestIds.POSITIONS,
      PredictHomeTestIds.ADD_FUNDS,
    ]);

    fireEvent.press(view.getByTestId(PredictHomeTestIds.ADD_FUNDS));

    expect(
      await view.findByTestId('route-PredictNextDeposit'),
    ).toBeOnTheScreen();
    expect(view.queryByText('Withdraw')).not.toBeOnTheScreen();
    expect(
      Engine.context.TransactionController.addTransaction,
    ).not.toHaveBeenCalled();
  });

  describe('Add funds with MetaMask Pay', () => {
    const FUNDING_WALLET = '0x0000000000000000000000000000000000000001';
    let launchFixture: ReturnType<typeof mockPayDepositLaunch>;

    beforeEach(() => {
      launchFixture = mockPayDepositLaunch('tx-home-deposit');
      jest
        .mocked(Engine.context.TransactionPayController.setTransactionConfig)
        .mockReset();
    });

    afterEach(() => {
      launchFixture.restore();
      jest
        .mocked(Engine.context.TransactionPayController.setTransactionConfig)
        .mockReset();
    });

    it('opens the MetaMask Pay deposit screen with a placeholder transfer of nothing and an exact output for a production catalog', async () => {
      const config: { isTrueExactOutput?: boolean } = {};
      jest
        .mocked(Engine.context.TransactionPayController.setTransactionConfig)
        .mockImplementation((_id, callback) => {
          callback(config);
        });
      configurePredictNextCatalog({
        ...KALSHI_STATIC_VENUE_CATALOG,
        environment: 'production',
        actions: ['buy', 'sell', 'deposit'],
      });
      const view = renderPredictNext();
      await view.findByTestId(PredictHomeTestIds.BALANCE_AMOUNT);

      fireEvent.press(await view.findByTestId(PredictHomeTestIds.ADD_FUNDS));

      expect(
        await view.findByTestId(
          getRouteProbeTestId(Routes.FULL_SCREEN_CONFIRMATIONS.CONFIRMATIONS),
        ),
      ).toBeOnTheScreen();
      await waitFor(() => {
        expect(
          Engine.context.TransactionController.addTransaction,
        ).toHaveBeenCalledWith(
          {
            from: FUNDING_WALLET,
            to: BASE_DEPOSIT_NETWORK.usdc.address,
            data: encodeUsdcTransfer(FUNDING_WALLET, '0.00' as PredictAmount),
            value: '0x0',
          },
          expect.objectContaining({
            networkClientId: 'base-mainnet',
            isInternal: true,
            type: 'predictKalshiDeposit',
          }),
        );
      });
      await waitFor(() => {
        expect(config.isTrueExactOutput).toBe(true);
        launchFixture.expectSingleLaunch();
      });
      expect(
        view.queryByTestId('route-PredictNextDeposit'),
      ).not.toBeOnTheScreen();
    });

    it('keeps the deposit screen for a sandbox catalog, where MetaMask Pay has no tokens', async () => {
      configurePredictNextCatalog({
        ...KALSHI_STATIC_VENUE_CATALOG,
        environment: 'sandbox',
        actions: ['buy', 'sell', 'deposit'],
      });
      const view = renderPredictNext();
      await view.findByTestId(PredictHomeTestIds.BALANCE_AMOUNT);

      fireEvent.press(await view.findByTestId(PredictHomeTestIds.ADD_FUNDS));

      expect(
        await view.findByTestId('route-PredictNextDeposit'),
      ).toBeOnTheScreen();
      expect(
        Engine.context.TransactionController.addTransaction,
      ).not.toHaveBeenCalled();
    });
  });

  it('masks the portfolio value and the PnL line when privacy mode is enabled', async () => {
    configurePredictNextFeeds({ positions: [makePredictNextPosition()] });
    const view = renderPredictNext(true);

    const pnlLine = await view.findByTestId(PredictHomeTestIds.BALANCE_PNL);
    expect(view.queryByText('$168.13')).not.toBeOnTheScreen();
    expect(
      view.getByTestId(PredictHomeTestIds.BALANCE_AMOUNT),
    ).toHaveAccessibleName(
      strings('predict_next.portfolio.value_hidden_accessibility'),
    );
    expect(within(pnlLine).queryByText(/\$3\.75/)).not.toBeOnTheScreen();
    expect(
      within(pnlLine).queryByText(/\$123\.13 available/),
    ).not.toBeOnTheScreen();
  });

  it('keeps a Summary failure isolated and retries it', async () => {
    let summaryFails = true;
    mockPredictNextMessenger((action: string, _venueId: string, id: string) => {
      if (action === 'PredictPortfolioService:getPortfolioSummary') {
        return summaryFails
          ? Promise.reject(new Error('Summary failed'))
          : Promise.resolve(
              makePredictNextSummary({
                availableBalance: '5',
                positionsValue: '0',
                totalValue: '5',
              }),
            );
      }
      if (action === 'PredictMarketDataService:getFeed') {
        return Promise.resolve({
          venueId: 'kalshi',
          id,
          title: 'Games',
          events: id === NFL_GAMES_FEED_ID ? nflEvents : ncaaEvents,
        });
      }
      return Promise.resolve(undefined);
    });
    const view = renderPredictNext();

    expect(
      await view.findByTestId(PredictHomeTestIds.BALANCE_ERROR),
    ).toBeOnTheScreen();
    expect(view.getByText('Balance unavailable')).toBeOnTheScreen();
    // The Feeds still load. Trending shows them once every read settles.
    expect(
      await view.findByTestId(PredictHomeTestIds.event('kalshi', 'nfl-1')),
    ).toBeOnTheScreen();

    summaryFails = false;
    fireEvent.press(view.getByTestId(PredictHomeTestIds.BALANCE_RETRY));
    expect(
      await view.findByTestId(PredictHomeTestIds.BALANCE_AMOUNT),
    ).toHaveTextContent('$5.00');
  });

  it('shows region copy without a retry when the Summary is geo-blocked', async () => {
    const callFixture = messengerCall.getMockImplementation();
    mockPredictNextMessenger((action: string, ...params: unknown[]) =>
      action === 'PredictPortfolioService:getPortfolioSummary'
        ? Promise.reject(PredictError.from(PredictErrorCode.GEO_BLOCKED))
        : callFixture?.(action, ...params),
    );
    const view = renderPredictNext();

    expect(
      await view.findByTestId(PredictHomeTestIds.BALANCE_GEO_BLOCKED),
    ).toHaveTextContent('Not available in your region');
    expect(view.queryByText('Balance unavailable')).not.toBeOnTheScreen();
    expect(
      view.queryByTestId(PredictHomeTestIds.BALANCE_RETRY),
    ).not.toBeOnTheScreen();
  });

  it('uses the 30-second Summary focus revalidation window', async () => {
    const now = jest.spyOn(Date, 'now').mockReturnValue(1_000);
    const view = renderPredictNext();
    await view.findByTestId(PredictHomeTestIds.BALANCE_AMOUNT);
    messengerCall.mockClear();

    now.mockReturnValue(30_999);
    await act(async () => {
      focusManager.setFocused(false);
      focusManager.setFocused(true);
    });
    expect(messengerCall).not.toHaveBeenCalledWith(
      'PredictPortfolioService:getPortfolioSummary',
      'kalshi',
    );

    mockPredictNextMessenger((action: string, _venueId: string, id: string) => {
      if (action === 'PredictPortfolioService:getPortfolioSummary') {
        return Promise.reject(new Error('Summary refetch failed'));
      }
      if (action === 'PredictMarketDataService:getFeed') {
        return Promise.resolve({
          venueId: 'kalshi',
          id,
          title: 'Games',
          events: id === NFL_GAMES_FEED_ID ? nflEvents : ncaaEvents,
        });
      }
      return Promise.resolve(undefined);
    });
    now.mockReturnValue(31_001);
    await act(async () => {
      focusManager.setFocused(false);
      focusManager.setFocused(true);
    });

    await waitFor(() =>
      expect(messengerCall).toHaveBeenCalledWith(
        'PredictPortfolioService:getPortfolioSummary',
        'kalshi',
      ),
    );
    expect(
      view.getByTestId(PredictHomeTestIds.BALANCE_AMOUNT),
    ).toBeOnTheScreen();
    expect(
      view.queryByTestId(PredictHomeTestIds.BALANCE_ERROR),
    ).not.toBeOnTheScreen();
  });

  it('keeps the Balance loading state visible while the first request is offline', async () => {
    onlineManager.setOnline(false);

    const view = renderPredictNext();

    await waitFor(() =>
      expect(
        view.getByTestId(PredictHomeTestIds.BALANCE_LOADING),
      ).toBeOnTheScreen(),
    );
  });

  describe('Trending and Sports rows', () => {
    beforeEach(() => {
      configureFullHomeFeeds();
    });

    /**
     * Opens a Feed Screen from a Home header, checks its title, runs
     * `whileOpen`, goes back to Home, and returns the Feed Screen's tab labels.
     */
    const openFeedScreenFrom = async (
      view: ReturnType<typeof renderPredictNext>,
      headerTestId: string,
      title: string,
      whileOpen: () => Promise<void> | void = () => undefined,
    ): Promise<string[]> => {
      fireEvent.press(view.getByTestId(headerTestId));
      const header = await view.findByTestId(PredictFeedScreenTestIds.HEADER);
      expect(within(header).getByText(title)).toBeOnTheScreen();
      const tabs = feedScreenTabLabels(
        view.getByTestId(PredictFeedScreenTestIds.VIEW),
      );
      await whileOpen();
      fireEvent.press(view.getByTestId(PredictFeedScreenTestIds.BACK));
      await waitFor(() =>
        expect(
          view.queryByTestId(PredictFeedScreenTestIds.VIEW),
        ).not.toBeOnTheScreen(),
      );
      return tabs;
    };

    it('reads six NFL, five NCAAF and seven Politics Events', async () => {
      renderPredictNext();

      await waitFor(() => {
        expect(messengerCall).toHaveBeenCalledWith(
          'PredictMarketDataService:getFeed',
          'kalshi',
          NFL_GAMES_FEED_ID,
          { limit: 6 },
        );
        expect(messengerCall).toHaveBeenCalledWith(
          'PredictMarketDataService:getFeed',
          'kalshi',
          NCAA_GAMES_FEED_ID,
          { limit: 5 },
        );
        expect(messengerCall).toHaveBeenCalledWith(
          'PredictMarketDataService:getFeed',
          'kalshi',
          POLITICS_TRUMP_FEED_ID,
          { limit: 7 },
        );
      });
    });

    it('fills Trending with live Games first, two per read, then up to five', async () => {
      const view = renderPredictNext();

      const trending = await view.findByTestId(
        PredictHomeTestIds.HOME_TRENDING,
      );
      await within(trending).findByTestId(
        PredictHomeTestIds.event('kalshi', 'nfl-3'),
      );
      expect(rowEventIds(trending)).toEqual(TRENDING_EVENT_IDS);
      expectPredictNextGameCard(trending, 'nfl-1', {
        away: 'Packers',
        home: 'Steelers',
        awayScore: '17',
        homeScore: '21',
        awayQuote: '41%',
        homeQuote: '59%',
      });
      expectPredictNextGameCard(trending, 'ncaa-2', {
        away: 'Georgia',
        home: 'Florida',
        awayScore: '3',
        homeScore: '0',
        awayQuote: '55%',
        homeQuote: '45%',
      });
      // NCAAF's third Game ranks after the five Trending shows.
      expect(
        view.queryByTestId(PredictHomeTestIds.event('kalshi', 'ncaa-3')),
      ).not.toBeOnTheScreen();
    });

    it('shows one pagination dot per Trending card', async () => {
      const view = renderPredictNext();
      await view.findByTestId(PredictHomeTestIds.event('kalshi', 'nfl-3'));

      expect(
        view.getByTestId(PredictHomeTestIds.HOME_TRENDING_PAGINATION, HIDDEN)
          .children,
      ).toHaveLength(TRENDING_EVENT_IDS.length);
      expect(
        view.getByTestId(
          `${PredictHomeTestIds.HOME_TRENDING_PAGINATION}-active`,
          HIDDEN,
        ),
      ).toBeOnTheScreen();
    });

    it('renders a 3-way Draw game alongside 2-way games in Trending and opens Order from Draw', async () => {
      const baseDrawSource = nflEvents[0];
      const [drawYes, drawNo] = baseDrawSource.markets[0].outcomes;
      const threeWayGame: PredictEvent = {
        ...baseDrawSource,
        markets: [
          ...baseDrawSource.markets,
          {
            ...baseDrawSource.markets[0],
            id: `${baseDrawSource.id}-draw-market` as PredictEntityId,
            outcomes: [
              {
                ...drawYes,
                id: `${baseDrawSource.id}-draw-yes` as PredictEntityId,
                label: 'Draw',
                askPrice: '0.25' as typeof drawYes.askPrice,
                gameSelection: 'draw',
              },
              {
                ...drawNo,
                id: `${baseDrawSource.id}-draw-no` as PredictEntityId,
              },
            ],
          },
        ],
      };
      configurePredictNextFeeds({
        nfl: [threeWayGame, ...nflEvents.slice(1), ...MORE_NFL_EVENTS],
        ncaa: [...ncaaEvents, ...MORE_NCAA_EVENTS],
      });
      const view = renderTradingHome();

      const trending = await view.findByTestId(
        PredictHomeTestIds.HOME_TRENDING,
      );
      const drawQuote = await within(trending).findByTestId(
        PredictHomeTestIds.gameQuote(threeWayGame.id, 'draw'),
      );
      expect(drawQuote).toHaveTextContent('25%');
      expect(
        within(trending).getByTestId(
          PredictHomeTestIds.gameTeam(threeWayGame.id, 'away'),
        ),
      ).toBeOnTheScreen();
      expect(
        within(trending).getByTestId(
          PredictHomeTestIds.gameTeam(threeWayGame.id, 'draw'),
        ),
      ).toBeOnTheScreen();
      expect(
        within(trending).getByTestId(
          PredictHomeTestIds.gameTeam(threeWayGame.id, 'home'),
        ),
      ).toBeOnTheScreen();
      expect(
        view.getByTestId(PredictHomeTestIds.HOME_TRENDING_PAGINATION, HIDDEN)
          .children,
      ).toHaveLength(TRENDING_EVENT_IDS.length);

      fireEvent.press(drawQuote);

      expect(view.getByTestId(PredictOrderFlowTestIds.SHEET)).toBeOnTheScreen();
    });

    it('shows the other NFL Games as small cards in the Sports row', async () => {
      const view = renderPredictNext();

      const sports = await view.findByTestId(PredictHomeTestIds.HOME_SPORTS);
      await within(sports).findByTestId(
        PredictHomeTestIds.event('kalshi', 'nfl-4'),
      );
      expect(rowEventIds(sports)).toEqual(SPORTS_EVENT_IDS);

      expectPredictNextSmallGameCard(sports, 'nfl-4', {
        competition: 'NFL',
        start: formatGameStartShort(STARTS_AT),
        away: { abbr: 'CHI', quote: '55¢' },
        home: { abbr: 'BRO', quote: '45¢' },
      });
      // The seventh NFL Game is past the NFL read's six.
      expect(
        view.queryByTestId(PredictHomeTestIds.event('kalshi', 'nfl-7')),
      ).not.toBeOnTheScreen();
    });

    it('renders Trending, Sports, and Politics cards on Home with the shared 20pt muted outline', async () => {
      const view = renderPredictNext();

      const trendingCard = await view.findByTestId(
        PredictHomeTestIds.event('kalshi', 'nfl-1'),
      );
      const sportsCard = await view.findByTestId(
        PredictHomeTestIds.event('kalshi', 'nfl-4'),
      );
      const politicsCard = await view.findByTestId(
        PredictHomeTestIds.event('kalshi', 'politics-1'),
      );

      [trendingCard, sportsCard, politicsCard].forEach((card) => {
        expect(card).toHaveStyle({
          borderRadius: 20,
          borderWidth: 1,
          borderColor: lightTheme.colors.border.muted,
        });
      });
    });

    it('replaces the NFL and NCAAF previews with the two rows', async () => {
      const view = renderPredictNext();
      await view.findByTestId(PredictHomeTestIds.event('kalshi', 'nfl-4'));

      expect(
        view.queryByTestId(PredictHomeTestIds.section(NFL_FEED_SCREEN_ID)),
      ).not.toBeOnTheScreen();
      expect(
        view.queryByTestId(PredictHomeTestIds.section(NCAA_FEED_SCREEN_ID)),
      ).not.toBeOnTheScreen();
    });

    it('opens the Sports Feed Screen from the Trending header and returns Home', async () => {
      const view = renderPredictNext();
      await view.findByTestId(PredictHomeTestIds.event('kalshi', 'nfl-4'));
      messengerCall.mockClear();

      const tabs = await openFeedScreenFrom(
        view,
        PredictHomeTestIds.HOME_TRENDING_HEADER,
        'Sports',
        async () => {
          const list = await view.findByTestId(PredictFeedScreenTestIds.LIST);
          expect(
            await within(list).findByTestId(
              PredictHomeTestIds.event('kalshi', 'nfl-1'),
            ),
          ).toBeOnTheScreen();
          expect(messengerCall).toHaveBeenCalledWith(
            'PredictMarketDataService:getFeed',
            'kalshi',
            NFL_GAMES_FEED_ID,
            { limit: 20 },
          );
          // Trending stays inside Predict: the app's Explore tab never opens.
          expect(
            view.queryByTestId(getRouteProbeTestId(Routes.TRENDING_VIEW)),
          ).not.toBeOnTheScreen();
        },
      );

      expect(tabs).toEqual(['NFL', 'NCAAF']);
      expect(
        await view.findByTestId(PredictHomeTestIds.HOME),
      ).toBeOnTheScreen();
    });

    it('opens its own Feed Screen from each of the Trending, Sports and Politics headers', async () => {
      const view = renderPredictNext();
      await view.findByTestId(PredictHomeTestIds.event('kalshi', 'nfl-4'));
      await view.findByTestId(PredictHomeTestIds.event('kalshi', 'politics-1'));

      expect(
        await openFeedScreenFrom(
          view,
          PredictHomeTestIds.HOME_TRENDING_HEADER,
          'Sports',
        ),
      ).toEqual(['NFL', 'NCAAF']);
      expect(
        await openFeedScreenFrom(
          view,
          PredictHomeTestIds.HOME_SPORTS_HEADER,
          'Sports',
        ),
      ).toEqual(['Games', 'Props']);
      expect(
        await openFeedScreenFrom(
          view,
          PredictHomeTestIds.sectionHeader(POLITICS_FEED_SCREEN_ID),
          'Politics',
        ),
      ).toEqual(['Trump', 'Congress', 'Iran']);
      expect(
        view.queryByTestId(getRouteProbeTestId(Routes.TRENDING_VIEW)),
      ).not.toBeOnTheScreen();
    });

    it('keeps the rows but makes no header pressable when the catalog serves no Feed Screens', async () => {
      configurePredictNextCatalog({
        ...KALSHI_STATIC_VENUE_CATALOG,
        screens: [],
      });
      const view = renderPredictNext();
      await view.findByTestId(PredictHomeTestIds.event('kalshi', 'nfl-4'));
      await view.findByTestId(PredictHomeTestIds.event('kalshi', 'politics-1'));

      fireEvent.press(
        view.getByTestId(PredictHomeTestIds.HOME_TRENDING_HEADER),
      );
      fireEvent.press(view.getByTestId(PredictHomeTestIds.HOME_SPORTS_HEADER));
      fireEvent.press(
        view.getByTestId(
          PredictHomeTestIds.sectionHeader(POLITICS_FEED_SCREEN_ID),
        ),
      );

      expect(
        view.queryByTestId(PredictHomeTestIds.HOME_SPORTS_CHEVRON),
      ).not.toBeOnTheScreen();
      expect(
        view.getByTestId(
          PredictHomeTestIds.sectionHeader(POLITICS_FEED_SCREEN_ID),
        ),
      ).toHaveTextContent('Politics');
      expect(view.getByRole('header', { name: 'Politics' })).toBeOnTheScreen();
      expect(
        view.queryByTestId(PredictFeedScreenTestIds.VIEW),
      ).not.toBeOnTheScreen();
    });

    it('omits both rows on a Venue with neither Games Feed, before and after Politics loads', async () => {
      // A Game in the Politics read stays in Politics: the rows take Games
      // from the Games Feeds only.
      let resolvePolitics: (value: unknown) => void = () => undefined;
      configurePredictNextCatalog({
        ...KALSHI_STATIC_VENUE_CATALOG,
        feeds: {
          politics: KALSHI_STATIC_VENUE_CATALOG.feeds.politics,
          'politics-trump': KALSHI_STATIC_VENUE_CATALOG.feeds['politics-trump'],
        },
        categories: ['politics'],
      });
      mockPredictNextMessenger((action: string, _venueId: string) => {
        if (action !== 'PredictMarketDataService:getFeed') {
          return Promise.resolve(undefined);
        }
        return new Promise((resolve) => {
          resolvePolitics = resolve;
        });
      });
      const view = renderPredictNext();

      expect(
        await view.findByTestId(
          PredictHomeTestIds.sectionLoading(POLITICS_FEED_SCREEN_ID),
        ),
      ).toBeOnTheScreen();
      expect(
        view.queryByTestId(PredictHomeTestIds.HOME_TRENDING),
      ).not.toBeOnTheScreen();
      expect(
        view.queryByTestId(PredictHomeTestIds.HOME_SPORTS),
      ).not.toBeOnTheScreen();

      await act(async () => {
        resolvePolitics({
          venueId: 'kalshi',
          id: POLITICS_TRUMP_FEED_ID,
          title: 'Trump',
          events: [
            makePredictNextGameEvent('politics-game', 'Owls', 'Hawks', 'NFL'),
          ],
        });
      });

      const politics = view.getByTestId(
        PredictHomeTestIds.section(POLITICS_FEED_SCREEN_ID),
      );
      expect(
        await within(politics).findByTestId(
          PredictHomeTestIds.event('kalshi', 'politics-game'),
        ),
      ).toBeOnTheScreen();
      expect(
        view.queryByTestId(PredictHomeTestIds.HOME_TRENDING),
      ).not.toBeOnTheScreen();
      expect(
        view.queryByTestId(PredictHomeTestIds.HOME_SPORTS),
      ).not.toBeOnTheScreen();
      expect(
        view.queryByTestId(PredictHomeTestIds.HOME_GAMES_ERROR),
      ).not.toBeOnTheScreen();
    });

    it('opens the NFL Feed Screen from the Sports header and returns without rereading Home', async () => {
      const view = renderPredictNext();
      await view.findByTestId(PredictHomeTestIds.event('kalshi', 'nfl-4'));
      messengerCall.mockClear();

      await openFeedScreenFrom(
        view,
        PredictHomeTestIds.HOME_SPORTS_HEADER,
        'Sports',
        () => {
          expect(view.getByText('Sports')).toBeOnTheScreen();
          expect(view.getAllByText('NFL')[0]).toBeOnTheScreen();
        },
      );

      expect(
        await view.findByTestId(PredictHomeTestIds.HOME),
      ).toBeOnTheScreen();
      expect(messengerCall).toHaveBeenCalledWith(
        'PredictMarketDataService:getFeed',
        'kalshi',
        NFL_GAMES_FEED_ID,
        { limit: 20 },
      );
      expect(messengerCall).not.toHaveBeenCalledWith(
        'PredictMarketDataService:getFeed',
        'kalshi',
        NFL_GAMES_FEED_ID,
        { limit: 6 },
      );
    });

    it('opens the Event screen from a Sports card', async () => {
      const view = renderPredictNext();
      const sports = await view.findByTestId(PredictHomeTestIds.HOME_SPORTS);

      fireEvent.press(
        await within(sports).findByTestId(
          PredictHomeTestIds.eventContent('kalshi', 'nfl-4'),
        ),
      );

      expect(
        await view.findByTestId(PredictEventScreenTestIds.GAME_HEADER),
      ).toBeOnTheScreen();
      expect(messengerCall.mock.calls).toEqual(
        expect.arrayContaining([
          expect.arrayContaining([
            'PredictMarketDataService:getEvent',
            'kalshi',
            'nfl-4',
          ]),
        ]),
      );
    });

    it('hides both rows when no read has a Game', async () => {
      configurePredictNextFeeds({ nfl: [], ncaa: [] });
      const view = renderPredictNext();

      await view.findByTestId(PredictHomeTestIds.event('kalshi', 'politics-1'));

      // The rows keep their skeletons until their own reads settle.
      await waitFor(() =>
        expect(
          view.queryByTestId(PredictHomeTestIds.HOME_TRENDING),
        ).not.toBeOnTheScreen(),
      );
      expect(
        view.queryByTestId(PredictHomeTestIds.HOME_SPORTS),
      ).not.toBeOnTheScreen();
      // A successfully empty read is not a failure.
      expect(
        view.queryByTestId(PredictHomeTestIds.HOME_GAMES_ERROR),
      ).not.toBeOnTheScreen();
    });
  });

  it('renders live game updates received for a Home Event', async () => {
    const view = renderPredictNext();
    const card = await view.findByTestId(
      PredictHomeTestIds.event('kalshi', 'nfl-1'),
    );

    act(() => {
      publishPredictNextGameLiveUpdate({
        venueId: 'kalshi' as PredictVenueId,
        eventId: 'nfl-1' as PredictEntityId,
        type: 'football_game',
        status: 'in_progress',
        score: { away: '28', home: '24' },
        period: 'Q4',
        clock: '01:12',
        observedAt: '2026-09-11T03:00:00.000Z' as PredictTimestamp,
      });
    });

    // Trending shows other live Games, so read this card's own score.
    expect(within(card).getByText('28')).toBeOnTheScreen();
    expect(within(card).getByText('24')).toBeOnTheScreen();
    expect(within(card).getByText('Q4 01:12')).toBeOnTheScreen();
  });

  it('re-renders only the updated card and skips the Home shell and untouched sections on a live tick', async () => {
    configureFullHomeFeeds();
    const balanceSpy = jest.spyOn(BalanceSummaryModule, 'BalanceSummary');
    const actionsSpy = jest.spyOn(PortfolioActionsModule, 'PortfolioActions');
    const cardSpy = jest.spyOn(PredictEventCardModule, 'PredictEventCard');
    const projectionSpy = jest.spyOn(
      GameCardProjectionModule,
      'createGameCardProjection',
    );
    const queryClient = createComponentViewQueryClient();

    try {
      const view = renderPredictNext(false, { queryClient });

      await act(async () => {
        await waitForPredictFeedQueries(queryClient, [
          NFL_GAMES_FEED_ID,
          NCAA_GAMES_FEED_ID,
          POLITICS_TRUMP_FEED_ID,
        ]);
      });

      const trendingCard = view.getByTestId(
        PredictHomeTestIds.event('kalshi', 'nfl-1'),
      );
      expect(
        view.getByTestId(PredictHomeTestIds.event('kalshi', 'nfl-4')),
      ).toBeOnTheScreen();
      expect(
        view.getByTestId(
          PredictHomeTestIds.event('kalshi', politicsEvents[0].id),
        ),
      ).toBeOnTheScreen();
      await view.findByTestId(PredictHomeTestIds.BALANCE);

      const carouselBefore = view.getByTestId(
        PredictHomeTestIds.HOME_TRENDING_CAROUSEL,
      );
      const renderItemBefore = carouselBefore.props.renderItem;
      const keyExtractorBefore = carouselBefore.props.keyExtractor;

      balanceSpy.mockClear();
      actionsSpy.mockClear();
      cardSpy.mockClear();
      projectionSpy.mockClear();

      act(() => {
        publishPredictNextGameLiveUpdate({
          venueId: 'kalshi' as PredictVenueId,
          eventId: 'nfl-1' as PredictEntityId,
          type: 'football_game',
          status: 'in_progress',
          score: { away: '28', home: '24' },
          period: 'Q4',
          clock: '01:12',
          observedAt: '2026-09-11T03:00:00.000Z' as PredictTimestamp,
        });
      });

      await waitFor(() =>
        expect(within(trendingCard).getByText('Q4 01:12')).toBeOnTheScreen(),
      );

      expect({
        balanceRenders: balanceSpy.mock.calls.length,
        actionsRenders: actionsSpy.mock.calls.length,
        cardIds: cardSpy.mock.calls.map(([props]) => props.event.id),
        projectionIds: projectionSpy.mock.calls.map(([event]) => event.id),
      }).toEqual({
        balanceRenders: 0,
        actionsRenders: 0,
        cardIds: ['nfl-1'],
        projectionIds: ['nfl-1'],
      });
      const carouselAfter = view.getByTestId(
        PredictHomeTestIds.HOME_TRENDING_CAROUSEL,
      );
      expect(carouselAfter.props.renderItem).toBe(renderItemBefore);
      expect(carouselAfter.props.keyExtractor).toBe(keyExtractorBefore);

      balanceSpy.mockClear();
      actionsSpy.mockClear();
      cardSpy.mockClear();
      projectionSpy.mockClear();

      const sportsGame = MORE_NFL_EVENTS.find((event) => event.id === 'nfl-4');
      if (!sportsGame) {
        throw new Error('Expected nfl-4 in MORE_NFL_EVENTS');
      }
      const [awayMarket] = sportsGame.markets;
      const [yes, no] = awayMarket.outcomes;

      act(() => {
        publishPredictNextQuoteUpdate({
          venueId: 'kalshi' as PredictVenueId,
          marketId: awayMarket.id,
          outcomes: [
            {
              id: yes.id,
              side: yes.side,
              askPrice: '0.61' as PredictDecimal,
            },
            {
              id: no.id,
              side: no.side,
              askPrice: '0.39' as PredictDecimal,
            },
          ],
          updatedAt: '2026-09-11T03:01:00.000Z' as PredictTimestamp,
        });
      });

      await waitFor(() =>
        expect(
          view.getByTestId(PredictHomeTestIds.gameQuote('nfl-4', 'away')),
        ).toHaveTextContent('61¢'),
      );

      expect({
        balanceRenders: balanceSpy.mock.calls.length,
        actionsRenders: actionsSpy.mock.calls.length,
        cardIds: cardSpy.mock.calls.map(([props]) => props.event.id),
        projectionIds: projectionSpy.mock.calls.map(([event]) => event.id),
      }).toEqual({
        balanceRenders: 0,
        actionsRenders: 0,
        cardIds: ['nfl-4'],
        projectionIds: ['nfl-4'],
      });
    } finally {
      balanceSpy.mockRestore();
      actionsSpy.mockRestore();
      cardSpy.mockRestore();
      projectionSpy.mockRestore();
      queryClient.clear();
    }
  });

  describe('live-data subscriptions', () => {
    /** Home cards ask the live-data service for card-visible Markets only. */
    const CARD_SCOPE = { marketScope: 'card' };
    const POLITICS_EVENT_IDS = eventIdsOf(politicsEvents);
    /** Every Event Home shows, in display order. */
    const SHOWN_EVENT_IDS = [
      ...TRENDING_EVENT_IDS,
      ...SPORTS_EVENT_IDS,
      ...POLITICS_EVENT_IDS,
    ];
    const liveDataCalls = () =>
      messengerCall.mock.calls.filter(([action]: [string]) =>
        action.startsWith('PredictLiveDataService:'),
      );

    const layoutHome = (
      view: ReturnType<typeof renderPredictNext>,
      { trendingY, sportsY, politicsY, viewportHeight }: Record<string, number>,
    ) => {
      fireEvent(view.getByTestId(PredictHomeTestIds.SCROLL), 'layout', {
        nativeEvent: { layout: { height: viewportHeight } },
      });
      fireEvent(view.getByTestId(PredictHomeTestIds.HOME_TRENDING), 'layout', {
        nativeEvent: { layout: { y: trendingY, height: 300 } },
      });
      fireEvent(view.getByTestId(PredictHomeTestIds.HOME_SPORTS), 'layout', {
        nativeEvent: { layout: { y: sportsY, height: 180 } },
      });
      fireEvent(
        view.getByTestId(PredictHomeTestIds.section(POLITICS_FEED_SCREEN_ID)),
        'layout',
        { nativeEvent: { layout: { y: politicsY, height: 300 } } },
      );
    };

    // Reanimated's Jest mock runs the scroll reaction through the
    // microtask/frame queues, so let them drain before reading the result.
    const scrollHome = (
      view: ReturnType<typeof renderPredictNext>,
      y: number,
    ) =>
      act(async () => {
        fireEvent.scroll(view.getByTestId(PredictHomeTestIds.SCROLL), {
          nativeEvent: { contentOffset: { y } },
        });
        await new Promise<void>((resolve) => setTimeout(resolve, 0));
      });

    // Every row and section shows Events, so each one's watch is visible.
    const renderLoadedHome = async () => {
      const view = renderPredictNext();
      await view.findByTestId(PredictHomeTestIds.event('kalshi', 'nfl-3'));
      await view.findByTestId(PredictHomeTestIds.event('kalshi', 'nfl-4'));
      await view.findByTestId(PredictHomeTestIds.event('kalshi', 'politics-1'));
      return view;
    };

    beforeEach(() => {
      configureFullHomeFeeds();
    });

    it('watches every Event Home shows, and only those, once the reads load', async () => {
      await renderLoadedHome();

      // Each read resolves on its own, so the service may hear the watches in
      // any order. The ids are the contract, not the arrival order; sorting
      // keeps extra or duplicate watches failing. The NCAAF Game Trending
      // leaves out is read but never watched.
      expect(watchedEventIds().sort()).toEqual([...SHOWN_EVENT_IDS].sort());
      expect(
        liveDataCalls().filter(
          ([action]) => action === 'PredictLiveDataService:unwatchEvents',
        ),
      ).toEqual([]);
    });

    it('releases a row that is fully below the viewport and rewatches it when scrolled in', async () => {
      const view = await renderLoadedHome();
      messengerCall.mockClear();

      layoutHome(view, {
        trendingY: 200,
        sportsY: 520,
        politicsY: 900,
        viewportHeight: 800,
      });

      expect(liveDataCalls()).toEqual([
        [
          'PredictLiveDataService:unwatchEvents',
          'kalshi',
          POLITICS_EVENT_IDS,
          CARD_SCOPE,
        ],
      ]);

      messengerCall.mockClear();
      await scrollHome(view, 600);

      expect(liveDataCalls()).toEqual([
        [
          'PredictLiveDataService:watchEvents',
          'kalshi',
          POLITICS_EVENT_IDS,
          CARD_SCOPE,
        ],
        [
          'PredictLiveDataService:unwatchEvents',
          'kalshi',
          TRENDING_EVENT_IDS,
          CARD_SCOPE,
        ],
      ]);
    });

    it('keeps a row watched while any part of it overlaps the viewport', async () => {
      const view = await renderLoadedHome();
      messengerCall.mockClear();

      layoutHome(view, {
        trendingY: 200,
        sportsY: 520,
        politicsY: 700,
        viewportHeight: 800,
      });
      await scrollHome(view, 450);

      expect(liveDataCalls()).toEqual([]);
    });

    it('releases every Home watch while an Event Screen is on top and rewatches on return', async () => {
      const view = await renderLoadedHome();
      messengerCall.mockClear();

      fireEvent.press(
        view.getByTestId(PredictHomeTestIds.event('kalshi', 'nfl-1')),
      );
      await view.findByTestId(PredictEventScreenTestIds.VIEW);

      expect(messengerCall).toHaveBeenCalledWith(
        'PredictLiveDataService:unwatchEvents',
        'kalshi',
        SHOWN_EVENT_IDS,
        CARD_SCOPE,
      );

      messengerCall.mockClear();
      fireEvent.press(view.getByTestId(PredictEventScreenTestIds.BACK));
      await waitFor(() =>
        expect(messengerCall).toHaveBeenCalledWith(
          'PredictLiveDataService:watchEvents',
          'kalshi',
          SHOWN_EVENT_IDS,
          CARD_SCOPE,
        ),
      );
    });
  });

  it('shows Trending and Sports skeletons until the NFL read settles', async () => {
    let resolveNfl: (value: unknown) => void = () => undefined;
    mockPredictNextMessenger(
      (action: string, _venueId: string, feedId: PredictFeedId) => {
        if (action !== 'PredictMarketDataService:getFeed') {
          return Promise.resolve(undefined);
        }
        if (feedId === NFL_GAMES_FEED_ID) {
          return new Promise((resolve) => {
            resolveNfl = resolve;
          });
        }
        return Promise.resolve({
          venueId: 'kalshi',
          id: feedId,
          title: 'NCAAF Games',
          events: feedId === NCAA_GAMES_FEED_ID ? ncaaEvents : politicsEvents,
        });
      },
    );
    const view = renderPredictNext();

    // Politics does not wait for NFL.
    expect(
      await view.findByTestId(PredictHomeTestIds.event('kalshi', 'politics-1')),
    ).toBeOnTheScreen();
    expect(
      view.getAllByTestId(PredictHomeTestIds.HOME_TRENDING_SKELETON).length,
    ).toBeGreaterThan(0);
    expect(
      view.getAllByTestId(PredictHomeTestIds.HOME_SPORTS_SKELETON).length,
    ).toBeGreaterThan(0);
    // Trending ranks Games across both Games reads, so it waits for both.
    expect(
      view.queryByTestId(PredictHomeTestIds.event('kalshi', 'ncaa-1')),
    ).not.toBeOnTheScreen();

    await act(async () => {
      resolveNfl({
        venueId: 'kalshi',
        id: NFL_GAMES_FEED_ID,
        title: 'NFL Games',
        events: [...nflEvents, ...MORE_NFL_EVENTS],
      });
    });

    expect(
      await view.findByTestId(PredictHomeTestIds.event('kalshi', 'nfl-4')),
    ).toBeOnTheScreen();
    expect(
      view.getByTestId(PredictHomeTestIds.event('kalshi', 'ncaa-1')),
    ).toBeOnTheScreen();
    expect(
      view.queryByTestId(PredictHomeTestIds.HOME_TRENDING_SKELETON),
    ).not.toBeOnTheScreen();
    expect(
      view.queryByTestId(PredictHomeTestIds.HOME_SPORTS_SKELETON),
    ).not.toBeOnTheScreen();
  });

  it('fills Trending from the other reads while the NFL read fails, and recovers', async () => {
    configurePredictNextFeeds({ nfl: new Error('NFL failed') });
    const view = renderPredictNext();

    expect(
      await view.findByTestId(PredictHomeTestIds.event('kalshi', 'ncaa-1')),
    ).toBeOnTheScreen();
    expect(
      view.queryByTestId(PredictHomeTestIds.event('kalshi', 'nfl-1')),
    ).not.toBeOnTheScreen();
    expect(
      view.queryByTestId(PredictHomeTestIds.HOME_SPORTS),
    ).not.toBeOnTheScreen();
    expect(
      view.getByTestId(PredictHomeTestIds.HOME_GAMES_ERROR),
    ).toBeOnTheScreen();

    configurePredictNextFeeds();
    await act(async () => {
      focusManager.setFocused(false);
      focusManager.setFocused(true);
    });

    expect(
      await view.findByTestId(PredictHomeTestIds.event('kalshi', 'nfl-1')),
    ).toBeOnTheScreen();
  });

  it('keeps cached NFL Games visible when a later refetch fails', async () => {
    const view = renderPredictNext();
    await view.findByTestId(PredictHomeTestIds.event('kalshi', 'nfl-1'));
    configurePredictNextFeeds({ nfl: new Error('NFL refetch failed') });

    await act(async () => {
      focusManager.setFocused(false);
      focusManager.setFocused(true);
    });

    await waitFor(() =>
      expect(
        messengerCall.mock.calls.filter(
          ([action, , feedId]) =>
            action === 'PredictMarketDataService:getFeed' &&
            feedId === NFL_GAMES_FEED_ID,
        ),
      ).toHaveLength(2),
    );
    expect(
      within(view.getByTestId(PredictHomeTestIds.HOME_TRENDING)).getByTestId(
        PredictHomeTestIds.event('kalshi', 'nfl-1'),
      ),
    ).toBeOnTheScreen();
    expect(
      view.queryByTestId(PredictHomeTestIds.HOME_GAMES_ERROR),
    ).not.toBeOnTheScreen();
  });

  describe('row loading and failures', () => {
    /**
     * Holds every read of `feedId` until the returned release runs; every
     * other call keeps the configured answers.
     */
    const holdFeedRead = (feedId: PredictFeedId) => {
      const configured = messengerCall.getMockImplementation();
      let release: () => void = () => undefined;
      const held = new Promise<void>((resolve) => {
        release = resolve;
      });
      messengerCall.mockImplementation(
        (action: string, ...params: unknown[]) =>
          action === 'PredictMarketDataService:getFeed' && params[1] === feedId
            ? held.then(() => configured?.(action, ...params))
            : configured?.(action, ...params),
      );
      return () =>
        act(async () => {
          release();
        });
    };

    it('shows the Trending Games while the Politics read is still pending', async () => {
      // Two NFL and two NCAAF Games: Trending shows all four, Sports none.
      const releasePolitics = holdFeedRead(POLITICS_TRUMP_FEED_ID);
      const view = renderPredictNext();

      const trending = await view.findByTestId(
        PredictHomeTestIds.HOME_TRENDING,
      );
      await within(trending).findByTestId(
        PredictHomeTestIds.event('kalshi', 'ncaa-2'),
      );
      expect(rowEventIds(trending)).toEqual([
        'nfl-1',
        'nfl-2',
        'ncaa-1',
        'ncaa-2',
      ]);
      expect(
        view.queryByTestId(PredictHomeTestIds.HOME_TRENDING_SKELETON),
      ).not.toBeOnTheScreen();
      expect(
        view.getByTestId(
          PredictHomeTestIds.sectionLoading(POLITICS_FEED_SCREEN_ID),
        ),
      ).toBeOnTheScreen();

      await releasePolitics();

      expect(
        await view.findByTestId(
          PredictHomeTestIds.event('kalshi', 'politics-1'),
        ),
      ).toBeOnTheScreen();
      expect(
        rowEventIds(view.getByTestId(PredictHomeTestIds.HOME_TRENDING)),
      ).toEqual(['nfl-1', 'nfl-2', 'ncaa-1', 'ncaa-2']);
    });

    it('holds Sports on skeletons, and watches no row Event, until both Games reads settle', async () => {
      configureFullHomeFeeds();
      const releaseNcaa = holdFeedRead(NCAA_GAMES_FEED_ID);
      const view = renderPredictNext();

      await view.findByTestId(PredictHomeTestIds.event('kalshi', 'politics-1'));
      expect(
        view.getAllByTestId(PredictHomeTestIds.HOME_SPORTS_SKELETON).length,
      ).toBeGreaterThan(0);
      expect(
        view.getAllByTestId(PredictHomeTestIds.HOME_TRENDING_SKELETON).length,
      ).toBeGreaterThan(0);
      // With the NFL read alone, Trending would pick nfl-1 to nfl-5 and
      // Sports would show nfl-6. Neither row paints those partial picks.
      expect(
        view.queryAllByTestId(/^predict-next-event-kalshi-nfl-/),
      ).toHaveLength(0);
      expect(watchedEventIds()).toEqual(eventIdsOf(politicsEvents));

      await releaseNcaa();

      const sports = view.getByTestId(PredictHomeTestIds.HOME_SPORTS);
      await within(sports).findByTestId(
        PredictHomeTestIds.event('kalshi', 'nfl-4'),
      );
      expect(rowEventIds(sports)).toEqual(SPORTS_EVENT_IDS);
      expect(
        rowEventIds(view.getByTestId(PredictHomeTestIds.HOME_TRENDING)),
      ).toEqual(TRENDING_EVENT_IDS);
    });

    it('shows one Retry when both Games reads fail and recovers both rows in place', async () => {
      configurePredictNextFeeds({
        nfl: new Error('NFL failed'),
        ncaa: new Error('NCAAF failed'),
      });
      const announce = jest.spyOn(
        AccessibilityInfo,
        'announceForAccessibility',
      );
      const view = renderPredictNext();

      expect(
        await view.findByTestId(PredictHomeTestIds.HOME_GAMES_ERROR),
      ).toBeOnTheScreen();
      expect(view.getByText('Games couldn’t be loaded.')).toBeOnTheScreen();
      expect(announce).toHaveBeenCalledWith('Games couldn’t be loaded.');
      await view.findByTestId(PredictHomeTestIds.event('kalshi', 'politics-1'));
      expect(
        view.getAllByTestId(PredictHomeTestIds.HOME_GAMES_RETRY),
      ).toHaveLength(1);
      // The failed reads leave their skeletons one render after the error row.
      await waitFor(() =>
        expect(
          view.queryByTestId(PredictHomeTestIds.HOME_TRENDING),
        ).not.toBeOnTheScreen(),
      );
      expect(
        view.queryByTestId(PredictHomeTestIds.HOME_SPORTS),
      ).not.toBeOnTheScreen();

      configureFullHomeFeeds();
      messengerCall.mockClear();
      // Retry alone recovers: Home stays focused and in the foreground.
      fireEvent.press(view.getByTestId(PredictHomeTestIds.HOME_GAMES_RETRY));

      const trending = await view.findByTestId(
        PredictHomeTestIds.HOME_TRENDING,
      );
      await within(trending).findByTestId(
        PredictHomeTestIds.event('kalshi', 'nfl-3'),
      );
      expect(rowEventIds(trending)).toEqual(TRENDING_EVENT_IDS);
      expect(
        rowEventIds(view.getByTestId(PredictHomeTestIds.HOME_SPORTS)),
      ).toEqual(SPORTS_EVENT_IDS);
      expect(
        view.queryByTestId(PredictHomeTestIds.HOME_GAMES_ERROR),
      ).not.toBeOnTheScreen();
      // Retry reads the two failed Feeds again, and only those.
      expect(feedCalls(NFL_GAMES_FEED_ID)).toHaveLength(1);
      expect(feedCalls(NCAA_GAMES_FEED_ID)).toHaveLength(1);
      expect(feedCalls(POLITICS_TRUMP_FEED_ID)).toHaveLength(0);
    });

    it('offers Retry when the NFL read alone fails and rereads only that read', async () => {
      configurePredictNextFeeds({
        nfl: new Error('NFL failed'),
        ncaa: [...ncaaEvents, ...MORE_NCAA_EVENTS],
      });
      const view = renderPredictNext();

      await view.findByTestId(PredictHomeTestIds.event('kalshi', 'ncaa-1'));
      expect(
        view.getByTestId(PredictHomeTestIds.HOME_GAMES_ERROR),
      ).toBeOnTheScreen();
      expect(
        view.queryByTestId(PredictHomeTestIds.HOME_SPORTS),
      ).not.toBeOnTheScreen();

      configureFullHomeFeeds();
      messengerCall.mockClear();
      fireEvent.press(view.getByTestId(PredictHomeTestIds.HOME_GAMES_RETRY));

      const sports = await view.findByTestId(PredictHomeTestIds.HOME_SPORTS);
      await within(sports).findByTestId(
        PredictHomeTestIds.event('kalshi', 'nfl-4'),
      );
      expect(rowEventIds(sports)).toEqual(SPORTS_EVENT_IDS);
      expect(
        view.queryByTestId(PredictHomeTestIds.HOME_GAMES_ERROR),
      ).not.toBeOnTheScreen();
      expect(feedCalls(NFL_GAMES_FEED_ID)).toHaveLength(1);
      expect(feedCalls(NCAA_GAMES_FEED_ID)).toHaveLength(0);
    });
  });

  it('keeps a Game that goes live in its Trending place until the Feed is read again', async () => {
    const nfl = [
      scheduledGame('nfl-1', 'Bills', 'Rams', 'NFL'),
      scheduledGame('nfl-2', 'Chiefs', 'Broncos', 'NFL'),
      scheduledGame('nfl-3', 'Bears', 'Lions', 'NFL'),
    ];
    const ncaa = [
      scheduledGame('ncaa-1', 'Clemson', 'Duke', 'NCAAF'),
      scheduledGame('ncaa-2', 'Georgia', 'Florida', 'NCAAF'),
    ];
    configurePredictNextFeeds({ nfl, ncaa });
    const view = renderPredictNext();
    const trending = await view.findByTestId(PredictHomeTestIds.HOME_TRENDING);
    await within(trending).findByTestId(
      PredictHomeTestIds.event('kalshi', 'nfl-3'),
    );
    const snapshotOrder = ['nfl-1', 'nfl-2', 'nfl-3', 'ncaa-1', 'ncaa-2'];
    expect(rowEventIds(trending)).toEqual(snapshotOrder);

    act(() => {
      publishPredictNextGameLiveUpdate({
        venueId: 'kalshi' as PredictVenueId,
        eventId: 'nfl-3' as PredictEntityId,
        type: 'football_game',
        status: 'in_progress',
        score: { away: '0', home: '0' },
        period: 'Q1',
        clock: '14:00',
        observedAt: '2026-11-15T18:05:00.000Z' as PredictTimestamp,
      });
    });

    // The card shows the live status, but the carousel keeps its snapshot.
    expect(
      within(
        view.getByTestId(PredictHomeTestIds.event('kalshi', 'nfl-3')),
      ).getByText('Q1 14:00'),
    ).toBeOnTheScreen();
    expect(
      rowEventIds(view.getByTestId(PredictHomeTestIds.HOME_TRENDING)),
    ).toEqual(snapshotOrder);

    // The next Feed read returns the Game live, and ranks it first.
    configurePredictNextFeeds({
      nfl: [
        nfl[0],
        nfl[1],
        makePredictNextGameEvent('nfl-3', 'Bears', 'Lions', 'NFL'),
      ],
      ncaa,
    });
    await act(async () => {
      focusManager.setFocused(false);
      focusManager.setFocused(true);
    });

    await waitFor(() =>
      expect(
        rowEventIds(view.getByTestId(PredictHomeTestIds.HOME_TRENDING)),
      ).toEqual(['nfl-3', 'nfl-1', 'nfl-2', 'ncaa-1', 'ncaa-2']),
    );
  });

  it('hides the Sports row when the NFL read has no Games', async () => {
    configurePredictNextFeeds({ nfl: [] });
    const view = renderPredictNext();

    expect(
      await view.findByTestId(PredictHomeTestIds.event('kalshi', 'ncaa-1')),
    ).toBeOnTheScreen();
    expect(
      view.queryByTestId(PredictHomeTestIds.HOME_SPORTS),
    ).not.toBeOnTheScreen();
  });

  it('returns to Home after opening the immutable Event from a card', async () => {
    mockPredictNextMessenger((action: string, _venueId: string, id: string) => {
      if (action === 'PredictMarketDataService:getEvent') {
        return Promise.resolve(nflEvents.find((event) => event.id === id));
      }
      if (action === 'PredictPortfolioService:getPositions') {
        return Promise.resolve({ venueId: 'kalshi', positions: [] });
      }
      return Promise.resolve({
        venueId: 'kalshi',
        id,
        title: 'Games',
        events: id === 'sports-football-nfl-games' ? nflEvents : ncaaEvents,
      });
    });
    const view = renderPredictNext();

    fireEvent.press(
      await view.findByTestId(
        PredictHomeTestIds.eventContent('kalshi', 'nfl-1'),
      ),
    );

    expect(
      await view.findByTestId(PredictEventScreenTestIds.GAME_HEADER),
    ).toBeOnTheScreen();
    // nfl-1 has a single Game Lines tab, so the screen hides the tab bar.
    expect(
      await view.findByTestId(
        EventMarketLayoutSectionTestIds.section('moneyline'),
      ),
    ).toBeOnTheScreen();
    expect(
      view.queryByTestId(EventMarketListTestIds.TABS),
    ).not.toBeOnTheScreen();
    expect(messengerCall.mock.calls).toEqual(
      expect.arrayContaining([
        expect.arrayContaining([
          'PredictMarketDataService:getEvent',
          'kalshi',
          'nfl-1',
        ]),
      ]),
    );

    fireEvent.press(view.getByTestId(PredictEventScreenTestIds.BACK));

    expect(await view.findByTestId(PredictHomeTestIds.HOME)).toBeOnTheScreen();
  });

  it('opens the Order flow when a Home game quote is pressed', async () => {
    const view = renderTradingHome();
    const card = await view.findByTestId(
      PredictHomeTestIds.event('kalshi', 'nfl-1'),
    );

    fireEvent.press(
      within(card).getByTestId(PredictHomeTestIds.gameQuote('nfl-1', 'away')),
    );

    // The Order flow opens in place; the Home screen does not navigate.
    expect(view.getByTestId(PredictOrderFlowTestIds.SHEET)).toBeOnTheScreen();
    expect(view.getByTestId(PredictHomeTestIds.HOME)).toBeOnTheScreen();
    expect(
      view.queryByTestId(PredictEventScreenTestIds.VIEW),
    ).not.toBeOnTheScreen();
  });

  describe('capability-gated Feed sections', () => {
    const buyButtons = (view: ReturnType<typeof renderPredictNext>) =>
      view.queryAllByLabelText(/, buy$/);

    it('renders every section the Venue supports, with search and buy', async () => {
      const view = renderPredictNext();

      expect(
        await view.findByTestId(PredictHomeTestIds.event('kalshi', 'nfl-1')),
      ).toBeOnTheScreen();
      expect(
        view.getByTestId(PredictHomeTestIds.event('kalshi', 'ncaa-1')),
      ).toBeOnTheScreen();
      expect(
        view.getByTestId(PredictHomeTestIds.section(POLITICS_FEED_SCREEN_ID)),
      ).toBeOnTheScreen();
      expect(view.getByTestId(PredictHomeTestIds.SEARCH)).toBeOnTheScreen();
      expect(buyButtons(view).length).toBeGreaterThan(0);
      expect(
        view.queryByTestId(PredictHomeTestIds.SECTIONS_UNAVAILABLE),
      ).not.toBeOnTheScreen();
    });

    it('omits a section whose Feed key the Venue lacks and never reads its Feed', async () => {
      configurePredictNextCatalog({
        ...KALSHI_STATIC_VENUE_CATALOG,
        feeds: { 'nfl-games': KALSHI_STATIC_VENUE_CATALOG.feeds['nfl-games'] },
      });
      const view = renderPredictNext();

      expect(
        await view.findByTestId(PredictHomeTestIds.event('kalshi', 'nfl-1')),
      ).toBeOnTheScreen();
      expect(
        view.queryByTestId(PredictHomeTestIds.event('kalshi', 'ncaa-1')),
      ).not.toBeOnTheScreen();
      expect(feedCalls().map(([, , feedId]) => feedId)).not.toContain(
        NCAA_GAMES_FEED_ID,
      );
    });

    it('shows a placeholder and reads no Feed while capabilities load', async () => {
      configurePredictNextCatalog('pending');
      const view = renderPredictNext();

      expect(
        await view.findByTestId(PredictHomeTestIds.SECTIONS_LOADING),
      ).toBeOnTheScreen();
      await view.findByTestId(PredictHomeTestIds.BALANCE_AMOUNT);
      expect(
        view.queryByTestId(PredictHomeTestIds.HOME_TRENDING),
      ).not.toBeOnTheScreen();
      expect(
        view.queryByTestId(PredictHomeTestIds.HOME_SPORTS),
      ).not.toBeOnTheScreen();
      expect(
        view.queryByTestId(PredictHomeTestIds.SEARCH),
      ).not.toBeOnTheScreen();
      expect(feedCalls()).toHaveLength(0);
    });

    it('shows a retryable failure and renders the sections after recovery', async () => {
      configurePredictNextCatalog(
        PredictError.from(PredictErrorCode.SERVICE_DEGRADED),
      );
      const view = renderPredictNext();

      expect(
        await view.findByTestId(PredictHomeTestIds.SECTIONS_ERROR),
      ).toHaveTextContent('Markets couldn’t be loaded.', { exact: false });
      expect(
        view.queryByTestId(PredictHomeTestIds.HOME_TRENDING),
      ).not.toBeOnTheScreen();
      expect(feedCalls()).toHaveLength(0);

      configurePredictNextCatalog(KALSHI_STATIC_VENUE_CATALOG);
      fireEvent.press(view.getByTestId(PredictHomeTestIds.SECTIONS_RETRY));

      expect(
        await view.findByTestId(PredictHomeTestIds.event('kalshi', 'nfl-1')),
      ).toBeOnTheScreen();
      expect(
        view.queryByTestId(PredictHomeTestIds.SECTIONS_ERROR),
      ).not.toBeOnTheScreen();
    });

    it.each([
      ['a malformed catalog', { venueId: 'kalshi', actions: 'buy' }],
      ["another Venue's catalog", POLYMARKET_STATIC_VENUE_CATALOG],
    ])('enables nothing for %s', async (_name, catalog) => {
      configurePredictNextCatalog(catalog);
      const view = renderPredictNext();

      expect(
        await view.findByTestId(PredictHomeTestIds.SECTIONS_UNAVAILABLE),
      ).toHaveTextContent('No markets are available right now.');
      expect(
        view.queryByTestId(PredictHomeTestIds.HOME_TRENDING),
      ).not.toBeOnTheScreen();
      expect(
        view.queryByTestId(PredictHomeTestIds.SEARCH),
      ).not.toBeOnTheScreen();
      expect(view.getByTestId(PredictHomeTestIds.POSITIONS)).toBeOnTheScreen();
      expect(feedCalls()).toHaveLength(0);
    });

    it('enables nothing when the catalog read returns no catalog', async () => {
      configurePredictNextCatalog(undefined);
      const view = renderPredictNext();

      expect(
        await view.findByTestId(PredictHomeTestIds.SECTIONS_ERROR),
      ).toBeOnTheScreen();
      expect(
        view.queryByTestId(PredictHomeTestIds.HOME_TRENDING),
      ).not.toBeOnTheScreen();
      expect(
        view.queryByTestId(PredictHomeTestIds.SEARCH),
      ).not.toBeOnTheScreen();
      expect(feedCalls()).toHaveLength(0);
    });

    it('shows prices without buy buttons when the Venue does not support buy', async () => {
      configurePredictNextCatalog({
        ...KALSHI_STATIC_VENUE_CATALOG,
        actions: ['sell'],
        searchSupported: false,
      });
      const view = renderPredictNext();

      const card = await view.findByTestId(
        PredictHomeTestIds.event('kalshi', 'nfl-1'),
      );
      expect(
        within(card).getByTestId(PredictHomeTestIds.gameQuote('nfl-1', 'away')),
      ).toBeOnTheScreen();
      expect(buyButtons(view)).toHaveLength(0);
      expect(
        view.queryByTestId(PredictHomeTestIds.SEARCH),
      ).not.toBeOnTheScreen();
    });
  });

  describe('Politics section', () => {
    it('shows the Politics section with its Trump preview Events', async () => {
      const view = renderPredictNext();

      const section = await waitFor(() =>
        view.getByTestId(PredictHomeTestIds.section(POLITICS_FEED_SCREEN_ID)),
      );
      expect(section).toBeOnTheScreen();
      expect(
        within(
          view.getByTestId(
            PredictHomeTestIds.sectionHeader(POLITICS_FEED_SCREEN_ID),
          ),
        ).getByText('Politics'),
      ).toBeOnTheScreen();
      expect(
        await view.findByTestId(
          PredictHomeTestIds.event('kalshi', 'politics-1'),
        ),
      ).toBeOnTheScreen();
      expect(messengerCall).toHaveBeenCalledWith(
        'PredictMarketDataService:getFeed',
        'kalshi',
        POLITICS_TRUMP_FEED_ID,
        { limit: 7 },
      );
    });

    it('shows a binary Politics Event as the default card with Yes and No rows', async () => {
      const view = renderPredictNext();

      const card = await view.findByTestId(
        PredictHomeTestIds.event('kalshi', 'politics-1'),
      );
      expect(
        within(card).getByTestId(
          PredictHomeTestIds.outcome('politics-1', 'yes'),
        ),
      ).toHaveTextContent('42%');
      expect(
        within(card).getByTestId(
          PredictHomeTestIds.outcome('politics-1', 'no'),
        ),
      ).toHaveTextContent('58%');
      expect(
        within(card).queryByTestId(PredictHomeTestIds.category('politics-1')),
      ).not.toBeOnTheScreen();
    });

    it('opens the Politics Feed Screen from the section header', async () => {
      const view = renderPredictNext();
      await view.findByTestId(PredictHomeTestIds.event('kalshi', 'politics-1'));

      fireEvent.press(
        view.getByTestId(
          PredictHomeTestIds.sectionHeader(POLITICS_FEED_SCREEN_ID),
        ),
      );

      // Loaded Politics rows also show a "Politics" category label, so the
      // screen title is read from the header only.
      expect(
        await view.findByTestId(PredictFeedScreenTestIds.HEADER),
      ).toBeOnTheScreen();
      expect(
        within(view.getByTestId(PredictFeedScreenTestIds.HEADER)).getByText(
          'Politics',
        ),
      ).toBeOnTheScreen();
    });

    it('opens the Event screen from a Politics card', async () => {
      const view = renderPredictNext();

      fireEvent.press(
        await view.findByTestId(
          PredictHomeTestIds.eventContent('kalshi', 'politics-1'),
        ),
      );

      // The screen's root is replaced when the Event read settles, so wait
      // for the loaded header rather than the loading chrome.
      expect(
        await view.findByTestId(PredictEventScreenTestIds.STANDARD_HEADER),
      ).toBeOnTheScreen();
    });

    it('hides the Politics section and reads no Politics Feed when the Venue lacks the Trump key', async () => {
      configurePredictNextCatalog({
        ...KALSHI_STATIC_VENUE_CATALOG,
        feeds: {
          'nfl-games': KALSHI_STATIC_VENUE_CATALOG.feeds['nfl-games'],
          'politics-congress':
            KALSHI_STATIC_VENUE_CATALOG.feeds['politics-congress'],
          'politics-iran': KALSHI_STATIC_VENUE_CATALOG.feeds['politics-iran'],
        },
      });
      const view = renderPredictNext();

      expect(
        await view.findByTestId(PredictHomeTestIds.event('kalshi', 'nfl-1')),
      ).toBeOnTheScreen();
      expect(
        view.queryByTestId(PredictHomeTestIds.section(POLITICS_FEED_SCREEN_ID)),
      ).not.toBeOnTheScreen();
      expect(
        messengerCall.mock.calls.filter(
          ([action, , feedId]) =>
            action === 'PredictMarketDataService:getFeed' &&
            feedId === POLITICS_TRUMP_FEED_ID,
        ),
      ).toHaveLength(0);
    });
  });

  describe('V1 Home (PRED-1609)', () => {
    const LIVE_GAMES_FEED_ID = 'live-games-feed' as PredictFeedId;
    const TRENDING_FEED_ID = 'trending-feed' as PredictFeedId;
    const liveGames = [
      makePredictNextGameEvent('live-1', 'Bills', 'Rams', 'NFL'),
      makePredictNextGameEvent('live-2', 'Chiefs', 'Broncos', 'NFL'),
    ];
    const markets = Array.from({ length: 8 }, (_, index) => ({
      ...makePredictNextEvent(`market-${index + 1}`, `Market ${index + 1}?`),
      category: 'Economics',
    }));
    /** Trending ranks the Live now Games among its first Events. */
    const trendingEvents = [
      liveGames[0],
      markets[0],
      liveGames[1],
      ...markets.slice(1),
    ];

    beforeEach(() => {
      configurePredictNextCatalog({
        ...KALSHI_STATIC_VENUE_CATALOG,
        feeds: {
          ...KALSHI_STATIC_VENUE_CATALOG.feeds,
          'live-games': LIVE_GAMES_FEED_ID,
          trending: TRENDING_FEED_ID,
        },
        home: {
          sections: [
            {
              kind: 'trending',
              sources: ['live-games'],
              title: 'Live now',
              limit: 5,
              screen: 'sports',
            },
            { kind: 'categories' },
            {
              kind: 'feed-preview',
              id: 'trending',
              title: 'Trending',
              feed: 'trending',
              limit: 5,
              screen: 'trending',
            },
          ],
        },
      });
      mockPredictNextMessenger(
        async (action: string, venueId: string, feedId: string) => {
          if (action === 'PredictMarketDataService:getFeed') {
            const events =
              feedId === LIVE_GAMES_FEED_ID ? liveGames : trendingEvents;
            return { venueId, id: feedId, title: '', events };
          }
          if (action === 'PredictPortfolioService:getBalance') {
            return { venueId, currency: 'USD', available: '1' };
          }
          return undefined;
        },
      );
    });

    afterEach(() => {
      resetPredictNextCatalog();
      netInfoMock.__resetMockNetInfo();
    });

    it('shows Live now, the Categories, then five Trending Events Live now does not show', async () => {
      const view = renderPredictNext();

      const trending = await view.findByTestId(
        PredictHomeTestIds.section('trending'),
      );
      await waitFor(() =>
        expect(rowEventIds(trending)).toEqual([
          'market-1',
          'market-2',
          'market-3',
          'market-4',
          'market-5',
        ]),
      );
      expect(
        rowEventIds(view.getByTestId(PredictHomeTestIds.HOME_TRENDING)),
      ).toEqual(['live-1', 'live-2']);
      expect(
        within(
          view.getByTestId(PredictHomeTestIds.sectionHeader('trending')),
        ).getByText(strings('predict_next.home_feed.trending')),
      ).toBeOnTheScreen();
      const sectionIds: string[] = [
        PredictHomeTestIds.HOME_TRENDING,
        PredictHomeTestIds.CATEGORIES_LIST,
        PredictHomeTestIds.section('trending'),
      ];
      const sectionsInOrder = view.UNSAFE_root.findAll((node) =>
        sectionIds.includes(node.props.testID),
      ).map((node) => node.props.testID);
      expect([...new Set(sectionsInOrder)]).toEqual(sectionIds);
      expect(
        feedCalls(TRENDING_FEED_ID).map(([, , , params]) => params),
      ).toEqual([{ limit: 10 }]);
    });

    it('shows three Trending Events on a slow cellular link', async () => {
      netInfoMock.__setMockNetInfo({
        type: 'cellular',
        isInternetReachable: true,
        details: { cellularGeneration: '3g' },
      });
      const view = renderPredictNext();

      const trending = await view.findByTestId(
        PredictHomeTestIds.section('trending'),
      );
      await waitFor(() =>
        expect(rowEventIds(trending)).toEqual([
          'market-1',
          'market-2',
          'market-3',
        ]),
      );
      expect(
        feedCalls(TRENDING_FEED_ID).map(([, , , params]) => params),
      ).toEqual([{ limit: 8 }]);
    });
  });

  describe('Categories section', () => {
    const chipIds = (view: ReturnType<typeof renderPredictNext>) =>
      within(view.getByTestId(PredictHomeTestIds.CATEGORIES_LIST))
        .getAllByRole('button')
        .map((chip) => chip.props.testID);

    it('shows the catalog Categories as chips without a header, in catalog order', async () => {
      const view = renderPredictNext();

      const categories = await view.findByTestId(PredictHomeTestIds.CATEGORIES);
      expect(within(categories).queryByRole('header')).not.toBeOnTheScreen();
      expect(chipIds(view)).toEqual([
        PredictHomeTestIds.categoryChip('sports'),
        PredictHomeTestIds.categoryChip('politics'),
      ]);
      expect(
        view.getByTestId(PredictHomeTestIds.categoryChip('sports')),
      ).toHaveTextContent('Sports');
      expect(
        view.getByTestId(PredictHomeTestIds.categoryChipIcon('sports')),
      ).toBeOnTheScreen();
      expect(
        view.getByTestId(PredictHomeTestIds.categoryChip('politics')),
      ).toHaveTextContent('Politics');
      expect(
        view.getByTestId(PredictHomeTestIds.categoryChipIcon('politics')),
      ).toBeOnTheScreen();
    });

    it('follows the order the catalog gives', async () => {
      configurePredictNextCatalog({
        ...KALSHI_STATIC_VENUE_CATALOG,
        categories: ['politics', 'sports'],
      });
      const view = renderPredictNext();

      await view.findByTestId(PredictHomeTestIds.CATEGORIES);

      expect(chipIds(view)).toEqual([
        PredictHomeTestIds.categoryChip('politics'),
        PredictHomeTestIds.categoryChip('sports'),
      ]);
    });

    it('sits below the Trending and Sports rows and above Politics', async () => {
      configureFullHomeFeeds();
      const queryClient = createComponentViewQueryClient();
      try {
        const view = renderPredictNext(false, { queryClient });

        // Cold shard 3 runs PredictHome first; await feed query settlement in
        // act instead of racing findBy's 5 s wall clock against GC/coverage.
        await act(async () => {
          await waitForPredictFeedQueries(queryClient, [
            NFL_GAMES_FEED_ID,
            NCAA_GAMES_FEED_ID,
            POLITICS_TRUMP_FEED_ID,
          ]);
        });

        expect(
          view.getByTestId(PredictHomeTestIds.event('kalshi', 'nfl-4')),
        ).toBeOnTheScreen();
        expect(
          view.getByTestId(PredictHomeTestIds.event('kalshi', 'politics-1')),
        ).toBeOnTheScreen();
        const order = [
          PredictHomeTestIds.HOME_TRENDING,
          PredictHomeTestIds.HOME_SPORTS,
          PredictHomeTestIds.CATEGORIES,
          PredictHomeTestIds.section(POLITICS_FEED_SCREEN_ID),
        ];
        const blocks = view.getAllByTestId(
          new RegExp(`^(${order.join('|')})$`),
        );
        expect(blocks.map((block) => block.props.testID)).toEqual(order);
      } finally {
        queryClient.clear();
      }
    });

    it('opens the Politics Feed Screen on the Trump tab from the Politics chip', async () => {
      const queryClient = createComponentViewQueryClient();
      try {
        const view = renderPredictNext(false, { queryClient });

        // The Categories chips mount only once the Venue catalog read settles;
        // await that query's settlement instead of racing findBy's 5 s wall
        // clock against GC/coverage on a loaded shard.
        await waitForPredictQuerySettled(queryClient, [
          'PredictMarketDataService:getVenueCatalog',
          KALSHI_VENUE_ID,
        ]);

        fireEvent.press(
          view.getByTestId(PredictHomeTestIds.categoryChip('politics')),
        );

        const feedScreen = await view.findByTestId(
          PredictFeedScreenTestIds.VIEW,
        );
        expect(within(feedScreen).getByText('Politics')).toBeOnTheScreen();
        expect(
          within(feedScreen).getByTestId(PredictFeedScreenTestIds.tab('trump'))
            .props.accessibilityState,
        ).toEqual({ selected: true });
      } finally {
        queryClient.clear();
      }
    });

    it('opens the Sports Feed Screen with NFL and NCAAF tabs, NFL first, from the Sports chip', async () => {
      const view = renderPredictNext();

      fireEvent.press(
        await view.findByTestId(PredictHomeTestIds.categoryChip('sports')),
      );

      const feedScreen = await view.findByTestId(PredictFeedScreenTestIds.VIEW);
      expect(within(feedScreen).getByText('Sports')).toBeOnTheScreen();
      expect(feedScreenTabLabels(feedScreen)).toEqual(['NFL', 'NCAAF']);
      expect(
        within(feedScreen).getByTestId(PredictFeedScreenTestIds.tab('nfl'))
          .props.accessibilityState,
      ).toEqual({ selected: true });
    });

    it('switches the Sports Feed Screen to NCAAF games', async () => {
      const view = renderPredictNext();

      fireEvent.press(
        await view.findByTestId(PredictHomeTestIds.categoryChip('sports')),
      );
      fireEvent.press(
        await view.findByTestId(PredictFeedScreenTestIds.tab('ncaaf')),
      );

      await waitFor(() =>
        expect(
          view.getByTestId(PredictFeedScreenTestIds.tab('ncaaf')).props
            .accessibilityState,
        ).toEqual({ selected: true }),
      );
      const list = await view.findByTestId(PredictFeedScreenTestIds.LIST);
      expect(
        await within(list).findByTestId(
          PredictHomeTestIds.event('kalshi', 'ncaa-1'),
        ),
      ).toBeOnTheScreen();
      expect(
        within(list).queryByTestId(PredictHomeTestIds.event('kalshi', 'nfl-1')),
      ).not.toBeOnTheScreen();
    });

    it('shows NFL games without a tab bar when the Venue has no college Games Feed', async () => {
      const { 'college-football-games': _collegeGames, ...feeds } =
        KALSHI_STATIC_VENUE_CATALOG.feeds;
      configurePredictNextCatalog({ ...KALSHI_STATIC_VENUE_CATALOG, feeds });
      const view = renderPredictNext();

      fireEvent.press(
        await view.findByTestId(PredictHomeTestIds.categoryChip('sports')),
      );

      const list = await view.findByTestId(PredictFeedScreenTestIds.LIST);
      await within(list).findByTestId(
        PredictHomeTestIds.event('kalshi', 'nfl-1'),
      );
      expect(
        view.queryByTestId(PredictFeedScreenTestIds.TABS),
      ).not.toBeOnTheScreen();
    });

    it("opens the tab of the Category's own Feed", async () => {
      configurePredictNextCatalog({
        ...KALSHI_STATIC_VENUE_CATALOG,
        feeds: {
          ...KALSHI_STATIC_VENUE_CATALOG.feeds,
          politics: KALSHI_STATIC_VENUE_CATALOG.feeds['politics-iran'],
        },
      });
      const view = renderPredictNext();

      fireEvent.press(
        await view.findByTestId(PredictHomeTestIds.categoryChip('politics')),
      );

      const feedScreen = await view.findByTestId(PredictFeedScreenTestIds.VIEW);
      expect(
        within(feedScreen).getByTestId(PredictFeedScreenTestIds.tab('iran'))
          .props.accessibilityState,
      ).toEqual({ selected: true });
    });

    it.each([
      ['lists no Categories', { categories: [] }],
      [
        'drops the Category Feed keys',
        {
          feeds: {
            'nfl-games': KALSHI_STATIC_VENUE_CATALOG.feeds['nfl-games'],
          },
        },
      ],
      [
        'lists only a Category mobile has no Feed Screen for',
        { feeds: { crypto: 'crypto' }, categories: ['crypto'] },
      ],
      [
        'lists a Category whose Feed Screen has no tab the Venue supports',
        {
          feeds: { politics: KALSHI_STATIC_VENUE_CATALOG.feeds.politics },
          categories: ['politics'],
        },
      ],
    ])('hides the section when the catalog %s', async (_name, patch) => {
      configurePredictNextCatalog({ ...KALSHI_STATIC_VENUE_CATALOG, ...patch });
      const view = renderPredictNext();

      await view.findByTestId(PredictHomeTestIds.BALANCE_AMOUNT);

      expect(
        view.queryByTestId(PredictHomeTestIds.CATEGORIES),
      ).not.toBeOnTheScreen();
    });

    it('shows a Category added only on the server, labelled with its screen title, and opens that screen', async () => {
      configurePredictNextCatalog({
        ...KALSHI_STATIC_VENUE_CATALOG,
        feeds: {
          ...KALSHI_STATIC_VENUE_CATALOG.feeds,
          economics: 'economics-fed',
          'economics-fed': 'economics-fed',
        },
        categories: [...KALSHI_STATIC_VENUE_CATALOG.categories, 'economics'],
        screens: [
          ...KALSHI_STATIC_VENUE_CATALOG.screens,
          {
            id: 'economics',
            title: 'Economics',
            tabs: [{ id: 'fed', title: 'Fed', feed: 'economics-fed' }],
          },
        ],
      });
      const view = renderPredictNext();

      await view.findByTestId(PredictHomeTestIds.CATEGORIES);
      expect(chipIds(view)).toEqual([
        PredictHomeTestIds.categoryChip('sports'),
        PredictHomeTestIds.categoryChip('politics'),
        PredictHomeTestIds.categoryChip('economics'),
      ]);
      expect(
        view.getByTestId(PredictHomeTestIds.categoryChip('economics')),
      ).toHaveTextContent('Economics');

      fireEvent.press(
        view.getByTestId(PredictHomeTestIds.categoryChip('economics')),
      );

      const header = await view.findByTestId(PredictFeedScreenTestIds.HEADER);
      expect(within(header).getByText('Economics')).toBeOnTheScreen();
      expect(
        view.queryByTestId(PredictFeedScreenTestIds.TABS),
      ).not.toBeOnTheScreen();
    });

    it('drops the chip of a Category whose screen the server removed', async () => {
      configurePredictNextCatalog({
        ...KALSHI_STATIC_VENUE_CATALOG,
        screens: KALSHI_STATIC_VENUE_CATALOG.screens.filter(
          ({ id }) => id !== 'politics',
        ),
      });
      const view = renderPredictNext();

      await view.findByTestId(PredictHomeTestIds.CATEGORIES);

      expect(chipIds(view)).toEqual([
        PredictHomeTestIds.categoryChip('sports'),
      ]);
    });

    it.each([
      ["another Venue's catalog", POLYMARKET_STATIC_VENUE_CATALOG],
      ['a pending catalog', 'pending' as const],
    ])('shows no Categories for %s', async (_name, catalog) => {
      configurePredictNextCatalog(catalog);
      const view = renderPredictNext();

      await view.findByTestId(PredictHomeTestIds.BALANCE_AMOUNT);

      expect(
        view.queryByTestId(PredictHomeTestIds.CATEGORIES),
      ).not.toBeOnTheScreen();
    });
  });

  describe('venue-generic Home', () => {
    it('renders the rows and Feeds of an arbitrary Venue descriptor', async () => {
      // A feed set Kalshi's catalog does not have: college football only,
      // under Feed IDs of its own, plus a key Home has no section for.
      const testFeedId = 'test-college-games' as PredictFeedId;
      configurePredictNextCatalog({
        venueId: 'kalshi',
        actions: ['buy'],
        feeds: {
          'college-football-games': testFeedId,
          trending: 'test-trending',
        },
        searchSupported: false,
        // Kalshi's layout: the parser keeps only what this Venue's Feeds serve.
        home: KALSHI_STATIC_VENUE_CATALOG.home,
      });
      const testEvents = [
        makePredictNextGameEvent('test-1', 'Owls', 'Hawks', 'NCAAF'),
        makePredictNextGameEvent('test-2', 'Bears', 'Wolves', 'NCAAF'),
      ];
      mockPredictNextMessenger((action: string, venueId: string) => {
        if (action === 'PredictMarketDataService:getFeed') {
          return Promise.resolve({
            venueId,
            id: testFeedId,
            title: 'Test Games',
            events: testEvents,
          });
        }
        if (action === 'PredictPortfolioService:getBalance') {
          return Promise.resolve({ venueId, currency: 'USD', available: '1' });
        }
        return Promise.resolve(undefined);
      });
      const view = renderPredictNext();

      const trending = await view.findByTestId(
        PredictHomeTestIds.HOME_TRENDING,
      );
      expect(
        await within(trending).findByTestId(
          PredictHomeTestIds.event('kalshi', 'test-1'),
        ),
      ).toBeOnTheScreen();
      expect(
        within(trending).getByTestId(
          PredictHomeTestIds.event('kalshi', 'test-2'),
        ),
      ).toBeOnTheScreen();
      // Without an NFL Feed there is no Sports row.
      expect(
        view.queryByTestId(PredictHomeTestIds.HOME_SPORTS),
      ).not.toBeOnTheScreen();
      expect(
        view.queryByTestId(PredictHomeTestIds.SEARCH),
      ).not.toBeOnTheScreen();
      expect(
        callsTo('PredictMarketDataService:getFeed').map(
          ([, venueId, feedId, params]) => [venueId, feedId, params],
        ),
      ).toEqual([['kalshi', testFeedId, { limit: 5 }]]);
    });

    describe('for a Venue other than Kalshi', () => {
      // Polymarket's bundled descriptor: search, but none of Home's Feed keys.
      const venueId = 'polymarket' as PredictVenueId;

      beforeEach(() => {
        mockPredictNextMessenger((action: string, requestedVenueId: string) => {
          if (action === 'PredictPortfolioService:getPortfolioSummary') {
            return Promise.resolve(
              makePredictNextSummary({
                venueId: requestedVenueId,
                availableBalance: '42',
                positionsValue: '0',
                totalValue: '42',
              }),
            );
          }
          if (action === 'PredictPortfolioService:getPositions') {
            return Promise.resolve({
              venueId: requestedVenueId,
              positions: [],
            });
          }
          if (action === 'PredictPortfolioService:getActivity') {
            return Promise.resolve({
              venueId: requestedVenueId,
              activity: [],
            });
          }
          if (action === 'PredictMarketDataService:searchEvents') {
            return Promise.resolve({ venueId: requestedVenueId, events: [] });
          }
          return Promise.resolve(undefined);
        });
      });

      it('reads everything for the Active Venue and never for Kalshi', async () => {
        const view = renderPredictNext(false, { venueId });

        expect(
          await view.findByTestId(PredictHomeTestIds.BALANCE_AMOUNT),
        ).toHaveTextContent('$42.00');
        expect(
          await view.findByTestId(PredictHomeTestIds.SECTIONS_UNAVAILABLE),
        ).toBeOnTheScreen();
        expect(view.getByTestId(PredictHomeTestIds.SEARCH)).toBeOnTheScreen();
        expect(callsTo('PredictPortfolioService:getPortfolioSummary')).toEqual([
          ['PredictPortfolioService:getPortfolioSummary', venueId],
        ]);
        expect(callsTo('PredictMarketDataService:getFeed')).toHaveLength(0);
        expect(
          messengerCall.mock.calls.filter(([, id]) => id === 'kalshi'),
        ).toEqual([]);
      });

      it('shows no Kalshi onboarding banner', async () => {
        const view = renderPredictNext(false, { venueId });
        await view.findByTestId(PredictHomeTestIds.BALANCE_AMOUNT);

        expect(
          view.queryByTestId(PredictHomeTestIds.GET_STARTED_BANNER),
        ).not.toBeOnTheScreen();
      });

      it('opens Portfolio for the Active Venue', async () => {
        const view = renderPredictNext(false, { venueId });
        await view.findByTestId(PredictHomeTestIds.BALANCE_AMOUNT);

        fireEvent.press(view.getByTestId(PredictHomeTestIds.POSITIONS));

        expect(
          await view.findByTestId(PredictPortfolioScreenTestIds.CONTAINER),
        ).toBeOnTheScreen();
        await waitFor(() =>
          expect(
            callsTo('PredictPortfolioService:getPositions').map(([, id]) => id),
          ).toContain(venueId),
        );
      });

      it('opens search for the Active Venue', async () => {
        // The search screen debounces input (SEARCH_DEBOUNCE_MS, a real timer)
        // before the search query can dispatch, so count the debounced
        // dispatches at the messenger and wait for the count to move by
        // flushing the event loop while React's act environment is suspended,
        // instead of racing waitFor's 5 s wall clock against a loaded shard.
        const searchDispatches = (): number =>
          messengerCall.mock.calls.filter(
            ([action]) => action === 'PredictMarketDataService:searchEvents',
          ).length;

        const view = renderPredictNext(false, { venueId });

        fireEvent.press(await view.findByTestId(PredictHomeTestIds.SEARCH));
        fireEvent.changeText(
          await view.findByTestId(PredictSearchScreenTestIds.INPUT),
          'chiefs',
        );

        await waitForPredictEvent(
          searchDispatches,
          'search dispatch: the search screen debounces input (SEARCH_DEBOUNCE_MS) before the query can dispatch',
        );

        expect(messengerCall).toHaveBeenCalledWith(
          'PredictMarketDataService:searchEvents',
          venueId,
          expect.objectContaining({ q: 'chiefs' }),
        );
      });
    });
  });

  describe('deposit status line', () => {
    it('shows awaiting_transfer under balance and opens DepositInProgressSheet with Continue and Cancel on tap', async () => {
      configurePredictNextFeeds({ depositStatus: awaitingTransferDeposit });
      const view = renderPredictNext();

      const statusLine = await view.findByTestId(
        PredictHomeTestIds.DEPOSIT_STATUS,
      );
      expect(statusLine).toHaveTextContent('Deposit waiting for your transfer');
      // Pending deposit amount is never added to the authoritative portfolio value ($168.13).
      expect(
        view.getByTestId(PredictHomeTestIds.BALANCE_AMOUNT),
      ).toHaveTextContent('$168.13');

      fireEvent.press(statusLine);

      expect(
        await view.findByTestId(PredictDepositScreenTestIds.IN_PROGRESS),
      ).toBeOnTheScreen();
      expect(
        view.getByTestId(PredictDepositScreenTestIds.IN_PROGRESS_CONTINUE),
      ).toBeOnTheScreen();
      expect(
        view.getByTestId(PredictDepositScreenTestIds.IN_PROGRESS_CANCEL),
      ).toBeOnTheScreen();
    });

    it('shows Deposit processing under balance without adding pending funds', async () => {
      configurePredictNextFeeds({ depositStatus: transferReportedDeposit });
      const view = renderPredictNext();

      expect(
        await view.findByTestId(PredictHomeTestIds.DEPOSIT_STATUS),
      ).toHaveTextContent('Deposit processing');
      expect(
        view.getByTestId(PredictHomeTestIds.BALANCE_AMOUNT),
      ).toHaveTextContent('$168.13');
    });

    it('shows Deposit under review with full supportReference, no retry button, and lets the user copy it', async () => {
      configurePredictNextFeeds({ depositStatus: needsReviewDeposit });
      const announce = jest.spyOn(
        AccessibilityInfo,
        'announceForAccessibility',
      );
      const view = renderPredictNext();

      const statusLine = await view.findByTestId(
        PredictHomeTestIds.DEPOSIT_STATUS,
      );
      expect(statusLine).toHaveTextContent(
        `Deposit under review · Ref ${needsReviewDeposit.next.supportReference}`,
      );
      expect(view.queryByText(/retry|try again/iu)).not.toBeOnTheScreen();

      fireEvent.press(statusLine);
      // Flush microtasks and the next macrotask turn so an async sheet open would surface.
      await act(async () => {
        await new Promise<void>((resolve) => setTimeout(resolve, 0));
      });
      expect(
        view.queryByTestId(PredictDepositScreenTestIds.IN_PROGRESS),
      ).not.toBeOnTheScreen();
      expect(
        view.queryByTestId(PredictDepositScreenTestIds.RETRY),
      ).not.toBeOnTheScreen();
      expect(
        view.queryByTestId(PredictDepositScreenTestIds.IN_PROGRESS_RETRY),
      ).not.toBeOnTheScreen();
      expect(
        view.queryByTestId(PredictDepositScreenTestIds.IN_PROGRESS_CONTINUE),
      ).not.toBeOnTheScreen();
      expect(view.queryByText(/retry|try again/iu)).not.toBeOnTheScreen();

      const copyButton = view.getByTestId(
        `${PredictHomeTestIds.DEPOSIT_STATUS}-copy`,
      );
      expect(copyButton).toHaveProp('hitSlop', {
        top: 11,
        bottom: 11,
        left: 16,
        right: 16,
      });
      fireEvent.press(copyButton);
      expect(Clipboard.setString).toHaveBeenCalledWith(
        needsReviewDeposit.next.supportReference,
      );
      expect(announce).toHaveBeenCalledWith('Support reference copied');
    });

    it('refreshes Balance and Summary without refetching or changing Activity when a deposit completes', async () => {
      const PREDICT_ORIGIN = 'https://predict.example';
      const balancePath = '/v1/venues/kalshi/balance';
      const summaryPath = '/v1/venues/kalshi/portfolio/summary';
      const positionsPath = '/v1/venues/kalshi/positions';
      const activityPath = '/v1/venues/kalshi/activity';
      const depositsPath = '/v1/venues/kalshi/deposits';
      const depositDetailPath = `/v1/venues/kalshi/deposits/${transferReportedDeposit.operationId}`;
      const stubbedPaths = [
        balancePath,
        summaryPath,
        positionsPath,
        activityPath,
        depositsPath,
        depositDetailPath,
      ] as const;

      let activityFetchCount = 0;
      const existingTrade = makePredictNextTrade({
        id: '019a7c3e-5c1a-7d2e-9a40-3f1c2b0d4e99',
        amount: '15.00',
      });
      const summaryFor = (available: string) =>
        makePredictNextSummary({
          availableBalance: available,
          positionsValue: '0.00',
          totalValue: available,
          unrealizedPnl: '0.00',
          unrealizedPnlPercent: '0.00',
        });

      const controllerMessenger = Engine.controllerMessenger as unknown as {
        call: (action: string, ...params: unknown[]) => unknown;
        subscribe: (
          event: string,
          callback: (...args: unknown[]) => void,
        ) => void;
        unsubscribe: (
          event: string,
          callback: (...args: unknown[]) => void,
        ) => void;
      };
      const baseCall = controllerMessenger.call;
      const baseSubscribe = controllerMessenger.subscribe;
      const baseUnsubscribe = controllerMessenger.unsubscribe;

      let trading:
        | ReturnType<typeof composePredictNextPortfolioTrading>
        | undefined;
      let fundingService:
        | ReturnType<typeof composePredictNextFundingService>
        | undefined;
      let restorePortfolio: (() => void) | undefined;
      let queryClient:
        | ReturnType<typeof createComponentViewQueryClient>
        | undefined;

      try {
        stubFetchPath(
          PREDICT_ORIGIN,
          balancePath,
          { venueId: 'kalshi', currency: 'USD', available: '10.00' },
          200,
          { method: 'GET' },
        );
        stubFetchPath(PREDICT_ORIGIN, summaryPath, summaryFor('10.00'), 200, {
          method: 'GET',
        });
        stubFetchPath(
          PREDICT_ORIGIN,
          positionsPath,
          { venueId: 'kalshi', positions: [] },
          200,
          { method: 'GET' },
        );
        stubFetchPath(
          PREDICT_ORIGIN,
          activityPath,
          { venueId: 'kalshi', activity: [existingTrade] },
          200,
          {
            method: 'GET',
            onRequest: () => {
              activityFetchCount += 1;
            },
          },
        );
        stubFetchPath(
          PREDICT_ORIGIN,
          depositsPath,
          { deposits: [transferReportedDeposit] },
          200,
          { method: 'GET' },
        );
        stubFetchPath(
          PREDICT_ORIGIN,
          depositDetailPath,
          transferReportedDeposit,
          200,
          { method: 'GET' },
        );

        trading = composePredictNextPortfolioTrading();
        const rootMessenger = trading.rootMessenger;
        fundingService = composePredictNextFundingService(rootMessenger);
        restorePortfolio = routePredictPortfolioServicesTo(rootMessenger);
        const prevCall = controllerMessenger.call;
        const prevSubscribe = controllerMessenger.subscribe;
        const prevUnsubscribe = controllerMessenger.unsubscribe;
        controllerMessenger.call = (action: string, ...params: unknown[]) => {
          if (action.startsWith('PredictFundingService:')) {
            return (
              rootMessenger.call as unknown as (
                name: string,
                ...args: unknown[]
              ) => unknown
            )(action, ...params);
          }
          return prevCall(action, ...params);
        };
        controllerMessenger.subscribe = (event, callback) => {
          if (event.startsWith('PredictFundingService:')) {
            (
              rootMessenger.subscribe as unknown as (
                name: string,
                cb: (...args: unknown[]) => void,
              ) => void
            )(event, callback);
            return;
          }
          prevSubscribe(event, callback);
        };
        controllerMessenger.unsubscribe = (event, callback) => {
          if (event.startsWith('PredictFundingService:')) {
            (
              rootMessenger.unsubscribe as unknown as (
                name: string,
                cb: (...args: unknown[]) => void,
              ) => void
            )(event, callback);
            return;
          }
          prevUnsubscribe(event, callback);
        };

        queryClient = createComponentViewQueryClient();
        await fundingService.listOpenDeposits(KALSHI_VENUE_ID);
        const view = renderPredictNext(false, { queryClient });

        await waitFor(() =>
          expect(
            view.getByTestId(PredictHomeTestIds.BALANCE_AMOUNT),
          ).toHaveTextContent('$10.00'),
        );
        expect(
          await view.findByTestId(PredictHomeTestIds.DEPOSIT_STATUS),
        ).toHaveTextContent('Deposit processing');

        fireEvent.press(view.getByTestId(PredictHomeTestIds.POSITIONS));
        await waitFor(() =>
          expect(
            view.getByTestId(PredictPortfolioScreenTestIds.BALANCE_VALUE),
          ).toHaveTextContent('$10.00'),
        );
        expect(
          view.getByTestId(PredictPortfolioScreenTestIds.DEPOSIT_STATUS),
        ).toHaveTextContent('Deposit processing');

        fireEvent.press(
          view.getByTestId(PredictPortfolioScreenTestIds.ACTIVITY_TAB),
        );

        // The Activity tab mounts its own paginated read over the stubbed
        // fetch; await that query's settlement instead of racing findAllBy's
        // 5 s wall clock against GC/coverage on a loaded shard.
        await waitForPredictQuerySettled(queryClient, [
          'PredictPortfolioService:getActivity',
          KALSHI_VENUE_ID,
        ]);

        expect(
          view.getAllByTestId(PredictPortfolioScreenTestIds.ACTIVITY_ROW),
        ).toHaveLength(1);
        expect(activityFetchCount).toBe(1);

        // Backend credits the deposit (+25.50 -> 35.50).
        stubFetchPath(
          PREDICT_ORIGIN,
          balancePath,
          { venueId: 'kalshi', currency: 'USD', available: '35.50' },
          200,
          { method: 'GET' },
        );
        stubFetchPath(PREDICT_ORIGIN, summaryPath, summaryFor('35.50'), 200, {
          method: 'GET',
        });
        stubFetchPath(PREDICT_ORIGIN, depositsPath, { deposits: [] }, 200, {
          method: 'GET',
        });
        stubFetchPath(PREDICT_ORIGIN, depositDetailPath, creditedDeposit, 200, {
          method: 'GET',
        });
        await act(async () => {
          await fundingService?.getDeposit(
            KALSHI_VENUE_ID,
            transferReportedDeposit.operationId,
          );
        });

        await waitFor(() =>
          expect(
            view.getByTestId(PredictPortfolioScreenTestIds.BALANCE_VALUE),
          ).toHaveTextContent('$35.50'),
        );
        expect(
          view.queryByTestId(PredictPortfolioScreenTestIds.DEPOSIT_STATUS),
        ).not.toBeOnTheScreen();
        // Activity was not invalidated or changed: still 1 fetch and 1 trade row.
        expect(activityFetchCount).toBe(1);
        expect(
          view.getAllByTestId(PredictPortfolioScreenTestIds.ACTIVITY_ROW),
        ).toHaveLength(1);

        // Returning to Home shows the refreshed Balance as well.
        fireEvent.press(view.getByTestId(PredictPortfolioScreenTestIds.BACK));
        await waitFor(() =>
          expect(
            view.getByTestId(PredictHomeTestIds.BALANCE_AMOUNT),
          ).toHaveTextContent('$35.50'),
        );
        expect(
          view.queryByTestId(PredictHomeTestIds.DEPOSIT_STATUS),
        ).not.toBeOnTheScreen();
      } finally {
        queryClient?.clear();
        restorePortfolio?.();
        controllerMessenger.call = baseCall;
        controllerMessenger.subscribe = baseSubscribe;
        controllerMessenger.unsubscribe = baseUnsubscribe;
        fundingService?.destroy();
        trading?.destroy();
        for (const path of stubbedPaths) {
          restoreFetchPath(PREDICT_ORIGIN, path, { method: 'GET' });
        }
      }
    });

    it.each([
      [
        'completed',
        { ...awaitingTransferDeposit, status: 'completed', next: null },
      ],
      ['cancelled', cancelledDeposit],
    ])(
      'rechecks live deposit before Continue can send USDC when %s and creates no transaction',
      async (_label, resolvedDeposit) => {
        configurePredictNextFeeds({ depositStatus: awaitingTransferDeposit });
        const baseImplementation = messengerCall.getMockImplementation();
        messengerCall.mockImplementation(
          (action: string, ...args: unknown[]) => {
            if (action === 'PredictFundingService:getDeposit') {
              return Promise.resolve(resolvedDeposit);
            }
            return baseImplementation?.(action, ...args);
          },
        );
        const addTxSpy = jest.spyOn(
          Engine.context.TransactionController,
          'addTransaction',
        );
        const view = renderPredictNext();

        const statusLine = await view.findByTestId(
          PredictHomeTestIds.DEPOSIT_STATUS,
        );
        fireEvent.press(statusLine);
        await view.findByTestId(
          PredictDepositScreenTestIds.IN_PROGRESS_CONTINUE,
        );
        // Continue stays disabled until the live deposit recheck settles.
        await waitFor(() =>
          expect(
            view.getByTestId(PredictDepositScreenTestIds.IN_PROGRESS_CONTINUE),
          ).toBeEnabled(),
        );

        await act(async () => {
          fireEvent.press(
            view.getByTestId(PredictDepositScreenTestIds.IN_PROGRESS_CONTINUE),
          );
        });

        await waitFor(() =>
          expect(messengerCall).toHaveBeenCalledWith(
            'PredictFundingService:getDeposit',
            'kalshi',
            awaitingTransferDeposit.operationId,
          ),
        );
        expect(addTxSpy).not.toHaveBeenCalled();
        expect(
          callsTo('PredictFundingService:reportDepositTransfer'),
        ).toHaveLength(0);
      },
    );

    it.each([false, true])(
      'shows the expired offer refusal until the next deposit (retry cancellation: %s)',
      async (retry) => {
        let failCancel = retry;
        const planExpiresAt = new Date(Date.now() - 60_000).toISOString();
        const expired = signTestDeposit(
          parsePredictDepositOperation({
            ...awaitingTransferDeposit,
            planExpiresAt,
            next: { ...awaitingTransferDeposit.next, planExpiresAt },
          }),
        );
        configurePredictNextFeeds({ depositStatus: awaitingTransferDeposit });
        configurePredictNextCatalog({
          ...KALSHI_STATIC_VENUE_CATALOG,
          environment: 'sandbox',
        });
        const base = messengerCall.getMockImplementation();
        messengerCall.mockImplementation(
          (action: string, ...args: unknown[]) => {
            switch (action) {
              case 'PredictFundingService:getDeposit':
                return Promise.resolve(expired);
              case 'PredictFundingService:cancelDeposit':
                if (failCancel) {
                  failCancel = false;
                  return Promise.reject(new Error('offline'));
                }
                return Promise.resolve(cancelledDeposit);
              case 'AuthenticationController:getSessionProfile':
                return Promise.resolve({
                  canonicalProfileId: DEPOSIT_TEST_SUBJECT,
                });
              default:
                return base?.(action, ...args);
            }
          },
        );
        const view = renderPredictNext(false, {
          remoteFeatureFlags: depositTestFeatureFlags,
          flagsLoaded: true,
        });
        fireEvent.press(
          await view.findByTestId(PredictHomeTestIds.DEPOSIT_STATUS),
        );
        await waitFor(() =>
          expect(
            view.getByTestId(PredictDepositScreenTestIds.IN_PROGRESS_CONTINUE),
          ).toBeEnabled(),
        );

        await act(async () =>
          fireEvent.press(
            view.getByTestId(PredictDepositScreenTestIds.IN_PROGRESS_CONTINUE),
          ),
        );

        if (retry) {
          await view.findByText(
            strings('predict_next.deposit.in_progress.offer_expired'),
          );
          await waitFor(() =>
            expect(
              view.getByTestId(
                PredictDepositScreenTestIds.IN_PROGRESS_CONTINUE,
              ),
            ).toBeDisabled(),
          );
          await act(async () =>
            fireEvent.press(
              view.getByTestId(PredictDepositScreenTestIds.IN_PROGRESS_CANCEL),
            ),
          );
        }
        await waitFor(() =>
          expect(
            view.getByTestId(`${PredictHomeTestIds.DEPOSIT_STATUS}-refusal`),
          ).toHaveTextContent(strings('predict_next.deposit.address_expired')),
        );
        expect(callsTo('PredictFundingService:cancelDeposit')).toHaveLength(
          retry ? 2 : 1,
        );
        expect(messengerCall).toHaveBeenCalledWith(
          'PredictFundingService:cancelDeposit',
          'kalshi',
          expired.operationId,
        );
        expect(
          Engine.context.TransactionController.addTransaction,
        ).not.toHaveBeenCalled();
        expect(
          callsTo('PredictFundingService:reportDepositTransfer'),
        ).toHaveLength(0);
        act(() =>
          publishPredictNextDepositStatus({
            ...transferReportedDeposit,
            operationId: '019a7c3e-5c1a-7d2e-9a40-3f1c2b0d4e60',
          }),
        );
        await waitFor(() =>
          expect(
            view.queryByTestId(PredictHomeTestIds.DEPOSIT_STATUS + '-refusal'),
          ).toBeNull(),
        );
      },
    );

    it('hides Continue live when an open sheet transitions to cancelled', async () => {
      configurePredictNextFeeds({ depositStatus: awaitingTransferDeposit });
      const view = renderPredictNext();

      const statusLine = await view.findByTestId(
        PredictHomeTestIds.DEPOSIT_STATUS,
      );
      fireEvent.press(statusLine);
      expect(
        await view.findByTestId(
          PredictDepositScreenTestIds.IN_PROGRESS_CONTINUE,
        ),
      ).toBeOnTheScreen();

      act(() =>
        publishPredictNextDepositStatus({
          ...awaitingTransferDeposit,
          status: 'cancelled',
          next: null,
        }),
      );

      await waitFor(() =>
        expect(
          view.queryByTestId(PredictDepositScreenTestIds.IN_PROGRESS_CONTINUE),
        ).not.toBeOnTheScreen(),
      );
      expect(
        view.getByTestId(PredictDepositScreenTestIds.IN_PROGRESS_CLOSE),
      ).toBeOnTheScreen();
    });

    it.each([
      [
        'loading',
        'pending' as const,
        PredictDepositScreenTestIds.IN_PROGRESS_LOADING,
        strings('predict_next.deposit.in_progress.checking_availability'),
      ],
      [
        'unavailable',
        new Error('catalog failed'),
        PredictDepositScreenTestIds.IN_PROGRESS_ALERT,
        strings('predict_next.deposit.unavailable_error'),
      ],
      [
        'missing_environment',
        (() => {
          const { environment: _omitted, ...legacyCatalog } =
            KALSHI_STATIC_VENUE_CATALOG;
          return legacyCatalog;
        })(),
        PredictDepositScreenTestIds.IN_PROGRESS_ALERT,
        strings('predict_next.deposit.unavailable'),
      ],
      [
        'failed detail read',
        'pending' as const,
        PredictDepositScreenTestIds.IN_PROGRESS_LOADING,
        strings('predict_next.deposit.in_progress.checking_availability'),
      ],
    ])(
      'shows %s reason and disables Continue while keeping Cancel enabled on the open sheet',
      async (label, catalogState, statusTestId, expectedCopy) => {
        configurePredictNextFeeds({ depositStatus: awaitingTransferDeposit });
        configurePredictNextCatalog(catalogState);
        const baseImplementation = messengerCall.getMockImplementation();
        messengerCall.mockImplementation(
          (action: string, ...args: unknown[]) => {
            if (action === 'PredictFundingService:getDeposit') {
              return label === 'failed detail read'
                ? Promise.reject(new Error('detail unavailable'))
                : Promise.resolve(awaitingTransferDeposit);
            }
            if (action === 'PredictFundingService:cancelDeposit') {
              return Promise.resolve({
                ...awaitingTransferDeposit,
                status: 'cancelled',
                next: null,
              });
            }
            return baseImplementation?.(action, ...args);
          },
        );
        const view = renderPredictNext();

        const statusLine = await view.findByTestId(
          PredictHomeTestIds.DEPOSIT_STATUS,
        );
        fireEvent.press(statusLine);

        // The availability copy has its own async source (the Venue catalog
        // read); await it, then query the buttons synchronously.
        expect(await view.findByTestId(statusTestId)).toHaveTextContent(
          expectedCopy,
        );
        expect(
          view.getByTestId(PredictDepositScreenTestIds.IN_PROGRESS_CONTINUE),
        ).toBeDisabled();
        expect(
          view.getByTestId(PredictDepositScreenTestIds.IN_PROGRESS_CANCEL),
        ).toBeEnabled();

        await act(async () => {
          fireEvent.press(
            view.getByTestId(PredictDepositScreenTestIds.IN_PROGRESS_CANCEL),
          );
        });

        if (label === 'failed detail read') {
          await view.findByText(
            strings('predict_next.deposit.in_progress.cancel_failed'),
          );
          expect(
            view.getByTestId(PredictDepositScreenTestIds.IN_PROGRESS_CANCEL),
          ).toBeEnabled();
        } else {
          await waitForDepositSheetClosed(view);
        }
        const detail = 'PredictFundingService:getDeposit';
        const cancel = 'PredictFundingService:cancelDeposit';
        const expectedActions =
          label === 'failed detail read' ? [detail, detail] : [detail, cancel];
        expect(
          messengerCall.mock.calls.filter(
            ([action]) => action === detail || action === cancel,
          ),
        ).toEqual(
          expectedActions.map((action) => [
            action,
            'kalshi',
            awaitingTransferDeposit.operationId,
          ]),
        );
      },
    );

    it.each([
      ['catalog read error', new Error('catalog failed')],
      [
        'catalog omitting environment',
        (() => {
          const { environment: _omitted, ...legacyCatalog } =
            KALSHI_STATIC_VENUE_CATALOG;
          return legacyCatalog;
        })(),
      ],
    ])(
      'keeps Continue enabled, hides Cancel and unavailable copy, and reports a submitted transfer on %s',
      async (_label, catalogState) => {
        recordSessionDepositTransfer(
          {
            venueId: 'kalshi' as PredictVenueId,
            operationId: awaitingTransferDeposit.operationId,
            from: '0x0000000000000000000000000000000000000001',
            plan: {
              chainId: awaitingTransferDeposit.next.chainId,
              tokenContract: awaitingTransferDeposit.next
                .tokenContract as PredictHex,
              amount: awaitingTransferDeposit.next.amount as PredictAmount,
              depositAddress: awaitingTransferDeposit.next
                .depositAddress as PredictHex,
              planExpiresAt: awaitingTransferDeposit.next
                .planExpiresAt as PredictTimestamp,
            },
          },
          {
            txHash: DEFAULT_DEPOSIT_TX_HASH,
            chainId: awaitingTransferDeposit.chainId,
            to: awaitingTransferDeposit.next.tokenContract,
            data: encodeUsdcTransfer(
              awaitingTransferDeposit.next.depositAddress,
              awaitingTransferDeposit.next.amount as PredictAmount,
            ),
          },
        );
        configurePredictNextFeeds({ depositStatus: awaitingTransferDeposit });
        configurePredictNextCatalog(catalogState);
        // The resume path reads the submitted transfer from the wallet's
        // transactions, not only from the in-session record; seed it so the
        // enable state and the report cannot be undone by a stray clear of
        // the session record left by another test's pipeline.
        Engine.context.TransactionController.state.transactions = [
          makeDepositTransferTx(awaitingTransferDeposit, {
            id: 'tx-submitted-match',
            time: Date.parse(awaitingTransferDeposit.createdAt) - 300_000,
            txParams: {
              ...makeDepositTransferTx(awaitingTransferDeposit).txParams,
              from: '0x0000000000000000000000000000000000000001',
            },
          }),
        ];
        const addTxSpy = jest.spyOn(
          Engine.context.TransactionController,
          'addTransaction',
        );
        const baseImplementation = messengerCall.getMockImplementation();
        messengerCall.mockImplementation(
          (action: string, ...args: unknown[]) => {
            if (action === 'PredictFundingService:getDeposit') {
              return Promise.resolve(awaitingTransferDeposit);
            }
            if (action === 'PredictFundingService:reportDepositTransfer') {
              return Promise.resolve(transferReportedDeposit);
            }
            return baseImplementation?.(action, ...args);
          },
        );
        const view = renderPredictNext();

        const statusLine = await view.findByTestId(
          PredictHomeTestIds.DEPOSIT_STATUS,
        );
        fireEvent.press(statusLine);

        await view.findByTestId(
          PredictDepositScreenTestIds.IN_PROGRESS_CONTINUE,
        );
        // Continue stays disabled while the Venue catalog read settles.
        await waitFor(() =>
          expect(
            view.getByTestId(PredictDepositScreenTestIds.IN_PROGRESS_CONTINUE),
          ).toBeEnabled(),
        );
        expect(
          view.queryByTestId(PredictDepositScreenTestIds.IN_PROGRESS_CANCEL),
        ).not.toBeOnTheScreen();
        expect(
          view.queryByTestId(PredictDepositScreenTestIds.IN_PROGRESS_ALERT),
        ).not.toBeOnTheScreen();
        expect(
          view.queryByTestId(PredictDepositScreenTestIds.IN_PROGRESS_RETRY),
        ).not.toBeOnTheScreen();
        expect(
          view.getByText(
            strings('predict_next.deposit.in_progress.processing', {
              amount: '$25.50',
            }),
          ),
        ).toBeOnTheScreen();

        await act(async () => {
          fireEvent.press(
            view.getByTestId(PredictDepositScreenTestIds.IN_PROGRESS_CONTINUE),
          );
        });

        await waitFor(() =>
          expect(messengerCall).toHaveBeenCalledWith(
            'PredictFundingService:reportDepositTransfer',
            'kalshi',
            awaitingTransferDeposit.operationId,
            {
              txHash: DEFAULT_DEPOSIT_TX_HASH,
              chainId: awaitingTransferDeposit.chainId,
            },
          ),
        );
        expect(addTxSpy).not.toHaveBeenCalled();
        expect(callsTo('PredictFundingService:cancelDeposit')).toHaveLength(0);
        await waitForDepositSheetClosed(view);
      },
    );

    it('keeps two failed notices separate across visits without acknowledging the second on the first visit', async () => {
      const failedA = makeFailedDeposit({
        operationId: '019a7c3e-5c1a-7d2e-9a40-3f1c2b0d4e5f' as PredictEntityId,
      });
      const failedB = makeFailedDeposit({
        operationId: '019a7c3e-5c1a-7d2e-9a40-3f1c2b0d4e60' as PredictEntityId,
      });
      const pending = [failedA, failedB];
      configurePredictNextFeeds({ depositStatus: failedA });
      const baseImplementation = messengerCall.getMockImplementation();
      messengerCall.mockImplementation((action: string, ...args: unknown[]) => {
        if (action === 'PredictFundingService:getDepositStatus') {
          return pending[0] ?? null;
        }
        if (action === 'PredictFundingService:acknowledgeDepositNotice') {
          const opId = args[1] as string;
          const idx = pending.findIndex((item) => item.operationId === opId);
          if (idx !== -1) {
            pending.splice(idx, 1);
            publishPredictNextDepositStatus(pending[0] ?? null);
          }
          return undefined;
        }
        return baseImplementation?.(action, ...args);
      });

      const firstVisit = renderPredictNext();
      expect(
        await firstVisit.findByTestId(PredictHomeTestIds.DEPOSIT_STATUS),
      ).toHaveTextContent('Deposit failed');
      await waitFor(() =>
        expect(
          callsTo('PredictFundingService:acknowledgeDepositNotice'),
        ).toEqual([
          [
            'PredictFundingService:acknowledgeDepositNotice',
            'kalshi',
            failedA.operationId,
          ],
        ]),
      );
      firstVisit.unmount();

      const secondVisit = renderPredictNext();
      expect(
        await secondVisit.findByTestId(PredictHomeTestIds.DEPOSIT_STATUS),
      ).toHaveTextContent('Deposit failed');
      await waitFor(() =>
        expect(
          callsTo('PredictFundingService:acknowledgeDepositNotice'),
        ).toEqual([
          [
            'PredictFundingService:acknowledgeDepositNotice',
            'kalshi',
            failedA.operationId,
          ],
          [
            'PredictFundingService:acknowledgeDepositNotice',
            'kalshi',
            failedB.operationId,
          ],
        ]),
      );
      secondVisit.unmount();

      const thirdVisit = renderPredictNext();
      await thirdVisit.findByTestId(PredictHomeTestIds.BALANCE_AMOUNT);
      expect(
        thirdVisit.queryByTestId(PredictHomeTestIds.DEPOSIT_STATUS),
      ).not.toBeOnTheScreen();
    });

    it.each([
      ['failed', makeFailedDeposit(), 'Deposit failed'],
      ['cancelled', cancelledDeposit, 'Deposit cancelled'],
    ])(
      'shows %s deposit status once and removes it on the next visit',
      async (_label, fixture, expectedText) => {
        configurePredictNextFeeds({ depositStatus: fixture });
        const firstVisit = renderPredictNext();

        expect(
          await firstVisit.findByTestId(PredictHomeTestIds.DEPOSIT_STATUS),
        ).toHaveTextContent(expectedText);
        await waitFor(() =>
          expect(messengerCall).toHaveBeenCalledWith(
            'PredictFundingService:acknowledgeDepositNotice',
            'kalshi',
            fixture.operationId,
          ),
        );
        firstVisit.unmount();

        const secondVisit = renderPredictNext();
        await secondVisit.findByTestId(PredictHomeTestIds.BALANCE_AMOUNT);
        expect(
          secondVisit.queryByTestId(PredictHomeTestIds.DEPOSIT_STATUS),
        ).not.toBeOnTheScreen();
      },
    );

    describe('accessibility', () => {
      const failedDeposit = makeFailedDeposit({
        operationId: transferReportedDeposit.operationId as PredictEntityId,
      });
      const underReviewDeposit = {
        ...needsReviewDeposit,
        operationId: transferReportedDeposit.operationId,
      };
      const underReviewText = `Deposit under review · Ref ${underReviewDeposit.next.supportReference}`;
      const depositAnnouncements = (announce: jest.SpyInstance) =>
        announce.mock.calls
          .map(([message]) => message)
          .filter((message: string) => message.startsWith('Deposit'));

      it('extends the awaiting_transfer tap target to 44pt without changing layout', async () => {
        configurePredictNextFeeds({ depositStatus: awaitingTransferDeposit });
        const view = renderPredictNext();

        expect(
          await view.findByTestId(PredictHomeTestIds.DEPOSIT_STATUS),
        ).toHaveProp('hitSlop', { top: 11, bottom: 11 });
      });

      it('announces each live status change once and stays silent for an open status on mount or an identical update', async () => {
        configurePredictNextFeeds({ depositStatus: transferReportedDeposit });
        const announce = jest.spyOn(
          AccessibilityInfo,
          'announceForAccessibility',
        );
        const view = renderPredictNext();
        const statusLine = () =>
          view.getByTestId(PredictHomeTestIds.DEPOSIT_STATUS);

        expect(
          await view.findByTestId(PredictHomeTestIds.DEPOSIT_STATUS),
        ).toHaveTextContent('Deposit processing');
        expect(depositAnnouncements(announce)).toEqual([]);

        act(() => publishPredictNextDepositStatus(underReviewDeposit));
        await waitFor(() =>
          expect(statusLine()).toHaveTextContent(underReviewText),
        );
        act(() => publishPredictNextDepositStatus({ ...underReviewDeposit }));
        act(() => publishPredictNextDepositStatus(failedDeposit));
        await waitFor(() =>
          expect(statusLine()).toHaveTextContent('Deposit failed'),
        );

        expect(depositAnnouncements(announce)).toEqual([
          underReviewText,
          'Deposit failed',
        ]);
      });

      it('announces a transfer moving into processing but not a new awaiting_transfer deposit', async () => {
        configurePredictNextFeeds();
        const announce = jest.spyOn(
          AccessibilityInfo,
          'announceForAccessibility',
        );
        const view = renderPredictNext();
        await view.findByTestId(PredictHomeTestIds.BALANCE_AMOUNT);

        act(() => publishPredictNextDepositStatus(awaitingTransferDeposit));
        expect(
          await view.findByTestId(PredictHomeTestIds.DEPOSIT_STATUS),
        ).toHaveTextContent('Deposit waiting for your transfer');
        act(() =>
          publishPredictNextDepositStatus({
            ...awaitingTransferDeposit,
            status: 'processing',
          }),
        );
        await waitFor(() =>
          expect(
            view.getByTestId(PredictHomeTestIds.DEPOSIT_STATUS),
          ).toHaveTextContent('Deposit processing'),
        );

        expect(depositAnnouncements(announce)).toEqual(['Deposit processing']);
      });

      it.each([
        ['failed', failedDeposit, 'Deposit failed'],
        ['cancelled', cancelledDeposit, 'Deposit cancelled'],
      ])(
        'announces a %s notice once when it first shows on mount',
        async (_label, fixture, expectedText) => {
          configurePredictNextFeeds({ depositStatus: fixture });
          const announce = jest.spyOn(
            AccessibilityInfo,
            'announceForAccessibility',
          );
          const view = renderPredictNext();

          expect(
            await view.findByTestId(PredictHomeTestIds.DEPOSIT_STATUS),
          ).toHaveTextContent(expectedText);
          await waitFor(() =>
            expect(messengerCall).toHaveBeenCalledWith(
              'PredictFundingService:acknowledgeDepositNotice',
              'kalshi',
              fixture.operationId,
            ),
          );

          expect(depositAnnouncements(announce)).toEqual([expectedText]);
        },
      );

      it('announces a change only on the focused Portfolio, not on Home underneath it', async () => {
        configurePredictNextFeeds({ depositStatus: transferReportedDeposit });
        const announce = jest.spyOn(
          AccessibilityInfo,
          'announceForAccessibility',
        );
        const view = renderPredictNext();
        await view.findByTestId(PredictHomeTestIds.DEPOSIT_STATUS);

        fireEvent.press(view.getByTestId(PredictHomeTestIds.POSITIONS));
        expect(
          await view.findByTestId(PredictPortfolioScreenTestIds.DEPOSIT_STATUS),
        ).toHaveTextContent('Deposit processing');
        act(() => publishPredictNextDepositStatus(underReviewDeposit));
        await waitFor(() =>
          expect(
            view.getByTestId(PredictPortfolioScreenTestIds.DEPOSIT_STATUS),
          ).toHaveTextContent(underReviewText),
        );

        expect(depositAnnouncements(announce)).toEqual([underReviewText]);
      });
    });
  });
});
