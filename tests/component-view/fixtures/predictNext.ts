import { notifyManager, type QueryClient } from '@tanstack/react-query';
import { within } from '@testing-library/react-native';
import { escapeRegExp } from 'lodash';
import {
  Messenger,
  MOCK_ANY_NAMESPACE,
  type MockAnyNamespace,
} from '@metamask/messenger';
import Engine from '../../../app/core/Engine';
import { KalshiRemoteAdapter } from '../../../app/components/UI/PredictNext/adapters/remote/KalshiRemoteAdapter';
import { PredictApiReadClient } from '../../../app/components/UI/PredictNext/adapters/remote/PredictApiReadClient';
import type {
  SignOperation,
  SignRead,
} from '../../../app/components/UI/PredictNext/adapters/remote/signedVenueCall';
import {
  validateSigningProfile,
  VENUE_AUTHORIZATION_HEADER,
} from '../../../app/components/UI/PredictNext/auth/venueSigningProfiles';
import { renderRequest } from '../../../app/components/UI/PredictNext/auth/signing/profileTemplates';
import {
  PredictOrderService,
  type PredictOrderServiceOptions,
} from '../../../app/components/UI/PredictNext/services/PredictOrderService';
import { PredictPortfolioService } from '../../../app/components/UI/PredictNext/services/PredictPortfolioService';
import { getPredictOrderServiceMessenger } from '../../../app/core/Engine/messengers/predict-order-service-messenger';
import { getPredictFundingServiceMessenger } from '../../../app/core/Engine/messengers/predict-funding-service-messenger';
import { PredictFundingService } from '../../../app/components/UI/PredictNext/services/PredictFundingService';
import { getPredictPortfolioServiceMessenger } from '../../../app/core/Engine/messengers/predict-portfolio-service-messenger';
import { PREDICT_MARKET_TYPES } from '../../../app/components/UI/PredictNext/constants';
import { fullGameMoneylineMetadata } from '../../../app/components/UI/PredictNext/contracts/v1/fixtures/fullGameMoneyline';
import {
  KALSHI_CRYPTO_UP_DOWN_CATALOG,
  KALSHI_STATIC_VENUE_CATALOG,
} from '../../../app/components/UI/PredictNext/contracts/v1/fixtures/kalshiVenueCatalog';
import type {
  PredictGameLive,
  PredictQuote,
} from '../../../app/components/UI/PredictNext/contracts/v1/liveData';
import { PredictHomeTestIds } from '../../../app/components/UI/PredictNext/views/PredictHome/PredictHome.testIds';
import { PredictFeedScreenTestIds } from '../../../app/components/UI/PredictNext/views/PredictFeedScreen/PredictFeedScreen.testIds';
import type { PredictConfig } from '../../../app/components/UI/PredictNext/config/predictConfig';
import type { PredictVenueControllerState } from '../../../app/components/UI/PredictNext/implementation/PredictVenueController';
import type { PredictConfiguredVenue } from '../../../app/components/UI/PredictNext/implementation/types';
import { TEST_VENUE_PROFILE_RAW } from '../../fixtures/predict/venueProfiles';
import { installVenueProfileFixture } from '../../helpers/predict/venueProfile';
import type {
  PredictAmount,
  PredictDecimal,
  PredictEntityId,
  PredictEvent,
  PredictFeedId,
  PredictGameStatus,
  PredictHttpsUrl,
  PredictMarket,
  PredictMarketLayout,
  PredictOutcome,
  PredictPosition,
  PredictSignedAmount,
  PredictSignedPercent,
  PredictTimestamp,
  PredictVenueId,
} from '../../../app/components/UI/PredictNext/types';

interface GameEventOptions {
  volume?: string;
  score?: { away: string; home: string };
  askPrices?: { away: string; home: string };
  /** Defaults to `in_progress`. A `scheduled` Game has no score, period or clock. */
  status?: PredictGameStatus;
  /** ISO start time, set as the Event's `startsAt`. */
  startsAt?: string;
}

const makeEvent = (
  id: string,
  title: string,
  askPrices = { away: '0.42', home: '0.58' },
): PredictEvent => ({
  venueId: 'kalshi' as PredictEvent['venueId'],
  id: id as PredictEvent['id'],
  title,
  category: 'Sports',
  volume: '1500000',
  markets: [
    {
      id: `${id}-market` as PredictEntityId,
      question: title,
      status: 'active',
      outcomes: [
        {
          id: `${id}-yes` as PredictEntityId,
          side: 'yes',
          label: 'Yes',
          askPrice:
            askPrices.away as PredictEvent['markets'][number]['outcomes'][number]['askPrice'],
        },
        {
          id: `${id}-no` as PredictEntityId,
          side: 'no',
          label: 'No',
          askPrice:
            askPrices.home as PredictEvent['markets'][number]['outcomes'][number]['askPrice'],
        },
      ],
    },
  ],
});

export const makePredictNextEvent = makeEvent;

const makeStandardMarket = ({
  id,
  label,
  yesAskPrice,
  noAskPrice,
  volume,
  imageUrl,
}: {
  id: string;
  label: string;
  yesAskPrice?: string;
  noAskPrice?: string;
  volume?: string;
  imageUrl?: string;
}): PredictMarket => ({
  id: id as PredictEntityId,
  question: `Will ${label} win?`,
  status: 'active',
  volume,
  ...(imageUrl ? { imageUrl: imageUrl as PredictHttpsUrl } : {}),
  outcomes: [
    {
      id: `${id}-yes` as PredictEntityId,
      side: 'yes',
      label,
      askPrice: yesAskPrice as PredictDecimal | undefined,
    },
    {
      id: `${id}-no` as PredictEntityId,
      side: 'no',
      label: `Not ${label}`,
      askPrice: noAskPrice as PredictDecimal | undefined,
    },
  ],
});

/**
 * A non-game Event with three Markets and no Event image. Dodgers and Yankees
 * carry their own images; Field has none, as when the backend omits Kalshi's
 * placeholder art.
 */
export const makePredictNextMultiMarketEvent = (): PredictEvent => ({
  ...makeEvent('world-series', 'Who will win the World Series?'),
  markets: [
    makeStandardMarket({
      id: 'dodgers',
      label: 'Dodgers',
      yesAskPrice: '0.38',
      noAskPrice: '0.62',
      volume: '3200000',
      imageUrl: 'https://example.com/dodgers.png',
    }),
    makeStandardMarket({
      id: 'yankees',
      label: 'Yankees',
      yesAskPrice: '0.24',
      noAskPrice: '0.76',
      volume: '2100000',
      imageUrl: 'https://example.com/yankees.png',
    }),
    makeStandardMarket({
      id: 'field',
      label: 'Field',
      yesAskPrice: '0',
    }),
  ],
});

const OUTCOMES_MARKETS_LAYOUT: PredictMarketLayout = {
  tab: { key: 'outcomes', order: 1 },
  section: { key: 'markets', order: 1 },
};

/**
 * A Politics Event laid out as `outcomes` › `markets`: five ungrouped
 * Markets in the order the backend sent them.
 */
export const makePredictNextLaidOutStandardEvent = (): PredictEvent => ({
  ...makeEvent('next-speaker', 'Who will be the next Speaker?'),
  category: 'Politics',
  markets: [
    ['johnson', 'Mike Johnson', '0.41', '0.59', '900000'],
    ['jeffries', 'Hakeem Jeffries', '0.33', '0.67', '600000'],
    ['jordan', 'Jim Jordan', '0.12', '0.88', '300000'],
    ['scalise', 'Steve Scalise', '0.08', '0.92', '150000'],
    ['emmer', 'Tom Emmer', '0.04', '0.96', '50000'],
  ].map(([id, label, yesAskPrice, noAskPrice, volume]) => ({
    ...makeStandardMarket({ id, label, yesAskPrice, noAskPrice, volume }),
    layout: OUTCOMES_MARKETS_LAYOUT,
  })),
});

const makeGroupedMarket = ({
  id,
  key,
  marketType,
  option,
  displayOrder,
  yesLabel,
  noLabel,
  yesAskPrice,
  noAskPrice,
  yesGameSelection,
}: {
  id: string;
  key: string;
  marketType: (typeof PREDICT_MARKET_TYPES)[keyof typeof PREDICT_MARKET_TYPES];
  option: number;
  displayOrder: number;
  yesLabel: string;
  noLabel: string;
  yesAskPrice: string;
  noAskPrice: string;
  yesGameSelection?: PredictOutcome['gameSelection'];
}): PredictMarket => ({
  id: id as PredictEntityId,
  question: `${yesLabel} at ${option}`,
  status: 'active',
  group: {
    key,
    groupType: 'marketSelector',
    marketType,
    option: { type: 'number', value: option },
    displayOrder,
  },
  outcomes: [
    {
      id: `${id}-yes` as PredictEntityId,
      side: 'yes',
      label: yesLabel,
      askPrice: yesAskPrice as PredictDecimal,
      ...(yesGameSelection === undefined
        ? {}
        : { gameSelection: yesGameSelection }),
    },
    {
      id: `${id}-no` as PredictEntityId,
      side: 'no',
      label: noLabel,
      askPrice: noAskPrice as PredictDecimal,
    },
  ],
});

export const makePredictNextTotalsEvent = (): PredictEvent => ({
  ...makeEvent('nfl-total', 'New England vs Seattle: Total Points'),
  markets: [
    makeGroupedMarket({
      id: 'nfl-total-220-5',
      key: 'nfl-total-points',
      marketType: 'total',
      option: 220.5,
      displayOrder: 1,
      yesLabel: 'Over',
      noLabel: 'Under',
      yesAskPrice: '0.07',
      noAskPrice: '0.93',
    }),
    makeGroupedMarket({
      id: 'nfl-total-218-5',
      key: 'nfl-total-points',
      marketType: 'total',
      option: 218.5,
      displayOrder: 0,
      yesLabel: 'Over',
      noLabel: 'Under',
      yesAskPrice: '0.12',
      noAskPrice: '0.88',
    }),
  ],
});

export const makePredictNextSpreadsEvent = (): PredictEvent => ({
  ...makeEvent('nfl-spread', 'New England vs Seattle: Spread'),
  markets: [
    makeGroupedMarket({
      id: 'nfl-spread-new-england-2-5',
      key: 'nfl-spreads',
      marketType: PREDICT_MARKET_TYPES.SPREAD,
      option: -2.5,
      displayOrder: 0,
      yesLabel: 'New England',
      noLabel: 'Seattle',
      yesAskPrice: '0.46',
      noAskPrice: '0.54',
      yesGameSelection: 'home',
    }),
    makeGroupedMarket({
      id: 'nfl-spread-new-england-1-5',
      key: 'nfl-spreads',
      marketType: PREDICT_MARKET_TYPES.SPREAD,
      option: -1.5,
      displayOrder: 1,
      yesLabel: 'New England',
      noLabel: 'Seattle',
      yesAskPrice: '0.42',
      noAskPrice: '0.58',
      yesGameSelection: 'home',
    }),
    makeGroupedMarket({
      id: 'nfl-spread-seattle-1-5',
      key: 'nfl-spreads',
      marketType: PREDICT_MARKET_TYPES.SPREAD,
      option: 1.5,
      displayOrder: 2,
      yesLabel: 'Seattle',
      noLabel: 'New England',
      yesAskPrice: '0.58',
      noAskPrice: '0.42',
      yesGameSelection: 'away',
    }),
    makeGroupedMarket({
      id: 'nfl-spread-seattle-2-5',
      key: 'nfl-spreads',
      marketType: PREDICT_MARKET_TYPES.SPREAD,
      option: 2.5,
      displayOrder: 3,
      yesLabel: 'Seattle',
      noLabel: 'New England',
      yesAskPrice: '0.54',
      noAskPrice: '0.46',
      yesGameSelection: 'away',
    }),
  ],
});

export const makePredictNextGameEvent = (
  id: string,
  awayTeam: string,
  homeTeam: string,
  competition: string,
  {
    volume = '1500000',
    score = { away: '17', home: '21' },
    askPrices = { away: '0.42', home: '0.58' },
    status = 'in_progress',
    startsAt,
  }: GameEventOptions = {},
): PredictEvent => {
  const event = makeEvent(id, `${awayTeam} vs ${homeTeam}`, askPrices);
  const [awayOutcome, homeOutcome] = event.markets[0].outcomes;
  const moneyline = fullGameMoneylineMetadata(`${id}:moneyline`);

  return {
    ...event,
    volume,
    ...(startsAt ? { startsAt: startsAt as PredictTimestamp } : {}),
    sports: {
      sport: {
        id: 'american-football' as PredictEntityId,
        label: 'American football',
      },
      competition: {
        id: competition.toLowerCase() as PredictEntityId,
        label: competition,
      },
      game: {
        status,
        awayTeam: { name: awayTeam, abbreviation: awayTeam.slice(0, 3) },
        homeTeam: { name: homeTeam, abbreviation: homeTeam.slice(0, 3) },
        ...(status === 'scheduled'
          ? {}
          : { score, period: 'Q4', clock: '12:22' }),
        observedAt: '2026-08-19T12:00:00Z' as PredictTimestamp,
      },
    },
    markets: [
      {
        ...event.markets[0],
        ...moneyline,
        id: `${id}-away-market` as PredictEntityId,
        outcomes: [{ ...awayOutcome, gameSelection: 'away' }, homeOutcome],
      },
      {
        ...event.markets[0],
        ...moneyline,
        id: `${id}-home-market` as PredictEntityId,
        outcomes: [
          {
            ...awayOutcome,
            id: `${id}-home-yes` as PredictEntityId,
            askPrice: askPrices.home as typeof awayOutcome.askPrice,
            gameSelection: 'home',
          },
          {
            ...homeOutcome,
            id: `${id}-home-no` as PredictEntityId,
          },
        ],
      },
    ],
  };
};

/**
 * Flat Game fixture for rendering without layout. Keep the team Markets
 * ungrouped: makePredictNextLaidOutGameEvent uses that to distinguish
 * full-game moneylines from totals and spreads when it assigns layouts.
 */
export const makePredictNextCompositeGameEvent = (): PredictEvent => {
  const game = makePredictNextGameEvent(
    'nfl-composite',
    'New England',
    'Seattle',
    'NFL',
  );

  return {
    ...game,
    markets: [
      ...game.markets.map(({ group, layout, ...market }) => market),
      ...makePredictNextTotalsEvent().markets,
      ...makePredictNextSpreadsEvent().markets,
    ],
  };
};

const gameLinesLayout = (
  section: { key: string; order: number },
  subgroup: { key: string; order: number },
): PredictMarketLayout => ({
  tab: { key: 'game_lines', order: 0 },
  section,
  subgroup,
});
const MONEYLINE = { key: 'moneyline', order: 0 };
const FULL_GAME = { key: 'full_game', order: 0 };
const FIRST_HALF = { key: 'first_half', order: 1 };

/**
 * The composite Game as the backend composes it (PRED-1424): every moneyline
 * is a `choice` group with an Event screen layout, and a first-half moneyline
 * with a tie claims the same Game Selections as the full-game one.
 */
export const makePredictNextLaidOutGameEvent = (): PredictEvent => {
  const event = makePredictNextCompositeGameEvent();
  const markets = event.markets.map((market): PredictMarket => {
    if (market.group !== undefined) {
      const section =
        market.group.marketType === PREDICT_MARKET_TYPES.TOTAL
          ? { key: 'total_points', order: 2 }
          : { key: 'spread', order: 1 };
      return { ...market, layout: gameLinesLayout(section, FULL_GAME) };
    }
    const isAway = market.outcomes[0].gameSelection === 'away';
    return {
      ...market,
      group: {
        key: `${event.id}:moneyline`,
        groupType: 'choice',
        displayOrder: isAway ? 0 : 1,
      },
      layout: gameLinesLayout(MONEYLINE, FULL_GAME),
    };
  });
  const [template] = event.markets;
  const firstHalf = (
    suffix: string,
    gameSelection: PredictOutcome['gameSelection'],
    displayOrder: number,
  ): PredictMarket => ({
    ...template,
    id: `${event.id}-1h-${suffix}` as PredictEntityId,
    outcomes: [
      {
        ...template.outcomes[0],
        id: `${event.id}-1h-${suffix}-yes` as PredictEntityId,
        gameSelection,
      },
      {
        ...template.outcomes[1],
        id: `${event.id}-1h-${suffix}-no` as PredictEntityId,
      },
    ],
    group: {
      key: `${event.id}-1h:moneyline`,
      groupType: 'choice',
      displayOrder,
    },
    layout: gameLinesLayout(MONEYLINE, FIRST_HALF),
  });

  return {
    ...event,
    markets: [
      // Period moneylines first, so a lookup by order alone would pick them.
      firstHalf('away', 'away', 0),
      firstHalf('tie', undefined, 1),
      firstHalf('home', 'home', 2),
      ...markets,
    ],
  };
};

/**
 * The laid-out Game with player props as the backend composes them
 * (PRED-1438): a `player_props` tab where each Player's thresholds are one
 * `choice` group titled with the Player. Rushing yards has four Players (one
 * with a single threshold), passing yards one.
 */
export const makePredictNextPlayerPropsEvent = (): PredictEvent => {
  const event = makePredictNextLaidOutGameEvent();
  const [template] = makePredictNextCompositeGameEvent().markets;
  const prop = (
    stat: { key: string; order: number },
    player: string,
    gameSelection: PredictOutcome['gameSelection'],
    threshold: number,
    displayOrder: number,
  ): PredictMarket => {
    const id = `${event.id}-${stat.key}-${player}-${threshold}`;
    return {
      ...template,
      id: id as PredictEntityId,
      question: `${player}: ${threshold}+`,
      outcomes: [
        {
          ...template.outcomes[0],
          id: `${id}-yes` as PredictEntityId,
          label: 'Yes',
          gameSelection,
        },
        {
          ...template.outcomes[1],
          id: `${id}-no` as PredictEntityId,
          label: 'No',
        },
      ],
      group: {
        key: `${event.id}:${stat.key}:${player}`,
        groupType: 'marketSelector',
        marketType: 'threshold',
        option: { type: 'number', value: threshold },
        displayOrder,
        label: player,
      },
      layout: { tab: { key: 'player_props', order: 1 }, section: stat },
    };
  };
  const rushing = { key: 'rushing_yards', order: 1 };
  const passing = { key: 'passing_yards', order: 3 };

  return {
    ...event,
    markets: [
      ...event.markets,
      prop(rushing, 'Rhamondre Stevenson', 'away', 60, 1),
      prop(rushing, 'Rhamondre Stevenson', 'away', 40, 0),
      prop(rushing, 'Rhamondre Stevenson', 'away', 80, 2),
      prop(rushing, 'Kenneth Walker', 'home', 50, 0),
      prop(rushing, 'Kenneth Walker', 'home', 70, 1),
      prop(rushing, 'Drake Maye', 'away', 20, 0),
      prop(rushing, 'Zach Charbonnet', 'home', 30, 0),
      prop(passing, 'Drake Maye', 'away', 200, 0),
      prop(passing, 'Drake Maye', 'away', 250, 1),
    ],
  };
};

/**
 * The Market, side and catalog context of an entry (Position, Trade or
 * Settlement) on one of the player-props Game's threshold lines, as the
 * backend sends them: the Outcome label is only "Yes" or "No", and the
 * context's `marketLabels` name the Player and the line.
 */
export const makePredictNextThresholdEntry = (
  event: PredictEvent,
  player: string,
  threshold: number,
  side: PredictOutcome['side'],
) => {
  const market = event.markets.find(
    (candidate) => candidate.question === `${player}: ${threshold}+`,
  );
  if (!market) {
    throw new Error(`No threshold line ${player}: ${threshold}+`);
  }
  return {
    marketId: market.id,
    side,
    context: {
      eventId: event.id,
      eventTitle: event.title,
      marketQuestion: market.question,
      outcomeLabel: side === 'yes' ? 'Yes' : 'No',
      marketLabels: [player, `${threshold}+`],
    },
  };
};

export const nflEvents = [
  makePredictNextGameEvent('nfl-1', 'Packers', 'Steelers', 'NFL', {
    askPrices: { away: '0.41', home: '0.59' },
  }),
  makePredictNextGameEvent('nfl-2', 'Panthers', 'Cardinals', 'NFL', {
    volume: '2500',
    score: { away: '10', home: '7' },
    askPrices: { away: '0.36', home: '0.64' },
  }),
];

export const ncaaEvents = [
  makePredictNextGameEvent('ncaa-1', 'Pittsburgh', 'Miami', 'NCAAF', {
    volume: '500',
    score: { away: '24', home: '31' },
    askPrices: { away: '0.47', home: '0.53' },
  }),
  makePredictNextGameEvent('ncaa-2', 'Georgia', 'Florida', 'NCAAF', {
    volume: '900000',
    score: { away: '3', home: '0' },
    askPrices: { away: '0.55', home: '0.45' },
  }),
];

/** Politics topic Events: non-game Events, shown by the Politics cards. */
export const politicsEvents = [
  {
    ...makeEvent('politics-1', 'Trump approval above 45%?'),
    category: 'Politics',
  },
  {
    ...makeEvent('politics-2', 'Congress passes the budget?'),
    category: 'Politics',
  },
];

export const messengerCall = Engine.controllerMessenger
  .call as unknown as jest.Mock;

/** Kalshi's Feed IDs, as its static Venue catalog maps them. */
export const PREDICT_NEXT_FEED_IDS = {
  nflGames: KALSHI_STATIC_VENUE_CATALOG.feeds['nfl-games'] as PredictFeedId,
  nflProps: KALSHI_STATIC_VENUE_CATALOG.feeds['nfl-props'] as PredictFeedId,
  ncaaGames: KALSHI_STATIC_VENUE_CATALOG.feeds[
    'college-football-games'
  ] as PredictFeedId,
  ncaaProps: KALSHI_STATIC_VENUE_CATALOG.feeds[
    'college-football-props'
  ] as PredictFeedId,
  politicsTrump: KALSHI_STATIC_VENUE_CATALOG.feeds[
    'politics-trump'
  ] as PredictFeedId,
  politicsCongress: KALSHI_STATIC_VENUE_CATALOG.feeds[
    'politics-congress'
  ] as PredictFeedId,
  politicsIran: KALSHI_STATIC_VENUE_CATALOG.feeds[
    'politics-iran'
  ] as PredictFeedId,
} as const;

/** The catalog's crypto Feeds, which the default messenger serves empty: no
 * default test fills them. */
const EMPTY_FEED_IDS: ReadonlySet<string> = new Set([
  KALSHI_CRYPTO_UP_DOWN_CATALOG.feeds.crypto,
  KALSHI_CRYPTO_UP_DOWN_CATALOG.feeds['crypto-up-down-live'],
]);

/** The Politics topic Feed IDs, which the default messenger serves from
 * `politics`. */
const POLITICS_FEED_IDS: ReadonlySet<string> = new Set([
  PREDICT_NEXT_FEED_IDS.politicsTrump,
  PREDICT_NEXT_FEED_IDS.politicsCongress,
  PREDICT_NEXT_FEED_IDS.politicsIran,
]);

/**
 * The Venue catalog the messenger serves: a value (valid or malformed), an
 * Error to reject with, or `'pending'` for a read that never settles.
 */
export type PredictNextCatalogFixture = unknown;

let catalogFixture: PredictNextCatalogFixture = KALSHI_STATIC_VENUE_CATALOG;

/** Serves `catalog` for every later Venue catalog read until reset by
 * {@link configurePredictNextFeeds}. */
export const configurePredictNextCatalog = (
  catalog: PredictNextCatalogFixture,
) => {
  catalogFixture = catalog;
};

/** Restores the default (valid Kalshi) Venue catalog. */
export const resetPredictNextCatalog = () => {
  catalogFixture = KALSHI_STATIC_VENUE_CATALOG;
};

/**
 * Answers `PredictMarketDataService:getVenueCatalog`, or returns undefined
 * for any other action. Custom messenger implementations call it first so
 * capability-gated UI keeps resolving.
 */
export const answerPredictNextCatalog = (
  action: string,
): Promise<unknown> | undefined => {
  if (action !== 'PredictMarketDataService:getVenueCatalog') {
    return undefined;
  }
  if (catalogFixture === 'pending') {
    return new Promise(() => undefined);
  }
  return catalogFixture instanceof Error
    ? Promise.reject(catalogFixture)
    : Promise.resolve(catalogFixture);
};

/**
 * Installs a messenger implementation that serves the configured Venue
 * catalog (see {@link configurePredictNextCatalog}) and delegates every other
 * action to `implementation`. Use it instead of
 * `messengerCall.mockImplementation` so capability-gated UI keeps resolving.
 */
export const mockPredictNextMessenger = (
  implementation: (action: string, ...params: never[]) => unknown,
) =>
  messengerCall.mockImplementation((action: string, ...params: unknown[]) => {
    if (action === 'PredictOrderService:getRecovery') {
      return [];
    }
    if (action === 'PredictOrderService:refreshRecovery') {
      return Promise.resolve();
    }
    const answer =
      answerPredictNextCatalog(action) ??
      implementation(action, ...(params as never[]));
    if (
      action === 'PredictFundingService:getDepositStatus' &&
      answer === undefined
    ) {
      return null;
    }
    if (action === 'PredictPortfolioService:getPositions') {
      return Promise.resolve(answer).then(
        (page) => page ?? { venueId: params[0], positions: [] },
      );
    }
    return answer;
  });

/** One cursor-addressable Positions page: `cursor` is the incoming page
 * cursor (absent for the first page) and `nextCursor` links to the next
 * page, mirroring `PredictPositionsPage`. */
export interface PredictNextPositionsPageFixture {
  cursor?: string;
  positions: readonly unknown[];
  nextCursor?: string;
}

// Deterministic test envelopes; the real client still performs the exchange
// and sends exactly the profile-rendered bytes, including the commit overlay.
const signRead: SignRead = async ({ method, path, query }) => ({
  name: VENUE_AUTHORIZATION_HEADER,
  value: JSON.stringify({ method, path, query }),
});

/** The profile the fixture signer renders with; the installed resolver
 * holds the same bytes. */
let fixtureProfileRaw = TEST_VENUE_PROFILE_RAW;

/** Renders one intent from the fixture as the Engine signer does. */
const renderIntent = async (
  operation: string,
  input?: Parameters<SignOperation>[1],
) => {
  const profile = validateSigningProfile(JSON.parse(fixtureProfileRaw));
  const intent = profile?.intents.find(({ id }) => id === operation);
  const payloadName = intent?.payloads[0];
  const payload = payloadName && profile?.payloads[payloadName];
  if (!payloadName || !payload || payload.kind !== 'http-rfc9421') {
    throw new Error(`Missing fixture signing template for ${operation}`);
  }
  return renderRequest(
    payloadName,
    {
      class: 'mutation',
      method: payload.method,
      path: payload.path,
      body: payload.body
        ? { json: payload.body.json, maxBytes: payload.body.maxBytes }
        : undefined,
      idempotencyKey: payload.idempotencyKey,
      invariants: payload.invariants,
    },
    {
      inputs: input?.inputs ?? {},
      values: input?.values ?? {},
      nowMs: Date.now(),
    },
  );
};

/** Renders the review sheet's figures and the profile identity they came from. */
const previewIntent = async (
  operation: string,
  input?: Parameters<SignOperation>[1],
) => {
  const request = await renderIntent(operation, input);
  const profile = validateSigningProfile(JSON.parse(fixtureProfileRaw));
  if (!request.display) {
    return undefined;
  }
  return {
    display: request.display,
    profile: { version: profile?.version ?? 1, sha256: 'test-profile' },
  };
};

/** Switches the resolver and the fixture signer to one published profile,
 * such as a later version with different signing rules. */
export const installPredictNextVenueProfile = (
  profileRaw: string = TEST_VENUE_PROFILE_RAW,
): void => {
  fixtureProfileRaw = profileRaw;
  installVenueProfileFixture({ profileRaw });
};

/** Installs the Engine rendering seam used by the adapter's review dependency. */
export const installPredictNextPreviewOperation = (): void => {
  installPredictNextVenueProfile();
  (
    Engine.context as unknown as Record<string, unknown>
  ).PredictDeviceAuthService = {
    getApprovalGeneration: () => 0,
    previewOperation: async (
      operation: string,
      input?: Parameters<SignOperation>[1],
    ) => previewIntent(operation, input),
  };
};

const signOperation: SignOperation = async (operation, input) => {
  const rendered = await renderIntent(operation, input);
  const profile = validateSigningProfile(JSON.parse(fixtureProfileRaw));
  return {
    header: { name: VENUE_AUTHORIZATION_HEADER, value: operation },
    body: rendered.body,
    idempotencyKey: rendered.idempotencyKey,
    profile: { version: profile?.version ?? 1, sha256: 'test-profile' },
  };
};

/**
 * Composes the real Order workflow service the way the Engine init does,
 * against whatever `globalThis.fetch` is installed when called: the concrete
 * trading adapter is bound to the stubbed transport and the bearer-token
 * provider resolves through the mocked Engine context.
 */
export const composePredictNextOrderService = (
  rootMessenger: Messenger<MockAnyNamespace, never, never> = new Messenger({
    namespace: MOCK_ANY_NAMESPACE,
  }),
  {
    backgroundObservationDelaysMs,
  }: Pick<PredictOrderServiceOptions, 'backgroundObservationDelaysMs'> = {},
): PredictOrderService => {
  // The adapter asks the Engine for checked review figures before approval.
  installPredictNextPreviewOperation();
  const messenger = getPredictOrderServiceMessenger(
    rootMessenger as unknown as Parameters<
      typeof getPredictOrderServiceMessenger
    >[0],
  );
  const adapter = new KalshiRemoteAdapter(
    new PredictApiReadClient({
      baseUrl: 'https://predict.example',
      clientVersion: '1.0.0',
      clientPlatform: 'ios',
      getAnalyticsEnabled: () => false,
      getBearerToken: () =>
        Engine.context.AuthenticationController.getBearerToken(),
      signRead,
      signOperation,
      invalidateSigningSession: () => undefined,
    }),
    {
      getApprovalGeneration: () => 0,
      previewOperation: previewIntent,
    },
  );
  return new PredictOrderService({
    messenger,
    trading: adapter.trading,
    venueId: adapter.venueId,
    backgroundObservationDelaysMs,
  });
};

/**
 * Composes the real Order workflow and Portfolio read services the way the
 * Engine init does — both on one root messenger, with the concrete adapters
 * bound to whatever `globalThis.fetch` is installed when called. Compose
 * per-test after stubbing fetch. A UI query client observes these services
 * by delegating its messenger adapter to the returned root.
 */
export const composePredictNextPortfolioTrading = () => {
  installPredictNextPreviewOperation();
  const rootMessenger = new Messenger<MockAnyNamespace, never, never>({
    namespace: MOCK_ANY_NAMESPACE,
  });
  const adapter = new KalshiRemoteAdapter(
    new PredictApiReadClient({
      baseUrl: 'https://predict.example',
      clientVersion: '1.0.0',
      clientPlatform: 'ios',
      getAnalyticsEnabled: () => false,
      getBearerToken: () =>
        Engine.context.AuthenticationController.getBearerToken(),
      signRead,
      signOperation,
      invalidateSigningSession: () => undefined,
    }),
    {
      getApprovalGeneration: () => 0,
      previewOperation: previewIntent,
    },
  );
  const portfolioService = new PredictPortfolioService({
    messenger: getPredictPortfolioServiceMessenger(
      rootMessenger as unknown as Parameters<
        typeof getPredictPortfolioServiceMessenger
      >[0],
    ),
    portfolio: adapter.portfolio,
    venueId: adapter.venueId,
  });
  const orderService = new PredictOrderService({
    messenger: getPredictOrderServiceMessenger(
      rootMessenger as unknown as Parameters<
        typeof getPredictOrderServiceMessenger
      >[0],
    ),
    trading: adapter.trading,
    venueId: adapter.venueId,
  });
  return {
    rootMessenger,
    orderService,
    portfolioService,
    destroy: () => {
      orderService.destroy();
      portfolioService.destroy();
    },
  };
};

/**
 * Composes the real Withdraw workflow service the way the Engine init does,
 * against whatever `globalThis.fetch` is installed when called. Withdrawals
 * never sign, so the adapter is bearer-only here.
 */
export const composePredictNextFundingService = (
  rootMessenger: Messenger<MockAnyNamespace, never, never> = new Messenger({
    namespace: MOCK_ANY_NAMESPACE,
  }),
): PredictFundingService => {
  const adapter = new KalshiRemoteAdapter(
    new PredictApiReadClient({
      baseUrl: 'https://predict.example',
      clientVersion: '1.0.0',
      clientPlatform: 'ios',
      getAnalyticsEnabled: () => false,
      getBearerToken: () =>
        Engine.context.AuthenticationController.getBearerToken(),
    }),
  );
  return new PredictFundingService({
    messenger: getPredictFundingServiceMessenger(
      rootMessenger as unknown as Parameters<
        typeof getPredictFundingServiceMessenger
      >[0],
    ),
    funding: adapter.funding,
    venueId: adapter.venueId,
  });
};

/**
 * Routes the renderer's UI query client to real Predict services: its
 * messenger adapter calls the Engine controller messenger, so point the
 * portfolio actions and cache events at the composition root the composed
 * services share. Every other action keeps the fixture answers.
 *
 * @param rootMessenger - The composition root the real services run on.
 * @returns A restore function for the caller's cleanup.
 */
export const routePredictPortfolioServicesTo = (
  rootMessenger: ReturnType<
    typeof composePredictNextPortfolioTrading
  >['rootMessenger'],
) => {
  const controllerMessenger = Engine.controllerMessenger as unknown as {
    call: (action: string, ...params: unknown[]) => Promise<unknown>;
    subscribe: (event: string, callback: (...args: unknown[]) => void) => void;
    unsubscribe: (
      event: string,
      callback: (...args: unknown[]) => void,
    ) => void;
  };
  const originalCall = controllerMessenger.call;
  const originalSubscribe = controllerMessenger.subscribe;
  const originalUnsubscribe = controllerMessenger.unsubscribe;
  // Direct property swap, not jest.spyOn: the mocked controllerMessenger's
  // methods are already Jest mocks, and a spy here can re-enter itself when
  // the fixture delegate is the same mock.
  controllerMessenger.call = (action: string, ...params: unknown[]) => {
    if (action.startsWith('PredictPortfolioService:')) {
      // The composition root is a MockAnyNamespace messenger: it accepts any
      // action the real services registered.
      return (
        rootMessenger.call as unknown as (
          action: string,
          ...params: unknown[]
        ) => Promise<unknown>
      )(action, ...params);
    }
    return originalCall(action, ...params);
  };
  controllerMessenger.subscribe = (event, callback) => {
    if (event.startsWith('PredictPortfolioService:')) {
      (
        rootMessenger.subscribe as unknown as (
          event: string,
          callback: (...args: unknown[]) => void,
        ) => void
      )(event, callback);
    }
  };
  controllerMessenger.unsubscribe = (event, callback) => {
    if (event.startsWith('PredictPortfolioService:')) {
      (
        rootMessenger.unsubscribe as unknown as (
          event: string,
          callback: (...args: unknown[]) => void,
        ) => void
      )(event, callback);
    }
  };
  return () => {
    controllerMessenger.call = originalCall;
    controllerMessenger.subscribe = originalSubscribe;
    controllerMessenger.unsubscribe = originalUnsubscribe;
  };
};

export const BOTH_VENUES_PREDICT_CONFIG: PredictConfig = {
  enabled: true,
  venues: { polymarket: { enabled: true }, kalshi: { enabled: true } },
  venueSelection: { enabled: true },
};

export const predictVenueState = (
  venue: PredictConfiguredVenue,
): PredictVenueControllerState => ({
  venueSelectionPreference: venue,
  lastActiveVenue: venue,
  sessionDefault: null,
});

/**
 * Routes `Engine.controllerMessenger` event subscriptions to `rootMessenger`
 * so view-level toast bridges observe events published by test services.
 *
 * @param rootMessenger - The messenger tests publish controller events on.
 * @returns A restore function for `afterEach` cleanup.
 */
export const routeControllerMessengerEventsTo = (
  rootMessenger: Messenger<MockAnyNamespace, never, never>,
): (() => void) => {
  const controllerMessenger = Engine.controllerMessenger as unknown as {
    subscribe: (event: string, callback: (...args: unknown[]) => void) => void;
    unsubscribe: (
      event: string,
      callback: (...args: unknown[]) => void,
    ) => void;
  };
  const originalSubscribe = controllerMessenger.subscribe;
  const originalUnsubscribe = controllerMessenger.unsubscribe;
  // Direct property swap, not jest.spyOn: the mocked controllerMessenger's
  // methods are already Jest mocks, and restoring puts the original mock back.
  controllerMessenger.subscribe = (event, callback) => {
    (
      rootMessenger as unknown as {
        subscribe: (e: string, h: (...args: unknown[]) => void) => void;
      }
    ).subscribe(event, callback);
  };
  controllerMessenger.unsubscribe = (event, callback) => {
    (
      rootMessenger as unknown as {
        unsubscribe: (e: string, h: (...args: unknown[]) => void) => void;
      }
    ).unsubscribe(event, callback);
  };
  return () => {
    controllerMessenger.subscribe = originalSubscribe;
    controllerMessenger.unsubscribe = originalUnsubscribe;
  };
};

const lakersContext = {
  eventId: 'KXNBAGAME-26MAY12-LALBOS' as PredictEntityId,
  eventTitle: 'Lakers vs Celtics',
  marketQuestion: 'Will the Lakers win?',
  outcomeLabel: 'Lakers',
};

/** A valued open Position, valid against the C1 Positions contract. */
export const makePredictNextPosition = (
  overrides: Record<string, unknown> = {},
): PredictPosition =>
  ({
    venueId: 'kalshi' as PredictVenueId,
    marketId: 'KXNBAGAME-26MAY12-LALBOS-LAL' as PredictEntityId,
    side: 'yes' as const,
    status: 'open' as const,
    shares: '75.00' as PredictAmount,
    averagePrice: '0.55' as PredictDecimal,
    costBasis: '41.25' as PredictAmount,
    currentValue: '45.00' as PredictAmount,
    unrealizedPnl: '3.75' as PredictSignedAmount,
    unrealizedPnlPercent: '9.09' as PredictSignedPercent,
    context: lakersContext,
    ...overrides,
  }) as PredictPosition;

/** A sell Trade, valid against the C1 Activity contract. */
export const makePredictNextTrade = (
  overrides: Record<string, unknown> = {},
) => ({
  type: 'trade' as const,
  id: '0199f6a0-8c1e-7b3a-9d2e-4f1a2b3c4d5e',
  venueId: 'kalshi',
  marketId: 'KXNBAGAME-26MAY12-LALBOS-LAL' as PredictEntityId,
  side: 'yes' as const,
  action: 'sell' as const,
  shares: '10',
  price: '0.61' as PredictDecimal,
  amount: '5.93',
  fee: '0.17',
  realizedPnl: '0.27' as PredictSignedAmount,
  timestamp: '2026-09-01T12:00:00.000Z' as PredictTimestamp,
  context: lakersContext,
  ...overrides,
});

/** A winning Settlement of the net held side, valid against C1. */
export const makePredictNextSettlement = (
  overrides: Record<string, unknown> = {},
) => ({
  type: 'settlement' as const,
  id: 'settlement-KXNBAGAME-20MAY01-LALBOS-LAL-yes',
  venueId: 'kalshi',
  marketId: 'KXNBAGAME-20MAY01-LALBOS-LAL' as PredictEntityId,
  side: 'yes' as const,
  shares: '10.00',
  result: 'yes' as const,
  proceeds: '10.00',
  realizedPnl: '4.80' as PredictSignedAmount,
  timestamp: '2026-05-21T00:00:00.000Z' as PredictTimestamp,
  context: {
    ...lakersContext,
    eventId: 'KXNBAGAME-20MAY01-LALBOS' as PredictEntityId,
  },
  ...overrides,
});

/** A complete Portfolio Summary whose total is the exact sum of its parts,
 * valid against C1. Override the parts and the total together. */
export const makePredictNextSummary = (
  overrides: Record<string, unknown> = {},
) => ({
  venueId: 'kalshi',
  currency: 'USD' as const,
  availableBalance: '123.13',
  positionsValue: '45.00',
  claimableValue: '0',
  totalValue: '168.13',
  unrealizedPnl: '3.75',
  unrealizedPnlPercent: '9.09',
  asOf: '2026-10-23T12:00:05.120Z' as PredictTimestamp,
  complete: true,
  ...overrides,
});

/** A canonical sell (Cash Out) Order Preview wire payload for fetch stubs. */
export const makePredictNextSellPreview = (
  overrides: Record<string, unknown> = {},
) => ({
  previewId: 'b3c2a1d0-1111-4222-8333-444455556666',
  venueId: 'kalshi',
  marketId: 'KXTEST-26-A',
  side: 'yes',
  action: 'sell',
  requestedContracts: 75,
  estimatedContracts: 70,
  averagePrice: '0.4800',
  limitPrice: '0.4000',
  fee: '0.34',
  feeBreakdown: [
    { source: 'venue', amount: '0.17' },
    { source: 'metamask', amount: '0.17' },
  ],
  estimatedProceeds: '33.60',
  estimatedNetProceeds: '33.26',
  expiresAt: new Date(Date.now() + 30_000).toISOString(),
  ...overrides,
});

/** A canonical sell Order Receipt wire payload for fetch stubs. */
export const makePredictNextSellReceipt = (
  overrides: Record<string, unknown> = {},
) => ({
  operationId: 'd4e5f6a7-1111-4222-8333-444455556666',
  previewId: 'b3c2a1d0-1111-4222-8333-444455556666',
  venueId: 'kalshi',
  marketId: 'KXTEST-26-A',
  side: 'yes',
  action: 'sell',
  status: 'filled',
  quotedContracts: 70,
  venueOrderId: 'venue-order-1',
  filledContracts: '70.00',
  averageFillPrice: '0.4800',
  fee: '0.34',
  actualProceeds: '33.60',
  netProceeds: '33.26',
  ...overrides,
});

const publishPredictNextLiveUpdate = (eventName: string, update: unknown) => {
  const listeners = (
    Engine.controllerMessenger.subscribe as unknown as jest.Mock
  ).mock.calls.filter(([name]) => name === eventName);

  listeners.forEach(([, listener]) => listener(update));
};

/** Delivers a live Game update to every listener the screen registered. */
export const publishPredictNextGameLiveUpdate = (update: PredictGameLive) =>
  publishPredictNextLiveUpdate(
    'PredictLiveDataService:gameLiveUpdated',
    update,
  );

/** Delivers a live market quote to every listener the screen registered. */
export const publishPredictNextQuoteUpdate = (update: PredictQuote) =>
  publishPredictNextLiveUpdate('PredictLiveDataService:quoteUpdated', update);

/** Delivers an Up/Down index snapshot (the first frame of a watch) to every
 * listener the screen registered. */
export const publishPredictNextIndexSnapshot = (snapshot: unknown) =>
  publishPredictNextLiveUpdate(
    'PredictLiveDataService:indexSnapshotUpdated',
    snapshot,
  );

/** Delivers a live Up/Down index tick to every listener the screen registered. */
export const publishPredictNextIndexTick = (tick: unknown) =>
  publishPredictNextLiveUpdate('PredictLiveDataService:indexUpdated', tick);

/** Delivers a deposit status change to every surface that subscribed. */
export const publishPredictNextDepositStatus = (deposit: unknown) =>
  publishPredictNextLiveUpdate('PredictFundingService:depositStatusChanged', {
    venueId: 'kalshi',
    deposit,
  });

export const configurePredictNextFeeds = ({
  nfl = nflEvents,
  ncaa = ncaaEvents,
  politics = politicsEvents,
  details,
  positions,
  positionPages,
  activity,
  settlementsCompleteFrom,
  summary = makePredictNextSummary(),
  depositStatus = null,
}: {
  nfl?: readonly PredictEvent[] | Error;
  ncaa?: readonly PredictEvent[] | Error;
  /** Served for every Politics topic Feed (Trump, Congress, Iran). */
  politics?: readonly PredictEvent[] | Error;
  details?: readonly PredictEvent[] | Error;
  positions?: readonly unknown[] | Error;
  /** Cursor-addressable Positions pages, for tests that exercise
   * pagination; `positions` is ignored when this is set. */
  positionPages?: readonly PredictNextPositionsPageFixture[];
  activity?: readonly unknown[] | Error;
  /** The Activity pages' settlement archive horizon. */
  settlementsCompleteFrom?: string;
  summary?: unknown;
  depositStatus?: unknown;
} = {}) => {
  installVenueProfileFixture();
  const defaultDetails = [
    ...(nfl instanceof Error ? [] : nfl),
    ...(ncaa instanceof Error ? [] : ncaa),
    ...(politics instanceof Error ? [] : politics),
  ];

  resetPredictNextCatalog();
  let currentDepositStatus = depositStatus;
  messengerCall.mockImplementation(
    (action: string, _venueId: string, resourceId: string, cursor?: string) => {
      if (action === 'PredictOrderService:getRecovery') {
        return [];
      }
      if (action === 'PredictOrderService:refreshRecovery') {
        return Promise.resolve();
      }
      if (action === 'PredictFundingService:getDepositStatus') {
        return currentDepositStatus;
      }
      if (action === 'PredictFundingService:acknowledgeDepositNotice') {
        if (
          currentDepositStatus &&
          typeof currentDepositStatus === 'object' &&
          'operationId' in currentDepositStatus &&
          (currentDepositStatus as { operationId: string }).operationId ===
            resourceId
        ) {
          currentDepositStatus = null;
        }
        return undefined;
      }
      const catalogResponse = answerPredictNextCatalog(action);
      if (catalogResponse) {
        return catalogResponse;
      }

      if (action === 'PredictPortfolioService:getBalance') {
        return Promise.resolve({
          venueId: 'kalshi',
          currency: 'USD',
          available: '123.125',
        });
      }

      if (action === 'PredictPortfolioService:getPositions') {
        if (positionPages) {
          const page = positionPages.find(
            (candidate) => candidate.cursor === cursor,
          );
          if (!page) {
            return Promise.reject(new Error('Unknown Positions page'));
          }
          return Promise.resolve({
            venueId: 'kalshi',
            positions: page.positions,
            ...(page.nextCursor ? { nextCursor: page.nextCursor } : {}),
          });
        }
        return positions instanceof Error
          ? Promise.reject(positions)
          : Promise.resolve({
              venueId: 'kalshi',
              positions: positions ?? [],
            });
      }

      if (action === 'PredictPortfolioService:getActivity') {
        return activity instanceof Error
          ? Promise.reject(activity)
          : Promise.resolve({
              venueId: 'kalshi',
              activity: activity ?? [],
              nextCursor: undefined,
              ...(settlementsCompleteFrom ? { settlementsCompleteFrom } : {}),
            });
      }

      if (action === 'PredictPortfolioService:getPortfolioSummary') {
        return summary instanceof Error
          ? Promise.reject(summary)
          : Promise.resolve(summary);
      }

      if (action === 'PredictMarketDataService:getEvent') {
        const result = details ?? defaultDetails;
        if (result instanceof Error) {
          return Promise.reject(result);
        }

        const event = result.find(({ id }) => id === resourceId);
        return event
          ? Promise.resolve(event)
          : Promise.reject(new Error('Event not found'));
      }

      if (action !== 'PredictMarketDataService:getFeed') {
        return Promise.resolve(undefined);
      }

      const feedId = resourceId as PredictFeedId;
      const isPolitics = POLITICS_FEED_IDS.has(feedId);
      let result = ncaa;
      if (isPolitics) {
        result = politics;
      } else if (feedId === PREDICT_NEXT_FEED_IDS.nflGames) {
        result = nfl;
      } else if (EMPTY_FEED_IDS.has(feedId)) {
        result = [];
      }
      if (result instanceof Error) {
        return Promise.reject(result);
      }

      return Promise.resolve({
        venueId: 'kalshi',
        id: feedId,
        title: isPolitics
          ? 'Politics'
          : feedId === PREDICT_NEXT_FEED_IDS.nflGames
            ? 'NFL Games'
            : 'NCAAF Games',
        events: result,
      });
    },
  );
};

export const configurePredictNextEvent = (event: PredictEvent | Error) =>
  configurePredictNextFeeds({
    nfl: [],
    ncaa: [],
    details: event instanceof Error ? event : [event],
  });

export const expectPredictNextGameCard = (
  section: Parameters<typeof within>[0],
  eventId: string,
  {
    away,
    home,
    awayScore,
    homeScore,
    awayQuote,
    homeQuote,
    competition,
    volume,
  }: {
    away: string;
    home: string;
    awayScore: string;
    homeScore: string;
    /**
     * The quote's text, "ABBR · price". A featured card renders it across two
     * Texts, so this matches the quote's text content, not a single Text.
     */
    awayQuote: string | RegExp;
    homeQuote: string | RegExp;
    competition?: string;
    volume?: string;
  },
) => {
  const card = within(section).getByTestId(
    PredictHomeTestIds.event('kalshi', eventId),
  );
  const scoped = within(card);

  // A featured card shows the Team abbreviation only, so the Team name is read
  // from the quote's accessibility label ("Team name, price, buy").
  expect(
    scoped.getByLabelText(new RegExp(`^${escapeRegExp(away)}, `)),
  ).toBeOnTheScreen();
  expect(
    scoped.getByLabelText(new RegExp(`^${escapeRegExp(home)}, `)),
  ).toBeOnTheScreen();
  expect(scoped.getByText(awayScore)).toBeOnTheScreen();
  expect(scoped.getByText(homeScore)).toBeOnTheScreen();
  expect(
    scoped.getByTestId(`predict-next-game-quote-${eventId}-away`),
  ).toHaveTextContent(awayQuote);
  expect(
    scoped.getByTestId(`predict-next-game-quote-${eventId}-home`),
  ).toHaveTextContent(homeQuote);
  if (competition) {
    expect(
      scoped.getByTestId(`predict-next-game-status-${eventId}`),
    ).toHaveTextContent(new RegExp(escapeRegExp(competition)));
  }
  if (volume) {
    expect(scoped.getByText(volume)).toBeOnTheScreen();
  }
};

/** Team logos are hidden from screen readers. */
const INCLUDE_HIDDEN = { includeHiddenElements: true };

/**
 * Checks a small game card: the Competition and start, then each Team's logo
 * fallback, abbreviation and price.
 */
export const expectPredictNextSmallGameCard = (
  section: Parameters<typeof within>[0],
  eventId: string,
  {
    competition,
    start,
    away,
    home,
  }: {
    competition: string;
    start: string;
    away: { abbr: string; quote: string };
    home: { abbr: string; quote: string };
  },
): void => {
  const card = within(
    within(section).getByTestId(PredictHomeTestIds.event('kalshi', eventId)),
  );
  expect(
    card.getByTestId(`predict-next-game-header-${eventId}-competition`),
  ).toHaveTextContent(competition);
  expect(
    card.getByTestId(`predict-next-game-header-${eventId}-start`),
  ).toHaveTextContent(start);

  (['away', 'home'] as const).forEach((side) => {
    const { abbr, quote } = side === 'away' ? away : home;
    const team = within(
      card.getByTestId(`predict-next-game-team-${eventId}-${side}`),
    );
    expect(
      team.getByTestId(
        `predict-next-game-logo-fallback-${eventId}-${side}`,
        INCLUDE_HIDDEN,
      ),
    ).toHaveTextContent(abbr);
    expect(
      team.getByTestId(`predict-next-game-team-label-${eventId}-${side}`),
    ).toHaveTextContent(abbr);
    expect(
      team.getByTestId(PredictHomeTestIds.gameQuote(eventId, side)),
    ).toHaveTextContent(quote);
  });
};

/** The Feed Screen's tab labels, in order. */
export const feedScreenTabLabels = (
  container: Parameters<typeof within>[0],
): string[] =>
  within(within(container).getByTestId(PredictFeedScreenTestIds.TABS))
    .getAllByRole('button')
    .map((tab) => tab.props.accessibilityLabel);

/**
 * Resolves once every requested Predict Feed query in `queryClient` has
 * settled (`status !== 'pending'` and `fetchStatus === 'idle'`) and React Query
 * has notified its mounted observers. Await inside `act` to commit the
 * rendered cards without racing a `findBy*` wall-clock timeout on a cold shard.
 */
export const waitForPredictFeedQueries = async (
  queryClient: QueryClient,
  feedIds: readonly PredictFeedId[],
): Promise<void> => {
  const queryCache = queryClient.getQueryCache();
  const hasSettled = (): boolean => {
    const queries = queryCache.findAll({
      queryKey: ['PredictMarketDataService:getFeed'],
    });
    return feedIds.every((feedId) =>
      queries.some(
        ({ queryKey, state }) =>
          queryKey[2] === feedId &&
          state.status !== 'pending' &&
          state.fetchStatus === 'idle',
      ),
    );
  };

  await new Promise<void>((resolve) => {
    // `Query#dispatch` queues observer notifications before it notifies cache
    // listeners, so scheduling on `notifyManager` runs after mounted observers
    // receive the feed data.
    const resolveAfterObservers = (): void => notifyManager.schedule(resolve);

    if (hasSettled()) {
      resolveAfterObservers();
      return;
    }

    const unsubscribe = queryCache.subscribe(() => {
      if (hasSettled()) {
        unsubscribe();
        resolveAfterObservers();
      }
    });
  });
};
