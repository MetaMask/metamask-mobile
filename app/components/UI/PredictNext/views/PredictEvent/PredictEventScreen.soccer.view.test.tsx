import '../../../../../../tests/component-view/mocks';
import NetInfo from '@react-native-community/netinfo';
import type NetInfoMock from '../../../../../__mocks__/@react-native-community/netinfo';
import {
  composePredictNextOrderService,
  mockPredictNextMessenger,
  publishPredictNextGameLiveUpdate,
} from '../../../../../../tests/component-view/fixtures/predictNext';
import { renderPredictEventScreen } from '../../../../../../tests/component-view/renderers/predictNext';
import Engine from '../../../../../core/Engine';
import { escapeRegExp } from 'lodash';
import { act, fireEvent, within } from '@testing-library/react-native';
import kalshiSoccerMatch from '../../contracts/v1/fixtures/kalshi-soccer-match.json';
import { parsePredictEvent } from '../../contracts/v1/marketData';
import { MarketStandardCardTestIds } from '../../events/markets/MarketStandardCard.testIds';
import { MoneylineMarketGroupCardTestIds } from '../../events/markets/MoneylineMarketGroupCard.testIds';
import type {
  PredictAmount,
  PredictDecimal,
  PredictEntityId,
  PredictEvent,
  PredictGame,
  PredictPosition,
  PredictTimestamp,
  PredictVenueId,
} from '../../types';
import { PredictOrderFlowTestIds } from '../PredictOrderFlow/internal/PredictOrderFlow.testIds';
import { EventMarketLayoutSectionTestIds } from './internal/EventMarketLayoutSection.testIds';
import { EventMarketListTestIds } from './internal/EventMarketList.testIds';
import { EventMarketPeriodChipsTestIds } from './internal/EventMarketPeriodChips.testIds';
import { EventMarketSectionTestIds } from './internal/EventMarketSection.testIds';
import { PredictMarketHistoryTestIds } from './internal/PredictMarketHistory.testIds';
import { PredictEventScreenTestIds } from './PredictEventScreen.testIds';

const messengerCall = Engine.controllerMessenger.call as unknown as jest.Mock;
const netInfoMock = NetInfo as unknown as typeof NetInfoMock;
const venueId = 'kalshi' as PredictVenueId;
const liveMatch = parsePredictEvent(kalshiSoccerMatch);
const liveGame = liveMatch.sports?.game as PredictGame;
const HIDDEN = { includeHiddenElements: true };
/** Matches every testID one of the testIds factories builds from `prefix`. */
const testIdsStartingWith = (prefix: string): RegExp =>
  new RegExp(`^${escapeRegExp(prefix)}`, 'u');
/** Matches exactly the given testIDs. */
const testIdsOneOf = (...testIds: string[]): RegExp =>
  new RegExp(`^(${testIds.map(escapeRegExp).join('|')})$`, 'u');
const MATCH_RESULT_GROUP = 'KXEPLGAME-27JAN23ARSCHE:moneyline';
const HOME_MARKET = 'KXEPLGAME-27JAN23ARSCHE-ARS';
const DRAW_MARKET = 'KXEPLGAME-27JAN23ARSCHE-TIE';
const AWAY_MARKET = 'KXEPLGAME-27JAN23ARSCHE-CHE';
const BTTS_MARKET = 'KXEPLBTTS-27JAN23ARSCHE';

const withGame = (overrides: Partial<PredictGame>): PredictEvent => ({
  ...liveMatch,
  sports: {
    sport: liveMatch.sports?.sport ?? { id: liveMatch.id, label: 'Soccer' },
    competition: liveMatch.sports?.competition,
    game: { ...liveGame, ...overrides },
  },
});

const historyPoints = [
  { timestamp: '2027-01-23T15:00:00Z', yesPrice: '0.40', noPrice: '0.60' },
  { timestamp: '2027-01-23T15:15:00Z', yesPrice: '0.45', noPrice: '0.55' },
];

const serveEvent = (
  event: PredictEvent,
  positions: readonly PredictPosition[] = [],
): void => {
  mockPredictNextMessenger(
    async (
      action: string,
      _venueId: string,
      marketId: string,
      range?: string,
    ) => {
      if (action === 'PredictMarketDataService:getEvent') {
        return event;
      }
      if (action === 'PredictMarketDataService:getMarketHistory') {
        return {
          venueId,
          marketId,
          range: range ?? 'ALL',
          observedAt: '2027-01-23T15:16:00Z',
          points: historyPoints,
        };
      }
      if (action === 'PredictPortfolioService:getPositions') {
        return { venueId, positions };
      }
      return undefined;
    },
  );
};

const renderMatch = async (
  event: PredictEvent = liveMatch,
  positions: readonly PredictPosition[] = [],
) => {
  serveEvent(event, positions);
  const view = renderPredictEventScreen({
    venueId,
    eventId: event.id,
    titleSnapshot: event.title,
  });
  const header = await view.findByTestId(PredictEventScreenTestIds.GAME_HEADER);
  return { view, header };
};

const historyRequests = (marketId: string, range = 'ALL') =>
  messengerCall.mock.calls.filter(
    ([action, , id, callRange]) =>
      action === 'PredictMarketDataService:getMarketHistory' &&
      id === marketId &&
      callRange === range,
  );

describe('PredictEventScreen soccer match', () => {
  let orderService:
    | ReturnType<typeof composePredictNextOrderService>
    | undefined;

  beforeEach(() => {
    messengerCall.mockReset();
    jest.clearAllMocks();
  });

  afterEach(() => {
    netInfoMock.__resetMockNetInfo();
    orderService?.destroy();
    orderService = undefined;
    delete (Engine.context as Record<string, unknown>).PredictOrderService;
  });

  describe('header', () => {
    it('lists the home Team first with the score, live status, minute and half', async () => {
      const { header } = await renderMatch();

      const teams = within(header).getAllByTestId(
        testIdsOneOf(
          PredictEventScreenTestIds.team('home'),
          PredictEventScreenTestIds.team('away'),
        ),
      );
      expect(teams.map((team) => team.props.testID)).toEqual([
        PredictEventScreenTestIds.team('home'),
        PredictEventScreenTestIds.team('away'),
      ]);
      expect(
        within(header).getByTestId(
          PredictEventScreenTestIds.teamAbbreviation('home'),
          HIDDEN,
        ),
      ).toHaveTextContent('ARS');
      expect(
        within(header).getByTestId(
          PredictEventScreenTestIds.teamScore('home'),
          HIDDEN,
        ),
      ).toHaveTextContent('1');
      expect(
        within(header).getByTestId(PredictEventScreenTestIds.GAME_STATUS),
      ).toHaveTextContent('LIVE');
      expect(
        within(header).getByTestId(PredictEventScreenTestIds.LIVE_DOT),
      ).toBeOnTheScreen();
      expect(
        within(header).getByTestId(PredictEventScreenTestIds.GAME_METADATA),
      ).toHaveTextContent("15' · 1H");
    });

    it('shows the kickoff without a score before the match', async () => {
      const { header } = await renderMatch(
        withGame({
          status: 'scheduled',
          score: undefined,
          period: undefined,
          clock: undefined,
        }),
      );

      expect(
        within(header).getByTestId(PredictEventScreenTestIds.GAME_STATUS),
      ).toHaveTextContent('SCHEDULED');
      expect(
        within(header).queryByTestId(
          PredictEventScreenTestIds.teamScore('home'),
          HIDDEN,
        ),
      ).not.toBeOnTheScreen();
      expect(
        within(header).getByTestId(PredictEventScreenTestIds.GAME_METADATA),
      ).toHaveTextContent(/^Jan 23 · /u);
    });

    it('shows half-time without a running clock', async () => {
      const { header } = await renderMatch(
        withGame({ period: 'HT', clock: '45:00' }),
      );

      expect(
        within(header).getByTestId(PredictEventScreenTestIds.GAME_METADATA),
      ).toHaveTextContent('Half-time');
      expect(
        within(header).getByTestId(PredictEventScreenTestIds.LIVE_DOT),
      ).toBeOnTheScreen();
    });

    it('shows the final score once the match is settled', async () => {
      const { header } = await renderMatch(
        withGame({
          status: 'completed',
          score: { home: '2', away: '1' },
          period: 'FT',
          clock: '90:00',
        }),
      );

      expect(
        within(header).getByTestId(PredictEventScreenTestIds.GAME_STATUS),
      ).toHaveTextContent('FINAL');
      expect(
        within(header).getByTestId(
          PredictEventScreenTestIds.teamScore('home'),
          HIDDEN,
        ),
      ).toHaveTextContent('2');
      expect(
        within(header).queryByTestId(PredictEventScreenTestIds.GAME_METADATA),
      ).not.toBeOnTheScreen();
      expect(
        within(header).queryByTestId(PredictEventScreenTestIds.LIVE_DOT),
      ).not.toBeOnTheScreen();
    });

    it('updates the score, minute and half from live data', async () => {
      const { view } = await renderMatch();

      act(() => {
        publishPredictNextGameLiveUpdate({
          venueId,
          eventId: liveMatch.id,
          type: 'soccer_tournament_multi_leg',
          status: 'in_progress',
          score: { home: '1', away: '1' },
          period: '2H',
          clock: '52',
          observedAt: '2027-01-23T16:08:00.000Z' as PredictTimestamp,
        });
      });

      const header = view.getByTestId(PredictEventScreenTestIds.GAME_HEADER);
      expect(
        within(header).getByTestId(
          PredictEventScreenTestIds.teamScore('away'),
          HIDDEN,
        ),
      ).toHaveTextContent('1');
      expect(
        within(header).getByTestId(PredictEventScreenTestIds.GAME_METADATA),
      ).toHaveTextContent("52' · 2H");
    });
    it('keeps FT without the stopped clock while the status still reads live', async () => {
      const { header } = await renderMatch(
        withGame({ status: 'in_progress', period: 'FT', clock: '90:00' }),
      );

      expect(
        within(header).getByTestId(PredictEventScreenTestIds.GAME_STATUS),
      ).toHaveTextContent('LIVE');
      expect(
        within(header).getByTestId(PredictEventScreenTestIds.GAME_METADATA),
      ).toHaveTextContent(/^FT$/u);
    });

    it('drops the minute when a live match is suspended', async () => {
      const { view } = await renderMatch();

      act(() => {
        publishPredictNextGameLiveUpdate({
          venueId,
          eventId: liveMatch.id,
          type: 'soccer_tournament_multi_leg',
          status: 'suspended',
          score: { home: '1', away: '0' },
          period: '1H',
          observedAt: '2027-01-23T15:20:00.000Z' as PredictTimestamp,
        });
      });

      const header = view.getByTestId(PredictEventScreenTestIds.GAME_HEADER);
      expect(
        within(header).getByTestId(PredictEventScreenTestIds.GAME_STATUS),
      ).toHaveTextContent('SUSPENDED');
      expect(
        within(header).getByTestId(PredictEventScreenTestIds.GAME_METADATA),
      ).toHaveTextContent(/^1H$/u);
    });
  });

  describe('chart', () => {
    it('charts home, Draw and away, on the ALL range by default', async () => {
      const { view } = await renderMatch();
      const chart = await view.findByTestId(PredictMarketHistoryTestIds.CHART);
      fireEvent(chart, 'layout', {
        nativeEvent: { layout: { width: 343, height: 250 } },
      });

      for (const marketId of [HOME_MARKET, DRAW_MARKET, AWAY_MARKET]) {
        expect(
          view.getByTestId(
            `${PredictMarketHistoryTestIds.CHART}-line-${marketId}:yes`,
          ),
        ).toBeOnTheScreen();
        expect(historyRequests(marketId)).not.toHaveLength(0);
      }
      // Home, then the Draw, then away: each line ends at its own history.
      expect(
        view.getByLabelText(/Arsenal 45%, Draw 45%, Chelsea 45%/u),
      ).toBeOnTheScreen();
    });

    it('offers LIVE, 1D, 1W, 1M and ALL, and refetches the draw per range', async () => {
      const { view } = await renderMatch();
      await view.findByTestId(PredictMarketHistoryTestIds.CHART);

      const ranges = within(
        view.getByTestId(PredictMarketHistoryTestIds.RANGES),
      ).getAllByTestId(
        testIdsStartingWith(PredictMarketHistoryTestIds.RANGE_PREFIX),
      );
      expect(ranges.map((range) => range.props.testID)).toEqual(
        (['LIVE', '1D', '1W', '1M', 'ALL'] as const).map(
          PredictMarketHistoryTestIds.range,
        ),
      );

      fireEvent.press(
        view.getByTestId(PredictMarketHistoryTestIds.range('1D')),
      );

      await view.findByTestId(PredictMarketHistoryTestIds.CHART);
      expect(historyRequests(DRAW_MARKET, '1D')).not.toHaveLength(0);
    });

    it('charts only home and away when a match has no draw market', async () => {
      const twoWayMatch: PredictEvent = {
        ...liveMatch,
        markets: liveMatch.markets.filter(
          (market) => market.id !== DRAW_MARKET,
        ),
      };
      const { view } = await renderMatch(twoWayMatch);
      const chart = await view.findByTestId(PredictMarketHistoryTestIds.CHART);
      fireEvent(chart, 'layout', {
        nativeEvent: { layout: { width: 343, height: 250 } },
      });

      expect(
        view.getByTestId(
          `${PredictMarketHistoryTestIds.CHART}-line-${HOME_MARKET}:yes`,
        ),
      ).toBeOnTheScreen();
      expect(
        view.getByTestId(
          `${PredictMarketHistoryTestIds.CHART}-line-${AWAY_MARKET}:yes`,
        ),
      ).toBeOnTheScreen();
      expect(
        view.queryByTestId(
          `${PredictMarketHistoryTestIds.CHART}-line-${DRAW_MARKET}:yes`,
        ),
      ).not.toBeOnTheScreen();
      expect(historyRequests(DRAW_MARKET)).toHaveLength(0);
    });
  });

  describe('game lines', () => {
    it('lists Match result, Total goals, Goal spread and Both teams to score in order without a tab bar', async () => {
      const { view } = await renderMatch();

      // One Game Lines tab: the sections show without a tab bar.
      await view.findByTestId(
        EventMarketLayoutSectionTestIds.section('moneyline'),
      );
      expect(
        view.queryByTestId(EventMarketListTestIds.TABS),
      ).not.toBeOnTheScreen();
      const sections = view.getAllByTestId(
        testIdsStartingWith(EventMarketLayoutSectionTestIds.section('')),
      );
      expect(sections.map((section) => section.props.testID)).toEqual(
        ['moneyline', 'total_points', 'spread', 'both_teams_to_score'].map(
          EventMarketLayoutSectionTestIds.section,
        ),
      );
      expect(sections[0]).toHaveTextContent(/^Match result/u);
      expect(sections[1]).toHaveTextContent(/^Total goals/u);
      expect(sections[2]).toHaveTextContent(/^Goal spread/u);
      expect(sections[3]).toHaveTextContent(/^Both teams to score/u);
    });

    it('shows the 3-way Match result with the Draw between the Teams', async () => {
      const { view } = await renderMatch();

      const card = await view.findByTestId(
        MoneylineMarketGroupCardTestIds.card(MATCH_RESULT_GROUP),
      );
      const rowIds = [HOME_MARKET, DRAW_MARKET, AWAY_MARKET].map((marketId) =>
        MoneylineMarketGroupCardTestIds.row(MATCH_RESULT_GROUP, marketId),
      );
      const escapeId = (id: string) =>
        id.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
      const rows = within(card).getAllByTestId(
        new RegExp(`^(${rowIds.map(escapeId).join('|')})$`, 'u'),
      );
      expect(rows.map((row) => row.props.testID)).toEqual(rowIds);
      expect(rows[1]).toHaveTextContent(/Draw.*25¢/u);
      expect(
        within(card).getByTestId(
          MoneylineMarketGroupCardTestIds.drawBadge(
            MATCH_RESULT_GROUP,
            DRAW_MARKET,
          ),
          HIDDEN,
        ),
      ).toBeOnTheScreen();
    });

    it('opens the Order flow on the Draw with the localized Draw label', async () => {
      const { view } = await renderMatch();

      fireEvent.press(
        await view.findByTestId(
          MoneylineMarketGroupCardTestIds.price(
            MATCH_RESULT_GROUP,
            DRAW_MARKET,
          ),
        ),
      );

      await view.findByTestId(PredictOrderFlowTestIds.SHEET);
      expect(
        within(view.getByTestId(PredictOrderFlowTestIds.SHEET)).getByTestId(
          PredictOrderFlowTestIds.OUTCOME_LABEL,
        ),
      ).toHaveTextContent('Draw at 25%');
    });

    it('labels a held Draw position and its Cash Out sheet as Draw', async () => {
      netInfoMock.__setMockNetInfo({ type: 'wifi', isInternetReachable: true });
      orderService = composePredictNextOrderService();
      (Engine.context as Record<string, unknown>).PredictOrderService =
        orderService;
      const drawPosition: PredictPosition = {
        venueId,
        marketId: DRAW_MARKET as PredictEntityId,
        side: 'yes',
        status: 'open',
        shares: '10' as PredictAmount,
        averagePrice: '0.25' as PredictDecimal,
        costBasis: '2.50' as PredictAmount,
        currentValue: '2.40' as PredictAmount,
        context: {
          eventId: liveMatch.id,
          eventTitle: liveMatch.title,
          marketQuestion: 'Will the match end in a draw?',
          outcomeLabel: 'Tie',
        },
      };
      const { view } = await renderMatch(liveMatch, [drawPosition]);

      await view.findByTestId(EventMarketListTestIds.POSITIONS_TAB);
      fireEvent.press(view.getByTestId(EventMarketListTestIds.POSITIONS_TAB));

      const positionCard = await view.findByTestId(
        EventMarketListTestIds.positionRow(DRAW_MARKET, 'yes'),
      );
      expect(positionCard).toHaveTextContent(/Yes · Draw/u);

      fireEvent.press(
        within(positionCard).getByTestId(
          EventMarketListTestIds.positionCashOut(DRAW_MARKET, 'yes'),
        ),
      );

      const sheet = await view.findByTestId(PredictOrderFlowTestIds.SHEET);
      expect(
        within(sheet).getByTestId(PredictOrderFlowTestIds.OUTCOME_LABEL),
      ).toHaveTextContent(/Draw/u);
    });

    it('switches the Goal spread between periods', async () => {
      const { view } = await renderMatch();

      const spread = await view.findByTestId(
        EventMarketLayoutSectionTestIds.section('spread'),
      );
      expect(
        within(spread).getByTestId(
          EventMarketPeriodChipsTestIds.CHIP('full_game'),
        ),
      ).toHaveTextContent('Full game');
      fireEvent.press(
        within(spread).getByTestId(
          EventMarketPeriodChipsTestIds.CHIP('first_half'),
        ),
      );

      const firstHalfCard = EventMarketLayoutSectionTestIds.card(
        'spread',
        'KXEPL1HSPREAD-27JAN23ARSCHE:spread',
      );
      await view.findByTestId(firstHalfCard);
      expect(view.getByTestId(firstHalfCard)).toBeOnTheScreen();
    });

    it('trades Both teams to score as Yes or No', async () => {
      const { view } = await renderMatch();
      // A tab opens its first three sections; the fourth opens on a press.
      fireEvent.press(
        within(
          await view.findByTestId(
            EventMarketLayoutSectionTestIds.section('both_teams_to_score'),
          ),
        ).getByTestId(EventMarketSectionTestIds.HEADER),
      );

      const card = await view.findByTestId(
        MarketStandardCardTestIds.card(BTTS_MARKET),
      );
      expect(
        within(card).getByTestId(
          MarketStandardCardTestIds.yesButton(BTTS_MARKET),
        ),
      ).toHaveTextContent('48¢');
      expect(
        within(card).getByTestId(
          MarketStandardCardTestIds.noButton(BTTS_MARKET),
        ),
      ).toHaveTextContent('53¢');
    });
  });
});
