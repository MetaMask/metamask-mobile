import React from 'react';
import { fireEvent, render, within } from '@testing-library/react-native';
import type {
  PredictDecimal,
  PredictEntityId,
  PredictMarket,
  PredictTimestamp,
  PredictVenueId,
} from '../../../types';
import { useMarketHistory } from '../../../hooks/useMarketHistory';
import { createChartModel } from './chartModel';
import {
  PredictMarketHistory,
  PredictTopMarketsHistory,
} from './PredictMarketHistory';
import { PredictMarketHistoryTestIds } from './PredictMarketHistory.testIds';

/**
 * Unit, not component-view: the contract is how many times the d3 path builder
 * runs. A view test only sees the painted chart, which looks the same either way.
 */
jest.mock('./chartModel', () => {
  const actual = jest.requireActual('./chartModel');
  return {
    ...actual,
    createChartModel: jest.fn(actual.createChartModel),
  };
});

jest.mock('../../../hooks/useMarketHistory', () => ({
  useMarketHistory: jest.fn(),
}));

jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => ({ width: 375, height: 812, scale: 2, fontScale: 1 }),
}));

const venueId = 'kalshi' as PredictVenueId;

const historyPoints = [
  {
    timestamp: '2026-09-17T09:00:00.000Z' as PredictTimestamp,
    yesPrice: '0.40' as PredictDecimal,
    noPrice: '0.60' as PredictDecimal,
  },
  {
    timestamp: '2026-09-17T10:00:00.000Z' as PredictTimestamp,
    yesPrice: '0.55' as PredictDecimal,
    noPrice: '0.45' as PredictDecimal,
  },
];

const market = {
  id: 'market-1' as PredictEntityId,
  question: 'Will it rain?',
  status: 'active',
  lastPrice: '0.55' as PredictDecimal,
  updatedAt: '2026-09-17T10:00:00.000Z' as PredictTimestamp,
  outcomes: [
    {
      id: 'market-1-yes' as PredictEntityId,
      side: 'yes',
      label: 'Yes',
    },
    {
      id: 'market-1-no' as PredictEntityId,
      side: 'no',
      label: 'No',
    },
  ],
} satisfies PredictMarket;

describe('PredictMarketHistory chart paths', () => {
  beforeEach(() => {
    jest.mocked(createChartModel).mockClear();
    jest.mocked(useMarketHistory).mockReturnValue({
      data: { points: historyPoints },
      isLoading: false,
      isError: false,
      refetch: jest.fn(),
    } as unknown as ReturnType<typeof useMarketHistory>);
  });

  it('does not rebuild d3 paths when the Market object is unchanged', () => {
    const view = render(
      <PredictMarketHistory
        venueId={venueId}
        market={market}
        isStandardEvent
      />,
    );
    fireEvent(view.getByTestId(PredictMarketHistoryTestIds.CHART), 'layout', {
      nativeEvent: { layout: { width: 343, height: 150 } },
    });
    const buildsAfterLayout = jest.mocked(createChartModel).mock.calls.length;

    view.rerender(
      <PredictMarketHistory
        venueId={venueId}
        market={market}
        isStandardEvent
      />,
    );

    expect(jest.mocked(createChartModel).mock.calls.length).toBe(
      buildsAfterLayout,
    );
  });

  it('rebuilds d3 paths when this Market quote changes', () => {
    const view = render(
      <PredictMarketHistory
        venueId={venueId}
        market={market}
        isStandardEvent
      />,
    );
    fireEvent(view.getByTestId(PredictMarketHistoryTestIds.CHART), 'layout', {
      nativeEvent: { layout: { width: 343, height: 150 } },
    });
    const buildsAfterLayout = jest.mocked(createChartModel).mock.calls.length;

    view.rerender(
      <PredictMarketHistory
        venueId={venueId}
        market={{
          ...market,
          lastPrice: '0.20' as PredictDecimal,
          updatedAt: '2026-09-17T12:00:00.000Z' as PredictTimestamp,
        }}
        isStandardEvent
      />,
    );

    expect(jest.mocked(createChartModel).mock.calls.length).toBe(
      buildsAfterLayout + 1,
    );
  });

  const renderTopMarkets = (marketCount: number) => {
    const markets = Array.from(
      { length: marketCount },
      (_, index): PredictMarket => ({
        ...market,
        id: `market-${index}` as PredictEntityId,
        outcomes: [
          {
            ...market.outcomes[0],
            label: `Candidate ${index}`,
            askPrice: '0.55' as PredictDecimal,
          },
          market.outcomes[1],
        ],
      }),
    );
    const view = render(
      <PredictTopMarketsHistory venueId={venueId} markets={markets} />,
    );
    return { markets, view };
  };

  const renderLaidOutTopMarkets = (marketCount: number) => {
    const { markets, view } = renderTopMarkets(marketCount);
    fireEvent(view.getByTestId(PredictMarketHistoryTestIds.CHART), 'layout', {
      nativeEvent: { layout: { width: 343, height: 150 } },
    });
    return { markets, view };
  };

  it('shows Market names at the endpoints for two Markets', () => {
    const { markets, view } = renderLaidOutTopMarkets(2);

    markets.forEach(({ id }) => {
      expect(
        view.getByTestId(PredictMarketHistoryTestIds.chartLabel(id)),
      ).toBeOnTheScreen();
    });
  });

  it('hides Market names at the endpoints for three Markets', () => {
    const { markets, view } = renderLaidOutTopMarkets(3);

    markets.forEach(({ id }) => {
      expect(
        view.queryByTestId(PredictMarketHistoryTestIds.chartLabel(id)),
      ).not.toBeOnTheScreen();
    });
  });

  it('keeps Market names in the three-Market legend', () => {
    const { markets, view } = renderTopMarkets(3);

    markets.forEach(({ id }, index) => {
      expect(
        within(
          view.getByTestId(PredictMarketHistoryTestIds.legendItem(id)),
        ).getByText(`Candidate ${index}`),
      ).toBeOnTheScreen();
    });
  });
});

describe('PredictMarketHistory with thin history', () => {
  const mockHistoryPoints = (points: typeof historyPoints) => {
    jest.mocked(useMarketHistory).mockReturnValue({
      data: { points },
      isLoading: false,
      isError: false,
      refetch: jest.fn(),
    } as unknown as ReturnType<typeof useMarketHistory>);
  };

  beforeEach(() => {
    jest.mocked(createChartModel).mockClear();
  });

  it('draws a one-point history as a flat line instead of dropping it', () => {
    mockHistoryPoints(historyPoints.slice(0, 1));
    const view = render(
      <PredictMarketHistory venueId={venueId} market={market} />,
    );
    fireEvent(view.getByTestId(PredictMarketHistoryTestIds.CHART), 'layout', {
      nativeEvent: { layout: { width: 343, height: 150 } },
    });

    expect(
      view.queryByTestId(PredictMarketHistoryTestIds.EMPTY),
    ).not.toBeOnTheScreen();
    expect(jest.mocked(createChartModel).mock.results.at(-1)).toMatchObject({
      type: 'return',
      value: {
        series: [{ id: 'market-1-yes' }, { id: 'market-1-no' }],
        timeDomain: [
          Date.parse(historyPoints[0].timestamp),
          expect.any(Number),
        ],
      },
    });
  });

  it('shows the empty state when the history has no points', () => {
    mockHistoryPoints([]);
    const view = render(
      <PredictMarketHistory venueId={venueId} market={market} />,
    );

    expect(
      view.getByTestId(PredictMarketHistoryTestIds.EMPTY),
    ).toBeOnTheScreen();
    expect(
      view.queryByTestId(PredictMarketHistoryTestIds.CHART),
    ).not.toBeOnTheScreen();
  });

  it('shows the empty state for a quoted standard Market with no history', () => {
    mockHistoryPoints([]);
    const view = render(
      <PredictMarketHistory
        venueId={venueId}
        market={market}
        isStandardEvent
      />,
    );

    expect(
      view.getByTestId(PredictMarketHistoryTestIds.EMPTY),
    ).toBeOnTheScreen();
    expect(
      view.queryByTestId(PredictMarketHistoryTestIds.CHART),
    ).not.toBeOnTheScreen();
  });

  it('shows the empty state for quoted top Markets with no history', () => {
    mockHistoryPoints([]);
    const view = render(
      <PredictTopMarketsHistory
        venueId={venueId}
        markets={[market, { ...market, id: 'market-2' as PredictEntityId }]}
      />,
    );

    expect(
      view.getByTestId(PredictMarketHistoryTestIds.EMPTY),
    ).toBeOnTheScreen();
    expect(
      view.queryByTestId(PredictMarketHistoryTestIds.CHART),
    ).not.toBeOnTheScreen();
  });
});
