import React, {
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { ScrollView } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import {
  Box,
  SectionDivider,
  SectionHeader,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../../../locales/i18n';
import {
  useNetworkTier,
  type NetworkTier,
} from '../../../../../../hooks/useNetworkTier';
import { getHardwareTier } from '../../../../../../util/deviceCapability';
// eslint-disable-next-line import-x/no-restricted-paths -- TODO(ADR-0020): route-isolation backlog; the Polymarket section uses the same id
import { WalletViewSelectorsIDs } from '../../../../../Views/Wallet/WalletView.testIds';
import ViewMoreCard from '../../../../../Views/Homepage/components/ViewMoreCard';
import { PredictEventValues } from '../../../analytics';
import {
  canPerformVenueAction,
  useVenueCapabilities,
  type PredictVenueCapabilities,
} from '../../../capabilities';
import {
  PredictEventCard,
  type PredictEventCardProps,
} from '../../../events/cards';
import { useEventsWithLiveData } from '../../../hooks/useEventsWithLiveData';
import { useNextVenueId } from '../../../implementation';
import {
  createNextPredictEventRef,
  usePredictEntryActions,
  type PredictNextVenue,
} from '../../../navigation/entry';
import { usePredictOrderFlow } from '../../../views/PredictOrderFlow';
import type {
  PredictEvent,
  PredictMarket,
  PredictOutcome,
  PredictVenueId,
} from '../../../types';
import { PredictHomeSectionTestIds } from '../../PredictHomeSection.testIds';
import {
  HomeDiscoveryFeedReads,
  type HomeDiscoveryFeedRead,
} from './HomeDiscoveryFeedReads';
import {
  HOME_DISCOVERY_SLOT_IDS,
  getHomeDiscoveryEventsPerSlot,
  resolveHomeDiscoverySlots,
  type HomeDiscoverySlotId,
} from './homeDiscoverySlots';
import {
  HomeDiscoveryHostContext,
  type HomeDiscoveryHost,
  type HomeDiscoveryState,
} from './homeDiscoveryHost';

const ENTRY_POINT = PredictEventValues.ENTRY_POINT.HOME_SECTION;
const CARD_WIDTH_CLASS = 'w-[300px]';
const SKELETON_KEYS = ['first', 'second'] as const;
const LOADING: HomeDiscoveryState = {
  status: 'loading',
  isFetching: false,
};

/**
 * What the reads amount to. Discovery waits for every shown slot before
 * painting cards, so a slower Feed never reorders the carousel. A Feed that
 * failed with Events cached keeps them; one that failed with nothing cached
 * contributes nothing.
 */
const getDiscoveryState = (
  capabilities: PredictVenueCapabilities,
  slotCount: number,
  reads: readonly HomeDiscoveryFeedRead[],
  itemCount: number,
): HomeDiscoveryState => {
  if (capabilities.status === 'loading') return LOADING;
  if (capabilities.status === 'unavailable' || slotCount === 0) {
    return { status: 'hidden', reason: 'unsupported' };
  }
  if (reads.some((read) => read.isLoading)) {
    return {
      status: 'loading',
      isFetching: reads.some((read) => read.isFetching),
    };
  }
  if (itemCount > 0) return { status: 'ready', itemCount };
  return reads.every((read) => read.isError)
    ? { status: 'hidden', reason: 'error' }
    : { status: 'hidden', reason: 'empty' };
};

const isSameState = (a: HomeDiscoveryState, b: HomeDiscoveryState) => {
  if (a.status === 'ready' && b.status === 'ready') {
    return a.itemCount === b.itemCount;
  }
  if (a.status === 'hidden' && b.status === 'hidden') {
    return a.reason === b.reason;
  }
  if (a.status === 'loading' && b.status === 'loading') {
    return a.isFetching === b.isFetching;
  }
  return a.status === b.status;
};

interface DiscoveryEventCardProps {
  event: PredictEvent;
  onOpenEvent: (event: PredictEvent) => void;
  onOrder: PredictEventCardProps['onOrder'];
}

const DiscoveryEventCard = React.memo(
  ({ event, onOpenEvent, onOrder }: DiscoveryEventCardProps) => {
    const handlePress = useCallback(
      () => onOpenEvent(event),
      [event, onOpenEvent],
    );

    return (
      <Box className={`${CARD_WIDTH_CLASS} self-stretch`}>
        <PredictEventCard
          event={event}
          onPress={handlePress}
          onOrder={onOrder}
        />
      </Box>
    );
  },
);
DiscoveryEventCard.displayName = 'DiscoveryEventCard';

interface DiscoveryLiveCardsProps {
  venueId: PredictVenueId;
  events: readonly PredictEvent[];
  isLive: boolean;
  onOpenEvent: (event: PredictEvent) => void;
  onOrder: PredictEventCardProps['onOrder'];
}

const DiscoveryLiveCards = React.memo(
  ({
    venueId,
    events,
    isLive,
    onOpenEvent,
    onOrder,
  }: DiscoveryLiveCardsProps) => {
    const liveEvents = useEventsWithLiveData(venueId, events, {
      isVisible: isLive,
      marketScope: 'card',
    });

    return (
      <>
        {liveEvents.map((event) => (
          <DiscoveryEventCard
            key={event.id}
            event={event}
            onOpenEvent={onOpenEvent}
            onOrder={onOrder}
          />
        ))}
      </>
    );
  },
);
DiscoveryLiveCards.displayName = 'DiscoveryLiveCards';

interface DiscoveryCarouselProps {
  venueId: PredictVenueId;
  capabilities: PredictVenueCapabilities;
  /** The shown slots, in the order their Events render. */
  slotOrder: readonly HomeDiscoverySlotId[];
  reads: readonly HomeDiscoveryFeedRead[];
  networkTier: NetworkTier | null;
  host: HomeDiscoveryHost;
}

const DiscoveryCarousel = ({
  venueId,
  capabilities,
  slotOrder,
  reads,
  networkTier,
  host,
}: DiscoveryCarouselProps) => {
  const tw = useTailwind();
  const isFocused = useIsFocused();
  // Synchronous and uncached, so read once per mount.
  const [hardwareTier] = useState(getHardwareTier);
  const eventsPerSlot = getHomeDiscoveryEventsPerSlot(
    hardwareTier,
    networkTier,
  );
  const { openPredict } = usePredictEntryActions();
  const { openBuyOrder } = usePredictOrderFlow();
  const { onStateChange, isVisible } = host;

  const events = useMemo(
    () =>
      [...reads]
        .sort(
          (a, b) => slotOrder.indexOf(a.slotId) - slotOrder.indexOf(b.slotId),
        )
        .flatMap((read) => read.events.slice(0, eventsPerSlot)),
    [reads, slotOrder, eventsPerSlot],
  );
  const state = getDiscoveryState(
    capabilities,
    slotOrder.length,
    reads,
    events.length,
  );
  const stateRef = useRef<HomeDiscoveryState | null>(null);
  useEffect(() => {
    if (stateRef.current && isSameState(stateRef.current, state)) return;
    stateRef.current = state;
    onStateChange(state);
  }, [onStateChange, state]);

  const openHome = useCallback(() => {
    openPredict({ type: 'home', entryPoint: ENTRY_POINT });
  }, [openPredict]);

  const openEvent = useCallback(
    (event: PredictEvent) => {
      openPredict({
        type: 'event',
        // The resolver opens it only while its Venue is the Active Venue.
        eventRef: createNextPredictEventRef(
          event.venueId as PredictNextVenue,
          event.id,
        ),
        entryPoint: ENTRY_POINT,
        titleSnapshot: event.title,
        imageSnapshot: event.imageUrl,
      });
    },
    [openPredict],
  );

  const orderFromDiscovery = useCallback(
    (event: PredictEvent, market: PredictMarket, outcome: PredictOutcome) =>
      openBuyOrder(event, market, outcome, 'homepage_discovery_card'),
    [openBuyOrder],
  );
  const onOrder = canPerformVenueAction(capabilities, 'buy')
    ? orderFromDiscovery
    : undefined;

  if (state.status === 'hidden') {
    return null;
  }

  return (
    <Box paddingBottom={3} testID={PredictHomeSectionTestIds.DISCOVERY}>
      <SectionDivider />
      <SectionHeader
        title={strings('homepage.sections.predictions')}
        isInteractive
        onPress={openHome}
        testID={WalletViewSelectorsIDs.HOMEPAGE_SECTION_TITLE('predictions')}
      />
      {/* The row stretches each child to the tallest card. Each card's
          EventCard.Root grows to fill its wrapper, and the View more tile
          matches that height. */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={tw.style('px-4 gap-3')}
      >
        {state.status === 'loading' ? (
          SKELETON_KEYS.map((key) => (
            <Box
              key={key}
              className={`${CARD_WIDTH_CLASS} h-[180px] rounded-2xl bg-muted`}
              testID={PredictHomeSectionTestIds.DISCOVERY_CARD_SKELETON}
            />
          ))
        ) : (
          <>
            {/* Live prices and scores only for the cards on screen: once every
                slot has loaded, while the section is in view, the Homepage is
                focused, and the device is known to be online. */}
            <DiscoveryLiveCards
              venueId={venueId}
              events={events}
              isLive={isVisible && isFocused && networkTier !== 'NONE'}
              onOpenEvent={openEvent}
              onOrder={onOrder}
            />
            <ViewMoreCard
              onPress={openHome}
              className="w-[180px] self-stretch"
              testID={PredictHomeSectionTestIds.DISCOVERY_VIEW_MORE}
            />
          </>
        )}
      </ScrollView>
    </Box>
  );
};

interface DiscoveryProps {
  host: HomeDiscoveryHost;
  slotIds: readonly HomeDiscoverySlotId[];
}

const Discovery = ({ host, slotIds }: DiscoveryProps) => {
  const venueId = useNextVenueId();
  const capabilities = useVenueCapabilities(venueId);
  const networkTier = useNetworkTier();
  const slotFeeds = useMemo(
    () => resolveHomeDiscoverySlots(capabilities, slotIds),
    [capabilities, slotIds],
  );
  const slotOrder = useMemo(
    () => slotFeeds.map(({ sectionId }) => sectionId),
    [slotFeeds],
  );

  return (
    // No usable network means no fetch (device-capability UX matrix).
    <HomeDiscoveryFeedReads
      venueId={venueId}
      slotFeeds={slotFeeds}
      isEnabled={networkTier !== 'NONE'}
    >
      {(reads) => (
        <DiscoveryCarousel
          venueId={venueId}
          capabilities={capabilities}
          slotOrder={slotOrder}
          reads={reads}
          networkTier={networkTier}
          host={host}
        />
      )}
    </HomeDiscoveryFeedReads>
  );
};

const renderNothing = () => null;

/**
 * Starts discovery's catalog and Feed reads for the Venue's default slots
 * without rendering anything, so discovery is ready when it mounts. The
 * Homepage section renders it while open Positions load.
 */
export const HomeDiscoveryPrefetch = () => {
  const venueId = useNextVenueId();
  const capabilities = useVenueCapabilities(venueId);
  const networkTier = useNetworkTier();
  const slotFeeds = useMemo(
    () => resolveHomeDiscoverySlots(capabilities),
    [capabilities],
  );

  return (
    <HomeDiscoveryFeedReads
      venueId={venueId}
      slotFeeds={slotFeeds}
      isEnabled={networkTier !== 'NONE'}
    >
      {renderNothing}
    </HomeDiscoveryFeedReads>
  );
};

export interface NextHomeDiscoveryProps {
  /**
   * The slots to show, when a UI Slots assignment names them. Defaults to
   * every slot; either way only the ones the Venue supports render, and an
   * assignment the Venue supports none of falls back to the default.
   */
  slotIds?: readonly HomeDiscoverySlotId[];
}

/**
 * Predictions discovery for a next Venue: the Polymarket section's trending
 * carousel layout (header, horizontal cards, View more), filled with the
 * Events of each Homepage slot the Venue's descriptor supports. Card presses
 * open the Event through a Predict intent; outcome presses open the Order
 * flow for the Event's Venue. Renders nothing outside a Homepage section.
 */
export const NextHomeDiscovery = ({
  slotIds = HOME_DISCOVERY_SLOT_IDS,
}: NextHomeDiscoveryProps) => {
  const host = useContext(HomeDiscoveryHostContext);
  return host ? <Discovery host={host} slotIds={slotIds} /> : null;
};
