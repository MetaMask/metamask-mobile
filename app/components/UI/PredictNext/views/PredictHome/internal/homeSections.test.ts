import {
  makePredictNextEvent,
  makePredictNextGameEvent,
} from '../../../../../../../tests/component-view/fixtures/predictNext';
import { strings } from '../../../../../../../locales/i18n';
import type { PredictVenueCapabilities } from '../../../capabilities';
import cryptoUpDownLiveFeed from '../../../contracts/v1/fixtures/crypto-up-down-live-feed.json';
import { parsePredictFeed } from '../../../contracts/v1/marketData';
import { LIVE_WINDOW_FEED_PARAMS } from '../../../events/window';
import type {
  PredictEntityId,
  PredictEvent,
  PredictFeedId,
  PredictGameStatus,
  PredictHomeSection,
  PredictTimestamp,
  PredictVenueId,
} from '../../../types';
import {
  assignHomeReadSlots,
  filterHomeSectionsForUpDown,
  getHomeSectionTitle,
  getTrendingWindowEvents,
  isHomeReadConstrained,
  planHomeFeedReads,
  selectHomeSections,
  splitLiveHomeSections,
  type HomeFeedReadEvents,
} from './homeSections';

jest.mock('../../../../../../../locales/i18n', () => {
  const actual = jest.requireActual('../../../../../../../locales/i18n');
  return { ...actual, strings: jest.fn(actual.strings) };
});

const game = (id: string, status: PredictGameStatus = 'scheduled') =>
  makePredictNextGameEvent(id, `${id} away`, `${id} home`, 'NFL', { status });
const games = (prefix: string, count: number) =>
  Array.from({ length: count }, (_, index) => game(`${prefix}-${index + 1}`));
const ids = (events: readonly PredictEvent[]) => events.map(({ id }) => id);

/** Kalshi's Home, as its catalog serves it. */
const KALSHI_HOME: PredictHomeSection[] = [
  {
    kind: 'trending',
    sources: ['nfl-games', 'college-football-games'],
    screen: 'sports',
  },
  {
    kind: 'games-row',
    id: 'sports',
    title: 'Sports',
    feed: 'nfl-games',
    screen: 'sports-football-nfl',
  },
  { kind: 'categories' },
  {
    kind: 'feed-preview',
    id: 'politics',
    title: 'Politics',
    feed: 'politics-trump',
    screen: 'politics',
  },
];

const read = (
  feedKey: string,
  events: PredictEvent[] = [],
  state: Partial<HomeFeedReadEvents> = {},
): HomeFeedReadEvents => ({
  feedKey,
  events,
  isLoading: false,
  isError: false,
  ...state,
});
const homeReads = ({
  nfl = [],
  ncaa = [],
  politics = [],
}: {
  nfl?: PredictEvent[];
  ncaa?: PredictEvent[];
  politics?: PredictEvent[];
}) => [
  read('nfl-games', nfl),
  read('college-football-games', ncaa),
  read('politics-trump', politics),
];
const politics = [
  makePredictNextEvent('politics-1', 'Trump approval above 45%?'),
  makePredictNextEvent('politics-2', 'Congress passes the budget?'),
];

/** Kalshi's Home chosen from `reads`, as the old row helper returned it. */
const selectRows = (
  reads: HomeFeedReadEvents[],
  sections: PredictHomeSection[] = KALSHI_HOME,
  isConstrained = false,
) => {
  const home = selectHomeSections(sections, reads, isConstrained);
  const eventsOf = (kind: string) =>
    home.sections.flatMap((section) =>
      section.kind === kind && 'events' in section ? [section.events] : [],
    );
  return {
    home,
    trending: eventsOf('trending')[0] ?? [],
    sports: eventsOf('games-row')[0] ?? [],
    sections: eventsOf('feed-preview').map((events) => ({ events })),
  };
};

describe('selectHomeSections', () => {
  describe('Trending', () => {
    it('takes up to two Games per read, then fills to five in read order', () => {
      const rows = selectRows(
        homeReads({ nfl: games('nfl', 6), ncaa: games('ncaa', 4), politics }),
      );

      expect(ids(rows.trending)).toEqual([
        'nfl-1',
        'nfl-2',
        'nfl-3',
        'ncaa-1',
        'ncaa-2',
      ]);
    });

    it("fills to the section's limit, keeping two per read first", () => {
      const sections: PredictHomeSection[] = [
        {
          kind: 'trending',
          sources: ['nfl-games', 'college-football-games'],
          limit: 3,
        },
        KALSHI_HOME[1],
      ];

      const rows = selectRows(
        homeReads({ nfl: games('nfl', 6), ncaa: games('ncaa', 4) }),
        sections,
      );

      expect(ids(rows.trending)).toEqual(['nfl-1', 'nfl-2', 'ncaa-1']);
    });

    it('shows one source in its read order up to the limit', () => {
      const sections: PredictHomeSection[] = [
        {
          kind: 'trending',
          sources: ['nfl-games'],
          title: 'Live now',
          limit: 4,
        },
      ];
      const nfl = [
        game('nfl-1', 'in_progress'),
        game('nfl-2', 'in_progress'),
        game('nfl-3', 'in_progress'),
        game('nfl-4', 'in_progress'),
        game('nfl-5', 'in_progress'),
      ];

      const rows = selectRows(homeReads({ nfl }), sections);

      expect(rows.home.sections).toEqual([
        expect.objectContaining({ kind: 'trending', title: 'Live now' }),
      ]);
      expect(ids(rows.trending)).toEqual(['nfl-1', 'nfl-2', 'nfl-3', 'nfl-4']);
    });

    it('shows live Games first, then read order', () => {
      const nfl = [game('nfl-1'), game('nfl-2'), game('nfl-3', 'in_progress')];
      const ncaa = [game('ncaa-1'), game('ncaa-2', 'in_progress')];

      const rows = selectRows(homeReads({ nfl, ncaa }));

      expect(ids(rows.trending)).toEqual([
        'nfl-3',
        'ncaa-2',
        'nfl-1',
        'nfl-2',
        'ncaa-1',
      ]);
    });

    it('picks a live Game over earlier scheduled Games of its read', () => {
      const nfl = [...games('nfl', 5), game('nfl-live', 'in_progress')];

      const rows = selectRows(homeReads({ nfl, ncaa: games('ncaa', 4) }));

      expect(ids(rows.trending)).toEqual([
        'nfl-live',
        'nfl-1',
        'nfl-2',
        'ncaa-1',
        'ncaa-2',
      ]);
      expect(ids(rows.sports)).toEqual(['nfl-3', 'nfl-4', 'nfl-5']);
    });

    it('lets one read fill the carousel when the others have no Games', () => {
      const rows = selectRows(homeReads({ nfl: games('nfl', 6), politics }));

      expect(ids(rows.trending)).toEqual([
        'nfl-1',
        'nfl-2',
        'nfl-3',
        'nfl-4',
        'nfl-5',
      ]);
    });

    it('skips Events without a Game', () => {
      const rows = selectRows(
        homeReads({
          nfl: [makePredictNextEvent('nfl-futures', 'Who wins the AFC?')],
          ncaa: [game('ncaa-1')],
          politics,
        }),
      );

      expect(ids(rows.trending)).toEqual(['ncaa-1']);
    });

    it('lists a Game two reads share once', () => {
      const shared = game('shared');

      const rows = selectRows(
        homeReads({
          nfl: [game('nfl-1'), shared],
          ncaa: [shared, game('ncaa-1')],
        }),
      );

      expect(ids(rows.trending)).toEqual(['nfl-1', 'shared', 'ncaa-1']);
    });
  });

  describe('Sports', () => {
    it('shows the NFL Games Trending does not, in read order', () => {
      const rows = selectRows(
        homeReads({ nfl: games('nfl', 6), ncaa: games('ncaa', 4), politics }),
      );

      expect(ids(rows.sports)).toEqual(['nfl-4', 'nfl-5', 'nfl-6']);
    });

    it('shows at most six Games', () => {
      const rows = selectRows(
        homeReads({ nfl: games('nfl', 12), ncaa: games('ncaa', 4) }),
      );

      expect(ids(rows.sports)).toEqual([
        'nfl-4',
        'nfl-5',
        'nfl-6',
        'nfl-7',
        'nfl-8',
        'nfl-9',
      ]);
    });

    it('skips NFL Events without a Game', () => {
      const rows = selectRows(
        homeReads({
          nfl: [
            ...games('nfl', 5),
            makePredictNextEvent('nfl-futures', 'Who wins the AFC?'),
            game('nfl-6'),
          ],
        }),
      );

      expect(ids(rows.sports)).toEqual(['nfl-6']);
    });

    it('is empty when Trending shows every NFL Game', () => {
      const rows = selectRows(
        homeReads({ nfl: games('nfl', 2), ncaa: games('ncaa', 2) }),
      );

      expect(rows.sports).toEqual([]);
    });
  });

  describe('sections', () => {
    it('gives a preview its own read and its Events', () => {
      const reads = homeReads({ nfl: games('nfl', 6), politics });

      const { home } = selectRows(reads);

      expect(home.sections[3]).toEqual({
        ...KALSHI_HOME[3],
        key: 'feed-preview-politics',
        limit: 2,
        events: politics,
        read: reads[2],
      });
    });

    it('drops an Event a row above already shows', () => {
      const shared = game('shared');

      const rows = selectRows(
        homeReads({ nfl: [shared], politics: [shared, ...politics] }),
      );

      expect(ids(rows.trending)).toEqual(['shared']);
      expect(ids(rows.sections[0].events)).toEqual([
        'politics-1',
        'politics-2',
      ]);
    });

    it('keeps a section Game in its section and out of Trending', () => {
      const politicsGame = game('politics-game');

      const rows = selectRows(
        homeReads({ politics: [politicsGame, ...politics] }),
      );

      expect(rows.trending).toEqual([]);
      expect(ids(rows.sections[0].events)).toEqual([
        'politics-game',
        'politics-1',
      ]);
    });
  });

  describe('V1 Trending preview', () => {
    /** PRED-1609's Home: Live now, the Categories, and Trending. */
    const V1_HOME: PredictHomeSection[] = [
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
    ];
    const markets = (count: number) =>
      Array.from({ length: count }, (_, index) =>
        makePredictNextEvent(`market-${index + 1}`, `Market ${index + 1}?`),
      );
    const liveGames = [
      game('live-1', 'in_progress'),
      game('live-2', 'in_progress'),
    ];
    const preview = (rows: ReturnType<typeof selectRows>) =>
      rows.home.sections.find(({ kind }) => kind === 'feed-preview');

    it("shows the preview's limit of Events", () => {
      const rows = selectRows([read('trending', markets(10))], V1_HOME);

      expect(ids(rows.sections[0].events)).toEqual(ids(markets(5)));
      expect(preview(rows)).toMatchObject({ limit: 5 });
    });

    it('shows two Events when the section serves no limit', () => {
      const { limit: _limit, ...unlimited } = V1_HOME[2] as Extract<
        PredictHomeSection,
        { kind: 'feed-preview' }
      >;

      const rows = selectRows([read('trending', markets(10))], [unlimited]);

      expect(ids(rows.sections[0].events)).toEqual(['market-1', 'market-2']);
    });

    it('shows three of five on a constrained device', () => {
      const rows = selectRows([read('trending', markets(10))], V1_HOME, true);

      expect(ids(rows.sections[0].events)).toEqual(ids(markets(3)));
      expect(preview(rows)).toMatchObject({ limit: 3 });
    });

    it('fills its limit from the rest of its read when Live now shows its first Events', () => {
      const rows = selectRows(
        [
          read('live-games', liveGames),
          read('trending', [...liveGames, ...markets(5)]),
        ],
        V1_HOME,
      );

      expect(ids(rows.trending)).toEqual(['live-1', 'live-2']);
      expect(ids(rows.sections[0].events)).toEqual(ids(markets(5)));
    });
  });

  it('never lists an Event twice across the rows', () => {
    const nfl = games('nfl', 6);
    const rows = selectRows(
      homeReads({ nfl, ncaa: [nfl[0], ...games('ncaa', 3)], politics }),
    );

    const shown = ids([
      ...rows.trending,
      ...rows.sports,
      ...rows.sections.flatMap(({ events }) => events),
    ]);
    expect(new Set(shown).size).toBe(shown.length);
  });

  describe('catalog layout', () => {
    it('returns the sections in catalog order, keyed by kind and ID', () => {
      const { home } = selectRows(homeReads({ nfl: games('nfl', 6) }));

      expect(home.sections.map(({ key }) => key)).toEqual([
        'trending',
        'games-row-sports',
        'categories',
        'feed-preview-politics',
      ]);
    });

    it('follows a reordered catalog, and a row above Trending takes its Games first', () => {
      const [trending, sports, categories, preview] = KALSHI_HOME;

      const rows = selectRows(
        homeReads({ nfl: games('nfl', 6), ncaa: games('ncaa', 4) }),
        [preview, sports, categories, trending],
      );

      expect(rows.home.sections.map(({ kind }) => kind)).toEqual([
        'feed-preview',
        'games-row',
        'categories',
        'trending',
      ]);
      expect(ids(rows.sports)).toEqual(ids(games('nfl', 6)));
      expect(ids(rows.trending)).toEqual([
        'ncaa-1',
        'ncaa-2',
        'ncaa-3',
        'ncaa-4',
      ]);
    });

    it('fills a games row from its own Feed, whatever Trending reads', () => {
      const nba = games('nba', 3);
      const sections: PredictHomeSection[] = [
        KALSHI_HOME[0],
        {
          kind: 'games-row',
          id: 'basketball',
          title: 'NBA',
          feed: 'nba-games',
        },
      ];

      const rows = selectRows(
        [...homeReads({ nfl: games('nfl', 6) }), read('nba-games', nba)],
        sections,
      );

      expect(ids(rows.sports)).toEqual(['nba-1', 'nba-2', 'nba-3']);
    });

    it('shows several games rows, each on its own Feed', () => {
      const sections: PredictHomeSection[] = [
        { kind: 'games-row', id: 'nfl', title: 'NFL', feed: 'nfl-games' },
        {
          kind: 'games-row',
          id: 'ncaa',
          title: 'NCAAF',
          feed: 'college-football-games',
        },
      ];

      const { home } = selectRows(
        homeReads({ nfl: games('nfl', 2), ncaa: games('ncaa', 2) }),
        sections,
      );

      expect(
        home.sections.map((section) =>
          'events' in section ? ids(section.events) : [],
        ),
      ).toEqual([
        ['nfl-1', 'nfl-2'],
        ['ncaa-1', 'ncaa-2'],
      ]);
    });

    it('returns no sections for an empty layout', () => {
      expect(selectHomeSections([], homeReads({}), false).sections).toEqual([]);
    });
  });

  describe('loading', () => {
    it('holds Trending and the rows below it on skeletons until every Games read above settles', () => {
      const reads = [
        read('nfl-games', games('nfl', 6)),
        read('college-football-games', [], { isLoading: true }),
        read('politics-trump', politics),
      ];

      const { home, trending, sports, sections } = selectRows(reads);

      expect(trending).toEqual([]);
      expect(sports).toEqual([]);
      expect(
        home.sections.map((section) =>
          'isLoading' in section ? section.isLoading : undefined,
        ),
      ).toEqual([true, true, undefined, undefined]);
      // A preview waits for its own read only.
      expect(ids(sections[0].events)).toEqual(['politics-1', 'politics-2']);
    });

    it('never holds a games row for a preview read still loading', () => {
      const reads = [
        read('nfl-games', games('nfl', 6)),
        read('college-football-games', games('ncaa', 2)),
        read('politics-trump', [], { isLoading: true }),
      ];

      const { sports } = selectRows(reads);

      expect(ids(sports)).toEqual(['nfl-4', 'nfl-5', 'nfl-6']);
    });
  });

  describe('failed Games reads', () => {
    it('lists each Trending or games-row read that failed with no Events, once', () => {
      const failedNfl = read('nfl-games', [], { isError: true });
      const reads = [
        failedNfl,
        read('college-football-games', games('ncaa', 2)),
        read('politics-trump', [], { isError: true }),
      ];

      expect(selectRows(reads).home.failedGamesReads).toEqual([failedNfl]);
    });

    it('keeps a failed refetch over cached Events out', () => {
      const reads = [
        read('nfl-games', games('nfl', 2), { isError: true }),
        read('college-football-games', games('ncaa', 2)),
      ];

      expect(selectRows(reads).home.failedGamesReads).toEqual([]);
    });
  });
});

describe('planHomeFeedReads', () => {
  const capabilities = {
    status: 'ready',
    descriptor: {
      venueId: 'kalshi',
      displayName: 'Kalshi',
      actions: [],
      feeds: {
        'nfl-games': 'nfl-feed',
        'college-football-games': 'ncaa-feed',
        'politics-trump': 'trump-feed',
      },
      categories: [],
      searchSupported: false,
      screens: [],
    },
  } as unknown as PredictVenueCapabilities;

  it('reads six NFL, five NCAAF and seven Politics Events for Kalshi', () => {
    expect(planHomeFeedReads(KALSHI_HOME, capabilities, false)).toEqual([
      { feedKey: 'nfl-games', feedId: 'nfl-feed' as PredictFeedId, limit: 6 },
      {
        feedKey: 'college-football-games',
        feedId: 'ncaa-feed' as PredictFeedId,
        limit: 5,
      },
      {
        feedKey: 'politics-trump',
        feedId: 'trump-feed' as PredictFeedId,
        limit: 7,
      },
    ]);
  });

  it('reads shorter lists on a constrained device', () => {
    expect(
      planHomeFeedReads(KALSHI_HOME, capabilities, true).map(
        ({ limit }) => limit,
      ),
    ).toEqual([4, 2, 6]);
  });

  it.each([
    [false, 10],
    [true, 8],
  ])(
    "reads a preview's limit and five more on a constrained device: %s",
    (isConstrained, expected) => {
      const sections: PredictHomeSection[] = [
        {
          kind: 'feed-preview',
          id: 'politics',
          title: 'Politics',
          feed: 'politics-trump',
          limit: 5,
          screen: 'politics',
        },
      ];

      expect(planHomeFeedReads(sections, capabilities, isConstrained)).toEqual([
        {
          feedKey: 'politics-trump',
          feedId: 'trump-feed',
          limit: expected,
        },
      ]);
    },
  );

  it('reads a Feed two sections share once, in first-read order', () => {
    const sections: PredictHomeSection[] = [
      {
        kind: 'feed-preview',
        id: 'nfl',
        title: 'NFL',
        feed: 'nfl-games',
        screen: 'nfl',
      },
      KALSHI_HOME[0],
    ];

    expect(planHomeFeedReads(sections, capabilities, false)).toEqual([
      { feedKey: 'nfl-games', feedId: 'nfl-feed', limit: 7 },
      { feedKey: 'college-football-games', feedId: 'ncaa-feed', limit: 5 },
    ]);
  });

  it("reads Trending's whole carousel from each source, two on a constrained device", () => {
    const sections: PredictHomeSection[] = [
      { kind: 'trending', sources: ['nfl-games'], limit: 8 },
    ];

    expect(
      planHomeFeedReads(sections, capabilities, false).map(
        ({ limit }) => limit,
      ),
    ).toEqual([8]);
    expect(
      planHomeFeedReads(sections, capabilities, true).map(({ limit }) => limit),
    ).toEqual([2]);
  });

  it('reads nothing for Categories or while capabilities are not ready', () => {
    expect(
      planHomeFeedReads([{ kind: 'categories' }], capabilities, false),
    ).toEqual([]);
    expect(
      planHomeFeedReads(KALSHI_HOME, { status: 'loading' }, false).map(
        ({ feedId }) => feedId,
      ),
    ).toEqual([undefined, undefined, undefined]);
  });
});

describe('isHomeReadConstrained', () => {
  it.each([
    ['LOW', 'WIFI', true],
    ['HIGH', 'SLOW_CELLULAR', true],
    ['MID', 'FAST_CELLULAR', false],
    ['HIGH', 'NONE', false],
    [null, null, false],
  ] as const)(
    '%s hardware on %s network is constrained: %s',
    (hardware, network, expected) => {
      expect(isHomeReadConstrained(hardware, network)).toBe(expected);
    },
  );
});

describe('getHomeSectionTitle', () => {
  it("uses the app's translated copy for a known section the server titles as usual", () => {
    expect(getHomeSectionTitle('sports', 'Sports')).toBe('Sports');
    expect(getHomeSectionTitle('politics', 'Politics')).toBe('Politics');
    expect(getHomeSectionTitle('trending', 'Trending')).toBe('Trending');
  });

  it('translates Trending with the Home feed copy', () => {
    jest.mocked(strings).mockReturnValueOnce('Tendencias');

    expect(getHomeSectionTitle('trending', 'Trending')).toBe('Tendencias');
    expect(strings).toHaveBeenLastCalledWith(
      'predict_next.home_feed.trending',
      { defaultValue: 'Trending' },
    );
  });

  it("uses the server's title when it retitles a known section", () => {
    expect(getHomeSectionTitle('sports', 'Basketball')).toBe('Basketball');
  });

  it("uses the server's title for any other section", () => {
    expect(getHomeSectionTitle('basketball', 'NBA')).toBe('NBA');
  });
});

describe('assignHomeReadSlots', () => {
  const plan = (...entries: [string, number][]) =>
    entries.map(([feedKey, limit]) => ({
      feedKey,
      feedId: `${feedKey}-id` as PredictFeedId,
      limit,
    }));
  const keys = (slots: readonly ({ feedKey: string } | undefined)[]) =>
    slots.map((read) => read?.feedKey);

  it('fills the slots in plan order, then leaves the rest empty', () => {
    expect(keys(assignHomeReadSlots([], plan(['a', 6], ['b', 4]), 4))).toEqual([
      'a',
      'b',
      undefined,
      undefined,
    ]);
  });

  it('keeps each Feed in its slot when the plan is reordered', () => {
    const first = assignHomeReadSlots([], plan(['a', 6], ['b', 4]), 3);

    expect(
      keys(assignHomeReadSlots(first, plan(['b', 4], ['a', 6]), 3)),
    ).toEqual(['a', 'b', undefined]);
  });

  it('puts an added Feed in a free slot and frees a removed one', () => {
    const first = assignHomeReadSlots(
      [],
      plan(['a', 6], ['b', 4], ['c', 2]),
      3,
    );
    const removed = assignHomeReadSlots(first, plan(['a', 6], ['c', 2]), 3);

    expect(keys(removed)).toEqual(['a', undefined, 'c']);
    expect(
      keys(assignHomeReadSlots(removed, plan(['d', 6], ['a', 6], ['c', 2]), 3)),
    ).toEqual(['a', 'd', 'c']);
  });

  it('keeps a Feed in its slot when its size changes', () => {
    const first = assignHomeReadSlots([], plan(['a', 4], ['b', 4]), 2);

    const resized = assignHomeReadSlots(first, plan(['a', 4], ['b', 6]), 2);

    expect(resized[1]).toEqual({ feedKey: 'b', feedId: 'b-id', limit: 6 });
  });

  it('returns the previous slots when nothing changed', () => {
    const first = assignHomeReadSlots([], plan(['a', 6], ['b', 4]), 3);

    expect(assignHomeReadSlots(first, plan(['b', 4], ['a', 6]), 3)).toBe(first);
  });
});

/** Kalshi's Home once the API serves the live Up/Down Feed (PRED-1600). */
const LIVE_NOW_SECTION: PredictHomeSection = {
  kind: 'trending',
  title: 'Live now',
  sources: ['crypto-up-down-live', 'live-games'],
  limit: 5,
  screen: 'sports',
};
const UP_DOWN_HOME: PredictHomeSection[] = [
  LIVE_NOW_SECTION,
  { kind: 'categories' },
  {
    kind: 'feed-preview',
    id: 'trending',
    title: 'Trending',
    feed: 'trending',
    limit: 5,
    screen: 'trending',
  },
];

describe('filterHomeSectionsForUpDown', () => {
  it('keeps every section while the flag is on', () => {
    expect(filterHomeSectionsForUpDown(UP_DOWN_HOME, true)).toBe(UP_DOWN_HOME);
  });

  it('drops only the live Up/Down source from Live now while the flag is off', () => {
    const [liveNow, ...rest] = filterHomeSectionsForUpDown(UP_DOWN_HOME, false);

    expect(liveNow).toEqual({ ...LIVE_NOW_SECTION, sources: ['live-games'] });
    expect(rest).toEqual(UP_DOWN_HOME.slice(1));
  });

  it('keeps a section that does not read the live Feed as it is', () => {
    const result = filterHomeSectionsForUpDown(KALSHI_HOME, false);

    expect(result).toEqual(KALSHI_HOME);
    expect(result[0]).toBe(KALSHI_HOME[0]);
  });

  it('drops a Trending section whose only source is the live Feed, and a preview or games row of it', () => {
    const sections: PredictHomeSection[] = [
      { kind: 'trending', sources: ['crypto-up-down-live'] },
      {
        kind: 'feed-preview',
        id: 'crypto-up-down',
        title: 'Crypto Up/Down',
        feed: 'crypto-up-down-live',
        screen: 'crypto',
      },
      {
        kind: 'games-row',
        id: 'up-down',
        title: 'Up/Down',
        feed: 'crypto-up-down-live',
      },
      { kind: 'categories' },
    ];

    expect(filterHomeSectionsForUpDown(sections, false)).toEqual([
      { kind: 'categories' },
    ]);
  });

  it('leaves the read plan without the live Feed while the flag is off', () => {
    const plan = planHomeFeedReads(
      filterHomeSectionsForUpDown(UP_DOWN_HOME, false),
      {
        status: 'ready',
        descriptor: {
          feeds: {
            'live-games': 'live-games',
            'crypto-up-down-live': 'live',
            trending: 'trending',
          },
        },
      } as unknown as PredictVenueCapabilities,
      false,
    );

    expect(plan.map(({ feedKey }) => feedKey)).toEqual([
      'live-games',
      'trending',
    ]);
  });
});

describe('Live now with Up/Down windows', () => {
  const [TEMPLATE] = parsePredictFeed(cryptoUpDownLiveFeed).events;
  const WINDOW_MS = 15 * 60 * 1000;
  const NOW = Date.parse('2026-11-26T23:20:00.000Z');
  const iso = (ms: number) => new Date(ms).toISOString() as PredictTimestamp;

  /** A window of `coin` that opened `openedAgoMs` before {@link NOW}. */
  const upDownWindow = (
    id: string,
    coin = 'BTC',
    openedAgoMs = 5 * 60 * 1000,
  ): PredictEvent => {
    const startsAt = NOW - openedAgoMs;
    return {
      ...TEMPLATE,
      id: id as PredictEntityId,
      startsAt: iso(startsAt),
      closesAt: iso(startsAt + WINDOW_MS),
      window: {
        ...(TEMPLATE.window as NonNullable<PredictEvent['window']>),
        coin,
        next: undefined,
      },
    };
  };

  const liveNowIds = (
    reads: HomeFeedReadEvents[],
    isEnabled = true,
    section: PredictHomeSection = LIVE_NOW_SECTION,
  ) => {
    const [liveNow] = selectHomeSections([section], reads, false, {
      isEnabled,
      nowMs: NOW,
    }).sections;
    return liveNow.kind === 'trending' ? ids(liveNow.events) : [];
  };

  const liveGames = [1, 2, 3, 4].map((n) => game(`live-${n}`, 'in_progress'));
  const windows = [
    upDownWindow('btc'),
    upDownWindow('eth', 'ETH'),
    upDownWindow('sol', 'SOL'),
    upDownWindow('xrp', 'XRP'),
  ];

  it('ranks the windows as live, in the catalog source order, before scheduled Games', () => {
    expect(
      liveNowIds([
        read('live-games', [
          game('scheduled-1'),
          game('live-1', 'in_progress'),
        ]),
        read('crypto-up-down-live', windows.slice(0, 2)),
      ]),
    ).toEqual(['btc', 'eth', 'live-1', 'scheduled-1']);
  });

  it('follows the source order the catalog serves, with no fixed order of kinds', () => {
    expect(
      liveNowIds(
        [
          read('live-games', [game('live-1', 'in_progress')]),
          read('crypto-up-down-live', windows.slice(0, 2)),
        ],
        true,
        { ...LIVE_NOW_SECTION, sources: ['live-games', 'crypto-up-down-live'] },
      ),
    ).toEqual(['live-1', 'btc', 'eth']);
  });

  it('keeps two cards per read first, then fills to the limit in rank order', () => {
    expect(
      liveNowIds([
        read('live-games', liveGames),
        read('crypto-up-down-live', windows),
      ]),
    ).toEqual(['btc', 'eth', 'sol', 'live-1', 'live-2']);
  });

  it('lets the windows fill the carousel when there is no Game', () => {
    expect(
      liveNowIds([
        read('live-games', []),
        read('crypto-up-down-live', [
          upDownWindow('btc'),
          upDownWindow('eth', 'ETH'),
        ]),
      ]),
    ).toEqual(['btc', 'eth']);
  });

  it('shows only the successor once it opens, not the closed window it replaces', () => {
    const closed = upDownWindow('btc-closed', 'BTC', WINDOW_MS + 5_000);
    const successor = upDownWindow('btc-next', 'BTC', 5_000);

    expect(
      liveNowIds([
        read('live-games', []),
        read('crypto-up-down-live', [
          closed,
          successor,
          upDownWindow('eth', 'ETH'),
        ]),
      ]),
    ).toEqual(['btc-next', 'eth']);
  });

  it('takes Games only while the flag is off', () => {
    expect(
      liveNowIds(
        [
          read('live-games', [game('live-1', 'in_progress')]),
          read('crypto-up-down-live', [upDownWindow('btc')]),
        ],
        false,
      ),
    ).toEqual(['live-1']);
  });

  it('never takes a standard Event or a window of another Venue', () => {
    expect(
      liveNowIds([
        read('live-games', []),
        read('crypto-up-down-live', [
          makePredictNextEvent('standard', 'Bitcoin above $150k?'),
          { ...upDownWindow('poly'), venueId: 'polymarket' as PredictVenueId },
        ]),
      ]),
    ).toEqual([]);
  });

  it('marks a closed window Live now drops as shown, so a preview below never lists it', () => {
    const closed = upDownWindow('btc-closed', 'BTC', WINDOW_MS + 5_000);
    const successor = upDownWindow('btc-next', 'BTC', 5_000);

    const { sections } = selectHomeSections(
      UP_DOWN_HOME,
      [
        read('crypto-up-down-live', [closed, successor]),
        read('live-games', []),
        read('trending', [closed, makePredictNextEvent('market-1', 'Rain?')]),
      ],
      false,
      { isEnabled: true, nowMs: NOW },
    );
    const preview = sections.find(({ kind }) => kind === 'feed-preview');

    expect(preview && 'events' in preview ? ids(preview.events) : []).toEqual([
      'market-1',
    ]);
  });

  it('shows no Games error when only the live Up/Down read fails', () => {
    const { failedGamesReads, sections } = selectHomeSections(
      [LIVE_NOW_SECTION],
      [
        read('crypto-up-down-live', [], { isError: true }),
        read('live-games', [game('live-1', 'in_progress')]),
      ],
      false,
      { isEnabled: true, nowMs: NOW },
    );

    expect(failedGamesReads).toEqual([]);
    expect(
      sections[0].kind === 'trending' ? ids(sections[0].events) : [],
    ).toEqual(['live-1']);
  });

  it.each([false, true])(
    'reads the live Up/Down Feed at the shared live-window size (constrained: %s)',
    (isConstrained) => {
      const plan = planHomeFeedReads(
        UP_DOWN_HOME,
        {
          status: 'ready',
          descriptor: {
            feeds: {
              'live-games': 'live-games',
              'crypto-up-down-live': 'live',
              trending: 'trending',
            },
          },
        } as unknown as PredictVenueCapabilities,
        isConstrained,
      );

      expect(
        plan.find(({ feedKey }) => feedKey === 'crypto-up-down-live'),
      ).toEqual({
        feedKey: 'crypto-up-down-live',
        feedId: 'live',
        limit: LIVE_WINDOW_FEED_PARAMS.limit,
      });
    },
  );

  it("lists the windows of Trending's source reads only", () => {
    const btc = upDownWindow('btc');

    expect(
      ids(
        getTrendingWindowEvents(UP_DOWN_HOME, [
          read('crypto-up-down-live', [btc, game('live-1', 'in_progress')]),
          read('trending', [upDownWindow('eth', 'ETH')]),
        ]),
      ),
    ).toEqual(['btc']);
    expect(getTrendingWindowEvents(KALSHI_HOME.slice(1), [])).toEqual([]);
  });
});

describe('splitLiveHomeSections', () => {
  it('reuses unchanged sections and events arrays when a live tick updates one event', () => {
    const trendingNfl1 = game('nfl-1', 'in_progress');
    const trendingNfl2 = game('nfl-2', 'in_progress');
    const trendingNfl3 = game('nfl-3', 'scheduled');
    const trendingNcaa1 = game('ncaa-1', 'in_progress');
    const trendingNcaa2 = game('ncaa-2', 'in_progress');
    const sportsEvent = game('nfl-4', 'scheduled');
    const politicsEvent = makePredictNextEvent('pol-1', 'Election');
    const sections = selectHomeSections(
      KALSHI_HOME,
      [
        read('nfl-games', [
          trendingNfl1,
          trendingNfl2,
          trendingNfl3,
          sportsEvent,
        ]),
        read('college-football-games', [trendingNcaa1, trendingNcaa2]),
        read('politics-trump', [politicsEvent]),
      ],
      false,
    ).sections;

    const initialEvents = sections.flatMap((section) =>
      'events' in section ? section.events : [],
    );
    const first = splitLiveHomeSections([], sections, initialEvents);

    const updatedTrendingNfl1: PredictEvent = {
      ...trendingNfl1,
      title: 'Updated live game',
    };
    const nextEvents = initialEvents.map((event) =>
      event === trendingNfl1 ? updatedTrendingNfl1 : event,
    );
    const second = splitLiveHomeSections(first, sections, nextEvents);

    expect(second).not.toBe(first);
    expect(second[0]).not.toBe(first[0]);
    expect('events' in second[0] ? second[0].events : []).toEqual([
      updatedTrendingNfl1,
      trendingNfl2,
      trendingNcaa1,
      trendingNcaa2,
      trendingNfl3,
    ]);
    expect('events' in second[1] ? second[1].events : []).toEqual([
      sportsEvent,
    ]);
    expect(second[1]).toBe(first[1]);
    expect(second[2]).toBe(first[2]);
    expect(second[3]).toBe(first[3]);
    expect(
      'events' in second[1] && 'events' in first[1]
        ? second[1].events === first[1].events
        : false,
    ).toBe(true);
    expect(
      'events' in second[3] && 'events' in first[3]
        ? second[3].events === first[3].events
        : false,
    ).toBe(true);
  });

  it('returns the previous array when neither sections nor live events changed', () => {
    const liveGame = game('nfl-1', 'in_progress');
    const sections = selectHomeSections(
      KALSHI_HOME,
      [
        read('nfl-games', [liveGame]),
        read('college-football-games', []),
        read('politics-trump', []),
      ],
      false,
    ).sections;

    const first = splitLiveHomeSections([], sections, [liveGame]);
    const second = splitLiveHomeSections(first, sections, [liveGame]);

    expect(second).toBe(first);
  });

  it('updates a section when its metadata changes while keeping its unchanged events array', () => {
    const politicsEvent = makePredictNextEvent('pol-1', 'Election');
    const previewOnly: PredictHomeSection[] = [
      {
        kind: 'feed-preview',
        id: 'politics',
        title: 'Politics',
        feed: 'politics-trump',
        screen: 'politics',
      },
    ];
    const firstRead = read('politics-trump', [politicsEvent]);
    const secondRead = { ...firstRead, isError: true };
    const firstSections = selectHomeSections(
      previewOnly,
      [firstRead],
      false,
    ).sections;
    const secondSections = selectHomeSections(
      previewOnly,
      [secondRead],
      false,
    ).sections;

    const first = splitLiveHomeSections([], firstSections, [politicsEvent]);
    const second = splitLiveHomeSections(first, secondSections, [
      politicsEvent,
    ]);

    expect(second[0]).not.toBe(first[0]);
    expect(
      second[0].kind === 'feed-preview' ? second[0].read?.isError : false,
    ).toBe(true);
    expect(
      'events' in second[0] && 'events' in first[0]
        ? second[0].events === first[0].events
        : false,
    ).toBe(true);
  });
});
