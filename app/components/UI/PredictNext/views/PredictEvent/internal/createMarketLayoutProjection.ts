import BigNumber from 'bignumber.js';
import { PREDICT_MARKET_TYPES } from '../../../constants';
import { parsePredictDecimal } from '../../../events/shared/formatting';
import type {
  PredictMarket,
  PredictMarketGroup,
  PredictMarketLayout,
  PredictMarketOption,
  PredictMarketType,
} from '../../../types';

/** A Market that is one line of a `marketSelector` group (a line picker). */
type MarketSelectorMarket = PredictMarket & {
  group: PredictMarketGroup & {
    groupType: 'marketSelector';
    marketType: PredictMarketType;
    option: PredictMarketOption;
  };
};

function isMarketSelectorMarket(
  market: PredictMarket,
): market is MarketSelectorMarket {
  const { group } = market;
  return (
    group !== undefined &&
    group.key.trim().length > 0 &&
    group.groupType === 'marketSelector' &&
    group.marketType !== undefined &&
    group.marketType.trim().length > 0 &&
    group.option?.type === 'number' &&
    Number.isFinite(group.option.value)
  );
}

/**
 * Only total and spread pickers stand on their own without layout; other
 * unlaid-out groups keep the standard card presentation.
 */
function isStandaloneLinePicker(market: PredictMarket): boolean {
  return (
    isMarketSelectorMarket(market) &&
    (market.group.marketType === PREDICT_MARKET_TYPES.TOTAL ||
      market.group.marketType === PREDICT_MARKET_TYPES.SPREAD)
  );
}

/**
 * Whether one group's lines can share a picker: a single market type, and no
 * repeated line except for spreads, where Kalshi has one Market per Team for
 * each magnitude.
 */
function hasConsistentLines(markets: readonly MarketSelectorMarket[]): boolean {
  const marketType = markets[0]?.group.marketType;
  if (markets.some((market) => market.group.marketType !== marketType)) {
    return false;
  }
  if (marketType === PREDICT_MARKET_TYPES.SPREAD) {
    return true;
  }
  const lines = new Set(markets.map((market) => market.group.option.value));
  return lines.size === markets.length;
}

export type MarketLayoutCard =
  | { type: 'choice'; key: string; markets: readonly PredictMarket[] }
  | {
      type: 'marketSelector';
      key: string;
      marketType: PredictMarketType;
      markets: readonly PredictMarket[];
    }
  | { type: 'standard'; key: string; market: PredictMarket };

export interface MarketLayoutPeriod {
  /** Absent when the section's Markets have no subgroup. */
  key?: string;
  order: number;
  cards: readonly MarketLayoutCard[];
}

export interface MarketLayoutSection {
  key: string;
  order: number;
  /**
   * Contracts traded across the section's Markets (`PredictMarket.volume`),
   * as an unformatted decimal string. Absent when no Market has a volume.
   */
  volume?: string;
  periods: readonly MarketLayoutPeriod[];
}

export interface MarketLayoutTab {
  key: string;
  order: number;
  sections: readonly MarketLayoutSection[];
}

export interface MarketLayoutProjection {
  tabs: readonly MarketLayoutTab[];
  /** Cards for Markets without layout, in response order. */
  remainingCards: readonly MarketLayoutCard[];
}

interface IndexedMarket {
  market: PredictMarket;
  index: number;
}

interface Level<Key, Children> {
  key: Key;
  order: number;
  firstIndex: number;
  children: Children;
}

interface PeriodMarkets {
  groups: Map<string, IndexedMarket[]>;
  ungrouped: IndexedMarket[];
}

type PeriodLevel = Level<string | undefined, PeriodMarkets>;
type SectionLevel = Level<string, Map<string | undefined, PeriodLevel>>;
type TabLevel = Level<string, Map<string, SectionLevel>>;

/** The first order seen for a key wins, like the first position. */
function getLevel<Key, Children>(
  levels: Map<Key, Level<Key, Children>>,
  key: Key,
  order: number,
  index: number,
  createChildren: () => Children,
): Level<Key, Children> {
  const existing = levels.get(key);
  if (existing !== undefined) {
    return existing;
  }
  const level = { key, order, firstIndex: index, children: createChildren() };
  levels.set(key, level);
  return level;
}

const compareLevels = (
  left: Level<unknown, unknown>,
  right: Level<unknown, unknown>,
): number => left.order - right.order || left.firstIndex - right.firstIndex;

/** Like the API, a Market without a subgroup sorts as subgroup order -1. */
const UNGROUPED_PERIOD_ORDER = -1;

const compareByDisplayOrder = (
  left: IndexedMarket,
  right: IndexedMarket,
): number =>
  (left.market.group?.displayOrder ?? Number.MAX_SAFE_INTEGER) -
    (right.market.group?.displayOrder ?? Number.MAX_SAFE_INTEGER) ||
  left.index - right.index;

const toStandardCard = ({ market }: IndexedMarket): MarketLayoutCard => ({
  type: 'standard',
  key: `market:${market.id}`,
  market,
});

/** Undefined when the group can't make one card; its Markets stand alone. */
function toGroupCard(
  key: string,
  members: readonly IndexedMarket[],
): MarketLayoutCard | undefined {
  const markets = [...members]
    .sort(compareByDisplayOrder)
    .map(({ market }) => market);

  // One Market is enough: a single row is still a card.
  if (markets.every((market) => market.group?.groupType === 'choice')) {
    return { type: 'choice', key, markets };
  }

  const lines = markets.filter(isMarketSelectorMarket);
  if (lines.length === markets.length && hasConsistentLines(lines)) {
    return {
      type: 'marketSelector',
      key,
      marketType: lines[0].group.marketType,
      markets: lines,
    };
  }

  return undefined;
}

/** Cards in the order their first Market appears in the response. */
function toCards({ groups, ungrouped }: PeriodMarkets): MarketLayoutCard[] {
  const placed = ungrouped.map((member) => ({
    card: toStandardCard(member),
    position: member.index,
  }));

  for (const [key, members] of groups) {
    const card = toGroupCard(key, members);
    if (card === undefined) {
      placed.push(
        ...members.map((member) => ({
          card: toStandardCard(member),
          position: member.index,
        })),
      );
    } else {
      placed.push({ card, position: members[0].index });
    }
  }

  return placed
    .sort((left, right) => left.position - right.position)
    .map(({ card }) => card);
}

const marketsOfCard = (card: MarketLayoutCard): readonly PredictMarket[] =>
  card.type === 'standard' ? [card.market] : card.markets;

function sumSectionVolume(
  periods: readonly { cards: readonly MarketLayoutCard[] }[],
): string | undefined {
  let total: BigNumber | undefined;
  for (const period of periods) {
    for (const card of period.cards) {
      for (const market of marketsOfCard(card)) {
        const volume = parsePredictDecimal(market.volume);
        if (volume !== undefined) {
          total = (total ?? new BigNumber(0)).plus(volume);
        }
      }
    }
  }
  return total?.toFixed();
}

function toSection(section: SectionLevel): MarketLayoutSection {
  const periods = [...section.children.values()]
    .sort(compareLevels)
    .map((period) => ({
      ...(period.key === undefined ? {} : { key: period.key }),
      order: period.order,
      cards: toCards(period.children),
    }));
  const volume = sumSectionVolume(periods);
  return {
    key: section.key,
    order: section.order,
    ...(volume === undefined ? {} : { volume }),
    periods,
  };
}

const groupKeyOf = (market: PredictMarket): string | undefined => {
  const key = market.group?.key.trim();
  return key === undefined || key.length === 0 ? undefined : key;
};

/**
 * The first layout seen for each group key, so a group member that lost its
 * own layout still joins its group instead of splitting it.
 */
function getGroupLayouts(
  markets: readonly PredictMarket[],
): Map<string, PredictMarketLayout> {
  const layouts = new Map<string, PredictMarketLayout>();
  for (const market of markets) {
    const groupKey = groupKeyOf(market);
    if (
      market.layout !== undefined &&
      groupKey !== undefined &&
      !layouts.has(groupKey)
    ) {
      layouts.set(groupKey, market.layout);
    }
  }
  return layouts;
}

const addToGroup = (
  groups: Map<string, IndexedMarket[]>,
  key: string,
  member: IndexedMarket,
): void => {
  const members = groups.get(key) ?? [];
  members.push(member);
  groups.set(key, members);
};

/**
 * Projects an Event's Markets into tabs > sections > periods > cards, and
 * remaining cards for Markets without layout.
 * Every key the API sends is kept; the card type follows the group's shape:
 * a `choice` group, a `marketSelector` line picker (any `marketType` inside
 * layout, or total/spread outside layout), or a standard card for a Market
 * without a group or in a group that can't make one card. Which sections and
 * market types to render is the caller's call. A Market without layout joins
 * its group's layout when another member has one; otherwise it goes to
 * `remainingCards`.
 */
export function createMarketLayoutProjection(
  markets: readonly PredictMarket[],
): MarketLayoutProjection {
  const tabs = new Map<string, TabLevel>();
  const remaining: PeriodMarkets = { groups: new Map(), ungrouped: [] };
  const groupLayouts = getGroupLayouts(markets);

  markets.forEach((market, index) => {
    const groupKey = groupKeyOf(market);
    const layout =
      market.layout ??
      (groupKey === undefined ? undefined : groupLayouts.get(groupKey));
    if (layout === undefined) {
      if (groupKey !== undefined && isStandaloneLinePicker(market)) {
        addToGroup(remaining.groups, groupKey, { market, index });
      } else {
        remaining.ungrouped.push({ market, index });
      }
      return;
    }

    const tab = getLevel(
      tabs,
      layout.tab.key,
      layout.tab.order,
      index,
      () => new Map<string, SectionLevel>(),
    );
    const section = getLevel(
      tab.children,
      layout.section.key,
      layout.section.order,
      index,
      () => new Map<string | undefined, PeriodLevel>(),
    );
    const period = getLevel(
      section.children,
      layout.subgroup?.key,
      layout.subgroup?.order ?? UNGROUPED_PERIOD_ORDER,
      index,
      (): PeriodMarkets => ({ groups: new Map(), ungrouped: [] }),
    );

    if (groupKey === undefined) {
      period.children.ungrouped.push({ market, index });
      return;
    }
    addToGroup(period.children.groups, groupKey, { market, index });
  });

  return {
    tabs: [...tabs.values()].sort(compareLevels).map((tab) => ({
      key: tab.key,
      order: tab.order,
      sections: [...tab.children.values()].sort(compareLevels).map(toSection),
    })),
    remainingCards: toCards(remaining),
  };
}

/**
 * The first Market the Event screen lists: the first card of the first layout
 * tab when any Market has layout, else the first remaining card.
 */
export function getFirstProjectedMarket(
  markets: readonly PredictMarket[],
): PredictMarket | undefined {
  if (markets.length <= 1) {
    return markets[0];
  }
  const { tabs, remainingCards } = createMarketLayoutProjection(markets);
  const firstCard =
    tabs[0]?.sections[0]?.periods[0]?.cards[0] ?? remainingCards[0];
  return (firstCard ? marketsOfCard(firstCard)[0] : undefined) ?? markets[0];
}

/**
 * True when both lists describe the same tabs, groups, and order.
 * A live quote keeps `layout` and `group` by reference, so a price or volume
 * tick stays true. A new group or layout object does not, and the caller
 * rebuilds.
 */
function marketsShareProjectionStructure(
  previous: readonly PredictMarket[],
  next: readonly PredictMarket[],
): boolean {
  if (previous === next) {
    return true;
  }
  if (previous.length !== next.length) {
    return false;
  }
  for (let index = 0; index < next.length; index += 1) {
    const before = previous[index];
    const after = next[index];
    if (before === after) {
      continue;
    }
    if (
      before.id !== after.id ||
      before.layout !== after.layout ||
      before.group !== after.group
    ) {
      return false;
    }
  }
  return true;
}

function mapPreservingIdentity<Item>(
  items: readonly Item[],
  mapItem: (item: Item) => Item,
): readonly Item[] {
  let changed = false;
  const next = items.map((item) => {
    const mapped = mapItem(item);
    if (mapped !== item) {
      changed = true;
    }
    return mapped;
  });
  return changed ? next : items;
}

const replaceMarketInCard = (
  card: MarketLayoutCard,
  replace: (market: PredictMarket) => PredictMarket,
): MarketLayoutCard => {
  if (card.type === 'standard') {
    const market = replace(card.market);
    return market === card.market ? card : { ...card, market };
  }

  const markets = mapPreservingIdentity(card.markets, replace);
  return markets === card.markets ? card : { ...card, markets };
};

const sectionWithVolume = (
  section: MarketLayoutSection,
  periods: MarketLayoutSection['periods'],
  volume: string | undefined,
): MarketLayoutSection => {
  if (periods === section.periods && volume === section.volume) {
    return section;
  }
  if (volume === undefined) {
    const { volume: _volume, ...withoutVolume } = section;
    return periods === section.periods
      ? withoutVolume
      : { ...withoutVolume, periods };
  }
  return { ...section, periods, volume };
};

/**
 * Swaps in the latest Market objects when a quote changed prices or volume
 * and the layout did not. Cards, sections, and tabs the quote did not touch
 * keep their identity so a list row can skip rendering. Anything that could
 * move a Market between cards rebuilds from scratch.
 */
export function refreshMarketLayoutProjection(
  previousMarkets: readonly PredictMarket[],
  previousProjection: MarketLayoutProjection,
  nextMarkets: readonly PredictMarket[],
): MarketLayoutProjection {
  if (
    previousMarkets === nextMarkets ||
    !marketsShareProjectionStructure(previousMarkets, nextMarkets)
  ) {
    return previousMarkets === nextMarkets
      ? previousProjection
      : createMarketLayoutProjection(nextMarkets);
  }

  const replacements = new Map<PredictMarket, PredictMarket>();
  const volumeChangedIds = new Set<PredictMarket['id']>();
  for (let index = 0; index < nextMarkets.length; index += 1) {
    const before = previousMarkets[index];
    const after = nextMarkets[index];
    if (before === after) {
      continue;
    }
    replacements.set(before, after);
    if (before.volume !== after.volume) {
      volumeChangedIds.add(after.id);
    }
  }
  if (replacements.size === 0) {
    return previousProjection;
  }

  const replace = (market: PredictMarket): PredictMarket =>
    replacements.get(market) ?? market;
  const touchesVolume = (periods: MarketLayoutSection['periods']): boolean =>
    volumeChangedIds.size > 0 &&
    periods.some((period) =>
      period.cards.some((card) =>
        marketsOfCard(card).some((market) => volumeChangedIds.has(market.id)),
      ),
    );

  const replaceCard = (card: MarketLayoutCard): MarketLayoutCard =>
    replaceMarketInCard(card, replace);

  const tabs = mapPreservingIdentity(previousProjection.tabs, (tab) => {
    const sections = mapPreservingIdentity(tab.sections, (section) => {
      const periods = mapPreservingIdentity(section.periods, (period) => {
        const cards = mapPreservingIdentity(period.cards, replaceCard);
        return cards === period.cards ? period : { ...period, cards };
      });
      const volumeDirty = touchesVolume(periods);
      if (periods === section.periods && !volumeDirty) {
        return section;
      }
      const volume = volumeDirty ? sumSectionVolume(periods) : section.volume;
      return sectionWithVolume(section, periods, volume);
    });
    return sections === tab.sections ? tab : { ...tab, sections };
  });

  const remainingCards = mapPreservingIdentity(
    previousProjection.remainingCards,
    replaceCard,
  );

  if (
    tabs === previousProjection.tabs &&
    remainingCards === previousProjection.remainingCards
  ) {
    return previousProjection;
  }
  return { tabs, remainingCards };
}
