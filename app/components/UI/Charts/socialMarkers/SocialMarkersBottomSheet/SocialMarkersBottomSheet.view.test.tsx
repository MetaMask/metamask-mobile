/**
 * Component-view tests for the chart social markers sheet: the trades behind
 * a tapped avatar marker on the token details candlestick chart.
 *
 * Run with:
 * yarn jest -c jest.config.view.js app/components/UI/Charts/socialMarkers/SocialMarkersBottomSheet/SocialMarkersBottomSheet.view.test.tsx --runInBand --silent --coverage=false
 */
import '../../../../../../tests/component-view/mocks';

import {
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react-native';
import type { Trade } from '#app/core/Social';
import Routes from '../../../../../constants/navigation/Routes';
import { strings } from '../../../../../../locales/i18n';
import {
  renderSocialMarkersBottomSheet,
  SOCIAL_MARKERS_SHEET_ENTRY_ROUTE,
} from '../../../../../../tests/component-view/renderers/socialLeaderboard';
import {
  createRouteNameAndParamsProbe,
  getRouteParamsProbeTestId,
  getRouteProbeTestId,
} from '../../../../../../tests/component-view/render';
import {
  buildPosition,
  buildTrade,
} from '../../../../Views/SocialLeaderboard/PositionDetailsSheet/positionDetailsSheet.fixtures';
import type { CandleAvatarMarkerEntry } from '../mapFollowingPositionsToCandleAvatarMarkers';
import { SocialMarkersBottomSheetSelectorsIDs } from './SocialMarkersBottomSheet.testIds';
import { analytics } from '../../../../../util/analytics/analytics';
import { MetaMetricsEvents } from '../../../../../core/Analytics';

const PREVIOUS_ROUTE = 'PreviousScreen';

const buildEntry = (
  name: string,
  direction: Trade['direction'],
  timestamp: number,
  tradeIndex = 0,
): CandleAvatarMarkerEntry => {
  const actor = {
    profileId: `id-${name}`,
    address: `0x${name}`,
    name,
    imageUrl: null,
  };
  return {
    id: `id-${name}-0xhash-${name}-${tradeIndex}`,
    actor,
    trade: buildTrade({
      direction,
      intent: direction === 'buy' ? 'enter' : 'exit',
      timestamp,
      transactionHash: `0xhash-${name}`,
    }),
    position: {
      ...buildPosition({ positionId: `pos-${name}`, tokenSymbol: 'ETH' }),
      timestamp,
      actor,
    },
  };
};

const alice = buildEntry('Alice', 'buy', 1_700_000_200_000);
const bob = buildEntry('Bob', 'sell', 1_700_000_100_000);
const carol = buildEntry('Carol', 'buy', 1_700_000_000_000);

const rowNames = () =>
  screen
    .getAllByTestId(SocialMarkersBottomSheetSelectorsIDs.ROW)
    .map((row) =>
      ['Alice', 'Bob', 'Carol'].find((name) => within(row).queryByText(name)),
    );

/** Renders the sheet and waits for it to open over the entry screen. */
const openSheet = async (
  entries: CandleAvatarMarkerEntry[],
  extraRoutes: Parameters<typeof renderSocialMarkersBottomSheet>[1] = [],
) => {
  renderSocialMarkersBottomSheet({ entries }, extraRoutes);
  await screen.findByTestId(SocialMarkersBottomSheetSelectorsIDs.CONTAINER);
};

describe('SocialMarkersBottomSheet', () => {
  it('lists trades newest first with a Buy or Sell tag and the trade size', async () => {
    await openSheet([carol, bob, alice]);

    expect(
      screen.getByText(strings('social_leaderboard.chart_markers_sheet.title')),
    ).toBeOnTheScreen();
    expect(rowNames()).toEqual(['Alice', 'Bob', 'Carol']);
    const bobRow = screen.getAllByTestId(
      SocialMarkersBottomSheetSelectorsIDs.ROW,
    )[1];
    expect(
      within(bobRow).getByText(
        strings('social_leaderboard.feed.position_card.sell'),
      ),
    ).toBeOnTheScreen();
    expect(within(bobRow).getByText('$200.00')).toBeOnTheScreen();
    expect(within(bobRow).getByText('2 ETH at $100')).toBeOnTheScreen();
  });

  it('filters to sells when a candle mixes buys and sells', async () => {
    await openSheet([alice, bob, carol]);

    fireEvent.press(
      screen.getByText(
        strings('social_leaderboard.chart_markers_sheet.filter_sells'),
      ),
    );

    expect(rowNames()).toEqual(['Bob']);

    fireEvent.press(screen.getByText(strings('social_leaderboard.feed.all')));

    expect(rowNames()).toEqual(['Alice', 'Bob', 'Carol']);
  });

  it('shows only the All filter when every trade is a buy', async () => {
    await openSheet([alice, carol]);

    expect(
      screen.getByText(strings('social_leaderboard.feed.all')),
    ).toBeOnTheScreen();
    expect(
      screen.queryByText(
        strings('social_leaderboard.chart_markers_sheet.filter_buys'),
      ),
    ).toBeNull();
    expect(
      screen.queryByText(
        strings('social_leaderboard.chart_markers_sheet.filter_sells'),
      ),
    ).toBeNull();
  });

  it('keeps every fill of one transaction across filter changes', async () => {
    // Same trader, hash and timestamp; only the trade index tells them apart.
    const aliceSecondFill = buildEntry(
      'Alice',
      'buy',
      alice.trade.timestamp,
      1,
    );
    await openSheet([alice, aliceSecondFill, bob]);

    fireEvent.press(
      screen.getByText(
        strings('social_leaderboard.chart_markers_sheet.filter_sells'),
      ),
    );
    fireEvent.press(
      screen.getByText(
        strings('social_leaderboard.chart_markers_sheet.filter_buys'),
      ),
    );

    expect(rowNames()).toEqual(['Alice', 'Alice']);
  });

  it('shows no filters for a single trade', async () => {
    await openSheet([alice]);

    expect(
      screen.queryByText(strings('social_leaderboard.feed.all')),
    ).toBeNull();
  });

  it('opens the position sheet with a back button when a row is pressed', async () => {
    await openSheet(
      [alice, bob],
      [
        {
          name: Routes.SOCIAL.POSITION_SHEET,
          Component: createRouteNameAndParamsProbe(
            Routes.SOCIAL.POSITION_SHEET,
          ),
        },
      ],
    );

    fireEvent.press(
      screen.getAllByTestId(SocialMarkersBottomSheetSelectorsIDs.ROW)[1],
    );

    const params = JSON.parse(
      (
        await screen.findByTestId(
          getRouteParamsProbeTestId(Routes.SOCIAL.POSITION_SHEET),
        )
      ).props.children,
    );
    expect(params).toEqual({
      positionId: 'pos-Bob',
      position: bob.position,
      author: {
        id: 'id-Bob',
        username: 'Bob',
        address: '0xBob',
        avatarUri: null,
        winRatePercent: null,
      },
      isClosed: false,
      isSnapshotLive: false,
      analyticsSource: 'token_details_chart',
      quickBuySource: 'token_details_chart',
      showBackButton: true,
    });
  });

  it('pops back to the chart from the header close button', async () => {
    await openSheet([alice]);

    fireEvent.press(
      screen.getByTestId(SocialMarkersBottomSheetSelectorsIDs.CLOSE_BUTTON),
    );

    await waitFor(() =>
      expect(
        screen.queryByTestId(SocialMarkersBottomSheetSelectorsIDs.CONTAINER),
      ).toBeNull(),
    );
    expect(
      screen.getByTestId(getRouteProbeTestId(SOCIAL_MARKERS_SHEET_ENTRY_ROUTE)),
    ).toBeOnTheScreen();
  });
  describe('analytics', () => {
    let trackEventSpy: jest.SpyInstance;

    beforeEach(() => {
      trackEventSpy = jest.spyOn(analytics, 'trackEvent');
    });

    afterEach(() => {
      trackEventSpy.mockRestore();
    });

    it('tracks a sheet_viewed interaction once when the sheet opens', async () => {
      await openSheet([alice, bob, carol]);

      const viewed = trackEventSpy.mock.calls.filter(
        ([event]) =>
          event.name ===
            MetaMetricsEvents.CHART_SOCIAL_MARKERS_INTERACTED.category &&
          event.properties?.interaction_type === 'sheet_viewed',
      );
      expect(viewed).toHaveLength(1);
      expect(viewed[0][0].properties).toEqual({
        interaction_type: 'sheet_viewed',
        has_filters: true,
      });
    });

    it.each([
      ['a single trade', [alice]],
      ['only buys', [alice, carol]],
    ])(
      'tracks has_filters false for %s',
      async (_label, entries: CandleAvatarMarkerEntry[]) => {
        await openSheet(entries);

        const viewed = trackEventSpy.mock.calls.filter(
          ([event]) =>
            event.name ===
              MetaMetricsEvents.CHART_SOCIAL_MARKERS_INTERACTED.category &&
            event.properties?.interaction_type === 'sheet_viewed',
        );
        expect(viewed[0][0].properties).toEqual({
          interaction_type: 'sheet_viewed',
          has_filters: false,
        });
      },
    );

    it('tracks a sheet_row_tapped interaction with the tapped trade', async () => {
      await openSheet(
        [alice, bob, carol],
        [
          {
            name: Routes.SOCIAL.POSITION_SHEET,
            Component: createRouteNameAndParamsProbe(
              Routes.SOCIAL.POSITION_SHEET,
            ),
          },
        ],
      );
      fireEvent.press(
        screen.getByText(
          strings('social_leaderboard.chart_markers_sheet.filter_sells'),
        ),
      );

      fireEvent.press(
        screen.getAllByTestId(SocialMarkersBottomSheetSelectorsIDs.ROW)[0],
      );

      expect(
        trackEventSpy.mock.calls
          .map(([event]) => event)
          .find(
            (event) =>
              event.name ===
                MetaMetricsEvents.CHART_SOCIAL_MARKERS_INTERACTED.category &&
              event.properties?.interaction_type === 'sheet_row_tapped',
          )?.properties,
      ).toEqual(
        expect.objectContaining({
          trader_address: '0xBob',
          interaction_type: 'sheet_row_tapped',
          trader_username: 'Bob',
          side: 'sell',
          intent: 'exit',
          amount_usd: bob.trade.usdCost,
          trade_timestamp: bob.trade.timestamp,
          item_position: 1,
          filter_value: 'sell',
        }),
      );
    });
  });
});
