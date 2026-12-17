import '../../../../../../tests/component-view/mocks';
import {
  mockPredictNextMessenger,
  publishPredictNextGameLiveUpdate,
} from '../../../../../../tests/component-view/fixtures/predictNext';
import { renderPredictEventScreen } from '../../../../../../tests/component-view/renderers/predictNext';
import Engine from '../../../../../core/Engine';
import { brandColor, darkTheme, lightTheme } from '@metamask/design-tokens';
import { StyleSheet } from 'react-native';
import { AppThemeKey, type Theme } from '../../../../../util/theme/models';
import { act, waitFor, within } from '@testing-library/react-native';
import kalshiTennisMatch from '../../contracts/v1/fixtures/kalshi-tennis-match.json';
import { parsePredictEvent } from '../../contracts/v1/marketData';
import { MoneylineMarketGroupCardTestIds } from '../../events/markets/MoneylineMarketGroupCard.testIds';
import type {
  PredictEvent,
  PredictGame,
  PredictTimestamp,
  PredictVenueId,
} from '../../types';
import { EventMarketListTestIds } from './internal/EventMarketList.testIds';
import { EventMarketLayoutSectionTestIds } from './internal/EventMarketLayoutSection.testIds';
import { PredictEventScreenTestIds } from './PredictEventScreen.testIds';

const messengerCall = Engine.controllerMessenger.call as unknown as jest.Mock;
const venueId = 'kalshi' as PredictVenueId;
const liveMatch = parsePredictEvent(kalshiTennisMatch);
const liveGame = liveMatch.sports?.game as PredictGame;
const HIDDEN = { includeHiddenElements: true };

const KALSHI_ENABLED = {
  predictConfig: {
    enabled: true,
    venues: {
      polymarket: { enabled: false },
      kalshi: { enabled: true },
    },
    venueSelection: { enabled: false },
  },
};

const withGame = (overrides: Partial<PredictGame>): PredictEvent => ({
  ...liveMatch,
  sports: {
    sport: liveMatch.sports?.sport ?? { id: liveMatch.id, label: 'Tennis' },
    competition: liveMatch.sports?.competition,
    game: { ...liveGame, ...overrides },
  },
});

const serveEvent = (event: PredictEvent): void => {
  mockPredictNextMessenger(
    async (
      action: string,
      _venueId: string,
      marketId: string,
      range?: string,
    ) => {
      if (action === 'PredictMarketDataService:getEvent') {
        return Promise.resolve(event);
      }
      if (action === 'PredictMarketDataService:getMarketHistory') {
        return Promise.resolve({
          venueId,
          marketId,
          range: range ?? 'ALL',
          observedAt: '2026-12-15T15:30:00.000Z',
          points: [],
        });
      }
      if (action === 'PredictPortfolioService:getPositions') {
        return Promise.resolve({ venueId, positions: [] });
      }
      return Promise.resolve(undefined);
    },
  );
};

const darkAppTheme: Theme = {
  colors: darkTheme.colors,
  themeAppearance: AppThemeKey.dark,
  typography: darkTheme.typography,
  shadows: darkTheme.shadows,
  brandColors: brandColor,
};

const renderMatch = async (event: PredictEvent, theme?: Theme) => {
  serveEvent(event);
  const view = renderPredictEventScreen(
    { venueId, eventId: event.id, titleSnapshot: event.title },
    { remoteFeatureFlags: KALSHI_ENABLED, theme },
  );
  const header = await view.findByTestId(
    PredictEventScreenTestIds.TENNIS_HEADER,
  );
  return { view, header };
};

describe('PredictEventScreen tennis match', () => {
  beforeEach(() => {
    messengerCall.mockReset();
    jest.clearAllMocks();
  });

  it('shows the tournament, live status and a scoreboard row per Player', async () => {
    const { view, header } = await renderMatch(liveMatch);

    expect(
      view.queryByTestId(PredictEventScreenTestIds.GAME_HEADER),
    ).not.toBeOnTheScreen();
    expect(
      within(header).getByTestId(PredictEventScreenTestIds.TENNIS_TOURNAMENT),
    ).toHaveTextContent('M25 Monastir · Quarterfinal');
    expect(
      within(header).getByTestId(PredictEventScreenTestIds.GAME_STATUS),
    ).toHaveTextContent('LIVE');
    expect(
      within(header).getByTestId(PredictEventScreenTestIds.LIVE_DOT),
    ).toBeOnTheScreen();
    expect(
      within(header).getByTestId(
        PredictEventScreenTestIds.teamName('home'),
        HIDDEN,
      ),
    ).toHaveTextContent('Alexander Smith');
    expect(
      within(header).getByTestId(
        PredictEventScreenTestIds.tennisSeed('home'),
        HIDDEN,
      ),
    ).toHaveTextContent('(2)');
    expect(
      within(header).queryByTestId(
        PredictEventScreenTestIds.tennisSeed('away'),
        HIDDEN,
      ),
    ).not.toBeOnTheScreen();
  });

  it('reads the tiebreak with its set', async () => {
    const { header } = await renderMatch(liveMatch);

    expect(
      within(header).getByTestId(PredictEventScreenTestIds.team('away')).props
        .accessibilityLabel,
    ).toContain('games per set 6, tiebreak 4, 6, 1');
  });

  it('shows each Player as a round flag', async () => {
    const { header } = await renderMatch(liveMatch);

    expect(
      within(header).getByTestId(
        PredictEventScreenTestIds.teamLogo('home'),
        HIDDEN,
      ).props.contentFit,
    ).toBe('cover');
  });

  it('shows the status first and the tournament in capitals below it', async () => {
    const { header } = await renderMatch(liveMatch);

    const status = within(header).getByTestId(
      PredictEventScreenTestIds.GAME_STATUS,
    );
    const tournament = within(header).getByTestId(
      PredictEventScreenTestIds.TENNIS_TOURNAMENT,
    );
    const texts = within(header).getAllByText(/^(LIVE|M25 Monastir)/u);

    expect(texts).toEqual([status, tournament]);
    expect(tournament).toHaveStyle({ textTransform: 'uppercase' });
  });

  it('centers the status and the tournament over the scoreboard', async () => {
    const { header } = await renderMatch(liveMatch);

    expect(
      within(header).getByTestId(PredictEventScreenTestIds.TENNIS_LABELS),
    ).toHaveStyle({ alignItems: 'center' });
    expect(
      within(header).getByTestId(PredictEventScreenTestIds.TENNIS_STATUS_ROW),
    ).toHaveStyle({ justifyContent: 'center' });
    expect(
      within(header).getByTestId(PredictEventScreenTestIds.TENNIS_TOURNAMENT),
    ).toHaveStyle({ textAlign: 'center' });
  });

  it('draws the scoreboard on the screen background, without a card', async () => {
    const { header } = await renderMatch(liveMatch);

    const backgrounds = [
      header,
      ...within(header).UNSAFE_queryAllByProps({ accessible: true }),
    ].map((node) => StyleSheet.flatten(node.props.style)?.backgroundColor);

    expect(backgrounds).not.toContain(lightTheme.colors.background.muted);
  });

  it.each([
    ['light', undefined, lightTheme.colors.icon.muted],
    ['dark', darkAppTheme, darkTheme.colors.icon.muted],
  ])(
    'keeps the points divider a visible grey in %s mode',
    async (_mode, theme, grey) => {
      const { header } = await renderMatch(liveMatch, theme);

      expect(
        within(header).getByTestId(
          PredictEventScreenTestIds.tennisPointsDivider('home'),
          HIDDEN,
        ),
      ).toHaveStyle({ backgroundColor: grey });
    },
  );

  it('lists the first Player first and reads each row as one label', async () => {
    const { header } = await renderMatch(liveMatch);

    const home = within(header).getByTestId(
      PredictEventScreenTestIds.team('home'),
    );
    const away = within(header).getByTestId(
      PredictEventScreenTestIds.team('away'),
    );
    const rows = within(header).getAllByLabelText(/^(Alexander|Maximilian)/u);

    expect(rows).toEqual([home, away]);
    expect(home.props.accessibilityLabel).toBe(
      'Alexander Smith, seed 2, serving, 1 set won, games per set 7, 3, 2, 40 in the current game',
    );
  });

  it('shows one cell per set with the tiebreak on the side that lost it', async () => {
    const { header } = await renderMatch(liveMatch);

    const setText = (selection: 'home' | 'away', index: number) =>
      within(header).getByTestId(
        PredictEventScreenTestIds.tennisSet(selection, index),
        HIDDEN,
      );

    expect(setText('home', 1)).toHaveTextContent('3');
    expect(setText('home', 2)).toHaveTextContent('2');
    expect(setText('away', 0)).toHaveTextContent('64');
    expect(setText('away', 1)).toHaveTextContent('6');
    expect(setText('away', 2)).toHaveTextContent('1');
    expect(
      within(header).getByTestId(
        PredictEventScreenTestIds.tennisSet('home', 0),
        HIDDEN,
      ),
    ).toHaveTextContent('7');
    expect(
      within(header).getByTestId(
        PredictEventScreenTestIds.tennisTiebreak('away', 0),
        HIDDEN,
      ),
    ).toHaveTextContent('4');
    expect(
      within(header).queryByTestId(
        PredictEventScreenTestIds.tennisTiebreak('home', 0),
        HIDDEN,
      ),
    ).not.toBeOnTheScreen();
  });

  it('marks the server and shows the current game points while live', async () => {
    const { header } = await renderMatch(liveMatch);

    expect(
      within(header).getByTestId(
        PredictEventScreenTestIds.tennisServer('home'),
        HIDDEN,
      ),
    ).toBeOnTheScreen();
    expect(
      within(header).queryByTestId(
        PredictEventScreenTestIds.tennisServer('away'),
        HIDDEN,
      ),
    ).not.toBeOnTheScreen();
    expect(
      within(header).getByTestId(
        PredictEventScreenTestIds.tennisPoints('home'),
        HIDDEN,
      ),
    ).toHaveTextContent('40');
    expect(
      within(header).getByTestId(
        PredictEventScreenTestIds.tennisPoints('away'),
        HIDDEN,
      ),
    ).toHaveTextContent('15');
  });

  it('shows the Players and start time without a score before the match', async () => {
    const { header } = await renderMatch(
      withGame({
        status: 'scheduled',
        score: undefined,
        tennis: {
          tournamentName: 'M25 Monastir',
          round: 'Quarterfinal',
          sets: [],
          seed: { home: 2 },
        },
      }),
    );

    expect(
      within(header).getByTestId(PredictEventScreenTestIds.GAME_STATUS),
    ).toHaveTextContent('SCHEDULED');
    expect(
      within(header).getByTestId(PredictEventScreenTestIds.GAME_METADATA),
    ).toBeOnTheScreen();
    expect(
      within(header).queryByTestId(PredictEventScreenTestIds.LIVE_DOT),
    ).not.toBeOnTheScreen();
    expect(
      within(header).queryByTestId(
        PredictEventScreenTestIds.tennisSet('home', 0),
        HIDDEN,
      ),
    ).not.toBeOnTheScreen();
    expect(
      within(header).queryByTestId(
        PredictEventScreenTestIds.tennisPoints('home'),
        HIDDEN,
      ),
    ).not.toBeOnTheScreen();
  });

  it('keeps the final sets and drops the server and game points once settled', async () => {
    const { header } = await renderMatch(
      withGame({
        status: 'completed',
        score: { home: '2', away: '1' },
        tennis: {
          ...liveGame.tennis,
          sets: [
            { home: 7, away: 6, homeTiebreak: 7, awayTiebreak: 4 },
            { home: 3, away: 6 },
            { home: 6, away: 2 },
          ],
        },
      }),
    );

    expect(
      within(header).getByTestId(PredictEventScreenTestIds.GAME_STATUS),
    ).toHaveTextContent('FINAL');
    expect(
      within(header).getByTestId(
        PredictEventScreenTestIds.tennisSet('home', 2),
        HIDDEN,
      ),
    ).toHaveTextContent('6');
    expect(
      within(header).queryByTestId(
        PredictEventScreenTestIds.tennisServer('home'),
        HIDDEN,
      ),
    ).not.toBeOnTheScreen();
    expect(
      within(header).queryByTestId(
        PredictEventScreenTestIds.tennisPoints('home'),
        HIDDEN,
      ),
    ).not.toBeOnTheScreen();
  });

  it('updates the scoreboard from a live tennis frame', async () => {
    const { view } = await renderMatch(liveMatch);

    act(() => {
      publishPredictNextGameLiveUpdate({
        venueId,
        eventId: liveMatch.id,
        type: 'tennis_tournament_singles',
        tennis: {
          ...liveGame.tennis,
          sets: [
            { home: 7, away: 6, homeTiebreak: 7, awayTiebreak: 4 },
            { home: 3, away: 6 },
            { home: 3, away: 1 },
          ],
          currentGame: { home: '0', away: '0' },
          server: 'away',
        },
        observedAt: '2026-12-15T15:40:00.000Z' as PredictTimestamp,
      });
    });

    const header = view.getByTestId(PredictEventScreenTestIds.TENNIS_HEADER);
    await waitFor(() =>
      expect(
        within(header).getByTestId(
          PredictEventScreenTestIds.tennisSet('home', 2),
          HIDDEN,
        ),
      ).toHaveTextContent('3'),
    );
    expect(
      within(header).getByTestId(
        PredictEventScreenTestIds.tennisServer('away'),
        HIDDEN,
      ),
    ).toBeOnTheScreen();
    expect(
      within(header).getByTestId(
        PredictEventScreenTestIds.tennisPoints('home'),
        HIDDEN,
      ),
    ).toHaveTextContent('0');
  });

  it('lists Match winner under the Match lines section with a flag per Player', async () => {
    const { view } = await renderMatch(liveMatch);
    const groupKey = `${liveMatch.id}:match_winner`;

    const [homeMarket] = liveMatch.markets;

    // One Match lines tab: the section shows without a tab bar.
    await waitFor(() =>
      expect(
        view.getByTestId(
          EventMarketLayoutSectionTestIds.section('match_winner'),
        ),
      ).toHaveTextContent(/Match winner/u),
    );
    expect(
      view.queryByTestId(EventMarketListTestIds.TABS),
    ).not.toBeOnTheScreen();
    await waitFor(() =>
      expect(
        view.getByTestId(
          MoneylineMarketGroupCardTestIds.row(groupKey, homeMarket.id),
        ),
      ).toHaveTextContent(/Alexander Smith/u),
    );
    expect(
      view.getByTestId(
        MoneylineMarketGroupCardTestIds.logo(groupKey, homeMarket.id),
        HIDDEN,
      ).props.contentFit,
    ).toBe('cover');
  });
});
