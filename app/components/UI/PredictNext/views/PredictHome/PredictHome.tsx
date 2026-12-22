import React, { useCallback, useMemo, useRef } from 'react';
import { type LayoutChangeEvent } from 'react-native';
import { useIsFocused, useNavigation } from '@react-navigation/native';
import { useSelector } from 'react-redux';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import {
  Box,
  FontFamily,
  SectionDivider,
  Text,
  TextVariant,
  useHeaderStandardAnimated,
} from '@metamask/design-system-react-native';
import Reanimated from 'react-native-reanimated';
import { useHeaderGlassInset } from '../../../../../component-library/components-temp/HeaderGlass';
import HeaderStandardAnimatedGlass from '../../../../../component-library/components-temp/HeaderStandardAnimatedGlass';
import { selectPredictBrandRefreshEnabled } from '../../../../../selectors/featureFlagController/predictBrandRefresh';
import { useNetworkTier } from '../../../../../hooks/useNetworkTier';
import { usePredictNextMeasurement } from '../../hooks/usePredictNextMeasurement';
import { useEventsWithLiveData } from '../../hooks/useEventsWithLiveData';
import { usePortfolioSummary } from '../../hooks/usePortfolioSummary';
import { getFeedScreen, type FeedScreenId } from '../../navigation/feedScreens';
import {
  canPerformVenueAction,
  isVenueSearchSupported,
  useVenueCapabilities,
  type PredictVenueCapabilities,
} from '../../capabilities';
import { useLiveWindowAllowed } from '../../events/window/useLiveWindowAllowed';
import { isUpDownCardEvent } from '../../events/window/useLiveWindowEvents';
import { useUpDownEnabled } from '../../events/window/useUpDownEnabled';
import { useNextVenueId } from '../../implementation';
import { getHomeSectionFeedKeys } from '../../contracts/v1/venueCatalog';
import {
  usePredictNextDepositAvailable,
  usePredictWithdrawAvailable,
} from '../../funding';
import { PredictNextRoutes } from '../../navigation/routes';
import type { PredictNextStackParamList } from '../../navigation/types';
import { usePredictOrderFlow } from '../PredictOrderFlow';
import {
  DepositStatusLine,
  usePredictDepositLauncher,
} from '../PredictDeposit';
import type {
  PredictEvent,
  PredictHomeSection,
  PredictMarket,
  PredictOutcome,
  PredictVenueId,
} from '../../types';
import { TraceName } from '../../../../../util/trace';
import { KALSHI_VENUE_ID } from '../../adapters/remote/KalshiRemoteAdapter';
import { KalshiUserDebugPanel } from '../../components/KalshiUserDebugPanel';
import { useHomeKalshiActivationStatus } from '../../walletActivation';
import { usePredictAccountReadiness } from '../../accountReadiness';
import { useVenueActionGuard } from '../../venueRestrictions';
import { HomeBalanceSlot } from './internal/HomeBalanceSlot';
import {
  getHomeBalanceState,
  getHomePortfolioMode,
  holdsFunds,
} from './internal/homePortfolioMode';
import { FeedPreviewSection } from './internal/FeedPreviewSection';
import { HomeCategoriesSection } from './internal/HomeCategoriesSection';
import { resolveHomeCategories } from './internal/homeCategories';
import {
  filterHomeSectionsForUpDown,
  getHomeSectionTitle,
  planHomeFeedReads,
  splitLiveHomeSections,
  type HomeFeedReadPlan,
  type HomeSections,
  type HomeSectionView,
} from './internal/homeSections';
import {
  HomeFeedReads,
  type HomeFeedPoll,
  type HomeFeedRead,
} from './internal/HomeFeedReads';
import { useHomeReadSize } from './internal/useHomeReadSize';
import { useHomeSections } from './internal/useHomeSections';
import { useLiveNowPollInterval } from './internal/useLiveNowPollInterval';
import { HomeGamesError } from './internal/HomeGamesError';
import { HomeHeaderActions } from './internal/HomeHeaderActions';
import { HomeSectionsStatus } from './internal/HomeSectionsStatus';
import { HomeSportsSection } from './internal/HomeSportsSection';
import {
  HomeTrendingSection,
  LIVE_NOW_TITLE,
} from './internal/HomeTrendingSection';
import { PortfolioActions } from './internal/PortfolioActions';
import { useOpenPositionCount } from './internal/useOpenPositionCount';
import { useVisibleSections } from './internal/useVisibleSections';
import { PredictHomeTestIds } from './PredictHome.testIds';
import { strings } from '../../../../../../locales/i18n';
import { GetStartedBanner } from './internal/GetStartedBanner';
import {
  getHomeSectionProperties,
  getRenderedHomeSections,
  useHomeSectionViews,
  useHomeViewed,
  useTrackFeedInteraction,
} from './internal/useHomeAnalytics';
const NO_SECTIONS: readonly PredictHomeSection[] = [];

interface PredictHomeViewProps {
  venueId: PredictVenueId;
  /** Whether this Venue shows live Up/Down windows in Live now. */
  isUpDownEnabled: boolean;
  capabilities: PredictVenueCapabilities;
  /** The catalog's Home sections, in display order. */
  sections: readonly PredictHomeSection[];
  /** One read per entry of Home's read plan. */
  reads: readonly HomeFeedRead[];
  /** Whether Home reads and shows short lists (see `useHomeReadSize`). */
  isConstrained: boolean;
}

interface HomeLiveSectionsProps {
  venueId: PredictVenueId;
  capabilities: PredictVenueCapabilities;
  home: HomeSections<HomeFeedRead>;
  visibleKeys: readonly string[];
  onSectionLayout: (key: string) => (event: LayoutChangeEvent) => void;
}

/**
 * Owns Home's live-data subscription and section list so live quote and game
 * ticks stay below the header, balance, and portfolio actions. Returns a
 * fragment so every section remains a direct child of the content wrapper
 * measured by `useVisibleSections`.
 */
const HomeLiveSectionsComponent = ({
  venueId,
  capabilities,
  home,
  visibleKeys,
  onSectionLayout,
}: HomeLiveSectionsProps) => {
  const navigation =
    useNavigation<NativeStackNavigationProp<PredictNextStackParamList>>();
  const isFocused = useIsFocused();
  const trackFeedInteraction = useTrackFeedInteraction();
  const canBuy = canPerformVenueAction(capabilities, 'buy');
  const { failedGamesReads } = home;
  const retryFailedGamesReads = useCallback(
    () => failedGamesReads.forEach((read) => read.refetch()),
    [failedGamesReads],
  );
  // Only the Events Home shows are watched. A read can hold more, such as
  // the NCAAF Games Trending leaves out.
  const shownEvents = useMemo(
    () =>
      home.sections.flatMap((section) =>
        'events' in section ? section.events : [],
      ),
    [home],
  );
  // Section-level visibility: every Event of a section that overlaps the
  // viewport is watched; a section scrolled fully out releases its Events.
  // Up/Down cards take live odds only where the device allows their index
  // watch too (`useLiveWindowAllowed`).
  const isLiveWindowAllowed = useLiveWindowAllowed();
  const visibleEventIds = useMemo(
    () =>
      home.sections.flatMap((section) =>
        'events' in section && visibleKeys.includes(section.key)
          ? section.events
              .filter(
                (event) => isLiveWindowAllowed || !isUpDownCardEvent(event),
              )
              .map((event) => event.id)
          : [],
      ),
    [visibleKeys, home, isLiveWindowAllowed],
  );
  const liveEvents = useEventsWithLiveData(venueId, shownEvents, {
    visibleEventIds,
    isVisible: isFocused,
    marketScope: 'card',
  });
  const previousLiveSectionsRef = useRef<
    readonly HomeSectionView<HomeFeedRead>[]
  >([]);
  // Splits the live Events back into the sections in order, keeping unchanged
  // sections and their event arrays by reference so memoized sections bail out.
  const liveSections = useMemo(() => {
    const next = splitLiveHomeSections(
      previousLiveSectionsRef.current,
      home.sections,
      liveEvents,
    );
    previousLiveSectionsRef.current = next;
    return next;
  }, [home.sections, liveEvents]);
  // Handlers per section key, stable across live updates so memoized
  // sections and cards keep their props. They read the latest sections.
  const liveSectionsRef = useRef(liveSections);
  liveSectionsRef.current = liveSections;
  const findSection = useCallback(
    (key: string) =>
      liveSectionsRef.current.find((section) => section.key === key),
    [],
  );

  const openFeedScreen = useCallback(
    (feedScreenId: FeedScreenId) =>
      navigation.navigate(PredictNextRoutes.FEED, {
        venueId,
        feedScreenId,
      }),
    [navigation, venueId],
  );
  // A header opens its section's Feed Screen only while the Venue catalog has
  // it with a tab the Venue serves. Cached per screen ID so memoized sections
  // keep a stable `onOpen` prop across live updates.
  const openScreenHandlers = useMemo(() => {
    const handlers = new Map<FeedScreenId, () => void>();
    if (capabilities.status !== 'ready') {
      return handlers;
    }
    for (const { id } of capabilities.descriptor.screens) {
      if (getFeedScreen(id, capabilities)) {
        handlers.set(id, () => openFeedScreen(id));
      }
    }
    return handlers;
  }, [capabilities, openFeedScreen]);
  const seeAllHandlersRef = useRef(new Map<string, () => void>());
  const openableScreen = (
    section: HomeSectionView<HomeFeedRead> & { screen?: FeedScreenId },
  ) => {
    const { screen, key } = section;
    const open =
      screen === undefined ? undefined : openScreenHandlers.get(screen);
    if (!open || screen === undefined) {
      return undefined;
    }
    const cacheKey = `${key}|${screen}`;
    const cached = seeAllHandlersRef.current.get(cacheKey);
    if (cached) {
      return cached;
    }
    const handler = () => {
      const current = findSection(key);
      trackFeedInteraction('see_all_clicked', {
        ...(current ? getHomeSectionProperties(current) : { section_id: key }),
        feed_screen_id: screen,
      });
      openScreenHandlers.get(screen)?.();
    };
    seeAllHandlersRef.current.set(cacheKey, handler);
    return handler;
  };
  const categories = useMemo(
    () => resolveHomeCategories(capabilities),
    [capabilities],
  );
  const openCategory = useCallback(
    (categoryId: string) => {
      const position = categories.findIndex(({ id }) => id === categoryId);
      const category = categories[position];
      if (category) {
        trackFeedInteraction('category_selected', {
          section_id: 'categories',
          section_kind: 'categories',
          category_feed_id: category.id,
          feed_screen_id: category.feedScreenId,
          tab_id: category.tabId,
          item_position: position,
        });
        navigation.navigate(PredictNextRoutes.FEED, {
          venueId,
          feedScreenId: category.feedScreenId,
          selectedTabId: category.tabId,
          categoryFeedId: category.id,
        });
      }
    },
    [categories, navigation, trackFeedInteraction, venueId],
  );
  const handleTrendingPage = useCallback(
    (page: number) => {
      const section = liveSectionsRef.current.find(
        ({ kind }) => kind === 'trending',
      );
      trackFeedInteraction('carousel_paged', {
        ...(section ? getHomeSectionProperties(section) : {}),
        item_position: page,
      });
    },
    [trackFeedInteraction],
  );
  const retryHandlersRef = useRef(new Map<string, () => void>());
  const retrySection = (key: string) => {
    const cached = retryHandlersRef.current.get(key);
    if (cached) {
      return cached;
    }
    const handler = () => {
      const section = findSection(key);
      trackFeedInteraction('retry_clicked', {
        ...(section ? getHomeSectionProperties(section) : { section_id: key }),
        retry_target: 'feed',
      });
      if (section?.kind === 'feed-preview') {
        section.read?.refetch();
      }
    };
    retryHandlersRef.current.set(key, handler);
    return handler;
  };
  const handleGamesRetry = useCallback(() => {
    trackFeedInteraction('retry_clicked', { retry_target: 'games' });
    retryFailedGamesReads();
  }, [retryFailedGamesReads, trackFeedInteraction]);
  const { openBuyOrder } = usePredictOrderFlow();
  const orderFromTrending = useCallback(
    (event: PredictEvent, market: PredictMarket, outcome: PredictOutcome) =>
      openBuyOrder(event, market, outcome, 'home_trending_card'),
    [openBuyOrder],
  );
  const orderFromGames = useCallback(
    (event: PredictEvent, market: PredictMarket, outcome: PredictOutcome) =>
      openBuyOrder(event, market, outcome, 'home_games_card'),
    [openBuyOrder],
  );
  const orderFromFeedPreview = useCallback(
    (event: PredictEvent, market: PredictMarket, outcome: PredictOutcome) =>
      openBuyOrder(event, market, outcome, 'feed_preview_card'),
    [openBuyOrder],
  );
  const openEvent = useCallback(
    (event: PredictEvent) =>
      navigation.navigate(PredictNextRoutes.EVENT, {
        venueId: event.venueId,
        eventId: event.id,
        titleSnapshot: event.title,
      }),
    [navigation],
  );
  const openEventHandlersRef = useRef(
    new Map<string, (event: PredictEvent) => void>(),
  );
  const openSectionEvent = (key: string) => {
    const cached = openEventHandlersRef.current.get(key);
    if (cached) {
      return cached;
    }
    const handler = (event: PredictEvent) => {
      const section = findSection(key);
      if (section) {
        trackFeedInteraction('section_item_clicked', {
          ...getHomeSectionProperties(section),
          item_position:
            'events' in section
              ? section.events.findIndex(({ id }) => id === event.id)
              : undefined,
          event_id: event.id,
        });
      }
      openEvent(event);
    };
    openEventHandlersRef.current.set(key, handler);
    return handler;
  };

  const renderSection = (section: HomeSectionView<HomeFeedRead>) => {
    switch (section.kind) {
      case 'trending':
        return (
          <HomeTrendingSection
            key={section.key}
            title={section.title}
            events={section.events}
            isLoading={section.isLoading}
            onOpen={openableScreen(section)}
            onOpenEvent={openSectionEvent(section.key)}
            onOrder={canBuy ? orderFromTrending : undefined}
            onLayout={onSectionLayout(section.key)}
            onPageChange={handleTrendingPage}
          />
        );
      case 'games-row':
        return (
          <HomeSportsSection
            key={section.key}
            id={section.id}
            title={getHomeSectionTitle(section.id, section.title)}
            events={section.events}
            isLoading={section.isLoading}
            onOpen={openableScreen(section)}
            onOpenEvent={openSectionEvent(section.key)}
            onOrder={canBuy ? orderFromGames : undefined}
            onLayout={onSectionLayout(section.key)}
          />
        );
      case 'categories':
        return (
          <HomeCategoriesSection
            key={section.key}
            categories={categories}
            onSelect={openCategory}
            onLayout={onSectionLayout(section.key)}
          />
        );
      case 'feed-preview': {
        const { read } = section;
        return read ? (
          <FeedPreviewSection
            key={section.key}
            sectionId={section.id}
            onLayout={onSectionLayout(section.key)}
            title={getHomeSectionTitle(section.id, section.title)}
            limit={section.limit}
            events={section.events}
            isLoading={read.isLoading}
            isError={read.isError}
            onOpen={openableScreen(section)}
            onOpenEvent={openSectionEvent(section.key)}
            onOrder={canBuy ? orderFromFeedPreview : undefined}
            onRetry={retrySection(section.key)}
          />
        ) : null;
      }
      default:
        return null;
    }
  };
  // Whether a section renders content. Trending, games rows and Categories
  // return null when empty; feed-preview returns null when its read is missing.
  const isSectionVisible = (
    section: HomeSectionView<HomeFeedRead>,
  ): boolean => {
    switch (section.kind) {
      case 'feed-preview':
        return section.read !== undefined;
      case 'categories':
        return categories.length > 0;
      default:
        return section.isLoading || section.events.length > 0;
    }
  };
  // Trending, a games row and Categories render nothing when empty, so a
  // layout of only those, out of season, would otherwise leave Home blank below
  // the actions.
  const hasVisibleSection = liveSections.some(isSectionVisible);

  // section_viewed: a section on screen with content, once per Home visit.
  const renderedKeys = getRenderedHomeSections(
    liveSections,
    categories.length > 0,
  );
  const viewedKeysCandidate = visibleKeys.filter((key) =>
    renderedKeys.includes(key),
  );
  const viewedKeysId = viewedKeysCandidate.join('|');
  const viewableKeys = useMemo(
    () => (viewedKeysId ? viewedKeysId.split('|') : []),
    [viewedKeysId],
  );
  const handleSectionViewed = useCallback(
    (key: string) => {
      const section = findSection(key);
      trackFeedInteraction(
        'section_viewed',
        section ? getHomeSectionProperties(section) : { section_id: key },
      );
    },
    [findSection, trackFeedInteraction],
  );
  useHomeSectionViews(viewableKeys, handleSectionViewed);
  // The games error sits under the last section that reads Games, where the
  // Trending and Sports rows it stands for would be.
  const gamesErrorAfter = liveSections.reduce(
    (last, section, index) =>
      section.kind === 'trending' || section.kind === 'games-row'
        ? index
        : last,
    -1,
  );
  // Collect only the blocks that actually render so SectionDivider sits
  // between PortfolioActions and the first visible block, and strictly
  // between adjacent visible blocks. The stack gap alone separates Live now
  // from Categories and Categories from the next block.
  const visibleItems: {
    key: string;
    kind: HomeSectionView<HomeFeedRead>['kind'] | 'live-now' | 'games-error';
    node: React.ReactNode;
  }[] = [];
  liveSections.forEach((section, index) => {
    if (isSectionVisible(section)) {
      const node = renderSection(section);
      if (node !== null) {
        const kind =
          section.kind === 'trending' && section.title === LIVE_NOW_TITLE
            ? 'live-now'
            : section.kind;
        visibleItems.push({ key: section.key, kind, node });
      }
    }
    if (index === gamesErrorAfter && failedGamesReads.length > 0) {
      visibleItems.push({
        key: '__games-error__',
        kind: 'games-error',
        node: <HomeGamesError onRetry={handleGamesRetry} />,
      });
    }
  });

  return (
    <>
      {visibleItems.length > 0 ? (
        <SectionDivider
          marginVertical={0}
          className="-mx-4"
          testID={PredictHomeTestIds.DIVIDER}
        />
      ) : null}
      <HomeSectionsStatus
        venueId={venueId}
        capabilities={capabilities}
        hasSections={hasVisibleSection}
      />
      {visibleItems.map((item, index) => (
        <React.Fragment key={item.key}>
          {index > 0 &&
          visibleItems[index - 1].kind !== 'categories' &&
          !(
            visibleItems[index - 1].kind === 'live-now' &&
            item.kind === 'categories'
          ) ? (
            <SectionDivider
              marginVertical={0}
              className="-mx-4"
              testID={PredictHomeTestIds.DIVIDER}
            />
          ) : null}
          {item.node}
        </React.Fragment>
      ))}
    </>
  );
};

const HomeLiveSections = React.memo(HomeLiveSectionsComponent);
HomeLiveSections.displayName = 'HomeLiveSections';

const PredictHomeView = ({
  venueId,
  isUpDownEnabled,
  capabilities,
  sections,
  reads,
  isConstrained,
}: PredictHomeViewProps) => {
  const navigation =
    useNavigation<NativeStackNavigationProp<PredictNextStackParamList>>();
  const { scrollY, titleSectionHeightSv, setTitleSectionHeight, onScroll } =
    useHeaderStandardAnimated();
  const isBrandRefresh = useSelector(selectPredictBrandRefreshEnabled) === true;
  // Glass is blur. Offline is local-only UI on every hardware tier, so Home
  // keeps the plain header; LOW hardware already gets an opaque capsule fill
  // from the glass material. An unknown network keeps the glass.
  const isOffline = useNetworkTier() === 'NONE';
  const isGlassHeader = !isOffline;
  const { top: topInset } = useSafeAreaInsets();
  const { inset: headerInset, onLayout: handleHeaderLayout } =
    useHeaderGlassInset(isGlassHeader, topInset);
  // Rows are chosen once per Feed read, so their order is the reads'
  // snapshot: a Game that goes live through streamed data keeps its place
  // until the next Feed read. Rows still loading show skeletons, so their
  // partial picks are neither shown nor watched. Up/Down windows are judged
  // again at each window boundary, so a closed window leaves even when a
  // refetch returns the same data (see useHomeSections).
  const home = useHomeSections(sections, reads, isConstrained, isUpDownEnabled);
  const sectionKeys = useMemo(
    () => home.sections.map((section) => section.key),
    [home],
  );
  const {
    visibleKeys,
    onViewportLayout,
    onContentLayout,
    onSectionLayout,
    onScrollSettled,
  } = useVisibleSections({ keys: sectionKeys, scrollY });
  // Home owns the one onboarding status read; readiness and the activation
  // card both follow it.
  const activationStatus = useHomeKalshiActivationStatus(venueId);
  const { refresh: refreshActivationStatus } = activationStatus;
  const refreshAccountStatus = useCallback(() => {
    refreshActivationStatus().catch(() => undefined);
  }, [refreshActivationStatus]);
  const accountReadiness = usePredictAccountReadiness(venueId);
  // The Summary is read whatever the readiness: an account that holds funds
  // keeps its balance and actions even when readiness says it is not set up
  // (PRED-1711 hid them). Its failure shows only to a ready account.
  const summaryQuery = usePortfolioSummary(venueId);
  const portfolioMode = getHomePortfolioMode(accountReadiness, {
    holdsFunds: holdsFunds(summaryQuery.data),
  });
  // An account that is not set up and holds nothing has no Positions to
  // read, and reading them would only fail.
  const openPositions = useOpenPositionCount(venueId, {
    enabled: portfolioMode === 'ready',
  });
  const venueGuard = useVenueActionGuard(venueId);
  const shownEventCount = useMemo(
    () =>
      home.sections.reduce(
        (total, section) =>
          total + ('events' in section ? section.events.length : 0),
        0,
      ),
    [home],
  );

  usePredictNextMeasurement({
    traceName: TraceName.PredictNextHomeView,
    conditions: [
      capabilities.status !== 'loading',
      ...reads.map((read) => !read.isLoading),
    ],
    debugContext: {
      sectionCount: sections.length,
      eventCount: shownEventCount,
      sectionErrorCount: reads.filter((read) => read.isError).length,
    },
  });

  // Predict Home Viewed: on each focus, once the catalog and the section
  // reads have settled, so sections_rendered says what the user saw.
  // For an account that is not ready, the Summary decides whether it holds
  // funds and so what the balance slot shows: wait for its read, unless it is
  // paused offline.
  const isFundsCheckInFlight =
    portfolioMode !== 'ready' &&
    summaryQuery.isPending &&
    summaryQuery.fetchStatus === 'fetching';
  const isHomeSettled =
    capabilities.status !== 'loading' &&
    reads.every((read) => !read.isLoading) &&
    !isFundsCheckInFlight;
  const hasCategories = useMemo(
    () => resolveHomeCategories(capabilities).length > 0,
    [capabilities],
  );
  useHomeViewed(isHomeSettled, () => {
    const balanceState = getHomeBalanceState({
      isBlocked: venueGuard.isBlocked,
      portfolioMode,
      summary: {
        isPending: summaryQuery.isPending,
        hasData: summaryQuery.data !== undefined,
        error: summaryQuery.error,
      },
    });
    return {
      sections_rendered: getRenderedHomeSections(home.sections, hasCategories),
      has_open_positions:
        openPositions.status === 'ready' ? openPositions.count > 0 : undefined,
      balance_usd:
        balanceState === 'ready' && summaryQuery.data
          ? Number(summaryQuery.data.availableBalance)
          : undefined,
      ...(balanceState === undefined ? {} : { balance_state: balanceState }),
    };
  });

  const homeTitle = strings('predict_next.home_title');

  const handleTitleLayout = useCallback(
    (event: LayoutChangeEvent) => {
      setTitleSectionHeight(event.nativeEvent.layout.height);
    },
    [setTitleSectionHeight],
  );

  const trackFeedInteraction = useTrackFeedInteraction();
  const openPortfolio = useCallback(() => {
    trackFeedInteraction('action_row_clicked', {
      action_row_target: 'positions',
    });
    navigation.navigate(PredictNextRoutes.PORTFOLIO, {
      venueId,
    });
  }, [navigation, trackFeedInteraction, venueId]);
  const canDeposit = usePredictNextDepositAvailable(venueId);
  const { guard } = venueGuard;
  const openDepositScreen = useCallback(
    () =>
      navigation.navigate(PredictNextRoutes.DEPOSIT, {
        venueId,
        payFallback: true,
      }),
    [navigation, venueId],
  );
  const launchDeposit = usePredictDepositLauncher(venueId, {
    openDepositScreen,
  });
  // The tap is reported whether or not the Venue guard lets the sheet open.
  const openDeposit = useCallback(() => {
    trackFeedInteraction('action_row_clicked', {
      action_row_target: 'add_funds',
    });
    guard('deposit', launchDeposit);
  }, [guard, launchDeposit, trackFeedInteraction]);
  const openWithdraw = useCallback(() => {
    trackFeedInteraction('action_row_clicked', {
      action_row_target: 'withdraw',
    });
    navigation.navigate(PredictNextRoutes.WITHDRAW, { venueId });
  }, [navigation, trackFeedInteraction, venueId]);
  const retryBalance = useCallback(() => {
    trackFeedInteraction('retry_clicked', { retry_target: 'balance' });
    summaryQuery.refetch().catch(() => undefined);
  }, [summaryQuery, trackFeedInteraction]);
  const withdrawResolution = usePredictWithdrawAvailable();
  const portfolioVariant = isBrandRefresh && !isOffline ? 'glass' : 'standard';
  const openPositionCount =
    openPositions.status === 'ready' ? openPositions.count : undefined;
  const onAddFundsPress = canDeposit ? openDeposit : undefined;
  const onWithdrawPress =
    withdrawResolution.status === 'ready' ? openWithdraw : undefined;
  const openSearch = useCallback(
    () =>
      navigation.navigate(PredictNextRoutes.SEARCH, {
        venueId,
      }),
    [navigation, venueId],
  );
  // The balance slot (or its loading, error or regional state) leaves 12px
  // under the title; the onboarding banner leaves 16px.
  const showsBalanceSlot =
    venueGuard.isBlocked ||
    portfolioMode === 'ready' ||
    portfolioMode === 'checking' ||
    portfolioMode === 'check_failed';

  return (
    <Box className="flex-1 bg-default" testID={PredictHomeTestIds.HOME}>
      <HeaderStandardAnimatedGlass
        isGlass={isGlassHeader}
        onLayout={handleHeaderLayout}
        includesTopInset
        title={homeTitle}
        titleProps={{ testID: PredictHomeTestIds.HEADER_TITLE }}
        scrollY={scrollY}
        titleSectionHeight={titleSectionHeightSv}
        endAccessory={
          <HomeHeaderActions
            variant={isGlassHeader ? 'glass' : 'standard'}
            onSearch={
              isVenueSearchSupported(capabilities) ? openSearch : undefined
            }
          />
        }
        {...(navigation.canGoBack()
          ? {
              onBack: () => navigation.goBack(),
              backButtonProps: { testID: PredictHomeTestIds.BACK },
            }
          : {})}
      />
      <Reanimated.ScrollView
        testID={PredictHomeTestIds.SCROLL}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingTop: headerInset }}
        onScroll={onScroll}
        onLayout={onViewportLayout}
        // The animated handler above only reads contentOffset, so these plain
        // handlers are free; they give the visible-set math the exact resting
        // offset after a drag or fling.
        onScrollEndDrag={onScrollSettled}
        onMomentumScrollEnd={onScrollSettled}
        scrollEventThrottle={16}
      >
        <Box className="gap-6 px-4 pb-8" onLayout={onContentLayout}>
          <Box className="pb-2">
            <Box
              className={`${showsBalanceSlot ? 'pb-3' : 'pb-4'} pt-6`}
              testID={PredictHomeTestIds.TITLE_SECTION}
              onLayout={handleTitleLayout}
            >
              <Text
                variant={TextVariant.HeadingLg}
                fontFamily={FontFamily.Hero}
              >
                {homeTitle}
              </Text>
            </Box>
            <Box className="gap-6">
              <HomeBalanceSlot
                venueId={venueId}
                isBlocked={venueGuard.isBlocked}
                portfolioMode={portfolioMode}
                accountCheck={accountReadiness.check}
                isOffline={isOffline}
                summary={summaryQuery.data}
                isSummaryLoading={summaryQuery.isPending}
                summaryError={summaryQuery.error}
                onRetryBalance={retryBalance}
                onRefreshAccountStatus={refreshAccountStatus}
                openPositions={openPositions}
                depositStatus={
                  <DepositStatusLine
                    venueId={venueId}
                    testID={PredictHomeTestIds.DEPOSIT_STATUS}
                  />
                }
              />
              {/* The onboarding banner follows the Kalshi KYC state, so
                  another Venue's Home never reads Kalshi for it. */}
              {venueId === KALSHI_VENUE_ID ? (
                <GetStartedBanner
                  setupGuard={venueGuard}
                  activationStatus={activationStatus}
                />
              ) : null}
              {portfolioMode === 'ready' ? (
                <PortfolioActions
                  variant={portfolioVariant}
                  onPositionsPress={openPortfolio}
                  openPositionCount={openPositionCount}
                  onAddFundsPress={onAddFundsPress}
                  onWithdrawPress={onWithdrawPress}
                />
              ) : null}
            </Box>
          </Box>
          <HomeLiveSections
            venueId={venueId}
            capabilities={capabilities}
            home={home}
            visibleKeys={visibleKeys}
            onSectionLayout={onSectionLayout}
          />
          <KalshiUserDebugPanel />
        </Box>
      </Reanimated.ScrollView>
      {venueGuard.unavailableSheet}
    </Box>
  );
};

/**
 * The PredictNext home for the Active Venue. Its sections, their order and
 * the Feeds they read come from the Venue catalog's `home` (PRED-1527), so
 * the server changes Home without a release. Without a usable `home`, Home
 * shows Balance, the Portfolio actions and its unavailable state.
 */
export const PredictHome = () => {
  const venueId = useNextVenueId();
  const capabilities = useVenueCapabilities(venueId);
  const isConstrained = useHomeReadSize(capabilities.status === 'ready');
  const isUpDownEnabled = useUpDownEnabled(venueId);
  const catalogSections =
    capabilities.status === 'ready'
      ? (capabilities.descriptor.home?.sections ?? NO_SECTIONS)
      : NO_SECTIONS;
  // Only Kalshi shows live Up/Down windows; another Venue keeps its other
  // sources.
  const sections = useMemo(
    () => filterHomeSectionsForUpDown(catalogSections, isUpDownEnabled),
    [catalogSections, isUpDownEnabled],
  );
  const plan = useMemo<readonly HomeFeedReadPlan[]>(
    () => planHomeFeedReads(sections, capabilities, isConstrained ?? false),
    [sections, capabilities, isConstrained],
  );
  // Trending reads its sources again while Home is focused, so finished
  // Games leave Live now and new ones join. A source another section also
  // reads is not polled: the reads share one query, and that section would
  // re-rank under the user.
  const isFocused = useIsFocused();
  const pollIntervalMs = useLiveNowPollInterval(isFocused);
  const poll = useMemo<HomeFeedPoll | undefined>(() => {
    const trending = sections.find((section) => section.kind === 'trending');
    if (trending?.kind !== 'trending' || pollIntervalMs === undefined) {
      return undefined;
    }
    const readElsewhere = new Set(
      sections
        .filter((section) => section !== trending)
        .flatMap(getHomeSectionFeedKeys),
    );
    const feedKeys = trending.sources.filter((key) => !readElsewhere.has(key));
    return feedKeys.length > 0
      ? { feedKeys, intervalMs: pollIntervalMs }
      : undefined;
  }, [sections, pollIntervalMs]);

  return (
    <HomeFeedReads
      venueId={venueId}
      plan={plan}
      isHeld={isConstrained === undefined}
      poll={poll}
    >
      {(reads) => (
        <PredictHomeView
          venueId={venueId}
          isUpDownEnabled={isUpDownEnabled}
          capabilities={capabilities}
          sections={sections}
          reads={reads}
          isConstrained={isConstrained ?? false}
        />
      )}
    </HomeFeedReads>
  );
};
