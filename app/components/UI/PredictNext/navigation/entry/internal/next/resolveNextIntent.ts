import type { NavigatorScreenParams } from '@react-navigation/native';
import {
  toPredictVisitEntry,
  type PredictVisitEntry,
} from '../../../../analytics/visitEntry';
import type { PredictVenueId } from '../../../../types';
import type { PredictRootScreenParamList } from '../../../appRoutes';
import { PredictNextRoutes } from '../../../routes';
import { readPredictEventRef } from '../../eventRef';
import type { PredictIntent } from '../../intents';
import {
  ready,
  unavailable,
  type PredictIntentResolution,
} from '../../targets';

const FEED_SCREEN_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/**
 * A PredictNext screen, with the visit entry on the root route: it stays
 * there while the visit moves between PredictNext screens.
 */
const predictScreen = (
  params: NavigatorScreenParams<PredictRootScreenParamList>,
  predictEntry: PredictVisitEntry,
): PredictIntentResolution =>
  ready({ kind: 'predict', params: { ...params, predictEntry } });

/**
 * The PredictNext branch: PredictNext routes, each carrying the Active
 * Venue. Feeds open Home, where the Venue's own sections are; a Venue's
 * Feed Screens are not named by legacy feed categories. Funding has no
 * PredictNext implementation yet, so it is unsupported and its entry hides.
 */
export const resolveNextIntent = (
  intent: PredictIntent,
  venueId: PredictVenueId,
): PredictIntentResolution => {
  switch (intent.type) {
    // A V1 link's list parameters (`linkList`) name Polymarket feeds and
    // tabs, which a PredictNext Venue does not have, so they open Home too.
    case 'home':
    case 'feed':
    case 'linkList':
      return predictScreen(
        { screen: PredictNextRoutes.HOME },
        toPredictVisitEntry(intent),
      );
    case 'sport':
      return resolveNextIntent(
        intent.sport.screen && FEED_SCREEN_ID.test(intent.sport.screen)
          ? {
              type: 'feedScreen',
              feedScreenId: intent.sport.screen,
              entryPoint: intent.entryPoint,
            }
          : { type: 'home', entryPoint: intent.entryPoint },
        venueId,
      );
    case 'event': {
      const eventRef = readPredictEventRef(intent.eventRef);
      if (eventRef.implementation !== 'next' || eventRef.venue !== venueId) {
        return unavailable('venueMismatch');
      }
      return predictScreen(
        {
          screen: PredictNextRoutes.EVENT,
          params: {
            venueId,
            eventId: eventRef.eventId,
            titleSnapshot: intent.titleSnapshot ?? '',
          },
        },
        toPredictVisitEntry(intent),
      );
    }
    case 'portfolio':
      return predictScreen(
        {
          screen: PredictNextRoutes.PORTFOLIO,
          params: intent.tab
            ? { venueId, initialTab: intent.tab }
            : { venueId },
        },
        toPredictVisitEntry(intent),
      );
    // The Venue catalog owns its Feed Screens and loads asynchronously, so a
    // link is not checked against it here: the Feed Screen shows its own
    // unavailable state once the catalog lacks the screen. Only an ID no
    // catalog can serve (screen IDs are kebab-case) is refused.
    case 'feedScreen':
      if (!FEED_SCREEN_ID.test(intent.feedScreenId)) {
        return unavailable('notFound');
      }
      return predictScreen(
        {
          screen: PredictNextRoutes.FEED,
          params: {
            venueId,
            feedScreenId: intent.feedScreenId,
            ...(intent.tabId ? { selectedTabId: intent.tabId } : {}),
          },
        },
        toPredictVisitEntry(intent),
      );
    case 'addFunds':
      return unavailable('unsupported');
  }
};
