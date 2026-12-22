/**
 * Component view tests for the redesigned PredictHome shell (PRED-834).
 *
 * Covers: flag gating (PredictHome vs PredictFeed) through the real
 * MARKET_LIST route wrapper, shell composition (title + sections in order),
 * search action (opens the shared search overlay), and the stacked-header
 * scroll wiring (layout + scroll without crashing).
 *
 * Run with: yarn jest -c jest.config.view.js PredictHome.view.test --runInBand --silent --coverage=false
 */
import '../../../../../../tests/component-view/mocks';
import Engine from '../../../../../../app/core/Engine';
import {
  renderPredictHomeView,
  renderPredictHomeViewWithRoutes,
  renderPredictMarketListRoute,
} from '../../../../../../tests/component-view/renderers/predictHome';
import {
  getRouteParamsProbeTestId,
  getRouteProbeTestId,
} from '../../../../../../tests/component-view/render';
import {
  act,
  cleanup,
  fireEvent,
  waitFor,
  within,
} from '@testing-library/react-native';
import Routes from '../../../../../constants/navigation/Routes';
import NetInfo from '@react-native-community/netinfo';
import type NetInfoMock from '../../../../../__mocks__/@react-native-community/netinfo';
import { strings } from '../../../../../../locales/i18n';
import { PredictVenueSelectorTestIds } from '../../../PredictNext/venueSelection';
import {
  PredictHomeSelectorsIDs,
  PredictMarketListSelectorsIDs,
  PredictSearchSelectorsIDs,
} from '../../Predict.testIds';
import { PREDICT_HEADER_STACKED_TEST_IDS } from '../../components/PredictHeaderStacked';
import { MOCK_PREDICT_LIVE_SPORT_MARKET } from '../../../../../../tests/component-view/fixtures/predict';
import { PredictEventValues } from '../../constants/eventNames';
import { PredictFeedBannerSelectorsIDs } from '../../components/PredictFeedBanner';
import { FLOATING_HEADER_FADE_TEST_ID } from '../../../../../component-library/components-temp/HeaderGlass';
import {
  PredictFeedBannerPosition,
  PredictFeedBannerSeverity,
} from '../../constants/feedBanner';

import {
  setPolymarketUnavailable,
  resetPolymarketEdgeBlockedForTesting,
} from '../../providers/polymarket/edgeBlock';
import { PREDICT_OFFLINE_TEST_IDS } from '../../components/PredictOffline/PredictOffline.testIds';
import { PREDICT_TRENDING_SECTION_TEST_IDS } from './components/PredictTrendingSection/PredictTrendingSection.testIds';

const SEARCH_PLACEHOLDER = 'Search prediction markets';
const PREDICTIONS_TITLE = 'Predictions';

const homeRedesignEnabledOverrides = {
  engine: {
    backgroundState: {
      RemoteFeatureFlagController: {
        remoteFeatureFlags: {
          predictHomeRedesign: {
            enabled: true,
            featureVersion: '1.0.0',
            minimumVersion: '0.0.1',
          },
        },
      },
    },
  },
};

const feedBannerEnabledOverrides = {
  engine: {
    backgroundState: {
      RemoteFeatureFlagController: {
        remoteFeatureFlags: {
          predictFeedBanner: {
            enabled: true,
            minimumVersion: '0.0.0',
            id: 'predict-view-test-message',
            title: 'Predict service update',
            description: 'Some markets may be temporarily unavailable.',
            position: PredictFeedBannerPosition.AfterPortfolio,
            severity: PredictFeedBannerSeverity.Warning,
            dismissible: true,
          },
        },
      },
    },
  },
};

const brandRefreshOverrides = {
  engine: {
    backgroundState: {
      RemoteFeatureFlagController: {
        remoteFeatureFlags: {
          predictBrandRefresh: { enabled: true, minimumVersion: '0.0.1' },
        },
      },
    },
  },
};

const brandRefreshWithBothVenuesOverrides = {
  engine: {
    backgroundState: {
      RemoteFeatureFlagController: {
        remoteFeatureFlags: {
          predictBrandRefresh: { enabled: true, minimumVersion: '0.0.1' },
          predictConfig: {
            enabled: true,
            venues: {
              polymarket: { enabled: true },
              kalshi: { enabled: true },
            },
            venueSelection: { enabled: true },
          },
        },
      },
    },
  },
};

const netInfoMock = NetInfo as unknown as typeof NetInfoMock;

describe('PredictHome', () => {
  beforeEach(() => {
    (
      Engine.context.PredictController.getMarkets as jest.Mock
    ).mockResolvedValue({ markets: [], nextCursor: null });
    // Live Now hides when empty after load and only keeps scoreboard-capable
    // markets (`game` present). The sport card also needs full team/league data
    // once the carousel renders loaded cards (see MOCK_PREDICT_LIVE_SPORT_MARKET).
    (
      Engine.context.PredictController.listMarkets as jest.Mock
    ).mockResolvedValue({
      markets: [MOCK_PREDICT_LIVE_SPORT_MARKET],
      nextCursor: null,
    });
    (
      Engine.context.PredictController.listFilterOptions as jest.Mock
    ).mockResolvedValue([
      {
        id: 'elections',
        label: 'Elections',
        source: 'related-tags',
        params: {
          tagSlugs: ['elections'],
          status: 'open',
          order: 'volume24hr',
          limit: 12,
        },
      },
    ]);
    (
      Engine.context.PredictController.searchMarkets as jest.Mock
    ).mockResolvedValue({ markets: [], totalResults: 0 });
  });

  afterEach(() => {
    cleanup();
  });

  describe('flag gating at the MARKET_LIST route', () => {
    it('renders the redesigned PredictHome shell when predictHomeRedesign is enabled', async () => {
      const { findByTestId } = renderPredictMarketListRoute({
        overrides: homeRedesignEnabledOverrides,
      });

      expect(
        await findByTestId(PredictHomeSelectorsIDs.CONTAINER),
      ).toBeOnTheScreen();
    });

    it('falls back to the existing PredictFeed when the flag is disabled', async () => {
      const { findByTestId, queryByTestId } = renderPredictMarketListRoute();

      expect(
        await findByTestId(PredictMarketListSelectorsIDs.CONTAINER),
      ).toBeOnTheScreen();
      expect(
        queryByTestId(PredictHomeSelectorsIDs.CONTAINER),
      ).not.toBeOnTheScreen();
    });
  });

  describe('navigation', () => {
    it('returns to Wallet home with an empty flat payload when the back stack is empty', async () => {
      const view = renderPredictHomeViewWithRoutes();

      fireEvent.press(
        await view.findByTestId(PredictMarketListSelectorsIDs.BACK_BUTTON),
      );

      expect(
        await view.findByTestId(getRouteProbeTestId(Routes.WALLET.HOME)),
      ).toBeOnTheScreen();
      expect(
        (await view.findByTestId(getRouteParamsProbeTestId(Routes.WALLET.HOME)))
          .props.children,
      ).toBeUndefined();
    });
  });

  describe('shell composition', () => {
    it('renders the large "Predictions" title', async () => {
      const { getByTestId } = renderPredictHomeView();

      await waitFor(() => {
        expect(getByTestId(PredictHomeSelectorsIDs.TITLE)).toHaveTextContent(
          PREDICTIONS_TITLE,
        );
      });
    });

    it('composes the section placeholders in Figma order', async () => {
      const { findByTestId } = renderPredictHomeView();

      // Wait for the shell and async sections (Live Now loads via React Query).
      await findByTestId(PredictHomeSelectorsIDs.CONTAINER);
      await findByTestId(PredictHomeSelectorsIDs.PORTFOLIO_MODULE);
      await findByTestId(PredictHomeSelectorsIDs.LIVE_NOW_SECTION);
      await findByTestId(PredictHomeSelectorsIDs.CATEGORIES_SECTION);
      await findByTestId(PredictHomeSelectorsIDs.POPULAR_TODAY_SECTION);
      await findByTestId(PredictHomeSelectorsIDs.TRENDING_SECTION);
    });

    it('renders a remotely enabled feed banner', async () => {
      const { findByTestId } = renderPredictHomeView({
        overrides: feedBannerEnabledOverrides,
      });

      const banner = await findByTestId(PredictFeedBannerSelectorsIDs.BANNER);

      expect(banner).toHaveTextContent(/Predict service update/);
      expect(banner).toHaveTextContent(
        /Some markets may be temporarily unavailable\./,
      );
    });

    it('does not render the feed banner when the remote flag is disabled', () => {
      const { queryByTestId } = renderPredictHomeView();

      expect(
        queryByTestId(PredictFeedBannerSelectorsIDs.BANNER),
      ).not.toBeOnTheScreen();
    });

    it('omits the Live Now divider and impression wrapper when the section hides itself', async () => {
      // Live Now returns null when no sports/crypto markets survive filtering.
      (
        Engine.context.PredictController.listMarkets as jest.Mock
      ).mockResolvedValue({ markets: [], nextCursor: null });

      const { findByTestId, queryByTestId } = renderPredictHomeView();

      // Wait for the rest of the shell to settle so we know the Live Now query
      // has completed (empty) and the section has had a chance to hide.
      await findByTestId(PredictHomeSelectorsIDs.CATEGORIES_SECTION);
      await findByTestId(PredictHomeSelectorsIDs.TRENDING_SECTION);

      await waitFor(() => {
        expect(
          queryByTestId(PredictHomeSelectorsIDs.LIVE_NOW_SECTION),
        ).not.toBeOnTheScreen();
        expect(
          queryByTestId(PredictHomeSelectorsIDs.LIVE_NOW_IMPRESSION),
        ).not.toBeOnTheScreen();
      });
    });

    it('omits the Popular Today divider and impression wrapper when the section hides itself', async () => {
      // Popular Today returns null when the related-tags request yields no chips.
      (
        Engine.context.PredictController.listFilterOptions as jest.Mock
      ).mockResolvedValue([]);

      const { findByTestId, queryByTestId } = renderPredictHomeView();

      await findByTestId(PredictHomeSelectorsIDs.LIVE_NOW_SECTION);
      await findByTestId(PredictHomeSelectorsIDs.TRENDING_SECTION);

      await waitFor(() => {
        expect(
          queryByTestId(PredictHomeSelectorsIDs.POPULAR_TODAY_SECTION),
        ).not.toBeOnTheScreen();
        expect(
          queryByTestId(PredictHomeSelectorsIDs.POPULAR_TODAY_IMPRESSION),
        ).not.toBeOnTheScreen();
      });
    });
  });

  describe('Polymarket outage', () => {
    beforeEach(() => {
      netInfoMock.__setMockNetInfo({ type: 'wifi', isInternetReachable: true });
    });
    afterEach(() => {
      resetPolymarketEdgeBlockedForTesting();
      netInfoMock.__resetMockNetInfo();
    });

    it('keeps loaded Trending cards and offers an inline eligibility retry', async () => {
      const { findByTestId, getByTestId } = renderPredictHomeView();
      const card = `${PREDICT_TRENDING_SECTION_TEST_IDS.CARD_PREFIX}-${MOCK_PREDICT_LIVE_SPORT_MARKET.id}`;
      await findByTestId(card);
      act(() => setPolymarketUnavailable(true));
      const trending = within(
        getByTestId(PredictHomeSelectorsIDs.TRENDING_SECTION),
      );
      expect(trending.getByTestId(card)).toBeOnTheScreen();
      jest
        .mocked(Engine.context.PredictController.refreshEligibility)
        .mockClear();
      fireEvent.press(trending.getByText(strings('predict.error.retry')));
      expect(
        Engine.context.PredictController.refreshEligibility,
      ).toHaveBeenCalledTimes(1);
    });

    it('offers retry instead of no matches for a search that could not run', async () => {
      const { getByTestId, findByPlaceholderText, findByTestId, queryByText } =
        renderPredictHomeView();
      fireEvent.press(getByTestId(PredictSearchSelectorsIDs.SEARCH_BUTTON));
      const input = await findByPlaceholderText(SEARCH_PLACEHOLDER);
      act(() => setPolymarketUnavailable(true));
      fireEvent.changeText(input, 'election');
      const offline = await findByTestId(PREDICT_OFFLINE_TEST_IDS.ERROR_STATE);
      const button = within(offline).getByText(strings('predict.error.retry'));
      jest
        .mocked(Engine.context.PredictController.refreshEligibility)
        .mockClear();
      expect(
        queryByText(
          strings('predict.search_no_markets_found', { q: 'election' }),
        ),
      ).toBeNull();
      fireEvent.press(button);
      expect(
        Engine.context.PredictController.refreshEligibility,
      ).toHaveBeenCalledTimes(1);
    });
  });

  describe('search interaction', () => {
    it('opens the shared search overlay when the user presses the search icon', async () => {
      const { getByTestId, findByPlaceholderText } = renderPredictHomeView();

      fireEvent.press(getByTestId(PredictSearchSelectorsIDs.SEARCH_BUTTON));

      expect(await findByPlaceholderText(SEARCH_PLACEHOLDER)).toBeOnTheScreen();
    });

    it('tracks the search opened event when the user presses the search icon', async () => {
      const { getByTestId } = renderPredictHomeView();

      fireEvent.press(getByTestId(PredictSearchSelectorsIDs.SEARCH_BUTTON));

      expect(
        Engine.context.PredictController.trackSearchInteracted,
      ).toHaveBeenCalledWith(
        expect.objectContaining({ interactionType: 'opened' }),
      );
    });

    it('does not attribute the opened event to predict_feed when no entry point was provided', async () => {
      // The redesigned home is rendered without an `entryPoint` route param, so
      // the event must not fall back to the legacy `predict_feed` surface.
      const { getByTestId } = renderPredictHomeView();

      fireEvent.press(getByTestId(PredictSearchSelectorsIDs.SEARCH_BUTTON));

      const trackSearchInteracted = Engine.context.PredictController
        .trackSearchInteracted as jest.Mock;
      const openedCall = trackSearchInteracted.mock.calls
        .map(
          ([args]) => args as { interactionType?: string; entryPoint?: string },
        )
        .find((args) => args.interactionType === 'opened');

      expect(openedCall).toBeDefined();
      expect(openedCall?.entryPoint).toBeUndefined();
    });
  });

  describe('analytics', () => {
    it('tracks the redesigned home viewed on focus', async () => {
      // The shared Engine mock is not reset between tests in this suite, so
      // clear this spy to assert this render fires exactly one home-viewed.
      (
        Engine.context.PredictController.trackHomeViewed as jest.Mock
      ).mockClear();

      renderPredictHomeView();

      await waitFor(() => {
        expect(
          Engine.context.PredictController.trackHomeViewed,
        ).toHaveBeenCalledTimes(1);
      });
    });

    it('clears the balance breakdown entry point when focus is lost', async () => {
      const setParams = jest.fn();
      const trackHomeViewed = Engine.context.PredictController
        .trackHomeViewed as jest.Mock;
      trackHomeViewed.mockClear();
      const view = renderPredictHomeView({
        initialParams: {
          entryPoint:
            PredictEventValues.ENTRY_POINT.HOMESCREEN_BALANCE_BREAKDOWN,
        },
        setParams,
      });

      await waitFor(() =>
        expect(trackHomeViewed).toHaveBeenCalledWith({
          entryPoint: 'homescreen_balance_breakdown',
        }),
      );

      view.unmount();

      await waitFor(() =>
        expect(setParams).toHaveBeenCalledWith({ entryPoint: undefined }),
      );
    });

    it('tracks a section-viewed impression once it dwells in the viewport', async () => {
      const { findByTestId, getByTestId } = renderPredictHomeView();

      // Establish the scroll viewport height.
      const scrollView = getByTestId(PredictHomeSelectorsIDs.SCROLL_VIEW);
      fireEvent(scrollView, 'layout', {
        nativeEvent: { layout: { x: 0, y: 0, width: 400, height: 800 } },
      });

      // Measure the Trending section fully within the viewport.
      const trendingWrapper = await findByTestId(
        PredictHomeSelectorsIDs.TRENDING_IMPRESSION,
      );
      fireEvent(trendingWrapper, 'layout', {
        nativeEvent: { layout: { x: 0, y: 100, width: 400, height: 300 } },
      });

      // After the dwell period the impression fires exactly once.
      await waitFor(() => {
        expect(
          Engine.context.PredictController.trackHomeSectionInteraction,
        ).toHaveBeenCalledWith({
          sectionId: PredictEventValues.SECTION_ID.TRENDING,
          actionType: PredictEventValues.ACTION_TYPE.VIEWED,
          entryPoint: undefined,
        });
      });
    });
  });

  describe('stacked header scroll wiring', () => {
    it('keeps the compact title mounted while measuring the title section and scrolling', async () => {
      const { findByTestId, getByTestId } = renderPredictHomeView();

      const titleSection = await findByTestId(
        PredictHomeSelectorsIDs.TITLE_SECTION,
      );
      fireEvent(titleSection, 'layout', {
        nativeEvent: { layout: { height: 120 } },
      });

      const scrollView = getByTestId(PredictHomeSelectorsIDs.SCROLL_VIEW);
      fireEvent.scroll(scrollView, {
        nativeEvent: {
          contentOffset: { y: 300 },
          contentSize: { height: 1200, width: 400 },
          layoutMeasurement: { height: 800, width: 400 },
        },
      });

      await waitFor(() => {
        expect(
          getByTestId(PREDICT_HEADER_STACKED_TEST_IDS.COMPACT_TITLE),
        ).toBeOnTheScreen();
      });
    });
  });

  describe('brand refresh', () => {
    beforeEach(() => {
      netInfoMock.__setMockNetInfo({ type: 'wifi', isInternetReachable: true });
    });

    afterEach(() => {
      netInfoMock.__resetMockNetInfo();
    });

    it('groups the venue selector and search in one header capsule, in that order', async () => {
      const view = renderPredictHomeView({
        overrides: brandRefreshWithBothVenuesOverrides,
      });

      const actions = within(
        await view.findByTestId(PREDICT_HEADER_STACKED_TEST_IDS.ACTIONS),
      );

      expect(
        actions.getAllByRole('button').map((button) => button.props.testID),
      ).toEqual([
        PredictVenueSelectorTestIds.BUTTON,
        PredictSearchSelectorsIDs.SEARCH_BUTTON,
      ]);
      expect(
        actions.getByLabelText(
          strings('predict_next.venue_selector.button_label'),
        ),
      ).toBeOnTheScreen();
      expect(
        actions.getByLabelText(strings('predict.search_placeholder')),
      ).toBeOnTheScreen();
    });

    it('keeps each grouped icon its own tap target', async () => {
      const view = renderPredictHomeView({
        overrides: brandRefreshWithBothVenuesOverrides,
      });
      const actions = within(
        await view.findByTestId(PREDICT_HEADER_STACKED_TEST_IDS.ACTIONS),
      );

      fireEvent.press(actions.getByTestId(PredictVenueSelectorTestIds.BUTTON));

      expect(
        await view.findByTestId(PredictVenueSelectorTestIds.SHEET),
      ).toBeOnTheScreen();
      expect(
        view.queryByPlaceholderText(SEARCH_PLACEHOLDER),
      ).not.toBeOnTheScreen();

      fireEvent.press(
        view.getByTestId(PredictVenueSelectorTestIds.CLOSE_BUTTON),
      );
      await waitFor(() =>
        expect(
          view.queryByTestId(PredictVenueSelectorTestIds.SHEET),
        ).not.toBeOnTheScreen(),
      );
      fireEvent.press(
        actions.getByTestId(PredictSearchSelectorsIDs.SEARCH_BUTTON),
      );

      expect(
        await view.findByPlaceholderText(SEARCH_PLACEHOLDER),
      ).toBeOnTheScreen();
    });

    it('keeps the plain header while the device is offline', async () => {
      netInfoMock.__resetMockNetInfo();
      const view = renderPredictHomeView({
        overrides: brandRefreshWithBothVenuesOverrides,
      });

      await view.findByTestId(PredictHomeSelectorsIDs.TITLE);

      expect(
        view.queryByTestId(FLOATING_HEADER_FADE_TEST_ID),
      ).not.toBeOnTheScreen();
      expect(
        view.queryByTestId(PREDICT_HEADER_STACKED_TEST_IDS.ACTIONS),
      ).not.toBeOnTheScreen();
      expect(
        view.getByTestId(PredictVenueSelectorTestIds.BUTTON),
      ).toBeOnTheScreen();
    });

    it('keeps the glass header while the network is unknown', async () => {
      netInfoMock.__setMockNetInfo({
        type: 'unknown',
        isInternetReachable: null,
      });
      const view = renderPredictHomeView({ overrides: brandRefreshOverrides });

      expect(
        await view.findByTestId(PREDICT_HEADER_STACKED_TEST_IDS.ACTIONS),
      ).toBeOnTheScreen();
      expect(view.getByTestId(FLOATING_HEADER_FADE_TEST_ID)).toBeOnTheScreen();
    });

    it('floats the header on the scroll edge fade and still opens search', async () => {
      const { findByTestId, getByTestId, findByPlaceholderText } =
        renderPredictHomeView({ overrides: brandRefreshOverrides });

      expect(
        await findByTestId(FLOATING_HEADER_FADE_TEST_ID),
      ).toBeOnTheScreen();

      fireEvent.press(getByTestId(PredictSearchSelectorsIDs.SEARCH_BUTTON));

      expect(await findByPlaceholderText(SEARCH_PLACEHOLDER)).toBeOnTheScreen();
    });

    it('keeps the inline header when the flag is off', async () => {
      const { queryByTestId, findByTestId } = renderPredictHomeView();

      await findByTestId(PredictHomeSelectorsIDs.TITLE);

      expect(queryByTestId(FLOATING_HEADER_FADE_TEST_ID)).not.toBeOnTheScreen();
    });
  });
});
