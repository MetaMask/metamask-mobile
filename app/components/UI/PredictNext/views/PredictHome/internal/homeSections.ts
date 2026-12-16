import { strings } from '../../../../../../../locales/i18n';
import {
  PREDICT_SURFACE_FEED_KEYS,
  getVenueFeedId,
  type PredictVenueCapabilities,
} from '../../../capabilities';
import { getHomeSectionFeedKeys } from '../../../contracts/v1/venueCatalog';
import { getEventGame } from '../../../events/game';
import {
  LIVE_WINDOW_FEED_PARAMS,
  dropSupersededWindows,
  isUpDownCardEvent,
} from '../../../events/window/useLiveWindowEvents';
import type {
  PredictEntityId,
  PredictEvent,
  PredictFeedId,
  PredictFeedKey,
  PredictHomeSection,
} from '../../../types';
import type { HardwareTier } from '../../../../../../util/deviceCapability/types';
import type { NetworkTier } from '../../../../../../hooks/useNetworkTier';

/** Most cards the Trending carousel shows when its section sets no `limit`. */
const TRENDING_LIMIT = 5;
/** Most Trending cards one read fills before the rest fill the carousel. */
const TRENDING_PER_READ = 2;
/** Most cards a games row shows. */
const GAMES_ROW_LIMIT = 6;
/** How many Events a preview shows when its section serves no `limit`. */
const DEFAULT_PREVIEW_LIMIT = 2;
/**
 * How many more Events a preview reads than it shows, so that it still fills
 * when sections above it show some of its Events: the cards a Trending
 * carousel shows by default, since Live now Games are often among the Events a Trending
 * Feed ranks first. It is the same on every device, so a constrained device,
 * whose carousel reads fewer Games per source, reads a few more than it needs.
 */
const PREVIEW_READ_MARGIN = TRENDING_LIMIT;

/**
 * How many Events a games row's read asks for. A games row reads more than it
 * may show because Trending above it can take some of its Games. Constrained
 * devices get shorter lists (device-capability UX matrix).
 */
const GAMES_ROW_READ_SIZE = { standard: 6, constrained: 4 };

/**
 * How many Events a preview shows: its section's `limit`, or two. A
 * constrained device shows half, rounded up (device-capability UX matrix:
 * a short list on low-end hardware, fewer previews on a slow link), so a
 * preview of two shows one and Trending's five shows three.
 */
const getPreviewLimit = (
  section: Extract<PredictHomeSection, { kind: 'feed-preview' }>,
  isConstrained: boolean,
): number => {
  const limit = section.limit ?? DEFAULT_PREVIEW_LIMIT;
  return isConstrained ? Math.ceil(limit / 2) : limit;
};

const LIVE_COMPANION_FEED_KEYS: ReadonlySet<PredictFeedKey> = new Set(
  Object.values(PREDICT_SURFACE_FEED_KEYS.liveCompanions),
);

const isLiveCompanionKey = (feedKey: PredictFeedKey): boolean =>
  LIVE_COMPANION_FEED_KEYS.has(feedKey);

/**
 * `sections` without the live Up/Down Feed
 * (`PREDICT_SURFACE_FEED_KEYS.liveCompanions`) while `isUpDownEnabled` is
 * false, so Home never reads it on a Venue that is not Kalshi. Trending loses
 * that source only, and goes only when no source is left: Live now keeps its
 * Games. A section that reads only the live Feed (a preview or a games row)
 * goes. Both the read plan and the section choice take the filtered list.
 */
export const filterHomeSectionsForUpDown = (
  sections: readonly PredictHomeSection[],
  isUpDownEnabled: boolean,
): readonly PredictHomeSection[] =>
  isUpDownEnabled
    ? sections
    : sections.flatMap((section): PredictHomeSection[] => {
        if (section.kind === 'trending') {
          const sources = section.sources.filter(
            (feedKey) => !isLiveCompanionKey(feedKey),
          );
          if (sources.length === section.sources.length) {
            return [section];
          }
          return sources.length > 0 ? [{ ...section, sources }] : [];
        }
        return getHomeSectionFeedKeys(section).some(isLiveCompanionKey)
          ? []
          : [section];
      });

/**
 * How many Events Trending reads from each source for a carousel of
 * `limit` cards: the whole carousel, since one source can fill it. On a
 * constrained device each source reads two.
 */
const getTrendingReadSize = (limit: number, isConstrained: boolean): number =>
  isConstrained ? Math.min(limit, TRENDING_PER_READ) : limit;

/**
 * Whether Home reads short lists on this device: low-end hardware or a slow
 * cellular link. Unknown tiers keep the product default, and so does having
 * no network: React Query pauses the reads, and the cached lists stay whole.
 */
export const isHomeReadConstrained = (
  hardwareTier: HardwareTier | null,
  networkTier: NetworkTier | null,
): boolean => hardwareTier === 'LOW' || networkTier === 'SLOW_CELLULAR';

/** One Feed read Home makes. */
export interface HomeFeedReadPlan {
  feedKey: PredictFeedKey;
  /** Undefined when the Venue lacks the key; nothing is read. */
  feedId: PredictFeedId | undefined;
  limit: number;
}

/**
 * The Feeds Home reads for `sections`: each Feed key once, in the order the
 * sections first read it, asking for the most Events any section reading it
 * needs. One read serves every section on the same Feed, so a games row on a
 * Trending source shares Trending's read. The live Up/Down Feed
 * (`PREDICT_SURFACE_FEED_KEYS.liveCompanions`) is read at
 * `LIVE_WINDOW_FEED_PARAMS` on every device: a roll-over needs room for the
 * closed and the next window of each coin, and Home then shares one query
 * with the other surfaces that read it.
 */
export const planHomeFeedReads = (
  sections: readonly PredictHomeSection[],
  capabilities: PredictVenueCapabilities,
  isConstrained: boolean,
): HomeFeedReadPlan[] => {
  const plan: HomeFeedReadPlan[] = [];
  for (const section of sections) {
    if (section.kind === 'categories') {
      continue;
    }
    let limit: number;
    if (section.kind === 'feed-preview') {
      limit = getPreviewLimit(section, isConstrained) + PREVIEW_READ_MARGIN;
    } else if (section.kind === 'trending') {
      limit = getTrendingReadSize(
        section.limit ?? TRENDING_LIMIT,
        isConstrained,
      );
    } else {
      limit = GAMES_ROW_READ_SIZE[isConstrained ? 'constrained' : 'standard'];
    }
    for (const feedKey of getHomeSectionFeedKeys(section)) {
      const planned = plan.find((read) => read.feedKey === feedKey);
      if (isLiveCompanionKey(feedKey)) {
        if (!planned) {
          plan.push({
            feedKey,
            feedId: getVenueFeedId(capabilities, feedKey),
            limit: LIVE_WINDOW_FEED_PARAMS.limit,
          });
        }
      } else if (planned) {
        planned.limit = Math.max(planned.limit, limit);
      } else {
        plan.push({
          feedKey,
          feedId: getVenueFeedId(capabilities, feedKey),
          limit,
        });
      }
    }
  }
  return plan;
};

/** What the sections are chosen from: one Feed read and its Events. */
export interface HomeFeedReadEvents {
  feedKey: PredictFeedKey;
  events: readonly PredictEvent[];
  isLoading: boolean;
  isError: boolean;
}

/** One Home section, ready to render. */
export type HomeSectionView<TRead extends HomeFeedReadEvents> =
  | {
      kind: 'trending';
      key: string;
      /** The server's title; without it the carousel reads "Trending". */
      title?: string;
      screen?: string;
      events: PredictEvent[];
      isLoading: boolean;
    }
  | {
      kind: 'games-row';
      key: string;
      id: string;
      title: string;
      screen?: string;
      events: PredictEvent[];
      isLoading: boolean;
    }
  | { kind: 'categories'; key: string }
  | {
      kind: 'feed-preview';
      key: string;
      id: string;
      title: string;
      screen: string;
      /** How many Events the preview shows, and skeletons while it loads. */
      limit: number;
      events: PredictEvent[];
      /** The preview's own read. */
      read: TRead | undefined;
    };

export interface HomeSections<TRead extends HomeFeedReadEvents> {
  /** In catalog order. */
  sections: HomeSectionView<TRead>[];
  /** The reads behind Trending and the games rows that failed with no
   * Events to show. A refetch that fails over cached Events is not here, and
   * nor is the live Up/Down Feed: when it fails, Live now shows no windows. */
  failedGamesReads: TRead[];
}

const isLiveGame = (event: PredictEvent): boolean =>
  getEventGame(event)?.status === 'in_progress';

/** How Live now treats Up/Down windows. */
export interface HomeUpDownOptions {
  /** Whether the Venue supports live Up/Down windows (`useUpDownEnabled`): off, Live now takes Games only. */
  isEnabled: boolean;
  /** The time the windows are judged at (see `dropSupersededWindows`). */
  nowMs: number;
}

const UP_DOWN_OFF: HomeUpDownOptions = { isEnabled: false, nowMs: 0 };

/**
 * Trending takes game Events and, when enabled for the Venue, live Up/Down
 * windows (`isUpDownCardEvent`), from its source reads. Live Games and the
 * windows rank first, then the rest; each group keeps read order: read by
 * read, each in backend order, so the catalog's source order decides. Each
 * read fills at most two cards, then the best of the rest fill the carousel
 * to `limit`, so one league cannot take every card while another has Games.
 * The carousel shows its Events in rank order. A closed window whose
 * successor has opened leaves (`dropSupersededWindows`), so the two never
 * show together. Those dropped windows are returned too, so no section below
 * shows them.
 *
 * The ranking is a snapshot of the reads: it uses each Game's status as the
 * Feed returned it. A Game that goes live or ends through streamed data keeps
 * its place, and shows its live status, until the next Feed read ranks it
 * again. Home does not re-rank on live updates; it reads Trending's sources
 * again on a period while it is focused (see `useLiveNowPollInterval`), and a
 * window card that closes reads its Feed again at once (`useWindowRollover`).
 */
const selectTrendingEvents = (
  reads: readonly (readonly PredictEvent[])[],
  isShown: (event: PredictEvent) => boolean,
  limit: number,
  upDown: HomeUpDownOptions,
): { events: PredictEvent[]; droppedWindows: PredictEvent[] } => {
  const isWindow = (event: PredictEvent): boolean =>
    upDown.isEnabled && isUpDownCardEvent(event);
  const seen = new Set<PredictEntityId>();
  const candidates: { event: PredictEvent; readIndex: number }[] = [];
  reads.forEach((events, readIndex) => {
    for (const event of events) {
      if (
        (getEventGame(event) || isWindow(event)) &&
        !seen.has(event.id) &&
        !isShown(event)
      ) {
        seen.add(event.id);
        candidates.push({ event, readIndex });
      }
    }
  });
  const openWindows = new Set(
    dropSupersededWindows(
      candidates.flatMap(({ event }) => (isWindow(event) ? [event] : [])),
      upDown.nowMs,
    ),
  );
  const listed = candidates.filter(
    ({ event }) => !isWindow(event) || openWindows.has(event),
  );
  const droppedWindows = candidates.flatMap(({ event }) =>
    isWindow(event) && !openWindows.has(event) ? [event] : [],
  );
  const isLive = (event: PredictEvent): boolean =>
    isLiveGame(event) || isWindow(event);
  // Splitting keeps read order among the live Events and among the rest.
  const ranked = [
    ...listed.filter(({ event }) => isLive(event)),
    ...listed.filter(({ event }) => !isLive(event)),
  ];

  const picked = new Set<PredictEvent>();
  const pickedPerRead = new Map<number, number>();
  for (const { event, readIndex } of ranked) {
    const count = pickedPerRead.get(readIndex) ?? 0;
    if (picked.size < limit && count < TRENDING_PER_READ) {
      picked.add(event);
      pickedPerRead.set(readIndex, count + 1);
    }
  }
  for (const { event } of ranked) {
    if (picked.size < limit) {
      picked.add(event);
    }
  }
  return {
    events: ranked.flatMap(({ event }) => (picked.has(event) ? [event] : [])),
    droppedWindows,
  };
};

/**
 * The Up/Down windows (`isUpDownCardEvent`) in Trending's source reads, so
 * Home can re-check them at each window boundary (`useWindowBoundaryTick`).
 * Empty without a Trending section.
 */
export const getTrendingWindowEvents = (
  sections: readonly PredictHomeSection[],
  reads: readonly HomeFeedReadEvents[],
): PredictEvent[] => {
  const trending = sections.find((section) => section.kind === 'trending');
  if (!trending) {
    return [];
  }
  const sources = new Set(getHomeSectionFeedKeys(trending));
  return reads.flatMap((read) =>
    sources.has(read.feedKey) ? read.events.filter(isUpDownCardEvent) : [],
  );
};

/** The key a section's layout and React element are known by. */
const sectionKey = (section: PredictHomeSection): string =>
  'id' in section ? `${section.kind}-${section.id}` : section.kind;

/**
 * Chooses each Home section's Events from the Feed reads, in catalog order.
 * Trending ranks its sources' Games, and their Up/Down windows when `upDown`
 * is on (see {@link selectTrendingEvents}); a games row shows its Feed's
 * Games, up to six; a preview shows its Feed's first Events, up to its limit
 * (see {@link getPreviewLimit}). No Event shows twice: each section drops the
 * Events a section above it shows, and a preview reads more than it shows to
 * fill its limit after that. A closed window Trending drops is dropped below
 * it too.
 *
 * Trending and the games rows wait for their own reads and for those of every
 * games section above them, so a row never paints Games a row above it is
 * about to take; until then they show skeletons and claim no Events. A
 * preview waits for its own read only, so a slow games read never holds it.
 * The trade-off: a preview below a games section whose Feed overlaps its own
 * can paint Games that section takes once it loads, and then reflows. Kalshi's
 * V1 layout has this overlap: when the Trending Feed answers before
 * `live-games`, the Trending preview shows the live Games until Live now
 * takes them, then fills from the rest of its read. It happens on a first
 * load only, and settles once both reads land.
 */
export const selectHomeSections = <TRead extends HomeFeedReadEvents>(
  sections: readonly PredictHomeSection[],
  reads: readonly TRead[],
  isConstrained: boolean,
  upDown: HomeUpDownOptions = UP_DOWN_OFF,
): HomeSections<TRead> => {
  const readOf = (feedKey: PredictFeedKey): TRead | undefined =>
    reads.find((read) => read.feedKey === feedKey);
  const shown = new Set<PredictEntityId>();
  const isShown = (event: PredictEvent): boolean => shown.has(event.id);
  const show = (events: PredictEvent[]): PredictEvent[] => {
    events.forEach((event) => shown.add(event.id));
    return events;
  };
  const gamesReads: TRead[] = [];
  let isGamesAboveLoading = false;

  const views = sections.map((section): HomeSectionView<TRead> => {
    const key = sectionKey(section);
    if (section.kind === 'categories') {
      return { kind: 'categories', key };
    }
    const sectionReads = getHomeSectionFeedKeys(section).flatMap((feedKey) => {
      const read = readOf(feedKey);
      return read ? [read] : [];
    });
    if (section.kind === 'feed-preview') {
      const read = sectionReads[0];
      const limit = getPreviewLimit(section, isConstrained);
      const events =
        read?.events.filter((event) => !isShown(event)).slice(0, limit) ?? [];
      return { ...section, key, limit, events: show(events), read };
    }
    gamesReads.push(
      ...sectionReads.filter((read) => !isLiveCompanionKey(read.feedKey)),
    );
    const isLoading =
      isGamesAboveLoading || sectionReads.some((read) => read.isLoading);
    isGamesAboveLoading = isLoading;
    if (section.kind === 'trending') {
      const { events, droppedWindows } = isLoading
        ? { events: [], droppedWindows: [] }
        : selectTrendingEvents(
            sectionReads.map((read) => read.events),
            isShown,
            section.limit ?? TRENDING_LIMIT,
            upDown,
          );
      show(droppedWindows);
      return {
        kind: 'trending',
        key,
        ...(section.title ? { title: section.title } : {}),
        ...(section.screen ? { screen: section.screen } : {}),
        events: show(events),
        isLoading,
      };
    }
    const games = isLoading
      ? []
      : (sectionReads[0]?.events ?? [])
          .filter((event) => getEventGame(event) && !isShown(event))
          .slice(0, GAMES_ROW_LIMIT);
    return { ...section, key, events: show(games), isLoading };
  });

  const failedGamesReads = [...new Set(gamesReads)].filter(
    (read) => read.isError && read.events.length === 0,
  );
  return { sections: views, failedGamesReads };
};

/**
 * The app's translated copy for the Home sections it knows, by section ID,
 * with the English title the server serves for them. A known section whose
 * server title is that English title reads in the app's locale, so Kalshi's
 * Home reads as before. Any other title is the server's, so the server can
 * retitle a known section, or add one, without a release.
 */
const KNOWN_SECTION_TITLES: Readonly<
  Record<string, { key: string; english: string }>
> = {
  sports: { key: 'predict_next.home_feed.sports', english: 'Sports' },
  trending: { key: 'predict_next.home_feed.trending', english: 'Trending' },
  politics: {
    key: 'predict_next.home_categories.politics',
    english: 'Politics',
  },
};

export const getHomeSectionTitle = (
  sectionId: string,
  serverTitle: string,
): string => {
  const known = Object.prototype.hasOwnProperty.call(
    KNOWN_SECTION_TITLES,
    sectionId,
  )
    ? KNOWN_SECTION_TITLES[sectionId]
    : undefined;
  const value: unknown =
    known?.english === serverTitle
      ? strings(known.key, { defaultValue: serverTitle })
      : serverTitle;
  return typeof value === 'string' ? value : serverTitle;
};

const isSameRead = (
  a: HomeFeedReadPlan | undefined,
  b: HomeFeedReadPlan | undefined,
): boolean =>
  a === b ||
  (a !== undefined &&
    b !== undefined &&
    a.feedKey === b.feedKey &&
    a.feedId === b.feedId &&
    a.limit === b.limit);

/**
 * Places `plan`'s reads in `slotCount` fixed slots, keeping each Feed in the
 * slot it had in `previous` and filling free slots in plan order. A read
 * whose slot changes reads its Feed again, so this keeps a reordered,
 * trimmed or extended layout from re-reading the Feeds it already holds.
 * Returns `previous` itself when nothing changes, so it can be stored and
 * compared.
 */
export const assignHomeReadSlots = (
  previous: readonly (HomeFeedReadPlan | undefined)[],
  plan: readonly HomeFeedReadPlan[],
  slotCount: number,
): readonly (HomeFeedReadPlan | undefined)[] => {
  const slots: (HomeFeedReadPlan | undefined)[] = Array.from(
    { length: slotCount },
    (_, index) =>
      plan.find((read) => read.feedKey === previous[index]?.feedKey),
  );
  for (const read of plan) {
    if (!slots.includes(read)) {
      const free = slots.indexOf(undefined);
      if (free !== -1) {
        slots[free] = read;
      }
    }
  }
  return slots.every((read, index) => isSameRead(read, previous[index]))
    ? previous
    : slots;
};

const sameEvents = (
  a: readonly PredictEvent[],
  b: readonly PredictEvent[],
): boolean =>
  a.length === b.length && a.every((event, index) => event === b[index]);

const sameSectionMetadata = <TRead extends HomeFeedReadEvents>(
  previous: HomeSectionView<TRead>,
  next: HomeSectionView<TRead>,
): boolean => {
  if (previous.kind !== next.kind || previous.key !== next.key) {
    return false;
  }
  switch (next.kind) {
    case 'categories':
      return true;
    case 'trending':
      return (
        previous.kind === 'trending' &&
        previous.title === next.title &&
        previous.screen === next.screen &&
        previous.isLoading === next.isLoading
      );
    case 'games-row':
      return (
        previous.kind === 'games-row' &&
        previous.id === next.id &&
        previous.title === next.title &&
        previous.screen === next.screen &&
        previous.isLoading === next.isLoading
      );
    case 'feed-preview':
      return (
        previous.kind === 'feed-preview' &&
        previous.id === next.id &&
        previous.title === next.title &&
        previous.screen === next.screen &&
        previous.limit === next.limit &&
        previous.read === next.read
      );
    default:
      return false;
  }
};

/**
 * Splits `liveEvents` back into `sections` in order, reusing unchanged section
 * objects and `events` arrays from `previous` so a live update in one section
 * does not change prop references for any other section.
 */
export const splitLiveHomeSections = <TRead extends HomeFeedReadEvents>(
  previous: readonly HomeSectionView<TRead>[],
  sections: readonly HomeSectionView<TRead>[],
  liveEvents: readonly PredictEvent[],
): readonly HomeSectionView<TRead>[] => {
  const previousByKey = new Map(
    previous.map((section) => [section.key, section]),
  );
  let start = 0;
  let changed = previous.length !== sections.length;

  const split = sections.map((section, index): HomeSectionView<TRead> => {
    const prev = previousByKey.get(section.key);
    if (!('events' in section)) {
      const kept = prev && sameSectionMetadata(prev, section) ? prev : section;
      if (kept !== previous[index]) {
        changed = true;
      }
      return kept;
    }

    const end = start + section.events.length;
    const nextEvents = liveEvents.slice(start, end);
    start = end;

    if (
      prev &&
      'events' in prev &&
      sameSectionMetadata(prev, section) &&
      sameEvents(prev.events, nextEvents)
    ) {
      if (prev !== previous[index]) {
        changed = true;
      }
      return prev;
    }

    const reusedEvents =
      prev && 'events' in prev && sameEvents(prev.events, nextEvents)
        ? prev.events
        : sameEvents(section.events, nextEvents)
          ? section.events
          : nextEvents;
    const candidate =
      reusedEvents === section.events
        ? section
        : { ...section, events: reusedEvents };
    if (candidate !== previous[index]) {
      changed = true;
    }
    return candidate;
  });

  return changed ? split : previous;
};
