import type { PredictLinkAttribution } from '../../../analytics';
import type { PredictConfiguredVenue } from '../../../implementation';
import type { PredictEntityId } from '../../../types';
import {
  createLegacyPredictEventRef,
  createNextPredictEventRef,
} from '../eventRef';
import type { PredictIntent, PredictLinkEntryPoint } from '../intents';

/**
 * A V1 Predict link, parsed into the intent it opens. Predict owns the
 * parse because only Predict mints Event references.
 */
export interface PredictLink {
  /**
   * The Venue the link names with `venue=`, or `null` when it names none.
   * An unmarked link is a V1 Polymarket link: its entity identifiers are
   * Polymarket's. The Venue is never guessed from an identifier.
   */
  venue: PredictConfiguredVenue | null;
  /**
   * What the link opens, or `null` when it names nothing this build can
   * open: an unknown `venue`, or a Kalshi `market` ticker (there is no
   * market-to-Event lookup). Either opens the bounded not-found.
   */
  intent: PredictIntent | null;
}

const LINK_VENUES: readonly PredictConfiguredVenue[] = ['polymarket', 'kalshi'];

const isLinkVenue = (value: string): value is PredictConfiguredVenue =>
  (LINK_VENUES as readonly string[]).includes(value);

/** Everything after the first `?`, up to the next one, as before. */
const readQuery = (predictPath: string): URLSearchParams =>
  new URLSearchParams(
    predictPath.includes('?') ? predictPath.split('?')[1] : '',
  );

const nonEmpty = (value: string | null | undefined): string | undefined =>
  value || undefined;

/**
 * The link's origin (`deeplink` when it has none), with `_<utm_source>`
 * appended when the link carries a different `utm_source`. Unchanged from
 * the pre-intent handler, so dashboards keep their values.
 */
const toEntryPoint = (
  origin: string | undefined,
  utmSource: string | undefined,
): PredictLinkEntryPoint => {
  const base = origin || 'deeplink';
  return (
    utmSource && utmSource !== base ? `${base}_${utmSource}` : base
  ) as PredictLinkEntryPoint;
};

/** What every intent a link opens carries about where it came from. */
interface PredictLinkEntry {
  entryPoint: PredictLinkEntryPoint;
  link: PredictLinkAttribution;
}

const polymarketEvent = (
  marketId: string,
  from: PredictLinkEntry,
): PredictIntent => ({
  type: 'event',
  eventRef: createLegacyPredictEventRef({ marketId, providerId: 'polymarket' }),
  ...from,
});

/** Today's Polymarket vocabulary: `market`/`marketId`, else list params. */
const parsePolymarketIntent = (
  params: URLSearchParams,
  from: PredictLinkEntry,
): PredictIntent => {
  const marketId =
    nonEmpty(params.get('market')) ?? nonEmpty(params.get('marketId'));
  if (marketId) {
    return polymarketEvent(marketId, from);
  }
  return {
    type: 'linkList',
    feed: nonEmpty(params.get('feed')?.toLowerCase()),
    tab: nonEmpty(params.get('tab')?.toLowerCase()),
    filter: nonEmpty(params.get('filter')?.toLowerCase()),
    query: nonEmpty(params.get('query')) ?? nonEmpty(params.get('q')),
    ...from,
  };
};

/**
 * `event` (case kept), else `feed` (+ `tab`, lowercased), else Home. A
 * `market` is not found.
 */
const parseKalshiIntent = (
  params: URLSearchParams,
  from: PredictLinkEntry,
): PredictIntent | null => {
  const eventId = nonEmpty(params.get('event'));
  if (eventId) {
    return {
      type: 'event',
      eventRef: createNextPredictEventRef('kalshi', eventId as PredictEntityId),
      ...from,
    };
  }
  if (nonEmpty(params.get('market')) || nonEmpty(params.get('marketId'))) {
    return null;
  }
  // Feed Screen and tab IDs are client-owned and lowercase, read as the
  // Polymarket vocabulary reads them. Event tickers keep their case.
  const feedScreenId = nonEmpty(params.get('feed')?.toLowerCase());
  if (feedScreenId) {
    return {
      type: 'feedScreen',
      feedScreenId,
      tabId: nonEmpty(params.get('tab')?.toLowerCase()),
      ...from,
    };
  }
  return { type: 'home', ...from };
};

/**
 * Parses a V1 Predict link: the part of the URL after `/predict`. Pure; it
 * reads no state and looks nothing up.
 *
 * No `venue` is a V1 Polymarket link, read exactly as before.
 * `venue=polymarket` takes the same vocabulary, and also reads `event` as the
 * Polymarket market ID. `venue=kalshi` takes `event=<ticker>`,
 * `feed=<Feed Screen>` (+ `tab`), or nothing for Home. Any other `venue`
 * opens nothing (not found).
 *
 * Every intent carries the link's entry point, which holds its `utm_source`,
 * and its `link` attribution: the origin and the link's own UTM tags.
 */
export const parsePredictLink = ({
  predictPath,
  origin,
}: {
  predictPath: string;
  origin?: string;
}): PredictLink => {
  const params = readQuery(predictPath);
  const utmSource = nonEmpty(params.get('utm_source'));
  const utmMedium = nonEmpty(params.get('utm_medium'));
  const utmCampaign = nonEmpty(params.get('utm_campaign'));
  const from: PredictLinkEntry = {
    entryPoint: toEntryPoint(origin, utmSource),
    link: {
      origin: nonEmpty(origin) ?? 'deeplink',
      ...(utmSource ? { utmSource } : {}),
      ...(utmMedium ? { utmMedium } : {}),
      ...(utmCampaign ? { utmCampaign } : {}),
    },
  };
  const marker = params.get('venue')?.toLowerCase();

  if (!marker) {
    return { venue: null, intent: parsePolymarketIntent(params, from) };
  }
  if (!isLinkVenue(marker)) {
    return { venue: null, intent: null };
  }
  if (marker === 'polymarket') {
    const eventId = nonEmpty(params.get('event'));
    return {
      venue: marker,
      intent: eventId
        ? polymarketEvent(eventId, from)
        : parsePolymarketIntent(params, from),
    };
  }
  return { venue: marker, intent: parseKalshiIntent(params, from) };
};
